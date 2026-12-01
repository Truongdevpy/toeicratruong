import hashlib
import json
import math
import logging
import threading
import weakref
from typing import Optional, List, Dict, Any
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, Body, Request
from sqlalchemy.orm import Session
from sqlalchemy import case, func, desc
from sqlalchemy.exc import IntegrityError

from database import get_db
import models
from auth import get_current_user
from timezone_utils import utc_now, format_vn_datetime
from admin_payment_reporting import completed_payment_filter
from learning_activity import lock_learner
from public_urls import public_base_url

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/referrals", tags=["Referral & Affiliate"])

PAYOUT_HOLD_STATUSES = ("pending", "reviewing", "approved", "processing", "completed", "paid")
SETTLED_PAYOUT_STATUSES = ("completed", "paid")
class _UserLockRef:
    __slots__ = ("lock", "__weakref__")

    def __init__(self) -> None:
        self.lock = threading.Lock()

    def __enter__(self):
        self.lock.acquire()
        return self

    def __exit__(self, exc_type, exc_val, exc_tb):
        self.lock.release()
        return False


_PAYOUT_USER_LOCKS: "weakref.WeakValueDictionary[int, _UserLockRef]" = weakref.WeakValueDictionary()
_PAYOUT_LOCKS_GUARD = threading.Lock()


def _get_user_payout_lock(user_id: int) -> _UserLockRef:
    with _PAYOUT_LOCKS_GUARD:
        lock_ref = _PAYOUT_USER_LOCKS.get(user_id)
        if lock_ref is None:
            lock_ref = _UserLockRef()
            _PAYOUT_USER_LOCKS[user_id] = lock_ref
        return lock_ref


def referral_commissions(db: Session, user_id: int):
    commission = models.ReferralCommission
    return db.query(commission).join(models.Payment, commission.payment_id == models.Payment.id).filter(
        commission.referrer_id == user_id,
        commission.referrer_id != commission.referred_user_id,
        commission.referred_user_id == models.Payment.user_id,
        completed_payment_filter(),
    )


def commission_paid_amount(commission: models.ReferralCommission) -> float:
    if commission.status == "paid":
        return float(commission.commission_amount)
    return float(commission.paid_amount or 0)


def eligible_commissions(db: Session, user_id: int):
    return referral_commissions(db, user_id).filter(models.ReferralCommission.status.in_(("approved", "paid")))


def _get_payout_hold_amount(user_id: int, db: Session) -> float:
    payout = models.PayoutRequest
    holds = db.query(payout.status, func.sum(payout.amount)).filter(
        models.PayoutRequest.user_id == user_id,
        models.PayoutRequest.status.in_(PAYOUT_HOLD_STATUSES)
    ).group_by(payout.status).all()
    held = sum(amount for _, amount in holds)
    settled = sum(amount for state, amount in holds if state in SETTLED_PAYOUT_STATUSES)
    commission = models.ReferralCommission
    allocated = eligible_commissions(db, user_id).with_entities(func.coalesce(func.sum(case(
        (commission.status == "paid", commission.commission_amount),
        else_=commission.paid_amount,
    )), 0)).scalar()
    return held + max(0, allocated - settled)


def allocate_payout(db: Session, payout: models.PayoutRequest) -> None:
    """Apply this payout and any unallocated legacy payouts in FIFO order."""
    commission = models.ReferralCommission
    rows = eligible_commissions(db, payout.user_id).order_by(commission.created_at, commission.id).all()
    settled = db.query(func.coalesce(func.sum(models.PayoutRequest.amount), 0)).filter(
        models.PayoutRequest.user_id == payout.user_id,
        models.PayoutRequest.id != payout.id,
        models.PayoutRequest.status.in_(SETTLED_PAYOUT_STATUSES),
    ).scalar()
    allocated = sum(commission_paid_amount(row) for row in rows)
    required = max(settled, allocated) + payout.amount
    if required > sum(row.commission_amount for row in rows):
        raise HTTPException(status_code=400, detail="Không đủ hoa hồng hợp lệ để thanh toán yêu cầu rút tiền này.")
    remaining = required - allocated
    for row in rows:
        if remaining <= 0:
            break
        already_paid = commission_paid_amount(row)
        applied = min(row.commission_amount - already_paid, remaining)
        if applied > 0:
            row.paid_amount = already_paid + applied
            remaining -= applied
            if row.paid_amount >= row.commission_amount:
                row.status = "paid"
            row.updated_at = utc_now()

