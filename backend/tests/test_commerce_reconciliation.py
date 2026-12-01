from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
import hashlib
import hmac
import json

from fastapi import FastAPI
from fastapi.testclient import TestClient
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from auth import create_access_token
from database import Base, get_db
import models
import payments
from routers import admin, admin_control, payments as payment_router, referrals, rewards
from services import bank_history_schedule, thueapi_history


NOW = datetime(2026, 11, 27, 19)  # 28/11 in Vietnam


@pytest.fixture
def commerce(tmp_path, monkeypatch):
    db_path = tmp_path / "commerce.db"
    engine = create_engine(f"sqlite:///{db_path.as_posix()}", connect_args={"timeout": 5})
    Base.metadata.create_all(engine)
    sessions = sessionmaker(bind=engine, autoflush=False)
    with sessions() as db:
        for user_id, role in ((1, "student"), (2, "student"), (3, "admin"), (4, "student")):
            db.add(models.User(id=user_id, email=f"user-{user_id}@test.invalid", full_name=f"User {user_id}",
                               role=role, password_hash="unused", is_active=True))
        db.flush()
        db.add_all([
            models.UserProfile(user_id=1, coins=150, vip_expires_at=NOW + timedelta(days=10)),
            models.ReferralAttribution(referrer_id=2, referred_user_id=1, referral_code="REF2"),
            models.ReferralAttribution(referrer_id=4, referred_user_id=4, referral_code="SELF4"),
            models.DiscountCode(code="SAVE", discount_type="fixed", discount_value=10000.5,
                                applicable_plans='["vip_monthly"]', total_usage_limit=4, per_user_limit=1),
        ])
        db.commit()
    for module in (payments, admin, admin_control, rewards):
        monkeypatch.setattr(module, "utc_now", lambda: NOW)
    monkeypatch.setenv("WEBHOOK_SECRET", "isolated-commerce-test-key")
    app = FastAPI()
    for module in (payment_router, rewards, admin, admin_control, referrals):
        app.include_router(module.router)

    def override_db():
        with sessions() as db:
            yield db

    app.dependency_overrides[get_db] = override_db

    def headers(user_id):
        return {"Authorization": "Bearer " + create_access_token({"sub": str(user_id), "token_version": 1})}

    with TestClient(app) as client:
        yield client, headers, sessions
    engine.dispose()
    db_path.unlink(missing_ok=True)


