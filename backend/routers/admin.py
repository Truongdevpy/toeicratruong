from services.vip_email import get_email_db, send_vip_email_after_commit
import os
from timezone_utils import utc_now, format_vn_time, format_vn_datetime, to_iso_utc, VN_TIMEZONE, to_naive_utc, to_vn_datetime
from datetime import datetime, timedelta
from fastapi import APIRouter, Depends, Query, HTTPException, status, Body
from sqlalchemy.orm import Session, joinedload
from typing import Optional, Dict, Any
import json
import logging
import threading

logger = logging.getLogger(__name__)
import math
import uuid
from database import get_db
import models
import schemas
from sqlalchemy import func, or_
from typing import Literal
from auth import require_admin, is_user_vip_active
from ai_review_status import PENDING_REVIEW_STATUSES, pending_ai_review_count
from admin_payment_reporting import COMPLETED_PAYMENT_STATUSES, completed_payment_filter, payment_revenue_date, payment_revenue_series
from security import log_security_event
from public_urls import public_base_url

router = APIRouter(prefix="/api/admin", tags=["admin"], dependencies=[Depends(require_admin)])
from routers.admin_control import router as control_router

def _safe_int_param(val: Any, default: Optional[int], field_label: str) -> int:
    if val is None or (isinstance(val, str) and not val.strip()):
        if default is not None:
            return default
        raise HTTPException(status_code=400, detail=f"Giá trị '{field_label}' không hợp lệ.")
    if isinstance(val, bool):
        raise HTTPException(status_code=400, detail=f"Giá trị '{field_label}' phải là số nguyên.")
    try:
        parsed = int(val)
    except (ValueError, TypeError, OverflowError):
        raise HTTPException(status_code=400, detail=f"Giá trị '{field_label}' phải là số nguyên.")
    if parsed < -9223372036854775808 or parsed > 9223372036854775807:
        raise HTTPException(status_code=400, detail=f"Giá trị '{field_label}' vượt quá giới hạn cho phép.")
    return parsed


def _guard_admin_transition(db, actor, target, *, role=None, active=None):
    removes_admin = target.role == "admin" and (role is not None and role != "admin" or active is False)
    if target.id == actor.id and (removes_admin or active is False):
        raise HTTPException(status_code=400, detail="Không thể tự khóa hoặc hạ quyền quản trị.")
    if removes_admin and target.is_active:
        others = db.query(models.User).filter(models.User.role == "admin", models.User.is_active.is_(True), models.User.id != target.id).count()
        if not others:
            raise HTTPException(status_code=400, detail="Không thể vô hiệu hóa quản trị viên cuối cùng.")

