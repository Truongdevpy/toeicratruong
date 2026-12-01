from typing import Optional
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status, Request, Response, UploadFile, File
from sqlalchemy.orm import Session
from sqlalchemy import func
from datetime import datetime, timedelta, timezone
import json
import logging
import re
import os
import secrets
from pathlib import Path
from database import get_db
import models
import schemas
from auth import (
    hash_password, verify_password, needs_password_rehash, oauth2_scheme,
    get_current_user, is_user_vip_active,
)
from auth_sessions import REFRESH_SESSION_MODE, clear_auth_cookies, issue_session, refresh_logout_user, rotate_session
from security import check_login_rate_limit, record_login_failure, clear_login_failures, log_security_event
from rate_limit import get_client_ip
from upload_validation import read_image_upload, validate_image_bytes
from personalization_engine import generate_default_roadmap
from streak_service import calculate_user_streak, calculate_study_hours
from email_service import send_password_reset_otp_email
from services.email_service import email_configuration_error, password_reset_url
from timezone_utils import utc_now, to_iso_utc, to_naive_utc

router = APIRouter(prefix="/api/auth", tags=["auth"])
logger = logging.getLogger(__name__)
AVATAR_DIR = Path(__file__).resolve().parents[2] / "data" / "data" / "media" / "avatars"
MAX_AVATAR_SIZE = 2 * 1024 * 1024
GOOGLE_OAUTH_CLIENT_ID = os.getenv('GOOGLE_OAUTH_CLIENT_ID', '').strip()


def verify_google_credential(credential: str) -> dict:
    if not GOOGLE_OAUTH_CLIENT_ID:
        raise HTTPException(status_code=503, detail='Đăng nhập Google chưa được cấu hình trên máy chủ.')
    try:
        from google.auth.transport import requests as google_requests
        from google.oauth2 import id_token
        transport = google_requests.Request()

        def request_with_timeout(url, method="GET", body=None, headers=None, **kwargs):
            kwargs["timeout"] = 8
            return transport(url, method=method, body=body, headers=headers, **kwargs)

        claims = id_token.verify_oauth2_token(credential, request_with_timeout, GOOGLE_OAUTH_CLIENT_ID)
    except ValueError as exc:
        raise HTTPException(status_code=401, detail='Mã xác thực Google không hợp lệ hoặc đã hết hạn.') from exc
    except Exception as exc:
        raise HTTPException(status_code=503, detail='Không xác minh được kết nối Google. Vui lòng thử lại.') from exc
    if claims.get('aud') != GOOGLE_OAUTH_CLIENT_ID or claims.get('iss') not in {'accounts.google.com', 'https://accounts.google.com'} or claims.get('email_verified') is not True or not claims.get('sub') or not claims.get('email'):
        raise HTTPException(status_code=401, detail='Thông tin xác thực Google không hợp lệ.')
    return claims

def validate_email_format(email: str) -> None:
    pattern = r"^[\w\.-]+@[\w\.-]+\.\w+$"
    if not re.match(pattern, email.strip()):
        raise HTTPException(status_code=400, detail="Định dạng email không hợp lệ")

def _safe_json_list(raw: Optional[str]) -> list:
    if not raw:
        return []
    try:
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, list) else []
    except (ValueError, TypeError):
        return []


def validate_password_strength(password: str, label: str = "Mật khẩu") -> None:
    if len(password) < 8:
        raise HTTPException(status_code=400, detail=f"{label} phải có ít nhất 8 ký tự.")
    if not re.search(r"[A-Z]", password):
        raise HTTPException(status_code=400, detail=f"{label} phải có ít nhất 1 chữ cái viết hoa.")
    if not re.search(r"[a-z]", password):
        raise HTTPException(status_code=400, detail=f"{label} phải có ít nhất 1 chữ cái viết thường.")
    if not re.search(r"\d", password):
        raise HTTPException(status_code=400, detail=f"{label} phải có ít nhất 1 chữ số.")


def _should_use_secure_cookie(request: Optional[Request]) -> bool:
    env_name = (os.getenv("ENVIRONMENT") or "development").strip().lower()
    if env_name in ("production", "prod", "staging"):
        return True
    if not request:
        return False
    forwarded_proto = (request.headers.get("x-forwarded-proto") or "").split(",")[0].strip().lower()
    return request.url.scheme == "https" or forwarded_proto == "https"


def _session_response(request: Request, response: Response, db: Session, claims: dict) -> dict[str, str]:
    return issue_session(db, request, response, claims, _should_use_secure_cookie(request))


