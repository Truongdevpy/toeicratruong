"""Atomic, WAL-aware backups shared by Admin downloads and the periodic worker."""

import argparse
import logging
import os
import sqlite3
import time
import zipfile
from contextlib import closing, contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Event, Lock, Thread

from sqlalchemy.engine import URL


logger = logging.getLogger(__name__)
BACKUP_LIMIT = 7
BACKUP_PATTERN = "platform-????????T??????.??????Z.zip"
BACKUP_TIMESTAMP_FORMAT = "platform-%Y%m%dT%H%M%S.%fZ.zip"
_backup_lock = Lock()


class BackupInProgressError(RuntimeError):
    """A manual or scheduled backup already holds the archive lock."""


def backup_interval_seconds() -> int:
    try:
        return int(os.getenv("SQLITE_BACKUP_INTERVAL_HOURS", "0")) * 3600
    except ValueError as error:
        raise ValueError("SQLITE_BACKUP_INTERVAL_HOURS must be a whole number of hours.") from error


def backup_directory() -> Path:
    value = os.getenv("SQLITE_BACKUP_DIR", "").strip()
    return Path(value) if value else Path(__file__).resolve().parent / "backups"


def sqlite_file(url: URL) -> Path | None:
    if url.get_backend_name() != "sqlite" or not url.database or url.database == ":memory:":
        return None
    if url.database.startswith("file:"):
        return None  # Production uses a regular filesystem path, not a SQLite URI.
    return Path(os.path.abspath(url.database))


def _write_snapshot(source: Path, snapshot: Path, stop: Event | None) -> None:
    deadline = time.monotonic() + 60

    def check_progress(status, remaining, total):
        if (stop is not None and stop.is_set()) or time.monotonic() > deadline:
            raise TimeoutError("SQLite backup interrupted or timed out")

    with closing(sqlite3.connect(f"{source.as_uri()}?mode=ro", uri=True, timeout=5)) as live:
        with closing(sqlite3.connect(snapshot)) as copy:
            live.backup(copy, pages=256, progress=check_progress, sleep=0.1)
            copy.execute("PRAGMA journal_mode=DELETE")
            if copy.execute("PRAGMA quick_check").fetchall() != [("ok",)]:
                raise sqlite3.DatabaseError("SQLite snapshot failed quick_check")


def restore_sqlite_snapshot(source: Path, destination: Path) -> None:
    # The backend must be stopped before importing into its state volume.
    for suffix in ("", "-wal", "-shm", "-journal"):
        if os.path.lexists(destination.with_name(destination.name + suffix)):
            raise FileExistsError("The destination database or its journal files already exist.")

    with TemporaryDirectory(prefix=".restore-", dir=destination.parent) as staging:
        snapshot = Path(staging) / destination.name
        _write_snapshot(source.resolve(), snapshot, stop=None)
        with closing(sqlite3.connect(f"{snapshot.as_uri()}?mode=ro", uri=True)) as db:
            if not db.execute("PRAGMA table_info(users)").fetchall():
                raise sqlite3.DatabaseError("The snapshot has no TOEIC users table.")
            db.execute("SELECT id, email FROM users LIMIT 1").fetchall()
        snapshot.chmod(0o600)
        with snapshot.open("r+b") as restored:
            os.fsync(restored.fileno())
        # Publish only a verified snapshot and never overwrite a concurrently created DB.
        os.link(snapshot, destination)


def _create_archive(source: Path, catalog: Path, directory: Path, stop: Event | None = None) -> Path:
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    timestamp = datetime.now(timezone.utc)
    prior_archives = sorted(directory.glob(BACKUP_PATTERN), reverse=True)
    for prior_archive in prior_archives:
        try:
            prior_timestamp = datetime.strptime(prior_archive.name, BACKUP_TIMESTAMP_FORMAT).replace(tzinfo=timezone.utc)
        except ValueError:
            continue
        timestamp = max(timestamp, prior_timestamp + timedelta(microseconds=1))
        break
    name = timestamp.strftime(BACKUP_TIMESTAMP_FORMAT)
    archive = directory / name
    with TemporaryDirectory(prefix=".backup-", dir=directory) as staging:
        snapshot = Path(staging) / "platform.db"
        _write_snapshot(source, snapshot, stop)
        temporary_archive = Path(staging) / name
        flags = os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, "O_BINARY", 0)
        descriptor = os.open(temporary_archive, flags, 0o600)
        with os.fdopen(descriptor, "wb") as output:
            with zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED, compresslevel=1) as bundle:
                bundle.write(snapshot, "platform.db")
                if catalog.is_file():
                    bundle.write(catalog, "tests_catalog.json")
            output.flush()
            os.fsync(output.fileno())
        os.replace(temporary_archive, archive)

    for old in prior_archives[BACKUP_LIMIT - 1:]:
        try:
            old.unlink(missing_ok=True)
        except OSError as exc:
            logger.warning("Could not prune old SQLite backup %s (%s)", old.name, type(exc).__name__)
    logger.info("SQLite backup created: %s", archive.name)
    return archive


def open_backup_archive(source: Path, catalog: Path):
    # Open while holding the lock so retention cannot race with the download.
    if not _backup_lock.acquire(blocking=False):
        raise BackupInProgressError
    try:
        archive = _create_archive(source, catalog, backup_directory())
        stream = archive.open("rb")
        return stream, os.fstat(stream.fileno()).st_size
    finally:
        _backup_lock.release()


def _backup_if_due(source: Path, catalog: Path, interval: float, stop: Event) -> None:
    with _backup_lock:
        if stop.is_set():
            return
        directory = backup_directory()
        latest = max((archive.stat().st_mtime for archive in directory.glob(BACKUP_PATTERN)), default=0)
        if time.time() - latest >= interval:
            _create_archive(source, catalog, directory, stop)


@contextmanager
def scheduled_backups(url: URL, catalog: Path):
    # Use one backend worker with SQLite, including in production containers.
    interval = backup_interval_seconds()
    source = sqlite_file(url)
    if interval <= 0 or source is None:
        yield
        return

    stop = Event()

    def run():
        while not stop.is_set():
            try:
                _backup_if_due(source, catalog, interval, stop)
            except (OSError, sqlite3.Error) as exc:
                if not stop.is_set():
                    logger.error("Scheduled SQLite backup failed (%s)", type(exc).__name__)
            stop.wait(min(interval, 300))

    worker = Thread(target=run, name="sqlite-backup", daemon=True)
    worker.start()
    try:
        yield
    finally:
        stop.set()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Restore a TOEIC SQLite snapshot with the backend stopped.")
    parser.add_argument("snapshot", type=Path, help="platform.db extracted from the Admin backup ZIP")
    args = parser.parse_args()

    from database import engine

    destination = sqlite_file(engine.url)
    if destination is None:
        parser.exit(1, "Restore requires a filesystem SQLite DATABASE_URL.\n")
    try:
        restore_sqlite_snapshot(args.snapshot, destination)
    except (OSError, sqlite3.Error) as error:
        parser.exit(1, f"SQLite restore failed: {error}\n")
    print("TOEIC SQLite snapshot restored. Start the backend to apply schema updates.")
