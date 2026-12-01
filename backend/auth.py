import os
import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional
import jwt
import bcrypt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session
from database import get_db
import models

import logging as _logging

_RETIRED_JWT_SECRET_HASH = "aae481e18c6e942b62448652e45e1c3bdbec9a4b63e1e240bd41d5936cc324d1"
_ENV_NAME = (os.getenv("ENVIRONMENT") or "development").strip().lower()
_raw_jwt_secret = (os.getenv("JWT_SECRET") or "").strip()
if _ENV_NAME in ("production", "prod", "staging"):
    if len(_raw_jwt_secret) < 32 or hashlib.sha256(_raw_jwt_secret.encode()).hexdigest() == _RETIRED_JWT_SECRET_HASH:
        raise RuntimeError("JWT_SECRET must be set to a strong >=32 char secret in production/staging.")
    SECRET_KEY = _raw_jwt_secret
elif _raw_jwt_secret:
    SECRET_KEY = _raw_jwt_secret
else:
    SECRET_KEY = secrets.token_urlsafe(48)
    _logging.getLogger(__name__).warning(
        "JWT_SECRET is not set; generated an ephemeral development key for this process."
    )

ALGORITHM = os.getenv("ALGORITHM", "HS256")
if ALGORITHM not in {"HS256", "HS384", "HS512"}:
    raise RuntimeError("ALGORITHM must be HS256, HS384 or HS512 for JWT_SECRET.")
ACCESS_TOKEN_EXPIRE_DAYS = 1
_LEGACY_SALT = b"toeic_salt_2026"
SALT = _LEGACY_SALT
_PASSWORD_HASHER = PasswordHasher()

GUEST_USER_ID = 999


def is_user_vip_active(user: Optional[models.User]) -> bool:
    """Authoritative server-side VIP/Admin check honoring vip_expires_at."""
    if not user:
        return False
    role = getattr(user, "role", None)
    if role == "admin":
        return True
    if role != "vip":
        return False
    profile = getattr(user, "profile", None)
    expires_at = getattr(profile, "vip_expires_at", None) if profile else None
    if expires_at is not None:
        if getattr(expires_at, "tzinfo", None) is not None:
            expires_at = expires_at.astimezone(timezone.utc).replace(tzinfo=None)
        if datetime.now(timezone.utc).replace(tzinfo=None) > expires_at:
            return False
    return True

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login", auto_error=False)

def hash_password(password: str) -> str:
    return _PASSWORD_HASHER.hash(password)


def needs_password_rehash(hashed_password: str) -> bool:
    return not hashed_password.startswith("$argon2id$") or _PASSWORD_HASHER.check_needs_rehash(hashed_password)

def verify_password(plain_password: str, hashed_password: str) -> bool:
    """
    Verify Argon2 hashes and preserve authentication for existing password hashes.
    """
    if not plain_password or not hashed_password:
        return False

    if hashed_password.startswith("$argon2"):
        try:
            return _PASSWORD_HASHER.verify(hashed_password, plain_password)
        except (InvalidHashError, VerificationError):
            return False

    if hashed_password.startswith(("$2a$", "$2b$", "$2y$")):
        try:
            return bcrypt.checkpw(plain_password.encode("utf-8")[:72], hashed_password.encode("ascii"))
        except (ValueError, UnicodeError):
            return False

    if hashed_password.startswith("pbkdf2_sha256$"):
        parts = hashed_password.split("$")
        if len(parts) != 3:
            return False
        _, salt_hex, expected_hex = parts
        try:
            salt = bytes.fromhex(salt_hex)
        except ValueError:
            return False
        computed = hashlib.pbkdf2_hmac("sha256", plain_password.encode("utf-8"), salt, 100000).hex()
        return hmac.compare_digest(computed, expected_hex)

    # Check Legacy fixed-salt PBKDF2-HMAC-SHA256 for existing database users
    pbkdf2_hash = hashlib.pbkdf2_hmac("sha256", plain_password.encode("utf-8"), _LEGACY_SALT, 100000).hex()
    if hmac.compare_digest(pbkdf2_hash, hashed_password):
        return True

    # Check Legacy HMAC-SHA256 for existing database users
    legacy_hash = hmac.new(_LEGACY_SALT, plain_password.encode("utf-8"), hashlib.sha256).hexdigest()
    if hmac.compare_digest(legacy_hash, hashed_password):
        return True

    return False

def create_access_token(data: dict, expires_delta: Optional[timedelta] = None) -> str:
    """
    Generates signed JWT token including token_version, iat, and exp.
    """
    to_encode = data.copy()
    now = datetime.now(timezone.utc)
    expire = now + (expires_delta or timedelta(days=ACCESS_TOKEN_EXPIRE_DAYS))
    
    if "token_version" not in to_encode:
        if "tv" in to_encode and to_encode["tv"] is not None:
            to_encode["token_version"] = to_encode["tv"]
        else:
            to_encode["token_version"] = 1
    to_encode.update({
        "iat": int(now.timestamp()),
        "exp": int(expire.timestamp())
    })
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)

def get_current_user(
    request: Request,
    token: Optional[str] = Depends(oauth2_scheme),
    db: Session = Depends(get_db)
) -> models.User:
    """
    Strict server-side JWT authentication.
    Rejects missing, expired, tampered, or revoked tokens with 401 Unauthorized.
    """
    token = token or request.cookies.get("access_token")
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Yêu cầu xác thực tài khoản (Authentication credentials required)",
            headers={"WWW-Authenticate": "Bearer"},
        )

    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token đăng nhập đã hết hạn (Token expired)",
            headers={"WWW-Authenticate": "Bearer"},
        )
    except jwt.InvalidTokenError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token đăng nhập không hợp lệ (Invalid token)",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user_id = payload.get("sub")
    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token thiếu thông tin định danh người dùng",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user = None
    if (isinstance(user_id, int) and not isinstance(user_id, bool)) or (isinstance(user_id, str) and user_id.isascii() and user_id.isdigit()):
        uid_int = int(user_id)
        if 0 < uid_int <= 9223372036854775807:
            user = db.query(models.User).filter(models.User.id == uid_int).first()
    if not user and isinstance(user_id, str):
        user = db.query(models.User).filter(models.User.email == user_id).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Tài khoản người dùng không tồn tại hoặc đã bị xóa",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not getattr(user, "is_active", True):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Tài khoản này đã bị tạm khóa hoặc vô hiệu hóa bởi Quản trị viên"
        )

    token_ver = payload.get("token_version")
    if token_ver is None or token_ver != getattr(user, "token_version", 1):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Phiên đăng nhập đã bị thu hồi hoặc đổi mật khẩu (Token revoked)",
            headers={"WWW-Authenticate": "Bearer"},
        )

    return user

def get_current_user_optional(
    request: Request,
    token: Optional[str] = Depends(oauth2_scheme),
    db: Session = Depends(get_db)
) -> Optional[models.User]:
    """
    Optional authentication for endpoints accessible to both guests and logged-in users.
    Returns None if no token or invalid token is supplied (never impersonates).
    """
    token = token or request.cookies.get("access_token")
    if not token:
        return None
    try:
        return get_current_user(request=request, token=token, db=db)
    except HTTPException:
        return None

def require_admin(
    user: models.User = Depends(get_current_user)
) -> models.User:
    """
    Strict server-side RBAC dependency. Enforces role == 'admin'.
    """
    if user.role != "admin":
        from security import log_security_event
        log_security_event('ADMIN_ACCESS_DENIED', user.id)
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Yêu cầu quyền Quản trị viên (Admin privileges required)"
        )
    return user
