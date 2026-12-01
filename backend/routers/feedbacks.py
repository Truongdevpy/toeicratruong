from datetime import datetime
from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import func, or_

from database import get_db
import models
from auth import get_current_user, get_current_user_optional, require_admin, is_user_vip_active
from community_moderation import validate_content
from timezone_utils import utc_now, to_iso_utc

router = APIRouter(prefix="/api", tags=["feedbacks"])

VALID_CATEGORIES = ("suggestion", "bug", "content", "ui", "other")
VALID_STATUSES = ("pending", "processing", "resolved")


class FeedbackCreate(BaseModel):
    category: str = Field(default="suggestion", description="Loại phản hồi: suggestion, bug, content, ui, other")
    rating: Optional[int] = Field(default=None, ge=1, le=5, description="Đánh giá từ 1 đến 5 sao")
    title: Optional[str] = Field(default="", max_length=255, description="Tiêu đề phản hồi")
    content: str = Field(..., min_length=1, max_length=5000, description="Nội dung phản hồi")
    user_name: Optional[str] = Field(default="", max_length=100)
    user_email: Optional[str] = Field(default="", max_length=255)


class FeedbackUpdate(BaseModel):
    status: Optional[str] = None
    admin_note: Optional[str] = None


@router.post("/feedbacks")
def submit_feedback(
    payload: FeedbackCreate,
    db: Session = Depends(get_db),
    user: Optional[models.User] = Depends(get_current_user_optional)
):
    """
    Học viên hoặc khách gửi phản hồi / góp ý / báo lỗi cho hệ thống.
    """
    content = (payload.content or "").strip()
    if not content:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Nội dung phản hồi không được để trống"
        )
    title = (payload.title or "").strip()
    user_name = (user.full_name if user and user.full_name else (payload.user_name or "").strip()) or "Học viên"
    user_email = (user.email if user and user.email else (payload.user_email or "").strip()) or ""
    validate_content(content, field_label="Nội dung phản hồi")
    if title:
        validate_content(title, field_label="Tiêu đề phản hồi")
    if not user and user_name != "Học viên":
        validate_content(user_name, field_label="Tên người gửi")

    category = payload.category if payload.category in VALID_CATEGORIES else "suggestion"
    user_id = user.id if user else None

    feedback = models.Feedback(
        user_id=user_id,
        user_name=user_name,
        user_email=user_email,
        category=category,
        rating=payload.rating,
        title=title,
        content=content,
        status="pending",
        admin_note="",
        created_at=utc_now(),
        updated_at=utc_now()
    )

    db.add(feedback)
    db.commit()
    db.refresh(feedback)

    return {
        "status": "success",
        "message": "Cảm ơn bạn đã gửi phản hồi và đóng góp ý kiến cho TOEIC Master!",
        "feedback_id": feedback.id
    }


@router.get("/feedbacks/my")
def get_my_feedbacks(
    db: Session = Depends(get_db),
    user: models.User = Depends(get_current_user)
):
    """
    Lấy danh sách các phản hồi mà học viên hiện tại đã gửi.
    """
    items = db.query(models.Feedback).filter(
        models.Feedback.user_id == user.id
    ).order_by(models.Feedback.created_at.desc()).limit(100).all()

    return [
        {
            "id": f.id,
            "category": f.category,
            "rating": f.rating,
            "title": f.title,
            "content": f.content,
            "status": f.status,
            "admin_note": f.admin_note,
            "created_at": to_iso_utc(f.created_at),
        }
        for f in items
    ]


