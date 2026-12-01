from datetime import datetime
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from database import get_db
import models
from auth import get_current_user
from streak_service import calculate_user_streak
from timezone_utils import utc_now, format_vn_datetime

router = APIRouter(prefix="/api/achievements", tags=["achievements"])

DEFAULT_ACHIEVEMENTS = [
    {
        "code": "first_test",
        "title": "Tân Binh Xuất Trận",
        "description": "Hoàn thành bài thi thử TOEIC đầu tiên",
        "icon": "file",
        "max_progress": 1
    },
    {
        "code": "tests_5",
        "title": "Chiến Binh Luyện Đề",
        "description": "Hoàn thành 5 bài thi thử TOEIC",
        "icon": "trophy",
        "max_progress": 5
    },
    {
        "code": "tests_20",
        "title": "Bậc Thầy Đề Thi",
        "description": "Hoàn thành 20 bài thi thử TOEIC",
        "icon": "trophy",
        "max_progress": 20
    },
    {
        "code": "score_500",
        "title": "Vượt Mốc 500+",
        "description": "Đạt điểm thi thử từ 500 điểm trở lên",
        "icon": "star",
        "max_progress": 500
    },
    {
        "code": "score_700",
        "title": "Cán Đích 700+",
        "description": "Đạt điểm thi thử từ 700 điểm trở lên",
        "icon": "star",
        "max_progress": 700
    },
    {
        "code": "score_850",
        "title": "Cao Thủ 850+",
        "description": "Đạt điểm thi thử từ 850 điểm trở lên",
        "icon": "star",
        "max_progress": 850
    },
    {
        "code": "streak_3",
        "title": "Khởi Động 3 Ngày",
        "description": "Duy trì chuỗi học tập 3 ngày liên tiếp",
        "icon": "flame",
        "max_progress": 3
    },
    {
        "code": "streak_7",
        "title": "Chiến Binh 7 Ngày",
        "description": "Duy trì chuỗi học tập 7 ngày liên tục",
        "icon": "flame",
        "max_progress": 7
    },
    {
        "code": "streak_30",
        "title": "Thói Quen Vàng 30 Ngày",
        "description": "Duy trì chuỗi học tập 30 ngày liên tục",
        "icon": "flame",
        "max_progress": 30
    },
    {
        "code": "practice_50",
        "title": "Chăm Chỉ Luyện Câu",
        "description": "Làm đúng 50 câu hỏi luyện tập Part 1-7",
        "icon": "book",
        "max_progress": 50
    },
    {
        "code": "practice_200",
        "title": "Chinh Phục 200 Câu",
        "description": "Làm đúng 200 câu hỏi luyện tập Part 1-7",
        "icon": "book",
        "max_progress": 200
    },
    {
        "code": "vocab_master",
        "title": "Kho Tàng Từ Vựng",
        "description": "Tích lũy từ 500 điểm kinh nghiệm từ vựng & ngữ pháp",
        "icon": "sparkles",
        "max_progress": 500
    }
]

