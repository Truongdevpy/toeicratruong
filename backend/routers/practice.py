from fastapi import APIRouter, Depends, Query, HTTPException, Body, Request
from fastapi.responses import JSONResponse, Response
from sqlalchemy.orm import Session
from collections import OrderedDict
import gzip
import json
import re
import os
import hashlib
import logging
import threading
import mmap

logger = logging.getLogger(__name__)
from datetime import datetime, timedelta
from typing import Any, Optional, List
from pathlib import Path
from urllib.parse import unquote
from database import get_db
from learning_activity import lock_learner, record_study_progress, submission_key
import models
import schemas
from auth import get_current_user, get_current_user_optional, is_user_vip_active
from rate_limit import require_ai_quota
from media_resolver import resolve_media_url
from practice_payload import compact_practice_payload
from public_study_id import public_study_id
from public_study_media import public_media_payload
from routers.tests import clean_question_and_options
from timezone_utils import get_vn_day_start_utc, utc_now, format_vn_datetime, to_iso_utc


MOJIBAKE_REPLACEMENTS = {
    "Ng? ph?p & Li?n t?": "Ngữ pháp & Liên từ",
    "T? lo?i": "Từ loại",
    "??ng t?": "Động từ",
    "?i?n c?u v?o ?o?n": "Điền câu vào đoạn",
    "T? v?ng theo ng? c?nh": "Từ vựng theo ngữ cảnh",
    "T? v?ng trong b?i ??c": "Từ vựng trong bài đọc",
    "T? v?ng": "Từ vựng",
    "Gi?i t? & Li?n t?": "Giới từ & Liên từ",
    "C?u h?i chi ti?t": "Câu hỏi chi tiết",
    "C?u h?i suy lu?n & Li?n k?t ?o?n": "Câu hỏi suy luận & Liên kết đoạn",
    "? ch?nh & M?c ??ch b?i ??c": "Ý chính & Mục đích bài đọc",
    "??c bi?u ?? & Bi?u m?u": "Đọc biểu đồ & Biểu mẫu",
    "?o?n ??n": "Đoạn đơn",
    "?o?n k?p": "Đoạn kép",
    "?o?n ba": "Đoạn ba",
    "C?u h?i": "Câu hỏi",
    "C?u ": "Câu ",
    "??p ?n": "Đáp án",
    "?o?n v?n": "Đoạn văn",
}

def sanitize_mojibake(val: Any) -> Any:
    if not isinstance(val, str) or "?" not in val:
        return val
    for bad, good in MOJIBAKE_REPLACEMENTS.items():
        if bad in val:
            val = val.replace(bad, good)
    return val
router = APIRouter(prefix="/api/practice", tags=["practice"])

BASE_DIR = Path(__file__).resolve().parent.parent.parent
DATA_DIR = BASE_DIR / "data" / "data"
WEB_READY_DIR = DATA_DIR / "web_ready"
PRACTICE_DIR = WEB_READY_DIR / "practice_by_part"
MOCK_TESTS_DIR = WEB_READY_DIR / "mock_tests"
DICTATION_FILE = WEB_READY_DIR / "dictation_challenges.json"
VOCAB_FILE = WEB_READY_DIR / "vocabulary_bank.json"

_cache_lock = threading.RLock()
_listening_fallback_pools = {}

def _get_listening_fallback_pool(part: int):
    global _listening_fallback_pools
    with _cache_lock:
        if part not in _listening_fallback_pools:
            import glob
            from routers.tests import is_full_tape_audio
            pool = []
            mock_files = glob.glob(str(MOCK_TESTS_DIR / "*.json"))
            for mf in mock_files:
                try:
                    with open(mf, "r", encoding="utf-8") as jf:
                        d = json.load(jf)
                except Exception:
                    continue
                for q in d.get("questions", []):
                    if q.get("part") == part:
                        aud = q.get("local_audio") or q.get("audio_url") or q.get("audio") or ""
                        res = resolve_media_url(aud) if aud else ""
                        if res:
                            res_l = res.lower()
                            is_tape = is_full_tape_audio(res) or any(x in res_l for x in ["economy_toeic", "sample_toeic", "new_real_toeic", "eco_toeic", "t1_audio", "t2_audio", "t3_audio", "t4_audio", "t5_audio", "t6_audio", "t7_audio", "t8_audio", "t9_audio", "t10_audio", "_audio."])
                            if not is_tape:
                                img_res = resolve_media_url(q.get("local_image") or q.get("image_url") or q.get("image") or "") if part == 1 else None
                                pool.append({
                                    "audio_url": res,
                                    "image_url": img_res,
                                    "transcript": q.get("transcript") or q.get("passage_text") or "",
                                    "passage_text": q.get("passage_text") or q.get("transcript") or ""
                                })
            _listening_fallback_pools[part] = pool
        return _listening_fallback_pools.get(part, [])
GRAMMAR_FILE = WEB_READY_DIR / "grammar_curriculum.json"
_mock_test_json_cache = {}
_mock_test_lookup_cache = {}

def get_cached_mock_test(clean_tid: str):
    with _cache_lock:
        if clean_tid not in _mock_test_json_cache:
            mt_file = MOCK_TESTS_DIR / f"{clean_tid}.json"
            if mt_file.exists():
                try:
                    mt_data = json.loads(mt_file.read_text(encoding="utf-8"))
                    _mock_test_json_cache[clean_tid] = mt_data
                    idx = {}
                    for mq in mt_data.get("questions", []):
                        mq_id = str(mq.get("id") or "")
                        mq_num = mq.get("question_number")
                        if mq_id:
                            idx[f"id:{mq_id}"] = mq
                        if mq_num is not None:
                            idx[f"num:{mq_num}"] = mq
                    _mock_test_lookup_cache[clean_tid] = idx
                except Exception:
                    _mock_test_json_cache[clean_tid] = None
                    _mock_test_lookup_cache[clean_tid] = {}
            else:
                _mock_test_json_cache[clean_tid] = None
                _mock_test_lookup_cache[clean_tid] = {}
        return _mock_test_json_cache[clean_tid]

def find_in_mock_test(clean_tid: str, q_id: str = None, q_num: int = None):
    with _cache_lock:
        get_cached_mock_test(clean_tid)
        idx = _mock_test_lookup_cache.get(clean_tid, {})
        if q_id and f"id:{q_id}" in idx:
            return idx[f"id:{q_id}"]
        if q_num is not None and f"num:{q_num}" in idx:
            return idx[f"num:{q_num}"]
        return None

_part_practice_cache = {}
_part_stats_cache = {}
_part_cache_locks = {part: threading.RLock() for part in range(1, 8)}
_practice_response_cache = OrderedDict()
_practice_response_lock = threading.Lock()
_practice_render_locks = [threading.Lock() for _ in range(16)]
_practice_response_bytes = 0
_PRACTICE_RESPONSE_BUDGET = 32 * 1024 * 1024
_PRACTICE_RESPONSE_LIMIT = 48
_supplement_locks = {name: threading.Lock() for name in (
    "master_practice_supplement.json", "listening_supplement.json", "reading_supplement.json",
)}
_supplement_offsets = {}
_supplement_part_header = re.compile(rb'\n  "([1-7])": *({)')


def _load_practice_supplement(path: Path, part: int) -> dict:
    # The generated banks indent top-level Part keys by two spaces. Index
    # their byte offsets once and decode only the requested Part.
    with path.open("rb") as source:
        stat = os.fstat(source.fileno())
        stamp = (path, stat.st_mtime_ns, stat.st_size)
        with _supplement_locks[path.name]:
            cached_stamp, offsets = _supplement_offsets.get(path.name, (None, {}))
            if cached_stamp != stamp:
                offsets = {}
                if stat.st_size:
                    with mmap.mmap(source.fileno(), 0, access=mmap.ACCESS_READ) as mapped:
                        headers = list(_supplement_part_header.finditer(mapped))
                        if headers and mapped[:headers[0].start()].strip() == b"{":
                            for index, header in enumerate(headers):
                                end = headers[index + 1].start() if index + 1 < len(headers) else len(mapped)
                                offsets[int(header[1])] = (header.start(2), end, index + 1 == len(headers))
                _supplement_offsets[path.name] = (stamp, offsets)
        if part in offsets:
            start, end, last = offsets[part]
            source.seek(start)
            raw = source.read(end - start).rstrip()
            trailer = b"}" if last else b","
            if raw.endswith(trailer):
                try:
                    return json.loads(raw[:-1].rstrip())
                except ValueError:
                    pass
        # Imported or hand-edited banks can use different indentation.
        source.seek(0)
        return json.load(source).get(str(part), {})


_CLASSIFICATION_LABELS = {
    "photo_person": "Tranh m\u1ed9t ng\u01b0\u1eddi",
    "photo_people": "Tranh nhi\u1ec1u ng\u01b0\u1eddi",
    "photo_object": "Tranh t\u1ea3 v\u1eadt",
    "photo_scene": "Tranh t\u1ea3 c\u1ea3nh",
    "vocabulary": "T\u1eeb v\u1ef1ng",
    "word_form": "T\u1eeb lo\u1ea1i",
    "verb": "Chia th\u00ec & D\u1ea1ng \u0111\u1ed9ng t\u1eeb",
    "function": "Gi\u1edbi t\u1eeb & Li\u00ean t\u1eeb",
    "pronoun": "\u0110\u1ea1i t\u1eeb",
    "comparison": "C\u1ea5u tr\u00fac so s\u00e1nh",
    "sentence_insertion": "\u0110i\u1ec1n c\u00e2u v\u00e0o \u0111o\u1ea1n",
    "context_vocabulary": "T\u1eeb v\u1ef1ng theo ng\u1eef c\u1ea3nh",
    "reading_detail": "C\u00e2u h\u1ecfi chi ti\u1ebft",
    "reading_inference": "C\u00e2u h\u1ecfi suy lu\u1eadn & Li\u00ean k\u1ebft \u0111o\u1ea1n",
    "reading_purpose": "\u00dd ch\u00ednh & M\u1ee5c \u0111\u00edch b\u00e0i \u0111\u1ecdc",
    "reading_negative": "C\u00e2u h\u1ecfi ph\u1ee7 \u0111\u1ecbnh (NOT/TRUE)",
    "reading_vocabulary": "T\u1eeb v\u1ef1ng trong b\u00e0i \u0111\u1ecdc",
    "reading_graphic": "\u0110\u1ecdc bi\u1ec3u \u0111\u1ed3 & Bi\u1ec3u m\u1eabu",
    "reading_insertion": "\u0110i\u1ec1n c\u00e2u v\u00e0o v\u0103n b\u1ea3n",
}


def _classification_text(value) -> str:
    return " ".join(str(value or "").casefold().split())


def _options_text(row: dict) -> str:
    options = row.get("options") or {}
    return " ".join(str(value or "") for value in options.values())


def _canonical_part2_type(row: dict) -> str:
    current = str(row.get("question_type") or "").strip()
    p2_valid = {
        "Câu hỏi Who", "Câu hỏi When", "Câu hỏi Where", "Câu hỏi Why",
        "Câu hỏi What / Which", "Câu hỏi How", "Câu hỏi Be/Do/Have",
        "Câu hỏi Modal verb", "Câu hỏi lựa chọn", "Câu hỏi đuôi",
        "Câu hỏi phủ định", "Câu khẳng định"
    }
    if current in p2_valid:
        return current
    prompt = _classification_text(row.get("question_text") or row.get("transcript"))
    if bool(re.search(r",\s*(isn't|aren't|wasn't|weren't|don't|doesn't|didn't|won't|can't|haven't|hasn't|shouldn't|right)\s*(?:it|he|she|they|you|we)?\s*\??$", prompt)):
        return "Câu hỏi đuôi"
    if bool(re.search(r"\b(which|would you|do you|should we|will you|are you|can we|prefer)\b.+\bor\b.+\??$", prompt)) or ((" or " in prompt) and prompt.endswith("?")):
        return "Câu hỏi lựa chọn"
    if bool(re.match(r"^(isn't|aren't|wasn't|weren't|don't|doesn't|didn't|won't|can't|haven't|hasn't|shouldn't)\s+(?:you|we|they|he|she|there|the|this|it|anyone|anybody)", prompt)) and prompt.endswith("?"):
        return "Câu hỏi phủ định"
    if (not prompt.endswith("?")) or (not re.match(r"^(who|whom|whose|when|what|where|why|how|can|could|would|should|will|shall|may|might|do|does|did|is|are|was|were|have|has|had)\b", prompt)):
        return "Câu khẳng định"
    if re.match(r"^who\b", prompt):
        return "Câu hỏi Who"
    if re.match(r"^when\b", prompt):
        return "Câu hỏi When"
    if re.match(r"^where\b", prompt):
        return "Câu hỏi Where"
    if re.match(r"^why\b", prompt):
        return "Câu hỏi Why"
    if re.match(r"^(what|which)\b", prompt):
        return "Câu hỏi What / Which"
    if re.match(r"^how\b", prompt):
        return "Câu hỏi How"
    if re.match(r"^(do|does|did|is|are|was|were|have|has|had)\b", prompt):
        return "Câu hỏi Be/Do/Have"
    if re.match(r"^(can|could|would|should|will|shall|may|might)\b", prompt):
        return "Câu hỏi Modal verb"
    return "Câu khẳng định"


def _canonical_part5_type(row: dict) -> str:
    current = _classification_text(row.get("question_type") or row.get("topic"))
    prompt = _classification_text(row.get("question_text"))
    options = [_classification_text(value) for value in (row.get("options") or {}).values()]
    pronouns = {"it", "its", "they", "them", "their", "we", "us", "our", "he", "him", "his", "she", "her", "who", "which", "whose"}
    prepositions = {"in", "on", "at", "by", "for", "to", "with", "from", "of", "during", "until", "since", "because", "although", "unless", "despite", "while", "when"}
    if any(token in current for token in ("comparison", "so sánh", "comparative", "superlative")) or re.search(r"\bthan\b|as .+ as|the most", prompt):
        return _CLASSIFICATION_LABELS["comparison"]
    if any(token in current for token in ("pronoun", "đại từ")) or options and all(value in pronouns for value in options):
        return _CLASSIFICATION_LABELS["pronoun"]
    if any(token in current for token in ("preposition", "conjunction", "giới từ", "liên từ", "connector")) or options and all(value in prepositions for value in options):
        return _CLASSIFICATION_LABELS["function"]
    if any(token in current for token in ("verb", "động từ", "tense", "infinitive", "modal")):
        return _CLASSIFICATION_LABELS["verb"]
    if any(token in current for token in ("word-form", "word form", "từ loại", "part of speech")):
        return _CLASSIFICATION_LABELS["word_form"]
    if current and current not in {"part 5", "part5", "vocabulary"}:
        if "từ vựng" in current or "vocabulary" in current:
            return _CLASSIFICATION_LABELS["vocabulary"]
    return _CLASSIFICATION_LABELS["vocabulary"]


def _canonical_part6_type(row: dict) -> str:
    current = _classification_text(row.get("question_type") or row.get("topic"))
    prompt = _classification_text(row.get("question_text"))
    options = [str(value or "") for value in (row.get("options") or {}).values()]
    if any(token in current for token in ("context vocabulary", "vocabulary in context", "từ vựng theo ngữ cảnh", "ngữ cảnh")):
        return _CLASSIFICATION_LABELS["context_vocabulary"]
    if any(token in current for token in ("sentence-insertion", "sentence insertion", "điền câu")) or re.search(r"which sentence|best fit|insert", prompt) or sum(len(value.split()) >= 7 for value in options) >= 3:
        return _CLASSIFICATION_LABELS["sentence_insertion"]
    return _canonical_part5_type(row)


def _canonical_part7_type(row: dict) -> str:
    current = _classification_text(row.get("question_type"))
    prompt = _classification_text(row.get("question_text"))
    if any(token in current for token in ("negative", "not/true", "câu hỏi phủ định")) or re.search(r"\bnot\b|\btrue\b|except", prompt):
        return _CLASSIFICATION_LABELS["reading_negative"]
    if any(token in current for token in ("vocabulary", "synonym", "word", "từ vựng")) or re.search(r"word|phrase|closest|meaning|synonym", prompt):
        return _CLASSIFICATION_LABELS["reading_vocabulary"]
    if any(token in current for token in ("sentence-placement", "sentence insertion", "chèn câu")) or "position" in prompt or "sentence" in prompt and "belong" in prompt:
        return _CLASSIFICATION_LABELS["reading_insertion"]
    if any(token in current for token in ("graphic", "form", "biểu đồ", "biểu mẫu")) or re.search(r"look at the graphic|chart|table|schedule|form", prompt):
        return _CLASSIFICATION_LABELS["reading_graphic"]
    if any(token in current for token in ("purpose", "main", "chủ đề", "mục đích")) or re.search(r"purpose|main topic|main idea|mainly", prompt):
        return _CLASSIFICATION_LABELS["reading_purpose"]
    if any(token in current for token in ("inference", "infer", "cross-text", "reason", "suy luận", "hàm ý")) or re.search(r"infer|imply|suggest|conclude|indicate", prompt):
        return _CLASSIFICATION_LABELS["reading_inference"]
    return _CLASSIFICATION_LABELS["reading_detail"]


def _infer_document_topic(row: dict, part: int) -> str:
    current = str(row.get("topic") or "").strip()
    if current and _classification_text(current) not in {"part 6", "part6", "part 7", "part7", "detail", "vocabulary", "part6", "part7"}:
        return current
    content = _classification_text(" ".join(str(row.get(key) or "") for key in ("passage_text", "passage_text_2", "passage_text_3", "passage_title")))
    if re.search(r"\b(to:|from:|subject:|dear |sincerely|e-mail|email)\b|@", content):
        return "Email"
    if re.search(r"job|position|hiring|apply|résumé|resume|vacancy|wanted", content):
        return "Tuyển dụng"
    if re.search(r"invoice|receipt|form|schedule|calendar|agenda|order number", content):
        return "Biểu mẫu, lịch & hoá đơn"
    if re.search(r"advertis|sale|discount|special offer|promotion", content):
        return "Quảng cáo"
    if re.search(r"article|reporter|news|published|newspaper", content):
        return "Bài báo"
    if re.search(r"message|forum|comment|post", content):
        return "Tin nhắn trực tuyến"
    if part == 7 and re.search(r"notice|announcement|for immediate release|attention", content):
        return "Thông báo"
    return current or (_canonical_part6_type(row) if part == 6 else _canonical_part7_type(row))


