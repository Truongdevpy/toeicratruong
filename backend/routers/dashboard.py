import re
# -*- coding: utf-8 -*-
from datetime import datetime
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
import json
from database import get_db
import models
from auth import get_current_user
from streak_service import calculate_user_streak, calculate_study_hours, calculate_study_heatmap, get_user_active_dates
from timezone_utils import utc_now

router = APIRouter(prefix="/api/dashboard", tags=["dashboard"])

def derive_weak_areas(attempts):
    part_stats = {}
    for attempt in attempts:
        if attempt.part is None:
            continue
        stats = part_stats.setdefault(int(attempt.part), [0, 0])
        stats[0] += 1
        stats[1] += 1 if attempt.is_correct else 0
    weak = []
    for part, (count, correct) in sorted(part_stats.items(), key=lambda item: (item[1][1] / max(1, item[1][0]), item[0])):
        accuracy = round(correct / max(1, count) * 100)
        if accuracy < 70:
            weak.append(f"Part {part} · Độ chính xác {accuracy}% ({count} câu)")
    return weak or ["Chưa đủ dữ liệu để xác định điểm yếu"]

@router.get("/overview")
def get_dashboard_overview(
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    profile = user.profile
    path = user.learning_path

    current_score = profile.current_score if (profile and profile.current_score is not None) else 0
    target_score = profile.target_score if (profile and profile.target_score) else 650
    daily_minutes = profile.daily_minutes if (profile and profile.daily_minutes) else 45

    # 1. Real streak and study time calculation from DB
    active_dates = get_user_active_dates(user.id, db)
    streak_info = calculate_user_streak(user.id, db, active_dates=active_dates)
    study_info = calculate_study_hours(user.id, db)

    today_completed = study_info["today_minutes"]
    total_study_hours = study_info["total_study_hours"]

    score_progress_pct = min(100, int((current_score / max(1, target_score)) * 100))
    daily_progress_pct = min(100, int((today_completed / max(1, daily_minutes)) * 100))
    minutes_remaining = max(0, daily_minutes - today_completed)

    # Active node to continue learning
    active_node = None
    if path:
        active_node = db.query(models.LearningNode).filter(
            models.LearningNode.path_id == path.id,
            models.LearningNode.status == "in_progress"
        ).first()

    continue_learning = {
        "title": active_node.title if active_node else "Bắt đầu lộ trình luyện thi TOEIC",
        "skill": active_node.skill if active_node else "Vocabulary",
        "progress_pct": active_node.progress_pct if active_node else 0,
        "description": active_node.description if active_node else "Chọn một kỹ năng bên dưới hoặc làm bài đánh giá năng lực để khởi động.",
        "link": f"/practice/{active_node.skill.lower()}" if active_node and active_node.skill.lower() in ["listening", "reading", "grammar", "vocabulary"] else "/practice/vocabulary"
    }

    # 2. Fetch real question attempt columns (lightweight projection) for skill accuracy
    from types import SimpleNamespace
    q_rows = (
        db.query(
            models.QuestionAttempt.part,
            models.QuestionAttempt.section,
            models.QuestionAttempt.topic,
            models.QuestionAttempt.is_correct,
        )
        .filter(models.QuestionAttempt.user_id == user.id)
        .order_by(models.QuestionAttempt.id.desc())
        .limit(5000)
        .all()
    )
    q_attempts = [SimpleNamespace(part=r[0], section=r[1], topic=r[2], is_correct=r[3]) for r in q_rows]
    total_attempts = len(q_attempts)
    correct_attempts = sum(1 for q in q_attempts if q.is_correct)

    def calc_skill_acc(attempts_list):
        if not attempts_list:
            return 0
        return round((sum(1 for a in attempts_list if a.is_correct) / len(attempts_list)) * 100)

    listening_attempts = [q for q in q_attempts if (q.part and q.part in [1, 2, 3, 4]) or q.section == 'listening']
    reading_attempts = [q for q in q_attempts if (q.part and q.part in [5, 6, 7]) or q.section == 'reading']
    grammar_attempts = [q for q in q_attempts if (q.part == 5) or ('grammar' in str(q.topic).lower())]
    vocab_attempts = [q for q in q_attempts if 'vocab' in str(q.topic).lower()]

    skill_overview = {
        "listening": calc_skill_acc(listening_attempts) if listening_attempts else 0,
        "reading": calc_skill_acc(reading_attempts) if reading_attempts else 0,
        "grammar": calc_skill_acc(grammar_attempts) if grammar_attempts else 0,
        "vocabulary": calc_skill_acc(vocab_attempts) if vocab_attempts else 0
    }

    weak_areas = None
    if profile and profile.weak_areas:
        try:
            parsed_wa = json.loads(profile.weak_areas)
            if isinstance(parsed_wa, list):
                weak_areas = parsed_wa
        except (ValueError, TypeError):
            weak_areas = None
    if weak_areas is None:
        # Derive weak areas from the user's own attempts. Do not show a
        # fabricated recommendation when there is no evidence yet.
        weak_areas = derive_weak_areas(q_attempts)

    strengths = []
    if profile and profile.strengths:
        try:
            parsed_st = json.loads(profile.strengths)
            if isinstance(parsed_st, list):
                strengths = parsed_st
        except (ValueError, TypeError):
            strengths = []

    # Real flashcards due
    flashcards_due = db.query(models.UserFlashcard).filter(
        models.UserFlashcard.user_id == user.id,
        models.UserFlashcard.repetitions > 0,
        models.UserFlashcard.next_review_at <= utc_now()
    ).count()

    overall_acc = round((correct_attempts / total_attempts) * 100, 1) if total_attempts > 0 else 0.0

    raw_name = re.sub(r"\(.*?\)", "", user.full_name or "").strip()
    short_name = raw_name.split()[-1] if raw_name else "bạn"

    study_heatmap = calculate_study_heatmap(user.id, db, weeks=12, active_dates=active_dates)

    return {
        "user": {
            "full_name": user.full_name,
            "avatar_url": user.avatar_url,
            "role": user.role
        },
        "greeting": f"Chào {short_name} 👋",
        "subtitle": "Hôm nay bạn muốn học gì?",
        "current_goal": {
            "current_score": current_score,
            "target_score": target_score,
            "progress_pct": score_progress_pct,
            "cefr_level": profile.cefr_level if profile else "B1"
        },
        "continue_learning": continue_learning,
        "daily_goal": {
            "completed_minutes": today_completed,
            "target_minutes": daily_minutes,
            "remaining_minutes": minutes_remaining,
            "progress_pct": daily_progress_pct
        },
        "streak": {
            "days": streak_info["streak_days"],
            "longest_streak": streak_info["longest_streak"],
            "active_today": streak_info["active_today"]
        },
        "study_heatmap": study_heatmap,
        "skill_overview": skill_overview,
        "weak_areas": weak_areas,
        "strengths": strengths,
        "quick_stats": {
            "total_questions_solved": total_attempts,
            "overall_accuracy_pct": overall_acc,
            "flashcards_due": flashcards_due,
            "study_hours": total_study_hours
        }
    }

