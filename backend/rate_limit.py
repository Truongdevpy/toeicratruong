import os
import time
import re
import threading
import math
from ipaddress import ip_address
from collections import defaultdict, deque
from typing import Dict, Tuple, Optional
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from fastapi import Depends, HTTPException
import jwt

# Configuration: path regex -> (max_requests, window_seconds, require_user_id)
# require_user_id=True: rate limits per user_id if Bearer token present, falls back to IP.
# require_user_id=False: rate limits strictly per client IP (e.g. login).
RATE_LIMIT_RULES: Dict[str, Tuple[int, int, bool]] = {
    r"^/api/auth/login$": (10, 60, False),
    r"^/api/auth/register$": (10, 60, False),
    r"^/api/auth/google$": (10, 60, False),                              # 10 Google credential verifications / 60s by IP
    r"^/api/auth/forgot-password$": (10, 60, False),
    r"^/api/auth/verify-otp$": (5, 60, False),
    r"^/api/auth/reset-password$": (5, 60, False),
    r"^/api/auth/demo$": (15, 60, False),
    r"^/api/auth/refresh/?$": (60, 60, False),
    r"^/api/(mock-)?tests/[^/]+/submit$": (10, 60, True),                # 10 test submits / 60s by user_id
    r"^/api/placement-test/submit$": (10, 60, True),                    # 10 placement submits / 60s by user_id
    r"^/api/ai-tutor/chat$": (20, 60, True),                            # 20 AI chats / 60s by user_id
    r"^/api/grammar/ai-explain$": (15, 60, True),
    r"^/api/practice/(explain-question|ai-grade)$": (15, 60, True),
    r"^/api/practice/check-answers$": (60, 60, True),
    r"^/api/tests/attempts/[^/]+/ai-review$": (10, 60, True),
    r"^/api/dictation/ai-diagnose$": (20, 60, True),
    r"^/api/vocabulary/ai-(story|nuance)$": (15, 60, True),
    r"^/api/videos/[^/]+/ai-summary$": (15, 60, True),
    r"^/api/learning-path/ai-coach-plan$": (10, 60, True),
    r"^/api/sw/shadowing-ai-audio$": (15, 60, True),
    r"^/api/community/posts/[^/]+/ai-suggest$": (10, 60, True),
    r"^/api/assessment/": (10, 60, True),
    r"^/api/learning-path/recalculate$": (10, 60, True),                # 10 roadmap recalculations / 60s by user_id
    r"^/api/sw/grade-(question|test)$": (15, 60, True),                  # 15 AI Speaking/Writing gradings / 60s
    r"^/api/sw/(speaking|writing)/grade$": (15, 60, True),              # 15 AI SW submissions / 60s
    r"^/api/payments/create-order$": (10, 60, True),                    # 10 VIP order creations / 60s
    r"^/api/payments/validate-coupon$": (12, 60, True),
    r"^/api/feedbacks$": (5, 60, True),
    r"^/api/auth/avatar$": (5, 60, True),
    r"^/api/admin/control/(announcement|ad-banner)/upload-image$": (8, 60, True),
    r"^/api/assess$": (10, 60, True),
    r"^/api/community/posts$": (10, 60, True),
    r"^/api/community/posts/[^/]+/comments$": (15, 60, True),
    r"^/api/chat/": (20, 60, True),
    r"^/api/translate/lookup$": (30, 60, False),
    r"^/api/dictation/check$": (30, 60, False),
    r"^/api/practice/dictation/check$": (30, 60, False),
    r"^/api/sw/shadowing-evaluate$": (30, 60, False),
    r"^/api/referrals/track-visit$": (20, 60, False),
}

GET_RATE_LIMIT_RULES: Dict[str, Tuple[int, int, bool]] = {
    r"^/api/schools$": (60, 60, False),
    r"^/api/translate/word/": (30, 60, False),
    r"^/api/media/proxy$": (60, 60, False),
    r"^/api/dictation/tts$": (30, 60, False),
    r"^/api/(?:sw/tests/[^/]+|placement-test/questions)/?$": (30, 60, True),
    r"^/api/practice/(?:part/[1-7]|listening|reading)/?$": (60, 60, True),
}

