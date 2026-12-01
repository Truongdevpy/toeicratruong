from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from database import get_db
import models
from auth import get_current_user
from timezone_utils import format_vn_datetime, to_iso_utc

router = APIRouter(prefix="/api/notifications", tags=["notifications"])

@router.get("")
def get_notifications(
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    base_q = db.query(models.Notification).filter(
        models.Notification.user_id == user.id
    )
    unread_count = base_q.filter(models.Notification.is_read == False).count()
    notifs = base_q.order_by(models.Notification.created_at.desc()).offset(offset).limit(limit).all()

    return {
        "unread_count": unread_count,
        "notifications": [
            {
                "id": n.id,
                "title": n.title,
                "message": n.message,
                "type": n.type,
                "is_read": n.is_read,
                "link": n.link,
                "created_at": format_vn_datetime(n.created_at) if n.created_at else "",
                "created_at_raw": to_iso_utc(n.created_at)
            }
            for n in notifs
        ]
    }

@router.post("/mark-all-read")
def mark_all_read(
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    db.query(models.Notification).filter(
        models.Notification.user_id == user.id
    ).update({"is_read": True})
    db.commit()
    return {"status": "success", "message": "Đã đánh dấu đọc tất cả"}