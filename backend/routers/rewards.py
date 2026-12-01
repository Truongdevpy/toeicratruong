from services.vip_email import get_email_db, send_vip_email_after_commit
import json
import logging
import threading
import weakref
from typing import Optional, List, Dict, Any
from datetime import datetime, timedelta, timezone
from timezone_utils import utc_now, get_vn_day_start_utc, format_vn_datetime

from fastapi import APIRouter, Depends, HTTPException, Query, Body, Request
from sqlalchemy.orm import Session
from sqlalchemy import func, desc, or_
from sqlalchemy.exc import IntegrityError

from database import get_db
import models
from auth import get_current_user

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/rewards", tags=["Rewards & VIP Coin Exchange"])


class _RewardLockRef:
    __slots__ = ("lock", "__weakref__")

    def __init__(self) -> None:
        self.lock = threading.Lock()

    def __enter__(self):
        self.lock.acquire()
        return self

    def __exit__(self, exc_type, exc_val, exc_tb):
        self.lock.release()
        return False


_REWARD_USER_LOCKS: "weakref.WeakValueDictionary[int, _RewardLockRef]" = weakref.WeakValueDictionary()
_REWARD_LOCKS_GUARD = threading.Lock()


def _get_user_reward_lock(user_id: int) -> _RewardLockRef:
    with _REWARD_LOCKS_GUARD:
        lock_ref = _REWARD_USER_LOCKS.get(user_id)
        if lock_ref is None:
            lock_ref = _RewardLockRef()
            _REWARD_USER_LOCKS[user_id] = lock_ref
        return lock_ref

VIP_COIN_PACKAGES = [
    {
        "id": "vip_1d",
        "name": "VIP Pro 1 Ngày",
        "duration_days": 1,
        "coins_cost": 100,
        "badge": "Trải nghiệm",
        "description": "24 giờ mở khóa toàn bộ 294 đề thi ETS, Gia sư AI & Hoàn toàn không quảng cáo.",
        "features": [
            "🚫 100% Không có bất kỳ quảng cáo nào",
            "Mở toàn bộ 294 đề thi thử TOEIC ETS",
            "Gia sư AI Gemini phân tích chi tiết đáp án",
            "Tra từ điển song ngữ Anh - Việt trực tiếp"
        ]
    },
    {
        "id": "vip_3d",
        "name": "VIP Pro 3 Ngày",
        "duration_days": 3,
        "coins_cost": 250,
        "badge": "Cuối tuần bứt phá",
        "description": "3 ngày ôn luyện tập trung cao độ cuối tuần, không gián đoạn, tiết kiệm 50 xu.",
        "features": [
            "🚫 100% Không có bất kỳ quảng cáo nào",
            "Mở toàn bộ 294 đề thi thử TOEIC ETS",
            "Dẫn chứng đáp án 👑 (Part 3, 4, 6, 7)",
            "Tối đa 150 lượt AI mỗi 24 giờ & Tiết kiệm 50 xu"
        ]
    },
    {
        "id": "vip_7d",
        "name": "VIP Pro 7 Ngày",
        "duration_days": 7,
        "coins_cost": 500,
        "badge": "Phổ biến nhất",
        "popular": True,
        "description": "1 tuần ôn luyện chuyên sâu toàn diện, chuẩn bị thi tốt nhất, tiết kiệm 200 xu.",
        "features": [
            "🚫 100% Không có bất kỳ quảng cáo nào",
            "Mở toàn bộ 294 đề thi thử TOEIC ETS",
            "Annotator vẽ & highlight bút màu trên bài đọc",
            "Lưu không giới hạn từ vựng vào Giỏ từ",
            "Tiết kiệm 200 xu so với đổi từng ngày"
        ]
    },
    {
        "id": "vip_30d",
        "name": "VIP Pro 30 Ngày",
        "duration_days": 30,
        "coins_cost": 1800,
        "badge": "1 Tháng Làm Chủ",
        "description": "30 ngày làm chủ band điểm TOEIC mục tiêu 650 - 800+, không giới hạn tính năng.",
        "features": [
            "🚫 100% Không có bất kỳ quảng cáo nào",
            "Mở toàn bộ 294 đề thi thử TOEIC ETS",
            "Tất cả đặc quyền cao cấp nhất của tài khoản VIP",
            "Tiết kiệm 1.200 xu (Chỉ 60 xu/ngày)"
        ]
    }
]

