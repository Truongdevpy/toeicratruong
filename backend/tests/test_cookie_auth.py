from fastapi.testclient import TestClient

from auth import create_access_token
from main import app


def test_http_only_cookie_auth_works_without_a_bearer_header(monkeypatch):
    monkeypatch.setenv("ALLOW_DEMO_AUTH", "true")
    client = TestClient(app)
    login = client.post("/api/auth/demo", json={"role": "student"})
    assert login.status_code == 200
    assert "access_token" in login.json()
    assert "httponly" in login.headers.get("set-cookie", "").lower()
    profile = client.get("/api/auth/me")
    assert profile.status_code == 200
    assert profile.json()["id"]


def test_new_jwt_default_lifetime_is_shorter_than_the_legacy_thirty_days():
    token = create_access_token({"sub": "1"})
    import jwt
    from auth import ALGORITHM, SECRET_KEY
    payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
    assert payload["exp"] - payload["iat"] <= 24 * 60 * 60
    assert payload["exp"] - payload["iat"] >= 23 * 60 * 60


def test_browser_demo_auth_issues_only_an_http_only_cookie(monkeypatch):
    monkeypatch.setenv("ALLOW_DEMO_AUTH", "true")
    with TestClient(app, base_url="https://testserver") as client:
        login = client.post("/api/auth/demo", json={"role": "student"}, headers={"X-Toeic-Session": "cookie"})
        assert login.status_code == 200
        body = login.json()
        assert set(body) == {"session", "user"}
        assert body["session"] == "cookie"
        assert login.headers["cache-control"] == "no-store"
        flags = login.headers["set-cookie"].lower()
        assert all(flag in flags for flag in ("httponly", "secure", "samesite=lax"))
        profile = client.get("/api/auth/me")
        assert profile.status_code == 200
        assert profile.json()["id"] == body["user"]["id"]


def test_browser_refresh_rotates_without_reissuing_for_an_old_cookie(monkeypatch):
    monkeypatch.setenv("ALLOW_DEMO_AUTH", "true")
    headers = {"X-Toeic-Session": "refresh-v1"}
    with TestClient(app, base_url="https://testserver") as client:
        login = client.post("/api/auth/demo", json={"role": "student"}, headers=headers)
        assert login.status_code == 200
        access = next(value for value in login.headers.get_list("set-cookie") if value.startswith("access_token="))
        refresh = next(value for value in login.headers.get_list("set-cookie") if value.startswith("toeic_refresh="))
        assert "Max-Age=3600" in access
        assert all(flag in refresh for flag in ("HttpOnly", "Secure", "SameSite=strict", "Path=/api/auth"))
        old_refresh = client.cookies.get("toeic_refresh")
        client.cookies.delete("access_token")
        assert client.get("/api/auth/me").status_code == 401

        untrusted = client.post("/api/auth/refresh", headers={**headers, "Origin": "https://untrusted.example"})
        assert untrusted.status_code == 403
        renewed = client.post("/api/auth/refresh", headers=headers)
        assert renewed.status_code == 204
        assert renewed.headers["cache-control"] == "no-store"
        new_refresh = client.cookies.get("toeic_refresh")
        assert new_refresh and new_refresh != old_refresh
        assert client.get("/api/auth/me").json()["id"] == login.json()["user"]["id"]

        with TestClient(app, base_url="https://testserver") as duplicate:
            duplicate.cookies.set("toeic_refresh", old_refresh, path="/api/auth")
            collision = duplicate.post("/api/auth/refresh", headers=headers)
            assert collision.status_code == 409
            assert "set-cookie" not in collision.headers

        client.cookies.delete("access_token")
        assert client.post("/api/auth/logout").status_code == 200
        assert client.cookies.get("toeic_refresh") is None
        client.cookies.set("toeic_refresh", new_refresh, path="/api/auth")
        assert client.post("/api/auth/refresh", headers=headers).status_code == 401


def test_password_reset_generic_message_is_valid_vietnamese():
    response = TestClient(app).post("/api/auth/forgot-password", json={"email": "missing-reset-account@example.com"})
    assert response.status_code == 200
    assert "Mã xác thực OTP đã được gửi" in response.json()["message"]
