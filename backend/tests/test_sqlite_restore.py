import sqlite3
from contextlib import closing

import pytest

from sqlite_backup import restore_sqlite_snapshot


def test_restore_includes_committed_wal_and_leaves_existing_database_in_place(tmp_path):
    source = tmp_path / "old # platform.db"
    target = tmp_path / "platform.db"
    with closing(sqlite3.connect(source)) as db:
        db.execute("PRAGMA journal_mode=WAL")
        db.execute("CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT)")
        db.execute("INSERT INTO users VALUES (42, 'test@example.com')")
        db.commit()
        db.execute("INSERT INTO users VALUES (43, 'pending@example.com')")

        restore_sqlite_snapshot(source, target)

    with closing(sqlite3.connect(target)) as db:
        assert db.execute("SELECT id FROM users").fetchall() == [(42,)]
        assert db.execute("PRAGMA journal_mode").fetchone() == ("delete",)

    original = target.read_bytes()
    with pytest.raises(FileExistsError):
        restore_sqlite_snapshot(source, target)
    assert target.read_bytes() == original


@pytest.mark.parametrize("suffix", ["-wal", "-shm", "-journal"])
def test_restore_refuses_leftover_journal_files(tmp_path, suffix):
    target = tmp_path / "platform.db"
    journal = target.with_name(target.name + suffix)
    journal.write_bytes(b"existing journal")

    with pytest.raises(FileExistsError):
        restore_sqlite_snapshot(tmp_path / "source.db", target)

    assert journal.read_bytes() == b"existing journal"
    assert not target.exists()


def test_restore_rejects_unrelated_sqlite_database(tmp_path):
    source = tmp_path / "unrelated.db"
    target = tmp_path / "platform.db"
    with closing(sqlite3.connect(source)) as db:
        db.execute("CREATE TABLE other (id INTEGER)")

    with pytest.raises(sqlite3.DatabaseError, match="no TOEIC users table"):
        restore_sqlite_snapshot(source, target)

    assert not target.exists()
    assert not list(tmp_path.glob(".restore-*"))