@router.post("/register", response_model=schemas.TokenResponse | schemas.CookieSessionResponse)
def register(data: schemas.UserRegister, request: Request, response: Response, db: Session = Depends(get_db)):
    email_clean = data.email.strip().lower()
    validate_email_format(email_clean)

    full_name = (data.full_name or "").strip()
    if not 2 <= len(full_name) <= 100:
        raise HTTPException(status_code=400, detail='Họ tên cần có từ 2 đến 100 ký tự.')
    if is_inappropriate_name(full_name):
        raise HTTPException(status_code=400, detail='Họ tên không hợp lệ hoặc chứa từ ngữ không phù hợp.')

    validate_password_strength(data.password, "Mật khẩu")

    existing = db.query(models.User).filter(models.User.email == email_clean).first()
    if existing:
        raise HTTPException(status_code=400, detail="Email này đã tồn tại trên hệ thống")

    user = models.User(
        email=email_clean,
        password_hash=hash_password(data.password),
        full_name=full_name,
        role="student",
        is_active=True,
        token_version=1
    )
    db.add(user)
    db.flush()

    # Create initial blank profile requiring onboarding
    user_ref_code = f"RT{100000 + user.id}"
    profile = models.UserProfile(
        user_id=user.id,
        current_score=0,
        target_score=650,
        onboarding_completed=False,
        placement_completed=False,
        referral_code=user_ref_code
    )

    # Process referral attribution if code provided
    if getattr(data, "referral_code", None) and str(data.referral_code).strip():
        ref_clean = str(data.referral_code).strip().upper()
        ref_profile = db.query(models.UserProfile).filter(
            func.upper(models.UserProfile.referral_code) == ref_clean
        ).first()
        if ref_profile and ref_profile.user_id != user.id:
            profile.referred_by_code = ref_clean
            attribution = models.ReferralAttribution(
                referrer_id=ref_profile.user_id,
                referred_user_id=user.id,
                referral_code=ref_clean,
                status="registered"
            )
            db.add(attribution)
        elif ref_profile and ref_profile.user_id == user.id:
            raise HTTPException(status_code=400, detail="Không thể sử dụng mã giới thiệu của chính mình.")
        else:
            raise HTTPException(
                status_code=400,
                detail="Mã giới thiệu không tồn tại trên hệ thống. Vui lòng kiểm tra lại hoặc để trống."
            )

    db.add(profile)

    # Create initial learning path
    path = models.LearningPath(
        user_id=user.id,
        title="Lộ trình TOEIC Cá nhân hóa",
        current_score=0,
        target_score=650
    )
    db.add(path)
    db.flush()

    nodes = generate_default_roadmap(400, 650)
    for nd in nodes:
        db.add(models.LearningNode(
            path_id=path.id,
            order_index=nd["order_index"],
            title=nd["title"],
            description=nd["description"],
            skill=nd["skill"],
            status=nd["status"],
            progress_pct=nd["progress_pct"],
            estimated_hours=nd["estimated_hours"],
            target_score_checkpoint=nd["target_score_checkpoint"],
            lessons_count=nd["lessons_count"],
            completed_lessons=nd["completed_lessons"]
        ))

    db.add(models.Notification(
        user_id=user.id,
        title="Chào mừng bạn đến với TOEIC AI!",
        message="Hãy hoàn thành Thiết lập mục tiêu và Bài đánh giá trình độ để nhận lộ trình riêng biệt.",
        type="reminder"
    ))

    db.commit()
    log_security_event("USER_REGISTERED", user.id, {"email": user.email})

    session = _session_response(request, response, db, {
        "sub": str(user.id),
        "email": user.email,
        "role": user.role,
        "token_version": user.token_version
    })
    return {
        **session,
        "user": {
            "id": user.id,
            "email": user.email,
            "full_name": user.full_name,
            "role": user.role,
            "avatar_url": user.avatar_url,
            "onboarding_completed": False,
            "placement_completed": False
        }
    }

@router.post("/login", response_model=schemas.TokenResponse | schemas.CookieSessionResponse)
def login(data: schemas.UserLogin, request: Request, response: Response, db: Session = Depends(get_db)):
    email_clean = data.email.strip().lower()
    
    # Brute-force rate limiting by email and client IP
    client_ip = get_client_ip(request)
    rate_limit_key = f"{client_ip}:{email_clean}"
    check_login_rate_limit(rate_limit_key)

    user = db.query(models.User).filter(models.User.email == email_clean).first()

    if not user or not verify_password(data.password, user.password_hash):
        record_login_failure(rate_limit_key)
        log_security_event("LOGIN_FAILED", None, {"email": email_clean, "ip": client_ip})
        raise HTTPException(status_code=400, detail="Email hoặc mật khẩu không chính xác")

    if not getattr(user, "is_active", True):
        raise HTTPException(status_code=403, detail="Tài khoản này đã bị tạm khóa hoặc vô hiệu hóa")

    verified_version = user.token_version
    if needs_password_rehash(user.password_hash):
        updated = db.query(models.User).filter(
            models.User.id == user.id,
            models.User.password_hash == user.password_hash,
            models.User.token_version == verified_version,
        ).update({models.User.password_hash: hash_password(data.password)}, synchronize_session=False)
        if not updated:
            db.rollback()
            raise HTTPException(status_code=409, detail="Thông tin đăng nhập vừa thay đổi. Vui lòng đăng nhập lại.")
        db.commit()

    # Clear rate limit counter on successful authentication
    clear_login_failures(rate_limit_key)
    log_security_event("LOGIN_SUCCESS", user.id, {"email": user.email, "ip": client_ip})

    session = _session_response(request, response, db, {
        "sub": str(user.id),
        "email": user.email,
        "role": user.role,
        "token_version": verified_version,
    })

    profile = user.profile
    return {
        **session,
        "user": {
            "id": user.id,
            "email": user.email,
            "full_name": user.full_name,
            "role": user.role,
            "avatar_url": user.avatar_url,
            "onboarding_completed": profile.onboarding_completed if profile else False,
            "placement_completed": profile.placement_completed if profile else False,
            "current_score": profile.current_score if (profile and profile.current_score is not None) else 0,
            "target_score": profile.target_score if profile else 650
        }
    }

