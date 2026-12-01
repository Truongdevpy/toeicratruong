# -*- coding: utf-8 -*-
import json
import logging
import math
import re
from typing import Dict, Any, List, Optional
from gemini_pool import gemini_pool
from ai_cache import parse_ai_json_response

logger = logging.getLogger(__name__)

DEEPTUTOR_GRADER_SYSTEM_PROMPT = """Bạn là Chuyên gia Khảo thí và Giám khảo Đề thi TOEIC AI hàng đầu chuẩn ETS (Viện Khảo thí Giáo dục Hoa Kỳ).
Nhiệm vụ:
1. Chấm điểm, đánh giá mức độ thuần thục bài thi TOEIC Listening/Reading.
2. Dự đoán Band điểm TOEIC tương đương (thang điểm 10-990).
3. Phân tích chi tiết BẪY ĐỀ THI (Distractor/Trap Analysis) của ETS mà học viên đã mắc phải.
4. Cung cấp 'Mẹo 5 giây DeepTutor' (Socratic Rule) để học viên nhận diện và loại trừ bẫy tức thì ở các đề thi tiếp theo.
5. Chỉ ra từ vựng trọng tâm (High-Frequency Vocabulary) và ngữ pháp cốt lõi cần củng cố ngay.

YÊU CẦU ĐỊNH DẠNG:
Trả về DUY NHẤT một chuỗi JSON hợp lệ (không kèm markdown ngoài JSON, không kèm lời chào hỏi) theo đúng cấu trúc sau:
{
  "band_score_estimate": "650 - 720 TOEIC",
  "accuracy_rate": "80%",
  "level_verdict": "Khá - Có nền tảng vững chắc, cần tối ưu tốc độ và tránh bẫy Part 5",
  "overall_comment": "Nhận xét tổng quan mang tính khích lệ, chỉ rõ điểm mạnh và lỗ hổng kiến thức...",
  "strengths": [
    "Nắm chắc thì hiện tại hoàn thành và mệnh đề quan hệ",
    "Khả năng suy luận từ vựng công sở chuẩn xác"
  ],
  "traps_identified": [
    {
      "question_number": 102,
      "trap_type": "Bẫy Từ đồng âm / Bẫy Từ loại",
      "explanation": "Học viên chọn phương án gây nhiễu vì nhầm lẫn đuôi tính từ -ive và danh từ -tion.",
            "five_second_rule": ""
    }
  ],
  "vocabulary_to_learn": [
    {
      "word": "negotiation",
      "ipa": "/nɪˌɡoʊ.ʃiˈeɪ.ʃən/",
      "meaning": "sự đàm phán, thương lượng hợp đồng",
      "context_note": "Thường xuất hiện trong Part 3, 4 và 7 (Contract & Purchasing)"
    }
  ],
  "action_plan": [
    "Ôn lại 38 chủ điểm ngữ pháp trọng tâm Part 5",
    "Luyện nghe ngắt quãng Part 2 để khắc phục bẫy lặp từ (Echo words)"
  ]
}
"""

