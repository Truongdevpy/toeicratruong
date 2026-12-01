import math
from datetime import datetime, timedelta
from typing import Dict, Any, List, Optional
from public_study_id import public_study_id, resolve_public_id
from public_study_media import public_media_payload
from fastapi import APIRouter, HTTPException, Query, Depends, Body
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session
import json
import re
import difflib
from pathlib import Path
from media_resolver import resolve_media_url, _file_exists_on_disk
from database import get_db
from learning_activity import lock_learner, record_study_progress, submission_key
from external_io import run_external_operation
import models
from auth import get_current_user
from rate_limit import require_ai_quota
from timezone_utils import utc_now, to_iso_utc
import logging
import os
import hashlib
import threading
import uuid

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/dictation", tags=["dictation"])

BASE_DIR = Path(__file__).resolve().parent.parent.parent
DATA_DIR = BASE_DIR / "data" / "data"
WEB_READY_DIR = DATA_DIR / "web_ready"
SETS_FILE = WEB_READY_DIR / "listening_dictation_sets.json"
CHALLENGES_FILE = WEB_READY_DIR / "dictation_challenges.json"
VOCAB_FILE = WEB_READY_DIR / "vocabulary_bank.json"

_dictation_cache_lock = threading.RLock()
_sets_cache = None
_challenges_cache = None
_vocab_cache = None

def get_sets():
    from dictation_bank import group_sets
    return group_sets(get_challenges())


def _public_dictation_payload(value):
    if isinstance(value, dict):
        return {
            key: public_study_id(str(item)) if key in {"id", "set_id"} and isinstance(item, str)
            else _public_dictation_payload(item)
            for key, item in value.items()
        }
    if isinstance(value, list):
        return [_public_dictation_payload(item) for item in value]
    return value


def _resolve_dictation_id(value: str, key: str) -> str:
    if not value.startswith("bai-"):
        return value
    candidates = (str(item.get(key) or "") for item in get_challenges())
    return resolve_public_id(value, candidates)


TRIM_DIR = DATA_DIR / "dautoeic" / "dictation_trimmed"

def get_trimmed_audio_for_q(t_idx: int, part: int, q_num: int) -> str:
    p_dir = TRIM_DIR / f"Test_{t_idx}" / "audio" / f"part_{part}"
    if p_dir.exists():
        try:
            prefix = f"{int(q_num):03d}_audio_"
            for f in p_dir.iterdir():
                if f.name.startswith(prefix):
                    return f"/dautoeic_media/dictation_trimmed/Test_{t_idx}/audio/part_{part}/{f.name}"
        except Exception as exc:
            logger.warning("Dictation load/trim failed (line 53): %s", exc)
    return ""

def get_trimmed_audio_for_pas(t_idx: int, part: int, order) -> str:
    p_dir = TRIM_DIR / f"Test_{t_idx}" / "audio" / f"part_{part}"
    if p_dir.exists():
        try:
            prefix = f"{int(order):03d}_audio_"
            for f in p_dir.iterdir():
                if f.name.startswith(prefix):
                    return f"/dautoeic_media/dictation_trimmed/Test_{t_idx}/audio/part_{part}/{f.name}"
        except Exception as exc:
            logger.warning("Dictation load/trim failed (line 65): %s", exc)
        # Fallback to order index order in directory
        wavs = sorted([f for f in p_dir.iterdir() if f.name.endswith(".wav") or f.name.endswith(".mp3")])
        try:
            idx = int(order) - 1
            if 0 <= idx < len(wavs):
                return f"/dautoeic_media/dictation_trimmed/Test_{t_idx}/audio/part_{part}/{wavs[idx].name}"
        except (ValueError, TypeError, OSError) as exc:
            logger.debug("Dictation audio index fallback skipped: %s", exc)
    return ""

def get_dictation_trimmed_audio(audio_url: str, part: int) -> str:
    """
    Returns the path to trimmed audio specifically for Dictation Practice (intro instructions removed).
    If a trimmed version exists on disk, returns it; otherwise on-demand creates it or falls back to original.
    Other sections (e.g. Listening test, full tests) never call this and retain full original intros.
    """
    if not audio_url:
        return ""
    if "/Crack_TOEIC_Vol_2/" in audio_url:
        trimmed_url = audio_url.replace("/Crack_TOEIC_Vol_2/", "/dictation_trimmed/")
        if _file_exists_on_disk(trimmed_url):
            return trimmed_url
        try:
            base_dau = (DATA_DIR / "dautoeic").resolve()
            rel_parts = [p for p in audio_url[len("/dautoeic_media/"):].split("/") if p and p not in (".", "..")]
            t_rel_parts = [p for p in trimmed_url[len("/dautoeic_media/"):].split("/") if p and p not in (".", "..")]
            src_path = base_dau.joinpath(*rel_parts).resolve()
            out_path = base_dau.joinpath(*t_rel_parts).resolve()
            if src_path.is_relative_to(base_dau) and out_path.is_relative_to(base_dau) and src_path.exists():
                out_path.parent.mkdir(parents=True, exist_ok=True)
                import subprocess
                cut = 5.0 if part == 1 else 1.2 if part == 2 else 5.0 if part == 3 else 5.5
                subprocess.run(["ffmpeg", "-y", "-ss", str(cut), "-i", str(src_path), "-c", "copy", str(out_path)], capture_output=True, timeout=5)
                if out_path.exists() and out_path.stat().st_size > 1000:
                    return trimmed_url
        except Exception as exc:
            logger.warning("Dictation load/trim failed (line 102): %s", exc)
    return audio_url

_verified_audio_pools = None