@router.post("/logout")
def logout(
    request: Request, response: Response,
    token: Optional[str] = Depends(oauth2_scheme), db: Session = Depends(get_db),
):
    """
    Immediate token revocation (Section 24).
    Increments token_version so any previously issued JWT tokens are instantly invalidated.
    """
    try:
        user = get_current_user(request, token, db)
    except HTTPException as error:
        if token or error.status_code != 401:
            raise
        user = refresh_logout_user(db, request)
        if user is None:
            raise
    user_id = user.id
    db.query(models.User).filter_by(id=user_id).update(
        {models.User.token_version: models.User.token_version + 1}, synchronize_session=False,
    )
    db.query(models.BrowserRefreshSession).filter_by(user_id=user_id).delete(synchronize_session=False)
    db.commit()
    clear_auth_cookies(response, _should_use_secure_cookie(request))
    response.headers["Cache-Control"] = "no-store"
    log_security_event("TOKEN_REVOKED_LOGOUT", user_id)
    return {"status": "success", "message": "Đã đăng xuất và thu hồi phiên làm việc"}


@router.post("/refresh", status_code=204)
def refresh_browser_session(request: Request, response: Response, db: Session = Depends(get_db)):
    if request.headers.get("x-toeic-session") != REFRESH_SESSION_MODE:
        raise HTTPException(403, "Yêu cầu làm mới phiên trình duyệt không hợp lệ.")
    rotate_session(db, request, response, _should_use_secure_cookie(request))