def _infer_part7_section(row: dict) -> str:
    current = _classification_text(row.get("section"))
    section_aliases = {
        "single": "single",
        "double": "double",
        "triple": "triple",
        "đoạn đơn": "single",
        "đoạn kép": "double",
        "đoạn ba": "triple",
    }
    if current in section_aliases:
        return section_aliases[current]
    try:
        number = int(row.get("question_number"))
    except (TypeError, ValueError):
        return ""
    if 147 <= number <= 175:
        return "single"
    if 176 <= number <= 185:
        return "double"
    if 186 <= number <= 200:
        return "triple"
    return ""


def _clean_and_merge_documents(docs: list[str], is_explicit: bool = False) -> list[str]:
    """Merges tiny fragments (such as standalone headings, greetings, or author lines)
    into their appropriate parent document."""
    valid = [p.strip() for p in docs if p.strip()]
    if len(valid) <= 1:
        return valid
    if is_explicit:
        return [p for p in valid if len(re.sub(r"<[^>]+>", "", p).strip()) > 0]
    result: list[str] = []
    buffer = ""

    for i, piece in enumerate(valid):
        text_only = re.sub(r"<[^>]+>", "", piece).strip()
        is_tiny = len(text_only) < 35 or (
            "\n" not in text_only
            and len(text_only) < 70
            and not re.search(r"(?:to:|from:|dear\s|subject:)", text_only, re.IGNORECASE)
        )

        if is_tiny:
            if not result:
                buffer = f"{buffer}\n\n{piece}" if buffer else piece
            elif i == len(valid) - 1:
                result[-1] = f"{result[-1]}\n\n{piece}"
            else:
                buffer = f"{buffer}\n\n{piece}" if buffer else piece
        else:
            if buffer:
                result.append(f"{buffer}\n\n{piece}")
                buffer = ""
            else:
                result.append(piece)

    if buffer:
        if result:
            result[-1] = f"{result[-1]}\n\n{buffer}"
        else:
            result.append(buffer)

    return result


def _split_multi_passage(raw_text: str) -> list[str]:
    """Splits composite Part 7 double/triple passages into distinct documents."""
    if not raw_text:
        return []
    text = raw_text.replace(r"\r\n", "\n").replace(r"\n", "\n").replace("\r", "").strip()

    # 1. Explicit dividers: --- or === or ___
    divider_parts = re.split(r"\n\s*[-=_]{3,}\s*\n", text)
    if len(divider_parts) > 1:
        valid = _clean_and_merge_documents(divider_parts, is_explicit=True)
        if len(valid) > 1:
            return valid

    # 2. HTML hr tags
    if re.search(r"<hr\s*/?>", text, re.IGNORECASE):
        hr_parts = re.split(r"<hr\s*/?>", text, flags=re.IGNORECASE)
        valid = _clean_and_merge_documents(hr_parts, is_explicit=True)
        if len(valid) > 1:
            return valid

    # 3. HTML sibling root blocks: e.g. </div><br><div> or </div><div>
    div_split = re.split(r"</div>(?:\s*<br\s*/?>\s*|\s*)(?=<div[\s>])", text, flags=re.IGNORECASE)
    if len(div_split) > 1:
        res = []
        for p in div_split:
            p = p.strip()
            if not p.endswith("</div>"):
                p += "</div>"
            if p:
                res.append(p)
        valid = _clean_and_merge_documents(res, is_explicit=True)
        if len(valid) > 1:
            return valid

    # 4. HTML headings: multiple <h2>, <h3>, or <h4> headings acting as document dividers
    h_matches = re.findall(r"<h[1-4][\s>]", text, flags=re.IGNORECASE)
    if len(h_matches) >= 2:
        h_split = re.split(r"(?=<h[1-4][\s>])", text, flags=re.IGNORECASE)
        valid = _clean_and_merge_documents(h_split)
        if len(valid) > 1:
            return valid

    # 5. HTML tables following/preceding paragraphs
    table_split = re.split(r"(?:(?<=</p>)\s*(?=<table[\s>]))|(?:(?<=</table>)\s*(?=<p[\s>]))", text, flags=re.IGNORECASE)
    if len(table_split) > 1:
        valid = _clean_and_merge_documents(table_split)
        if len(valid) > 1:
            return valid

    # 6. HTML paragraph headers or br br document dividers:
    html_doc_regex = re.compile(
        r"(?:<br\s*/?>\s*<br\s*/?>\s*(?=(?:Notice:|Email\b|<b>Email|<b>Notice|<b>Review|<b>Announcement|<b>Survey|<b>Customer|<b>Community|To:|From:|Subject:|Date:|Enrollment Record|Registration|Order Summary|Receipt|Invoice)))"
        r"|(?=<p>\s*<b>\s*(?:To:|From:|Date:|Subject:|Review of|Visitor Survey|Customer Review|Customer Feedback|Survey Results|Feedback Report|Notice|Announcement|E-?mail|Message|Order Confirmation|Marina Ellis|Items|Product Reviews|[^\n<]+(?:Review|Visit|Feedback|Report|Survey|Announcement|Update|Guide|Schedule)\b))"
        r"|(?=<p>(?:To:|From:|Subject:|Date:|<b>To:</b>|<b>From:</b>|<b>Date:</b>|<b>Subject:</b>|Email from|E-mail message|Review by|Message from|Memo to|Survey results|Customer feedback|Notice:|Announcement:|User:\s+[^\n<]+(?:Review|Feedback)|Latest Review|Customer Review|Customer Feedback|Posted\s+(?:on|by)|[A-Za-z\s]+ (?:Journal|Gazette|Weekly|News|Tribune|Bulletin):))",
        re.IGNORECASE
    )
    html_parts = html_doc_regex.split(text)
    if len(html_parts) > 1:
        valid = _clean_and_merge_documents(html_parts)
        if len(valid) > 1:
            return valid

    # 7. Explicit labels: Text 1:, Passage 1:, Document 1:, Văn bản 1:, etc.
    label_parts = re.split(r"\n{1,2}(?=(?:Text|Passage|Document|Văn bản|Bài đọc)\s*[1-3][:.]|\bQuestions?\s+\d+[-–]\d+\s+refer\b)", text, flags=re.IGNORECASE)
    if len(label_parts) > 1:
        valid = _clean_and_merge_documents(label_parts)
        if len(valid) > 1:
            return valid

    # 8. Plain text headers for document 2 / 3:
    doc_header_pat = re.compile(
        r"\n{2,}(?=(?:"
        r"From\s+[A-Z0-9][^\n]+,\s+[A-Z][a-z]+\s+\d{1,2}"
        r"|E-?mail\s+from\s+[^\n]+"
        r"|From:\s+[^\n]+"
        r"|To:\s+[^\n]+"
        r"|Dear\s+[A-Z][^\n]+,\n"
        r"|Reply\s+E-?mail\b"
        r"|E-?mail(?:\s+message)?\s*\n"
        r"|Message\s+from\s+[^\n]+"
        r"|PRODUCT PAGE\b"
        r"|PROMOTION NOTICE\b"
        r"|SERVICE COMPLETION RECORD\b"
        r"|APPLICATION\b"
        r"|REFERENCE LETTER\b"
        r"|COVER LETTER\b"
        r"|RECOMMENDATION LETTER\b"
        r"|JOB POSTING\b"
        r"|Volunteer Opportunities\b"
        r"|Position:\s+[^\n]+"
        r"|Review of\s+[^\n]+"
        r"|REVIEW\b"
        r"|[A-Z][A-Za-z\s]+ Review\b"
        r"|Customer Review\b"
        r"|Customer Feedback\b"
        r"|[A-Z][A-Za-z\s]+ customer review page\b"
        r"|Visitor Survey"
        r"|Survey Results"
        r"|Feedback Report"
        r"|Attendance Report\b"
        r"|[A-Z][A-Za-z\s]+ Attendance Report\b"
        r"|Technology Workshop Feedback Form\b"
        r"|[A-Z][A-Za-z\s]+ Feedback Form\b"
        r"|[A-Z][A-Za-z\s]+ Evaluation Form\b"
        r"|Selection Result\b"
        r"|[A-Za-z0-9\.\-]+\.com\s*\n"
        r"|Reviewer:\s+[^\n]+"
        r"|Stars:\s+[^\n]+"
        r"|Posted by\s+[^\n]+"
        r"|Posted:\s+[^\n]+"
        r"|A second review covered\b"
        r"|[A-Z][a-z]+\s+[A-Z][a-z]+\s+wrote that\b"
        r"|[A-Za-z\s]+ later reviewed\b"
        r"|[A-Z][a-z]+\s+[A-Z][a-z]+\n(?:Northridge|Greenfield|Riverside|[A-Z][A-Za-z\s]+)\s+Workshop Review\b"
        r"|Notice:\s+[^\n]+"
        r"|Announcement:\s+[^\n]+"
        r"|Online Order Confirmation"
        r"|[A-Z][A-Za-z\s]+ Registration Confirmation\b"
        r"|Registration Confirmation\b"
        r"|[A-Z][A-Za-z\s]+ Order Summary\b"
        r"|Order Summary\b"
        r"|[A-Z][A-Za-z\s]+ Enrollment Record\b"
        r"|Enrollment Record\b"
        r"|[A-Z][A-Za-z\s]+ Equipment Training Record\b"
        r"|Equipment Training Record\b"
        r"|Training Record\b"
        r"|[A-Za-z\s]+ record:\n"
        r"|Invoice\s+#"
        r"|Receipt\s+#"
        r"|Memo\b"
        r"|Press Release"
        r"|Facility Guide\b"
        r"|FACILITY USE SCHEDULE\b"
        r"|EVENT PLAN\b"
        r"|Employee Information Guide\b"
        r"|[A-Z][A-Za-z\s]+ Volunteer Feedback Summary\b"
        r"|[A-Z][A-Za-z\s]+ Visitor Feedback Report\b"
        r"|[A-Z][A-Za-z\s]+ Forum\b"
        r"|YOU'RE INVITED!\b"
        r"|INVITATION\b"
        r"|Upcoming Workshops\b"
        r"|Upcoming Events\b"
        r"|Workshop Location Date Time\b"
        r"|[A-Z][A-Za-z\s]+ Schedule\b"
        r"|(?:Festival|Event|Conference|Convention|Exhibition|Activity|Tour|Training) Program\b"
        r"|Issue with\s+[^\n]+"
        r"|Showing search results for:\s+"
        r"|[A-Z][A-Za-z\s]+ is the debut cookbook\b"
        r"|[A-Z\s]{4,}\s*\([A-Za-z0-9\s,\.]+\)[—–-]"
        r"|[A-Z][A-Za-z0-9\s,\'–-]+?\n{1,2}[A-Z\s]{2,}\s*\([A-Za-z0-9\s,\.]+\)[—–-]"
        r"|[A-Z][a-z]+\s+\d{1,2}\s*[—–-]"
        r"|By\s+[A-Z][a-z]+\s+[A-Z][a-z]+,\s+[^\n]+ Staff Writer"
        r"))",
        re.IGNORECASE
    )
    parts = doc_header_pat.split(text)
    if len(parts) > 1:
        valid = _clean_and_merge_documents(parts)
        if len(valid) > 1:
            return valid

    # 9. Check for documents separated by author signature lines:
    sig_pat = re.compile(
        r"(\n(?:--|—|-|\bSincerely,\s*\n[^\n]+|\bRegards,\s*\n[^\n]+|\bBest regards,\s*\n[^\n]+)[^\n]*\n{2,})(?=[A-Z0-9])",
        re.IGNORECASE
    )
    sig_split = sig_pat.split(text)
    if len(sig_split) > 1:
        res = []
        curr = ""
        for token in sig_split:
            if sig_pat.match(token):
                curr += token.strip()
                if curr:
                    res.append(curr.strip())
                curr = ""
            else:
                curr += token
        if curr.strip():
            res.append(curr.strip())
        valid = _clean_and_merge_documents(res)
        if len(valid) > 1:
            return valid

    return [text]


def classify_part1_photo(q: dict) -> str:
    """Accurately classify TOEIC Part 1 photo questions into 4 standard categories:
    1. Tranh một người (Single person)
    2. Tranh nhiều người (Multiple people)
    3. Tranh tả cảnh (Scenery / Landscape)
    4. Tranh tả vật (Objects / Furniture / Still life)
    """
    # QA GN-15: the source photograph shows diners and staff at the counter.
    if (q.get("source_question_id") == "3156abd9-235d-4739-80b7-619917727431"
            and q.get("source_test_id") == "ad6fe276-eb23-49ae-8f9e-f34efed4d24b"):
        return _CLASSIFICATION_LABELS["photo_people"]
    opts = q.get("options") or {}
    if isinstance(opts, dict):
        opts_list = [str(v) for v in opts.values()]
    elif isinstance(opts, list):
        opts_list = [str(v) for v in opts]
    else:
        opts_list = [str(q.get(f"option_{k}")) for k in ["a", "b", "c", "d"] if q.get(f"option_{k}")]

    def clean_opt(text: str) -> str:
        t = text.strip()
        t = re.sub(r"^\([A-Da-d]\)\s*", "", t)
        t = re.sub(r"^[A-Da-d][\.\:]\s*", "", t)
        return t.strip()

    cleaned_opts = [clean_opt(opt) for opt in opts_list]
    opts_text = " ".join(cleaned_opts)
    opts_lower = opts_text.lower()
    trans_text = str(q.get('vietnamese_translation') or '')
    trans_lower = trans_text.lower()
    full_text = f"{opts_lower} {trans_lower}".strip()

    corr = q.get("correct_answer")
    corr_text = ""
    if corr and isinstance(opts, dict):
        corr_text = clean_opt(str(opts.get(corr) or ""))
    elif corr and isinstance(opts, list):
        idx = ord(str(corr).upper()) - ord('A')
        if 0 <= idx < len(opts):
            corr_text = clean_opt(str(opts[idx]))
    corr_lower = corr_text.lower()

    # Human role keywords (singular)
    human_single_pattern = (
        r"\b(man|he|his|him|boy|policeman|businessman|salesman|"
        r"woman|she|her|hers|girl|policewoman|businesswoman|"
        r"person|worker|cashier|chef|cook|driver|doctor|nurse|waiter|waitress|server|"
        r"technician|mechanic|cyclist|painter|photographer|receptionist|speaker|"
        r"presenter|clerk|pharmacist|librarian|instructor|athlete|child|customer|shopper|passenger|commuter|traveler|farmer|"
        r"gardener|shopper|pedestrian|runner|jogger|swimmer|hiker|shoemaker|tailor|artist|musician|performer|officer)\b"
    )

    # Human plural keywords
    human_plural_pattern = (
        r"\b(they|they're|their|theirs|them|people|passengers|pedestrians|diners|spectators|audience|"
        r"tourists|customers|workers|shoppers|dancers|musicians|performers|athletes|"
        r"children|kids|students|couple|cyclists|riders|joggers|rowers|visitors|guests|patrons|"
        r"crowd|staff|crew|team|colleagues|travelers|commuters|attendees|participants|hikers|buyers|sellers|servers)\b"
    )

    # 1. Determine if this photo is a HUMAN photo or a NON-HUMAN photo
    # In TOEIC Part 1, non-human photos often feature a human action as a distractor (e.g. "Some hikers are standing on a bridge").
    # If the correct answer is non-human AND 3 or more options are non-human, it is definitely a non-human photo!
    human_opts_count = 0
    for opt in cleaned_opts:
        opt_l = opt.lower()
        if re.search(human_single_pattern, opt_l) or re.search(human_plural_pattern, opt_l):
            human_opts_count += 1
        elif re.search(r"\bmen\b(?!['’]s)", opt_l) or re.search(r"\bwomen\b(?!['’]s)", opt_l):
            human_opts_count += 1

    corr_has_human = False
    if corr_lower:
        if re.search(human_single_pattern, corr_lower) or re.search(human_plural_pattern, corr_lower):
            corr_has_human = True
        elif re.search(r"\bmen\b(?!['’]s)", corr_lower) or re.search(r"\bwomen\b(?!['’]s)", corr_lower):
            corr_has_human = True

    is_human_photo = (human_opts_count >= 2) or corr_has_human

    if is_human_photo:
        # Check if multiple people
        # A. Plural keywords in options
        has_plural_en = False
        for opt in cleaned_opts:
            opt_l = opt.lower()
            if re.findall(human_plural_pattern, opt_l):
                has_plural_en = True
                break
            if re.search(r"\bmen\b(?!['’]s)", opt_l) or re.search(r"\bwomen\b(?!['’]s)", opt_l):
                has_plural_en = True
                break
            if re.search(r"\b(two|three|four|both)\s+(of\s+them|people|men|women|workers|customers|hikers|passengers|athletes)\b", opt_l):
                has_plural_en = True
                break

        # B. Plural in Vietnamese translation
        has_plural_vi = bool(re.search(
            r"\b(họ|những người|nhiều người|hai người|ba người|bốn người|các hành khách|nhóm người|"
            r"đám đông|khán giả|các thực khách|các nhân viên|các công nhân|các khách hàng|"
            r"hai người đàn ông|hai người phụ nữ|cả hai người|hai người đi bộ)\b", trans_lower
        ))

        # C. Interactions between people
        has_interaction = bool(re.search(
            r"\b(each other|one another|shaking hands|facing each other|talking with each other|"
            r"talking to each other|greeting each other|looking at each other|handing each other|"
            r"standing next to each other|walking together|sitting together|gathered around|"
            r"meeting in|standing in line|waiting in line|"
            r"behind a (man|woman|person|customer)|next to a (man|woman|person|customer)|"
            r"with a (man|woman|person|customer)|to a (man|woman|guest|customer|client|patient)|"
            r"handing a (guest|customer|man|woman|client|patient)|"
            r"serving a (customer|guest|diner|table)|talking to a (customer|clerk|cashier|doctor|waiter|patient)|"
            r"chatting with a (customer|clerk|cashier|friend|colleague)|"
            r"another man|another woman|another person|second person)\b", full_text
        ))

        # D. Both male and female present across options or translation
        has_male_en = bool(re.search(r"\b(man|he|his|him|boy|policeman|businessman|salesman)\b(?!['’]s\s*(clothing|store|wear|department))", opts_lower))
        has_female_en = bool(re.search(r"\b(woman|she|her|hers|girl|policewoman|businesswoman)\b(?!['’]s\s*(clothing|store|wear|department))", opts_lower))
        has_male_vi = bool(re.search(r"\b(người đàn ông|nam giới|ông ấy|anh ấy)\b", trans_lower))
        has_female_vi = bool(re.search(r"\b(người phụ nữ|nữ giới|bà ấy|cô ấy)\b", trans_lower))
        both_genders = (has_male_en and has_female_en) or (has_male_vi and has_female_vi)

        if has_plural_en or has_plural_vi or has_interaction or both_genders:
            return "Tranh nhiều người"
        return "Tranh một người"

    # Non-human photo: Scenery vs Object
    is_scenery = bool(re.search(
        r"\b(intersection|stairway|trees|snow|road|street|warehouse|garden|shore|platform|patio|"
        r"walkway|traffic|canal|harbor|dock|river|mountain|park|beach|"
        r"lake|pier|skyline|fountain|bridge|footbridge|forest|path|pathway|outdoor|outdoors|courtyard)\b",
        full_text
    ))
    has_furniture = bool(re.search(
        r"\b(table|desk|shelf|shelves|counter|sofa|chair|cabinet|drawer|room|office)\b",
        full_text
    ))

    if is_scenery and not has_furniture:
        return "Tranh tả cảnh"
    return "Tranh tả vật"


