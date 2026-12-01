import os
import sqlite3
from contextlib import closing
from datetime import datetime
from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

import sqlite_backup
from routers import admin


def test_concurrent_admin_backup_returns_retryable_response(tmp_path, monkeypatch):
    from database import engine

    source = tmp_path / "platform.db"
    with closing(sqlite3.connect(source)) as database:
        database.execute("CREATE TABLE test_backup (id INTEGER)")

    monkeypatch.setattr(engine, "url", engine.url.set(database=str(source)))
    monkeypatch.setenv("SQLITE_BACKUP_DIR", str(tmp_path / "backups"))
    app = FastAPI()
    app.include_router(admin.router)
    app.dependency_overrides[admin.require_admin] = lambda: SimpleNamespace(id=1)
    client = TestClient(app)
    endpoint = "/api/admin/system/backup-archive"

    with sqlite_backup._backup_lock:
        busy = client.get(endpoint)
        assert busy.status_code == 503
        assert busy.json()["code"] == "BACKUP_IN_PROGRESS"
        assert busy.headers["Retry-After"] == "5"
        assert busy.headers["Cache-Control"] == "no-store"
        assert not sqlite_backup.backup_directory().exists()

    ready = client.get(endpoint)
    assert ready.status_code == 200
    assert ready.content.startswith(b"PK\x03\x04")
    archives = list(sqlite_backup.backup_directory().glob(sqlite_backup.BACKUP_PATTERN))
    assert len(archives) == 1
    if os.name != "nt":
        assert archives[0].stat().st_mode & 0o777 == 0o600


def test_backup_interval_reports_invalid_configuration(monkeypatch):
    monkeypatch.setenv("SQLITE_BACKUP_INTERVAL_HOURS", "daily")
    with pytest.raises(ValueError, match="SQLITE_BACKUP_INTERVAL_HOURS"):
        sqlite_backup.backup_interval_seconds()
    monkeypatch.setenv("SQLITE_BACKUP_INTERVAL_HOURS", "24")
    assert sqlite_backup.backup_interval_seconds() == 86400


def test_archive_names_and_retention_survive_a_frozen_clock(tmp_path, monkeypatch):
    class FrozenClock(datetime):
        @classmethod
        def now(cls, tz=None):
            return cls(2026, 11, 28, tzinfo=tz)

    monkeypatch.setattr(sqlite_backup, "datetime", FrozenClock)
    monkeypatch.setenv("SQLITE_BACKUP_DIR", str(tmp_path / "backups"))
    source = tmp_path / "platform.db"
    with closing(sqlite3.connect(source)) as database:
        database.execute("CREATE TABLE test_backup (id INTEGER)")

    names = []
    for _ in range(8):
        stream, _ = sqlite_backup.open_backup_archive(source, tmp_path / "missing-catalog.json")
        with stream:
            names.append(stream.name)

    assert names == sorted(set(names))
    retained = sqlite_backup.backup_directory().glob(sqlite_backup.BACKUP_PATTERN)
    assert sorted(str(path) for path in retained) == names[1:]


def test_preflight_detects_read_only_existing_database_and_journal(tmp_path, monkeypatch):
    from pathlib import Path

    from production_content import verify_storage

    database = tmp_path / "platform.db"
    journal = tmp_path / "platform.db-wal"
    for path in (database, journal):
        path.write_bytes(b"intact fixture")
    open_file = Path.open

    def open_read_only(path, mode="r", *args, **kwargs):
        if path in (database, journal) and mode == "r+b":
            raise PermissionError("read-only fixture")
        return open_file(path, mode, *args, **kwargs)

    monkeypatch.setattr(Path, "open", open_read_only)
    errors = verify_storage(tmp_path / "content", database, tmp_path / "backups")
    assert len(errors) == 2
    assert str(database) in errors[0] and str(journal) in errors[1]
    assert database.read_bytes() == journal.read_bytes() == b"intact fixture"
