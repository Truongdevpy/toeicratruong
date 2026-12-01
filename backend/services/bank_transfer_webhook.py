"""SePay and Casso receipts and their settlement audit trail."""

import hashlib
import json
import re
from decimal import Decimal, InvalidOperation

from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

import models
from payments import PaymentService, PaymentValidationError, remove_accents
from services.vip_email import send_vip_email_after_commit
from timezone_utils import utc_now


def _field(data: dict, *names: str) -> str:
    for name in names:
        value = data.get(name)
        if isinstance(value, (str, int, float)) and not isinstance(value, bool):
            value = str(value).strip()
            if value and "\0" not in value:
                try:
                    value.encode("utf-8")
                except UnicodeEncodeError:
                    continue
                return value
    return ""


def _vnd(data: dict) -> int | None:
    try:
        amount = Decimal(_field(data, "transferAmount", "transfer_amount", "amount"))
    except InvalidOperation:
        return None
    if not amount.is_finite() or abs(amount) > 2**53 - 1 or amount != amount.to_integral_value():
        return None
    return int(amount)


def _match_order(db: Session, content: str, order_code: str) -> tuple[models.Payment | None, str | None]:
    memo = re.sub(r"[^A-Z0-9]+", " ", remove_accents(content).upper())
    explicit = re.sub(r"[^A-Z0-9]", "", remove_accents(order_code).upper())
    pending = db.query(models.Payment).filter(
        func.lower(func.trim(models.Payment.status)) == "pending",
        models.Payment.amount > 0,
    ).yield_per(100)
    matched = None
    for payment in pending:
        tokens = re.findall(r"[A-Z0-9]+", remove_accents(payment.transaction_code).upper())
        pattern = r"\s*".join(map(re.escape, tokens))
        if tokens and (explicit == "".join(tokens) or re.search(rf"\b{pattern}\b", memo)):
            if matched is not None:
                return None, "Nội dung khớp nhiều đơn hàng đang chờ thanh toán."
            matched = payment
    if matched is None:
        return None, "Không tìm thấy mã đơn hàng đang chờ thanh toán."
    return matched, None


def _record_receipt(
    db: Session, payload: object, provider: str, auto_approve: bool, *, invalid_payload: bool = False,
) -> dict:
    data = payload if isinstance(payload, dict) else {}
    raw = json.dumps(payload, sort_keys=True)
    external_id = _field(data, "external_transaction_id", "transaction_id", "id", "tid", "referenceCode")
    if len(external_id) > 150 or not external_id:
        external_id = "unidentified:" + hashlib.sha256(raw.encode("ascii")).hexdigest()
        invalid_payload = True

    log = models.PaymentWebhookLog(
        external_transaction_id=external_id, provider=provider, raw_payload=raw, status="received",
    )
    db.add(log)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        previous = db.query(models.PaymentWebhookLog).filter_by(external_transaction_id=external_id).one_or_none()
        if previous is None:
            raise
        return {
            "status": "already_processed" if previous.status == "processed" else previous.status,
            "payment_id": previous.payment_id, "message": previous.error_message, "duplicate": True,
        }

    if invalid_payload:
        log.status = "invalid_payload"
        log.error_message = "Thiếu mã giao dịch hoặc payload không đúng định dạng."
        db.commit()
        return {"status": "invalid_payload", "message": log.error_message}

    amount = _vnd(data)
    content = _field(data, "content", "description", "memo")
    order_code = _field(data, "order_code", "orderCode", "transaction_code", "code")
    direction = _field(data, "transferType", "transfer_type", "transactionType", "type").lower()
    receipt = db.query(models.BankTransaction).filter_by(bank_transaction_id=external_id).with_for_update().one_or_none()

    credited = db.query(models.Payment).filter_by(gateway_reference=external_id).one_or_none()
    if credited is not None or (receipt is not None and receipt.status == "PROCESSED"):
        log.status = "processed"
        log.payment_id = credited.id if credited is not None else None
        db.commit()
        return {"status": "already_processed", "payment_id": log.payment_id}

    if receipt is None:
        receipt = models.BankTransaction(
            provider=provider, bank_transaction_id=external_id, amount=amount or 0,
            content=content or order_code, occurred_at=utc_now(), raw_payload=raw,
        )
        db.add(receipt)

    notice = None
    status, reason = "needs_review", None
    if direction in {"out", "debit", "withdrawal"} or (amount is not None and amount < 0):
        status, reason = "ignored", "Giao dịch ghi nợ không dùng để thanh toán."
    elif amount is None or amount == 0 or direction not in {"", "in", "credit", "deposit"}:
        reason = "Số tiền hoặc chiều chuyển khoản không hợp lệ."
    else:
        payment, reason = _match_order(db, content, order_code)
        if payment is not None:
            log.payment_id = payment.id
            if not auto_approve:
                reason = "Webhook đang ở chế độ duyệt thủ công."
            else:
                try:
                    with db.begin_nested():
                        notice = PaymentService.complete_order(
                            db, payment, external_id, raw_payload=data,
                            received_amount=amount, allow_overpayment=True,
                        )
                    status = "processed"
                except PaymentValidationError as error:
                    reason = str(error)

    log.status, log.error_message = status, reason
    receipt.status, receipt.error_message = status.upper(), reason
    if status == "processed":
        receipt.processed_at = utc_now()
    payment_id = log.payment_id
    db.commit()
    send_vip_email_after_commit(db, notice)
    return {"status": "success" if status == "processed" else status, "payment_id": payment_id, "message": reason}


def process_bank_transfer_webhook(db: Session, raw_body: bytes, auto_approve: bool) -> dict | None:
    try:
        payload = json.loads(raw_body)
    except (ValueError, UnicodeError, RecursionError):
        payload = raw_body.decode("utf-8", errors="replace")

    if not isinstance(payload, dict):
        _record_receipt(db, payload, "UNKNOWN", auto_approve, invalid_payload=True)
        return None

    if "data" in payload:
        items = payload["data"]
        if payload.get("error") not in (None, 0, "0") or not isinstance(items, list) or not items:
            _record_receipt(db, payload, "CASSO", auto_approve, invalid_payload=True)
            return None
        results = [_record_receipt(db, item, "CASSO", auto_approve) for item in items]
        return {"success": True, "error": 0, "message": "OK", "results": results}

    result = _record_receipt(db, payload, "SEPAY", auto_approve)
    if result["status"] == "invalid_payload":
        return None
    return {"success": True, "result": result}
