import atexit
import os
import sqlite3
import sys
import tempfile
from pathlib import Path
import pytest

backend_dir = Path(__file__).resolve().parent.parent
if str(backend_dir) not in sys.path:
    sys.path.insert(0, str(backend_dir))

_PROD_DB = backend_dir / "platform.db"
if "DATABASE_URL" not in os.environ:
    _TMP_TEST_DB = Path(tempfile.gettempdir()) / f"toeic_pytest_{os.getpid()}.db"
    if _PROD_DB.exists():
        _src = sqlite3.connect(_PROD_DB.resolve().as_uri() + "?mode=ro", uri=True)
        _dst = sqlite3.connect(str(_TMP_TEST_DB))
        try:
            _src.backup(_dst)
        finally:
            _dst.close()
            _src.close()
    os.environ["DATABASE_URL"] = f"sqlite:///{_TMP_TEST_DB.as_posix()}"

    def _cleanup_test_db():
        for suffix in ("", "-wal", "-shm"):
            p = Path(f"{_TMP_TEST_DB}{suffix}")
            if p.exists():
                try:
                    p.unlink()
                except OSError:
                    pass

    atexit.register(_cleanup_test_db)

os.environ.setdefault("ENVIRONMENT", "development")
os.environ.setdefault("ALLOW_DEMO_AUTH", "true")
os.environ.setdefault("ALLOW_DEV_OTP", "true")
if not os.environ.get("JWT_SECRET"):
    import secrets as _secrets
    os.environ["JWT_SECRET"] = _secrets.token_urlsafe(48)

from sqlalchemy import create_engine, delete
from sqlalchemy.orm import sessionmaker
from models import AIQuotaUsage, User
import rate_limit


@pytest.fixture(scope="session")
def quota_sessions(tmp_path_factory):
    path = tmp_path_factory.mktemp("quotas") / "quota.db"
    engine = create_engine(f"sqlite:///{path.as_posix()}")
    User.__table__.create(engine)
    AIQuotaUsage.__table__.create(engine)
    yield sessionmaker(bind=engine)
    engine.dispose()


@pytest.fixture(autouse=True)
def reset_rate_limiter_between_tests(monkeypatch, quota_sessions):
    rate_limit.limiter._history.clear()
    used_quota = False

    def open_quota_session():
        nonlocal used_quota
        used_quota = True
        return quota_sessions()

    monkeypatch.setattr(rate_limit, "SessionLocal", open_quota_session)
    yield
    rate_limit.limiter._history.clear()
    if used_quota:
        with quota_sessions.begin() as db:
            db.execute(delete(AIQuotaUsage))
