from datetime import datetime, timedelta
from typing import Optional, List, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from collections import defaultdict
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import func, case, or_, and_
from sqlalchemy.exc import IntegrityError
from database import get_db
import models
from auth import get_current_user_optional, get_current_user
from streak_service import calculate_user_streak, utc_to_vn_date
from timezone_utils import get_now_vn, get_today_vn_date, get_vn_day_start_utc, VN_TZ_OFFSET, utc_now, format_vn_datetime

router = APIRouter(prefix="/api/leaderboard", tags=["leaderboard"])

SEED_PROFILES = []

def _build_leaderboard_stats(
    user: models.User,
    up: Optional[models.UserProfile],
    profile: Optional[models.LeaderboardProfile],
    streak: int,
    all_tests: List[Any],
    all_placements: List[Any],
    attempts_count: int,
    correct_count: int,
    cheers_count: int,
    dictation_mastered: int = 0,
) -> Dict[str, Any]:
    lr_full_tests = [
        t for t in all_tests
        if getattr(t, "mode", None) in (None, "full")
        and getattr(t, "test_type", None) in ("lr_full", "lr")
        and getattr(t, "total_questions", 200) == 200
        and (getattr(t, "listening_score", None) or 0) >= 5
        and (getattr(t, "reading_score", None) or 0) >= 5
        and (getattr(t, "total_score", 0) or 0) > 0
    ]
    latest_test = lr_full_tests[-1] if lr_full_tests else None
    latest_placement = all_placements[-1] if all_placements else None
    questions = attempts_count
    accuracy = round((correct_count / attempts_count * 100), 1) if attempts_count > 0 else 0.0

    latest_test_score = getattr(latest_test, "total_score", None) if latest_test else None
    latest_placement_score = getattr(latest_placement, "estimated_score", None) if latest_placement else None

    if latest_test_score:
        score = latest_test_score
    elif latest_placement_score:
        score = int(latest_placement_score)
    elif attempts_count > 0:
        score = min(990, max(50, int(accuracy * 9.9)))
    elif up and up.current_score and (latest_test or latest_placement or attempts_count > 0):
        score = up.current_score
    else:
        score = 0

    target = up.target_score if up and up.target_score else 650

    score_growth = 0
    if len(lr_full_tests) >= 2 and lr_full_tests[-1].total_score and lr_full_tests[0].total_score:
        score_growth = max(0, lr_full_tests[-1].total_score - lr_full_tests[0].total_score)
    elif len(all_placements) >= 2 and all_placements[-1].estimated_score and all_placements[0].estimated_score:
        score_growth = max(0, int(all_placements[-1].estimated_score - all_placements[0].estimated_score))

    v_xp = getattr(profile, "vocab_exp", 0) or 0
    g_xp = getattr(profile, "grammar_exp", 0) or 0

    if attempts_count == 0 and not latest_test and not latest_placement and streak == 0:
        exp = v_xp + g_xp
    else:
        exp = int((score * 2 if score > 0 else 0) + streak * 30 + correct_count * 10 + (attempts_count - correct_count) * 2 + cheers_count * 2 + v_xp + g_xp)
    exp += sum(
        200 if t.mode == "full" and t.total_questions == 200 else 50
        for t in all_tests if (t.total_questions or 0) > 0
    ) + dictation_mastered * 40

    if score >= 900:
        badge = "Huyền Thoại 900+ 👑"
    elif score >= 800:
        badge = "Master 800+ ⚡"
    elif score >= 650:
        badge = "Chiến Thần 650+ 🚀"
    elif streak >= 7:
        badge = "Chiến Binh 7 Ngày 🔥"
    elif questions >= 50:
        badge = "Học Viên Chăm Chỉ 📚"
    elif questions >= 10:
        badge = "Khởi Động Tích Cực 🌱"
    else:
        badge = "Thành Viên Mới 🌟"

    avatar = user.avatar_url or (profile.avatar_url if profile else "")
    if not avatar or "example.com" in avatar or "unsplash.com" in avatar:
        avatar = ""

    school_name = getattr(up, "school_name", None) or getattr(up, "foreign_school_name", None) if up else None
    show_school = bool(getattr(up, "show_school_on_leaderboard", False)) if up else False
    if show_school and school_name:
        school = school_name
    elif not show_school and school_name:
        school = "Học viên TOEIC AI"
    else:
        school = (up.study_purpose if up and up.study_purpose else None) or "TOEIC Ra Trường AI"

    return {
        "avatar": avatar,
        "school": school,
        "target": target,
        "score": score,
        "streak": streak,
        "questions": questions,
        "exp": exp,
        "v_xp": v_xp,
        "g_xp": g_xp,
        "score_growth": score_growth,
        "accuracy": accuracy,
        "badge": badge,
        "cheers_count": cheers_count,
    }


def _compute_streak_from_dates(active_dates, today) -> tuple:
    yesterday = today - timedelta(days=1)
    active_today = today in active_dates
    streak = 0
    if active_today:
        check = today
        while check in active_dates:
            streak += 1
            check -= timedelta(days=1)
    elif yesterday in active_dates:
        check = yesterday
        while check in active_dates:
            streak += 1
            check -= timedelta(days=1)
    return streak, active_today


