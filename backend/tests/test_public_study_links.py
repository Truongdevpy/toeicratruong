from public_study_id import public_study_id
from routers import dictation, sw, tests as mock_tests


def test_mock_alias_uses_the_original_catalog_entry_and_file(monkeypatch, tmp_path):
    internal_id = "dau_crack-toeic-vol-3-test-04"
    alias = "bai-a221dad2082db233"
    path = tmp_path / f"{internal_id}.json"
    path.write_text("{}", encoding="utf-8")
    monkeypatch.setattr(mock_tests, "MOCK_DIR", tmp_path)
    monkeypatch.setattr(mock_tests, "get_catalog", lambda: [{"id": internal_id}])
    assert public_study_id(internal_id) == alias
    assert mock_tests.find_test_file(alias) == mock_tests.find_test_file(internal_id) == path


def test_writing_shadowing_and_dictation_links_keep_existing_ids(monkeypatch):
    test_id = "dau_wr_sw-t04"
    lesson_id = "study4_shadowing_04"
    set_id = "study4_200_part2"
    monkeypatch.setattr(sw, "get_sw_data", lambda: {"writing_tests": [{"id": test_id}]})
    monkeypatch.setattr(sw, "get_shadowing_data", lambda: {"lessons": [{"id": lesson_id}]})
    monkeypatch.setattr(dictation, "get_sets", lambda: [{"id": set_id}])
    monkeypatch.setattr(dictation, "get_challenges", lambda: [{"set_id": set_id, "full_sentence": "Example."}])
    assert sw.get_sw_test_detail(public_study_id(test_id)) == sw.get_sw_test_detail(test_id)
    assert sw.get_shadowing_lesson_detail(public_study_id(lesson_id)) == {"id": lesson_id}
    assert dictation.get_dictation_set_items(public_study_id(set_id)) == dictation.get_dictation_set_items(set_id)


def test_public_catalogs_do_not_expose_source_ids(monkeypatch):
    monkeypatch.setattr(mock_tests, "get_catalog", lambda: [{"id": "dau_crack-toeic-vol-3-test-04", "name": "Test 04"}])
    from fastapi.testclient import TestClient
    from main import app
    listing = TestClient(app).get("/api/tests?limit=10").json()
    assert listing["tests"][0]["id"] == public_study_id("dau_crack-toeic-vol-3-test-04")
    assert "file_name" not in listing["tests"][0]
    monkeypatch.setattr(sw, "get_sw_data", lambda: {"ets_speaking_tests": [{"id": "dau_wr_sw-t04"}], "writing_tests": []})
    assert sw.list_sw_tests()["tests"][0]["id"] == public_study_id("dau_wr_sw-t04")
    monkeypatch.setattr(dictation, "get_sets", lambda: [{"id": "study4_200_part2", "part": 2, "collection": "all"}])
    assert dictation.list_dictation_sets()["sets"][0]["id"] == public_study_id("study4_200_part2")
