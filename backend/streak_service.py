# -*- coding: utf-8 -*-
from datetime import datetime, date, timedelta, time
from typing import Dict, Any, Set, List
from sqlalchemy.orm import Session
from sqlalchemy import func, or_, cast, String, case
import models
from timezone_utils import to_vn_datetime, get_today_vn_date, get_vn_day_start_utc, VN_TZ_OFFSET

VN_DAY_NAMES = ["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ nhật"]


def standalone_question_time():
    # Test submission also writes per-question rows with default durations.
    # Count the TestAttempt duration once, not those synthetic row durations.
    q = models.QuestionAttempt
    return or_(q.test_id.is_(None), q.test_id == '', q.question_number.is_(None),
               q.question_id != q.test_id + '_' + cast(q.question_number, String))

def utc_to_vn_date(dt: datetime) -> date:
    """
    Converts a naive or aware UTC datetime to Vietnam calendar date (UTC+7).
    Guarantees streak calculations respect local midnight in Vietnam.
    """
    if not dt:
        return None
    vn_dt = to_vn_datetime(dt)
    return vn_dt.date() if vn_dt else dt.date()

def get_user_active_dates(user_id: int, db: Session) -> Set[date]:
    """
    Returns the set of unique Vietnam calendar dates on which the user completed
    at least one real question attempt or test attempt.
    Excludes synthetic automated test records and initial dummy seeds.
    """
    active_dates: Set[date] = set()

    # 1. Real Question Attempts (exclude synthetic test runs)
    q_dates = db.query(models.QuestionAttempt.created_at).filter(
        models.QuestionAttempt.user_id == user_id,
        ~models.QuestionAttempt.question_id.like("test_q%")
    ).all()
    for (d,) in q_dates:
        if d:
            active_dates.add(utc_to_vn_date(d))

    # 2. Test Attempts
    t_dates = db.query(models.TestAttempt.created_at).filter(
        models.TestAttempt.user_id == user_id
    ).all()
    for (d,) in t_dates:
        if d:
            active_dates.add(utc_to_vn_date(d))

    # 3. Placement Attempts (exclude synthetic initial seed before user joined)
    p_dates = db.query(models.PlacementAttempt.created_at).filter(
        models.PlacementAttempt.user_id == user_id,
        models.PlacementAttempt.created_at >= datetime(2026, 9, 27)
    ).all()
    for (d,) in p_dates:
        if d:
            active_dates.add(utc_to_vn_date(d))

    # 4. Dictation Attempts
    d_dates = db.query(models.DictationAttempt.created_at).filter(
        models.DictationAttempt.user_id == user_id
    ).all()
    for (d,) in d_dates:
        if d:
            active_dates.add(utc_to_vn_date(d))

    return active_dates

def calculate_longest_streak(active_dates: Set[date]) -> int:
    """Computes the longest consecutive study day run across all recorded VN calendar dates."""
    if not active_dates:
        return 0
    sorted_dates = sorted(active_dates)
    longest = 1
    current_run = 1
    for idx in range(1, len(sorted_dates)):
        if (sorted_dates[idx] - sorted_dates[idx - 1]).days == 1:
            current_run += 1
            if current_run > longest:
                longest = current_run
        else:
            current_run = 1
    return longest


def calculate_user_streak(user_id: int, db: Session, *, active_dates: Set[date] | None = None, commit: bool = True) -> Dict[str, Any]:
    """
    Calculates consecutive study day streak strictly from real database records using Vietnam timezone.
    If studied today: streak starts from today.
    If not studied today but studied yesterday: streak starts from yesterday (grace period for today).
    Otherwise: streak is 0.
    """
    if active_dates is None:
        active_dates = get_user_active_dates(user_id, db)
    today = get_today_vn_date()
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
    else:
        streak = 0

    # Sync into UserProfile
    profile = db.query(models.UserProfile).filter(models.UserProfile.user_id == user_id).first()
    if profile and (profile.streak_days != streak or (active_today and profile.last_study_date != today.isoformat())):
        profile.streak_days = streak
        if active_today:
            profile.last_study_date = today.isoformat()
        if commit:
            try:
                db.commit()
            except Exception:
                db.rollback()

    longest_streak = calculate_longest_streak(active_dates)

    return {
        "streak_days": streak,
        "longest_streak": max(longest_streak, streak),
        "active_today": active_today,
        "total_active_days": len(active_dates)
    }

