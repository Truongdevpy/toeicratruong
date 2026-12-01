# -*- coding: utf-8 -*-
import json
from datetime import datetime, timedelta
from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from sqlalchemy import desc, func
from sqlalchemy.exc import IntegrityError

from database import get_db
import models
from auth import get_current_user_optional, get_current_user, GUEST_USER_ID
from timezone_utils import get_vn_day_start_utc, utc_now, to_iso_utc
from learning_activity import lock_learner, record_study_progress, submission_key
from public_study_id import public_study_id
from public_study_media import public_media_payload

router = APIRouter(tags=["history"])

@router.get("/tests")
def get_test_history(
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    user: Optional[models.User] = Depends(get_current_user_optional),
    db: Session = Depends(get_db)
):
    if not user:
        return {"total": 0, "items": []}

    query = db.query(models.TestAttempt).filter(models.TestAttempt.user_id == user.id)
    total = query.count()
    items = query.order_by(desc(models.TestAttempt.created_at)).offset(offset).limit(limit).all()

    return {
        "total": total,
        "items": [
            {
                "id": a.id,
                "test_id": public_study_id(a.test_id),
                "test_title": a.test_title,
                "test_type": a.test_type,
                "mode": a.mode,
                "target_part": a.target_part,
                "total_score": a.total_score,
                "listening_score": a.listening_score,
                "reading_score": a.reading_score,
                "listening_correct": a.listening_correct,
                "reading_correct": a.reading_correct,
                "total_correct": a.total_correct,
                "total_questions": a.total_questions,
                "accuracy": a.accuracy,
                "time_spent_seconds": a.time_spent_seconds,
                "created_at": to_iso_utc(a.created_at),
            }
            for a in items
        ]
    }

@router.get("/tests/{attempt_id}")
def get_test_attempt_detail(
    attempt_id: int,
    user: Optional[models.User] = Depends(get_current_user_optional),
    db: Session = Depends(get_db)
):
    attempt = db.query(models.TestAttempt).filter(models.TestAttempt.id == attempt_id).first()
    if not attempt:
        raise HTTPException(status_code=404, detail="Không tìm thấy bài thi đã làm")

    # IDOR Protection: only owner or admin can view
    if not user or (attempt.user_id != user.id and getattr(user, "role", "") != "admin"):
        raise HTTPException(status_code=403, detail="Bạn không có quyền xem bài làm này")

    try:
        review_answers = json.loads(attempt.review_json) if attempt.review_json else []
    except Exception:
        review_answers = []

    try:
        answers = json.loads(attempt.answers_json) if attempt.answers_json else {}
    except Exception:
        answers = {}

    return {
        "id": attempt.id,
        "test_id": public_study_id(attempt.test_id),
        "test_title": attempt.test_title,
        "test_type": attempt.test_type,
        "mode": attempt.mode,
        "target_part": attempt.target_part,
        "total_score": attempt.total_score,
        "listening_score": attempt.listening_score,
        "reading_score": attempt.reading_score,
        "listening_correct": attempt.listening_correct,
        "reading_correct": attempt.reading_correct,
        "total_correct": attempt.total_correct,
        "total_questions": attempt.total_questions,
        "accuracy": attempt.accuracy,
        "time_spent_seconds": attempt.time_spent_seconds,
        "time_spent_minutes": round((attempt.time_spent_seconds or 0) / 60, 1),
        "review_answers": public_media_payload(review_answers),
        "answers": answers,
        "created_at": to_iso_utc(attempt.created_at)
    }