def _build_verified_audio_pools():
    global _verified_audio_pools
    with _dictation_cache_lock:
        if _verified_audio_pools is not None:
            return _verified_audio_pools
        return _build_verified_audio_pools_locked()


def _build_verified_audio_pools_locked():
    global _verified_audio_pools

    pools = {1: [], 2: [], 3: [], 4: []}
    vol2_dir = DATA_DIR / "dautoeic" / "Crack_TOEIC_Vol_2"
    if vol2_dir.exists():
        for t in sorted(os.listdir(vol2_dir)):
            p = vol2_dir / t
            if not p.is_dir():
                continue
            q_file = p / "questions.json"
            if q_file.exists():
                try:
                    qs = json.loads(q_file.read_text(encoding="utf-8"))
                    for q in qs:
                        part = q.get("part")
                        if part in [1, 2]:
                            raw_aud = q.get("local_audio") or q.get("audio") or q.get("audio_url")
                            resolved = resolve_media_url(raw_aud) if raw_aud else ""
                            if resolved and "listening-audio" not in resolved and _file_exists_on_disk(resolved):
                                trimmed = get_dictation_trimmed_audio(resolved, part)
                                pools[part].append(trimmed if _file_exists_on_disk(trimmed) else resolved)
                except Exception as exc:
                    logger.warning("Dictation load/trim failed (line 138): %s", exc)

            pass_file = p / "passages.json"
            if pass_file.exists():
                try:
                    passages = json.loads(pass_file.read_text(encoding="utf-8"))
                    for pas in passages:
                        part_str = str(pas.get("part") or "")
                        if part_str in ["3", "4"]:
                            p_num = int(part_str)
                            raw_aud = pas.get("local_audio") or pas.get("audio") or pas.get("audio_url")
                            resolved = resolve_media_url(raw_aud) if raw_aud else ""
                            if resolved and "listening-audio" not in resolved and _file_exists_on_disk(resolved):
                                trimmed = get_dictation_trimmed_audio(resolved, p_num)
                                pools[p_num].append(trimmed if _file_exists_on_disk(trimmed) else resolved)
                except Exception as exc:
                    logger.warning("Dictation load/trim failed (line 154): %s", exc)

    # Safety fallbacks
    audio_dir = DATA_DIR / "dautoeic" / "media_files" / "audio"
    if audio_dir.exists():
        local_files = [
            f"/dautoeic_media/media_files/audio/{f}"
            for f in os.listdir(audio_dir)
            if f.endswith(".mp3") or f.endswith(".wav")
        ]
        for p in [1, 2, 3, 4]:
            if not pools[p] and local_files:
                pools[p] = local_files

    _verified_audio_pools = pools
    return pools

def _build_pristine_challenges():
    items = []
    vol2_dir = DATA_DIR / "dautoeic" / "Crack_TOEIC_Vol_2"
    if not vol2_dir.exists():
        return items

    for t_idx in range(1, 11):
        t_name = f"Test_{t_idx}"
        t_path = vol2_dir / t_name
        if not t_path.exists():
            continue

        q_file = t_path / "questions.json"
        if q_file.exists():
            try:
                qs = json.loads(q_file.read_text(encoding="utf-8"))
                for q in qs:
                    part = q.get("part")
                    q_num = q.get("question_number")
                    resolved = get_trimmed_audio_for_q(t_idx, part, q_num)
                    if not resolved:
                        raw_aud = q.get("local_audio") or q.get("audio") or q.get("audio_url")
                        resolved = resolve_media_url(raw_aud) if raw_aud else ""
                        if not resolved or not _file_exists_on_disk(resolved):
                            continue
                        resolved = get_dictation_trimmed_audio(resolved, part)

                    opts = q.get("options") or {}
                    extra = q.get("extra") or {}
                    dich = extra.get("dich_nghia") or ""

                    if part == 1:
                        raw_img = q.get("image_url") or q.get("image") or q.get("local_image")
                        resolved_img = resolve_media_url(raw_img) if raw_img else ""
                        lines = [
                            f"(A) {opts.get('A', '')}",
                            f"(B) {opts.get('B', '')}",
                            f"(C) {opts.get('C', '')}",
                            f"(D) {opts.get('D', '')}"
                        ]
                        full_sent = "\n".join(lines)
                        items.append({
                            "id": f"vol2_t{t_idx}_p1_q{q_num}",
                            "image_url": resolved_img,
                            "options": opts,
                            "correct_answer": q.get("correct_answer") or q.get("answer") or "A",
                            "set_id": f"vol2_t{t_idx}",
                            "part": 1,
                            "title": f"Luyện nghe Part 1 - Câu {q_num}",
                            "audio_url": resolved,
                            "full_sentence": full_sent,
                            "lines": lines,
                            "vietnamese_translation": dich or f"Mô tả hình ảnh câu {q_num} Test {t_idx}",
                            "difficulty": "Easy" if (q_num or 1) <= 3 else "Medium",
                            "segments": lines,
                            "phonetic_tips": generate_phonetic_tips(full_sent),
                            "key_vocab": extract_key_vocab(full_sent)
                        })
                    elif part == 2:
                        q_text = (q.get("question_text") or q.get("question") or "").strip()
                        lines = [
                            f"Câu hỏi: {q_text}",
                            f"(A) {opts.get('A', '')}",
                            f"(B) {opts.get('B', '')}",
                            f"(C) {opts.get('C', '')}"
                        ]
                        full_sent = "\n".join(lines)
                        diff = "Easy" if (q_num or 1) <= 15 else "Hard" if (q_num or 1) >= 26 else "Medium"
                        items.append({
                            "id": f"vol2_t{t_idx}_p2_q{q_num}",
                            "question_text": q_text,
                            "options": opts,
                            "correct_answer": q.get("correct_answer") or q.get("answer") or "A",
                            "set_id": f"vol2_t{t_idx}",
                            "part": 2,
                            "title": f"Luyện nghe Part 2 - Câu {q_num}",
                            "audio_url": resolved,
                            "full_sentence": full_sent,
                            "lines": lines,
                            "vietnamese_translation": dich or f"Hỏi đáp câu {q_num} Test {t_idx}",
                            "difficulty": diff,
                            "segments": lines,
                            "phonetic_tips": generate_phonetic_tips(full_sent),
                            "key_vocab": extract_key_vocab(full_sent)
                        })
            except Exception as exc:
                logger.warning("Dictation load/trim failed (line 257): %s", exc)

        pass_file = t_path / "passages.json"
        if pass_file.exists():
            try:
                passages = json.loads(pass_file.read_text(encoding="utf-8"))
                for pas in passages:
                    part_str = str(pas.get("part") or "")
                    if part_str in ["3", "4"]:
                        p_num = int(part_str)
                        resolved = get_trimmed_audio_for_pas(t_idx, p_num, pas.get("order_index") or pas.get("title") or "1")
                        if not resolved:
                            raw_aud = pas.get("local_audio") or pas.get("audio") or pas.get("audio_url")
                            resolved = resolve_media_url(raw_aud) if raw_aud else ""
                            if not resolved or not _file_exists_on_disk(resolved):
                                continue
                            resolved = get_dictation_trimmed_audio(resolved, p_num)

                        raw_text = pas.get("passage_text") or pas.get("transcript") or ""
                        clean = re.sub(r"<[^>]+>", "\n", raw_text)
                        lines = [l.strip() for l in clean.split("\n") if l.strip()]
                        if not lines:
                            continue

                        raw_vi = pas.get("passage_text_2") or ""
                        clean_vi = re.sub(r"<[^>]+>", "\n", raw_vi)
                        vi_lines = [l.strip() for l in clean_vi.split("\n") if l.strip()]
                        vi_text = "\n".join(vi_lines)

                        order = pas.get("order_index") or pas.get("title") or "1"
                        full_sent = "\n".join(lines)
                        items.append({
                            "id": f"vol2_t{t_idx}_p{p_num}_pas{order}",
                            "set_id": f"vol2_t{t_idx}",
                            "part": p_num,
                            "title": f"Luyện nghe Part {p_num} - Đoạn {order}",
                            "audio_url": resolved,
                            "full_sentence": full_sent,
                            "lines": lines,
                            "vietnamese_translation": vi_text or f"Dịch nghĩa đoạn Part {p_num} Test {t_idx}",
                            "difficulty": "Medium" if p_num == 3 else "Hard",
                            "segments": lines,
                            "phonetic_tips": generate_phonetic_tips(full_sent),
                            "key_vocab": extract_key_vocab(full_sent)
                        })
            except Exception as exc:
                logger.warning("Dictation load/trim failed (line 303): %s", exc)

    return items