EARN_WAYS = [
    {"action": "daily_checkin", "title": "Điểm danh mỗi ngày", "reward": "+20 Xu", "desc": "Mở web điểm danh hàng ngày và duy trì chuỗi Streak."},
    {"action": "complete_test", "title": "Làm bài thi thử Full Test", "reward": "+20 Xu", "desc": "Hoàn thành 1 bài thi thử 200 câu hoặc Part bất kỳ."},
    {"action": "dictation", "title": "Luyện nghe chép chính tả", "reward": "+10 Xu", "desc": "Chép chính tả đạt độ chính xác từ 80% trở lên."},
    {"action": "vocab_master", "title": "Thuộc 10 từ vựng", "reward": "+10 Xu", "desc": "Ôn tập qua Spaced Repetition hoặc Flashcards."},
    {"action": "referral_friend", "title": "Giới thiệu bạn học", "reward": "+50 Xu", "desc": "Bạn bè nhập mã giới thiệu của bạn khi đăng ký tài khoản."}
]


def _ensure_user_profile(user: models.User, db: Session, *, commit: bool = True) -> models.UserProfile:
    uid = user.id
    profile = user.profile
    if not profile:
        profile = models.UserProfile(user_id=uid, coins=100)
        db.add(profile)
        if not commit:
            db.flush()
            return profile
        try:
            db.commit()
            db.refresh(profile)
        except IntegrityError:
            db.rollback()
            profile = db.query(models.UserProfile).filter(models.UserProfile.user_id == uid).first()
    if profile and getattr(profile, "coins", None) is None:
        profile.coins = 100
        if commit:
            db.commit()
    return profile


def _to_naive_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    if dt.tzinfo is not None:
        return dt.astimezone(timezone.utc).replace(tzinfo=None)
    return dt


def _check_vip_status(user: models.User, profile: models.UserProfile, db: Session):
    now = utc_now()
    is_vip = user.role in ["vip", "admin"]
    remaining_days = None

    vip_exp = _to_naive_utc(profile.vip_expires_at if profile else None)
    if profile and vip_exp:
        if now > vip_exp:
            is_vip = user.role == "admin"
        else:
            diff = vip_exp - now
            remaining_days = max(1, diff.days + (1 if diff.seconds > 0 else 0))

    return is_vip, remaining_days


