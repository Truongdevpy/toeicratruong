from services.vip_email import get_email_db
from services.email_service import send_vip_activation_email
import hashlib
import hmac
import json
import math
import logging
import os
import threading
import time
import uuid
import weakref
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Query
from starlette.concurrency import run_in_threadpool
from sqlalchemy.orm import Session
from sqlalchemy import desc
from sqlalchemy.exc import IntegrityError

from database import get_db
import models
from auth import get_current_user, get_current_user_optional, require_admin
from admin_payment_reporting import COMPLETED_PAYMENT_STATUSES
from payments import PaymentConflict, PaymentService, PaymentValidationError, VietQRHelper, available_vip_plans, CouponNotFound, BANK_DIRECTORY
from timezone_utils import format_vn_datetime, to_iso_utc, utc_now
from services.bank_transfer_webhook import process_bank_transfer_webhook

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/payments", tags=["Payments & VIP Subscription"])


class _WebhookTxLockRef:
    __slots__ = ("lock", "__weakref__")

    def __init__(self) -> None:
        self.lock = threading.Lock()

    def __enter__(self):
        self.lock.acquire()
        return self

    def __exit__(self, exc_type, exc_val, exc_tb):
        self.lock.release()
        return False


_WEBHOOK_TX_LOCKS: "weakref.WeakValueDictionary[str, _WebhookTxLockRef]" = weakref.WeakValueDictionary()
_WEBHOOK_TX_LOCKS_GUARD = threading.Lock()


def _get_webhook_tx_lock(tx_id: str) -> _WebhookTxLockRef:
    with _WEBHOOK_TX_LOCKS_GUARD:
        ref = _WEBHOOK_TX_LOCKS.get(tx_id)
        if ref is None:
            ref = _WebhookTxLockRef()
            _WEBHOOK_TX_LOCKS[tx_id] = ref
        return ref

@router.get("/plans")
def get_vip_plans():
    """Returns available VIP subscription plans."""
    return {
        "status": "success",
        "plans": available_vip_plans()
    }

@router.get("/bank-info")
def get_public_bank_info(db: Session = Depends(get_db)):
    """Returns public banking transfer details and QR configuration."""
    cfg = PaymentService.get_banking_config(db)
    template = cfg.get("vietqr_template") or "compact2"
    bank_code = cfg.get("bank_code") or "MBBANK"
    account_no = cfg.get("account_number") or ""
    account_name = cfg.get("account_name") or ""
    content_prefix = cfg.get("content_prefix") or "TOEIC"
    checkout_available = PaymentService.vietqr_checkout_available(cfg)

    demo_qr = VietQRHelper.generate_qr_url(
        bank_code=bank_code,
        account_no=account_no,
        amount=499000,
        memo=f"{content_prefix} DEMO123",
        template=template,
        account_holder=account_name
    ) if checkout_available else ""

    return {
        "status": "success",
        "enabled": bool(cfg.get("enabled")),
        "checkout_available": checkout_available,
        "bank_name": cfg.get("bank_name") or "MB Bank",
        "bank_code": bank_code,
        "bank_bin": cfg.get("bank_bin") or "970422",
        "account_number": account_no,
        "account_name": account_name,
        "content_prefix": content_prefix,
        "vietqr_template": template,
        "demo_qr_url": demo_qr,
        "bank_directory": BANK_DIRECTORY
    }

@router.post("/validate-coupon")
def validate_coupon(
    payload: Dict[str, Any],
    user: Optional[models.User] = Depends(get_current_user_optional),
    db: Session = Depends(get_db)
):
    if not isinstance(payload, dict):
        raise HTTPException(status_code=400, detail="Payload không hợp lệ.")
    raw_code = payload.get("coupon_code")
    if raw_code is not None and not isinstance(raw_code, str):
        raise HTTPException(status_code=400, detail="Mã ưu đãi phải là chuỗi ký tự.")
    raw_plan = payload.get("plan_id")
    if raw_plan is not None and not isinstance(raw_plan, str):
        raise HTTPException(status_code=400, detail="Gói VIP phải là chuỗi ký tự.")
    code = (raw_code or "").strip().upper()
    plan_id = (raw_plan or "vip_6m").strip()

    if not code:
        raise HTTPException(status_code=400, detail="Vui lòng nhập mã ưu đãi.")

    try:
        plan = PaymentService.resolve_plan(plan_id)
        coupon, discount = PaymentService.quote_coupon(db, code, plan, user.id if user else None)
    except CouponNotFound as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except PaymentValidationError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    original_price = plan["price"]
    final_price = original_price - discount

    return {
        "status": "success",
        "valid": True,
        "code": coupon.code,
        "description": coupon.description,
        "discount_type": coupon.discount_type,
        "discount_value": coupon.discount_value,
        "original_amount": original_price,
        "discount_amount": discount,
        "final_amount": final_price,
        "formatted_discount": f"-{int(discount):,}đ".replace(",", "."),
        "formatted_final": f"{int(final_price):,}đ".replace(",", "."),
        "message": f"Áp dụng mã ưu đãi {coupon.code} thành công!"
    }

