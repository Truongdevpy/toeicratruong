import time
"""Read-only control center views backed by existing models; no schema changes."""
from datetime import datetime, timedelta, timezone
from typing import Literal, Optional, List, Union
from fastapi import APIRouter, Depends, Query, HTTPException, UploadFile, File
from pydantic import BaseModel, Field, ConfigDict, field_validator
import json
import secrets
from pathlib import Path
from security import log_security_event
from sqlalchemy import func, or_, and_, case
from sqlalchemy.orm import Session, joinedload
from auth import require_admin, get_current_user_optional, is_user_vip_active
from upload_validation import read_image_upload
from ai_review_status import pending_ai_review_count
from database import get_db
from timezone_utils import utc_now, VN_TIMEZONE, to_iso_utc
from admin_payment_reporting import completed_payment_filter, payment_revenue_series
import models

router = APIRouter(prefix="/api/admin/control", tags=["admin-control"], dependencies=[Depends(require_admin)])
public_router = APIRouter(prefix='/api/site', tags=['site'])

UPLOAD_DIR = Path(__file__).resolve().parents[2] / "data" / "data" / "media" / "avatars"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
MAX_IMAGE_SIZE = 5 * 1024 * 1024


def _validate_safe_ui_url(value: Optional[str], field_name: str = "URL") -> Optional[str]:
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return ""
    lower = cleaned.lower()
    if lower.startswith(("http://", "https://")):
        return cleaned
    if cleaned.startswith("/") and not cleaned.startswith("//"):
        return cleaned
    raise ValueError(f"{field_name} phải dùng giao thức http://, https:// hoặc đường dẫn nội bộ hợp lệ.")


class NoticeInput(BaseModel):
    model_config = ConfigDict(extra='ignore')
    id: Optional[Union[int, str]] = None
    title: str = Field(min_length=1, max_length=150)
    message: str = Field(min_length=1, max_length=4000)
    image_url: Optional[str] = None
    enabled: bool = True
    start_time: Optional[str] = None
    end_time: Optional[str] = None

    @field_validator("image_url")
    @classmethod
    def check_notice_image_url(cls, v: Optional[str]) -> Optional[str]:
        return _validate_safe_ui_url(v, "image_url")


class AdBannerInput(BaseModel):
    model_config = ConfigDict(extra='ignore')
    id: Optional[Union[int, str]] = None
    title: str = Field(min_length=1, max_length=200)
    description: Optional[str] = Field(default='', max_length=2000)
    image_url: str = Field(min_length=1, max_length=1000)
    target_url: str = Field(min_length=1, max_length=1000)
    position: str = Field(default='center_popup')
    badge_text: Optional[str] = Field(default='Quảng cáo', max_length=50)
    cta_text: Optional[str] = Field(default='Xem ngay', max_length=50)
    enabled: bool = True
    start_time: Optional[str] = None
    end_time: Optional[str] = None

    @field_validator("image_url")
    @classmethod
    def check_banner_image_url(cls, v: str) -> str:
        res = _validate_safe_ui_url(v, "image_url")
        if not res:
            raise ValueError("image_url không được để trống.")
        return res

    @field_validator("target_url")
    @classmethod
    def check_banner_target_url(cls, v: str) -> str:
        res = _validate_safe_ui_url(v, "target_url")
        if not res:
            raise ValueError("target_url không được để trống.")
        return res


def current_notice(db):
    row = db.query(models.SystemSetting).filter_by(key='site_announcement').first()
    try:
        return json.loads(row.value) if row else None
    except ValueError:
        return None


def get_all_notices(db: Session) -> list:
    row = db.query(models.SystemSetting).filter_by(key='site_announcements').first()
    if row and row.value:
        try:
            val = json.loads(row.value)
            if isinstance(val, list):
                return val
        except ValueError:
            pass
    single = current_notice(db)
    if single and isinstance(single, dict):
        return [single]
    return []


def parse_notice_time_to_utc(dt_str: Optional[str]) -> Optional[datetime]:
    if not dt_str or not isinstance(dt_str, str):
        return None
    clean = dt_str.strip()
    if not clean:
        return None
    try:
        if clean.endswith(('Z', 'z')):
            clean = clean[:-1] + '+00:00'
        dt = datetime.fromisoformat(clean)
        if dt.tzinfo is not None:
            return dt.astimezone(timezone.utc)
        return dt.replace(tzinfo=VN_TIMEZONE).astimezone(timezone.utc)
    except Exception:
        return None