def get_challenges():
    global _challenges_cache
    with _dictation_cache_lock:
        if _challenges_cache is None:
            from dictation_bank import build_challenges
            _challenges_cache = build_challenges()
        return _challenges_cache


def get_vocab_dict():
    global _vocab_cache
    with _dictation_cache_lock:
        if _vocab_cache is None:
            tmp_vocab = {}
            if VOCAB_FILE.exists():
                try:
                    raw_list = json.loads(VOCAB_FILE.read_text(encoding="utf-8"))
                    for item in raw_list:
                        w = (item.get("word") or "").lower().strip()
                        if w and w not in tmp_vocab:
                            meanings = item.get("meanings_json") or []
                            m_text = ""
                            pos = ""
                            if isinstance(meanings, list) and meanings and isinstance(meanings[0], dict):
                                m_text = meanings[0].get("meaning", "")
                                pos = meanings[0].get("part_of_speech", "")
                            tmp_vocab[w] = {
                                "word": item.get("word"),
                                "ipa": item.get("ipa", ""),
                                "meaning": m_text,
                                "part_of_speech": pos
                            }
                except Exception:
                    tmp_vocab = {}
            _vocab_cache = tmp_vocab
        return _vocab_cache

def extract_segments(sentence: str):
    if not sentence:
        return []
    # If text has multiple lines, segments are the individual lines
    if "\n" in sentence:
        lines = [l.strip() for l in sentence.split("\n") if l.strip()]
        if len(lines) > 1:
            return lines

    parts = [p.strip() for p in re.split(r"[,;]+", sentence) if p.strip()]
    if len(parts) <= 1:
        words = sentence.split()
        if len(words) >= 6:
            mid = len(words) // 2
            return [" ".join(words[:mid]), " ".join(words[mid:])]
        return [sentence]
    return parts

def extract_key_vocab(sentence: str):
    if not sentence:
        return []
    vocab_map = get_vocab_dict()
    words = re.findall(r"[a-zA-Z]+", sentence.lower())
    found = []
    seen = set()
    stopwords = {"a", "an", "the", "in", "on", "at", "to", "for", "is", "are", "was", "were", "be", "been", "has", "have", "had", "he", "she", "it", "they", "we", "you", "i", "his", "her", "their", "our", "my", "your", "and", "but", "or", "so", "if", "not"}

    for w in words:
        if w in stopwords or len(w) < 3 or w in seen:
            continue
        item = vocab_map.get(w)
        if not item and w.endswith("ing") and len(w) > 5:
            item = vocab_map.get(w[:-3]) or vocab_map.get(w[:-4])
        if not item and w.endswith("ed") and len(w) > 4:
            item = vocab_map.get(w[:-2]) or vocab_map.get(w[:-1])
        if not item and w.endswith("s") and len(w) > 4:
            item = vocab_map.get(w[:-1])

        if item:
            seen.add(w)
            found.append({
                "word": item["word"],
                "ipa": item["ipa"],
                "meaning": item["meaning"] or "Từ vựng trọng tâm",
                "part_of_speech": item["part_of_speech"] or "n/v/adj"
            })
        elif len(w) >= 5 and w not in seen:
            seen.add(w)
            found.append({
                "word": w.capitalize(),
                "ipa": "",
                "meaning": "Từ khóa trong bài",
                "part_of_speech": "vocab"
            })

    return found[:6]

