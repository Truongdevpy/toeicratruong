# -*- coding: utf-8 -*-
from datetime import datetime, timedelta
from enum import IntEnum
from typing import Optional, List, Dict, Any, Literal
from learning_insights import part_insights, weekly_report
from fastapi import APIRouter, Depends, Query, HTTPException
from sqlalchemy.orm import Session
from database import get_db
import models
from auth import get_current_user
from timezone_utils import utc_now, to_iso_utc
from streak_service import (
    calculate_user_streak,
    calculate_study_hours,
    calculate_study_time_breakdown,
    calculate_study_heatmap,
    get_user_active_dates,
    VN_DAY_NAMES
)

router = APIRouter(prefix="/api/statistics", tags=["statistics"])

PART_NAMES = {
    1: "Mô tả tranh (Photographs)",
    2: "Hỏi & Đáp (Question-Response)",
    3: "Hội thoại (Conversations)",
    4: "Bài nói ngắn (Short Talks)",
    5: "Điền vào câu (Incomplete Sentences)",
    6: "Điền đoạn văn (Text Completion)",
    7: "Đọc hiểu (Reading Comprehension)"
}

TAG_VI_NAMES = {
    "passive_voice": "Câu bị động (Passive Voice)",
    "word_form_adjective": "Từ loại tính từ (Adjective Form)",
    "word_form_noun": "Hậu tố danh từ (Noun Form)",
    "relative_clause": "Mệnh đề quan hệ (Relative Clause)",
    "finance": "Từ vựng Tài chính - Ngân hàng",
    "business": "Từ vựng Thương mại - Hợp đồng",
    "person_photo": "Tranh 1 người (Hành động & Đồ vật)",
    "multiple_people": "Tranh nhiều người (Bối cảnh & Vị trí)"
}

