# -*- coding: utf-8 -*-
import base64
import json
import logging
import math
import re
from collections import Counter
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

import models
from ai_cache import get_cached_ai_json, parse_ai_json_response, set_cached_ai_json
from ai_security import sanitize_user_input, validate_ai_output, wrap_prompt_safely
from gemini_pool import gemini_pool
from timezone_utils import utc_now

logger = logging.getLogger(__name__)


def _safe_int(val: Any, default: int = 0) -> int:
    if val is None or isinstance(val, bool):
        return default
    if isinstance(val, float) and not math.isfinite(val):
        return default
    try:
        return int(val)
    except (ValueError, TypeError, OverflowError):
        return default


def _clean_text(val: Any, max_len: int = 1200) -> str:
    txt = str(val or "").strip()
    if len(txt) > max_len:
        txt = txt[:max_len]
    return validate_ai_output(txt)


def _clean_list(items: Any, limit: int = 5, max_len: int = 300) -> List[str]:
    if not isinstance(items, list):
        return []
    out = []
    for x in items[:limit]:
        s = _clean_text(x, max_len=max_len)
        if s:
            out.append(s)
    return out


def _fallback_reason(ai_res: Optional[Dict[str, Any]], default_msg: str = "AI Pool chưa khả dụng.") -> str:
    err = (ai_res or {}).get("error") or default_msg
    return _clean_text(err, max_len=240) or default_msg