@router.get("/me")
def get_me(user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    profile = user.profile
    unread_notifs = db.query(models.Notification).filter(
        models.Notification.user_id == user.id,
        models.Notification.is_read == False
    ).count()

    streak_info = calculate_user_streak(user.id, db)
    study_info = calculate_study_hours(user.id, db)

    now = utc_now()
    if profile and getattr(profile, "vip_expires_at", None):
        exp = profile.vip_expires_at
        if getattr(exp, "tzinfo", None) is not None:
            exp = exp.astimezone(timezone.utc).replace(tzinfo=None)
        if now > exp and user.role == "vip":
            from learning_activity import lock_learner

            lock_learner(db, user.id)
            db.refresh(user)
            db.refresh(profile)
            current_expiry = to_naive_utc(profile.vip_expires_at)
            if user.role == "vip" and current_expiry and current_expiry < utc_now():
                user.role = "student"
            db.commit()

    is_vip = is_user_vip_active(user)

    return {
        "id": user.id,
        "email": user.email,
        "full_name": user.full_name,
        "role": user.role,
        "is_vip": is_vip,
        "membership_tier": "admin" if user.role == "admin" else ("vip" if is_vip else "free"),
        "avatar_url": user.avatar_url,
        "profile": {
            "coins": getattr(profile, "coins", 100) if profile and getattr(profile, "coins", None) is not None else 100,
            "vip_expires_at": to_iso_utc(profile.vip_expires_at) if profile and getattr(profile, "vip_expires_at", None) else None,
            "vip_is_lifetime": bool(getattr(profile, "vip_is_lifetime", False)),
            "current_score": profile.current_score if (profile and profile.current_score is not None) else 0,
            "target_score": profile.target_score if profile else 650,
            "daily_minutes": profile.daily_minutes if profile else 45,
            "today_minutes_completed": study_info.get("today_minutes", 0),
            "streak_days": streak_info.get("streak_days", 0),
            "onboarding_completed": profile.onboarding_completed if profile else False,
            "placement_completed": profile.placement_completed if profile else False,
            "cefr_level": profile.cefr_level if profile else "B1",
            "education_status": profile.education_status if profile else "vn",
            "school_id": profile.school_id if profile else None,
            "school_name": profile.school_name if profile else "",
            "country_code": profile.country_code if profile else "",
            "country_name": profile.country_name if profile else "",
            "foreign_school_name": profile.foreign_school_name if profile else "",
            "exam_timeline": profile.exam_timeline if profile else "",
            "weak_skills": _safe_json_list(profile.weak_skills) if profile else [],
            "show_school_on_leaderboard": bool(profile.show_school_on_leaderboard) if profile else False,
            "referral_code": profile.referral_code if profile else None,
            "focus_skills": _safe_json_list(profile.focus_skills) if profile else [],
            "weak_areas": _safe_json_list(profile.weak_areas) if profile else [],
            "strengths": _safe_json_list(profile.strengths) if profile else []
        },
        "unread_notifications": unread_notifs
    }

import re as _re
import unicodedata as _unicodedata

_BAD_NAME_WORDS = {
    "dm", "dmm", "dcm", "dkm", "cl", "clmm", "vl", "vcl", "vkl", "cc", "ccc",
    "loz", "lon", "buoi", "cac", "du", "dit", "ditme", "dume", "chui", "ngu",
    "occho", "cho", "sukvat", "sucvat", "matday", "khung", "dien", "baka",
    "fuck", "fucking", "shit", "bitch", "asshole", "dick", "cock", "pussy",
    "cunt", "whore", "slut", "bastard", "nigger", "nigga", "faggot", "retard",
    "porn", "sex", "xxx", "nude", "nsfw", "hentai", "admin", "root", "system"
}

def _normalize_for_filter(text: str) -> str:
    nfkd = _unicodedata.normalize("NFKD", text.lower())
    no_accent = "".join(c for c in nfkd if not _unicodedata.combining(c))
    no_accent = no_accent.replace("đ", "d")
    return _re.sub(r"[^a-z0-9\s]", " ", no_accent)

def is_inappropriate_name(name: str) -> bool:
    cleaned = name.strip()
    if len(cleaned) < 2 or len(cleaned) > 60:
        return True
    letters = _re.findall(r"[a-zA-Z\u00C0-\u1EF9]", cleaned)
    if len(letters) < 2:
        return True
    norm = _normalize_for_filter(cleaned)
    tokens = norm.split()
    joined = "".join(tokens)
    for bad in _BAD_NAME_WORDS:
        if bad in tokens or (len(bad) >= 4 and bad in joined):
            return True
    return False

def validate_avatar_url(url: str) -> bool:
    u = url.strip()
    if not u or len(u) > 32_768:
        return False
    if u.startswith("/avatars/"):
        if len(u) > 255 or ".." in u or "\\" in u or any(ch.isspace() or ord(ch) < 32 for ch in u):
            return False
        return True
    if u.startswith("https://api.dicebear.com/"):
        if len(u) > 512 or any(ch.isspace() or ord(ch) < 32 for ch in u):
            return False
        return True
    data_image = _re.fullmatch(r"data:image/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)", u)
    if data_image:
        from base64 import b64decode
        from binascii import Error

        kind, encoded = data_image.groups()
        try:
            validate_image_bytes(b64decode(encoded, validate=True), "JPEG" if kind == "jpg" else kind.upper())
        except (Error, HTTPException):
            return False
        return True
    return False


@router.post("/avatar")
async def upload_avatar(
    file: UploadFile = File(...),
    user: models.User = Depends(get_current_user),
):
    """Store a validated user avatar and return its public URL."""
    content, extension = await read_image_upload(file, MAX_AVATAR_SIZE)
    AVATAR_DIR.mkdir(parents=True, exist_ok=True)
    filename = f"{secrets.token_hex(16)}{extension}"
    (AVATAR_DIR / filename).write_bytes(content)
    return {"avatar_url": f"/avatars/{filename}"}

@router.post("/update-profile")
def update_profile(data: dict, user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    """
    Mass Assignment Protection (Section 9).
    Only whitelisted fields (target_score, daily_minutes, full_name, avatar_url) are accepted.
    Any attempt to elevate role or change credentials is strictly ignored.
    """
    target_changed = False
    if "target_score" in data:
        from learning_activity import lock_learner
        lock_learner(db, user.id)
    profile = user.profile
    if not profile:
        profile = models.UserProfile(user_id=user.id)
        db.add(profile)

    if "target_score" in data and not isinstance(data["target_score"], bool):
        try:
            score = int(data["target_score"])
            if 10 <= score <= 990:
                target_changed = profile.target_score != score
                profile.target_score = score
        except (ValueError, TypeError, OverflowError):
            pass

    if "daily_minutes" in data and not isinstance(data["daily_minutes"], bool):
        try:
            mins = int(data["daily_minutes"])
            if 5 <= mins <= 360:
                profile.daily_minutes = mins
        except (ValueError, TypeError, OverflowError):
            pass

    if "current_score" in data and not isinstance(data["current_score"], bool):
        try:
            cscore = int(data["current_score"])
            if 0 <= cscore <= 990:
                profile.current_score = cscore
        except (ValueError, TypeError, OverflowError):
            pass

    if "education_status" in data and isinstance(data["education_status"], str):
        status_val = data["education_status"].strip().lower()
        if status_val in ("vn", "abroad", "graduated_working", "other"):
            profile.education_status = status_val

    if "school_id" in data:
        raw_sid = data["school_id"]
        if raw_sid is None or raw_sid == "":
            profile.school_id = None
        elif isinstance(raw_sid, bool):
            raise HTTPException(status_code=400, detail="school_id phải là số nguyên.")
        else:
            try:
                s_id = int(raw_sid)
            except (ValueError, TypeError, OverflowError):
                raise HTTPException(status_code=400, detail="school_id phải là số nguyên.")
            if s_id < 1 or s_id > 9223372036854775807:
                raise HTTPException(status_code=400, detail="school_id không hợp lệ.")
            school_obj = db.query(models.School).filter(models.School.id == s_id).first()
            if not school_obj:
                raise HTTPException(status_code=400, detail="Trường học không tồn tại.")
            profile.school_id = school_obj.id
            profile.school_name = f"{school_obj.name} ({school_obj.short_name})" if school_obj.short_name else school_obj.name

    if "school_name" in data and isinstance(data["school_name"], str):
        profile.school_name = data["school_name"].strip()[:255]

    if "country_code" in data and isinstance(data["country_code"], str):
        profile.country_code = data["country_code"].strip()[:10]

    if "country_name" in data and isinstance(data["country_name"], str):
        profile.country_name = data["country_name"].strip()[:100]

    if "foreign_school_name" in data and isinstance(data["foreign_school_name"], str):
        profile.foreign_school_name = data["foreign_school_name"].strip()[:255]

    if "exam_timeline" in data and isinstance(data["exam_timeline"], str):
        profile.exam_timeline = data["exam_timeline"].strip()[:100]

    if "study_purpose" in data and isinstance(data["study_purpose"], str):
        profile.study_purpose = data["study_purpose"].strip()[:100]

    if "weak_skills" in data and data["weak_skills"] is not None:
        raw_ws = data["weak_skills"]
        if not isinstance(raw_ws, list):
            raise HTTPException(status_code=400, detail="weak_skills phải là danh sách chuỗi ký tự.")
        cleaned_ws = []
        for item in raw_ws[:20]:
            if not isinstance(item, str):
                raise HTTPException(status_code=400, detail="Mỗi phần tử trong weak_skills phải là chuỗi ký tự.")
            s = item.strip()[:60]
            if s:
                cleaned_ws.append(s)
        profile.weak_skills = json.dumps(cleaned_ws, ensure_ascii=False)

    if "show_school_on_leaderboard" in data:
        profile.show_school_on_leaderboard = bool(data["show_school_on_leaderboard"])

    if "full_name" in data and isinstance(data["full_name"], str):
        cleaned = data["full_name"].strip()
        if is_inappropriate_name(cleaned):
            raise HTTPException(
                status_code=400,
                detail="Tên hiển thị không hợp lệ hoặc chứa từ ngữ không phù hợp (từ 2–60 ký tự)."
            )
        user.full_name = cleaned

    if "avatar_url" in data and isinstance(data["avatar_url"], str):
        avt = data["avatar_url"].strip()
        if not validate_avatar_url(avt):
            raise HTTPException(
                status_code=400,
                detail="Ảnh đại diện không hợp lệ. Vui lòng chọn avatar có sẵn hoặc tải ảnh PNG/JPG/WEBP dưới 2MB."
            )
        user.avatar_url = avt

    # Sync changes to leaderboard profile if exists
    lb = db.query(models.LeaderboardProfile).filter(models.LeaderboardProfile.user_id == user.id).first()
    if lb:
        if profile.show_school_on_leaderboard and profile.school_name:
            lb.school_or_org = profile.school_name
        elif profile.show_school_on_leaderboard and profile.foreign_school_name:
            lb.school_or_org = profile.foreign_school_name
        elif not profile.show_school_on_leaderboard:
            lb.school_or_org = "Học viên TOEIC AI"
        if user.full_name:
            lb.full_name = user.full_name
        if user.avatar_url:
            lb.avatar_url = user.avatar_url

    # Sync study target/time updates back to latest OnboardingSurvey and LearningPath
    survey_sync_keys = {"target_score", "daily_minutes", "exam_timeline", "study_purpose", "weak_skills"}
    if any(k in data for k in survey_sync_keys):
        latest_survey = (
            db.query(models.OnboardingSurvey)
            .filter(models.OnboardingSurvey.user_id == user.id)
            .order_by(models.OnboardingSurvey.id.desc())
            .first()
        )
        if latest_survey:
            changed = False
            if "target_score" in data and profile.target_score is not None and latest_survey.target_score != profile.target_score:
                latest_survey.target_score = profile.target_score
                changed = True
            if "daily_minutes" in data and profile.daily_minutes is not None and latest_survey.daily_minutes != profile.daily_minutes:
                latest_survey.daily_minutes = profile.daily_minutes
                changed = True
            if "exam_timeline" in data and profile.exam_timeline is not None and (latest_survey.exam_timeline or "") != profile.exam_timeline:
                latest_survey.exam_timeline = profile.exam_timeline
                changed = True
            if "study_purpose" in data and profile.study_purpose is not None and (latest_survey.purpose or "") != profile.study_purpose:
                latest_survey.purpose = profile.study_purpose
                changed = True
            if "weak_skills" in data and profile.weak_skills is not None and (latest_survey.weakest_skills or "[]") != profile.weak_skills:
                latest_survey.weakest_skills = profile.weak_skills
                changed = True
            if changed:
                latest_survey.updated_at = utc_now()

        if target_changed:
            from learning_plan import refresh_learning_plan
            refresh_learning_plan(db, user, profile)

    db.commit()
    return {
        "status": "success",
        "message": "Hồ sơ đã được cập nhật thành công",
        "user": {
            "full_name": user.full_name,
            "avatar_url": user.avatar_url,
        }
    }

@router.post("/google", response_model=schemas.TokenResponse | schemas.CookieSessionResponse)
def google_auth(payload: dict, request: Request, response: Response, db: Session = Depends(get_db)):
    credential = payload.get('credential') if isinstance(payload, dict) else None
    if not isinstance(credential, str) or not credential:
        raise HTTPException(status_code=400, detail='Thiếu mã xác thực Google.')
    claims = verify_google_credential(credential)
    email = claims['email']
    full_name = claims.get('name') or email.split('@', 1)[0]
    avatar_url = claims.get('picture')

    email_clean = email.strip().lower()
    user = db.query(models.User).filter(models.User.email == email_clean).first()

    if not user:
        # Auto-register new student
        user = models.User(
            email=email_clean,
            password_hash=hash_password(secrets.token_urlsafe(48)),
            full_name=full_name or "Học viên Google",
            avatar_url=avatar_url or "",
            role="student",
            is_active=True,
            token_version=1
        )
        db.add(user)
        db.flush()

        user_ref_code = f"RT{100000 + user.id}"
        profile = models.UserProfile(
            user_id=user.id,
            current_score=0,
            target_score=700,
            onboarding_completed=False,
            placement_completed=False,
            referral_code=user_ref_code
        )
        ref_code = payload.get("referral_code")
        if ref_code and str(ref_code).strip():
            ref_clean = str(ref_code).strip().upper()
            ref_profile = db.query(models.UserProfile).filter(
                func.upper(models.UserProfile.referral_code) == ref_clean
            ).first()
            if ref_profile and ref_profile.user_id != user.id:
                profile.referred_by_code = ref_clean
                attribution = models.ReferralAttribution(
                    referrer_id=ref_profile.user_id,
                    referred_user_id=user.id,
                    referral_code=ref_clean,
                    status="registered"
                )
                db.add(attribution)
        db.add(profile)

        path = models.LearningPath(
            user_id=user.id,
            title="Lộ trình TOEIC Google Learner",
            current_score=450,
            target_score=700
        )
        db.add(path)
        db.flush()

        nodes = generate_default_roadmap(450, 700)
        for nd in nodes:
            db.add(models.LearningNode(
                path_id=path.id,
                order_index=nd["order_index"],
                title=nd["title"],
                description=nd["description"],
                skill=nd["skill"],
                status=nd["status"],
                progress_pct=nd["progress_pct"],
                estimated_hours=nd["estimated_hours"],
                target_score_checkpoint=nd["target_score_checkpoint"],
                lessons_count=nd["lessons_count"],
                completed_lessons=nd.get("completed_lessons", 0)
            ))
        db.commit()
    else:
        if not user.is_active:
            raise HTTPException(status_code=403, detail="Tài khoản này đã bị tạm khóa")
        if avatar_url and not user.avatar_url:
            user.avatar_url = avatar_url
            db.commit()

    session = _session_response(request, response, db, {"sub": str(user.id), "email": user.email, "role": user.role, "token_version": getattr(user, 'token_version', 1)})
    log_security_event("GOOGLE_AUTH_SUCCESS", user.id, {"email": user.email})

    return {
        **session,
        "user": {
            "id": user.id,
            "email": user.email,
            "full_name": user.full_name,
            "role": user.role,
            "avatar_url": user.avatar_url,
            "onboarding_completed": user.profile.onboarding_completed if user.profile else False,
            "placement_completed": user.profile.placement_completed if user.profile else False
        }
    }


@router.post("/demo", response_model=schemas.TokenResponse | schemas.CookieSessionResponse)
def login_demo(data: schemas.DemoLoginRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    """
    One-click demo login for development/testing only (blocked in production/staging).
    """
    env_name = (os.getenv("ENVIRONMENT") or "").strip().lower()
    allow_demo = (os.getenv("ALLOW_DEMO_AUTH") or "false").strip().lower()
    if env_name != "development" or allow_demo != "true":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Tính năng đăng nhập Demo đã bị tắt (chỉ mở khi ENVIRONMENT=development và ALLOW_DEMO_AUTH=true)."
        )
    role = (data.role or "student").lower()
    if role not in ["student", "vip", "admin"]:
        role = "student"

    email_map = {
        "admin": "admin@toeicai.vn",
        "vip": "vip@toeicai.vn",
        "student": "student@toeicai.vn"
    }
    name_map = {
        "admin": "Quản trị viên Hệ thống",
        "vip": "Học viên VIP Pro (Nguyễn Hoàng Nam)",
        "student": "Học viên Thường (Trần Quang Trường)"
    }
    avatar_map = {
        "admin": "",
        "vip": "",
        "student": ""
    }

    email = email_map[role]
    user = db.query(models.User).filter(models.User.email == email).first()

    if not user:
        pwd = secrets.token_urlsafe(16)
        user = models.User(
            email=email,
            password_hash=hash_password(pwd),
            full_name=name_map[role],
            role=role,
            avatar_url=avatar_map[role],
            is_active=True,
            token_version=1
        )
        db.add(user)
        db.commit()
        db.refresh(user)

        profile = models.UserProfile(
            user_id=user.id,
            onboarding_completed=True,
            placement_completed=True,
            current_score=785 if role in ["vip", "admin"] else 425,
            target_score=850 if role in ["vip", "admin"] else 650,
            streak_days=14 if role in ["vip", "admin"] else 3,
            today_minutes_completed=35,
            daily_minutes=45
        )
        db.add(profile)
        db.commit()
        db.refresh(user)
    else:
        changed = False
        if user.role != role:
            user.role = role
            changed = True
        if role == "vip":
            prof = user.profile or models.UserProfile(user_id=user.id)
            if not user.profile:
                db.add(prof)
            _demo_exp = prof.vip_expires_at.astimezone(timezone.utc).replace(tzinfo=None) if (prof.vip_expires_at and getattr(prof.vip_expires_at, 'tzinfo', None) is not None) else prof.vip_expires_at
            if not _demo_exp or _demo_exp <= utc_now():
                prof.vip_expires_at = utc_now() + timedelta(days=365)
            changed = True
        if changed:
            db.commit()
            db.refresh(user)

    session = _session_response(request, response, db, {
        "sub": str(user.id),
        "email": user.email,
        "role": user.role,
        "token_version": getattr(user, "token_version", 1)
    })


    profile = user.profile
    return {
        **session,
        "user": {
            "id": user.id,
            "email": user.email,
            "full_name": user.full_name,
            "role": user.role,
            "avatar_url": user.avatar_url,
            "onboarding_completed": profile.onboarding_completed if profile else True,
            "placement_completed": profile.placement_completed if profile else True,
            "current_score": profile.current_score if profile else 500,
            "target_score": profile.target_score if profile else 750
        }
    }


@router.post("/forgot-password")
def forgot_password(data: schemas.ForgotPasswordRequest, background_tasks: BackgroundTasks, db: Session = Depends(get_db)):
    email_clean = data.email.strip().lower()
    validate_email_format(email_clean)
    env_name = (os.getenv("ENVIRONMENT") or "development").strip().lower()
    if env_name in ("production", "prod", "staging") and (problem := email_configuration_error()):
        logger.warning("Password reset temporarily unavailable: check %s", problem)
        raise HTTPException(status_code=503, detail="Dịch vụ gửi email đặt lại mật khẩu tạm thời chưa khả dụng. Vui lòng liên hệ hỗ trợ.")

    generic_msg = (
        f"Nếu email {email_clean} đã được đăng ký, Mã xác thực OTP đã được gửi đến hộp thư của bạn (kể cả mục Spam)."
    )
    user = db.query(models.User).filter(models.User.email == email_clean).first()
    if not user or not user.is_active:
        return {"message": generic_msg, "email": email_clean}

    from learning_activity import lock_learner
    lock_learner(db, user.id)

    # Invalidate previous unused OTPs for this email
    db.query(models.PasswordResetOTP).filter(
        models.PasswordResetOTP.email == email_clean,
        models.PasswordResetOTP.is_used == False
    ).update({"is_used": True})

    # Generate 6-digit OTP
    otp_code = f"{secrets.randbelow(900000) + 100000}"
    expires_at = utc_now() + timedelta(minutes=15)
    reset_token = secrets.token_urlsafe(32)

    otp_record = models.PasswordResetOTP(
        email=email_clean,
        otp_code=otp_code,
        reset_token=reset_token,
        is_used=False,
        expires_at=expires_at
    )
    db.add(otp_record)
    db.commit()

    # Send email
    background_tasks.add_task(send_password_reset_otp_email, email_clean, otp_code, user.full_name,
                              password_reset_url(email_clean, reset_token))

    allow_dev_otp = env_name not in ("production", "prod", "staging") and os.getenv("ALLOW_DEV_OTP", "").strip().lower() == "true"
    resp = {
        "message": generic_msg,
        "email": email_clean,
    }
    if allow_dev_otp:
        resp["dev_otp"] = otp_code
    return resp


_MAX_OTP_ATTEMPTS = 5


def _record_otp_failure(db: Session, email_clean: str) -> None:
    active_otps = db.query(models.PasswordResetOTP).filter(
        models.PasswordResetOTP.email == email_clean,
        models.PasswordResetOTP.is_used == False
    ).all()
    if not active_otps:
        return
    for rec in active_otps:
        attempts = (getattr(rec, "failed_attempts", 0) or 0) + 1
        rec.failed_attempts = attempts
        if attempts >= _MAX_OTP_ATTEMPTS:
            rec.is_used = True
    db.commit()


@router.post("/verify-otp")
def verify_otp(data: schemas.VerifyOTPRequest, db: Session = Depends(get_db)):
    email_clean = data.email.strip().lower()
    otp_clean = data.otp.strip()

    record = db.query(models.PasswordResetOTP).filter(
        models.PasswordResetOTP.email == email_clean,
        models.PasswordResetOTP.otp_code == otp_clean,
        models.PasswordResetOTP.is_used == False
    ).order_by(models.PasswordResetOTP.id.desc()).first()

    if not record:
        _record_otp_failure(db, email_clean)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Mã OTP không chính xác hoặc đã được sử dụng. Vui lòng thử lại."
        )
    if (getattr(record, "failed_attempts", 0) or 0) >= _MAX_OTP_ATTEMPTS:
        record.is_used = True
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Mã OTP đã bị khóa do nhập sai quá nhiều lần. Vui lòng yêu cầu mã mới."
        )

    if record.expires_at < utc_now():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Mã OTP đã hết hạn (hiệu lực trong 15 phút). Vui lòng yêu cầu mã mới."
        )

    reset_token = record.reset_token
    if not reset_token:
        reset_token = secrets.token_urlsafe(32)
        record.reset_token = reset_token
        db.commit()

    return {
        "message": "Xác thực mã OTP thành công.",
        "email": email_clean,
        "reset_token": reset_token
    }