@router.delete("/tests/{attempt_id}")
def delete_test_attempt(
    attempt_id: int,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    attempt = db.query(models.TestAttempt).filter(models.TestAttempt.id == attempt_id).first()
    if not attempt:
        raise HTTPException(status_code=404, detail="Không tìm thấy bài làm")

    # IDOR Protection: only owner or admin can delete
    if not user or (attempt.user_id != user.id and getattr(user, "role", "") != "admin"):
        raise HTTPException(status_code=403, detail="Không có quyền xóa bài làm này")

    db.delete(attempt)
    db.commit()
    return {"status": "success", "message": "Đã xóa lịch sử bài thi"}

@router.get("/questions")
def get_question_history(
    part: Optional[int] = Query(None),
    is_correct: Optional[bool] = Query(None),
    limit: int = Query(100, ge=1, le=200),
    offset: int = Query(0, ge=0),
    user: Optional[models.User] = Depends(get_current_user_optional),
    db: Session = Depends(get_db)
):
    if not user:
        return {"total": 0, "items": []}
    query = db.query(models.QuestionAttempt).filter(models.QuestionAttempt.user_id == user.id)

    if part is not None:
        query = query.filter(models.QuestionAttempt.part == part)
    if is_correct is not None:
        query = query.filter(models.QuestionAttempt.is_correct == is_correct)

    total = query.count()
    items = query.order_by(desc(models.QuestionAttempt.created_at)).offset(offset).limit(limit).all()

    return {
        "total": total,
        "items": [
            {
                "id": q.id,
                "question_id": q.question_id,
                "test_id": q.test_id,
                "question_number": q.question_number,
                "part": q.part,
                "section": q.section,
                "topic": q.topic,
                "question_text": q.question_text,
                "selected_option": q.selected_option,
                "correct_option": q.correct_option,
                "is_correct": q.is_correct,
                "time_spent_sec": q.time_spent_sec,
                "created_at": to_iso_utc(q.created_at)
            }
            for q in items
        ]
    }

@router.post("/record-question")
def record_question_attempt(
    payload: dict,
    user: Optional[models.User] = Depends(get_current_user_optional),
    db: Session = Depends(get_db)
):
    return _record_question_attempt(payload, user, db, commit=True)


@router.post("/record-questions")
def record_question_attempts(
    payload: list[dict],
    user: Optional[models.User] = Depends(get_current_user_optional),
    db: Session = Depends(get_db),
):
    if not 1 <= len(payload) <= 30:
        raise HTTPException(status_code=400, detail="Cần gửi từ 1 đến 30 câu hỏi.")
    if user:
        lock_learner(db, user.id)
    try:
        results = [_record_question_attempt(item, user, db, commit=False) for item in payload]
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail="Lượt làm câu hỏi bị trùng lặp.") from exc
    except Exception:
        db.rollback()
        raise
    return {"attempts": results}


def _record_question_attempt(payload: dict, user: Optional[models.User], db: Session, *, commit: bool):
    q_id = str(payload.get("question_id") or "").strip()
    if not q_id:
        raise HTTPException(status_code=400, detail="Thiếu question_id")

    user_id = user.id if user else None
    selected_option = str(payload.get("selected_option") or "").strip().upper()

    raw_part_hint = payload.get("part")
    hint_part = None
    if raw_part_hint not in (None, "") and not isinstance(raw_part_hint, bool):
        try:
            hint_part = int(raw_part_hint)
        except (ValueError, TypeError, OverflowError):
            hint_part = None

    # Authoritative server answer lookup from practice bank or CachedQuestion
    auth_correct = None
    q_meta = None
    try:
        from routers.practice import find_practice_question
        q_meta = find_practice_question(q_id, hint_part if (hint_part and 1 <= hint_part <= 7) else None)
        if q_meta:
            auth_correct = str(q_meta.get("correct_answer") or q_meta.get("correct_option") or "").strip().upper()
    except Exception:
        auth_correct = None
    if not auth_correct:
        cached_q = db.query(models.CachedQuestion).filter(models.CachedQuestion.id == q_id).first()
        if cached_q and cached_q.correct_answer:
            auth_correct = str(cached_q.correct_answer).strip().upper()

    correct_opt = auth_correct or str(payload.get("correct_option") or "").strip().upper()
    is_correct_val = (
        selected_option == correct_opt if correct_opt else bool(payload.get("is_correct"))
    )

    if not user_id:
        return {"status": "guest", "is_correct": is_correct_val, "deduplicated": False}

    client_attempt_id = submission_key(payload)
    test_id_val = str((q_meta or {}).get("test_id") or payload.get("test_id") or "")
    if commit:
        lock_learner(db, user_id)

    # 1. Strict client_attempt_id idempotency (prevents arbitrary-time replay)
    if client_attempt_id:
        existing_by_cid = db.query(models.QuestionAttempt).filter(
            models.QuestionAttempt.user_id == user_id,
            models.QuestionAttempt.client_attempt_id == client_attempt_id,
        ).first()
        if existing_by_cid:
            if existing_by_cid.question_id != q_id:
                raise HTTPException(status_code=409, detail="Mã lượt nộp đã được dùng cho câu hỏi khác.")
            return {"status": "success", "id": existing_by_cid.id, "is_correct": existing_by_cid.is_correct, "deduplicated": True}

    # 2. Same-day replay guard: only ONE attempt per (question_id, test_id) per day
    #    regardless of selected_option — prevents XP replay by cycling A/B/C/D
    day_cutoff = get_vn_day_start_utc()
    existing = db.query(models.QuestionAttempt).filter(
        models.QuestionAttempt.user_id == user_id,
        models.QuestionAttempt.question_id == q_id,
        models.QuestionAttempt.test_id == test_id_val,
        models.QuestionAttempt.created_at >= day_cutoff,
    ).order_by(models.QuestionAttempt.id.desc()).first()
    if existing:
        return {"status": "success", "id": existing.id, "is_correct": existing.is_correct, "deduplicated": True}

    raw_part = payload.get("part")
    if isinstance(raw_part, bool):
        raise HTTPException(status_code=400, detail="Giá trị part không hợp lệ.")
    try:
        part_num = int(raw_part if raw_part not in (None, "") else 1)
    except (ValueError, TypeError, OverflowError):
        raise HTTPException(status_code=400, detail="Giá trị part không hợp lệ.")
    if not (1 <= part_num <= 7):
        raise HTTPException(status_code=400, detail="Part phải từ 1 đến 7.")
    raw_qnum = payload.get("question_number")
    if raw_qnum is None or (isinstance(raw_qnum, str) and not raw_qnum.strip()):
        qnum_val = None
    elif isinstance(raw_qnum, bool):
        raise HTTPException(status_code=400, detail="question_number phải là số nguyên.")
    else:
        try:
            qnum_val = int(raw_qnum)
        except (ValueError, TypeError, OverflowError):
            raise HTTPException(status_code=400, detail="question_number phải là số nguyên.")
        if qnum_val < -2147483648 or qnum_val > 2147483647:
            raise HTTPException(status_code=400, detail="question_number vượt quá giới hạn cho phép.")

    raw_tsp = payload.get("time_spent_sec")
    if isinstance(raw_tsp, bool):
        time_spent_val = 30
    else:
        try:
            time_spent_val = max(1, min(600, int(raw_tsp or 30)))
        except (ValueError, TypeError, OverflowError):
            time_spent_val = 30

    level_text = str((q_meta or {}).get("level") or "").removeprefix("Level ").strip()
    attempt = models.QuestionAttempt(
        user_id=user_id,
        question_id=q_id,
        test_id=test_id_val,
        question_number=qnum_val,
        part=part_num,
        level=int(level_text) if level_text in "12345678" and len(level_text) == 1 else None,
        section=str(payload.get("section") or ("listening" if part_num <= 4 else "reading")),
        topic=str(payload.get("topic") or ""),
        question_text=str(payload.get("question_text") or ""),
        selected_option=selected_option,
        correct_option=correct_opt,
        is_correct=is_correct_val,
        time_spent_sec=time_spent_val,
        client_attempt_id=client_attempt_id,
        created_at=utc_now()
    )
    db.add(attempt)
    try:
        progress = record_study_progress(db, user, attempt, "practice_part")
        if commit:
            db.commit()
    except IntegrityError:
        if not commit:
            raise
        db.rollback()
        if client_attempt_id:
            existing_by_cid = db.query(models.QuestionAttempt).filter(
                models.QuestionAttempt.user_id == user_id,
                models.QuestionAttempt.client_attempt_id == client_attempt_id,
            ).first()
            if existing_by_cid:
                return {"status": "success", "id": existing_by_cid.id, "is_correct": existing_by_cid.is_correct, "deduplicated": True}
        raise HTTPException(status_code=409, detail="Lượt làm câu hỏi bị trùng lặp.")

    return {"status": "success", "id": progress["attempt_id"], "is_correct": is_correct_val, **progress}

