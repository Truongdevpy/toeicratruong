# -*- coding: utf-8 -*-
import os
import sys
from pathlib import Path
import pytest
from fastapi.testclient import TestClient

backend_dir = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(backend_dir))

from main import app
from auth import get_current_user

client = TestClient(app)


@pytest.fixture(autouse=True)
def signed_in_learner(monkeypatch):
    monkeypatch.setitem(app.dependency_overrides, get_current_user, lambda: object())


def assert_writing_image(url):
    response = TestClient(app).head(url)
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("image/")
    assert int(response.headers["content-length"]) > 5000


def test_writing_practice_test_01_images():
    response = client.get("/api/sw/tests/wr_test_01")
    assert response.status_code == 200, f"Failed to get wr_test_01: {response.text}"
    data = response.json()
    assert "questions" in data
    questions = data["questions"]
    assert len(questions) == 8, f"Expected 8 questions, got {len(questions)}"
    
    # Check questions 1 to 5 (Part 1: Write a sentence based on a picture)
    for i in range(5):
        q = questions[i]
        q_num = q.get("question_number") or (i + 1)
        image_url = q.get("image_url")
        assert image_url, f"Question {q_num} missing image_url in wr_test_01"
        assert_writing_image(image_url)

    # Check questions 6 to 8 (Part 2 & Part 3: email and essay - no picture required)
    for i in range(5, 8):
        q = questions[i]
        assert not q.get("image_url"), f"Question {i+1} should not have an image_url: {q.get('image_url')}"

def test_all_wr_tests_part1_images_exist():
    # Test wr_test_01 to wr_test_10
    for idx in range(1, 11):
        test_id = f"wr_test_{idx:02d}"
        response = client.get(f"/api/sw/tests/{test_id}")
        assert response.status_code == 200, f"Failed to get {test_id}: {response.text}"
        data = response.json()
        questions = data.get("questions", [])
        assert len(questions) >= 5, f"Test {test_id} has fewer than 5 questions"
        
        for q_idx in range(5):
            q = questions[q_idx]
            img_url = q.get("image_url")
            assert img_url, f"{test_id} Q{q_idx+1} has no image_url"
            assert_writing_image(img_url)

def test_dau_wr_tests_part1_images_exist():
    # Test sample of dau_wr_sw tests that exist
    for test_id in ["dau_wr_sw-t01", "dau_wr_sw-t05", "dau_wr_sw-t10", "dau_wr_sw-t21", "dau_wr_sw-t30"]:
        response = client.get(f"/api/sw/tests/{test_id}")
        assert response.status_code == 200, f"Failed to get {test_id}: {response.text}"
        data = response.json()
        questions = data.get("questions", [])
        assert len(questions) >= 5, f"Test {test_id} has fewer than 5 questions"
        
        for q_idx in range(5):
            q = questions[q_idx]
            img_url = q.get("image_url")
            assert img_url, f"{test_id} Q{q_idx+1} has no image_url"
            assert_writing_image(img_url)
