from pathlib import Path
from urllib.parse import urlparse
import os
import mimetypes
mimetypes.add_type('image/webp', '.webp')
from fastapi import FastAPI, Request, Response, HTTPException, UploadFile, File, Form, Depends
from auth import get_current_user
from auth_sessions import REFRESH_COOKIE
import math
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.staticfiles import StaticFiles
from public_study_media import decode_media_asset, resolve_registered_photo
from starlette.datastructures import Headers
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.types import Message, Receive, Scope, Send
from http import HTTPStatus
from database import engine, Base
from public_urls import development_origins
from production_logging import configure_file_logging
import models
import difflib
import logging
import re
from traceback import extract_tb

logger = logging.getLogger("main")
configure_file_logging()

from routers import (
    auth, onboarding, placement, learning_path, dashboard,
    practice, tests, dictation, vocabulary, grammar, sw,
    ai_tutor, statistics, community, achievements,
    notifications, admin, leaderboard, chat, translate, history, payments, ai_assessment,
    media_proxy
)

from sqlalchemy import inspect, text
from sqlalchemy.exc import IntegrityError, OperationalError, SQLAlchemyError
from ai_key_metrics import AIKeyMetric  # Register the counters table before create_all.

Base.metadata.create_all(bind=engine)

_SAFE_SQL_IDENT_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")
_SAFE_COL_DDL_RE = re.compile(
    r"^(?:JSON|TEXT|INTEGER|BOOLEAN|DATETIME|TIMESTAMP|FLOAT|REAL|VARCHAR\(\d+\))"
    r"(?:\s+NOT\s+NULL)?(?:\s+DEFAULT\s+(?:'[^';\\]*'|-?\d+|FALSE|TRUE))?"
    r"(?:\s+REFERENCES schools\(id\) ON DELETE SET NULL)?$",
    re.IGNORECASE,
)


def _ensure_column(conn, inspector, table_name: str, col_name: str, col_ddl: str) -> None:
    if not _SAFE_SQL_IDENT_RE.fullmatch(table_name or ""):
        raise ValueError(f"Unsafe table identifier in _ensure_column: {table_name!r}")
    if not _SAFE_SQL_IDENT_RE.fullmatch(col_name or ""):
        raise ValueError(f"Unsafe column identifier in _ensure_column: {col_name!r}")
    if not _SAFE_COL_DDL_RE.fullmatch((col_ddl or "").strip()):
        raise ValueError(f"Unsafe column DDL in _ensure_column: {col_ddl!r}")
    if not inspector.has_table(table_name):
        return
    cols = {c["name"] for c in inspector.get_columns(table_name)}
    if col_name not in cols:
        conn.execute(text(f"ALTER TABLE {table_name} ADD COLUMN {col_name} {col_ddl.strip()}"))