def build_fallback_grading_report(
    skill: str,
    part: int,
    title: str,
    total: int,
    correct: int,
    wrong_items: List[Dict[str, Any]]
) -> Dict[str, Any]:
    ratio = (correct / total) if total > 0 else 0
    pct = round(ratio * 100)

    band = "Chưa ước lượng TOEIC (AI chưa khả dụng)"
    verdict = f"Đạt {pct}% ({correct}/{total}) — Chưa có nhận xét AI"

    traps = []
    for item in wrong_items[:4]:
        q_num = item.get("question_number", 1)
        exp = item.get("explanation", "")
        corr = item.get("correct_option", "A")
        sel = item.get("selected_option", "B")
        traps.append({
            "question_number": q_num,
            "trap_type": f"C\u00e2u {q_num} (Part {part}) \u2014 Ch\u1ecdn {sel}, \u0111\u00e1p \u00e1n \u0111\u00fang {corr}",
            "explanation": exp or f"B\u1ea1n ch\u1ecdn {sel} nh\u01b0ng \u0111\u00e1p \u00e1n chu\u1ea9n l\u00e0 {corr} (AI Pool ch\u01b0a kh\u1ea3 d\u1ee5ng \u0111\u1ec3 ph\u00e2n t\u00edch s\u00e2u).",
            "five_second_rule": ""
        })

    stopwords = {"about", "after", "before", "their", "there", "these", "those", "which", "would", "could", "should", "where", "while"}
    extracted_vocab = []
    seen_words = set()
    for item in wrong_items:
        q_num = item.get("question_number", 1)
        q_text = str(item.get("question_text") or "")
        for tok in re.findall(r"[A-Za-z]{5,}", q_text):
            low = tok.lower()
            if low in stopwords or low in seen_words:
                continue
            seen_words.add(low)
            extracted_vocab.append({
                "word": low,
                "ipa": "",
                "meaning": "Ch\u01b0a c\u00f3 ph\u00e2n t\u00edch ngh\u0129a t\u1eeb AI (AI Pool ch\u01b0a kh\u1ea3 d\u1ee5ng)",
                "context_note": f"Xu\u1ea5t hi\u1ec7n trong C\u00e2u {q_num} ({title})"
            })
            if len(extracted_vocab) >= 4:
                break
        if len(extracted_vocab) >= 4:
            break
    if not extracted_vocab:
        extracted_vocab = [{
            "word": f"Part {part}",
            "ipa": "",
            "meaning": "Ch\u01b0a tr\u00edch xu\u1ea5t \u0111\u01b0\u1ee3c t\u1eeb v\u1ef1ng v\u00ec AI Pool ch\u01b0a kh\u1ea3 d\u1ee5ng",
            "context_note": title
        }]

    return {
        "band_score_estimate": band,
        "accuracy_rate": f"{pct}% ({correct}/{total})",
        "level_verdict": verdict,
        "overall_comment": f"Ch\u1ebf \u0111\u1ed9 th\u1ed1ng k\u00ea d\u1ef1 ph\u00f2ng (AI Pool ch\u01b0a kh\u1ea3 d\u1ee5ng): B\u1ea1n ho\u00e0n th\u00e0nh {title} v\u1edbi {correct}/{total} c\u00e2u \u0111\u00fang ({pct}%). H\u1ec7 th\u1ed1ng ch\u01b0a th\u1ec3 ph\u00e2n t\u00edch s\u00e2u b\u1eb1ng AI.",
        "strengths": [
            f"\u0110\u00e3 tr\u1ea3 l\u1eddi \u0111\u00fang {correct}/{total} c\u00e2u h\u1ecfi trong b\u00e0i luy\u1ec7n t\u1eadp"
        ],
        "traps_identified": traps,
        "vocabulary_to_learn": extracted_vocab,
        "action_plan": [
            f"Xem l\u1ea1i {len(wrong_items)} c\u00e2u tr\u1ea3 l\u1eddi sai v\u00e0 \u0111\u1ed1i chi\u1ebfu \u0111\u00e1p \u00e1n chu\u1ea9n",
            "Ki\u1ec3m tra c\u1ea5u h\u00ecnh AI Pool trong Admin \u0111\u1ec3 nh\u1eadn ph\u00e2n t\u00edch chi ti\u1ebft b\u1eb1ng AI"
        ]
    }

def grade_practice_session(
    skill: str,
    part: int,
    title: str,
    answers: List[Dict[str, Any]],
    user_name: str = "Học viên"
) -> Dict[str, Any]:
    total = len(answers)
    correct = sum(1 for a in answers if a.get("is_correct") is True)
    wrong_items = [a for a in answers if not a.get("is_correct")]

    summary_data = []
    for a in answers:
        if not isinstance(a, dict):
            continue
        summary_data.append({
            "q": a.get("question_number"),
            "text": str(a.get("question_text") or "")[:100],
            "user": a.get("selected_option"),
            "correct": a.get("correct_option"),
            "ok": a.get("is_correct"),
            "exp": str(a.get("explanation") or "")[:120]
        })

    user_prompt = f"""Học viên: {user_name}
Kỹ năng: TOEIC {skill.capitalize()} Part {part} - {title}
Kết quả sơ bộ: {correct}/{total} câu đúng ({round(correct/total*100 if total else 0)}%)

Chi tiết bài làm:
{json.dumps(summary_data, ensure_ascii=False, indent=2)}

Hãy chấm bài và phân tích chẩn đoán bẫy đề thi ETS theo đúng định dạng JSON đã yêu cầu.
"""

    gemini_res = gemini_pool.generate_content(
        system_instruction=DEEPTUTOR_GRADER_SYSTEM_PROMPT,
        user_prompt=user_prompt,
        max_tokens=2048,
        temperature=0.4
    )

    if gemini_res.get("success") and gemini_res.get("text"):
        parsed = parse_ai_json_response(gemini_res["text"])
        if parsed:
            parsed["ai_powered"] = True
            parsed["provider"] = gemini_res.get("provider", "")
            parsed["model_used"] = gemini_res.get("model", "gemini-flash")
            parsed["key_used"] = gemini_res.get("key_used")
            return parsed
        logger.warning("[AIGrading] Could not parse AI JSON response via parse_ai_json_response")

    fallback = build_fallback_grading_report(skill, part, title, total, correct, wrong_items)
    fallback["ai_powered"] = False
    fallback["provider"] = "fallback"
    fallback["model_used"] = "DeepTutor Heuristic Engine"
    fallback["fallback_reason"] = str(gemini_res.get("error") or "AI Pool chưa phản hồi JSON hợp lệ.")[:200]
    return fallback


