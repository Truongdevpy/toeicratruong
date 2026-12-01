# -*- coding: utf-8 -*-
import sys
from pathlib import Path
from datetime import datetime, timedelta
import pytest
from fastapi.testclient import TestClient

backend_dir = Path(__file__).resolve().parent.parent
if str(backend_dir) not in sys.path:
    sys.path.insert(0, str(backend_dir))

from main import app
from database import SessionLocal
import models
from auth import create_access_token

client = TestClient(app)

@pytest.fixture
def reward_user():
    db = SessionLocal()
    email = "test_reward_user@toeicai.vn"
    user = db.query(models.User).filter(models.User.email == email).first()
    if not user:
        user = models.User(
            email=email,
            password_hash="testpasshash123",
            full_name="Reward Tester",
            role="student"
        )
        db.add(user)
        db.commit()
        db.refresh(user)

    # Ensure profile has 200 coins and no active VIP
    profile = db.query(models.UserProfile).filter(models.UserProfile.user_id == user.id).first()
    if not profile:
        profile = models.UserProfile(user_id=user.id, coins=200, streak_days=5)
        db.add(profile)
    else:
        profile.coins = 200
        profile.streak_days = 5
        profile.vip_expires_at = None
    user.role = "student"
    db.commit()

    token = create_access_token({"sub": str(user.id), "email": user.email, "role": user.role, "token_version": user.token_version})
    headers = {"Authorization": f"Bearer {token}"}
    user_id = user.id
    db.close()
    return {"headers": headers, "user_id": user_id}

def test_get_my_rewards(reward_user):
    headers = reward_user["headers"]
    res = client.get("/api/rewards/my-rewards", headers=headers)
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "success"
    assert data["coins"] >= 200
    assert "packages" in data
    assert len(data["packages"]) == 4
    pkg_ids = [p["id"] for p in data["packages"]]
    assert "vip_1d" in pkg_ids
    assert "vip_3d" in pkg_ids
    assert "vip_7d" in pkg_ids
    assert "vip_30d" in pkg_ids
    assert "earn_ways" in data
    assert len(data["earn_ways"]) >= 5

def test_earn_study_reward(reward_user):
    headers = reward_user["headers"]
    res = client.post("/api/rewards/earn-reward", json={"action": "complete_test"}, headers=headers)
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "success"
    assert data["coins_added"] == 20
    assert data["new_balance"] >= 220

    # Invalid action
    res_err = client.post("/api/rewards/earn-reward", json={"action": "unknown_action"}, headers=headers)
    assert res_err.status_code == 400

def test_redeem_vip_insufficient_coins(reward_user):
    headers = reward_user["headers"]
    db = SessionLocal()
    profile = db.query(models.UserProfile).filter(models.UserProfile.user_id == reward_user["user_id"]).first()
    profile.coins = 50
    db.commit()
    db.close()

    res = client.post("/api/rewards/redeem-vip", json={"package_id": "vip_1d"}, headers=headers)
    assert res.status_code == 400
    assert "không đủ" in res.json()["detail"].lower()

def test_redeem_vip_success_and_stacking(reward_user):
    headers = reward_user["headers"]
    db = SessionLocal()
    profile = db.query(models.UserProfile).filter(models.UserProfile.user_id == reward_user["user_id"]).first()
    profile.coins = 500
    db.commit()
    db.close()

    # 1. Redeem 1 day VIP (cost 100)
    res = client.post("/api/rewards/redeem-vip", json={"package_id": "vip_1d"}, headers=headers)
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "success"
    assert data["coins_deducted"] == 100
    assert data["new_balance"] == 400
    assert data["is_vip"] is True
    assert data["remaining_vip_days"] == 1

    # 2. Verify DB state and user role
    db = SessionLocal()
    user = db.query(models.User).filter(models.User.id == reward_user["user_id"]).first()
    assert user.role == "vip"
    profile = user.profile
    assert profile.vip_expires_at is not None
    first_expiry = profile.vip_expires_at
    db.close()

    # 3. Stack duration: Redeem 3 days VIP (cost 250)
    res2 = client.post("/api/rewards/redeem-vip", json={"package_id": "vip_3d"}, headers=headers)
    assert res2.status_code == 200
    data2 = res2.json()
    assert data2["new_balance"] == 150
    assert data2["remaining_vip_days"] >= 3

    db = SessionLocal()
    profile = db.query(models.UserProfile).filter(models.UserProfile.user_id == reward_user["user_id"]).first()
    assert profile.vip_expires_at > first_expiry
    db.close()