def ensure_user_achievements(user_id: int, db: Session):
    existing = db.query(models.Achievement).filter(models.Achievement.user_id == user_id).limit(200).all()
    existing_by_code = {a.code: a for a in existing}

    # Fetch user's real stats
    completed_tests = db.query(models.TestAttempt).filter(
        models.TestAttempt.user_id == user_id,
        (models.TestAttempt.total_correct > 0) | (models.TestAttempt.total_score > 0)
    ).count()

    max_score_query = db.query(func.max(models.TestAttempt.total_score)).filter(
        models.TestAttempt.user_id == user_id
    ).scalar()
    max_score = max_score_query or 0

    streak_info = calculate_user_streak(user_id, db)
    streak_days = streak_info.get("streak_days", 0)

    correct_practice = db.query(models.QuestionAttempt).filter(
        models.QuestionAttempt.user_id == user_id,
        models.QuestionAttempt.is_correct == True
    ).count()

    flashcards_count = db.query(models.UserFlashcard).filter(models.UserFlashcard.user_id == user_id).count()
    part5_correct = db.query(models.QuestionAttempt).filter(
        models.QuestionAttempt.user_id == user_id,
        models.QuestionAttempt.is_correct == True,
        models.QuestionAttempt.part == 5
    ).count()
    vocab_grammar_exp = flashcards_count * 25 + part5_correct * 10

    needs_commit = False
    for defn in DEFAULT_ACHIEVEMENTS:
        code = defn["code"]
        max_p = defn["max_progress"]

        if code in ("first_test", "tests_5", "tests_20"):
            val = completed_tests
        elif code in ("score_500", "score_700", "score_850"):
            val = max_score
        elif code in ("streak_3", "streak_7", "streak_30"):
            val = streak_days
        elif code in ("practice_50", "practice_200"):
            val = correct_practice
        elif code == "vocab_master":
            val = vocab_grammar_exp
        else:
            val = 0

        curr_p = min(max_p, max(0, val))
        is_unlocked = curr_p >= max_p

        if code not in existing_by_code:
            ach = models.Achievement(
                user_id=user_id,
                code=code,
                title=defn["title"],
                description=defn["description"],
                icon=defn["icon"],
                max_progress=max_p,
                progress=curr_p,
                unlocked=is_unlocked,
                unlocked_at=utc_now() if is_unlocked else None
            )
            db.add(ach)
            needs_commit = True
        else:
            ach = existing_by_code[code]
            changed = False
            if ach.progress != curr_p:
                ach.progress = curr_p
                changed = True
            if not ach.unlocked and is_unlocked:
                ach.unlocked = True
                ach.unlocked_at = utc_now()
                changed = True
            if changed:
                needs_commit = True

    if needs_commit:
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
            refreshed = db.query(models.Achievement).filter(models.Achievement.user_id == user_id).limit(200).all()
            existing_by_code = {a.code: a for a in refreshed}
            retry_commit = False
            for defn in DEFAULT_ACHIEVEMENTS:
                code = defn["code"]
                max_p = defn["max_progress"]
                if code in ("first_test", "tests_5", "tests_20"):
                    val = completed_tests
                elif code in ("score_500", "score_700", "score_850"):
                    val = max_score
                elif code in ("streak_3", "streak_7", "streak_30"):
                    val = streak_days
                elif code in ("practice_50", "practice_200"):
                    val = correct_practice
                elif code == "vocab_master":
                    val = vocab_grammar_exp
                else:
                    val = 0
                curr_p = min(max_p, max(0, val))
                is_unlocked = curr_p >= max_p
                ach = existing_by_code.get(code)
                if ach is None:
                    db.add(models.Achievement(
                        user_id=user_id,
                        code=code,
                        title=defn["title"],
                        description=defn["description"],
                        icon=defn["icon"],
                        max_progress=max_p,
                        progress=curr_p,
                        unlocked=is_unlocked,
                        unlocked_at=utc_now() if is_unlocked else None,
                    ))
                    retry_commit = True
                else:
                    if ach.progress != curr_p:
                        ach.progress = curr_p
                        retry_commit = True
                    if not ach.unlocked and is_unlocked:
                        ach.unlocked = True
                        ach.unlocked_at = utc_now()
                        retry_commit = True
            if retry_commit:
                try:
                    db.commit()
                except IntegrityError:
                    db.rollback()

    return db.query(models.Achievement).filter(models.Achievement.user_id == user_id).limit(200).all()

@router.get("")
def get_achievements(
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    items = ensure_user_achievements(user.id, db)

    return {
        "total_unlocked": sum(1 for a in items if a.unlocked),
        "total_badges": len(items),
        "achievements": [
            {
                "id": a.id,
                "code": a.code,
                "title": a.title,
                "description": a.description,
                "icon": a.icon,
                "unlocked": a.unlocked,
                "progress": a.progress,
                "max_progress": a.max_progress,
                "unlocked_at": format_vn_datetime(a.unlocked_at, "%d/%m/%Y") if a.unlocked_at else None
            }
            for a in items
        ]
    }