def find_active_notice(notices: list):
    now_utc = datetime.now(timezone.utc)
    active_list = []
    for n in notices:
        if not n.get('enabled'):
            continue
        start_dt = parse_notice_time_to_utc(n.get('start_time'))
        end_dt = parse_notice_time_to_utc(n.get('end_time'))
        if start_dt and now_utc < start_dt:
            continue
        if end_dt and now_utc > end_dt:
            continue
        active_list.append(n)
    if not active_list:
        return None
    active_list.sort(key=lambda x: str(x.get('id', '')), reverse=True)
    return active_list[0]


def save_all_notices(db: Session, notices: list):
    row = db.query(models.SystemSetting).filter_by(key='site_announcements').first()
    if not row:
        row = models.SystemSetting(key='site_announcements', value='')
        db.add(row)
    row.value = json.dumps(notices, ensure_ascii=False)

    legacy_row = db.query(models.SystemSetting).filter_by(key='site_announcement').first()
    if not legacy_row:
        legacy_row = models.SystemSetting(key='site_announcement', value='')
        db.add(legacy_row)
    active = find_active_notice(notices)
    legacy_row.value = json.dumps(active, ensure_ascii=False) if active else ''
    db.commit()


def get_all_ad_banners(db: Session) -> list:
    row = db.query(models.SystemSetting).filter_by(key='site_ad_banners').first()
    if row and row.value:
        try:
            val = json.loads(row.value)
            if isinstance(val, list):
                return val
        except ValueError:
            pass
    return []


def save_all_ad_banners(db: Session, banners: list):
    row = db.query(models.SystemSetting).filter_by(key='site_ad_banners').first()
    if not row:
        row = models.SystemSetting(key='site_ad_banners', value='')
        db.add(row)
    row.value = json.dumps(banners, ensure_ascii=False)
    db.commit()


def find_active_ad_banners(banners: list, position: Optional[str] = None) -> list:
    now_utc = datetime.now(timezone.utc)
    active_list = []
    for b in banners:
        if not b.get('enabled'):
            continue
        start_dt = parse_notice_time_to_utc(b.get('start_time'))
        end_dt = parse_notice_time_to_utc(b.get('end_time'))
        if start_dt and now_utc < start_dt:
            continue
        if end_dt and now_utc > end_dt:
            continue
        if position and position != 'all':
            b_pos = b.get('position', 'center_popup')
            if b_pos != 'all' and b_pos != position:
                continue
        active_list.append(b)
    active_list.sort(key=lambda x: str(x.get('id', '')), reverse=True)
    return active_list


@public_router.get('/announcement')
def public_announcement(db: Session = Depends(get_db)):
    notices = get_all_notices(db)
    notice = find_active_notice(notices)
    return {'notice': notice}


@public_router.get('/ad-banners')
def public_ad_banners(
    position: Optional[str] = None,
    current_user: Optional[models.User] = Depends(get_current_user_optional),
    db: Session = Depends(get_db)
):
    """
    Public ad banners endpoint.
    VIP policy: If requester is a VIP user (role == 'vip') or Admin (role == 'admin'),
    no ads are returned (Ad-Free Experience guaranteed).
    """
    if is_user_vip_active(current_user):
        return {'banners': [], 'is_vip': True}

    banners = get_all_ad_banners(db)
    active_banners = find_active_ad_banners(banners, position=position)
    return {'banners': active_banners, 'is_vip': False}


@router.get('/announcements')
def list_announcements(db: Session = Depends(get_db)):
    notices = get_all_notices(db)
    return {'items': notices, 'total': len(notices)}


@router.post('/announcements')
def create_announcement(data: NoticeInput, actor=Depends(require_admin), db: Session = Depends(get_db)):
    title, message = data.title.strip(), data.message.strip()
    if not title or not message:
        raise HTTPException(422, 'Tiêu đề và nội dung không được để trống.')
    new_id = int(time.time() * 1000000)
    now_iso = to_iso_utc(utc_now())
    notice = {
        'id': new_id,
        'title': title,
        'message': message,
        'image_url': data.image_url.strip() if data.image_url else None,
        'enabled': data.enabled,
        'start_time': data.start_time,
        'end_time': data.end_time,
        'created_at': now_iso,
        'updated_at': now_iso,
    }
    notices = get_all_notices(db)
    notices.insert(0, notice)
    save_all_notices(db, notices)
    log_security_event('ADMIN_NOTICE_CREATED', actor.id, {'notice_id': new_id, 'title': title})
    return {'notice': notice, 'items': notices}


