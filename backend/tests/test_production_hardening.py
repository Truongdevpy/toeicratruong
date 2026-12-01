import asyncio
from base64 import b64encode
from concurrent.futures import ThreadPoolExecutor
import hashlib
import io
import json
import os
from pathlib import Path
import subprocess
import sys
from types import SimpleNamespace
import wave

from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from starlette.datastructures import Headers, UploadFile
import pytest

import rate_limit
from auth import get_current_user, hash_password, needs_password_rehash, verify_password
from models import SystemSetting
from payments import PaymentService
from upload_validation import read_audio_upload, read_image_upload


def test_production_routes_headers_and_explicit_cors():
    env = {
        **os.environ, "ENVIRONMENT": "production", "ALLOW_DEMO_AUTH": "true",
        "ALLOWED_ORIGINS": "https://app.example.test", "FORCE_HTTPS": "false",
    }
    result = subprocess.run([sys.executable, "-c", """
from fastapi.testclient import TestClient
from main import app
client = TestClient(app)
for path in ('/docs', '/redoc', '/openapi.json'):
    assert client.get(path).status_code == 404, path
assert client.post('/api/auth/demo', json={}).status_code == 403
assert client.get('/api/health', headers={'Origin': 'https://other.example.test'}).headers.get('access-control-allow-origin') is None
response = client.get('/api/health', headers={'Origin': 'https://app.example.test'})
assert response.headers['access-control-allow-origin'] == 'https://app.example.test'
assert response.headers['x-content-type-options'] == 'nosniff'
assert response.headers['x-frame-options'] == 'SAMEORIGIN'
assert response.headers['referrer-policy'] == 'strict-origin-when-cross-origin'
import os
from main import _build_cors_config
os.environ['ALLOWED_ORIGINS'] = '*'
try:
    _build_cors_config()
except RuntimeError:
    pass
else:
    raise AssertionError('CORS accepted a wildcard')
"""], cwd=Path(__file__).resolve().parents[1], env=env, capture_output=True, text=True, timeout=120)
    assert result.returncode == 0, result.stderr[-2500:]


@pytest.mark.parametrize(("role", "daily_limit"), [("student", 15), ("vip", 150)])
def test_ai_quota_keeps_day_history_after_pruning(monkeypatch, role, daily_limit):
    clock = 100_000.0
    monkeypatch.setattr(rate_limit.time, "time", lambda: clock)
    user = SimpleNamespace(id=44, role=role, profile=None)
    for _ in range(10):
        assert rate_limit.require_ai_quota(user) is user
    with pytest.raises(HTTPException) as burst:
        rate_limit.require_ai_quota(user)
    assert burst.value.status_code == 429
    assert burst.value.headers["Retry-After"] == "60"

    for _ in range(10, daily_limit):
        clock += 301
        rate_limit.require_ai_quota(user)
    monkeypatch.setattr(rate_limit, "limiter", rate_limit.SlidingWindowLimiter())
    clock += 301
    with pytest.raises(HTTPException) as daily:
        rate_limit.require_ai_quota(user)
    assert daily.value.status_code == 429
    assert str(daily_limit) in daily.value.detail
    assert int(daily.value.headers["Retry-After"]) > 60
    clock = 186_401
    assert rate_limit.require_ai_quota(user) is user


def test_tutor_grading_and_weakness_analysis_share_the_minute_budget(monkeypatch):
    from main import app

    user = SimpleNamespace(id=45, role="student", profile=None)
    monkeypatch.setitem(app.dependency_overrides, get_current_user, lambda: user)
    client = TestClient(app)
    for _ in range(5):
        assert client.post("/api/assessment/analyze", json={"scope": "x" * 51}).status_code == 422
        assert client.post("/api/ai-tutor/chat", json={}).status_code == 422
    blocked = client.post("/api/sw/grade-question", json=None)
    assert blocked.status_code == 429
    assert blocked.json()["code"] == "TOO_MANY_REQUESTS"


def test_ai_quota_serializes_concurrent_reservations(monkeypatch):
    monkeypatch.setattr(rate_limit.time, "time", lambda: 100_000.0)
    with ThreadPoolExecutor(max_workers=6) as workers:
        reservations = list(workers.map(lambda _: rate_limit.reserve_ai_quota(47, 15), range(15)))
    assert sum(reservation[0] for reservation in reservations) == 10
    assert all(reservation[2] == 60 for reservation in reservations if not reservation[0])


def test_new_password_is_argon2id_and_wrong_password_fails():
    password = "Kiểm thử mật khẩu 123"
    hashed = hash_password(password)
    assert hashed.startswith("$argon2id$")
    assert verify_password(password, hashed)
    assert not verify_password("mat-khau-sai", hashed)

    salt = b"fixture-salt-123"
    legacy_hash = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 100000).hex()
    legacy = f"pbkdf2_sha256${salt.hex()}${legacy_hash}"
    assert verify_password(password, legacy)
    assert needs_password_rehash(legacy)
    assert not needs_password_rehash(hashed)


