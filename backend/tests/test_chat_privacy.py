from unittest.mock import AsyncMock

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from auth import get_current_user
from database import get_db
from models import Base, Friendship, User
from routers import chat


def test_private_messages_require_accepted_friendship_and_discovery_omits_admin(monkeypatch, tmp_path):
    engine = create_engine(f"sqlite:///{(tmp_path / 'chat.db').as_posix()}")
    Base.metadata.create_all(engine)
    session = sessionmaker(bind=engine, expire_on_commit=False)
    with session.begin() as db:
        sender, peer, offline, admin = [User(
            email=f"{name}@example.com", full_name=name, password_hash="unused", role=role,
        ) for name, role in (("Sender", "student"), ("Peer", "vip"), ("Offline", "student"), ("Admin", "admin"))]
        db.add_all([sender, peer, offline, admin])
        db.flush()
        friendship = Friendship(user_id=peer.id, friend_id=sender.id, status="pending")
        db.add(friendship)

    def get_session():
        with session() as db:
            yield db

    monkeypatch.setattr(chat.manager, "get_online_user_ids", lambda: {sender.id, peer.id, admin.id})
    deliver = AsyncMock()
    monkeypatch.setattr(chat.manager, "send_to_user", deliver)
    app = FastAPI()
    app.include_router(chat.router)
    app.dependency_overrides[get_db] = get_session
    app.dependency_overrides[get_current_user] = lambda: sender
    client = TestClient(app)

    users = client.get("/api/chat/online-users").json()["users"]
    assert [user["id"] for user in users] == [peer.id]
    assert not ({"role", "target_score", "current_score"} & users[0].keys())

    message_path = f"/api/chat/conversations/{peer.id}/send"
    message = {"content": "Hello, are you studying today?"}
    assert client.post(message_path, json=message).status_code == 403
    assert client.post("/api/chat/typing", json={"recipient_id": peer.id}).status_code == 200
    deliver.assert_not_awaited()
    with session.begin() as db:
        db.get(Friendship, friendship.id).status = "accepted"
    assert client.post(message_path, json=message).status_code == 200
    assert client.post("/api/chat/typing", json={"recipient_id": peer.id}).status_code == 200
    assert deliver.await_count == 2