@pytest.mark.parametrize("bank_code,bank_name,provider,path", [
    ("ICB", "VietinBank", "thueapi_vietinbank", b"/fixture/fixture%2Ftoken"),
    ("TCB", "Techcombank", "thueapi_techcombank", b"/historyapitechcombankv2/fixture%2Ftoken"),
])
def test_thueapi_preview_sync_and_history(commerce, monkeypatch, bank_code, bank_name, provider, path):
    import httpx

    client, headers, sessions = commerce
    for variable in payments.PaymentService.BANK_ENV_FIELDS.values():
        monkeypatch.delenv(variable, raising=False)
    staff, buyer = headers(3), headers(1)
    config = {
        "api_type": provider, "account_number": "000123",
        "bank_code": bank_code, "bank_name": bank_name, "account_name": "TOEIC TEST",
        "history_poll_seconds": 15,
        "token": "fixture/token", "thueapi_url_template": "https://thueapi.pro/fixture/{token}",
    }
    if bank_code == "ICB":
        assert client.put("/api/admin/banking/config", headers=staff, json={
            **config, "thueapi_url_template": "https://other.invalid/fixture/{token}",
        }).status_code == 400
    assert client.put("/api/admin/banking/config", headers=staff, json={
        **config, "history_poll_seconds": 14,
    }).status_code == 400
    saved = client.put("/api/admin/banking/config", headers=staff, json=config)
    assert saved.status_code == 200 and "fixture/token" not in saved.text
    assert saved.json()["config"]["history_poll_seconds"] == 15
    assert "fixture/token" not in client.get("/api/admin/banking/config", headers=staff).text
    assert bank_history_schedule.history_poll_seconds(saved.json()["config"]) == 15
    order = client.post("/api/payments/create-order", headers=buyer, json={"plan_id": "vip_1m"}).json()["order"]

    def mock_feed(request):
        assert request.url.host == "thueapi.pro"
        assert request.url.raw_path == path
        return httpx.Response(200, json={"status": "success", "accountNumber": "000123", "data": [
            {"id": "credit", "transferType": "in", "amount": order["amount"], "description": order["transaction_code"], "date": "28/11/2026 09:00:00"},
            {"id": "debit", "transferType": "out", "amount": order["amount"], "description": order["transaction_code"], "date": "28/11/2026 10:00:00"},
        ]})

    real_client = httpx.Client
    monkeypatch.setattr(thueapi_history.httpx, "Client", lambda **kwargs: real_client(
        transport=httpx.MockTransport(mock_feed), **kwargs,
    ))
    preview = client.post("/api/admin/banking/test-fetch", headers=staff, json={}).json()
    assert preview["success"] and [row["amount"] for row in preview["transactions"]] == [order["amount"], -order["amount"]]
    with sessions() as db:
        assert db.query(models.BankTransaction).count() == 0
    assert client.post("/api/admin/banking/sync", headers=buyer).status_code == 403
    monkeypatch.setattr(bank_history_schedule, "send_vip_activation_email", lambda *_args: None)
    with sessions() as db:
        sync = bank_history_schedule.sync_pending_thueapi(db)
        assert (sync["status"], sync["credited"], sync["ignored"]) == ("ok", 1, 1)
        assert bank_history_schedule.sync_pending_thueapi(db) is None
    assert client.post("/api/admin/banking/sync", headers=staff).json()["duplicates"] == 2
    history = client.get("/api/admin/banking/transactions", headers=staff).json()["transactions"]
    assert [(row["status"], row["amount"], row["occurred_at"]) for row in history] == [
        ("IGNORED", -order["amount"], "28/11/2026 10:00:00"),
        ("PROCESSED", order["amount"], "28/11/2026 09:00:00"),
    ]
    status = client.get(f"/api/payments/status/{order['transaction_code']}", headers=buyer).json()
    assert status["is_completed"]


def test_coupon_order_retry_vip_extension_chart_and_commission(commerce):
    client, headers, sessions = commerce
    buyer, staff = headers(1), headers(3)
    create_url = "/api/payments/create-order"
    request = {"plan_id": "vip_1m", "coupon_code": "save", "amount": 1, "final_amount": 1}
    quote = client.post("/api/payments/validate-coupon", json=request, headers=buyer).json()
    first = client.post(create_url, json=request, headers=buyer).json()["order"]
    second = client.post(create_url, json=request, headers=buyer).json()["order"]
    assert (quote["final_amount"], first["amount"], second["amount"]) == (188999, 188999, 188999)
    assert "amount=188999&" in first["qr_url"]
    assert quote["discount_amount"] == 10001

    approval = f"/api/admin/payments/{first['order_id']}/approve"
    with ThreadPoolExecutor(max_workers=2) as pool:
        statuses = list(pool.map(lambda _: client.post(approval, headers=staff).status_code, range(2)))
    assert sorted(statuses) == [200, 409]
    assert client.post(f"/api/admin/payments/{second['order_id']}/approve", headers=staff).status_code == 409
    assert send_webhook(client, "COUPON-LIMIT", second).json()["result"]["status"] == "needs_review"
    assert client.post("/api/payments/validate-coupon", json=request, headers=buyer).status_code == 400

    coupons = client.get("/api/admin/coupons", headers=staff).json()
    item = next(row for row in coupons["coupons"] if row["code"] == "SAVE")
    assert (item["used_count"], item["verified_uses"], item["order_revenue"], item["discount_amount"]) == (1, 1, 188999, 10001)
    with sessions() as db:
        assert db.query(models.UserProfile).filter_by(user_id=1).one().vip_expires_at == NOW + timedelta(days=40)
        assert db.get(models.Payment, second["order_id"]).status == "PENDING"
        receipt = db.query(models.BankTransaction).filter_by(bank_transaction_id="COUPON-LIMIT").one()
        assert receipt.status == "FAILED"
        commission = db.query(models.ReferralCommission).one()
        assert (commission.referrer_id, commission.commission_amount, commission.status) == (2, 18900, "pending")
        db.add(models.Payment(
            user_id=1, transaction_code="ROLLING-WINDOW", status="paid", amount=500,
            created_at=datetime(2026, 1, 1), completed_at=datetime(2026, 10, 31, 16, 59),
        ))
        db.commit()

    dashboard = client.get("/api/admin/control/dashboard", headers=staff).json()
    series = dashboard["time_series"]
    orders = client.get("/api/admin/revenue", headers=staff).json()
    assert series["days_7"][-1] == {"date": "2026-11-28", "label": "28/11", "revenue": 188999, "orders": 1}
    assert orders["monthly_revenue"] == dashboard["metrics"]["revenue_30d"] == sum(row["revenue"] for row in series["days_30"]) == 189499
    assert orders["calendar_month_revenue"] == 188999


