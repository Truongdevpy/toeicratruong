"""Read-only transaction history adapter based on apimbank's session client."""

import math
import os
from datetime import datetime, timedelta, timezone

import httpx


class MBBankHistoryError(RuntimeError):
    pass


def fetch_transactions(account_number: str) -> list[dict]:
    username = os.getenv("MBBANK_USERNAME", "").strip()
    session_id = os.getenv("MBBANK_SESSION_ID", "").strip()
    device_id = os.getenv("MBBANK_DEVICE_ID", "").strip()
    authorization = os.getenv("MBBANK_WEB_AUTHORIZATION", "").strip()
    if not all((username, session_id, device_id, authorization, account_number)):
        raise MBBankHistoryError("Thiếu cấu hình phiên MBBank hoặc số tài khoản nhận tiền.")

    now = datetime.now(timezone(timedelta(hours=7)))
    request_id = f"{username}-{now:%Y%m%d%H%M%S}{now.microsecond // 1000:03d}"
    try:
        with httpx.Client(timeout=8, trust_env=False) as client:
            response = client.post(
                "https://online.mbbank.com.vn/api/retail-transactionms/transactionms/get-account-transaction-history",
                headers={
                    "Authorization": authorization,
                    "Origin": "https://online.mbbank.com.vn",
                    "Referer": "https://online.mbbank.com.vn/",
                    "app": "MB_WEB",
                    "Deviceid": device_id,
                    "X-Request-Id": request_id,
                    "Refno": request_id,
                },
                json={
                    "accountNo": account_number,
                    "fromDate": (now - timedelta(days=1)).strftime("%d/%m/%Y"),
                    "toDate": now.strftime("%d/%m/%Y"),
                    "sessionId": session_id,
                    "deviceIdCommon": device_id,
                    "refNo": request_id,
                },
            )
            response.raise_for_status()
            payload = response.json()
    except (httpx.HTTPError, ValueError):
        raise MBBankHistoryError("Không đọc được lịch sử giao dịch MBBank. Kiểm tra kết nối và phiên trên máy chủ.") from None

    result = payload.get("result") if isinstance(payload, dict) else None
    if not isinstance(result, dict) or result.get("ok") is not True:
        raise MBBankHistoryError("MBBank từ chối yêu cầu đọc giao dịch. Kiểm tra phiên và tài khoản nhận tiền.")
    rows = payload.get("transactionHistoryList")
    if not isinstance(rows, list):
        raise MBBankHistoryError("MBBank trả dữ liệu lịch sử giao dịch không đúng định dạng.")

    items = []
    for row in rows:
        if not isinstance(row, dict):
            continue
        try:
            amount = float(row.get("creditAmount") or 0)
        except (TypeError, ValueError, OverflowError):
            continue
        reference = row.get("refNo")
        if not isinstance(reference, str) or not reference.strip() or not math.isfinite(amount) or amount <= 0:
            continue
        if row.get("currency") not in (None, "", "VND"):
            continue
        items.append({
            "refNo": reference.strip(),
            "amount": amount,
            "description": row.get("description") or "",
            "transactionDate": row.get("transactionDate") or "",
        })
    return items
