import hashlib
import re
import threading
import os
from datetime import datetime, timezone, timedelta

_test_view_lock = threading.Lock()
from public_study_id import public_study_id, resolve_public_id
from public_study_media import public_media_payload, public_media_url
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
import json
import logging

logger = logging.getLogger(__name__)
from pathlib import Path
from database import get_db
from timezone_utils import utc_now
import models
from typing import Optional
from auth import get_current_user, get_current_user_optional, GUEST_USER_ID, is_user_vip_active
from rate_limit import require_ai_quota


def _is_free_basic_test(test_id: str, test_name: str = "") -> bool:
    clean_id = (test_id or "").removesuffix(".json").lower().strip()
    name_l = (test_name or "").lower().strip()
    if clean_id in ("test-1", "test_01", "test-01", "ets-2024-test-01"):
        return True
    if "sample" in clean_id or "sample" in name_l:
        return True
    if re.search(r"(?:^|[_\s\-])test[\s_\-]?0?1(?:[_\s\-]|$|\b)", clean_id):
        return True
    if re.search(r"(?:^|[_\s\-])test[\s_\-]?0?1(?:[_\s\-]|$|\b)", name_l):
        return True
    return False
from personalization_engine import calculate_toeic_score
from learning_activity import lock_learner, record_study_progress, submission_key
from media_resolver import resolve_media_url

logger = logging.getLogger(__name__)

router = APIRouter(tags=["tests"])

def clean_question_and_options(part: int, q_text: str, options: dict, q_num: int = None):
    cleaned_q = (q_text or "").strip()
    
    # Remove any source tags like 'Part 1 Đậu TOEIC #1' or 'dau toeic'
    cleaned_q = re.sub(r"(?:Part\s*\d+\s*)?(?:Đậu|dau)\s*TOEIC(?:\s*#\d+)?", "", cleaned_q, flags=re.IGNORECASE).strip()
    cleaned_q = re.sub(r"^\[(?:Q|Part|Test)?[0-9a-zA-Z_\-]+\]\s*", "", cleaned_q).strip()

    if part == 1:
        cleaned_q = "Nghe 4 phương án và chọn câu miêu tả đúng nhất cho bức tranh."
    elif part == 2:
        if not cleaned_q or re.match(r"^[A-D.\s]+$", cleaned_q) or cleaned_q.startswith("Câu"):
            cleaned_q = "Nghe câu hỏi và chọn câu phản hồi phù hợp nhất trong 3 đáp án."
    elif part == 5:
        m = re.search(r"\s+[A-D][\.\)]\s+.*$", cleaned_q)
        if m:
            cleaned_q = cleaned_q[:m.start()].strip()
        if not cleaned_q or re.match(r"^[A-D.\s]+$", cleaned_q):
            cleaned_q = "Chọn từ thích hợp nhất để hoàn thành câu."
    elif part == 6:
        if re.search(r"(\u00c3|\u00c4|\u00e1\u00bb|Ch\u00e1\u00bb)", cleaned_q):
            cleaned_q = f"Chọn từ/câu thích hợp điền vào vị trí ({q_num}):" if q_num else "Chọn từ/câu thích hợp điền vào chỗ trống:"
        if re.match(r"^\(?[A-D][\.\)\:\-]", cleaned_q) or not cleaned_q or re.match(r"^[A-D.\s]+$", cleaned_q) or re.match(r"^questions?\s+\d+", cleaned_q, re.I):
            cleaned_q = f"Chọn từ hoặc câu thích hợp nhất để điền vào vị trí ({q_num or ''}):".replace("()", "").strip()
        else:
            m = re.search(r"\s+[A-D][\.\)]\s+.*$", cleaned_q)
            if m:
                cleaned_q = cleaned_q[:m.start()].strip()
    elif part == 7:
        m = re.search(r"\s+[A-D][\.\)]\s+.*$", cleaned_q)
        if m:
            cleaned_q = cleaned_q[:m.start()].strip()

    cleaned_opts = {}
    for letter, opt_val in options.items():
        if part == 2 and letter == "D":
            continue
        if not opt_val:
            cleaned_opts[letter] = ""
            continue
        val = str(opt_val).strip()
        val = re.sub(rf"^(?:\({letter}\)|{letter}[\.\)\:\-])\s*", "", val, flags=re.I).strip()
        cleaned_opts[letter] = val

    return cleaned_q, cleaned_opts

BASE_DIR = Path(__file__).resolve().parent.parent.parent
DATA_DIR = BASE_DIR / "data" / "data"
WEB_READY_DIR = DATA_DIR / "web_ready"
CATALOG_PATH = WEB_READY_DIR / "tests_catalog.json"
MOCK_DIR = WEB_READY_DIR / "mock_tests"

CATALOG_CACHE_FILE = WEB_READY_DIR / ".catalog_verified_cache.json"
CATALOG_CACHE_VERSION = 4

_catalog_lock = threading.RLock()
_catalog_cache = None
_catalog_cache_signature = None
_catalog_excluded_aliases = set()
_test_file_cache = {}


def _load_disk_cache():
    global _test_file_cache
    if _test_file_cache:
        return
    if CATALOG_CACHE_FILE.exists():
        try:
            data = json.loads(CATALOG_CACHE_FILE.read_text(encoding="utf-8"))
            if data.get("version") != CATALOG_CACHE_VERSION:
                return
            for item in data["files"]:
                _test_file_cache[(item["name"], item["mtime_ns"], item["size"], item["row_hash"])] = (
                    item.get("cached_entry"),
                    set(item.get("cached_aliases") or [])
                )
        except Exception as exc:
            logger.warning("Tests metadata cache failed (line 112): %s", exc)


def _save_disk_cache():
    try:
        data = []
        for (fname, mtime_ns, sz, row_hash), (entry, aliases) in _test_file_cache.items():
            data.append({
                "name": fname,
                "mtime_ns": mtime_ns,
                "size": sz,
                "row_hash": row_hash,
                "cached_entry": entry,
                "cached_aliases": list(aliases) if aliases else []
            })
        tmp_cache_file = CATALOG_CACHE_FILE.with_suffix(".json.tmp")
        try:
            tmp_cache_file.write_text(json.dumps({"version": CATALOG_CACHE_VERSION, "files": data}), encoding="utf-8")
            tmp_cache_file.replace(CATALOG_CACHE_FILE)
        finally:
            tmp_cache_file.unlink(missing_ok=True)
    except Exception as exc:
        logger.warning("Tests metadata cache failed (line 132): %s", exc)


def _is_practice_only_mock_source(entry):
    if not isinstance(entry, dict):
        return False
    provenance = " ".join(str(entry.get(key) or "") for key in ("site", "source_site", "source", "source_url"))
    return bool(re.search(r"\btooich\b", provenance, re.I))


def _mock_catalog_aliases(entry):
    aliases = {re.sub(r'[^a-zA-Z0-9_\-]', '', str(entry.get(key) or "").removesuffix(".json")).casefold()
            for key in ("id", "test_id", "slug", "file_name")} - {""}
    if isinstance(entry.get("aliases"), list):
        aliases.update({re.sub(r'[^a-zA-Z0-9_\-]', '', str(a).removesuffix(".json")).casefold()
                        for a in entry.get("aliases") if a} - {""})
    return aliases