@router.get("/correct-questions")
def get_correct_question_ids(
    user: Optional[models.User] = Depends(get_current_user_optional),
    db: Session = Depends(get_db)
):
    if not user:
        return {"correct_question_ids": []}
    query = db.query(models.QuestionAttempt.question_id).filter(
        models.QuestionAttempt.is_correct == True,
        models.QuestionAttempt.user_id == user.id
    )

    rows = query.distinct().limit(20000).all()
    return {"correct_question_ids": [r[0] for r in rows]}

@router.get("/summary")
def get_history_summary(
    user: Optional[models.User] = Depends(get_current_user_optional),
    db: Session = Depends(get_db)
):
    if not user:
        return {
            "total_tests": 0,
            "best_score": 0,
            "recent_score": 0,
            "recent_test_title": "",
            "total_questions": 0,
            "correct_questions": 0,
            "accuracy": 0.0
        }

    t_query = db.query(models.TestAttempt).filter(models.TestAttempt.user_id == user.id)
    total_tests = t_query.count()
    best_score_record = t_query.order_by(desc(models.TestAttempt.total_score)).first()
    recent_test_record = t_query.order_by(desc(models.TestAttempt.created_at)).first()

    q_query = db.query(models.QuestionAttempt).filter(models.QuestionAttempt.user_id == user.id)
    total_questions = q_query.count()
    correct_questions = q_query.filter(models.QuestionAttempt.is_correct == True).count()
    accuracy = round((correct_questions / max(1, total_questions)) * 100, 1) if total_questions > 0 else 0.0

    return {
        "total_tests": total_tests,
        "best_score": best_score_record.total_score if best_score_record else 0,
        "recent_score": recent_test_record.total_score if recent_test_record else 0,
        "recent_test_title": recent_test_record.test_title if recent_test_record else "",
        "total_questions": total_questions,
        "correct_questions": correct_questions,
        "accuracy": accuracy
    }