# ==========================================
# TOEIC SPEAKING & WRITING AI EVALUATION
# ==========================================

SPEAKING_RUBRICS = {
    "read a text aloud": {"name": "Read a text aloud", "criteria": {"pronunciation": 45, "accuracy": 30, "fluency": 15, "intonation": 10}},
    "describe a picture": {"name": "Describe a picture", "criteria": {"content": 35, "pronunciation": 25, "grammar": 20, "fluency": 15, "vocabulary": 5}},
    "respond to questions": {"name": "Respond to questions", "criteria": {"relevance": 35, "pronunciation": 20, "grammar": 20, "fluency": 15, "vocabulary": 10}},
    "respond using information provided": {"name": "Respond using information provided", "criteria": {"information_use": 40, "accuracy": 20, "pronunciation": 15, "grammar": 15, "fluency": 10}},
    "express an opinion": {"name": "Express an opinion", "criteria": {"opinion_support": 35, "organization": 20, "grammar": 15, "vocabulary": 15, "pronunciation": 10, "fluency": 5}},
}

def _safe_q_num(val: Any, default: int = 1) -> int:
    if val is None or isinstance(val, bool):
        return default
    if isinstance(val, float) and not math.isfinite(val):
        return default
    try:
        return int(val)
    except (TypeError, ValueError, OverflowError):
        return default


def get_speaking_rubric(question_type: str = "", question_number: Any = 1) -> Dict[str, Any]:
    normalized = str(question_type or "").strip().lower()
    for key, rubric in SPEAKING_RUBRICS.items():
        if key in normalized:
            return {"type": rubric["name"], "criteria": dict(rubric["criteria"])}
    q_num = _safe_q_num(question_number, 1)
    fallback = ("Read a text aloud" if q_num <= 2 else
                "Describe a picture" if q_num <= 4 else
                "Respond to questions" if q_num <= 7 else
                "Respond using information provided" if q_num <= 10 else
                "Express an opinion")
    return get_speaking_rubric(fallback, q_num)

def validate_speaking_scores(parsed, rubric):
    scores = parsed.get("criterion_scores")
    if not isinstance(scores, dict):
        raise ValueError("Missing criterion scores")
    clean = {}
    for key in rubric["criteria"]:
        value = scores.get(key)
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
            raise ValueError(f"Invalid criterion: {key}")
        clean[key] = max(0, min(100, value))
    weighted = round(sum(clean[k] * w / 100 for k, w in rubric["criteria"].items()), 2)
    parsed.update(question_type=rubric["type"], rubric=rubric["criteria"],
                  criterion_scores=clean, weighted_score=weighted,
                  score_estimate=round(weighted * 2), max_score=200,
                  score_is_estimate=True)
    score = parsed["score_estimate"]
    parsed.setdefault("level", f"Level {min(8, max(1, math.ceil(score / 25)))}")
    parsed.setdefault("overall_comment", "Đã chấm theo rubric TOEIC Speaking của dạng câu này.")
    parsed.setdefault("sample_answer", "")
    parsed.setdefault("pronunciation_score", round(clean.get("pronunciation", 0) / 20, 1))
    parsed.setdefault("grammar_score", round(clean.get("grammar", 0) / 20, 1))
    parsed.setdefault("fluency_score", round(clean.get("fluency", 0) / 20, 1))
    return parsed