def calculate_study_hours(user_id: int, db: Session, *, commit: bool = True) -> Dict[str, Any]:
    """
    Computes total study hours and today's study minutes strictly from real attempts in VN time.
    Treo web / idle without submitting answers does NOT accumulate study minutes.
    """
    today_start_utc = get_vn_day_start_utc()

    # Real question attempts seconds (SQL aggregate avoids unbounded row loading)
    q_tot, q_today = db.query(
        func.coalesce(func.sum(func.coalesce(models.QuestionAttempt.time_spent_sec, 0)), 0),
        func.coalesce(func.sum(case(
            (models.QuestionAttempt.created_at >= today_start_utc, func.coalesce(models.QuestionAttempt.time_spent_sec, 0)),
            else_=0,
        )), 0),
    ).filter(
        models.QuestionAttempt.user_id == user_id,
        ~models.QuestionAttempt.question_id.like("test_q%"),
        standalone_question_time()
    ).one()

    # Test attempts seconds
    t_tot, t_today = db.query(
        func.coalesce(func.sum(func.coalesce(models.TestAttempt.time_spent_seconds, 0)), 0),
        func.coalesce(func.sum(case(
            (models.TestAttempt.created_at >= today_start_utc, func.coalesce(models.TestAttempt.time_spent_seconds, 0)),
            else_=0,
        )), 0),
    ).filter(models.TestAttempt.user_id == user_id).one()

    # Dictation attempts seconds
    d_tot, d_today = db.query(
        func.coalesce(func.sum(func.coalesce(models.DictationAttempt.time_spent_sec, 0)), 0),
        func.coalesce(func.sum(case(
            (models.DictationAttempt.created_at >= today_start_utc, func.coalesce(models.DictationAttempt.time_spent_sec, 0)),
            else_=0,
        )), 0),
    ).filter(models.DictationAttempt.user_id == user_id).one()

    total_q_sec, today_q_sec = int(q_tot or 0), int(q_today or 0)
    total_t_sec, today_t_sec = int(t_tot or 0), int(t_today or 0)
    total_d_sec, today_d_sec = int(d_tot or 0), int(d_today or 0)

    total_sec = total_q_sec + total_t_sec + total_d_sec
    today_sec = today_q_sec + today_t_sec + today_d_sec

    total_hours = round(total_sec / 3600.0, 1)
    today_minutes = round(today_sec / 60.0)

    # Sync into profile
    profile = db.query(models.UserProfile).filter(models.UserProfile.user_id == user_id).first()
    if profile and profile.today_minutes_completed != today_minutes:
        profile.today_minutes_completed = today_minutes
        if commit:
            try:
                db.commit()
            except Exception:
                db.rollback()

    return {
        "total_study_hours": total_hours,
        "total_study_seconds": total_sec,
        "today_minutes": today_minutes
    }

