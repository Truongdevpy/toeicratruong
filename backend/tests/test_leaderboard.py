import pytest
from uuid import uuid4
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, insert
from sqlalchemy.orm import Session, sessionmaker
import sys
from pathlib import Path

backend_dir = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(backend_dir))

from main import app
from database import get_db
import models
from auth import create_access_token


@pytest.mark.parametrize("period", ["weekly", "monthly"])
def test_period_rank_includes_active_learner_outside_lifetime_top_2000(period):
    from routers.leaderboard import get_leaderboard
    from timezone_utils import utc_now

    engine = create_engine("sqlite://")
    models.Base.metadata.create_all(engine)
    with Session(engine) as db:
        db.execute(insert(models.User), [
            {"id": learner, "email": f"learner{learner}@audit.invalid", "full_name": f"Learner {learner}",
             "password_hash": "unused", "role": "student"}
            for learner in range(1, 2002)
        ])
        db.execute(insert(models.LeaderboardProfile), [
            {"user_id": learner, "full_name": f"Learner {learner}", "questions_count": 100 if learner < 2001 else 1}
            for learner in range(1, 2002)
        ])
        db.add(models.QuestionAttempt(user_id=2001, question_id="q1", created_at=utc_now()))
        db.commit()

        result = get_leaderboard(category="practice", period=period, league="all", search=None,
                                 exclude_admins=True, current_user=db.get(models.User, 2001), db=db)

    assert result["total_participants"] == 2001
    assert result["podium"][0]["user_id"] == 2001
    assert result["my_rank"]["rank"] == 1
    assert result["my_rank"]["primary_num"] == 1

client = TestClient(app)

@pytest.fixture(scope="module")
def leaderboard_sessions(tmp_path_factory):
    path = tmp_path_factory.mktemp("leaderboard") / "platform.db"
    engine = create_engine(f"sqlite:///{path.as_posix()}")
    models.Base.metadata.create_all(engine)
    sessions = sessionmaker(bind=engine)
    with sessions.begin() as session:
        for index in range(3):
            session.add(models.User(email=f"rank-learner-{index}@fixture.invalid", full_name=f"Learner {index}",
                                    password_hash="unused", role="student"))

    def override_db():
        with sessions() as session:
            yield session

    with pytest.MonkeyPatch.context() as patched:
        patched.setitem(app.dependency_overrides, get_db, override_db)
        yield sessions
    engine.dispose()

@pytest.fixture(scope="module", autouse=True)
def db(leaderboard_sessions):
    with leaderboard_sessions() as session:
        yield session

@pytest.fixture
def student_user(db):
    user = db.query(models.User).filter(models.User.email == "rank-learner-0@fixture.invalid").one()
    return user

def create_user_token(user):
    return create_access_token({
        "sub": str(user.id),
        "email": user.email,
        "role": user.role,
        "token_version": user.token_version
    })

def test_get_leaderboard_guest():
    res = client.get("/api/leaderboard")
    assert res.status_code == 200
    data = res.json()
    assert "podium" in data
    assert len(data["podium"]) == 3
    assert "rankings" in data
    assert "summary" in data
    assert "leagues" in data
    assert data["podium"][0]["rank"] == 1
    assert data["podium"][1]["rank"] == 2
    assert data["podium"][2]["rank"] == 3

def test_get_leaderboard_categories():
    for cat in ["score", "streak", "practice", "growth", "grammar_exp", "vocab_exp"]:
        res = client.get(f"/api/leaderboard?category={cat}")
        assert res.status_code == 200
        data = res.json()
        assert data["category"] == cat
        assert len(data["podium"]) == 3
        assert "vocab_exp" in data["podium"][0]
        assert "grammar_exp" in data["podium"][0]
        if cat in ["grammar_exp", "vocab_exp"]:
            assert "EXP" in data["podium"][0]["primary_value"]

def test_get_leaderboard_leagues():
    res = client.get("/api/leaderboard?league=master")
    assert res.status_code == 200
    data = res.json()
    all_users = data["podium"] + data["rankings"]
    for u in all_users:
        assert u["current_score"] >= 800

def test_get_leaderboard_search():
    registration = client.post("/api/auth/register", json={
        "email": f"qa-ranking-{uuid4().hex}@example.org",
        "password": f"LocalQa-{uuid4().hex}!",
        "full_name": "QA Bách Khoa",
    })
    assert registration.status_code == 200
    user_id = registration.json()["user"]["id"]
    res = client.get("/api/leaderboard?search=Bách+Khoa")
    assert res.status_code == 200
    data = res.json()
    all_users = data["podium"] + data["rankings"]
    assert len(all_users) >= 1
    assert any("Bách Khoa" in u["school_or_org"] or "Bách Khoa" in u["full_name"] for u in all_users)
    assert any(user["user_id"] == user_id for user in all_users)

def test_get_leaderboard_with_auth(student_user):
    token = create_user_token(student_user)
    res = client.get("/api/leaderboard", headers={"Authorization": f"Bearer {token}"})
    assert res.status_code == 200
    data = res.json()
    assert data["my_rank"] is not None
    assert data["my_rank"]["user_id"] == student_user.id
    assert data["my_rank"]["is_me"] is True