def generate_phonetic_tips(sentence: str):
    insights = []
    words = sentence.split()
    for i in range(len(words) - 1):
        w1 = re.sub(r"[^\w]", "", words[i].lower())
        w2 = re.sub(r"[^\w]", "", words[i+1].lower())
        if w1 and w2 and len(w1) > 1 and len(w2) > 1:
            if w1[-1] in "bcdfgklmnprstvz" and w2[0] in "aeiou":
                insights.append(f"Nối âm (Linking): '{w1} + {w2}' đọc lướt nối phụ âm sang nguyên âm.")
                break

    lower = sentence.lower()
    if "climb" in lower:
        insights.append("Âm câm: 'b' trong 'climbing' là âm câm, phát âm /'klaɪ.mɪŋ/.")
    if "behind" in lower:
        insights.append("Giảm âm tiền tố: 'be-' phát âm lướt nhẹ /bɪ/, trọng âm chính rơi vào /haɪnd/.")
    if "counter" in lower or "water" in lower:
        insights.append("Biến âm Flap-T: Âm /t/ giữa 2 nguyên âm thường phát âm lướt nhẹ thành âm vỗ kiểu Mỹ.")
    if "has been" in lower or "have been" in lower:
        insights.append("Dạng giảm âm (Weak form): 'been' thường phát âm nhanh thành /bɪn/.")

    if not insights:
        insights.append("Chú ý phát âm rõ âm đuôi (ending sounds: /s/, /z/, /t/, /d/) và giữ nhịp điệu tự nhiên.")

    return insights

def clean_tok(t: str) -> str:
    if not t:
        return ""
    s = t.replace("’", "'").replace("‘", "'").replace("`", "'").replace("´", "'")
    s = re.sub(r"^[\s\"'.,!?;:()\[\]{}]+|[\s\"'.,!?;:()\[\]{}]+$", "", s.lower().strip())
    return re.sub(r"[^\w']", "", s)

def comp_tok(t: str) -> str:
    cleaned = clean_tok(t)
    if cleaned in {'3', 'three'}:
        return 'three'
    return clean_tok(t).replace("'", "")

def comparison_units(tokens):
    units = []
    index = 0
    while index < len(tokens):
        if clean_tok(tokens[index]) == 'i' and index + 1 < len(tokens) and clean_tok(tokens[index + 1]) == 'am':
            units.append(('im', tokens[index:index + 2]))
            index += 2
        else:
            units.append((comp_tok(tokens[index]), tokens[index:index + 1]))
            index += 1
    return units

def diff_token_sequence(t_tokens, u_tokens):
    target_units = comparison_units(t_tokens)
    user_units = comparison_units(u_tokens)
    # Align equivalent phrases while keeping the original target word count.
    if len(target_units) != len(t_tokens) or len(user_units) != len(u_tokens):
        matcher = difflib.SequenceMatcher(None, [key for key, _ in target_units], [key for key, _ in user_units])
        diff = []
        counts = dict(correct=0, wrong=0, missing=0, extra=0)
        for tag, i1, i2, j1, j2 in matcher.get_opcodes():
            if tag == 'equal':
                for (_, target), (_, user) in zip(target_units[i1:i2], user_units[j1:j2]):
                    for index, word in enumerate(target):
                        display = user[index] if len(user) == len(target) else (' '.join(user) if index == 0 else '')
                        diff.append(dict(status='correct', word=display, target=word))
                        counts['correct'] += 1
            else:
                target = [word for _, words in target_units[i1:i2] for word in words]
                user = [word for _, words in user_units[j1:j2] for word in words]
                for index in range(max(len(target), len(user))):
                    expected = target[index] if index < len(target) else ''
                    actual = user[index] if index < len(user) else ''
                    status = 'wrong' if expected and actual else 'missing' if expected else 'extra'
                    diff.append(dict(status=status, word=actual or expected, target=expected))
                    counts[status] += 1
        return diff, counts['correct'], counts['wrong'], counts['missing'], counts['extra']
    t_comp = [comp_tok(t) for t in t_tokens]
    u_comp = [comp_tok(u) for u in u_tokens]

    matcher = difflib.SequenceMatcher(None, t_comp, u_comp)
    diff = []
    correct_count = 0
    wrong_count = 0
    missing_count = 0
    extra_count = 0

    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        if tag == "equal":
            for idx in range(i1, i2):
                diff.append({
                    "status": "correct",
                    "word": u_tokens[j1 + (idx - i1)],
                    "target": t_tokens[idx]
                })
                correct_count += 1
        elif tag == "replace":
            t_sub = t_tokens[i1:i2]
            u_sub = u_tokens[j1:j2]
            max_len = max(len(t_sub), len(u_sub))
            for idx in range(max_len):
                t_w = t_sub[idx] if idx < len(t_sub) else ""
                u_w = u_sub[idx] if idx < len(u_sub) else ""
                if t_w and u_w:
                    diff.append({
                        "status": "wrong",
                        "word": u_w,
                        "target": t_w
                    })
                    wrong_count += 1
                elif u_w and not t_w:
                    diff.append({
                        "status": "extra",
                        "word": u_w,
                        "target": ""
                    })
                    extra_count += 1
                elif not u_w and t_w:
                    diff.append({
                        "status": "missing",
                        "word": t_w,
                        "target": t_w
                    })
                    missing_count += 1
        elif tag == "delete":
            for idx in range(i1, i2):
                diff.append({
                    "status": "missing",
                    "word": t_tokens[idx],
                    "target": t_tokens[idx]
                })
                missing_count += 1
        elif tag == "insert":
            for jdx in range(j1, j2):
                diff.append({
                    "status": "extra",
                    "word": u_tokens[jdx],
                    "target": ""
                })
                extra_count += 1

    return diff, correct_count, wrong_count, missing_count, extra_count