SPEAKING_GRADER_SYSTEM_PROMPT = """Bạn là Giám khảo Khảo thí TOEIC Speaking AI chuyên nghiệp chuẩn ETS kiêm Gia sư AI cá nhân hóa của TOEIC Ra Trường.
Nhiệm vụ: Chấm điểm, đánh giá và nhận xét chi tiết câu trả lời bài thi TOEIC Speaking của học viên.
Tiêu chí đánh giá ETS:
1. Phát âm, Ngữ điệu & Trọng âm (Pronunciation & Intonation: thang 0 - 5.0)
2. Ngữ pháp & Cấu trúc câu (Grammar: thang 0 - 5.0)
3. Từ vựng & Độ lưu loát (Vocabulary & Fluency: thang 0 - 5.0)
4. Ước tính Band điểm TOEIC Speaking cho câu này (thang 0 - 200 điểm) và Level (Level 1 đến Level 8).
5. Lời bình của Gia sư AI: Đưa ra nhận xét cụ thể, chỉ ra điểm sáng và các lỗi phát âm/ngữ điệu/ngữ pháp cần chỉnh sửa.
6. Câu trả lời mẫu chuẩn ETS (Sample Model Answer) để học viên tham khảo.

ĐỊNH DẠNG TRẢ VỀ DUY NHẤT LÀ JSON (KHÔNG KÈM TEXT NGOÀI JSON):
{
  "score_estimate": 160,
  "max_score": 200,
  "level": "Level 7 (160-180)",
  "pronunciation_score": 4.0,
  "grammar_score": 4.5,
  "fluency_score": 4.0,
  "overall_comment": "Lời bình của Gia sư AI...",
  "strengths": ["Phát âm rõ ràng các âm đuôi /s/, /ed/", "Sử dụng liên từ tự nhiên"],
  "areas_for_improvement": ["Cần nhấn trọng âm rõ hơn ở các từ 3 âm tiết", "Tránh ngập ngừng ở phần chuyển ý"],
  "sample_answer": "Câu trả lời mẫu gợi ý từ Gia sư AI...",
  "key_vocabulary": ["energy-efficient", "presentation", "showcase"]
}
"""

WRITING_GRADER_SYSTEM_PROMPT = """Bạn là Giám khảo Khảo thí TOEIC Writing AI chuyên nghiệp chuẩn ETS kiêm Gia sư AI cá nhân hóa của TOEIC Ra Trường.
Nhiệm vụ: Chấm điểm, đánh giá và nhận xét chi tiết bài thi viết TOEIC Writing theo đúng Rubric của từng dạng câu:
- Questions 1–5 (Viết 1 câu mô tả tranh): Thang điểm chuẩn ETS 0–3 điểm. Chỉ cần 1 câu đơn/phức đúng ngữ pháp, dùng đúng các từ gợi ý. KHÔNG yêu cầu từ nối đoạn văn (furthermore, nevertheless) hay bố cục nhiều đoạn.
- Questions 6–7 (Viết email phản hồi): Thang điểm chuẩn ETS 0–4 điểm. Đánh giá ngữ pháp, từ vựng, giọng văn email và đáp ứng đủ các yêu cầu đề bài.
- Question 8 (Bài luận quan điểm): Thang điểm chuẩn ETS 0–5 điểm. Đánh giá ngữ pháp, từ vựng, bố cục 3 phần và lập luận.

QUY TẮC BẮT BUỘC:
1. Nếu câu của học viên ĐÃ ĐÚNG ngữ pháp và không có lỗi sai thực sự, mảng "corrections" PHẢI để trống `[]`. TUYỆT ĐỐI KHÔNG lặp lại câu gốc vào mục "corrected" nếu không có gì sai.
2. "improved_answer" PHẢI là một câu/bài viết mẫu tiếng Anh THẬT SỰ, tự nhiên, đạt điểm tối đa chuẩn ETS dựa trên đề bài và từ gợi ý (KHÔNG viết câu hướng dẫn chung chung).
3. "actionable_tips" và "overall_comment" phải sát với dạng bài (ví dụ Q1-5: gợi ý thêm cụm giới từ chỉ nơi chốn, trạng từ, mệnh đề quan hệ; không khuyên dùng từ nối đoạn văn cho bài 1 câu).

ĐỊNH DẠNG TRẢ VỀ DUY NHẤT LÀ JSON (KHÔNG KÈM TEXT NGOÀI JSON):
{
  "score_estimate": 180,
  "max_score": 200,
  "rubric_max": 3,
  "rubric_score": 3.0,
  "level": "Level 8 (180-200)",
  "grammar_score": 3.0,
  "vocabulary_score": 3.0,
  "organization_score": 3.0,
  "overall_comment": "Lời bình của Gia sư AI...",
  "corrections": [],
  "improved_answer": "Câu/bài viết mẫu hoàn chỉnh chuẩn ETS...",
  "actionable_tips": [
    "Mẹo nâng band sát với dạng bài..."
  ]
}
"""

