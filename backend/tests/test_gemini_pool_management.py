import sys
from pathlib import Path

backend_dir = Path(__file__).resolve().parent.parent
if str(backend_dir) not in sys.path:
    sys.path.insert(0, str(backend_dir))

try:
    from gemini_pool import GeminiKeyTracker, GeminiPoolService
except ImportError:
    from backend.gemini_pool import GeminiKeyTracker, GeminiPoolService
import json


def local_pool(monkeypatch):
    pool = GeminiPoolService()
    def set_keys(raw):
        keys = [key.strip() for key in raw.split(",") if key.strip()]
        pool.trackers = [GeminiKeyTracker(key) for key in keys]
        pool._current_index = 0
        return len(keys)
    monkeypatch.setattr(pool, "set_keys", set_keys)
    return pool


def test_add_key_preserves_existing_and_deduplicates(monkeypatch):
    pool = local_pool(monkeypatch)
    pool.set_keys("existing-key-123456789")

    count = pool.add_key("new-key-123456789")
    pool.add_key("new-key-123456789")

    assert count == 2
    assert [tracker.key for tracker in pool.trackers] == ["existing-key-123456789", "new-key-123456789"]


def test_replace_key_keeps_other_keys_and_rejects_invalid_id(monkeypatch):
    pool = local_pool(monkeypatch)
    pool.set_keys("first-key-123456789,second-key-123456789")

    assert pool.replace_key(2, "replacement-key-123456789") is True
    assert [tracker.key for tracker in pool.trackers] == ["first-key-123456789", "replacement-key-123456789"]
    assert pool.replace_key(3, "invalid") is False


def test_test_key_by_id_uses_selected_key_without_network(monkeypatch):
    pool = local_pool(monkeypatch)
    pool.set_keys("first-key-123456789,second-key-123456789")
    observed = []
    pool.test_connection = lambda key=None: observed.append(key) or {"success": True}

    assert pool.test_key_by_id(2) == {"success": True}
    assert observed == ["second-key-123456789"]
    assert pool.test_key_by_id(3)["success"] is False


def test_generate_content_fails_over_to_another_key_after_quota(monkeypatch):
    pool = local_pool(monkeypatch)
    pool.set_keys("limited-key-123456789,working-key-987654321")
    pool.models_priority = ["model-a", "model-b"]
    calls = []

    class Response:
        def __init__(self, status_code, body):
            self.status_code = status_code
            self._body = body
            self.text = json.dumps(body)

        def json(self):
            return self._body

    class Client:
        def __init__(self, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, url, **kwargs):
            calls.append(url)
            if "limited-key-123456789" in url:
                return Response(429, {"error": {"status": "RESOURCE_EXHAUSTED", "message": "daily quota exceeded"}})
            return Response(200, {"candidates": [{"content": {"parts": [{"text": "OK"}]}}]})

    monkeypatch.setattr("backend.gemini_pool.httpx.Client", Client)
    result = pool.generate_content("system", "prompt")

    assert result["success"] is True
    assert result["key_used"] == "...654321"
    assert len(calls) in (3, 4)
    assert pool.trackers[0].cooling_until > 0
    assert pool.trackers[1].request_count == 1


def test_pool_does_not_retry_keys_while_they_are_cooling(monkeypatch):
    pool = local_pool(monkeypatch)
    pool.set_keys("limited-key-123456789")
    pool.trackers[0].mark_rate_limited(3600)
    monkeypatch.setattr(pool, "_load_keys", lambda: (_ for _ in ()).throw(AssertionError("unexpected reload")))
    calls = []

    class Client:
        def __init__(self, **kwargs):
            pass
        def __enter__(self):
            return self
        def __exit__(self, *args):
            return False
        def post(self, *args, **kwargs):
            calls.append(True)
            raise AssertionError("cooling key must not be retried")

    monkeypatch.setattr("backend.gemini_pool.httpx.Client", Client)
    result = pool.generate_content("system", "prompt")
    assert result["success"] is False
    assert calls == []
    assert pool.get_keys_status()[0]["cooling_seconds"] > 0