def compute_alignment_diff(target_text: str, user_text: str):
    t_lines = [l.strip() for l in target_text.split("\n") if l.strip()]
    u_lines = [l.strip() for l in user_text.split("\n") if l.strip()]

    # If target has multiple lines (e.g. Part 1 with 4 options, Part 2 Q + 3 options, Part 3/4)
    if len(t_lines) > 1:
        line_diffs = []
        total_correct = 0
        total_wrong = 0
        total_missing = 0
        total_extra = 0
        total_target_words = 0
        flattened_diff = []

        # If user typed multiple lines or single line
        if len(u_lines) > 1 or (len(u_lines) == 1 and len(u_lines[0].split()) <= max(8, len(t_lines[0].split()) * 2)):
            for idx, t_line in enumerate(t_lines):
                u_line = u_lines[idx] if idx < len(u_lines) else ""

                m_prefix = re.match(r"^(\([A-D]\)|[A-D]\.|Question:|Q:|M:|W:)\s*", t_line, flags=re.I)
                adjusted_u_line = u_line
                label = f"Dòng {idx + 1}"
                if m_prefix:
                    prefix_str = m_prefix.group(1).strip()
                    p_up = prefix_str.upper()
                    if p_up in ["(A)", "A."]:
                        label = "Phương án (A)"
                    elif p_up in ["(B)", "B."]:
                        label = "Phương án (B)"
                    elif p_up in ["(C)", "C."]:
                        label = "Phương án (C)"
                    elif p_up in ["(D)", "D."]:
                        label = "Phương án (D)"
                    elif p_up in ["QUESTION:", "Q:"]:
                        label = "Câu hỏi"
                    elif p_up == "M:":
                        label = "Người nam (M)"
                    elif p_up == "W:":
                        label = "Người nữ (W)"

                    if u_line and not re.match(rf"^{re.escape(prefix_str)}", u_line, flags=re.I):
                        adjusted_u_line = f"{prefix_str} {u_line}".strip()
                elif idx == 0 and any(re.match(r"^\([A-D]\)", l) for l in t_lines[1:]):
                    label = "Câu hỏi"

                l_diff, l_corr, l_wr, l_mis, l_ext = diff_token_sequence(t_line.split(), adjusted_u_line.split())
                total_correct += l_corr
                total_wrong += l_wr
                total_missing += l_mis
                total_extra += l_ext
                total_target_words += len(t_line.split())
                flattened_diff.extend(l_diff)

                line_acc = round((l_corr / max(1, len(t_line.split()))) * 100, 1)
                line_diffs.append({
                    "line_number": idx + 1,
                    "label": label,
                    "target_line": t_line,
                    "user_line": u_line,
                    "diff": l_diff,
                    "accuracy_pct": line_acc
                })

            if len(u_lines) > len(t_lines):
                for idx in range(len(t_lines), len(u_lines)):
                    extra_words = u_lines[idx].split()
                    extra_diff = [{"status": "extra", "word": w, "target": ""} for w in extra_words]
                    total_extra += len(extra_words)
                    flattened_diff.extend(extra_diff)
                    line_diffs.append({
                        "line_number": idx + 1,
                        "label": f"Dòng thừa {idx + 1}",
                        "target_line": "",
                        "user_line": u_lines[idx],
                        "diff": extra_diff,
                        "accuracy_pct": 0.0
                    })
        else:
            # User typed into 1 single paragraph
            flattened_diff, total_correct, total_wrong, total_missing, total_extra = diff_token_sequence(
                target_text.split(), user_text.split()
            )
            total_target_words = len(target_text.split())
            line_diffs = []
            curr_pos = 0
            for idx, t_line in enumerate(t_lines):
                t_words_count = len(t_line.split())
                l_diff = flattened_diff[curr_pos : curr_pos + t_words_count]
                curr_pos += t_words_count
                l_corr = sum(1 for d in l_diff if d.get("status") == "correct")
                line_acc = round((l_corr / max(1, t_words_count)) * 100, 1)
                line_diffs.append({
                    "line_number": idx + 1,
                    "label": f"Dòng {idx + 1}",
                    "target_line": t_line,
                    "user_line": "",
                    "diff": l_diff,
                    "accuracy_pct": line_acc
                })

        accuracy = round((total_correct / max(1, total_target_words)) * 100, 1)
    else:
        # Single line target
        flattened_diff, total_correct, total_wrong, total_missing, total_extra = diff_token_sequence(
            target_text.split(), user_text.split()
        )
        total_target_words = len(target_text.split())
        accuracy = round((total_correct / max(1, total_target_words)) * 100, 1)
        line_diffs = [{
            "line_number": 1,
            "label": "Toàn bộ câu",
            "target_line": target_text,
            "user_line": user_text,
            "diff": flattened_diff,
            "accuracy_pct": accuracy
        }]

    if accuracy >= 95.0:
        feedback = "Tuyệt đỉnh! Bạn nghe và gõ chính xác gần như trọn vẹn từng từ."
    elif accuracy >= 80.0:
        feedback = "Rất tốt! Bạn nắm bắt hầu hết các câu/đáp án, chỉ thiếu sót một vài chi tiết nhỏ."
    elif accuracy >= 50.0:
        feedback = "Khá tốt! Bạn đã nghe được nhiều từ khóa chính. Hãy nghe lại để hoàn thiện các câu."
    else:
        feedback = "Hãy bấm nghe lại (Phím Tab) và tập trung vào từng cụm từ để hoàn thiện bài nghe."

    return {
        "is_correct": accuracy >= 90.0,
        "accuracy": accuracy,
        "accuracy_pct": accuracy,
        "stats": {
            "correct_words": total_correct,
            "wrong_words": total_wrong,
            "missing_words": total_missing,
            "extra_words": total_extra,
            "total_target_words": total_target_words
        },
        "target_text": target_text,
        "diff": flattened_diff,
        "line_diffs": line_diffs,
        "feedback": feedback
    }

