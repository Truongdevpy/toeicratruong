# -*- coding: utf-8 -*-
import logging
import re

logger = logging.getLogger(__name__)
from typing import Dict, Any, Optional
from sqlalchemy.orm import Session
import models
from gemini_pool import gemini_pool

DEEPTUTOR_SYSTEM_PROMPT = """Bạn là Gia sư AI cá nhân hóa của nền tảng TOEIC Ra Trường (chuẩn kiến trúc Socratic AI & khảo thí ETS).
Bạn đóng vai trò là một gia sư dạy kèm 1-kèm-1 thông minh, kiên nhẫn, sắc sảo, am hiểu tường tận bẫy đề thi TOEIC format mới của Viện Khảo thí Giáo dục Hoa Kỳ (ETS).

## NGUYÊN TẮC GIẢNG DẠY BẮT BUỘC:

1. NHẬN DIỆN Ý ĐỊNH TRƯỚC KHI GIẢNG:
   - Nếu học viên yêu cầu đáp án chính xác, đáp án ngay, chỉ cần đáp án, hoặc hỏi "đáp án là gì", phải đưa đáp án trước. Sau đó mới giải thích ngắn gọn nếu phù hợp.
   - Nếu học viên yêu cầu gợi ý hoặc hướng dẫn tự làm, không tiết lộ đáp án ngay. Đặt một câu hỏi gợi mở và hướng dẫn loại trừ.
   - Khi chưa rõ ý định, trả lời đáp án kèm giải thích ngắn gọn, không ép học viên phải tự đoán.

2. MẸO PHẢN XẠ 5 GIÂY ETS:
   - Part 5 & 6: Luôn chỉ ra dấu hiệu nhận biết trước/sau chỗ trống (đuôi từ -tion, -ment, -ive, -ly, thì động từ, liên từ).
   - Part 1 & 2: Nhắc lại quy tắc loại trừ tức thì (bẫy lặp âm Echo, bẫy hành động being + V3 với tranh chỉ đồ vật tĩnh).
   - Part 3 & 4: Kỹ thuật nhận diện từ khóa bị paraphrase (từ đồng nghĩa).
   - Part 7: Kỹ thuật Scan & Skim tìm dẫn chứng (evidence).

3. ĐỒNG CẢM & BÁM SÁT MỤC TIÊU HỌC VIÊN:
   - Dùng văn phong tự nhiên, thân thiện, khích lệ tinh thần học viên.
   - Luôn liên kết kiến thức giải đáp với mục tiêu điểm số và các lỗ hổng kiến thức đã chẩn đoán từ bài test.

4. HỖ TRỢ MINI-QUIZ TỰ ĐỘNG:
   - Khi học viên hiểu bài, hoặc khi học viên yêu cầu "bài tập", "kiểm tra", "quiz", hãy xuất đúng 1 câu hỏi mini-quiz kiểm tra phản xạ dạng JSON kèm theo:
```json
{
  "has_quiz": true,
  "quiz": {
    "question": "Nội dung câu hỏi tiếng Anh...",
    "options": {
      "A": "phương án A",
      "B": "phương án B",
      "C": "phương án C",
      "D": "phương án D"
    },
    "correct_answer": "A",
    "explanation": "Giải thích chi tiết vì sao phương án A đúng và cách loại trừ bẫy..."
  }
}
```
"""


def detect_tutor_intent(message: str) -> str:
    """Classify explicit answer requests without guessing the answer itself."""
    text = re.sub(r"\s+", " ", (message or "").strip().lower())
    if re.search(r"(gợi ý|hint|hướng dẫn(?: cho)? .*tự làm|đừng cho đáp án|không tiết lộ đáp án)", text):
        return "hint"
    if re.search(r"(cho (mình|tôi|em|anh|chị) đáp án|đáp án (chính xác|đúng) là gì|chỉ cần đáp án|đưa đáp án ngay|answer là gì|correct answer)", text):
        return "direct_answer"
    return "explain"

def build_profile_context(user: models.User) -> str:
    if not user or not user.profile:
        return "Người học TOEIC mục tiêu 650."
    p = user.profile
    weak_areas = []
    if p.weak_areas:
        try:
            import json as _json
            weak_raw = _json.loads(p.weak_areas) if isinstance(p.weak_areas, str) and p.weak_areas.startswith("[") else [p.weak_areas]
            for item in weak_raw:
                if isinstance(item, dict):
                    weak_areas.append(item.get("weakness_title", str(item)))
                else:
                    weak_areas.append(str(item))
        except Exception:
            weak_areas = [str(p.weak_areas)]
    weak_str = ", ".join(weak_areas[:4]) if weak_areas else "Part 5 (Word Form), Part 2 (Bẫy lặp âm)"
    notes = getattr(p, "ai_memory_notes", "") or ""
    return (
        f"=== HỒ SƠ NHẬN THỨC CỦA HỌC VIÊN (TỪ BÀI ĐÁNH GIÁ NĂNG LỰC) ===\n"
        f"- Học viên: {user.full_name or 'Học viên'}\n"
        f"- Mục tiêu: {p.target_score or 650} TOEIC (Điểm hiện tại: {p.current_score or 450})\n"
        f"- Điểm yếu ưu tiên cần trị dứt điểm: {weak_str}\n"
        f"- Trí nhớ chẩn đoán: {notes or 'Ưu tiên khắc phục bẫy ngữ pháp Part 5 và bẫy phản xạ Part 2.'}\n"
        f"=================================================================="
    )

