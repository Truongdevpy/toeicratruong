"""Configured origins for links and requests made outside the API process."""

import os


def frontend_url() -> str:
    return (os.getenv("FRONTEND_URL") or os.getenv("PUBLIC_BASE_URL") or "https://toeicratruong.top").strip().rstrip("/")


def public_base_url() -> str:
    return (os.getenv("PUBLIC_BASE_URL") or frontend_url()).strip().rstrip("/")


def development_origins() -> list[str]:
    return [f"http://{host}:{port}" for port in (5173, 3000, 8000, 8001) for host in ("localhost", "127.0.0.1")]