@router.put('/announcements/{notice_id}')
def update_announcement(notice_id: str, data: NoticeInput, actor=Depends(require_admin), db: Session = Depends(get_db)):
    title, message = data.title.strip(), data.message.strip()
    if not title or not message:
        raise HTTPException(422, 'Tiêu đề và nội dung không được để trống.')
    notices = get_all_notices(db)
    target = None
    for n in notices:
        if str(n.get('id')) == str(notice_id):
            target = n
            break
    if not target:
        raise HTTPException(404, 'Không tìm thấy thông báo.')

    target['title'] = title
    target['message'] = message
    target['image_url'] = data.image_url.strip() if data.image_url else None
    target['enabled'] = data.enabled
    target['start_time'] = data.start_time
    target['end_time'] = data.end_time
    target['updated_at'] = to_iso_utc(utc_now())

    save_all_notices(db, notices)
    log_security_event('ADMIN_NOTICE_UPDATED', actor.id, {'notice_id': notice_id, 'title': title})
    return {'notice': target, 'items': notices}


@router.delete('/announcements/{notice_id}')
def delete_announcement(notice_id: str, actor=Depends(require_admin), db: Session = Depends(get_db)):
    notices = get_all_notices(db)
    initial_len = len(notices)
    notices = [n for n in notices if str(n.get('id')) != str(notice_id)]
    if len(notices) == initial_len:
        raise HTTPException(404, 'Không tìm thấy thông báo để xóa.')
    save_all_notices(db, notices)
    log_security_event('ADMIN_NOTICE_DELETED', actor.id, {'notice_id': notice_id})
    return {'status': 'success', 'message': 'Đã xóa thông báo.', 'items': notices}


@router.post('/announcement/upload-image')
async def upload_announcement_image(file: UploadFile = File(...), actor=Depends(require_admin)):
    content, extension = await read_image_upload(file, MAX_IMAGE_SIZE, allow_gif=True)
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    filename = f"announcement_{secrets.token_hex(16)}{extension}"
    (UPLOAD_DIR / filename).write_bytes(content)
    return {"image_url": f"/avatars/{filename}"}


@router.get('/announcement/config')
def announcement_config(db: Session = Depends(get_db)):
    notices = get_all_notices(db)
    active = find_active_notice(notices) or (notices[0] if notices else None)
    return {'notice': active, 'notices': notices}


@router.put('/announcement/config')
def save_announcement(data: NoticeInput, actor=Depends(require_admin), db: Session = Depends(get_db)):
    title, message = data.title.strip(), data.message.strip()
    if not title or not message:
        raise HTTPException(422, 'Tiêu đề và nội dung không được để trống.')
    notices = get_all_notices(db)
    now_iso = to_iso_utc(utc_now())
    target = None
    if data.id:
        for n in notices:
            if str(n.get('id')) == str(data.id):
                target = n
                break
    previous = dict(target) if target else (dict(notices[0]) if notices else {})
    if target:
        target['title'] = title
        target['message'] = message
        target['image_url'] = data.image_url.strip() if data.image_url else None
        target['enabled'] = data.enabled
        target['start_time'] = data.start_time
        target['end_time'] = data.end_time
        target['updated_at'] = now_iso
        notice = target
    else:
        if notices:
            notice = notices[0]
            notice['title'] = title
            notice['message'] = message
            notice['image_url'] = data.image_url.strip() if data.image_url else None
            notice['enabled'] = data.enabled
            notice['start_time'] = data.start_time
            notice['end_time'] = data.end_time
            notice['updated_at'] = now_iso
        else:
            notice = {
                'id': int(time.time() * 1000000),
                'title': title,
                'message': message,
                'image_url': data.image_url.strip() if data.image_url else None,
                'enabled': data.enabled,
                'start_time': data.start_time,
                'end_time': data.end_time,
                'created_at': now_iso,
                'updated_at': now_iso,
            }
            notices.append(notice)
    changed_fields = [field for field in ('title', 'message', 'enabled') if previous.get(field) != notice.get(field)]
    save_all_notices(db, notices)
    log_security_event('ADMIN_NOTICE_UPDATED', actor.id, {'notice_id': notice['id'], 'enabled': data.enabled, 'changed_fields': changed_fields})
    return {'notice': notice, 'notices': notices}


