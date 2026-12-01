import asyncio
import json
from collections import OrderedDict
from types import SimpleNamespace

import httpx
from fastapi.testclient import TestClient

import main
from routers import practice


def test_practice_response_reuses_render_and_checks_access_and_source(monkeypatch, tmp_path):
    monkeypatch.setattr(practice, "PRACTICE_DIR", tmp_path)
    monkeypatch.setattr(practice, "_part_practice_cache", {})
    monkeypatch.setattr(practice, "_part_stats_cache", {})
    monkeypatch.setattr(practice, "_practice_response_cache", OrderedDict())
    monkeypatch.setattr(practice, "_practice_response_bytes", 0)
    source = tmp_path / "part5_practice.json"

    def update_source(title):
        source.write_text(json.dumps({
            "title": title,
            "data_by_level": {"Level 3": [
                {"id": str(index), "question_text": f"Example {index}", "options": {"A": "Option"}}
                for index in range(10)
            ]},
        }), encoding="utf-8")

    update_source("Original")
    original_render = practice.get_practice_by_part
    renders = []

    def count_render(*args, **kwargs):
        renders.append(args)
        return original_render(*args, **kwargs)

    monkeypatch.setattr(practice, "get_practice_by_part", count_render)
    path = "/api/practice/part/5?level=3&limit=10"
    access = SimpleNamespace(role="student", profile=None)
    monkeypatch.setitem(main.app.dependency_overrides, practice.get_current_user_optional, lambda: access)

    async def get_concurrent():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app), base_url="http://testserver") as client:
            return await asyncio.gather(*(client.get(path, headers={"Accept-Encoding": "gzip"}) for _ in range(8)))

    responses = asyncio.run(get_concurrent())
    assert len(renders) == 1
    assert all(response.status_code == 200 and response.content == responses[0].content for response in responses)
    assert responses[0].headers["content-encoding"] == "gzip"
    assert responses[0].headers["cache-control"] == "private, no-store"
    assert len(responses[0].json()["questions"]) == 5

    client = TestClient(main.app)
    access.role = "vip"
    vip = client.get(path, headers={"Accept-Encoding": "*;q=1, gzip;q=0"})
    assert "content-encoding" not in vip.headers
    assert len(vip.json()["questions"]) == 10
    access.role = "student"
    assert client.get(path).json() == responses[0].json()
    assert client.get(path + "&page=2").status_code == 403

    update_source("New title")
    assert client.get(path).json()["title"] == "New title"
    practice.invalidate_part_cache(5)
    assert client.get(path).json()["title"] == "New title"


def test_practice_cache_respects_byte_budget(monkeypatch):
    monkeypatch.setattr(practice, "_practice_response_cache", OrderedDict())
    monkeypatch.setattr(practice, "_practice_response_bytes", 0)
    monkeypatch.setattr(practice, "_PRACTICE_RESPONSE_BUDGET", 10)
    for key in ("a", "b", "c"):
        assert practice._cached_practice_response(key, lambda: (b"12345", False))[0] == b"12345"
    assert list(practice._practice_response_cache) == ["b", "c"]
    assert practice._practice_response_bytes == 10
    practice._cached_practice_response("large", lambda: (b"too big to retain", False))
    assert list(practice._practice_response_cache) == ["b", "c"]


def test_unfiltered_practice_respects_subscription_even_after_vip_cache_warms(monkeypatch, tmp_path):
    monkeypatch.setattr(practice, "PRACTICE_DIR", tmp_path)
    monkeypatch.setattr(practice, "_part_practice_cache", {})
    monkeypatch.setattr(practice, "_part_stats_cache", {})
    source = tmp_path / "part5_practice.json"
    source.write_text(json.dumps({"data_by_level": {
        "Level 1": [{"id": "beginner", "question_text": "Free question", "options": {"A": "Free"}}],
        "Level 3": [{"id": "advanced", "question_text": "Advanced question", "options": {"A": "VIP"}}],
    }}), encoding="utf-8")
    learner = SimpleNamespace(role="vip", profile=None)
    monkeypatch.setitem(main.app.dependency_overrides, practice.get_current_user_optional, lambda: learner)
    client = TestClient(main.app)
    path = "/api/practice/part/5?limit=10"
    assert client.get(path).json()["total"] == 2
    learner.role = "student"
    assert [row["id"] for row in client.get(path).json()["questions"]] == ["beginner"]
    assert client.get(path + "&level=all").json()["total"] == 1
    assert client.get(path + "&metadata_only=true").json()["total"] == 2


