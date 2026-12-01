import hashlib
import re
import secrets
from datetime import timedelta

from fastapi import HTTPException, Request, Response
from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from auth import ACCESS_TOKEN_EXPIRE_DAYS, create_access_token
from models import BrowserRefreshSession, User
from timezone_utils import utc_now


REFRESH_COOKIE = "toeic_refresh"
REFRESH_PATH = "/api/auth"
REFRESH_SESSION_MODE = "refresh-v1"
ACCESS_LIFETIME = timedelta(hours=1)
REFRESH_LIFETIME = timedelta(days=7)
ROTATION_OVERLAP = timedelta(seconds=10)


def _token_hash(token: str) -> str | None:
    if not re.fullmatch(r"[A-Za-z0-9_-]{43}", token):
        return None
    return hashlib.sha256(token.encode("ascii")).hexdigest()


def _valid_account():
    return and_(
        User.id == BrowserRefreshSession.user_id,
        User.is_active.is_(True),
        User.token_version == BrowserRefreshSession.token_version,
    )


def _matching_session(db: Session, request: Request):
    token_hash = _token_hash(request.cookies.get(REFRESH_COOKIE, ""))
    if token_hash is None:
        return None
    now = utc_now()
    match = db.query(BrowserRefreshSession, User).join(User, _valid_account()).filter(
        BrowserRefreshSession.expires_at > now,
        or_(
            BrowserRefreshSession.token_hash == token_hash,
            and_(
                BrowserRefreshSession.previous_hash == token_hash,
                BrowserRefreshSession.rotated_at > now - ROTATION_OVERLAP,
            ),
        ),
    ).first()
    return (match[0], match[1], token_hash) if match else None


def refresh_logout_user(db: Session, request: Request) -> User | None:
    match = _matching_session(db, request)
    return match[1] if match else None


def _access_cookie(response: Response, data: dict, secure: bool, lifetime: timedelta) -> str:
    token = create_access_token(data, expires_delta=lifetime)
    response.set_cookie(
        "access_token", token, httponly=True, secure=secure, samesite="lax",
        max_age=int(lifetime.total_seconds()),
    )
    return token


def _refresh_cookie(response: Response, token: str, secure: bool, max_age: int) -> None:
    response.set_cookie(
        REFRESH_COOKIE, token, path=REFRESH_PATH, httponly=True, secure=secure,
        samesite="strict", max_age=max_age,
    )


def clear_auth_cookies(response: Response, secure: bool) -> None:
    response.delete_cookie("access_token", path="/", httponly=True, secure=secure, samesite="lax")
    response.delete_cookie(
        REFRESH_COOKIE, path=REFRESH_PATH, httponly=True, secure=secure, samesite="strict",
    )


def issue_session(
    db: Session, request: Request, response: Response, claims: dict, secure: bool,
) -> dict[str, str]:
    response.headers["Cache-Control"] = "no-store"
    prior_hash = _token_hash(request.cookies.get(REFRESH_COOKIE, ""))
    mode = request.headers.get("x-toeic-session")
    if mode != REFRESH_SESSION_MODE:
        if prior_hash:
            db.query(BrowserRefreshSession).filter_by(token_hash=prior_hash).delete(synchronize_session=False)
            db.commit()
            _refresh_cookie(response, "", secure, 0)
        token = _access_cookie(response, claims, secure, timedelta(days=ACCESS_TOKEN_EXPIRE_DAYS))
        if mode == "cookie":
            return {"session": "cookie"}
        return {"access_token": token, "token_type": "bearer"}

    now = utc_now()
    expired = BrowserRefreshSession.expires_at <= now
    if prior_hash is not None:
        expired = or_(expired, BrowserRefreshSession.token_hash == prior_hash)
    db.query(BrowserRefreshSession).filter(expired).delete(synchronize_session=False)
    token = secrets.token_urlsafe(32)
    db.add(BrowserRefreshSession(
        user_id=int(claims["sub"]), token_version=claims["token_version"], token_hash=_token_hash(token),
        expires_at=now + REFRESH_LIFETIME,
    ))
    db.commit()
    _access_cookie(response, claims, secure, ACCESS_LIFETIME)
    _refresh_cookie(response, token, secure, int(REFRESH_LIFETIME.total_seconds()))
    return {"session": "cookie"}


def rotate_session(db: Session, request: Request, response: Response, secure: bool) -> None:
    match = _matching_session(db, request)
    if not match:
        raise HTTPException(401, "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.")
    session, user, token_hash = match
    if session.token_hash != token_hash:
        raise HTTPException(409, "Phiên đăng nhập vừa được làm mới.")

    now = utc_now()
    new_token = secrets.token_urlsafe(32)
    max_age = int((session.expires_at - now).total_seconds())
    if max_age < 1:
        raise HTTPException(401, "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.")
    claims = {"sub": str(user.id), "email": user.email, "role": user.role, "token_version": session.token_version}
    # The compare-and-set permits only one winner across workers and tabs.
    updated = db.query(BrowserRefreshSession).filter(
        BrowserRefreshSession.id == session.id,
        BrowserRefreshSession.token_hash == token_hash,
        BrowserRefreshSession.expires_at > now,
        select(User.id).where(_valid_account()).correlate(BrowserRefreshSession).exists(),
    ).update({
        BrowserRefreshSession.token_hash: _token_hash(new_token),
        BrowserRefreshSession.previous_hash: token_hash,
        BrowserRefreshSession.rotated_at: now,
    }, synchronize_session=False)
    if not updated:
        db.rollback()
        if _matching_session(db, request):
            raise HTTPException(409, "Phiên đăng nhập vừa được làm mới.")
        raise HTTPException(401, "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.")
    db.commit()
    response.headers["Cache-Control"] = "no-store"
    _access_cookie(response, claims, secure, min(ACCESS_LIFETIME, timedelta(seconds=max_age)))
    _refresh_cookie(response, new_token, secure, max_age)