def seed_leaderboard_if_empty(db: Session):
    existing_ids = db.query(models.LeaderboardProfile.user_id).filter(
        models.LeaderboardProfile.user_id.isnot(None)
    )
    missing_users = db.query(models.User).options(joinedload(models.User.profile)).filter(
        models.User.is_active == True,
        func.lower(func.coalesce(models.User.role, "")) != "admin",
        ~models.User.email.ilike("community_%"),
        ~models.User.id.in_(existing_ids),
    ).limit(500).all()
    if not missing_users:
        return

    user_ids = [u.id for u in missing_users]

    qa_stats: Dict[int, tuple] = {}
    for uid, total_c, corr_c in (
        db.query(
            models.QuestionAttempt.user_id,
            func.count(models.QuestionAttempt.id),
            func.coalesce(func.sum(case((models.QuestionAttempt.is_correct == True, 1), else_=0)), 0),
        )
        .filter(models.QuestionAttempt.user_id.in_(user_ids))
        .group_by(models.QuestionAttempt.user_id)
        .all()
    ):
        qa_stats[uid] = (int(total_c or 0), int(corr_c or 0))

    tests_by_user: Dict[int, List[Any]] = defaultdict(list)
    for t in (
        db.query(models.TestAttempt.user_id, models.TestAttempt.total_score, models.TestAttempt.test_type,
                 models.TestAttempt.mode, models.TestAttempt.created_at, models.TestAttempt.total_questions,
                 models.TestAttempt.listening_score, models.TestAttempt.reading_score)
        .filter(models.TestAttempt.user_id.in_(user_ids))
        .order_by(models.TestAttempt.created_at.asc())
        .all()
    ):
        tests_by_user[t.user_id].append(t)

    placements_by_user: Dict[int, List[Any]] = defaultdict(list)
    for p_row in (
        db.query(models.PlacementAttempt.user_id, models.PlacementAttempt.estimated_score, models.PlacementAttempt.created_at)
        .filter(models.PlacementAttempt.user_id.in_(user_ids))
        .order_by(models.PlacementAttempt.created_at.asc())
        .all()
    ):
        placements_by_user[p_row.user_id].append(p_row)

    active_dates_by_user: Dict[int, set] = defaultdict(set)
    for uid, dt in (
        db.query(models.QuestionAttempt.user_id, models.QuestionAttempt.created_at)
        .filter(
            models.QuestionAttempt.user_id.in_(user_ids),
            ~models.QuestionAttempt.question_id.like("test_q%"),
        )
        .all()
    ):
        if dt:
            active_dates_by_user[uid].add(utc_to_vn_date(dt))
    for uid, t_list in tests_by_user.items():
        for t in t_list:
            if t.created_at:
                active_dates_by_user[uid].add(utc_to_vn_date(t.created_at))
    for uid, p_list in placements_by_user.items():
        for p_row in p_list:
            if p_row.created_at and p_row.created_at >= datetime(2026, 9, 27):
                active_dates_by_user[uid].add(utc_to_vn_date(p_row.created_at))
    dictation_mastered_by_user = defaultdict(int)
    for uid, dt, accuracy in (
        db.query(models.DictationAttempt.user_id, models.DictationAttempt.created_at, models.DictationAttempt.accuracy_pct)
        .filter(models.DictationAttempt.user_id.in_(user_ids))
        .all()
    ):
        if dt:
            active_dates_by_user[uid].add(utc_to_vn_date(dt))
        if (accuracy or 0) > 90:
            dictation_mastered_by_user[uid] += 1

    today_vn = get_today_vn_date()
    now_utc = utc_now()
    new_profiles: List[models.LeaderboardProfile] = []

    for u in missing_users:
        up = u.profile
        streak, active_today = _compute_streak_from_dates(active_dates_by_user.get(u.id, set()), today_vn)
        if up:
            up.streak_days = streak
            if active_today:
                up.last_study_date = today_vn.isoformat()
        attempts_count, correct_count = qa_stats.get(u.id, (0, 0))
        stats = _build_leaderboard_stats(
            user=u,
            up=up,
            profile=None,
            streak=streak,
            all_tests=tests_by_user.get(u.id, []),
            all_placements=placements_by_user.get(u.id, []),
            attempts_count=attempts_count,
            correct_count=correct_count,
            cheers_count=0,
            dictation_mastered=dictation_mastered_by_user[u.id],
        )
        new_profiles.append(
            models.LeaderboardProfile(
                user_id=u.id,
                full_name=u.full_name or "Học viên TOEIC",
                avatar_url=stats["avatar"],
                school_or_org=stats["school"],
                target_score=stats["target"],
                current_score=stats["score"],
                weekly_score=stats["score"],
                monthly_score=stats["score"],
                streak_days=stats["streak"],
                questions_count=stats["questions"],
                exp_points=stats["exp"],
                vocab_exp=stats["v_xp"],
                grammar_exp=stats["g_xp"],
                score_growth=stats["score_growth"],
                accuracy_pct=stats["accuracy"],
                badge=stats["badge"],
                cheer_count=0,
                rank_change=0,
                is_seed=False,
                updated_at=now_utc,
            )
        )

    if new_profiles:
        try:
            db.add_all(new_profiles)
            db.commit()
        except IntegrityError:
            db.rollback()
            for prof in new_profiles:
                if db.query(models.LeaderboardProfile.id).filter(models.LeaderboardProfile.user_id == prof.user_id).first():
                    continue
                try:
                    db.add(prof)
                    db.commit()
                except IntegrityError:
                    db.rollback()


