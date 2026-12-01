"""Validated AI review creation; never substitutes synthetic content on failure."""
import json
import logging
from contextlib import nullcontext
import os
import tempfile

logger = logging.getLogger(__name__)
from fastapi import HTTPException
import models
from gemini_pool import gemini_pool


def validate_review(item):
    required = [item.question_text, item.option_a, item.option_b, item.option_c, item.option_d, item.explanation]
    if any(not isinstance(value, str) or not value.strip() for value in required):
        raise HTTPException(400, "Câu hỏi cần đủ nội dung, bốn lựa chọn và giải thích.")
    if item.correct_answer not in ("A", "B", "C", "D"):
        raise HTTPException(400, "Đáp án phải thuộc A-D.")
    if len({value.strip().casefold() for value in required[1:5]}) != 4:
        raise HTTPException(400, "Lựa chọn không được trùng nhau.")


def generate_review(data, admin, db):
    count = getattr(data, "count", 1) or 1
    try:
        count = int(count)
    except (ValueError, TypeError):
        count = 1
    count = max(1, min(count, 10))

    if count == 1:
        instruction = "Create one original TOEIC text-only multiple-choice practice question. Return JSON only with question_text, option_a, option_b, option_c, option_d, correct_answer (A-D), explanation. No fabricated sources or media references."
    else:
        instruction = f"Create {count} distinct original TOEIC text-only multiple-choice practice questions. Return JSON array only (without markdown formatting or enclosing dict), each object containing: question_text, option_a, option_b, option_c, option_d, correct_answer (A-D), explanation. No fabricated sources or media references."

    response = gemini_pool.generate_content(
        system_instruction=instruction,
        user_prompt=json.dumps({"skill": data.skill, "topic": data.topic, "difficulty": data.difficulty, "count": count}, ensure_ascii=False),
        response_mime_type="application/json",
    )
    if not response.get("success"):
        err_msg = response.get("error") or "Unknown Gemini error"
        logger.warning("[AdminQuestionGen] Gemini generation failed: %s", err_msg)
        raise HTTPException(
            502,
            "Không tạo được câu hỏi AI: Dịch vụ AI tạm thời không khả dụng. Vui lòng kiểm tra API key hoặc thử lại sau.",
        )
    try:
        output = json.loads(response.get("text", ""))
        fields = ("question_text", "option_a", "option_b", "option_c", "option_d", "correct_answer", "explanation")

        raw_items = []
        if isinstance(output, list):
            raw_items = output
        elif isinstance(output, dict):
            if "questions" in output and isinstance(output["questions"], list):
                raw_items = output["questions"]
            elif "items" in output and isinstance(output["items"], list):
                raw_items = output["items"]
            else:
                raw_items = [output]
        else:
            raise ValueError()

        valid_items = []
        for raw in raw_items:
            if not isinstance(raw, dict) or any(not isinstance(raw.get(f), str) for f in fields):
                continue
            if any(len(raw[f]) > 255 for f in fields[1:5]):
                continue
            item = models.AIReviewQuestion(
                **{f: raw[f].strip() for f in fields},
                skill=data.skill,
                topic=data.topic,
                difficulty=data.difficulty,
                status="pending",
            )
            try:
                validate_review(item)
            except HTTPException:
                continue

            duplicate = db.query(models.AIReviewQuestion).filter(models.AIReviewQuestion.question_text == item.question_text).first()
            if duplicate:
                continue
            valid_items.append(item)

        if not valid_items:
            raise ValueError()
    except (ValueError, TypeError, HTTPException):
        raise HTTPException(502, "AI trả nội dung thiếu hoặc không hợp lệ; chưa lưu câu hỏi.")

    for item in valid_items:
        db.add(item)
    db.commit()

    from security import log_security_event
    formatted_questions = []
    for item in valid_items:
        db.refresh(item)
        log_security_event("AI_QUESTION_GENERATED", admin.id, {"question_id": item.id})
        formatted_questions.append({
            "id": item.id,
            "skill": item.skill,
            "topic": item.topic,
            "difficulty": item.difficulty,
            "question_text": item.question_text,
            "option_a": item.option_a,
            "option_b": item.option_b,
            "option_c": item.option_c,
            "option_d": item.option_d,
            "correct_answer": item.correct_answer,
            "explanation": item.explanation,
            "status": item.status,
        })

    return {
        "status": "success",
        "message": f"Đã tạo {len(formatted_questions)} câu hỏi và đưa vào hàng đợi kiểm duyệt.",
        "count": len(formatted_questions),
        "questions": formatted_questions,
        "question": formatted_questions[0] if formatted_questions else None,
    }


