import sys
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from routers import practice


def test_listening_supplement_keeps_only_complete_original_passages(monkeypatch, tmp_path):
    import json
    original = dict(id="existing", audio_url="/media/original.mp3")
    levels = {"Level 1": [original]}
    (tmp_path / "part3_practice.json").write_text(json.dumps({"data_by_level": levels}))
    rows = [
        dict(id=f"{name}-{i}", passage_id=name, audio_url=f"/media/{name}.mp3")
        for name, size in [("valid", 3), ("incomplete", 2), ("missing", 3)]
        for i in range(size)
    ]
    (tmp_path / "listening_supplement.json").write_text(
        json.dumps({"3": {"Level 1": rows, "Level 2": rows[:3]}})
    )
    monkeypatch.setattr(practice, "PRACTICE_DIR", tmp_path)
    monkeypatch.setattr(practice, "_part_practice_cache", {})
    monkeypatch.setattr(practice, "_part_stats_cache", {})
    monkeypatch.setattr(practice, "resolve_media_url",
                        lambda url: "" if "missing" in url else url)
    result = practice.get_cached_part_practice(3)["data_by_level"]
    assert list(result) == ["Level 1"]
    assert [q["id"] for q in result["Level 1"]] == ["existing", "valid-0", "valid-1", "valid-2"]
    assert practice._part_stats_cache[3]["by_level"]["Level 1"] == 4
    (tmp_path / "listening_supplement.json").unlink()
    assert [q["id"] for q in practice.get_cached_part_practice(3)["data_by_level"]["Level 1"]] == ["existing"]
    assert practice._part_stats_cache[3]["by_level"]["Level 1"] == 1


def test_grouped_pagination_does_not_repeat_passage_questions(monkeypatch):
    questions = [dict(id=f'q{i}', part=3, passage_id=f'p{i // 3}', question_number=i+1,
                      question_text='Question', correct_answer='A', options={'A':'one','B':'two','C':'three','D':'four'},
                      audio_url='', transcript='A short conversation.') for i in range(6)]
    monkeypatch.setattr(practice, 'get_cached_part_practice', lambda _: {'data_by_level': {'Level 1': questions}})
    monkeypatch.setattr(practice, '_part_stats_cache', {})
    first = practice.get_practice_by_part(3, page=1, limit=2, user=SimpleNamespace(role='vip', is_vip=True))
    second = practice.get_practice_by_part(3, page=2, limit=2, user=SimpleNamespace(role='vip', is_vip=True))
    assert len(first['questions']) == 3
    assert len(second['questions']) == 3
    assert {q['id'] for q in first['questions']}.isdisjoint(q['id'] for q in second['questions'])
    assert {q['id'] for q in first['questions'] + second['questions']} == {q['id'] for q in questions}


def test_missing_audio_is_not_replaced_with_unrelated_question(monkeypatch, tmp_path):
    import json
    question = dict(id='missing-source', part=2, audio_url='/missing-original.mp3')
    (tmp_path / 'part2_practice.json').write_text(json.dumps({'data_by_level': {'Level 1': [question]}}), encoding='utf-8')
    monkeypatch.setattr(practice, 'PRACTICE_DIR', tmp_path)
    monkeypatch.setattr(practice, '_part_practice_cache', {})
    monkeypatch.setattr(practice, '_part_stats_cache', {})
    monkeypatch.setattr(practice, 'resolve_media_url', lambda _: '')
    monkeypatch.setattr(practice, '_get_listening_fallback_pool', lambda _: [{'audio_url':'/unrelated.mp3'}])
    assert practice.get_cached_part_practice(2)['data_by_level']['Level 1'] == []