@router.get('/ad-banners')
def list_ad_banners(actor=Depends(require_admin), db: Session = Depends(get_db)):
    banners = get_all_ad_banners(db)
    return {'items': banners, 'total': len(banners)}


@router.post('/ad-banners')
def create_ad_banner(data: AdBannerInput, actor=Depends(require_admin), db: Session = Depends(get_db)):
    title = data.title.strip()
    image_url = data.image_url.strip()
    target_url = data.target_url.strip()
    if not title or not image_url or not target_url:
        raise HTTPException(422, 'Tiêu đề, link ảnh và đường dẫn liên kết không được để trống.')

    new_id = int(time.time() * 1000000)
    now_iso = to_iso_utc(utc_now())
    banner = {
        'id': new_id,
        'title': title,
        'description': (data.description or '').strip(),
        'image_url': image_url,
        'target_url': target_url,
        'position': data.position or 'center_popup',
        'badge_text': (data.badge_text or 'Quảng cáo').strip(),
        'cta_text': (data.cta_text or 'Xem ngay').strip(),
        'enabled': data.enabled,
        'start_time': data.start_time,
        'end_time': data.end_time,
        'created_at': now_iso,
        'updated_at': now_iso,
    }
    banners = get_all_ad_banners(db)
    banners.insert(0, banner)
    save_all_ad_banners(db, banners)
    log_security_event('ADMIN_AD_BANNER_CREATED', actor.id, {'banner_id': new_id, 'title': title})
    return {'banner': banner, 'items': banners}


@router.put('/ad-banners/{banner_id}')
def update_ad_banner(banner_id: str, data: AdBannerInput, actor=Depends(require_admin), db: Session = Depends(get_db)):
    title = data.title.strip()
    image_url = data.image_url.strip()
    target_url = data.target_url.strip()
    if not title or not image_url or not target_url:
        raise HTTPException(422, 'Tiêu đề, link ảnh và đường dẫn liên kết không được để trống.')

    banners = get_all_ad_banners(db)
    target = None
    for b in banners:
        if str(b.get('id')) == str(banner_id):
            target = b
            break
    if not target:
        raise HTTPException(404, 'Không tìm thấy banner quảng cáo.')

    target['title'] = title
    target['description'] = (data.description or '').strip()
    target['image_url'] = image_url
    target['target_url'] = target_url
    target['position'] = data.position or 'center_popup'
    target['badge_text'] = (data.badge_text or 'Quảng cáo').strip()
    target['cta_text'] = (data.cta_text or 'Xem ngay').strip()
    target['enabled'] = data.enabled
    target['start_time'] = data.start_time
    target['end_time'] = data.end_time
    target['updated_at'] = to_iso_utc(utc_now())

    save_all_ad_banners(db, banners)
    log_security_event('ADMIN_AD_BANNER_UPDATED', actor.id, {'banner_id': banner_id, 'title': title})
    return {'banner': target, 'items': banners}


@router.delete('/ad-banners/{banner_id}')
def delete_ad_banner(banner_id: str, actor=Depends(require_admin), db: Session = Depends(get_db)):
    banners = get_all_ad_banners(db)
    initial_len = len(banners)
    banners = [b for b in banners if str(b.get('id')) != str(banner_id)]
    if len(banners) == initial_len:
        raise HTTPException(404, 'Không tìm thấy banner quảng cáo để xóa.')
    save_all_ad_banners(db, banners)
    log_security_event('ADMIN_AD_BANNER_DELETED', actor.id, {'banner_id': banner_id})
    return {'status': 'success', 'message': 'Đã xóa banner quảng cáo.', 'items': banners}


@router.post('/ad-banner/upload-image')
async def upload_ad_banner_image(file: UploadFile = File(...), actor=Depends(require_admin)):
    content, extension = await read_image_upload(file, MAX_IMAGE_SIZE, allow_gif=True)
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    filename = f"ad_banner_{secrets.token_hex(16)}{extension}"
    (UPLOAD_DIR / filename).write_bytes(content)
    return {"image_url": f"/avatars/{filename}"}