def sync_user_to_leaderboard(
    user: models.User, db: Session, *, commit: bool = True, earned_xp: int = 0
) -> models.LeaderboardProfile:
    if commit:
        from learning_activity import lock_learner
        lock_learner(db, user.id)
    profile = db.query(models.LeaderboardProfile).filter(models.LeaderboardProfile.user_id == user.id).first()

    up = user.profile
    streak_info = calculate_user_streak(user.id, db, commit=False)
    streak = streak_info.get("streak_days", 0)

    all_tests = db.query(models.TestAttempt).filter(models.TestAttempt.user_id == user.id).order_by(models.TestAttempt.created_at.desc()).limit(500).all()[::-1]
    all_placements = db.query(models.PlacementAttempt).filter(models.PlacementAttempt.user_id == user.id).order_by(models.PlacementAttempt.created_at.desc()).limit(100).all()[::-1]

    qa_row = db.query(
        func.count(models.QuestionAttempt.id),
        func.coalesce(func.sum(case((models.QuestionAttempt.is_correct == True, 1), else_=0)), 0),
    ).filter(models.QuestionAttempt.user_id == user.id).first()
    attempts_count = int((qa_row[0] if qa_row else 0) or 0)
    correct_count = int((qa_row[1] if qa_row else 0) or 0)

    cheers_count = db.query(models.LeaderboardCheer).filter(
        models.LeaderboardCheer.target_profile_id == profile.id
    ).count() if profile else 0
    dictation_mastered = db.query(models.DictationAttempt).filter(
        models.DictationAttempt.user_id == user.id,
        models.DictationAttempt.accuracy_pct > 90,
    ).count()

    stats = _build_leaderboard_stats(
        user=user,
        up=up,
        profile=profile,
        streak=streak,
        all_tests=all_tests,
        all_placements=all_placements,
        attempts_count=attempts_count,
        correct_count=correct_count,
        cheers_count=cheers_count,
        dictation_mastered=dictation_mastered,
    )
    stats["exp"] = max(stats["exp"], ((profile.exp_points or 0) if profile else 0) + earned_xp)

    if not profile:
        profile = models.LeaderboardProfile(
            user_id=user.id,
            full_name=user.full_name or "Học viên TOEIC",
            avatar_url=stats["avatar"],
            school_or_org=stats["school"],
            target_score=stats["target"],
            current_score=stats["score"],
            weekly_score=stats["score"],
            monthly_score=stats["score"],
            streak_days=stats["streak"],
            questions_count=stats["questions"],
            exp_points=stats["exp"],
            vocab_exp=stats["v_xp"],
            grammar_exp=stats["g_xp"],
            score_growth=stats["score_growth"],
            accuracy_pct=stats["accuracy"],
            badge=stats["badge"],
            cheer_count=stats["cheers_count"],
            rank_change=0,
            is_seed=False,
            updated_at=utc_now()
        )
        db.add(profile)
        if not commit:
            return profile
        try:
            db.commit()
            db.refresh(profile)
        except IntegrityError:
            db.rollback()
            existing_p = db.query(models.LeaderboardProfile).filter(models.LeaderboardProfile.user_id == user.id).first()
            if existing_p:
                profile = existing_p
                profile.full_name = user.full_name or profile.full_name
                profile.avatar_url = stats["avatar"]
                profile.current_score = stats["score"]
                profile.weekly_score = stats["score"]
                profile.monthly_score = stats["score"]
                profile.target_score = stats["target"]
                profile.streak_days = stats["streak"]
                profile.questions_count = stats["questions"]
                profile.exp_points = max(profile.exp_points or 0, stats["exp"])
                profile.vocab_exp = stats["v_xp"]
                profile.grammar_exp = stats["g_xp"]
                profile.accuracy_pct = stats["accuracy"]
                profile.badge = stats["badge"]
                profile.score_growth = stats["score_growth"]
                profile.school_or_org = stats["school"]
                profile.updated_at = utc_now()
                db.commit()
                db.refresh(profile)
            else:
                raise
    else:
        profile.full_name = user.full_name or profile.full_name
        profile.avatar_url = stats["avatar"]
        profile.current_score = stats["score"]
        profile.weekly_score = stats["score"]
        profile.monthly_score = stats["score"]
        profile.target_score = stats["target"]
        profile.streak_days = stats["streak"]
        profile.questions_count = stats["questions"]
        profile.exp_points = stats["exp"]
        profile.vocab_exp = stats["v_xp"]
        profile.grammar_exp = stats["g_xp"]
        profile.accuracy_pct = stats["accuracy"]
        profile.badge = stats["badge"]
        profile.score_growth = stats["score_growth"]
        profile.cheer_count = stats["cheers_count"]
        profile.updated_at = utc_now()
        if commit:
            db.commit()
            db.refresh(profile)

    return profile


