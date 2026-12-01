from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
import json

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from auth import create_access_token
from database import Base, get_db
import models
from personalization_engine import calculate_toeic_score
from public_study_id import public_study_id
from public_study_media import decode_media_asset
from learning_plan import refresh_learning_plan
from routers import dashboard, dictation, history, leaderboard, practice, sw, tests
from timezone_utils import get_today_vn_date, get_vn_day_start_utc, utc_now


@pytest.fixture
def learning_api(tmp_path, monkeypatch):
    engine = create_engine(f"sqlite:///{(tmp_path / 'learning.db').as_posix()}", connect_args={"timeout": 5})
    Base.metadata.create_all(engine)
    session = sessionmaker(bind=engine, autoflush=False)
    with session() as db:
        db.add_all([
            models.User(id=1, email="learner@invalid.test", full_name="Learner", role="vip", password_hash="unused"),
            models.User(id=2, email="admin@invalid.test", full_name="Admin", role="admin", password_hash="unused"),
        ])
        db.commit()
    exam = tmp_path / "test-1.json"
    exam.write_text(json.dumps({"meta": {"test_type": "lr_full"}, "questions": [
        {"id": f"q{i}", "question_number": i, "part": 1 if i <= 100 else 5,
         "question_text": f"Question {i}", "correct_answer": "A", "options": {"A": "Yes", "B": "No"}}
        for i in range(1, 201)
    ]}), encoding="utf-8")
    monkeypatch.setattr(tests, "get_catalog", lambda: [{"id": "test-1", "name": "Test 01"}])
    monkeypatch.setattr(tests, "find_test_file", lambda test_id: exam)
    monkeypatch.setattr(practice, "find_practice_question", lambda *args: {
        "id": "practice-1", "part": 1, "level": "Level 1", "correct_answer": "A",
    })
    monkeypatch.setattr(sw, "grade_sw_full_session", lambda **kwargs: {
        "total_score_estimate": 175, "ai_powered": True,
        "question_feedback": [{"question_number": 1, "issue": "Develop the response with an example."}],
    })
    app = FastAPI()
    app.include_router(tests.router, prefix="/api/mock-tests")
    app.include_router(history.router, prefix="/api/history")
    for router in (dashboard, dictation, leaderboard, practice, sw):
        app.include_router(router.router)

    def override_db():
        with session() as db:
            yield db

    app.dependency_overrides[get_db] = override_db
    headers = {"Authorization": "Bearer " + create_access_token({"sub": "1", "token_version": 1})}
    with TestClient(app) as client:
        yield client, headers, session
    engine.dispose()


def test_score_bounds_and_partial_sections():
    assert calculate_toeic_score(-1, 100, -1, 100) == (10, 5, 5)
    assert calculate_toeic_score(200, 100, 200, 100) == (990, 495, 495)
    assert calculate_toeic_score(25, 25, 0, 0) == (495, 495, 0)
    assert calculate_toeic_score(0, 0, 20, 20) == (495, 0, 495)


def test_speaking_ets_catalog_distinguishes_exams_and_questions():
    result = sw.list_sw_tests(test_type="speaking", collection="ets")
    assert result["speaking_count"] == result["total"] == 45
    assert len({row["id"] for row in result["tests"]}) == 45
    first = sw.get_sw_test_detail(result["tests"][0]["id"])
    assert len(first["questions"]) == result["tests"][0]["total_questions"]
    assert first["questions"][0]["context"]


def test_goal_recalculates_checkpoints_and_keeps_completed_lessons(learning_api):
    _, _, session = learning_api
    with session() as db:
        user = db.get(models.User, 1)
        profile = models.UserProfile(user_id=user.id, current_score=475, target_score=750)
        db.add(profile)
        path = refresh_learning_plan(db, user, profile, [])
        db.flush()
        assert [node.status for node in path.nodes[:4]] == ["completed", "completed", "in_progress", "locked"]
        path.nodes[2].progress_pct = 60
        profile.target_score = 800
        refresh_learning_plan(db, user, profile, [])
        assert path.nodes[2].progress_pct == 60
        assert path.nodes[-1].target_score_checkpoint == 800