def _normalize_practice_classification(part_number: int, data_by_level: dict):
    """Fill a stable classification contract for legacy and master rows."""
    if part_number == 1:
        four_levels = {"Level 1": [], "Level 2": [], "Level 3": [], "Level 4": []}
        for level_name, rows in list(data_by_level.items()):
            m = re.search(r"[1-8]", str(level_name))
            lvl_num = int(m.group()) if m else 1
            if lvl_num in (1, 2):
                target = "Level 1"
            elif lvl_num in (3, 4):
                target = "Level 2"
            elif lvl_num in (5, 6):
                target = "Level 3"
            else:
                target = "Level 4"
            for row in rows:
                _hydrate_legacy_source_identity(row, part_number)
                row["level"] = target
                row["difficulty_level"] = int(target[-1])
                photo = classify_part1_photo(row)
                row["photo_type"] = photo
                row["question_type"] = photo
                row["topic"] = photo
                row["section"] = row.get("section") or "listening"
                four_levels[target].append(row)
        data_by_level.clear()
        data_by_level.update(four_levels)
        return

    for level_name, rows in data_by_level.items():
        for row in rows:
            _hydrate_legacy_source_identity(row, part_number)
            if not row.get("level"):
                row["level"] = level_name
            if part_number == 2:
                kind = _canonical_part2_type(row)
                row["question_type"] = kind
                row["topic"] = kind
                row["section"] = row.get("section") or "listening"
            elif part_number in (3, 4):
                row["question_type"] = row.get("question_type") or "Câu hỏi chi tiết"
                row["topic"] = row.get("topic") or row["question_type"]
                row["section"] = row.get("section") or "listening"
            elif part_number == 5:
                kind = _canonical_part5_type(row)
                row["question_type"] = kind
                row["topic"] = kind
                row["section"] = row.get("section") or "reading"
            elif part_number == 6:
                kind = _canonical_part6_type(row)
                row["question_type"] = kind
                row["topic"] = _infer_document_topic(row, part_number) if row.get("topic") else kind
                row["section"] = row.get("section") or "reading"
            elif part_number == 7:
                row["question_type"] = _canonical_part7_type(row)
                row["topic"] = _infer_document_topic(row, part_number)
                row["section"] = _infer_part7_section(row)


def _hydrate_legacy_source_identity(row: dict, part_number: int) -> None:
    """Recover provenance from legacy DauEnglish media paths when it is explicit."""
    if part_number not in (3, 4):
        return
    audio = str(row.get("audio_url") or row.get("local_audio") or "")
    if not audio or row.get("source_test_id"):
        return
    match = re.search(r"/Crack_TOEIC_Vol_(\d+)/Test_(\d+)/", audio, re.IGNORECASE)
    if not match:
        return
    volume, test_number = match.groups()
    row["source_test_id"] = f"dau_crack-toeic-vol-{int(volume)}-test-{int(test_number):02d}"
    source_id = str(row.get("source_question_id") or row.get("id") or "")
    if source_id.startswith("dautoeic_"):
        row["source_question_id"] = source_id.removeprefix("dautoeic_")
    row["source_site"] = row.get("source_site") or "dauenglish"
    row["provenance_method"] = "legacy_audio_path"

def _compute_part_stats(part_number: int, data_by_level: dict):
    by_photo_type = {}
    by_question_type = {}
    by_special_type = {}
    by_topic = {}
    by_level = {}
    by_level_by_topic = {}
    by_level_by_special_type = {}
    by_level_by_photo_type = {}
    by_level_by_question_type = {}

    for lvl_name, qs in data_by_level.items():
        by_level[lvl_name] = len(qs)
        by_level_by_topic[lvl_name] = {}
        by_level_by_special_type[lvl_name] = {}
        by_level_by_photo_type[lvl_name] = {}
        by_level_by_question_type[lvl_name] = {}

        for q in qs:
            pt = q.get("photo_type")
            qt = sanitize_mojibake(q.get("question_type"))
            st = q.get("special_type")
            top = q.get("topic")
            sec = q.get("section")

            if pt:
                by_photo_type[pt] = by_photo_type.get(pt, 0) + 1
                by_level_by_photo_type[lvl_name][pt] = by_level_by_photo_type[lvl_name].get(pt, 0) + 1

            if qt:
                by_question_type[qt] = by_question_type.get(qt, 0) + 1
                by_level_by_question_type[lvl_name][qt] = by_level_by_question_type[lvl_name].get(qt, 0) + 1

            if st and st != "Tiêu chuẩn":
                by_special_type[st] = by_special_type.get(st, 0) + 1
                by_level_by_special_type[lvl_name][st] = by_level_by_special_type[lvl_name].get(st, 0) + 1

            effective_topic = top or pt or qt
            if effective_topic:
                by_topic[effective_topic] = by_topic.get(effective_topic, 0) + 1
                by_level_by_topic[lvl_name][effective_topic] = by_level_by_topic[lvl_name].get(effective_topic, 0) + 1
                if sec and part_number == 7:
                    sec_t_colon = f"{sec}:{effective_topic}"
                    sec_t_under = f"{sec}_{effective_topic}"
                    by_topic[sec_t_colon] = by_topic.get(sec_t_colon, 0) + 1
                    by_topic[sec_t_under] = by_topic.get(sec_t_under, 0) + 1
                    by_level_by_topic[lvl_name][sec_t_colon] = by_level_by_topic[lvl_name].get(sec_t_colon, 0) + 1
                    by_level_by_topic[lvl_name][sec_t_under] = by_level_by_topic[lvl_name].get(sec_t_under, 0) + 1

    return {
        "by_photo_type": by_photo_type,
        "by_question_type": by_question_type,
        "by_special_type": by_special_type,
        "by_topic": by_topic,
        "by_level": by_level,
        "by_level_by_topic": by_level_by_topic,
        "by_level_by_special_type": by_level_by_special_type,
        "by_level_by_photo_type": by_level_by_photo_type,
        "by_level_by_question_type": by_level_by_question_type,
    }


def _listening_row_fingerprint(row: dict) -> tuple:
    """Return the option fingerprint used to detect a reused Part 1 image."""
    options = row.get("options") or {
        key: row.get(f"option_{key.lower()}") for key in "ABCD"
    }
    return tuple(
        " ".join(str(options.get(key) or "").split()).casefold()
        for key in "ABCD"
    )


def _safe_part1_supplement_rows(rows: list) -> list:
    """Drop unverified image collisions from the legacy listening supplement.

    A single source image can legitimately be repeated when the option set is
    identical. It is unsafe when different option fingerprints share that same
    image URL, because the image identity cannot be recovered from question
    number alone. Source-verified master rows are layered afterwards.
    """
    by_image = {}
    for row in rows:
        image = str(row.get("local_image") or row.get("image_url") or "").strip()
        if image:
            by_image.setdefault(image, []).append(row)
    rejected_rows = set()
    for image_rows in by_image.values():
        fingerprints = {_listening_row_fingerprint(row) for row in image_rows}
        if len(fingerprints) < 2:
            continue
        verified = [
            row for row in image_rows
            if row.get("source_site") == "dauenglish"
            and row.get("source_question_id") and row.get("source_test_id")
        ]
        verified_fingerprints = {_listening_row_fingerprint(row) for row in verified}
        if len(verified_fingerprints) == 1:
            trusted_fingerprint = next(iter(verified_fingerprints))
            verified_ids = {id(row) for row in verified}
            rejected_rows.update(
                id(row) for row in image_rows
                if id(row) not in verified_ids or _listening_row_fingerprint(row) != trusted_fingerprint
            )
        else:
            rejected_rows.update(id(row) for row in image_rows)
    return [
        row for row in rows
        if id(row) not in rejected_rows
    ]


def _safe_part1_supplement_levels(levels: dict) -> dict:
    """Quarantine Part 1 image collisions across the complete supplement.

    Legacy rows are split by level before they reach the API, but a reused
    image can occur in two different levels.  Build the collision set from all
    levels first so a wrong photo cannot survive merely because the conflicting
    rows were classified differently.
    """
    safe_rows = _safe_part1_supplement_rows(
        [row for rows in levels.values() for row in rows]
    )
    safe_row_ids = {id(row) for row in safe_rows}
    return {
        level: [
            row for row in rows
            if id(row) in safe_row_ids
        ]
        for level, rows in levels.items()
    }


_UNVERIFIED_PART1_MEDIA_IDS = {
    # Legacy row has no source identity and its Study4 photo was visually
    # confirmed to disagree with the answer options. Keep it out until the
    # exact source question/media pair is acquired.
    "dau_crack-toeic-vol-2-test-10_3",
}


def _drop_unverified_part1_rows(rows: list) -> list:
    def is_cross_source_photo(row):
        image = str(row.get("local_image") or row.get("image_url") or row.get("image") or "").replace("\\", "/").lower()
        if "/study4/" not in image:
            return False
        source = str(row.get("source_site") or row.get("site") or "").lower()
        identities = [str(row.get(key) or "").lower() for key in ("id", "test_id", "source_test_id")]
        audio = str(row.get("local_audio") or row.get("audio_url") or row.get("source_audio_url") or "").replace("\\", "/").lower()
        # A unique unrelated photo evades the duplicate-image guard. UUID IDs
        # from the legacy supplement still identify Dau via test/audio origin.
        return (
            source in ("dauenglish", "dautoeic")
            or any(value.startswith(("dau_", "dautoeic_")) for value in identities)
            or "/dautoeic_media/" in audio or "/dautoeic/" in audio
            or "/toeic_master_bank/dauenglish/" in audio
        )

    return [
        row for row in rows
        if (str(row.get("id") or "") not in _UNVERIFIED_PART1_MEDIA_IDS or row.get("_part1_source_binding_verified"))
        and not is_cross_source_photo(row)
    ]


def _apply_part1_source_bindings(levels: dict) -> dict:
    """Overlay an exact legacy tuple only with its hash-verified source media."""
    file = PRACTICE_DIR / "part1_source_bindings.json"
    try:
        payload = json.loads(file.read_text(encoding="utf-8")) if file.is_file() else {}
    except (OSError, ValueError):
        payload = {}
    if not isinstance(payload, dict):
        payload = {}
    bindings = payload.get("bindings", {}) if payload.get("version") == 1 else {}
    if not isinstance(bindings, dict):
        bindings = {}
    required = {"part", "question_number", "options", "correct_answer", "audio_url", "local_audio", "image_url", "local_image", "test_id"}
    allowed = {"audio_url", "local_audio", "image_url", "local_image", "test_id", "source_site", "source_test_id", "source_question_id", "source_audio_url", "source_image_url", "legacy_test_id", "part1_source_binding"}
    hashes = {}

    def matches_file(url, digest):
        if not isinstance(url, str) or not isinstance(digest, str) or not re.fullmatch(r"[0-9a-f]{64}", digest):
            return False
        if _resolve_local_media(url) != url:
            return False
        for prefix, root in (("/media/", DATA_DIR / "media"), ("/dautoeic_media/", DATA_DIR / "dautoeic"), ("/data/", DATA_DIR)):
            if url.startswith(prefix):
                path = (root / unquote(url[len(prefix):].split("?", 1)[0])).resolve()
                try:
                    if not path.is_relative_to(root.resolve()) or not path.is_file():
                        return False
                    if path not in hashes:
                        hashes[path] = hashlib.sha256(path.read_bytes()).hexdigest()
                    return hashes[path] == digest
                except OSError:
                    return False
        return False

    result = {}
    for level, rows in levels.items():
        result[level] = []
        for original in rows:
            row = {key: value for key, value in original.items() if key != "_part1_source_binding_verified"}
            candidates = bindings.get(str(row.get("id") or ""), [])
            valid = []
            for binding in candidates if isinstance(candidates, list) else []:
                if not isinstance(binding, dict):
                    continue
                expected, replacement = binding.get("expected"), binding.get("replacement")
                if not isinstance(expected, dict) or not isinstance(replacement, dict) or not required <= expected.keys():
                    continue
                if expected["part"] != 1 or any(row.get(key) != value for key, value in expected.items()):
                    continue
                proof = replacement.get("part1_source_binding") or {}
                if not isinstance(proof, dict) or proof.get("type") != "crawler_raw_question_exact_manifest":
                    continue
                if replacement.get("source_site", "dauenglish") != "dauenglish":
                    continue
                if not proof.get("source_question_id") or not proof.get("source_test_id") or any(replacement.get(key) != proof[key] for key in ("source_question_id", "source_test_id")):
                    continue
                if replacement.get("audio_url") != replacement.get("local_audio") or replacement.get("image_url") != replacement.get("local_image"):
                    continue
                if matches_file(replacement.get("audio_url"), proof.get("audio_sha256")) and matches_file(replacement.get("image_url"), proof.get("image_sha256")):
                    valid.append(replacement)
            if len(valid) == 1:
                row.update({key: value for key, value in valid[0].items() if key in allowed})
                row["_part1_source_binding_verified"] = True
            result[level].append(row)
    return result


def _is_remote_media(value: str) -> bool:
    return str(value or "").strip().lower().startswith(("http://", "https://"))


def _resolve_local_media(value: str) -> str:
    resolved = resolve_media_url(value) if value else ""
    return "" if _is_remote_media(resolved) else resolved

def _append_listening_supplement(part_number: int, levels: dict):
    supplement = PRACTICE_DIR / "listening_supplement.json"
    if not supplement.is_file():
        return
    try:
        extra_levels = _load_practice_supplement(supplement, part_number)
    except (ValueError, OSError):
        return
    if part_number == 1:
        extra_levels = _safe_part1_supplement_levels(_apply_part1_source_bindings(extra_levels))
    seen = {str(q["id"]) for rows in levels.values() for q in rows if q.get("id")}
    for level, rows in extra_levels.items():
        groups = {}
        for q in rows:
            groups.setdefault(q.get("passage_id") or q["id"], []).append(q)
        for group in groups.values():
            ids = {str(q["id"]) for q in group}
            if len(group) != len(ids) or len(ids) != (3 if part_number >= 3 else 1) or ids & seen:
                continue
            audio = group[0]["audio_url"]
            if (not audio or not _resolve_local_media(audio)
                    or any(q["audio_url"] != audio for q in group)):
                continue
            if part_number == 1:
                image = group[0]["image_url"]
                if not image or not _resolve_local_media(image):
                    continue
            levels.setdefault(level, []).extend(group)
            seen.update(ids)


def _append_missing_audio_reading_supplement(part_number: int, levels: dict):
    """Feed valid Part 5-7 reading questions from audio-missing mock tests (e.g. study4_*) into Practice."""
    if part_number not in (5, 6, 7) or not MOCK_TESTS_DIR.is_dir():
        return
    if PRACTICE_DIR.parent != WEB_READY_DIR and MOCK_TESTS_DIR.parent == WEB_READY_DIR:
        return
    seen_ids = {str(q.get("id")) for rows in levels.values() for q in rows if q.get("id")}
    seen_fps = {
        fp for rows in levels.values() for q in rows
        for fp in [_practice_row_fingerprint(q, part_number)] if fp
    }

    for mf in sorted(MOCK_TESTS_DIR.glob("study4_*.json")):
        try:
            d = json.loads(mf.read_text(encoding="utf-8"))
        except Exception:
            continue
        raw_qs = d.get("questions", [])
        # Skip mock tests whose Listening questions DO have valid local audio (served in Mock Tests)
        l_qs = [q for q in raw_qs if q.get("part") in (1, 2, 3, 4)]
        if not l_qs or all(_resolve_local_media(q.get("local_audio") or q.get("audio_url") or q.get("audio") or "") for q in l_qs):
            continue

        passages_map = {}
        for ps in d.get("passages", []):
            if isinstance(ps, dict) and ps.get("id") is not None:
                passages_map[ps["id"]] = ps.get("passage_text") or ps.get("text") or ""

        test_id = str((d.get("meta") or {}).get("id") or mf.stem)
        for q in raw_qs:
            if q.get("part") != part_number:
                continue
            opts = q.get("options") or {
                k: (q.get(f"option_{k.lower()}") or "") for k in "ABCD"
            }
            if any(not str(opts.get(k) or "").strip() for k in "ABCD"):
                continue
            corr = str(q.get("correct_answer") or q.get("answer") or "").strip().upper()
            if corr not in ("A", "B", "C", "D"):
                continue
            q_text = str(q.get("question_text") or q.get("question") or "").strip()
            p_text = str(q.get("passage_text") or passages_map.get(q.get("passage_id")) or "").strip()
            if part_number in (6, 7) and len(p_text) < 40:
                continue
            if part_number == 5 and len(q_text) < 10:
                continue

            qid = str(q.get("id") or f"study4_reading_{test_id}_p{part_number}_q{q.get('question_number', '')}")
            if qid in seen_ids:
                continue

            row = {
                "id": qid,
                "part": part_number,
                "test_id": test_id,
                "question_number": q.get("question_number"),
                "passage_id": f"{test_id}_{q.get('passage_id')}" if q.get("passage_id") is not None else None,
                "question_text": q_text,
                "passage_text": p_text,
                "options": {k: str(opts[k]).strip() for k in "ABCD"},
                "correct_answer": corr,
                "explanation": q.get("explanation") or q.get("explanation_vi") or "",
                "vietnamese_translation": q.get("vietnamese_translation") or "",
                "topic": q.get("topic") or "Chung",
                "level": "Level 2",
                "source_site": "study4_reading",
            }
            fp = _practice_row_fingerprint(row, part_number)
            if fp and fp in seen_fps:
                continue
            seen_ids.add(qid)
            if fp:
                seen_fps.add(fp)
            levels.setdefault("Level 2", []).append(row)


