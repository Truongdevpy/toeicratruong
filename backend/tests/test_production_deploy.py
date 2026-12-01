import logging
import json
from pathlib import Path
import re
import sqlite3
import zipfile
from contextlib import closing
from logging.handlers import RotatingFileHandler
from threading import Event

import pytest
from sqlalchemy.engine import URL
from sqlalchemy.exc import OperationalError

from production_logging import configure_file_logging
from public_urls import public_base_url
from services.email_service import password_reset_url
from sqlite_backup import BACKUP_PATTERN, _backup_if_due, open_backup_archive, sqlite_file


def test_production_storage_probes_write_and_leave_no_files(tmp_path):
    from production_content import verify_storage

    content = tmp_path / "content"
    database = tmp_path / "state" / "platform.db"
    backups = tmp_path / "backups"
    assert verify_storage(content, database, backups) == []
    assert (content / "media" / "avatars").is_dir()
    assert (content / "web_ready" / "mock_tests").is_dir()
    assert database.parent.is_dir() and backups.is_dir()
    assert not any(path.is_file() for path in tmp_path.rglob("*"))


def test_production_storage_reports_mount_paths_where_creation_or_writing_fails(tmp_path, monkeypatch):
    import production_content

    content = tmp_path / "content"
    database = tmp_path / "state" / "platform.db"
    backups = tmp_path / "backups"
    backups.write_text("existing file", encoding="utf-8")
    open_probe = production_content.TemporaryFile

    def probe(*, dir):
        if dir == content / "media" / "avatars":
            raise PermissionError("read-only fixture")
        return open_probe(dir=dir)

    monkeypatch.setattr(production_content, "TemporaryFile", probe)
    errors = production_content.verify_storage(content, database, backups)
    assert len(errors) == 2
    assert "avatars" in errors[0] and "PermissionError" in errors[0]
    assert "backups" in errors[1]
    assert backups.read_text(encoding="utf-8") == "existing file"


def test_production_content_rejects_empty_parts_and_missing_catalog_files(tmp_path, monkeypatch):
    from production_content import practice, tests, verify_content

    web_ready = tmp_path / "web_ready"
    mock_tests = web_ready / "mock_tests"
    mock_tests.mkdir(parents=True)
    catalog = web_ready / "tests_catalog.json"
    catalog.write_text(json.dumps([{"id": "test-01"}]), encoding="utf-8")
    monkeypatch.setattr(tests, "CATALOG_PATH", catalog)
    monkeypatch.setattr(tests, "DATA_DIR", tmp_path)
    monkeypatch.setattr(tests, "MOCK_DIR", mock_tests)
    monkeypatch.setattr(practice, "get_cached_part_practice", lambda part: (
        {"data_by_level": {"Level 1": [{}]}} if part != 3 else None
    ))

    _, errors = verify_content()
    assert any("test-01.json" in error for error in errors)
    assert any("Part 3" in error for error in errors)

    (mock_tests / "test-01.json").write_text("{}", encoding="utf-8")
    monkeypatch.setattr(practice, "get_cached_part_practice", lambda part: {"data_by_level": {"Level 1": [{}]}})

    def runtime_catalog(*, force_reload, use_disk_cache):
        assert force_reload and not use_disk_cache
        return [{"id": "test-01", "test_type": "lr_full", "parts": list(range(1, 8))}]

    monkeypatch.setattr(tests, "get_catalog", runtime_catalog)
    checks, errors = verify_content()
    assert len(checks) == 8 and not errors


def test_nginx_routes_cover_app_pages_and_reject_unknown_urls():
    root = Path(__file__).resolve().parents[2]
    app = (root / "frontend/src/App.tsx").read_text(encoding="utf-8")
    nginx = (root / "deploy/nginx.conf").read_text(encoding="utf-8")
    routes = nginx.split("map $uri $spa_route {", 1)[1].split("}", 1)[0]
    patterns = re.findall(r"^\s*~\*(\S+)\s+1;", routes, flags=re.M)
    assert patterns
    matches = lambda path: any(re.match(pattern, path, re.I) for pattern in patterns)
    case_paths = re.findall(r"case '(/[^']*)':", app)
    assert case_paths and all(matches(path) for path in case_paths)
    assert all(matches(path) for path in ("/admin/queue", "/mock-tests/ets-1", "/ref/demo", "/practice/listening/part1"))
    assert not any(matches(path) for path in ("/audit-missing", "/mock-tests/id/other", "/practice/listening-missing"))
    assert "try_files $uri $uri/ @spa;" in nginx
    assert "error_page 404 /seo-pages/spa.html;" in nginx
    assert "if ($spa_route = 0) { return 404; }" in nginx


def test_readiness_reports_database_failure_and_recovers(monkeypatch):
    from fastapi.testclient import TestClient
    import main

    client = TestClient(main.app)
    assert client.get("/api/health").status_code == 200
    def unavailable():
        raise OperationalError(None, None, OSError("sensitive diagnostic"))

    with monkeypatch.context() as patched:
        patched.setattr(main.engine, "connect", unavailable)
        response = client.get("/api/health")
        assert response.status_code == 503
        assert response.json() == {"status": "unavailable", "code": "DATABASE_UNAVAILABLE"}

    assert client.get("/api/health").status_code == 200


