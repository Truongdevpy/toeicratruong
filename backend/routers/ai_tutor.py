from typing import Any, Dict, Optional
from fastapi import APIRouter, Body, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
import json
from database import get_db
import models
import schemas
from auth import get_current_user
from rate_limit import require_ai_quota
from timezone_utils import to_iso_utc, format_vn_time
from ai_tutor import answer_tutor_query
from ai_security import sanitize_user_input, validate_ai_output, validate_quiz_data

router = APIRouter(prefix="/api/ai-tutor", tags=["ai-tutor"])


def _safe_json_loads(raw: Optional[str], default: Any) -> Any:
    if not raw:
        return default
    try:
        return json.loads(raw)
    except (ValueError, TypeError):
        return default

@router.post("/chat", dependencies=[Depends(require_ai_quota)])
def chat_with_tutor(
    data: schemas.AITutorChatRequest,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    # 1. Sanitize user input against prompt injection and oversized inputs
    clean_message = sanitize_user_input(data.message, max_length=1000)

    conv = None
    if data.conversation_id:
        conv = db.query(models.AIConversation).filter(
            models.AIConversation.id == data.conversation_id,
            models.AIConversation.user_id == user.id
        ).first()

    if not conv:
        title = clean_message[:30] + "..." if len(clean_message) > 30 else clean_message
        conv = models.AIConversation(user_id=user.id, title=title)
        db.add(conv)
        db.flush()

    # Save sanitized user message
    user_msg = models.AIMessage(
        conversation_id=conv.id,
        sender="user",
        content=clean_message,
        prompt_action=data.action
    )
    db.add(user_msg)

    # Generate tutor answer
    tutor_res = answer_tutor_query(db, user, clean_message, data.action, conversation_id=conv.id)
    raw_reply = tutor_res["reply"]
    raw_quiz = tutor_res.get("quiz_data")

    # 2. Validate AI output to block any dangerous scripts or injected tags
    reply_text = validate_ai_output(raw_reply)
    quiz_data = validate_quiz_data(raw_quiz)

    # Save validated AI message
    ai_msg = models.AIMessage(
        conversation_id=conv.id,
        sender="ai",
        content=reply_text,
        prompt_action=data.action,
        quiz_data=json.dumps(quiz_data) if quiz_data else None
    )
    db.add(ai_msg)
    db.commit()

    return {
        "conversation_id": conv.id,
        "sender": "ai",
        "reply": reply_text,
        "quiz_data": quiz_data,
        "quiz": quiz_data[0] if (quiz_data and len(quiz_data) > 0) else None,
        "ai_used": bool(tutor_res.get("ai_used", True)),
        "provider": tutor_res.get("provider", ""),
        "model": tutor_res.get("model", ""),
        "fallback_reason": tutor_res.get("error", ""),
        "created_at": to_iso_utc(ai_msg.created_at)
    }

@router.get("/conversations")
def get_conversations(
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    convs = db.query(models.AIConversation).filter(
        models.AIConversation.user_id == user.id
    ).order_by(models.AIConversation.updated_at.desc()).limit(50).all()

    conv_ids = [c.id for c in convs]
    last_msg_by_conv: Dict[int, models.AIMessage] = {}
    if conv_ids:
        latest_msg_ids = [
            row[0]
            for row in db.query(func.max(models.AIMessage.id))
            .filter(models.AIMessage.conversation_id.in_(conv_ids))
            .group_by(models.AIMessage.conversation_id)
            .all()
            if row[0] is not None
        ]
        if latest_msg_ids:
            for msg_obj in db.query(models.AIMessage).filter(models.AIMessage.id.in_(latest_msg_ids)).all():
                last_msg_by_conv[msg_obj.conversation_id] = msg_obj

    result = []
    for c in convs:
        last_msg = last_msg_by_conv.get(c.id)

        created_str = format_vn_time(c.created_at, "%d/%m %H:%M") if c.created_at else ""
        result.append({
            "id": c.id,
            "title": c.title,
            "created_at": to_iso_utc(c.created_at),
            "date": created_str,
            "last_message": last_msg.content[:50] + "..." if last_msg else ""
        })
    return {"conversations": result}

@router.get("/conversations/{conv_id}/messages")
def get_conversation_messages(
    conv_id: int,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    conv = db.query(models.AIConversation).filter(
        models.AIConversation.id == conv_id,
        models.AIConversation.user_id == user.id
    ).first()
    if not conv:
        raise HTTPException(status_code=404, detail="Không tìm thấy cuộc hội thoại")

    msgs = list(reversed(
        db.query(models.AIMessage).filter(
            models.AIMessage.conversation_id == conv.id
        ).order_by(models.AIMessage.created_at.desc(), models.AIMessage.id.desc()).limit(200).all()
    ))

    serialized_messages = []
    for m in msgs:
        parsed_quiz = _safe_json_loads(m.quiz_data, None)
        first_quiz = parsed_quiz[0] if isinstance(parsed_quiz, list) and parsed_quiz else None
        serialized_messages.append({
            "id": m.id,
            "sender": m.sender,
            "content": m.content,
            "prompt_action": m.prompt_action,
            "quiz_data": parsed_quiz,
            "quiz": first_quiz,
            "created_at": to_iso_utc(m.created_at)
        })

    return {
        "conversation_id": conv.id,
        "title": conv.title,
        "messages": serialized_messages
    }


@router.post("/conversations")
def create_new_conversation(
    payload: Optional[Dict[str, Any]] = Body(default=None),
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    raw_title = payload.get("title") if isinstance(payload, dict) else None
    title = (str(raw_title).strip() if raw_title is not None else "") or "Cuộc trò chuyện mới"
    conv = models.AIConversation(user_id=user.id, title=title)
    db.add(conv)
    db.commit()
    db.refresh(conv)
    return {
        "status": "success",
        "conversation": {
            "id": conv.id,
            "title": conv.title,
            "created_at": to_iso_utc(conv.created_at)
        }
    }

@router.delete("/conversations/{conv_id}")
def delete_conversation(
    conv_id: int,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    conv = db.query(models.AIConversation).filter(
        models.AIConversation.id == conv_id,
        models.AIConversation.user_id == user.id
    ).first()
    if not conv:
        raise HTTPException(status_code=404, detail="Không tìm thấy cuộc hội thoại")

    db.delete(conv)
    db.commit()
    return {"status": "success", "message": "Đã xóa cuộc hội thoại thành công"}

@router.get("/memory")
def get_deeptutor_memory(
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Returns user cognitive profile and long-term DeepTutor memory trace.
    Inspired by HKUDS DeepTutor architecture.
    """
    p = user.profile
    if not p:
        uid = user.id
        p = models.UserProfile(user_id=uid, target_score=650, current_score=425)
        db.add(p)
        try:
            db.commit()
            db.refresh(p)
        except IntegrityError:
            db.rollback()
            p = db.query(models.UserProfile).filter(models.UserProfile.user_id == uid).first()

    weak_areas = []
    if p.weak_areas:
        try:
            weak_areas = json.loads(p.weak_areas) if isinstance(p.weak_areas, str) and p.weak_areas.startswith("[") else [p.weak_areas]
        except Exception:
            weak_areas = [str(p.weak_areas)]

    strengths = []
    if p.strengths:
        try:
            strengths = json.loads(p.strengths) if isinstance(p.strengths, str) and p.strengths.startswith("[") else [p.strengths]
        except Exception:
            strengths = [str(p.strengths)]

    total_convs = db.query(models.AIConversation).filter(models.AIConversation.user_id == user.id).count()

    return {
        "status": "success",
        "user_id": user.id,
        "full_name": user.full_name or "Học viên",
        "target_score": p.target_score or 650,
        "current_score": p.current_score or 425,
        "weak_areas": weak_areas or ["Part 3 Graphic", "Part 5 Word Form", "Part 7 Double Passages"],
        "strengths": strengths or ["Part 1 Photographs", "Part 5 Basic Grammar"],
        "ai_memory_notes": getattr(p, "ai_memory_notes", "") or "",
        "learning_style": "Socratic Guidance & 5s ETS Trap Analysis",
        "framework": "HKUDS DeepTutor Multi-Turn Socratic AI",
        "total_conversations": total_convs
    }

@router.put("/memory")
def update_deeptutor_memory(
    payload: dict,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Updates persistent cognitive memory (target score, weak areas, custom notes).
    """
    p = user.profile
    if not p:
        uid = user.id
        p = models.UserProfile(user_id=uid)
        db.add(p)
        try:
            db.flush()
        except IntegrityError:
            db.rollback()
            p = db.query(models.UserProfile).filter(models.UserProfile.user_id == uid).first()

    if "target_score" in payload and payload["target_score"] is not None:
        raw_ts = payload["target_score"]
        if isinstance(raw_ts, bool):
            raise HTTPException(status_code=400, detail="Điểm mục tiêu phải là số nguyên từ 10 đến 990.")
        try:
            ts_val = int(raw_ts)
        except (ValueError, TypeError, OverflowError):
            raise HTTPException(status_code=400, detail="Điểm mục tiêu phải là số nguyên từ 10 đến 990.")
        if not 10 <= ts_val <= 990:
            raise HTTPException(status_code=400, detail="Điểm mục tiêu phải từ 10 đến 990.")
        p.target_score = ts_val

    if "weak_areas" in payload:
        wa = payload["weak_areas"]
        if wa is None:
            p.weak_areas = json.dumps([], ensure_ascii=False)
        elif isinstance(wa, list):
            cleaned_wa = [w.strip()[:120] for w in wa if isinstance(w, str) and w.strip()][:20]
            p.weak_areas = json.dumps(cleaned_wa, ensure_ascii=False)
        elif isinstance(wa, str):
            cleaned_wa = [w.strip()[:120] for w in wa.split(",") if w.strip()][:20]
            p.weak_areas = json.dumps(cleaned_wa, ensure_ascii=False)
        else:
            raise HTTPException(status_code=400, detail="weak_areas phải là danh sách hoặc chuỗi ký tự.")

    if "ai_memory_notes" in payload:
        raw_notes = payload["ai_memory_notes"]
        if raw_notes is not None and not isinstance(raw_notes, str):
            raise HTTPException(status_code=400, detail="ai_memory_notes phải là chuỗi ký tự.")
        p.ai_memory_notes = (raw_notes or "").strip()[:4000]

    db.commit()
    return {
        "status": "success",
        "message": "Đã lưu trí nhớ DeepTutor thành công!",
        "memory": {
            "target_score": p.target_score,
            "weak_areas": _safe_json_loads(p.weak_areas, []),
            "ai_memory_notes": p.ai_memory_notes
        }
    }

@router.delete("/memory/reset")
def reset_deeptutor_memory(
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    p = user.profile
    if p:
        p.ai_memory_notes = ""
        p.weak_areas = json.dumps(["Part 3 Graphic", "Part 5 Word Form", "Part 7 Double Passages"], ensure_ascii=False)
        db.commit()
    return {"status": "success", "message": "Đã làm mới trí nhớ DeepTutor về trạng thái mặc định"}