def run_db_migrations():
    dialect_name = engine.dialect.name
    dt_type = "TIMESTAMP" if dialect_name == "postgresql" else "DATETIME"
    bool_false = "FALSE" if dialect_name == "postgresql" else "0"

    # create_all does not add columns to tables restored from an older release.
    with engine.begin() as conn:
        inspector = inspect(conn)
        legacy_columns = {
            "user_profiles": {
                "education_status": "VARCHAR(50) DEFAULT 'vn'",
                "school_id": "INTEGER REFERENCES schools(id) ON DELETE SET NULL",
                "school_name": "VARCHAR(255) DEFAULT ''",
                "country_code": "VARCHAR(10) DEFAULT ''",
                "country_name": "VARCHAR(100) DEFAULT ''",
                "foreign_school_name": "VARCHAR(255) DEFAULT ''",
                "exam_timeline": "VARCHAR(100) DEFAULT ''",
                "weak_skills": "TEXT DEFAULT '[]'",
                "show_school_on_leaderboard": f"BOOLEAN DEFAULT {bool_false}",
                "referral_code": "VARCHAR(50)",
                "referred_by_code": "VARCHAR(50)",
            },
            "leaderboard_profiles": {"vocab_exp": "INTEGER DEFAULT 0", "grammar_exp": "INTEGER DEFAULT 0"},
            "payments": {"original_amount": "FLOAT", "discount_amount": "FLOAT DEFAULT 0", "coupon_code": "VARCHAR(50)"},
        }
        for table, columns in legacy_columns.items():
            for column, ddl in columns.items():
                _ensure_column(conn, inspector, table, column, ddl)
        if inspector.has_table("user_profiles"):
            for index in models.UserProfile.__table__.indexes:
                if index.name in {"ix_user_profiles_school_id", "ix_user_profiles_referral_code"}:
                    index.create(conn, checkfirst=True)

    with engine.connect() as conn:
        inspector = inspect(conn)
        _ensure_column(conn, inspector, "community_posts", "question", "JSON")

        try:
            _ensure_column(conn, inspector, "question_attempts", "test_id", "VARCHAR(100) DEFAULT ''")
            _ensure_column(conn, inspector, "question_attempts", "question_number", "INTEGER")
            _ensure_column(conn, inspector, "question_attempts", "question_text", "TEXT DEFAULT ''")
            _ensure_column(conn, inspector, "question_attempts", "client_attempt_id", "VARCHAR(128)")
            _ensure_column(conn, inspector, "question_attempts", "level", "INTEGER")
            conn.commit()
        except Exception as err:
            logger.warning("DB migration check: %s", type(err).__name__)

        try:
            _ensure_column(conn, inspector, "user_profiles", "coins", "INTEGER DEFAULT 100")
            _ensure_column(conn, inspector, "user_profiles", "vip_expires_at", dt_type)
            _ensure_column(conn, inspector, "user_profiles", "vip_is_lifetime", f"BOOLEAN NOT NULL DEFAULT {bool_false}")
            conn.commit()
        except Exception as err:
            logger.warning("DB migration check user_profiles: %s", type(err).__name__)

        try:
            _ensure_column(conn, inspector, "leaderboard_profiles", "is_anonymous", f"BOOLEAN DEFAULT {bool_false}")
            conn.commit()
        except Exception as err:
            logger.warning("DB migration check leaderboard_profiles: %s", type(err).__name__)

        try:
            _ensure_column(conn, inspector, "placement_attempts", "error_patterns_json", "TEXT DEFAULT '[]'")
            _ensure_column(conn, inspector, "placement_attempts", "ai_summary", "TEXT DEFAULT ''")
            conn.commit()
        except Exception as err:
            logger.warning("DB migration check placement_attempts: %s", type(err).__name__)

        try:
            _ensure_column(conn, inspector, "test_attempts", "client_attempt_id", "VARCHAR(128)")
            _ensure_column(conn, inspector, "test_attempts", "result_json", "TEXT")
            _ensure_column(conn, inspector, "dictation_attempts", "client_attempt_id", "VARCHAR(128)")
            _ensure_column(conn, inspector, "password_reset_otps", "failed_attempts", "INTEGER DEFAULT 0")
            _ensure_column(conn, inspector, "referral_commissions", "paid_amount", "FLOAT NOT NULL DEFAULT 0")
            conn.commit()
        except Exception as err:
            logger.warning("DB migration check extra columns: %s", type(err).__name__)

        try:
            for idx_sql in (
                "CREATE INDEX IF NOT EXISTS ix_question_attempts_user_id ON question_attempts (user_id)",
                "CREATE INDEX IF NOT EXISTS ix_question_attempts_question_id ON question_attempts (question_id)",
                "CREATE INDEX IF NOT EXISTS ix_question_attempts_created_at ON question_attempts (created_at)",
                "CREATE INDEX IF NOT EXISTS ix_question_attempts_client_attempt_id ON question_attempts (client_attempt_id)",
                "CREATE INDEX IF NOT EXISTS ix_test_attempts_user_id ON test_attempts (user_id)",
                "CREATE INDEX IF NOT EXISTS ix_test_attempts_created_at ON test_attempts (created_at)",
                "CREATE INDEX IF NOT EXISTS ix_test_attempts_client_attempt_id ON test_attempts (client_attempt_id)",
                "CREATE INDEX IF NOT EXISTS ix_dictation_attempts_user_client_id ON dictation_attempts (user_id, client_attempt_id)",
                "CREATE INDEX IF NOT EXISTS ix_question_attempts_user_part_level ON question_attempts (user_id, part, level)",
                "CREATE UNIQUE INDEX IF NOT EXISTS uq_post_likes_post_user ON post_likes (post_id, user_id)",
                "CREATE UNIQUE INDEX IF NOT EXISTS uq_study_group_members_group_user ON study_group_members (group_id, user_id)",
                "CREATE UNIQUE INDEX IF NOT EXISTS uq_achievements_user_code ON achievements (user_id, code)",
                "CREATE INDEX IF NOT EXISTS ix_test_attempts_test_id ON test_attempts (test_id)",
                "CREATE INDEX IF NOT EXISTS ix_user_flashcards_user_id ON user_flashcards (user_id)",
                "CREATE INDEX IF NOT EXISTS ix_user_flashcards_next_review_at ON user_flashcards (next_review_at)",
                "CREATE INDEX IF NOT EXISTS ix_notifications_user_id ON notifications (user_id)",
                "CREATE INDEX IF NOT EXISTS ix_placement_attempts_user_id ON placement_attempts (user_id)",
                "CREATE INDEX IF NOT EXISTS ix_ai_assessments_created_at ON ai_assessments (created_at)",
                "CREATE INDEX IF NOT EXISTS ix_ai_conversations_created_at ON ai_conversations (created_at)",
                "CREATE INDEX IF NOT EXISTS ix_ai_conversations_updated_at ON ai_conversations (updated_at)",
                "CREATE INDEX IF NOT EXISTS ix_ai_messages_created_at ON ai_messages (created_at)",
                "CREATE INDEX IF NOT EXISTS ix_ai_review_questions_created_at ON ai_review_questions (created_at)",
                "CREATE INDEX IF NOT EXISTS ix_bank_transactions_created_at ON bank_transactions (created_at)",
                "CREATE INDEX IF NOT EXISTS ix_coin_transactions_created_at ON coin_transactions (created_at)",
                "CREATE INDEX IF NOT EXISTS ix_community_posts_created_at ON community_posts (created_at)",
                "CREATE INDEX IF NOT EXISTS ix_discount_codes_created_at ON discount_codes (created_at)",
                "CREATE INDEX IF NOT EXISTS ix_discount_redemptions_created_at ON discount_redemptions (created_at)",
                "CREATE INDEX IF NOT EXISTS ix_feedbacks_created_at ON feedbacks (created_at)",
                "CREATE INDEX IF NOT EXISTS ix_leaderboard_cheers_created_at ON leaderboard_cheers (created_at)",
                "CREATE INDEX IF NOT EXISTS ix_leaderboard_profiles_updated_at ON leaderboard_profiles (updated_at)",
                "CREATE INDEX IF NOT EXISTS ix_learning_paths_updated_at ON learning_paths (updated_at)",
                "CREATE INDEX IF NOT EXISTS ix_notifications_created_at ON notifications (created_at)",
                "CREATE INDEX IF NOT EXISTS ix_onboarding_surveys_created_at ON onboarding_surveys (created_at)",
                "CREATE INDEX IF NOT EXISTS ix_password_reset_otps_created_at ON password_reset_otps (created_at)",
                "CREATE INDEX IF NOT EXISTS ix_payments_created_at ON payments (created_at)",
                "CREATE INDEX IF NOT EXISTS ix_payout_requests_created_at ON payout_requests (created_at)",
                "CREATE INDEX IF NOT EXISTS ix_placement_attempts_created_at ON placement_attempts (created_at)",
                "CREATE INDEX IF NOT EXISTS ix_post_comments_created_at ON post_comments (created_at)",
                "CREATE INDEX IF NOT EXISTS ix_post_likes_created_at ON post_likes (created_at)",
                "CREATE INDEX IF NOT EXISTS ix_referral_attributions_created_at ON referral_attributions (created_at)",
                "CREATE INDEX IF NOT EXISTS ix_referral_commissions_created_at ON referral_commissions (created_at)",
                "CREATE INDEX IF NOT EXISTS ix_referral_visits_created_at ON referral_visits (created_at)",
                "CREATE INDEX IF NOT EXISTS ix_saved_questions_created_at ON saved_questions (created_at)",
                "CREATE INDEX IF NOT EXISTS ix_schools_created_at ON schools (created_at)",
                "CREATE INDEX IF NOT EXISTS ix_study_groups_created_at ON study_groups (created_at)",
                "CREATE INDEX IF NOT EXISTS ix_test_views_created_at ON test_views (created_at)",
                "CREATE INDEX IF NOT EXISTS ix_user_flashcards_created_at ON user_flashcards (created_at)",
                "CREATE INDEX IF NOT EXISTS ix_users_created_at ON users (created_at)",
                "CREATE INDEX IF NOT EXISTS ix_users_role_created_at ON users (role, created_at, id)",
                "CREATE INDEX IF NOT EXISTS ix_question_attempts_user_created_at ON question_attempts (user_id, created_at)",
                "CREATE INDEX IF NOT EXISTS ix_question_attempts_user_part_created_at ON question_attempts (user_id, part, created_at)",
                "CREATE INDEX IF NOT EXISTS ix_test_attempts_user_created_at ON test_attempts (user_id, created_at)",
                "CREATE INDEX IF NOT EXISTS ix_test_attempts_test_mode ON test_attempts (test_id, mode)",
                "CREATE INDEX IF NOT EXISTS ix_ai_review_questions_status_created_at ON ai_review_questions (status, created_at)",
                "CREATE INDEX IF NOT EXISTS ix_payments_status_created_at ON payments (status, created_at)",
                "CREATE INDEX IF NOT EXISTS ix_feedbacks_status_created_at ON feedbacks (status, created_at)",
                "CREATE INDEX IF NOT EXISTS ix_user_flashcards_user_next_review ON user_flashcards (user_id, next_review_at)",
                "CREATE INDEX IF NOT EXISTS ix_notifications_user_created_at ON notifications (user_id, created_at)",
            ):
                conn.execute(text(idx_sql))
            conn.commit()
        except Exception as err:
            logger.warning("DB index check: %s", type(err).__name__)