def send_webhook(client, tx_id, order, *, memo=None, amount=None, direction="in"):
    body = json.dumps({
        "id": tx_id, "transferType": direction, "content": memo or order["transaction_code"],
        "transferAmount": order["amount"] if amount is None else amount,
    }).encode()
    signature = hmac.new(b"isolated-commerce-test-key", body, hashlib.sha256).hexdigest()
    return client.post("/api/payments/webhook", content=body, headers={"X-Webhook-Signature": signature})


def test_sepay_webhook_approves_overpayment_once_and_refreshes_order_status(commerce, monkeypatch):
    from services import vip_email

    client, headers, sessions = commerce
    url = "/api/payments/webhook/bank-transfer"
    monkeypatch.setenv("BANK_WEBHOOK_SECRET", "test-bank-webhook-secret")
    sent = []
    monkeypatch.setattr(vip_email, "send_vip_activation_email", lambda *notice: sent.append(notice))
    assert client.post(url, content="not json", headers={"Authorization": "Apikey wrong"}).status_code == 401
    with sessions() as db:
        assert db.query(models.PaymentWebhookLog).count() == 0
        payments.PaymentService.save_banking_config(db, {"enabled": True, "api_type": "webhook"})

    buyer = headers(1)
    order = client.post("/api/payments/create-order", headers=buyer, json={"plan_id": "vip_1m"}).json()["order"]
    assert order["user_id"] == 1
    delivery = {
        "id": 801, "transferType": "in", "transferAmount": order["amount"] + 500,
        "content": "MB " + order["transaction_code"].replace(" ", "").lower() + " Chuyen tien",
    }
    auth = {"Authorization": "Apikey test-bank-webhook-secret"}
    with ThreadPoolExecutor(max_workers=3) as pool:
        responses = list(pool.map(lambda _: client.post(url, json=delivery, headers=auth), range(3)))
    assert all(res.status_code == 200 and res.json()["success"] for res in responses)
    assert sorted(res.json()["result"]["status"] for res in responses) == ["already_processed", "already_processed", "success"]
    assert len(sent) == 1 and sent[0][0] == "user-1@test.invalid"
    status_url = f"/api/payments/status/{order['transaction_code']}"
    assert client.get(status_url, headers=buyer).json()["is_completed"] is True
    assert client.get(status_url, headers=headers(2)).status_code == 403
    with sessions() as db:
        row = db.query(models.PaymentWebhookLog).one()
        assert (row.external_transaction_id, row.status, row.payment_id) == ("801", "processed", order["order_id"])
        assert db.query(models.BankTransaction).one().amount == order["amount"] + 500
        assert db.get(models.Payment, order["order_id"]).amount == order["amount"]
        assert db.query(models.UserProfile).filter_by(user_id=1).one().vip_expires_at == NOW + timedelta(days=40)
        assert db.query(models.ReferralCommission).count() == db.query(models.Notification).count() == 1


