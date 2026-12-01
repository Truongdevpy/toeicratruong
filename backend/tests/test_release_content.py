import json

from fastapi.testclient import TestClient

import main
from release_content import catalog_problems


def test_readiness_requires_catalog_and_question_files(tmp_path, monkeypatch):
    bank = tmp_path / "web_ready"
    files = bank / "mock_tests"
    files.mkdir(parents=True)
    catalog = bank / "tests_catalog.json"
    monkeypatch.setattr(main, "DATA_DIR", tmp_path)
    monkeypatch.setattr(main, "health_check", lambda: {"status": "ok"})
    monkeypatch.setattr(main.tests, "get_catalog", lambda: [{"id": "sample"}])
    client = TestClient(main.app)

    assert client.get("/api/ready").status_code == 503
    catalog.write_text(json.dumps([{"id": "sample"}]), encoding="utf-8")
    missing = client.get("/api/ready")
    assert missing.status_code == 503
    assert missing.json()["code"] == "EXAM_CATALOG_INCOMPLETE"
    (files / "sample.json").write_text("{}", encoding="utf-8")
    assert client.get("/api/ready").status_code == 200


def test_catalog_rejects_paths_outside_mock_tests(tmp_path):
    bank = tmp_path / "web_ready"
    bank.mkdir()
    (bank / "tests_catalog.json").write_text(
        json.dumps([{"id": "test", "file_name": "../other.json"}]), encoding="utf-8"
    )
    assert catalog_problems(tmp_path) == ["catalog row 1: invalid question file"]


def test_catalog_matches_linux_filenames_and_runtime_id_lookup(tmp_path):
    bank = tmp_path / "web_ready"
    files = bank / "mock_tests"
    files.mkdir(parents=True)
    (files / "Sample.json").write_text("{}", encoding="utf-8")
    catalog = bank / "tests_catalog.json"
    catalog.write_text(json.dumps([
        {"id": "exam", "file_name": "sample.json"},
        {"id": "EXAM", "file_name": "Sample.json"},
    ]), encoding="utf-8")

    assert catalog_problems(tmp_path) == [
        "catalog row 1: question file unavailable (sample.json)",
        "catalog row 2: duplicate exam ID",
    ]
    catalog.write_text('[{"id":"exam","file_name":"Sample.json"}]', encoding="utf-8")
    assert catalog_problems(tmp_path) == []