def invalidate_test_cache(test_id: Optional[str] = None) -> None:
    global _catalog_cache, _catalog_cache_signature
    with _catalog_lock:
        _catalog_cache = None
        _catalog_cache_signature = None
        if test_id:
            clean = str(test_id).removesuffix(".json").lower()
            stale_keys = [k for k in _test_file_cache if k[0].removesuffix(".json").lower() == clean]
            for k in stale_keys:
                _test_file_cache.pop(k, None)
        else:
            _test_file_cache.clear()


def get_catalog(force_reload: bool = False, *, use_disk_cache: bool = True):
    global _catalog_cache, _catalog_cache_signature, _catalog_excluded_aliases, _test_file_cache
    with _catalog_lock:
        return _get_catalog_locked(force_reload, use_disk_cache=use_disk_cache)


def _q_part(question, default: int = 1) -> int:
    raw_part = question.get("part")
    if raw_part is None or isinstance(raw_part, bool):
        return default
    try:
        return int(raw_part)
    except (ValueError, TypeError, OverflowError):
        return default


def _get_catalog_locked(force_reload: bool = False, *, use_disk_cache: bool = True):
    global _catalog_cache, _catalog_cache_signature, _catalog_excluded_aliases, _test_file_cache
    try:
        catalog_stat = CATALOG_PATH.stat()
        signature = (str(CATALOG_PATH.resolve()), catalog_stat.st_mtime_ns, catalog_stat.st_size)
    except OSError:
        signature = None
    if _catalog_cache is None or force_reload or signature != _catalog_cache_signature:
        _catalog_excluded_aliases = set()
        # Exam JSON timestamps do not reflect a replacement of the mounted audio library.
        env = os.getenv("ENVIRONMENT", "development").strip().lower()
        persist_cache = use_disk_cache and env not in {"production", "prod", "staging"}
        if persist_cache:
            _load_disk_cache()
        previous_files = _test_file_cache if use_disk_cache else {}
        _test_file_cache = {}
        if CATALOG_PATH.exists():
            try:
                raw_c = json.loads(CATALOG_PATH.read_text(encoding="utf-8-sig"))
                valid_c = []
                for t in raw_c:
                    if _is_practice_only_mock_source(t):
                        _catalog_excluded_aliases.update(_mock_catalog_aliases(t))
                        continue
                    catalog_entry = dict(t)
                    resolved_file_name = catalog_entry.get("file_name") or f"{catalog_entry.get('id')}.json"
                    catalog_entry["file_name"] = resolved_file_name
                    tf = MOCK_DIR / resolved_file_name
                    try:
                        st = tf.stat()
                    except OSError:
                        continue
                    row_hash = hashlib.sha256(json.dumps(catalog_entry, sort_keys=True).encode("ascii")).hexdigest()
                    cache_key = (resolved_file_name, st.st_mtime_ns, st.st_size, row_hash)
                    if cache_key in previous_files:
                        cached_entry, cached_aliases = previous_files[cache_key]
                        _test_file_cache[cache_key] = cached_entry, cached_aliases
                        _catalog_excluded_aliases.update(cached_aliases)
                        if cached_entry:
                            valid_c.append(dict(cached_entry))
                        continue

                    try:
                        d = json.loads(tf.read_text(encoding="utf-8"))
                        if _is_practice_only_mock_source(d) or _is_practice_only_mock_source(d.get("meta")):
                            aliases = _mock_catalog_aliases(t)
                            _catalog_excluded_aliases.update(aliases)
                            _test_file_cache[cache_key] = (None, aliases)
                            continue
                        questions = d.get("questions", [])
                        question_parts = [_q_part(q, default=0) for q in questions]
                        overall_audio = _test_overall_audio(d)
                        passage_audio = {
                            item["id"]: item.get("local_audio") or item.get("audio_url") or item.get("audio")
                            for item in _test_passages(d)
                        }
                        if any(
                            not _listening_clip(q, overall_audio, passage_audio.get(q.get("passage_id")))
                            for q, part in zip(questions, question_parts) if 1 <= part <= 4
                        ):
                            _test_file_cache[cache_key] = (None, set())
                            continue
                        # Derive LR classification from the file being served, not
                        # catalog defaults that label reading-only files as full LR.
                        actual_parts = sorted({part for part in question_parts if 1 <= part <= 7})
                        if actual_parts and t.get("test_type") not in ("sw_speaking", "sw_writing"):
                            catalog_entry = dict(catalog_entry, parts=actual_parts, total_questions=len(questions))
                            if all(p <= 4 for p in actual_parts):
                                catalog_entry["test_type"] = "listening_practice"
                            elif all(p >= 5 for p in actual_parts):
                                catalog_entry["test_type"] = "reading_practice"
                        _test_file_cache[cache_key] = (dict(catalog_entry), set())
                        valid_c.append(catalog_entry)
                    except Exception:
                        _test_file_cache[cache_key] = (None, set())
                        continue
                new_catalog = []
                for entry in valid_c:
                    if _mock_catalog_aliases(entry) & _catalog_excluded_aliases:
                        _catalog_excluded_aliases.update(_mock_catalog_aliases(entry))
                    else:
                        new_catalog.append(entry)
                _catalog_cache = new_catalog
                if persist_cache:
                    _save_disk_cache()
            except Exception as e:
                logger.warning("Error loading tests_catalog: %s", type(e).__name__)
                _catalog_cache = []
        else:
            _catalog_cache = []
        _catalog_cache_signature = signature
    return _catalog_cache



def natural_sort_key(s):
    return [int(text) if (text.isascii() and text.isdigit()) else text.lower() for text in re.split(r'(\d+)', s or '')]

def compute_difficulty(t_name: str, t_type: str, t_id: str) -> str:
    name_lower = (t_name or "").lower()
    if "hard" in name_lower or "2024" in name_lower or "vol 2" in name_lower:
        return "Hard"
    if "old" in name_lower or t_type in ("sw_speaking", "sw_writing") or "sample" in name_lower:
        return "Easy"
    seed_key = (t_id or t_name or "").encode("utf-8", errors="ignore")
    h = int(hashlib.md5(seed_key).hexdigest(), 16) % 3
    if h == 0:
        return "Easy"
    elif h == 1:
        return "Medium"
    else:
        return "Hard"


def is_full_tape_audio(url: str, overall: str = None) -> bool:
    if not url:
        return False
    from pathlib import Path
    u_base = Path(url).name.lower()
    if overall:
        if url == overall:
            return True
        o_base = Path(overall).name.lower()
        if u_base and o_base and u_base == o_base:
            return True
    # If the filename is a known full continuous tape pattern without question/passage slicing
    if (
        re.match(r"^t\d+_audio", u_base)
        or re.match(r"^test\d+\.mp3", u_base)
        or "economy_toeic" in u_base
        or "sample_toeic" in u_base
        or "new_real_toeic" in u_base
        or "eco_toeic" in u_base
    ):
        if not any(k in u_base for k in ["part_", "q0", "passage_"]):
            return True
    return False

