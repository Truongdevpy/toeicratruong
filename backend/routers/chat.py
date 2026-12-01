from collections import defaultdict, deque
from contextlib import contextmanager
import json
import asyncio
import os
import time
from datetime import datetime, timedelta
from typing import Any, Dict, Set, Optional, List

import jwt
from fastapi import APIRouter, Depends, HTTPException, Query, WebSocket, WebSocketDisconnect
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import or_, and_, desc
from sqlalchemy.exc import IntegrityError

from database import get_db, SessionLocal
import models
from auth import get_current_user, get_current_user_optional, SECRET_KEY, ALGORITHM
from timezone_utils import utc_now, to_vn_datetime, to_iso_utc, format_vn_time, format_relative_time_vn
from community_moderation import validate_content, sanitize_user_text

router = APIRouter(prefix="/api/chat", tags=["chat"])


@router.put('/community/messages/{message_id}/reaction')
async def react_community(message_id: int, payload: dict, user=Depends(get_current_user), db: Session = Depends(get_db)):
    from community_chat_interactions import EMOJIS, REMOVED, reactions
    from security import log_security_event
    row = db.get(models.CommunityChatMessage, message_id)
    if row is None or row.content == REMOVED:
        raise HTTPException(404, 'Tin nhắn không còn khả dụng.')
    emoji = payload.get('emoji')
    if emoji is not None and emoji not in EMOJIS:
        raise HTTPException(422, 'Cảm xúc không hợp lệ.')
    key = f'chat_reaction:{message_id}:{user.id}'
    setting = db.query(models.SystemSetting).filter_by(key=key).first()
    if setting is None:
        setting = models.SystemSetting(key=key, value='')
        db.add(setting)
    changed = setting.value != (emoji or '')
    setting.value = emoji or ''
    db.commit()
    if changed:
        log_security_event('COMMUNITY_REACTION_UPDATED', user.id, {'message_id': message_id})
    await manager.broadcast({'type': 'community_reaction', 'message_id': message_id})
    return {'reactions': reactions(db, message_id, user.id)}

MAX_WS_CONNECTIONS = int(os.getenv("MAX_WS_CONNECTIONS", "1000"))
MAX_WS_PER_USER = int(os.getenv("MAX_WS_PER_USER", "10"))


class ConnectionManager:
    def __init__(self):
        # user_id -> set of active WebSockets
        self.user_connections: Dict[int, Set[WebSocket]] = {}
        # anonymous or guest sockets
        self.guest_connections: Set[WebSocket] = set()
        self._ws_rate_history: Dict[int, deque] = defaultdict(deque)

    def _total_socket_count(self) -> int:
        return sum(len(s) for s in self.user_connections.values()) + len(self.guest_connections)

    async def connect(self, websocket: WebSocket, user_id: Optional[int] = None, accept: bool = True) -> bool:
        if self._total_socket_count() >= MAX_WS_CONNECTIONS:
            await websocket.close(code=1008)
            return False
        if user_id and len(self.user_connections.get(user_id, set())) >= MAX_WS_PER_USER:
            await websocket.close(code=1008)
            return False
        if accept:
            await websocket.accept()
        if user_id:
            if user_id not in self.user_connections:
                self.user_connections[user_id] = set()
            self.user_connections[user_id].add(websocket)
        else:
            self.guest_connections.add(websocket)
        return True

    def disconnect(self, websocket: WebSocket, user_id: Optional[int] = None):
        if user_id and user_id in self.user_connections:
            self.user_connections[user_id].discard(websocket)
            if not self.user_connections[user_id]:
                del self.user_connections[user_id]
        self.guest_connections.discard(websocket)
        self._ws_rate_history.pop(id(websocket), None)

    def get_online_user_ids(self) -> Set[int]:
        return set(self.user_connections.keys())

    def get_total_online(self) -> int:
        return len(self.user_connections) + len(self.guest_connections)

    async def send_to_user(self, user_id: int, message: dict):
        conns = list(self.user_connections.get(user_id, ()))
        if not conns:
            return
        dead = set()
        for ws in conns:
            try:
                await ws.send_json(message)
            except Exception:
                dead.add(ws)
        if dead and user_id in self.user_connections:
            for ws in dead:
                self.user_connections[user_id].discard(ws)
                self._ws_rate_history.pop(id(ws), None)
            if not self.user_connections[user_id]:
                self.user_connections.pop(user_id, None)

    async def send_to_users(self, user_ids: Set[int], message: dict):
        for uid in user_ids:
            await self.send_to_user(uid, message)

    def check_ws_rate_limit(self, conn_key: int, max_msgs: int = 15, window_sec: int = 10) -> bool:
        now = time.time()
        q = self._ws_rate_history[conn_key]
        while q and q[0] <= now - window_sec:
            q.popleft()
        if len(q) >= max_msgs:
            return False
        q.append(now)
        return True

    async def broadcast(self, message: dict):
        # Only broadcast live events to authenticated users (M-04)
        all_conns = [
            (uid, ws)
            for uid, conns in list(self.user_connections.items())
            for ws in list(conns)
        ]
        for uid, ws in all_conns:
            try:
                await ws.send_json(message)
            except Exception:
                self.disconnect(ws, uid)

manager = ConnectionManager()