@router.post("/create-order")
def create_vip_order(
    payload: Dict[str, Any],
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_email_db)
):
    """Creates a new payment order for purchasing VIP package with optional coupon."""
    raw_plan = payload.get("plan_id")
    if raw_plan is not None and not isinstance(raw_plan, str):
        raise HTTPException(status_code=400, detail="plan_id phải là chuỗi ký tự.")
    plan_id = (raw_plan or "vip_6m").strip()
    coupon_code = payload.get("coupon_code")
    try:
        order_data = PaymentService.create_vip_order(db=db, user=user, plan_id=plan_id, coupon_code=coupon_code)
    except PaymentValidationError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except ValueError as exc:
        logger.warning("Unexpected payment validation error: %s", type(exc).__name__)
        raise HTTPException(status_code=400, detail="Dữ liệu đơn hàng không hợp lệ. Vui lòng kiểm tra lại.")
    return {
        "status": "success",
        "message": "Đã kích hoạt VIP bằng mã ưu đãi." if order_data["status"] == "COMPLETED"
                   else "Đã tạo đơn hàng VIP thành công. Vui lòng quét mã QR để chuyển khoản.",
        "order": order_data
    }

@router.get("/order/{order_id}")
def get_order_details(
    order_id: int,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Retrieves payment order details and latest status."""
    payment = db.query(models.Payment).filter(
        models.Payment.id == order_id,
        models.Payment.user_id == user.id
    ).first()

    if not payment and user.role == "admin":
        payment = db.query(models.Payment).filter(models.Payment.id == order_id).first()

    if not payment:
        raise HTTPException(status_code=404, detail="Không tìm thấy đơn hàng thanh toán.")

    cfg = PaymentService.get_banking_config(db)
    has_qr = float(payment.amount or 0.0) > 0.0 and PaymentService.vietqr_checkout_available(cfg)
    qr_url = VietQRHelper.generate_qr_url(
        bank_code=cfg.get("bank_code") or "MBBANK",
        account_no=cfg.get("account_number") or "",
        amount=payment.amount,
        memo=payment.transaction_code,
        template=cfg.get("vietqr_template") or "compact2",
        account_holder=cfg.get("account_name") or ""
    ) if has_qr else ""

    return {
        "status": "success",
        "order": {
            "id": payment.id,
            "user_id": payment.user_id,
            "plan_id": payment.plan_id,
            "plan_name": payment.plan_name,
            "amount": payment.amount,
            "formatted_amount": f"{int(payment.amount):,} đ",
            "transaction_code": payment.transaction_code,
            "status": payment.status,
            "bank_name": cfg.get("bank_name") or "MB Bank",
            "bank_code": cfg.get("bank_code") or "MBBANK",
            "bank_bin": cfg.get("bank_bin") or "970422",
            "account_number": cfg.get("account_number") or "",
            "account_name": cfg.get("account_name") or "",
            "qr_url": qr_url,
            "gateway_reference": payment.gateway_reference,
            "created_at": to_iso_utc(payment.created_at),
            "completed_at": to_iso_utc(payment.completed_at)
        }
    }

_LAST_STATUS_SYNC_BY_ORDER: Dict[int, float] = {}
_LAST_STATUS_SYNC_LOCK = threading.Lock()
_STATUS_SYNC_COOLDOWN_SEC = 15.0
_STATUS_SYNC_TTL_SEC = 300.0


def _refresh_bank_history(bind):
    with Session(bind=bind, autoflush=False) as db:
        try:
            db.info['vip_email_sender'] = send_vip_activation_email
            PaymentService.sync_mbbank(db)
        except Exception as exc:
            logger.warning("Background bank sync failed: %s", type(exc).__name__)


@router.get("/status/{transaction_code}")
def check_transaction_status(
    transaction_code: str,
    background_tasks: BackgroundTasks,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Checks if a payment with given transaction_code is completed.
    Requires authentication and ownership (or admin). Auto-sync is throttled.
    """
    clean_code = transaction_code.strip()
    payment = db.query(models.Payment).filter(
        models.Payment.transaction_code == clean_code
    ).first()

    if not payment:
        raise HTTPException(status_code=404, detail="Không tìm thấy mã giao dịch đơn hàng.")

    if payment.user_id != user.id and user.role != "admin":
        raise HTTPException(status_code=403, detail="Bạn không có quyền truy cập trạng thái đơn hàng này.")

    # If pending, attempt throttled auto-sync for providers with a history reader.
    if payment.status.strip().lower() == "pending":
        now_ts = time.monotonic()
        should_sync = False
        with _LAST_STATUS_SYNC_LOCK:
            if len(_LAST_STATUS_SYNC_BY_ORDER) > 256:
                stale_ids = [
                    oid for oid, ts in _LAST_STATUS_SYNC_BY_ORDER.items()
                    if (now_ts - ts) > _STATUS_SYNC_TTL_SEC
                ]
                for oid in stale_ids:
                    _LAST_STATUS_SYNC_BY_ORDER.pop(oid, None)
            last_ts = _LAST_STATUS_SYNC_BY_ORDER.get(payment.id, 0.0)
            if now_ts - last_ts >= _STATUS_SYNC_COOLDOWN_SEC:
                _LAST_STATUS_SYNC_BY_ORDER[payment.id] = now_ts
                should_sync = True
        if should_sync:
            cfg = PaymentService.get_banking_config(db)
            if cfg.get("enabled") and cfg.get("api_type") not in {"webhook", "thueapi_vietinbank", "thueapi_techcombank"} and (
                cfg.get("api_type") == "mbbank_internal" or cfg.get("token") or cfg.get("api_url")
            ):
                background_tasks.add_task(_refresh_bank_history, db.get_bind())

    return {
        "status": "success",
        "payment_status": payment.status,
        "is_completed": payment.status.strip().lower() in COMPLETED_PAYMENT_STATUSES,
        "order_id": payment.id,
        "transaction_code": payment.transaction_code,
        "amount": payment.amount,
        "plan_name": payment.plan_name,
        "completed_at": to_iso_utc(payment.completed_at)
    }

@router.post("/check-now/{order_id}")
def check_order_now(
    order_id: int,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_email_db)
):
    """
    User clicks 'Tôi đã chuyển khoản - Kiểm tra ngay':
    Triggers bank sync and immediately checks if order is matched.
    """
    payment = db.query(models.Payment).filter(
        models.Payment.id == order_id,
        models.Payment.user_id == user.id
    ).first()

    if not payment:
        raise HTTPException(status_code=404, detail="Không tìm thấy đơn hàng.")

    if payment.status.strip().lower() in COMPLETED_PAYMENT_STATUSES:
        return {
            "status": "success",
            "is_completed": True,
            "message": "Đơn hàng đã được thanh toán và kích hoạt VIP Pro thành công!",
            "order_id": payment.id,
            "payment_status": payment.status
        }

    # Run bank sync
    sync_result = PaymentService.sync_mbbank(db)
    db.refresh(payment)

    if payment.status.strip().lower() in COMPLETED_PAYMENT_STATUSES:
        return {
            "status": "success",
            "is_completed": True,
            "message": "Thanh toán thành công! Gói VIP Pro đã được kích hoạt trên tài khoản của bạn.",
            "order_id": payment.id,
            "payment_status": payment.status,
            "sync_result": sync_result
        }
    else:
        return {
            "status": "pending",
            "is_completed": False,
            "message": "Hệ thống đang kiểm tra giao dịch từ ngân hàng. Nếu bạn vừa chuyển khoản, vui lòng đợi thêm 10-30 giây để ngân hàng xử lý biến động số dư.",
            "order_id": payment.id,
            "payment_status": payment.status,
            "sync_result": sync_result
        }