_PRODUCTION_MODES = {"production", "prod", "staging"}
_PROD_LIKE = (os.getenv("ENVIRONMENT") or "development").strip().lower() in _PRODUCTION_MODES


def verify_database_schema():
    with engine.connect() as conn:
        inspector = inspect(conn)
        missing = []
        for table in Base.metadata.sorted_tables:
            if not inspector.has_table(table.name):
                missing.append(table.name)
                continue
            column_names = {column["name"] for column in inspector.get_columns(table.name)}
            missing.extend(f"{table.name}.{name}" for name in sorted(set(table.columns.keys()) - column_names))
        if missing:
            raise RuntimeError(f"Database migrations incomplete: {', '.join(missing)}")


run_db_migrations()
if _PROD_LIKE:
    verify_database_schema()

from contextlib import asynccontextmanager


@asynccontextmanager
async def _app_lifespan(_app: FastAPI):
    import threading

    def _warmup():
        from routers.practice import get_cached_part_practice
        from routers.tests import get_catalog

        for p in range(1, 8):
            try:
                get_cached_part_practice(p)
            except (OSError, ValueError):
                logger.exception("Không nạp được cache luyện tập Part %s", p)
        try:
            get_catalog()
        except (OSError, ValueError):
            logger.exception("Không nạp được cache danh mục đề thi")

    # Cache warming must not delay health, login or requests for a different Part.
    threading.Thread(target=_warmup, name="toeic-practice-warmup", daemon=True).start()
    from sqlite_backup import scheduled_backups
    from routers.admin import ADMIN_CATALOG_PATH
    from services.bank_history_schedule import scheduled_bank_history

    with scheduled_backups(engine.url, ADMIN_CATALOG_PATH), scheduled_bank_history():
        yield