def test_cheer_learner(student_user):
    # Unauthenticated cheer must fail with 401
    res = client.get("/api/leaderboard")
    data = res.json()
    all_entries = data["podium"] + data["rankings"]
    target = next((p for p in all_entries if p.get("user_id") != student_user.id), all_entries[0])
    target_id = target["id"]
    old_cheers = target["cheer_count"]

    unauth_res = client.post(f"/api/leaderboard/cheer/{target_id}")
    assert unauth_res.status_code == 401

    token = create_user_token(student_user)
    cheer_res = client.post(
        f"/api/leaderboard/cheer/{target_id}",
        headers={"Authorization": f"Bearer {token}"}
    )
    assert cheer_res.status_code == 200
    cheer_data = cheer_res.json()
    assert cheer_data["status"] == "success"
    assert cheer_data["cheer_count"] == old_cheers + 1

    # Duplicate cheer on the same VN day must be blocked
    spam_res = client.post(
        f"/api/leaderboard/cheer/{target_id}",
        headers={"Authorization": f"Bearer {token}"}
    )
    assert spam_res.status_code == 429

def test_get_leaderboard_rules():
    res = client.get("/api/leaderboard/rules")
    assert res.status_code == 200
    data = res.json()
    assert "scoring_system" in data
    assert "rewards" in data

def test_sync_leaderboard_exp(student_user):
    # Unauthenticated sync must return 401
    assert client.post("/api/leaderboard/sync-exp", json={"vocab_exp": 100}).status_code == 401

    token = create_user_token(student_user)
    headers = {"Authorization": f"Bearer {token}"}

    # Excessive fake EXP must be rejected
    fake_res = client.post("/api/leaderboard/sync-exp", json={"vocab_exp": 10_000_000}, headers=headers)
    assert fake_res.status_code == 400

    res = client.post(
        "/api/leaderboard/sync-exp",
        json={"vocab_exp": 600, "grammar_exp": 700},
        headers=headers
    )
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "success"
    assert data["vocab_exp"] >= 600
    assert data["grammar_exp"] >= 700


def test_update_leaderboard_privacy(db, student_user):
    token = create_user_token(student_user)
    # 1. Update privacy to is_anonymous = True
    res = client.post(
        "/api/leaderboard/privacy",
        json={"is_anonymous": True},
        headers={"Authorization": f"Bearer {token}"}
    )
    assert res.status_code == 200
    assert res.json()["status"] == "success"
    assert res.json()["is_anonymous"] is True

    prof = db.query(models.LeaderboardProfile).filter(models.LeaderboardProfile.user_id == student_user.id).first()
    assert prof is not None
    assert prof.is_anonymous is True

    # 2. Check leaderboard as guest: profile must be masked if anonymous
    res_lb = client.get("/api/leaderboard")
    assert res_lb.status_code == 200
    data = res_lb.json()
    all_profiles = data["podium"] + data["rankings"]
    anon_entries = [p for p in all_profiles if p["id"] == prof.id]
    if anon_entries:
        assert anon_entries[0]["full_name"] == "Người dùng ẩn danh"
        assert anon_entries[0]["is_anonymous"] is True

    # 3. Revert privacy to False
    res_revert = client.post(
        "/api/leaderboard/privacy",
        json={"is_anonymous": False},
        headers={"Authorization": f"Bearer {token}"}
    )
    assert res_revert.status_code == 200
    assert res_revert.json()["is_anonymous"] is False


def test_leaderboard_excludes_admin_accounts(db):
    admin_email = f"qa-admin-lb-{uuid4().hex}@example.org"
    admin_user = models.User(
        email=admin_email,
        password_hash="not-used",
        full_name="QA Admin Hidden",
        role="admin",
        is_active=True,
    )
    db.add(admin_user)
    db.commit()
    db.refresh(admin_user)

    db.add(
        models.LeaderboardProfile(
            user_id=admin_user.id,
            full_name="QA Admin Hidden",
            current_score=990,
            exp_points=99999,
            streak_days=50,
            questions_count=500,
            is_seed=False,
        )
    )
    db.commit()

    res_public = client.get("/api/leaderboard?search=QA+Admin+Hidden")
    assert res_public.status_code == 200
    data_public = res_public.json()
    all_public = data_public["podium"] + data_public["rankings"]
    assert all(entry.get("user_id") != admin_user.id for entry in all_public)

    admin_token = create_user_token(admin_user)
    res_as_admin = client.get("/api/leaderboard", headers={"Authorization": f"Bearer {admin_token}"})
    assert res_as_admin.status_code == 200
    data_as_admin = res_as_admin.json()
    assert data_as_admin["my_rank"] is None
    all_admin_view = data_as_admin["podium"] + data_as_admin["rankings"]
    assert all(entry.get("user_id") != admin_user.id for entry in all_admin_view)
def test_leaderboard_serializes_role_and_excludes_orphaned_admin(db):
    orphaned_admin_name = f"QA Orphaned Admin {uuid4().hex[:6]}"
    orphan = models.LeaderboardProfile(
        user_id=None,
        full_name=orphaned_admin_name,
        school_or_org="Quản trị viên",
        badge="Quản trị viên",
        current_score=990,
        exp_points=99999,
        is_seed=False,
    )
    db.add(orphan)
    db.commit()

    res_default = client.get(f"/api/leaderboard?search={orphaned_admin_name}")
    assert res_default.status_code == 200
    d_default = res_default.json()
    entries_default = d_default["podium"] + d_default["rankings"]
    assert all(e["full_name"] != orphaned_admin_name for e in entries_default)

    res_all = client.get("/api/leaderboard?exclude_admins=false")
    assert res_all.status_code == 200
    d_all = res_all.json()
    entries_all = d_all["podium"] + d_all["rankings"]
    assert len(entries_all) > 0
    assert all("role" in e for e in entries_all)