def _is_allowed_ws_origin(origin: Optional[str]) -> bool:
    if not origin:
        return True
    env_name = (os.getenv("ENVIRONMENT") or "development").strip().lower()
    is_prod_like = env_name in ("production", "prod", "staging")
    raw_cors = os.getenv("CORS_ALLOW_ORIGINS")
    raw_allowed = os.getenv("ALLOWED_ORIGINS", "")
    allowed: list[str] = []
    if not is_prod_like and raw_cors is None:
        from public_urls import development_origins

        allowed.extend(development_origins())
    if raw_cors:
        allowed.extend(raw_cors.split(","))
    if raw_allowed:
        allowed.extend(raw_allowed.split(","))
    norm = origin.rstrip("/").lower()
    allowed_set = {a.strip().rstrip("/").lower() for a in allowed if a.strip()}
    if "*" in allowed_set and not is_prod_like:
        return True
    return norm in allowed_set

def authenticate_token(token: str, db: Session) -> Optional[models.User]:
    if not token:
        return None
    try:
        clean_token = token.replace("Bearer ", "").strip()
        payload = jwt.decode(clean_token, SECRET_KEY, algorithms=[ALGORITHM])
        sub = payload.get("sub")
        user = None
        if sub:
            sub_str = str(sub).strip()
            if sub_str.isascii() and sub_str.isdigit() and len(sub_str) <= 19 and int(sub_str) <= 9223372036854775807:
                user = db.query(models.User).filter(models.User.id == int(sub_str)).first()
            else:
                user = db.query(models.User).filter(models.User.email == str(sub)).first()
        elif payload.get("email"):
            user = db.query(models.User).filter(models.User.email == payload.get("email")).first()
        if not user or not getattr(user, "is_active", True):
            return None
        token_ver = payload.get("token_version")
        if token_ver is None or token_ver != getattr(user, "token_version", 1):
            return None
        return user
    except Exception:
        return None

# Active community learners live state comes only from real DB users and WS connections.
ONLINE_COMMUNITY_MEMBERS = []


# -------------------------------------------------------------
# Community Public Chat Messages (Database Persisted - Group B)
# -------------------------------------------------------------
def ensure_seed_community_messages(db: Session):
    return

@router.get("/community/messages")
def get_community_messages(
    user: Optional[models.User] = Depends(get_current_user_optional),
    db: Session = Depends(get_db)
):
    ensure_seed_community_messages(db)
    messages = list(reversed(
        db.query(models.CommunityChatMessage).order_by(
            models.CommunityChatMessage.created_at.desc(),
            models.CommunityChatMessage.id.desc(),
        ).limit(200).all()
    ))

    now = utc_now()
    sender_ids = {m.sender_id for m in messages if m.sender_id}
    users_map = {
        u.id: u for u in db.query(models.User).filter(models.User.id.in_(sender_ids)).all()
    } if sender_ids else {}
    from community_chat_interactions import REMOVED, batch_visible_replies, batch_reactions
    resolved_replies = batch_visible_replies(db, [m.reply_to_json for m in messages])
    active_msg_ids = [m.id for m in messages if m.content != REMOVED]
    reactions_by_msg = batch_reactions(db, active_msg_ids, user.id if user else None)

    results = []
    for idx, m in enumerate(messages):
        diff = now - (m.created_at or now)
        if diff.total_seconds() < 60:
            time_str = "Vừa xong"
        elif diff.total_seconds() < 3600:
            time_str = f"{int(diff.total_seconds() / 60)} phút trước"
        elif diff.total_seconds() < 86400:
            time_str = f"khoảng {int(diff.total_seconds() / 3600)} giờ trước"
        else:
            time_str = format_vn_time(m.created_at, "%d/%m %H:%M") if m.created_at else ""

        reply_obj = resolved_replies[idx]

        s_name = m.sender_name
        s_avatar = m.sender_avatar
        u_obj = users_map.get(m.sender_id) if m.sender_id else None
        if u_obj:
            if u_obj.full_name:
                s_name = u_obj.full_name
            if u_obj.avatar_url:
                s_avatar = u_obj.avatar_url

        is_admin = bool(u_obj and u_obj.role == 'admin')
        sender_role = u_obj.role if u_obj else 'student'

        results.append({
            "id": m.id,
            "sender_id": m.sender_id,
            "sender_name": s_name,
            "sender_avatar": s_avatar,
            "is_admin": is_admin,
            "sender_role": sender_role,
            "reply_to": reply_obj,
            "content": m.content,
            "created_at": time_str,
            "created_at_raw": to_iso_utc(m.created_at),
            "is_mine": (user and m.sender_id == user.id) if user else False,
            "reactions": reactions_by_msg.get(m.id, []) if m.content != REMOVED else []
        })

    return {
        "total": len(results),
        "messages": results
    }

def _sanitize_reply_to(reply_to: Any) -> Optional[dict]:
    if not isinstance(reply_to, dict):
        return None
    raw_id = reply_to.get("id")
    clean_id = None
    if isinstance(raw_id, int) and not isinstance(raw_id, bool) and 1 <= raw_id <= 9223372036854775807:
        clean_id = raw_id
    elif isinstance(raw_id, str) and raw_id.strip().isascii() and raw_id.strip().isdigit():
        val = int(raw_id.strip())
        if 1 <= val <= 9223372036854775807:
            clean_id = val
    sender_name = sanitize_user_text(reply_to.get("sender_name"))[:120]
    content = sanitize_user_text(reply_to.get("content"))[:500]
    if clean_id is None and not content:
        return None
    out = {"sender_name": sender_name, "content": content}
    if clean_id is not None:
        out["id"] = clean_id
    return out