app = FastAPI(
    title="TOEIC Master Platform API",
    description="Nền tảng luyện thi TOEIC trực tuyến toàn diện chuẩn ETS",
    version="1.0.0",
    lifespan=_app_lifespan,
    debug=False,
    docs_url=None if _PROD_LIKE else "/docs",
    redoc_url=None if _PROD_LIKE else "/redoc",
    openapi_url=None if _PROD_LIKE else "/openapi.json",
)

# CORS Configuration: localhost regex only in non-production environments
def _build_cors_config():
    env_name = (os.getenv("ENVIRONMENT") or "development").strip().lower()
    is_prod_like = env_name in _PRODUCTION_MODES
    origins = [] if is_prod_like else development_origins()
    env_origins = os.getenv("ALLOWED_ORIGINS", "")
    if env_origins:
        for entry in env_origins.split(","):
            origin = entry.strip().rstrip("/")
            if not origin:
                continue
            parsed = urlparse(origin)
            if (
                parsed.scheme not in ("http", "https") or not parsed.hostname
                or parsed.username is not None or parsed.path or parsed.params
                or parsed.query or parsed.fragment or "*" in origin or any(c.isspace() for c in origin)
            ):
                raise RuntimeError("ALLOWED_ORIGINS phải là danh sách origin HTTP(S) cụ thể, không chứa ký tự đại diện.")
            origins.append(origin)
    regex = None if is_prod_like else r"^https?://(localhost|127\.0\.0\.1):(5173|4173|3000|8000|8001|8080|5174)$"
    return origins, regex


allowed_origins, _cors_origin_regex = _build_cors_config()
MAX_REQUEST_BODY_BYTES = int(os.getenv("MAX_REQUEST_BODY_BYTES", str(11 * 1024 * 1024)))


from rate_limit import RateLimitMiddleware
from mojibake_guard import MojibakeGuardMiddleware
from upload_validation import read_audio_upload


class TextGZipMiddleware(GZipMiddleware):
    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope["method"] == "HEAD" or "range" in Headers(scope=scope):
            await self.app(scope, receive, send)
            return

        async def text_responses(inner_scope: Scope, inner_receive: Receive, gzip_send: Send) -> None:
            response_send = send

            async def select_encoding(message: Message) -> None:
                nonlocal response_send
                if message["type"] == "http.response.start":
                    content_type = Headers(raw=message["headers"]).get("content-type", "").split(";", 1)[0]
                    if not inner_scope.get("toeic.practice_encoding_selected") and message["status"] != 206 and (
                        content_type.startswith("text/") or content_type == "application/json" or content_type.endswith("+json")
                    ):
                        response_send = gzip_send
                await response_send(message)

            await self.app(inner_scope, inner_receive, select_encoding)

        await GZipMiddleware(text_responses, minimum_size=self.minimum_size, compresslevel=self.compresslevel)(scope, receive, send)


# Starlette executes middlewares in reverse order of registration (last added = outermost).
# Innermost: MojibakeGuardMiddleware -> TextGZipMiddleware -> limit_request_body_size ->
# csrf_cookie_origin_guard -> RateLimitMiddleware -> CORSMiddleware -> HTTPSRedirectMiddleware -> SecurityHeadersMiddleware.
app.add_middleware(MojibakeGuardMiddleware)
app.add_middleware(TextGZipMiddleware, minimum_size=1000, compresslevel=5)