def test_submission_rolls_back_everything_if_progress_update_fails(learning_api, monkeypatch):
    client, headers, session = learning_api
    from routers import leaderboard

    def fail(*args, **kwargs):
        raise RuntimeError("ranking update failed")

    monkeypatch.setattr(leaderboard, "sync_user_to_leaderboard", fail)
    response = client.post("/api/mock-tests/test-1/submit", headers=headers, json={
        "client_attempt_id": "failed", "user_answers": {"q1": "A"},
    })
    assert response.status_code == 500
    with session() as db:
        assert db.query(models.TestAttempt).count() == 0
        assert db.query(models.QuestionAttempt).count() == 0
        assert db.query(models.CoinTransaction).count() == 0
        assert db.query(models.UserProfile).count() == 0


def test_review_media_urls_cover_saved_and_repeat_submissions(learning_api, monkeypatch):
    client, headers, session = learning_api
    source_path = "/media/study4/sample/photo.jpg"
    exam = tests.find_test_file("test-1")
    data = json.loads(exam.read_text(encoding="utf-8"))
    data["questions"][0]["local_image"] = source_path
    exam.write_text(json.dumps(data), encoding="utf-8")
    monkeypatch.setattr(tests, "resolve_media_url", lambda path, *args: path)
    url = "/api/mock-tests/test-1/submit"
    payload = {"client_attempt_id": "review-media", "user_answers": {"q1": "A"}}

    response = client.post(url, headers=headers, json=payload)
    assert response.status_code == 200
    result = response.json()
    image_url = result["review_answers"][0]["image_url"]
    assert image_url.startswith("/api/media/asset/original/")
    assert decode_media_asset(image_url.rsplit("/", 1)[-1]) == source_path

    replay = client.post(url, headers=headers, json=payload)
    assert replay.status_code == 200
    assert replay.json()["deduplicated"]
    assert replay.json()["review_answers"][0]["image_url"] == image_url

    attempt_id = result["attempt_id"]
    with session.begin() as db:
        attempt = db.get(models.TestAttempt, attempt_id)
        assert json.loads(attempt.review_json)[0]["image_url"] == source_path
        attempt.test_id = "study4_123"

    history_response = client.get(f"/api/history/tests/{attempt_id}", headers=headers)
    assert history_response.status_code == 200
    assert history_response.json()["review_answers"][0]["image_url"] == image_url
    assert history_response.json()["test_id"] == public_study_id("study4_123")


def test_srs_rating_reschedules_due_cards_and_keeps_unreviewed_cards_saved(learning_api, monkeypatch):
    client, headers, session = learning_api
    monkeypatch.setattr(practice, "get_cached_bank_words", lambda: [])
    today_start = get_vn_day_start_utc()
    monkeypatch.setattr(practice, "utc_now", lambda: today_start + timedelta(hours=1))
    with session() as db:
        db.add_all([
            models.UserFlashcard(user_id=1, word_id="due", word="contract", ipa="/kənˈtrækt/", meaning="hợp đồng",
                                repetitions=1, next_review_at=today_start + timedelta(hours=12)),
            models.UserFlashcard(user_id=1, word_id="new", word="schedule", ipa="/ˈskedʒuːl/", meaning="lịch trình"),
        ])
        db.commit()
    due = "/api/practice/flashcards?filter_type=due"
    assert client.get(due, headers=headers).json()["cards_due_today"] == 1
    for rating, days in (("again", 1), ("hard", 2), ("good", 3), ("easy", 7)):
        result = client.post("/api/practice/flashcards/review", headers=headers, json={"word_id": "due", "rating": rating})
        assert result.status_code == 200
        assert result.json()["next_review_days"] == days
        assert result.json()["next_review_at"].endswith("Z")
    assert client.get(due, headers=headers).json()["cards_due_today"] == 0
    saved = client.get("/api/practice/flashcards?filter_type=saved", headers=headers).json()
    assert {card["word_id"] for card in saved["deck"]} == {"due", "new"}