def _get_practice_lock_and_invalidator():
    lock = nullcontext()
    invalidators = []
    try:
        from routers import admin as _admin_mod
        if hasattr(_admin_mod, "_admin_cache_lock"):
            lock = _admin_mod._admin_cache_lock
        if hasattr(_admin_mod, "_invalidate_practice_file_cache"):
            invalidators.append(lambda: _admin_mod._invalidate_practice_file_cache(5))
    except Exception:
        pass
    try:
        from routers import practice as _practice_mod
        if hasattr(_practice_mod, "invalidate_part_cache"):
            invalidators.append(lambda: _practice_mod.invalidate_part_cache(5))
    except Exception:
        pass
    return lock, invalidators


def add_review_to_practice(item, practice_dir):
    """Publish an AI-generated text question into the TOEIC Reading Part 5 pool."""
    if str(item.skill).lower() not in ("reading", "grammar"):
        raise HTTPException(400, "Listening Part 2 needs verified question audio before it can enter listening practice.")
    validate_review(item)

    lock, invalidators = _get_practice_lock_and_invalidator()
    practice_file = practice_dir / "part5_practice.json"
    with lock:
        try:
            original = practice_file.read_bytes() if practice_file.exists() else b'{"data_by_level": {}}'
            part_data = json.loads(original.decode("utf-8"))
        except (OSError, UnicodeDecodeError, json.JSONDecodeError):
            raise HTTPException(500, "Could not read the Part 5 practice bank.")

        levels = part_data.setdefault("data_by_level", {})
        normalized_question = " ".join(item.question_text.casefold().split())
        all_rows = [row for rows in levels.values() if isinstance(rows, list) for row in rows]
        for row in all_rows:
            existing = " ".join(str(row.get("question_text") or "").casefold().split())
            if existing and existing == normalized_question:
                return {"question_id": str(row.get("id")), "level": row.get("level") or row.get("_level_key"), "already_added": True}

        level_number = {"500": 5, "650": 6, "800": 8}.get(str(item.difficulty), 5)
        level_key = f"Level {level_number}"
        question_id = f"ai_review_{item.id}"
        if any(str(row.get("id")) == question_id for row in all_rows):
            return {"question_id": question_id, "level": level_key, "already_added": True}

        level_rows = levels.setdefault(level_key, [])
        level_rows.append({
            "id": question_id,
            "test_id": "ai_practice_bank",
            "question_number": max((int(row.get("question_number") or 0) for row in level_rows), default=0) + 1,
            "level": level_key,
            "topic": item.topic,
            "question_type": item.topic,
            "section": "reading",
            "question_text": item.question_text,
            "options": {"A": item.option_a, "B": item.option_b, "C": item.option_c, "D": item.option_d},
            "correct_answer": item.correct_answer,
            "explanation": item.explanation,
            "vietnamese_translation": None,
            "source": "admin_ai_generated",
            "source_ai_review_id": item.id,
        })
        part_data.setdefault("by_level", {})[level_key] = len(level_rows)
        part_data["total_questions"] = sum(len(rows) for rows in levels.values() if isinstance(rows, list))

        practice_dir.mkdir(parents=True, exist_ok=True)
        temp_path = None
        try:
            with tempfile.NamedTemporaryFile("w", encoding="utf-8", dir=practice_dir, delete=False, suffix=".tmp") as temp_file:
                temp_path = temp_file.name
                json.dump(part_data, temp_file, ensure_ascii=False, indent=2)
                temp_file.flush()
                os.fsync(temp_file.fileno())
            os.replace(temp_path, practice_file)
        except OSError:
            if temp_path and os.path.exists(temp_path):
                os.unlink(temp_path)
            raise HTTPException(500, "Could not write the Part 5 practice bank.")
        for inv in invalidators:
            try:
                inv()
            except Exception:
                pass

    return {"question_id": question_id, "level": level_key, "already_added": False, "previous_file": original}


def restore_practice_file(practice_dir, content):
    lock, invalidators = _get_practice_lock_and_invalidator()
    practice_file = practice_dir / "part5_practice.json"
    temp_path = None
    with lock:
        try:
            with tempfile.NamedTemporaryFile("wb", dir=practice_dir, delete=False, suffix=".rollback") as temp_file:
                temp_path = temp_file.name
                temp_file.write(content)
                temp_file.flush()
                os.fsync(temp_file.fileno())
            os.replace(temp_path, practice_file)
        except OSError:
            if temp_path and os.path.exists(temp_path):
                os.unlink(temp_path)
            raise
        for inv in invalidators:
            try:
                inv()
            except Exception:
                pass
