"""Transport for account and VIP transactional email."""

from email.message import EmailMessage
from email.utils import formataddr
import logging
import os
import smtplib
import ssl
from urllib.parse import urlencode

import httpx

from security import mask_email
from public_urls import frontend_url

logger = logging.getLogger(__name__)


def password_reset_url(email: str, token: str) -> str:
    return f"{frontend_url()}/reset-password#{urlencode({'email': email, 'token': token})}"


def _email_provider() -> str:
    provider = os.getenv("EMAIL_PROVIDER", "").strip().lower()
    if provider:
        return provider
    if os.getenv("SMTP_HOST", "").strip():
        return "smtp"
    return "resend" if os.getenv("RESEND_API_KEY", "").strip() else ""


def _sender_address() -> str:
    return next((value for key in ("EMAIL_FROM", "SMTP_FROM_EMAIL", "SMTP_USER")
                 if (value := os.getenv(key, "").strip())), "")


def email_configuration_error() -> str | None:
    provider = _email_provider()
    if provider not in {"smtp", "resend"}:
        return "EMAIL_PROVIDER"
    if provider == "resend" and not os.getenv("RESEND_API_KEY", "").strip():
        return "RESEND_API_KEY"
    if provider == "smtp":
        if not os.getenv("SMTP_HOST", "").strip():
            return "SMTP_HOST"
        port = os.getenv("SMTP_PORT", "587").strip()
        if not port.isascii() or not port.isdecimal() or len(port) > 5 or not 1 <= int(port) <= 65535:
            return "SMTP_PORT"
        if os.getenv("SMTP_USER", "").strip() and not os.getenv("SMTP_PASSWORD", ""):
            return "SMTP_PASSWORD"
    return None if _sender_address() else "EMAIL_FROM"


def send_email(recipient: str, subject: str, body: str, *, html: str = "", dev_reset_url: str = "") -> bool:
    environment = (os.getenv("ENVIRONMENT") or "development").strip().lower()
    if problem := email_configuration_error():
        if environment == "development" and dev_reset_url:
            print(f"[DEV EMAIL] Link đặt lại mật khẩu (15 phút): {dev_reset_url}", flush=True)
        elif environment in {"production", "prod", "staging"}:
            logger.warning("Transactional email unavailable: check %s", problem)
        return False

    provider = _email_provider()
    smtp_user = os.getenv("SMTP_USER", "").strip()
    from_name = os.getenv("SMTP_FROM_NAME", "TOEIC Ra Trường AI").strip()
    try:
        sender = formataddr((from_name, _sender_address()))
        if provider == "resend":
            payload = {"from": sender, "to": [recipient], "subject": subject, "text": body}
            if html:
                payload["html"] = html
            response = httpx.post("https://api.resend.com/emails", json=payload,
                headers={"Authorization": f"Bearer {os.getenv('RESEND_API_KEY', '').strip()}"}, timeout=8.0)
            response.raise_for_status()
        else:
            smtp_host = os.getenv("SMTP_HOST", "").strip()
            msg = EmailMessage()
            msg["Subject"], msg["From"], msg["To"] = subject, sender, recipient
            msg.set_content(body)
            if html:
                msg.add_alternative(html, subtype="html")
            port = int(os.getenv("SMTP_PORT", "587"))
            tls = ssl.create_default_context()
            connection = smtplib.SMTP_SSL(smtp_host, port, timeout=8, context=tls) if port == 465 else smtplib.SMTP(smtp_host, port, timeout=8)
            with connection as server:
                if port != 465:
                    server.starttls(context=tls)
                if smtp_user:
                    server.login(smtp_user, os.getenv("SMTP_PASSWORD", ""))
                server.send_message(msg)
        return True
    except (ValueError, OSError, smtplib.SMTPException, httpx.HTTPError) as exc:
        logger.warning("Transactional email to %s failed: %s", mask_email(recipient), type(exc).__name__)
        return False


def send_vip_activation_email(email: str, name: str, plan: str, term: str) -> bool:
    return send_email(email, "Xác nhận kích hoạt hoặc gia hạn VIP Pro", (
        f"Xin chào {name or 'bạn'},\n\n"
        f"Gói {plan} của bạn đã được kích hoạt hoặc gia hạn thành công. Thời hạn: {term}.\n"
        "Bạn có thể kiểm tra quyền lợi và thời hạn gói trong Hồ sơ học viên.\n\n"
        "Đội ngũ TOEIC Ra Trường AI"
    ))