def test_submission_retry_xp_heatmap_level_and_public_ranking(learning_api):
    client, headers, session = learning_api
    url = "/api/mock-tests/test-1/submit"
    payload = {"client_attempt_id": "full-1", "mode": "full", "time_spent_seconds": 120,
               "user_answers": {f"q{i}": "A" for i in range(1, 201)}}
    with ThreadPoolExecutor(max_workers=2) as workers:
        responses = list(workers.map(lambda _: client.post(url, headers=headers, json=payload), range(2)))
    assert all(response.status_code == 200 for response in responses)
    first, second = sorted([response.json() for response in responses], key=lambda row: bool(row.get("deduplicated")))
    assert first["total_score"] == 990
    assert first["attempt_id"] == second["attempt_id"]
    assert first["coins_added"] == 20
    assert first["streak_days"] == 1
    assert first["today_minutes"] == 2
    assert first["exp_points"] > 0

    changed = client.post(url, headers=headers, json={**payload, "user_answers": {}}).json()
    assert changed["total_score"] == 990
    listening = client.post(url, headers=headers, json={**payload, "mode": "listening", "client_attempt_id": "listening-1"}).json()
    assert listening["total_score"] == 495
    assert listening["reading_score"] is None

    question = client.post("/api/practice/submit-answer", headers=headers, json={
        "question_id": "practice-1", "part": 1, "selected_option": "A",
        "time_spent_sec": 60, "client_attempt_id": "practice-1",
    })
    assert question.status_code == 200
    assert client.get("/api/practice/progress/by-level", headers=headers).json()["levels"] == [
        {"part": 1, "level": 1, "attempted": 1, "correct": 1}
    ]
    dashboard_data = client.get("/api/dashboard/overview", headers=headers).json()
    cell = next(item for item in dashboard_data["study_heatmap"] if item["date"] == get_today_vn_date().isoformat())
    assert cell["minutes"] > 0
    assert dashboard_data["streak"]["days"] >= 1

    rank = client.get("/api/leaderboard?exclude_admins=false", headers=headers).json()
    entries = rank["podium"] + rank["rankings"]
    assert all(row["role"] != "admin" for row in entries)
    row = next(row for row in entries if row["id"] == rank["my_rank"]["id"])
    assert (row["rank"], row["primary_value"]) == (rank["my_rank"]["rank"], rank["my_rank"]["primary_value"])
    with session() as db:
        assert db.query(models.TestAttempt).count() == 2
        assert db.query(models.QuestionAttempt).count() == 301
        assert db.query(models.UserProfile).filter_by(user_id=1).one().current_score == 990
        assert db.query(models.CoinTransaction).count() == 3


def test_practice_passage_submission_is_atomic_and_replay_safe(learning_api):
    client, headers, session = learning_api
    url = "/api/history/record-questions"
    questions = [
        {"question_id": "passage-1", "part": 3, "selected_option": "A", "client_attempt_id": "part-3-first"},
        {"question_id": "passage-2", "part": 3, "selected_option": "B", "client_attempt_id": "part-3-second"},
    ]
    failed = client.post(url, headers=headers, json=[questions[0], {**questions[1], "part": 9}])
    assert failed.status_code == 400
    with session() as db:
        assert db.query(models.QuestionAttempt).count() == 0
        assert db.query(models.CoinTransaction).count() == 0
        assert db.query(models.LeaderboardProfile).count() == 0

    first = client.post(url, headers=headers, json=questions)
    replay = client.post(url, headers=headers, json=questions)
    assert first.status_code == replay.status_code == 200
    assert [item["is_correct"] for item in first.json()["attempts"]] == [True, False]
    first_result, second_result = first.json()["attempts"]
    assert second_result["exp_points"] == first_result["exp_points"] + 2
    assert [item["id"] for item in first.json()["attempts"]] == [item["id"] for item in replay.json()["attempts"]]
    assert all(item["deduplicated"] for item in replay.json()["attempts"])
    with session() as db:
        assert db.query(models.QuestionAttempt).count() == 2
        assert db.query(models.CoinTransaction).count() == 1
        assert db.query(models.LeaderboardProfile).one().streak_days == 1


