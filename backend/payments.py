import ipaddress
import json
import logging
import math
import os
from services.vip_email import send_vip_email_after_commit
import re
import socket
from threading import Lock
import unicodedata
import urllib.parse
import uuid
from datetime import datetime, timedelta
from decimal import Decimal, ROUND_HALF_UP
from typing import Any, Dict, List, Optional, Tuple

import httpx
from sqlalchemy.orm import Session
from sqlalchemy import desc, func, or_
from sqlalchemy.exc import IntegrityError

import models
from admin_payment_reporting import COMPLETED_PAYMENT_STATUSES, completed_payment_filter
from learning_activity import lock_learner
from mbbank_history import MBBankHistoryError, fetch_transactions
from services.thueapi_history import HISTORY_BANKS, ThueApiHistoryError, fetch_thueapi_history, history_token, history_url, transaction_time
from timezone_utils import utc_now, format_vn_datetime, to_naive_utc, to_iso_utc

logger = logging.getLogger(__name__)


class PaymentValidationError(ValueError):
    """Safe user-facing validation error raised by PaymentService."""


class PaymentConflict(PaymentValidationError):
    """An order can no longer be settled with the quoted terms."""


class CouponNotFound(PaymentValidationError):
    """The submitted discount code does not exist."""

# Standard bank directory supported by VietQR / Napas247
BANK_DIRECTORY = [
    {"code": "MBBANK", "bin": "970422", "name": "MB Bank (Ngân hàng Quân Đội)", "short_name": "MBBank"},
    {"code": "VCB", "bin": "970436", "name": "Vietcombank (Ngoại thương Việt Nam)", "short_name": "Vietcombank"},
    {"code": "TCB", "bin": "970407", "name": "Techcombank (Kỹ thương Việt Nam)", "short_name": "Techcombank"},
    {"code": "ACB", "bin": "970416", "name": "ACB (Á Châu)", "short_name": "ACB"},
    {"code": "TPB", "bin": "970423", "name": "TPBank (Tiên Phong)", "short_name": "TPBank"},
    {"code": "VPB", "bin": "970432", "name": "VPBank (Việt Nam Thịnh Vượng)", "short_name": "VPBank"},
    {"code": "BIDV", "bin": "970418", "name": "BIDV (Đầu tư và Phát triển)", "short_name": "BIDV"},
    {"code": "ICB", "bin": "970415", "name": "VietinBank (Công Thương Việt Nam)", "short_name": "VietinBank"},
    {"code": "VIB", "bin": "970441", "name": "VIB (Quốc tế)", "short_name": "VIB"},
    {"code": "SHB", "bin": "970443", "name": "SHB (Sài Gòn - Hà Nội)", "short_name": "SHB"},
    {"code": "STB", "bin": "970403", "name": "Sacombank (Sài Gòn Thương Tín)", "short_name": "Sacombank"},
    {"code": "HDB", "bin": "970437", "name": "HDBank (Phát triển TP.HCM)", "short_name": "HDBank"},
]

VIP_PLANS = [
    {
        "id": "vip_1m",
        "name": "VIP Pro 1 Tháng",
        "price": 199000,
        "original_price": 299000,
        "duration_days": 30,
        "badge": "Cấp tốc",
        "description": "Dành cho học viên cần ôn luyện tập trung và bứt phá band điểm trong 30 ngày.",
        "features": [
            "Mở khóa toàn bộ đề thi TOEIC ETS từ 2020 - 2024",
            "Tra từ song ngữ Anh - Việt trực tiếp trên từng câu đề thi",
            "Công cụ Annotator vẽ & highlight bút màu trên bài đọc",
            "Gia sư AI Gemini phân tích chi tiết đáp án không giới hạn",
            "Lưu không giới hạn từ vựng vào Giỏ từ & Spaced Repetition",
            "Nghe chép chính tả Dictation đầy đủ transcripts & âm thanh"
        ]
    },
    {
        "id": "vip_6m",
        "name": "VIP Pro 6 Tháng",
        "price": 499000,
        "original_price": 899000,
        "duration_days": 180,
        "badge": "Phổ biến nhất",
        "is_popular": True,
        "description": "Gói học toàn diện được 85% học viên lựa chọn để đạt mục tiêu 650 - 800+ TOEIC.",
        "features": [
            "Toàn bộ đặc quyền của gói VIP Pro 1 Tháng",
            "Thời hạn học dài 6 tháng (chỉ ~83k/tháng)",
            "Lộ trình học cá nhân hóa do AI tối ưu theo năng lực",
            "Thống kê tiến độ & thuật toán dự đoán điểm thi thực tế",
            "Ưu tiên hỗ trợ kỹ thuật và giải đáp thắc mắc 24/7"
        ]
    },
    {
        "id": "vip_12m",
        "name": "VIP Pro 1 Năm",
        "price": 799000,
        "original_price": 799000,
        "duration_days": 365,
        "badge": "1 Năm",
        "description": "12 tháng sử dụng toàn bộ quyền lợi VIP Pro.",
        "features": ["Toàn bộ đặc quyền của gói VIP Pro 6 Tháng"],
    },
    {
        "id": "vip_lifetime",
        "name": "VIP Pro Trọn Đời",
        "price": 1999000,
        "original_price": 1999000,
        "duration_days": None,
        "is_lifetime": True,
        "badge": "Trọn đời",
        "description": "Đầu tư một lần, sở hữu tài khoản VIP vĩnh viễn và tự động cập nhật mọi bộ đề mới hàng năm.",
        "features": [
            "Toàn bộ quyền lợi cao cấp nhất của nền tảng TOEIC AI",
            "Sử dụng trọn đời, tự động cập nhật mọi bộ đề mới nhất hàng năm",
            "Huy hiệu VIP Hoàng Kim danh dự trên Bảng xếp hạng",
            "Không giới hạn số lần thi thử và làm lại mọi dạng bài",
            "Đăng nhập đồng thời trên Laptop, iPad và Điện thoại"
        ]
    }
]

PLAN_ALIASES = {
    "vip_monthly": "vip_1m", "m": "vip_1m",
    "vip_quarterly": "vip_6m", "q": "vip_6m",
    "vip_year": "vip_12m", "vip_yearly": "vip_12m", "y": "vip_12m",
}
VIP_PLAN_BY_ID = {plan["id"]: plan for plan in VIP_PLANS}


