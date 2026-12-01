"""Dictation content from canonical test files, without media transcoding."""
import html
import json
import re
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parent.parent / "data" / "data"


def clean_text(value):
    value = re.sub(r"</p>|<br\s*/?>", "\n", str(value or ""), flags=re.I)
    return html.unescape(re.sub(r"<[^>]+>", "", value)).strip()


def split_transcript_segments(transcript):
    """Split a Part 3/4 transcript into listenable sentence-sized chunks.

    Canonical master files often store the complete passage as one line. The
    dictation UI still needs multiple replay targets, so use sentence
    boundaries when source line breaks are unavailable.
    """
    text = clean_text(transcript)
    if not text:
        return []
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    if len(lines) > 1:
        return lines
    protected = re.sub(
        r"\b(Mr|Mrs|Ms|Dr|Prof|St|Jr|Sr|No)\.",
        lambda match: f"{match.group(1)}<DOT>",
        text,
        flags=re.IGNORECASE,
    )
    chunks = [
        chunk.replace("<DOT>", ".").strip()
        for chunk in re.split(r"(?<=[.!?])\s+(?=[A-Z0-9])", protected)
        if chunk.strip()
    ]
    return chunks if len(chunks) > 1 else [text]


def local_media(url, data_dir):
    for prefix, folder in (("/media/", "media"), ("/dautoeic_media/", "dautoeic")):
        if url and url.startswith(prefix):
            root = (data_dir / folder).resolve()
            path = (root / url[len(prefix):]).resolve()
            return path.is_relative_to(root) and path.is_file() and path.stat().st_size > 0
    return False


def build_challenges(data_dir=DATA_DIR):
    items = []
    for file in sorted((data_dir / "web_ready" / "mock_tests").glob("*__master.json")):
        data = json.loads(file.read_text(encoding="utf-8"))
        meta = data["meta"]
        test_id = str(meta["id"])
        title = meta.get("title") or meta.get("name") or test_id
        for part in range(1, 5):
            rows = [q for q in data.get("questions" if part < 3 else "passages", [])
                    if str(q.get("part")) == str(part)]
            rows.sort(key=lambda q: int(q.get("question_number") or q.get("order_index") or 0))
            seen = set()
            for row in rows:
                audio = row.get("audio_url") or row.get("local_audio") or ""
                if not local_media(audio, data_dir):
                    continue
                options = row.get("options") or {}
                if part < 3:
                    letters = "ABCD" if part == 1 else "ABC"
                    if not isinstance(options, dict) or not all(clean_text(options.get(k)) for k in letters):
                        continue
                    lines = [f"({k}) {clean_text(options[k])}" for k in letters]
                    if part == 2:
                        question = clean_text(row.get("question_text"))
                        if not question or re.fullmatch(r"(?:Câu|Question)\s*\d+", question, re.I):
                            continue
                        lines.insert(0, question)
                else:
                    transcript = clean_text(row.get("transcript") or row.get("passage_text"))
                    lines = split_transcript_segments(transcript)
                if not lines or audio in seen:
                    continue
                seen.add(audio)
                order = int(row.get("question_number") or row.get("order_index") or len(seen))
                set_id = f"{test_id}__part{part}"
                image = row.get("image_url") or ""
                items.append({
                    "id": f"{set_id}_q{order}", "set_id": set_id,
                    "test_id": test_id, "set_title": f"{title} - Part {part}",
                    "collection": meta.get("collection_name") or "TOEIC",
                    "part": part, "title": f"{title} - Part {part} - {order}",
                    "audio_url": audio, "image_url": image if local_media(image, data_dir) else None,
                    "full_sentence": "\n".join(lines), "lines": lines, "segments": lines,
                    "options": options if part < 3 else None,
                    "question_text": clean_text(row.get("question_text")),
                    "correct_answer": row.get("correct_answer"),
                    "vietnamese_translation": clean_text(row.get("passage_text_2") or row.get("dich")),
                    "difficulty": "Easy" if part == 1 else "Medium" if part < 4 else "Hard",
                    "phonetic_tips": [], "key_vocab": [],
                })
    return items


def group_sets(challenges):
    groups = {}
    for item in challenges:
        group = groups.setdefault(item["set_id"], {
            "id": item["set_id"], "title": item["set_title"], "part": item["part"],
            "collection": item["collection"], "difficulty": item["difficulty"],
            "item_ids": [], "item_count": 0, "line_count": 0,
        })
        group["item_ids"].append(item["id"])
        group["item_count"] += 1
        group["line_count"] += len(item["lines"])
    return list(groups.values())