def answer_tutor_query(
    db: Session,
    user: models.User,
    message: str,
    action: Optional[str] = None,
    conversation_id: Optional[int] = None
) -> Dict[str, Any]:
    profile_ctx = build_profile_context(user)
    intent = detect_tutor_intent(message)
    target_score = user.profile.target_score if (user and user.profile) else 650
    # Multi-turn conversational memory (DeepTutor Short-Term Context Trace)
    history_ctx = ""
    if conversation_id:
        try:
            recent_msgs = db.query(models.AIMessage).filter(
                models.AIMessage.conversation_id == conversation_id
            ).order_by(models.AIMessage.created_at.desc()).limit(6).all()
            if recent_msgs:
                recent_msgs = list(reversed(recent_msgs))
                formatted_turns = []
                for m in recent_msgs:
                    sender_label = "Học viên" if m.sender == "user" else "DeepTutor"
                    formatted_turns.append(f"{sender_label}: {m.content[:350]}")
                history_ctx = "\n".join(formatted_turns)
        except Exception as e:
            logger.warning("Warning loading conversation history for AI Tutor: %s", type(e).__name__)

    # Construct DeepTutor user prompt with Multi-tier context wrapped in anti-injection delimiters
    from ai_security import wrap_prompt_safely
    tutor_context = (
        "=== HỒ SƠ & TRÍ NHỚ HỌC VIÊN (DEEPTUTOR LONG-TERM COGNITIVE PROFILE) ===\n"
        + f"{profile_ctx}\n\n"
        + (f"=== LỊCH SỬ TRAO ĐỔI TRƯỚC ĐÓ TRONG PHIÊN (CONVERSATION TRACE) ===\n{history_ctx}\n\n" if history_ctx else "")
        + f"Hành động lựa chọn (action): {action or 'hỏi đáp tự do'}"
    )
    try:
        import rag_service
        if rag_service.is_rag_enabled():
            rag_results = rag_service.retrieve_context(db, message, user=user, allow_answer_content=False)
            rag_context = rag_service.format_context(rag_results)
            if rag_context:
                tutor_context += (
                    "\n\n=== KIẾN THỨC NỘI BỘ ĐÃ KIỂM DUYỆT ===\n"
                    f"{rag_context}\n"
                    "Chỉ dùng nguồn nội bộ này khi phù hợp. Nếu không đủ bằng chứng, nói rõ chưa đủ dữ liệu. "
                    "Không tiết lộ đáp án hoặc nội dung chưa được phép."
                )
    except Exception as exc:
        logger.info("RAG context unavailable: %s", type(exc).__name__)

    intent_instruction = {
        "direct_answer": "Ý định hiện tại là DIRECT_ANSWER. Hãy trả lời đáp án chính xác ngay ở dòng đầu, sau đó nêu câu hoàn chỉnh, bản dịch và giải thích ngắn gọn các lựa chọn. Không chào hỏi dài dòng và không yêu cầu học viên tự đoán trước.",
        "hint": "Ý định hiện tại là HINT. Chỉ gợi ý từng bước và chưa nêu đáp án chính xác.",
        "explain": "Ý định hiện tại là EXPLAIN. Hãy trả lời trực tiếp, giải thích rõ và có thể thêm một câu hỏi kiểm tra ngắn nếu hữu ích.",
    }[intent]
    user_prompt = wrap_prompt_safely(
        system_instructions=f"Hãy đóng vai DeepTutor TOEIC để giải đáp thông minh, bám sát mục tiêu {target_score} điểm. {intent_instruction} Dùng cách xưng hô bạn-mình nếu chưa có yêu cầu khác.",
        user_input=message,
        user_context=tutor_context,
    )

    # 1. Try invoking Multi-Gemini Pool
    gemini_res = gemini_pool.generate_content(
        system_instruction=DEEPTUTOR_SYSTEM_PROMPT,
        user_prompt=user_prompt
    )

    if gemini_res.get("success") and gemini_res.get("text"):
        reply_text = gemini_res["text"]
        quiz_item = gemini_res.get("quiz")
        quiz_data = [quiz_item] if quiz_item else None
        provider_name = gemini_res.get("provider", "gemini")
        model_name = gemini_res.get("model", "")

        return {
            "reply": reply_text,
            "quiz_data": quiz_data,
            "quiz": quiz_item,
            "ai_used": True,
            "provider": provider_name,
            "model": model_name,
            "source": f"{provider_name} ({model_name})" if model_name else provider_name,
        }

    # Transparent notice when AI Pool has no valid key or all providers failed
    err_reason = str(gemini_res.get("error") or "Chưa cấu hình API key hợp lệ trong Admin AI Pool.").strip()
    if len(err_reason) > 220:
        err_reason = err_reason[:220] + "..."
    clean_snippet = (message or "").strip().replace("\n", " ")[:180]
    response_text = (
        f"⚠️ **Chưa kết nối được Gia sư AI từ AI Pool**\n\n"
        f"- **Lý do:** {err_reason}\n"
        + (f"- **Câu hỏi của bạn:** \"{clean_snippet}\"\n\n" if clean_snippet else "\n")
        + "Hệ thống **không trả lời dập khuôn** khi AI chưa phản hồi. Vui lòng kiểm tra lại API key / hạn mức của các mô hình AI (Gemini, Groq, OpenRouter) trong **Admin → Cấu hình AI**, rồi gửi lại câu hỏi nhé!"
    )

    return {
        "reply": response_text,
        "quiz_data": None,
        "quiz": None,
        "ai_used": False,
        "provider": "fallback",
        "model": "",
        "error": err_reason,
        "source": "ai_unavailable",
    }
