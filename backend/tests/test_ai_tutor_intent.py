from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from ai_tutor import detect_tutor_intent


def test_explicit_answer_requests_use_direct_answer_intent():
    assert detect_tutor_intent("Cho mình đáp án chính xác câu này") == "direct_answer"
    assert detect_tutor_intent("Chỉ cần đáp án A, B, C hay D") == "direct_answer"


def test_hint_requests_keep_socratic_hint_intent():
    assert detect_tutor_intent("Gợi ý cho mình, đừng cho đáp án") == "hint"
    assert detect_tutor_intent("Hướng dẫn tôi tự làm") == "hint"


def test_unspecified_question_defaults_to_explanation():
    assert detect_tutor_intent("Giải thích cách dùng by trong câu này") == "explain"
