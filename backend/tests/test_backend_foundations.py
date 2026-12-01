from contextlib import closing
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
import sqlite3

from fastapi.testclient import TestClient
from fastapi.routing import APIRoute
import httpx
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

import ai_key_metrics
from auth import create_access_token, require_admin
from gemini_pool import AI_UNAVAILABLE_MESSAGE, GeminiKeyTracker, GeminiPoolService
from main import app
from database import engine as app_engine


def _dependency_includes(dependant, dependency):
    return dependant.call is dependency or any(
        _dependency_includes(child, dependency) for child in dependant.dependencies
    )


def test_sqlite_connections_keep_required_pragmas_and_indexes():
    if app_engine.dialect.name != "sqlite":
        pytest.skip("SQLite integration check")
    with app_engine.connect() as first, app_engine.connect() as second:
        for conn in (first, second):
            assert conn.exec_driver_sql("PRAGMA journal_mode").scalar().lower() == "wal"
            assert conn.exec_driver_sql("PRAGMA synchronous").scalar() == 1
            assert conn.exec_driver_sql("PRAGMA busy_timeout").scalar() == 5000
            assert conn.exec_driver_sql("PRAGMA foreign_keys").scalar() == 1
            assert "ix_question_attempts_user_part_created_at" in {
                row[1] for row in conn.exec_driver_sql("PRAGMA index_list(question_attempts)")
            }


def test_supplements_load_individual_parts_and_detect_source_updates(tmp_path):
    import json
    from routers.practice import _load_practice_supplement

    path = tmp_path / "master_practice_supplement.json"
    bank = {"1": {"Level 1": [{"question": "Line one\n  \"2\": {"}]}, "7": {"Level 8": [{"id": "seven"}]}}
    path.write_text(json.dumps(bank, indent=2), encoding="utf-8")
    with ThreadPoolExecutor(max_workers=2) as workers:
        assert list(workers.map(lambda part: _load_practice_supplement(path, part), (1, 7))) == [bank["1"], bank["7"]]
    path.write_text(json.dumps({"7": {"Level 8": [{"id": "replaced"}]}}), encoding="utf-8")
    assert _load_practice_supplement(path, 7)["Level 8"][0]["id"] == "replaced"
    assert _load_practice_supplement(path, 1) == {}


def test_every_admin_route_requires_admin_and_errors_keep_status_and_headers():
    routes = [route for route in app.routes if isinstance(route, APIRoute) and route.path.startswith("/api/admin/")]
    assert routes
    assert all(_dependency_includes(route.dependant, require_admin) for route in routes)
    client = TestClient(app)
    missing = client.get("/api/admin/metrics")
    assert missing.status_code == 401
    assert missing.headers["www-authenticate"] == "Bearer"
    assert missing.json()["code"] == "UNAUTHORIZED"

    expired = create_access_token({"sub": "1"}, expires_delta=timedelta(seconds=-60))
    response = client.get("/api/admin/metrics", headers={"Authorization": f"Bearer {expired}"})
    assert response.status_code == 401
    assert response.json()["code"] == "UNAUTHORIZED"
    assert client.get("/api/unknown-path").json()["code"] == "NOT_FOUND"
    validation = client.get("/api/mock-tests?limit=0")
    assert validation.status_code == 422
    assert validation.json()["code"] == "UNPROCESSABLE_ENTITY"
    assert all("input" not in error for error in validation.json()["detail"])


def test_static_media_cors_range_and_safe_types(tmp_path):
    from main import CORSStaticFiles
    from fastapi import FastAPI

    (tmp_path / "speech.mp3").write_bytes(b"sample audio" * 200)
    (tmp_path / "cache").mkdir()
    (tmp_path / "cache" / "picture.webp").write_bytes(b"cached image fixture")
    (tmp_path / "metadata.json").write_text("{}")
    server = FastAPI()
    server.mount("/media", CORSStaticFiles(directory=tmp_path))
    client = TestClient(server)
    response = client.get("/media/speech.mp3", headers={
        "Origin": "http://localhost:5173", "Range": "bytes=0-5",
    })
    assert response.status_code == 206
    assert response.content == b"sample"
    assert response.headers["access-control-allow-origin"] == "*"
    assert response.headers["cache-control"] == "public, max-age=604800"
    full = client.get("/media/speech.mp3")
    assert full.headers["cache-control"] == response.headers["cache-control"]
    revalidated = client.get("/media/speech.mp3", headers={"If-None-Match": full.headers["etag"]})
    assert revalidated.status_code == 304
    assert revalidated.headers["cache-control"] == full.headers["cache-control"]
    assert client.get("/media/cache/picture.webp").headers["cache-control"] == "public, max-age=31536000, immutable"
    assert client.get("/media/metadata.json").status_code == 403
    assert client.get("/media/subdir/%2e%2e/speech.mp3").status_code == 403
    assert client.get("/media/missing.mp3").status_code == 404


