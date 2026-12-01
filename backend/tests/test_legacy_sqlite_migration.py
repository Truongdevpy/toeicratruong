import pytest
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import Session

import main
from models import LeaderboardProfile, Payment, UserProfile


LEGACY_MISSING_COLUMNS = {
    UserProfile: {
        "coins", "country_code", "country_name", "education_status", "exam_timeline",
        "foreign_school_name", "referral_code", "referred_by_code", "school_id", "school_name",
        "show_school_on_leaderboard", "vip_expires_at", "vip_is_lifetime", "weak_skills",
    },
    LeaderboardProfile: {"grammar_exp", "is_anonymous", "vocab_exp"},
    Payment: {"coupon_code", "discount_amount", "original_amount"},
}


def test_restored_legacy_sqlite_gets_current_columns_without_losing_rows(monkeypatch):
    with create_engine("sqlite:///:memory:").begin() as conn:
        engine = conn.engine
        main.Base.metadata.create_all(conn)
        for model, omitted in LEGACY_MISSING_COLUMNS.items():
            table = model.__table__
            fields = ", ".join(column.name for column in table.columns if column.name not in omitted)
            conn.execute(text(f"CREATE TABLE legacy AS SELECT {fields} FROM {table.name}"))
            conn.execute(text(f"DROP TABLE {table.name}"))
            conn.execute(text(f"ALTER TABLE legacy RENAME TO {table.name}"))

        conn.execute(text("INSERT INTO user_profiles (id, user_id, current_score) VALUES (1, 8, 520)"))
        conn.execute(text("INSERT INTO leaderboard_profiles (id, user_id, exp_points) VALUES (2, 8, 420)"))
        conn.execute(text("INSERT INTO payments (id, user_id, amount, status) VALUES (3, 8, 149000, 'COMPLETED')"))

    monkeypatch.setattr(main, "engine", engine)
    with pytest.raises(RuntimeError, match=r"Database migrations incomplete:.*payments\.coupon_code"):
        main.verify_database_schema()

    main.run_db_migrations()
    main.run_db_migrations()
    main.verify_database_schema()
    with Session(engine) as db:
        profile = db.get(UserProfile, 1)
        assert (profile.current_score, profile.coins, profile.education_status, profile.school_id) == (520, 100, "vn", None)
        leaderboard = db.get(LeaderboardProfile, 2)
        assert (leaderboard.exp_points, leaderboard.vocab_exp, leaderboard.grammar_exp) == (420, 0, 0)
        payment = db.get(Payment, 3)
        assert (payment.amount, payment.status, payment.discount_amount, payment.coupon_code) == (149000, "COMPLETED", 0, None)

    inspector = inspect(engine)
    assert any(index["unique"] and index["column_names"] == ["referral_code"] for index in inspector.get_indexes("user_profiles"))
    with engine.connect() as conn:
        foreign_keys = conn.execute(text("PRAGMA foreign_key_list(user_profiles)")).mappings()
        assert any(key["from"] == "school_id" and key["on_delete"] == "SET NULL" for key in foreign_keys)