def _append_reading_supplement(part_number: int, levels: dict):
    supplement = PRACTICE_DIR / "reading_supplement.json"
    if not supplement.is_file():
        return
    try:
        extra = _load_practice_supplement(supplement, part_number)
    except (ValueError, OSError):
        return
    seen = {str(q.get("id")) for rows in levels.values() for q in rows if q.get("id")}
    for level, rows in extra.items():
        for q in rows:
            qid = str(q.get("id") or "")
            if not qid or qid in seen:
                continue
            options = q.get("options") or {}
            if q.get("correct_answer") not in "ABCD" or any(not options.get(k) for k in "ABCD"):
                continue
            levels.setdefault(level, []).append(q)
            seen.add(qid)


def _practice_row_fingerprint(row: dict, part_number: int):
    # Parts 1 & 2 deduplication is already strictly enforced by ID, single-question
    # audio URL, and verified image hashes. Their options are generic letters/labels,
    # so text-based fingerprints must NOT be used to prevent dropping valid questions.
    if part_number in (1, 2):
        return None

    txt = " ".join(str(row.get("question_text") or row.get("prompt") or "").split()).casefold()
    options = row.get("options") or {
        key: row.get(f"option_{key.lower()}") for key in "ABCD"
    }
    opts = tuple(
        (key, " ".join(str(options.get(key) or "").split()).casefold())
        for key in sorted(options.keys())
        if key in "ABCD" and str(options.get(key) or "").strip()
    )

    if part_number in (3, 4):
        # In Part 3 and 4, standard questions (e.g. "Where does the conversation take place?")
        # occur across many distinct conversations. Only questions sharing the same audio
        # and prompt/options are considered content duplicates.
        aud = str(row.get("audio_url") or row.get("local_audio") or "").strip()
        if not aud:
            return None
        return (aud, txt, opts)

    if part_number in (6, 7):
        # In Part 6 and 7, passages must have significant text to prevent blank/generic collisions
        pas = " ".join(str(row.get("passage_text") or row.get("passage") or "").split()).casefold()
        if len(pas) < 50:
            return None
        return (pas[:100], txt, opts)

    # Part 5: Only match full sentences (> 20 chars) with complete 4 options
    if part_number == 5:
        if len(txt) < 20 or len(opts) < 4:
            return None
        return (txt, opts)

    return None


def _append_master_practice(part_number: int, levels: dict):
    file = PRACTICE_DIR / "master_practice_supplement.json"
    if not file.is_file():
        return
    try:
        extra = _load_practice_supplement(file, part_number)
    except (ValueError, OSError):
        return
    accepted = {}
    for level, rows in extra.items():
        if not re.fullmatch(r"Level [1-8]", level):
            continue
        groups = {}
        for q in rows:
            if q.get("source_site") not in ("dauenglish", "tooich") or part_number == 1 and q.get("source_site") == "tooich":
                continue
            groups.setdefault(q.get("passage_id") or str(q.get("id")), []).append(q)
        for group in groups.values():
            ids = {str(q.get("id") or "") for q in group}
            if "" in ids or len(ids) != len(group) or part_number in (3, 4, 6) and len(group) != (4 if part_number == 6 else 3):
                continue
            if any(q.get("correct_answer") not in (q.get("options") or {}) or len(q.get("options") or {}) < (3 if part_number == 2 else 4) for q in group):
                continue
            if part_number <= 4 and any(not q.get("audio_url") or not _resolve_local_media(q["audio_url"]) for q in group):
                continue
            if part_number in (3, 4) and len({q["audio_url"] for q in group}) != 1:
                continue
            if part_number == 1 and any(not q.get("image_url") or not _resolve_local_media(q["image_url"]) for q in group):
                continue
            for q in group:
                accepted[str(q["id"])] = (level, q)
    replaced_ids = set()
    verified_contents = set()
    verified_audios = set()

    for _, q in accepted.values():
        qid = str(q.get("id") or "")
        bare = qid.removeprefix("dautoeic_")
        replaced_ids.add(qid)
        replaced_ids.add(bare)
        replaced_ids.add(f"dautoeic_{bare}")

        proofs = q.get("legacy_alias_proofs") or {}
        for alias in q.get("replaces_practice_ids") or []:
            if proofs.get(str(alias)) in ("legacy_mock_source_question_id", "source_audio_object"):
                replaced_ids.add(str(alias))

        tid = q.get("source_test_id") or q.get("test_id")
        qnum = q.get("question_number") or q.get("source_question_id")
        if tid and qnum:
            replaced_ids.add(f"{tid}_{part_number}_{qnum}")
            replaced_ids.add(f"{tid}_{qnum}")
            replaced_ids.add(f"tooich_{tid}_{qnum}")
            replaced_ids.add(f"tooich_{tid}_{tid}_{qnum}")

        aud = str(q.get("audio_url") or "").strip()
        if aud:
            verified_audios.add(aud)

        fp = _practice_row_fingerprint(q, part_number)
        if fp:
            verified_contents.add(fp)

    verified_part1_images = {
        str(q.get("image_url") or "").strip(): _listening_row_fingerprint(q)
        for _, q in accepted.values()
        if part_number == 1 and q.get("image_url")
    }

    seen_ids = set(replaced_ids)
    seen_contents = set(verified_contents)
    seen_audios = set(verified_audios)

    for level in list(levels.keys()):
        cleaned_rows = []
        for q in levels[level]:
            qid = str(q.get("id") or "")
            bare = qid.removeprefix("dautoeic_")
            if qid in seen_ids or bare in seen_ids or f"dautoeic_{bare}" in seen_ids:
                continue
            aud = str(q.get("audio_url") or q.get("local_audio") or "").strip()
            if part_number in (1, 2) and aud and aud in seen_audios:
                continue
            fp = _practice_row_fingerprint(q, part_number)
            if fp and fp in seen_contents:
                continue
            if part_number == 1:
                img = str(q.get("image_url") or "").strip()
                if img in verified_part1_images and _listening_row_fingerprint(q) != verified_part1_images[img]:
                    continue
            seen_ids.add(qid)
            seen_ids.add(bare)
            seen_ids.add(f"dautoeic_{bare}")
            if fp:
                seen_contents.add(fp)
            if part_number in (1, 2) and aud:
                seen_audios.add(aud)
            cleaned_rows.append(q)
        levels[level] = cleaned_rows

    for level, q in accepted.values():
        levels.setdefault(level, []).append(q)


def invalidate_part_cache(part_number: int) -> None:
    with _part_cache_locks.get(part_number, _cache_lock):
        _part_practice_cache.pop(part_number, None)
        _part_stats_cache.pop(part_number, None)


def get_cached_part_practice(part_number: int):
    with _part_cache_locks.get(part_number, _cache_lock):
        # A regenerated supplement should be visible without restarting the service.
        stamps = []
        source_names = [f"part{part_number}_practice.json", "listening_supplement.json" if part_number <= 4 else "reading_supplement.json", "master_practice_supplement.json"]
        if part_number == 1:
            source_names.append("part1_source_bindings.json")
        for name in source_names:
            file = PRACTICE_DIR / name
            try:
                stat = file.stat()
                stamps.append((stat.st_mtime_ns, stat.st_size))
            except FileNotFoundError:
                stamps.append(None)
        cached = _part_practice_cache.get(part_number)
        if cached is not None and cached.get("_practice_sources_stamp") != stamps:
            _part_practice_cache.pop(part_number, None)
            _part_stats_cache.pop(part_number, None)
        if part_number not in _part_practice_cache:
            part_file = PRACTICE_DIR / f"part{part_number}_practice.json"
            if not part_file.exists():
                return None
            try:
                data = json.loads(part_file.read_text(encoding="utf-8"))
            except (ValueError, OSError):
                return None
            if part_number in [1, 2, 3, 4]:
                cleaned_dbl = {}
                base_levels = data.get("data_by_level", {})
                if part_number == 1:
                    base_levels = _safe_part1_supplement_levels(_apply_part1_source_bindings(base_levels))
                for lvl, qs in base_levels.items():
                    if part_number == 1:
                        qs = _drop_unverified_part1_rows(qs)
                    valid_qs = []
                    for q in qs:
                        aud = q.get("local_audio") or q.get("audio_url") or q.get("audio") or q.get("sound") or ""
                        res_aud = _resolve_local_media(aud)
                        if part_number == 1:
                            resolved_img = _resolve_local_media(q.get("local_image") or q.get("image_url") or q.get("image") or "")
                            if not resolved_img:
                                continue
                        if res_aud:
                            valid_qs.append(q)
                    cleaned_dbl[lvl] = valid_qs
                _append_listening_supplement(part_number, cleaned_dbl)
                if part_number == 1:
                    cleaned_dbl = _safe_part1_supplement_levels(cleaned_dbl)
                    for level in cleaned_dbl:
                        cleaned_dbl[level] = _drop_unverified_part1_rows(cleaned_dbl[level])
                data["data_by_level"] = cleaned_dbl
            elif part_number in [5, 6, 7]:
                _append_reading_supplement(part_number, data.setdefault("data_by_level", {}))
                _append_missing_audio_reading_supplement(part_number, data.setdefault("data_by_level", {}))
            _append_master_practice(part_number, data.setdefault("data_by_level", {}))
            if part_number == 1:
                data["data_by_level"] = {
                    level: _drop_unverified_part1_rows(rows)
                    for level, rows in data["data_by_level"].items()
                }
            _normalize_practice_classification(part_number, data.setdefault("data_by_level", {}))
            data["_practice_sources_stamp"] = stamps
            data["_practice_response_revision"] = object()
            _part_practice_cache[part_number] = data
            levels = data["data_by_level"]
            stats = _compute_part_stats(part_number, levels)
            if part_number in (6, 7):
                questions = [question for rows in levels.values() for question in rows]
                stats["all_passages"] = _expand_complete_passages(questions, questions)
            _part_stats_cache[part_number] = stats
        return _part_practice_cache[part_number]

def _is_whole_test_audio(raw_aud: str) -> bool:
    if not raw_aud:
        return True
    s = str(raw_aud).lower().strip()
    if any(x in s for x in ["economy_toeic", "sample_toeic", "new_real_toeic"]):
        return True
    bname = os.path.basename(s.split("?")[0])
    if re.match(r"^\d+(-\d+)?\.(mp3|wav|ogg|m4a)$", bname):
        return False
    if "/audio/" in s and re.search(r"\d+\.(mp3|wav|ogg|m4a)$", bname):
        return False
    return "test" in bname

def _is_placeholder_image(raw_img: str) -> bool:
    if not raw_img:
        return True
    bname = os.path.basename(str(raw_img).split("?")[0]).lower()
    return "blank" in bname or bname in ["test.png", "test.jpg", "placeholder.png", "cover.png"]


def _passage_group_key(q: dict) -> str:
    pid = str(q.get("passage_id") or "").strip()
    if pid:
        return f"pid:{pid}"
    ptext = re.sub(r"\s+", " ", str(q.get("passage_text") or "")).strip()
    if ptext:
        return f"text:{ptext}"
    return f"id:{q.get('id') or id(q)}"


def _expand_complete_passages(matched_qs: list, pool_qs: list) -> list:
    if not matched_qs:
        return []
    grouped: dict[str, list] = {}
    for row in pool_qs:
        grouped.setdefault(_passage_group_key(row), []).append(row)
    expanded = []
    seen_keys = set()
    for row in matched_qs:
        pkey = _passage_group_key(row)
        if pkey in seen_keys:
            continue
        seen_keys.add(pkey)
        expanded.extend(grouped.get(pkey) or [row])
    return expanded


# 1. Practice by Part (Parts 1 to 7)
@router.get("/part/{part_number}")
def get_practice_part_response(
    request: Request,
    part_number: int,
    level: Optional[str] = Query(None),
    category: Optional[str] = Query(None),
    section: Optional[str] = Query(None),
    special_type: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    limit: int = Query(5000, ge=1, le=5000),
    metadata_only: bool = False,
    compact: bool = False,
    user: Optional[models.User] = Depends(get_current_user_optional),
):
    if not metadata_only and user is None:
        raise HTTPException(status_code=401, detail="Đăng nhập để tải câu hỏi luyện tập.",
                            headers={"WWW-Authenticate": "Bearer"})
    with _part_cache_locks.get(part_number, _cache_lock):
        data = get_cached_part_practice(part_number)
        if not data:
            raise HTTPException(status_code=404, detail=f"Không tìm thấy dữ liệu cho Part {part_number}")
        stats = _part_stats_cache.get(part_number)

    has_vip = not metadata_only and is_user_vip_active(user)
    accepts_gzip = (
        "range" not in request.headers
        and _accepts_practice_gzip(request.headers.get("accept-encoding", ""))
    )
    revision = data.get("_practice_response_revision")
    key = (part_number, revision, level, category, section, special_type, page, limit,
           has_vip, accepts_gzip, metadata_only, compact)

    def render():
        payload = get_practice_by_part(
            part_number, level, category, section, special_type, page, limit,
            _snapshot=(data, stats), _vip_access=has_vip, _metadata_only=metadata_only,
            _include_answers=False,
        )
        if compact and not metadata_only:
            payload = compact_practice_payload(payload)
        body = JSONResponse(public_media_payload(payload)).body
        compressed = accepts_gzip and len(body) >= 1000
        return (gzip.compress(body, compresslevel=5, mtime=0) if compressed else body, compressed)

    if revision is not None and all(value is None or len(value) <= 128 for value in (level, category, section, special_type)):
        body, compressed = _cached_practice_response(key, render)
    else:
        body, compressed = render()
    headers = {"Cache-Control": "private, no-store", "Vary": "Accept-Encoding"}
    if compressed:
        headers["Content-Encoding"] = "gzip"
    request.scope["toeic.practice_encoding_selected"] = True
    return Response(body, media_type="application/json", headers=headers)


def _accepts_practice_gzip(header: str) -> bool:
    qualities = {}
    for entry in header.split(","):
        coding, *params = entry.lower().split(";")
        quality = 1.0
        for param in params:
            name, _, value = param.partition("=")
            if name.strip() == "q":
                try:
                    quality = float(value)
                except ValueError:
                    quality = 0.0
        coding = coding.strip()
        qualities[coding] = max(qualities.get(coding, 0.0), quality if 0 <= quality <= 1 else 0.0)
    return qualities.get("gzip", qualities.get("*", 0.0)) > 0


def _cached_practice_response(key, render):
    global _practice_response_bytes

    def lookup():
        with _practice_response_lock:
            hit = _practice_response_cache.get(key)
            if hit is not None:
                _practice_response_cache.move_to_end(key)
            return hit

    hit = lookup()
    if hit is not None:
        return hit
    # Concurrent requests for the same query reuse one render and compression.
    with _practice_render_locks[hash(key) % len(_practice_render_locks)]:
        hit = lookup()
        if hit is not None:
            return hit
        response = render()
        size = len(response[0])
        if size <= _PRACTICE_RESPONSE_BUDGET:
            with _practice_response_lock:
                while (
                    _practice_response_bytes + size > _PRACTICE_RESPONSE_BUDGET
                    or len(_practice_response_cache) >= _PRACTICE_RESPONSE_LIMIT
                ):
                    _, (body, _) = _practice_response_cache.popitem(last=False)
                    _practice_response_bytes -= len(body)
                _practice_response_cache[key] = response
                _practice_response_bytes += size
        return response


def _advanced_practice_level(level: str | None) -> bool:
    return bool(level) and any(int(number) >= 3 for number in re.findall(r"\d+", level))