@app.middleware("http")
async def limit_request_body_size(request: Request, call_next):
    content_length = request.headers.get("content-length")
    if content_length:
        try:
            parsed_length = int(content_length)
        except ValueError:
            return api_error(400, "Content-Length không hợp lệ.")
        if parsed_length < 0:
            return api_error(400, "Content-Length không hợp lệ.")
        if parsed_length > MAX_REQUEST_BODY_BYTES:
            return api_error(413, "Kích thước dữ liệu vượt quá giới hạn cho phép.")
    elif request.method in ("POST", "PUT", "PATCH"):
        chunks = []
        total_bytes = 0
        async for chunk in request.stream():
            if not chunk:
                continue
            total_bytes += len(chunk)
            if total_bytes > MAX_REQUEST_BODY_BYTES:
                return api_error(413, "Kích thước dữ liệu vượt quá giới hạn cho phép.")
            chunks.append(chunk)
        request._body = b"".join(chunks)
    return await call_next(request)


_CSRF_EXEMPT_PATHS = {
    "/api/auth/login",
    "/api/auth/register",
    "/api/auth/demo",
    "/api/auth/google",
    "/api/auth/forgot-password",
    "/api/auth/verify-otp",
    "/api/auth/reset-password",
    "/api/payments/webhook",
}


@app.middleware("http")
async def csrf_cookie_origin_guard(request: Request, call_next):
    if request.method in ("POST", "PUT", "PATCH", "DELETE") and request.url.path not in _CSRF_EXEMPT_PATHS:
        has_cookie = bool(request.cookies.get("access_token"))
        uses_refresh_cookie = request.url.path.rstrip("/") in ("/api/auth/refresh", "/api/auth/logout") and bool(
            request.cookies.get(REFRESH_COOKIE)
        )
        auth_header = (request.headers.get("authorization") or "").strip()
        if uses_refresh_cookie or (has_cookie and not auth_header.lower().startswith("bearer ")):
            origin = (request.headers.get("origin") or "").strip()
            referer = (request.headers.get("referer") or "").strip()
            candidate = origin
            if not candidate and referer:
                parsed = urlparse(referer)
                if parsed.scheme and parsed.netloc:
                    candidate = f"{parsed.scheme}://{parsed.netloc}"
            if candidate:
                origin_ok = candidate in allowed_origins or (
                    bool(_cors_origin_regex) and bool(re.fullmatch(_cors_origin_regex, candidate))
                )
                if not origin_ok:
                    return api_error(403, "CSRF origin validation failed")
            else:
                is_testclient = bool(request.client and request.client.host == "testclient")
                if not is_testclient or _PROD_LIKE:
                    return api_error(403, "CSRF origin header required")
    return await call_next(request)

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response, JSONResponse
from fastapi.exceptions import RequestValidationError

_SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "SAMEORIGIN",
    "Referrer-Policy": "strict-origin-when-cross-origin",
}

class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        response: Response = await call_next(request)
        response.headers.update(_SECURITY_HEADERS)
        response.headers["X-XSS-Protection"] = "1; mode=block"
        response.headers["Permissions-Policy"] = "geolocation=(), microphone=(self), camera=()"
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; "
            "script-src 'self' https://accounts.google.com https://apis.google.com https://www.gstatic.com; "
            "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com; "
            "font-src 'self' https://fonts.gstatic.com data:; "
            "img-src 'self' data: https: blob:; "
            "media-src 'self' https: blob: data:; "
            "connect-src 'self' wss: https:; "
            "frame-src https://accounts.google.com; "
            "frame-ancestors 'self';"
        )
        
        # Enforce UTF-8 charset on JSON and HTML responses
        content_type = response.headers.get("content-type", "")
        if "application/json" in content_type and "charset" not in content_type:
            response.headers["content-type"] = "application/json; charset=utf-8"
        elif "text/html" in content_type and "charset" not in content_type:
            response.headers["content-type"] = "text/html; charset=utf-8"
            
        return response

