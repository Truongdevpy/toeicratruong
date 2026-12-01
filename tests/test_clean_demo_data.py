from contextlib import closing
import json
from pathlib import Path
import runpy
import sqlite3

import pytest


clean_demo_data = runpy.run_path(
    str(Path(__file__).resolve().parents[1] / "scripts" / "clean-demo-data.py")
)["clean_demo_data"]


@pytest.fixture
def demo_db(tmp_path):
    path = tmp_path / "platform.db"
    with closing(sqlite3.connect(path)) as db, db:
        db.executescript("""
            CREATE TABLE system_settings (key TEXT PRIMARY KEY, value TEXT, updated_at TEXT);
            CREATE TABLE community_posts (id INTEGER PRIMARY KEY, title TEXT, question TEXT);
            CREATE TABLE post_comments (id INTEGER PRIMARY KEY, post_id INTEGER REFERENCES community_posts(id));
            CREATE TABLE post_likes (id INTEGER PRIMARY KEY, post_id INTEGER REFERENCES community_posts(id));
            CREATE TABLE feedbacks (id INTEGER PRIMARY KEY, title TEXT, content TEXT);
            CREATE TABLE payments (id INTEGER PRIMARY KEY, amount INTEGER);
            CREATE TABLE questions (id INTEGER PRIMARY KEY);
            CREATE TABLE tests (id INTEGER PRIMARY KEY);
            INSERT INTO community_posts VALUES (1, 'xxx', 'null'), (2, 'ssss', NULL),
                (3, 'xxxx', '{"question_id": 8}'), (4, 'xxxx is a prefix here', NULL), (5, 'Real post', NULL);
            INSERT INTO post_comments VALUES (1, 1), (2, 3), (3, 5);
            INSERT INTO post_likes VALUES (1, 2), (2, 3);
            INSERT INTO feedbacks VALUES (1, '', 'Test audit'), (2, 'dd', 'test body'),
                (3, 'Real feedback', 'dd is a prefix here');
            INSERT INTO payments VALUES (1, 199000);
            INSERT INTO questions VALUES (8);
            INSERT INTO tests VALUES (12);
        """)
        placeholder = {
            "id": 11, "title": "gggg", "message": "fffff", "enabled": True,
            "image_url": "https://vneconomy.vn/missing.jpg",
        }
        genuine = {"id": 12, "title": "gggg", "message": "Genuine message", "enabled": True}
        db.executemany("INSERT INTO system_settings VALUES (?, ?, NULL)", [
            ("site_announcement", json.dumps(placeholder)),
            ("site_announcements", json.dumps([placeholder, genuine])),
            ("community_removed_post_2", "2"),
            ("community_removed_post_5", "5"),
        ])
    return path


def test_preview_apply_and_repeat_only_change_demo_records(demo_db):
    initial_content = demo_db.read_bytes()
    preview = clean_demo_data(demo_db)
    assert demo_db.read_bytes() == initial_content
    assert preview == {
        "notices": 2, "post_ids": [1, 2], "post_comments": 1, "post_likes": 1,
        "protected_post_ids": [3], "feedback_ids": [1, 2],
    }
    assert clean_demo_data(demo_db, apply=True) == preview

    with closing(sqlite3.connect(demo_db)) as db:
        setting_values = dict(db.execute("SELECT key, value FROM system_settings"))
        legacy = json.loads(setting_values["site_announcement"])
        primary = json.loads(setting_values["site_announcements"])
        assert legacy == primary[0]
        assert legacy["id"] == 11
        assert legacy["title"] == "Chào mừng đến với TOEIC Ra Trường AI 2026"
        assert legacy["enabled"] is False
        assert legacy["image_url"] == ""
        assert primary[1]["message"] == "Genuine message"
        assert "community_removed_post_2" not in setting_values
        assert setting_values["community_removed_post_5"] == "5"
        assert db.execute("SELECT id FROM community_posts ORDER BY id").fetchall() == [(3,), (4,), (5,)]
        assert db.execute("SELECT post_id FROM post_comments ORDER BY id").fetchall() == [(3,), (5,)]
        assert db.execute("SELECT post_id FROM post_likes").fetchall() == [(3,)]
        assert db.execute("SELECT id FROM feedbacks").fetchall() == [(3,)]
        assert db.execute("SELECT amount FROM payments").fetchall() == [(199000,)]
        assert db.execute("SELECT id FROM questions").fetchall() == [(8,)]
        assert db.execute("SELECT id FROM tests").fetchall() == [(12,)]
    repeat = clean_demo_data(demo_db, apply=True)
    assert repeat["notices"] == 0
    assert repeat["post_ids"] == repeat["feedback_ids"] == []


def test_failure_rolls_back_popup_post_and_feedback_changes(demo_db):
    with closing(sqlite3.connect(demo_db)) as db, db:
        db.execute("""
            CREATE TRIGGER reject_feedback_delete BEFORE DELETE ON feedbacks
            BEGIN SELECT RAISE(ABORT, 'blocked for test'); END
        """)
    before = clean_demo_data(demo_db)
    with pytest.raises(sqlite3.IntegrityError, match="blocked for test"):
        clean_demo_data(demo_db, apply=True)
    assert clean_demo_data(demo_db) == before