def _test_passages(data: dict):
    passages = data.get("passages")
    if isinstance(passages, list):
        yield from (item for item in passages if isinstance(item, dict) and "id" in item)


def _test_overall_audio(data: dict) -> str | None:
    raw = data.get("overall_audio") or (data.get("meta") or {}).get("overall_audio")
    return resolve_media_url(raw) if raw else None


def _listening_clip(question: dict, overall_audio: str | None, passage_audio=None) -> str | None:
    raw = question.get("local_audio") or question.get("audio_url") or question.get("audio") or passage_audio
    audio = resolve_media_url(raw) if raw else None
    return audio if audio and not is_full_tape_audio(audio, overall_audio) else None


def get_topic_title(collection_id: str, name: str) -> str:
    col = (collection_id or "").lower()
    nm = (name or "").lower()
    if "2024" in nm or "2024" in col:
        return "ETS TOEIC 2024"
    if "vol 2" in nm:
        return "Crack TOEIC Series"
    if "speaking" in col or "speaking" in nm:
        return "TOEIC Speaking"
    if "writing" in col or "writing" in nm:
        return "TOEIC Writing"
    if "collection_2" in col:
        return "L&R Đề thi tổng hợp 2"
    if "collection_1" in col:
        return "L&R Đề thi tổng hợp 1"
    if "collection_3" in col:
        return "L&R Đề thi tổng hợp 3"
    if "ets" in col or "dautoeic" in col:
        return "ETS Authentic Practice"
    return "ETS Format Practice"

@router.get("")
def list_tests(
    site: str = Query(None),
    test_type: str = Query(None),
    collection_id: str = Query(None),
    difficulty: str = Query(None),
    part: int = Query(None),
    search: str = Query(None),
    sort: str = Query("name_asc"),
    limit: int = Query(20, ge=1, le=1000),
    page: int = Query(1, ge=1),
    db: Session = Depends(get_db)
):
    catalog = get_catalog()
    filtered = catalog

    if site and site != "all":
        filtered = [t for t in filtered if t.get("site") == site]

    if test_type and test_type != "all":
        filtered = [t for t in filtered if t.get("test_type") == test_type]

    if collection_id and collection_id != "all":
        filtered = [t for t in filtered if t.get("collection_id") == collection_id
                    or public_study_id(str(t.get("collection_id") or "")) == collection_id]

    if difficulty and difficulty != "all":
        filtered = [
            t for t in filtered
            if (compute_difficulty(t.get("name") or "", t.get("test_type") or "lr_full", t["id"]) or "").lower() == difficulty.lower()
        ]

    if part:
        if part in range(1, 5):
            filtered = [t for t in filtered if t.get("test_type", "lr_full") in ("lr_full", "listening_practice")]
        elif part in range(5, 8):
            filtered = [t for t in filtered if t.get("test_type", "lr_full") in ("lr_full", "reading_practice")]
        elif part == 11:
            filtered = [t for t in filtered if t.get("test_type") == "sw_speaking"]
        elif part == 8:
            filtered = [t for t in filtered if t.get("test_type") == "sw_writing"]

    if search:
        kw = search.lower().strip()
        def matches(t):
            t_name = (t.get("name") or "").lower()
            slug = (t.get("slug") or "").lower()
            t_id = (t.get("id") or "").lower()
            topic = (get_topic_title(t.get("collection_id"), t.get("name") or "") or "").lower()
            diff = (compute_difficulty(t.get("name") or "", t.get("test_type") or "lr_full", t["id"]) or "").lower()
            return kw in t_name or kw in slug or kw in t_id or kw in topic or kw in diff
        filtered = [t for t in filtered if matches(t)]

    # Apply natural A-Z sorting
    if sort == "name_desc":
        filtered = sorted(filtered, key=lambda t: natural_sort_key(t.get("name", "")), reverse=True)
    elif sort == "newest":
        filtered = sorted(filtered, key=lambda t: t.get("year", 2026), reverse=True)
    elif sort == "oldest":
        filtered = sorted(filtered, key=lambda t: t.get("year", 2020))
    else:
        # Default: natural A-Z sort
        filtered = sorted(filtered, key=lambda t: natural_sort_key(t.get("name", "")))

    start = (page - 1) * limit
    paged = filtered[start:start + limit]

    # Calculate real attempts from platform.db test_attempts
    paged_ids = set()
    for t in paged:
        if t.get("id"):
            paged_ids.add(str(t["id"]))
        if t.get("test_id"):
            paged_ids.add(str(t["test_id"]))

    attempt_counts = {}
    view_counts = {}
    if paged_ids:
        try:
            from sqlalchemy import func, or_
            rows = db.query(models.TestAttempt.test_id, func.count(models.TestAttempt.id)).filter(
                models.TestAttempt.test_id.in_(list(paged_ids)),
                or_(
                    models.TestAttempt.mode.in_(["full", "listening", "reading"]),
                    models.TestAttempt.test_type.in_(["sw_speaking", "sw_writing"]),
                    models.TestAttempt.total_questions >= 100
                )
            ).group_by(models.TestAttempt.test_id).all()
            attempt_counts = {str(r[0]): int(r[1]) for r in rows}
        except Exception:
            attempt_counts = {}

        try:
            from sqlalchemy import func
            v_rows = db.query(models.TestView.test_id, func.count(models.TestView.id)).filter(
                models.TestView.test_id.in_(list(paged_ids))
            ).group_by(models.TestView.test_id).all()
            view_counts = {str(r[0]): int(r[1]) for r in v_rows}
        except Exception:
            view_counts = {}

    result = []
    for idx, t in enumerate(paged):
        t_name = t.get("name") or "TOEIC Test"
        t_type = t.get("test_type") or "lr_full"
        raw_year = t.get("year")
        if raw_year and str(raw_year).isascii() and str(raw_year).isdigit():
            year = int(raw_year)
        else:
            m = re.search(r"(20\d\d)", (t_name or "") + " " + (t.get("slug") or ""))
            if m:
                year = int(m.group(1))
            elif "old" in (t.get("slug") or "").lower():
                year = 2020
            else:
                year = 2026

        sections = ["Listening (100 câu)", "Reading (100 câu)"]
        parts = [1, 2, 3, 4, 5, 6, 7]
        if t_type == "sw_speaking":
            sections = ["Speaking (11 câu)"]
            parts = [11]
        elif t_type == "sw_writing":
            sections = ["Writing (8 câu)"]
            parts = [8]
        elif t.get("parts"):
            parts = t["parts"]
            sections = []
            if any(p <= 4 for p in parts):
                sections.append("Listening")
            if any(p >= 5 for p in parts):
                sections.append("Reading")

        has_audio = bool(
            t.get("has_listening_audio")
            or t.get("overall_audio")
            or t_type in ("sw_speaking", "listening_practice")
        )
        has_image = bool(t_type in ("lr_full", "reading_practice", "sw_speaking") or any(p in parts for p in (1, 3, 4, 7)))
        is_old_format = bool(
            t.get("is_old_format")
            or "old" in str(t.get("slug") or "").lower()
            or "old" in (t_name or "").lower()
            or year < 2019
        )
        if t_type == "reading_practice":
            format_badge = "Chuyên Luyện Đọc"
        elif t_type == "listening_practice":
            format_badge = "Chuyên Luyện Nghe"
        elif t_type.startswith("sw_"):
            format_badge = "Speaking & Writing"
        elif is_old_format:
            format_badge = "Form cũ"
        else:
            format_badge = "ETS Chuẩn 2026"

        real_attempts = attempt_counts.get(str(t.get("id")), attempt_counts.get(str(t.get("test_id")), 0))
        real_views = max(view_counts.get(str(t.get("id")), view_counts.get(str(t.get("test_id")), 0)), real_attempts)

        result.append({
            "id": public_study_id(str(t["id"])),
            "test_id": public_study_id(str(t.get("test_id", t["id"]))),
            "title": t_name,
            "site": "toeicratruong",
            "test_type": t_type,
            "collection_id": public_study_id(str(t["collection_id"])) if t.get("collection_id") else None,
            "topic": get_topic_title(t.get("collection_id"), t_name),
            "year": year,
            "total_questions": t.get("total_questions", 200),
            "duration_minutes": t.get("duration_minutes", 120),
            "difficulty": compute_difficulty(t_name, t_type, t["id"]),
            "is_vip": not _is_free_basic_test(t.get("id", ""), t_name),
            "is_old_format": is_old_format,
            "format_badge": format_badge,
            "sections": sections,
            "parts": parts,
            "has_audio": has_audio,
            "has_image": has_image,
            "attempts": real_attempts,
            "views": real_views
        })

    return {
        "total": len(filtered),
        "page": page,
        "limit": limit,
        "tests": result
    }