class ReplyInput(BaseModel):
    model_config = ConfigDict(extra='forbid')
    recipient_id: int = Field(gt=0)
    content: str = Field(min_length=1, max_length=4000)


class CommunityInput(BaseModel):
    model_config = ConfigDict(extra='forbid')
    content: str = Field(min_length=1, max_length=4000)
    reply_to_id: int | None = Field(default=None, gt=0)


@router.get('/messages/community')
def community_chat(page: int = Query(1, ge=1), limit: int = Query(30, ge=1, le=100), db: Session = Depends(get_db), actor=Depends(require_admin)):
    from community_chat_interactions import batch_visible_replies, batch_reactions
    query = db.query(models.CommunityChatMessage)
    total = query.count()
    rows = query.order_by(models.CommunityChatMessage.id.desc()).offset((page - 1) * limit).limit(limit).all()
    ordered = list(reversed(rows))
    replies_list = batch_visible_replies(db, [row.reply_to_json for row in ordered])
    msg_ids = [row.id for row in ordered if row.content != '[Tin nhắn đã bị quản trị viên xóa]']
    reactions_map = batch_reactions(db, msg_ids, actor.id) if msg_ids else {}
    return {'items': [{'id': row.id, 'sender_id': row.sender_id, 'sender_name': row.sender_name, 'content': row.content, 'reply_to': reply_obj, 'reactions': reactions_map.get(row.id, []) if row.content != '[Tin nhắn đã bị quản trị viên xóa]' else [], 'created_at': to_iso_utc(row.created_at)} for row, reply_obj in zip(ordered, replies_list)], 'total': total}


@router.post('/messages/community')
async def send_admin_community(data: CommunityInput, actor=Depends(require_admin), db: Session = Depends(get_db)):
    from community_moderation import sanitize_user_text
    cleaned_content = sanitize_user_text(data.content)
    if not cleaned_content:
        raise HTTPException(422, 'Nội dung không được để trống.')
    from community_chat_interactions import reply_reference
    reference = reply_reference(db, data.reply_to_id)
    row = models.CommunityChatMessage(sender_id=actor.id, sender_name=actor.full_name, sender_avatar=actor.avatar_url or '', content=cleaned_content, reply_to_json=json.dumps(reference, ensure_ascii=False) if reference else None)
    db.add(row)
    db.commit()
    from routers.chat import manager
    await manager.broadcast({'type': 'community_message', 'message': {'id': row.id, 'sender_id': actor.id, 'sender_name': actor.full_name, 'sender_avatar': actor.avatar_url, 'content': row.content, 'reply_to': reference, 'created_at': 'Vừa xong', 'is_mine': False}})
    log_security_event('ADMIN_COMMUNITY_MESSAGE_SENT', actor.id, {'message_id': row.id})
    return {'id': row.id}


@router.delete('/messages/community/{message_id}')
def remove_community_chat(message_id: int, actor=Depends(require_admin), db: Session = Depends(get_db)):
    row = db.get(models.CommunityChatMessage, message_id)
    if not row:
        raise HTTPException(404, 'Không tìm thấy tin nhắn.')
    row.content = '[Tin nhắn đã bị quản trị viên xóa]'
    row.reply_to_json = None
    db.commit()
    log_security_event('ADMIN_COMMUNITY_MESSAGE_REMOVED', actor.id, {'message_id': message_id})
    return {'status': 'success'}


@router.get('/messages/conversations')
def message_conversations(page: int = Query(1, ge=1), limit: int = Query(12, ge=1, le=100), search: str = Query('', max_length=200), db: Session = Depends(get_db)):
    message = models.PrivateMessage
    first = case((message.sender_id < message.recipient_id, message.sender_id), else_=message.recipient_id)
    second = case((message.sender_id < message.recipient_id, message.recipient_id), else_=message.sender_id)
    query = db.query(func.max(message.id).label('latest_id')).group_by(first, second)
    if search.strip():
        people = db.query(models.User.id).filter(models.User.full_name.ilike('%' + search.strip() + '%'))
        query = query.filter(or_(message.sender_id.in_(people), message.recipient_id.in_(people)))
    latest = query.subquery()
    rows_query = db.query(message).options(joinedload(message.sender), joinedload(message.recipient)).join(latest, message.id == latest.c.latest_id)
    total = rows_query.count()
    rows = rows_query.order_by(message.id.desc()).offset((page - 1) * limit).limit(limit).all()
    return {'items': [{'id': f'{min(row.sender_id or 0, row.recipient_id or 0)}-{max(row.sender_id or 0, row.recipient_id or 0)}',
                       'first_id': row.sender_id, 'second_id': row.recipient_id,
                       'first_name': row.sender.full_name if row.sender else (f'Người dùng #{row.sender_id}' if row.sender_id else 'Người dùng đã xóa'),
                       'second_name': row.recipient.full_name if row.recipient else (f'Người dùng #{row.recipient_id}' if row.recipient_id else 'Người dùng đã xóa'),
                       'last_message': row.content, 'created_at': to_iso_utc(row.created_at)} for row in rows], 'total': total}