SW_SESSION_GRADER_SYSTEM_PROMPT = """Bạn là Hội đồng Khảo thí TOEIC Speaking & Writing AI chuẩn ETS kiêm Gia sư AI cá nhân hóa của TOEIC Ra Trường.
Nhiệm vụ: Đánh giá tổng thể toàn bộ bài thi Speaking hoặc Writing của học viên, tính toán tổng điểm trên thang 0 - 200, phân loại Level và vạch ra lộ trình khắc phục cụ thể.

ĐỊNH DẠNG TRẢ VỀ DUY NHẤT LÀ JSON:
{
  "total_score_estimate": 160,
  "max_score": 200,
  "level": "Level 7 (160-180)",
  "verdict": "Khá giỏi - Đạt chuẩn giao tiếp và soạn thảo tài liệu thương mại quốc tế",
  "overall_comment": "Lời bình tổng kết từ Gia sư AI...",
  "strengths": ["...", "..."],
  "weaknesses_to_fix": ["...", "..."],
  "action_plan": ["...", "..."],
  "question_feedback": [{"question_number": 1, "issue": "Lỗi cụ thể cần sửa trong câu trả lời"}]
}
Chỉ thêm vào question_feedback các câu đã trả lời có lỗi xác định được từ bài làm. Dùng số câu trong đầu vào.
"""

def grade_speaking_question(
    question_data: Dict[str, Any],
    user_transcript_or_notes: str,
    user_name: str = "Học viên",
    target_score: int = 160
) -> Dict[str, Any]:
    q_num = question_data.get("question_number", 1)
    prompt = str(question_data.get("prompt") or "")
    context = str(question_data.get("context") or "")
    rubric = get_speaking_rubric(question_data.get("question_type", prompt), q_num)
    rubric_text = json.dumps(rubric, ensure_ascii=False)
    clean_answer = (user_transcript_or_notes or "").strip()
    if clean_answer.lower() in {"", "no response provided", "no answer recorded"}:
        return {"score_estimate": 0, "max_score": 200, "level": "Level 1",
                "question_type": rubric["type"], "rubric": rubric["criteria"],
                "criterion_scores": {k: 0 for k in rubric["criteria"]},
                "weighted_score": 0, "pronunciation_score": None,
                "grammar_score": 0, "fluency_score": None,
                "overall_comment": "Chưa có câu trả lời. Hãy thu âm lại.",
                "sample_answer": "", "ai_powered": False}

    user_prompt = f"""Học viên: {user_name} (Mục tiêu Speaking: {target_score}/200)
Câu hỏi số {q_num} (TOEIC Speaking) - Dạng: {rubric['type']}
Yêu cầu đề bài (Prompt): {prompt}
Nội dung đề / Ngữ cảnh: {context}
Rubric riêng cho dạng câu này (tổng trọng số 100, không dùng rubric của dạng khác): {rubric_text}

Phần thể hiện / Ghi âm hoặc nội dung học viên trả lời:
"{user_transcript_or_notes or '(Học viên đã hoàn thành lượt nói)'}"

Hãy chấm từng tiêu chí trong rubric trên theo thang 0-100, tính `weighted_score` theo đúng trọng số, rồi quy đổi `score_estimate` về 0-200. Xuất thêm `question_type`, `rubric`, `criterion_scores` và `weighted_score` trong JSON. Không chấm điểm nội dung cho Read a text aloud; không chấm độ dài bài luận cho các dạng trả lời ngắn.
"""

    gemini_res = gemini_pool.generate_content(
        system_instruction=SPEAKING_GRADER_SYSTEM_PROMPT,
        user_prompt=user_prompt,
        max_tokens=2048,
        temperature=0.3
    )

    if gemini_res.get("success") and gemini_res.get("text"):
        parsed = parse_ai_json_response(gemini_res["text"])
        if parsed:
            try:
                parsed = validate_speaking_scores(parsed, rubric)
                if isinstance(parsed.get("corrections"), list):
                    parsed["corrections"] = [
                        c for c in parsed["corrections"]
                        if isinstance(c, dict) and str(c.get("original", "")).strip().lower() != str(c.get("corrected", "")).strip().lower()
                    ]
                if "rubric_max" not in parsed:
                    q_int_sp = _safe_q_num(q_num, 1)
                    parsed["rubric_max"] = 3 if q_int_sp <= 5 else (4 if q_int_sp <= 7 else 5)
                parsed["ai_powered"] = True
                parsed["provider"] = gemini_res.get("provider", "")
                parsed["model_used"] = gemini_res.get("model", "gemini-flash")
                return parsed
            except Exception as e:
                logger.warning(f"[SpeakingGrading] Failed to validate AI JSON: {e}")

    # Fallback heuristic when AI models are unavailable or rate-limited
    word_count = len((user_transcript_or_notes or "").split())
    base_score = 150 if word_count > 25 else (120 if word_count > 10 else 90)
    rubric = get_speaking_rubric(question_data.get("question_type", prompt), q_num)
    return {
        "score_estimate": base_score,
        "max_score": 200,
        "question_type": rubric["type"],
        "rubric": rubric["criteria"],
        "criterion_scores": {key: round(base_score / 2, 1) for key in rubric["criteria"]},
        "weighted_score": round(base_score / 2, 1),
        "level": "Chưa xếp hạng (AI chưa khả dụng)",
        "pronunciation_score": 0.0,
        "grammar_score": 0.0,
        "fluency_score": 0.0,
        "overall_comment": f"Chế độ dự phòng (AI Pool chưa khả dụng): Hệ thống mới ước lượng sơ bộ theo độ dài phản hồi cho câu hỏi số {q_num}. Vui lòng kiểm tra cấu hình AI Pool trong Admin để chấm chi tiết phát âm & ngữ điệu.",
        "strengths": ["Đã ghi nhận lượt trả lời của bạn"],
        "areas_for_improvement": ["Kiểm tra kết nối AI Pool và chấm lại để nhận phân tích chi tiết từng tiêu chí"],
        "sample_answer": "",
        "key_vocabulary": [],
        "ai_powered": False,
        "provider": "fallback",
        "fallback_reason": str(gemini_res.get("error") or "AI Pool chưa khả dụng.")[:200],
        "model_used": "Gia sư AI Heuristic Engine"
    }

