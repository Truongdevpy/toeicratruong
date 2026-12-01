"""Reconcile ThueAPI orders even when the checkout page is closed."""

import logging
from contextlib import contextmanager
from threading import Event, Thread

from sqlalchemy import func

import models
from database import SessionLocal
from payments import PaymentService
from services.email_service import send_vip_activation_email
from services.thueapi_history import HISTORY_BANKS, history_token

logger = logging.getLogger(__name__)


def history_poll_seconds(config):
    value = config.get("history_poll_seconds")
    if type(value) is int and 15 <= value <= 300:
        return value
    return 15 if config.get("api_type") == "thueapi_techcombank" else 30


def sync_pending_thueapi(db, config=None):
    if config is None:
        config = PaymentService.get_banking_config(db)
    provider = config.get("api_type")
    if not (
        config.get("enabled") and provider in HISTORY_BANKS
        and config.get("bank_code") == HISTORY_BANKS[provider][0] and history_token(config)
        and (provider != "thueapi_vietinbank" or config.get("thueapi_url_template"))
    ):
        return None
    pending = db.query(models.Payment.id).filter(
        func.lower(func.trim(models.Payment.status)) == "pending",
        models.Payment.amount > 0,
    ).first()
    if pending:
        db.rollback()  # Release the read transaction before bank I/O.
        db.info["vip_email_sender"] = send_vip_activation_email
        return PaymentService.sync_mbbank(db)
    return None


@contextmanager
def scheduled_bank_history():
    stop = Event()

    def run():
        interval = 15
        while not stop.wait(interval):
            try:
                with SessionLocal() as db:
                    config = PaymentService.get_banking_config(db)
                    interval = history_poll_seconds(config)
                    sync_pending_thueapi(db, config)
            except Exception as exc:
                logger.warning("Scheduled ThueAPI sync failed: %s", type(exc).__name__)

    worker = Thread(target=run, name="toeic-thueapi-sync", daemon=True)
    worker.start()
    try:
        yield
    finally:
        stop.set()