def test_readiness_requires_a_catalog_with_playable_exams(tmp_path, monkeypatch):
    from fastapi.testclient import TestClient
    import main

    client = TestClient(main.app)
    monkeypatch.setattr(main, "DATA_DIR", tmp_path)
    monkeypatch.setattr(main.tests, "get_catalog", lambda: [])
    assert client.get("/api/health").status_code == 200
    assert client.get("/api/ready").json()["code"] == "EXAM_CATALOG_INCOMPLETE"
    catalog_dir = tmp_path / "web_ready"
    (catalog_dir / "mock_tests").mkdir(parents=True)
    (catalog_dir / "tests_catalog.json").write_text('[{"id":"fixture-exam"}]', encoding="utf-8")
    (catalog_dir / "mock_tests/fixture-exam.json").write_text('{}', encoding="utf-8")
    blocked = client.get("/api/ready")
    assert blocked.status_code == 503
    assert blocked.json()["code"] == "EXAM_CATALOG_UNAVAILABLE"
    monkeypatch.setattr(main.tests, "get_catalog", lambda: [{"id": "fixture-exam"}])
    assert client.get("/api/ready").status_code == 200


def test_admin_archive_includes_committed_wal_and_prunes_to_seven(tmp_path, monkeypatch):
    source = tmp_path / "database #1.db"
    directory = tmp_path / "backups"
    catalog = tmp_path / "tests_catalog.json"
    catalog.write_text("[]", encoding="utf-8")
    monkeypatch.setenv("SQLITE_BACKUP_DIR", str(directory))

    with closing(sqlite3.connect(source)) as live:
        live.execute("PRAGMA journal_mode=WAL")
        live.execute("CREATE TABLE entries (value TEXT)")
        live.execute("INSERT INTO entries VALUES ('committed')")
        live.commit()
        live.execute("INSERT INTO entries VALUES ('pending')")
        assert source.with_name(source.name + "-wal").stat().st_size > 0

        for _ in range(8):
            stream, size = open_backup_archive(source, catalog)
            with stream, zipfile.ZipFile(stream) as bundle:
                assert size > 0
                assert bundle.read("tests_catalog.json") == b"[]"
                bundle.extract("platform.db", tmp_path)

        with closing(sqlite3.connect(tmp_path / "platform.db")) as restored:
            assert restored.execute("PRAGMA integrity_check").fetchall() == [("ok",)]
            assert restored.execute("SELECT value FROM entries").fetchall() == [("committed",)]
        assert live.execute("SELECT COUNT(*) FROM entries").fetchone() == (2,)
        assert len(list(directory.glob(BACKUP_PATTERN))) == 7


def test_scheduled_backup_skips_recent_archive_and_keeps_archive_on_failure(tmp_path, monkeypatch):
    source = tmp_path / "live.db"
    directory = tmp_path / "backups"
    catalog = tmp_path / "missing-catalog.json"
    monkeypatch.setenv("SQLITE_BACKUP_DIR", str(directory))
    with closing(sqlite3.connect(source)) as connection:
        connection.execute("CREATE TABLE entry (id INTEGER)")
    _backup_if_due(source, catalog, 3600, Event())
    _backup_if_due(source, catalog, 3600, Event())
    archives = list(directory.glob(BACKUP_PATTERN))
    assert len(archives) == 1
    with pytest.raises(sqlite3.OperationalError):
        open_backup_archive(tmp_path / "missing.db", catalog)
    assert list(directory.iterdir()) == archives
    assert sqlite_file(URL.create("sqlite", database=str(source))) == source
    assert sqlite_file(URL.create("sqlite", database=":memory:")) is None
    assert sqlite_file(URL.create("postgresql", database="platform")) is None


def test_production_log_captures_app_events_and_rotates(tmp_path, monkeypatch):
    path = tmp_path / "app.log"
    monkeypatch.setenv("APP_LOG_FILE", str(path))
    root = logging.getLogger()
    previous_level = root.level
    configure_file_logging()
    configure_file_logging()
    handlers = [handler for handler in root.handlers
                if isinstance(handler, RotatingFileHandler) and handler.baseFilename == str(path)]
    assert len(handlers) == 1
    handler = handlers[0]
    try:
        assert handler.maxBytes == 5 * 1024 * 1024
        assert handler.backupCount == 4
        handler.maxBytes = 200
        for _ in range(8):
            logging.getLogger("main").error("HTTP 500 %s", "x" * 130)
        assert len(list(tmp_path.glob("app.log*"))) == 5
        handler.maxBytes = 10000
        logging.getLogger("security").info("ADMIN_MANUAL_APPROVE_PAYMENT payment_id=7")
        logging.getLogger("gemini_pool").warning("Gemini connection failed")
        logging.getLogger("httpx").error("provider URL has a private query value")
        contents = path.read_text(encoding="utf-8")
        assert "HTTP 500" in contents
        assert "ADMIN_MANUAL_APPROVE_PAYMENT" in contents
        assert "Gemini connection failed" in contents
        assert "private query value" not in contents
    finally:
        root.removeHandler(handler)
        root.setLevel(previous_level)
        handler.close()


def test_email_and_public_urls_use_configured_origins(monkeypatch):
    monkeypatch.setenv("FRONTEND_URL", "https://learn.example.test/")
    monkeypatch.setenv("PUBLIC_BASE_URL", "https://api.example.test/")
    assert public_base_url() == "https://api.example.test"
    assert password_reset_url("a+b@example.test", "opaque") == (
        "https://learn.example.test/reset-password#email=a%2Bb%40example.test&token=opaque"
    )