def _parse_int_id(val, label: str, required: bool = False):
    if val is None or val == "":
        if required:
            raise HTTPException(status_code=400, detail=f"Thiếu {label}")
        return None
    if isinstance(val, bool):
        raise HTTPException(status_code=400, detail=f"{label} phải là số nguyên.")
    try:
        parsed = int(val)
    except (ValueError, TypeError):
        raise HTTPException(status_code=400, detail=f"{label} phải là số nguyên.")
    if parsed < 1 or parsed > 9223372036854775807:
        raise HTTPException(status_code=400, detail=f"{label} không hợp lệ hoặc vượt quá giới hạn.")
    return parsed


@router.post("/community/messages")
async def send_community_message(
    payload: dict,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    raw_content = payload.get("content")
    if raw_content is not None and not isinstance(raw_content, str):
        raise HTTPException(status_code=400, detail="Nội dung tin nhắn phải là chuỗi ký tự")
    content = sanitize_user_text(raw_content)
    if not content:
        raise HTTPException(status_code=400, detail="Nội dung tin nhắn không được để trống")
    validate_content(content, field_label="Tin nhắn cộng đồng")

    sender_name = user.full_name
    sender_avatar = user.avatar_url or ""
    sender_id = user.id

    raw_reply_to = payload.get("reply_to")
    if raw_reply_to is not None and not isinstance(raw_reply_to, dict):
        raise HTTPException(status_code=400, detail="Thông tin reply_to không hợp lệ")
    reply_to = _sanitize_reply_to(raw_reply_to)
    reply_to_json = json.dumps(reply_to, ensure_ascii=False) if reply_to else None

    db_msg = models.CommunityChatMessage(
        sender_id=sender_id,
        sender_name=sender_name,
        sender_avatar=sender_avatar,
        reply_to_json=reply_to_json,
        content=content,
        created_at=utc_now()
    )
    db.add(db_msg)
    db.commit()
    db.refresh(db_msg)
    from security import log_security_event
    log_security_event('COMMUNITY_MESSAGE_SENT', sender_id, {'message_id': db_msg.id})

    is_admin = (user.role == 'admin')
    new_msg = {
        "id": db_msg.id,
        "sender_id": sender_id,
        "sender_name": sender_name,
        "sender_avatar": sender_avatar,
        "is_admin": is_admin,
        "sender_role": user.role,
        "reply_to": reply_to,
        "content": content,
        "created_at": "Vừa xong",
        "is_mine": True
    }

    # Broadcast to all connected WebSocket clients
    broadcast_payload = {
        "type": "community_message",
        "message": {
            **new_msg,
            "is_mine": False
        }
    }
    await manager.broadcast(broadcast_payload)

    return new_msg


# -----------------------------------------------------------------------------
# Study Group Chat Endpoints
# -----------------------------------------------------------------------------
def ensure_seed_group_messages(db: Session, group_id: int, group_name: str, target_score: str):
    count = db.query(models.GroupChatMessage).filter(models.GroupChatMessage.group_id == group_id).count()
    if count == 0:
        welcome_msg = models.GroupChatMessage(
            group_id=group_id,
            sender_id=None,
            sender_name="Hệ thống TOEIC Master",
            sender_avatar="",
            content=f"Chào mừng các bạn đến với nhóm '{group_name}'! Hãy cùng trao đổi kiến thức và mục tiêu {target_score} nhé.",
            created_at=utc_now(),
        )
        try:
            db.add(welcome_msg)
            db.commit()
        except Exception:
            db.rollback()


@router.get("/groups/{group_id}/messages")
def get_group_messages(
    group_id: int,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    grp = db.query(models.StudyGroup).filter(models.StudyGroup.id == group_id).first()
    if not grp:
        raise HTTPException(status_code=404, detail="Nhóm học không tồn tại")

    messages = list(reversed(
        db.query(models.GroupChatMessage).filter(
            models.GroupChatMessage.group_id == group_id
        ).order_by(
            models.GroupChatMessage.created_at.desc(),
            models.GroupChatMessage.id.desc(),
        ).limit(200).all()
    ))

    now = utc_now()
    sender_ids = {m.sender_id for m in messages if m.sender_id}
    users_map = {
        u.id: u for u in db.query(models.User).filter(models.User.id.in_(sender_ids)).all()
    } if sender_ids else {}
    results = []
    for m in messages:
        diff = now - (m.created_at or now)
        if diff.total_seconds() < 60:
            time_str = "Vừa xong"
        elif diff.total_seconds() < 3600:
            time_str = f"{int(diff.total_seconds() / 60)} phút trước"
        elif diff.total_seconds() < 86400:
            time_str = f"khoảng {int(diff.total_seconds() / 3600)} giờ trước"
        else:
            time_str = format_vn_time(m.created_at, "%d/%m %H:%M") if m.created_at else ""

        s_name = m.sender_name
        s_avatar = m.sender_avatar
        u_obj = users_map.get(m.sender_id) if m.sender_id else None
        if u_obj:
            if u_obj.full_name:
                s_name = u_obj.full_name
            if u_obj.avatar_url:
                s_avatar = u_obj.avatar_url

        is_admin = bool(u_obj and u_obj.role == 'admin')
        sender_role = u_obj.role if u_obj else 'student'

        reply_obj = None
        if m.reply_to_json:
            try:
                parsed_reply = json.loads(m.reply_to_json)
                reply_obj = _sanitize_reply_to(parsed_reply) if isinstance(parsed_reply, dict) else None
            except (ValueError, TypeError):
                reply_obj = None

        results.append({
            "id": m.id,
            "group_id": m.group_id,
            "sender_id": m.sender_id,
            "sender_name": s_name,
            "sender_avatar": s_avatar,
            "is_admin": is_admin,
            "sender_role": sender_role,
            "reply_to": reply_obj,
            "content": m.content,
            "created_at": time_str,
            "created_at_raw": to_iso_utc(m.created_at),
            "is_mine": (user and m.sender_id == user.id) if user else False
        })

    if not results:
        results.append({
            "id": 0,
            "group_id": group_id,
            "sender_id": None,
            "sender_name": "Hệ thống TOEIC Master",
            "sender_avatar": "",
            "is_admin": True,
            "sender_role": "admin",
            "reply_to": None,
            "content": f"Chào mừng các bạn đến với nhóm '{grp.name}'! Hãy cùng trao đổi kiến thức và mục tiêu {grp.target_score or 'TOEIC'} nhé.",
            "created_at": "Vừa xong",
            "created_at_raw": None,
            "is_mine": False,
        })

    is_user_member = False
    if user:
        is_user_member = db.query(models.StudyGroupMember).filter(
            models.StudyGroupMember.group_id == group_id,
            models.StudyGroupMember.user_id == user.id
        ).first() is not None

    return {
        "group": {
            "id": grp.id,
            "name": grp.name,
            "description": grp.description,
            "target_score": grp.target_score,
            "members_count": grp.members_count or 1,
            "active_online": grp.active_online or 1,
            "schedule_info": grp.schedule_info,
            "is_joined": is_user_member
        },
        "total": len(results),
        "messages": results
    }


@router.post("/groups/{group_id}/messages")
async def send_group_message(
    group_id: int,
    payload: dict,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    grp = db.query(models.StudyGroup).filter(models.StudyGroup.id == group_id).first()
    if not grp:
        raise HTTPException(status_code=404, detail="Nhóm học không tồn tại")

    raw_content = payload.get("content")
    if raw_content is not None and not isinstance(raw_content, str):
        raise HTTPException(status_code=400, detail="Nội dung tin nhắn phải là chuỗi ký tự")
    content = sanitize_user_text(raw_content)
    if not content:
        raise HTTPException(status_code=400, detail="Nội dung tin nhắn không được để trống")
    validate_content(content, field_label="Tin nhắn cộng đồng")

    # Auto join user to study group if not joined yet
    existing_member = db.query(models.StudyGroupMember).filter(
        models.StudyGroupMember.group_id == group_id,
        models.StudyGroupMember.user_id == user.id
    ).first()
    if not existing_member:
        try:
            new_m = models.StudyGroupMember(group_id=group_id, user_id=user.id, role="member")
            db.add(new_m)
            db.flush()
            grp.members_count = db.query(models.StudyGroupMember).filter(
                models.StudyGroupMember.group_id == group_id
            ).count()
            db.commit()
        except IntegrityError:
            db.rollback()
            grp = db.query(models.StudyGroup).filter(models.StudyGroup.id == group_id).first()
            if not grp:
                raise HTTPException(status_code=404, detail="Nhóm học không tồn tại")

    raw_reply_to = payload.get("reply_to")
    if raw_reply_to is not None and not isinstance(raw_reply_to, dict):
        raise HTTPException(status_code=400, detail="Thông tin reply_to không hợp lệ")
    reply_to = _sanitize_reply_to(raw_reply_to)
    reply_to_json = json.dumps(reply_to, ensure_ascii=False) if reply_to else None

    db_msg = models.GroupChatMessage(
        group_id=group_id,
        sender_id=user.id,
        sender_name=user.full_name,
        sender_avatar=user.avatar_url or "",
        reply_to_json=reply_to_json,
        content=content,
        created_at=utc_now()
    )
    db.add(db_msg)
    db.commit()
    db.refresh(db_msg)

    is_admin = (user.role == 'admin')
    new_msg = {
        "id": db_msg.id,
        "group_id": group_id,
        "sender_id": user.id,
        "sender_name": user.full_name,
        "sender_avatar": user.avatar_url or "",
        "is_admin": is_admin,
        "sender_role": user.role,
        "reply_to": reply_to,
        "content": content,
        "created_at": "Vừa xong",
        "created_at_raw": to_iso_utc(db_msg.created_at),
        "is_mine": True
    }

    # Send only to active WebSocket connections of group members
    broadcast_payload = {
        "type": "group_message",
        "group_id": group_id,
        "message": {
            **new_msg,
            "is_mine": False
        }
    }
    member_ids = {
        row[0] for row in db.query(models.StudyGroupMember.user_id).filter(
            models.StudyGroupMember.group_id == group_id
        ).all() if row[0] != user.id
    }
    await manager.send_to_users(member_ids, broadcast_payload)

    return new_msg


@router.get("/online-users")
def get_online_users(
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    online_ids = manager.get_online_user_ids()
    real_users = db.query(models.User).filter(
        models.User.is_active.is_(True),
        models.User.id.in_(online_ids),
        models.User.id != user.id,
        models.User.role != "admin",
    ).order_by(models.User.id).limit(20).all()
    user_list = []

    for u in real_users:
        user_list.append({
            "id": u.id,
            "full_name": u.full_name,
            "avatar_url": u.avatar_url or "",
            "is_online": True,
            "last_active": "Đang hoạt động",
        })

    total_count = manager.get_total_online()
    return {
        "total_online": total_count,
        "display_text": f"● {total_count} người đang online",
        "users": user_list
    }

def ensure_initial_seed_messages(user_id: int, db: Session):
    return

@router.get("/conversations")
def get_conversations(
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    ensure_initial_seed_messages(user.id, db)

    # Query all messages involving current user
    messages = db.query(models.PrivateMessage).filter(
        or_(models.PrivateMessage.sender_id == user.id, models.PrivateMessage.recipient_id == user.id)
    ).order_by(models.PrivateMessage.created_at.desc()).limit(1000).all()

    threads = {}
    for m in messages:
        other_id = m.recipient_id if m.sender_id == user.id else m.sender_id
        if other_id not in threads:
            threads[other_id] = {
                "user_id": other_id,
                "last_message": m.content,
                "last_message_at": format_vn_time(m.created_at, "%H:%M • %d/%m"),
                "last_message_raw": to_iso_utc(m.created_at),
                "is_mine": m.sender_id == user.id,
                "unread_count": 0
            }
        if m.recipient_id == user.id and not m.is_read:
            threads[other_id]["unread_count"] += 1

    # Enrich threads with real DB user details (batched)
    results = []
    online_ids = manager.get_online_user_ids()
    other_ids = list(threads.keys())
    users_by_id = (
        {
            u.id: u
            for u in db.query(models.User)
            .options(joinedload(models.User.profile))
            .filter(models.User.id.in_(other_ids))
            .all()
        }
        if other_ids
        else {}
    )
    for other_id, thread in threads.items():
        db_u = users_by_id.get(other_id)
        if db_u:
            thread["full_name"] = db_u.full_name
            thread["avatar_url"] = db_u.avatar_url or ""
            thread["target_score"] = db_u.profile.target_score if db_u.profile else 750
            thread["is_online"] = other_id in online_ids
        else:
            thread["full_name"] = f"Học viên #{other_id}"
            thread["avatar_url"] = ""
            thread["target_score"] = 700
            thread["is_online"] = False

        results.append(thread)

    results.sort(key=lambda x: x["last_message_raw"], reverse=True)
    total_unread = sum(r["unread_count"] for r in results)

    return {
        "conversations": results,
        "total_unread": total_unread
    }

@router.get("/conversations/{other_user_id}/messages")
def get_messages(
    other_user_id: int,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    ensure_initial_seed_messages(user.id, db)

    # Automatically mark unread incoming messages from other_user_id as read (bulk update)
    updated_unreads = db.query(models.PrivateMessage).filter(
        models.PrivateMessage.sender_id == other_user_id,
        models.PrivateMessage.recipient_id == user.id,
        models.PrivateMessage.is_read == False
    ).update({"is_read": True, "read_at": utc_now()}, synchronize_session=False)
    if updated_unreads:
        db.commit()

    messages = db.query(models.PrivateMessage).filter(
        or_(
            and_(models.PrivateMessage.sender_id == user.id, models.PrivateMessage.recipient_id == other_user_id),
            and_(models.PrivateMessage.sender_id == other_user_id, models.PrivateMessage.recipient_id == user.id)
        )
    ).order_by(models.PrivateMessage.created_at.desc(), models.PrivateMessage.id.desc()).limit(200).all()[::-1]

    # Recipient profile info
    db_u = db.query(models.User).filter(models.User.id == other_user_id).first()
    if db_u:
        other_u = {
            "id": db_u.id,
            "full_name": db_u.full_name,
            "avatar_url": db_u.avatar_url,
            "target_score": db_u.profile.target_score if db_u.profile else 700,
            "is_online": db_u.id in manager.get_online_user_ids()
        }
    else:
        other_u = {
            "id": other_user_id,
            "full_name": f"Học viên #{other_user_id}",
            "avatar_url": "",
            "target_score": 700,
            "is_online": False
        }

    formatted = []
    sender_ids = {m.sender_id for m in messages if m.sender_id} | {user.id, other_user_id}
    users_db = db.query(models.User).filter(models.User.id.in_(sender_ids)).all()
    users_dict = {u.id: u for u in users_db}

    for m in messages:
        s_user = users_dict.get(m.sender_id)
        if s_user:
            s_name = s_user.full_name
            s_avatar = s_user.avatar_url or ""
        elif m.sender_id == user.id:
            s_name = user.full_name
            s_avatar = user.avatar_url or ""
        else:
            s_name = f"Học viên #{m.sender_id}"
            s_avatar = ""

        formatted.append({
            "id": m.id,
            "sender_id": m.sender_id,
            "sender_name": s_name,
            "sender_avatar": s_avatar,
            "recipient_id": m.recipient_id,
            "content": m.content,
            "is_mine": m.sender_id == user.id,
            "is_read": m.is_read,
            "read_at": to_iso_utc(m.read_at),
            "created_at": format_vn_time(m.created_at, "%H:%M"),
            "created_at_raw": to_iso_utc(m.created_at)
        })

    return {
        "other_user": other_u,
        "messages": formatted
    }

def _can_send_private_message(db: Session, sender_id: int, recipient_id: int) -> bool:
    if sender_id == recipient_id:
        return False
    accounts = (sender_id, recipient_id)
    return db.query(models.Friendship.id).join(
        models.User, models.User.id == recipient_id,
    ).filter(
        models.Friendship.user_id.in_(accounts),
        models.Friendship.friend_id.in_(accounts),
        models.Friendship.user_id != models.Friendship.friend_id,
        models.Friendship.status == "accepted",
        models.User.is_active.is_(True),
    ).first() is not None


@router.post("/conversations/{other_user_id}/send")
async def send_message(
    other_user_id: int,
    data: dict,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    raw_content = data.get("content")
    if raw_content is not None and not isinstance(raw_content, str):
        raise HTTPException(status_code=400, detail="Nội dung tin nhắn phải là chuỗi ký tự")
    content = sanitize_user_text(raw_content)
    if not content:
        raise HTTPException(status_code=400, detail="Nội dung tin nhắn không được để trống")
    validate_content(content, field_label="Tin nhắn riêng")

    target_user = db.query(models.User).filter(
        models.User.id == other_user_id,
        models.User.is_active == True
    ).first()
    if not target_user:
        raise HTTPException(status_code=404, detail="Không tìm thấy người nhận")
    if not _can_send_private_message(db, user.id, other_user_id):
        raise HTTPException(status_code=403, detail="Bạn chỉ có thể nhắn tin với người đã kết bạn.")

    new_msg = models.PrivateMessage(
        sender_id=user.id,
        recipient_id=other_user_id,
        content=content,
        is_read=False,
        created_at=utc_now()
    )
    db.add(new_msg)
    db.commit()
    db.refresh(new_msg)
    from security import log_security_event
    log_security_event('PRIVATE_MESSAGE_SENT', user.id, {'message_id': new_msg.id, 'recipient_id': other_user_id})

    payload = {
        "type": "new_message",
        "message": {
            "id": new_msg.id,
            "sender_id": user.id,
            "sender_name": user.full_name,
            "sender_avatar": user.avatar_url,
            "recipient_id": other_user_id,
            "content": new_msg.content,
            "is_read": False,
            "created_at": format_vn_time(new_msg.created_at, "%H:%M"),
            "created_at_raw": to_iso_utc(new_msg.created_at)
        }
    }

    # Notify recipient via WebSocket if online
    await manager.send_to_user(other_user_id, payload)

    return payload["message"]

@router.post("/typing")
async def send_typing(
    data: dict,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    recipient_id = _parse_int_id(data.get("recipient_id"), "recipient_id")
    is_typing = bool(data.get("is_typing", True))
    if recipient_id and _can_send_private_message(db, user.id, recipient_id):
        await manager.send_to_user(recipient_id, {
            "type": "typing",
            "sender_id": user.id,
            "sender_name": user.full_name,
            "is_typing": is_typing
        })
    return {"status": "ok"}

@router.post("/read")
async def mark_messages_read(
    data: dict,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    sender_id = _parse_int_id(data.get("sender_id"), "sender_id")
    if sender_id:
        updated_unreads = db.query(models.PrivateMessage).filter(
            models.PrivateMessage.sender_id == sender_id,
            models.PrivateMessage.recipient_id == user.id,
            models.PrivateMessage.is_read == False
        ).update({"is_read": True, "read_at": utc_now()}, synchronize_session=False)
        if updated_unreads:
            db.commit()
            await manager.send_to_user(sender_id, {
                "type": "messages_read",
                "reader_id": user.id
            })
    return {"status": "ok"}

@contextmanager
def _ws_db_scope(websocket: WebSocket):
    """Open a short-lived DB session respecting FastAPI dependency overrides without pinning a pool slot."""
    dep = websocket.app.dependency_overrides.get(get_db, get_db)
    gen = dep()
    db_sess = next(gen)
    try:
        yield db_sess
    finally:
        try:
            next(gen)
        except StopIteration:
            pass
        except Exception:
            try:
                db_sess.close()
            except Exception:
                pass


def _extract_ws_user_info(u: Optional[models.User]) -> Optional[Dict[str, Any]]:
    if not u:
        return None
    return {
        "id": u.id,
        "full_name": u.full_name or "Học viên",
        "avatar_url": u.avatar_url or "",
        "role": u.role or "student",
    }


@router.websocket("/ws")
async def chat_websocket(
    websocket: WebSocket,
):
    origin = websocket.headers.get("origin")
    if not _is_allowed_ws_origin(origin):
        await websocket.close(code=1008)
        return

    user_info: Optional[Dict[str, Any]] = None
    token = websocket.cookies.get("access_token")
    if token:
        with _ws_db_scope(websocket) as ws_db:
            user_info = _extract_ws_user_info(authenticate_token(token, ws_db))
    user_id = user_info["id"] if user_info else None

    connected = await manager.connect(websocket, user_id)
    if not connected:
        return
    online_pkt = {
        "type": "online_count",
        "total_online": manager.get_total_online()
    }
    if not user_id:
        await websocket.send_json(online_pkt)
    await manager.broadcast(online_pkt)

    try:
        while True:
            raw_text = await websocket.receive_text()
            if len(raw_text) > 32768:
                await websocket.send_json({"type": "error", "message": "Tin nhắn vượt quá kích thước cho phép."})
                continue
            if not manager.check_ws_rate_limit(id(websocket)):
                await websocket.send_json({"type": "error", "message": "Gửi quá nhanh, vui lòng chậm lại."})
                continue
            try:
                data = json.loads(raw_text)
            except Exception:
                continue
            if not isinstance(data, dict):
                continue

            event_type = data.get("type")

            if event_type == "ping":
                await websocket.send_json({"type": "pong"})

            elif event_type == "authenticate":
                auth_tok = data.get("token")
                authed_info: Optional[Dict[str, Any]] = None
                if isinstance(auth_tok, str) and auth_tok.strip():
                    with _ws_db_scope(websocket) as ws_db:
                        authed_info = _extract_ws_user_info(authenticate_token(auth_tok, ws_db))
                if authed_info:
                    old_user_id = user_id
                    user_info = authed_info
                    user_id = authed_info["id"]
                    manager.disconnect(websocket, old_user_id)
                    if not await manager.connect(websocket, user_id, accept=False):
                        return
                    await websocket.send_json({"type": "authenticated", "user_id": user_id})
                    await manager.broadcast({"type": "online_count", "total_online": manager.get_total_online()})
                else:
                    await websocket.send_json({"type": "error", "message": "Phiên đăng nhập không hợp lệ hoặc đã hết hạn."})

            elif event_type == "community_message":
                if not user_id or not user_info:
                    await websocket.send_json({"type": "error", "message": "Vui lòng đăng nhập để gửi tin nhắn"})
                    continue
                raw_content = data.get("content")
                if not isinstance(raw_content, str):
                    await websocket.send_json({"type": "error", "message": "Nội dung tin nhắn phải là chuỗi ký tự."})
                    continue
                text_content = sanitize_user_text(raw_content[:4000])
                if text_content:
                    try:
                        validate_content(text_content, field_label="Tin nhắn cộng đồng")
                    except HTTPException as exc:
                        await websocket.send_json({"type": "error", "message": exc.detail})
                        continue
                    raw_reply = data.get("reply_to")
                    reply_to = _sanitize_reply_to(raw_reply) if isinstance(raw_reply, dict) else None
                    reply_to_json = json.dumps(reply_to, ensure_ascii=False) if reply_to else None
                    with _ws_db_scope(websocket) as ws_db:
                        db_msg = models.CommunityChatMessage(
                            sender_id=user_info["id"],
                            sender_name=user_info["full_name"],
                            sender_avatar=user_info["avatar_url"],
                            reply_to_json=reply_to_json,
                            content=text_content,
                            created_at=utc_now()
                        )
                        ws_db.add(db_msg)
                        ws_db.commit()
                        ws_db.refresh(db_msg)
                        msg_id = db_msg.id
                    c_msg = {
                        "id": msg_id,
                        "sender_id": user_info["id"],
                        "sender_name": user_info["full_name"],
                        "sender_avatar": user_info["avatar_url"],
                        "is_admin": user_info["role"] == "admin",
                        "sender_role": user_info["role"],
                        "reply_to": reply_to,
                        "content": text_content,
                        "created_at": "Vừa xong",
                        "is_mine": False
                    }
                    await manager.broadcast({"type": "community_message", "message": c_msg})

            elif not user_id or not user_info:
                await websocket.send_json({"type": "error", "message": "Vui lòng đăng nhập để thực hiện thao tác này."})
                continue

            elif event_type == "typing" and user_id:
                raw_recipient = data.get("recipient_id")
                if isinstance(raw_recipient, bool):
                    recipient_uid = None
                else:
                    try:
                        parsed_uid = int(raw_recipient) if raw_recipient is not None else None
                        recipient_uid = parsed_uid if (parsed_uid is not None and 1 <= parsed_uid <= 9223372036854775807) else None
                    except (TypeError, ValueError, OverflowError):
                        recipient_uid = None
                is_typing = bool(data.get("is_typing", True))
                if recipient_uid:
                    with _ws_db_scope(websocket) as ws_db:
                        allowed = _can_send_private_message(ws_db, user_id, recipient_uid)
                    if not allowed:
                        continue
                    await manager.send_to_user(recipient_uid, {
                        "type": "typing",
                        "sender_id": user_id,
                        "is_typing": is_typing
                    })

    except WebSocketDisconnect:
        manager.disconnect(websocket, user_id)
        await manager.broadcast({
            "type": "online_count",
            "total_online": manager.get_total_online()
        })
    except Exception:
        manager.disconnect(websocket, user_id)
        try:
            await manager.broadcast({
                "type": "online_count",
                "total_online": manager.get_total_online()
            })
        except Exception:
            pass


# -------------------------------------------------------------
# Friendship & Friend Requests System
# -------------------------------------------------------------
@router.get("/friends")
def get_friends_list(
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    # 1. Accepted friendships
    friendships = db.query(models.Friendship).filter(
        or_(models.Friendship.user_id == user.id, models.Friendship.friend_id == user.id),
        models.Friendship.status == "accepted"
    ).limit(500).all()

    friend_ids = set()
    for f in friendships:
        fid = f.friend_id if f.user_id == user.id else f.user_id
        if fid != user.id:
            friend_ids.add(fid)

    # 2. Incoming & outgoing friend requests (batched user lookup, no N+1)
    incoming_reqs = db.query(models.Friendship).filter(
        models.Friendship.friend_id == user.id,
        models.Friendship.status == "pending"
    ).limit(200).all()
    outgoing_reqs = db.query(models.Friendship).filter(
        models.Friendship.user_id == user.id,
        models.Friendship.status == "pending"
    ).limit(200).all()

    all_related_ids = (
        friend_ids
        | {req.user_id for req in incoming_reqs}
        | {req.friend_id for req in outgoing_reqs}
    )
    related_users = db.query(models.User).options(joinedload(models.User.profile)).filter(
        models.User.id.in_(all_related_ids),
        models.User.is_active == True
    ).all() if all_related_ids else []
    users_by_id = {u.id: u for u in related_users}

    online_ids = manager.get_online_user_ids()
    friends_list = []
    for fid in friend_ids:
        df = users_by_id.get(fid)
        if not df:
            continue
        friends_list.append({
            "id": df.id,
            "full_name": df.full_name,
            "avatar_url": df.avatar_url or "",
            "target_score": df.profile.target_score if df.profile else 750,
            "current_score": df.profile.current_score if df.profile else 650,
            "is_online": df.id in online_ids,
            "status": "accepted"
        })

    incoming_list = []
    for req in incoming_reqs:
        req_user = users_by_id.get(req.user_id)
        if not req_user:
            continue
        incoming_list.append({
            "request_id": req.id,
            "user_id": req.user_id,
            "full_name": req_user.full_name,
            "avatar_url": req_user.avatar_url or "",
            "target_score": req_user.profile.target_score if req_user.profile else 750,
            "created_at": format_relative_time_vn(req.created_at)
        })

    outgoing_list = []
    for req in outgoing_reqs:
        req_target = users_by_id.get(req.friend_id)
        if not req_target:
            continue
        outgoing_list.append({
            "request_id": req.id,
            "user_id": req.friend_id,
            "full_name": req_target.full_name,
            "created_at": format_relative_time_vn(req.created_at)
        })

    return {
        "friends": friends_list,
        "incoming_requests": incoming_list,
        "outgoing_requests": outgoing_list
    }

@router.post("/friends/request")
def send_friend_request(
    payload: dict,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    raw_target = payload.get("friend_id") if payload.get("friend_id") is not None else payload.get("user_id")
    if not raw_target:
        raise HTTPException(status_code=400, detail="Thiếu thông tin người dùng cần kết bạn")
    target_id = _parse_int_id(raw_target, "friend_id", required=True)
    if target_id == user.id:
        raise HTTPException(status_code=400, detail="Không thể tự kết bạn với chính mình")

    target_user = db.query(models.User).filter(models.User.id == target_id, models.User.is_active == True).first()
    if not target_user:
        raise HTTPException(status_code=404, detail="Không tìm thấy người dùng cần kết bạn")

    existing = db.query(models.Friendship).filter(
        or_(
            and_(models.Friendship.user_id == user.id, models.Friendship.friend_id == target_id),
            and_(models.Friendship.user_id == target_id, models.Friendship.friend_id == user.id)
        )
    ).first()

    if existing:
        if existing.status == "accepted":
            return {"status": "success", "message": "Hai bạn đã là bạn bè của nhau rồi!"}
        if existing.user_id == user.id:
            return {"status": "success", "message": "Bạn đã gửi lời mời kết bạn trước đó rồi."}
        else:
            existing.status = "accepted"
            db.commit()
            return {"status": "success", "message": "Đã chấp nhận lời mời kết bạn thành công!"}

    new_f = models.Friendship(user_id=user.id, friend_id=target_id, status="pending")
    db.add(new_f)
    db.commit()

    target_name = target_user.full_name or "học viên"
    return {"status": "success", "message": f"Đã gửi lời mời kết bạn tới {target_name}!"}

@router.post("/friends/respond")
def respond_friend_request(
    payload: dict,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    request_id = _parse_int_id(payload.get("request_id"), "mã yêu cầu kết bạn", required=True)
    action = payload.get("action")  # "accept" or "reject"
    if not isinstance(action, str) or action not in ("accept", "reject"):
        raise HTTPException(status_code=400, detail="Hành động phải là 'accept' hoặc 'reject'")

    req = db.query(models.Friendship).filter(models.Friendship.id == request_id).first()
    if not req:
        raise HTTPException(status_code=404, detail="Không tìm thấy lời mời kết bạn")

    if req.friend_id != user.id:
        raise HTTPException(status_code=403, detail="Bạn không có quyền xử lý lời mời kết bạn này")

    if action == "accept":
        req.status = "accepted"
        db.commit()
        return {"status": "success", "message": "Đã chấp nhận kết bạn thành công!"}
    else:
        db.delete(req)
        db.commit()
        return {"status": "success", "message": "Đã từ chối lời mời kết bạn."}

@router.get("/friends/status/{target_id}")
def get_friendship_status(
    target_id: int,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    f = db.query(models.Friendship).filter(
        or_(
            and_(models.Friendship.user_id == user.id, models.Friendship.friend_id == target_id),
            and_(models.Friendship.user_id == target_id, models.Friendship.friend_id == user.id)
        )
    ).first()
    if not f:
        return {"status": "none", "request_id": None}
    if f.status == "accepted":
        return {"status": "friends", "request_id": f.id}
    if f.user_id == user.id:
        return {"status": "pending_sent", "request_id": f.id}
    return {"status": "pending_received", "request_id": f.id}

@router.post("/friends/remove")
def remove_friend(
    payload: dict,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    friend_id = _parse_int_id(payload.get("friend_id"), "friend_id")
    if not friend_id:
        return {"status": "success", "message": "Đã hủy kết bạn thành công"}
    f = db.query(models.Friendship).filter(
        or_(
            and_(models.Friendship.user_id == user.id, models.Friendship.friend_id == friend_id),
            and_(models.Friendship.user_id == friend_id, models.Friendship.friend_id == user.id)
        )
    ).first()
    if f:
        db.delete(f)
        db.commit()
    return {"status": "success", "message": "Đã hủy kết bạn thành công"}
