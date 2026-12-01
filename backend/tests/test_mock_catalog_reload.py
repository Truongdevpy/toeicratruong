import json
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from routers import tests as tests_router


def configure_catalog(monkeypatch, tmp_path):
    catalog = tmp_path / "tests_catalog.json"
    mocks = tmp_path / "mock_tests"
    mocks.mkdir()
    for name in ("first", "second"):
        (mocks / f"{name}.json").write_text(json.dumps({"questions": [{"part": 5}]}), encoding="utf-8")
    monkeypatch.setattr(tests_router, "CATALOG_PATH", catalog)
    monkeypatch.setattr(tests_router, "MOCK_DIR", mocks)
    monkeypatch.setattr(tests_router, "CATALOG_CACHE_FILE", tmp_path / ".catalog_verified_cache.json")
    monkeypatch.setattr(tests_router, "_catalog_cache", None)
    monkeypatch.setattr(tests_router, "_test_file_cache", {})
    if hasattr(tests_router, "_catalog_cache_signature"):
        monkeypatch.setattr(tests_router, "_catalog_cache_signature", None)
    return catalog


def test_production_rechecks_audio_after_replacing_the_mounted_library(monkeypatch, tmp_path):
    catalog = configure_catalog(monkeypatch, tmp_path)
    catalog.write_text(json.dumps([{"id": "first"}]), encoding="utf-8")
    (tests_router.MOCK_DIR / "first.json").write_text(
        json.dumps({"questions": [{"part": 3, "local_audio": "/media/clips/32-34.mp3"}]}), encoding="utf-8"
    )
    monkeypatch.setenv("ENVIRONMENT", "development")
    monkeypatch.setattr(tests_router, "resolve_media_url", lambda _url: "")
    assert tests_router.get_catalog() == []
    stale_cache = tests_router.CATALOG_CACHE_FILE.read_bytes()

    tests_router.invalidate_test_cache()
    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.setattr(tests_router, "resolve_media_url", lambda url: url)
    assert [row["id"] for row in tests_router.get_catalog()] == ["first"]
    assert tests_router.CATALOG_CACHE_FILE.read_bytes() == stale_cache


def test_string_listening_part_requires_audio_and_opens_with_a_numeric_part(monkeypatch, tmp_path):
    catalog = configure_catalog(monkeypatch, tmp_path)
    row = {"id": "first", "file_name": "first.json"}
    catalog.write_text(json.dumps([row]), encoding="utf-8")
    question_file = tests_router.MOCK_DIR / row["file_name"]
    question_file.write_text(json.dumps({"questions": [{"part": "3"}]}), encoding="utf-8")
    stamp = question_file.stat()
    tests_router.CATALOG_CACHE_FILE.write_text(json.dumps({
        row["file_name"]: {"mtime_ns": stamp.st_mtime_ns, "size": stamp.st_size, "cached_entry": row},
    }), encoding="utf-8")
    monkeypatch.setenv("ENVIRONMENT", "development")
    monkeypatch.setattr(tests_router, "resolve_media_url", lambda url: url)
    assert tests_router.get_catalog() == []

    audio = "/media/clips/32-34.mp3"
    question_file.write_text(json.dumps({"questions": [{"part": "3", "local_audio": audio}]}), encoding="utf-8")
    tests_router.invalidate_test_cache("first")
    assert tests_router.get_catalog()[0]["parts"] == [3]
    monkeypatch.setattr(tests_router, "is_user_vip_active", lambda _user: True)
    monkeypatch.setattr(tests_router, "_record_test_view_once", lambda *_args: False)
    detail = tests_router.get_test_detail("first", duration=10, user=object(), db=None)
    assert detail["questions"][0]["part"] == 3
    assert detail["questions"][0]["section"] == "listening"
    assert detail["questions"][0]["audio_url"] == audio


def test_catalog_external_atomic_replace_refreshes_cached_rows(monkeypatch, tmp_path):
    catalog = configure_catalog(monkeypatch, tmp_path)
    catalog.write_text(json.dumps([{"id": "first"}]), encoding="utf-8")
    assert [row["id"] for row in tests_router.get_catalog()] == ["first"]

    replacement = tmp_path / "new_catalog.json"
    replacement.write_text(json.dumps([{"id": "second"}]), encoding="utf-8")
    original_stat = catalog.stat()
    os.utime(replacement, ns=(original_stat.st_atime_ns, original_stat.st_mtime_ns + 1_000_000))
    replacement.replace(catalog)

    assert [row["id"] for row in tests_router.get_catalog()] == ["second"]