def test_casso_batch_review_queue_and_manual_toggle(commerce, monkeypatch):
    from services import vip_email

    client, headers, sessions = commerce
    url = "/api/payments/webhook/bank-transfer"
    monkeypatch.delenv("BANK_WEBHOOK_SECRET", raising=False)
    monkeypatch.setattr(vip_email, "send_vip_activation_email", lambda *_: None)
    auth = {"secure-token": "test-bank-webhook-secret"}
    assert client.post(url, content="{", headers=auth).status_code == 401
    monkeypatch.setenv("BANK_WEBHOOK_SECRET", "test-bank-webhook-secret")
    assert client.post(url, content="{", headers=auth).status_code == 400

    with sessions() as db:
        payments.PaymentService.save_banking_config(db, {"enabled": True, "api_type": "webhook"})
        db.add(models.Payment(user_id=4, transaction_code="TOEIC123", amount=20_000, plan_id="vip_1m", status="PENDING"))
        db.commit()
    order = client.post("/api/payments/create-order", headers=headers(1), json={"plan_id": "vip_1m"}).json()["order"]
    payload = {"error": 0, "data": [
        {"id": 101, "tid": "CASSO101", "description": order["transaction_code"], "amount": order["amount"] - 1},
        {"id": 102, "description": "TOEIC1234", "amount": 20_000},
        {"id": 103, "description": "Casso vietqr", "order_code": "toeic123", "amount": "20000.00"},
        {"id": 104, "description": order["transaction_code"], "amount": -order["amount"]},
    ]}
    response = client.post(url, json=payload, headers=auth)
    assert response.status_code == 200 and response.json()["error"] == 0
    assert [item["status"] for item in response.json()["results"]] == ["needs_review", "needs_review", "success", "ignored"]
    staff = headers(3)
    queue = client.get("/api/admin/banking/transactions?status=needs_review", headers=staff).json()["transactions"]
    assert len(queue) == 2
    assert next(tx for tx in queue if tx["bank_transaction_id"] == "101")["payment_id"] == order["order_id"]
    assert all(tx["error_message"] for tx in queue)

    with sessions() as db:
        payments.PaymentService.save_banking_config(db, {"enabled": False})
    delivery = {"id": 105, "description": order["transaction_code"], "amount": order["amount"]}
    assert client.post(url, json=delivery, headers=auth).json()["result"]["status"] == "needs_review"
    assert client.post(f"/api/admin/payments/{order['order_id']}/approve", headers=staff).status_code == 200
    with sessions() as db:
        assert db.query(models.PaymentWebhookLog).filter_by(status="invalid_payload").count() == 1
        assert db.query(models.PaymentWebhookLog).filter_by(external_transaction_id="105").one().status == "processed"
        assert db.query(models.BankTransaction).filter_by(bank_transaction_id="105").one().status == "PROCESSED"
        assert db.get(models.Payment, order["order_id"]).gateway_reference == "105"
        assert db.query(models.BankTransaction).filter_by(bank_transaction_id="101").one().status == "NEEDS_REVIEW"
    assert client.post(url, json=delivery, headers=auth).json()["result"]["status"] == "already_processed"


