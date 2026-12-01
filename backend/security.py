# -*- coding: utf-8 -*-
import time
import logging
import threading
from collections import defaultdict
from pathlib import Path
from typing import Optional, Dict, List, Any
from fastapi import HTTPException, status

logger = logging.getLogger("security")
logger.setLevel(logging.INFO)
if not logger.handlers:
    ch = logging.StreamHandler()
    ch.setFormatter(logging.Formatter("[SECURITY] %(asctime)s - %(levelname)s - %(message)s"))
    logger.addHandler(ch)

# Sliding window rate limiter for login brute force
# Max 5 failed attempts per 60 seconds
_login_failures: Dict[str, List[float]] = defaultdict(list)
_login_failures_lock = threading.Lock()
_last_login_prune_ts: float = 0.0
MAX_FAILURES = 5
LOCKOUT_WINDOW_SECONDS = 60
_PRUNE_INTERVAL_SECONDS = 60
_PRUNE_KEY_THRESHOLD = 128


def _prune_login_failures_locked(now: float, force: bool = False) -> None:
    global _last_login_prune_ts
    if not force and len(_login_failures) < _PRUNE_KEY_THRESHOLD and (now - _last_login_prune_ts) < _PRUNE_INTERVAL_SECONDS:
        return
    cutoff = now - LOCKOUT_WINDOW_SECONDS
    stale_keys = []
    for key, timestamps in _login_failures.items():
        recent = [t for t in timestamps if t > cutoff]
        if recent:
            _login_failures[key] = recent
        else:
            stale_keys.append(key)
    for key in stale_keys:
        _login_failures.pop(key, None)
    _last_login_prune_ts = now


def check_login_rate_limit(identifier: str) -> None:
    now = time.time()
    with _login_failures_lock:
        _prune_login_failures_locked(now)
        attempts = [t for t in _login_failures.get(identifier, []) if now - t < LOCKOUT_WINDOW_SECONDS]
        if attempts:
            _login_failures[identifier] = attempts
        else:
            _login_failures.pop(identifier, None)
        if len(attempts) >= MAX_FAILURES:
            logger.warning("Login rate limit exceeded for an account and IP.")
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Quá nhiều lần đăng nhập không thành công. Vui lòng thử lại sau 60 giây.",
                headers={"Retry-After": str(LOCKOUT_WINDOW_SECONDS)},
            )

def record_login_failure(identifier: str) -> None:
    now = time.time()
    with _login_failures_lock:
        _prune_login_failures_locked(now)
        attempts = [t for t in _login_failures.get(identifier, []) if now - t < LOCKOUT_WINDOW_SECONDS]
        attempts.append(now)
        _login_failures[identifier] = attempts
        count = len(attempts)
    logger.warning("Failed login recorded. Attempts in window: %s", count)

def clear_login_failures(identifier: str) -> None:
    with _login_failures_lock:
        _login_failures.pop(identifier, None)

def mask_email(email: str) -> str:
    """
    Masks email for privacy protection in server logs.
    Example: 'student@toeicai.vn' -> 'st***t@toeicai.vn'
    """
    if not email or "@" not in email:
        return "***"
    parts = email.split("@", 1)
    name_part, domain = parts[0], parts[1]
    if len(name_part) <= 2:
        masked_name = name_part[0] + "*"
    else:
        masked_name = name_part[:2] + "***" + name_part[-1]
    return f"{masked_name}@{domain}"

def redact_sensitive_data(val: Any) -> Any:
    """
    Recursively strips passwords, tokens, secrets, and masks emails in log payloads.
    """
    if isinstance(val, dict):
        redacted = {}
        for k, v in val.items():
            k_lower = str(k).lower()
            if any(term in k_lower for term in ("password", "token", "secret", "authorization", "cookie", "api_key", "apikey", "otp", "pin", "private_key")):
                redacted[k] = "[REDACTED]"
            elif "email" in k_lower and isinstance(v, str):
                redacted[k] = mask_email(v)
            else:
                redacted[k] = redact_sensitive_data(v)
        return redacted
    elif isinstance(val, list):
        return [redact_sensitive_data(item) for item in val]
    return val

def log_security_event(event_type: str, user_id: Optional[int] = None, details: Optional[dict] = None) -> None:
    safe_details = redact_sensitive_data(details or {})
    msg = f"Event: {event_type} | UserID: {user_id} | Details: {safe_details}"
    logger.info(msg)
    from admin_event_store import append_event
    try:
        append_event(event_type, user_id, safe_details)
    except OSError:
        logger.error('Unable to persist structured system event')

def sanitize_safe_path(base_dir: Path, requested_path: str) -> Path:
    """
    Prevents path traversal attacks (e.g., ../, null bytes).
    Resolves absolute path and verifies it stays within base_dir.
    """
    if "\0" in requested_path or "%00" in requested_path:
        raise HTTPException(status_code=400, detail="Invalid path (null byte detected)")

    resolved = (base_dir / requested_path.lstrip("/\\")).resolve()
    base_resolved = base_dir.resolve()

    try:
        resolved.relative_to(base_resolved)
    except ValueError:
        raise HTTPException(status_code=403, detail="Access denied: Path traversal detected")

    return resolved