def _resolve_mock_test_id(test_id: str) -> str:
    if not test_id.startswith("bai-"):
        return test_id
    return resolve_public_id(test_id, (
        str(value) for test in get_catalog() for field in ('id', 'test_id', 'slug')
        if (value := test.get(field))
    ))


def find_test_file(test_id: str):
    test_id = _resolve_mock_test_id(test_id)
    clean_id = re.sub(r'[^a-zA-Z0-9_\-]', '', str(test_id or "").removesuffix(".json"))
    if not clean_id:
        return None

    def _safe_mock_file(path_obj: Path):
        try:
            if path_obj.exists() and path_obj.resolve().is_relative_to(MOCK_DIR.resolve()):
                if path_obj.stem.casefold() in _catalog_excluded_aliases:
                    return None
                backing = json.loads(path_obj.read_text(encoding="utf-8"))
                if _is_practice_only_mock_source(backing) or _is_practice_only_mock_source(backing.get("meta")):
                    return None
                return path_obj
        except (OSError, ValueError, RuntimeError):
            pass
        return None

    # 1. The catalog can redirect a stable ID to repaired content.
    catalog = get_catalog()
    # Deny excluded catalog aliases before the direct-file fallback: hiding a
    # practice-only source from the list must also prevent opening/submitting it.
    if clean_id.casefold() in _catalog_excluded_aliases:
        return None
    for t in catalog:
        entry_aliases = _mock_catalog_aliases(t)
        if clean_id.casefold() in entry_aliases:
            candidate = _safe_mock_file(MOCK_DIR / t.get("file_name", f"{t['id']}.json"))
            if candidate:
                return candidate
            p2 = _safe_mock_file(MOCK_DIR / f"{t['id']}.json")
            if p2:
                return p2

    # 2. Keep direct files working when no usable catalog mapping exists.
    p = _safe_mock_file(MOCK_DIR / f"{clean_id}.json")
    if p:
        return p

    # 3. Handle numeric index like test-1
    if clean_id.startswith("test-"):
        parts = clean_id.split("-")
        if len(parts) >= 2 and parts[1].isascii() and parts[1].isdigit():
            idx = int(parts[1]) - 1
            if 0 <= idx < len(catalog):
                entry = catalog[idx]
                p3 = _safe_mock_file(MOCK_DIR / entry.get("file_name", f"{entry['id']}.json"))
                if p3:
                    return p3

    return None

def _record_test_view_once(db: Session, test_id: str, user: Optional[models.User]) -> bool:
    """Atomically deduplicate and persist a test view within a 15-minute cooldown."""
    with _test_view_lock:
        now = utc_now()
        cutoff = now - timedelta(minutes=15)
        q = db.query(models.TestView.id).filter(
            models.TestView.test_id == test_id,
            models.TestView.created_at >= cutoff,
        )
        if user:
            q = q.filter(models.TestView.user_id == user.id)
        else:
            q = q.filter(models.TestView.user_id.is_(None))
        if q.first() is not None:
            return False
        db.add(models.TestView(
            test_id=test_id,
            user_id=user.id if user else None,
            created_at=now,
        ))
        db.commit()
        return True


@router.post("/{test_id}/view")
def record_test_view(
    test_id: str,
    user: Optional[models.User] = Depends(get_current_user_optional),
    db: Session = Depends(get_db)
):
    test_id = _resolve_mock_test_id(test_id)
    try:
        inserted = _record_test_view_once(db, test_id, user)
        if not inserted:
            return {"status": "ok", "test_id": test_id, "deduplicated": True}
        return {"status": "ok", "test_id": test_id}
    except Exception:
        db.rollback()
        raise HTTPException(status_code=500, detail="Không thể ghi nhận lượt xem bài thi.")