def get_referral_tier(vip_buyers_count: int) -> Dict[str, Any]:
    if vip_buyers_count >= 20:
        return {
            "tier_name": "Vàng",
            "tier_code": "gold",
            "rate": 0.20,
            "rate_percent": 20,
            "min_buyers": 20,
            "next_tier": None,
            "buyers_needed": 0
        }
    elif vip_buyers_count >= 5:
        return {
            "tier_name": "Bạc",
            "tier_code": "silver",
            "rate": 0.15,
            "rate_percent": 15,
            "min_buyers": 5,
            "next_tier": "Vàng",
            "buyers_needed": 20 - vip_buyers_count
        }
    else:
        return {
            "tier_name": "Đồng",
            "tier_code": "bronze",
            "rate": 0.10,
            "rate_percent": 10,
            "min_buyers": 1,
            "next_tier": "Bạc",
            "buyers_needed": max(1, 5 - vip_buyers_count)
        }

@router.get("/my-info")
def get_my_referral_info(
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    uid = user.id
    profile = user.profile
    needs_commit = False
    if not profile:
        profile = models.UserProfile(user_id=uid, referral_code=f"RT{100000 + uid}")
        db.add(profile)
        needs_commit = True
    elif not profile.referral_code:
        profile.referral_code = f"RT{100000 + uid}"
        needs_commit = True

    if needs_commit:
        try:
            db.commit()
            db.refresh(profile)
        except IntegrityError:
            db.rollback()
            profile = db.query(models.UserProfile).filter(models.UserProfile.user_id == uid).first()
            if profile and not profile.referral_code:
                profile.referral_code = f"RT{100000 + uid}"
                db.commit()
        except Exception:
            db.rollback()
            raise

    ref_code = profile.referral_code

    # 1. Total link clicks
    clicks_count = db.query(models.ReferralVisit).filter(models.ReferralVisit.referral_code == ref_code).count()

    # 2. Registered friends (exact SQL aggregate count, consistent across >1000 records)
    registered_count = db.query(models.ReferralAttribution).filter(
        models.ReferralAttribution.referrer_id == user.id
    ).count()

    # 3. Commissions & VIP buyers (exact SQL aggregates matching request_payout)
    commissions_query = referral_commissions(db, user.id)
    vip_buyers_count = int(
        commissions_query.with_entities(func.count(func.distinct(models.ReferralCommission.referred_user_id))).filter(
            models.ReferralCommission.status.in_(["pending", "approved", "paid"]),
        ).scalar() or 0
    )

    tier_info = get_referral_tier(vip_buyers_count)

    total_commission = float(
        eligible_commissions(db, user.id).with_entities(
            func.coalesce(func.sum(models.ReferralCommission.commission_amount), 0)
        ).scalar() or 0
    )
    pending_commission = float(
        commissions_query.with_entities(func.coalesce(func.sum(models.ReferralCommission.commission_amount), 0.0)).filter(
            models.ReferralCommission.status == "pending",
        ).scalar() or 0.0
    )

    commissions = commissions_query.order_by(models.ReferralCommission.created_at.desc()).limit(20).all()

    # Payouts calculation
    total_requested_or_paid = _get_payout_hold_amount(user.id, db)
    available_balance = max(0.0, total_commission - total_requested_or_paid)

    comm_status_labels = {
        "pending": "Chờ duyệt",
        "approved": "Đã duyệt",
        "paid": "Đã thanh toán",
        "rejected": "Từ chối",
        "refunded": "Đã hoàn tiền",
        "flagged": "Cần kiểm tra",
    }
    history_items = []
    if commissions:
        for c in commissions[:20]:
            history_items.append({
                "id": c.id,
                "created_at": format_vn_datetime(c.created_at, "%d/%m/%Y") if c.created_at else "",
                "plan_name": c.plan_name,
                "amount": c.commission_amount,
                "paid_amount": commission_paid_amount(c),
                "formatted_amount": f"+{int(c.commission_amount):,}đ".replace(",", "."),
                "status": c.status,
                "status_label": comm_status_labels.get(c.status, "Chờ duyệt"),
            })

    share_url = f"{public_base_url()}/ref/{ref_code}"

    return {
        "status": "success",
        "referral_code": ref_code,
        "share_url": share_url,
        "stats": {
            "clicks_count": clicks_count,
            "registered_count": registered_count,
            "vip_buyers_count": vip_buyers_count,
            "total_commission": total_commission,
            "formatted_total_commission": f"{int(total_commission):,}đ".replace(",", "."),
            "pending_commission": pending_commission,
            "available_balance": available_balance,
            "formatted_available_balance": f"{int(available_balance):,}đ".replace(",", "."),
        },
        "tier": tier_info,
        "history": history_items
    }

@router.get("/validate-code")
def validate_referral_code(
    code: str = Query(..., description="Referral code to check"),
    db: Session = Depends(get_db)
):
    clean_code = str(code or "").strip().upper()
    if not clean_code:
        return {"valid": False, "message": "Vui lòng nhập mã giới thiệu."}

    ref_profile = db.query(models.UserProfile).filter(
        func.upper(models.UserProfile.referral_code) == clean_code
    ).first()

    if not ref_profile:
        return {
            "valid": False,
            "message": "Mã giới thiệu không tồn tại trên hệ thống."
        }

    referrer_user = db.query(models.User).filter(models.User.id == ref_profile.user_id).first()
    referrer_name = referrer_user.full_name if referrer_user else "Người giới thiệu"

    return {
        "valid": True,
        "referral_code": clean_code,
        "referrer_name": referrer_name,
        "message": f"Mã giới thiệu hợp lệ từ {referrer_name}!"
    }


@router.post("/track-visit")
def track_visit(
    request: Request,
    code: str = Query(..., description="Referral code"),
    db: Session = Depends(get_db)
):
    clean_code = code.strip().upper()
    referrer_profile = db.query(models.UserProfile).filter(
        func.upper(models.UserProfile.referral_code) == clean_code
    ).first()

    if not referrer_profile:
        return {"status": "ignored", "message": "Mã giới thiệu không tồn tại."}

    from rate_limit import get_client_ip
    client_ip = get_client_ip(request)
    user_agent = request.headers.get("user-agent", "")[:250]
    ip_seed = client_ip or f"ua:{user_agent}"
    ip_hash = hashlib.sha256(ip_seed.encode("utf-8")).hexdigest()

    recent_cutoff = utc_now() - timedelta(hours=1)
    recent_visit = db.query(models.ReferralVisit.id).filter(
        models.ReferralVisit.referral_code == clean_code,
        models.ReferralVisit.ip_hash == ip_hash,
        models.ReferralVisit.created_at >= recent_cutoff,
    ).first()
    if recent_visit:
        return {"status": "ignored", "message": "Lượt truy cập đã được ghi nhận gần đây."}

    visit = models.ReferralVisit(
        referral_code=clean_code,
        referrer_id=referrer_profile.user_id,
        ip_hash=ip_hash,
        user_agent=user_agent,
    )
    db.add(visit)
    db.commit()

    return {"status": "success", "message": "Ghi nhận lượt truy cập giới thiệu."}

@router.post("/payout-request")
def request_payout(
    payload: Dict[str, Any] = Body(...),
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    raw_amount = payload.get("amount")
    if isinstance(raw_amount, bool):
        raise HTTPException(status_code=400, detail="Số tiền yêu cầu rút không hợp lệ.")
    try:
        amount = float(raw_amount or 0)
    except (ValueError, TypeError, OverflowError):
        raise HTTPException(status_code=400, detail="Số tiền yêu cầu rút không hợp lệ.")
    if not math.isfinite(amount) or not amount.is_integer():
        raise HTTPException(status_code=400, detail="Số tiền yêu cầu rút không hợp lệ.")

    if amount < 100000:
        raise HTTPException(status_code=400, detail="Số tiền rút tối thiểu là 100.000đ.")
    if amount > 1_000_000_000:
        raise HTTPException(status_code=400, detail="Số tiền rút vượt quá giới hạn cho phép.")

    for fld, label in (
        ("bank_name", "Tên ngân hàng"),
        ("account_number", "Số tài khoản"),
        ("account_name", "Tên chủ tài khoản"),
        ("note", "Ghi chú"),
    ):
        val = payload.get(fld)
        if val is not None and not isinstance(val, str):
            raise HTTPException(status_code=400, detail=f"{label} phải là chuỗi ký tự.")

    bank_name = (payload.get("bank_name") or "").strip()[:120]
    account_number = (payload.get("account_number") or "").strip()[:50]
    account_name = (payload.get("account_name") or "").strip().upper()[:120]
    note = (payload.get("note") or "").strip()[:500]

    if not bank_name or not account_number or not account_name:
        raise HTTPException(status_code=400, detail="Vui lòng điền đầy đủ tên ngân hàng, số tài khoản và tên chủ tài khoản.")

    with _get_user_payout_lock(user.id):
        lock_learner(db, user.id)
        total_commission = float(eligible_commissions(db, user.id).with_entities(
            func.coalesce(func.sum(models.ReferralCommission.commission_amount), 0)
        ).scalar() or 0)

        total_payout_hold = _get_payout_hold_amount(user.id, db)

        available = total_commission - total_payout_hold
        if amount > available:
            raise HTTPException(status_code=400, detail=f"Số dư khả dụng ({int(available):,}đ) không đủ để rút {int(amount):,}đ.")

        payout = models.PayoutRequest(
            user_id=user.id,
            amount=amount,
            bank_name=bank_name,
            account_number=account_number,
            account_name=account_name,
            note=note,
            status="pending"
        )
        db.add(payout)
        db.commit()
        db.refresh(payout)

    return {
        "status": "success",
        "message": f"Đã gửi yêu cầu rút {int(amount):,}đ thành công. Bộ phận Kế toán sẽ đối soát và xử lý trong vòng 1-3 ngày làm việc.",
        "payout_id": payout.id
    }