def test_manual_approval_requires_receipt_selection_when_two_transfers_match(commerce, monkeypatch):
    from services import vip_email

    client, headers, sessions = commerce
    monkeypatch.setenv("BANK_WEBHOOK_SECRET", "test-bank-webhook-secret")
    monkeypatch.setattr(vip_email, "send_vip_activation_email", lambda *_: None)
    order = client.post("/api/payments/create-order", headers=headers(1), json={"plan_id": "vip_1m"}).json()["order"]
    for reference in ("MANUAL-A", "MANUAL-B"):
        delivery = {"id": reference, "description": order["transaction_code"], "amount": order["amount"]}
        response = client.post("/api/payments/webhook/bank-transfer", json=delivery,
                               headers={"secure-token": "test-bank-webhook-secret"})
        assert response.json()["result"]["status"] == "needs_review"
    staff = headers(3)
    queue = client.get("/api/admin/banking/transactions?status=needs_review", headers=staff).json()["transactions"]
    assert len(queue) == 2 and all(tx["can_approve"] for tx in queue)
    approval = f"/api/admin/payments/{order['order_id']}/approve"
    assert client.post(approval, headers=staff).status_code == 409
    picked = next(tx for tx in queue if tx["bank_transaction_id"] == "MANUAL-A")
    assert client.post(approval, headers=staff, params={"bank_transaction_id": picked["id"]}).status_code == 200
    with sessions() as db:
        assert db.get(models.Payment, order["order_id"]).gateway_reference == "MANUAL-A"
        assert db.get(models.BankTransaction, picked["id"]).status == "PROCESSED"
        assert db.query(models.BankTransaction).filter_by(bank_transaction_id="MANUAL-B").one().status == "NEEDS_REVIEW"


def test_vietqr_matches_receipt_and_lifetime_is_permanent(commerce):
    client, headers, sessions = commerce
    order = client.post("/api/payments/create-order", headers=headers(4), json={"plan_id": "vip_lifetime"}).json()["order"]
    assert order["amount"] == 1999000
    with sessions() as db:
        db.add_all(models.Payment(
            user_id=4, transaction_code=f"TOEIC 4 EXTRA{i}", status="PENDING", amount=1999000,
        ) for i in range(501))
        db.commit()
    assert send_webhook(client, "OUT", order, direction="out").json()["status"] == "ignored"
    assert send_webhook(client, "PARTIAL", order, memo="TOEIC 4").json()["result"]["status"] == "ignored"
    assert send_webhook(client, "WRONG-AMOUNT", order, amount=order["amount"] - 1).json()["result"]["status"] == "ignored"
    assert send_webhook(client, "BANK1", order).json()["result"]["status"] == "success"
    assert send_webhook(client, "BANK1", order).json()["result"]["status"] == "already_processed"
    assert client.post(f"/api/admin/payments/{order['order_id']}/approve", headers=headers(3)).status_code == 409
    assert client.post("/api/rewards/redeem-vip", headers=headers(4), json={"package_id": "vip_1d"}).status_code == 409
    with sessions() as db:
        profile = db.query(models.UserProfile).filter_by(user_id=4).one()
        assert profile.vip_is_lifetime and profile.vip_expires_at is None
        assert db.query(models.ReferralCommission).count() == db.query(models.CoinTransaction).count() == 0
        receipt = db.query(models.BankTransaction).filter_by(bank_transaction_id="BANK1").one()
        assert receipt.status == "PROCESSED" and receipt.processed_at is not None


def test_annual_plan_is_independent_and_coin_exchange_serializes(commerce):
    client, headers, sessions = commerce
    plans = client.get("/api/payments/plans").json()["plans"]
    assert [plan["id"] for plan in plans] == ["vip_1m", "vip_6m", "vip_12m", "vip_lifetime"]
    assert [plan["discount_percent"] for plan in plans] == [33, 44, 0, 0]
    annual = client.post("/api/payments/create-order", headers=headers(1), json={"plan_id": "vip_year"}).json()["order"]
    assert annual["plan_id"] == "vip_12m" and annual["amount"] == 799000
    assert client.post(f"/api/admin/payments/{annual['order_id']}/approve", headers=headers(3)).status_code == 200
    assert client.post("/api/payments/create-order", headers=headers(1), json={"plan_id": "unknown"}).status_code == 400

    with ThreadPoolExecutor(max_workers=3) as pool:
        statuses = list(pool.map(lambda _: client.post("/api/rewards/redeem-vip", headers=headers(1),
                                                       json={"package_id": "vip_1d"}).status_code, range(3)))
    assert sorted(statuses) == [200, 400, 400]
    with sessions() as db:
        profile = db.query(models.UserProfile).filter_by(user_id=1).one()
        assert profile.vip_expires_at == NOW + timedelta(days=376)
        assert profile.coins == 50 and not profile.vip_is_lifetime
        assert db.query(models.CoinTransaction).one().amount == -100