def calculate_study_time_breakdown(user_id: int, db: Session, *, days_only: bool = False) -> Dict[str, Any]:
    """
    Aggregates real study time broken down by day (last 7 days), week (last 4 weeks),
    and month (last 6 months), keyed to Vietnam midnight.
    """
    vn_today = get_today_vn_date()
    min_month_idx = vn_today.month - 5
    min_year_idx = vn_today.year
    while min_month_idx <= 0:
        min_month_idx += 12
        min_year_idx -= 1
    window_start = vn_today - timedelta(days=6) if days_only else date(min_year_idx, min_month_idx, 1)
    window_start_utc = datetime.combine(window_start, time.min) - VN_TZ_OFFSET

    q_rows = db.query(
        models.QuestionAttempt.time_spent_sec,
        models.QuestionAttempt.created_at
    ).filter(
        models.QuestionAttempt.user_id == user_id,
        ~models.QuestionAttempt.question_id.like("test_q%"),
        standalone_question_time(),
        models.QuestionAttempt.created_at >= window_start_utc,
    ).all()

    t_rows = db.query(
        models.TestAttempt.time_spent_seconds,
        models.TestAttempt.created_at
    ).filter(
        models.TestAttempt.user_id == user_id,
        models.TestAttempt.created_at >= window_start_utc,
    ).all()

    d_rows = db.query(
        models.DictationAttempt.time_spent_sec,
        models.DictationAttempt.created_at
    ).filter(
        models.DictationAttempt.user_id == user_id,
        models.DictationAttempt.created_at >= window_start_utc,
    ).all()

    # 1. By Day: Last 7 days in VN time
    by_day: List[Dict[str, Any]] = []
    for i in range(6, -1, -1):
        day_date = vn_today - timedelta(days=i)
        day_start_utc = datetime.combine(day_date, time.min) - VN_TZ_OFFSET
        day_end_utc = day_start_utc + timedelta(days=1)

        sec = sum(r[0] or 0 for r in q_rows if r[1] and day_start_utc <= r[1] < day_end_utc)
        sec += sum(r[0] or 0 for r in t_rows if r[1] and day_start_utc <= r[1] < day_end_utc)
        sec += sum(r[0] or 0 for r in d_rows if r[1] and day_start_utc <= r[1] < day_end_utc)
        q_count = sum(1 for r in q_rows if r[1] and day_start_utc <= r[1] < day_end_utc)
        q_count += sum(1 for r in d_rows if r[1] and day_start_utc <= r[1] < day_end_utc)

        by_day.append({
            "date": day_date.strftime("%d/%m"),
            "full_date": day_date.isoformat(),
            "day": VN_DAY_NAMES[day_date.weekday()],
            "minutes": round(sec / 60.0),
            "hours": round(sec / 3600.0, 2),
            "questions_count": q_count
        })

    if days_only:
        return {"by_day": by_day}

    # 2. By Week: Last 4 weeks
    by_week: List[Dict[str, Any]] = []
    for w in range(4):
        w_end_date = vn_today - timedelta(days=w * 7)
        w_start_date = w_end_date - timedelta(days=6)
        w_start_utc = datetime.combine(w_start_date, time.min) - VN_TZ_OFFSET
        w_end_utc = datetime.combine(w_end_date, time.max) - VN_TZ_OFFSET

        sec = sum(r[0] or 0 for r in q_rows if r[1] and w_start_utc <= r[1] <= w_end_utc)
        sec += sum(r[0] or 0 for r in t_rows if r[1] and w_start_utc <= r[1] <= w_end_utc)
        sec += sum(r[0] or 0 for r in d_rows if r[1] and w_start_utc <= r[1] <= w_end_utc)
        q_count = sum(1 for r in q_rows if r[1] and w_start_utc <= r[1] <= w_end_utc)
        q_count += sum(1 for r in d_rows if r[1] and w_start_utc <= r[1] <= w_end_utc)

        label = "Tuần này" if w == 0 else f"{w} tuần trước"
        by_week.append({
            "week_label": label,
            "range": f"{w_start_date.strftime('%d/%m')} - {w_end_date.strftime('%d/%m')}",
            "minutes": round(sec / 60.0),
            "hours": round(sec / 3600.0, 1),
            "questions_count": q_count
        })

    # 3. By Month: Last 6 months
    by_month: List[Dict[str, Any]] = []
    cur_year = vn_today.year
    cur_month = vn_today.month
    for m in range(6):
        month_idx = cur_month - m
        year_idx = cur_year
        while month_idx <= 0:
            month_idx += 12
            year_idx -= 1

        m_start_date = date(year_idx, month_idx, 1)
        if month_idx == 12:
            m_end_date = date(year_idx + 1, 1, 1) - timedelta(days=1)
        else:
            m_end_date = date(year_idx, month_idx + 1, 1) - timedelta(days=1)

        m_start_utc = datetime.combine(m_start_date, time.min) - VN_TZ_OFFSET
        m_end_utc = datetime.combine(m_end_date, time.max) - VN_TZ_OFFSET

        sec = sum(r[0] or 0 for r in q_rows if r[1] and m_start_utc <= r[1] <= m_end_utc)
        sec += sum(r[0] or 0 for r in t_rows if r[1] and m_start_utc <= r[1] <= m_end_utc)
        sec += sum(r[0] or 0 for r in d_rows if r[1] and m_start_utc <= r[1] <= m_end_utc)

        by_month.append({
            "month_label": f"T{month_idx}/{str(year_idx)[2:]}",
            "minutes": round(sec / 60.0),
            "hours": round(sec / 3600.0, 1)
        })

    return {
        "by_day": by_day,
        "by_week": by_week,
        "by_month": by_month
    }