@router.get("/sets")
def list_dictation_sets(
    part: str = Query(None), collection: str = Query(None),
    limit: int = Query(50, ge=1, le=500), page: int = Query(1, ge=1)
):
    sets = get_sets()
    if isinstance(part, str) and part != "all":
        sets = [s for s in sets if str(s["part"]) == part.lower().replace("part", "").strip()]
    if isinstance(collection, str) and collection != "all":
        sets = [s for s in sets if collection.lower() in s["collection"].lower()]
    page = page if isinstance(page, int) else 1
    limit = limit if isinstance(limit, int) else 50
    return {"total": len(sets), "page": page, "limit": limit, "sets": [
        {**item, "id": public_study_id(str(item["id"])),
         "item_ids": [public_study_id(str(challenge_id)) for challenge_id in item.get("item_ids", [])]}
        for item in sets[(page - 1) * limit:page * limit]
    ]}


@router.get("/sets/{set_id}")
def get_dictation_set_items(set_id: str):
    set_id = _resolve_dictation_id(set_id, "set_id")
    items = [c for c in get_challenges() if c["set_id"] == set_id]
    if not items:
        raise HTTPException(status_code=404, detail="Dictation set not found")
    items = [{**item,
              "key_vocab": item.get("key_vocab") or extract_key_vocab(item["full_sentence"]),
              "phonetic_tips": generate_phonetic_tips(item["full_sentence"])} for item in items]
    return {"set_id": public_study_id(set_id), "total_items": len(items),
            "items": public_media_payload(_public_dictation_payload(items))}


@router.get("/challenges/{challenge_id}")
def get_single_challenge(challenge_id: str):
    challenges = get_challenges()
    challenge_id = _resolve_dictation_id(challenge_id, "id")
    target = next((c for c in challenges if c["id"] == challenge_id), None)
    if not target:
        raise HTTPException(status_code=404, detail=f"Không tìm thấy bài nghe {challenge_id}")
    return public_media_payload(_public_dictation_payload(target))

@router.get("/challenges")
def list_challenges(
    part: int = Query(None),
    difficulty: str = Query(None),
    challenge_id: str = Query(None),
    limit: int = Query(100, ge=1, le=500),
    page: int = Query(1, ge=1)
):
    challenges = get_challenges()
    filtered = challenges

    if challenge_id:
        challenge_id = _resolve_dictation_id(challenge_id, "id")
        target = next((c for c in challenges if c["id"] == challenge_id), None)
        if target:
            other = [c for c in filtered if c["id"] != challenge_id]
            filtered = [target] + other

    if part is not None and not hasattr(part, "default") and str(part).lower() != "all":
        try:
            p_val = int(part)
            filtered = [c for c in filtered if c.get("part") == p_val]
        except (ValueError, TypeError):
            pass

    if difficulty and difficulty != "all" and not hasattr(difficulty, "default"):
        filtered = [c for c in filtered if str(c.get("difficulty", "")).lower() == str(difficulty).lower()]

    page_num = page if isinstance(page, int) else getattr(page, "default", 1) or 1
    limit_num = limit if isinstance(limit, int) else getattr(limit, "default", 100) or 100
    start = (page_num - 1) * limit_num
    paged = filtered[start:start + limit_num]

    result = []
    for c in paged:
        result.append({
            "id": c["id"],
            "set_id": c.get("set_id"),
            "part": c.get("part", 1),
            "title": c.get("title") or f"Luyện nghe Part {c.get('part', 1)}",
            "audio_url": c.get("audio_url") or "",
            "full_sentence": c.get("full_sentence") or "",
            "lines": c.get("lines") or [],
            "blanks_sentence": c.get("blanks_sentence"),
            "keywords": c.get("keywords") or [],
            "vietnamese_translation": c.get("vietnamese_translation") or "",
            "difficulty": c.get("difficulty") or "Medium",
            "segments": c.get("segments") or [],
            "phonetic_tips": c.get("phonetic_tips") or [],
            "key_vocab": c.get("key_vocab") or [],
            "image_url": c.get("image_url"),
            "options": c.get("options"),
            "question_text": c.get("question_text"),
            "correct_answer": c.get("correct_answer")
        })
    return {
        "total": len(filtered),
        "total_pages": math.ceil(len(filtered) / limit_num),
        "page": page_num,
        "limit": limit_num,
        "challenges": public_media_payload(_public_dictation_payload(result))
    }