@router.get('/messages/thread')
def message_thread(first_id: int = Query(..., gt=0), second_id: int = Query(..., gt=0), page: int = Query(1, ge=1), limit: int = Query(30, ge=1, le=100), db: Session = Depends(get_db)):
    message = models.PrivateMessage
    query = db.query(message).options(joinedload(message.sender)).filter(or_(and_(message.sender_id == first_id, message.recipient_id == second_id), and_(message.sender_id == second_id, message.recipient_id == first_id)))
    total = query.count()
    rows = query.order_by(message.id.desc()).offset((page - 1) * limit).limit(limit).all()
    return {'items': [{'id': row.id, 'sender_id': row.sender_id, 'sender_name': row.sender.full_name if row.sender else f'Người dùng #{row.sender_id}', 'content': row.content, 'created_at': to_iso_utc(row.created_at)} for row in reversed(rows)], 'total': total}


@router.get('/messages/inbox')
def admin_messages(page: int = Query(1, ge=1), limit: int = Query(12, ge=1, le=100), search: str = Query('', max_length=200), actor=Depends(require_admin), db: Session = Depends(get_db)):
    query = db.query(models.PrivateMessage).options(joinedload(models.PrivateMessage.sender), joinedload(models.PrivateMessage.recipient))
    if search.strip():
        people = db.query(models.User.id).filter(or_(models.User.full_name.ilike('%' + search.strip() + '%'), models.User.email.ilike('%' + search.strip() + '%')))
        terms = [models.PrivateMessage.sender_id.in_(people), models.PrivateMessage.recipient_id.in_(people)]
        if search.strip().isascii() and search.strip().isdigit():
            sid = int(search.strip())
            if sid <= 9223372036854775807:
                terms += [models.PrivateMessage.sender_id == sid, models.PrivateMessage.recipient_id == sid]
        query = query.filter(or_(*terms))
    total = query.count()
    rows = query.order_by(models.PrivateMessage.id.desc()).offset((page - 1) * limit).limit(limit).all()
    return {'items': [{'id': row.id, 'sender_id': row.sender_id, 'recipient_id': row.recipient_id, 'reply_to_id': row.recipient_id if row.sender_id == actor.id else row.sender_id, 'sender_name': row.sender.full_name if row.sender else f'Người dùng #{row.sender_id}', 'recipient_name': row.recipient.full_name if row.recipient else f'Người dùng #{row.recipient_id}', 'content': row.content, 'created_at': to_iso_utc(row.created_at)} for row in rows], 'total': total}


@router.post('/messages/reply')
async def reply_message(data: ReplyInput, actor=Depends(require_admin), db: Session = Depends(get_db)):
    if not data.content.strip():
        raise HTTPException(422, 'Nội dung không được để trống.')
    if not db.get(models.User, data.recipient_id):
        raise HTTPException(404, 'Không tìm thấy người nhận.')
    row = models.PrivateMessage(sender_id=actor.id, recipient_id=data.recipient_id, content=data.content.strip())
    db.add(row)
    db.commit()
    log_security_event('ADMIN_MESSAGE_SENT', actor.id, {'message_id': row.id, 'recipient_id': data.recipient_id})
    from routers.chat import manager
    from timezone_utils import format_vn_time, to_iso_utc
    await manager.send_to_user(data.recipient_id, {'type': 'new_message', 'message': {
        'id': row.id, 'sender_id': actor.id, 'sender_name': actor.full_name,
        'sender_avatar': actor.avatar_url, 'recipient_id': row.recipient_id,
        'content': row.content, 'is_read': False,
        'created_at': format_vn_time(row.created_at, '%H:%M'), 'created_at_raw': to_iso_utc(row.created_at)}})
    return {'id': row.id}


