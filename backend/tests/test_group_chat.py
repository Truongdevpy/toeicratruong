# -*- coding: utf-8 -*-
import pytest
from pathlib import Path
import sys

sys.path.append(str(Path(__file__).resolve().parent.parent))

from fastapi.testclient import TestClient
from main import app
from database import SessionLocal
import models
from auth import create_access_token

client = TestClient(app)

@pytest.fixture
def auth_headers():
    db = SessionLocal()
    user = db.query(models.User).filter(models.User.email == "student@toeicai.vn").first()
    if not user:
        user = models.User(
            email="student@toeicai.vn",
            password_hash="fake",
            full_name="Demo Student",
            role="student"
        )
        db.add(user)
        db.commit()
        db.refresh(user)
    token = create_access_token({"sub": str(user.id), "email": user.email, "role": user.role, "token_version": user.token_version})
    db.close()
    return {"Authorization": f"Bearer {token}"}

def test_get_study_groups(auth_headers):
    res = client.get("/api/community/groups", headers=auth_headers)
    assert res.status_code == 200
    data = res.json()
    assert "groups" in data
    assert len(data["groups"]) > 0
    first = data["groups"][0]
    assert "id" in first
    assert "name" in first
    assert "target_score" in first
    assert "members_count" in first
    assert "is_joined" in first

def test_group_messages_and_join_leave(auth_headers):
    # 1. Fetch groups to get a valid group_id
    res_groups = client.get("/api/community/groups", headers=auth_headers)
    assert res_groups.status_code == 200
    groups = res_groups.json()["groups"]
    assert len(groups) > 0
    group_id = groups[0]["id"]

    # 2. Get group messages
    res_msgs = client.get(f"/api/chat/groups/{group_id}/messages", headers=auth_headers)
    assert res_msgs.status_code == 200
    msg_data = res_msgs.json()
    assert "group" in msg_data
    assert "messages" in msg_data
    assert len(msg_data["messages"]) >= 1

    # 3. Join the study group
    res_join = client.post(f"/api/community/groups/{group_id}/join", headers=auth_headers)
    assert res_join.status_code == 200
    assert res_join.json()["status"] == "success"
    assert res_join.json()["is_joined"] is True

    # 4. Send a message to the study group
    test_content = "Xin chào các bạn, mình cùng học TOEIC nhé! 🎯"
    res_send = client.post(
        f"/api/chat/groups/{group_id}/messages",
        headers=auth_headers,
        json={"content": test_content}
    )
    assert res_send.status_code == 200
    sent_data = res_send.json()
    assert sent_data["content"] == test_content
    assert sent_data["group_id"] == group_id
    assert sent_data["is_mine"] is True

    # 5. Verify message is returned in group message list
    res_after = client.get(f"/api/chat/groups/{group_id}/messages", headers=auth_headers)
    assert res_after.status_code == 200
    after_data = res_after.json()
    assert any(m["content"] == test_content for m in after_data["messages"])
    assert after_data["group"]["is_joined"] is True

    # 6. Leave the study group
    res_leave = client.post(f"/api/community/groups/{group_id}/leave", headers=auth_headers)
    assert res_leave.status_code == 200
    assert res_leave.json()["is_joined"] is False