@pytest.mark.parametrize("endpoint", ["login", "register", "forgot-password"])
def test_auth_ip_cap_includes_requests_rejected_by_schema(endpoint):
    from main import app

    client = TestClient(app)
    url = f"/api/auth/{endpoint}"
    for _ in range(10):
        assert client.post(url, json={}).status_code == 422
    blocked = client.post(url, json={})
    assert blocked.status_code == 429
    assert 0 < int(blocked.headers["retry-after"]) <= 60


def test_bank_environment_overrides_stored_values_without_saving_secrets(monkeypatch):
    monkeypatch.setenv("BANK_ACCOUNT_NUMBER", "12345678")
    monkeypatch.setenv("BANK_TOKEN", "environment-fixture")
    engine = create_engine("sqlite:///:memory:")
    SystemSetting.__table__.create(engine)
    with Session(engine) as db:
        actual = PaymentService.save_banking_config(db, {"account_number": "12345678", "enabled": False})
        assert actual["account_number"] == "12345678"
        assert actual["token"] == "environment-fixture"
        stored = json.loads(db.query(SystemSetting).one().value)
        assert stored["account_number"] == ""
        assert stored["token"] == ""


def test_production_vietqr_checkout_depends_on_bank_account_not_auto_reconciliation(monkeypatch):
    from main import app

    monkeypatch.setenv("ENVIRONMENT", "production")
    config = {**PaymentService.DEFAULT_BANKING_CONFIG, "enabled": False, "account_number": "  "}
    monkeypatch.setattr(PaymentService, "get_banking_config", lambda db: config)
    client = TestClient(app)
    unavailable = client.get("/api/payments/bank-info").json()
    assert unavailable["checkout_available"] is False
    assert unavailable["demo_qr_url"] == ""
    with pytest.raises(ValueError, match="VietQR"):
        PaymentService.create_vip_order(None, None, "vip_1m")
    config.update(account_number="12345678", account_name="DEMO ACCOUNT")
    available = client.get("/api/payments/bank-info").json()
    assert available["checkout_available"] is True
    assert available["enabled"] is False
    assert "vietqr.io" in available["demo_qr_url"]


def test_production_password_reset_reports_unavailable_email_before_lookup(monkeypatch, caplog):
    from main import app
    from routers import auth as auth_router

    class NoQuery:
        def query(self, *args):
            pytest.fail("Unavailable email should prevent the account lookup")

    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.setenv("EMAIL_PROVIDER", "resend")
    monkeypatch.delenv("RESEND_API_KEY", raising=False)
    monkeypatch.setitem(app.dependency_overrides, auth_router.get_db, lambda: NoQuery())
    response = TestClient(app).post("/api/auth/forgot-password", json={"email": "learner@example.com"})
    assert response.status_code == 503
    assert response.json()["code"] == "SERVICE_UNAVAILABLE"
    assert "RESEND_API_KEY" in caplog.text
    assert "learner@example.com" not in caplog.text


@pytest.mark.parametrize(("reader", "mime"), [(read_audio_upload, "audio/mpeg"), (read_image_upload, "image/jpeg")])
def test_upload_rejects_unrecognized_content_and_reports_size(reader, mime):
    def make_file(data):
        return UploadFile(io.BytesIO(data), filename="file", headers=Headers({"content-type": mime}))

    with pytest.raises(HTTPException) as invalid:
        asyncio.run(reader(make_file(b"This is plain text"), 1024))
    assert invalid.value.status_code == 400
    with pytest.raises(HTTPException) as oversized:
        asyncio.run(reader(make_file(b"a" * 1025), 1024))
    assert oversized.value.status_code == 413


def test_audio_mime_is_detected_from_the_file():
    data = io.BytesIO()
    with wave.open(data, "wb") as wav:
        wav.setparams((1, 1, 8000, 0, "NONE", "not compressed"))
        wav.writeframes(bytes(range(256)))
    data.seek(0)
    file = UploadFile(data, headers=Headers({"content-type": "application/octet-stream"}))
    assert asyncio.run(read_audio_upload(file, 1024))[1] == "audio/wav"


def test_inline_avatar_also_checks_decoded_image_format():
    from PIL import Image
    from routers.auth import validate_avatar_url

    buffer = io.BytesIO()
    Image.new("RGB", (2, 2)).save(buffer, format="PNG")
    image = b64encode(buffer.getvalue()).decode("ascii")
    assert validate_avatar_url(f"data:image/png;base64,{image}")
    assert not validate_avatar_url(f"data:image/jpeg;base64,{image}")