@router.delete('/messages/{message_id}')
def remove_message(message_id: int, actor=Depends(require_admin), db: Session = Depends(get_db)):
    row = db.get(models.PrivateMessage, message_id)
    if not row:
        raise HTTPException(404, 'Không tìm thấy tin nhắn.')
    # Retain the record and participants; remove the original text for every viewer.
    row.content = '[Tin nhắn đã bị quản trị viên xóa]'
    db.commit()
    log_security_event('ADMIN_MESSAGE_REMOVED', actor.id, {'message_id': message_id})
    return {'status': 'success'}


@router.get('/audit/events')
def system_events(search: str = Query('', max_length=200), page: int = Query(1, ge=1), limit: int = Query(12, ge=1, le=100)):
    from admin_event_store import read_events
    return read_events(search, page, limit)


@router.get('/dashboard')
def dashboard(db: Session = Depends(get_db)):
    now_utc = utc_now()
    since = now_utc - timedelta(days=30)
    total_users = db.query(models.User).count()
    active_accounts = db.query(models.User).filter(models.User.is_active.is_(True)).count()
    new_users_30d = db.query(models.User).filter(models.User.created_at >= since).count()
    vip_accounts = (
        db.query(models.User)
        .outerjoin(models.UserProfile, models.UserProfile.user_id == models.User.id)
        .filter(
            models.User.role == 'vip',
            models.User.is_active.is_(True),
            or_(models.UserProfile.vip_expires_at.is_(None), models.UserProfile.vip_expires_at > now_utc),
        )
        .count()
    )
    groups_count = db.query(models.StudyGroup).count()
    posts_count = db.query(models.CommunityPost).count()
    pending_ai = pending_ai_review_count(db)
    test_attempts = db.query(models.TestAttempt).count()
    question_attempts = db.query(models.QuestionAttempt).count()
    completed_status_filter = completed_payment_filter()
    completed_revenue = float(db.query(func.sum(models.Payment.amount)).filter(completed_status_filter).scalar() or 0)

    days_30 = payment_revenue_series(db, now_utc)
    days_7 = days_30[-7:]
    prev_7_revenue = sum(d['revenue'] for d in days_30[-14:-7])
    curr_7_revenue = sum(d['revenue'] for d in days_7)
    if prev_7_revenue > 0:
        revenue_delta_pct = round(((curr_7_revenue - prev_7_revenue) / prev_7_revenue) * 100, 1)
    else:
        revenue_delta_pct = 100.0 if curr_7_revenue > 0 else 0.0

    learning_breakdown = {
        'questions': db.query(models.CachedQuestion).count(),
        'vocab_words': db.query(models.CachedVocab).count(),
        'grammar_topics': db.query(models.CachedGrammarTopic).count(),
        'test_attempts': test_attempts,
        'question_attempts': question_attempts,
        'groups': groups_count,
        'posts': posts_count,
    }

    return {
        "metrics": {
            "total_users": total_users,
            "active_accounts": active_accounts,
            "new_users_30d": new_users_30d,
            "vip_accounts": vip_accounts,
            "groups": groups_count,
            "posts": posts_count,
            "pending_ai": pending_ai,
            "test_attempts": test_attempts,
            "question_attempts": question_attempts,
            "completed_revenue": completed_revenue,
            "revenue_30d": sum(day["revenue"] for day in days_30),
        },
        "time_series": {
            "days_7": days_7,
            "days_30": days_30,
        },
        "learning_breakdown": learning_breakdown,
        "growth": {
            "revenue_7d_pct": revenue_delta_pct,
            "new_users_30d_pct": round((new_users_30d / max(1, total_users)) * 100, 1),
        },
        "unavailable": ['last_login', 'vip_expiry', 'admin_activity', 'reported_content', 'media_health'],
    }


@router.get('/media/files')
def media_files(page: int = Query(1, ge=1), limit: int = Query(12, ge=1, le=100), search: str = Query('', max_length=200), kind: Literal['all', 'image', 'audio', 'video'] = Query('all'), sort: Literal['newest', 'oldest'] = Query('newest')):
    from admin_media_catalog import list_media
    return list_media(page, limit, search, kind, sort)