from auth import SECRET_KEY as JWT_SECRET, ALGORITHM as JWT_ALGORITHM, get_current_user, is_user_vip_active
from database import SessionLocal
from learning_activity import lock_learner
from models import AIQuotaUsage


def _check_windows(timestamps, limits, now):
    for max_requests, window_seconds in limits:
        recent = [hit for hit in timestamps if hit > now - window_seconds]
        reset_time = math.ceil((recent[0] if recent else now) + window_seconds)
        if len(recent) >= max_requests:
            # A tier change can leave more hits than the current cap.
            next_slot = recent[-max_requests] + window_seconds
            return False, 0, max(1, math.ceil(next_slot - now)), math.ceil(next_slot), window_seconds
    return True, max_requests - len(recent) - 1, 0, reset_time, window_seconds

class SlidingWindowLimiter:
    """
    Thread-safe sliding-window in-memory rate limiter.
    Maintains a FIFO queue of timestamps for each key.
    """
    def __init__(self):
        self._history: Dict[str, deque] = defaultdict(deque)
        self._windows: Dict[str, int] = {}
        self._lock = threading.Lock()
        self._last_prune = time.time()

    def check_and_record(self, key: str, max_requests: int, window_seconds: int) -> Tuple[bool, int, int, int]:
        """
        Returns: (allowed: bool, remaining: int, retry_after: int, reset_time: int)
        """
        return self.reserve(key, ((max_requests, window_seconds),))[:4]

    def reserve(self, key: str, limits: Tuple[Tuple[int, int], ...]) -> Tuple[bool, int, int, int, int]:
        """Check all rolling windows before charging the request once."""
        now = time.time()
        longest_window = max(window for _, window in limits)

        with self._lock:
            # Periodic cleanup of empty or inactive deques every 5 minutes
            if now - self._last_prune > 300:
                self._prune_stale(now)

            q = self._history[key]
            self._windows[key] = longest_window
            while q and q[0] <= now - longest_window:
                q.popleft()

            result = _check_windows(q, limits, now)
            if result[0]:
                q.append(now)
            return result

    def _prune_stale(self, now: float):
        self._last_prune = now
        stale_keys = []
        for k, q in self._history.items():
            while q and q[0] <= now - self._windows[k]:
                q.popleft()
            if not q:
                stale_keys.append(k)
        for k in stale_keys:
            del self._history[k]
            self._windows.pop(k, None)
        for k in self._windows.keys() - self._history.keys():
            self._windows.pop(k, None)

limiter = SlidingWindowLimiter()

_TRUSTED_PROXIES = {
    ip.strip() for ip in os.getenv("TRUSTED_PROXIES", "").split(",") if ip.strip()
}


def get_client_ip(request: Request) -> str:
    """
    Resolves client IP safely. Only trusts X-Forwarded-For / X-Real-IP from explicitly configured TRUSTED_PROXIES.
    """
    peer_ip = request.client.host if request.client else "127.0.0.1"
    if peer_ip in _TRUSTED_PROXIES:
        forwarded = request.headers.get("x-forwarded-for") or request.headers.get("x-real-ip") or ""
        for hop in reversed(forwarded.split(",")):
            try:
                candidate = str(ip_address(hop.strip()))
            except ValueError:
                return peer_ip
            if candidate not in _TRUSTED_PROXIES:
                return candidate
    return peer_ip


def reserve_ai_quota(user_id: int, daily_limit: int):
    # A dedicated, short transaction survives restart and serializes spend per user.
    with SessionLocal() as db, db.begin():
        lock_learner(db, user_id)
        now = time.time()
        usage = db.get(AIQuotaUsage, user_id)
        hits = [hit for hit in usage.hits if hit > now - 86400] if usage is not None else []
        result = _check_windows(hits, ((daily_limit, 86400), (10, 60)), now)
        if result[0]:
            hits.append(now)
            if usage is None:
                db.add(AIQuotaUsage(user_id=user_id, hits=hits))
            else:
                usage.hits = hits
        return result