def test_gzip_compresses_text_and_json_but_keeps_media_and_ranges_raw(tmp_path):
    from main import CORSStaticFiles, TextGZipMiddleware
    from fastapi import FastAPI
    from fastapi.responses import PlainTextResponse

    (tmp_path / "exam.mp3").write_bytes(b"a" * 2500)
    server = FastAPI()
    server.add_middleware(TextGZipMiddleware, minimum_size=1000)
    server.mount("/media", CORSStaticFiles(directory=tmp_path))
    server.get("/long")(lambda: {"title": "x" * 2000})
    server.get("/text")(lambda: PlainTextResponse("a" * 1000))
    server.get("/short")(lambda: {"title": "x" * 700})
    client = TestClient(server, headers={"Accept-Encoding": "gzip"})
    assert client.get("/long").headers["content-encoding"] == "gzip"
    assert client.get("/text").headers["content-encoding"] == "gzip"
    assert "content-encoding" not in client.get("/short").headers
    assert "content-encoding" not in client.get("/media/exam.mp3").headers
    partial = client.get("/media/exam.mp3", headers={"Range": "bytes=0-1999"})
    assert partial.status_code == 206
    assert "content-encoding" not in partial.headers
    assert len(partial.content) == 2000


@pytest.mark.parametrize("provider", ["gemini", "groq"])
def test_ai_pool_rotates_keys_and_persists_only_safe_outcomes(provider, tmp_path, monkeypatch):
    db_file = tmp_path / "key-metrics.db"
    engine = create_engine(f"sqlite:///{db_file.as_posix()}")
    ai_key_metrics.AIKeyMetric.__table__.create(engine)
    monkeypatch.setattr(ai_key_metrics, "SessionLocal", sessionmaker(bind=engine))
    monkeypatch.setattr(GeminiPoolService, "_load_all_keys", lambda self: None)
    pool = GeminiPoolService(persist_metrics=True)
    pool.primary_provider = provider
    keys = ["rate-limit-secret", "unauthorized-secret", "forbidden-secret", "timeout-secret", "working-secret"]
    pool.trackers_by_provider[provider] = [GeminiKeyTracker(key, provider) for key in keys]
    calls = []

    class FakeClient:
        def __init__(self, timeout):
            assert 0 < timeout <= 8

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, url, **kwargs):
            calls.append(url)
            if len(calls) == 4:
                raise httpx.ReadTimeout(keys[3])
            if len(calls) < 4:
                return httpx.Response([429, 401, 403][len(calls) - 1], json={"error": keys[len(calls) - 1]})
            return httpx.Response(200, json={
                "candidates": [{"content": {"parts": [{"text": "ok"}]}}],
                "choices": [{"message": {"content": "ok"}}],
            })

    monkeypatch.setattr("gemini_pool.httpx.Client", FakeClient)
    assert pool.generate_content("system", "prompt")["text"] == "ok"
    assert len(calls) == len(keys)
    assert all(not tracker.is_available for tracker in pool.trackers_by_provider[provider][:-1])

    restarted = GeminiPoolService(persist_metrics=True)
    restarted.trackers_by_provider[provider] = [GeminiKeyTracker(key, provider) for key in keys]
    status = restarted.get_provider_keys_status(provider)
    assert [row["error_count"] for row in status] == [1, 1, 1, 1, 0]
    assert [row["success_count"] for row in status] == [0, 0, 0, 0, 1]
    assert [row["last_error"] for row in status] == ["HTTP_429", "HTTP_401", "HTTP_403", "TIMEOUT", None]
    with closing(sqlite3.connect(db_file)) as connection:
        assert all(len(row[0]) == 64 for row in connection.execute("SELECT fingerprint FROM ai_key_metrics"))
    assert all(key.encode() not in db_file.read_bytes() for key in keys)
    assert GeminiPoolService().generate_content("system", "prompt")["error"] == AI_UNAVAILABLE_MESSAGE
    engine.dispose()
