"""Read ThueAPI account history for supported settlement providers."""

import re
from datetime import datetime
from urllib.parse import quote, urlsplit

import httpx

from timezone_utils import VN_TIMEZONE, to_naive_utc

HISTORY_BANKS = {
    "thueapi_vietinbank": ("ICB", "VietinBank"),
    "thueapi_techcombank": ("TCB", "Techcombank"),
}
TECHCOMBANK_HISTORY_URL = "https://thueapi.pro/historyapitechcombankv2/{token}"


class ThueApiHistoryError(ValueError):
    pass


def history_url(template: str, token: str) -> str:
    try:
        parts = urlsplit(template)
        valid = (
            parts.scheme == "https" and parts.netloc.lower() == "thueapi.pro"
            and not parts.fragment and template.count("{token}") == 1
            and ("{token}" in parts.path or "{token}" in parts.query)
            and not any(char.isspace() or char == "\\" for char in template)
        )
    except ValueError:
        valid = False
    if not valid:
        raise ThueApiHistoryError("Nhập URL lịch sử HTTPS từ thueapi.pro và thay token bằng {token}.")
    return template.replace("{token}", quote(token, safe=""))


def transaction_time(raw) -> datetime | None:
    if not isinstance(raw, str):
        return None
    value = raw.strip()
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        for pattern in ("%d/%m/%Y %H:%M:%S", "%d/%m/%Y %H:%M", "%d/%m/%Y", "%d-%m-%Y %H:%M:%S"):
            try:
                parsed = datetime.strptime(value, pattern)
                break
            except ValueError:
                continue
        else:
            return None
    return to_naive_utc(parsed if parsed.tzinfo else parsed.replace(tzinfo=VN_TIMEZONE))


def history_token(config: dict) -> str:
    if config.get("api_type") != "thueapi_techcombank":
        return config.get("token") or ""
    account = str(config.get("account_number") or "").strip()
    if account and account == config.get("techcombank_token_account"):
        return config.get("techcombank_token") or ""
    return ""


def fetch_thueapi_history(config: dict) -> list[dict]:
    bank_code, bank_name = HISTORY_BANKS[config["api_type"]]
    if str(config.get("bank_code") or "").upper() != bank_code:
        raise ThueApiHistoryError(f"Chọn {bank_name} làm ngân hàng nhận tiền.")
    account = str(config.get("account_number") or "").strip()
    if not account:
        raise ThueApiHistoryError(f"Nhập số tài khoản {bank_name} nhận tiền.")
    token = history_token(config)
    template = TECHCOMBANK_HISTORY_URL if bank_code == "TCB" else config.get("thueapi_url_template")
    if not isinstance(token, str) or not token.strip() or not isinstance(template, str) or not template.strip():
        raise ThueApiHistoryError(f"Thiếu cấu hình lịch sử hoặc API Token {bank_name} cho tài khoản nhận tiền.")
    url = history_url(template.strip(), token.strip())
    try:
        with httpx.Client(timeout=8.0, follow_redirects=False) as client:
            response = client.get(url, headers={"Accept": "application/json"})
            response.raise_for_status()
            body = response.json()
    except (httpx.HTTPError, ValueError):
        raise ThueApiHistoryError("ThueAPI không trả về lịch sử hợp lệ. Kiểm tra URL và API Token.") from None

    if isinstance(body, dict):
        status = body.get("status")
        if body.get("success") is False or status is False or (
            isinstance(status, str) and status.strip().lower() in {"error", "fail", "failed", "false"}
        ):
            raise ThueApiHistoryError("ThueAPI từ chối yêu cầu. Kiểm tra token và quyền đọc lịch sử.")
        reported_account = body.get("accountNumber") or body.get("account_number")
        if reported_account and str(reported_account).strip() != account:
            raise ThueApiHistoryError("Tài khoản trả về từ ThueAPI khác tài khoản nhận tiền VietQR.")
        body = next((body[key] for key in ("transactions", "data", "items") if key in body), None)
        if isinstance(body, dict):
            body = next((body[key] for key in ("transactions", "items") if key in body), None)
    if not isinstance(body, list):
        raise ThueApiHistoryError("Phản hồi ThueAPI chưa có danh sách giao dịch được hỗ trợ.")

    entries = []
    for item in body:
        if not isinstance(item, dict):
            continue
        reference = next((item[key] for key in (
            "transactionID", "transactionId", "transaction_id", "txnId", "refNo", "referenceCode", "id",
        ) if item.get(key)), None)
        if isinstance(reference, bool) or not isinstance(reference, (str, int)):
            continue
        reference = str(reference).strip()
        if not reference or len(reference) > 146 or re.search(r"[\x00-\x1f]", reference):
            continue
        entries.append({
            **item,
            "transactionID": bank_code + ":" + reference,
            "description": item.get("description") or item.get("content") or item.get("remark") or "",
        })
    if body and not entries:
        raise ThueApiHistoryError("Không đọc được mã giao dịch trong phản hồi ThueAPI.")
    return entries