@router.get('/leaderboard/rankings')
def admin_rankings(page: int = Query(1, ge=1), limit: int = Query(12, ge=1, le=100), search: str = Query('', max_length=200), category: Literal['exp', 'score', 'streak', 'practice'] = Query('exp'), exclude_admins: bool = Query(False), db: Session = Depends(get_db)):
    profile = models.LeaderboardProfile
    query = db.query(profile, models.User.full_name, models.User.role).join(models.User, profile.user_id == models.User.id).filter(profile.is_seed.is_(False), models.User.is_active.is_(True))
    if exclude_admins:
        query = query.filter(func.lower(func.coalesce(models.User.role, '')) != 'admin')
    if search.strip():
        terms = [models.User.full_name.ilike('%' + search.strip() + '%')]
        if search.strip().isascii() and search.strip().isdigit():
            sid = int(search.strip())
            if sid <= 9223372036854775807:
                terms.append(models.User.id == sid)
        query = query.filter(or_(*terms))
    total = query.count()
    ordering = {'exp': profile.exp_points, 'score': profile.current_score, 'streak': profile.streak_days, 'practice': profile.questions_count}
    rows = query.order_by(ordering[category].desc(), profile.user_id.asc()).offset((page - 1) * limit).limit(limit).all()
    return {'items': [{'id': p.user_id, 'full_name': name, 'role': role, 'rank': (page - 1) * limit + index + 1,
                       'exp_points': p.exp_points, 'current_score': p.current_score, 'streak_days': p.streak_days,
                       'questions_count': p.questions_count, 'accuracy_pct': p.accuracy_pct,
                       'vocab_exp': p.vocab_exp, 'grammar_exp': p.grammar_exp,
                       'updated_at': to_iso_utc(p.updated_at)}
                      for index, (p, name, role) in enumerate(rows)], 'total': total, 'page': page, 'limit': limit}


@router.get('/{module}')
def list_records(
    module: Literal['community', 'messages', 'notifications', 'settings'],
    search: str = Query('', max_length=200),
    page: int = Query(1, ge=1), limit: int = Query(12, ge=1, le=100),
    sort: Literal['newest', 'oldest'] = Query('newest'),
    db: Session = Depends(get_db),
):
    contracts = {
        'community': (models.CommunityPost, ['id', 'user_id', 'title', 'category', 'comments_count', 'created_at'], ['title', 'author_name']),
        'messages': (models.PrivateMessage, ['id', 'sender_id', 'recipient_id', 'is_read', 'created_at'], []),
        'notifications': (models.Notification, ['id', 'user_id', 'title', 'type', 'is_read', 'created_at'], ['title']),
        'settings': (models.SystemSetting, ['id', 'key', 'description', 'updated_at'], ['key']),
    }
    model, fields, searchable = contracts[module]
    query = db.query(model)
    if module == 'community':
        from community_moderation import visible_posts
        query = visible_posts(query, db)
    if search.strip():
        terms = [getattr(model, field).ilike('%' + search.strip() + '%') for field in searchable]
        if search.strip().isascii() and search.strip().isdigit():
            sid = int(search.strip())
            if sid <= 9223372036854775807:
                terms.append(model.id == sid)
                if module == 'messages':
                    terms.extend([model.sender_id == sid, model.recipient_id == sid])
        query = query.filter(or_(*terms)) if terms else query.filter(model.id == -1)
    total = query.count()
    rows = query.order_by(model.id.desc() if sort == 'newest' else model.id.asc()).offset((page - 1) * limit).limit(limit).all()
    items = []
    for row in rows:
        item = {field: getattr(row, field) for field in fields}
        for field, value in item.items():
            if isinstance(value, datetime):
                item[field] = to_iso_utc(value)
        items.append(item)
    return {"items": items, "total": total, "page": page, "limit": limit, "read_only": True}


@router.delete('/community/posts/{post_id}')
def remove_post(post_id: int, actor=Depends(require_admin), db: Session = Depends(get_db)):
    from community_moderation import PREFIX, post_removed
    if not db.get(models.CommunityPost, post_id):
        raise HTTPException(404, 'Không tìm thấy bài viết.')
    if not post_removed(db, post_id):
        db.add(models.SystemSetting(key=PREFIX + str(post_id), value=str(post_id), description='Bài viết đã được quản trị viên gỡ'))
        db.commit()
        log_security_event('ADMIN_POST_REMOVED', actor.id, {'post_id': post_id})
    return {'status': 'success'}