@router.get("/my-rewards")
def get_my_rewards(
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    profile = _ensure_user_profile(user, db)
    is_vip, remaining_days = _check_vip_status(user, profile, db)

    # Check if claimed daily today
    today_start = get_vn_day_start_utc()
    today_claim = db.query(models.CoinTransaction).filter(
        models.CoinTransaction.user_id == user.id,
        models.CoinTransaction.action == "DAILY_CHECKIN",
        models.CoinTransaction.created_at >= today_start
    ).first()

    # Recent history
    history_records = db.query(models.CoinTransaction).filter(
        models.CoinTransaction.user_id == user.id
    ).order_by(models.CoinTransaction.created_at.desc()).limit(20).all()

    history = [
        {
            "id": r.id,
            "amount": r.amount,
            "formatted_amount": f"+{r.amount} Xu" if r.amount > 0 else f"{r.amount} Xu",
            "balance_after": r.balance_after,
            "action": r.action,
            "description": r.description,
            "created_at": format_vn_datetime(r.created_at, "%d/%m/%Y %H:%M")
        }
        for r in history_records
    ]

    return {
        "status": "success",
        "coins": profile.coins or 0,
        "is_vip": is_vip,
        "role": user.role,
        "vip_expires_at": format_vn_datetime(profile.vip_expires_at, "%d/%m/%Y %H:%M") if profile.vip_expires_at else None,
        "vip_is_lifetime": profile.vip_is_lifetime,
        "remaining_vip_days": remaining_days,
        "can_claim_daily": today_claim is None,
        "daily_reward_amount": 20,
        "streak_days": profile.streak_days or 1,
        "packages": VIP_COIN_PACKAGES,
        "earn_ways": EARN_WAYS,
        "history": history
    }


@router.post("/claim-daily")
def claim_daily_coins(
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    with _get_user_reward_lock(user.id):
        return _claim_daily_coins_locked(user, db)


def _claim_daily_coins_locked(user: models.User, db: Session):
    profile = _ensure_user_profile(user, db)

    today_start = get_vn_day_start_utc()
    existing = db.query(models.CoinTransaction).filter(
        models.CoinTransaction.user_id == user.id,
        models.CoinTransaction.action == "DAILY_CHECKIN",
        models.CoinTransaction.created_at >= today_start
    ).first()

    if existing:
        return {
            "status": "already_claimed",
            "message": "Bạn đã điểm danh nhận xu hôm nay rồi. Hãy quay lại vào ngày mai nhé!",
            "coins": profile.coins or 0
        }

    # Reward 20 coins, +10 bonus if streak >= 7
    streak = profile.streak_days or 1
    reward = 30 if streak >= 7 else 20

    db.query(models.UserProfile).filter(
        models.UserProfile.user_id == user.id
    ).update(
        {models.UserProfile.coins: func.coalesce(models.UserProfile.coins, 0) + reward},
        synchronize_session=False
    )
    db.flush()
    db.refresh(profile)
    new_balance = profile.coins or 0

    tx = models.CoinTransaction(
        user_id=user.id,
        amount=reward,
        balance_after=new_balance,
        action="DAILY_CHECKIN",
        description=f"Điểm danh hàng ngày (Streak {streak} ngày)"
    )
    db.add(tx)
    db.commit()

    return {
        "status": "success",
        "coins_added": reward,
        "new_balance": new_balance,
        "message": f"Điểm danh thành công! Bạn nhận được +{reward} Xu."
    }


@router.post("/redeem-vip")
def redeem_vip_with_coins(
    payload: Dict[str, Any] = Body(...),
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_email_db)
):
    with _get_user_reward_lock(user.id):
        return _redeem_vip_with_coins_locked(payload, user, db)


def _redeem_vip_with_coins_locked(payload: Dict[str, Any], user: models.User, db: Session):
    package_id = str(payload.get("package_id") or "").strip()
    pkg = next((p for p in VIP_COIN_PACKAGES if p["id"] == package_id), None)
    if not pkg:
        raise HTTPException(status_code=400, detail="Gói VIP đổi xu không hợp lệ.")

    from learning_activity import lock_learner
    from payments import extend_vip_expiry

    lock_learner(db, user.id)
    profile = _ensure_user_profile(user, db, commit=False)
    db.flush()
    db.refresh(profile)
    if profile.vip_is_lifetime:
        raise HTTPException(status_code=409, detail="Tài khoản đã có VIP trọn đời.")
    coins_needed = pkg["coins_cost"]
    current_coins = profile.coins or 0

    if current_coins < coins_needed:
        missing = coins_needed - current_coins
        raise HTTPException(
            status_code=400,
            detail=f"Số xu hiện tại ({current_coins} Xu) không đủ để đổi gói {pkg['name']}. Bạn còn thiếu {missing} Xu."
        )

    duration_days = pkg["duration_days"]
    now = utc_now()

    # Calculate new expiry: if already active in future, extend it; otherwise start from now
    new_expiry = extend_vip_expiry(profile.vip_expires_at, duration_days, now)

    # Atomic balance deduction to prevent concurrent double-spend
    updated = db.query(models.UserProfile).filter(
        models.UserProfile.user_id == user.id,
        models.UserProfile.coins >= coins_needed
    ).update(
        {
            models.UserProfile.coins: models.UserProfile.coins - coins_needed,
            models.UserProfile.vip_expires_at: new_expiry,
        },
        synchronize_session=False
    )
    if updated == 0:
        raise HTTPException(
            status_code=400,
            detail=f"Số xu hiện tại ({current_coins} Xu) không đủ để đổi gói {pkg['name']}."
        )
    db.flush()
    db.refresh(profile)
    new_coins = profile.coins or 0

    if user.role != "admin":
        user.role = "vip"

    tx = models.CoinTransaction(
        user_id=user.id,
        amount=-coins_needed,
        balance_after=new_coins,
        action="REDEEM_VIP",
        description=f"Đổi {pkg['name']} ({duration_days} ngày VIP - 100% Không quảng cáo)"
    )
    db.add(tx)
    db.commit()

    formatted_expiry = format_vn_datetime(new_expiry, "%d/%m/%Y %H:%M")
    send_vip_email_after_commit(db, (user.email, user.full_name or "", pkg["name"], formatted_expiry))
    diff = new_expiry - now
    remaining_days = max(1, diff.days + (1 if diff.seconds > 0 else 0))

    return {
        "status": "success",
        "message": f"Chúc mừng! Bạn đã đổi thành công gói {pkg['name']}! Thời hạn VIP đến {formatted_expiry} (Trải nghiệm học tập 100% Không quảng cáo).",
        "package_name": pkg["name"],
        "coins_deducted": coins_needed,
        "new_balance": new_coins,
        "vip_expires_at": formatted_expiry,
        "remaining_vip_days": remaining_days,
        "is_vip": True
    }


@router.post("/earn-reward")
def earn_study_reward(
    payload: Dict[str, Any] = Body(...),
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    from learning_activity import lock_learner
    with _get_user_reward_lock(user.id):
        lock_learner(db, user.id)
        return _earn_study_reward_locked(payload, user, db)


def _earn_study_reward_locked(payload: Dict[str, Any], user: models.User, db: Session):
    action_type = str(payload.get("action") or "").strip()
    profile = _ensure_user_profile(user, db)

    rewards_map = {
        "complete_test": (20, "Hoàn thành bài thi thử TOEIC"),
        "dictation": (10, "Hoàn thành bài luyện nghe chép chính tả"),
        "vocab_master": (10, "Hoàn thành phiên học từ vựng"),
        "practice_part": (10, "Luyện tập câu hỏi theo Part"),
    }

    if action_type not in rewards_map:
        raise HTTPException(status_code=400, detail="Hành động tích xu không hợp lệ.")

    # 1. Daily study reward cap (100 coins/day)
    today_start = get_vn_day_start_utc()
    today_earned = db.query(func.sum(models.CoinTransaction.amount)).filter(
        models.CoinTransaction.user_id == user.id,
        models.CoinTransaction.amount > 0,
        models.CoinTransaction.action.in_(["COMPLETE_TEST", "DICTATION", "VOCAB_MASTER", "PRACTICE_PART"]),
        models.CoinTransaction.created_at >= today_start
    ).scalar() or 0

    DAILY_CAP = 100
    if today_earned >= DAILY_CAP:
        raise HTTPException(
            status_code=400,
            detail=f"Bạn đã đạt giới hạn tích tối đa {DAILY_CAP} Xu thưởng học tập trong ngày hôm nay. Hãy quay lại vào ngày mai nhé!"
        )

    base_reward, reward_desc = rewards_map[action_type]

    # 2. Authentication of actual test completion for complete_test
    if action_type == "complete_test":
        attempt_id = payload.get("attempt_id")
        if not attempt_id:
            raise HTTPException(
                status_code=400,
                detail="Thiếu mã kết quả bài thi (attempt_id) để xác thực nhận xu."
            )
        if isinstance(attempt_id, bool):
            raise HTTPException(status_code=400, detail="Mã kết quả bài thi không hợp lệ.")
        try:
            attempt_int = int(attempt_id)
        except (ValueError, TypeError, OverflowError):
            raise HTTPException(status_code=400, detail="Mã kết quả bài thi không hợp lệ.")
        if attempt_int < 1 or attempt_int > 9223372036854775807:
            raise HTTPException(status_code=400, detail="Mã kết quả bài thi không hợp lệ.")

        attempt = db.query(models.TestAttempt).filter(
            models.TestAttempt.id == attempt_int,
            models.TestAttempt.user_id == user.id
        ).first()
        if not attempt:
            raise HTTPException(
                status_code=400,
                detail="Bài thi không tồn tại hoặc không thuộc quyền sở hữu của bạn."
            )

        already_rewarded = db.query(models.CoinTransaction).filter(
            models.CoinTransaction.user_id == user.id,
            models.CoinTransaction.description.contains(f"(attempt:{attempt_int})")
        ).first()
        if already_rewarded:
            raise HTTPException(
                status_code=400,
                detail="Bài thi thử này đã được nhận Xu thưởng trước đó."
            )
        reward_desc = f"Hoàn thành bài thi thử TOEIC (attempt:{attempt_int})"
    else:
        # Cooldown check for repetitive study actions (30s cooldown across study actions)
        study_actions = {"DICTATION", "VOCAB_MASTER", "PRACTICE_PART"}
        action_upper = action_type.upper()
        action_filter = (
            models.CoinTransaction.action.in_(study_actions)
            if action_upper in study_actions
            else (models.CoinTransaction.action == action_upper)
        )
        recent_tx = db.query(models.CoinTransaction).filter(
            models.CoinTransaction.user_id == user.id,
            action_filter,
            models.CoinTransaction.created_at >= utc_now() - timedelta(seconds=30)
        ).first()
        if recent_tx:
            raise HTTPException(
                status_code=429,
                detail="Bạn đang thao tác quá nhanh. Vui lòng hoàn thành phiên học tập trước khi nhận thêm Xu."
            )

        evidence_cutoff = utc_now() - timedelta(hours=2)
        if action_type == "dictation":
            recent_dict = db.query(models.DictationAttempt).filter(
                models.DictationAttempt.user_id == user.id,
                models.DictationAttempt.created_at >= evidence_cutoff,
            ).order_by(models.DictationAttempt.id.desc()).first()
            if not recent_dict:
                raise HTTPException(
                    status_code=400,
                    detail="Bạn cần hoàn thành ít nhất một bài luyện nghe chép chính tả trước khi nhận Xu."
                )
            already = db.query(models.CoinTransaction).filter(
                models.CoinTransaction.user_id == user.id,
                models.CoinTransaction.description.contains(f"(dictation:{recent_dict.id})"),
            ).first()
            if already:
                raise HTTPException(
                    status_code=400,
                    detail="Phiên luyện nghe chép chính tả này đã được nhận Xu thưởng trước đó."
                )
            reward_desc = f"{reward_desc} (dictation:{recent_dict.id})"
        elif action_type == "practice_part":
            recent_q = db.query(models.QuestionAttempt).filter(
                models.QuestionAttempt.user_id == user.id,
                models.QuestionAttempt.created_at >= evidence_cutoff,
            ).order_by(models.QuestionAttempt.id.desc()).first()
            if not recent_q:
                raise HTTPException(
                    status_code=400,
                    detail="Bạn cần hoàn thành ít nhất một câu hỏi luyện tập trước khi nhận Xu."
                )
            already = db.query(models.CoinTransaction).filter(
                models.CoinTransaction.user_id == user.id,
                models.CoinTransaction.description.contains(f"(practice:{recent_q.id})"),
            ).first()
            if already:
                raise HTTPException(
                    status_code=400,
                    detail="Phiên luyện tập này đã được nhận Xu thưởng trước đó."
                )
            reward_desc = f"{reward_desc} (practice:{recent_q.id})"
        elif action_type == "vocab_master":
            recent_fc = db.query(models.UserFlashcard).filter(
                models.UserFlashcard.user_id == user.id,
                or_(
                    models.UserFlashcard.last_reviewed_at >= evidence_cutoff,
                    models.UserFlashcard.created_at >= evidence_cutoff,
                ),
            ).order_by(models.UserFlashcard.id.desc()).first()
            if not recent_fc:
                raise HTTPException(
                    status_code=400,
                    detail="Bạn cần ôn tập ít nhất một thẻ từ vựng trước khi nhận Xu."
                )
            ts_ref = recent_fc.last_reviewed_at or recent_fc.created_at
            ts_key = int((ts_ref.replace(tzinfo=timezone.utc) if ts_ref.tzinfo is None else ts_ref).timestamp()) if ts_ref else 0
            vocab_tag = f"vocab:{recent_fc.id}:r{recent_fc.repetitions or 0}:{ts_key}"
            already = db.query(models.CoinTransaction).filter(
                models.CoinTransaction.user_id == user.id,
                models.CoinTransaction.description.contains(f"({vocab_tag})"),
            ).first()
            if already:
                raise HTTPException(
                    status_code=400,
                    detail="Phiên học từ vựng này đã được nhận Xu thưởng trước đó."
                )
            reward_desc = f"{reward_desc} ({vocab_tag})"

    coins_reward = min(base_reward, DAILY_CAP - today_earned)
    db.query(models.UserProfile).filter(
        models.UserProfile.user_id == user.id
    ).update(
        {models.UserProfile.coins: func.coalesce(models.UserProfile.coins, 0) + coins_reward},
        synchronize_session=False
    )
    db.flush()
    db.refresh(profile)
    new_balance = profile.coins or 0

    tx = models.CoinTransaction(
        user_id=user.id,
        amount=coins_reward,
        balance_after=new_balance,
        action=action_type.upper(),
        description=reward_desc
    )
    db.add(tx)
    db.commit()

    return {
        "status": "success",
        "coins_added": coins_reward,
        "new_balance": new_balance,
        "message": f"Tuyệt vời! Bạn nhận được +{coins_reward} Xu thưởng: {reward_desc}."
    }