def test_catalog_cache_keeps_metadata_for_each_row_across_restarts(monkeypatch, tmp_path):
    catalog = configure_catalog(monkeypatch, tmp_path)
    first = {"id": "first", "file_name": "first.json", "name": "Old title"}
    second = {"id": "second", "file_name": "first.json", "name": "Other label"}
    catalog.write_text(json.dumps([first, second]), encoding="utf-8")
    monkeypatch.setenv("ENVIRONMENT", "development")
    assert [(row["id"], row["name"]) for row in tests_router.get_catalog()] == [
        ("first", "Old title"), ("second", "Other label"),
    ]
    first["name"] = "New title"
    catalog.write_text(json.dumps([first, second]), encoding="utf-8")
    assert [(row["id"], row["name"]) for row in tests_router.get_catalog(force_reload=True)] == [
        ("first", "New title"), ("second", "Other label"),
    ]
    tests_router.invalidate_test_cache()
    assert [(row["id"], row["name"]) for row in tests_router.get_catalog()] == [
        ("first", "New title"), ("second", "Other label"),
    ]


def test_catalog_uses_same_listening_clip_as_exam_detail(monkeypatch, tmp_path):
    catalog = configure_catalog(monkeypatch, tmp_path)
    catalog.write_text(json.dumps([{"id": "first"}]), encoding="utf-8")
    full_recording = "/media/clips/custom-recording.mp3"
    passage_clip = "/media/clips/part3-questions-32-34.mp3"
    data = {
        "meta": {"overall_audio": full_recording},
        "questions": [{"part": 3, "passage_id": "group", "local_audio": full_recording}],
        "passages": [{"id": "group", "local_audio": passage_clip}],
    }
    question_file = tests_router.MOCK_DIR / "first.json"
    question_file.write_text(json.dumps(data), encoding="utf-8")
    monkeypatch.setattr(tests_router, "resolve_media_url", lambda url: url)
    assert tests_router.get_catalog(use_disk_cache=False) == []

    data["questions"][0].pop("local_audio")
    question_file.write_text(json.dumps(data), encoding="utf-8")
    tests_router.invalidate_test_cache("first")
    assert tests_router.get_catalog(use_disk_cache=False)[0]["parts"] == [3]
    monkeypatch.setattr(tests_router, "is_user_vip_active", lambda _user: True)
    monkeypatch.setattr(tests_router, "_record_test_view_once", lambda *_args: False)
    detail = tests_router.get_test_detail("first", duration=10, user=object(), db=None)
    assert detail["overall_audio"] == full_recording
    assert detail["questions"][0]["audio_url"] == passage_clip


def test_catalog_missing_then_created_is_loaded_without_force_reload(monkeypatch, tmp_path):
    catalog = configure_catalog(monkeypatch, tmp_path)
    assert tests_router.get_catalog() == []
    catalog.write_text(json.dumps([{"id": "first"}]), encoding="utf-8")
    assert [row["id"] for row in tests_router.get_catalog()] == ["first"]


def test_explicit_catalog_backing_file_precedes_legacy_id_file(monkeypatch, tmp_path):
    catalog = configure_catalog(monkeypatch, tmp_path)
    legacy = tests_router.MOCK_DIR / "first.json"
    before = legacy.read_bytes()
    fresh = tests_router.MOCK_DIR / "first__master.json"
    fresh.write_text(json.dumps({"questions": [{"part": 5, "id": "fresh-question"}]}), encoding="utf-8")
    catalog.write_text(json.dumps([{"id": "first", "test_id": "source-first", "file_name": fresh.name}]), encoding="utf-8")

    assert tests_router.find_test_file("first") == fresh
    assert tests_router.find_test_file("source-first") == fresh
    assert legacy.read_bytes() == before


def test_catalog_unsafe_backing_file_keeps_safe_legacy_fallback(monkeypatch, tmp_path):
    catalog = configure_catalog(monkeypatch, tmp_path)
    (tmp_path / "outside.json").write_text("{}", encoding="utf-8")
    catalog.write_text(json.dumps([{"id": "first", "file_name": "../outside.json"}]), encoding="utf-8")
    assert tests_router.find_test_file("first") == tests_router.MOCK_DIR / "first.json"
