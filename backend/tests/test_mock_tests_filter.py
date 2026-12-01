from pathlib import Path
import pytest
from fastapi.testclient import TestClient
import sys

sys.path.append(str(Path(__file__).resolve().parent.parent))

from main import app

client = TestClient(app)

def test_tests_catalog_enriched_metadata():
    res = client.get("/api/tests?limit=10")
    assert res.status_code == 200
    data = res.json()
    assert "tests" in data
    assert len(data["tests"]) > 0
    t = data["tests"][0]
    assert "difficulty" in t
    assert t["difficulty"] in ("Easy", "Medium", "Hard")
    assert "topic" in t
    assert "parts" in t
    assert isinstance(t["parts"], list)

def test_tests_catalog_never_returns_missing_json_files():
    from routers.tests import MOCK_DIR

    response = client.get("/api/tests", params={"limit": 1000})
    assert response.status_code == 200
    for item in response.json()["tests"]:
        filename = item.get("file_name") or f"{item['id']}.json"
        assert (MOCK_DIR / filename).exists(), item["id"]

def test_tests_filter_by_difficulty():
    for diff in ["Easy", "Medium", "Hard"]:
        res = client.get(f"/api/tests?difficulty={diff}&limit=5")
        assert res.status_code == 200
        items = res.json().get("tests", [])
        for item in items:
            assert item["difficulty"].lower() == diff.lower()

def test_tests_filter_by_part():
    # Part 1 filter
    res = client.get("/api/tests?part=1&limit=5")
    assert res.status_code == 200
    items = res.json().get("tests", [])
    for item in items:
        assert 1 in item["parts"]

    # Part 11 (Speaking)
    res_sw = client.get("/api/tests?part=11&limit=5")
    assert res_sw.status_code == 200
    items_sw = res_sw.json().get("tests", [])
    for item in items_sw:
        assert item["test_type"] == "sw_speaking"

def test_tests_search():
    res = client.get("/api/tests?search=ets&limit=5")
    assert res.status_code == 200
    items = res.json().get("tests", [])
    assert len(items) > 0

def test_unwanted_branding_removed_from_user_facing_responses():
    # Check /api/mock-tests series string
    res_mock = client.get("/api/mock-tests")
    assert res_mock.status_code == 200
    data_mock = res_mock.json()
    series = data_mock.get("series") or ""
    assert "Đậu TOEIC" not in series
    assert "Study4" not in series

    # Check /api/tests difficulties
    res_tests = client.get("/api/tests?limit=30")
    assert res_tests.status_code == 200
    for t in res_tests.json().get("tests", []):
        assert "Study4" not in t.get("difficulty", "")
        assert "Đậu" not in t.get("difficulty", "")

def test_tests_attempts_real_data():
    from database import get_db
    import models

    res = client.get("/api/tests?limit=5")
    assert res.status_code == 200
    tests = res.json().get("tests", [])
    assert len(tests) > 0
    test_id = tests[0]["id"]
    initial_attempts = tests[0]["attempts"]
    assert isinstance(initial_attempts, int)

    db = next(get_db())
    # 1. Full exam attempt (counts as 1)
    attempt_full = models.TestAttempt(
        user_id=1,
        test_id=test_id,
        test_title=tests[0]["title"],
        mode="full",
        total_questions=200,
        total_score=800
    )
    # 2. Listening section attempt (counts as 1)
    attempt_listening = models.TestAttempt(
        user_id=1,
        test_id=test_id,
        test_title=tests[0]["title"],
        mode="listening",
        total_questions=100,
        total_score=400
    )
    # 3. Mini single-part practice attempt (does NOT count as full mock test attempt)
    attempt_part = models.TestAttempt(
        user_id=1,
        test_id=test_id,
        test_title=tests[0]["title"],
        mode="part",
        total_questions=6,
        total_score=6
    )
    db.add_all([attempt_full, attempt_listening, attempt_part])
    db.commit()

    try:
        # Re-fetch tests and verify attempt count increased by exactly 2 (full + listening), ignoring mini part
        res_after = client.get("/api/tests?limit=5")
        assert res_after.status_code == 200
        tests_after = res_after.json().get("tests", [])
        matched = [t for t in tests_after if t["id"] == test_id]
        assert len(matched) == 1
        assert matched[0]["attempts"] == initial_attempts + 2
    finally:
        # Clean up test attempts
        db.delete(attempt_full)
        db.delete(attempt_listening)
        db.delete(attempt_part)
        db.commit()
        db.close()