def canonical_plan_id(plan_id: str) -> str:
    key = plan_id.strip().lower()
    return PLAN_ALIASES.get(key, key)


def available_vip_plans() -> list[dict]:
    return [
        {
            **plan,
            "discount_percent": whole_vnd(Decimal(plan["original_price"] - plan["price"]) * 100 / plan["original_price"]),
        }
        for plan in VIP_PLANS
    ]


def whole_vnd(amount: Decimal) -> int:
    return int(amount.quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def extend_vip_expiry(expires_at: Optional[datetime], duration_days: int, now: datetime) -> datetime:
    current = to_naive_utc(expires_at)
    return max(current or now, now) + timedelta(days=duration_days)

def remove_accents(text: str) -> str:
    """Remove Vietnamese accents and return ASCII uppercase string."""
    if not text:
        return ""
    nfkd = unicodedata.normalize('NFKD', text)
    res = ''.join([c for c in nfkd if not unicodedata.combining(c)])
    return res.replace('đ', 'd').replace('Đ', 'D').upper()

class VietQRHelper:
    @staticmethod
    def generate_qr_url(
        bank_code: str = "MBBANK",
        account_no: str = "",
        amount: float = 0,
        memo: str = "",
        template: str = "compact2",
        account_holder: str = ""
    ) -> str:
        clean_code = "".join(c for c in (bank_code or "MBBANK") if c.isalnum() or c == "_")
        clean_account = "".join(c for c in account_no if c.isalnum())
        clean_template = "".join(c for c in (template or "compact2") if c.isalnum() or c == "_")
        amt_int = int(amount) if amount > 0 else 0
        clean_memo = urllib.parse.quote(memo.strip(), safe="")
        
        url = f"https://img.vietqr.io/image/{clean_code}-{clean_account}-{clean_template}.png?amount={amt_int}&addInfo={clean_memo}"
        if account_holder and account_holder.strip():
            url += f"&accountName={urllib.parse.quote(account_holder.strip(), safe='')}"
        return url

class PaymentService:
    _thueapi_sync_lock = Lock()
    DEFAULT_BANKING_CONFIG = {
        "enabled": True,
        "api_type": "thueapi",
        "bank_name": "MB Bank",
        "bank_code": "MBBANK",
        "bank_bin": "970422",
        "account_number": "",
        "account_name": "",
        "content_prefix": "TOEIC",
        "token": "",
        "api_url": "",
        "thueapi_url_template": "",
        "webhook_secret": "",
        "vietqr_template": "compact2",
        "min_deposit": 10000,
        "history_poll_seconds": None,
    }
    BANK_ENV_FIELDS = {
        "bank_name": "BANK_NAME", "bank_code": "BANK_CODE", "bank_bin": "BANK_BIN",
        "account_number": "BANK_ACCOUNT_NUMBER", "account_name": "BANK_ACCOUNT_NAME",
        "token": "BANK_TOKEN", "api_url": "BANK_API_URL", "webhook_secret": "BANK_WEBHOOK_SECRET",
    }

    @staticmethod
    def vietqr_checkout_available(config: Dict[str, Any]) -> bool:
        environment = (os.getenv("ENVIRONMENT") or "development").strip().lower()
        if environment not in ("production", "prod", "staging"):
            return True
        return all(str(config.get(field) or "").strip() for field in ("account_number", "account_name"))

    @classmethod
    def _banking_environment(cls) -> Dict[str, str]:
        return {
            field: value for field, key in cls.BANK_ENV_FIELDS.items()
            if (value := os.getenv(key, "").strip())
        }

    @classmethod
    def get_banking_config(cls, db: Session, *, use_environment: bool = True) -> Dict[str, Any]:
        cfg = dict(cls.DEFAULT_BANKING_CONFIG)
        try:
            row = db.query(models.SystemSetting).filter(models.SystemSetting.key == "banking_config").first()
            if row and row.value:
                stored = json.loads(row.value)
                if isinstance(stored, dict):
                    cfg.update(stored)
        except Exception as e:
            logger.warning(f"Error reading banking_config: {e}")
        if use_environment:
            cfg.update(cls._banking_environment())
        return cfg

    @classmethod
    def save_banking_config(cls, db: Session, new_data: Dict[str, Any]) -> Dict[str, Any]:
        current = cls.get_banking_config(db, use_environment=False)
        environment = cls._banking_environment()
        ignored_fields = set(environment)
        ignored_fields.update(f"clear_{field}" for field in ("token", "webhook_secret") if field in environment)
        if new_data.get("api_type", current.get("api_type")) == "thueapi_techcombank":
            ignored_fields.difference_update({"token", "clear_token"})
        new_data = {field: value for field, value in new_data.items() if field not in ignored_fields}
        # Update allowed fields with strict type checks
        if "enabled" in new_data and new_data["enabled"] is not None:
            if not isinstance(new_data["enabled"], bool):
                raise PaymentValidationError("Trường 'enabled' phải là kiểu boolean.")
            current["enabled"] = new_data["enabled"]
        if "history_poll_seconds" in new_data:
            seconds = new_data["history_poll_seconds"]
            if seconds is not None and (type(seconds) is not int or not 15 <= seconds <= 300):
                raise PaymentValidationError("Chu kỳ quét phải là số nguyên từ 15 đến 300 giây.")
            current["history_poll_seconds"] = seconds
        if "min_deposit" in new_data and new_data["min_deposit"] is not None:
            if isinstance(new_data["min_deposit"], bool):
                raise PaymentValidationError("Trường 'min_deposit' phải là số hợp lệ.")
            try:
                min_dep = float(new_data["min_deposit"])
            except (ValueError, TypeError, OverflowError):
                raise PaymentValidationError("Trường 'min_deposit' phải là số hợp lệ.")
            if not math.isfinite(min_dep) or min_dep < 0:
                raise PaymentValidationError("Trường 'min_deposit' phải lớn hơn hoặc bằng 0.")
            current["min_deposit"] = int(min_dep) if float(min_dep).is_integer() else min_dep
        for field in [
            "api_type", "bank_name", "bank_code", "bank_bin",
            "account_number", "account_name", "content_prefix", "vietqr_template",
            "api_url", "thueapi_url_template"
        ]:
            if field in new_data and new_data[field] is not None:
                if not isinstance(new_data[field], str):
                    raise PaymentValidationError(f"Trường '{field}' phải là chuỗi ký tự.")
                current[field] = new_data[field].strip()

        # Token handling: if clear_token is requested or non-empty string provided
        techcombank = current.get("api_type") == "thueapi_techcombank"
        token_key = "techcombank_token" if techcombank else "token"
        if new_data.get("clear_token"):
            current[token_key] = ""
        elif "token" in new_data and new_data["token"] is not None:
            if not isinstance(new_data["token"], str):
                raise PaymentValidationError("Trường 'token' phải là chuỗi ký tự.")
            if new_data["token"].strip():
                current[token_key] = new_data["token"].strip()
                if techcombank:
                    current["techcombank_token_account"] = environment.get("account_number") or current.get("account_number")

        if current.get("api_type") == "thueapi_vietinbank" and current.get("thueapi_url_template"):
            try:
                history_url(current["thueapi_url_template"], "")
            except ThueApiHistoryError as exc:
                raise PaymentValidationError(str(exc)) from exc

        # Webhook secret handling
        if new_data.get("clear_webhook_secret"):
            current["webhook_secret"] = ""
        elif "webhook_secret" in new_data and new_data["webhook_secret"] is not None:
            if not isinstance(new_data["webhook_secret"], str):
                raise PaymentValidationError("Trường 'webhook_secret' phải là chuỗi ký tự.")
            if new_data["webhook_secret"].strip():
                current["webhook_secret"] = new_data["webhook_secret"].strip()

        val_json = json.dumps(current, ensure_ascii=False)
        row = db.query(models.SystemSetting).filter(models.SystemSetting.key == "banking_config").first()
        if row:
            row.value = val_json
            row.updated_at = utc_now()
        else:
            row = models.SystemSetting(
                key="banking_config",
                value=val_json,
                description="Cấu hình tài khoản ngân hàng và tự động duyệt thanh toán VietQR",
                updated_at=utc_now()
            )
            db.add(row)
        db.commit()
        return {**current, **environment}

    @classmethod
    def resolve_plan(cls, plan_id: Optional[str]) -> Dict[str, Any]:
        pid = canonical_plan_id(plan_id or "vip_6m")
        for plan in available_vip_plans():
            if plan["id"] == pid:
                return plan
        raise PaymentValidationError("Gói VIP đã chọn không khả dụng.")

    @classmethod
    def activate_vip_for_user(cls, db: Session, user: models.User, plan_id: Optional[str]) -> Optional[datetime]:
        """Grant/extend VIP membership expiry on UserProfile and promote role (preserving admin)."""
        pid = canonical_plan_id(plan_id or "vip_6m")
        profile = user.profile or db.query(models.UserProfile).filter(models.UserProfile.user_id == user.id).first()
        if not profile:
            profile = models.UserProfile(user_id=user.id)
            db.add(profile)
            db.flush()
        elif isinstance(profile, models.UserProfile) and not db.is_modified(profile):
            db.refresh(profile)

        if pid == "vip_lifetime" or getattr(profile, "vip_is_lifetime", False):
            profile.vip_is_lifetime = True
            new_expiry = None
        else:
            duration_days = VIP_PLAN_BY_ID.get(pid, VIP_PLAN_BY_ID["vip_6m"])["duration_days"]
            new_expiry = extend_vip_expiry(profile.vip_expires_at, duration_days, utc_now())

        profile.vip_expires_at = new_expiry
        if user.role != "admin":
            user.role = "vip"
        return new_expiry

    @staticmethod
    def _check_coupon_limits(db: Session, coupon: models.DiscountCode, user_id: Optional[int]) -> int:
        payment, redemption = models.Payment, models.DiscountRedemption
        linked_coupon = db.query(redemption.discount_id).filter(
            redemption.payment_id == payment.id
        ).order_by(redemption.id).limit(1).correlate(payment).scalar_subquery()
        uses = db.query(payment.id).filter(
            completed_payment_filter(),
            or_(
                linked_coupon == coupon.id,
                linked_coupon.is_(None) & (func.upper(func.trim(payment.coupon_code)) == coupon.code.upper()),
            ),
        )
        total_uses = max(coupon.used_count or 0, uses.count())
        if (coupon.total_usage_limit or 0) > 0 and total_uses >= coupon.total_usage_limit:
            raise PaymentConflict("Mã ưu đãi đã hết lượt sử dụng.")
        if user_id and (coupon.per_user_limit or 0) > 0 and uses.filter(payment.user_id == user_id).count() >= coupon.per_user_limit:
            raise PaymentConflict("Bạn đã sử dụng hết số lần cho phép của mã ưu đãi này.")
        return total_uses

    @classmethod
    def quote_coupon(cls, db: Session, code: str, plan: dict, user_id: Optional[int]):
        coupon = db.query(models.DiscountCode).filter(
            func.upper(func.trim(models.DiscountCode.code)) == code.strip().upper()
        ).first()
        if not coupon:
            raise CouponNotFound("Mã ưu đãi không tồn tại.")
        now = utc_now()
        start, end = to_naive_utc(coupon.start_date), to_naive_utc(coupon.end_date)
        if not coupon.is_active:
            raise PaymentValidationError("Mã ưu đãi đã tạm ngừng áp dụng.")
        if start and now < start:
            raise PaymentValidationError("Mã ưu đãi chưa đến ngày bắt đầu.")
        if end and now > end:
            raise PaymentValidationError("Mã ưu đãi đã hết hạn sử dụng.")
        cls._check_coupon_limits(db, coupon, user_id)

        price = Decimal(plan["price"])
        minimum = Decimal(str(coupon.min_order_amount or 0))
        if not minimum.is_finite() or price < minimum:
            raise PaymentValidationError("Đơn hàng chưa đạt giá trị tối thiểu của mã ưu đãi.")
        try:
            plans = json.loads(coupon.applicable_plans) if coupon.applicable_plans else ["all"]
        except (TypeError, ValueError):
            plans = []
        if isinstance(plans, str):
            plans = plans.split(",")
        allowed = {canonical_plan_id(p) for p in plans if isinstance(p, str)} if isinstance(plans, list) else set()
        if "all" not in allowed and plan["id"] not in allowed:
            raise PaymentValidationError("Mã ưu đãi không áp dụng cho gói VIP đã chọn.")

        value = Decimal(str(coupon.discount_value or 0))
        if not value.is_finite() or coupon.discount_type not in ("percent", "fixed"):
            raise PaymentValidationError("Giá trị của mã ưu đãi không hợp lệ.")
        discount = price * value / 100 if coupon.discount_type == "percent" else value
        if coupon.discount_type == "percent" and coupon.max_discount_amount:
            cap = Decimal(str(coupon.max_discount_amount))
            if not cap.is_finite():
                raise PaymentValidationError("Mức giảm tối đa của mã ưu đãi không hợp lệ.")
            discount = min(discount, cap)
        return coupon, whole_vnd(max(Decimal(0), min(discount, price)))

    @classmethod
    def _record_coupon_use(cls, db: Session, payment: models.Payment) -> None:
        redemption = db.query(models.DiscountRedemption).filter_by(payment_id=payment.id).order_by(
            models.DiscountRedemption.id
        ).first()
        if not redemption and not payment.coupon_code:
            return
        coupon_query = db.query(models.DiscountCode)
        if redemption:
            coupon_query = coupon_query.filter_by(id=redemption.discount_id)
        else:
            coupon_query = coupon_query.filter(
                func.upper(func.trim(models.DiscountCode.code)) == payment.coupon_code.strip().upper()
            )
        coupon = coupon_query.populate_existing().with_for_update().first()
        if not coupon:
            raise PaymentConflict("Không tìm thấy mã ưu đãi của đơn. Cần đối soát giao dịch.")
        coupon.used_count = cls._check_coupon_limits(db, coupon, payment.user_id) + 1
        if redemption:
            redemption.final_amount = payment.amount
            if payment.discount_amount is not None and payment.discount_amount > 0:
                redemption.discount_amount = payment.discount_amount
        else:
            db.add(models.DiscountRedemption(
                discount_id=coupon.id, user_id=payment.user_id, payment_id=payment.id,
                order_amount=payment.original_amount or payment.amount + (payment.discount_amount or 0),
                discount_amount=payment.discount_amount or 0, final_amount=payment.amount,
            ))

    @staticmethod
    def _record_referral_commission(db: Session, payment: models.Payment) -> None:
        if payment.amount <= 0:
            return
        attribution = db.query(models.ReferralAttribution).filter_by(referred_user_id=payment.user_id).first()
        if not attribution or attribution.referrer_id == payment.user_id or attribution.status == "flagged":
            return
        referrer = db.get(models.User, attribution.referrer_id)
        if not referrer or not referrer.is_active:
            return
        lock_learner(db, referrer.id)
        commission = models.ReferralCommission
        if db.query(commission.id).filter_by(payment_id=payment.id).first():
            return
        buyers = db.query(commission.referred_user_id).filter(
            commission.referrer_id == referrer.id,
            commission.status.in_(("pending", "approved", "paid")),
        ).distinct().count()
        from routers.referrals import get_referral_tier

        tier = get_referral_tier(buyers)
        db.add(commission(
            referrer_id=referrer.id, referred_user_id=payment.user_id, payment_id=payment.id,
            plan_id=payment.plan_id, plan_name=payment.plan_name, order_amount=payment.amount,
            tier_name=tier["tier_name"], commission_rate=tier["rate"],
            commission_amount=whole_vnd(Decimal(str(payment.amount)) * Decimal(str(tier["rate"]))),
            status="pending",
        ))
        attribution.status = "vip_purchased"

    @classmethod
    def complete_order(
        cls, db: Session, payment: models.Payment, reference: str,
        *, raw_payload: Optional[dict] = None, received_amount: Optional[float] = None, simulated: bool = False,
        allow_overpayment: bool = False,
    ) -> tuple[str, str, str, str] | None:
        """Apply settlement effects to the caller's transaction exactly once."""
        lock_learner(db, payment.user_id)
        db.refresh(payment)
        existing_status = payment.status.strip().lower()
        if existing_status in COMPLETED_PAYMENT_STATUSES:
            raise PaymentConflict("Đơn hàng đã được hoàn tất trước đó.")
        if existing_status != "pending":
            raise PaymentValidationError("Đơn hàng hiện không ở trạng thái chờ thanh toán.")
        user = db.get(models.User, payment.user_id)
        if not user:
            raise PaymentConflict("Không tìm thấy tài khoản của đơn hàng.")
        if received_amount is not None:
            if allow_overpayment and received_amount < payment.amount:
                raise PaymentConflict("Số tiền chuyển khoản thấp hơn số tiền phải trả của đơn hàng.")
            if not allow_overpayment and received_amount != int(payment.amount):
                raise PaymentConflict("Số tiền chuyển khoản không khớp đơn hàng.")
            # Older VietQR codes truncated fractional VND. Use the actual receipt amount.
            if not allow_overpayment:
                if payment.amount != received_amount and payment.original_amount is not None:
                    payment.discount_amount = max(0, payment.original_amount - received_amount)
                payment.amount = received_amount
        if simulated:
            payment.payment_method = "SIMULATED"
        else:
            cls._record_coupon_use(db, payment)
            cls._record_referral_commission(db, payment)
        expiry = cls.activate_vip_for_user(db, user, payment.plan_id)
        term = f"hạn tới {format_vn_datetime(expiry, '%d/%m/%Y')}" if expiry else "trọn đời"
        payment.status = "COMPLETED"
        payment.completed_at = utc_now()
        payment.gateway_reference = reference
        if raw_payload is not None:
            payment.raw_payload = json.dumps(raw_payload, ensure_ascii=False)
        db.add(models.Notification(
            user_id=user.id, title="Gói VIP Pro đã được kích hoạt",
            message=f"Đơn hàng #{payment.id} đã kích hoạt {payment.plan_name} ({term}).",
            type="success", is_read=False, created_at=payment.completed_at,
        ))
        return None if simulated else (user.email, user.full_name or "", payment.plan_name or "VIP Pro", term)

    @classmethod
    def create_vip_order(cls, db: Session, user: models.User, plan_id: str, coupon_code: Optional[str] = None) -> Dict[str, Any]:
        plan = cls.resolve_plan(plan_id)

        cfg = cls.get_banking_config(db)
        prefix = (cfg.get("content_prefix") or "TOEIC").strip().upper()

        if coupon_code is not None and not isinstance(coupon_code, str):
            raise PaymentValidationError("Mã ưu đãi phải là chuỗi ký tự.")
        original_price = plan["price"]
        discount_amount = 0
        applied_coupon = None
        if coupon_code and coupon_code.strip():
            lock_learner(db, user.id)
            applied_coupon, discount_amount = cls.quote_coupon(db, coupon_code, plan, user.id)
        final_amount = original_price - discount_amount
        if final_amount > 0 and not cls.vietqr_checkout_available(cfg):
            raise PaymentValidationError("Kênh thanh toán VietQR chưa được cấu hình. Vui lòng liên hệ quản trị viên.")

        while True:
            rnd_code = uuid.uuid4().hex[:6].upper()
            transaction_code = f"{prefix} {user.id} {rnd_code}"
            if not db.query(models.Payment).filter(models.Payment.transaction_code == transaction_code).first():
                break

        is_free_coupon = (final_amount <= 0.0)
        now_utc = utc_now()
        payment = models.Payment(
            user_id=user.id,
            amount=final_amount,
            original_amount=original_price,
            discount_amount=discount_amount,
            coupon_code=applied_coupon.code if applied_coupon else None,
            plan_id=plan["id"],
            plan_name=plan["name"],
            payment_method="COUPON_FREE" if is_free_coupon else "VIETQR",
            transaction_code=transaction_code,
            status="PENDING",
            created_at=now_utc
        )
        db.add(payment)
        db.flush()

        if applied_coupon:
            redemption = models.DiscountRedemption(
                discount_id=applied_coupon.id,
                user_id=user.id,
                payment_id=payment.id,
                order_amount=original_price,
                discount_amount=discount_amount,
                final_amount=final_amount
            )
            db.add(redemption)
        vip_notice = None
        if is_free_coupon:
            db.flush()
            vip_notice = cls.complete_order(db, payment, f"COUPON_FREE_{payment.id}")

        db.commit()
        send_vip_email_after_commit(db, vip_notice)
        db.refresh(payment)
        from security import log_security_event
        log_security_event('PAYMENT_ORDER_CREATED', user.id, {'payment_id': payment.id, 'amount': payment.amount})

        # Generate QR code URL (skip for 0đ instant coupon orders)
        bank_code = cfg.get("bank_code") or "MBBANK"
        account_no = cfg.get("account_number") or ""
        account_name = cfg.get("account_name") or ""
        template = cfg.get("vietqr_template") or "compact2"

        qr_url = "" if is_free_coupon else VietQRHelper.generate_qr_url(
            bank_code=bank_code,
            account_no=account_no,
            amount=payment.amount,
            memo=payment.transaction_code,
            template=template,
            account_holder=account_name
        )

        return {
            "order_id": payment.id,
            "user_id": user.id,
            "user_name": user.full_name,
            "plan_id": payment.plan_id,
            "plan_name": payment.plan_name,
            "amount": payment.amount,
            "formatted_amount": f"{int(payment.amount):,} đ",
            "final_amount": payment.amount,
            "original_amount": payment.original_amount,
            "discount_amount": payment.discount_amount,
            "transaction_code": payment.transaction_code,
            "status": payment.status,
            "bank_name": cfg.get("bank_name") or "MB Bank",
            "bank_code": bank_code,
            "bank_bin": cfg.get("bank_bin") or "970422",
            "account_number": account_no,
            "account_name": account_name,
            "qr_url": qr_url,
            "created_at": to_iso_utc(payment.created_at)
        }

    @classmethod
    def match_and_process_transaction(
        cls,
        db: Session,
        incoming_tx_id: str,
        amount: float,
        content: str,
        occurred_at: Optional[datetime] = None,
        raw_payload: Optional[Dict[str, Any]] = None,
        require_full_memo: bool = True,
        bank_transaction: Optional[models.BankTransaction] = None,
    ) -> Dict[str, Any]:
        """
        Verify incoming transaction against pending orders and idempotently activate VIP.
        """
        clean_tx_id = str(incoming_tx_id or "").strip()
        if not clean_tx_id or len(clean_tx_id) > 150:
            return {"status": "error", "message": "Thiếu mã giao dịch ngân hàng."}
        if not math.isfinite(amount) or amount <= 0:
            return {"status": "ignored", "message": "Số tiền giao dịch không hợp lệ."}

        # Check idempotency: already credited?
        existing_payment = db.query(models.Payment).filter(
            models.Payment.gateway_reference == clean_tx_id
        ).first()
        if existing_payment:
            return {
                "status": "already_processed",
                "message": "Giao dịch này đã được ghi nhận và xử lý trước đó.",
                "payment_id": existing_payment.id,
                "user_id": existing_payment.user_id
            }

        # Preserve token delimiters in spaced_content while also supporting concatenated memos
        raw_upper = remove_accents(content).upper()
        spaced_content = re.sub(r"[^A-Z0-9]+", " ", raw_upper).strip()
        clean_content = spaced_content.replace(" ", "")

        # Stream pending orders so a valid older order can still be matched.
        pending_payments = db.query(models.Payment).filter(
            func.lower(func.trim(models.Payment.status)) == "pending"
        ).order_by(desc(models.Payment.id)).yield_per(100)

        def _eval_pending_match(p):
            parts = re.findall(r"[A-Z0-9]+", remove_accents(p.transaction_code))
            p_code_clean = "".join(parts)
            prefix_clean = parts[0] if parts else "TOEIC"
            uid_str = str(p.user_id)

            pattern = r"\s*".join(re.escape(part) for part in parts)
            code_matches = clean_content == p_code_clean or bool(
                re.search(rf"(?<![A-Z0-9]){pattern}(?![A-Z0-9])", spaced_content)
            )

            user_fallback_matches = bool(
                re.search(rf"(?<![A-Z0-9]){re.escape(prefix_clean)}\s*{re.escape(uid_str)}(?![0-9])", spaced_content)
            )

            amt_ok = amount == int(p.amount)
            return bool(p_code_clean) and code_matches and amt_ok, user_fallback_matches and amt_ok

        matched_payment = None
        # Pass 1: exact order code match across all pending payments
        for p in pending_payments:
            exact_ok, _ = _eval_pending_match(p)
            if exact_ok:
                matched_payment = p
                break

        # Pass 2: user fallback match only when no exact order code matched
        if not matched_payment and not require_full_memo:
            for p in pending_payments:
                _, fallback_ok = _eval_pending_match(p)
                if fallback_ok:
                    matched_payment = p
                    break

        if not matched_payment and not require_full_memo:
            # Partial code match: bounded suffix + bounded user_id in spaced content
            for p in pending_payments:
                parts = p.transaction_code.split()
                if len(parts) >= 3:
                    suffix = parts[-1].upper()
                    uid_str = str(p.user_id)
                    suffix_ok = bool(re.search(rf"(?<![A-Z0-9]){re.escape(suffix)}(?![A-Z0-9])", spaced_content))
                    uid_ok = bool(re.search(rf"(?<![0-9]){re.escape(uid_str)}(?![0-9])", spaced_content))
                    if suffix_ok and uid_ok and amount == int(p.amount):
                        matched_payment = p
                        break

        if matched_payment:
            payment_id, user_id = matched_payment.id, matched_payment.user_id
            try:
                vip_notice = cls.complete_order(db, matched_payment, clean_tx_id, raw_payload=raw_payload, received_amount=amount)
                if bank_transaction:
                    bank_transaction.status = "PROCESSED"
                    bank_transaction.processed_at = utc_now()
                    bank_transaction.error_message = None
                db.commit()
            except (PaymentValidationError, IntegrityError) as exc:
                db.rollback()
                recorded = db.query(models.Payment).filter_by(gateway_reference=clean_tx_id).first()
                if recorded:
                    return {"status": "already_processed", "payment_id": recorded.id, "user_id": recorded.user_id}
                if isinstance(exc, IntegrityError):
                    raise
                return {"status": "needs_review", "payment_id": payment_id, "message": str(exc)}
            send_vip_email_after_commit(db, vip_notice)
            from security import log_security_event
            log_security_event("PAYMENT_AUTO_COMPLETED", None, {
                "payment_id": payment_id, "target_user_id": user_id, "amount": amount,
            })
            return {
                "status": "success",
                "message": "Đã đối soát chuyển khoản và kích hoạt VIP.",
                "payment_id": payment_id, "user_id": user_id,
                "plan_name": matched_payment.plan_name, "amount": amount,
            }

        return {
            "status": "ignored",
            "message": "Không tìm thấy đơn hàng chờ thanh toán phù hợp với nội dung và số tiền này."
        }

    @staticmethod
    def _is_safe_bank_api_url(url: str) -> bool:
        try:
            parsed = urllib.parse.urlparse(str(url or "").strip())
            if parsed.scheme not in ("http", "https") or not parsed.hostname:
                return False
            if os.getenv("ALLOW_INTERNAL_BANK_URLS", "").strip().lower() in ("1", "true", "yes"):
                return True
            host = parsed.hostname.strip().lower()
            if host in ("localhost", "localhost.localdomain"):
                return False
            infos = socket.getaddrinfo(host, parsed.port or (443 if parsed.scheme == "https" else 80), type=socket.SOCK_STREAM)
            if not infos:
                return False
            for _, _, _, _, sockaddr in infos:
                ip = ipaddress.ip_address(sockaddr[0])
                if getattr(ip, "ipv4_mapped", None):
                    ip = ip.ipv4_mapped
                if not ip.is_global:
                    return False
            return True
        except Exception:
            return False

    @classmethod
    def sync_mbbank(cls, db: Session) -> Dict[str, Any]:
        """
        Synchronize recent MBBank transactions from ThueAPI / custom bank API.
        """
        cfg = cls.get_banking_config(db)
        if not cfg.get("enabled") or cfg.get("api_type") == "webhook":
            return {
                "status": "disabled",
                "message": "Cấu hình hiện tại không sử dụng đồng bộ lịch sử ngân hàng.",
                "seen": 0, "credited": 0, "ignored": 0, "duplicates": 0, "failed": 0
            }

        raw_token = cfg.get("token")
        raw_api_url = cfg.get("api_url")
        token = raw_token.strip() if isinstance(raw_token, str) else ""
        api_url = raw_api_url.strip() if isinstance(raw_api_url, str) else ""
        api_type = str(cfg.get("api_type") or "thueapi").lower()
        if api_type in HISTORY_BANKS:
            code, name = HISTORY_BANKS[api_type]
            if not cls._thueapi_sync_lock.acquire(blocking=False):
                return {"status": "busy", "message": f"Đang đồng bộ {name}. Vui lòng thử lại sau.",
                        "seen": 0, "credited": 0, "ignored": 0, "duplicates": 0, "failed": 0}
            try:
                items = fetch_thueapi_history(cfg)
                return cls._process_bank_items(db, items, code, include_debits=True)
            except ThueApiHistoryError as exc:
                return {"status": "error", "message": str(exc), "seen": 0, "credited": 0,
                        "ignored": 0, "duplicates": 0, "failed": 1}
            finally:
                cls._thueapi_sync_lock.release()
        if api_type == "thueapi" and not api_url and cfg.get("bank_code") != "MBBANK":
            return {"status": "error", "message": "ThueAPI MBBank chỉ đọc tài khoản MBBank. Hãy chọn kết nối phù hợp.",
                    "seen": 0, "credited": 0, "ignored": 0, "duplicates": 0, "failed": 1}
        if api_type == "mbbank_internal":
            try:
                items = cls._fetch_mbbank_history(cfg)
            except MBBankHistoryError as exc:
                return {
                    "status": "error",
                    "message": f"Không thể đọc giao dịch MBBank nội bộ: {exc}",
                    "seen": 0, "credited": 0, "ignored": 0, "duplicates": 0, "failed": 1,
                }
            return cls._process_bank_items(db, items, "MBBANK", require_full_memo=True)
        if not api_url and token and str(cfg.get("api_type") or "thueapi").lower() != "internal":
            api_url = f"https://thueapi.pro/historyapimbbankv2/{token}"

        if str(cfg.get("api_type") or "thueapi").lower() == "internal" and not api_url:
            return {
                "status": "no_credentials",
                "message": "Nhà cung cấp ngân hàng nội bộ cần cấu hình URL API.",
                "seen": 0, "credited": 0, "ignored": 0, "duplicates": 0, "failed": 0
            }
        if not api_url and not token:
            return {
                "status": "no_credentials",
                "message": "Chưa nhập API Token ngân hàng MBBank (ThueAPI). Vui lòng cấu hình token trong Admin.",
                "seen": 0, "credited": 0, "ignored": 0, "duplicates": 0, "failed": 0
            }

        if not cls._is_safe_bank_api_url(api_url):
            return {
                "status": "error",
                "message": "URL API ngân hàng không hợp lệ hoặc trỏ tới địa chỉ nội bộ không được phép.",
                "seen": 0, "credited": 0, "ignored": 0, "duplicates": 0, "failed": 1
            }

        try:
            with httpx.Client(timeout=8.0, follow_redirects=False) as client:
                headers = {"User-Agent": "toeic-master-bank-sync/1.0", "Accept": "application/json"}
                if str(cfg.get("api_type") or "").lower() == "internal" and token:
                    headers["Authorization"] = f"Bearer {token}"
                resp = client.get(api_url, headers=headers)
                resp.raise_for_status()
                data = resp.json()
        except Exception as exc:
            logger.error("Bank sync fetch failed: %s", type(exc).__name__)
            return {
                "status": "error",
                "message": "Không thể kết nối đến API ngân hàng. Vui lòng kiểm tra lại cấu hình hoặc thử lại sau.",
                "seen": 0, "credited": 0, "ignored": 0, "duplicates": 0, "failed": 1
            }

        items = []
        if isinstance(data, list):
            items = data
        elif isinstance(data, dict):
            items = data.get("transactions") or data.get("data") or data.get("items") or []

        return cls._process_bank_items(db, items, cfg.get("bank_code") or "MBBANK")

    @staticmethod
    def _fetch_mbbank_history(cfg: Dict[str, Any]) -> List[Dict[str, Any]]:
        if cfg.get("bank_code") != "MBBANK":
            raise MBBankHistoryError("Hãy chọn MB Bank làm ngân hàng nhận tiền.")
        return fetch_transactions(str(cfg.get("account_number") or "").strip())

    @staticmethod
    def _safe_bank_amount(raw_val: Any) -> float:
        if raw_val is None or isinstance(raw_val, (bool, list, dict)):
            return 0.0
        try:
            val = float(str(raw_val).replace(",", "").strip()) if isinstance(raw_val, str) else float(raw_val)
            return val if math.isfinite(val) else 0.0
        except (ValueError, TypeError, OverflowError):
            return 0.0

    @classmethod
    def _history_amount(cls, item: dict, *, require_direction: bool = False) -> tuple[float, bool]:
        direction = str(item.get("transferType") or item.get("type") or item.get("transactionType") or item.get("txnType") or "").strip().upper()
        credit = cls._safe_bank_amount(item.get("creditAmount") or item.get("credit_amount"))
        amount = cls._safe_bank_amount(item.get("amount")) or credit
        debit = cls._safe_bank_amount(item.get("debitAmount") or item.get("debit_amount"))
        if direction in {"OUT", "DEBIT", "WITHDRAWAL"} or (debit > 0 and credit <= 0) or amount < 0:
            return -abs(debit or amount), True
        if require_direction and direction not in {"IN", "CREDIT", "DEPOSIT"} and credit <= 0:
            return 0.0, False
        return amount, False

    @classmethod
    def _process_bank_items(
        cls, db: Session, items: List[Dict[str, Any]], bank_code: str, *,
        require_full_memo: bool = True, include_debits: bool = False,
    ) -> Dict[str, Any]:
        stats = {"seen": 0, "credited": 0, "ignored": 0, "duplicates": 0, "failed": 0}

        for item in items:
            if not isinstance(item, dict):
                continue

            # Skip money out
            amount, is_debit = cls._history_amount(item, require_direction=include_debits)
            if is_debit and not include_debits:
                continue

            tx_id = str(item.get("transactionID") or item.get("txnId") or item.get("refNo") or item.get("transaction_id") or item.get("id") or "").strip()
            content = str(item.get("description") or item.get("content") or item.get("remark") or "").strip()

            if not tx_id or not amount:
                if include_debits:
                    stats["failed"] += 1
                continue

            stats["seen"] += 1

            # Check if recorded in BankTransaction table
            existing_bt = db.query(models.BankTransaction).filter(
                models.BankTransaction.bank_transaction_id == tx_id
            ).first()

            if existing_bt and existing_bt.status in {"PROCESSED", "IGNORED", "NEEDS_REVIEW"}:
                stats["duplicates"] += 1
                continue

            if not existing_bt:
                existing_bt = models.BankTransaction(
                    provider=bank_code,
                    bank_transaction_id=tx_id,
                    amount=amount,
                    content=content,
                    occurred_at=transaction_time(item.get("transactionDate") or item.get("date") or item.get("transaction_date")) or utc_now(),
                    raw_payload=json.dumps(item, ensure_ascii=False),
                    status="IGNORED" if is_debit else "PENDING",
                    error_message="Giao dịch tiền ra" if is_debit else None,
                    created_at=utc_now()
                )
                db.add(existing_bt)
                try:
                    db.commit()
                except IntegrityError:
                    db.rollback()
                    existing_bt = db.query(models.BankTransaction).filter_by(bank_transaction_id=tx_id).first()
                    if not existing_bt:
                        raise
            if is_debit:
                stats["ignored"] += 1
                continue

            match_res = cls.match_and_process_transaction(
                db=db,
                incoming_tx_id=tx_id,
                amount=amount,
                content=content,
                raw_payload=item,
                require_full_memo=require_full_memo, bank_transaction=existing_bt,
            )

            res_status = match_res.get("status")
            if res_status == "success":
                stats["credited"] += 1
                continue
            elif res_status == "already_processed":
                existing_bt.status = "PROCESSED"
                existing_bt.error_message = None
                stats["duplicates"] += 1
            elif res_status == "needs_review":
                existing_bt.status = "FAILED"
                existing_bt.error_message = match_res.get("message")
                stats["failed"] += 1
            else:
                existing_bt.status = "IGNORED"
                existing_bt.error_message = match_res.get("message")
                stats["ignored"] += 1

            db.commit()

        return {
            "status": "ok",
            "message": f"Đồng bộ hoàn tất: Kiểm tra {stats['seen']} giao dịch, Kích hoạt {stats['credited']} VIP, Bỏ qua {stats['ignored']}, Đã xử lý trước {stats['duplicates']}.",
            **stats
        }

    @classmethod
    def test_fetch_transactions(cls, db: Session, custom_config: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        """
        Test API connection and retrieve sample transactions.
        """
        cfg = cls.get_banking_config(db)
        if custom_config:
            for key, value in custom_config.items():
                if key in {"techcombank_token", "techcombank_token_account"}:
                    continue
                if key in {"token", "webhook_secret"} and not str(value or "").strip():
                    continue
                cfg[key] = value

        raw_token = cfg.get("token")
        raw_api_url = cfg.get("api_url")
        if raw_token is not None and not isinstance(raw_token, str):
            return {"success": False, "error": "Trường 'token' phải là chuỗi ký tự.", "total_found": 0, "transactions": []}
        if raw_api_url is not None and not isinstance(raw_api_url, str):
            return {"success": False, "error": "Trường 'api_url' phải là chuỗi ký tự.", "total_found": 0, "transactions": []}
        token = (raw_token or "").strip()
        api_url = (raw_api_url or "").strip()
        api_type = str(cfg.get("api_type") or "thueapi").lower()
        if api_type in HISTORY_BANKS:
            code, name = HISTORY_BANKS[api_type]
            if code == "TCB" and custom_config and custom_config.get("token"):
                cfg["techcombank_token"] = token
                cfg["techcombank_token_account"] = str(cfg.get("account_number") or "").strip()
            try:
                items = fetch_thueapi_history(cfg)
            except ThueApiHistoryError as exc:
                return {"success": False, "error": str(exc), "total_found": 0, "transactions": []}
            samples = [
                {"transaction_id": item["transactionID"].removeprefix(code + ":"),
                 "amount": amount, "content": str(item["description"]),
                 "time": str(item.get("transactionDate") or item.get("date") or item.get("transaction_date") or "")}
                for item in items[:15]
                if (amount := cls._history_amount(item, require_direction=True)[0])
            ]
            if items and not any(cls._history_amount(item, require_direction=True)[0] for item in items):
                return {"success": False, "error": "Chưa nhận diện được số tiền và chiều giao dịch trong phản hồi ThueAPI.",
                        "total_found": 0, "transactions": []}
            return {"success": True, "message": f"Đọc được {len(items)} giao dịch {name}.",
                    "total_found": len(items), "transactions": samples}
        if api_type == "thueapi" and not api_url and cfg.get("bank_code") != "MBBANK":
            return {"success": False, "error": "ThueAPI MBBank chỉ đọc tài khoản MBBank.",
                    "total_found": 0, "transactions": []}
        if api_type == "mbbank_internal":
            try:
                items = cls._fetch_mbbank_history(cfg)
                return {
                    "success": True,
                    "message": f"Đã kết nối MBBank nội bộ và đọc {len(items)} giao dịch.",
                    "total_found": len(items),
                    "transactions": [
                        {
                            "transaction_id": str(it.get("transactionID") or it.get("txnId") or it.get("refNo") or it.get("transaction_id") or it.get("id") or ""),
                            "amount": cls._safe_bank_amount(it.get("amount") or it.get("creditAmount") or it.get("credit_amount")),
                            "content": str(it.get("description") or it.get("content") or it.get("remark") or ""),
                            "time": str(it.get("transactionDate") or it.get("date") or it.get("transaction_date") or ""),
                        }
                        for it in items[:15] if isinstance(it, dict)
                    ],
                }
            except MBBankHistoryError as exc:
                return {"success": False, "error": f"Lỗi kết nối MBBank nội bộ: {exc}", "total_found": 0, "transactions": []}
        if not api_url and token and str(cfg.get("api_type") or "thueapi").lower() != "internal":
            api_url = f"https://thueapi.pro/historyapimbbankv2/{token}"

        if str(cfg.get("api_type") or "thueapi").lower() == "internal" and not api_url:
            return {
                "success": False,
                "error": "Nhà cung cấp ngân hàng nội bộ cần cấu hình URL API.",
                "total_found": 0,
                "transactions": []
            }
        if not api_url and not token:
            return {
                "success": False,
                "error": "Chưa có Token MBBank (ThueAPI) hoặc URL API ngân hàng để kiểm tra.",
                "total_found": 0,
                "transactions": []
            }

        if not cls._is_safe_bank_api_url(api_url):
            return {
                "success": False,
                "error": "URL API ngân hàng không hợp lệ hoặc trỏ tới địa chỉ nội bộ không được phép.",
                "total_found": 0,
                "transactions": []
            }

        try:
            with httpx.Client(timeout=8.0, follow_redirects=False) as client:
                headers = {"User-Agent": "toeic-master-test-fetch/1.0", "Accept": "application/json"}
                if str(cfg.get("api_type") or "").lower() == "internal" and token:
                    headers["Authorization"] = f"Bearer {token}"
                resp = client.get(api_url, headers=headers)
                resp.raise_for_status()
                body = resp.json()
        except Exception as exc:
            logger.error("Bank connection test failed: %s", type(exc).__name__)
            return {
                "success": False,
                "error": "Không thể kết nối tới API ngân hàng. Vui lòng kiểm tra cấu hình máy chủ.",
                "total_found": 0,
                "transactions": []
            }

        items = []
        if isinstance(body, list):
            items = body
        elif isinstance(body, dict):
            items = body.get("transactions") or body.get("data") or body.get("items") or []

        sample_txs = []
        for it in items[:15]:
            if isinstance(it, dict):
                sample_txs.append({
                    "transaction_id": str(it.get("transactionID") or it.get("refNo") or it.get("id") or ""),
                    "amount": cls._safe_bank_amount(it.get("amount") or it.get("creditAmount")),
                    "content": str(it.get("description") or it.get("content") or ""),
                    "time": str(it.get("transactionDate") or it.get("date") or "")
                })

        return {
            "success": True,
            "message": f"Kết nối ngân hàng thành công! Đã lấy được {len(items)} giao dịch gần nhất.",
            "total_found": len(items),
            "transactions": sample_txs
        }
