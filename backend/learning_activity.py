"""Record study side effects inside the caller's submission transaction."""

from datetime import timedelta

from sqlalchemy import func, update
from sqlalchemy.orm import Session

import models
from streak_service import calculate_study_hours
from timezone_utils import get_vn_day_start_utc, utc_now


STUDY_REWARDS = {
    "complete_test": (20, "Hoàn thành bài thi thử TOEIC", "attempt"),
    "dictation": (10, "Hoàn thành bài luyện nghe chép chính tả", "dictation"),
    "practice_part": (10, "Luyện tập câu hỏi theo Part", "practice"),
}
REPEATING_REWARDS = ("DICTATION", "VOCAB_MASTER", "PRACTICE_PART")
DAILY_STUDY_CAP = 100


def submission_key(payload: dict) -> str | None:
    value = payload.get("client_attempt_id") or payload.get("attempt_id")
    if not isinstance(value, (str, int)) or isinstance(value, bool):
        return None
    return str(value).strip()[:128] or None


def lock_learner(db: Session, user_id: int) -> None:
    # Acquires a write lock before checking for receipts. SQLite serializes
    # writers while PostgreSQL locks just this learner's row.
    db.execute(update(models.User).where(models.User.id == user_id).values(
        token_version=models.User.token_version,
    ).execution_options(synchronize_session=False))


def _award_coins(db: Session, profile: models.UserProfile, action: str, attempt_id: int) -> int:
    amount, description, label = STUDY_REWARDS[action]
    description = f"{description} ({label}:{attempt_id})"
    ledger = db.query(models.CoinTransaction).filter(models.CoinTransaction.user_id == profile.user_id)
    if ledger.filter(models.CoinTransaction.description.contains(f"({label}:{attempt_id})")).first():
        return 0
    now = utc_now()
    if action.upper() in REPEATING_REWARDS and ledger.filter(
        models.CoinTransaction.action.in_(REPEATING_REWARDS),
        models.CoinTransaction.created_at >= now - timedelta(seconds=30),
    ).first():
        return 0
    earned_today = ledger.with_entities(func.sum(models.CoinTransaction.amount)).filter(
        models.CoinTransaction.action.in_((*REPEATING_REWARDS, "COMPLETE_TEST")),
        models.CoinTransaction.amount > 0,
        models.CoinTransaction.created_at >= get_vn_day_start_utc(),
    ).scalar() or 0
    amount = min(amount, max(0, DAILY_STUDY_CAP - earned_today))
    if amount:
        profile.coins = (profile.coins or 0) + amount
        db.add(models.CoinTransaction(
            user_id=profile.user_id, amount=amount, balance_after=profile.coins,
            action=action.upper(), description=description, created_at=now,
        ))
    return amount


def record_study_progress(db: Session, user: models.User, attempt, reward: str) -> dict:
    from routers.leaderboard import sync_user_to_leaderboard

    profile = db.query(models.UserProfile).filter_by(user_id=user.id).populate_existing().first()
    if profile is None:
        profile = models.UserProfile(user_id=user.id)
        db.add(profile)
    if (
        isinstance(attempt, models.TestAttempt)
        and attempt.mode == "full"
        and attempt.test_type == "lr_full"
        and attempt.total_questions == 200
        and attempt.listening_score is not None
        and attempt.reading_score is not None
    ):
        profile.current_score = attempt.total_score

    db.flush()
    earned_xp = 50
    if isinstance(attempt, models.QuestionAttempt):
        earned_xp = 10 if attempt.is_correct else 2
    elif isinstance(attempt, models.DictationAttempt):
        earned_xp = 40 if attempt.accuracy_pct > 90 else 2
    elif attempt.mode == "full" and attempt.total_questions == 200:
        earned_xp = 200
    rank = sync_user_to_leaderboard(user, db, commit=False, earned_xp=earned_xp)
    time_stats = calculate_study_hours(user.id, db, commit=False)
    coins = _award_coins(db, profile, reward, attempt.id)
    return {
        "attempt_id": attempt.id,
        "streak_days": rank.streak_days,
        "today_minutes": time_stats["today_minutes"],
        "exp_points": rank.exp_points,
        "coins_added": coins,
    }