def test_tests_views_recording():
    from database import get_db
    from datetime import datetime, timezone, timedelta
    import models

    res = client.get("/api/tests?limit=5")
    assert res.status_code == 200
    tests = res.json().get("tests", [])
    assert len(tests) > 0
    test_id = tests[0]["id"]

    db = next(get_db())
    created_view_ids = []
    try:
        # Clear recent anonymous views for this test so initial call records fresh
        cutoff = datetime.now(timezone.utc) - timedelta(minutes=15)
        db.query(models.TestView).filter(
            models.TestView.test_id == test_id,
            models.TestView.user_id.is_(None),
            models.TestView.created_at >= cutoff
        ).delete()
        db.commit()

        # Re-fetch initial views after clearing cooldown window
        res_init = client.get("/api/tests?limit=5")
        matched_init = [t for t in res_init.json().get("tests", []) if t["id"] == test_id]
        initial_views = matched_init[0].get("views", 0)

        # 1. First record view call should succeed and increment count by 1
        post_res = client.post(f"/api/tests/{test_id}/view")
        assert post_res.status_code == 200
        assert post_res.json().get("status") == "ok"
        assert post_res.json().get("deduplicated") is not True

        # Track created view id for cleanup
        latest_view = db.query(models.TestView).filter(
            models.TestView.test_id == test_id,
            models.TestView.user_id.is_(None)
        ).order_by(models.TestView.id.desc()).first()
        if latest_view:
            created_view_ids.append(latest_view.id)

        # Verify view count increased by 1
        res_after = client.get("/api/tests?limit=5")
        assert res_after.status_code == 200
        tests_after = res_after.json().get("tests", [])
        matched = [t for t in tests_after if t["id"] == test_id]
        assert len(matched) == 1
        assert matched[0]["views"] == initial_views + 1

        # 2. Immediate second call within 15 minutes should be deduplicated
        post_res2 = client.post(f"/api/tests/{test_id}/view")
        assert post_res2.status_code == 200
        assert post_res2.json().get("deduplicated") is True

        # View count should remain the same (not incremented again)
        res_after2 = client.get("/api/tests?limit=5")
        assert res_after2.status_code == 200
        tests_after2 = res_after2.json().get("tests", [])
        matched2 = [t for t in tests_after2 if t["id"] == test_id]
        assert len(matched2) == 1
        assert matched2[0]["views"] == initial_views + 1
    finally:
        if created_view_ids:
            db.query(models.TestView).filter(models.TestView.id.in_(created_view_ids)).delete(synchronize_session=False)
            db.commit()
        db.close()


def test_free_user_can_access_test_01_with_hyphenated_slug():
    from auth import get_current_user_optional
    from types import SimpleNamespace

    mock_student = SimpleNamespace(id=999, role="student", is_vip=False, profile=None)
    app.dependency_overrides[get_current_user_optional] = lambda: mock_student
    try:
        # Free student can access Test 01 with hyphens (e.g., crack-toeic-vol-1-test-01)
        res_free = client.get("/api/tests/crack-toeic-vol-1-test-01")
        assert res_free.status_code != 403

        # Free student is blocked with 403 on Test 02
        res_blocked = client.get("/api/tests/crack-toeic-vol-1-test-02")
        assert res_blocked.status_code == 403
        assert "Gói Thường chỉ được thi thử Đề cơ bản Test 01" in res_blocked.json()["detail"]
    finally:
        app.dependency_overrides.pop(get_current_user_optional, None)