@router.get("/{test_id}")
def get_test_detail(
    test_id: str,
    duration: Optional[int] = Query(None, ge=1, le=240),
    user: Optional[models.User] = Depends(get_current_user_optional),
    db: Session = Depends(get_db)
):
    if not user:
        raise HTTPException(status_code=401, detail="Vui lòng đăng nhập để vào phòng thi thử TOEIC.")

    test_id = _resolve_mock_test_id(test_id)
    catalog = get_catalog()
    clean_id = test_id.removesuffix('.json').lower()
    catalog_entry = next((t for t in catalog if str(t.get("id", "")).lower() == clean_id or str(t.get("test_id", "")).lower() == clean_id or str(t.get("slug", "")).lower() == clean_id), None)
    entry_name = (catalog_entry.get("name") or catalog_entry.get("title") or "") if catalog_entry else ""
    is_vip_user = is_user_vip_active(user)
    is_basic_test = _is_free_basic_test(test_id, entry_name)
    if not is_vip_user and not is_basic_test:
        raise HTTPException(
            status_code=403,
            detail="Gói Thường chỉ được thi thử Đề cơ bản Test 01. Vui lòng nâng cấp VIP Pro để mở khóa toàn bộ đề thi!"
        )

    file_path = find_test_file(test_id)
    if not file_path or not file_path.exists():
        raise HTTPException(status_code=404, detail=f"Không tìm thấy đề thi: {test_id}")

    try:
        data = json.loads(file_path.read_text(encoding="utf-8"))
    except Exception as e:
        logger.exception("Failed to load mock test %s: %s", test_id, e)
        raise HTTPException(status_code=500, detail="Lỗi đọc dữ liệu đề thi.")

    try:
        _record_test_view_once(db, test_id, user)
    except Exception:
        db.rollback()

    meta = data.get("meta", {})
    raw_questions = data.get("questions", [])
    raw_passages = data.get("passages", [])

    # Map passages by id if present
    passages_map = {}
    if isinstance(raw_passages, list):
        for p in raw_passages:
            if isinstance(p, dict) and "id" in p:
                passages_map[p["id"]] = {
                    "text": p.get("passage_text") or p.get("text") or "",
                    "transcript": p.get("transcript") or "",
                    "audio": p.get("local_audio") or p.get("audio_url") or p.get("audio"),
                    "image": p.get("local_image") or p.get("image_url") or p.get("image")
                }

    resolved_questions = []
    # Identify overall test audio if available
    overall_audio = _test_overall_audio(data)

    seen_q_signatures = set()
    for q in raw_questions:
        part_num = _q_part(q)
        q_num = q.get("question_number", len(resolved_questions) + 1)
        q_id = str(q.get("id") or f"{test_id}_{q_num}").strip()
        q_text = str(q.get("question_text") or q.get("question") or "").strip()
        sig = f"{q_id}_{q_num}"
        if sig in seen_q_signatures:
            continue
        seen_q_signatures.add(sig)
        if part_num in [2, 5] and q_text and len(q_text) > 15:
            if q_text in seen_q_signatures:
                continue
            seen_q_signatures.add(q_text)
        q_num = q.get("question_number", len(resolved_questions) + 1)
        section = "listening" if part_num <= 4 else "reading"

        p_obj = passages_map.get(q.get("passage_id"))
        passage = q.get("passage_text") or ""
        if not passage and p_obj:
            passage = p_obj.get("text", "")

        # Resolve media: reading sections (Part 5, 6, 7) must NEVER have audio
        if part_num >= 5:
            q_audio = None
        else:
            q_audio = _listening_clip(q, overall_audio, p_obj.get("audio") if p_obj else None)

        raw_img = q.get("local_image") or q.get("image_url") or q.get("image")
        if not raw_img and p_obj:
            raw_img = p_obj.get("image")
        q_image = resolve_media_url(raw_img) or None

        opts = q.get("options") or {}

        opt_a = opts.get("A") or q.get("option_a") or ""
        opt_b = opts.get("B") or q.get("option_b") or ""
        opt_c = opts.get("C") or q.get("option_c") or ""
        opt_d = opts.get("D") or q.get("option_d") or ""
        options_dict = {"A": opt_a, "B": opt_b, "C": opt_c}
        if opt_d:
            options_dict["D"] = opt_d

        raw_q_text = q.get("question_text") or q.get("question") or f"Câu hỏi {q_num}"
        cleaned_q_text, cleaned_options = clean_question_and_options(part_num, raw_q_text, options_dict, q_num)

        resolved_questions.append({
            "id": q.get("id") or f"{test_id}_{q_num}",
            "question_number": q_num,
            "part": part_num,
            "section": section,
            "question_text": cleaned_q_text,
            "options": cleaned_options,
            "option_a": cleaned_options.get("A", ""),
            "option_b": cleaned_options.get("B", ""),
            "option_c": cleaned_options.get("C", ""),
            "option_d": cleaned_options.get("D", ""),
            "audio_url": q_audio,
            "image_url": q_image,
            "passage_text": passage,
        })

    safe_passages = []
    if isinstance(raw_passages, list):
        _hidden_passage_fields = {
            "transcript", "explanation", "explanation_vi", "explanation_en",
            "evidence", "evidence_vi", "paraphrase", "vietnamese_translation",
            "instruction_translation", "dich_nghia", "correct_answer", "answer",
            "questions", "raw_json",
        }
        for p in raw_passages:
            if isinstance(p, dict):
                safe_passages.append({k: v for k, v in p.items() if k not in _hidden_passage_fields})

    catalog = get_catalog()
    catalog_entry = next((t for t in catalog if t.get("id") == clean_id or t.get("test_id") == clean_id or t.get("slug") == clean_id), None)
    test_title = meta.get("name") or (catalog_entry.get("name") if catalog_entry else None) or f"Đề thi TOEIC {test_id}"
    duration_min = duration if duration is not None else (
        meta.get("duration_minutes") or (catalog_entry.get("duration_minutes") if catalog_entry else 120)
    )
    test_type = meta.get("test_type") or (catalog_entry.get("test_type") if catalog_entry else "lr_full")

    return {
        "test_id": test_id,
        "title": test_title,
        "test_type": test_type,
        "total_questions": len(resolved_questions),
        "duration_minutes": duration_min,
        "duration_seconds": duration_min * 60,
        "overall_audio": public_media_url(overall_audio) if overall_audio else overall_audio,
        "passages": public_media_payload(safe_passages),
        "questions": public_media_payload(resolved_questions),
    }


@router.post("/{test_id}/practice-check")
def check_test_practice_answers(
    test_id: str,
    payload: dict,
    user: Optional[models.User] = Depends(get_current_user_optional),
    db: Session = Depends(get_db)
):
    if not user:
        raise HTTPException(status_code=401, detail="Vui lòng đăng nhập để kiểm tra đáp án luyện tập.")

    test_id = _resolve_mock_test_id(test_id)
    catalog = get_catalog()
    clean_id = test_id.removesuffix('.json').lower()
    catalog_entry = next((t for t in catalog if str(t.get("id", "")).lower() == clean_id or str(t.get("test_id", "")).lower() == clean_id or str(t.get("slug", "")).lower() == clean_id), None)
    entry_name = (catalog_entry.get("name") or catalog_entry.get("title") or "") if catalog_entry else ""
    if not is_user_vip_active(user) and not _is_free_basic_test(test_id, entry_name):
        raise HTTPException(
            status_code=403,
            detail="Gói Thường chỉ được luyện tập Đề cơ bản Test 01. Vui lòng nâng cấp VIP Pro để mở khóa!"
        )

    file_path = find_test_file(test_id)
    if not file_path or not file_path.exists():
        raise HTTPException(status_code=404, detail=f"Không tìm thấy đề thi: {test_id}")

    if not isinstance(payload, dict):
        raise HTTPException(status_code=400, detail="Payload không hợp lệ.")
    raw_answers = payload.get("answers")
    if not isinstance(raw_answers, dict) or not raw_answers:
        raise HTTPException(status_code=400, detail="Cần gửi ít nhất một đáp án để kiểm tra.")

    try:
        data = json.loads(file_path.read_text(encoding="utf-8"))
    except (ValueError, OSError):
        raise HTTPException(status_code=500, detail="Dữ liệu đề thi bị lỗi định dạng.")
    raw_questions = data.get("questions", [])
    raw_passages = data.get("passages", [])
    passages_map = {}
    if isinstance(raw_passages, list):
        for p in raw_passages:
            if isinstance(p, dict) and "id" in p:
                passages_map[p["id"]] = p

    by_id = {}
    by_num = {}
    for idx, q in enumerate(raw_questions):
        q_num = q.get("question_number", idx + 1)
        q_id = str(q.get("id") or f"{test_id}_{q_num}").strip()
        by_id[q_id] = (q, q_num)
        by_num[str(q_num)] = (q, q_num)
        by_num[f"{test_id}_{q_num}"] = (q, q_num)

    results = {}
    for req_key, raw_choice in raw_answers.items():
        choice = str(raw_choice or "").strip().upper()
        if choice not in ("A", "B", "C", "D"):
            continue
        k_str = str(req_key or "").strip()
        matched = by_id.get(k_str) or by_num.get(k_str)
        if not matched:
            continue
        q, q_num = matched
        p_obj = passages_map.get(q.get("passage_id")) or {}
        correct_ans = str(q.get("correct_answer") or q.get("answer") or "A").strip().upper()
        results[k_str] = {
            "question_id": q.get("id") or f"{test_id}_{q_num}",
            "question_number": q_num,
            "user_choice": choice,
            "correct_answer": correct_ans,
            "is_correct": choice == correct_ans,
            "transcript": q.get("transcript") or p_obj.get("transcript") or "",
            "evidence": q.get("evidence") or "",
            "evidence_vi": q.get("evidence_vi") or "",
            "paraphrase": q.get("paraphrase") or "",
            "explanation": q.get("explanation") or q.get("explanation_vi") or q.get("explanation_en") or f"Đáp án đúng là {correct_ans}.",
            "vietnamese_translation": q.get("instruction_translation") or q.get("vietnamese_translation") or q.get("dich_nghia") or "",
        }

    return {"test_id": test_id, "results": results}

