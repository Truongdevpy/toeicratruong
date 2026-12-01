from public_study_id import public_study_id, resolve_public_id
from public_study_media import public_media_payload
from fastapi import APIRouter, Body, Depends, File, Form, HTTPException, Query, UploadFile
from datetime import timedelta
from sqlalchemy.orm import Session
from database import get_db
from learning_activity import lock_learner, record_study_progress, submission_key
from timezone_utils import utc_now
from typing import Optional
import asyncio
import json
import threading
from pathlib import Path
from media_resolver import resolve_media_url
from auth import get_current_user, is_user_vip_active
from rate_limit import require_ai_quota
from upload_validation import read_audio_upload
import models

router = APIRouter(prefix="/api/sw", tags=["speaking-writing"])

BASE_DIR = Path(__file__).resolve().parent.parent.parent
DATA_DIR = BASE_DIR / "data" / "data"
WEB_READY_DIR = DATA_DIR / "web_ready"
SW_FILE = WEB_READY_DIR / "speaking_and_writing_tests.json"
ETS_SPEAKING_FILE = WEB_READY_DIR / "ets_speaking_catalog.json"

_sw_cache_lock = threading.RLock()
_sw_cache = None

def get_sw_data():
    global _sw_cache
    with _sw_cache_lock:
        if _sw_cache is not None:
            return _sw_cache
        try:
            data = json.loads(SW_FILE.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            data = {"speaking_tests": [], "writing_tests": []}
        try:
            data["ets_speaking_tests"] = json.loads(ETS_SPEAKING_FILE.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            data["ets_speaking_tests"] = []
        _sw_cache = data
        return _sw_cache


@router.get("/tests")
def list_sw_tests(test_type: str = Query(None), collection: str | None = None):
    data = get_sw_data()
    sp_tests = data.get("speaking_tests", []) if collection == "all" else data.get("ets_speaking_tests", [])
    wr_tests = data.get("writing_tests", [])

    results = []
    if test_type != "writing":
        for t in sp_tests:
            results.append({
                "id": public_study_id(str(t["id"])),
                "name": t.get("name"),
                "slug": public_study_id(str(t.get("slug") or t["id"])),
                "test_type": "sw_speaking",
                "total_questions": t.get("total_questions", 11),
                "duration_minutes": 20
            })
    if test_type != "speaking":
        for t in wr_tests:
            results.append({
                "id": public_study_id(str(t["id"])),
                "name": t.get("name"),
                "slug": public_study_id(str(t.get("slug") or t["id"])),
                "test_type": "sw_writing",
                "total_questions": t.get("total_questions", 8),
                "duration_minutes": 60
            })

    return {
        "speaking_count": len(sp_tests),
        "writing_count": len(wr_tests),
        "total": len(results),
        "tests": results
    }

@router.get("/tests/{test_id}", dependencies=[Depends(get_current_user)])
def get_sw_test_detail(test_id: str):
    data = get_sw_data()
    speaking_tests = [*data.get("ets_speaking_tests", []), *data.get("speaking_tests", [])]
    writing_tests = data.get("writing_tests", [])
    test_id = resolve_public_id(test_id, (str(test["id"]) for test in (*speaking_tests, *writing_tests)))
    found = next((t for t in speaking_tests if t["id"] == test_id or t.get("slug") == test_id), None)
    is_speaking_test = found is not None
    if not found:
        found = next((t for t in writing_tests if t["id"] == test_id or t.get("slug") == test_id), None)
    if not found:
        raise HTTPException(status_code=404, detail="Không tìm thấy bài thi Speaking/Writing")

    def _fallback_sw_type(q_num_val: Any) -> str:
        n = 0
        if isinstance(q_num_val, int) and not isinstance(q_num_val, bool):
            n = q_num_val
        elif isinstance(q_num_val, str) and q_num_val.strip().isascii() and q_num_val.strip().isdigit():
            n = int(q_num_val.strip())
        if is_speaking_test:
            if n and n <= 2:
                return "Read a text aloud"
            if n and n <= 4:
                return "Describe a picture"
            if n and n <= 7:
                return "Respond to questions"
            if n and n <= 10:
                return "Respond to questions using information provided"
            return "Express an opinion"
        if n and n <= 5:
            return "Write a sentence based on a picture"
        if n and n <= 7:
            return "Respond to a written request"
        return "Write an opinion essay"

    questions = []
    for q in found.get("questions", []):
        q_num = q.get("question_number") or q.get("q")
        img_url = resolve_media_url(q.get("local_image") or q.get("image_url"))
        questions.append({
            "question_number": q_num,
            "question_type": q.get("question_type") or _fallback_sw_type(q_num),
            "prompt": q.get("prompt"),
            "context": q.get("context"),
            "image_url": img_url,
            "sample_sentences": q.get("sample_sentences", []),
            "words": q.get("words", []),
            "options": q.get("options", {})
        })

    return {
        "id": found["id"],
        "name": found.get("name"),
        "slug": found.get("slug"),
        "total_questions": len(questions),
        "questions": public_media_payload(questions)
    }

from typing import Optional, List, Dict, Any
from fastapi import Depends
from auth import get_current_user_optional
import models
from ai_grading import (
    grade_speaking_question,
    grade_writing_question,
    grade_sw_full_session
)
from ai_security import sanitize_user_input

@router.post("/grade-question", dependencies=[Depends(require_ai_quota)])
def grade_single_sw_question(
    payload: Optional[Dict[str, Any]] = Body(default=None),
    user: models.User = Depends(get_current_user)
):
    """
    Grades an individual Speaking or Writing question using Gemini AI + Gia sư AI logic.
    Provides detailed score (0-200), criterion ratings (0-5.0), Gia sư AI comments, corrections, and model sample answer.
    """
    if not isinstance(payload, dict):
        raise HTTPException(status_code=400, detail="Payload không hợp lệ.")
    raw_q_num = payload.get("question_number", 1)
    if isinstance(raw_q_num, bool):
        raise HTTPException(status_code=400, detail="question_number không hợp lệ.")
    try:
        q_num = int(raw_q_num if raw_q_num is not None else 1)
    except (ValueError, TypeError, OverflowError):
        raise HTTPException(status_code=400, detail="question_number phải là số nguyên.")
    if q_num < 1 or q_num > 100:
        raise HTTPException(status_code=400, detail="question_number phải từ 1 đến 100.")
    raw_samples = payload.get("sample_sentences")
    if raw_samples is not None and not isinstance(raw_samples, list):
        raise HTTPException(status_code=400, detail="sample_sentences phải là mảng.")
    test_type = str(payload.get("test_type") or "speaking").lower()
    user_name = user.full_name if user else "Học viên"
    target_score = user.profile.target_score if (user and user.profile) else 160
    raw_ans = payload.get("user_answer")
    raw_ans_str = (raw_ans if isinstance(raw_ans, str) else ("" if raw_ans is None else str(raw_ans))).strip()
    user_answer = sanitize_user_input(raw_ans_str, max_length=5000) if raw_ans_str else "No response provided"
    prompt_str = str(payload.get("prompt") or "")
    q_type_str = str(payload.get("question_type") or prompt_str)
    context_str = str(payload.get("context") or "")

    question_data = {
        "question_number": q_num,
        "question_type": q_type_str,
        "prompt": prompt_str,
        "context": context_str,
        "sample_sentences": [str(s) for s in (raw_samples or [])]
    }

    if "speaking" in test_type:
        result = grade_speaking_question(
            question_data=question_data,
            user_transcript_or_notes=user_answer,
            user_name=user_name,
            target_score=target_score
        )
    else:
        result = grade_writing_question(
            question_data=question_data,
            user_text=user_answer,
            user_name=user_name,
            target_score=target_score
        )

    return result

@router.post("/grade-test", dependencies=[Depends(require_ai_quota)])
def grade_full_sw_test(
    payload: Optional[Dict[str, Any]] = Body(default=None),
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Grades the full Speaking or Writing test session using Gemini AI + Gia sư AI.
    """
    if not isinstance(payload, dict):
        raise HTTPException(status_code=400, detail="Payload không hợp lệ.")
    test_type = str(payload.get("test_type") or "speaking")
    if test_type not in ("speaking", "writing"):
        raise HTTPException(status_code=400, detail="Kỹ năng chấm điểm không hợp lệ.")
    raw_test_name = payload.get("test_name")
    if raw_test_name is not None and not isinstance(raw_test_name, str):
        raise HTTPException(status_code=400, detail="test_name phải là chuỗi ký tự.")
    test_name = (raw_test_name or "Bài thi Speaking/Writing").strip() or "Bài thi Speaking/Writing"
    answers = payload.get("answers")
    if answers is None:
        answers = []
    if not isinstance(answers, list):
        raise HTTPException(status_code=400, detail="Danh sách answers phải là mảng.")
    if len(answers) > (11 if test_type == "speaking" else 8):
        raise HTTPException(status_code=400, detail="Số câu vượt quá giới hạn của đề.")
    user_name = user.full_name if user else "Học viên"
    target_score = user.profile.target_score if (user and user.profile) else 160

    sanitized_answers = []
    for a in answers:
        if not isinstance(a, dict):
            raise HTTPException(status_code=400, detail="Mỗi phần tử trong answers phải là object.")
        raw_a = a.get("user_answer") or a.get("answer") or a.get("user_text") or ""
        raw_a_str = (raw_a if isinstance(raw_a, str) else str(raw_a)).strip()
        clean_a = sanitize_user_input(raw_a_str, max_length=5000) if raw_a_str else ""
        a_copy = dict(a)
        a_copy["prompt"] = str(a.get("prompt") or "")
        a_copy["question_type"] = str(a.get("question_type") or "")
        a_copy["user_answer"] = clean_a
        a_copy["answer"] = clean_a
        a_copy["user_text"] = clean_a
        sanitized_answers.append(a_copy)

    test_id = str(payload.get("test_id") or test_name)[:100]
    mode_type = f"sw_{test_type}"
    key = submission_key(payload)
    submitted = [answer for answer in sanitized_answers if answer["user_answer"] and answer["user_answer"] != "No answer recorded"]
    serialized = json.dumps(sanitized_answers, ensure_ascii=False, sort_keys=True)

    def existing_result():
        query = db.query(models.TestAttempt).filter_by(user_id=user.id)
        if key:
            previous = query.filter_by(client_attempt_id=key).first()
        else:
            previous = query.filter_by(test_id=test_id, test_type=mode_type, answers_json=serialized).filter(
                models.TestAttempt.created_at >= utc_now() - timedelta(seconds=10)
            ).first()
        if previous and (previous.test_id != test_id or previous.test_type != mode_type):
            raise HTTPException(status_code=409, detail="Mã lượt nộp đã được dùng cho bài khác.")
        return {**json.loads(previous.result_json), "deduplicated": True} if previous and previous.result_json else None

    if submitted and (replay := existing_result()):
        return replay
    result = grade_sw_full_session(
        test_type=test_type,
        test_name=test_name,
        answers=[{**answer, "user_answer": ""} if answer["user_answer"] == "No answer recorded" else answer
                 for answer in sanitized_answers],
        user_name=user_name,
        target_score=target_score
    )
    try:
        result["total_score_estimate"] = max(0, min(200, int(result.get("total_score_estimate") or 0)))
    except (TypeError, ValueError, OverflowError):
        result["total_score_estimate"] = 0
    if not submitted:
        return result
    lock_learner(db, user.id)
    if replay := existing_result():
        return replay
    try:
        elapsed = max(0, min(14400, int(payload.get("time_spent_seconds") or 0)))
    except (TypeError, ValueError, OverflowError):
        elapsed = 0
    feedback = result.get("question_feedback")
    feedback_by_question = {
        str(item.get("question_number")): item["issue"][:500]
        for item in (feedback if isinstance(feedback, list) else [])
        if isinstance(item, dict) and isinstance(item.get("issue"), str)
    }
    attempt = models.TestAttempt(
        user_id=user.id, test_id=test_id, test_title=test_name[:255], test_type=mode_type, mode="full",
        total_questions=len(sanitized_answers), total_correct=0, accuracy=0,
        total_score=result["total_score_estimate"] if result.get("ai_powered") else 0,
        time_spent_seconds=elapsed, answers_json=serialized,
        review_json=json.dumps([{
            "question_number": answer.get("question_number"),
            "question_text": answer["prompt"],
            "user_choice": answer["user_answer"],
            "question_type": answer["question_type"],
            "feedback": feedback_by_question.get(str(answer.get("question_number"))),
        } for answer in sanitized_answers], ensure_ascii=False),
        client_attempt_id=key,
    )
    db.add(attempt)
    result.update(record_study_progress(db, user, attempt, "complete_test"))
    attempt.result_json = json.dumps(result, ensure_ascii=False)
    db.commit()
    return result


SHADOWING_FILE = WEB_READY_DIR / "speaking_shadowing_lessons.json"

_shadowing_cache = None

def get_shadowing_data():
    global _shadowing_cache
    with _sw_cache_lock:
        if _shadowing_cache is None:
            if SHADOWING_FILE.exists():
                try:
                    _shadowing_cache = json.loads(SHADOWING_FILE.read_text(encoding="utf-8"))
                except Exception:
                    _shadowing_cache = {"total": 0, "lessons": []}
            else:
                _shadowing_cache = {"total": 0, "lessons": []}
        return _shadowing_cache

import re
import difflib

@router.get("/shadowing-lessons")
def list_shadowing_lessons(
    category: Optional[str] = Query(None),
    accent: Optional[str] = Query(None),
    level: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    limit: int = Query(24, ge=1, le=1000)
):
    raw_data = get_shadowing_data()
    all_lessons = raw_data.get("lessons", [])

    filtered = all_lessons

    if category and category.lower() != "all":
        c_low = category.lower()
        if c_low == "business english":
            c_low = "business"
        filtered = [l for l in filtered if (l.get("category") or "").lower() == c_low]

    if accent and accent.lower() != "all":
        a_low = accent.lower()
        if "anh" in a_low or "uk" in a_low:
            filtered = [l for l in filtered if (l.get("accent") or "").upper() == "UK"]
        elif "mỹ" in a_low or "my" in a_low or "us" in a_low:
            filtered = [l for l in filtered if (l.get("accent") or "").upper() == "US"]
        else:
            filtered = [l for l in filtered if (l.get("accent") or "").lower() == a_low]

    if level and level.lower() != "all":
        lvl_up = level.strip().upper()
        filtered = [l for l in filtered if (l.get("level") or "").upper() == lvl_up]

    if search and search.strip():
        s_low = search.strip().lower()
        filtered = [
            l for l in filtered
            if s_low in (l.get("title") or "").lower()
            or s_low in (l.get("title_vi") or "").lower()
            or s_low in (l.get("channel_name") or "").lower()
            or s_low in (l.get("name") or "").lower()
        ]

    cat_counts = {
        "all": len(all_lessons),
        "pronunciation": sum(1 for l in all_lessons if (l.get("category") or "").lower() == "pronunciation"),
        "toeic": sum(1 for l in all_lessons if (l.get("category") or "").lower() == "toeic"),
        "conversation": sum(1 for l in all_lessons if (l.get("category") or "").lower() == "conversation"),
        "movie": sum(1 for l in all_lessons if (l.get("category") or "").lower() == "movie"),
        "vlog": sum(1 for l in all_lessons if (l.get("category") or "").lower() == "vlog"),
        "business": sum(1 for l in all_lessons if (l.get("category") or "").lower() == "business")
    }

    accent_counts = {
        "all": len(all_lessons),
        "UK": sum(1 for l in all_lessons if (l.get("accent") or "").upper() == "UK"),
        "US": sum(1 for l in all_lessons if (l.get("accent") or "").upper() == "US")
    }

    total_matched = len(filtered)
    start = (page - 1) * limit
    paged = filtered[start:start + limit]

    summaries = []
    for l in paged:
        yt_id = l.get("youtube_id")
        summaries.append({
            "id": l.get("id"),
            "raw_id": l.get("raw_id"),
            "title": l.get("title") or l.get("name"),
            "title_vi": l.get("title_vi"),
            "name": l.get("name"),
            "slug": l.get("slug"),
            "category": l.get("category") or "conversation",
            "channel_name": l.get("channel_name") or "BBC Learning English",
            "level": l.get("level") or "B1",
            "accent": l.get("accent") or "US",
            "youtube_id": yt_id,
            "thumbnail_url": l.get("thumbnail_url") or (f"https://img.youtube.com/vi/{yt_id}/mqdefault.jpg" if yt_id else None),
            "duration_seconds": l.get("duration_seconds") or 180,
            "duration_formatted": l.get("duration_formatted") or "3:00",
            "sentence_count": l.get("sentence_count") or len(l.get("sentences") or []) or len(l.get("questions") or [])
        })

    return {
        "total": total_matched,
        "page": page,
        "limit": limit,
        "category_counts": cat_counts,
        "accent_counts": accent_counts,
        "lessons": summaries
    }

@router.get("/shadowing-lessons/{lesson_id}")
def get_shadowing_lesson_detail(lesson_id: str):
    raw_data = get_shadowing_data()
    all_lessons = raw_data.get("lessons", [])
    lesson_id = resolve_public_id(lesson_id, (str(lesson["id"]) for lesson in all_lessons if lesson.get("id")))
    found = next((l for l in all_lessons if l.get("id") == lesson_id or l.get("slug") == lesson_id or l.get("raw_id") == lesson_id), None)
    if not found:
        raise HTTPException(status_code=404, detail="Không tìm thấy bài học Shadowing")
    return public_media_payload(found)

@router.post("/shadowing-evaluate")
def evaluate_shadowing(payload: Dict[str, Any]):
    target_text = str(payload.get("target_text") or "").strip()
    user_speech = str(payload.get("user_speech") or "").strip()
    if len(target_text) > 2000 or len(user_speech) > 2000:
        raise HTTPException(status_code=400, detail="Văn bản vượt quá giới hạn 2000 ký tự.")

    def clean_tokens(text):
        clean = re.sub(r"[^\w\s']", " ", text or "").lower()
        return [t.strip() for t in clean.split() if t.strip()]

    target_tokens = clean_tokens(target_text)
    user_tokens = clean_tokens(user_speech)

    if not target_tokens:
        return {
            "accuracy": 0,
            "status": "retry",
            "feedback_vi": "Vui lòng chọn câu để luyện nói.",
            "words": []
        }

    if not user_tokens:
        return {
            "accuracy": 0,
            "status": "retry",
            "feedback_vi": "Chưa nhận diện được giọng nói. Bạn hãy bấm Micro và nói to, rõ ràng hơn nhé!",
            "words": [{"word": w, "status": "missing"} for w in target_tokens]
        }

    matcher = difflib.SequenceMatcher(None, target_tokens, user_tokens)
    words_result = []
    earned_score = 0.0

    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        if tag == "equal":
            for idx in range(i1, i2):
                words_result.append({
                    "word": target_tokens[idx],
                    "status": "correct",
                    "spoken": target_tokens[idx]
                })
                earned_score += 1.0
        elif tag == "replace":
            for idx in range(i1, i2):
                spoken = user_tokens[j1 + (idx - i1)] if (j1 + (idx - i1)) < j2 else ""
                sim = difflib.SequenceMatcher(None, target_tokens[idx], spoken).ratio() if spoken else 0.0
                
                # Check for common contractions & endings (e.g. arrive vs arrived, you vs you're, hotel vs hotels)
                t_word = target_tokens[idx]
                is_close_ending = (
                    (t_word.endswith("ed") and t_word[:-2] == spoken) or
                    (spoken.endswith("ed") and spoken[:-2] == t_word) or
                    (t_word.endswith("s") and t_word[:-1] == spoken) or
                    (spoken.endswith("s") and spoken[:-1] == t_word) or
                    (t_word.endswith("ing") and t_word[:-3] == spoken)
                )

                if sim >= 0.70 or is_close_ending:
                    words_result.append({
                        "word": target_tokens[idx],
                        "spoken": spoken,
                        "status": "correct"
                    })
                    earned_score += 0.95
                elif sim >= 0.45:
                    words_result.append({
                        "word": target_tokens[idx],
                        "spoken": spoken,
                        "status": "partial"
                    })
                    earned_score += 0.65
                else:
                    words_result.append({
                        "word": target_tokens[idx],
                        "spoken": spoken,
                        "status": "incorrect"
                    })
            if (j2 - j1) > (i2 - i1):
                for extra_idx in range(j1 + (i2 - i1), j2):
                    words_result.append({
                        "word": user_tokens[extra_idx],
                        "status": "extra"
                    })
        elif tag == "delete":
            for idx in range(i1, i2):
                words_result.append({
                    "word": target_tokens[idx],
                    "status": "missing"
                })
        elif tag == "insert":
            for idx in range(j1, j2):
                words_result.append({
                    "word": user_tokens[idx],
                    "status": "extra"
                })

    accuracy = min(100, round((earned_score / max(1, len(target_tokens))) * 100))

    if accuracy >= 85:
        feedback = "Xuất sắc! Phát âm và nhịp điệu rất chuẩn xác, tự nhiên như người bản xứ."
        status = "excellent"
    elif accuracy >= 70:
        feedback = "Khá tốt! Bạn đã phát âm đúng hầu hết các từ chính, giữ vững phong độ nhé!"
        status = "good"
    elif accuracy >= 40:
        feedback = "Tốt hơn rồi! Hãy nghe lại câu mẫu và nhại theo ngữ điệu từng cụm ngắn 2-3 từ nhé."
        status = "needs_work"
    else:
        feedback = "Chưa nhận diện rõ âm thanh. Vui lòng nói to, rõ ràng và gần micro hơn."
        status = "retry"

    return {
        "accuracy": accuracy,
        "status": status,
        "feedback_vi": feedback,
        "words": words_result,
        "target_tokens_count": len(target_tokens),
        "user_tokens_count": len(user_tokens)
    }

@router.post("/shadowing-ai-audio", dependencies=[Depends(require_ai_quota)])
async def evaluate_shadowing_ai_audio(
    target_text: str = Form(...),
    user_speech: str = Form(""),
    audio: Optional[UploadFile] = File(None),
    user: models.User = Depends(get_current_user),
):
    if not is_user_vip_active(user) and getattr(user, "role", "user") != "admin":
        raise HTTPException(
            status_code=403,
            detail="Tính năng AI Nghe & Chấm phát âm chi tiết dành cho tài khoản VIP.",
        )
    max_audio_bytes = 6 * 1024 * 1024
    audio_bytes: Optional[bytes] = None
    audio_mime = "audio/webm"
    if audio is not None:
        audio_bytes, audio_mime = await read_audio_upload(audio, max_audio_bytes)
    from ai_enhancements import evaluate_shadowing_with_ai
    return await asyncio.to_thread(
        evaluate_shadowing_with_ai,
        target_text=target_text,
        user_speech=user_speech,
        audio_bytes=audio_bytes,
        audio_mime_type=audio_mime,
    )
