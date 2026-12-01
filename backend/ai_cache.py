# -*- coding: utf-8 -*-
import hashlib
import json
import re
from datetime import timedelta
from typing import Any, Dict, Optional
from sqlalchemy.orm import Session
import models
from timezone_utils import utc_now


def make_cache_key(namespace: str, raw_key: str) -> str:
    digest = hashlib.sha256(f"{namespace}:{raw_key}".encode("utf-8")).hexdigest()[:48]
    prefix = re.sub(r"[^a-zA-Z0-9_-]", "", namespace)[:24] or "ai"
    return f"{prefix}:{digest}"


def get_cached_ai_json(
    db: Session,
    namespace: str,
    raw_key: str,
    max_age_hours: Optional[int] = None,
) -> Optional[Dict[str, Any]]:
    full_key = make_cache_key(namespace, raw_key)
    row = db.query(models.AICacheEntry).filter(models.AICacheEntry.cache_key == full_key).first()
    if not row:
        return None
    if max_age_hours is not None and row.updated_at:
        try:
            if (utc_now() - row.updated_at) > timedelta(hours=max_age_hours):
                return None
        except TypeError:
            pass
    try:
        parsed = json.loads(row.payload_json)
        if isinstance(parsed, dict):
            return {
                **parsed,
                "_cache_meta": {
                    "cached": True,
                    "provider": row.provider or "",
                    "model": row.model or "",
                },
            }
    except (ValueError, TypeError):
        return None
    return None


def set_cached_ai_json(
    db: Session,
    namespace: str,
    raw_key: str,
    data: Dict[str, Any],
    provider: str = "",
    model: str = "",
) -> None:
    full_key = make_cache_key(namespace, raw_key)
    clean_data = {k: v for k, v in data.items() if k != "_cache_meta"}
    payload_str = json.dumps(clean_data, ensure_ascii=False)
    row = db.query(models.AICacheEntry).filter(models.AICacheEntry.cache_key == full_key).first()
    if row:
        row.payload_json = payload_str
        row.provider = provider[:50] if provider else row.provider
        row.model = model[:100] if model else row.model
        row.updated_at = utc_now()
    else:
        row = models.AICacheEntry(
            cache_key=full_key,
            namespace=namespace[:64],
            payload_json=payload_str,
            provider=(provider or "")[:50],
            model=(model or "")[:100],
            created_at=utc_now(),
            updated_at=utc_now(),
        )
        db.add(row)
    try:
        db.commit()
    except Exception:
        db.rollback()


def parse_ai_json_response(raw_text: str) -> Optional[Dict[str, Any]]:
    if not raw_text or not isinstance(raw_text, str):
        return None
    cleaned = re.sub(r"<think>[\s\S]*?</think>", "", raw_text, flags=re.IGNORECASE).strip()
    fence = re.search(r"```(?:json)?\s*([\s\S]*?)```", cleaned, flags=re.IGNORECASE)
    if fence:
        cleaned = fence.group(1).strip()
    try:
        obj = json.loads(cleaned)
        if isinstance(obj, dict):
            return obj
    except (ValueError, TypeError):
        pass
    brace = re.search(r"\{[\s\S]*\}", cleaned)
    if brace:
        try:
            obj = json.loads(brace.group(0))
            if isinstance(obj, dict):
                return obj
        except (ValueError, TypeError):
            pass
    return None