@router.get("")
@router.get("/")
def get_leaderboard(
    category: str = Query("score", description="score | streak | practice | growth | grammar_exp | vocab_exp"),
    period: str = Query("weekly", description="weekly | monthly | all_time"),
    league: str = Query("all", description="all | master | advanced | starter"),
    search: Optional[str] = Query(None, description="Search by name or school"),
    exclude_admins: bool = Query(True, description="Exclude admin accounts from student leaderboard"),
    current_user: Optional[models.User] = Depends(get_current_user_optional),
    db: Session = Depends(get_db)
):
    # The public ranking never exposes administrator accounts. Admin controls
    # have their own authenticated endpoint and optional role filter.
    exclude_admins = True
    seed_leaderboard_if_empty(db)

    # Sync current logged in user if present (skip admin accounts when excluded)
    my_profile = None
    if current_user and not (exclude_admins and (current_user.role or "").strip().lower() == "admin"):
        my_profile = sync_user_to_leaderboard(current_user, db)

    query = (
        db.query(models.LeaderboardProfile)
        .options(joinedload(models.LeaderboardProfile.user))
        .join(models.LeaderboardProfile.user)
        .filter(
            models.User.is_active.is_(True),
            ~models.User.email.ilike("community_%"),
            models.LeaderboardProfile.is_seed.is_not(True),
        )
    )
    if exclude_admins:
        query = query.filter(func.lower(func.trim(func.coalesce(models.User.role, ""))) != "admin")

    # Exclude internal QA/test accounts from public listing unless explicitly searched
    if not (search and search.strip()):
        query = query.filter(
            ~models.User.email.ilike("qa-%"),
            ~models.User.email.ilike("%@example.org"),
            ~models.User.email.ilike("%@example.com"),
            ~models.User.email.ilike("test_reward_user%"),
            ~models.User.email.ilike("logout_temp%"),
            ~models.User.email.ilike("test_google%"),
            ~models.User.email.ilike("google_new_student%"),
            ~models.User.email.ilike("credential_student%"),
            ~models.User.email.ilike("other@toeicai.vn"),
            ~models.User.email.ilike("pronounce_tester%"),
        )

    # League filtering
    if league == "master":
        query = query.filter(models.LeaderboardProfile.current_score >= 800)
    elif league == "advanced":
        query = query.filter(models.LeaderboardProfile.current_score >= 650, models.LeaderboardProfile.current_score < 800)
    elif league == "starter":
        query = query.filter(models.LeaderboardProfile.current_score < 650)

    # Search filter
    if search and search.strip():
        term = f"%{search.strip()}%"
        query = query.filter(
            (models.LeaderboardProfile.full_name.ilike(term)) |
            (models.LeaderboardProfile.school_or_org.ilike(term))
        )

    # Dynamic VN period boundaries and activity aggregation (no N+1)
    vn_now = get_now_vn().replace(tzinfo=None)
    vn_midnight = vn_now.replace(hour=0, minute=0, second=0, microsecond=0)
    week_start_vn = vn_midnight - timedelta(days=vn_now.weekday())
    week_end_vn = week_start_vn + timedelta(days=6)
    month_start_vn = vn_midnight.replace(day=1)
    if vn_now.month == 12:
        next_month_vn = month_start_vn.replace(year=vn_now.year + 1, month=1)
    else:
        next_month_vn = month_start_vn.replace(month=vn_now.month + 1)
    next_week_vn = week_start_vn + timedelta(days=7)

    period_q_map: Dict[int, int] = {}
    period_t_map: Dict[int, int] = {}
    if period in ("weekly", "monthly"):
        cutoff_vn = week_start_vn if period == "weekly" else month_start_vn
        period_end_vn = next_week_vn if period == "weekly" else next_month_vn
        cutoff_utc = cutoff_vn - VN_TZ_OFFSET
        period_end_utc = period_end_vn - VN_TZ_OFFSET
        for uid, cnt in db.query(models.QuestionAttempt.user_id, func.count(models.QuestionAttempt.id)).filter(
            models.QuestionAttempt.user_id.isnot(None),
            models.QuestionAttempt.created_at >= cutoff_utc,
            models.QuestionAttempt.created_at < period_end_utc,
        ).group_by(models.QuestionAttempt.user_id).all():
            period_q_map[int(uid)] = int(cnt)
        for uid, cnt in db.query(models.TestAttempt.user_id, func.count(models.TestAttempt.id)).filter(
            models.TestAttempt.user_id.isnot(None),
            models.TestAttempt.created_at >= cutoff_utc,
            models.TestAttempt.created_at < period_end_utc,
        ).group_by(models.TestAttempt.user_id).all():
            period_t_map[int(uid)] = int(cnt)

    # Sorting
    if category == "streak":
        query = query.order_by(models.LeaderboardProfile.streak_days.desc(), models.LeaderboardProfile.exp_points.desc())
    elif category == "practice":
        query = query.order_by(models.LeaderboardProfile.questions_count.desc(), models.LeaderboardProfile.exp_points.desc())
    elif category == "growth":
        query = query.order_by(models.LeaderboardProfile.score_growth.desc(), models.LeaderboardProfile.current_score.desc())
    elif category == "grammar_exp":
        query = query.order_by(models.LeaderboardProfile.grammar_exp.desc(), models.LeaderboardProfile.exp_points.desc())
    elif category == "vocab_exp":
        query = query.order_by(models.LeaderboardProfile.vocab_exp.desc(), models.LeaderboardProfile.exp_points.desc())
    else:  # score
        query = query.order_by(models.LeaderboardProfile.current_score.desc(), models.LeaderboardProfile.exp_points.desc())

    # The client paginates the ranked result. Rank every eligible learner before
    # paging so lifetime activity cannot hide a current-period leader.
    all_items = query.order_by(models.LeaderboardProfile.id).all()
    if period in ("weekly", "monthly") and category in ("score", "practice", "growth"):
        def _period_sort_key(p):
            uid = p.user_id or -1
            p_q = period_q_map.get(uid, 0)
            p_t = period_t_map.get(uid, 0)
            p_exp = p_q * 10 + p_t * 50
            if category == "practice":
                return (p_q, p.questions_count or 0, p.exp_points or 0)
            if category == "growth":
                return (p.score_growth or 0, p_exp, p.current_score or 0)
            return (p.current_score or 0, p_exp, p.exp_points or 0)

        all_items = sorted(all_items, key=_period_sort_key, reverse=True)

    if exclude_admins:
        def _is_admin_profile(p: models.LeaderboardProfile) -> bool:
            user_role = ((p.user.role if p.user else "") or "").strip().lower()
            if user_role == "admin":
                return True
            badge_l = (p.badge or "").strip().lower()
            org_l = (p.school_or_org or "").strip().lower()
            name_l = (p.full_name or "").strip().lower()
            if (
                badge_l in ("admin", "quản trị viên", "quản trị viên hệ thống")
                or org_l in ("admin", "quản trị viên")
                or name_l in ("admin", "quản trị viên", "quản trị hệ thống", "quản trị viên hệ thống")
            ):
                return True
            return False

        all_items = [p for p in all_items if not _is_admin_profile(p)]

    total_participants = len(all_items)

    # Dynamic VN period labels and countdown calculation
    iso_week = vn_now.isocalendar()[1]
    week_rem = next_week_vn - vn_now
    month_rem = next_month_vn - vn_now
    period_labels = {
        "weekly": f"Tuần thi đua {iso_week} ({week_start_vn.strftime('%d/%m')} - {week_end_vn.strftime('%d/%m/%Y')})",
        "monthly": f"Tháng {vn_now.strftime('%m/%Y')} (Chặng Đua Bứt Phá)",
        "all_time": "Bảng Vinh Danh Toàn Thời Gian"
    }
    period_label = period_labels.get(period, period_labels["weekly"])
    if period == "weekly":
        reset_countdown = f"{week_rem.days} ngày {week_rem.seconds // 3600} giờ"
    elif period == "monthly":
        reset_countdown = f"{month_rem.days} ngày"
    else:
        reset_countdown = "Liên tục cập nhật"

    # Serialize ranked items
    ranked_list = []
    my_rank_data = None

    for idx, p in enumerate(all_items):
        rank_num = idx + 1
        is_me = (my_profile is not None and p.id == my_profile.id)

        # Primary metric value based on active category
        if category == "streak":
            primary_value = f"{p.streak_days} ngày"
            primary_num = p.streak_days
        elif category == "practice":
            primary_num = period_q_map.get(p.user_id, 0) if period in ("weekly", "monthly") else p.questions_count
            primary_value = f"{primary_num} câu"
        elif category == "growth":
            primary_value = f"+{p.score_growth} điểm"
            primary_num = p.score_growth
        elif category == "grammar_exp":
            primary_value = f"{p.grammar_exp or 0:,} EXP"
            primary_num = p.grammar_exp or 0
        elif category == "vocab_exp":
            primary_value = f"{p.vocab_exp or 0:,} EXP"
            primary_num = p.vocab_exp or 0
        else:
            primary_value = f"{p.current_score} điểm"
            primary_num = p.current_score

        is_anon = bool(getattr(p, "is_anonymous", False))
        display_name = "Người dùng ẩn danh" if (is_anon and not is_me) else p.full_name
        display_avatar = "" if (is_anon and not is_me) else (p.avatar_url or "")

        entry = {
            "rank": rank_num,
            "id": p.id,
            "user_id": None if (is_anon and not is_me) else p.user_id,
            "full_name": display_name,
            "avatar_url": display_avatar,
            "school_or_org": "Ẩn danh" if (is_anon and not is_me) else (p.school_or_org or "Thành viên TOEIC AI"),
            "current_score": p.current_score,
            "target_score": p.target_score,
            "streak_days": p.streak_days,
            "questions_count": p.questions_count,
            "exp_points": p.exp_points,
            "period_questions": period_q_map.get(p.user_id or -1, 0) if period in ("weekly", "monthly") else (p.questions_count or 0),
            "period_exp": (period_q_map.get(p.user_id or -1, 0) * 10 + period_t_map.get(p.user_id or -1, 0) * 50) if period in ("weekly", "monthly") else (p.exp_points or 0),
            "vocab_exp": p.vocab_exp or 0,
            "grammar_exp": p.grammar_exp or 0,
            "score_growth": p.score_growth,
            "accuracy_pct": p.accuracy_pct,
            "badge": p.badge,
            "cheer_count": p.cheer_count or 0,
            "rank_change": p.rank_change or 0,
            "primary_value": primary_value,
            "primary_num": primary_num,
            "role": (p.user.role if p.user else None),
            "is_me": is_me,
            "is_anonymous": is_anon
        }

        ranked_list.append(entry)

        if is_me:
            # Distance to next rank
            pts_to_next = 0
            next_user_name = None
            if idx > 0:
                prev_item = all_items[idx - 1]
                if category == "streak":
                    pts_to_next = max(1, prev_item.streak_days - p.streak_days + 1)
                elif category == "practice":
                    pts_to_next = max(1, ranked_list[idx - 1]["primary_num"] - primary_num + 1)
                elif category == "growth":
                    pts_to_next = max(5, prev_item.score_growth - p.score_growth + 1)
                elif category == "grammar_exp":
                    pts_to_next = max(10, (prev_item.grammar_exp or 0) - (p.grammar_exp or 0) + 10)
                elif category == "vocab_exp":
                    pts_to_next = max(10, (prev_item.vocab_exp or 0) - (p.vocab_exp or 0) + 10)
                else:
                    pts_to_next = max(5, prev_item.current_score - p.current_score + 5)
                prev_anon = bool(getattr(prev_item, "is_anonymous", False))
                next_user_name = "Người dùng ẩn danh" if prev_anon else prev_item.full_name

            percentile_pct = max(1, min(99, round((rank_num / max(1, total_participants)) * 100)))
            my_rank_data = {
                **entry,
                "percentile_label": f"Top {percentile_pct}% học viên toàn quốc",
                "points_to_next": pts_to_next,
                "next_user_name": next_user_name
            }

    # Podium (Top 3) & List (Rank 4+)
    podium = ranked_list[:3]
    rankings = ranked_list[3:]

    # Summary metrics
    avg_score = round(sum(p.current_score for p in all_items) / max(1, total_participants))
    highest_streak = max((p.streak_days for p in all_items), default=0)
    total_q = sum(p.questions_count for p in all_items)

    return {
        "category": category,
        "period": period,
        "period_label": period_label,
        "reset_countdown": reset_countdown,
        "league": league,
        "total_participants": total_participants,
        "podium": podium,
        "rankings": rankings,
        "my_rank": my_rank_data,
        "summary": {
            "total_participants": total_participants,
            "average_score": avg_score,
            "highest_streak": highest_streak,
            "total_questions_completed": total_q,
            "reward_headline": f"Quán Quân Tuần {iso_week} nhận Kỷ Niệm Chương Vàng & 1 Năm Trợ Lý AI Pro"
        },
        "leagues": [
            {"id": "all", "label": "Tất cả học viên", "desc": "Bảng tổng hợp toàn diện"},
            {"id": "master", "label": "CLB Master 800+", "desc": "Các cao thủ đạt điểm xuất sắc"},
            {"id": "advanced", "label": "CLB Bứt Phá 650-795", "desc": "Nhóm chuẩn bị thi thật ETS"},
            {"id": "starter", "label": "CLB Khởi Động <650", "desc": "Học viên xây dựng nền tảng vững chắc"}
        ]
    }