def test_practice_http_payload_does_not_include_answer_or_explanation_fields(monkeypatch, tmp_path):
    monkeypatch.setattr(practice, "PRACTICE_DIR", tmp_path)
    monkeypatch.setattr(practice, "_part_practice_cache", {})
    monkeypatch.setattr(practice, "_part_stats_cache", {})
    (tmp_path / "part5_practice.json").write_text(json.dumps({"data_by_level": {"Level 1": [{
        "id": "safe-q", "question_text": "Choose", "options": {"A": "Yes", "B": "No"},
        "correct_answer": "A", "explanation_vi": "Secret explanation", "evidence": "Secret evidence",
        "transcript": "Secret transcript", "vietnamese_translation": "Secret translation",
    }]}}), encoding="utf-8")
    learner = SimpleNamespace(role="student", profile=None)
    monkeypatch.setitem(main.app.dependency_overrides, practice.get_current_user_optional, lambda: learner)
    response = TestClient(main.app).get("/api/practice/part/5?limit=1")
    assert response.status_code == 200
    question = response.json()["questions"][0]
    for field in ("correct_answer", "explanation", "explanation_vi", "evidence", "transcript", "vietnamese_translation"):
        assert field not in question

    client = TestClient(main.app)
    body = {"part": 5, "answers": {"safe-q": "B"}}
    assert client.post("/api/practice/check-answers", json=body).status_code == 401
    monkeypatch.setitem(main.app.dependency_overrides, practice.get_current_user, lambda: learner)
    result = client.post("/api/practice/check-answers", json=body)
    assert result.status_code == 200
    assert result.json()["results"]["safe-q"]["correct_answer"] == "A"
    assert result.json()["results"]["safe-q"]["explanation_vi"] == "Secret explanation"
    assert result.json()["results"]["safe-q"]["is_correct"] is False


def test_compact_practice_wire_format_preserves_full_passages(monkeypatch, tmp_path):
    monkeypatch.setattr(practice, "PRACTICE_DIR", tmp_path)
    monkeypatch.setattr(practice, "_part_practice_cache", {})
    monkeypatch.setattr(practice, "_part_stats_cache", {})
    rows = [
        {"id": str(index), "question_text": f"Question {index}", "options": {"A": "Option"},
         "passage_id": "double", "passage_text": "First document", "passage_text_2": "Second document"}
        for index in range(2)
    ]
    (tmp_path / "part7_practice.json").write_text(json.dumps({"data_by_level": {"Level 1": rows}}), encoding="utf-8")
    client = TestClient(main.app)
    url = "/api/practice/part/7?limit=1"
    assert client.get(url).status_code == 401
    assert client.get("/api/practice/reading?part=7").status_code == 401
    assert client.get("/api/practice/listening").status_code == 401
    metadata = client.get(url + "&metadata_only=true").json()
    learner = SimpleNamespace(role="student", profile=None)
    monkeypatch.setitem(main.app.dependency_overrides, practice.get_current_user_optional, lambda: learner)
    assert client.get("/api/practice/part/7?limit=5001").status_code == 422
    full = client.get(url).json()
    compact = client.get(url + "&compact=true").json()

    texts = compact.pop("passage_texts")
    assert len(texts) == len(set(texts))
    for row in compact["questions"] + compact["passages"]:
        for field in ("passage_text", "transcript"):
            if isinstance(row.get(field), int):
                row[field] = texts[row[field]]
        if "passages" in row:
            row["passages"] = [texts[value] if isinstance(value, int) else value for value in row["passages"]]
    assert compact["passages"][0]["questions"] == [0, 1]
    compact["passages"][0]["questions"] = compact["questions"]
    assert compact == full
    assert metadata == {**full, "questions": [], "passages": []}