@router.post("/check")
def check_dictation(payload: dict):
    user_text = str(payload.get("user_text") or "").strip()
    target_text = str(payload.get("target_text") or "")
    if len(user_text) > 2000 or len(target_text) > 2000:
        raise HTTPException(status_code=400, detail="Văn bản kiểm tra vượt quá giới hạn 2000 ký tự.")
    challenge_id = payload.get("challenge_id") or payload.get("question_id")
    if challenge_id:
        challenge_id = _resolve_dictation_id(str(challenge_id), "id")

    found_challenge = None
    if challenge_id:
        challenges = get_challenges()
        found_challenge = next((c for c in challenges if c["id"] == challenge_id), None)
        if found_challenge and not target_text:
            target_text = found_challenge.get("full_sentence", "")

    if not target_text:
        target_text = "The quick brown fox jumps over the lazy dog"

    res = compute_alignment_diff(target_text, user_text)

    vi_trans = ""
    if found_challenge:
        vi_trans = found_challenge.get("vietnamese_translation") or ""

    res["segments"] = extract_segments(target_text)
    res["explanation"] = {
        "translation_vi": vi_trans,
        "phonetic_tips": generate_phonetic_tips(target_text),
        "grammar_note": f"Cấu trúc câu Part {found_challenge.get('part', 1) if found_challenge else 1}: Chú ý sự hòa hợp giữa chủ ngữ và vị ngữ, thì của động từ và các cụm giới từ chỉ địa điểm/phương hướng.",
        "key_vocab": extract_key_vocab(target_text)
    }

    return res