# ---------------------------------------------------------------------------
# 1. Mock Test Post-Exam AI Review & Remedial Practice Bank Selection
# ---------------------------------------------------------------------------
def _select_remedial_questions(weak_parts: List[int], limit: int = 15) -> List[Dict[str, Any]]:
    from routers.practice import get_cached_part_practice

    selected: List[Dict[str, Any]] = []
    seen_ids = set()
    parts_order = [p for p in weak_parts if 1 <= p <= 7] or [5, 2, 7]
    per_part = max(3, (limit + len(parts_order) - 1) // len(parts_order))

    for part_no in parts_order:
        try:
            pdata = get_cached_part_practice(part_no) or {}
            levels = pdata.get("data_by_level") or {}
            part_rows: List[Dict[str, Any]] = []
            for lvl_rows in levels.values():
                if isinstance(lvl_rows, list):
                    part_rows.extend(lvl_rows)

            count_for_part = 0
            for row in part_rows:
                if count_for_part >= per_part or len(selected) >= limit:
                    break
                qid = str(row.get("id") or "")
                if not qid or qid in seen_ids:
                    continue
                opts = row.get("options") or {}
                if not isinstance(opts, dict) or len(opts) < 3:
                    continue
                seen_ids.add(qid)
                selected.append({
                    "id": qid,
                    "part": part_no,
                    "section": "listening" if part_no <= 4 else "reading",
                    "question_number": len(selected) + 1,
                    "question_type": row.get("question_type") or row.get("topic") or f"Part {part_no}",
                    "question_text": row.get("question_text") or "",
                    "passage_text": row.get("passage_text") or "",
                    "options": opts,
                    "correct_answer": row.get("correct_answer") or "A",
                    "explanation": row.get("explanation") or "",
                    "transcript": row.get("transcript") or "",
                    "audio_url": row.get("audio_url") or row.get("local_audio"),
                    "image_url": row.get("image_url") or row.get("local_image"),
                    "vietnamese_translation": row.get("vietnamese_translation") or "",
                    "evidence": row.get("evidence") or "",
                    "evidence_vi": row.get("evidence_vi") or "",
                })
                count_for_part += 1
        except Exception as exc:
            logger.warning("Failed extracting remedial questions for Part %s: %s", part_no, exc)

    return selected[:limit]


def generate_mock_test_ai_review(
    db: Session,
    attempt: models.TestAttempt,
    force_refresh: bool = False,
) -> Dict[str, Any]:
    cache_id = f"attempt_{attempt.id}"
    if not force_refresh:
        cached = get_cached_ai_json(db, "mock_review", cache_id)
        if cached and cached.get("ai_used") is True:
            return cached

    try:
        review_items = json.loads(attempt.review_json or "[]")
    except (ValueError, TypeError):
        review_items = []
    if not isinstance(review_items, list):
        review_items = []

    part_stats: Dict[int, Dict[str, int]] = {p: {"correct": 0, "total": 0, "unanswered": 0} for p in range(1, 8)}
    wrong_types: Counter = Counter()

    for item in review_items:
        if not isinstance(item, dict):
            continue
        p = _safe_int(item.get("part"), 5) or 5
        if p not in part_stats:
            p = 5
        part_stats[p]["total"] += 1
        choice = str(item.get("user_choice") or "").strip()
        if not choice:
            part_stats[p]["unanswered"] += 1
        if item.get("is_correct"):
            part_stats[p]["correct"] += 1
        else:
            q_type = str(item.get("question_type") or f"Part {p}").strip()
            wrong_types[f"Part {p}: {q_type}"] += 1

    active_parts = []
    for p, st in part_stats.items():
        if st["total"] > 0:
            acc = round((st["correct"] / st["total"]) * 100, 1)
            active_parts.append({
                "part": p,
                "correct": st["correct"],
                "total": st["total"],
                "accuracy": acc,
                "unanswered": st["unanswered"],
            })

    sorted_weak = sorted(active_parts, key=lambda x: (x["accuracy"], -x["total"]))
    weak_parts = [x["part"] for x in sorted_weak[:3]] or [5, 2, 7]

    tail_items = review_items[-20:] if len(review_items) >= 20 else review_items
    tail_unanswered = sum(1 for x in tail_items if isinstance(x, dict) and not str(x.get("user_choice") or "").strip())
    tail_wrong = sum(1 for x in tail_items if isinstance(x, dict) and not x.get("is_correct"))
    rushing_detected = bool(len(review_items) >= 40 and (tail_unanswered >= 5 or tail_wrong >= 14))

    facts_payload = {
        "test_title": attempt.test_title or attempt.test_id,
        "mode": attempt.mode,
        "total_score": attempt.total_score,
        "listening_score": attempt.listening_score,
        "reading_score": attempt.reading_score,
        "accuracy": attempt.accuracy,
        "time_spent_minutes": round((attempt.time_spent_seconds or 0) / 60, 1),
        "part_breakdown": active_parts,
        "top_weak_parts": sorted_weak[:3],
        "top_wrong_categories": [{"label": k, "wrong_count": v} for k, v in wrong_types.most_common(5)],
        "tail_20_unanswered": tail_unanswered,
        "rushing_or_time_shortage_detected": rushing_detected,
    }

    sys_inst = (
        "Bạn là chuyên gia phân tích điểm TOEIC chuẩn ETS. Chỉ dựa vào số liệu thật được cung cấp, "
        "KHÔNG bịa thêm số liệu. Trả về đúng 1 JSON object hợp lệ (không markdown) với các trường: "
        'summary_vi (string), time_strategy_vi (string), top_weaknesses (array of {title, detail, action}), '
        'next_7_days_plan (array of 3 strings).'
    )
    user_prompt = f"Dữ liệu thật lần thi:\n{json.dumps(facts_payload, ensure_ascii=False)}"

    ai_res = gemini_pool.generate_content(
        system_instruction=sys_inst,
        user_prompt=user_prompt,
        max_tokens=1400,
        temperature=0.3,
        response_mime_type="application/json",
    )

    ai_used = False
    parsed = parse_ai_json_response(ai_res.get("text", "")) if ai_res.get("success") else None
    if parsed:
        ai_used = True
        summary_vi = _clean_text(parsed.get("summary_vi"), 800)
        time_strategy_vi = _clean_text(parsed.get("time_strategy_vi"), 600)
        raw_weak = parsed.get("top_weaknesses") if isinstance(parsed.get("top_weaknesses"), list) else []
        top_weaknesses = []
        for w in raw_weak[:3]:
            if isinstance(w, dict):
                top_weaknesses.append({
                    "title": _clean_text(w.get("title"), 160),
                    "detail": _clean_text(w.get("detail"), 320),
                    "action": _clean_text(w.get("action"), 240),
                })
        next_plan = _clean_list(parsed.get("next_7_days_plan"), limit=4, max_len=240)
    else:
        weak_desc = ", ".join([f"Part {x['part']} ({x['accuracy']}%)" for x in sorted_weak[:3]]) or "c\u00e1c Part tr\u1ecdng t\u00e2m"
        summary_vi = (
            f"Ch\u1ebf \u0111\u1ed9 th\u1ed1ng k\u00ea d\u1ef1 ph\u00f2ng (AI Pool ch\u01b0a kh\u1ea3 d\u1ee5ng): B\u1ea1n \u0111\u1ea1t {attempt.total_score} \u0111i\u1ec3m ({attempt.accuracy}% ch\u00ednh x\u00e1c). "
            f"Theo s\u1ed1 li\u1ec7u th\u1eadt c\u1ee7a b\u00e0i l\u00e0m, 3 ph\u1ea7n c\u00f3 t\u1ec9 l\u1ec7 \u0111\u00fang th\u1ea5p nh\u1ea5t l\u00e0 {weak_desc}."
        )
        time_strategy_vi = (
            f"S\u1ed1 li\u1ec7u ghi nh\u1eadn {tail_unanswered} c\u00e2u b\u1ecb b\u1ecf tr\u1ed1ng trong 20 c\u00e2u cu\u1ed1i. Vui l\u00f2ng ki\u1ec3m tra AI Pool trong Admin \u0111\u1ec3 nh\u1eadn ph\u00e2n t\u00edch chi\u1ebfn thu\u1eadt c\u00e1 nh\u00e2n h\u00f3a."
            if rushing_detected
            else "Ch\u01b0a c\u00f3 ph\u00e2n t\u00edch chi\u1ebfn thu\u1eadt AI do AI Pool ch\u01b0a kh\u1ea3 d\u1ee5ng; b\u1ea1n c\u00f3 th\u1ec3 ki\u1ec3m tra c\u1ea5u h\u00ecnh AI Pool v\u00e0 nh\u1ea5n Ph\u00e2n t\u00edch l\u1ea1i."
        )
        top_weaknesses = [
            {
                "title": f"Part {x['part']} \u2014 \u0110\u1ed9 ch\u00ednh x\u00e1c {x['accuracy']}%",
                "detail": f"\u0110\u00fang {x['correct']}/{x['total']} c\u00e2u (b\u1ecf tr\u1ed1ng {x['unanswered']} c\u00e2u).",
                "action": f"Luy\u1ec7n b\u00f9 Part {x['part']} t\u1eeb ng\u00e2n h\u00e0ng c\u00e2u h\u1ecfi b\u00ean d\u01b0\u1edbi.",
            }
            for x in sorted_weak[:3]
        ]
        next_plan = []

    remedial_questions = _select_remedial_questions(weak_parts, limit=15)

    result = {
        "attempt_id": attempt.id,
        "ai_used": ai_used,
        "provider": ai_res.get("provider", "") if ai_used else "server_stats",
        "model": ai_res.get("model", "") if ai_used else "deterministic_fallback",
        "summary_vi": summary_vi,
        "time_strategy_vi": time_strategy_vi,
        "rushing_detected": rushing_detected,
        "top_weaknesses": top_weaknesses,
        "next_7_days_plan": next_plan,
        "weak_parts": weak_parts,
        "remedial_questions": remedial_questions,
    }
    if not ai_used:
        result["fallback_reason"] = _fallback_reason(ai_res)
    if ai_used:
        set_cached_ai_json(db, "mock_review", cache_id, result, result["provider"], result["model"])
    return result


# ---------------------------------------------------------------------------
# 2. Dictation AI Mishearing Diagnosis
# ---------------------------------------------------------------------------
def diagnose_dictation_error(
    db: Session,
    challenge_id: str,
    target_text: str,
    user_text: str,
    part: int = 1,
) -> Dict[str, Any]:
    clean_user = sanitize_user_input(user_text, max_length=600)
    clean_target = str(target_text or "").strip()[:800]
    norm_user = " ".join(re.sub(r"[^\w\s']", " ", clean_user.lower()).split())
    cache_raw = f"{challenge_id}|{part}|{clean_target.lower()}|{norm_user}"

    cached = get_cached_ai_json(db, "dictation_diag", cache_raw)
    if cached and cached.get("ai_used") is True:
        return cached

    sys_inst = (
        "Bạn là giảng viên luyện nghe TOEIC chuyên sâu về ngữ âm tiếng Anh (linking, elision, weak form, homophones). "
        "Hãy giải thích bằng tiếng Việt ngắn gọn, súc tích vì sao học viên nghe nhầm từ câu chuẩn sang câu họ gõ. "
        "Trả về JSON hợp lệ gồm: reason_summary (string), phonetic_phenomena (array of strings, tối đa 3 ý), "
        "word_comparisons (array of {expected, heard, ipa_note}, tối đa 4 mục), quick_tip (string)."
    )
    user_payload = json.dumps({
        "part": part,
        "target_sentence": clean_target,
        "user_heard_text": clean_user,
    }, ensure_ascii=False)
    safe_prompt = wrap_prompt_safely(sys_inst, user_payload)

    ai_res = gemini_pool.generate_content(
        system_instruction=sys_inst,
        user_prompt=safe_prompt,
        max_tokens=900,
        temperature=0.3,
        response_mime_type="application/json",
    )

    parsed = parse_ai_json_response(ai_res.get("text", "")) if ai_res.get("success") else None
    if parsed:
        comps = []
        raw_comps = parsed.get("word_comparisons")
        for c in (raw_comps if isinstance(raw_comps, list) else [])[:4]:
            if isinstance(c, dict):
                comps.append({
                    "expected": _clean_text(c.get("expected"), 80),
                    "heard": _clean_text(c.get("heard"), 80),
                    "ipa_note": _clean_text(c.get("ipa_note"), 180),
                })
        result = {
            "ai_used": True,
            "provider": ai_res.get("provider", ""),
            "model": ai_res.get("model", ""),
            "reason_summary": _clean_text(parsed.get("reason_summary"), 500),
            "phonetic_phenomena": _clean_list(parsed.get("phonetic_phenomena"), limit=3, max_len=240),
            "word_comparisons": comps,
            "quick_tip": _clean_text(parsed.get("quick_tip"), 300),
        }
        set_cached_ai_json(db, "dictation_diag", cache_raw, result, result["provider"], result["model"])
        return result

    typed_preview = clean_user[:90] or "(tr\u1ed1ng)"
    return {
        "ai_used": False,
        "provider": "fallback",
        "model": "ai_unavailable",
        "fallback_reason": _fallback_reason(ai_res),
        "reason_summary": (
            f"Ch\u01b0a th\u1ec3 ch\u1ea9n \u0111o\u00e1n l\u1ed7i nghe b\u1eb1ng AI cho c\u00e2u \"{clean_target[:90]}\" "
            f"(b\u1ea1n g\u00f5: \"{typed_preview}\") v\u00ec AI Pool ch\u01b0a kh\u1ea3 d\u1ee5ng."
        ),
        "phonetic_phenomena": [],
        "word_comparisons": [],
        "quick_tip": "",
    }


# ---------------------------------------------------------------------------
# 3. Vocabulary AI Story (SRS Hard/Due Words) & Flashcard Nuance
# ---------------------------------------------------------------------------
def generate_vocab_srs_story(
    db: Session,
    words: List[Dict[str, str]],
) -> Dict[str, Any]:
    clean_words: List[Dict[str, str]] = []
    seen = set()
    for item in words[:8]:
        w = re.sub(r"[^a-zA-Z\s'-]", "", str(item.get("word") or "")).strip()
        if not w or w.lower() in seen:
            continue
        seen.add(w.lower())
        clean_words.append({
            "word": w[:60],
            "meaning": str(item.get("meaning") or "").strip()[:120],
        })
    if not clean_words:
        return {
            "ai_used": False,
            "title": "Chưa có từ vựng để tạo bài đọc",
            "story_en": "",
            "translation_vi": "",
            "quiz": [],
        }

    sorted_keys = sorted(w["word"].lower() for w in clean_words)
    cache_raw = "|".join(sorted_keys)
    cached = get_cached_ai_json(db, "vocab_story", cache_raw)
    if cached and cached.get("ai_used") is True:
        return cached

    sys_inst = (
        "Bạn là biên tập viên đề thi TOEIC Reading Part 6/7. Hãy viết 1 email công sở ngắn bằng tiếng Anh (~80-110 từ) "
        "sử dụng TẤT CẢ các từ vựng được cung cấp (in đậm bằng **word**). "
        "Trả về đúng 1 JSON object: title (string), story_en (string), translation_vi (string), "
        "quiz (array tối đa 2 object {question, options: [A,B,C,D], answer_index: 0-3, explanation_vi})."
    )
    ai_res = gemini_pool.generate_content(
        system_instruction=sys_inst,
        user_prompt=json.dumps({"target_words": clean_words}, ensure_ascii=False),
        max_tokens=1200,
        temperature=0.5,
        response_mime_type="application/json",
    )

    parsed = parse_ai_json_response(ai_res.get("text", "")) if ai_res.get("success") else None
    if parsed and parsed.get("story_en"):
        quiz_out = []
        raw_quiz = parsed.get("quiz")
        for q in (raw_quiz if isinstance(raw_quiz, list) else [])[:2]:
            if isinstance(q, dict) and isinstance(q.get("options"), list) and len(q["options"]) >= 2:
                quiz_out.append({
                    "question": _clean_text(q.get("question"), 260),
                    "options": [_clean_text(o, 160) for o in q["options"][:4]],
                    "answer_index": _safe_int(q.get("answer_index"), 0) % min(4, len(q["options"])),
                    "explanation_vi": _clean_text(q.get("explanation_vi"), 260),
                })
        result = {
            "ai_used": True,
            "provider": ai_res.get("provider", ""),
            "model": ai_res.get("model", ""),
            "title": _clean_text(parsed.get("title") or "Email công sở ôn từ vựng TOEIC", 160),
            "words_used": [w["word"] for w in clean_words],
            "story_en": _clean_text(parsed.get("story_en"), 1800),
            "translation_vi": _clean_text(parsed.get("translation_vi"), 1800),
            "quiz": quiz_out,
        }
        set_cached_ai_json(db, "vocab_story", cache_raw, result, result["provider"], result["model"])
        return result

    empty_meaning = "chưa có nghĩa"
    bullet_vi = "; ".join(f"{w['word']} ({w['meaning'] or empty_meaning})" for w in clean_words)
    word_tags = ", ".join(f"**{w['word']}**" for w in clean_words)
    return {
        "ai_used": False,
        "provider": "fallback",
        "model": "ai_unavailable",
        "fallback_reason": _fallback_reason(ai_res),
        "title": "Ch\u01b0a th\u1ec3 t\u1ea1o b\u00e0i \u0111\u1ecdc AI (AI Pool ch\u01b0a kh\u1ea3 d\u1ee5ng)",
        "words_used": [w["word"] for w in clean_words],
        "story_en": f"Ch\u01b0a th\u1ec3 t\u1ea1o \u0111o\u1ea1n v\u0103n ng\u1eef c\u1ea3nh AI do AI Pool ch\u01b0a kh\u1ea3 d\u1ee5ng. C\u00e1c t\u1eeb c\u1ea7n \u00f4n: {word_tags}.",
        "translation_vi": f"Danh s\u00e1ch t\u1eeb c\u1ea7n \u00f4n: {bullet_vi}.",
        "quiz": [],
    }


def explain_vocab_nuance(
    db: Session,
    word: str,
    meaning: str = "",
    context: str = "",
) -> Dict[str, Any]:
    clean_word = sanitize_user_input(word, max_length=80)
    cache_raw = clean_word.lower()
    cached = get_cached_ai_json(db, "vocab_nuance", cache_raw)
    if cached and cached.get("ai_used") is True:
        return cached

    sys_inst = (
        "Bạn là chuyên gia từ vựng TOEIC. Hãy giải thích sắc thái & các cặp từ dễ gây nhầm lẫn trong đề TOEIC Part 5/6. "
        "Trả về JSON hợp lệ: word (string), confused_with (array of {word, difference_vi}, tối đa 3), "
        "part5_trap_vi (string), toeic_example_en (string), toeic_example_vi (string)."
    )
    safe_prompt = wrap_prompt_safely(
        sys_inst,
        json.dumps({"word": clean_word, "meaning": meaning[:120], "context": context[:250]}, ensure_ascii=False),
    )
    ai_res = gemini_pool.generate_content(
        system_instruction=sys_inst,
        user_prompt=safe_prompt,
        max_tokens=800,
        temperature=0.3,
        response_mime_type="application/json",
    )

    parsed = parse_ai_json_response(ai_res.get("text", "")) if ai_res.get("success") else None
    if parsed:
        confused = []
        raw_confused = parsed.get("confused_with")
        for c in (raw_confused if isinstance(raw_confused, list) else [])[:3]:
            if isinstance(c, dict):
                confused.append({
                    "word": _clean_text(c.get("word"), 60),
                    "difference_vi": _clean_text(c.get("difference_vi"), 240),
                })
        result = {
            "ai_used": True,
            "provider": ai_res.get("provider", ""),
            "model": ai_res.get("model", ""),
            "word": clean_word,
            "confused_with": confused,
            "part5_trap_vi": _clean_text(parsed.get("part5_trap_vi"), 360),
            "toeic_example_en": _clean_text(parsed.get("toeic_example_en"), 300),
            "toeic_example_vi": _clean_text(parsed.get("toeic_example_vi"), 300),
        }
        set_cached_ai_json(db, "vocab_nuance", cache_raw, result, result["provider"], result["model"])
        return result

    return {
        "ai_used": False,
        "provider": "fallback",
        "model": "ai_unavailable",
        "fallback_reason": _fallback_reason(ai_res),
        "word": clean_word,
        "confused_with": [],
        "part5_trap_vi": f"Ch\u01b0a th\u1ec3 ph\u00e2n t\u00edch s\u1eafc th\u00e1i b\u1eb1ng AI cho t\u1eeb '{clean_word}' v\u00ec AI Pool ch\u01b0a kh\u1ea3 d\u1ee5ng.",
        "toeic_example_en": context or "",
        "toeic_example_vi": meaning or "",
    }


# ---------------------------------------------------------------------------
# 4. Video Lesson AI Summary & Mini Quiz
# ---------------------------------------------------------------------------
def generate_video_ai_summary(db: Session, video: Dict[str, Any]) -> Dict[str, Any]:
    video_id = str(video.get("id") or "")
    cached = get_cached_ai_json(db, "video_summary", video_id)
    if cached and cached.get("ai_used") is True:
        return cached

    meta = {
        "id": video_id,
        "title": video.get("title") or "",
        "part": video.get("part") or "",
        "category": video.get("category") or "",
        "description": (video.get("description") or "")[:600],
        "tags": video.get("tags") or [],
    }
    sys_inst = (
        "Bạn là trợ giảng TOEIC. Dựa vào thông tin bài giảng video dưới đây, hãy tóm tắt 3-5 công thức/bí quyết trọng tâm "
        "và tạo 3 câu mini-quiz trắc nghiệm chuẩn TOEIC để kiểm tra nhanh sau khi xem video. "
        "Trả về JSON hợp lệ: key_takeaways (array of 3-5 strings), "
        "mini_quiz (array of 3 objects {question, options: [A,B,C,D], answer_index: 0-3, explanation_vi})."
    )
    ai_res = gemini_pool.generate_content(
        system_instruction=sys_inst,
        user_prompt=json.dumps(meta, ensure_ascii=False),
        max_tokens=1300,
        temperature=0.35,
        response_mime_type="application/json",
    )

    parsed = parse_ai_json_response(ai_res.get("text", "")) if ai_res.get("success") else None
    if parsed and parsed.get("key_takeaways"):
        quiz_out = []
        raw_mini = parsed.get("mini_quiz")
        for q in (raw_mini if isinstance(raw_mini, list) else [])[:3]:
            if isinstance(q, dict) and isinstance(q.get("options"), list) and len(q["options"]) >= 2:
                quiz_out.append({
                    "question": _clean_text(q.get("question"), 260),
                    "options": [_clean_text(o, 160) for o in q["options"][:4]],
                    "answer_index": _safe_int(q.get("answer_index"), 0) % min(4, len(q["options"])),
                    "explanation_vi": _clean_text(q.get("explanation_vi"), 260),
                })
        result = {
            "video_id": video_id,
            "ai_used": True,
            "provider": ai_res.get("provider", ""),
            "model": ai_res.get("model", ""),
            "key_takeaways": _clean_list(parsed.get("key_takeaways"), limit=5, max_len=280),
            "mini_quiz": quiz_out,
        }
        set_cached_ai_json(db, "video_summary", video_id, result, result["provider"], result["model"])
        return result

    takeaways = [
        f"Ch\u01b0a th\u1ec3 t\u00f3m t\u1eaft AI cho video '{meta['title']}' ({meta.get('part') or 'TOEIC'}) v\u00ec AI Pool ch\u01b0a kh\u1ea3 d\u1ee5ng."
    ]
    if meta.get("description"):
        takeaways.append(f"M\u00f4 t\u1ea3 g\u1ed1c: {str(meta['description'])[:200]}")
    return {
        "video_id": video_id,
        "ai_used": False,
        "provider": "fallback",
        "model": "ai_unavailable",
        "fallback_reason": _fallback_reason(ai_res),
        "key_takeaways": takeaways,
        "mini_quiz": [],
    }


# ---------------------------------------------------------------------------
# 5. Learning Path AI Sprint / Foundation Coach Plan
# ---------------------------------------------------------------------------
def generate_learning_coach_plan(
    db: Session,
    user: models.User,
    path: models.LearningPath,
    nodes: List[models.LearningNode],
    force_refresh: bool = False,
) -> Dict[str, Any]:
    completed_count = sum(1 for n in nodes if n.status == "completed")
    today_key = utc_now().strftime("%Y-%m-%d")
    cache_raw = f"u{user.id}|{today_key}|{path.current_score}|{path.target_score}|{completed_count}"

    if not force_refresh:
        cached = get_cached_ai_json(db, "learning_coach", cache_raw, max_age_hours=24)
        if cached and cached.get("ai_used") is True:
            return cached

    survey = (
        db.query(models.OnboardingSurvey)
        .filter(models.OnboardingSurvey.user_id == user.id)
        .order_by(models.OnboardingSurvey.created_at.desc())
        .first()
    )
    exam_timeline = (getattr(user.profile, "exam_timeline", None) if user.profile else None) or (getattr(survey, "exam_timeline", None) if survey else None)
    daily_minutes = (getattr(user.profile, "daily_minutes", None) if user.profile else None) or 30
    memory_notes = (getattr(user.profile, "ai_memory_notes", "") if user.profile else "") or ""

    recent_q = (
        db.query(models.QuestionAttempt)
        .filter(models.QuestionAttempt.user_id == user.id)
        .order_by(models.QuestionAttempt.created_at.desc())
        .limit(120)
        .all()
    )
    part_acc: Dict[str, Dict[str, int]] = {}
    for qa in recent_q:
        p_key = f"Part {qa.part or 5}"
        bucket = part_acc.setdefault(p_key, {"correct": 0, "total": 0})
        bucket["total"] += 1
        if qa.is_correct:
            bucket["correct"] += 1

    part_summary = {
        k: f"{round(v['correct'] / max(1, v['total']) * 100)}% ({v['correct']}/{v['total']})"
        for k, v in part_acc.items()
    }
    pending_nodes = [
        {"order": n.order_index, "title": n.title, "skill": n.skill, "progress_pct": n.progress_pct}
        for n in nodes if n.status != "completed"
    ][:4]

    is_sprint = bool(exam_timeline and any(tok in str(exam_timeline).lower() for tok in ("2 tuần", "1 tháng", "gấp", "sprint", "month", "week")))
    facts = {
        "current_score": path.current_score,
        "target_score": path.target_score,
        "daily_goal_minutes": daily_minutes,
        "exam_timeline": exam_timeline or "Chưa đặt ngày thi",
        "mode_hint": "Nước rút" if is_sprint else "Xây nền bền vững",
        "part_accuracy": part_summary,
        "next_nodes": pending_nodes,
        "ai_memory_notes": memory_notes[:300],
    }

    sys_inst = (
        "Bạn là cố vấn lộ trình TOEIC cá nhân. Dựa vào số liệu thật của học viên, đề xuất chiến thuật học hôm nay. "
        "Trả về JSON hợp lệ: mode_label (string: 'Nước rút' hoặc 'Xây nền'), headline_vi (string), "
        "today_reason_vi (string), priority_steps (array of 3 strings)."
    )
    ai_res = gemini_pool.generate_content(
        system_instruction=sys_inst,
        user_prompt=json.dumps(facts, ensure_ascii=False),
        max_tokens=800,
        temperature=0.35,
        response_mime_type="application/json",
    )

    parsed = parse_ai_json_response(ai_res.get("text", "")) if ai_res.get("success") else None
    if parsed:
        result = {
            "ai_used": True,
            "provider": ai_res.get("provider", ""),
            "model": ai_res.get("model", ""),
            "mode_label": _clean_text(parsed.get("mode_label") or facts["mode_hint"], 60),
            "headline_vi": _clean_text(parsed.get("headline_vi"), 200),
            "today_reason_vi": _clean_text(parsed.get("today_reason_vi"), 420),
            "priority_steps": _clean_list(parsed.get("priority_steps"), limit=3, max_len=240),
        }
        set_cached_ai_json(db, "learning_coach", cache_raw, result, result["provider"], result["model"])
        return result

    first_node = pending_nodes[0]["title"] if pending_nodes else "Luyện tập tổng hợp"
    return {
        "ai_used": False,
        "provider": "fallback",
        "model": "ai_unavailable",
        "fallback_reason": _fallback_reason(ai_res),
        "mode_label": facts["mode_hint"],
        "headline_vi": f"Ch\u01b0a th\u1ec3 l\u1eadp chi\u1ebfn thu\u1eadt AI (M\u1ee5c ti\u00eau {path.target_score} \u0111i\u1ec3m)",
        "today_reason_vi": (
            f"AI Pool ch\u01b0a kh\u1ea3 d\u1ee5ng n\u00ean h\u1ec7 th\u1ed1ng ch\u01b0a ph\u00e2n t\u00edch d\u1eef li\u1ec7u c\u00e1 nh\u00e2n cho ch\u1eb7ng '{first_node}'. "
            "Vui l\u00f2ng ki\u1ec3m tra c\u1ea5u h\u00ecnh AI Pool trong Admin r\u1ed3i b\u1ea5m t\u1ea1o l\u1ea1i."
        ),
        "priority_steps": [],
    }


# ---------------------------------------------------------------------------
# 6. Speaking Shadowing Audio Multimodal Analysis (Gemini + Text Fallback)
# ---------------------------------------------------------------------------
def evaluate_shadowing_with_ai(
    target_text: str,
    user_speech: str = "",
    audio_bytes: Optional[bytes] = None,
    audio_mime_type: str = "audio/webm",
) -> Dict[str, Any]:
    clean_target = sanitize_user_input(target_text, max_length=1000, check_injection=False)
    clean_speech = sanitize_user_input(user_speech, max_length=1000) if (user_speech or "").strip() else ""

    primary = getattr(gemini_pool, "primary_provider", "gemini")
    has_gemini_keys = bool(gemini_pool.trackers_by_provider.get("gemini"))
    use_audio_multimodal = bool(audio_bytes and len(audio_bytes) > 256 and primary == "gemini" and has_gemini_keys)

    sys_inst = (
        "Bạn là giám khảo phát âm tiếng Anh TOEIC Speaking. Đánh giá câu nói của học viên so với câu mẫu. "
        "Tập trung chỉ rõ âm cuối (/s/, /ed/, /t/), trọng âm từ, nối âm và ngữ điệu. "
        "Trả về JSON hợp lệ: score (int 0-100), ending_sounds_note (string), stress_intonation_note (string), "
        "words_to_fix (array of {word, issue_vi, ipa}, tối đa 5), coach_tip_vi (string)."
    )

    ai_res: Dict[str, Any] = {"success": False}
    analysis_mode = "transcript_ipa"

    if use_audio_multimodal:
        b64 = base64.b64encode(audio_bytes).decode("ascii")
        prompt = (
            f"Câu mẫu cần đọc: {clean_target}\n"
            f"Transcript phụ (nếu có): {clean_speech or '(Chưa có transcript, hãy nghe trực tiếp file audio đính kèm)'}"
        )
        ai_res = gemini_pool.generate_content(
            system_instruction=sys_inst,
            user_prompt=prompt,
            max_tokens=900,
            temperature=0.25,
            response_mime_type="application/json",
            inline_parts=[{"inline_data": {"mime_type": audio_mime_type or "audio/webm", "data": b64}}],
        )
        if ai_res.get("success"):
            analysis_mode = "audio_multimodal"

    if not ai_res.get("success"):
        prompt = wrap_prompt_safely(
            sys_inst,
            json.dumps({
                "target_sentence": clean_target,
                "recognized_speech": clean_speech or "(Chưa nhận diện được text từ micro)",
                "note": "Phân tích qua transcript/IPA do provider hiện tại không dùng audio trực tiếp.",
            }, ensure_ascii=False),
        )
        ai_res = gemini_pool.generate_content(
            system_instruction=sys_inst,
            user_prompt=prompt,
            max_tokens=900,
            temperature=0.25,
            response_mime_type="application/json",
        )
        analysis_mode = "transcript_ipa"

    parsed = parse_ai_json_response(ai_res.get("text", "")) if ai_res.get("success") else None
    if parsed:
        raw_fixes = []
        raw_words_to_fix = parsed.get("words_to_fix")
        for w in (raw_words_to_fix if isinstance(raw_words_to_fix, list) else [])[:5]:
            if isinstance(w, dict):
                raw_fixes.append({
                    "word": _clean_text(w.get("word"), 60),
                    "issue_vi": _clean_text(w.get("issue_vi"), 200),
                    "ipa": _clean_text(w.get("ipa"), 80),
                })
        raw_score = parsed.get("score")
        score_val = max(0, min(100, _safe_int(raw_score, 70) if raw_score is not None else 70))

        return {
            "ai_used": True,
            "analysis_mode": analysis_mode,
            "provider": ai_res.get("provider", ""),
            "model": ai_res.get("model", ""),
            "score": score_val,
            "ending_sounds_note": _clean_text(parsed.get("ending_sounds_note"), 320),
            "stress_intonation_note": _clean_text(parsed.get("stress_intonation_note"), 320),
            "words_to_fix": raw_fixes,
            "coach_tip_vi": _clean_text(parsed.get("coach_tip_vi"), 320),
        }

    return {
        "ai_used": False,
        "analysis_mode": "fallback",
        "provider": "fallback",
        "model": "ai_unavailable",
        "fallback_reason": _fallback_reason(ai_res),
        "score": 0,
        "ending_sounds_note": "Ch\u01b0a th\u1ec3 ph\u00e2n t\u00edch \u00e2m cu\u1ed1i v\u00ec AI Pool ch\u01b0a kh\u1ea3 d\u1ee5ng.",
        "stress_intonation_note": "Ch\u01b0a th\u1ec3 ph\u00e2n t\u00edch tr\u1ecdng \u00e2m & ng\u1eef \u0111i\u1ec7u v\u00ec AI Pool ch\u01b0a kh\u1ea3 d\u1ee5ng.",
        "words_to_fix": [],
        "coach_tip_vi": "",
    }


# ---------------------------------------------------------------------------
# 7. Community Post AI Explanation Suggestion
# ---------------------------------------------------------------------------
def generate_community_ai_suggestion(
    db: Session,
    post: models.CommunityPost,
) -> Dict[str, Any]:
    cache_raw = f"post_{post.id}|{(post.content or '')[:200]}"
    cached = get_cached_ai_json(db, "community_suggest", cache_raw)
    if cached and cached.get("ai_used") is True:
        return cached

    q_ctx = ""
    if getattr(post, "question", None):
        try:
            q_obj = post.question if isinstance(post.question, dict) else json.loads(post.question)
            q_ctx = json.dumps(q_obj, ensure_ascii=False)[:800]
        except Exception:
            q_ctx = ""

    clean_post_title = sanitize_user_input(post.title or "Câu hỏi TOEIC", max_length=200)
    clean_post_body = sanitize_user_input(post.content or clean_post_title, max_length=1500)

    sys_inst = (
        "Bạn là trợ giảng cộng đồng TOEIC. Hãy đưa ra gợi ý giải thích ngắn gọn, thân thiện, chuẩn kiến thức TOEIC "
        "bằng tiếng Việt cho bài hỏi đáp dưới đây. Trả về JSON hợp lệ: suggestion_vi (string, tối đa 900 ký tự), "
        "key_rule_vi (string)."
    )
    user_payload = json.dumps({
        "title": clean_post_title,
        "content": clean_post_body,
        "attached_question": q_ctx,
    }, ensure_ascii=False)
    safe_prompt = wrap_prompt_safely(sys_inst, user_payload)

    ai_res = gemini_pool.generate_content(
        system_instruction=sys_inst,
        user_prompt=safe_prompt,
        max_tokens=800,
        temperature=0.35,
        response_mime_type="application/json",
    )
    parsed = parse_ai_json_response(ai_res.get("text", "")) if ai_res.get("success") else None
    if parsed and parsed.get("suggestion_vi"):
        result = {
            "post_id": post.id,
            "ai_used": True,
            "label": "Gợi ý từ AI (tham khảo)",
            "provider": ai_res.get("provider", ""),
            "model": ai_res.get("model", ""),
            "suggestion_vi": _clean_text(parsed.get("suggestion_vi"), 1000),
            "key_rule_vi": _clean_text(parsed.get("key_rule_vi"), 260),
        }
        set_cached_ai_json(db, "community_suggest", cache_raw, result, result["provider"], result["model"])
        return result

    return {
        "post_id": post.id,
        "ai_used": False,
        "label": "Ch\u1ebf \u0111\u1ed9 d\u1ef1 ph\u00f2ng (AI Pool ch\u01b0a kh\u1ea3 d\u1ee5ng)",
        "provider": "fallback",
        "model": "ai_unavailable",
        "fallback_reason": _fallback_reason(ai_res),
        "suggestion_vi": (
            f"Ch\u01b0a th\u1ec3 t\u1ea1o g\u1ee3i \u00fd AI cho b\u00e0i vi\u1ebft \"{clean_post_title}\" v\u00ec AI Pool ch\u01b0a kh\u1ea3 d\u1ee5ng. "
            "Vui l\u00f2ng ki\u1ec3m tra API key trong Admin -> C\u1ea5u h\u00ecnh AI r\u1ed3i th\u1eed l\u1ea1i."
        ),
        "key_rule_vi": "",
    }


# ---------------------------------------------------------------------------
# 8. Admin AI Feedback Triage & Question Batch Quality Audit
# ---------------------------------------------------------------------------
def triage_admin_feedbacks(feedbacks: List[models.Feedback]) -> Dict[str, Any]:
    if not feedbacks:
        return {
            "ai_used": False,
            "summary_vi": "Hiện chưa có góp ý nào chưa xử lý để tổng hợp.",
            "clusters": [],
        }

    items_payload = [
        {
            "id": f.id,
            "category": f.category,
            "rating": f.rating,
            "title": (f.title or "")[:120],
            "content": (f.content or "")[:280],
            "status": f.status,
        }
        for f in feedbacks[:30]
    ]

    sys_inst = (
        "Bạn là trợ lý vận hành sản phẩm EdTech. Hãy gom nhóm các phản hồi người dùng chưa xử lý theo chủ đề lỗi/góp ý lặp lại, "
        "xếp thứ tự ưu tiên (high/medium/low) và gợi ý mẫu câu trả lời ngắn gọn cho Admin. "
        "Trả về JSON hợp lệ: summary_vi (string), clusters (array tối đa 5 object "
        "{topic, priority, count_estimate, feedback_ids: array[int], action_vi, suggested_reply_vi})."
    )
    ai_res = gemini_pool.generate_content(
        system_instruction=sys_inst,
        user_prompt=json.dumps(items_payload, ensure_ascii=False),
        max_tokens=1500,
        temperature=0.25,
        response_mime_type="application/json",
    )

    parsed = parse_ai_json_response(ai_res.get("text", "")) if ai_res.get("success") else None
    if parsed and isinstance(parsed.get("clusters"), list):
        clusters = []
        for c in parsed["clusters"][:5]:
            if isinstance(c, dict):
                prio = str(c.get("priority") or "medium").lower()
                if prio not in ("high", "medium", "low"):
                    prio = "medium"
                raw_fids = c.get("feedback_ids")
                clean_fids = []
                if isinstance(raw_fids, list):
                    for x in raw_fids:
                        if isinstance(x, bool):
                            continue
                        if isinstance(x, (int, float)) and (not isinstance(x, float) or math.isfinite(x)):
                            clean_fids.append(int(x))
                        if len(clean_fids) >= 15:
                            break
                est = _safe_int(c.get("count_estimate"), 0)
                if est <= 0:
                    est = len(clean_fids) or 1
                clusters.append({
                    "topic": _clean_text(c.get("topic"), 160),
                    "priority": prio,
                    "count_estimate": est,
                    "feedback_ids": clean_fids,
                    "action_vi": _clean_text(c.get("action_vi"), 260),
                    "suggested_reply_vi": _clean_text(c.get("suggested_reply_vi"), 320),
                })
        return {
            "ai_used": True,
            "provider": ai_res.get("provider", ""),
            "model": ai_res.get("model", ""),
            "total_analyzed": len(items_payload),
            "summary_vi": _clean_text(parsed.get("summary_vi"), 500),
            "clusters": clusters,
        }

    by_cat: Dict[str, List[models.Feedback]] = {}
    for f in feedbacks[:30]:
        by_cat.setdefault(f.category or "other", []).append(f)

    clusters = []
    for cat, rows in sorted(by_cat.items(), key=lambda kv: -len(kv[1])):
        prio = "high" if cat == "bug" or any((r.rating or 5) <= 2 for r in rows) else "medium"
        clusters.append({
            "topic": f"Nhóm phản hồi: {cat}",
            "priority": prio,
            "count_estimate": len(rows),
            "feedback_ids": [r.id for r in rows[:10]],
            "action_vi": f"Kiểm tra {len(rows)} phản hồi thuộc danh mục '{cat}'.",
            "suggested_reply_vi": "",
        })

    return {
        "ai_used": False,
        "provider": "fallback",
        "model": "rule_based",
        "fallback_reason": _fallback_reason(ai_res),
        "total_analyzed": len(items_payload),
        "summary_vi": f"Đã gom nhóm {len(items_payload)} phản hồi chưa xử lý theo danh mục và mức độ đánh giá.",
        "clusters": clusters,
    }


def audit_ai_review_batch(questions: List[models.AIReviewQuestion]) -> Dict[str, Any]:
    if not questions:
        return {
            "ai_used": False,
            "summary_vi": "Không có câu hỏi nào cần kiểm tra.",
            "results": [],
        }

    batch = [
        {
            "id": q.id,
            "skill": q.skill,
            "topic": q.topic,
            "difficulty": q.difficulty,
            "question_text": (q.question_text or "")[:360],
            "options": {"A": q.option_a, "B": q.option_b, "C": q.option_c, "D": q.option_d},
            "correct_answer": q.correct_answer,
            "explanation": (q.explanation or "")[:240],
        }
        for q in questions[:12]
    ]

    sys_inst = (
        "Bạn là trưởng nhóm biên soạn đề thi TOEIC ETS. Kiểm tra chất lượng lô câu hỏi dưới đây: "
        "phát hiện thiếu ngữ cảnh, đáp án trùng/vô lý, lỗi chính tả, và gợi ý đúng ETS type + Level (500/650/800). "
        "Trả về JSON hợp lệ: summary_vi (string), results (array of {id, verdict: 'pass'|'warning'|'reject', "
        "issues: array[string], suggested_ets_type: string, suggested_difficulty: string})."
    )
    ai_res = gemini_pool.generate_content(
        system_instruction=sys_inst,
        user_prompt=json.dumps(batch, ensure_ascii=False),
        max_tokens=1600,
        temperature=0.2,
        response_mime_type="application/json",
    )

    parsed = parse_ai_json_response(ai_res.get("text", "")) if ai_res.get("success") else None
    if parsed and isinstance(parsed.get("results"), list):
        clean_results = []
        for r in parsed["results"][:12]:
            if isinstance(r, dict):
                verdict = str(r.get("verdict") or "pass").lower()
                if verdict not in ("pass", "warning", "reject"):
                    verdict = "warning"
                clean_results.append({
                    "id": _safe_int(r.get("id"), 0),
                    "verdict": verdict,
                    "issues": _clean_list(r.get("issues"), limit=4, max_len=200),
                    "suggested_ets_type": _clean_text(r.get("suggested_ets_type"), 100),
                    "suggested_difficulty": _clean_text(r.get("suggested_difficulty"), 40),
                })
        return {
            "ai_used": True,
            "provider": ai_res.get("provider", ""),
            "model": ai_res.get("model", ""),
            "summary_vi": _clean_text(parsed.get("summary_vi"), 400),
            "results": clean_results,
        }

    fallback_results = []
    for q in questions[:12]:
        issues = []
        opts = [q.option_a or "", q.option_b or "", q.option_c or "", q.option_d or ""]
        if len((q.question_text or "").strip()) < 15:
            issues.append("Nội dung câu hỏi quá ngắn hoặc thiếu ngữ cảnh.")
        if any(not o.strip() for o in opts):
            issues.append("Thiếu ít nhất 1 lựa chọn A-D.")
        elif len({o.strip().casefold() for o in opts}) != 4:
            issues.append("Có lựa chọn A-D bị trùng lặp.")
        if q.correct_answer not in ("A", "B", "C", "D"):
            issues.append("Đáp án đúng không hợp lệ (phải là A-D).")
        if not (q.explanation or "").strip():
            issues.append("Chưa có giải thích đáp án.")
        verdict = "reject" if len(issues) >= 2 else ("warning" if issues else "pass")
        fallback_results.append({
            "id": q.id,
            "verdict": verdict,
            "issues": issues,
            "suggested_ets_type": q.topic or "Part 5",
            "suggested_difficulty": str(q.difficulty or "500"),
        })

    return {
        "ai_used": False,
        "provider": "fallback",
        "model": "rule_based",
        "fallback_reason": _fallback_reason(ai_res),
        "summary_vi": f"Đã rà soát nhanh {len(fallback_results)} câu hỏi theo bộ quy tắc chuẩn ETS.",
        "results": fallback_results,
    }
