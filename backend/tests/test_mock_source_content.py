import json
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import models
from routers import tests as tests_router


class MemorySession:
    def __init__(self):
        self.added = []
        self.commits = 0
        self.rollbacks = 0

    def add(self, value):
        self.added.append(value)

    def commit(self):
        self.commits += 1

    def refresh(self, value):
        value.id = 123

    def rollback(self):
        self.rollbacks += 1

    def query(self, *args, **kwargs):
        class DummyQuery:
            def filter(self, *args, **kwargs):
                return self
            def first(self):
                return None
            def all(self):
                return []
            def count(self):
                return 0
        return DummyQuery()


@pytest.fixture
def source_content_client(monkeypatch, tmp_path):
    questions = [
        {
            "id": "source-vi", "question_number": 32, "passage_id": "passage-1",
            "explanation_vi": "Giải thích từ nguồn", "explanation_en": "Source explanation",
            "dich_nghia": "Bản dịch từ nguồn",
        },
        {
            "id": "existing", "question_number": 33, "passage_id": "passage-1",
            "transcript": "Existing question transcript", "explanation": "Existing explanation",
            "explanation_vi": "Không ghi đè", "explanation_en": "Do not override",
            "instruction_translation": "Bản dịch hướng dẫn hiện có",
            "vietnamese_translation": "Bản dịch câu hỏi hiện có", "dich_nghia": "Bản dịch nguồn khác",
        },
        {
            "id": "source-en", "question_number": 34, "passage_id": "passage-1",
            "transcript": "", "explanation_vi": "", "explanation_en": "English-only explanation",
            "vietnamese_translation": "Bản dịch câu hỏi hiện có", "dich_nghia": "Không ghi đè",
        },
        {"id": "without-source", "question_number": 35, "passage_id": "missing-passage"},
    ]
    for question in questions:
        question.update({
            "part": 3, "question_text": f"Question {question['question_number']}?",
            "options": {"A": "First", "B": "Second", "C": "Third", "D": "Fourth"},
            "correct_answer": "A",
        })
    source = tmp_path / "source-test.json"
    source.write_text(json.dumps({
        "meta": {"name": "Source content regression", "test_type": "lr_full"},
        "passages": [{
            "id": "passage-1", "part": 3, "passage_text": "Source passage",
            "transcript": "Transcript stored on the source passage",
        }],
        "questions": questions,
    }), encoding="utf-8")
    monkeypatch.setattr(tests_router, "find_test_file", lambda test_id: source)
    monkeypatch.setattr(tests_router, "get_catalog", lambda: [])

    db = MemorySession()
    app = FastAPI()
    app.include_router(tests_router.router, prefix="/api/mock-tests")
    app.dependency_overrides[tests_router.get_current_user_optional] = lambda: SimpleNamespace(
        id=9001, role="admin", is_vip=False, profile=None
    )
    app.dependency_overrides[tests_router.get_db] = lambda: db
    with TestClient(app) as client:
        yield client, db


@pytest.mark.parametrize("endpoint", ["detail", "submit"])
def test_source_content_survives_mock_detail_and_submit_review(source_content_client, endpoint):
    client, db = source_content_client
    if endpoint == "detail":
        response = client.get("/api/mock-tests/source-test")
        key = "questions"
    else:
        response = client.post("/api/mock-tests/source-test/submit", json={"answers": {"32": "A"}})
        key = "review_answers"
    assert response.status_code == 200
    questions = {question["question_number"]: question for question in response.json()[key]}

    assert questions[32]["transcript"] == "Transcript stored on the source passage"
    assert questions[32]["explanation"] == "Giải thích từ nguồn"
    assert questions[32]["vietnamese_translation"] == "Bản dịch từ nguồn"
    assert questions[33]["transcript"] == "Existing question transcript"
    assert questions[33]["explanation"] == "Existing explanation"
    assert questions[33]["vietnamese_translation"] == "Bản dịch hướng dẫn hiện có"
    assert questions[34]["transcript"] == "Transcript stored on the source passage"
    assert questions[34]["explanation"] == "English-only explanation"
    assert questions[34]["vietnamese_translation"] == "Bản dịch câu hỏi hiện có"
    assert questions[35]["transcript"] == ""
    assert questions[35]["explanation"] == ("Đáp án đúng là A." if endpoint == "submit" else "")
    assert questions[35]["vietnamese_translation"] == ""

    if endpoint == "submit":
        assert db.commits == 1
        saved_review = json.loads(db.added[0].review_json)
        assert saved_review[0]["transcript"] == questions[32]["transcript"]
        assert saved_review[0]["explanation"] == questions[32]["explanation"]
    else:
        assert all(isinstance(item, models.TestView) for item in db.added)