@router.get("/metrics")
def get_admin_metrics(
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """
    Returns system and edtech platform metrics. Protected by require_admin.
    """
    return {
        "total_users": db.query(models.User).count(),
        "total_questions": db.query(models.CachedQuestion).count(),
        "total_vocab_words": db.query(models.CachedVocab).count(),
        "total_grammar_topics": db.query(models.CachedGrammarTopic).count(),
        "pending_ai_reviews": pending_ai_review_count(db),
        "pending_feedbacks": db.query(models.Feedback).filter(models.Feedback.status == "pending").count(),
        "approved_ai_questions": db.query(models.AIReviewQuestion).filter(
            models.AIReviewQuestion.status == "approved"
        ).count(),
    }

@router.get("/users")
def list_users(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    search: Optional[str] = Query(None),
    role: Optional[Literal["student", "vip", "admin"]] = Query(None),
    active: Optional[bool] = Query(None),
    sort: Literal["newest", "oldest", "name", "email"] = Query("newest"),
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """
    Lists users with pagination bounds to prevent resource exhaustion.
    """
    query = db.query(models.User)
    if search:
        s = f"%{search.strip().lower()}%"
        conditions = [models.User.email.ilike(s), models.User.full_name.ilike(s)]
        if search.strip().isascii() and search.strip().isdigit():
            sid = int(search.strip())
            if sid <= 9223372036854775807:
                conditions.append(models.User.id == sid)
        query = query.filter(or_(*conditions))
    if role is not None:
        query = query.filter(models.User.role == role)
    if active is not None:
        query = query.filter(models.User.is_active == active)

    total = query.count()
    role_counts = dict(query.with_entities(models.User.role, func.count(models.User.id)).group_by(models.User.role).all())
    ordering = {"newest": models.User.created_at.desc(), "oldest": models.User.created_at.asc(), "name": models.User.full_name.asc(), "email": models.User.email.asc()}
    users = query.options(joinedload(models.User.profile)).order_by(ordering[sort], models.User.id.asc()).offset((page - 1) * limit).limit(limit).all()

    return {
        "total": total,
        "role_counts": role_counts,
        "page": page,
        "limit": limit,
        "users": [
            {
                "id": u.id,
                "email": u.email,
                "full_name": u.full_name,
                "role": u.role,
                "is_active": getattr(u, "is_active", True),
                "avatar_url": u.avatar_url,
                "target_score": u.profile.target_score if u.profile and u.profile.target_score else 650,
                "current_score": u.profile.current_score if u.profile and u.profile.current_score else 0,
                "streak_days": u.profile.streak_days if u.profile and u.profile.streak_days else 0,
                "created_at": format_vn_datetime(u.created_at) if u.created_at else ""
            }
            for u in users
        ]
    }

@router.patch("/users/{user_id}/role")
def change_user_role(
    user_id: int,
    payload: dict,
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """
    Admin Self-Protection (Section 2 & 3):
    An admin CANNOT demote or change the role of their own account.
    """
    if user_id == admin.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Không thể tự thay đổi vai trò hoặc giáng cấp tài khoản quản trị của chính mình (Admin self-protection rule)"
        )

    target_user = db.query(models.User).filter(models.User.id == user_id).first()
    if not target_user:
        raise HTTPException(status_code=404, detail="Không tìm thấy người dùng")

    new_role = payload.get("role")
    if new_role not in ["student", "vip", "admin"]:
        raise HTTPException(status_code=400, detail="Vai trò không hợp lệ (student, vip hoặc admin)")

    _guard_admin_transition(db, admin, target_user, role=new_role)
    target_user.role = new_role
    # Invalidate existing tokens of the target user so privilege change is immediate
    target_user.token_version = (target_user.token_version or 1) + 1
    db.commit()

    log_security_event("ADMIN_ROLE_CHANGE", admin.id, {"target_user_id": user_id, "new_role": new_role})
    return {"status": "success", "message": f"Đã cập nhật vai trò người dùng thành '{new_role}'"}

@router.post("/users/{user_id}/status")
def toggle_user_status(
    user_id: int,
    payload: dict,
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """
    Admin Self-Protection (Section 2):
    An admin CANNOT lock or suspend their own account.
    """
    if user_id == admin.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Không thể tự khóa hoặc đình chỉ tài khoản của chính mình (Admin self-protection rule)"
        )

    target_user = db.query(models.User).filter(models.User.id == user_id).first()
    if not target_user:
        raise HTTPException(status_code=404, detail="Không tìm thấy người dùng")

    if not isinstance(payload.get("is_active"), bool):
        raise HTTPException(status_code=400, detail="Trạng thái phải là boolean.")
    is_active = payload["is_active"]
    _guard_admin_transition(db, admin, target_user, active=is_active)
    target_user.is_active = is_active
    if not is_active:
        # Revoke tokens immediately
        target_user.token_version = (target_user.token_version or 1) + 1

    db.commit()
    log_security_event("ADMIN_STATUS_CHANGE", admin.id, {"target_user_id": user_id, "is_active": is_active})
    return {"status": "success", "message": f"Đã cập nhật trạng thái người dùng (is_active={is_active})"}

@router.delete("/users/{user_id}")
def delete_user(
    user_id: int,
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """
    Admin Self-Protection (Section 2):
    An admin CANNOT delete their own account.
    """
    if user_id == admin.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Không thể tự xóa tài khoản của chính mình (Admin self-protection rule)"
        )

    target_user = db.query(models.User).filter(models.User.id == user_id).first()
    if not target_user:
        raise HTTPException(status_code=404, detail="Không tìm thấy người dùng")

    _guard_admin_transition(db, admin, target_user, active=False)
    target_user.is_active = False
    target_user.token_version = (target_user.token_version or 1) + 1
    db.commit()

    log_security_event("ADMIN_USER_DEACTIVATED", admin.id, {"target_user_id": user_id})
    return {"status": "success", "message": "Đã vô hiệu hóa tài khoản người dùng"}


@router.put("/users/{user_id}")
def update_user_details(
    user_id: int,
    payload: dict,
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    target_user = db.query(models.User).filter(models.User.id == user_id).first()
    if not target_user:
        raise HTTPException(status_code=404, detail="Không tìm thấy người dùng")

    if "role" in payload and payload["role"] not in ("student", "vip", "admin"):
        raise HTTPException(status_code=400, detail="Vai trò không hợp lệ.")
    if "is_active" in payload and not isinstance(payload["is_active"], bool):
        raise HTTPException(status_code=400, detail="Trạng thái phải là boolean.")
    _guard_admin_transition(db, admin, target_user, role=payload.get("role"), active=payload.get("is_active"))
    validated_target_score: Optional[int] = None
    if "target_score" in payload:
        if isinstance(payload["target_score"], bool):
            raise HTTPException(status_code=400, detail="Điểm mục tiêu phải từ 0 đến 990.")
        try:
            validated_target_score = int(payload["target_score"])
            if not 0 <= validated_target_score <= 990:
                raise ValueError()
        except (ValueError, TypeError, OverflowError):
            raise HTTPException(status_code=400, detail="Điểm mục tiêu phải từ 0 đến 990.")

    if "full_name" in payload and payload["full_name"] is not None:
        if not isinstance(payload["full_name"], str):
            raise HTTPException(status_code=400, detail="Họ tên phải là chuỗi ký tự.")
        cleaned_name = payload["full_name"].strip()
        if cleaned_name:
            target_user.full_name = cleaned_name

    if "role" in payload:
        new_role = payload["role"]
        if new_role in ["student", "vip", "admin"]:
            if user_id == admin.id and new_role != "admin":
                raise HTTPException(status_code=400, detail="Không thể tự giáng cấp tài khoản quản trị của chính mình.")
            target_user.role = new_role
            target_user.token_version = (target_user.token_version or 1) + 1

    if "is_active" in payload:
        is_active = bool(payload["is_active"])
        if user_id == admin.id and not is_active:
            raise HTTPException(status_code=400, detail="Không thể tự khóa tài khoản quản trị của chính mình.")
        target_user.is_active = is_active
        if not is_active:
            target_user.token_version = (target_user.token_version or 1) + 1

    if validated_target_score is not None:
        if target_user.profile:
            target_user.profile.target_score = validated_target_score
        else:
            p = models.UserProfile(user_id=target_user.id, target_score=validated_target_score, current_score=0)
            db.add(p)

    if "password" in payload and str(payload["password"]).strip():
        raise HTTPException(status_code=400, detail="Đặt lại mật khẩu cần luồng reset link có hạn; chưa kết nối.")

    db.commit()
    db.refresh(target_user)
    log_security_event("ADMIN_USER_UPDATED", admin.id, {"target_user_id": user_id})

    return {
        "status": "success",
        "message": f"Đã cập nhật thông tin người dùng '{target_user.full_name}' thành công!",
        "user": {
            "id": target_user.id,
            "email": target_user.email,
            "full_name": target_user.full_name,
            "role": target_user.role,
            "is_active": target_user.is_active,
            "target_score": target_user.profile.target_score if target_user.profile else 650,
            "current_score": target_user.profile.current_score if target_user.profile else 0,
            "streak_days": target_user.profile.streak_days if target_user.profile else 0
        }
    }


@router.post("/users")
def create_new_user(
    payload: dict,
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    raw_email = payload.get("email")
    raw_full_name = payload.get("full_name")
    raw_role = payload.get("role")
    raw_password_val = payload.get("password")
    for field_val, field_msg in (
        (raw_email, "Email phải là chuỗi ký tự."),
        (raw_full_name, "Họ tên phải là chuỗi ký tự."),
        (raw_password_val, "Mật khẩu phải là chuỗi ký tự."),
    ):
        if field_val is not None and not isinstance(field_val, str):
            raise HTTPException(status_code=400, detail=field_msg)
    if raw_role is not None and not isinstance(raw_role, str):
        raise HTTPException(status_code=400, detail="Vai trò không hợp lệ.")
    email = (raw_email or "").strip().lower()
    full_name = (raw_full_name or "").strip()
    role = (raw_role or "student").strip().lower()
    raw_password = (raw_password_val or "").strip()
    raw_target = payload.get("target_score", 650)
    if isinstance(raw_target, bool):
        raise HTTPException(status_code=400, detail="Điểm mục tiêu phải từ 0 đến 990.")
    try:
        target_score = int(raw_target)
        if not 0 <= target_score <= 990:
            raise ValueError()
    except (ValueError, TypeError, OverflowError):
        raise HTTPException(status_code=400, detail="Điểm mục tiêu phải từ 0 đến 990.")

    if not email or "@" not in email:
        raise HTTPException(status_code=400, detail="Vui lòng cung cấp email hợp lệ.")
    if not full_name:
        raise HTTPException(status_code=400, detail="Vui lòng cung cấp họ và tên học viên.")
    if role not in ["student", "vip", "admin"]:
        raise HTTPException(status_code=400, detail="Vai trò không hợp lệ.")

    if len(raw_password) < 8:
        raise HTTPException(status_code=400, detail="Mật khẩu khởi tạo cần ít nhất 8 ký tự.")
    existing = db.query(models.User).filter(func.lower(models.User.email) == email).first()
    if existing:
        raise HTTPException(status_code=400, detail="Email này đã được đăng ký trong hệ thống.")

    import auth
    new_user = models.User(
        email=email,
        full_name=full_name,
        role=role,
        password_hash=auth.hash_password(raw_password),
        is_active=True,
        token_version=1
    )
    db.add(new_user)
    db.flush()

    prof = models.UserProfile(
        user_id=new_user.id,
        target_score=target_score,
        current_score=0,
        streak_days=0
    )
    db.add(prof)
    db.commit()

    log_security_event("ADMIN_CREATE_USER", admin.id, {"new_user_id": new_user.id, "email": email, "role": role})

    return {
        "status": "success",
        "message": f"Đã tạo tài khoản {full_name} ({role.upper()}) thành công!",
        "user": {
            "id": new_user.id,
            "email": new_user.email,
            "full_name": new_user.full_name,
            "role": new_user.role,
            "is_active": True,
            "target_score": target_score,
            "current_score": 0,
            "streak_days": 0
        }
    }

@router.get("/ai-review-queue")
def get_ai_review_queue(
    status: str = Query("all"),
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=100),
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    query = db.query(models.AIReviewQuestion)
    if status != "all":
        query = query.filter(models.AIReviewQuestion.status.in_(PENDING_REVIEW_STATUSES) if status in PENDING_REVIEW_STATUSES
                             else models.AIReviewQuestion.status == status)

    total = query.count()
    items = query.order_by(models.AIReviewQuestion.created_at.desc()).offset((page - 1) * limit).limit(limit).all()
    return {
        "total": total,
        "page": page,
        "limit": limit,
        "items": [
            {
                "id": q.id,
                "skill": q.skill,
                "topic": q.topic,
                "difficulty": q.difficulty,
                "question_text": q.question_text,
                "option_a": q.option_a,
                "option_b": q.option_b,
                "option_c": q.option_c,
                "option_d": q.option_d,
                "correct_answer": q.correct_answer,
                "explanation": q.explanation,
                "status": q.status,
                "created_at": format_vn_datetime(q.created_at) if q.created_at else ""
            }
            for q in items
        ]
    }

@router.post("/ai-review-queue/{item_id}/action")
def update_ai_question_status(
    item_id: int,
    data: dict,
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    item = db.query(models.AIReviewQuestion).filter(models.AIReviewQuestion.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Không tìm thấy câu hỏi trong hàng đợi")

    action = data.get("action")
    if action not in ["approve", "reject"]:
        raise HTTPException(status_code=400, detail="Hành động không hợp lệ (approve hoặc reject)")

    item.status = "approved" if action == "approve" else "rejected"
    if action == "approve":
        from admin_question_service import validate_review
        validate_review(item)
    db.commit()

    log_security_event("AI_QUESTION_REVIEW", admin.id, {"question_id": item_id, "action": action})
    return {"status": "success", "new_status": item.status}

@router.post("/generate-ai-question")
def generate_ai_question(
    data: schemas.AIQuestionGenRequest,
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    from admin_question_service import generate_review
    return generate_review(data, admin, db)


@router.post("/ai-review-queue/{item_id}/add-to-practice")
def add_ai_question_to_practice(
    item_id: int,
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    item = db.query(models.AIReviewQuestion).filter(models.AIReviewQuestion.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="AI question not found")
    if item.status == "rejected":
        raise HTTPException(status_code=409, detail="Rejected AI questions cannot be added to practice")

    from admin_question_service import add_review_to_practice, restore_practice_file
    result = add_review_to_practice(item, PRACTICE_DIR)
    previous_file = result.pop("previous_file", None)
    old_status = item.status
    item.status = "approved"
    try:
        db.commit()
    except Exception as exc:
        db.rollback()
        if previous_file is not None:
            try:
                restore_practice_file(PRACTICE_DIR, previous_file)
            except OSError:
                raise HTTPException(status_code=500, detail="Database save failed and practice bank rollback also failed") from exc
        item.status = old_status
        raise HTTPException(status_code=500, detail="Could not approve the question for practice") from exc

    try:
        from routers import practice as _practice_mod
        _practice_mod.invalidate_part_cache(5)
    except Exception as exc:
        logger.warning("Admin cache/profile fallback (line 473): %s", exc)

    log_security_event("AI_QUESTION_ADDED_TO_PRACTICE", admin.id, {
        "question_id": item_id,
        "practice_question_id": result["question_id"],
        "level": result["level"],
    })
    return {
        "status": "success",
        "message": "Question added to TOEIC Reading practice.",
        **result,
    }


@router.post("/ai-review-queue/batch-add-to-practice")
def batch_add_ai_questions_to_practice(
    data: dict,
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    question_ids = data.get("question_ids") or []
    if not isinstance(question_ids, list) or not question_ids:
        raise HTTPException(status_code=400, detail="Danh sách question_ids không hợp lệ")

    from admin_question_service import add_review_to_practice, restore_practice_file

    results = []
    added_ids = []
    already_added_ids = []
    failed_ids = []
    cache_dirty = False

    items_by_id = (
        {
            row.id: row
            for row in db.query(models.AIReviewQuestion)
            .filter(models.AIReviewQuestion.id.in_(question_ids))
            .limit(500)
            .all()
        }
        if question_ids
        else {}
    )
    for qid in question_ids:
        item = items_by_id.get(qid)
        if not item or item.status == "rejected":
            failed_ids.append(qid)
            continue
        previous_file = None
        old_status = item.status
        try:
            res = add_review_to_practice(item, PRACTICE_DIR)
            previous_file = res.pop("previous_file", None)
            item.status = "approved"
            db.commit()
            cache_dirty = True
            if res.get("already_added"):
                already_added_ids.append(qid)
            else:
                added_ids.append(qid)
            results.append({"id": qid, "status": "success", **res})
            log_security_event("AI_QUESTION_ADDED_TO_PRACTICE", admin.id, {
                "question_id": qid,
                "practice_question_id": res.get("question_id"),
                "level": res.get("level"),
            })
        except Exception:
            db.rollback()
            item.status = old_status
            if previous_file is not None:
                try:
                    restore_practice_file(PRACTICE_DIR, previous_file)
                except OSError:
                    pass
            failed_ids.append(qid)

    if cache_dirty:
        try:
            from routers import practice as _practice_mod
            _practice_mod.invalidate_part_cache(5)
        except Exception as exc:
            logger.warning("Admin cache/profile fallback (line 553): %s", exc)

    return {
        "status": "success",
        "total": len(question_ids),
        "added_count": len(added_ids),
        "already_added_count": len(already_added_ids),
        "failed_count": len(failed_ids),
        "added_ids": added_ids,
        "already_added_ids": already_added_ids,
        "failed_ids": failed_ids,
        "results": results,
    }

# -------------------------------------------------------------
# Study Groups Management (Group A)
# -------------------------------------------------------------
@router.get("/groups")
def list_admin_study_groups(
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=100),
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    query = db.query(models.StudyGroup).order_by(models.StudyGroup.created_at.desc())
    total = query.count()
    items = query.offset((page - 1) * limit).limit(limit).all()
    return {
        "total": total,
        "page": page,
        "limit": limit,
        "groups": [
            {
                "id": g.id,
                "name": g.name,
                "description": g.description,
                "target_score": g.target_score,
                "members_count": g.members_count,
                "active_online": g.active_online,
                "schedule_info": g.schedule_info,
                "is_active": g.is_active,
                "created_at": format_vn_time(g.created_at, "%d/%m/%Y") if g.created_at else ""
            }
            for g in items
        ]
    }

@router.post("/groups")
def create_admin_study_group(
    payload: dict,
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    raw_name = payload.get("name")
    if raw_name is not None and not isinstance(raw_name, str):
        raise HTTPException(status_code=400, detail="Tên nhóm học phải là chuỗi ký tự")
    name = (raw_name or "").strip()
    if not name:
        raise HTTPException(status_code=400, detail="Tên nhóm học không được để trống")
    for sfield in ("description", "target_score", "schedule_info"):
        if payload.get(sfield) is not None and not isinstance(payload.get(sfield), str):
            raise HTTPException(status_code=400, detail=f"Trường '{sfield}' phải là chuỗi ký tự")

    new_group = models.StudyGroup(
        name=name,
        description=(payload.get("description") or "").strip(),
        target_score=(payload.get("target_score") or "500-650+").strip(),
        members_count=max(0, _safe_int_param(payload.get("members_count"), 1, "members_count")),
        active_online=max(0, _safe_int_param(payload.get("active_online"), 1, "active_online")),
        schedule_info=(payload.get("schedule_info") or "").strip(),
        creator_id=admin.id,
        is_active=True
    )
    db.add(new_group)
    db.commit()
    db.refresh(new_group)

    # Add creator admin to group members
    existing_mem = db.query(models.StudyGroupMember).filter(
        models.StudyGroupMember.group_id == new_group.id,
        models.StudyGroupMember.user_id == admin.id
    ).first()
    if not existing_mem:
        db.add(models.StudyGroupMember(group_id=new_group.id, user_id=admin.id, role="admin"))
        db.commit()

    log_security_event("ADMIN_CREATE_STUDY_GROUP", admin.id, {"group_id": new_group.id, "name": new_group.name})
    return {
        "status": "success",
        "message": f"Đã tạo nhóm học '{new_group.name}' thành công",
        "group": {
            "id": new_group.id,
            "name": new_group.name,
            "target_score": new_group.target_score,
            "members_count": new_group.members_count
        }
    }

@router.put("/groups/{group_id}")
def update_admin_study_group(
    group_id: int,
    payload: dict,
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    grp = db.query(models.StudyGroup).filter(models.StudyGroup.id == group_id).first()
    if not grp:
        raise HTTPException(status_code=404, detail="Nhóm học không tồn tại")

    if "name" in payload and payload["name"] is not None:
        if not isinstance(payload["name"], str):
            raise HTTPException(status_code=400, detail="Tên nhóm học phải là chuỗi ký tự")
        cleaned_gname = payload["name"].strip()
        if cleaned_gname:
            grp.name = cleaned_gname
    if "description" in payload and payload["description"] is not None:
        if not isinstance(payload["description"], str):
            raise HTTPException(status_code=400, detail="Trường 'description' phải là chuỗi ký tự")
        grp.description = payload["description"]
    if "target_score" in payload and payload["target_score"] is not None:
        if not isinstance(payload["target_score"], str):
            raise HTTPException(status_code=400, detail="Trường 'target_score' phải là chuỗi ký tự")
        grp.target_score = payload["target_score"]
    if "members_count" in payload and payload["members_count"] is not None:
        grp.members_count = max(0, _safe_int_param(payload["members_count"], None, "members_count"))
    if "active_online" in payload and payload["active_online"] is not None:
        grp.active_online = max(0, _safe_int_param(payload["active_online"], None, "active_online"))
    if "schedule_info" in payload and payload["schedule_info"] is not None:
        if not isinstance(payload["schedule_info"], str):
            raise HTTPException(status_code=400, detail="Trường 'schedule_info' phải là chuỗi ký tự")
        grp.schedule_info = payload["schedule_info"]
    if "is_active" in payload:
        if not isinstance(payload["is_active"], bool):
            raise HTTPException(status_code=400, detail="Trường 'is_active' phải là boolean")
        grp.is_active = payload["is_active"]

    db.commit()
    log_security_event("ADMIN_UPDATE_STUDY_GROUP", admin.id, {"group_id": grp.id})
    return {"status": "success", "message": f"Đã cập nhật thông tin nhóm '{grp.name}'"}

@router.delete("/groups/{group_id}")
def delete_admin_study_group(
    group_id: int,
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    grp = db.query(models.StudyGroup).filter(models.StudyGroup.id == group_id).first()
    if not grp:
        raise HTTPException(status_code=404, detail="Nhóm học không tồn tại")

    grp_name = grp.name
    db.delete(grp)
    db.commit()

    log_security_event("ADMIN_DELETE_STUDY_GROUP", admin.id, {"group_id": group_id, "name": grp_name})
    return {"status": "success", "message": f"Đã xóa nhóm học '{grp_name}'"}


# -------------------------------------------------------------
# Gemini AI Multi-Key Pool Management
# -------------------------------------------------------------
from gemini_pool import gemini_pool

@router.get("/gemini-keys")
def get_gemini_keys_status(
    admin: models.User = Depends(require_admin)
):
    """Lists configured Gemini API keys with status and latency metrics."""
    return {
        "status": "success",
        "keys": gemini_pool.get_keys_status(),
        "total_keys": len(gemini_pool.trackers),
        "active_models": gemini_pool.models_priority
    }

@router.post("/gemini-keys")
def update_gemini_keys(
    payload: dict,
    admin: models.User = Depends(require_admin)
):
    """Adds or updates Gemini API keys in the key pool and persists to environment."""
    raw_keys = payload.get("keys") if payload.get("keys") is not None else payload.get("key")
    if isinstance(raw_keys, list):
        if not all(isinstance(k, str) for k in raw_keys):
            raise HTTPException(status_code=400, detail="Danh sách Gemini API key phải là chuỗi ký tự.")
        raw_keys = ",".join(k.strip() for k in raw_keys if k.strip())
    elif raw_keys is None:
        raw_keys = ""
    elif not isinstance(raw_keys, str):
        raise HTTPException(status_code=400, detail="Gemini API key phải là chuỗi ký tự hoặc danh sách chuỗi.")
    if not raw_keys.strip():
        raise HTTPException(status_code=400, detail="Vui lòng cung cấp ít nhất một Gemini API key hợp lệ.")

    count = gemini_pool.set_keys(raw_keys)
    log_security_event("ADMIN_UPDATE_GEMINI_KEYS", admin.id, {"key_count": count})
    return {
        "status": "success",
        "message": f"Đã cập nhật cấu hình thành công! Hệ thống hiện có {count} Gemini API key trong pool load balancing.",
        "keys": gemini_pool.get_keys_status()
    }

@router.post("/gemini-keys/add")
def add_gemini_key(payload: dict, admin: models.User = Depends(require_admin)):
    raw_key = payload.get("key")
    if raw_key is not None and not isinstance(raw_key, str):
        raise HTTPException(status_code=400, detail="Gemini API key phải là chuỗi ký tự.")
    key = (raw_key or "").strip()
    if not key:
        raise HTTPException(status_code=400, detail="Vui lòng nhập Gemini API key.")
    count = gemini_pool.add_key(key)
    log_security_event("ADMIN_ADD_GEMINI_KEY", admin.id, {"key_count": count})
    return {"status": "success", "message": "Đã thêm API key vào pool.", "keys": gemini_pool.get_keys_status()}

@router.put("/gemini-keys/{key_id}")
def replace_gemini_key(key_id: int, payload: dict, admin: models.User = Depends(require_admin)):
    raw_key = payload.get("key")
    if raw_key is not None and not isinstance(raw_key, str):
        raise HTTPException(status_code=400, detail="Gemini API key phải là chuỗi ký tự.")
    key = (raw_key or "").strip()
    if not key:
        raise HTTPException(status_code=400, detail="Vui lòng nhập Gemini API key mới.")
    if not gemini_pool.replace_key(key_id, key):
        raise HTTPException(status_code=404, detail="Không tìm thấy API key cần cập nhật.")
    log_security_event("ADMIN_REPLACE_GEMINI_KEY", admin.id, {"key_id": key_id})
    return {"status": "success", "message": "Đã cập nhật API key.", "keys": gemini_pool.get_keys_status()}

@router.post("/gemini-keys/test")
def test_gemini_connection(
    payload: Optional[dict] = Body(default=None),
    admin: models.User = Depends(require_admin)
):
    """Tests connectivity to Google Gemini API using active pool or a specified key."""
    if payload is not None and not isinstance(payload, dict):
        raise HTTPException(status_code=400, detail="Payload không hợp lệ.")
    raw_key_id = payload.get("key_id") if payload else None
    raw_key = payload.get("key") if payload else None
    if raw_key is not None and not isinstance(raw_key, str):
        raise HTTPException(status_code=400, detail="Gemini API key phải là chuỗi ký tự.")
    parsed_key_id = _safe_int_param(raw_key_id, None, "key_id") if raw_key_id is not None else None
    result = gemini_pool.test_key_by_id(parsed_key_id) if parsed_key_id is not None else gemini_pool.test_connection(raw_key)
    log_security_event('ADMIN_TEST_GEMINI_KEY', admin.id, {'key_id': parsed_key_id, 'status': str(result.get('status', 'unknown'))})
    return result

@router.delete("/gemini-keys")
def delete_gemini_key(
    payload: dict,
    admin: models.User = Depends(require_admin)
):
    """Deletes a specific key from the pool by identifier or index."""
    raw_target = payload.get("key_id") if payload.get("key_id") is not None else payload.get("key")
    if isinstance(raw_target, (bool, dict, list)):
        raise HTTPException(status_code=400, detail="Mã nhận diện API key không hợp lệ.")
    target = str(raw_target or "").strip()
    if not target:
        raise HTTPException(status_code=400, detail="Thiếu mã nhận diện API key cần xóa")

    success = gemini_pool.delete_key(target)
    if not success:
        raise HTTPException(status_code=404, detail="Không tìm thấy API key cần xóa")

    logged_key_id = int(target) if (target.isascii() and target.isdigit() and len(target) <= 19 and int(target) <= 9223372036854775807) else None
    log_security_event("ADMIN_DELETE_GEMINI_KEY", admin.id, {"key_id": logged_key_id})
    return {
        "status": "success",
        "message": "Đã xóa API key khỏi cấu hình hệ thống!",
        "keys": gemini_pool.get_keys_status()
    }


@router.post("/gemini-models")
def update_gemini_models(
    payload: dict,
    admin: models.User = Depends(require_admin)
):
    """Updates the active model list and priority order in Gemini key pool."""
    models_list = payload.get("models")
    if isinstance(models_list, list) and models_list:
        clean_models = [str(m).strip() for m in models_list if str(m).strip()]
        if clean_models:
            gemini_pool.models_priority = clean_models
            log_security_event('ADMIN_UPDATE_GEMINI_MODELS', admin.id, {'model_count': len(clean_models), 'changed_fields': ['models_priority']})
            return {
                "status": "success",
                "message": f"Đã lưu cấu hình {len(clean_models)} mô hình Gemini thành công!",
                "models": gemini_pool.models_priority
            }
    raise HTTPException(status_code=400, detail="Vui lòng cung cấp danh sách mô hình hợp lệ.")


# -------------------------------------------------------------
# Unified Multi-Provider AI (Gemini, Groq, OpenRouter, Cerebras)
# -------------------------------------------------------------
from gemini_pool import PROVIDER_CONFIGS

@router.get("/ai-providers")
def get_all_ai_providers_status(
    admin: models.User = Depends(require_admin)
):
    """Returns comprehensive status of all free/integrated AI providers, keys, and models."""
    return {
        "status": "success",
        **gemini_pool.get_all_providers_status()
    }

@router.post("/ai-providers/settings")
def update_ai_provider_settings(
    payload: dict,
    admin: models.User = Depends(require_admin)
):
    """Updates the primary provider, failover chain, and active models per provider."""
    primary = payload.get("primary_provider")
    if primary is not None:
        if not isinstance(primary, str) or primary not in PROVIDER_CONFIGS:
            raise HTTPException(status_code=400, detail="primary_provider không hợp lệ.")

    failover = payload.get("failover_order")
    active_models = payload.get("active_models")
    gemini_pool.update_provider_settings(
        primary_provider=primary,
        failover_order=failover if isinstance(failover, list) else None,
        active_models=active_models if isinstance(active_models, dict) else None,
    )

    log_security_event("ADMIN_UPDATE_AI_SETTINGS", admin.id, {
        "primary": gemini_pool.primary_provider,
        "failover": gemini_pool.failover_order
    })
    return {
        "status": "success",
        "message": f"Đã lưu cấu hình AI thành công (Mô hình chính: {gemini_pool.primary_provider.upper()})!",
        **gemini_pool.get_all_providers_status()
    }

@router.post("/ai-providers/{provider}/keys")
def add_ai_provider_key(
    provider: str,
    payload: dict,
    admin: models.User = Depends(require_admin)
):
    """Adds a key or replaces/sets keys for a specific AI provider."""
    if provider not in PROVIDER_CONFIGS:
        raise HTTPException(status_code=400, detail=f"Nhà cung cấp {provider} không được hỗ trợ.")

    raw_key = payload.get("key") if payload.get("key") is not None else payload.get("keys")
    if raw_key is not None and not isinstance(raw_key, str):
        raise HTTPException(status_code=400, detail="API key phải là chuỗi ký tự.")
    key = (raw_key or "").strip()
    if not key:
        raise HTTPException(status_code=400, detail="Vui lòng nhập API key.")

    count = gemini_pool.add_provider_key(provider, key)
    log_security_event("ADMIN_ADD_AI_KEY", admin.id, {"provider": provider, "count": count})
    return {
        "status": "success",
        "message": f"Đã thêm key cho {PROVIDER_CONFIGS[provider]['name']} thành công!",
        "provider": provider,
        "keys": gemini_pool.get_provider_keys_status(provider)
    }

@router.delete("/ai-providers/{provider}/keys")
def delete_ai_provider_key(
    provider: str,
    payload: dict,
    admin: models.User = Depends(require_admin)
):
    """Deletes a key from a specific AI provider."""
    if provider not in PROVIDER_CONFIGS:
        raise HTTPException(status_code=400, detail=f"Nhà cung cấp {provider} không được hỗ trợ.")

    raw_target = payload.get("key_id") if payload.get("key_id") is not None else payload.get("key")
    if isinstance(raw_target, (bool, dict, list)):
        raise HTTPException(status_code=400, detail="Mã nhận diện API key không hợp lệ.")
    target = str(raw_target or "").strip()
    if not target:
        raise HTTPException(status_code=400, detail="Thiếu mã nhận diện API key cần xóa")

    success = gemini_pool.delete_provider_key(provider, target)
    if not success:
        raise HTTPException(status_code=404, detail="Không tìm thấy API key cần xóa")

    log_security_event("ADMIN_DELETE_AI_KEY", admin.id, {"provider": provider, "target": target})
    return {
        "status": "success",
        "message": f"Đã xóa API key của {PROVIDER_CONFIGS[provider]['name']}!",
        "provider": provider,
        "keys": gemini_pool.get_provider_keys_status(provider)
    }

@router.post("/ai-providers/{provider}/test")
def test_ai_provider_connection(
    provider: str,
    payload: Optional[dict] = Body(default=None),
    admin: models.User = Depends(require_admin)
):
    """Tests connection to a specific provider and measures latency."""
    if provider not in PROVIDER_CONFIGS:
        raise HTTPException(status_code=400, detail=f"Nhà cung cấp {provider} không được hỗ trợ.")
    if payload is not None and not isinstance(payload, dict):
        raise HTTPException(status_code=400, detail="Payload không hợp lệ.")

    test_key = payload.get("key") if payload else None
    if test_key is not None and not isinstance(test_key, str):
        raise HTTPException(status_code=400, detail="API key phải là chuỗi ký tự.")
    key_id = payload.get("key_id") if payload else None

    if key_id is not None:
        parsed_key_id = _safe_int_param(key_id, None, "key_id")
        result = gemini_pool.test_provider_key_by_id(provider, parsed_key_id)
    else:
        result = gemini_pool.test_provider_connection(provider, test_key)

    log_security_event("ADMIN_TEST_AI_PROVIDER", admin.id, {
        "provider": provider,
        "success": result.get("success", False)
    })
    return result



@router.post("/users/{user_id}/toggle-vip")
def toggle_user_vip(
    user_id: int,
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_email_db)
):
    """Grants or revokes VIP membership for a user."""
    if user_id == admin.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Tài khoản quản trị viên luôn có toàn quyền cao nhất."
        )

    from learning_activity import lock_learner

    lock_learner(db, user_id)
    target_user = db.query(models.User).filter(models.User.id == user_id).first()
    if not target_user:
        raise HTTPException(status_code=404, detail="Không tìm thấy người dùng")

    new_role = "student" if target_user.role == "vip" else "vip"
    if target_user.role == "admin":
        raise HTTPException(status_code=400, detail="Không thay đổi vai trò quản trị qua thao tác VIP.")
    target_user.role = new_role
    target_user.token_version = (target_user.token_version or 1) + 1
    from datetime import datetime, timedelta
    prof = target_user.profile
    if not prof:
        prof = models.UserProfile(user_id=target_user.id)
        db.add(prof)
    if new_role == "vip":
        now = utc_now()
        current_exp = to_naive_utc(prof.vip_expires_at)
        base = current_exp if current_exp and current_exp > now else now
        prof.vip_expires_at = base + timedelta(days=365)
    else:
        prof.vip_expires_at = None
    prof.vip_is_lifetime = False
    db.commit()
    if new_role == "vip":
        send_vip_email_after_commit(db, (target_user.email, target_user.full_name or "", "VIP Pro", format_vn_datetime(prof.vip_expires_at, "%d/%m/%Y")))

    log_security_event("ADMIN_TOGGLE_VIP", admin.id, {"target_user_id": user_id, "new_role": new_role})
    action_text = "Cấp quyền VIP Pro thành công" if new_role == "vip" else "Thu hồi quyền VIP (chuyển về Gói thường)"
    return {
        "status": "success",
        "message": f"Đã {action_text} cho người dùng {target_user.full_name}!",
        "new_role": new_role
    }

@router.get("/revenue")
def get_admin_revenue_metrics(
    page: int = Query(1, ge=1),
    limit: int = Query(12, ge=1, le=100),
    order_status: str = Query("all"),
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Returns VIP subscription revenue statistics and transaction records from real database."""
    now = utc_now()
    vip_count = (
        db.query(models.User)
        .outerjoin(models.UserProfile, models.UserProfile.user_id == models.User.id)
        .filter(
            models.User.role == "vip",
            or_(models.UserProfile.vip_expires_at.is_(None), models.UserProfile.vip_expires_at > now),
        )
        .count()
    )
    student_count = db.query(models.User).filter(models.User.role == "student").count()
    admin_count = db.query(models.User).filter(models.User.role == "admin").count()
    total_users = db.query(models.User).count()

    # Calculate real revenue via SQL aggregation instead of loading all rows into RAM
    month_start_vn = to_vn_datetime(now).replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    next_month_vn = (month_start_vn + timedelta(days=32)).replace(day=1)
    recognized_at = payment_revenue_date()
    completed = completed_payment_filter()
    total_revenue = float(
        db.query(func.coalesce(func.sum(models.Payment.amount), 0))
        .filter(completed)
        .scalar()
        or 0
    )
    calendar_month_revenue = float(
        db.query(func.coalesce(func.sum(models.Payment.amount), 0))
        .filter(
            completed,
            recognized_at >= to_naive_utc(month_start_vn),
            recognized_at < to_naive_utc(next_month_vn),
        )
        .scalar()
        or 0
    )

    # Fetch recent orders from real Payment table
    orders_query = db.query(models.Payment).options(joinedload(models.Payment.user))
    status_filter = order_status.strip().lower()
    if status_filter in COMPLETED_PAYMENT_STATUSES:
        orders_query = orders_query.filter(completed)
    elif status_filter != "all":
        orders_query = orders_query.filter(func.lower(func.trim(models.Payment.status)) == status_filter)
    total_orders = orders_query.count()
    all_payments = orders_query.order_by(models.Payment.created_at.desc(), models.Payment.id.desc()).offset((page - 1) * limit).limit(limit).all()
    recent_orders = [
        {
            "id": f"ORD-{p.id:04d}",
            "raw_id": p.id,
            "user_id": p.user_id,
            "user_name": p.user.full_name if p.user else "Học viên",
            "email": p.user.email if p.user else "",
            "plan_name": p.plan_name,
            "amount": p.amount,
            "formatted_amount": f"{int(p.amount):,} đ",
            "payment_method": p.payment_method or "VietQR",
            "transaction_code": p.transaction_code,
            "gateway_reference": p.gateway_reference or "",
            "status": "Thành công" if p.status.strip().lower() in COMPLETED_PAYMENT_STATUSES else ("Chờ duyệt" if p.status == "PENDING" else p.status),
            "raw_status": p.status,
            "created_at": format_vn_datetime(p.created_at) if p.created_at else "",
            "completed_at": format_vn_datetime(p.completed_at) if p.completed_at else ""
        }
        for p in all_payments
    ]

    return {
        "status": "success",
        "total_revenue": total_revenue,
        "monthly_revenue": sum(day["revenue"] for day in payment_revenue_series(db, now)),
        "calendar_month_revenue": calendar_month_revenue,
        "total_vip_users": vip_count,
        "total_student_users": student_count,
        "total_admin_users": admin_count,
        "total_users": total_users,
        "conversion_rate": f"{round((vip_count / max(total_users, 1)) * 100, 1)}%",
        "recent_orders": recent_orders
        ,"total_orders": total_orders, "page": page, "limit": limit
    }


# ==========================================
# BANKING CONFIGURATION & SYNC ENDPOINTS
# ==========================================
from payments import PaymentConflict, PaymentService, PaymentValidationError, VietQRHelper, BANK_DIRECTORY
from services.thueapi_history import history_token


def _public_banking_config(config: dict) -> dict:
    token = history_token(config)
    secret = config.get("webhook_secret")
    return {
        **{key: value for key, value in config.items() if key not in {"token", "webhook_secret", "techcombank_token"}},
        "has_token": bool(token),
        "token_masked": "••••••••" if token else "",
        "has_webhook_secret": bool(secret),
        "webhook_secret_masked": "••••••••" if secret else "",
    }

@router.get("/banking/config")
def get_admin_banking_config(
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Returns current bank configuration (with masked credentials) and QR preview."""
    cfg = PaymentService.get_banking_config(db)

    preview_qr = VietQRHelper.generate_qr_url(
        bank_code=cfg.get("bank_code") or "MBBANK",
        account_no=cfg.get("account_number") or "",
        amount=499000,
        memo=f"{cfg.get('content_prefix') or 'TOEIC'} PREVIEW123",
        template=cfg.get("vietqr_template") or "compact2",
        account_holder=cfg.get("account_name") or ""
    )

    return {
        "status": "success",
        "config": {
            **_public_banking_config(cfg),
            "vietqr_preview_url": preview_qr,
            "bank_transfer_webhook_url": f"{public_base_url()}/api/payments/webhook/bank-transfer",
        },
        "bank_directory": BANK_DIRECTORY
    }

@router.put("/banking/config")
def update_admin_banking_config(
    payload: dict,
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Updates bank account configuration and VietQR settings."""
    previous = PaymentService.get_banking_config(db)
    try:
        updated = PaymentService.save_banking_config(db, payload)
    except PaymentValidationError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except ValueError as exc:
        logger.warning("Unexpected banking config validation error: %s", type(exc).__name__)
        raise HTTPException(status_code=400, detail="Cấu hình ngân hàng không hợp lệ. Vui lòng kiểm tra lại.")
    log_security_event("UPDATE_BANKING_CONFIG", admin.id, {
        "bank": updated.get("bank_name"),
        "changed_fields": [field for field in ('bank_code', 'bank_name', 'bank_bin', 'api_type', 'account_number', 'account_name', 'enabled', 'vietqr_template', 'content_prefix', 'min_deposit', 'token', 'webhook_secret', 'api_url', 'thueapi_url_template', 'techcombank_token', 'history_poll_seconds') if previous.get(field) != updated.get(field)],
        "enabled": updated.get("enabled")
    })
    return {
        "status": "success",
        "message": "Đã lưu cấu hình tài khoản ngân hàng và VietQR thành công!",
        "config": _public_banking_config(updated)
    }

@router.post("/banking/test-fetch")
def test_admin_banking_fetch(
    payload: Optional[dict] = None,
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Tests connection to Bank API (ThueAPI / MBBank) to verify API token."""
    result = PaymentService.test_fetch_transactions(db, custom_config=payload)
    log_security_event('ADMIN_TEST_BANK_CONNECTION', admin.id, {'status': str(result.get('status', 'unknown'))})
    return result

@router.post("/banking/sync")
def sync_admin_banking(
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_email_db)
):
    """Triggers an on-demand bank transactions synchronization."""
    res = PaymentService.sync_mbbank(db)
    log_security_event("ADMIN_TRIGGER_BANK_SYNC", admin.id, res)
    return res

@router.get("/banking/transactions")
def get_admin_banking_transactions(
    limit: int = Query(50, ge=1, le=100),
    page: int = Query(1, ge=1),
    status: Optional[str] = Query(None),
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Lists raw bank transactions recorded from bank sync or webhooks."""
    query = db.query(models.BankTransaction)
    if status and status.lower() != "all":
        query = query.filter(models.BankTransaction.status == status.strip().upper())
    total = query.count()
    txs = query.outerjoin(
        models.PaymentWebhookLog,
        models.PaymentWebhookLog.external_transaction_id == models.BankTransaction.bank_transaction_id,
    ).outerjoin(models.Payment, models.Payment.id == models.PaymentWebhookLog.payment_id).add_columns(
        models.Payment.id, models.Payment.status, models.Payment.amount,
    ).order_by(
        func.coalesce(models.BankTransaction.occurred_at, models.BankTransaction.created_at).desc(),
        models.BankTransaction.id.desc(),
    ).offset((page - 1) * limit).limit(limit).all()
    return {
        "status": "success",
        "total": total,
        "page": page,
        "limit": limit,
        "transactions": [
            {
                "id": tx.id,
                "provider": tx.provider,
                "bank_transaction_id": tx.bank_transaction_id,
                "amount": tx.amount,
                "formatted_amount": f"{int(tx.amount):,} đ",
                "content": tx.content,
                "status": tx.status,
                "payment_id": payment_id,
                "can_approve": tx.status == "NEEDS_REVIEW" and (payment_status or "").strip().lower() == "pending"
                and payment_amount is not None and tx.amount >= payment_amount,
                "error_message": tx.error_message,
                "occurred_at": format_vn_time(tx.occurred_at, "%d/%m/%Y %H:%M:%S") if tx.occurred_at else "",
                "created_at": format_vn_time(tx.created_at, "%d/%m/%Y %H:%M:%S") if tx.created_at else ""
            }
            for tx, payment_id, payment_status, payment_amount in txs
        ]
    }

@router.get("/banking/stats")
def get_admin_banking_stats(
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """Returns payment and banking statistics."""
    total_bank_txs = db.query(models.BankTransaction).count()
    credited_txs = db.query(models.BankTransaction).filter(models.BankTransaction.status == "PROCESSED").count()
    ignored_txs = db.query(models.BankTransaction).filter(models.BankTransaction.status == "IGNORED").count()

    total_orders = db.query(models.Payment).count()
    completed = completed_payment_filter()
    completed_orders = db.query(models.Payment).filter(completed).count()
    pending_orders = db.query(models.Payment).filter(models.Payment.status == "PENDING").count()

    completed_amount = float(db.query(func.coalesce(func.sum(models.Payment.amount), 0)).filter(completed).scalar() or 0)

    return {
        "status": "success",
        "total_bank_transactions": total_bank_txs,
        "credited_bank_transactions": credited_txs,
        "ignored_bank_transactions": ignored_txs,
        "total_orders": total_orders,
        "completed_orders": completed_orders,
        "pending_orders": pending_orders,
        "total_revenue": completed_amount
    }

@router.post("/payments/{payment_id}/approve")
def approve_payment_manually(
    payment_id: int,
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_email_db),
    bank_transaction_id: Optional[int] = Query(None, gt=0),
):
    """Manually approves a pending payment and immediately activates VIP Pro for the user."""
    payment = db.query(models.Payment).filter(models.Payment.id == payment_id).first()
    if not payment:
        raise HTTPException(status_code=404, detail="Không tìm thấy đơn hàng cần duyệt.")

    receipt_query = db.query(models.BankTransaction, models.PaymentWebhookLog).join(
        models.PaymentWebhookLog,
        models.PaymentWebhookLog.external_transaction_id == models.BankTransaction.bank_transaction_id,
    ).filter(
        models.PaymentWebhookLog.payment_id == payment_id,
        models.PaymentWebhookLog.status == "needs_review",
        models.BankTransaction.status == "NEEDS_REVIEW",
        models.BankTransaction.amount >= payment.amount,
    )
    if bank_transaction_id is not None:
        receipt_query = receipt_query.filter(models.BankTransaction.id == bank_transaction_id)
    candidates = receipt_query.order_by(models.BankTransaction.id).with_for_update(of=models.BankTransaction).limit(2).all()
    if len(candidates) > 1 or (bank_transaction_id is not None and not candidates):
        raise HTTPException(status_code=409, detail="Chọn một giao dịch đang chờ đối soát và đủ tiền cho đơn hàng.")

    receipt, webhook_log = candidates[0] if candidates else (None, None)
    manual_ref = receipt.bank_transaction_id if receipt else f"MANUAL_ADMIN_{admin.id}_{payment.id}_{uuid.uuid4().hex}"
    try:
        vip_notice = PaymentService.complete_order(
            db, payment, manual_ref,
            received_amount=receipt.amount if receipt else None, allow_overpayment=True,
        )
        if receipt is not None:
            receipt.status = "PROCESSED"
            receipt.processed_at = utc_now()
            receipt.error_message = None
            webhook_log.status = "processed"
            webhook_log.error_message = None
        db.commit()
    except PaymentConflict as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except PaymentValidationError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    send_vip_email_after_commit(db, vip_notice)
    target_user = payment.user
    log_security_event("ADMIN_MANUAL_APPROVE_PAYMENT", admin.id, {
        "payment_id": payment_id,
        "amount": payment.amount,
        "user_id": target_user.id if target_user else None
    })

    return {
        "status": "success",
        "message": f"Đã duyệt đơn hàng #{payment.id} và nâng cấp VIP cho học viên {target_user.full_name if target_user else ''} thành công!"
    }


# =========================================================================
# ADMIN MOCK TESTS & QUESTIONS MANAGEMENT (Thêm / Xóa / Sửa / Tìm kiếm Đề thi & Câu hỏi)
# =========================================================================

from pathlib import Path
import uuid
import re

TESTS_BASE_DIR = Path(__file__).resolve().parent.parent.parent
TESTS_DATA_DIR = TESTS_BASE_DIR / "data" / "data" / "web_ready"
ADMIN_CATALOG_PATH = TESTS_DATA_DIR / "tests_catalog.json"
ADMIN_MOCK_DIR = TESTS_DATA_DIR / "mock_tests"

from tempfile import NamedTemporaryFile

def _read_admin_catalog() -> list:
    if ADMIN_CATALOG_PATH.exists():
        try:
            return json.loads(ADMIN_CATALOG_PATH.read_text(encoding="utf-8"))
        except Exception:
            return []
    return []

_admin_cache_lock = threading.RLock()


def _invalidate_admin_annotated_cache() -> None:
    global _admin_annotated_cache, _admin_annotated_cache_sig
    with _admin_cache_lock:
        _admin_annotated_cache = None
        _admin_annotated_cache_sig = None


def _write_admin_catalog(catalog_data: list):
    global _admin_annotated_cache, _admin_annotated_cache_sig
    _admin_annotated_cache = None
    _admin_annotated_cache_sig = None
    with NamedTemporaryFile("w", encoding="utf-8", dir=ADMIN_CATALOG_PATH.parent, delete=False) as file:
        temp_path = Path(file.name)
        try:
            json.dump(catalog_data, file, ensure_ascii=False, indent=2)
        except Exception:
            file.close()
            temp_path.unlink(missing_ok=True)
            raise
    try:
        temp_path.replace(ADMIN_CATALOG_PATH)
    finally:
        temp_path.unlink(missing_ok=True)
    _invalidate_admin_annotated_cache()
    try:
        from routers.tests import invalidate_test_cache
        invalidate_test_cache()
    except Exception as exc:
        logger.warning("Admin cache/profile fallback (line 1372): %s", exc)

def _get_test_file(test_id: str):
    clean_id = re.sub(r'[^a-zA-Z0-9_\-]', '', str(test_id or "").removesuffix(".json"))
    if not clean_id:
        return None

    def _safe_admin_file(p: Path):
        try:
            if p.exists() and p.resolve().is_relative_to(ADMIN_MOCK_DIR.resolve()):
                return p
        except (ValueError, RuntimeError):
            pass
        return None

    try:
        from routers.tests import find_test_file
        found = find_test_file(clean_id)
        if found and found.exists():
            return found
    except Exception as exc:
        logger.warning("Admin cache/profile fallback (line 1393): %s", exc)

    candidates = [
        ADMIN_MOCK_DIR / f"{clean_id}.json",
        ADMIN_MOCK_DIR / f"dautoeic_{clean_id}.json",
        ADMIN_MOCK_DIR / f"{clean_id.replace('dautoeic_', '')}.json"
    ]
    for c in candidates:
        safe_c = _safe_admin_file(c)
        if safe_c:
            return safe_c

    catalog = _read_admin_catalog()
    for t in catalog:
        if (
            t.get("id") == clean_id
            or t.get("test_id") == clean_id
            or t.get("slug") == clean_id
            or t.get("file_name", "").removesuffix(".json") == clean_id
        ):
            cand = _safe_admin_file(ADMIN_MOCK_DIR / t.get("file_name", f"{t['id']}.json"))
            if cand:
                return cand
            cand2 = _safe_admin_file(ADMIN_MOCK_DIR / f"{t['id']}.json")
            if cand2:
                return cand2
    return None

_admin_annotated_cache = None
_admin_annotated_cache_sig = None


def _write_json_atomic(path_obj: Path, payload_obj: Any) -> None:
    tmp_path = path_obj.with_name(f"{path_obj.name}.tmp")
    tmp_path.write_text(json.dumps(payload_obj, ensure_ascii=False, indent=2), encoding="utf-8")
    try:
        tmp_path.replace(path_obj)
    finally:
        tmp_path.unlink(missing_ok=True)


def _get_admin_annotated_tests(force_reload: bool = False):
    with _admin_cache_lock:
        return _get_admin_annotated_tests_locked(force_reload)


def _get_admin_annotated_tests_locked(force_reload: bool = False):
    global _admin_annotated_cache, _admin_annotated_cache_sig
    try:
        c_stat = ADMIN_CATALOG_PATH.stat()
        sig = (c_stat.st_mtime_ns, c_stat.st_size)
    except Exception:
        sig = None

    if not force_reload and _admin_annotated_cache is not None and _admin_annotated_cache_sig == sig:
        return _admin_annotated_cache

    catalog = _read_admin_catalog()

    active_ids = set()
    try:
        from routers.tests import get_catalog, _is_practice_only_mock_source
        active_student_tests = get_catalog()
        active_ids = {str(t.get("id")) for t in active_student_tests if t.get("id")}
    except Exception:
        from routers.tests import _is_practice_only_mock_source
        active_ids = set()

    annotated = []
    stats = {"total": len(catalog), "active_mock": 0, "practice_only": 0, "audio_pending": 0, "missing_file": 0}
    existing_files = {f.name for f in ADMIN_MOCK_DIR.iterdir() if f.is_file()} if ADMIN_MOCK_DIR.exists() else set()

    for t in catalog:
        item = dict(t)
        t_id = str(item.get("id") or "")

        if t_id in active_ids:
            st = "active_mock"
            st_label = "Đang mở thi thử"
        elif _is_practice_only_mock_source(item):
            st = "practice_only"
            st_label = "Kho luyện tập"
        else:
            file_name = item.get("file_name") or f"{t_id}.json"
            if file_name not in existing_files:
                st = "missing_file"
                st_label = "Thiếu file dữ liệu"
            else:
                st = "audio_pending"
                st_label = "Chờ audio chuẩn"

        item["status"] = st
        item["status_label"] = st_label
        stats[st] = stats.get(st, 0) + 1
        annotated.append(item)

    _admin_annotated_cache = (annotated, stats)
    _admin_annotated_cache_sig = sig
    return _admin_annotated_cache


@router.get("/tests")
def admin_list_tests(
    search: Optional[str] = Query(None),
    test_type: Optional[str] = Query(None),
    collection_id: Optional[str] = Query(None),
    status: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    admin: models.User = Depends(require_admin)
):
    """
    List, search and filter all mock tests in the system for admin management.
    Annotates each test with verified status (active_mock, practice_only, audio_pending, missing_file).
    """
    annotated, stats = _get_admin_annotated_tests()

    filtered = annotated

    if status and status != "all":
        filtered = [t for t in filtered if t.get("status") == status]

    if test_type and test_type != "all":
        filtered = [t for t in filtered if t.get("test_type") == test_type]

    if collection_id and collection_id != "all":
        filtered = [t for t in filtered if t.get("collection_id") == collection_id]

    if search and isinstance(search, str) and search.strip():
        kw = search.strip().lower()
        def matches(t):
            name = (t.get("name") or "").lower()
            slug = (t.get("slug") or "").lower()
            t_id = (t.get("id") or "").lower()
            col = (t.get("collection_id") or "").lower()
            st_lbl = (t.get("status_label") or "").lower()
            return kw in name or kw in slug or kw in t_id or kw in col or kw in st_lbl
        filtered = [t for t in filtered if matches(t)]

    total = len(filtered)
    start = (page - 1) * limit
    paged = filtered[start:start + limit]

    return {
        "total": total,
        "page": page,
        "limit": limit,
        "stats": stats,
        "tests": paged
    }

@router.post("/tests")
def admin_create_test(
    data: Optional[dict] = Body(default=None),
    admin: models.User = Depends(require_admin)
):
    """
    Creates a new test in the catalog and creates the mock test JSON file.
    """
    if not isinstance(data, dict):
        raise HTTPException(status_code=400, detail="Payload không hợp lệ.")
    raw_name = data.get("name") if data.get("name") is not None else data.get("title")
    if raw_name is not None and not isinstance(raw_name, str):
        raise HTTPException(status_code=400, detail="Tên đề thi phải là chuỗi ký tự.")
    name = (raw_name or "").strip()
    if not name:
        raise HTTPException(status_code=400, detail="Tên đề thi không được để trống")

    raw_slug = data.get("slug")
    if raw_slug is not None and not isinstance(raw_slug, str):
        raise HTTPException(status_code=400, detail="Slug đề thi phải là chuỗi ký tự.")
    slug = (raw_slug or "").strip()
    if not slug:
        slug = re.sub(r"[^a-zA-Z0-9]+", "-", name.lower()).strip("-")

    raw_custom_id = data.get("id") if data.get("id") is not None else data.get("test_id")
    if raw_custom_id is not None and not isinstance(raw_custom_id, str):
        raise HTTPException(status_code=400, detail="ID đề thi không hợp lệ.")
    custom_id = (raw_custom_id or "").strip()
    if custom_id:
        test_id = custom_id
        test_uuid = custom_id.replace("dautoeic_", "")
    else:
        test_uuid = str(uuid.uuid4())
        test_id = f"dautoeic_{test_uuid}"

    if not re.fullmatch(r"[a-zA-Z0-9_-]{1,100}", test_id):
        raise HTTPException(status_code=400, detail="ID đề thi không hợp lệ.")

    collection_id = str(data.get("collection_id") or "dautoeic_ets_full")
    test_type = str(data.get("test_type") or "lr_full")
    total_questions = max(1, _safe_int_param(data.get("total_questions"), 200, "total_questions"))
    duration_minutes = max(1, _safe_int_param(data.get("duration_minutes"), 120, "duration_minutes"))
    year = _safe_int_param(data.get("year"), 2026, "year")
    overall_audio = data.get("overall_audio") or None
    is_vip = bool(data.get("is_vip", False))
    questions, passages = [], []
    if "content" in data:
        from admin_test_import import normalize_test_content
        questions, passages = normalize_test_content(data["content"], test_id, test_type)
        total_questions = len(questions)
        source_meta = data["content"].get("meta")
        source_audio = data["content"].get("overall_audio") or (
            source_meta.get("overall_audio") if isinstance(source_meta, dict) else None
        )
        if not overall_audio and isinstance(source_audio, str):
            overall_audio = source_audio

    new_test_entry = {
        "id": test_id,
        "test_id": test_uuid,
        "site": "dautoeic",
        "name": name,
        "slug": slug,
        "collection_id": collection_id,
        "total_questions": total_questions,
        "duration_minutes": duration_minutes,
        "test_type": test_type,
        "file_name": f"{test_id}.json",
        "year": year,
        "overall_audio": overall_audio,
        "has_listening_audio": bool(overall_audio or test_type in ("lr_full", "sw_speaking") or any(
            row.get("audio_url") or row.get("local_audio") or row.get("audio") for row in questions + passages
        )),
        "is_vip": is_vip
    }

    with _admin_cache_lock:
        catalog = _read_admin_catalog()
        test_file_path = ADMIN_MOCK_DIR / f"{test_id}.json"
        if test_file_path.exists() or any(entry.get("id") == test_id for entry in catalog):
            raise HTTPException(status_code=409, detail="ID đề thi đã tồn tại.")
        ADMIN_MOCK_DIR.mkdir(parents=True, exist_ok=True)
        initial_content = {
            "meta": new_test_entry,
            "overall_audio": overall_audio,
            "passages": passages,
            "questions": questions
        }
        try:
            with test_file_path.open("x", encoding="utf-8") as file:
                json.dump(initial_content, file, ensure_ascii=False, indent=2)
        except FileExistsError as exc:
            raise HTTPException(status_code=409, detail="ID đề thi đã tồn tại.") from exc
        except OSError:
            test_file_path.unlink(missing_ok=True)
            raise
        try:
            _write_admin_catalog([new_test_entry, *catalog])
        except OSError:
            test_file_path.unlink(missing_ok=True)
            raise

    log_security_event("ADMIN_CREATE_TEST", admin.id, {"test_id": test_id, "name": name})
    return {
        "status": "success",
        "message": f"Tạo đề thi '{name}' thành công!",
        "test": new_test_entry
    }

@router.put("/tests/{test_id}")
def admin_update_test(
    test_id: str,
    data: dict,
    admin: models.User = Depends(require_admin)
):
    """
    Updates test metadata in catalog and mock test JSON.
    """
    clean_id = test_id.removesuffix(".json")
    with _admin_cache_lock:
        catalog = _read_admin_catalog()
        item = next((t for t in catalog if t.get("id") == clean_id or t.get("test_id") == clean_id or t.get("slug") == clean_id), None)
        if not item:
            raise HTTPException(status_code=404, detail="Không tìm thấy đề thi cần cập nhật")

        if "name" in data and data["name"] is not None:
            if not isinstance(data["name"], str):
                raise HTTPException(status_code=400, detail="Tên đề thi phải là chuỗi ký tự.")
            if data["name"].strip():
                item["name"] = data["name"].strip()
        if "title" in data and data["title"] is not None:
            if not isinstance(data["title"], str):
                raise HTTPException(status_code=400, detail="Tên đề thi phải là chuỗi ký tự.")
            if data["title"].strip():
                item["name"] = data["title"].strip()
        if "slug" in data and data["slug"] is not None:
            if not isinstance(data["slug"], str):
                raise HTTPException(status_code=400, detail="Slug đề thi phải là chuỗi ký tự.")
            if data["slug"].strip():
                item["slug"] = data["slug"].strip()
        if "collection_id" in data and data["collection_id"] is not None:
            if not isinstance(data["collection_id"], str):
                raise HTTPException(status_code=400, detail="collection_id phải là chuỗi ký tự.")
            item["collection_id"] = data["collection_id"]
        if "test_type" in data and data["test_type"] is not None:
            if not isinstance(data["test_type"], str):
                raise HTTPException(status_code=400, detail="test_type phải là chuỗi ký tự.")
            item["test_type"] = data["test_type"]
        if "total_questions" in data and data["total_questions"] is not None:
            item["total_questions"] = max(1, _safe_int_param(data["total_questions"], None, "total_questions"))
        if "duration_minutes" in data and data["duration_minutes"] is not None:
            item["duration_minutes"] = max(1, _safe_int_param(data["duration_minutes"], None, "duration_minutes"))
        if "year" in data and data["year"] is not None:
            item["year"] = _safe_int_param(data["year"], None, "year")
        if "overall_audio" in data:
            item["overall_audio"] = data["overall_audio"]
            item["has_listening_audio"] = bool(data["overall_audio"] or item.get("has_listening_audio"))
        if "is_vip" in data:
            item["is_vip"] = bool(data["is_vip"])

        # Update file meta atomically before updating catalog & invalidating caches
        test_file_path = _get_test_file(clean_id)
        if test_file_path and test_file_path.exists():
            try:
                content = json.loads(test_file_path.read_text(encoding="utf-8"))
                content["meta"] = item
                if "overall_audio" in data:
                    content["overall_audio"] = data["overall_audio"]
                _write_json_atomic(test_file_path, content)
            except Exception as exc:
                logger.warning("Failed to update test JSON %s: %s", clean_id, type(exc).__name__)

        _write_admin_catalog(catalog)
        try:
            from routers.tests import invalidate_test_cache
            invalidate_test_cache(clean_id)
            if test_file_path:
                invalidate_test_cache(test_file_path.name)
        except Exception as exc:
            logger.warning("Admin cache/profile fallback (line 1723): %s", exc)

    log_security_event("ADMIN_UPDATE_TEST", admin.id, {"test_id": test_id, "name": item.get("name")})
    return {
        "status": "success",
        "message": "Cập nhật thông tin đề thi thành công!",
        "test": item
    }

@router.delete("/tests/{test_id}")
def admin_delete_test(
    test_id: str,
    admin: models.User = Depends(require_admin)
):
    """
    Deletes a test from catalog and filesystem.
    """
    clean_id = test_id.removesuffix(".json")
    with _admin_cache_lock:
        catalog = _read_admin_catalog()
        item = next((t for t in catalog if t.get("id") == clean_id or t.get("test_id") == clean_id or t.get("slug") == clean_id), None)
        if not item:
            raise HTTPException(status_code=404, detail="Không tìm thấy đề thi cần xóa")

        test_file_path = _get_test_file(clean_id)
        if test_file_path and test_file_path.exists():
            try:
                test_file_path.unlink()
            except Exception as exc:
                logger.warning("Failed to delete test JSON %s: %s", clean_id, type(exc).__name__)

        catalog = [t for t in catalog if t.get("id") != item.get("id") and t.get("test_id") != item.get("test_id")]
        _write_admin_catalog(catalog)
        try:
            from routers.tests import invalidate_test_cache
            invalidate_test_cache(clean_id)
            if test_file_path:
                invalidate_test_cache(test_file_path.name)
        except Exception as exc:
            logger.warning("Admin cache/profile fallback (line 1762): %s", exc)

    log_security_event("ADMIN_DELETE_TEST", admin.id, {"test_id": test_id, "name": item.get("name")})
    return {
        "status": "success",
        "message": f"Đã xóa đề thi '{item.get('name')}' khỏi hệ thống!"
    }

@router.get("/tests/{test_id}/questions")
def admin_get_test_questions(
    test_id: str,
    part: Optional[int] = Query(None),
    search: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=200),
    admin: models.User = Depends(require_admin)
):
    """
    Returns list of questions for a specific mock test.
    """
    test_file_path = _get_test_file(test_id)
    if not test_file_path or not test_file_path.exists():
        raise HTTPException(status_code=404, detail="Không tìm thấy tệp dữ liệu đề thi")

    try:
        with _admin_cache_lock:
            content = json.loads(test_file_path.read_text(encoding="utf-8"))
    except (ValueError, OSError):
        raise HTTPException(status_code=500, detail="Tệp dữ liệu đề thi bị lỗi định dạng")
    questions = content.get("questions", [])

    filtered = questions
    if part is not None:
        filtered = [q for q in filtered if q.get("part") == part]

    if search and isinstance(search, str) and search.strip():
        kw = search.strip().lower()
        def q_match(q):
            q_text = (q.get("question_text") or q.get("question") or "").lower()
            q_num = str(q.get("question_number") or "")
            exp = (q.get("explanation") or q.get("explanation_vi") or "").lower()
            return kw in q_text or kw in q_num or kw in exp
        filtered = [q for q in filtered if q_match(q)]

    total = len(filtered)
    start = (page - 1) * limit
    paged = filtered[start:start + limit]

    formatted_paged = []
    for q in paged:
        opts = q.get("options") or {}
        opt_a = opts.get("A") or q.get("option_a") or ""
        opt_b = opts.get("B") or q.get("option_b") or ""
        opt_c = opts.get("C") or q.get("option_c") or ""
        opt_d = opts.get("D") or q.get("option_d") or ""
        options_dict = {"A": opt_a, "B": opt_b, "C": opt_c}
        if opt_d:
            options_dict["D"] = opt_d
        formatted_paged.append({
            **q,
            "options": options_dict,
            "option_a": opt_a,
            "option_b": opt_b,
            "option_c": opt_c,
            "option_d": opt_d,
            "explanation": q.get("explanation") or q.get("explanation_vi") or "",
            "audio_url": q.get("audio_url") or q.get("local_audio") or "",
            "image_url": q.get("image_url") or q.get("local_image") or ""
        })

    return {
        "test_meta": content.get("meta", {}),
        "total_questions": len(questions),
        "filtered_total": total,
        "page": page,
        "limit": limit,
        "questions": formatted_paged
    }

@router.post("/tests/{test_id}/questions")
def admin_add_test_question(
    test_id: str,
    data: dict,
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """
    Adds a new question to a mock test.
    """
    test_file_path = _get_test_file(test_id)
    if not test_file_path or not test_file_path.exists():
        raise HTTPException(status_code=404, detail="Không tìm thấy đề thi")

    with _admin_cache_lock:
        try:
            content = json.loads(test_file_path.read_text(encoding="utf-8"))
        except (ValueError, OSError):
            raise HTTPException(status_code=500, detail="Tệp dữ liệu đề thi bị lỗi định dạng")
        questions = list(content.get("questions", []))

        part = _safe_int_param(data.get("part"), 5, "part")
        if part < 1 or part > 7:
            raise HTTPException(status_code=400, detail="Part phải từ 1 đến 7.")
        q_num = _safe_int_param(data.get("question_number"), len(questions) + 1, "question_number")
        if q_num < 1:
            raise HTTPException(status_code=400, detail="Số thứ tự câu hỏi phải >= 1.")
        q_id = str(data.get("id") or f"{test_id}-q{q_num}-{uuid.uuid4().hex[:6]}")

        raw_opts = data.get("options")
        opts = raw_opts if isinstance(raw_opts, dict) else {}
        opt_a = str(opts.get("A") or data.get("option_a") or "")
        opt_b = str(opts.get("B") or data.get("option_b") or "")
        opt_c = str(opts.get("C") or data.get("option_c") or "")
        opt_d = str(opts.get("D") or data.get("option_d") or "")

        if not opt_a or not opt_b or not opt_c:
            raise HTTPException(status_code=400, detail="Phương án A, B, C không được để trống")

        options_dict = {"A": opt_a, "B": opt_b, "C": opt_c}
        if part != 2:
            if not opt_d:
                raise HTTPException(status_code=400, detail=f"Part {part} yêu cầu đủ 4 đáp án A, B, C, D")
            options_dict["D"] = opt_d

        correct_answer = str(data.get("correct_answer") or "A").upper().strip()[:1]
        if correct_answer not in ["A", "B", "C", "D"]:
            correct_answer = "A"

        new_q = {
            "id": q_id,
            "part": part,
            "question_number": q_num,
            "question_type": data.get("question_type", "multiple_choice"),
            "question_text": data.get("question_text", ""),
            "passage_text": data.get("passage_text", ""),
            "options": options_dict,
            "option_a": opt_a,
            "option_b": opt_b,
            "option_c": opt_c,
            "option_d": opt_d if part != 2 else "",
            "correct_answer": correct_answer,
            "explanation": data.get("explanation") or data.get("explanation_vi") or "",
            "audio_url": data.get("audio_url", None),
            "local_audio": data.get("audio_url", None),
            "image_url": data.get("image_url", None),
            "local_image": data.get("image_url", None),
            "transcript": data.get("transcript", None)
        }

        questions.append(new_q)
        content["questions"] = questions
        _write_json_atomic(test_file_path, content)

        # Update total_questions in catalog
        catalog = _read_admin_catalog()
        for t in catalog:
            if t.get("id") == test_id or t.get("test_id") == test_id or t.get("slug") == test_id:
                t["total_questions"] = len(questions)
                break
        _write_admin_catalog(catalog)
    try:
        from routers.tests import invalidate_test_cache
        invalidate_test_cache(test_id)
    except Exception as exc:
        logger.warning("Admin cache/profile fallback (line 1922): %s", exc)

    # Sync to SQLite CachedQuestion table
    try:
        section = "listening" if part <= 4 else "reading"
        db_q = models.CachedQuestion(
            id=q_id,
            test_id=test_id,
            part=part,
            section=section,
            question_number=q_num,
            question_text=new_q["question_text"],
            option_a=opt_a,
            option_b=opt_b,
            option_c=opt_c,
            option_d=opt_d if part != 2 else "",
            correct_answer=correct_answer,
            explanation_vi=new_q["explanation"],
            audio_url=new_q["audio_url"],
            image_url=new_q["image_url"],
            passage_text=new_q["passage_text"],
            transcript=new_q["transcript"]
        )
        db.add(db_q)
        db.commit()
    except Exception as e:
        db.rollback()
        logger.debug("Note: SQLite cache sync skipped: %s", type(e).__name__)

    log_security_event("ADMIN_ADD_QUESTION", admin.id, {"test_id": test_id, "question_id": q_id})
    return {"status": "success", "message": f"Thêm câu hỏi #{q_num} thành công!", "question": new_q}

@router.put("/tests/{test_id}/questions/{q_idx}")
def admin_update_test_question(
    test_id: str,
    q_idx: str,
    data: dict,
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """
    Updates an existing question in a mock test.
    """
    test_file_path = _get_test_file(test_id)
    if not test_file_path or not test_file_path.exists():
        raise HTTPException(status_code=404, detail="Không tìm thấy đề thi")

    with _admin_cache_lock:
        try:
            content = json.loads(test_file_path.read_text(encoding="utf-8"))
        except (ValueError, OSError):
            raise HTTPException(status_code=500, detail="Tệp dữ liệu đề thi bị lỗi định dạng")
        questions = list(content.get("questions", []))

        target_q = None
        for q in questions:
            if str(q.get("id")) == q_idx or str(q.get("question_number")) == q_idx:
                target_q = q
                break

        if not target_q:
            raise HTTPException(status_code=404, detail="Không tìm thấy câu hỏi trong đề thi")

        for sfield in ("question_text", "passage_text", "explanation", "explanation_vi", "audio_url", "image_url", "transcript"):
            if sfield in data and data[sfield] is not None and not isinstance(data[sfield], str):
                raise HTTPException(status_code=400, detail=f"Trường '{sfield}' phải là chuỗi ký tự.")
        if "question_text" in data and data["question_text"] is not None:
            target_q["question_text"] = data["question_text"]
        if "passage_text" in data:
            target_q["passage_text"] = data["passage_text"]
        if "correct_answer" in data and data["correct_answer"] is not None:
            if not isinstance(data["correct_answer"], str):
                raise HTTPException(status_code=400, detail="correct_answer phải là A, B, C hoặc D.")
            ca = data["correct_answer"].upper().strip()
            if ca not in ("A", "B", "C", "D"):
                raise HTTPException(status_code=400, detail="correct_answer phải là A, B, C hoặc D.")
            target_q["correct_answer"] = ca
        if "explanation" in data:
            expl_val = data["explanation"]
            if expl_val is None and "explanation_vi" in data:
                expl_val = data["explanation_vi"]
            target_q["explanation"] = expl_val
        elif "explanation_vi" in data:
            target_q["explanation"] = data["explanation_vi"]
        if "audio_url" in data:
            target_q["audio_url"] = data["audio_url"]
            target_q["local_audio"] = data["audio_url"]
        if "image_url" in data:
            target_q["image_url"] = data["image_url"]
            target_q["local_image"] = data["image_url"]
        if "transcript" in data:
            target_q["transcript"] = data["transcript"]
        if "part" in data and data["part"] is not None:
            new_part = _safe_int_param(data["part"], None, "part")
            if not (1 <= new_part <= 7):
                raise HTTPException(status_code=400, detail="Part phải từ 1 đến 7.")
            target_q["part"] = new_part
        if "question_number" in data and data["question_number"] is not None:
            new_qnum = _safe_int_param(data["question_number"], None, "question_number")
            if new_qnum < 1:
                raise HTTPException(status_code=400, detail="question_number phải >= 1.")
            target_q["question_number"] = new_qnum

        if "options" in data and data["options"] is not None and not isinstance(data["options"], dict):
            raise HTTPException(status_code=400, detail="Trường 'options' phải là object.")
        opts = data.get("options") if isinstance(data.get("options"), dict) else {}
        opt_a = opts.get("A") if opts.get("A") is not None else data.get("option_a")
        opt_b = opts.get("B") if opts.get("B") is not None else data.get("option_b")
        opt_c = opts.get("C") if opts.get("C") is not None else data.get("option_c")
        opt_d = opts.get("D") if opts.get("D") is not None else data.get("option_d")
        for opt_lbl, opt_val in (("A", opt_a), ("B", opt_b), ("C", opt_c), ("D", opt_d)):
            if opt_val is not None and not isinstance(opt_val, str):
                raise HTTPException(status_code=400, detail=f"Đáp án {opt_lbl} phải là chuỗi ký tự.")

        curr_opts = target_q.get("options") or {}
        if opt_a is not None:
            curr_opts["A"] = opt_a
            target_q["option_a"] = opt_a
        if opt_b is not None:
            curr_opts["B"] = opt_b
            target_q["option_b"] = opt_b
        if opt_c is not None:
            curr_opts["C"] = opt_c
            target_q["option_c"] = opt_c
        if opt_d is not None:
            curr_opts["D"] = opt_d
            target_q["option_d"] = opt_d
        target_q["options"] = curr_opts

        content["questions"] = questions
        _write_json_atomic(test_file_path, content)
    try:
        from routers.tests import invalidate_test_cache
        invalidate_test_cache(test_id)
    except Exception as exc:
        logger.warning("Admin cache/profile fallback (line 2033): %s", exc)

    # Update in SQLite DB if exists
    try:
        q_id = str(target_q.get("id"))
        db_q = db.query(models.CachedQuestion).filter(models.CachedQuestion.id == q_id).first()
        if db_q:
            db_q.question_text = target_q.get("question_text", db_q.question_text)
            db_q.option_a = target_q.get("option_a", db_q.option_a)
            db_q.option_b = target_q.get("option_b", db_q.option_b)
            db_q.option_c = target_q.get("option_c", db_q.option_c)
            db_q.option_d = target_q.get("option_d", db_q.option_d)
            db_q.correct_answer = target_q.get("correct_answer", db_q.correct_answer)
            db_q.explanation_vi = target_q.get("explanation", db_q.explanation_vi)
            db_q.audio_url = target_q.get("audio_url", db_q.audio_url)
            db_q.image_url = target_q.get("image_url", db_q.image_url)
            db_q.passage_text = target_q.get("passage_text", db_q.passage_text)
            db_q.transcript = target_q.get("transcript", db_q.transcript)
            db.commit()
    except Exception as e:
        db.rollback()
        logger.debug("Note: DB update skipped: %s", type(e).__name__)

    log_security_event('ADMIN_UPDATE_QUESTION', admin.id, {'test_id': test_id, 'question_id': q_idx})
    return {"status": "success", "message": "Cập nhật câu hỏi thành công!", "question": target_q}

@router.delete("/tests/{test_id}/questions/{q_idx}")
def admin_delete_test_question(
    test_id: str,
    q_idx: str,
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """
    Deletes a question from a mock test.
    """
    test_file_path = _get_test_file(test_id)
    if not test_file_path or not test_file_path.exists():
        raise HTTPException(status_code=404, detail="Không tìm thấy đề thi")

    with _admin_cache_lock:
        try:
            content = json.loads(test_file_path.read_text(encoding="utf-8"))
        except (ValueError, OSError):
            raise HTTPException(status_code=500, detail="Tệp dữ liệu đề thi bị lỗi định dạng")
        questions = list(content.get("questions", []))

        removed_qs = [q for q in questions if str(q.get("id")) == q_idx or str(q.get("question_number")) == q_idx]
        if not removed_qs:
            raise HTTPException(status_code=404, detail="Không tìm thấy câu hỏi cần xóa")
        new_qs = [q for q in questions if str(q.get("id")) != q_idx and str(q.get("question_number")) != q_idx]
        removed_db_ids = [str(q.get("id")) for q in removed_qs if q.get("id") is not None]
        if q_idx not in removed_db_ids:
            removed_db_ids.append(q_idx)

        content["questions"] = new_qs
        _write_json_atomic(test_file_path, content)

        # Update total_questions in catalog
        catalog = _read_admin_catalog()
        for t in catalog:
            if t.get("id") == test_id or t.get("test_id") == test_id or t.get("slug") == test_id:
                t["total_questions"] = len(new_qs)
                break
        _write_admin_catalog(catalog)
    try:
        from routers.tests import invalidate_test_cache
        invalidate_test_cache(test_id)
    except Exception as exc:
        logger.warning("Admin cache/profile fallback (line 2098): %s", exc)

    # Delete from DB if exists
    try:
        if removed_db_ids:
            db.query(models.CachedQuestion).filter(
                models.CachedQuestion.id.in_(removed_db_ids)
            ).delete(synchronize_session=False)
            db.commit()
    except Exception as e:
        db.rollback()
        logger.debug("Note: DB delete skipped: %s", type(e).__name__)

    log_security_event('ADMIN_DELETE_QUESTION', admin.id, {'test_id': test_id, 'question_id': q_idx})
    return {"status": "success", "message": "Đã xóa câu hỏi khỏi đề thi thành công!"}


# ============================================================
# CRUD Kho cau hoi tong (practice_by_part JSON) - by Part
# ============================================================

PRACTICE_DIR = TESTS_DATA_DIR / "practice_by_part"


_practice_file_cache: Dict[int, tuple] = {}


def _invalidate_practice_file_cache(part: Optional[int] = None) -> None:
    with _admin_cache_lock:
        if part is None:
            _practice_file_cache.clear()
        else:
            _practice_file_cache.pop(part, None)


def _read_practice_file_cached(part: int) -> dict:
    f = PRACTICE_DIR / f"part{part}_practice.json"
    if not f.exists():
        _invalidate_practice_file_cache(part)
        return {}
    try:
        st = f.stat()
        sig = (st.st_mtime_ns, st.st_size)
    except OSError:
        return {}
    with _admin_cache_lock:
        cached = _practice_file_cache.get(part)
        if cached and cached[0] == sig:
            return cached[1]
    try:
        raw = json.loads(f.read_text(encoding="utf-8"))
        if isinstance(raw, dict):
            raw.pop("_practice_sources_stamp", None)
            with _admin_cache_lock:
                _practice_file_cache[part] = (sig, raw)
            return raw
    except Exception:
        return {}
    return {}


def _read_practice_file(part: int) -> dict:
    import copy
    cached = _read_practice_file_cached(part)
    return copy.deepcopy(cached) if cached else {}


def _write_practice_file(part: int, data: dict):
    import copy
    clean_data = copy.deepcopy(data)
    clean_data.pop("_practice_sources_stamp", None)
    for lvl_list in (clean_data.get("data_by_level") or {}).values():
        if isinstance(lvl_list, list):
            for q in lvl_list:
                if isinstance(q, dict):
                    q.pop("_level_key", None)
                    q.pop("_part1_source_binding_verified", None)

    f = PRACTICE_DIR / f"part{part}_practice.json"
    PRACTICE_DIR.mkdir(parents=True, exist_ok=True)
    with _admin_cache_lock:
        _write_json_atomic(f, clean_data)
        _practice_file_cache.pop(part, None)
    try:
        from routers import practice as _practice_mod
        _practice_mod.invalidate_part_cache(part)
    except Exception as exc:
        logger.warning("Admin cache/profile fallback (line 2153): %s", exc)


def _collect_all_questions(part_data: dict) -> list:
    """Flatten data_by_level into a single list."""
    all_qs = []
    dbl = part_data.get("data_by_level", {})
    for lvl_name, qs in dbl.items():
        if isinstance(qs, list):
            for q in qs:
                q["_level_key"] = lvl_name
                all_qs.append(q)
    return all_qs


def _rebuild_levels(part_data: dict, all_qs: list) -> dict:
    """Rebuild data_by_level from flat list, and update counts."""
    new_dbl = {}
    for q in all_qs:
        lvl = q.pop("_level_key", None) or q.get("level", "Level 2")
        if lvl not in new_dbl:
            new_dbl[lvl] = []
        new_dbl[lvl].append(q)
    part_data["data_by_level"] = new_dbl
    # update by_level counts
    by_level = part_data.get("by_level", {})
    for lvl in new_dbl:
        by_level[lvl] = len(new_dbl[lvl])
    part_data["by_level"] = by_level
    part_data["total_questions"] = sum(len(v) for v in new_dbl.values())
    return part_data


@router.get("/questions/stats")
def get_admin_question_stats(
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    part_names = [
        ("Part 1", "Photographs", "Audio + \u1ea2nh"),
        ("Part 2", "Question-Response", "Audio"),
        ("Part 3", "Conversations", "Audio + Bi\u1ec3u \u0111\u1ed3"),
        ("Part 4", "Short Talks", "Audio"),
        ("Part 5", "Incomplete Sentences", "V\u0103n b\u1ea3n"),
        ("Part 6", "Text Completion", "\u0110o\u1ea1n v\u0103n"),
        ("Part 7", "Reading Comprehension", "\u0110\u01a1n & \u0110a \u0111o\u1ea1n")
    ]
    from routers.practice import get_cached_part_practice

    dist = []
    total_all = 0
    for idx, (p_code, p_name, media) in enumerate(part_names, start=1):
        pdata = get_cached_part_practice(idx)
        count = 0
        for lvl, qs in (pdata or {}).get("data_by_level", {}).items():
            if isinstance(qs, list):
                count += len(qs)
        if count == 0:
            count = db.query(models.CachedQuestion).filter(models.CachedQuestion.part == idx).count()
        total_all += count
        dist.append({
            "part": p_code,
            "part_number": idx,
            "name": p_name,
            "count": count,
            "media": media
        })

    catalog = _read_admin_catalog()
    return {
        "status": "success",
        "total_tests": len(catalog),
        "total_questions": total_all,
        "distribution": dist
    }


@router.get("/questions/pool")
def admin_list_pool_questions(
    part: Optional[int] = Query(None),
    search: Optional[str] = Query(None),
    topic: Optional[str] = Query(None),
    difficulty: Optional[int] = Query(None),
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    all_entries = []
    parts = [part] if part else list(range(1, 8))
    for p in parts:
        pdata = _read_practice_file_cached(p)
        dbl = (pdata or {}).get("data_by_level", {})
        for lvl_name, qs in dbl.items():
            if isinstance(qs, list):
                for q in qs:
                    all_entries.append((p, lvl_name, q))

    # Filters
    if search and isinstance(search, str) and search.strip():
        kw = search.strip().lower()
        all_entries = [
            (p, lvl_name, q) for p, lvl_name, q in all_entries
            if kw in (q.get("question_text") or "").lower()
            or kw in str(q.get("id") or "").lower()
            or kw in str(q.get("options") or {}).lower()
        ]
    if topic and topic.strip():
        t = topic.strip().lower()
        all_entries = [(p, lvl_name, q) for p, lvl_name, q in all_entries if t in (q.get("topic") or "").lower()]
    if difficulty is not None:
        lvl_map = {1: "level 1", 2: "level 2", 3: "level 3", 4: "level 4"}
        target = lvl_map.get(difficulty, f"level {difficulty}")
        all_entries = [
            (p, lvl_name, q) for p, lvl_name, q in all_entries
            if lvl_name.lower() == target or (q.get("level") or "").lower() == target
        ]

    total = len(all_entries)
    start = (page - 1) * limit
    paged = all_entries[start:start + limit]

    def serialize(q, part_num, lvl_name):
        opts = q.get("options") or {}
        return {
            "id": q.get("id", ""),
            "test_id": q.get("test_id", ""),
            "part": part_num,
            "question_number": q.get("question_number"),
            "question_text": q.get("question_text", ""),
            "option_a": opts.get("A") or q.get("option_a", ""),
            "option_b": opts.get("B") or q.get("option_b", ""),
            "option_c": opts.get("C") or q.get("option_c", ""),
            "option_d": opts.get("D") or q.get("option_d", ""),
            "correct_answer": q.get("correct_answer", ""),
            "explanation_vi": (
                q.get("explanation_vi")
                or (
                    "\n\n".join(
                        p for p in [
                            q["explanation"].get("correctReason"),
                            f"Dẫn chứng: {q['explanation']['evidenceVi']}" if q["explanation"].get("evidenceVi") else None,
                        ] if p
                    )
                    if isinstance(q.get("explanation"), dict)
                    else q.get("explanation")
                )
                or q.get("vietnamese_translation")
                or ""
            ),
            "audio_url": q.get("audio_url"),
            "image_url": q.get("image_url"),
            "passage_text": q.get("passage_text") or q.get("passage", ""),
            "transcript": q.get("transcript", ""),
            "difficulty_level": q.get("difficulty_level") or q.get("level", ""),
            "topic": q.get("topic", ""),
            "_level_key": lvl_name,
        }

    return {
        "total": total,
        "page": page,
        "limit": limit,
        "questions": [serialize(q, p, lvl_name) for p, lvl_name, q in paged]
    }


def _validate_pool_question_item(item: dict, part: int, default_qnum: int) -> dict:
    import uuid as _uuid

    q_text = item.get("question_text")
    if not isinstance(q_text, str) or not q_text.strip():
        raise HTTPException(status_code=400, detail="Nội dung câu hỏi (question_text) không được để trống")

    raw_correct = item.get("correct_answer", "A")
    if not isinstance(raw_correct, str) or raw_correct.strip().upper() not in ("A", "B", "C", "D"):
        raise HTTPException(status_code=400, detail="Đáp án đúng phải là A, B, C hoặc D")
    correct_answer = raw_correct.strip().upper()

    def _opt_str(key: str) -> str:
        val = item.get(key, "")
        if val is None:
            return ""
        if not isinstance(val, str):
            raise HTTPException(status_code=400, detail=f"Trường {key} phải là chuỗi ký tự")
        return val

    raw_id = item.get("id")
    if raw_id is not None and not isinstance(raw_id, str):
        raise HTTPException(status_code=400, detail="ID câu hỏi phải là chuỗi ký tự")
    q_id = (raw_id or "").strip() or f"pool_p{part}_{_uuid.uuid4().hex[:8]}"

    raw_level_key = item.get("_level_key")
    if raw_level_key is not None and not isinstance(raw_level_key, str):
        raise HTTPException(status_code=400, detail="_level_key phải là chuỗi ký tự")
    diff_lvl = _safe_int_param(item.get("difficulty_level"), 2, "difficulty_level")
    level_key = (raw_level_key or "").strip() or f"Level {diff_lvl}"

    return {
        "id": q_id,
        "test_id": _opt_str("test_id") or "pool",
        "question_number": _safe_int_param(item.get("question_number"), default_qnum, "question_number"),
        "level": level_key,
        "topic": _opt_str("topic"),
        "question_text": q_text.strip(),
        "options": {
            "A": _opt_str("option_a"),
            "B": _opt_str("option_b"),
            "C": _opt_str("option_c"),
            "D": _opt_str("option_d"),
        },
        "correct_answer": correct_answer,
        "explanation": _opt_str("explanation_vi") or _opt_str("explanation"),
        "explanation_vi": _opt_str("explanation_vi") or _opt_str("explanation"),
        "vietnamese_translation": _opt_str("vietnamese_translation"),
        "audio_url": _opt_str("audio_url") or None,
        "image_url": _opt_str("image_url") or None,
        "passage_text": _opt_str("passage_text") or None,
        "transcript": _opt_str("transcript") or None,
        "_level_key": level_key,
    }


@router.post("/questions/pool")
def admin_create_pool_question(
    data: Optional[dict] = Body(default=None),
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    if not isinstance(data, dict):
        raise HTTPException(status_code=400, detail="Payload không hợp lệ.")
    part = _safe_int_param(data.get("part"), 5, "part")
    if part < 1 or part > 7:
        raise HTTPException(status_code=400, detail="Part phải từ 1 đến 7")
    with _admin_cache_lock:
        pdata = _read_practice_file(part)
        all_qs = _collect_all_questions(pdata)
        new_q = _validate_pool_question_item(data, part, len(all_qs) + 1)
        q_id = new_q["id"]

        all_qs.append(new_q)
        pdata = _rebuild_levels(pdata, all_qs)
        _write_practice_file(part, pdata)

    log_security_event("ADMIN_CREATE_POOL_QUESTION", admin.id, {"question_id": q_id, "part": part})
    return {"status": "success", "message": f"Tạo câu hỏi Part {part} thành công!", "question_id": q_id}


@router.post("/questions/pool/batch")
def admin_create_pool_questions_batch(
    data: dict,
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    questions_list = data.get("questions") or []
    if not isinstance(questions_list, list) or not questions_list:
        raise HTTPException(status_code=400, detail="Danh sách câu hỏi questions không hợp lệ")
    if len(questions_list) > 200:
        raise HTTPException(status_code=400, detail="Chỉ được thêm tối đa 200 câu hỏi mỗi lần.")

    import uuid as _uuid
    created_ids = []
    # Group questions by part for efficient file write
    by_part: dict = {}
    for q in questions_list:
        if not isinstance(q, dict):
            raise HTTPException(status_code=400, detail="Mỗi phần tử trong danh sách câu hỏi phải là object.")
        part = _safe_int_param(q.get("part"), 5, "part")
        if part < 1 or part > 7:
            raise HTTPException(status_code=400, detail="Part phải từ 1 đến 7")
        by_part.setdefault(part, []).append(q)

    with _admin_cache_lock:
        for part, qs in by_part.items():
            pdata = _read_practice_file(part)
            all_qs = _collect_all_questions(pdata)

            for item in qs:
                new_q = _validate_pool_question_item(item, part, len(all_qs) + 1)
                all_qs.append(new_q)
                created_ids.append(new_q["id"])

            pdata = _rebuild_levels(pdata, all_qs)
            _write_practice_file(part, pdata)

    log_security_event("ADMIN_CREATE_POOL_QUESTIONS_BATCH", admin.id, {"count": len(created_ids), "ids": created_ids})
    return {"status": "success", "message": f"Đã thêm {len(created_ids)} câu hỏi vào kho thành công!", "count": len(created_ids), "question_ids": created_ids}


@router.put("/questions/pool/{question_id}")
def admin_update_pool_question(
    question_id: str,
    data: dict,
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    target_part = _safe_int_param(data.get("part"), None, "part") if ("part" in data and data["part"] is not None) else None

    with _admin_cache_lock:
        for p in (([target_part] if target_part else []) + list(range(1, 8))):
            pdata = _read_practice_file(p)
            all_qs = _collect_all_questions(pdata)
            found_idx = None
            for i, q in enumerate(all_qs):
                if str(q.get("id")) == question_id:
                    found_idx = i
                    break
            if found_idx is not None:
                for sfield in ("question_text", "topic", "explanation", "explanation_vi", "vietnamese_translation", "audio_url", "image_url", "passage_text", "transcript", "option_a", "option_b", "option_c", "option_d"):
                    if sfield in data and data[sfield] is not None and not isinstance(data[sfield], str):
                        raise HTTPException(status_code=400, detail=f"Trường '{sfield}' phải là chuỗi ký tự.")
                q = all_qs[found_idx]
                if "question_text" in data and data["question_text"] is not None:
                    q["question_text"] = data["question_text"]
                if "correct_answer" in data and data["correct_answer"] is not None:
                    if not isinstance(data["correct_answer"], str):
                        raise HTTPException(status_code=400, detail="correct_answer phải là A, B, C hoặc D.")
                    ca = data["correct_answer"].strip().upper()
                    if ca not in ("A", "B", "C", "D"):
                        raise HTTPException(status_code=400, detail="correct_answer phải là A, B, C hoặc D.")
                    q["correct_answer"] = ca
                if "topic" in data and data["topic"] is not None:
                    q["topic"] = data["topic"]
                expl_update = data["explanation_vi"] if ("explanation_vi" in data and data["explanation_vi"] is not None) else data.get("explanation")
                if expl_update is not None and ("explanation_vi" in data or "explanation" in data):
                    q["explanation_vi"] = expl_update
                    if isinstance(q.get("explanation"), dict):
                        q["explanation"] = {**q["explanation"], "correctReason": expl_update}
                    else:
                        q["explanation"] = expl_update
                if "vietnamese_translation" in data and data["vietnamese_translation"] is not None:
                    q["vietnamese_translation"] = data["vietnamese_translation"]
                if "question_number" in data and data["question_number"] is not None:
                    new_pqnum = _safe_int_param(data["question_number"], None, "question_number")
                    if new_pqnum < 1:
                        raise HTTPException(status_code=400, detail="question_number phải >= 1.")
                    q["question_number"] = new_pqnum
                if "audio_url" in data:
                    q["audio_url"] = data["audio_url"] or None
                if "image_url" in data:
                    q["image_url"] = data["image_url"] or None
                if "passage_text" in data:
                    q["passage_text"] = data["passage_text"] or None
                if "transcript" in data:
                    q["transcript"] = data["transcript"] or None
                opts = q.get("options") or {}
                if "option_a" in data and data["option_a"] is not None:
                    opts["A"] = data["option_a"]
                if "option_b" in data and data["option_b"] is not None:
                    opts["B"] = data["option_b"]
                if "option_c" in data and data["option_c"] is not None:
                    opts["C"] = data["option_c"]
                if "option_d" in data and data["option_d"] is not None:
                    opts["D"] = data["option_d"]
                q["options"] = opts
                if "difficulty_level" in data and data["difficulty_level"] is not None:
                    raw_lvl = data["difficulty_level"]
                    if isinstance(raw_lvl, str) and raw_lvl.strip().lower().startswith("level "):
                        lvl_num = _safe_int_param(raw_lvl.strip()[6:].strip(), None, "difficulty_level")
                    else:
                        lvl_num = _safe_int_param(raw_lvl, None, "difficulty_level")
                    if not (1 <= lvl_num <= 8):
                        raise HTTPException(status_code=400, detail="difficulty_level phải từ 1 đến 8.")
                    new_lvl = f"Level {lvl_num}"
                    q["_level_key"] = new_lvl
                    q["level"] = new_lvl

                all_qs[found_idx] = q
                pdata = _rebuild_levels(pdata, all_qs)
                _write_practice_file(p, pdata)
                log_security_event('ADMIN_UPDATE_POOL_QUESTION', admin.id, {'question_id': question_id})
                return {"status": "success", "message": "C\u1eadp nh\u1eadt c\u00e2u h\u1ecfi th\u00e0nh c\u00f4ng!"}

    raise HTTPException(status_code=404, detail="Kh\u00f4ng t\u00ecm th\u1ea5y c\u00e2u h\u1ecfi trong kho")


@router.delete("/questions/pool/{question_id}")
def admin_delete_pool_question(
    question_id: str,
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    with _admin_cache_lock:
        for p in range(1, 8):
            pdata = _read_practice_file(p)
            all_qs = _collect_all_questions(pdata)
            new_qs = [q for q in all_qs if str(q.get("id")) != question_id]
            if len(new_qs) < len(all_qs):
                pdata = _rebuild_levels(pdata, new_qs)
                _write_practice_file(p, pdata)
                log_security_event("ADMIN_DELETE_POOL_QUESTION", admin.id, {"question_id": question_id})
                return {"status": "success", "message": "\u0110\u00e3 x\u00f3a c\u00e2u h\u1ecfi kh\u1ecfi kho th\u00e0nh c\u00f4ng!"}

    raise HTTPException(status_code=404, detail="Kh\u00f4ng t\u00ecm th\u1ea5y c\u00e2u h\u1ecfi")


# =========================================================================
# DISCOUNT CODES (MÃ GIẢM GIÁ) & AFFILIATE / REFERRAL ADMIN CONTROLS
# =========================================================================

_COUPON_PLAN_LABELS = {
    "vip_monthly": "VIP 1 Tháng", "vip_1m": "VIP 1 Tháng", "m": "VIP 1 Tháng",
    "vip_quarterly": "VIP 6 Tháng", "vip_6m": "VIP 6 Tháng", "q": "VIP 6 Tháng",
    "vip_year": "VIP 1 Năm", "vip_12m": "VIP 1 Năm", "y": "VIP 1 Năm",
    "vip_lifetime": "VIP Trọn Đời",
    "all": "Tất cả gói",
}


def _coupon_plan_label(plans: list[str]) -> str:
    if "all" in plans:
        return _COUPON_PLAN_LABELS["all"]
    return ", ".join(dict.fromkeys(_COUPON_PLAN_LABELS.get(plan, "Gói VIP khác") for plan in plans))


@router.get("/coupons")
def admin_get_coupons(
    search: Optional[str] = Query(None),
    status_filter: Optional[str] = Query(None, alias="status"),
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """
    Quản lý mã giảm giá trong khu vực Admin:
    Xem danh sách, tìm kiếm, lọc theo trạng thái và thống kê tổng quan.
    """
    now = utc_now()
    query = db.query(models.DiscountCode)

    if search and isinstance(search, str) and search.strip():
        kw = f"%{search.strip().upper()}%"
        query = query.filter(
            or_(
                models.DiscountCode.code.ilike(kw),
                models.DiscountCode.description.ilike(kw)
            )
        )

    all_coupons = query.order_by(models.DiscountCode.created_at.desc()).limit(500).all()

    # Filter status if requested
    filtered = []
    for c in all_coupons:
        is_expired = (c.end_date and now > c.end_date) or not c.is_active
        if status_filter == "active" and is_expired:
            continue
        if status_filter == "expired" and not is_expired:
            continue
        filtered.append(c)

    # Compute aggregate statistics
    active_count = db.query(models.DiscountCode).filter(
        models.DiscountCode.is_active == True,
        or_(models.DiscountCode.end_date.is_(None), models.DiscountCode.end_date >= now)
    ).count()

    # Older orders can carry a coupon directly. Pick one redemption per order
    # so duplicate legacy rows cannot multiply the order amount.
    payment = models.Payment
    redemption = models.DiscountRedemption
    first_redemption = db.query(
        redemption.payment_id,
        func.min(redemption.id).label("redemption_id"),
    ).filter(redemption.payment_id.isnot(None)).group_by(redemption.payment_id).subquery()
    coupon_code = func.nullif(func.upper(func.trim(payment.coupon_code)), "")
    saved_discount = func.coalesce(
        func.nullif(payment.discount_amount, 0),
        func.nullif(payment.original_amount - payment.amount, 0),
        redemption.discount_amount,
        0,
    )
    paid_coupons = (
        db.query(coupon_code, redemption.discount_id, func.count(payment.id),
                 func.sum(payment.amount), func.sum(saved_discount))
        .select_from(payment)
        .outerjoin(first_redemption, first_redemption.c.payment_id == payment.id)
        .outerjoin(redemption, redemption.id == first_redemption.c.redemption_id)
        .filter(completed_payment_filter(), or_(coupon_code.isnot(None), redemption.id.isnot(None)))
        .group_by(coupon_code, redemption.discount_id)
        .all()
    )
    counters = db.query(models.DiscountCode.id, models.DiscountCode.code, models.DiscountCode.used_count).all()
    coupon_ids = {code.strip().upper(): coupon_id for coupon_id, code, _ in counters}
    counts_by_coupon: dict[int, int] = {}
    revenue_by_coupon: dict[int, float] = {}
    discount_by_coupon: dict[int, float] = {}
    verified_uses = 0
    display_revenue = 0.0
    display_discount = 0.0
    for code, redemption_coupon_id, count, revenue, discount in paid_coupons:
        verified_uses += count
        display_revenue += float(revenue or 0)
        display_discount += float(discount or 0)
        coupon_id = redemption_coupon_id if redemption_coupon_id is not None else coupon_ids.get(code)
        if coupon_id is not None:
            counts_by_coupon[coupon_id] = counts_by_coupon.get(coupon_id, 0) + count
            revenue_by_coupon[coupon_id] = revenue_by_coupon.get(coupon_id, 0) + float(revenue or 0)
            discount_by_coupon[coupon_id] = discount_by_coupon.get(coupon_id, 0) + float(discount or 0)
    unlinked_uses = sum(
        max(0, (used_count or 0) - counts_by_coupon.get(coupon_id, 0))
        for coupon_id, _, used_count in counters
    )
    total_used = verified_uses + unlinked_uses

    items = []
    for c in filtered:
        status_label = "Hết hạn" if (c.end_date and now > c.end_date) else ("Đang chạy" if c.is_active else "Vô hiệu hóa")
        used_count = max(c.used_count or 0, counts_by_coupon.get(c.id, 0))

        discount_display = f"{int(c.discount_value)}%" if c.discount_type == "percent" else f"{int(c.discount_value):,}đ".replace(",", ".")
        try:
            plans = json.loads(c.applicable_plans) if c.applicable_plans else ["all"]
        except (TypeError, ValueError):
            plans = ["all"]
        if isinstance(plans, str):
            plans = plans.split(",")
        plans = [plan.strip().lower() for plan in plans if isinstance(plan, str) and plan.strip()] if isinstance(plans, list) else []
        plans = plans or ["all"]

        items.append({
            "id": c.id,
            "code": c.code,
            "description": c.description,
            "discount_type": c.discount_type,
            "discount_value": c.discount_value,
            "discount_display": discount_display,
            "applicable_plans": _coupon_plan_label(plans),
            "applicable_plan_ids": plans,
            "used_count": used_count,
            "verified_uses": counts_by_coupon.get(c.id, 0),
            "order_revenue": revenue_by_coupon.get(c.id, 0),
            "discount_amount": discount_by_coupon.get(c.id, 0),
            "total_usage_limit": c.total_usage_limit,
            "usage_display": f"{used_count} / {c.total_usage_limit or '∞'}",
            "per_user_limit": c.per_user_limit,
            "min_order_amount": float(c.min_order_amount or 0.0),
            "max_discount_amount": float(c.max_discount_amount) if c.max_discount_amount is not None else None,
            "start_date": format_vn_datetime(c.start_date, "%d/%m/%Y") if c.start_date else "",
            "end_date": format_vn_datetime(c.end_date, "%d/%m/%Y") if c.end_date else "Vô thời hạn",
            "end_date_input": format_vn_datetime(c.end_date, "%Y-%m-%d") if c.end_date else "",
            "is_active": c.is_active,
            "status_label": status_label,
            "created_at": format_vn_datetime(c.created_at, "%d/%m/%Y") if c.created_at else ""
        })

    return {
        "status": "success",
        "stats": {
            "total_active": active_count,
            "active_coupons": active_count,
            "total_used": total_used,
            "total_usages": total_used,
            "verified_uses": verified_uses,
            "unlinked_uses": unlinked_uses,
            "total_revenue": display_revenue,
            "revenue_display": f"{int(display_revenue):,}đ".replace(",", "."),
            "total_discount": display_discount,
            "discount_display": f"{int(display_discount):,}đ".replace(",", ".")
        },
        "coupons": items,
        "items": items
    }


@router.post("/coupons")
def admin_create_coupon(
    payload: Dict[str, Any] = Body(...),
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    code = str(payload.get("code") or "").strip().upper()
    if not code or len(code) < 3:
        raise HTTPException(status_code=400, detail="Mã giảm giá phải có ít nhất 3 ký tự.")

    existing = db.query(models.DiscountCode).filter(models.DiscountCode.code == code).first()
    if existing:
        raise HTTPException(status_code=400, detail=f"Mã '{code}' đã tồn tại trên hệ thống.")

    discount_type = str(payload.get("discount_type") or "percent").strip().lower()
    if discount_type not in ("percent", "fixed"):
        discount_type = "percent"

    raw_dv = payload.get("discount_value")
    if isinstance(raw_dv, bool):
        raise HTTPException(status_code=400, detail="Giá trị giảm giá không hợp lệ.")
    try:
        discount_value = float(raw_dv or 0)
    except (ValueError, TypeError, OverflowError):
        raise HTTPException(status_code=400, detail="Giá trị giảm giá không hợp lệ.")
    if not math.isfinite(discount_value):
        raise HTTPException(status_code=400, detail="Giá trị giảm giá không hợp lệ.")

    if discount_type == "percent" and not (1 <= discount_value <= 100):
        raise HTTPException(status_code=400, detail="Phần trăm giảm phải từ 1% đến 100%.")
    elif discount_type == "fixed" and not (0 < discount_value <= 1_000_000_000):
        raise HTTPException(status_code=400, detail="Số tiền giảm cố định phải lớn hơn 0 và không vượt quá 1.000.000.000đ.")

    total_usage_limit = max(1, _safe_int_param(payload.get("total_usage_limit"), 100, "total_usage_limit"))
    per_user_limit = max(1, _safe_int_param(payload.get("per_user_limit"), 1, "per_user_limit"))
    raw_min_order = payload.get("min_order_amount")
    if isinstance(raw_min_order, bool):
        raise HTTPException(status_code=400, detail="Giá trị min_order_amount không hợp lệ.")
    try:
        min_order_amount = float(raw_min_order) if raw_min_order not in (None, "") else 0.0
    except (ValueError, TypeError, OverflowError):
        raise HTTPException(status_code=400, detail="Giá trị min_order_amount không hợp lệ.")
    if not math.isfinite(min_order_amount) or min_order_amount < 0:
        raise HTTPException(status_code=400, detail="Giá trị đơn hàng tối thiểu phải >= 0.")

    raw_max_disc = payload.get("max_discount_amount")
    max_discount_amount = None
    if raw_max_disc not in (None, ""):
        if isinstance(raw_max_disc, bool):
            raise HTTPException(status_code=400, detail="Giá trị max_discount_amount không hợp lệ.")
        try:
            max_discount_amount = float(raw_max_disc)
        except (ValueError, TypeError, OverflowError):
            raise HTTPException(status_code=400, detail="Giá trị max_discount_amount không hợp lệ.")
        if not math.isfinite(max_discount_amount) or max_discount_amount <= 0:
            raise HTTPException(status_code=400, detail="Giảm giá tối đa phải lớn hơn 0.")
    description = str(payload.get("description") or "").strip()
    applicable_plans = payload.get("applicable_plans") or ["all"]
    if not isinstance(applicable_plans, list):
        applicable_plans = [str(applicable_plans)]

    from timezone_utils import VN_TIMEZONE
    from datetime import timezone as _tz
    start_date = None
    if payload.get("start_date"):
        try:
            d_start = datetime.strptime(str(payload.get("start_date"))[:10], "%Y-%m-%d")
            start_date = d_start.replace(hour=0, minute=0, second=0, tzinfo=VN_TIMEZONE).astimezone(_tz.utc).replace(tzinfo=None)
        except (ValueError, TypeError):
            raise HTTPException(status_code=400, detail="Định dạng start_date không hợp lệ (YYYY-MM-DD).")

    end_date = None
    if payload.get("end_date"):
        try:
            d_end = datetime.strptime(str(payload.get("end_date"))[:10], "%Y-%m-%d")
            end_date = d_end.replace(hour=23, minute=59, second=59, tzinfo=VN_TIMEZONE).astimezone(_tz.utc).replace(tzinfo=None)
        except (ValueError, TypeError):
            raise HTTPException(status_code=400, detail="Định dạng end_date không hợp lệ (YYYY-MM-DD).")

    new_coupon = models.DiscountCode(
        code=code,
        description=description,
        discount_type=discount_type,
        discount_value=discount_value,
        max_discount_amount=max_discount_amount,
        min_order_amount=min_order_amount,
        total_usage_limit=total_usage_limit,
        per_user_limit=per_user_limit,
        applicable_plans=json.dumps(applicable_plans, ensure_ascii=False),
        start_date=start_date,
        end_date=end_date,
        is_active=True
    )
    db.add(new_coupon)
    db.commit()
    db.refresh(new_coupon)

    log_security_event("ADMIN_CREATE_COUPON", admin.id, {"code": code, "discount_value": discount_value})
    return {
        "status": "success",
        "message": f"Tạo mã giảm giá {code} thành công!",
        "coupon_id": new_coupon.id
    }


@router.patch("/coupons/{coupon_id}")
def admin_update_coupon(
    coupon_id: int,
    payload: Dict[str, Any] = Body(...),
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    coupon = db.query(models.DiscountCode).filter(models.DiscountCode.id == coupon_id).first()
    if not coupon:
        raise HTTPException(status_code=404, detail="Không tìm thấy mã giảm giá.")

    if "description" in payload:
        coupon.description = str(payload["description"]).strip()
    if "discount_value" in payload and payload["discount_value"] is not None:
        if isinstance(payload["discount_value"], bool):
            raise HTTPException(status_code=400, detail="Giá trị giảm giá không hợp lệ.")
        try:
            val = float(payload["discount_value"])
        except (ValueError, TypeError, OverflowError):
            raise HTTPException(status_code=400, detail="Giá trị giảm giá không hợp lệ.")
        if not math.isfinite(val):
            raise HTTPException(status_code=400, detail="Giá trị giảm giá không hợp lệ.")
        if coupon.discount_type == "percent" and not (1 <= val <= 100):
            raise HTTPException(status_code=400, detail="Phần trăm giảm phải từ 1% đến 100%.")
        if coupon.discount_type == "fixed" and not (0 < val <= 1_000_000_000):
            raise HTTPException(status_code=400, detail="Số tiền giảm cố định phải lớn hơn 0 và không vượt quá 1.000.000.000đ.")
        coupon.discount_value = val
    if "total_usage_limit" in payload and payload["total_usage_limit"] is not None:
        coupon.total_usage_limit = max(1, _safe_int_param(payload["total_usage_limit"], None, "total_usage_limit"))
    if "per_user_limit" in payload and payload["per_user_limit"] is not None:
        coupon.per_user_limit = max(1, _safe_int_param(payload["per_user_limit"], None, "per_user_limit"))
    if "min_order_amount" in payload:
        raw_min = payload["min_order_amount"]
        if raw_min in (None, ""):
            coupon.min_order_amount = 0.0
        elif isinstance(raw_min, bool):
            raise HTTPException(status_code=400, detail="Giá trị min_order_amount không hợp lệ.")
        else:
            try:
                min_val = float(raw_min)
            except (ValueError, TypeError, OverflowError):
                raise HTTPException(status_code=400, detail="Giá trị min_order_amount không hợp lệ.")
            if not math.isfinite(min_val) or min_val < 0:
                raise HTTPException(status_code=400, detail="Giá trị đơn hàng tối thiểu phải >= 0.")
            coupon.min_order_amount = min_val
    if "max_discount_amount" in payload:
        raw_max = payload["max_discount_amount"]
        if raw_max in (None, ""):
            coupon.max_discount_amount = None
        elif isinstance(raw_max, bool):
            raise HTTPException(status_code=400, detail="Giá trị max_discount_amount không hợp lệ.")
        else:
            try:
                max_val = float(raw_max)
            except (ValueError, TypeError, OverflowError):
                raise HTTPException(status_code=400, detail="Giá trị max_discount_amount không hợp lệ.")
            if not math.isfinite(max_val) or max_val <= 0:
                raise HTTPException(status_code=400, detail="Giảm giá tối đa phải lớn hơn 0.")
            coupon.max_discount_amount = max_val
    if "is_active" in payload and payload["is_active"] is not None:
        raw_active = payload["is_active"]
        if isinstance(raw_active, bool):
            coupon.is_active = raw_active
        elif isinstance(raw_active, str) and raw_active.strip().lower() in ("true", "false"):
            coupon.is_active = raw_active.strip().lower() == "true"
        else:
            raise HTTPException(status_code=400, detail="Trường 'is_active' phải là boolean.")
    if "applicable_plans" in payload and payload["applicable_plans"] is not None:
        plans_val = payload["applicable_plans"]
        if not isinstance(plans_val, list):
            plans_val = [str(plans_val)]
        coupon.applicable_plans = json.dumps(plans_val, ensure_ascii=False)
    if "start_date" in payload:
        if not payload["start_date"]:
            coupon.start_date = None
        else:
            from timezone_utils import VN_TIMEZONE
            from datetime import timezone as _tz
            try:
                d_start = datetime.strptime(str(payload["start_date"])[:10], "%Y-%m-%d")
                coupon.start_date = d_start.replace(hour=0, minute=0, second=0, tzinfo=VN_TIMEZONE).astimezone(_tz.utc).replace(tzinfo=None)
            except (ValueError, TypeError):
                raise HTTPException(status_code=400, detail="Định dạng start_date không hợp lệ (YYYY-MM-DD).")
    if "end_date" in payload:
        if not payload["end_date"]:
            coupon.end_date = None
        else:
            from timezone_utils import VN_TIMEZONE
            from datetime import timezone as _tz
            try:
                d_end = datetime.strptime(str(payload["end_date"])[:10], "%Y-%m-%d")
                coupon.end_date = d_end.replace(hour=23, minute=59, second=59, tzinfo=VN_TIMEZONE).astimezone(_tz.utc).replace(tzinfo=None)
            except (ValueError, TypeError):
                raise HTTPException(status_code=400, detail="Định dạng end_date không hợp lệ (YYYY-MM-DD).")

    db.commit()
    log_security_event("ADMIN_UPDATE_COUPON", admin.id, {"coupon_id": coupon_id, "code": coupon.code})
    return {"status": "success", "message": f"Cập nhật mã {coupon.code} thành công!"}


@router.delete("/coupons/{coupon_id}")
def admin_delete_coupon(
    coupon_id: int,
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    coupon = db.query(models.DiscountCode).filter(models.DiscountCode.id == coupon_id).first()
    if not coupon:
        raise HTTPException(status_code=404, detail="Không tìm thấy mã giảm giá.")

    coupon.is_active = False
    db.commit()

    log_security_event("ADMIN_SOFT_DELETE_COUPON", admin.id, {"coupon_id": coupon_id, "code": coupon.code})
    return {"status": "success", "message": f"Đã vô hiệu hóa mã ưu đãi {coupon.code} an toàn (không làm mất lịch sử giao dịch)."}


# =========================================================================
# AFFILIATE & COMMISSION CONTROLS (ĐỐI SOÁT HOA HỒNG)
# =========================================================================

@router.get("/affiliates/overview")
def admin_get_affiliate_overview(
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    pending_commissions = db.query(func.sum(models.ReferralCommission.commission_amount)).filter(
        models.ReferralCommission.status == "pending"
    ).scalar() or 0.0

    pending_payouts_count = db.query(models.PayoutRequest).filter(
        models.PayoutRequest.status.in_(["pending", "reviewing"])
    ).count()

    active_affiliates_count = db.query(func.count(func.distinct(models.ReferralCommission.referrer_id))).scalar() or 0
    flagged_count = db.query(models.ReferralCommission).filter(
        models.ReferralCommission.status.in_(["refunded", "flagged"])
    ).count()

    display_pending_comm = float(pending_commissions)

    return {
        "status": "success",
        "stats": {
            "pending_commission": display_pending_comm,
            "formatted_pending_commission": f"{int(display_pending_comm):,}đ".replace(",", "."),
            "pending_payouts": pending_payouts_count,
            "active_affiliates": active_affiliates_count,
            "flagged_orders": flagged_count
        }
    }


@router.get("/affiliates/commissions")
def admin_get_commissions(
    status_filter: Optional[str] = Query(None, alias="status"),
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    from routers.referrals import commission_paid_amount

    query = db.query(models.ReferralCommission).options(joinedload(models.ReferralCommission.referrer)).order_by(models.ReferralCommission.created_at.desc())
    if status_filter:
        query = query.filter(models.ReferralCommission.status == status_filter)
    rows = query.limit(500).all()
    return {
        "status": "success",
        "items": [
            {
                "id": c.id,
                "referrer_id": c.referrer_id,
                "referrer_name": c.referrer.full_name if c.referrer else "Học viên",
                "referred_user_id": c.referred_user_id,
                "payment_id": c.payment_id,
                "plan_name": c.plan_name,
                "order_amount": c.order_amount,
                "commission_amount": c.commission_amount,
                "paid_amount": commission_paid_amount(c),
                "status": c.status,
                "created_at": format_vn_datetime(c.created_at, "%d/%m/%Y") if c.created_at else "",
            }
            for c in rows
        ],
    }


@router.patch("/affiliates/commissions/{commission_id}")
def admin_process_commission(
    commission_id: int,
    payload: Dict[str, Any] = Body(...),
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    comm = db.query(models.ReferralCommission).filter(models.ReferralCommission.id == commission_id).first()
    if not comm:
        raise HTTPException(status_code=404, detail="Không tìm thấy khoản hoa hồng.")
    new_status = str(payload.get("status") or "approved").strip().lower()
    if new_status not in ("pending", "approved", "paid", "rejected", "refunded"):
        raise HTTPException(status_code=400, detail="Trạng thái hoa hồng không hợp lệ.")
    from learning_activity import lock_learner
    from routers.referrals import commission_paid_amount, referral_commissions

    lock_learner(db, comm.referrer_id)
    db.refresh(comm)
    if new_status == "paid" and comm.status != "paid":
        raise HTTPException(status_code=409, detail="Hãy xác nhận thanh toán trên yêu cầu rút tiền.")
    if commission_paid_amount(comm) > 0 and new_status != comm.status:
        raise HTTPException(status_code=409, detail="Khoản hoa hồng đã được chi trả một phần hoặc toàn bộ.")
    if new_status == "approved" and not referral_commissions(db, comm.referrer_id).filter(models.ReferralCommission.id == comm.id).first():
        raise HTTPException(status_code=400, detail="Khoản hoa hồng không có đơn VIP hợp lệ để đối soát.")
    comm.status = new_status
    comm.updated_at = utc_now()
    db.commit()
    log_security_event("ADMIN_PROCESS_COMMISSION", admin.id, {"commission_id": commission_id, "new_status": new_status})
    return {
        "status": "success",
        "commission_id": comm.id,
        "new_status": comm.status,
        "message": f"Đã cập nhật trạng thái hoa hồng #{comm.id} sang '{comm.status}'.",
    }


@router.get("/affiliates/payouts")
def admin_get_payouts(
    status_filter: Optional[str] = Query(None, alias="status"),
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    query = db.query(models.PayoutRequest).options(joinedload(models.PayoutRequest.user)).order_by(models.PayoutRequest.created_at.desc())
    if status_filter:
        query = query.filter(models.PayoutRequest.status == status_filter)

    payouts = query.limit(500).all()
    items = []
    status_labels = {
        "pending": "Đang chờ",
        "reviewing": "Cần kiểm tra",
        "processing": "Đang xử lý",
        "approved": "Đã duyệt",
        "completed": "Đã hoàn tất",
        "paid": "Đã thanh toán",
        "rejected": "Từ chối",
    }
    if payouts:
        for p in payouts:
            user_name = p.user.full_name if p.user else "Học viên"
            items.append({
                "id": p.id,
                "user_id": p.user_id,
                "user_name": user_name,
                "amount": p.amount,
                "formatted_amount": f"{int(p.amount):,}đ".replace(",", "."),
                "bank_name": p.bank_name,
                "account_number": p.account_number,
                "account_name": p.account_name,
                "created_at": format_vn_datetime(p.created_at, "%d/%m/%Y") if p.created_at else "",
                "status": p.status,
                "status_label": status_labels.get(p.status, p.status or "Từ chối"),
                "note": p.note,
                "admin_note": p.admin_note
            })
    return {"status": "success", "items": items}


@router.patch("/affiliates/payouts/{payout_id}")
def admin_process_payout(
    payout_id: int,
    payload: Dict[str, Any] = Body(...),
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    payout = db.query(models.PayoutRequest).filter(models.PayoutRequest.id == payout_id).first()
    if not payout:
        raise HTTPException(status_code=404, detail="Không tìm thấy yêu cầu rút tiền.")

    new_status = str(payload.get("status") or "approved").strip().lower()
    admin_note = str(payload.get("admin_note") or "").strip()

    if new_status not in ("pending", "reviewing", "approved", "processing", "completed", "paid", "rejected"):
        raise HTTPException(status_code=400, detail="Trạng thái không hợp lệ.")

    from learning_activity import lock_learner
    from routers.referrals import SETTLED_PAYOUT_STATUSES, allocate_payout

    lock_learner(db, payout.user_id)
    db.refresh(payout)
    if payout.status in ("paid", "completed", "rejected"):
        if new_status == payout.status or (new_status in SETTLED_PAYOUT_STATUSES and payout.status in SETTLED_PAYOUT_STATUSES):
            return {
                "status": "success",
                "message": f"Yêu cầu rút tiền đã ở trạng thái '{new_status}' trước đó.",
            }
        raise HTTPException(
            status_code=400,
            detail=f"Không thể đổi trạng thái yêu cầu rút tiền đã ở trạng thái '{payout.status}'."
        )

    if new_status in SETTLED_PAYOUT_STATUSES:
        allocate_payout(db, payout)
    payout.status = new_status
    payout.admin_note = admin_note
    payout.processed_at = utc_now()

    db.commit()
    log_security_event("ADMIN_PROCESS_PAYOUT", admin.id, {"payout_id": payout_id, "new_status": new_status})
    return {
        "status": "success",
        "message": f"Đã cập nhật trạng thái yêu cầu rút tiền thành '{new_status}' thành công."
    }


@router.get("/affiliates/fraud-alerts")
def admin_get_fraud_alerts(
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    dup_accounts = (
        db.query(models.PayoutRequest.account_number, func.count(func.distinct(models.PayoutRequest.user_id)))
        .group_by(models.PayoutRequest.account_number)
        .having(func.count(func.distinct(models.PayoutRequest.user_id)) > 1)
        .all()
    )
    dup_acc_count = len(dup_accounts)

    self_refs = db.query(models.ReferralAttribution).filter(
        models.ReferralAttribution.referrer_id == models.ReferralAttribution.referred_user_id
    ).count()
    self_ref_count = self_refs

    refunded_count = db.query(models.ReferralCommission).filter(
        models.ReferralCommission.status == "refunded"
    ).count()
    refund_count = refunded_count

    return {
        "status": "success",
        "alerts": [
            {
                "id": "dup_bank",
                "title": "Trùng phương thức nhận tiền",
                "count": dup_acc_count,
                "label": f"{dup_acc_count} cảnh báo",
                "severity": "medium",
                "description": "Nhiều tài khoản người dùng đăng ký cùng một số tài khoản ngân hàng nhận hoa hồng."
            },
            {
                "id": "self_ref",
                "title": "Tự giới thiệu",
                "count": self_ref_count,
                "label": f"{self_ref_count} cảnh báo",
                "severity": "high",
                "description": "Phát hiện tài khoản cố tình áp dụng mã giới thiệu của chính mình."
            },
            {
                "id": "refunds",
                "title": "Đơn hoàn tiền",
                "count": refund_count,
                "label": f"{refund_count} cảnh báo",
                "severity": "medium",
                "description": "Đơn hàng VIP bị yêu cầu hoàn tiền cần hủy bỏ hoa hồng tương ứng."
            }
        ]
    }


@router.get("/affiliates/tiers")
def admin_get_affiliate_tiers(
    admin: models.User = Depends(require_admin)
):
    return {
        "status": "success",
        "tiers": [
            {"tier_name": "ĐỒNG", "min_buyers": 1, "max_buyers": 4, "rate_percent": 10, "color": "#c57928", "description": "1–4 người mua → 10%"},
            {"tier_name": "BẠC", "min_buyers": 5, "max_buyers": 19, "rate_percent": 15, "color": "#6884b8", "description": "5–19 người mua → 15%"},
            {"tier_name": "VÀNG", "min_buyers": 20, "max_buyers": None, "rate_percent": 20, "color": "#c5940e", "description": "≥20 người mua → 20%"}
        ]
    }


@router.get("/system/backup-archive")
def admin_download_backup_archive(
    admin: models.User = Depends(require_admin)
):
    """Create a retained SQLite snapshot and stream its ZIP to the administrator."""
    import sqlite3
    from fastapi.responses import JSONResponse, StreamingResponse
    from starlette.background import BackgroundTask
    from database import engine
    from sqlite_backup import BackupInProgressError, open_backup_archive, sqlite_file

    source = sqlite_file(engine.url)
    if source is None:
        raise HTTPException(status_code=409, detail="Tải bản sao lưu ZIP chỉ hỗ trợ SQLite lưu trên đĩa.")
    try:
        stream, size = open_backup_archive(source, ADMIN_CATALOG_PATH)
    except BackupInProgressError:
        return JSONResponse(
            status_code=503,
            content={"code": "BACKUP_IN_PROGRESS", "detail": "Hệ thống đang tạo bản sao lưu. Vui lòng thử lại sau vài giây."},
            headers={"Retry-After": "5", "Cache-Control": "no-store"},
        )
    except (OSError, sqlite3.Error) as exc:
        logger.error("Admin SQLite backup failed for user %s (%s)", admin.id, type(exc).__name__)
        raise HTTPException(status_code=500, detail="Không thể tạo bản sao lưu SQLite.") from exc

    log_security_event("ADMIN_DOWNLOAD_BACKUP", admin.id, {})

    def archive_chunks():
        with stream:
            yield from iter(lambda: stream.read(64 * 1024), b"")

    return StreamingResponse(
        archive_chunks(),
        media_type="application/zip",
        headers={
            "Content-Disposition": 'attachment; filename="toeic_platform_backup.zip"',
            "Content-Length": str(size),
            "Content-Encoding": "identity",
            "Cache-Control": "no-store",
        },
        background=BackgroundTask(stream.close),
    )


@router.post("/videos/verify-health")
def admin_verify_video_health(
    payload: Dict[str, Any] = Body(default={}),
    admin: models.User = Depends(require_admin)
):
    """
    Worker kiểm tra tính khả dụng của video YouTube bài giảng qua oEmbed API.
    """
    from video_health import batch_verify_youtube_videos, _YOUTUBE_ID_RE
    if not isinstance(payload, dict):
        raise HTTPException(status_code=400, detail="Payload không hợp lệ.")
    raw_ids = payload.get("youtube_ids")
    if raw_ids is None or raw_ids == []:
        youtube_ids = ["iKyQzEsil3E", "XsKJQtrUsJw", "tYvgh5q0cfo"]
    else:
        if not isinstance(raw_ids, list):
            raise HTTPException(status_code=400, detail="Trường 'youtube_ids' phải là danh sách chuỗi.")
        if len(raw_ids) > 50:
            raise HTTPException(status_code=400, detail="Chỉ kiểm tra tối đa 50 video mỗi lần.")
        youtube_ids = []
        for item in raw_ids:
            if not isinstance(item, str) or not _YOUTUBE_ID_RE.match(item.strip()):
                raise HTTPException(status_code=400, detail="YouTube ID không hợp lệ.")
            youtube_ids.append(item.strip())
    return batch_verify_youtube_videos(youtube_ids)


def _safe_parse_survey_skills(raw: Optional[str]) -> list:
    if not raw:
        return []
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, list):
            return [str(x).strip() for x in parsed if str(x).strip()]
    except (ValueError, TypeError):
        pass
    return [s.strip() for s in str(raw).split(",") if s.strip()]


@router.get("/onboarding-surveys")
def get_admin_onboarding_surveys(
    page: int = Query(1, ge=1),
    size: int = Query(12, ge=1, le=100),
    search: Optional[str] = Query(None),
    source: Optional[str] = Query(None),
    purpose: Optional[str] = Query(None),
    target_score: Optional[int] = Query(None),
    latest_only: bool = Query(False),
    sort: Literal["newest", "oldest", "target_desc", "target_asc"] = Query("newest"),
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """
    Quản trị: Thống kê và danh sách khảo sát đầu vào sau khi đăng ký của học viên.
    """
    latest_ids_subq = db.query(
        func.max(models.OnboardingSurvey.id).label("max_id")
    ).group_by(models.OnboardingSurvey.user_id).subquery()

    total_surveys = db.query(func.count(models.OnboardingSurvey.id)).scalar() or 0
    unique_users = db.query(func.count(func.distinct(models.OnboardingSurvey.user_id))).scalar() or 0
    total_students = db.query(func.count(models.User.id)).filter(models.User.role != "admin").scalar() or 0

    surveyed_user_ids_subq = db.query(models.OnboardingSurvey.user_id).distinct().subquery()
    skipped_or_no_survey = (
        db.query(func.count(models.User.id))
        .join(models.UserProfile, models.UserProfile.user_id == models.User.id)
        .filter(
            models.User.role != "admin",
            models.UserProfile.onboarding_completed.is_(True),
            ~models.User.id.in_(db.query(surveyed_user_ids_subq.c.user_id)),
        )
        .scalar()
        or 0
    )

    stats_base = db.query(models.OnboardingSurvey)
    if latest_only:
        stats_base = stats_base.filter(
            models.OnboardingSurvey.id.in_(db.query(latest_ids_subq.c.max_id))
        )

    stats_rows = stats_base.all()
    avg_target_score = (
        round(sum((r.target_score or 0) for r in stats_rows) / len(stats_rows))
        if stats_rows
        else 0
    )
    avg_daily_minutes = (
        round(sum((r.daily_minutes or 0) for r in stats_rows) / len(stats_rows))
        if stats_rows
        else 0
    )

    source_counts: Dict[str, int] = {}
    purpose_counts: Dict[str, int] = {}
    target_counts: Dict[int, int] = {}
    timeline_counts: Dict[str, int] = {}

    for r in stats_rows:
        src_label = (r.source or "").strip() or "Chưa chọn"
        source_counts[src_label] = source_counts.get(src_label, 0) + 1

        purp_label = (r.purpose or "").strip() or "Chưa xác định"
        purpose_counts[purp_label] = purpose_counts.get(purp_label, 0) + 1

        if r.target_score is not None:
            ts_val = int(r.target_score)
            target_counts[ts_val] = target_counts.get(ts_val, 0) + 1

        tl_label = (r.exam_timeline or "").strip() or "Chưa rõ"
        timeline_counts[tl_label] = timeline_counts.get(tl_label, 0) + 1

    by_source = [
        {"label": k, "count": v}
        for k, v in sorted(source_counts.items(), key=lambda x: (-x[1], x[0]))
    ]
    by_purpose = [
        {"label": k, "count": v}
        for k, v in sorted(purpose_counts.items(), key=lambda x: (-x[1], x[0]))
    ]
    by_target_score = [
        {"label": f"{k}+", "score": k, "count": v}
        for k, v in sorted(target_counts.items(), key=lambda x: x[0])
    ]
    by_exam_timeline = [
        {"label": k, "count": v}
        for k, v in sorted(timeline_counts.items(), key=lambda x: (-x[1], x[0]))
    ]

    q = (
        db.query(models.OnboardingSurvey)
        .outerjoin(models.User, models.OnboardingSurvey.user_id == models.User.id)
        .outerjoin(models.UserProfile, models.UserProfile.user_id == models.User.id)
        .options(joinedload(models.OnboardingSurvey.user).joinedload(models.User.profile))
    )

    if latest_only:
        q = q.filter(models.OnboardingSurvey.id.in_(db.query(latest_ids_subq.c.max_id)))

    if source and source != "all":
        if source == "Chưa chọn":
            q = q.filter(or_(models.OnboardingSurvey.source.is_(None), models.OnboardingSurvey.source == ""))
        else:
            q = q.filter(models.OnboardingSurvey.source == source)

    if purpose and purpose != "all":
        if purpose == "Chưa xác định":
            q = q.filter(or_(models.OnboardingSurvey.purpose.is_(None), models.OnboardingSurvey.purpose == ""))
        else:
            q = q.filter(models.OnboardingSurvey.purpose == purpose)

    if target_score is not None and target_score > 0:
        q = q.filter(models.OnboardingSurvey.target_score == target_score)

    if search and search.strip():
        raw_s = search.strip()
        kw = f"%{raw_s}%"
        conditions = [
            models.User.full_name.ilike(kw),
            models.User.email.ilike(kw),
            models.OnboardingSurvey.source.ilike(kw),
            models.OnboardingSurvey.purpose.ilike(kw),
            models.OnboardingSurvey.current_level.ilike(kw),
            models.OnboardingSurvey.exam_timeline.ilike(kw),
            models.UserProfile.school_name.ilike(kw),
        ]
        if raw_s.isascii() and raw_s.isdigit():
            sid = int(raw_s)
            if sid <= 9223372036854775807:
                conditions.append(models.OnboardingSurvey.user_id == sid)
                conditions.append(models.OnboardingSurvey.id == sid)
        q = q.filter(or_(*conditions))

    filtered_total = q.count()

    ordering = {
        "newest": (models.OnboardingSurvey.created_at.desc(), models.OnboardingSurvey.id.desc()),
        "oldest": (models.OnboardingSurvey.created_at.asc(), models.OnboardingSurvey.id.asc()),
        "target_desc": (models.OnboardingSurvey.target_score.desc(), models.OnboardingSurvey.id.desc()),
        "target_asc": (models.OnboardingSurvey.target_score.asc(), models.OnboardingSurvey.id.desc()),
    }
    rows = q.order_by(*ordering[sort]).offset((page - 1) * size).limit(size).all()

    items = []
    for s in rows:
        u = s.user
        prof = u.profile if u else None
        school_name = ""
        education_status = ""
        education_status_label = ""
        edu_labels = {
            "vn": "Đang học ĐH tại VN",
            "abroad": "Du học sinh",
            "graduated_working": "Đã tốt nghiệp / Đi làm",
            "other": "Khác",
        }
        if prof:
            school_name = (prof.school_name or prof.foreign_school_name or "").strip()
            education_status = (prof.education_status or "").strip()
            education_status_label = edu_labels.get(education_status, "")
        is_updated = bool(
            s.created_at
            and s.updated_at
            and abs((s.updated_at - s.created_at).total_seconds()) >= 1
        )
        items.append({
            "id": s.id,
            "user_id": s.user_id,
            "user_name": (u.full_name if u and u.full_name else f"Học viên #{s.user_id}"),
            "user_email": (u.email if u else ""),
            "user_role": (u.role if u else "student"),
            "is_vip": bool(u and is_user_vip_active(u)),
            "avatar_url": (u.avatar_url if u else None),
            "source": (s.source or "").strip() or "Chưa chọn",
            "purpose": (s.purpose or "").strip() or "Chưa xác định",
            "target_score": s.target_score or 0,
            "current_level": (s.current_level or "").strip() or "Chưa biết",
            "exam_timeline": (s.exam_timeline or "").strip() or "Chưa rõ",
            "daily_minutes": s.daily_minutes or 0,
            "weakest_skills": _safe_parse_survey_skills(s.weakest_skills),
            "is_completed": bool(s.is_completed),
            "education_status": education_status,
            "education_status_label": education_status_label,
            "school_name": school_name,
            "current_score": prof.current_score if prof and prof.current_score else 0,
            "created_at": to_iso_utc(s.created_at) if s.created_at else None,
            "created_at_vn": format_vn_datetime(s.created_at) if s.created_at else "",
            "updated_at": to_iso_utc(s.updated_at) if s.updated_at else None,
            "updated_at_vn": format_vn_datetime(s.updated_at) if s.updated_at else "",
            "is_updated": is_updated,
        })

    return {
        "items": items,
        "total": filtered_total,
        "page": page,
        "size": size,
        "stats": {
            "total_surveys": total_surveys,
            "unique_users": unique_users,
            "total_students": total_students,
            "skipped_or_no_survey": skipped_or_no_survey,
            "avg_target_score": avg_target_score,
            "avg_daily_minutes": avg_daily_minutes,
            "top_source": by_source[0]["label"] if by_source else None,
            "by_source": by_source,
            "by_purpose": by_purpose,
            "by_target_score": by_target_score,
            "by_exam_timeline": by_exam_timeline,
        },
        "filters": {
            "sources": [x["label"] for x in by_source],
            "purposes": [x["label"] for x in by_purpose],
        },
    }


@router.delete("/onboarding-surveys/{survey_id}")
def delete_admin_onboarding_survey(
    survey_id: int,
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """
    Quản trị: Xóa một bản ghi khảo sát đầu vào.
    """
    survey = db.query(models.OnboardingSurvey).filter(models.OnboardingSurvey.id == survey_id).first()
    if not survey:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy khảo sát")

    user_id = survey.user_id
    db.delete(survey)
    db.commit()
    log_security_event("ADMIN_DELETE_ONBOARDING_SURVEY", admin.id, {"survey_id": survey_id, "user_id": user_id})
    return {"status": "success", "message": "Đã xóa bản ghi khảo sát đầu vào"}

@router.post("/ai-review-queue/ai-quality-audit")
def ai_quality_audit_review_queue(
    payload: Optional[Dict[str, Any]] = Body(default=None),
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    body = payload or {}
    ids = body.get("ids") if isinstance(body.get("ids"), list) else None
    status_filter = str(body.get("status") or "pending")
    q = db.query(models.AIReviewQuestion)
    if ids:
        clean_ids = []
        for x in ids:
            if isinstance(x, bool):
                continue
            if isinstance(x, int) and 0 < x <= 9223372036854775807:
                clean_ids.append(x)
            elif isinstance(x, str) and x.strip().isascii() and x.strip().isdigit():
                val = int(x.strip())
                if 0 < val <= 9223372036854775807:
                    clean_ids.append(val)
        if clean_ids:
            q = q.filter(models.AIReviewQuestion.id.in_(clean_ids[:12]))
    elif status_filter != "all":
        q = q.filter(models.AIReviewQuestion.status.in_(PENDING_REVIEW_STATUSES) if status_filter in PENDING_REVIEW_STATUSES
                     else models.AIReviewQuestion.status == status_filter)
    questions = q.order_by(models.AIReviewQuestion.created_at.desc()).limit(12).all()
    from ai_enhancements import audit_ai_review_batch
    return audit_ai_review_batch(questions)