@router.post("/submit-attempt")
def submit_dictation_attempt(
    payload: Dict[str, Any] = Body(...),
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Persist user dictation attempt in DB for cross-device sync and streak calculation."""
    challenge_id = str(payload.get("challenge_id") or payload.get("question_id") or "").strip()
    if not challenge_id:
        raise HTTPException(status_code=400, detail="challenge_id is required")
    challenge_id = _resolve_dictation_id(challenge_id, "id")

    set_id = str(payload.get("set_id") or "").strip()
    set_id = _resolve_dictation_id(set_id, "set_id") if set_id else set_id
    part_val = payload.get("part")
    if not set_id or part_val is None:
        found = next((c for c in get_challenges() if c.get("id") == challenge_id), None)
        if found:
            set_id = set_id or str(found.get("set_id") or "")
            if part_val is None:
                part_val = found.get("part", 1)

    if isinstance(part_val, bool):
        part_num = 1
    else:
        try:
            part_num = max(1, min(4, int(part_val or 1)))
        except (ValueError, TypeError, OverflowError):
            part_num = 1

    try:
        raw_acc = float(payload.get("accuracy_pct") or 0.0)
        accuracy_pct = max(0.0, min(100.0, raw_acc)) if math.isfinite(raw_acc) else 0.0
    except (ValueError, TypeError, OverflowError):
        accuracy_pct = 0.0

    is_correct = bool(payload.get("is_correct"))
    raw_time_spent = payload.get("time_spent_sec")
    if isinstance(raw_time_spent, bool):
        time_spent_sec = 30
    else:
        try:
            time_spent_sec = max(1, min(1800, int(raw_time_spent or 30)))
        except (ValueError, TypeError, OverflowError):
            time_spent_sec = 30

    key = submission_key(payload)
    lock_learner(db, user.id)
    attempts = db.query(models.DictationAttempt).filter_by(user_id=user.id)
    existing = (
        attempts.filter_by(client_attempt_id=key).first() if key else
        attempts.filter_by(challenge_id=challenge_id, accuracy_pct=round(accuracy_pct, 1), is_correct=is_correct,
                           time_spent_sec=time_spent_sec)
        .filter(models.DictationAttempt.created_at >= utc_now() - timedelta(seconds=10)).first()
    )
    if existing:
        if existing.challenge_id != challenge_id:
            raise HTTPException(status_code=409, detail="Mã lượt nộp đã được dùng cho bài khác.")
        profile = user.profile
        return {"status": "success", "attempt_id": existing.id, "deduplicated": True, "coins_added": 0,
                "streak_days": profile.streak_days if profile else 0,
                "today_minutes": profile.today_minutes_completed if profile else 0}

    attempt = models.DictationAttempt(
        user_id=user.id,
        challenge_id=challenge_id,
        client_attempt_id=key,
        set_id=set_id,
        part=part_num,
        accuracy_pct=round(accuracy_pct, 1),
        is_correct=is_correct,
        time_spent_sec=time_spent_sec,
        created_at=utc_now(),
    )
    db.add(attempt)
    progress = record_study_progress(db, user, attempt, "dictation")
    db.commit()
    return {"status": "success", **progress}


@router.get("/history")
def get_dictation_history(
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Return aggregated per-challenge dictation progress for the authenticated user."""
    rows = db.query(models.DictationAttempt).filter(
        models.DictationAttempt.user_id == user.id
    ).order_by(models.DictationAttempt.created_at.desc(), models.DictationAttempt.id.desc()).limit(5000).all()[::-1]

    history: Dict[str, Dict[str, Any]] = {}
    for r in rows:
        challenge_id = public_study_id(r.challenge_id)
        existing = history.get(challenge_id)
        iso_ts = to_iso_utc(r.created_at) or ""
        if existing:
            existing["bestAccuracy"] = max(existing["bestAccuracy"], float(r.accuracy_pct or 0.0))
            existing["lastAccuracy"] = float(r.accuracy_pct or 0.0)
            existing["completedAt"] = iso_ts
            existing["isCorrect"] = bool(existing["isCorrect"] or r.is_correct)
        else:
            history[challenge_id] = {
                "challengeId": challenge_id,
                "bestAccuracy": float(r.accuracy_pct or 0.0),
                "lastAccuracy": float(r.accuracy_pct or 0.0),
                "completedAt": iso_ts,
                "isCorrect": bool(r.is_correct),
            }

    return {"status": "success", "history": history}


TTS_CACHE_DIR = DATA_DIR / "media" / "cache" / "tts"
TTS_CACHE_DIR.mkdir(parents=True, exist_ok=True)


def _split_tts_chunks(text: str, max_len: int = 140) -> List[str]:
    """Split long sentences into <=max_len chunks at natural punctuation/word boundaries for Google TTS."""
    normalized = " ".join((text or "").split())
    if len(normalized) <= max_len:
        return [normalized] if normalized else []

    raw_clauses = re.split(r"(?<=[.!?;:,])\s+", normalized)
    chunks: List[str] = []
    current = ""

    def flush_long_word_sequence(seg: str):
        nonlocal current
        for word in seg.split(" "):
            while len(word) > max_len:
                if current:
                    chunks.append(current)
                    current = ""
                chunks.append(word[:max_len])
                word = word[max_len:]
            if not current:
                current = word
            elif len(current) + 1 + len(word) <= max_len:
                current = f"{current} {word}"
            else:
                chunks.append(current)
                current = word

    for clause in raw_clauses:
        clause = clause.strip()
        if not clause:
            continue
        if len(clause) > max_len:
            flush_long_word_sequence(clause)
        elif not current:
            current = clause
        elif len(current) + 1 + len(clause) <= max_len:
            current = f"{current} {clause}"
        else:
            chunks.append(current)
            current = clause

    if current:
        chunks.append(current)
    return chunks


def _strip_id3v2(mp3_bytes: bytes) -> bytes:
    """Strip ID3v2 tag header when concatenating multiple MP3 chunks cleanly."""
    if len(mp3_bytes) > 10 and mp3_bytes[:3] == b"ID3":
        flags = mp3_bytes[5]
        size = (
            ((mp3_bytes[6] & 0x7F) << 21)
            | ((mp3_bytes[7] & 0x7F) << 14)
            | ((mp3_bytes[8] & 0x7F) << 7)
            | (mp3_bytes[9] & 0x7F)
        )
        end = 10 + size + (10 if (flags & 0x10) else 0)
        if end < len(mp3_bytes):
            return mp3_bytes[end:]
    return mp3_bytes


def _fetch_tts_chunk(chunk_text: str) -> bytes:
    """Fetch raw MP3 audio bytes for a single <=140-char chunk from Google Translate TTS."""
    import urllib.request
    from urllib.parse import quote
    tts_url = f"https://translate.google.com/translate_tts?ie=UTF-8&tl=en&client=tw-ob&q={quote(chunk_text)}"
    req = urllib.request.Request(tts_url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=8) as resp:
        return resp.read(512 * 1024 + 1)


@router.get("/tts")
async def get_dictation_tts(text: str = Query(..., min_length=1, max_length=1000)):
    try:
        return await run_external_operation(_get_dictation_tts, text)
    except TimeoutError:
        raise HTTPException(status_code=504, detail="Dịch vụ đọc văn bản phản hồi quá chậm.")


def _get_dictation_tts(text: str):
    """
    High-quality text-to-speech audio endpoint with disk caching and long-text chunking for dictation games.
    """
    clean_text = text.strip()
    if not clean_text:
        raise HTTPException(status_code=400, detail="Text is required")

    text_hash = hashlib.sha256(clean_text.encode("utf-8")).hexdigest()[:20]
    cached_file = TTS_CACHE_DIR / f"{text_hash}.mp3"

    if cached_file.is_file() and cached_file.stat().st_size > 0:
        return FileResponse(
            path=str(cached_file),
            media_type="audio/mpeg",
            headers={"Cache-Control": "public, max-age=31536000, immutable"}
        )

    try:
        chunks = _split_tts_chunks(clean_text, max_len=140)
        parts: List[bytes] = []
        for idx, chunk in enumerate(chunks):
            chunk_bytes = _fetch_tts_chunk(chunk)
            if not chunk_bytes or not 100 < len(chunk_bytes) <= 512 * 1024:
                raise ValueError(f"Empty/invalid TTS response for chunk {idx}")
            parts.append(chunk_bytes if idx == 0 else _strip_id3v2(chunk_bytes))

        data = b"".join(parts)
        if data and len(data) > 100:
            tmp_file = cached_file.with_name(f"{cached_file.stem}.{uuid.uuid4().hex[:8]}.tmp")
            try:
                tmp_file.write_bytes(data)
                tmp_file.replace(cached_file)
            finally:
                tmp_file.unlink(missing_ok=True)
            return FileResponse(
                path=str(cached_file),
                media_type="audio/mpeg",
                headers={"Cache-Control": "public, max-age=31536000, immutable"}
            )
    except Exception as e:
        logger.warning("TTS fetch error: %s", type(e).__name__)

    raise HTTPException(status_code=502, detail="Unable to generate TTS audio")

@router.post("/ai-diagnose", dependencies=[Depends(require_ai_quota)])
def ai_diagnose_dictation(
    payload: Dict[str, Any] = Body(...),
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    challenge_id = str(payload.get("challenge_id") or "").strip()[:120] or "custom"
    target_text = str(payload.get("target_text") or "").strip()
    user_text = str(payload.get("user_text") or "").strip()
    raw_part = payload.get("part")
    if isinstance(raw_part, bool):
        raise HTTPException(status_code=400, detail="Giá trị part không hợp lệ.")
    try:
        part = max(1, min(4, int(raw_part if raw_part not in (None, "") else 1)))
    except (ValueError, TypeError, OverflowError):
        part = 1
    if not target_text or not user_text:
        raise HTTPException(status_code=400, detail="Cần có câu chuẩn và câu bạn đã gõ để AI phân tích lỗi nghe.")
    from ai_enhancements import diagnose_dictation_error
    return diagnose_dictation_error(db, challenge_id=challenge_id, target_text=target_text, user_text=user_text, part=part)
