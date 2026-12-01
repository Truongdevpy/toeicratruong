from datetime import datetime, timedelta, timezone

from sqlalchemy import func

from models import Payment
from timezone_utils import VN_TIMEZONE, to_naive_utc, to_vn_datetime


COMPLETED_PAYMENT_STATUSES = (
    "completed", "success", "paid", "approved", "confirmed",
    "thành công", "thanh cong", "đã thanh toán", "hoàn tất",
)


def completed_payment_filter():
    return (
        func.lower(func.trim(Payment.status)).in_(COMPLETED_PAYMENT_STATUSES)
        & (func.upper(func.coalesce(Payment.payment_method, "")) != "SIMULATED")
        & ~func.coalesce(Payment.gateway_reference, "").startswith("TEST_REF_", autoescape=True)
    )


def payment_revenue_date():
    return func.coalesce(Payment.completed_at, Payment.created_at)


def _parse_payment_vn_date(value):
    if value is None:
        return None
    dt = value
    if isinstance(dt, str):
        raw = dt.strip()
        if not raw:
            return None
        if raw.endswith('Z'):
            raw = raw[:-1] + '+00:00'
        try:
            dt = datetime.fromisoformat(raw)
        except ValueError:
            parsed_vn = False
            for fmt in ('%Y-%m-%d %H:%M:%S.%f', '%Y-%m-%d %H:%M:%S', '%Y-%m-%d'):
                try:
                    dt = datetime.strptime(raw, fmt)
                    break
                except ValueError:
                    continue
            else:
                for vn_fmt in ('%d/%m/%Y %H:%M:%S', '%d/%m/%Y %H:%M', '%d/%m/%Y'):
                    try:
                        dt = datetime.strptime(raw, vn_fmt).replace(tzinfo=VN_TIMEZONE)
                        parsed_vn = True
                        break
                    except ValueError:
                        continue
                else:
                    return None
            if parsed_vn:
                return dt.date().isoformat()
    if not isinstance(dt, datetime):
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(VN_TIMEZONE).date().isoformat()


def payment_revenue_series(db, now):
    today = to_vn_datetime(now).replace(hour=0, minute=0, second=0, microsecond=0)
    today_vn = today.date()
    start_utc = to_naive_utc(today - timedelta(days=29))
    end_utc = to_naive_utc(today + timedelta(days=1))
    daily_map = {}
    for offset in range(29, -1, -1):
        d = today_vn - timedelta(days=offset)
        daily_map[d.isoformat()] = {
            'date': d.isoformat(),
            'label': d.strftime('%d/%m'),
            'revenue': 0.0,
            'orders': 0,
        }

    recognized_at = payment_revenue_date()
    recent_payments = db.query(
        Payment.amount,
        recognized_at,
    ).filter(
        completed_payment_filter(),
        recognized_at >= start_utc,
        recognized_at < end_utc,
    ).all()

    for amount, paid_at in recent_payments:
        vn_date = _parse_payment_vn_date(paid_at)
        if vn_date and vn_date in daily_map:
            daily_map[vn_date]['revenue'] += float(amount or 0)
            daily_map[vn_date]['orders'] += 1

    return list(daily_map.values())