def grade_writing_question(
    question_data: Dict[str, Any],
    user_text: str,
    user_name: str = "Học viên",
    target_score: int = 160
) -> Dict[str, Any]:
    q_num = question_data.get("question_number", 1)
    prompt = str(question_data.get("prompt") or "")
    context = str(question_data.get("context") or "")

    q_int = _safe_q_num(q_num, 1)
    rubric_max = 3 if q_int <= 5 else (4 if q_int <= 7 else 5)
    clean_text = (user_text or "").strip()
    words = [w for w in clean_text.split() if len(w) > 1]
    wc = len(words)
    unique_chars = len(set(clean_text.lower().replace(" ", "")))
    if wc < 3 or unique_chars < 3:
        return {
            "score_estimate": 0,
            "max_score": 200,
            "rubric_max": rubric_max,
            "level": "Level 1",
            "grammar_score": 0.0,
            "vocabulary_score": 0.0,
            "organization_score": 0.0,
            "overall_comment": f"Bài làm cho câu số {q_num} quá ngắn hoặc không có nội dung tiếng Anh hợp lệ ('{clean_text[:30]}'). Vui lòng viết ít nhất một câu hoàn chỉnh đúng ngữ pháp.",
            "corrections": [
                {
                    "original": clean_text[:80] if clean_text else "(Trống)",
                    "corrected": "Cần viết câu hoàn chỉnh có chủ ngữ và động từ rõ ràng.",
                    "reason": "Bài viết chưa đạt độ dài tối thiểu hoặc chứa ký tự vô nghĩa."
                }
            ],
            "improved_answer": (question_data.get("sample_sentences") or [""])[0] if isinstance(question_data.get("sample_sentences"), list) and question_data.get("sample_sentences") else "",
            "actionable_tips": [
                "Đảm bảo câu có đủ Chủ ngữ + Động từ + Tân ngữ.",
                "Sử dụng đầy đủ các từ gợi ý được cung cấp trong đề bài."
            ],
            "ai_powered": False,
            "model_used": "Gia sư AI Heuristic Engine (Strict)"
        }

    sample_sents = question_data.get("sample_sentences", [])
    samples_str = "\n".join([f"- {s}" for s in sample_sents]) if sample_sents else ""
    sample_section = f"Câu mẫu chuẩn khảo thí của đề bài:\n{samples_str}" if samples_str else ""

    user_prompt = f"""Học viên: {user_name} (Mục tiêu Writing: {target_score}/200)
Câu hỏi số {q_num} (TOEIC Writing)
Yêu cầu đề bài (Prompt): {prompt}
Nội dung đề / Từ khóa gợi ý: {context}
{sample_section}

Bài làm của học viên:
"{user_text}"

Hãy chấm điểm theo thang điểm ETS và xuất ra JSON đánh giá kèm lời bình của Gia sư AI. Phần improved_answer nếu có câu mẫu chuẩn hãy ưu tiên dùng hoặc nâng cấp từ câu mẫu chuẩn của đề bài.
"""

    gemini_res = gemini_pool.generate_content(
        system_instruction=WRITING_GRADER_SYSTEM_PROMPT,
        user_prompt=user_prompt,
        max_tokens=2048,
        temperature=0.3
    )

    if gemini_res.get("success") and gemini_res.get("text"):
        parsed = parse_ai_json_response(gemini_res["text"])
        if parsed:
            parsed["ai_powered"] = True
            parsed["provider"] = gemini_res.get("provider", "")
            parsed["model_used"] = gemini_res.get("model", "gemini-flash")
            return parsed
        logger.warning("[WritingGrading] Failed to parse AI JSON response")

    # Fallback heuristic (Rubric-aware: Q1-5 -> 0-3, Q6-7 -> 0-4, Q8 -> 0-5)
    q_int = _safe_q_num(q_num, 1)
    rubric_max = 3 if q_int <= 5 else (4 if q_int <= 7 else 5)
    words = [w for w in (user_text or "").strip().split() if len(w) > 1]
    wc = len(words)
    if wc < 3 or len(set((user_text or "").lower())) < 3:
        return {
            "score_estimate": 0,
            "max_score": 200,
            "rubric_max": rubric_max,
            "level": "Level 1",
            "grammar_score": 0.0,
            "vocabulary_score": 0.0,
            "organization_score": 0.0,
            "overall_comment": f"Bài làm cho câu số {q_num} quá ngắn hoặc không có nội dung tiếng Anh hợp lệ ('{(user_text or '').strip()[:30]}'). Vui lòng viết ít nhất một câu hoàn chỉnh đúng ngữ pháp.",
            "corrections": [
                {
                    "original": user_text[:80] if user_text else "(Trống)",
                    "corrected": "Cần viết câu hoàn chỉnh có chủ ngữ và động từ rõ ràng.",
                    "reason": "Bài viết chưa đạt độ dài tối thiểu hoặc chứa ký tự vô nghĩa."
                }
            ],
            "improved_answer": "",
            "actionable_tips": [
                "Đảm bảo câu có đủ Chủ ngữ + Động từ + Tân ngữ.",
                "Sử dụng đầy đủ các từ gợi ý được cung cấp trong đề bài."
            ],
            "ai_powered": False,
            "model_used": "Gia sư AI Heuristic Engine (Strict)"
        }

    # Check if Q1-5 (1-sentence picture description)
    if q_int <= 5:
        lower_text = (user_text or "").lower()
        has_verb_like = any(v in lower_text for v in ["is ", "are ", "was ", "were ", "has ", "have ", "ing ", "s ", "ed "])
        if wc >= 5 and has_verb_like:
            base_score = min(190, 155 + min(35, (wc - 5) * 4))
            sub_score = round(min(3.0, 2.5 + min(0.5, (wc - 5) * 0.05)), 1)
            level_num = 8 if base_score >= 180 else 7
            return {
                "score_estimate": base_score,
                "max_score": 200,
                "rubric_max": 3,
                "level": "Chưa xếp hạng (AI chưa khả dụng)",
                "grammar_score": sub_score,
                "vocabulary_score": sub_score,
                "organization_score": 0.0,
                "overall_comment": f"Chế độ dự phòng (AI Pool chưa khả dụng): Câu số {q_num} ({wc} từ) đã được ước lượng sơ bộ theo độ dài và cấu trúc cơ bản. Vui lòng kiểm tra cấu hình AI Pool để chấm sửa chi tiết.",
                "corrections": [],
                "improved_answer": "",
                "actionable_tips": [
                    "Kiểm tra cấu hình AI Pool trong Admin và chấm lại để nhận sửa lỗi ngữ pháp & từ vựng chi tiết."
                ],
                "ai_powered": False,
                "provider": "fallback",
                "fallback_reason": str(gemini_res.get("error") or "AI Pool chưa khả dụng.")[:200],
                "model_used": "Gia sư AI Heuristic Engine"
            }

    base_score = min(165, max(70, wc * 3))
    g_score = round(min(float(rubric_max), max(2.0, (base_score / 200.0) * rubric_max)), 1)
    return {
        "score_estimate": base_score,
        "max_score": 200,
        "rubric_max": rubric_max,
        "level": "Chưa xếp hạng (AI chưa khả dụng)",
        "grammar_score": g_score,
        "vocabulary_score": g_score,
        "organization_score": g_score,
        "overall_comment": f"Chế độ dự phòng (AI Pool chưa khả dụng): Bài viết cho câu số {q_num} ({wc} từ) mới được ước lượng sơ bộ. Vui lòng kiểm tra cấu hình AI Pool để nhận chấm bài và sửa lỗi chi tiết.",
        "corrections": [],
        "improved_answer": sample_sents[0] if sample_sents else "",
        "actionable_tips": [
            "Kiểm tra cấu hình AI Pool trong Admin và chấm lại để nhận sửa lỗi từ AI."
        ],
        "ai_powered": False,
        "provider": "fallback",
        "fallback_reason": str(gemini_res.get("error") or "AI Pool chưa khả dụng.")[:200],
        "model_used": "Gia sư AI Heuristic Engine"
    }