def get_practice_by_part(
    part_number: int,
    level: Optional[str] = Query(None),
    category: Optional[str] = Query(None),
    section: Optional[str] = Query(None),
    special_type: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    limit: int = Query(20000, ge=1, le=50000),
    user: Optional[models.User] = Depends(get_current_user_optional),
    *,
    _snapshot=None,
    _vip_access: bool | None = None,
    _metadata_only: bool = False,
    _include_answers: bool = True,
):
    if not isinstance(level, str):
        level = None
    if not isinstance(category, str):
        category = None
    if not isinstance(section, str):
        section = None
    if not isinstance(special_type, str):
        special_type = None
    if not isinstance(page, int):
        page = 1
    if not isinstance(limit, int):
        limit = 20000

    if _snapshot is None:
        with _part_cache_locks.get(part_number, _cache_lock):
            data = get_cached_part_practice(part_number)
            if not data:
                raise HTTPException(status_code=404, detail=f"Không tìm thấy dữ liệu cho Part {part_number}")
            stats = _part_stats_cache.get(part_number)
    else:
        data, stats = _snapshot
    data_by_level = data.get("data_by_level", {})
    stats = stats or _compute_part_stats(part_number, data_by_level)
    by_photo_type = stats["by_photo_type"]
    by_question_type = stats["by_question_type"]
    by_special_type = stats["by_special_type"]
    by_topic = stats["by_topic"]
    by_level = stats["by_level"]
    by_level_by_topic = stats["by_level_by_topic"]
    by_level_by_special_type = stats["by_level_by_special_type"]
    by_level_by_photo_type = stats["by_level_by_photo_type"]
    by_level_by_question_type = stats["by_level_by_question_type"]

    vip_access = _vip_access if _vip_access is not None else is_user_vip_active(user)
    advanced_request = _advanced_practice_level(level)
    restricted_catalog = not _metadata_only and not vip_access and not advanced_request
    if restricted_catalog:
        data_by_level = {key: rows for key, rows in data_by_level.items() if not _advanced_practice_level(key)}

    all_qs = []
    if level and level != "all":
        level_parts = [lv.strip() for lv in str(level).split(",") if lv.strip()]
        seen_q_ids = set()
        for single_lvl in level_parts:
            norm_lvl = single_lvl if "Level" in single_lvl else f"Level {single_lvl}"
            if part_number == 1 and norm_lvl not in data_by_level:
                m = re.search(r'\d+', str(single_lvl))
                if m:
                    d = int(m.group(0))
                    mapped_lvl = f"Level {max(1, min(4, (d + 1) // 2))}"
                    if mapped_lvl in data_by_level:
                        norm_lvl = mapped_lvl
            matched_qs = data_by_level.get(norm_lvl, [])
            if not matched_qs:
                for k, v in data_by_level.items():
                    if single_lvl.lower() in k.lower() or k.lower() in single_lvl.lower():
                        matched_qs = v
                        break
            if not matched_qs:
                m = re.search(r'\d+', str(single_lvl))
                if m:
                    digit = m.group(0)
                    for k, v in data_by_level.items():
                        if f'level {digit}'.lower() in k.lower() or f'{digit}' == k.strip():
                            matched_qs = v
                            break
            for item in matched_qs:
                qid = item.get("id") if isinstance(item, dict) else id(item)
                dedup_key = f"{qid}" if qid is not None else id(item)
                if dedup_key not in seen_q_ids:
                    seen_q_ids.add(dedup_key)
                    all_qs.append(item)
    else:
        for lvl_list in data_by_level.values():
            all_qs.extend(lvl_list)

    import unicodedata

    # Filter by section if specified (normalizing English & Vietnamese section names)
    if section and section != "all":
        sec_raw = unicodedata.normalize('NFC', section).strip().lower()
        sec_norm = {
            "đoạn đơn": "single", "doan don": "single", "single": "single",
            "đoạn kép": "double", "doan kep": "double", "double": "double",
            "đoạn ba": "triple", "doan ba": "triple", "triple": "triple"
        }.get(sec_raw, sec_raw)
        all_qs = [
            q for q in all_qs
            if unicodedata.normalize('NFC', str(q.get("section") or "")).strip().lower() == sec_norm
        ]

    # Filter by special_type if specified
    if special_type and special_type != "all":
        st_norm = unicodedata.normalize('NFC', special_type).strip().lower()
        all_qs = [
            q for q in all_qs
            if unicodedata.normalize('NFC', str(q.get("special_type") or "")).strip().lower() == st_norm
        ]

    # Filter by category/topic/question_type/photo_type if specified
    if category and category != "all":
        c_norm = unicodedata.normalize('NFC', category).strip().lower()
        req_sec = None
        req_cat = c_norm
        if ":" in c_norm:
            parts = c_norm.split(":", 1)
            req_sec = parts[0].strip()
            req_cat = parts[1].strip()
        elif c_norm.startswith(("single_", "double_", "triple_")):
            parts = c_norm.split("_", 1)
            req_sec = parts[0].strip()
            req_cat = parts[1].strip()

        exact_filtered = []
        for q in all_qs:
            q_top = unicodedata.normalize('NFC', str(q.get("topic") or "")).strip().lower()
            q_pt = unicodedata.normalize('NFC', str(q.get("photo_type") or "")).strip().lower()
            q_qt = unicodedata.normalize('NFC', str(q.get("question_type") or "")).strip().lower()
            q_st = unicodedata.normalize('NFC', str(q.get("special_type") or "")).strip().lower()
            q_sec = unicodedata.normalize('NFC', str(q.get("section") or "")).strip().lower()

            if req_sec and q_sec and q_sec != req_sec:
                continue

            if req_cat in [q_top, q_pt, q_qt, q_st]:
                exact_filtered.append(q)

        if exact_filtered:
            all_qs = exact_filtered
        else:
            sub_filtered = []
            for q in all_qs:
                q_top = unicodedata.normalize('NFC', str(q.get("topic") or "")).strip().lower()
                q_pt = unicodedata.normalize('NFC', str(q.get("photo_type") or "")).strip().lower()
                q_qt = unicodedata.normalize('NFC', str(q.get("question_type") or "")).strip().lower()
                q_st = unicodedata.normalize('NFC', str(q.get("special_type") or "")).strip().lower()
                q_sec = unicodedata.normalize('NFC', str(q.get("section") or "")).strip().lower()

                if req_sec and q_sec and q_sec != req_sec:
                    continue

                if (req_cat in q_top or req_cat in q_qt or req_cat in q_st or req_cat in q_pt):
                    sub_filtered.append(q)
            if sub_filtered:
                all_qs = sub_filtered

    # Passage-based parts (especially Part 6 & 7, and Part 3/4 category practice)
    # must always keep every sibling question belonging to a matched passage together,
    # otherwise filtering by per-question category/topic leaves 1 orphan blank/question.
    if part_number in (6, 7) or (
        part_number in (3, 4)
        and category
        and category != "all"
        and not (special_type and special_type != "all")
    ):
        all_passages = stats.get("all_passages")
        if not restricted_catalog and all_passages is not None and all(value in (None, "", "all") for value in (level, section, special_type, category)):
            all_qs = all_passages
        else:
            all_db_qs = [q for lvl_list in data_by_level.values() for q in lvl_list]
            all_qs = _expand_complete_passages(all_qs, all_db_qs)

    if advanced_request and not vip_access:
        if page > 1:
            raise HTTPException(
                status_code=403,
                detail="Gói Thường và khách chỉ được xem tối đa 5 câu mẫu ở Level 3 & 4. Nâng cấp VIP Pro để mở khóa toàn bộ!"
            )
        limit = min(limit, 5)
    start = (page - 1) * limit
    end = start + limit
    if part_number in [3, 4, 6, 7]:
        # Each page starts after the preceding complete passage group.
        start = 0
        for page_index in range(page):
            end = min(start + limit, len(all_qs))
            if end > start:
                last_key = _passage_group_key(all_qs[end - 1])
                has_group_identity = not last_key.startswith("id:")
                while has_group_identity and end < len(all_qs) and _passage_group_key(all_qs[end]) == last_key:
                    end += 1
            if page_index == page - 1:
                break
            start = end
            if start >= len(all_qs):
                break
    paged = [] if _metadata_only else all_qs[start:end]

    formatted = []
    for idx, q in enumerate(paged):
        opts = q.get("options") or {}
        if not opts or not any(opts.values()):
            opts = {
                "A": q.get("option_a", "") or "",
                "B": q.get("option_b", "") or "",
                "C": q.get("option_c", "") or "",
            }
            if part_number != 2:
                opts["D"] = q.get("option_d", "") or ""

        vocab_parsed = []
        raw_vocab = q.get("vocabulary") or q.get("tu_vung") or q.get("key_vocab")
        if raw_vocab:
            if isinstance(raw_vocab, str):
                try:
                    pv = json.loads(raw_vocab)
                    vocab_parsed = pv.get("vocabulary", [])
                except Exception as exc:
                    logger.warning("Practice fallback failed (line 1548): %s", exc)
            elif isinstance(raw_vocab, dict):
                vocab_parsed = raw_vocab.get("vocabulary", [])
            elif isinstance(raw_vocab, list):
                vocab_parsed = raw_vocab

        vocab_items = []
        for v in vocab_parsed:
            if isinstance(v, dict):
                # Practice source files use several equivalent vocabulary
                # schemas. Keep the source text/meaning when the canonical
                # fields are absent so the UI can render legacy Part 5-7
                # vocabulary instead of receiving empty chips.
                vocab_items.append({
                    "word": v.get("word") or v.get("lemma") or v.get("surface") or v.get("text") or "",
                    "meaning": v.get("meaning_vi") or v.get("meaning") or v.get("vi") or "",
                    "ipa": v.get("ipa_us") or v.get("ipa") or "",
                    "example": v.get("example_en") or "",
                    "example_vi": v.get("example_vi") or ""
                })
        vocab_items = [item for item in vocab_items if item["word"].strip()]

        ans = (q.get("correct_answer") or "A").strip()
        raw_expl = q.get("explanation") or q.get("explanation_vi") or ""
        evidence_text = q.get("evidence") or ""
        evidence_vi_text = q.get("evidence_vi") or ""
        if isinstance(raw_expl, dict):
            parts = []
            if raw_expl.get("correctReason"):
                parts.append(raw_expl["correctReason"])
            if raw_expl.get("evidenceVi"):
                parts.append(f"Dẫn chứng: {raw_expl['evidenceVi']}")
            traps = raw_expl.get("traps")
            if isinstance(traps, dict) and traps:
                trap_str = "\n".join([f"• Bẫy ({k}): {v}" for k, v in traps.items()])
                parts.append(f"Phân tích bẫy:\n{trap_str}")
            explanation_text = "\n\n".join(parts) if parts else ""
            if not evidence_text and raw_expl.get("evidence"):
                evidence_text = raw_expl.get("evidence")
            if not evidence_vi_text and raw_expl.get("evidenceVi"):
                evidence_vi_text = raw_expl.get("evidenceVi")
        else:
            explanation_text = str(raw_expl or "")

        translation_text = q.get("vietnamese_translation") or ""
        if not explanation_text:
            explanation_text = f"Đáp án đúng là ({ans})." + (f"\n{translation_text}" if translation_text else "")

        test_id = q.get("test_id")
        q_num = q.get("question_number")
        q_id = q.get("id")

        raw_img = q.get("local_image") or q.get("image_url") or q.get("image") or ""
        if part_number in [5, 6, 7]:
            raw_aud = ""
        else:
            raw_aud = q.get("local_audio") or q.get("audio_url") or q.get("audio") or q.get("sound") or ""
        if not raw_img and test_id and q_num and part_number == 1:
            for ext in ["png", "jpg", "jpeg", "webp"]:
                cand_disk_img = DATA_DIR / "media" / "tooich" / str(test_id) / f"part{part_number}" / "images" / f"{q_num}.{ext}"
                if cand_disk_img.exists():
                    raw_img = f"/media/tooich/{test_id}/part{part_number}/images/{q_num}.{ext}"
                    break

        if _is_placeholder_image(raw_img) and part_number in (1, 3, 4):
            clean_tid = re.sub(r"[^a-zA-Z0-9_\-]", "", str(test_id or "").removesuffix(".json"))
            if clean_tid:
                for mt_cand in [clean_tid, f"tooich_{clean_tid}", f"dau_{clean_tid}"]:
                    mq = find_in_mock_test(mt_cand, q_id=q_id, q_num=q_num)
                    if mq:
                        cand_img = mq.get("local_image") or mq.get("image_url") or mq.get("image")
                        if cand_img and not _is_placeholder_image(cand_img):
                            raw_img = cand_img
                            break

        raw_direction = q.get("direction") or ""
        if not raw_direction:
            raw_dir_audio = q.get("direction_audio") or ""
            if raw_dir_audio:
                raw_direction = f"Nghe hướng dẫn câu hỏi Part {part_number}"
        if not raw_direction:
            if part_number == 1:
                raw_direction = "Nghe 4 đáp án và chọn đáp án miêu tả đúng nhất bức tranh."
            elif part_number == 2:
                raw_direction = "Nghe câu hỏi và 3 câu trả lời, chọn câu trả lời phù hợp nhất."
            elif part_number in [3, 4]:
                raw_direction = "Nghe đoạn hội thoại/độc thoại và trả lời 3 câu hỏi."
            elif part_number == 5:
                raw_direction = "Chọn từ/cụm từ đúng nhất để hoàn thành câu."
            elif part_number == 6:
                raw_direction = "Chọn từ/câu thích hợp nhất để điền vào chỗ trống trong đoạn văn."
            elif part_number == 7:
                raw_direction = "Đọc đoạn văn và chọn đáp án đúng nhất cho từng câu hỏi."

        assigned_q_num = start + idx + 1
        try:
            source_q_num = int(q.get("source_question_number") or q_num)
            if part_number in (3, 4, 6) and source_q_num > 0:
                assigned_q_num = source_q_num
        except (TypeError, ValueError):
            pass
        orig_qtext = str(q.get("question_text") or "").strip()
        blank_q_num = q.get("source_question_number") or q.get("question_number") or assigned_q_num
        if part_number == 6:
            if not orig_qtext or orig_qtext.isdigit() or "Đoạn văn" in orig_qtext or orig_qtext == f"Câu {q.get('question_number', 1)}" or orig_qtext.startswith("Câu ") or orig_qtext.lower().startswith("questions "):
                is_sentence = any(len(str(v or "")) > 25 and str(v or "").strip().endswith((".", "!", "?")) for v in opts.values())
                q_text_display = f"Chọn {'câu' if is_sentence else 'từ/cụm từ'} thích hợp nhất để điền vào vị trí ({blank_q_num}):"
            else:
                q_text_display = orig_qtext
        elif part_number == 7:
            if not orig_qtext or orig_qtext.isdigit() or "Đoạn văn" in orig_qtext or orig_qtext == f"Câu {q.get('question_number', 1)}" or orig_qtext.startswith("Câu "):
                q_text_display = f"Đọc đoạn văn và chọn phương án trả lời đúng cho câu hỏi {assigned_q_num}:"
            else:
                q_text_display = orig_qtext
        else:
            q_text_display = orig_qtext or (f"Câu {q.get('question_number', 1)}" if part_number in [1, 2] else f"Câu hỏi Part {part_number}")

        options_dict = {"A": opts.get("A", "") or "", "B": opts.get("B", "") or "", "C": opts.get("C", "") or ""}
        if opts.get("D") and part_number != 2:
            options_dict["D"] = opts.get("D", "") or ""
        cleaned_q_text, cleaned_options = clean_question_and_options(part_number, q_text_display, options_dict, blank_q_num if part_number == 6 else assigned_q_num)

        chosen_type = sanitize_mojibake(q.get("question_type") or q.get("topic") or q.get("photo_type") or q.get("special_type") or f"Part {part_number}")
        if part_number == 1 and q.get("photo_type"):
            chosen_type = q.get("photo_type")
        elif part_number == 5 and q.get("topic"):
            chosen_type = q.get("topic")
        elif part_number in [6, 7] and q.get("topic"):
            chosen_type = q.get("topic")

        # The practice room consumes one passage body, including every document
        # in double/triple passages supplied by the source.
        passage_parts = []
        for field in ("passage_text", "passage_text_2", "passage_text_3"):
            text = q.get(field)
            if isinstance(text, str) and text.strip():
                passage_parts.append(text.replace(r"\r\n", chr(10)).replace(r"\n", chr(10)).replace(r"\r", "").replace(r"\t", "    "))
        raw_pass_text = "\n\n".join(passage_parts)
        split_docs = _split_multi_passage(raw_pass_text) if part_number == 7 else ([raw_pass_text] if raw_pass_text else [])

        parsed_level = re.search(r"\b([1-8])\b", str(q.get("level") or ""))
        q_item = {
            "id": str(q.get("id")),
            "passage_id": str(q.get("passage_id") or ""),

            "part": part_number,
            "direction": raw_direction,
            "question_number": assigned_q_num,
            "source_question_number": q.get("question_number"),
            "level": q.get("level"),
            "source_site": q.get("source_site"),
            "source_question_id": q.get("source_question_id"),
            "source_test_id": q.get("source_test_id"),
            "level_source": q.get("level_source"),
            "photo_type": q.get("photo_type") or "",
            "question_type": sanitize_mojibake(chosen_type),
            "topic": sanitize_mojibake(q.get("topic") or ""),
            "section": q.get("section") or "",
            "special_type": q.get("special_type") or "",
            "question_text": cleaned_q_text,
            "passage_text": raw_pass_text,
            "passages": split_docs if len(split_docs) > 1 else ([raw_pass_text] if raw_pass_text else []),
            "options": cleaned_options,
            "option_a": cleaned_options.get("A", ""),
            "option_b": cleaned_options.get("B", ""),
            "option_c": cleaned_options.get("C", ""),
            "option_d": cleaned_options.get("D", ""),
            "correct_answer": ans,
            "audio_url": _resolve_local_media(raw_aud) or _resolve_local_media(q.get("audio_url")),
            "image_url": _resolve_local_media(raw_img) or _resolve_local_media(q.get("image_url")),
            "vietnamese_translation": translation_text,
            "option_translations": q.get("option_translations") or {},
            "transcript": (
                q.get("transcript")
                or (raw_pass_text if part_number <= 4 else "")
                or (
                    f"{cleaned_q_text}\n(A) {cleaned_options.get('A', '')}\n(B) {cleaned_options.get('B', '')}" + (f"\n(C) {cleaned_options.get('C', '')}" if cleaned_options.get('C') else "")
                    if part_number == 2 and cleaned_q_text and not cleaned_q_text.startswith(("Câu ", "Nghe ", "Listen "))
                    else "" if part_number <= 4 else translation_text
                )
            ),
            "explanation": explanation_text,
            "explanation_vi": explanation_text,
            "evidence": evidence_text or q.get("evidence") or "",
            "evidence_vi": evidence_vi_text or q.get("evidence_vi") or "",
            "paraphrase": q.get("paraphrase") or "",
            "vocabulary": vocab_items,
            "key_vocab": vocab_items,
            "difficulty_level": int(parsed_level.group(1)) if parsed_level else 2
        }
        formatted.append(q_item)

        if not _include_answers:
            for secret_field in (
                "correct_answer", "vietnamese_translation", "transcript", "explanation", "explanation_vi",
                "evidence", "evidence_vi", "paraphrase", "option_translations",
                "source_site", "level_source",
            ):
                q_item.pop(secret_field, None)
            if q_item.get("source_test_id"):
                q_item["source_test_id"] = public_study_id(str(q_item["source_test_id"]))

    passages = []
    if part_number in [3, 4]:
        passage_map = {}
        for item in formatted:
            pid = item.get("passage_id") or item.get("audio_url") or f"passage_{len(passages) + 1}"
            if pid not in passage_map:
                p_obj = {
                    "id": pid,
                    "passage_id": pid,
                    "part": part_number,
                    "audio_url": item.get("audio_url"),
                    "image_url": item.get("image_url"),
                    "transcript": item.get("transcript") or item.get("passage_text") or "",
                    "passage_text": item.get("passage_text") or item.get("transcript") or "",
                    "questions": []
                }
                passage_map[pid] = p_obj
                passages.append(p_obj)
            passage_map[pid]["questions"].append(item)
            if not passage_map[pid].get("image_url") and item.get("image_url"):
                passage_map[pid]["image_url"] = item.get("image_url")
            if not passage_map[pid].get("audio_url") and item.get("audio_url"):
                passage_map[pid]["audio_url"] = item.get("audio_url")
        for p_obj in passages:
            if p_obj.get("image_url"):
                for q_item in p_obj["questions"]:
                    if not q_item.get("image_url"):
                        q_item["image_url"] = p_obj["image_url"]
    elif part_number in [6, 7]:
        passage_map = {}
        for item in formatted:
            pid = item.get("passage_id") or item.get("passage_text") or f"passage_{len(passages) + 1}"
            if pid not in passage_map:
                p_obj = {
                    "id": pid,
                    "passage_id": pid,
                    "part": part_number,
                    "direction": item.get("direction") or "",
                    "image_url": item.get("image_url"),
                    "passage_text": item.get("passage_text") or "Đoạn văn đọc hiểu TOEIC",
                    "questions": []
                }
                passage_map[pid] = p_obj
                passages.append(p_obj)
            passage_map[pid]["questions"].append(item)
            if not passage_map[pid].get("direction") and item.get("direction"):
                passage_map[pid]["direction"] = item.get("direction")
            if not passage_map[pid].get("image_url") and item.get("image_url"):
                passage_map[pid]["image_url"] = item.get("image_url")
            if (not passage_map[pid].get("passage_text") or passage_map[pid].get("passage_text") == "Đoạn văn đọc hiểu TOEIC") and item.get("passage_text"):
                passage_map[pid]["passage_text"] = item.get("passage_text")

    if not _include_answers:
        for passage in passages:
            for secret_field in ("transcript", "evidence", "evidence_vi", "explanation", "explanation_vi"):
                passage.pop(secret_field, None)

    if part_number <= 4:
        has_eight_levels = any(by_level.get(f"Level {number}", 0) for number in range(5, 9))
        display_levels = {
            f"Level {number}": sum(by_level.get(f"Level {source}", 0) for source in (
                (number * 2 - 1, number * 2) if has_eight_levels else (number,)
            )) for number in range(1, 5)
        }
    else:
        display_levels = {f"Level {number}": by_level.get(f"Level {number}", 0) for number in range(1, 9)}

    return {
        "part": part_number,
        "title": data.get("title", f"Part {part_number} Practice"),
        "total": len(all_qs),
        "page": page,
        "limit": limit,
        "by_level": by_level,
        "display_levels": display_levels,
        "by_photo_type": by_photo_type,
        "by_question_type": by_question_type,
        "by_special_type": by_special_type,
        "by_topic": by_topic,
        "by_level_by_topic": by_level_by_topic,
        "by_level_by_special_type": by_level_by_special_type,
        "by_level_by_photo_type": by_level_by_photo_type,
        "by_level_by_question_type": by_level_by_question_type,
        "questions": formatted,
        "passages": passages
    }