@router.get("/admin/feedbacks")
def get_admin_feedbacks(
    page: int = Query(1, ge=1),
    size: int = Query(10, ge=1, le=100),
    status_filter: Optional[str] = Query(None, alias="status"),
    category: Optional[str] = None,
    rating: Optional[int] = None,
    search: Optional[str] = None,
    db: Session = Depends(get_db),
    admin: models.User = Depends(require_admin)
):
    """
    Trang quản trị: Lấy danh sách phản hồi học viên với bộ lọc và thống kê tổng hợp.
    """
    # 1. Thống kê tổng hợp (KPI metrics)
    total_feedbacks = db.query(func.count(models.Feedback.id)).scalar() or 0
    pending_feedbacks = db.query(func.count(models.Feedback.id)).filter(models.Feedback.status == "pending").scalar() or 0
    processing_feedbacks = db.query(func.count(models.Feedback.id)).filter(models.Feedback.status == "processing").scalar() or 0
    resolved_feedbacks = db.query(func.count(models.Feedback.id)).filter(models.Feedback.status == "resolved").scalar() or 0

    avg_rating_val = db.query(func.avg(models.Feedback.rating)).filter(models.Feedback.rating.isnot(None)).scalar()
    average_rating = round(float(avg_rating_val), 1) if avg_rating_val is not None else 0.0

    # 2. Truy vấn có lọc
    q = db.query(models.Feedback)

    if status_filter and status_filter != "all":
        q = q.filter(models.Feedback.status == status_filter)

    if category and category != "all":
        q = q.filter(models.Feedback.category == category)

    if rating and rating > 0:
        q = q.filter(models.Feedback.rating == rating)

    if search:
        search_kw = f"%{search.strip()}%"
        q = q.filter(
            or_(
                models.Feedback.title.ilike(search_kw),
                models.Feedback.content.ilike(search_kw),
                models.Feedback.user_name.ilike(search_kw),
                models.Feedback.user_email.ilike(search_kw)
            )
        )

    filtered_total = q.count()
    items = q.options(joinedload(models.Feedback.user).joinedload(models.User.profile)).order_by(models.Feedback.created_at.desc()).offset((page - 1) * size).limit(size).all()

    # Old feedback can retain a contact email without an authenticated sender ID.
    contact_emails = {f.user_email.strip().lower() for f in items if f.user_id is None and f.user_email and f.user_email.strip()}
    contacts = {}
    if contact_emails:
        contacts = {
            u.email.strip().lower(): u
            for u in db.query(models.User).options(joinedload(models.User.profile))
            .filter(func.lower(func.trim(models.User.email)).in_(contact_emails)).all()
        }

    def role_label_key(user: models.User) -> str:
        if user.role == "admin":
            return "admin"
        return "vip" if is_user_vip_active(user) else "student"

    result_items = []
    for f in items:
        user_obj = f.user
        contact = contacts.get((f.user_email or "").strip().lower()) if f.user_id is None else None
        result_items.append({
            "id": f.id,
            "user_id": f.user_id,
            "user_name": f.user_name or (user_obj.full_name if user_obj else "Học viên"),
            "user_email": f.user_email or (user_obj.email if user_obj else ""),
            "category": f.category,
            "rating": f.rating,
            "title": f.title,
            "content": f.content,
            "status": f.status,
            "admin_note": f.admin_note,
            "created_at": to_iso_utc(f.created_at),
            "updated_at": to_iso_utc(f.updated_at),
            "is_vip": bool(user_obj and is_user_vip_active(user_obj)),
            "user_role": role_label_key(user_obj) if user_obj else ("student" if f.user_id is not None else None),
            "contact_role": role_label_key(contact) if contact else None,
        })

    return {
        "items": result_items,
        "total": filtered_total,
        "page": page,
        "size": size,
        "stats": {
            "total": total_feedbacks,
            "pending": pending_feedbacks,
            "processing": processing_feedbacks,
            "resolved": resolved_feedbacks,
            "average_rating": average_rating
        }
    }


@router.patch("/admin/feedbacks/{feedback_id}")
def update_admin_feedback(
    feedback_id: int,
    payload: FeedbackUpdate,
    db: Session = Depends(get_db),
    admin: models.User = Depends(require_admin)
):
    """
    Trang quản trị: Cập nhật trạng thái xử lý hoặc ghi chú nội bộ cho phản hồi.
    """
    feedback = db.query(models.Feedback).filter(models.Feedback.id == feedback_id).first()
    if not feedback:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy phản hồi"
        )

    if payload.status is not None:
        if payload.status not in VALID_STATUSES:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Trạng thái không hợp lệ. Cho phép: {', '.join(VALID_STATUSES)}"
            )
        feedback.status = payload.status

    if payload.admin_note is not None:
        feedback.admin_note = payload.admin_note.strip()

    feedback.updated_at = utc_now()
    db.commit()
    db.refresh(feedback)

    return {
        "status": "success",
        "message": "Đã cập nhật phản hồi thành công",
        "feedback": {
            "id": feedback.id,
            "status": feedback.status,
            "admin_note": feedback.admin_note,
            "updated_at": to_iso_utc(feedback.updated_at)
        }
    }


@router.delete("/admin/feedbacks/{feedback_id}")
def delete_admin_feedback(
    feedback_id: int,
    db: Session = Depends(get_db),
    admin: models.User = Depends(require_admin)
):
    """
    Trang quản trị: Xóa một phản hồi khỏi hệ thống.
    """
    feedback = db.query(models.Feedback).filter(models.Feedback.id == feedback_id).first()
    if not feedback:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy phản hồi"
        )

    db.delete(feedback)
    db.commit()

    return {
        "status": "success",
        "message": f"Đã xóa phản hồi #{feedback_id} thành công"
    }

@router.post("/admin/feedbacks/ai-triage")
def ai_triage_admin_feedbacks(
    db: Session = Depends(get_db),
    admin: models.User = Depends(require_admin),
):
    unresolved = (
        db.query(models.Feedback)
        .filter(models.Feedback.status.in_(["pending", "processing"]))
        .order_by(models.Feedback.created_at.desc())
        .limit(30)
        .all()
    )
    from ai_enhancements import triage_admin_feedbacks
    return triage_admin_feedbacks(unresolved)