def grade_sw_full_session(
    test_type: str,
    test_name: str,
    answers: List[Dict[str, Any]],
    user_name: str = "Học viên",
    target_score: int = 160
) -> Dict[str, Any]:
    skill_title = "Speaking" if "speaking" in test_type.lower() else "Writing"
    dict_answers = [a for a in answers if isinstance(a, dict)]
    total_q = len(dict_answers)
    answered_q = sum(1 for a in dict_answers if str(a.get("user_answer") or "").strip())

    summary_list = []
    for a in dict_answers:
        summary_list.append({
            "q": a.get("question_number"),
            "question_type": str(a.get("question_type") or a.get("prompt") or ""),
            "prompt": str(a.get("prompt") or "")[:100],
            "ans": str(a.get("user_answer") or "")[:200]
        })

    rubric = (
        "Speaking: đọc thành tiếng, mô tả tranh, trả lời câu hỏi, dùng thông tin được cung cấp và trình bày quan điểm."
        if skill_title == "Speaking"
        else "Writing: viết câu theo tranh, trả lời yêu cầu bằng văn bản và viết bài luận nêu quan điểm."
    )
    user_prompt = f"""Học viên: {user_name}
Bài thi: TOEIC {skill_title} - {test_name}
Số câu đã hoàn thành: {answered_q}/{total_q} câu

Chi tiết bài làm:
{json.dumps(summary_list, ensure_ascii=False, indent=2)}

Hãy tổng kết đánh giá và chấm điểm toàn bài theo định dạng JSON đã yêu cầu.
Dùng tiêu chí riêng cho từng dạng câu trong {rubric}
Xuất thêm `question_type_breakdown` gồm điểm và tiêu chí theo từng dạng.
"""

    gemini_res = gemini_pool.generate_content(
        system_instruction=SW_SESSION_GRADER_SYSTEM_PROMPT,
        user_prompt=user_prompt,
        max_tokens=2048,
        temperature=0.3
    )

    if gemini_res.get("success") and gemini_res.get("text"):
        parsed = parse_ai_json_response(gemini_res["text"])
        if parsed:
            parsed["ai_powered"] = True
            parsed["provider"] = gemini_res.get("provider", "")
            parsed["model_used"] = gemini_res.get("model", "gemini-flash")
            return parsed
        logger.warning("[SWSessionGrading] Failed to parse AI JSON response")

    # Fallback heuristic when AI models are unavailable
    ratio = (answered_q / max(1, total_q))
    est_score = int(120 + ratio * 60)
    return {
        "total_score_estimate": est_score,
        "max_score": 200,
        "level": f"Chưa xếp hạng ({answered_q}/{total_q} câu)",
        "verdict": f"Chế độ dự phòng: Chưa có đánh giá AI ({answered_q}/{total_q} câu đã trả lời)",
        "overall_comment": f"Chế độ dự phòng (AI Pool chưa khả dụng): Tổng hợp sơ bộ cho bài thi {skill_title} ({test_name}) ({answered_q}/{total_q} câu đã trả lời). Vui lòng kiểm tra cấu hình AI Pool trong Admin để nhận phân tích chuyên sâu.",
        "strengths": [
            f"Đã ghi nhận {answered_q}/{total_q} câu trả lời trong bài thi"
        ],
        "weaknesses_to_fix": [
            "Chưa thể phân tích chi tiết lỗi vì AI Pool chưa phản hồi"
        ],
        "action_plan": [
            "Kiểm tra API key trong Admin -> Cấu hình AI và chấm lại để nhận gợi ý sửa bài chi tiết"
        ],
        "ai_powered": False,
        "provider": "fallback",
        "fallback_reason": str(gemini_res.get("error") or "AI Pool chưa khả dụng.")[:200],
        "model_used": "Gia sư AI Heuristic Engine"
    }
