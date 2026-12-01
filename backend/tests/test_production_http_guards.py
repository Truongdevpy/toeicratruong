from fastapi import FastAPI
from fastapi.testclient import TestClient

from auth import create_access_token, get_current_user
from rate_limit import RateLimitMiddleware
from routers import payments, placement, sw


def test_coupon_validation_is_limited_by_guest_ip_and_authenticated_identity(monkeypatch):
    monkeypatch.setenv("RATE_LIMIT_FORCE_ENABLE", "true")
    app = FastAPI()
    app.add_middleware(RateLimitMiddleware)
    app.include_router(payments.router)
    client = TestClient(app)
    path = "/api/payments/validate-coupon"

    def check_limits(headers=None):
        for _ in range(12):
            response = client.post(path, json={}, headers=headers)
            assert response.status_code == 400
        blocked = client.post(path, json={}, headers=headers)
        assert blocked.status_code == 429
        assert int(blocked.headers["retry-after"]) > 0

    check_limits()
    for user_id in (1, 2):
        token = create_access_token({"sub": str(user_id)})
        check_limits({"Authorization": f"Bearer {token}"})


def test_exam_catalog_is_public_but_questions_require_a_session(monkeypatch):
    monkeypatch.setattr(sw, "get_sw_data", lambda: {"writing_tests": [{
        "id": "writing-test", "questions": [{"question_number": 1, "sample_sentences": ["Example"]}],
    }]})
    app = FastAPI()
    app.include_router(sw.router)
    app.include_router(placement.router)
    client = TestClient(app)
    detail_path = "/api/sw/tests/writing-test"
    placement_path = "/api/placement-test/questions?test_type=custom&skills=unknown"

    listing = client.get("/api/sw/tests")
    assert listing.status_code == 200
    assert "questions" not in listing.json()["tests"][0]
    assert client.get(detail_path).status_code == 401
    assert client.get(placement_path).status_code == 401

    app.dependency_overrides[get_current_user] = lambda: object()
    assert client.get(detail_path).json()["questions"][0]["sample_sentences"] == ["Example"]
    assert client.get(placement_path).status_code == 200