@router.post("/{test_id}/submit")
def submit_test(
    test_id: str,
    payload: dict,
    user: Optional[models.User] = Depends(get_current_user_optional),
    db: Session = Depends(get_db)
):
    if not user:
        raise HTTPException(status_code=401, detail="Vui lòng đăng nhập để nộp bài thi thử TOEIC.")

    test_id = _resolve_mock_test_id(test_id)
    catalog = get_catalog()
    clean_id = test_id.removesuffix('.json').lower()
    catalog_entry = next((t for t in catalog if str(t.get("id", "")).lower() == clean_id or str(t.get("test_id", "")).lower() == clean_id or str(t.get("slug", "")).lower() == clean_id), None)
    entry_name = (catalog_entry.get("name") or catalog_entry.get("title") or "") if catalog_entry else ""
    if not is_user_vip_active(user) and not _is_free_basic_test(test_id, entry_name):
        raise HTTPException(
            status_code=403,
            detail="Gói Thường chỉ được thi thử Đề cơ bản Test 01. Vui lòng nâng cấp VIP Pro để nộp và chấm bài đề thi VIP!"
        )

    file_path = find_test_file(test_id)
    if not file_path or not file_path.exists():
        raise HTTPException(status_code=404, detail=f"Không tìm thấy đề thi: {test_id}")

    try:
        data = json.loads(file_path.read_text(encoding="utf-8"))
    except (ValueError, OSError):
        raise HTTPException(status_code=500, detail="Dữ liệu đề thi bị lỗi định dạng.")
    raw_questions_all = data.get("questions", [])
    raw_questions = []
    seen_q_signatures = set()
    for q in raw_questions_all:
        part_num = _q_part(q)
        q_num = q.get("question_number", len(raw_questions) + 1)
        q_id = str(q.get("id") or f"{test_id}_{q_num}").strip()
        q_text = str(q.get("question_text") or q.get("question") or "").strip()
        sig = f"{q_id}_{q_num}"
        if sig in seen_q_signatures:
            continue
        seen_q_signatures.add(sig)
        if part_num in [2, 5] and q_text and len(q_text) > 15:
            if q_text in seen_q_signatures:
                continue
            seen_q_signatures.add(q_text)
        raw_questions.append(q)
    raw_passages = data.get("passages", [])
    meta = data.get("meta", {})
    overall_audio = _test_overall_audio(data)

    passages_map = {}
    if isinstance(raw_passages, list):
        for p in raw_passages:
            if isinstance(p, dict) and "id" in p:
                passages_map[p["id"]] = {
                    "text": p.get("passage_text") or p.get("text") or "",
                    "transcript": p.get("transcript") or "",
                    "audio": p.get("local_audio") or p.get("audio_url") or p.get("audio"),
                    "image": p.get("local_image") or p.get("image_url") or p.get("image")
                }

    if not isinstance(payload, dict):
        raise HTTPException(status_code=400, detail="Payload không hợp lệ.")
    mode = str(payload.get("mode") or "full")
    raw_target_part = payload.get("target_part")
    if isinstance(raw_target_part, bool):
        target_part = None
    else:
        try:
            target_part = int(raw_target_part) if raw_target_part is not None and str(raw_target_part).strip() != "" else None
        except (TypeError, ValueError, OverflowError):
            target_part = None
    raw_qids = payload.get("question_ids")
    question_ids = raw_qids if isinstance(raw_qids, list) else []

    # Filter target questions if user practiced a specific section or part
    target_questions = raw_questions
    if mode == "listening":
        target_questions = [q for q in raw_questions if _q_part(q) <= 4]
    elif mode == "reading":
        target_questions = [q for q in raw_questions if _q_part(q) >= 5]
    elif mode == "part" and target_part is not None:
        target_questions = [q for q in raw_questions if _q_part(q) == target_part]
    elif mode == "parts" and question_ids:
        q_id_set = set(str(qid) for qid in question_ids)
        target_questions = [
            q for idx, q in enumerate(raw_questions)
            if str(q.get("id")) in q_id_set or str(q.get("question_number", idx + 1)) in q_id_set
        ]
    if not target_questions:
        raise HTTPException(status_code=400, detail="Không có câu hỏi trong phần thi đã chọn.")

    raw_answers = payload.get("user_answers") if payload.get("user_answers") is not None else payload.get("answers")
    if raw_answers is not None and not isinstance(raw_answers, dict):
        raise HTTPException(status_code=400, detail="Danh sách đáp án phải là object.")
    answers = raw_answers if isinstance(raw_answers, dict) else {}
    raw_ts = payload.get("time_spent_seconds")
    if isinstance(raw_ts, bool):
        time_spent = 7200
    else:
        try:
            time_spent = min(14400, max(0, int(raw_ts))) if raw_ts is not None and str(raw_ts).strip() != "" else 7200
        except (TypeError, ValueError, OverflowError):
            time_spent = 7200
    client_attempt_id = submission_key(payload)

    listening_correct = 0
    reading_correct = 0
    part_counts = {p: {"correct": 0, "total": 0} for p in range(1, 8)}

    review_answers = []
    for idx, q in enumerate(target_questions):
        part_num = _q_part(q)
        q_num = q.get("question_number", idx + 1)
        section = "listening" if part_num <= 4 else "reading"
        
        q_id = q.get("id") or f"{test_id}_{q_num}"
        raw_choice = (
            answers.get(q_id)
            or answers.get(str(q_num))
            or answers.get(q_num)
            or answers.get(f"q_{q_num}")
            or answers.get(f"sim-{test_id}-q{q_num}")
        )
        user_choice = raw_choice.strip().upper() if isinstance(raw_choice, str) else ""
        correct_ans = (q.get("correct_answer") or q.get("answer") or "A").strip().upper()

        is_correct = (user_choice.strip().upper() == correct_ans)
        
        if part_num in part_counts:
            part_counts[part_num]["total"] += 1
            if is_correct:
                part_counts[part_num]["correct"] += 1
                if section == "listening":
                    listening_correct += 1
                else:
                    reading_correct += 1

        opts = q.get("options") or {}
        opt_a = opts.get("A") or q.get("option_a") or ""
        opt_b = opts.get("B") or q.get("option_b") or ""
        opt_c = opts.get("C") or q.get("option_c") or ""
        opt_d = opts.get("D") or q.get("option_d") or ""
        options_dict = {"A": opt_a, "B": opt_b, "C": opt_c}
        if opt_d:
            options_dict["D"] = opt_d

        p_obj = passages_map.get(q.get("passage_id"))
        sub_passage = q.get("passage_text") or ""
        if not sub_passage and p_obj:
            sub_passage = p_obj.get("text", "")

        if part_num >= 5:
            sub_audio = None
        else:
            sub_audio = _listening_clip(q, overall_audio, p_obj.get("audio") if p_obj else None)

        raw_img = q.get("local_image") or q.get("image_url") or q.get("image")
        if not raw_img and p_obj:
            raw_img = p_obj.get("image")
        sub_image = resolve_media_url(raw_img) or None

        review_answers.append({
            "question_number": q_num,
            "part": part_num,
            "section": section,
            "question_text": q.get("question_text") or q.get("question") or f"Câu hỏi {q_num}",
            "options": options_dict,
            "passage_text": sub_passage,
            "transcript": q.get("transcript") or (p_obj or {}).get("transcript") or "",
            "user_choice": user_choice,
            "correct_answer": correct_ans,
            "is_correct": is_correct,
            "explanation": q.get("explanation") or q.get("explanation_vi") or q.get("explanation_en") or f"Đáp án đúng là {correct_ans}.",
            "evidence": q.get("evidence") or "",
            "evidence_vi": q.get("evidence_vi") or "",
            "paraphrase": q.get("paraphrase") or "",
            "vietnamese_translation": q.get("instruction_translation") or q.get("vietnamese_translation") or q.get("dich_nghia") or "",
            "audio_url": sub_audio,
            "image_url": sub_image
        })

    meta = data.get("meta", {})
    test_type = meta.get("test_type") or (catalog_entry.get("test_type") if catalog_entry else "lr_full")

    sw_completed_count = None
    if test_type in ("sw_speaking", "sw_writing"):
        sw_completed_count = sum(1 for q in review_answers if q.get("user_choice"))
        sw_score = min(200, max(40, int((sw_completed_count / max(1, len(target_questions))) * 160) + 40))
        level_str = "Level 8 (190-200)" if sw_score >= 190 else ("Level 7 (160-180)" if sw_score >= 160 else ("Level 6 (130-150)" if sw_score >= 130 else "Level 5 (110-120)"))
        res_data = {
            "test_id": test_id,
            "test_type": test_type,
            "total_score": sw_score,
            "sw_score": sw_score,
            "sw_level": level_str,
            "tasks_completed": f"{sw_completed_count}/{len(target_questions)}",
            "time_spent_minutes": round(time_spent / 60, 1),
            "ai_recommendation": "Phần phát âm, cấu trúc diễn đạt và phản xạ của bạn đã hoàn thành tốt các câu hỏi tiêu chuẩn ETS. Hãy tiếp tục luyện mở rộng collocations để tăng điểm mượt mà.",
            "review_answers": review_answers,
            "overall_audio": overall_audio
        }

    else:
        l_total = sum(part_counts[p]["total"] for p in [1, 2, 3, 4])
        r_total = sum(part_counts[p]["total"] for p in [5, 6, 7])

        part_breakdown = {}
        for p in range(1, 8):
            c = part_counts[p]
            if c["total"] > 0:
                pct = round((c["correct"] / c["total"]) * 100, 1)
                part_breakdown[f"part_{p}"] = {
                    "part": p,
                    "correct": c["correct"],
                    "total": c["total"],
                    "accuracy": pct
                }

        sorted_parts = sorted(part_breakdown.values(), key=lambda x: x["accuracy"])
        weakest = sorted_parts[0] if sorted_parts else {"part": 5, "accuracy": 0}
        strongest = sorted_parts[-1] if sorted_parts else {"part": 1, "accuracy": 100}

        # Handle scores according to practice mode
        if mode == "listening":
            _, l_score, _ = calculate_toeic_score(listening_correct, max(1, l_total), 0, 0)
            res_data = {
                "test_id": test_id,
                "mode": mode,
                "total_score": l_score,
                "listening_score": l_score,
                "reading_score": None,
                "listening_correct": f"{listening_correct}/{l_total}",
                "reading_correct": None,
                "time_spent_minutes": round(time_spent / 60, 1),
                "part_breakdown": part_breakdown,
                "strongest_part": f"Part {strongest['part']} ({strongest['accuracy']}%)",
                "weakest_part": f"Part {weakest['part']} ({weakest['accuracy']}%)",
                "ai_recommendation": f"Kỹ năng Listening của bạn đạt {l_score}/495 điểm. Hãy tiếp tục luyện nghe thêm các hội thoại Part 3 và bài nói Part 4.",
                "review_answers": review_answers,
                "overall_audio": overall_audio
            }
        elif mode == "reading":
            _, _, r_score = calculate_toeic_score(0, 0, reading_correct, max(1, r_total))
            res_data = {
                "test_id": test_id,
                "mode": mode,
                "total_score": r_score,
                "listening_score": None,
                "reading_score": r_score,
                "listening_correct": None,
                "reading_correct": f"{reading_correct}/{r_total}",
                "time_spent_minutes": round(time_spent / 60, 1),
                "part_breakdown": part_breakdown,
                "strongest_part": f"Part {strongest['part']} ({strongest['accuracy']}%)",
                "weakest_part": f"Part {weakest['part']} ({weakest['accuracy']}%)",
                "ai_recommendation": f"Kỹ năng Reading của bạn đạt {r_score}/495 điểm. Hãy chú trọng nâng cao tốc độ đọc hiểu ở Part 7.",
                "review_answers": review_answers,
                "overall_audio": overall_audio
            }
        elif mode == "part" and target_part:
            p_num = int(target_part)
            p_data = part_breakdown.get(f"part_{p_num}", {"correct": listening_correct + reading_correct, "total": len(target_questions), "accuracy": 0})
            res_data = {
                "test_id": test_id,
                "mode": mode,
                "target_part": p_num,
                "total_score": f"{p_data['correct']}/{p_data['total']} ({p_data.get('accuracy', 0)}%)",
                "listening_score": None,
                "reading_score": None,
                "listening_correct": f"{p_data['correct']}/{p_data['total']}" if p_num <= 4 else None,
                "reading_correct": f"{p_data['correct']}/{p_data['total']}" if p_num >= 5 else None,
                "time_spent_minutes": round(time_spent / 60, 1),
                "part_breakdown": part_breakdown,
                "strongest_part": f"Part {p_num} ({p_data.get('accuracy', 0)}%)",
                "weakest_part": f"Part {p_num} ({p_data.get('accuracy', 0)}%)",
                "ai_recommendation": f"Bạn đã hoàn thành Part {p_num} với độ chính xác {p_data.get('accuracy', 0)}%. Hãy xem lại các câu sai bên dưới.",
                "review_answers": review_answers,
                "overall_audio": None
            }
        else:
            # Full exam mode
            total_score, l_score, r_score = calculate_toeic_score(
                listening_correct, l_total,
                reading_correct, r_total
            )
            res_data = {
                "test_id": test_id,
                "mode": "full",
                "total_score": total_score,
                "listening_score": l_score if l_total else None,
                "reading_score": r_score if r_total else None,
                "listening_correct": f"{listening_correct}/{l_total}" if l_total else None,
                "reading_correct": f"{reading_correct}/{r_total}" if r_total else None,
                "time_spent_minutes": round(time_spent / 60, 1),
                "part_breakdown": part_breakdown,
                "strongest_part": f"Part {strongest['part']} ({strongest['accuracy']}%)",
                "weakest_part": f"Part {weakest['part']} ({weakest['accuracy']}%)",
                "ai_recommendation": f"Kỹ năng Part {weakest['part']} của bạn đạt {weakest['accuracy']}%, hãy tập trung luyện thêm các bài tập dạng này trên Practice Hub.",
                "review_answers": review_answers,
                "overall_audio": overall_audio
            }

    # Persist attempt and questions to database
    try:
        lock_learner(db, user.id)
        encoded_answers = json.dumps({str(name): value for name, value in answers.items()}, sort_keys=True)
        if client_attempt_id:
            existing_attempt = db.query(models.TestAttempt).filter(
                models.TestAttempt.user_id == user.id,
                models.TestAttempt.client_attempt_id == client_attempt_id,
            ).first()
            if existing_attempt:
                if existing_attempt.test_id != test_id or existing_attempt.mode != mode:
                    raise HTTPException(status_code=409, detail="Mã lượt nộp đã được dùng cho bài khác.")
                if existing_attempt.result_json:
                    res_data = {**json.loads(existing_attempt.result_json), "review_answers": json.loads(existing_attempt.review_json)}
                res_data["attempt_id"] = existing_attempt.id
                res_data["deduplicated"] = True
                return public_media_payload(res_data)
        else:
            existing_attempt = db.query(models.TestAttempt).filter_by(
                user_id=user.id, test_id=test_id, mode=mode, time_spent_seconds=time_spent,
                answers_json=encoded_answers,
                target_part=int(target_part) if target_part else None,
            ).filter(models.TestAttempt.created_at >= utc_now() - timedelta(seconds=10)).first()
            if existing_attempt and existing_attempt.result_json:
                return {
                    **json.loads(existing_attempt.result_json),
                    "review_answers": public_media_payload(json.loads(existing_attempt.review_json)),
                    "deduplicated": True,
                }

        tot_correct = sw_completed_count if sw_completed_count is not None else (listening_correct + reading_correct)
        tot_q = len(target_questions) or 200
        raw_tot = res_data.get("total_score")
        numeric_total_score = raw_tot if isinstance(raw_tot, int) else (int(res_data.get("listening_score") or 0) + int(res_data.get("reading_score") or 0))

        test_attempt = models.TestAttempt(
            user_id=user.id,
            test_id=test_id,
            test_title=meta.get("title") or (catalog_entry.get("name") if catalog_entry else test_id),
            test_type=test_type,
            mode=mode,
            target_part=int(target_part) if target_part else None,
            total_score=numeric_total_score,
            listening_score=res_data.get("listening_score"),
            reading_score=res_data.get("reading_score"),
            listening_correct=res_data.get("listening_correct"),
            reading_correct=res_data.get("reading_correct"),
            total_correct=tot_correct,
            total_questions=tot_q,
            accuracy=round((tot_correct / max(1, tot_q)) * 100, 1),
            time_spent_seconds=int(time_spent),
            answers_json=encoded_answers,
            review_json=json.dumps(review_answers),
            client_attempt_id=client_attempt_id,
            created_at=utc_now()
        )
        db.add(test_attempt)

        # Save individual question attempts
        for rev in review_answers:
            q_num = rev.get("question_number")
            q_attempt = models.QuestionAttempt(
                user_id=user.id,
                question_id=str(f"{test_id}_{q_num}"),
                test_id=test_id,
                question_number=q_num,
                part=rev.get("part", 1),
                section=rev.get("section", "listening"),
                question_text=rev.get("question_text", ""),
                selected_option=rev.get("user_choice", ""),
                correct_option=rev.get("correct_answer", ""),
                is_correct=bool(rev.get("is_correct")),
                time_spent_sec=0,
                created_at=utc_now()
            )
            db.add(q_attempt)

        res_data.update(record_study_progress(db, user, test_attempt, "complete_test"))
        res_data.update(total_correct=tot_correct, total_questions=tot_q, accuracy=test_attempt.accuracy)
        test_attempt.result_json = json.dumps({key: value for key, value in res_data.items() if key != "review_answers"}, ensure_ascii=False)
        db.commit()
    except HTTPException:
        raise
    except Exception as e:
        from sqlalchemy.exc import IntegrityError
        if hasattr(db, "rollback"):
            db.rollback()
        if isinstance(e, IntegrityError) and client_attempt_id:
            existing_attempt = db.query(models.TestAttempt).filter(
                models.TestAttempt.user_id == user.id,
                models.TestAttempt.client_attempt_id == client_attempt_id,
            ).first()
            if existing_attempt:
                res_data["attempt_id"] = existing_attempt.id
                res_data["deduplicated"] = True
                return public_media_payload(res_data)
        logger.error("Error saving test attempt: %s", type(e).__name__)
        raise HTTPException(status_code=500, detail="Không thể lưu kết quả bài thi vào cơ sở dữ liệu.")

    return public_media_payload(res_data)

@router.post("/attempts/{attempt_id}/ai-review", dependencies=[Depends(require_ai_quota)])
def get_mock_test_attempt_ai_review(
    attempt_id: int,
    payload: Optional[dict] = None,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    attempt = db.query(models.TestAttempt).filter(models.TestAttempt.id == attempt_id).first()
    if not attempt:
        raise HTTPException(status_code=404, detail="Không tìm thấy lần thi này.")
    if attempt.user_id != user.id and getattr(user, "role", "user") != "admin":
        raise HTTPException(status_code=403, detail="Bạn không có quyền xem phân tích bài thi này.")
    force_refresh = bool((payload or {}).get("force_refresh", False))
    from ai_enhancements import generate_mock_test_ai_review
    return generate_mock_test_ai_review(db, attempt, force_refresh=force_refresh)