def calculate_study_heatmap(
    user_id: int, db: Session, weeks: int = 12, *, active_dates: Set[date] | None = None,
) -> List[Dict[str, Any]]:
    """
    Aggregates daily study minutes and completed questions over the last `weeks` calendar weeks
    (aligned Monday-Sunday in Vietnam time UTC+7).
    """
    vn_today = get_today_vn_date()
    safe_weeks = max(1, min(52, int(weeks or 12)))
    start_monday = vn_today - timedelta(days=vn_today.weekday() + (safe_weeks - 1) * 7)
    end_sunday = start_monday + timedelta(days=safe_weeks * 7 - 1)

    window_start_utc = datetime.combine(start_monday, time.min) - VN_TZ_OFFSET
    window_end_utc = datetime.combine(vn_today, time.max) - VN_TZ_OFFSET

    # Real QuestionAttempts (all real questions for count; standalone for time to avoid double counting TestAttempt)
    q_rows = db.query(
        models.QuestionAttempt.time_spent_sec,
        models.QuestionAttempt.created_at,
        models.QuestionAttempt.test_id,
        models.QuestionAttempt.question_id,
        models.QuestionAttempt.question_number,
    ).filter(
        models.QuestionAttempt.user_id == user_id,
        ~models.QuestionAttempt.question_id.like("test_q%"),
        models.QuestionAttempt.created_at >= window_start_utc,
        models.QuestionAttempt.created_at <= window_end_utc,
    ).all()

    t_rows = db.query(
        models.TestAttempt.time_spent_seconds,
        models.TestAttempt.total_questions,
        models.TestAttempt.created_at,
    ).filter(
        models.TestAttempt.user_id == user_id,
        models.TestAttempt.created_at >= window_start_utc,
        models.TestAttempt.created_at <= window_end_utc,
    ).all()

    d_rows = db.query(
        models.DictationAttempt.time_spent_sec,
        models.DictationAttempt.created_at,
    ).filter(
        models.DictationAttempt.user_id == user_id,
        models.DictationAttempt.created_at >= window_start_utc,
        models.DictationAttempt.created_at <= window_end_utc,
    ).all()

    effective_placement_start = max(window_start_utc, datetime(2026, 9, 27))
    p_rows = db.query(
        models.PlacementAttempt.test_type,
        models.PlacementAttempt.created_at,
    ).filter(
        models.PlacementAttempt.user_id == user_id,
        models.PlacementAttempt.created_at >= effective_placement_start,
        models.PlacementAttempt.created_at <= window_end_utc,
    ).all()

    daily_seconds: Dict[date, int] = {}
    daily_questions: Dict[date, int] = {}

    for sec, created_at, test_id, q_id, q_num in q_rows:
        if not created_at:
            continue
        d = utc_to_vn_date(created_at)
        if not d:
            continue
        daily_questions[d] = daily_questions.get(d, 0) + 1
        is_synthetic_test_row = bool(test_id) and q_num is not None and q_id == f"{test_id}_{q_num}"
        if not is_synthetic_test_row:
            daily_seconds[d] = daily_seconds.get(d, 0) + int(sec or 0)

    for sec, total_q, created_at in t_rows:
        if not created_at:
            continue
        d = utc_to_vn_date(created_at)
        if not d:
            continue
        daily_seconds[d] = daily_seconds.get(d, 0) + int(sec or 0)
        if daily_questions.get(d, 0) == 0 and total_q:
            daily_questions[d] = daily_questions.get(d, 0) + int(total_q or 0)

    for sec, created_at in d_rows:
        if not created_at:
            continue
        d = utc_to_vn_date(created_at)
        if not d:
            continue
        daily_seconds[d] = daily_seconds.get(d, 0) + int(sec or 0)
        daily_questions[d] = daily_questions.get(d, 0) + 1

    for test_type, created_at in p_rows:
        if not created_at:
            continue
        d = utc_to_vn_date(created_at)
        if not d:
            continue
        q_val = 20 if str(test_type or '').lower() == 'full' else 10
        daily_questions[d] = daily_questions.get(d, 0) + q_val
        if daily_seconds.get(d, 0) == 0:
            daily_seconds[d] = max(60, q_val * 30)

    if active_dates is None:
        active_dates = get_user_active_dates(user_id, db)
    for d in active_dates:
        if start_monday <= d <= vn_today:
            if daily_questions.get(d, 0) == 0 and daily_seconds.get(d, 0) == 0:
                daily_questions[d] = 1
            if daily_seconds.get(d, 0) < 60:
                daily_seconds[d] = 60

    cells: List[Dict[str, Any]] = []
    total_days = (end_sunday - start_monday).days + 1
    for offset in range(total_days):
        cur_date = start_monday + timedelta(days=offset)
        is_future = cur_date > vn_today
        raw_sec = daily_seconds.get(cur_date, 0)
        questions = 0 if is_future else int(daily_questions.get(cur_date, 0))
        if is_future:
            minutes = 0
        elif raw_sec > 0:
            minutes = max(1, round(raw_sec / 60.0))
        elif questions > 0:
            minutes = 1
        else:
            minutes = 0
        cells.append({
            "date": cur_date.isoformat(),
            "label": cur_date.strftime("%d/%m/%Y"),
            "minutes": minutes,
            "questions": questions,
            "is_future": is_future,
        })

    return cells