def _replace_password(db: Session, user: models.User, new_password: str) -> int:
    next_version = user.token_version + 1
    updated = db.query(models.User).filter(
        models.User.id == user.id,
        models.User.token_version == user.token_version,
        models.User.password_hash == user.password_hash,
        models.User.is_active.is_(True),
    ).update({models.User.password_hash: hash_password(new_password), models.User.token_version: next_version}, synchronize_session=False)
    if not updated:
        db.rollback()
        raise HTTPException(409, "Thông tin tài khoản vừa thay đổi. Vui lòng thử lại.")
    return next_version


@router.post("/reset-password", response_model=schemas.TokenResponse | schemas.CookieSessionResponse)
def reset_password(data: schemas.ResetPasswordRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    email_clean = data.email.strip().lower()
    validate_email_format(email_clean)

    validate_password_strength(data.new_password, "Mật khẩu mới")

    if data.new_password != data.confirm_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Mật khẩu nhập lại không trùng khớp. Vui lòng kiểm tra lại."
        )

    # Verify reset authorization via reset_token or otp
    query = db.query(models.PasswordResetOTP).filter(
        models.PasswordResetOTP.email == email_clean,
        models.PasswordResetOTP.is_used == False
    )
    if data.reset_token:
        record = query.filter(models.PasswordResetOTP.reset_token == data.reset_token).first()
    elif data.otp:
        record = query.filter(models.PasswordResetOTP.otp_code == data.otp.strip()).first()
    else:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Yêu cầu mã xác thực hoặc token hợp lệ.")

    if not record:
        _record_otp_failure(db, email_clean)
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Mã xác thực không hợp lệ hoặc phiên đổi mật khẩu đã hoàn tất.")
    if (getattr(record, "failed_attempts", 0) or 0) >= _MAX_OTP_ATTEMPTS:
        record.is_used = True
        db.commit()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Mã OTP đã bị khóa do nhập sai quá nhiều lần. Vui lòng yêu cầu mã mới.")

    if record.expires_at < utc_now():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Phiên xác thực đã hết hạn. Vui lòng yêu cầu mã OTP mới.")

    user = db.query(models.User).filter(models.User.email == email_clean).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy người dùng.")
    if not getattr(user, "is_active", True):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Tài khoản này đã bị khóa hoặc vô hiệu hóa."
        )

    # Rule: New password must NOT match old password
    if verify_password(data.new_password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Mật khẩu mới không được trùng với mật khẩu cũ của bạn. Vui lòng chọn mật khẩu mới khác biệt."
        )

    next_version = _replace_password(db, user, data.new_password)
    used = db.query(models.PasswordResetOTP).filter(
        models.PasswordResetOTP.id == record.id,
        models.PasswordResetOTP.is_used.is_(False),
        models.PasswordResetOTP.expires_at >= utc_now(),
    ).update({models.PasswordResetOTP.is_used: True}, synchronize_session=False)
    if not used:
        db.rollback()
        raise HTTPException(409, "Phiên đổi mật khẩu đã hoàn tất. Vui lòng yêu cầu mã mới.")
    db.commit()
    db.refresh(user)

    # Auto-login: issue fresh access token
    session = _session_response(request, response, db, {
        "sub": str(user.id),
        "email": user.email,
        "role": user.role,
        "token_version": next_version,
    })


    profile = user.profile
    return {
        **session,
        "user": {
            "id": user.id,
            "email": user.email,
            "full_name": user.full_name,
            "role": user.role,
            "avatar_url": user.avatar_url,
            "onboarding_completed": profile.onboarding_completed if profile else True,
            "placement_completed": profile.placement_completed if profile else True,
            "current_score": profile.current_score if profile else 500,
            "target_score": profile.target_score if profile else 750
        }
    }