@router.get("/progress/by-level")
def get_practice_level_progress(user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    from sqlalchemy import case, func

    attempt = models.QuestionAttempt
    rows = db.query(
        attempt.part, attempt.level, func.count(func.distinct(attempt.question_id)),
        func.count(func.distinct(case((attempt.is_correct.is_(True), attempt.question_id)))),
    ).filter(attempt.user_id == user.id, attempt.level.isnot(None)).group_by(attempt.part, attempt.level).all()
    return {"levels": [{"part": part, "level": level, "attempted": total, "correct": correct}
                       for part, level, total, correct in rows]}

# 2. Listening Practice (Backwards compatibility)
@router.get("/listening")
def get_listening_questions(
    part: int = Query(1, ge=1, le=4),
    difficulty: str = Query("all"),
    page: int = Query(1, ge=1),
    limit: int = Query(10, ge=1, le=50),
    user: models.User = Depends(get_current_user),
):
    return public_media_payload(get_practice_by_part(
        part_number=part,
        level=difficulty if difficulty != "all" else None,
        category=None,
        page=page,
        limit=limit,
        user=user,
        _include_answers=False,
    ))

# 3. Reading Practice (Backwards compatibility)
@router.get("/reading")
def get_reading_questions(
    part: int = Query(5, ge=5, le=7),
    difficulty: str = Query("all"),
    page: int = Query(1, ge=1),
    limit: int = Query(10, ge=1, le=50),
    user: models.User = Depends(get_current_user),
):
    return public_media_payload(get_practice_by_part(
        part_number=part,
        level=difficulty if difficulty != "all" else None,
        category=None,
        page=page,
        limit=limit,
        user=user,
        _include_answers=False,
    ))

# 4. Dictation
@router.get("/dictation")
def get_dictation_challenges(limit: int = Query(20, ge=1, le=200)):
    from urllib.parse import quote
    try:
        from routers.dictation import get_challenges as get_canonical_dictation
        canonical = get_canonical_dictation()
        if canonical:
            sample = canonical[:limit]
            return {"total": len(canonical), "challenges": sample}
    except Exception as exc:
        logger.warning("Practice fallback failed (line 1855): %s", exc)

    if DICTATION_FILE.exists():
        try:
            data = json.loads(DICTATION_FILE.read_text(encoding="utf-8"))
            raw_list = data if isinstance(data, list) else data.get("challenges", [])
            challenges = []
            for item in raw_list:
                if len(challenges) >= limit:
                    break
                c = dict(item)
                raw_url = str(c.get("audio_url") or "")
                sentence = (c.get("full_sentence") or c.get("transcript") or "").strip()
                if raw_url.startswith("/api/media/"):
                    resolved = raw_url
                elif "supabase.co" in raw_url or "soundhelix.com" in raw_url.lower():
                    resolved = f"/api/dictation/tts?text={quote(sentence[:950])}" if sentence else ""
                else:
                    resolved = resolve_media_url(raw_url)
                    if not resolved and sentence:
                        resolved = f"/api/dictation/tts?text={quote(sentence[:950])}"
                if not resolved:
                    continue
                c["audio_url"] = resolved
                if not c.get("full_sentence") and sentence:
                    c["full_sentence"] = sentence
                challenges.append(c)
            return {"total": len(raw_list), "challenges": challenges}
        except Exception as exc:
            logger.warning("Practice fallback failed (line 1884): %s", exc)
    return {"total": 0, "challenges": []}

_dictation_sentence_cache: dict[str, str] = {}


def _get_dictation_sentence_by_id(q_id: str) -> str:
    if not q_id:
        return ""
    with _cache_lock:
        if not _dictation_sentence_cache and DICTATION_FILE.exists():
            try:
                data = json.loads(DICTATION_FILE.read_text(encoding="utf-8"))
                raw_list = data if isinstance(data, list) else data.get("challenges", [])
                for c in raw_list:
                    cid = c.get("id")
                    sent = (c.get("full_sentence") or c.get("transcript") or "").strip()
                    if cid and sent:
                        _dictation_sentence_cache[str(cid)] = sent
            except Exception as exc:
                logger.warning("Practice fallback failed (line 1904): %s", exc)
        return _dictation_sentence_cache.get(str(q_id), "")


@router.post("/dictation/check")
def check_dictation_practice(payload: dict):
    u_text = str(payload.get("user_text") or "").strip()
    if len(u_text) > 2000:
        raise HTTPException(status_code=400, detail="Nội dung nhập vượt quá giới hạn 2000 ký tự.")
    q_id = payload.get("question_id") or payload.get("challenge_id")
    target = str(payload.get("target_text") or "")
    if len(target) > 2000:
        raise HTTPException(status_code=400, detail="Văn bản đích vượt quá giới hạn 2000 ký tự.")
    if not target and q_id:
        target = _get_dictation_sentence_by_id(str(q_id))

    if not target:
        target = "Welcome to the international conference."

    u_words = re.sub(r"[^\w\s]", "", u_text.lower()).split()
    t_words = re.sub(r"[^\w\s]", "", target.lower()).split()
    matched = sum(1 for i, w in enumerate(u_words) if i < len(t_words) and w == t_words[i])
    accuracy = round((matched / max(1, len(t_words))) * 100, 1)

    return {
        "accuracy": accuracy,
        "accuracy_pct": accuracy,
        "is_correct": accuracy >= 90.0,
        "target_text": target
    }

# 5. Flashcards SRS & Topic-based Spaced Repetition (SRS)
TOPIC_CONFIG = {
    "office": {
        "name": "Văn phòng & Công sở",
        "icon": "🏢",
        "keywords": ["office", "desk", "photocopy", "stationery", "meeting", "colleague", "department", "manager", "memo", "report", "filing", "supplies", "work", "workplace", "boss", "executive", "presentation", "conference", "copier", "printer", "clerk", "cubicle", "văn phòng", "công sở", "cuộc họp", "đồng nghiệp", "báo cáo", "hồ sơ", "văn phòng phẩm", "thư ký", "category", "phân loại", "hạng mục", "document", "tài liệu", "schedule", "lịch trình"]
    },
    "personnel": {
        "name": "Nhân sự & Tuyển dụng",
        "icon": "👔",
        "keywords": ["employee", "staff", "recruit", "interview", "resume", "salary", "promotion", "training", "hire", "candidate", "performance", "benefits", "job", "retire", "pension", "wage", "personnel", "applicant", "qualification", "nhân sự", "tuyển dụng", "nhân viên", "phỏng vấn", "hồ sơ xin việc", "lương", "thăng chức", "đào tạo", "ứng viên", "chế độ", "nghỉ hưu", "attitude", "thái độ", "enthusiasm", "nhiệt tình", "inspiring", "truyền cảm hứng"]
    },
    "finance": {
        "name": "Tài chính & Ngân hàng",
        "icon": "💰",
        "keywords": ["finance", "bank", "budget", "invoice", "payment", "revenue", "profit", "expense", "audit", "account", "tax", "cost", "fund", "money", "invest", "stock", "loan", "bill", "interest", "dividend", "debt", "tài chính", "ngân hàng", "ngân sách", "hóa đơn", "thanh toán", "doanh thu", "lợi nhuận", "chi phí", "kiểm toán", "thuế", "đầu tư", "tiền tệ"]
    },
    "marketing": {
        "name": "Marketing & Bán hàng",
        "icon": "📢",
        "keywords": ["market", "client", "customer", "product", "launch", "campaign", "advertising", "survey", "brand", "sales", "discount", "strategy", "promote", "commercial", "consumer", "tiếp thị", "khách hàng", "sản phẩm", "chiến dịch", "quảng cáo", "khảo sát", "thương hiệu", "doanh số", "giảm giá", "chiến lược", "thị trường", "aim", "mục tiêu", "nhắm tới"]
    },
    "contract": {
        "name": "Hợp đồng & Đàm phán",
        "icon": "📝",
        "keywords": ["contract", "agreement", "negotiate", "clause", "terms", "sign", "partner", "legal", "warranty", "penalty", "vendor", "deal", "commit", "obligation", "settle", "lawyer", "hợp đồng", "thỏa thuận", "đàm phán", "điều khoản", "ký kết", "đối tác", "pháp lý", "bảo hành", "cam kết", "nghĩa vụ", "reject", "từ chối", "bác bỏ", "represent", "đại diện", "consideration", "cân nhắc"]
    },
    "travel": {
        "name": "Du lịch & Khách sạn",
        "icon": "✈️",
        "keywords": ["flight", "hotel", "airport", "reservation", "luggage", "ticket", "tourism", "destination", "itinerary", "passenger", "board", "travel", "trip", "airline", "vacation", "passport", "du lịch", "khách sạn", "chuyến bay", "sân bay", "đặt phòng", "hành lý", "vé máy bay", "hành khách", "tàu hỏa"]
    },
    "dining": {
        "name": "Nhà hàng & Sự kiện",
        "icon": "🍽️",
        "keywords": ["restaurant", "menu", "chef", "meal", "food", "catering", "beverage", "dinner", "banquet", "buffet", "recipe", "eat", "drink", "cook", "kitchen", "order", "taste", "nhà hàng", "thực đơn", "món ăn", "đầu bếp", "tiệc", "đồ uống", "bữa ăn", "gọi món", "buffet", "nấu ăn"]
    },
    "technology": {
        "name": "Kỹ thuật & Công nghệ",
        "icon": "💻",
        "keywords": ["software", "hardware", "computer", "system", "network", "data", "device", "install", "maintenance", "technical", "glitch", "error", "electronic", "digital", "tech", "online", "screen", "công nghệ", "phần mềm", "phần cứng", "máy tính", "hệ thống", "mạng", "dữ liệu", "thiết bị", "cài đặt", "bảo trì", "kỹ thuật", "lỗi", "repair", "sửa chữa", "sửa"]
    }
}

PROPER_NAMES = {
    "ozawa", "john", "mary", "smith", "david", "tokyo", "japan",
    "london", "paris", "vietnam", "america", "michael", "robert",
    "james", "william", "thomas", "brown", "jones", "miller", "davis",
    "wilson", "moore", "taylor", "anderson"
}

def is_valid_flashcard_data(word: str, ipa: str = "", meaning: str = "") -> tuple[bool, str]:
    w = (word or "").strip()
    i = (ipa or "").strip()
    m = (meaning or "").strip()
    if not w:
        return False, "Từ vựng rỗng"
    if w.lower() in PROPER_NAMES:
        return False, f"Tên riêng: {w}"
    if w.startswith("[") or "toeic key concept" in w.lower() or "luyện tập đã làm sai" in m.lower():
        return False, f"Thẻ ghi chú bài học/câu hỏi: {w}"
    if w.lower() in ["nghe", "doc", "viet", "noi"]:
        return False, f"Từ tiếng Việt/rác: {w}"
    if not i or i == "None" or i == "/" or i == "//":
        return False, "Thiếu phiên âm IPA"
    if "pronunciation" in i.lower():
        return False, f"Phiên âm placeholder: {i}"
    return True, "Hợp lệ"

def classify_card_part(source_context: str = "", topic: str = "", word: str = "") -> str:
    ctx = f"{source_context} {word}".lower()
    for p_num in range(1, 8):
        if f"part {p_num}" in ctx or f"part{p_num}" in ctx or f"part_{p_num}" in ctx:
            return f"part{p_num}"
    if "dictation" in ctx or "chép chính tả" in ctx or "chep chinh ta" in ctx:
        return "dictation"
    return "saved"

def classify_card_topic(word: str = "", meaning: str = "", context: str = "", test_name: str = "") -> str:
    text = f"{word} {meaning} {context} {test_name}".lower()
    for t_id, meta in TOPIC_CONFIG.items():
        if any(kw in text for kw in meta["keywords"]):
            return t_id
    return "general"

_cached_bank_words = None

def get_cached_bank_words():
    global _cached_bank_words
    with _cache_lock:
        if _cached_bank_words is None:
            if VOCAB_FILE.exists():
                try:
                    raw_list = json.loads(VOCAB_FILE.read_text(encoding="utf-8"))
                    processed = []
                    for item in raw_list:
                        word = (item.get("word") or "").strip()
                        ipa = (item.get("ipa") or "").strip()
                        meanings = []
                        m_raw = item.get("meanings") or item.get("meanings_json")
                        if m_raw:
                            if isinstance(m_raw, str):
                                try:
                                    meanings = json.loads(m_raw)
                                except Exception as exc:
                                    logger.warning("Practice fallback failed (line 2040): %s", exc)
                            elif isinstance(m_raw, list):
                                meanings = m_raw
                        m0 = meanings[0] if meanings and isinstance(meanings[0], dict) else {}
                        meaning = m0.get("meaning") or m0.get("meaning_vi") or "Nghĩa từ vựng TOEIC"

                        # Filter invalid / proper names / missing IPA / placeholder
                        is_valid, _ = is_valid_flashcard_data(word, ipa, meaning)
                        if not is_valid:
                            continue

                        w_topic = classify_card_topic(
                            word,
                            str(m_raw),
                            item.get("set_name", ""),
                            item.get("test_name", "")
                        )
                        t_info = TOPIC_CONFIG.get(w_topic, {"name": "Giao tiếp & Đời sống", "icon": "🌐"})
                        processed.append({
                            "word_id": item["id"],
                            "word": word,
                            "ipa": ipa,
                            "meaning": meaning,
                            "part_of_speech": m0.get("part_of_speech", "n"),
                            "example": m0.get("example", ""),
                            "example_vi": m0.get("example_vi", ""),
                            "collocations": m0.get("collocations") or [],
                            "word_family": m0.get("word_family") or [],
                            "toeic_tip": m0.get("toeic_tip", ""),
                            "audio_url": resolve_media_url(item.get("audio_url")),
                            "srs_stage": 1,
                            "interval_days": 1,
                            "repetitions": 0,
                            "is_favorite": False,
                            "topic": w_topic,
                            "topic_name": t_info["name"],
                            "topic_icon": t_info["icon"],
                            "from_db": False,
                            "is_new": True,
                            "is_due": False,
                            "is_learning": False,
                            "is_mastered": False,
                            "is_learned": False
                        })
                    _cached_bank_words = processed
                except Exception:
                    _cached_bank_words = []
            else:
                _cached_bank_words = []
        return _cached_bank_words

@router.get("/flashcards")
def get_user_flashcards(
    filter_type: str = Query("all"),
    topic: str = Query("all"),
    part: str = Query("all"),
    user: models.User = Depends(get_current_user_optional),
    db: Session = Depends(get_db)
):
    # Guests can browse the bank, but never another account's saved cards.
    target_user_id = user.id if user else None
    tomorrow_start = get_vn_day_start_utc() + timedelta(days=1)

    # 1. Fetch user's cards from DB
    user_cards = []
    try:
        items = db.query(models.UserFlashcard).filter(
            models.UserFlashcard.user_id == target_user_id
        ).order_by(models.UserFlashcard.id.desc()).limit(2000).all() if target_user_id else []
        for f in items:
            w = (f.word or "").strip()
            ipa = (f.ipa or "").strip()
            meaning = (f.meaning or "").strip()
            is_valid, _ = is_valid_flashcard_data(w, ipa, meaning)
            if not is_valid:
                continue

            c_topic = classify_card_topic(
                w,
                meaning,
                getattr(f, "source_context", "") or "",
                ""
            )
            t_info = TOPIC_CONFIG.get(c_topic, {"name": "Giao tiếp & Đời sống", "icon": "🌐"})

            reps = f.repetitions or 0
            last_rev = getattr(f, "last_reviewed_at", None)
            next_rev = getattr(f, "next_review_at", None)
            stage = f.srs_stage or 1
            interval = f.interval_days or 1

            is_learned = reps > 0 or (last_rev is not None and last_rev != f.created_at and next_rev is not None and next_rev > last_rev)

            if is_learned:
                is_new = False
                is_due = next_rev is not None and next_rev < tomorrow_start
                is_mastered = (stage >= 4 or interval >= 7)
                is_learning = not is_mastered
            else:
                is_new = True
                is_due = False  # Thẻ chưa học không tính là đến hạn ôn
                is_learning = False
                is_mastered = False

            user_cards.append({
                "id": f.id,
                "word_id": f.word_id,
                "word": w,
                "ipa": ipa,
                "meaning": meaning,
                "part_of_speech": f.part_of_speech or "",
                "example": f.example or "",
                "example_vi": getattr(f, "example_vi", "") or "",
                "source_context": getattr(f, "source_context", "") or "Kho từ vựng TOEIC",
                "created_at": format_vn_datetime(f.created_at, "%Y-%m-%d %H:%M:%S") if getattr(f, "created_at", None) else "",
                "audio_url": resolve_media_url(f.audio_url),
                "srs_stage": stage,
                "interval_days": interval,
                "repetitions": reps,
                "is_favorite": f.is_favorite or False,
                "topic": c_topic,
                "topic_name": t_info["name"],
                "topic_icon": t_info["icon"],
                "from_db": True,
                "is_new": is_new,
                "is_learned": is_learned,
                "is_due": is_due,
                "is_learning": is_learning,
                "is_mastered": is_mastered,
                "next_review_at": to_iso_utc(next_rev)
            })
    except Exception as e:
        logger.warning("Error fetching user flashcards: %s", type(e).__name__)

    # Set of existing words to avoid duplication
    existing_words = {c["word"].strip().lower() for c in user_cards}

    # Fetch user weak areas from profile if available
    user_weak_topics = set()
    try:
        if user and getattr(user, 'profile', None) and user.profile.weak_areas:
            import json
            raw_wa = json.loads(user.profile.weak_areas) if isinstance(user.profile.weak_areas, str) else user.profile.weak_areas
            for wa in (raw_wa if isinstance(raw_wa, list) else [raw_wa]):
                wa_str = str(wa).lower()
                for top_key in TOPIC_CONFIG.keys():
                    if top_key in wa_str:
                        user_weak_topics.add(top_key)
    except Exception as exc:
        logger.warning("Practice fallback failed (line 2189): %s", exc)

    # 2. Seed cards from vocabulary bank
    bank_words = []
    if filter_type not in ["learned", "saved", "due", "learning", "mastered"]:
        all_bank = get_cached_bank_words()
        if topic and topic != "all":
            matched_bank = [b for b in all_bank if b["topic"] == topic and b["word"].strip().lower() not in existing_words]
        else:
            matched_bank = [b for b in all_bank if b["word"].strip().lower() not in existing_words]

        # Prioritize words from user's weak topics to the front of matched_bank
        if user_weak_topics:
            matched_bank = sorted(matched_bank, key=lambda b: 0 if b.get("topic") in user_weak_topics else 1)

        for idx, bw in enumerate(matched_bank[:35]):
            b_copy = dict(bw)
            b_copy["id"] = 100000 + idx
            b_copy["is_new"] = True
            b_copy["is_due"] = False  # Thẻ chưa học KHÔNG tính là đến hạn ôn!
            b_copy["is_learning"] = False
            b_copy["is_mastered"] = False
            b_copy["next_review_at"] = None
            b_copy["is_weak_area"] = bool(b_copy.get("topic") in user_weak_topics)
            b_copy["is_learned"] = False
            b_copy["repetitions"] = 0
            b_copy["srs_stage"] = 1
            b_copy["interval_days"] = 1
            bank_words.append(b_copy)

    # 3. Combine pool of cards
    all_pool = user_cards + bank_words

    if part and part != "all":
        all_pool = [c for c in all_pool if c.get("part") == part]
        user_cards = [c for c in user_cards if c.get("part") == part]

    # 4. Filter by topic
    if topic and topic != "all":
        pool_by_topic = [c for c in all_pool if c.get("topic") == topic]
    else:
        pool_by_topic = all_pool

    # 5. Filter by filter_type
    if filter_type == "new":
        deck = [c for c in pool_by_topic if c.get("is_new")]
    elif filter_type == "due":
        deck = [c for c in pool_by_topic if c.get("is_due")]
    elif filter_type == "learning":
        deck = [c for c in pool_by_topic if c.get("is_learning")]
    elif filter_type == "mastered":
        deck = [c for c in pool_by_topic if c.get("is_mastered")]
    elif filter_type == "saved":
        deck = [c for c in pool_by_topic if c.get("from_db")]
    elif filter_type == "learned":
        deck = [c for c in pool_by_topic if c.get("is_learned")]
    else:  # "all"
        deck = pool_by_topic

    # Consistent Metrics across tabs & stat cards
    total_cards = len(pool_by_topic)
    new_cards = sum(1 for c in pool_by_topic if c.get("is_new"))
    cards_due_today = sum(1 for c in pool_by_topic if c.get("is_due"))
    learning_cards = sum(1 for c in pool_by_topic if c.get("is_learning"))
    mastered_cards = sum(1 for c in pool_by_topic if c.get("is_mastered"))
    learned_cards = sum(1 for c in pool_by_topic if c.get("is_learned"))

    # Topic list with dynamic card counts
    topics_list = [
        {"id": "all", "name": "Tất cả chủ đề", "icon": "🌟", "count": len(all_pool)}
    ]
    for t_id, meta in TOPIC_CONFIG.items():
        t_count = sum(1 for c in all_pool if c.get("topic") == t_id)
        topics_list.append({
            "id": t_id,
            "name": meta["name"],
            "icon": meta["icon"],
            "count": t_count
        })
    gen_count = sum(1 for c in all_pool if c.get("topic") == "general")
    topics_list.append({
        "id": "general",
        "name": "Giao tiếp đời sống",
        "icon": "🌐",
        "count": gen_count
    })

    return {
        "total": len(deck),
        "total_cards": total_cards,
        "new_cards": new_cards,
        "cards_due_today": cards_due_today,
        "due_cards": cards_due_today,
        "learning_cards": learning_cards,
        "mastered_cards": mastered_cards,
        "learned_cards": learned_cards,
        "total_learned": learned_cards,
        "deck": deck,
        "flashcards": deck,
        "selected_topic": topic,
        "selected_filter": filter_type,
        "topics": topics_list
    }

@router.post("/flashcards/review")
def review_flashcard(
    payload: dict,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    if not isinstance(payload, dict):
        raise HTTPException(status_code=400, detail="Dữ liệu flashcard không hợp lệ")
    rating = str(payload.get("rating") or "again").strip().lower()
    # Four review ratings shared with the flashcard deck.
    interval_map = {"again": 1, "hard": 2, "good": 3, "easy": 7}
    if rating not in interval_map:
        raise HTTPException(status_code=400, detail="Mức độ ghi nhớ không hợp lệ.")
    new_interval = interval_map[rating]

    target_user_id = user.id
    raw_wid = payload.get("word_id")
    if isinstance(raw_wid, (bool, dict, list)):
        raise HTTPException(status_code=400, detail="word_id không hợp lệ.")
    word_id = str(raw_wid or "").strip()
    word = str(payload.get("word") or "").strip()
    ipa = str(payload.get("ipa") or "").strip()
    meaning = str(payload.get("meaning") or "").strip()
    if not ipa:
        bank = get_cached_bank_words()
        for bw in bank:
            if str(bw.get("word") or "").strip().lower() == word.lower():
                ipa = str(bw.get("ipa") or "").strip()
                if not meaning:
                    meaning = str(bw.get("meaning") or "").strip()
                break


    from sqlalchemy import func

    # Lookup card in DB
    card = None
    if word_id:
        if word_id.isascii() and word_id.isdigit() and int(word_id) <= 9223372036854775807:
            card = db.query(models.UserFlashcard).filter(
                models.UserFlashcard.user_id == target_user_id,
                models.UserFlashcard.id == int(word_id)
            ).first()
        if not card:
            card = db.query(models.UserFlashcard).filter(
                models.UserFlashcard.user_id == target_user_id,
                models.UserFlashcard.word_id == word_id
            ).first()
    if not card and word:
        card = db.query(models.UserFlashcard).filter(
            models.UserFlashcard.user_id == target_user_id,
            func.lower(models.UserFlashcard.word) == word.lower()
        ).first()

    now = utc_now()

    if not card:
        is_valid, err_msg = is_valid_flashcard_data(word, ipa, meaning)
        if not is_valid:
            raise HTTPException(status_code=400, detail=err_msg or "Dữ liệu flashcard không hợp lệ")
        if not is_user_vip_active(user):
            saved_count = db.query(models.UserFlashcard).filter(
                models.UserFlashcard.user_id == target_user_id
            ).count()
            if saved_count >= 30:
                raise HTTPException(
                    status_code=403,
                    detail="Tài khoản gói thường giới hạn lưu tối đa 30 từ vựng. Vui lòng nâng cấp VIP Pro để lưu không giới hạn!"
                )
        # Create new card in UserFlashcard
        stage = 1 if rating == "again" else (2 if rating == "hard" else (3 if rating == "good" else 4))
        card = models.UserFlashcard(
            user_id=target_user_id,
            word_id=word_id or f"fc_{word.lower()}",
            word=word,
            ipa=ipa,
            meaning=meaning,
            part_of_speech=str(payload.get("part_of_speech") or "").strip(),
            example=str(payload.get("example") or "").strip(),
            source_context=str(payload.get("topic_name") or payload.get("source_context") or "Bộ từ vựng TOEIC").strip(),
            audio_url=str(payload.get("audio_url") or "").strip(),
            srs_stage=stage,
            interval_days=new_interval,
            ease_factor=2.5,
            repetitions=1,
            lapses=1 if rating == "again" else 0,
            last_reviewed_at=now,
            next_review_at=now + timedelta(days=new_interval)
        )
        db.add(card)
    else:
        # Update existing card
        card.repetitions = (card.repetitions or 0) + 1
        card.last_reviewed_at = now
        card.interval_days = new_interval
        card.next_review_at = now + timedelta(days=new_interval)
        if rating == "again":
            card.lapses = (card.lapses or 0) + 1
            card.srs_stage = 1
        elif rating == "hard":
            card.srs_stage = max(1, card.srs_stage or 1)
        elif rating == "good":
            card.srs_stage = min(5, (card.srs_stage or 1) + 1)
        elif rating == "easy":
            card.srs_stage = min(5, (card.srs_stage or 1) + 2)

    try:
        db.commit()
        db.refresh(card)
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=500, detail="Không thể lưu tiến độ flashcard.") from exc

    return {
        "status": "success",
        "rating": rating,
        "next_review_days": new_interval,
        "next_review_at": to_iso_utc(card.next_review_at),
        "card_id": card.id if card else None,
        "word": card.word if card else word,
        "srs_stage": card.srs_stage if card else 1,
        "repetitions": card.repetitions if card else 1,
        "message": f"Từ vựng '{card.word if card else word}' đã được lưu cho lần ôn tiếp theo sau {new_interval} ngày."
    }

@router.post("/flashcards/add")
def add_to_flashcards(
    payload: dict,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    if not isinstance(payload, dict):
        raise HTTPException(status_code=400, detail="Dữ liệu flashcard không hợp lệ")
    word = str(payload.get("word") or "").strip()
    ipa = str(payload.get("ipa") or "").strip()
    meaning = str(payload.get("meaning") or "").strip()

    # If ipa is missing on add, try to lookup from vocabulary bank
    if not ipa:
        bank = get_cached_bank_words()
        for bw in bank:
            if str(bw.get("word") or "").strip().lower() == word.lower():
                ipa = str(bw.get("ipa") or "").strip()
                if not meaning:
                    meaning = str(bw.get("meaning") or "").strip()
                break


    is_valid, err_msg = is_valid_flashcard_data(word, ipa, meaning)
    if not is_valid:
        raise HTTPException(status_code=400, detail=err_msg or "Dữ liệu flashcard không hợp lệ")

    source_context = str(payload.get("source_context") or payload.get("source") or payload.get("context") or "Kho từ vựng TOEIC").strip()
    target_user_id = user.id

    # RBAC: Free tier limit 30 saved flashcards (check active VIP, not just role)
    if user and not is_user_vip_active(user):
        saved_count = db.query(models.UserFlashcard).filter(
            models.UserFlashcard.user_id == target_user_id
        ).count()
        if saved_count >= 30:
            raise HTTPException(
                status_code=403,
                detail="Tài khoản gói thường giới hạn lưu tối đa 30 từ vựng. Vui lòng nâng cấp VIP Pro để lưu không giới hạn!"
            )

    from sqlalchemy import func
    # Check duplicate
    existing = db.query(models.UserFlashcard).filter(
        models.UserFlashcard.user_id == target_user_id,
        func.lower(models.UserFlashcard.word) == word.lower()
    ).first()

    if existing:
        return {
            "status": "already_saved",
            "message": f"Từ '{word}' đã có trong danh sách từ vựng đã lưu!",
            "card_id": existing.id
        }

    fc = models.UserFlashcard(
        user_id=target_user_id,
        word_id=str(payload.get("word_id") or "").strip() or f"fc_{word.lower()}",
        word=word,
        ipa=ipa,
        meaning=meaning,
        part_of_speech=str(payload.get("part_of_speech") or "").strip(),
        example=str(payload.get("example") or "").strip(),
        source_context=source_context,
        audio_url=str(payload.get("audio_url") or "").strip(),
        srs_stage=1,
        interval_days=1,
        repetitions=0,
        last_reviewed_at=None,
    )
    db.add(fc)
    db.commit()
    db.refresh(fc)
    return {
        "status": "success",
        "message": f"Đã lưu từ '{word}' vào sổ từ vựng!",
        "card_id": fc.id
    }

@router.post("/flashcards/remove")
@router.delete("/flashcards/{card_id}")
def remove_from_flashcards(
    card_id: Optional[int] = None,
    payload: Optional[dict] = Body(default=None),
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    from sqlalchemy import func
    raw_id = card_id if card_id is not None else (payload.get("card_id") if isinstance(payload, dict) else None)
    target_id: Optional[int] = None
    if raw_id is not None and not isinstance(raw_id, bool):
        try:
            parsed = int(raw_id)
            if 0 < parsed <= 9223372036854775807:
                target_id = parsed
        except (ValueError, TypeError, OverflowError):
            target_id = None
    target_word = str(payload.get("word") or "").strip() if isinstance(payload, dict) else ""
    target_user_id = user.id

    if target_id is None and not target_word:
        raise HTTPException(status_code=400, detail="Thiếu ID hoặc từ vựng cần xóa")

    card = None
    base_query = db.query(models.UserFlashcard).filter(models.UserFlashcard.user_id == target_user_id)
    if target_id is not None:
        candidate = base_query.filter(models.UserFlashcard.id == target_id).first()
        if candidate and (not target_word or (candidate.word or "").strip().lower() == target_word.lower()):
            card = candidate
    if card is None and target_word:
        card = base_query.filter(func.lower(models.UserFlashcard.word) == target_word.lower()).first()

    if card:
        db.delete(card)
        db.commit()
        return {"status": "success", "message": f"Đã bỏ lưu từ '{card.word}' khỏi danh sách!"}

    return {"status": "success", "message": "Đã bỏ lưu từ vựng!"}


def find_practice_question(question_id: str, part: Optional[int] = None):
    parts_to_check = [part] if part else range(1, 8)
    for p in parts_to_check:
        try:
            p_data = get_cached_part_practice(p)
            if not p_data:
                continue
            for lvl_qs in p_data.get("data_by_level", {}).values():
                for q in lvl_qs:
                    if q.get("id") == question_id:
                        return q
        except Exception:
            continue
    return None


@router.post("/check-answers")
def check_practice_answers(
    payload: dict,
    user: models.User = Depends(get_current_user),
):
    part = payload.get("part")
    answers = payload.get("answers")
    if type(part) is not int or not 1 <= part <= 7 or not isinstance(answers, dict) or not 1 <= len(answers) <= 10:
        raise HTTPException(400, "Bài luyện tập không hợp lệ.")
    data = get_cached_part_practice(part)
    vip = is_user_vip_active(user)
    results = {}
    for level, questions in (data or {}).get("data_by_level", {}).items():
        if not vip and _advanced_practice_level(level):
            continue
        for question in questions:
            key = str(question.get("id"))
            selected = answers.get(key)
            valid_letters = ("A", "B", "C") if part == 2 else ("A", "B", "C", "D")
            if selected not in valid_letters or key in results:
                continue
            correct = str(question.get("correct_answer") or question.get("correct_option") or "").strip().upper()
            if correct not in valid_letters:
                continue
            explanation = question.get("explanation_vi") or question.get("explanation") or f"Đáp án đúng là ({correct})."
            if isinstance(explanation, dict):
                explanation = explanation.get("explanationVi") or explanation.get("explanation") or f"Đáp án đúng là ({correct})."
            results[key] = {
                "correct_answer": correct, "is_correct": selected == correct,
                "explanation": explanation, "explanation_vi": explanation,
                "evidence": question.get("evidence"), "evidence_vi": question.get("evidence_vi"),
                "transcript": question.get("transcript") or (question.get("passage_text") if part <= 4 else None),
                "vietnamese_translation": question.get("vietnamese_translation"),
                "option_translations": question.get("option_translations") or {},
            }
        if len(results) == len(answers):
            break
    if len(results) != len(answers):
        raise HTTPException(400, "Câu hỏi hoặc đáp án không hợp lệ.")
    return {"results": results}


@router.post("/submit-answer")
def submit_answer(
    payload: dict,
    user: Optional[models.User] = Depends(get_current_user_optional),
    db: Session = Depends(get_db)
):
    question_id = str(payload.get("question_id") or "").strip()
    if not question_id:
        raise HTTPException(status_code=400, detail="Thiếu question_id")
    selected_option = str(payload.get("selected_option") or "").strip().upper()
    raw_part = payload.get("part")
    if isinstance(raw_part, bool):
        raise HTTPException(status_code=400, detail="Giá trị part không hợp lệ.")
    try:
        parsed_part = int(raw_part) if raw_part not in (None, "") else None
    except (ValueError, TypeError, OverflowError):
        raise HTTPException(status_code=400, detail="Giá trị part không hợp lệ.")
    if parsed_part is not None and not (1 <= parsed_part <= 7):
        raise HTTPException(status_code=400, detail="Part phải từ 1 đến 7.")
    raw_tsp = payload.get("time_spent_sec")
    if isinstance(raw_tsp, bool):
        time_spent_sec = 30
    else:
        try:
            time_spent_sec = max(1, min(1800, int(raw_tsp or 30)))
        except (ValueError, TypeError, OverflowError):
            time_spent_sec = 30

    # Find question metadata from cache if not fully passed
    q_meta = find_practice_question(question_id, parsed_part) if question_id else None

    if q_meta:
        part = parsed_part if parsed_part is not None else int(q_meta.get("part") or 1)
        correct_option = str(q_meta.get("correct_answer") or q_meta.get("correct_option") or payload.get("correct_option") or "").strip().upper()
        test_id = str(q_meta.get("test_id") or payload.get("test_id") or "")
        question_number = q_meta.get("question_number") or payload.get("question_number")
        question_text = str(q_meta.get("question_text") or payload.get("question_text") or "")
        topic = str(q_meta.get("topic") or payload.get("topic") or "")
    else:
        part = parsed_part if parsed_part is not None else 1
        correct_option = str(payload.get("correct_option") or payload.get("correct_answer") or "").strip().upper()
        test_id = str(payload.get("test_id") or "")
        question_number = payload.get("question_number")
        question_text = str(payload.get("question_text") or "")
        topic = str(payload.get("topic") or "")

    if question_number is None or (isinstance(question_number, str) and not question_number.strip()):
        question_number = None
    elif isinstance(question_number, bool):
        raise HTTPException(status_code=400, detail="question_number phải là số nguyên.")
    else:
        try:
            question_number = int(question_number)
        except (ValueError, TypeError, OverflowError):
            raise HTTPException(status_code=400, detail="question_number phải là số nguyên.")
        if question_number < -2147483648 or question_number > 2147483647:
            raise HTTPException(status_code=400, detail="question_number vượt quá giới hạn cho phép.")

    # Calculate correctness server-side whenever correct_option is available
    if q_meta and q_meta.get("correct_answer") is not None:
        is_correct = str(selected_option).strip().upper() == str(q_meta.get("correct_answer")).strip().upper()
    elif correct_option:
        is_correct = (selected_option == correct_option)
    elif payload.get("is_correct") is not None:
        is_correct = bool(payload.get("is_correct"))
    else:
        is_correct = False

    if not user:
        if q_meta:
            raise HTTPException(401, "Đăng nhập để kiểm tra đáp án luyện tập.")
        return {
            "status": "guest",
            "is_correct": is_correct,
            "correct_option": correct_option,
            "message": "Kết quả ghi nhận ở chế độ khách (chưa lưu vào CSDL cá nhân)."
        }

    client_attempt_id = submission_key(payload)
    lock_learner(db, user.id)
    if client_attempt_id:
        existing_cid = db.query(models.QuestionAttempt).filter(
            models.QuestionAttempt.user_id == user.id,
            models.QuestionAttempt.client_attempt_id == client_attempt_id,
        ).first()
        if existing_cid:
            if existing_cid.question_id != question_id:
                raise HTTPException(status_code=409, detail="Mã lượt nộp đã được dùng cho câu hỏi khác.")
            return {
                "status": "success",
                "attempt_id": existing_cid.id,
                "is_correct": existing_cid.is_correct,
                "correct_option": existing_cid.correct_option,
                "deduplicated": True,
                "message": "Đã ghi nhận kết quả câu hỏi trước đó.",
            }

    day_cutoff = get_vn_day_start_utc()
    existing = db.query(models.QuestionAttempt).filter(
        models.QuestionAttempt.user_id == user.id,
        models.QuestionAttempt.question_id == question_id,
        models.QuestionAttempt.test_id == test_id,
        models.QuestionAttempt.created_at >= day_cutoff,
    ).order_by(models.QuestionAttempt.id.desc()).first()
    if existing:
        return {
            "status": "success",
            "attempt_id": existing.id,
            "is_correct": existing.is_correct,
            "correct_option": existing.correct_option,
            "deduplicated": True,
            "message": "Đã ghi nhận kết quả câu hỏi trước đó."
        }

    level_match = re.fullmatch(r"(?:Level\s*)?([1-8])", str((q_meta or {}).get("level") or "").strip(), flags=re.I)
    attempt = models.QuestionAttempt(
        user_id=user.id,
        question_id=question_id,
        test_id=test_id,
        question_number=question_number,
        part=int(part),
        level=int(level_match.group(1)) if level_match else None,
        section="listening" if int(part) <= 4 else "reading",
        topic=topic,
        question_text=question_text,
        selected_option=selected_option,
        correct_option=correct_option,
        is_correct=is_correct,
        time_spent_sec=max(1, min(600, time_spent_sec)),
        client_attempt_id=client_attempt_id,
        created_at=utc_now()
    )
    db.add(attempt)

    from sqlalchemy.exc import IntegrityError
    try:
        progress = record_study_progress(db, user, attempt, "practice_part")
        db.commit()
    except IntegrityError:
        db.rollback()
        if client_attempt_id:
            existing_cid = db.query(models.QuestionAttempt).filter(
                models.QuestionAttempt.user_id == user.id,
                models.QuestionAttempt.client_attempt_id == client_attempt_id,
            ).first()
            if existing_cid:
                return {
                    "status": "success",
                    "attempt_id": existing_cid.id,
                    "is_correct": existing_cid.is_correct,
                    "correct_option": correct_option,
                    "deduplicated": True,
                    "message": "Đã ghi nhận kết quả câu hỏi trước đó.",
                }
        raise HTTPException(status_code=409, detail="Lượt làm câu hỏi bị trùng lặp.")

    return {
        "status": "success",
        **progress,
        "is_correct": is_correct,
        "correct_option": correct_option,
        "message": "Đã ghi nhận kết quả câu hỏi thành công."
    }




@router.post("/explain-question", dependencies=[Depends(require_ai_quota)])
def explain_question_with_ai(
    payload: Optional[dict] = Body(default=None),
    db: Session = Depends(get_db),
    user: models.User = Depends(get_current_user)
):
    if payload is None:
        payload = {}
    if not isinstance(payload, dict):
        raise HTTPException(status_code=400, detail="Payload không hợp lệ.")
    part = payload.get("part", 5)
    if isinstance(part, bool) or (part is not None and not isinstance(part, (int, str))):
        raise HTTPException(status_code=400, detail="Giá trị part không hợp lệ.")
    try:
        part_int = int(part)
    except (TypeError, ValueError, OverflowError):
        part_int = 5
    q_num = payload.get("question_number", 1)
    if isinstance(q_num, bool) or (q_num is not None and not isinstance(q_num, (int, str))):
        raise HTTPException(status_code=400, detail="Giá trị question_number không hợp lệ.")
    raw_q_id = payload.get("question_id", "")
    question_id = raw_q_id if isinstance(raw_q_id, str) else ("" if raw_q_id is None else str(raw_q_id))
    raw_q_text = payload.get("question_text", "")
    q_text = raw_q_text if isinstance(raw_q_text, str) else ("" if raw_q_text is None else str(raw_q_text))
    raw_options = payload.get("options")
    if raw_options is not None and not isinstance(raw_options, dict):
        raise HTTPException(status_code=400, detail="Trường options phải là object.")
    options = raw_options or {}
    raw_correct = payload.get("correct_answer", "A")
    correct_opt = raw_correct if isinstance(raw_correct, str) else (str(raw_correct) if raw_correct is not None else "A")
    raw_user_opt = payload.get("selected_option", "")
    user_opt = raw_user_opt if isinstance(raw_user_opt, str) else ("" if raw_user_opt is None else str(raw_user_opt))
    raw_passage = payload.get("passage_text", "")
    passage_text = raw_passage if isinstance(raw_passage, str) else ("" if raw_passage is None else str(raw_passage))
    raw_transcript = payload.get("transcript", "")
    transcript = raw_transcript if isinstance(raw_transcript, str) else ("" if raw_transcript is None else str(raw_transcript))
    raw_user_q = payload.get("user_question", "")
    user_question_raw = raw_user_q if isinstance(raw_user_q, str) else ("" if raw_user_q is None else str(raw_user_q))
    force_refresh = bool(payload.get("force_refresh", False))

    from ai_cache import get_cached_ai_json, set_cached_ai_json
    from ai_security import sanitize_user_input, validate_ai_output
    from gemini_pool import gemini_pool

    user_question = sanitize_user_input(user_question_raw, max_length=400) if user_question_raw.strip() else ""

    cache_raw = json.dumps({
        "p": part_int,
        "q": str(q_num),
        "qid": question_id[:80],
        "qt": q_text[:200],
        "opts": {k: str(options.get(k, ""))[:80] for k in ("A", "B", "C", "D")},
        "ans": correct_opt,
        "sel": user_opt,
        "ctx": (passage_text or transcript)[:200],
    }, ensure_ascii=False, sort_keys=True)

    if not user_question and not force_refresh:
        cached = get_cached_ai_json(db, "practice_explain", cache_raw)
        if cached and cached.get("explanation") and cached.get("ai_used") is True:
            return {
                "success": True,
                "ai_used": True,
                "cached": True,
                "provider": cached.get("provider") or cached.get("_cache_meta", {}).get("provider", ""),
                "model": cached.get("model") or cached.get("_cache_meta", {}).get("model", ""),
                "explanation": cached["explanation"],
            }

    ctx = f"Ngữ cảnh / Đoạn văn / Transcript:\n{(passage_text or transcript)[:3000]}\n" if (passage_text or transcript) else ""
    opt_lines = [
        f"- A: {options.get('A', '')}",
        f"- B: {options.get('B', '')}",
        f"- C: {options.get('C', '')}",
    ]
    if part_int != 2 or str(options.get('D', '')).strip():
        opt_lines.append(f"- D: {options.get('D', '')}")
    opts_block = "\n".join(opt_lines)

    followup_block = f"\nCÂU HỎI RIÊNG CỦA HỌC VIÊN CẦN TRẢ LỜI TRỰC TIẾP: {user_question}\n" if user_question else ""

    prompt = f"""Bạn là Chuyên gia khảo thí TOEIC và Giảng viên luyện thi ETS hàng đầu. Hãy phân tích cực kỳ chi tiết, đúng trọng tâm câu hỏi TOEIC Part {part_int} sau đây cho học viên:

CÂU HỎI TOEIC (Part {part_int} - Câu {q_num}):
{ctx}Câu hỏi: {q_text or '(Nghe và chọn đáp án đúng)'}
Các phương án lựa chọn:
{opts_block}

Đáp án đúng: {correct_opt}
Học viên đã chọn: {user_opt or 'Chưa chọn'}
{followup_block}
YÊU CẦU GIẢI THÍCH CHI TIẾT (Tiếng Việt sư phạm, rõ ràng, không dùng câu mẫu chung chung):
1. DỊCH NGHĨA & TỪ KHÓA TRỌNG TÂM: Dịch nghĩa tự nhiên câu hỏi/tình huống và liệt kê 2-4 từ vựng hoặc cấu trúc cốt lõi xuất hiện trực tiếp trong câu này.
2. VÌ SAO ĐÁP ÁN {correct_opt} ĐÚNG?: Phân tích đúng bản chất Part {part_int} (ngữ pháp/từ loại/ngữ cảnh/dẫn chứng paraphrase).
3. PHÂN TÍCH TỪNG ĐÁP ÁN SAI: Chỉ rõ từng phương án còn lại sai ở điểm nào (sai từ loại, sai nghĩa, bẫy phát âm/đồng âm, thông tin sai lệch...).
4. MẸO LÀM NHANH PART {part_int}: Đưa ra mẹo nhận diện thực chiến áp dụng ngay cho dạng câu này.
"""

    db_traps = ""
    if isinstance(payload.get("explanation"), dict):
        exp_dict = payload.get("explanation")
        if isinstance(exp_dict.get("traps"), dict) and exp_dict["traps"]:
            trap_items = [f"- {k}: {v}" for k, v in exp_dict["traps"].items()]
            db_traps = "\nPhân tích bẫy trong ngân hàng ETS:\n" + "\n".join(trap_items)

    full_prompt = f"{prompt}{db_traps}" if db_traps else prompt
    res = gemini_pool.generate_content(
        system_instruction="Bạn là Chuyên gia luyện thi TOEIC số 1 ETS, phân tích trực tiếp câu hỏi cụ thể, giải thích chi tiết đáp án đúng và vì sao từng đáp án sai.",
        user_prompt=full_prompt,
        max_tokens=1500,
        temperature=0.35
    )

    if res.get("success") and res.get("text"):
        clean_explanation = validate_ai_output(str(res.get("text") or "").strip())
        provider_name = res.get("provider", "")
        model_name = res.get("model") or res.get("model_used") or ""
        out = {
            "success": True,
            "ai_used": True,
            "provider": provider_name,
            "model": model_name,
            "explanation": clean_explanation,
        }
        if not user_question and clean_explanation:
            set_cached_ai_json(db, "practice_explain", cache_raw, out, provider_name, model_name)
        return out

    err_reason = str(res.get("error") or "AI Pool hiện chưa khả dụng hoặc chưa có API key hợp lệ.").strip()
    if len(err_reason) > 220:
        err_reason = err_reason[:220] + "..."

    if user_question:
        return {
            "success": True,
            "ai_used": False,
            "fallback": True,
            "provider": "fallback",
            "model": "ai_unavailable",
            "error": err_reason,
            "explanation": (
                f"⚠️ **Chưa thể kết nối AI Pool để trả lời câu hỏi thêm** ({err_reason}).\n\n"
                f"- **Câu hỏi của bạn:** \"{user_question}\"\n\n"
                f"Vui lòng kiểm tra cấu hình API key / hạn mức trong **Admin → Cấu hình AI**, sau đó gửi lại câu hỏi."
            ),
        }

    return {
        "success": True,
        "ai_used": False,
        "fallback": True,
        "provider": "fallback",
        "model": "ai_unavailable",
        "error": err_reason,
        "explanation": "",
    }

@router.post("/ai-grade", dependencies=[Depends(require_ai_quota)])
def ai_grade_practice_endpoint(
    payload: Optional[dict] = Body(default=None),
    user: models.User = Depends(get_current_user)
):
    """
    Grades Listening or Reading practice using Gemini AI (DeepTutor multi-key pool)
    with ETS distractor analysis, 5-second rules, score prediction, and vocabulary recommendations.
    """
    from ai_grading import grade_practice_session
    if not isinstance(payload, dict):
        raise HTTPException(status_code=400, detail="Payload không hợp lệ.")
    skill = str(payload.get("skill") or "reading").lower()
    raw_part = payload.get("part")
    if isinstance(raw_part, bool):
        raise HTTPException(status_code=400, detail="Giá trị part không hợp lệ.")
    try:
        part = int(raw_part if raw_part is not None else 5)
    except (ValueError, TypeError, OverflowError):
        raise HTTPException(status_code=400, detail="Giá trị part không hợp lệ.")
    title = str(payload.get("title") or f"TOEIC Part {part}")
    answers = payload.get("answers")
    if answers is None:
        answers = []
    if not isinstance(answers, list) or not all(isinstance(a, dict) for a in answers):
        raise HTTPException(status_code=400, detail="Danh sách answers phải là mảng các object.")
    user_name = user.full_name if user else "Học viên"

    report = grade_practice_session(
        skill=skill,
        part=part,
        title=title,
        answers=answers,
        user_name=user_name
    )
    return report

# touched to reload cache

# reload trigger 12345


@router.post("/flashcards/sync")
def sync_flashcards(
    payload: dict,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    target_user_id = user.id
    items = payload.get("items", [])
    if not items or not isinstance(items, list):
        return {"status": "ok", "synced": 0}

    def _safe_str(val, max_len: int = 500) -> str:
        if isinstance(val, str):
            return val.strip()[:max_len]
        if isinstance(val, (int, float)) and not isinstance(val, bool):
            return str(val)[:max_len]
        return ""

    from sqlalchemy import func
    normalized_items = []
    candidate_words_lower = []
    for it in items[:200]:
        if not isinstance(it, dict):
            continue
        w = _safe_str(it.get("word"), 120)
        if not w:
            continue
        normalized_items.append((w, it))
        candidate_words_lower.append(w.lower())

    existing_words_lower = set()
    unique_candidates = list(dict.fromkeys(candidate_words_lower))
    for i in range(0, len(unique_candidates), 500):
        chunk = unique_candidates[i:i + 500]
        rows = db.query(func.lower(models.UserFlashcard.word)).filter(
            models.UserFlashcard.user_id == target_user_id,
            func.lower(models.UserFlashcard.word).in_(chunk),
        ).all()
        existing_words_lower.update(r[0] for r in rows if r[0])

    is_vip = is_user_vip_active(user)
    free_remaining = None
    if not is_vip:
        current_saved = db.query(models.UserFlashcard).filter(
            models.UserFlashcard.user_id == target_user_id
        ).count()
        free_remaining = max(0, 30 - current_saved)

    synced = 0
    for w, it in normalized_items:
        w_lower = w.lower()
        if w_lower not in existing_words_lower:
            if free_remaining is not None and synced >= free_remaining:
                if synced == 0:
                    raise HTTPException(
                        status_code=403,
                        detail="Tài khoản gói thường giới hạn lưu tối đa 30 từ vựng. Vui lòng nâng cấp VIP Pro để đồng bộ không giới hạn!"
                    )
                break
            existing_words_lower.add(w_lower)
            raw_part = it.get("part")
            part_val = ""
            if isinstance(raw_part, int) and not isinstance(raw_part, bool) and 1 <= raw_part <= 7:
                part_val = str(raw_part)
            elif isinstance(raw_part, str) and raw_part.strip().isascii() and raw_part.strip().isdigit():
                p_num = int(raw_part.strip())
                if 1 <= p_num <= 7:
                    part_val = str(p_num)
            source_ctx = _safe_str(it.get("context"), 240)
            if part_val:
                source_ctx = f"Part {part_val} · {source_ctx}".strip()
            if not source_ctx:
                source_ctx = "Giỏ từ TOEIC đã lưu"
            fc = models.UserFlashcard(
                user_id=target_user_id,
                word_id=_safe_str(it.get("word_id"), 120) or f"sync_{w.lower()[:100]}",
                word=w,
                ipa=_safe_str(it.get("ipa"), 120),
                meaning=_safe_str(it.get("meaning"), 1000),
                part_of_speech=_safe_str(it.get("part_of_speech"), 50),
                example=_safe_str(it.get("example"), 1000) or _safe_str(it.get("context"), 1000),
                source_context=source_ctx[:300],
                srs_stage=1,
                interval_days=1,
                repetitions=0
            )
            db.add(fc)
            synced += 1
    if synced > 0:
        db.commit()
    return {"status": "success", "synced": synced}