def require_ai_quota(user=Depends(get_current_user)):
    daily_limit = 150 if is_user_vip_active(user) else 15
    allowed, _, retry_after, reset, window = reserve_ai_quota(user.id, daily_limit)
    if not allowed:
        detail = (
            f"Bạn đã dùng hết {daily_limit} lượt AI trong 24 giờ. Vui lòng thử lại sau."
            if window == 86400 else "Bạn đang gửi yêu cầu AI quá nhanh. Vui lòng thử lại sau ít phút."
        )
        raise HTTPException(429, detail, headers={
            "Retry-After": str(retry_after),
            "X-RateLimit-Limit": str(daily_limit if window == 86400 else 10),
            "X-RateLimit-Remaining": "0",
            "X-RateLimit-Reset": str(reset),
        })
    return user

def extract_user_id_from_header(request: Request) -> Optional[str]:
    """
    Attempts to parse user identity from Bearer token or access_token cookie without raising exceptions.
    Verifies signature and expiration so expired/forged tokens cannot bypass IP buckets.
    """
    token = None
    auth_header = request.headers.get("authorization") or ""
    if auth_header.lower().startswith("bearer "):
        token = auth_header.split(" ", 1)[1].strip()
    if not token:
        token = (request.cookies.get("access_token") or "").strip()
    if not token:
        return None
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        user_id = payload.get("sub") or payload.get("user_id")
        return str(user_id) if user_id else None
    except Exception:
        return None

class RateLimitMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        path = request.url.path
        method = request.method.upper()
        prod_like = (os.getenv("ENVIRONMENT") or "development").strip().lower() in ("production", "prod", "staging")
        if prod_like and path.rstrip("/") == "/api/auth/demo" and method == "POST":
            return JSONResponse({"detail": "Tính năng đăng nhập Demo đã bị tắt.", "code": "FORBIDDEN"}, status_code=403)

        # Opt-in test suite bypass (only when TESTING=true and RATE_LIMIT_FORCE_ENABLE is not true)
        if (
            os.getenv("TESTING", "").strip().lower() in ("1", "true", "yes")
            and not prod_like
            and os.getenv("RATE_LIMIT_FORCE_ENABLE", "").strip().lower() not in ("1", "true", "yes")
            and not path.startswith("/api/auth/")
        ):
            return await call_next(request)

        rules_to_check = None
        if method in ("POST", "PUT", "PATCH", "DELETE"):
            rules_to_check = RATE_LIMIT_RULES
        elif method == "GET":
            rules_to_check = GET_RATE_LIMIT_RULES
        else:
            return await call_next(request)

        matched_rule: Optional[Tuple[str, int, int, bool]] = None
        for pattern, (max_req, win_sec, require_user) in rules_to_check.items():
            if re.match(pattern, path):
                matched_rule = (pattern, max_req, win_sec, require_user)
                break

        if not matched_rule:
            return await call_next(request)

        pattern, max_req, win_sec, prefer_user = matched_rule

        # Identify client: either user_id or IP
        key_identifier = ""
        if prefer_user:
            user_id = extract_user_id_from_header(request)
            if user_id:
                key_identifier = f"user:{user_id}"
            else:
                key_identifier = f"ip:{get_client_ip(request)}"
        else:
            key_identifier = f"ip:{get_client_ip(request)}"

        limit_key = f"{pattern}:{key_identifier}"
        allowed, remaining, retry_after, reset_time = limiter.check_and_record(
            limit_key, max_requests=max_req, window_seconds=win_sec
        )

        if not allowed:
            headers = {
                "Retry-After": str(retry_after),
                "X-RateLimit-Limit": str(max_req),
                "X-RateLimit-Remaining": "0",
                "X-RateLimit-Reset": str(reset_time),
                "Content-Type": "application/json; charset=utf-8"
            }
            return JSONResponse(
                status_code=429,
                content={
                    "detail": f"Bạn gửi yêu cầu quá nhanh. Vui lòng thử lại sau {retry_after} giây.",
                    "code": "TOO_MANY_REQUESTS",
                    "retry_after_seconds": retry_after
                },
                headers=headers
            )

        response: Response = await call_next(request)
        response.headers.setdefault("X-RateLimit-Limit", str(max_req))
        response.headers.setdefault("X-RateLimit-Remaining", str(remaining))
        response.headers.setdefault("X-RateLimit-Reset", str(reset_time))
        return response
