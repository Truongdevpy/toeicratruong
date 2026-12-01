import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
import uuid

import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from database import Base, get_db
import models
from main import app
from auth import hash_password, create_access_token

# In-memory SQLite for testing
SQLALCHEMY_DATABASE_URL = "sqlite:///:memory:"
engine = create_engine(
    SQLALCHEMY_DATABASE_URL,
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

def override_get_db():
    try:
        db = TestingSessionLocal()
        yield db
    finally:
        db.close()

app.dependency_overrides[get_db] = override_get_db
client = TestClient(app)

@pytest.fixture(autouse=True)
def setup_database():
    Base.metadata.create_all(bind=engine)
    yield
    Base.metadata.drop_all(bind=engine)

def test_validate_referral_code_endpoint():
    db = TestingSessionLocal()
    referrer = models.User(
        email="referrer@example.com",
        password_hash=hash_password("pass1234"),
        full_name="Nguyễn Văn Giới Thiệu",
        role="student",
        is_active=True
    )
    db.add(referrer)
    db.commit()
    db.refresh(referrer)

    profile = models.UserProfile(
        user_id=referrer.id,
        referral_code="RT100055"
    )
    db.add(profile)
    db.commit()
    db.close()

    # Valid code
    res = client.get("/api/referrals/validate-code?code=RT100055")
    assert res.status_code == 200
    data = res.json()
    assert data["valid"] is True
    assert data["referral_code"] == "RT100055"
    assert "Nguyễn Văn Giới Thiệu" in data["referrer_name"]

    # Case insensitive
    res_lower = client.get("/api/referrals/validate-code?code=rt100055")
    assert res_lower.status_code == 200
    assert res_lower.json()["valid"] is True

    # Invalid code
    res_inv = client.get("/api/referrals/validate-code?code=NONEXISTENT")
    assert res_inv.status_code == 200
    assert res_inv.json()["valid"] is False

    # Empty code
    res_empty = client.get("/api/referrals/validate-code?code=")
    assert res_empty.status_code == 200
    assert res_empty.json()["valid"] is False

def test_registration_with_and_without_referral_code():
    db = TestingSessionLocal()
    # 1. Create referrer
    referrer = models.User(
        email="referrer2@example.com",
        password_hash=hash_password("pass1234"),
        full_name="Lê Hoàng",
        role="student",
        is_active=True
    )
    db.add(referrer)
    db.commit()
    db.refresh(referrer)

    ref_code = f"RT{100000 + referrer.id}"
    referrer_id = referrer.id
    referrer_prof = models.UserProfile(user_id=referrer.id, referral_code=ref_code)
    db.add(referrer_prof)
    db.commit()
    db.close()

    # 2. Register new student with valid referral code
    reg_payload = {
        "email": "newstudent@example.com",
        "password": "Password123!",
        "full_name": "Phan Văn Học",
        "referral_code": ref_code
    }
    res = client.post("/api/auth/register", json=reg_payload)
    assert res.status_code == 200
    assert "access_token" in res.json()

    # Verify attribution in database
    db = TestingSessionLocal()
    new_user = db.query(models.User).filter(models.User.email == "newstudent@example.com").first()
    assert new_user is not None
    assert new_user.profile is not None
    assert new_user.profile.referred_by_code == ref_code

    attrib = db.query(models.ReferralAttribution).filter(
        models.ReferralAttribution.referred_user_id == new_user.id
    ).first()
    assert attrib is not None
    assert attrib.referrer_id == referrer_id
    assert attrib.referral_code == ref_code
    assert attrib.status == "registered"

    # 3. Register another student with invalid referral code -> should return 400
    bad_payload = {
        "email": "badstudent@example.com",
        "password": "Password123!",
        "full_name": "Nguyễn Sai Mã",
        "referral_code": "INVALID_CODE_999"
    }
    res_bad = client.post("/api/auth/register", json=bad_payload)
    assert res_bad.status_code == 400
    assert "Mã giới thiệu không tồn tại" in res_bad.json()["detail"]

    # 4. Register another student without referral code -> success
    no_ref_payload = {
        "email": "noref@example.com",
        "password": "Password123!",
        "full_name": "Độc Lập",
        "referral_code": None
    }
    res_noref = client.post("/api/auth/register", json=no_ref_payload)
    assert res_noref.status_code == 200
    db.close()