@router.get("/summary")
def get_statistics_summary(
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    # 1. Real study hours and attempts
    active_dates = get_user_active_dates(user.id, db)
    streak_info = calculate_user_streak(user.id, db, active_dates=active_dates)
    study_info = calculate_study_hours(user.id, db)
    study_heatmap = calculate_study_heatmap(user.id, db, weeks=12, active_dates=active_dates)
    question = models.QuestionAttempt
    q_attempts = db.query(question.part, question.section, question.topic, question.is_correct, question.time_spent_sec).filter(
        question.user_id == user.id
    ).order_by(question.id.desc()).limit(5000).all()
    total_q = len(q_attempts)
    correct_q = sum(1 for q in q_attempts if q.is_correct)
    overall_acc = round((correct_q / total_q) * 100, 1) if total_q > 0 else 0.0

    # 2. Real Accuracy by Part (1 - 7)
    accuracy_by_part = []
    part_error_rates = []
    for p in range(1, 8):
        p_attempts = [q for q in q_attempts if q.part == p]
        p_total = len(p_attempts)
        p_correct = sum(1 for q in p_attempts if q.is_correct)
        p_acc = round((p_correct / p_total) * 100) if p_total > 0 else 0
        accuracy_by_part.append({
            "part": f"Part {p}",
            "name": PART_NAMES.get(p, f"Part {p}").split(" (")[0],
            "full_name": PART_NAMES.get(p, f"Part {p}"),
            "accuracy": p_acc,
            "total_attempts": p_total,
            "correct_attempts": p_correct
        })
        if p_total >= 1:
            err_rate = 100 - p_acc
            part_error_rates.append({
                "part": p,
                "name": PART_NAMES.get(p, f"Part {p}"),
                "error_rate": err_rate,
                "total": p_total,
                "accuracy": p_acc
            })

    # 3. Real Score History from Test Attempts & Placement Attempts
    score_history = []
    test_attempts = db.query(
        models.TestAttempt.created_at, models.TestAttempt.total_score, models.TestAttempt.listening_score,
        models.TestAttempt.reading_score, models.TestAttempt.test_title, models.TestAttempt.test_id,
    ).filter(
        models.TestAttempt.user_id == user.id,
        models.TestAttempt.mode == 'full',
        models.TestAttempt.total_questions == 200,
        models.TestAttempt.test_type.in_(['lr_full', 'lr'])
    ).order_by(models.TestAttempt.created_at.asc()).limit(500).all()

    for t in test_attempts:
        score_history.append({
            "date": to_iso_utc(t.created_at) if t.created_at else "",
            "kind": "full_lr",
            "score": t.total_score,
            "listening": t.listening_score or 0,
            "reading": t.reading_score or 0,
            "title": t.test_title or t.test_id
        })

    # 4. Real 7-day study time
    breakdown = calculate_study_time_breakdown(user.id, db, days_only=True)
    study_time_week = [
        {"day": item["day"], "minutes": item["minutes"], "date": item["date"]}
        for item in breakdown["by_day"]
    ]

    # 5. Weak question types computed dynamically from user mistakes
    # A) Check grammar/topic tags first
    tag_counts: Dict[str, Dict[str, Any]] = {}
    for q in q_attempts:
        tag = (q.topic or "").strip()
        if not tag:
            continue
        if tag not in tag_counts:
            tag_counts[tag] = {"part": q.part, "total": 0, "correct": 0}
        tag_counts[tag]["total"] += 1
        if q.is_correct:
            tag_counts[tag]["correct"] += 1

    weak_candidates = []
    for tag, val in tag_counts.items():
        if val["total"] >= 5:
            acc = round((val["correct"] / val["total"]) * 100)
            if acc < 70:
                err = 100 - acc
                name = TAG_VI_NAMES.get(tag, tag.replace("_", " ").title())
                part_prefix = f"Part {val['part']}: " if val.get("part") else ""
                weak_candidates.append({
                    "type": f"{part_prefix}{name}",
                    "error_rate": f"{err}%",
                    "raw_error": err,
                    "trend": "Tỷ lệ sai cao" if err >= 60 else "Cần luyện thêm",
                    "target_part": val.get("part", 5)
                })

    # B) Add weakest parts based on actual error rate
    part_error_rates.sort(key=lambda x: (-x["error_rate"], -x["total"]))
    for p_err in part_error_rates:
        if p_err["error_rate"] >= 40:
            type_title = f"{p_err['name']}"
            if not any(type_title in c["type"] for c in weak_candidates):
                weak_candidates.append({
                    "type": type_title,
                    "error_rate": f"{p_err['error_rate']}%",
                    "raw_error": p_err["error_rate"],
                    "trend": "Lỗ hổng cốt lõi" if p_err["error_rate"] >= 70 else "Cần luyện thêm",
                    "target_part": p_err["part"]
                })

    weak_candidates.sort(key=lambda x: -x["raw_error"])
    weak_question_types = weak_candidates[:4]

    # 6. 5-axis Skill Radar (Listening, Reading, Grammar, Vocabulary, Speed)
    def _acc_pct(items):
        if not items:
            return None
        return round((sum(1 for q in items if q.is_correct) / len(items)) * 100)

    l_items = [q for q in q_attempts if (q.part and q.part in [1, 2, 3, 4]) or q.section == "listening"]
    r_items = [q for q in q_attempts if (q.part and q.part in [5, 6, 7]) or q.section == "reading"]
    g_items = [q for q in q_attempts if q.part == 5 or "grammar" in str(q.topic or "").lower()]
    v_items = [q for q in q_attempts if "vocab" in str(q.topic or "").lower()]

    vocab_score = _acc_pct(v_items)
    if vocab_score is None:
        fc_rows = db.query(models.UserFlashcard.repetitions).filter(models.UserFlashcard.user_id == user.id).limit(2000).all()
        if fc_rows:
            mastered = sum(1 for fc in fc_rows if (fc.repetitions or 0) >= 1)
            vocab_score = round((mastered / len(fc_rows)) * 100)

    timed_sec = [int(q.time_spent_sec) for q in q_attempts if q.time_spent_sec and 2 <= int(q.time_spent_sec) <= 300]
    speed_score = None
    if timed_sec:
        avg_sec = sum(timed_sec) / len(timed_sec)
        # 30s/question or faster => 100%, 95s/question => 25%
        speed_score = max(20, min(100, round(100 - max(0.0, avg_sec - 30.0) * 1.15)))

    skill_radar = {
        "listening": _acc_pct(l_items),
        "reading": _acc_pct(r_items),
        "grammar": _acc_pct(g_items),
        "vocabulary": vocab_score,
        "speed": speed_score,
    }

    return {
        "total_study_hours": study_info["total_study_hours"],
        "total_questions_completed": total_q,
        "overall_accuracy_pct": overall_acc,
        "streak_days": streak_info["streak_days"],
        "longest_streak": streak_info["longest_streak"],
        "study_heatmap": study_heatmap,
        "skill_radar": skill_radar,
        "score_history": score_history,
        "accuracy_by_part": accuracy_by_part,
        "study_time_week": study_time_week,
        "weak_question_types": weak_question_types
    }

@router.get("/study-time")
def get_study_time_breakdown(
    period: Optional[str] = Query("all", pattern="^(all|day|week|month)$"),
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    breakdown = calculate_study_time_breakdown(user.id, db)
    if period == "day":
        return {"period": "day", "data": breakdown["by_day"]}
    elif period == "week":
        return {"period": "week", "data": breakdown["by_week"]}
    elif period == "month":
        return {"period": "month", "data": breakdown["by_month"]}

    return {
        "period": "all",
        "by_day": breakdown["by_day"],
        "by_week": breakdown["by_week"],
        "by_month": breakdown["by_month"]
    }

@router.get("/weekly-report")
def get_weekly_report(
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    attempts = db.query(models.QuestionAttempt).filter(
        models.QuestionAttempt.user_id == user.id,
        models.QuestionAttempt.created_at >= utc_now() - timedelta(days=8)
    ).order_by(models.QuestionAttempt.created_at.desc()).limit(5000).all()
    return weekly_report(attempts)


class InsightsDays(IntEnum):
    DAYS_7 = 7
    DAYS_30 = 30
    DAYS_90 = 90


@router.get("/insights")
def get_learning_insights(
    days: InsightsDays = Query(InsightsDays.DAYS_30),
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    days_int = int(days)
    now = utc_now()
    attempts = db.query(models.QuestionAttempt).filter(
        models.QuestionAttempt.user_id == user.id,
        models.QuestionAttempt.created_at >= now - timedelta(days=days_int),
        models.QuestionAttempt.created_at <= now
    ).order_by(models.QuestionAttempt.created_at.desc()).limit(5000).all()
    return part_insights(attempts, days_int, now)