@pytest.mark.parametrize("skill", ["speaking", "writing", "dictation"])
def test_other_study_routes_are_idempotent(learning_api, skill):
    client, headers, session = learning_api
    if skill == "dictation":
        url = "/api/dictation/submit-attempt"
        payload = {"challenge_id": "d1", "set_id": "s1", "part": 2, "accuracy_pct": 97,
                   "is_correct": True, "time_spent_sec": 60}
    else:
        url = "/api/sw/grade-test"
        payload = {"test_id": f"demo-{skill}", "test_type": skill, "time_spent_seconds": 60,
                   "answers": [{"question_number": 1, "user_answer": "A complete response."}]}
    payload["client_attempt_id"] = "stable-key"
    first = client.post(url, headers=headers, json=payload)
    second = client.post(url, headers=headers, json=payload)
    assert first.status_code == second.status_code == 200
    assert first.json()["attempt_id"] == second.json()["attempt_id"]
    assert second.json()["deduplicated"]
    assert first.json()["streak_days"] == first.json()["today_minutes"] == 1
    if skill != "dictation":
        attempt_id = first.json()["attempt_id"]
        review = client.get(f"/api/history/tests/{attempt_id}", headers=headers).json()["review_answers"]
        assert review[0]["feedback"] == "Develop the response with an example."
    with session() as db:
        assert db.query(models.CoinTransaction).count() == 1
        assert db.query(models.LeaderboardProfile).filter_by(user_id=1).one().exp_points > 0


def test_dictation_public_ids_keep_catalog_progress_and_legacy_submissions(learning_api, monkeypatch):
    client, headers, session = learning_api
    set_id = "study4_123_part2"
    challenge_id = f"{set_id}_q1"
    public_challenge = public_study_id(challenge_id)
    public_set = public_study_id(set_id)
    monkeypatch.setattr(dictation, "get_challenges", lambda: [{
        "id": challenge_id, "set_id": set_id, "part": 2, "set_title": "Part 2",
        "collection": "Test", "difficulty": "Easy", "full_sentence": "Please sign here.",
        "lines": ["Please sign here."],
    }])
    url = "/api/dictation"
    catalog = client.get(f"{url}/sets").json()["sets"][0]
    assert catalog["id"] == public_set
    assert catalog["item_ids"] == [public_challenge]
    assert client.get(f"{url}/sets/{set_id}").json() == client.get(f"{url}/sets/{public_set}").json()
    assert client.get(f"{url}/challenges/{public_challenge}").json()["id"] == public_challenge
    assert client.get(f"{url}/challenges?challenge_id={public_challenge}").json()["challenges"][0]["id"] == public_challenge
    assert client.post(f"{url}/check", json={"challenge_id": public_challenge, "user_text": "Please sign here."}).json()["accuracy_pct"] == 100

    payload = {"client_attempt_id": "dictation-history", "challenge_id": challenge_id, "set_id": set_id,
               "accuracy_pct": 97, "is_correct": True}
    first = client.post(f"{url}/submit-attempt", headers=headers, json=payload)
    replay = client.post(f"{url}/submit-attempt", headers=headers, json={
        **payload, "challenge_id": public_challenge, "set_id": public_set,
    })
    assert first.status_code == replay.status_code == 200
    assert replay.json()["deduplicated"]
    with session() as db:
        assert db.query(models.DictationAttempt).one().challenge_id == challenge_id
    history = client.get(f"{url}/history", headers=headers).json()["history"]
    assert history[public_challenge]["bestAccuracy"] == 97
    assert history[public_challenge]["challengeId"] == public_challenge
    assert challenge_id not in history