@router.post("/change-password", response_model=schemas.TokenResponse | schemas.CookieSessionResponse)
def change_password(
    data: schemas.ChangePasswordRequest,
    request: Request,
    response: Response,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not verify_password(data.current_password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Mật khẩu hiện tại không chính xác."
        )

    validate_password_strength(data.new_password, "Mật khẩu mới")
    if data.new_password != data.confirm_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Xác nhận mật khẩu mới không khớp."
        )
    if verify_password(data.new_password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Mật khẩu mới không được trùng với mật khẩu hiện tại."
        )

    next_version = _replace_password(db, user, data.new_password)
    db.commit()
    db.refresh(user)

    session = _session_response(request, response, db, {
        "sub": str(user.id),
        "email": user.email,
        "role": user.role,
        "token_version": next_version,
    })

    log_security_event("PASSWORD_CHANGED", user.id)
    profile = user.profile
    return {
        **session,
        "user": {
            "id": user.id,
            "email": user.email,
            "full_name": user.full_name,
            "role": user.role,
            "avatar_url": user.avatar_url,
            "onboarding_completed": profile.onboarding_completed if profile else False,
            "placement_completed": profile.placement_completed if profile else False,
            "current_score": profile.current_score if (profile and profile.current_score is not None) else 0,
            "target_score": profile.target_score if profile else 650,
        },
    }


@router.post("/logout-other-devices")
def logout_other_devices(
    request: Request,
    response: Response,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user.token_version = (getattr(user, "token_version", 1) or 1) + 1
    db.commit()
    db.refresh(user)

    session = _session_response(request, response, db, {
        "sub": str(user.id),
        "email": user.email,
        "role": user.role,
        "token_version": user.token_version,
    })
    log_security_event("TOKEN_REVOKED_OTHER_DEVICES", user.id)
    return {
        "status": "success",
        "message": "Đã đăng xuất khỏi tất cả thiết bị khác.",
        **session,
    }
