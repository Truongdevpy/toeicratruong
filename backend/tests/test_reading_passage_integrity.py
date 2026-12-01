import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import re
import pytest
from routers.practice import get_cached_part_practice, get_practice_by_part

def test_part6_complete_passage_groups():
    data = get_cached_part_practice(6)
    assert data is not None, "Part 6 practice data must exist"
    dbl = data.get("data_by_level", {})
    assert len(dbl) >= 8, "Must have 8 levels for Part 6"

    for level, qs in dbl.items():
        assert len(qs) > 0, f"Level {level} must contain questions"
        # Check every 4 questions form a complete passage
        i = 0
        while i < len(qs):
            grp = qs[i : i + 4]
            assert len(grp) == 4, f"{level} at index {i} has an incomplete group of size {len(grp)}"
            p_text = grp[0].get("passage_text") or ""
            assert len(p_text.strip()) >= 50, f"{level} Q{i+1} passage text must be non-empty and at least 50 chars"
            p_id = grp[0].get("passage_id")
            assert bool(p_id), f"{level} Q{i+1} must have a valid passage_id"

            for idx_in_grp, q in enumerate(grp):
                # Verify options
                opts = q.get("options") or {}
                assert all(opts.get(k) for k in "ABCD"), f"{level} Q{i+idx_in_grp+1} must have all 4 options A, B, C, D"
                assert q.get("correct_answer") in "ABCD", f"{level} Q{i+idx_in_grp+1} must have valid correct answer"
            i += 4

def test_part7_complete_passage_groups():
    data = get_cached_part_practice(7)
    assert data is not None, "Part 7 practice data must exist"
    dbl = data.get("data_by_level", {})
    assert len(dbl) >= 8, "Must have 8 levels for Part 7"

    for level, qs in dbl.items():
        assert len(qs) > 0, f"Level {level} must contain questions"
        for q in qs:
            has_media = bool((q.get("passage_text") or "").strip() or q.get("image_url"))
            assert has_media, f"{level} Q{q.get('question_number')} must have passage text or image"
            qt = str(q.get("question_text") or "").strip()
            assert len(qt) > 5, f"{level} Q{q.get('question_number')} must have meaningful question text"
            assert not qt.startswith("Câu "), f"{level} Q{q.get('question_number')} should not have placeholder question text"

def test_part6_practice_endpoint_prompt_and_grouping():
    res = get_practice_by_part(6, level="Level 1", page=1, limit=16)
    questions = res.get("questions", [])
    assert len(questions) >= 4, "Must return at least 4 questions"

    first_grp = questions[:4]
    p_id = first_grp[0].get("passage_id")
    for q in first_grp:
        assert q.get("passage_id") == p_id, "All 4 questions in first passage must share passage_id"
        qt = q.get("question_text", "")
        # Question text must be properly formatted, never referencing wrong running numbers in brackets like [165]
        assert not re.search(r"vị trí \[16[0-9]\]", qt), f"Prompt {qt} must not contain misleading bracketed running index"
        assert re.search(r"vị trí \(\d+\)", qt) or "Which" in qt or "Which" in q.get("direction", ""), f"Prompt must cleanly guide user: {qt}"