def test_coupon_global_limit_and_settlement_rollback(commerce, monkeypatch):
    client, headers, sessions = commerce
    with sessions() as db:
        db.query(models.DiscountCode).filter_by(code="SAVE").one().total_usage_limit = 1
        db.commit()
    url = "/api/payments/create-order"
    request = {"plan_id": "vip_1m", "coupon_code": "SAVE"}
    first = client.post(url, json=request, headers=headers(1)).json()["order"]
    second = client.post(url, json=request, headers=headers(4)).json()["order"]

    def fail_grant(*args, **kwargs):
        raise RuntimeError("simulated failure while granting VIP")

    with monkeypatch.context() as patched:
        patched.setattr(payments.PaymentService, "activate_vip_for_user", fail_grant)
        with pytest.raises(RuntimeError, match="simulated failure"):
            client.post(f"/api/admin/payments/{first['order_id']}/approve", headers=headers(3))
    with sessions() as db:
        assert db.get(models.Payment, first["order_id"]).status == "PENDING"
        assert db.query(models.DiscountCode).filter_by(code="SAVE").one().used_count == 0
        assert db.query(models.ReferralCommission).count() == 0

    with ThreadPoolExecutor(max_workers=2) as pool:
        statuses = pool.map(lambda order: client.post(f"/api/admin/payments/{order['order_id']}/approve",
                                                       headers=headers(3)).status_code, (first, second))
        assert sorted(statuses) == [200, 409]


def test_payouts_allocate_partial_commissions_and_keep_balance_consistent(commerce):
    client, headers, sessions = commerce
    with sessions() as db:
        for i, amount in enumerate((1500000, 1000000)):
            payment = models.Payment(user_id=1, transaction_code=f"PAID-{i}", amount=amount, status="approved")
            db.add(payment)
            db.flush()
            db.add(models.ReferralCommission(
                referrer_id=2, referred_user_id=1, payment_id=payment.id, status="approved",
                order_amount=amount, commission_amount=amount * 0.10, created_at=NOW + timedelta(seconds=i),
            ))
        db.commit()

    request = {"amount": 100000, "bank_name": "Test Bank", "account_number": "123456", "account_name": "Test User"}
    first = client.post("/api/referrals/payout-request", headers=headers(2), json=request).json()["payout_id"]
    second = client.post("/api/referrals/payout-request", headers=headers(2), json=request).json()["payout_id"]
    assert client.post("/api/referrals/payout-request", headers=headers(2), json=request).status_code == 400
    for payout_id in (first, second):
        url = f"/api/admin/affiliates/payouts/{payout_id}"
        assert client.patch(url, headers=headers(3), json={"status": "paid"}).status_code == 200
        assert client.patch(url, headers=headers(3), json={"status": "completed"}).status_code == 200
    with sessions() as db:
        rows = db.query(models.ReferralCommission).order_by(models.ReferralCommission.id).all()
        assert [(row.status, row.paid_amount) for row in rows] == [("paid", 150000), ("approved", 50000)]
        last_commission_id = rows[-1].id
    assert client.patch(f"/api/admin/affiliates/commissions/{last_commission_id}", headers=headers(3),
                        json={"status": "refunded"}).status_code == 409
    assert client.get("/api/referrals/my-info", headers=headers(2)).json()["stats"]["available_balance"] == 50000
