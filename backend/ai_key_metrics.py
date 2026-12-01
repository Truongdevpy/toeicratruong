"""Counts completed key attempts without storing credentials."""

import hashlib
import logging

from sqlalchemy import Column, Integer, String, select, update
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from database import Base, SessionLocal

logger = logging.getLogger(__name__)


class AIKeyMetric(Base):
    __tablename__ = "ai_key_metrics"

    provider = Column(String(30), primary_key=True)
    fingerprint = Column(String(64), primary_key=True)
    success_count = Column(Integer, nullable=False, default=0)
    error_count = Column(Integer, nullable=False, default=0)
    last_error = Column(String(120))


def key_fingerprint(key: str) -> str:
    return hashlib.sha256(key.encode("utf-8")).hexdigest()


def record_key_attempt(provider: str, key: str, error: str | None) -> None:
    fingerprint = key_fingerprint(key)
    changes = {"success_count": AIKeyMetric.success_count + 1}
    if error:
        changes = {"error_count": AIKeyMetric.error_count + 1, "last_error": error}
    statement = update(AIKeyMetric).where(
        AIKeyMetric.provider == provider,
        AIKeyMetric.fingerprint == fingerprint,
    ).values(**changes)
    try:
        with SessionLocal() as db:
            if not db.execute(statement).rowcount:
                db.add(AIKeyMetric(
                    provider=provider, fingerprint=fingerprint,
                    success_count=int(error is None), error_count=int(error is not None),
                    last_error=error,
                ))
            try:
                db.commit()
            except IntegrityError:
                # Another request inserted the first counter for this key.
                db.rollback()
                db.execute(statement)
                db.commit()
    except SQLAlchemyError as exc:
        logger.warning("AI key metrics could not be saved (%s)", type(exc).__name__)


def read_key_metrics(provider: str, keys: list[str]) -> dict:
    if not keys:
        return {}
    fingerprints = [key_fingerprint(key) for key in keys]
    try:
        with SessionLocal() as db:
            rows = db.scalars(select(AIKeyMetric).where(
                AIKeyMetric.provider == provider, AIKeyMetric.fingerprint.in_(fingerprints),
            )).all()
            return {row.fingerprint: (row.success_count, row.error_count, row.last_error) for row in rows}
    except SQLAlchemyError as exc:
        logger.warning("AI key metrics could not be read (%s)", type(exc).__name__)
        return {}