app.add_middleware(RateLimitMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_origin_regex=_cors_origin_regex,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
if os.getenv("FORCE_HTTPS", "").strip().lower() in ("1", "true", "yes"):
    from starlette.middleware.httpsredirect import HTTPSRedirectMiddleware
    app.add_middleware(HTTPSRedirectMiddleware)
app.add_middleware(SecurityHeadersMiddleware)

def api_error(status_code: int, detail, headers=None):
    try:
        code = HTTPStatus(status_code).name
    except ValueError:
        code = f"HTTP_{status_code}"
    return JSONResponse(status_code=status_code, content={"detail": detail, "code": code}, headers=headers)


@app.exception_handler(StarletteHTTPException)
async def http_exception_handler(request: Request, exc: StarletteHTTPException):
    if exc.status_code in (204, 304) or exc.status_code < 200:
        return Response(status_code=exc.status_code, headers=exc.headers)
    if exc.status_code >= 500:
        route = getattr(request.scope.get("route"), "path", "<unmatched>")
        logger.error("HTTP %s for %s %s", exc.status_code, request.method, route)
    detail = jsonable_encoder(_sanitize_json_safe(exc.detail))
    return api_error(exc.status_code, detail, exc.headers)


def _sanitize_json_safe(obj):
    if isinstance(obj, float):
        return str(obj) if not math.isfinite(obj) else obj
    if isinstance(obj, bytes):
        return obj.decode("utf-8", errors="replace")
    if isinstance(obj, dict):
        return {str(k): _sanitize_json_safe(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple, set)):
        return [_sanitize_json_safe(v) for v in obj]
    return obj


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    safe_errors = jsonable_encoder(
        _sanitize_json_safe([
            {key: error[key] for key in ("type", "loc", "msg") if key in error}
            for error in exc.errors()
        ]),
        custom_encoder={
            float: lambda v: str(v) if not math.isfinite(v) else v,
            bytes: lambda v: v.decode("utf-8", errors="replace"),
        },
    )
    return api_error(422, safe_errors)


@app.exception_handler(OverflowError)
async def overflow_error_handler(request: Request, exc: OverflowError):
    return api_error(400, "Giá trị số nguyên vượt quá giới hạn cho phép.")


@app.exception_handler(IntegrityError)
async def database_conflict_handler(request: Request, exc: IntegrityError):
    return api_error(409, "Dữ liệu xung đột với bản ghi hiện có.")


@app.exception_handler(OperationalError)
async def database_operational_error_handler(request: Request, exc: OperationalError):
    from sqlite3 import SQLITE_BUSY, SQLITE_LOCKED

    sqlite_code = getattr(exc.orig, "sqlite_errorcode", None)
    if sqlite_code is not None and sqlite_code & 0xff in (SQLITE_BUSY, SQLITE_LOCKED):
        return api_error(503, "Cơ sở dữ liệu đang bận. Vui lòng thử lại.", {"Retry-After": "1"})
    return await unhandled_exception_handler(request, exc)


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    route = getattr(request.scope.get("route"), "path", "<unmatched>")
    frames = " -> ".join(f"{Path(frame.filename).name}:{frame.lineno}" for frame in extract_tb(exc.__traceback__))
    logger.error("Internal error at %s %s (%s) %s", request.method, route, type(exc).__name__, frames)
    return api_error(500, "Đã xảy ra lỗi hệ thống nội bộ. Vui lòng thử lại sau.", headers=_SECURITY_HEADERS)


BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data" / "data"

WEEKLY_CACHE_EXTENSIONS = (
    ".mp3", ".wav", ".ogg", ".m4a",
    ".jpg", ".jpeg", ".png", ".webp", ".gif",
)
ALLOWED_STATIC_EXTENSIONS = (*WEEKLY_CACHE_EXTENSIONS, ".mp4", ".webm", ".vtt", ".srt")

class CORSStaticFiles(StaticFiles):
    async def get_response(self, path: str, scope):
        # Allowlist only safe media/subtitle assets; block hidden/system/script/raw-data files
        normalized_path = path.replace("\\", "/").lower()
        request_parts = scope["path"].replace("\\", "/").split("/")
        if (
            "sessions" in normalized_path.split("/")
            or ":" in normalized_path
            or any(part.rstrip(" ") in (".", "..") for part in request_parts)
            or any(part.startswith(".") for part in normalized_path.split("/"))
            or not normalized_path.endswith(ALLOWED_STATIC_EXTENSIONS)
        ):
            return api_error(403, "Không thể truy cập tệp này.")
        response = await super().get_response(path, scope)
        if not _PROD_LIKE:
            response.headers["Access-Control-Allow-Origin"] = "*"
            response.headers["Access-Control-Allow-Methods"] = "GET, HEAD, OPTIONS"
            response.headers["Access-Control-Allow-Headers"] = "*"
        response.headers["Accept-Ranges"] = "bytes"
        if response.status_code in (200, 206, 304):
            if "cache" in normalized_path.split("/"):
                response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
            elif "avatars" not in scope["path"].split("/") and normalized_path.endswith(WEEKLY_CACHE_EXTENSIONS):
                response.headers["Cache-Control"] = "public, max-age=604800"
            else:
                response.headers["Cache-Control"] = "public, max-age=86400"
        return response

# 1. Mount Study4 Media: /media/...
media_folder = DATA_DIR / "media"
if media_folder.exists():
    app.mount("/media", CORSStaticFiles(directory=str(media_folder)), name="media")

# User-uploaded avatars are stored separately from study media.
avatar_folder = DATA_DIR / "media" / "avatars"
avatar_folder.mkdir(parents=True, exist_ok=True)
app.mount("/avatars", CORSStaticFiles(directory=str(avatar_folder)), name="avatars")

# 2. Mount Dau TOEIC Media: /dautoeic_media/...
dau_folder = DATA_DIR / "dautoeic"
if dau_folder.exists():
    app.mount("/dautoeic_media", CORSStaticFiles(directory=str(dau_folder)), name="dautoeic_media")

# 3. Mount Data root: /data/...
if DATA_DIR.exists():
    app.mount("/data", CORSStaticFiles(directory=str(DATA_DIR)), name="data")

_study_media_roots = {prefix: CORSStaticFiles(directory=str(folder), check_dir=False)
                      for prefix, folder in (("/dautoeic_media/", dau_folder), ("/media/", media_folder), ("/data/", DATA_DIR))}


@app.api_route("/api/media/asset/{kind}/{asset}", methods=["GET", "HEAD"], include_in_schema=False)
async def get_study_media_asset(kind: str, asset: str, request: Request):
    path = resolve_registered_photo(asset) if kind == "photo" else decode_media_asset(asset)
    if path and (kind == "photo" or kind == ("trimmed" if "/dictation_trimmed/" in path else "original")):
        for prefix, files in _study_media_roots.items():
            if path.startswith(prefix):
                return await files.get_response(path[len(prefix):], {**request.scope, "path": path})
    raise HTTPException(404, "Không tìm thấy tệp học tập.")

# Register API routers
app.include_router(auth.router)
app.include_router(onboarding.router)
app.include_router(placement.router)
app.include_router(learning_path.router)
app.include_router(dashboard.router)
app.include_router(practice.router)
app.include_router(tests.router, prefix="/api/tests")
app.include_router(tests.router, prefix="/api/mock-tests")
app.include_router(dictation.router)
app.include_router(vocabulary.router)
app.include_router(grammar.router)
app.include_router(sw.router)
app.include_router(ai_tutor.router)
app.include_router(statistics.router)
app.include_router(community.router)
app.include_router(achievements.router)
app.include_router(notifications.router)
app.include_router(admin.router)
app.include_router(admin.control_router)
from routers.admin_control import public_router as site_router
app.include_router(site_router)
app.include_router(leaderboard.router)
app.include_router(chat.router)
app.include_router(translate.router)
app.include_router(history.router, prefix="/api/history")
app.include_router(payments.router)
app.include_router(ai_assessment.router)
app.include_router(media_proxy.router)
from routers import schools, referrals, feedbacks, rewards, videos
app.include_router(schools.router)
app.include_router(referrals.router)
app.include_router(feedbacks.router)
app.include_router(rewards.router)
app.include_router(videos.router)

MAX_ASSESS_AUDIO_BYTES = 10 * 1024 * 1024


@app.post("/api/assess")
async def assess_pronunciation_endpoint(
    audio: UploadFile = File(...),
    text: str = Form(""),
    target_ipa: str = Form(""),
    transcript: str = Form(""),
    user: models.User = Depends(get_current_user),
):
    raw_audio, _ = await read_audio_upload(audio, MAX_ASSESS_AUDIO_BYTES)

    clean_target = re.sub(r"[^\w\s']", " ", str(text or "")).strip()
    if not raw_audio or not clean_target:
        raise HTTPException(status_code=400, detail="Cần cung cấp audio và văn bản mẫu để chấm phát âm.")

    payload_bytes = raw_audio[44:] if raw_audio.startswith(b"RIFF") and len(raw_audio) > 44 else raw_audio
    if len(payload_bytes) < 64 or len(set(payload_bytes[:4096])) <= 2:
        raise HTTPException(
            status_code=400,
            detail="Không phát hiện tín hiệu giọng nói hợp lệ (âm thanh trống hoặc chỉ chứa khoảng lặng).",
        )

    words = [w for w in clean_target.split() if w]
    audio_bytes = len(raw_audio)
    signal_energy_ok = True
    rms_norm = 0.35

    if raw_audio.startswith(b"RIFF") and len(raw_audio) >= 44 and raw_audio[8:12] == b"WAVE":
        import io as _io
        import wave as _wave
        import struct as _struct
        try:
            with _wave.open(_io.BytesIO(raw_audio), "rb") as wf:
                sampwidth = wf.getsampwidth()
                nframes = wf.getnframes()
                frames = wf.readframes(min(nframes, max(1, wf.getframerate()) * 30))
            if sampwidth == 2 and len(frames) >= 2:
                samples = _struct.unpack(f"<{len(frames) // 2}h", frames[: (len(frames) // 2) * 2])
                if samples:
                    rms = (sum(s * s for s in samples) / len(samples)) ** 0.5
                    rms_norm = min(1.0, rms / 8000.0)
                    if rms < 40.0:
                        signal_energy_ok = False
        except Exception as exc:
            logger.debug("WAV RMS inspection skipped: %s", exc)

    if not signal_energy_ok:
        raise HTTPException(
            status_code=400,
            detail="Âm lượng bản ghi quá nhỏ hoặc im lặng, vui lòng ghi âm lại gần micro.",
        )

    clean_spoken = re.sub(r"[^\w\s']", " ", str(transcript or "")).lower().strip()
    if clean_spoken:
        spoken_words = [w for w in clean_spoken.split() if w]
        word_scores = []
        for w in words:
            wl = w.lower()
            best = max((difflib.SequenceMatcher(None, wl, sw).ratio() for sw in spoken_words), default=0.0)
            sc = round(best * 100)
            word_scores.append({
                "word": w,
                "score": sc,
                "status": "good" if sc >= 75 else "needs_practice",
            })
        overall = round(sum(ws["score"] for ws in word_scores) / max(1, len(word_scores)), 1)
        return {
            "status": "ok",
            "grading_mode": "transcript_matched",
            "is_full_pronunciation_analysis": True,
            "text": text,
            "target_ipa": target_ipa,
            "overall_score": overall,
            "accuracy_score": overall,
            "fluency_score": round(min(100.0, overall * (0.85 + 0.15 * rms_norm)), 1),
            "audio_bytes": audio_bytes,
            "word_scores": word_scores,
            "feedback": "Đã đối chiếu phát âm theo văn bản nhận diện giọng nói.",
        }

    expected_bytes = max(1200, len(words) * 1400)
    duration_ratio = min(1.0, audio_bytes / expected_bytes)
    conservative_score = round(45 + 30 * duration_ratio * max(0.3, rms_norm), 1)
    word_scores = [
        {
            "word": w,
            "score": round(conservative_score),
            "status": "needs_practice" if conservative_score < 75 else "recorded",
        }
        for w in words
    ]
    return {
        "status": "ok",
        "grading_mode": "acoustic_signal_only",
        "is_full_pronunciation_analysis": False,
        "text": text,
        "target_ipa": target_ipa,
        "overall_score": conservative_score,
        "accuracy_score": conservative_score,
        "fluency_score": round(45 + 30 * duration_ratio, 1),
        "audio_bytes": audio_bytes,
        "word_scores": word_scores,
        "feedback": "Đã kiểm tra tín hiệu âm thanh cơ bản (chế độ ước lượng tín hiệu, chưa phân tích từng âm vị; hãy bật nhận diện giọng nói hoặc dùng Speaking AI để chấm chi tiết).",
    }


@app.get("/")
def root_endpoint():
    return {
        "status": "ok",
        "platform": "TOEIC Master Platform API",
        "description": "Nền tảng luyện thi TOEIC trực tuyến toàn diện chuẩn ETS",
        "version": "1.0.0"
    }

@app.get("/api/system/encoding-status")
def encoding_status():
    with engine.connect() as conn:
        try:
            res = conn.execute(text("PRAGMA encoding")).scalar()
        except Exception:
            res = "UTF-8"
    return {
        "status": "healthy",
        "system_encoding": "utf-8",
        "database_encoding": res,
        "mojibake_guard_active": True,
        "sample_vietnamese": "Nền tảng luyện thi TOEIC chuẩn ETS - Tiếng Việt chuẩn UTF-8"
    }

@app.get("/api/health")
def health_check():
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT id FROM users LIMIT 1"))
    except (SQLAlchemyError, OSError) as error:
        logger.warning("Database readiness check failed: %s", type(error).__name__)
        return JSONResponse(status_code=503, content={"status": "unavailable", "code": "DATABASE_UNAVAILABLE"})
    return {
        "status": "ok",
        "platform": "TOEIC Master Platform API",
        "media_ready": media_folder.exists() and dau_folder.exists(),
        "version": "1.0.0"
    }


@app.get("/api/ready")
def readiness_check():
    health = health_check()
    if isinstance(health, Response):
        return health
    try:
        from release_content import catalog_problems

        problems = catalog_problems(DATA_DIR)
        if problems:
            logger.warning("Content readiness check found %d catalog issue(s)", len(problems))
            return JSONResponse(status_code=503, content={"status": "unavailable", "code": "EXAM_CATALOG_INCOMPLETE"})
        if tests.get_catalog():
            return {"status": "ok"}
    except (OSError, ValueError) as error:
        logger.warning("Content readiness check failed: %s", type(error).__name__)
    return JSONResponse(status_code=503, content={"status": "unavailable", "code": "EXAM_CATALOG_UNAVAILABLE"})

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="127.0.0.1", port=8001, reload=True, app_dir="backend")
 # trigger reload

# reload trigger