@router.get("/history")
def get_user_payment_history(
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Returns past orders and payment history of the current user."""
    payments = db.query(models.Payment).filter(
        models.Payment.user_id == user.id
    ).order_by(desc(models.Payment.id)).limit(30).all()

    return {
        "status": "success",
        "payments": [
            {
                "id": p.id,
                "plan_id": p.plan_id,
                "plan_name": p.plan_name,
                "amount": p.amount,
                "formatted_amount": f"{int(p.amount):,} đ",
                "transaction_code": p.transaction_code,
                "gateway_reference": p.gateway_reference,
                "status": p.status,
                "created_at": format_vn_datetime(p.created_at) if p.created_at else "",
                "completed_at": format_vn_datetime(p.completed_at) if p.completed_at else ""
            }
            for p in payments
        ]
    }

def _apply_bank_transfer_webhook(db: Session, raw_body: bytes) -> dict | None:
    cfg = PaymentService.get_banking_config(db)
    db.rollback()
    return process_bank_transfer_webhook(db, raw_body, cfg.get("enabled") and cfg.get("api_type") == "webhook")


@router.post("/webhook/bank-transfer")
async def bank_transfer_webhook(request: Request, db: Session = Depends(get_email_db)):
    secret = os.getenv("BANK_WEBHOOK_SECRET", "").strip().encode("utf-8")
    scheme, _, api_key = request.headers.get("Authorization", "").partition(" ")
    credentials = [request.headers.get("secure-token", "").strip()]
    if scheme.lower() == "apikey":
        credentials.append(api_key.strip())
    if not secret or not any(hmac.compare_digest(secret, value.encode("utf-8")) for value in credentials):
        raise HTTPException(status_code=401, detail="Unauthorized bank webhook.")

    result = await run_in_threadpool(_apply_bank_transfer_webhook, db, await request.body())
    if result is None:
        raise HTTPException(status_code=400, detail="Invalid bank webhook payload.")
    return result


@router.post("/webhook")
async def payment_webhook(request: Request, db: Session = Depends(get_email_db)):
    """
    Webhook receiver for SePay / MBBank / Cass / Third-party Payment Gateway.
    Fail-closed: rejects calls unless a webhook secret is configured and verified.
    """
    raw_body = await request.body()
    try:
        body = json.loads(raw_body.decode("utf-8"))
    except Exception:
        raise HTTPException(status_code=400, detail="Malformed JSON payload.")
    if not isinstance(body, dict):
        raise HTTPException(status_code=400, detail="Webhook payload must be a JSON object.")

    cfg = PaymentService.get_banking_config(db)
    secret = (cfg.get("webhook_secret") or os.getenv("WEBHOOK_SECRET") or "").strip()
    if not secret:
        logger.error("[SECURITY] Webhook rejected: WEBHOOK_SECRET is not configured")
        raise HTTPException(
            status_code=503,
            detail="Webhook is disabled until WEBHOOK_SECRET is configured.",
        )

    received_sig = (
        request.headers.get("X-Webhook-Signature")
        or request.headers.get("X-SePay-Signature")
        or request.headers.get("Authorization")
        or ""
    ).strip()
    if received_sig.lower().startswith("bearer "):
        received_sig = received_sig[7:].strip()
    elif received_sig.lower().startswith("apikey "):
        received_sig = received_sig[7:].strip()
    elif received_sig.lower().startswith("sha256="):
        received_sig = received_sig[7:].strip()

    expected_hmac = hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
    valid_sig = bool(received_sig) and hmac.compare_digest(
        expected_hmac, received_sig.lower()
    )
    if not valid_sig:
        logger.warning("[SECURITY] Webhook unauthorized: signature mismatch")
        raise HTTPException(status_code=401, detail="Webhook signature verification failed")
    
    # Extract transaction data (compatible with SePay, ThueAPI, MBBank webhook payloads)
    def _scalar_str(val) -> str:
        if val is None or isinstance(val, (bool, list, dict)):
            return ""
        return str(val).strip()

    direction = _scalar_str(body.get("transferType") or body.get("type") or body.get("transactionType")).lower()
    if direction in ("out", "debit", "withdrawal"):
        return {"status": "ignored", "message": "Giao dịch ghi nợ không dùng để thanh toán đơn hàng."}

    content = (
        _scalar_str(body.get("content"))
        or _scalar_str(body.get("description"))
        or _scalar_str(body.get("transaction_code"))
        or _scalar_str(body.get("memo"))
    )
    raw_amount = body.get("transferAmount")
    if raw_amount is None:
        raw_amount = body.get("amount")
    if raw_amount is None:
        raw_amount = body.get("creditAmount")
    if isinstance(raw_amount, (bool, list, dict)) or raw_amount is None:
        amount = 0.0
    else:
        try:
            amount = float(raw_amount)
        except Exception:
            amount = 0.0
    if not math.isfinite(amount):
        amount = 0.0

    tx_id = (
        _scalar_str(body.get("transaction_id"))
        or _scalar_str(body.get("id"))
        or _scalar_str(body.get("referenceCode"))
        or _scalar_str(body.get("reference"))
        or _scalar_str(body.get("refNo"))
    )

    if not tx_id or len(tx_id) > 150 or amount <= 0:
        return {"status": "ignored", "message": "Missing tx_id or invalid amount."}

    # Record into BankTransaction under a per-tx_id lock + IntegrityError guard
    bank_code = cfg.get("bank_code") or "MBBANK"
    with _get_webhook_tx_lock(tx_id):
        existing_bt = db.query(models.BankTransaction).filter(
            models.BankTransaction.bank_transaction_id == tx_id
        ).first()

        if existing_bt and existing_bt.status == "NEEDS_REVIEW":
            return {"status": "ok", "result": {"status": "needs_review", "message": existing_bt.error_message}}

        if existing_bt and existing_bt.status == "PROCESSED":
            return {
                "status": "ok",
                "result": {
                    "status": "already_processed",
                    "message": "Giao dịch đã được xử lý trước đó.",
                },
            }

        if not existing_bt:
            now_utc = utc_now()
            existing_bt = models.BankTransaction(
                provider=bank_code,
                bank_transaction_id=tx_id,
                amount=amount,
                content=content,
                occurred_at=now_utc,
                raw_payload=json.dumps(body, ensure_ascii=False),
                status="PENDING",
                created_at=now_utc,
            )
            db.add(existing_bt)
            try:
                db.commit()
            except IntegrityError:
                db.rollback()
                existing_bt = db.query(models.BankTransaction).filter(
                    models.BankTransaction.bank_transaction_id == tx_id
                ).first()
                if existing_bt and existing_bt.status == "PROCESSED":
                    return {
                        "status": "ok",
                        "result": {
                            "status": "already_processed",
                            "message": "Giao dịch đã được xử lý trước đó.",
                        },
                    }

        if not cfg.get("enabled") and existing_bt is not None:
            existing_bt.status = "NEEDS_REVIEW"
            existing_bt.error_message = "Đối soát tự động đang tắt."
            db.commit()
            return {"status": "ok", "result": {"status": "needs_review", "message": existing_bt.error_message}}

        result = PaymentService.match_and_process_transaction(
            db=db,
            incoming_tx_id=tx_id,
            amount=amount,
            content=content,
            raw_payload=body,
            bank_transaction=existing_bt,
        )

        if existing_bt and result.get("status") != "success":
            if result.get("status") == "already_processed":
                existing_bt.status = "PROCESSED"
                existing_bt.error_message = None
            else:
                existing_bt.status = "FAILED" if result.get("status") == "needs_review" else "IGNORED"
                existing_bt.error_message = result.get("message")
            db.commit()

        return {"status": "ok", "result": result}

@router.post("/simulate-success")
def simulate_payment_success(
    payload: Dict[str, Any],
    user: models.User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """
    Test helper for developers/admins to test instant payment confirmation.
    """
    raw_order_id = payload.get("order_id")
    if isinstance(raw_order_id, bool):
        raise HTTPException(status_code=400, detail="Mã đơn hàng (order_id) không hợp lệ.")
    try:
        order_id = int(raw_order_id)
    except (TypeError, ValueError, OverflowError):
        raise HTTPException(status_code=400, detail="Mã đơn hàng (order_id) không hợp lệ.")
    if order_id < 1 or order_id > 9223372036854775807:
        raise HTTPException(status_code=400, detail="Mã đơn hàng (order_id) không hợp lệ.")
    payment = db.query(models.Payment).filter(models.Payment.id == order_id).first()
    if not payment:
        raise HTTPException(status_code=404, detail="Không tìm thấy đơn hàng.")

    try:
        PaymentService.complete_order(db, payment, f"TEST_REF_{payment.id}_{uuid.uuid4().hex}", simulated=True)
        db.commit()
    except PaymentConflict as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except PaymentValidationError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    target_user = payment.user

    target_name = target_user.full_name if target_user else f"#{payment.user_id}"
    return {
        "status": "success",
        "message": f"Đã giả lập kích hoạt VIP thành công cho tài khoản {target_name}!",
        "order_id": payment.id
    }