@router.post("/cheer/{profile_id}")
def cheer_learner(
    profile_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    profile = db.query(models.LeaderboardProfile).filter(models.LeaderboardProfile.id == profile_id).first()
    if not profile:
        raise HTTPException(status_code=404, detail="Không tìm thấy học viên này trên Bảng Xếp Hạng")

    if profile.user_id == current_user.id:
        raise HTTPException(status_code=400, detail="Bạn không thể tự cổ vũ chính mình")

    day_start_utc = get_vn_day_start_utc()
    already_cheered = db.query(models.LeaderboardCheer).filter(
        models.LeaderboardCheer.sender_id == current_user.id,
        models.LeaderboardCheer.target_profile_id == profile.id,
        models.LeaderboardCheer.created_at >= day_start_utc,
    ).first()
    if already_cheered:
        raise HTTPException(status_code=429, detail="Hôm nay bạn đã gửi tràng pháo tay cổ vũ học viên này rồi!")

    # Increment cheer count atomically
    db.query(models.LeaderboardProfile).filter(
        models.LeaderboardProfile.id == profile.id
    ).update(
        {models.LeaderboardProfile.cheer_count: func.coalesce(models.LeaderboardProfile.cheer_count, 0) + 1},
        synchronize_session=False,
    )

    cheer_record = models.LeaderboardCheer(
        sender_id=current_user.id,
        target_profile_id=profile.id,
        created_at=utc_now()
    )
    db.add(cheer_record)
    db.commit()
    db.refresh(profile)

    is_anon = bool(getattr(profile, "is_anonymous", False))
    display_name = "Học viên Ẩn danh" if is_anon else profile.full_name

    return {
        "status": "success",
        "profile_id": profile.id,
        "cheer_count": profile.cheer_count,
        "message": f"Bạn đã gửi tràng pháo tay cổ vũ đến {display_name}!"
    }


class SyncExpPayload(BaseModel):
    vocab_exp: Optional[int] = None
    grammar_exp: Optional[int] = None


MAX_SYNC_DELTA = 1000
MAX_TOTAL_SYNC_EXP = 50000


@router.post("/sync-exp")
def sync_leaderboard_exp(
    payload: SyncExpPayload,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    profile = db.query(models.LeaderboardProfile).filter(models.LeaderboardProfile.user_id == current_user.id).first()
    if not profile:
        profile = sync_user_to_leaderboard(current_user, db)

    if payload.vocab_exp is not None:
        if payload.vocab_exp < 0 or payload.vocab_exp > MAX_TOTAL_SYNC_EXP:
            raise HTTPException(status_code=400, detail="Giá trị vocab_exp không hợp lệ")
        curr_v = profile.vocab_exp or 0
        if payload.vocab_exp - curr_v > MAX_SYNC_DELTA:
            raise HTTPException(status_code=400, detail="Mức tăng vocab_exp vượt giới hạn mỗi phiên")
        profile.vocab_exp = max(curr_v, payload.vocab_exp)

    if payload.grammar_exp is not None:
        if payload.grammar_exp < 0 or payload.grammar_exp > MAX_TOTAL_SYNC_EXP:
            raise HTTPException(status_code=400, detail="Giá trị grammar_exp không hợp lệ")
        curr_g = profile.grammar_exp or 0
        if payload.grammar_exp - curr_g > MAX_SYNC_DELTA:
            raise HTTPException(status_code=400, detail="Mức tăng grammar_exp vượt giới hạn mỗi phiên")
        profile.grammar_exp = max(curr_g, payload.grammar_exp)

    profile.updated_at = utc_now()
    db.commit()
    db.refresh(profile)

    return {
        "status": "success",
        "vocab_exp": profile.vocab_exp,
        "grammar_exp": profile.grammar_exp
    }


class PrivacyRequest(BaseModel):
    is_anonymous: bool


@router.post("/privacy")
def update_leaderboard_privacy(
    payload: PrivacyRequest,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user)
):
    profile = db.query(models.LeaderboardProfile).filter(models.LeaderboardProfile.user_id == current_user.id).first()
    if not profile:
        profile = sync_user_to_leaderboard(current_user, db)

    profile.is_anonymous = payload.is_anonymous
    profile.updated_at = utc_now()
    db.commit()
    db.refresh(profile)

    return {
        "status": "success",
        "is_anonymous": profile.is_anonymous,
        "message": "Đã cập nhật cài đặt riêng tư bảng xếp hạng."
    }


@router.get("/rules")
def get_leaderboard_rules():
    return {
        "title": "Quy chế Bảng Xếp Hạng & Hệ Thống Điểm Rèn Luyện (EXP)",
        "description": "Bảng Xếp Hạng TOEIC AI vinh danh những nỗ lực học tập kiên trì và thành tích xuất sắc của học viên trên toàn quốc.",
        "scoring_system": [
            {"activity": "Làm đúng 1 câu hỏi luyện tập (Part 1 - Part 7)", "exp": "+10 EXP", "desc": "Tích lũy qua từng bài luyện nhanh hoặc theo dạng bài."},
            {"activity": "Hoàn thành 1 bài Mini-Test (30 câu)", "exp": "+50 EXP", "desc": "Đánh giá tốc độ và độ chuẩn xác phản xạ."},
            {"activity": "Hoàn thành đề thi chuẩn Full Mock Test (200 câu)", "exp": "+200 EXP", "desc": "Thử thách sức bền và kiểm tra năng lực sát đề ETS."},
            {"activity": "Duy trì chuỗi học tập (Streak hàng ngày)", "exp": "+30 EXP/ngày", "desc": "Thưởng kỷ luật học tập không ngắt quãng."},
            {"activity": "Chép chính tả (Dictation) đạt chính xác >90%", "exp": "+40 EXP", "desc": "Rèn luyện tai nghe bắt trọn từ khóa và âm gió."},
            {"activity": "Nhận lượt cổ vũ từ bạn bè & cộng đồng", "exp": "+2 EXP/lượt", "desc": "Khích lệ tinh thần đồng đội cùng tiến bộ."}
        ],
        "leagues_info": [
            {"league": "CLB Master (800 - 990)", "criteria": "Học viên sở hữu điểm thi từ 800 trở lên", "perk": "Huy hiệu Vương Miện Vàng & Đặc quyền phòng luyện câu hỏi khó."},
            {"league": "CLB Bứt Phá (650 - 795)", "criteria": "Học viên đạt mốc chuẩn ra trường các trường ĐH", "perk": "Huy hiệu Tia Chớp & Gợi ý bộ đề bẫy thường gặp."},
            {"league": "CLB Khởi Động (< 650)", "criteria": "Học viên củng cố nền tảng ngữ pháp & từ vựng", "perk": "Huy hiệu Mầm Xanh & Lộ trình thích ứng bổ trợ lỗ hổng."}
        ],
        "rewards": [
            {"rank": "Top 1 Tuần (Quán Quân)", "reward": "Kỷ niệm chương vàng Vinh Danh + 1 Năm Trợ lý AI Pro + Voucher 500k."},
            {"rank": "Top 2 - Top 3 (Á Quân)", "reward": "Huy hiệu Bạc/Đồng độc quyền trên hồ sơ + 6 Tháng Trợ lý AI Pro."},
            {"rank": "Top 10 Tuần", "reward": "Huy hiệu 'Chiến Thần Tuần' + 1 Tháng Trợ lý AI Pro."},
            {"rank": "Chuỗi Streak 30 Ngày", "reward": "Huy hiệu Kỷ Luật Thép + Tặng 100 Bộ Flashcard từ vựng độc quyền."}
        ],
        "reset_cycle": "Bảng Xếp Hạng Tuần được làm mới vào 23:59 Chủ Nhật hàng tuần. Thành tích tuần cũ được lưu vĩnh viễn trong Bảng Vinh Danh Toàn Thời Gian."
    }

@router.get("/user/{profile_or_user_id}/profile")
def get_user_public_profile(
    profile_or_user_id: int,
    is_user_id: bool = Query(False),
    current_user: Optional[models.User] = Depends(get_current_user_optional),
    db: Session = Depends(get_db)
):
    import json
    profile = None
    user = None

    if is_user_id:
        user = db.query(models.User).filter(
            models.User.id == profile_or_user_id,
            models.User.is_active == True,
        ).first()
        if user:
            profile = db.query(models.LeaderboardProfile).filter(models.LeaderboardProfile.user_id == user.id).first()
        else:
            profile = db.query(models.LeaderboardProfile).filter(models.LeaderboardProfile.id == profile_or_user_id).first()
    else:
        profile = db.query(models.LeaderboardProfile).filter(models.LeaderboardProfile.id == profile_or_user_id).first()
        if profile and profile.user_id:
            user = db.query(models.User).filter(
                models.User.id == profile.user_id,
                models.User.is_active == True,
            ).first()
        elif not profile:
            user = db.query(models.User).filter(
                models.User.id == profile_or_user_id,
                models.User.is_active == True,
            ).first()

    if (profile and profile.user_id and not user) or (not profile and not user):
        raise HTTPException(status_code=404, detail="Không tìm thấy hồ sơ người dùng")

    is_owner = bool(current_user and user and current_user.id == user.id)
    is_anon = bool(profile and getattr(profile, "is_anonymous", False))

    if is_anon and not is_owner:
        full_name = "Học viên Ẩn danh"
        avatar_url = ""
        school = "Ẩn danh"
        exposed_user_id = None
    else:
        full_name = (profile.full_name if profile else None) or (user.full_name if user else "Học viên TOEIC")
        avatar_url = (profile.avatar_url if profile else None) or (user.avatar_url if user else "")
        school = (profile.school_or_org if profile else None) or "Thành viên TOEIC AI"
        exposed_user_id = user.id if user else (profile.user_id if profile else None)

    current_score = (profile.current_score if profile else None) if (profile and profile.current_score is not None) else (user.profile.current_score if user and user.profile else 0)
    target_score = (profile.target_score if profile else None) if (profile and profile.target_score is not None) else (user.profile.target_score if user and user.profile else 0)
    streak_days = (profile.streak_days if profile else None) if (profile and profile.streak_days is not None) else (user.profile.streak_days if user and user.profile else 0)
    questions_count = (profile.questions_count if profile and profile.questions_count is not None else None)
    if questions_count is None:
        questions_count = db.query(models.QuestionAttempt).filter(models.QuestionAttempt.user_id == user.id).count() if user else 0
    badge = (profile.badge if profile else None) or "Thành viên mới"
    cheer_count = profile.cheer_count if profile and profile.cheer_count is not None else 0
    accuracy_pct = profile.accuracy_pct if profile and profile.accuracy_pct is not None else 0.0

    rank = None
    if profile and user and user.is_active and not (user.email or "").lower().startswith("community_"):
        p_score = profile.current_score or 0
        higher_count = db.query(func.count(models.LeaderboardProfile.id)).join(
            models.User, models.LeaderboardProfile.user_id == models.User.id
        ).filter(
            models.User.is_active == True,
            ~models.User.email.ilike("community_%"),
            or_(
                models.LeaderboardProfile.current_score > p_score,
                and_(
                    models.LeaderboardProfile.current_score == p_score,
                    models.LeaderboardProfile.id < profile.id,
                ),
            ),
        ).scalar() or 0
        rank = higher_count + 1

    strengths: List[str] = []
    weak_areas: List[str] = []

    if user and user.profile:
        if user.profile.strengths:
            try:
                strengths = json.loads(user.profile.strengths)
            except (ValueError, TypeError):
                strengths = []
        if user.profile.weak_areas:
            try:
                weak_areas = json.loads(user.profile.weak_areas)
            except (ValueError, TypeError):
                weak_areas = []

    return {
        "id": profile.id if profile else profile_or_user_id,
        "user_id": exposed_user_id,
        "is_anonymous": is_anon,
        "full_name": full_name,
        "avatar_url": avatar_url,
        "school_or_org": school,
        "current_score": current_score or 0,
        "target_score": target_score or 0,
        "streak_days": streak_days or 0,
        "questions_count": questions_count or 0,
        "accuracy_pct": accuracy_pct or 0.0,
        "badge": badge,
        "cheer_count": cheer_count,
        "rank": rank,
        "strengths": strengths,
        "weak_areas": weak_areas,
        "member_since": format_vn_datetime(user.created_at, "%m/%Y") if user and user.created_at else "2026"
    }
