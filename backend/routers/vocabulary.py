from typing import Optional, List, Dict, Any
from datetime import datetime, timedelta
from media_resolver import resolve_media_url
from fastapi import APIRouter, Depends, Query, HTTPException
from sqlalchemy.orm import Session
import json
import logging
import threading
from pathlib import Path
from urllib.parse import quote
from database import get_db
from timezone_utils import utc_now, format_vn_datetime, to_iso_utc
import models
from auth import get_current_user, get_current_user_optional, is_user_vip_active
from rate_limit import require_ai_quota

router = APIRouter(prefix="/api/vocabulary", tags=["vocabulary"])

BASE_DIR = Path(__file__).resolve().parent.parent.parent
DATA_DIR = BASE_DIR / "data" / "data"
WEB_READY_DIR = DATA_DIR / "web_ready"
VOCAB_FILE = WEB_READY_DIR / "vocabulary_bank.json"

logger = logging.getLogger(__name__)
_vocab_lock = threading.Lock()
_vocab_cache = None

def get_vocab_bank():
    global _vocab_cache
    with _vocab_lock:
        return _get_vocab_bank_locked()


def _get_vocab_bank_locked():
    global _vocab_cache
    if _vocab_cache is None:
        if VOCAB_FILE.exists():
            try:
                raw_list = json.loads(VOCAB_FILE.read_text(encoding="utf-8"))
                processed = []
                for item in raw_list:
                    # Parse meanings or meanings_json
                    meanings = []
                    meanings_raw = item.get("meanings") or item.get("meanings_json")
                    if meanings_raw:
                        if isinstance(meanings_raw, str):
                            try:
                                meanings = json.loads(meanings_raw)
                            except Exception:
                                meanings = []
                        elif isinstance(meanings_raw, list):
                            meanings = meanings_raw

                    first_meaning = meanings[0] if meanings and isinstance(meanings[0], dict) else {}
                    word_str = str(item.get("word") or "").strip()
                    resolved_us = resolve_media_url(item.get("audio_us"), media_type="audio") if item.get("audio_us") else None
                    resolved_uk = resolve_media_url(item.get("audio_uk"), media_type="audio") if item.get("audio_uk") else None
                    resolved_main = resolve_media_url(
                        item.get("audio_url") or item.get("audio_us") or item.get("audio_uk"),
                        media_type="audio",
                    ) if (item.get("audio_url") or item.get("audio_us") or item.get("audio_uk")) else None
                    tts_fallback = f"/api/dictation/tts?text={quote(word_str[:120])}" if word_str else None
                    if not resolved_us:
                        resolved_us = resolved_main or tts_fallback
                    if not resolved_main:
                        resolved_main = resolved_us or resolved_uk or tts_fallback

                    processed.append({
                        "id": item["id"],
                        "word": word_str,
                        "ipa": item.get("ipa", ""),
                        "part_name": item.get("part_name", "All"),
                        "test_name": item.get("test_name", ""),
                        "set_name": item.get("set_name", ""),
                        "category": item.get("category") or item.get("topic") or "office",
                        "topic": item.get("topic") or item.get("category") or "office",
                        "level": item.get("level") or "TOEIC 650",
                        "meaning": first_meaning.get("meaning", ""),
                        "meanings": meanings,
                        "part_of_speech": first_meaning.get("part_of_speech", ""),
                        "example": first_meaning.get("example", ""),
                        "example_vi": first_meaning.get("example_vi", ""),
                        "toeic_tip": first_meaning.get("toeic_tip", ""),
                        "word_family": first_meaning.get("word_family") or item.get("word_family") or [],
                        "collocations": first_meaning.get("collocations") or item.get("phrases") or [],
                        "synonyms": item.get("synonyms") or first_meaning.get("synonyms") or [],
                        "antonyms": first_meaning.get("antonyms", []),
                        "audio_us": resolved_us,
                        "audio_uk": resolved_uk,
                        "image_url": resolve_media_url(item.get("image_url"), media_type="image") if item.get("image_url") else None,
                        "audio_url": resolved_main,
                    })
                _vocab_cache = processed
            except Exception as e:
                logger.warning("Error loading vocabulary_bank: %s", type(e).__name__)
                _vocab_cache = []
        else:
            _vocab_cache = []
    return _vocab_cache

TOPIC_ALIASES = {
    "contract": ["contract", "contracts", "hợp đồng", "đàm phán", "hợp đồng & đàm phán", "warranties", "legal"],
    "office": ["office", "văn phòng", "công sở", "văn phòng & công sở", "thủ tục", "họp hành", "bàn ghế", "stationery"],
    "finance": ["finance", "kinh doanh", "tài chính", "kinh doanh & tài chính", "ngân hàng", "kế toán", "thuế", "đầu tư", "chi phí", "banking", "taxes"],
    "personnel": ["personnel", "nhân sự", "tuyển dụng", "nhân sự & tuyển dụng", "phỏng vấn", "lương", "đãi ngộ", "thăng chức", "hiring"],
    "travel": ["travel", "du lịch", "khách sạn", "du lịch & khách sạn", "máy bay", "vé", "hành lý", "tour", "chuyến đi", "airlines", "hotels"],
    "dining": ["dining", "nhà hàng", "sự kiện", "nhà hàng & sự kiện", "ẩm thực", "ăn uống", "bữa trưa", "bữa tối", "tiệc", "cà phê", "restaurant"],
    "marketing": ["marketing", "tiếp thị", "bán hàng", "quảng cáo", "marketing & bán hàng", "thị trường", "khuyến mãi", "sản phẩm", "sales"],
    "technology": ["technology", "kỹ thuật", "thiết bị", "kỹ thuật & thiết bị", "công nghệ", "máy tính", "phần mềm", "phần cứng", "bảo trì", "computers", "electronics"],
    "shopping": ["shopping", "mua sắm", "tiêu dùng", "bán lẻ", "cửa hàng", "siêu thị", "giá cả", "hàng hóa", "retail"],
    "entertainment": ["entertainment", "giải trí", "nghệ thuật", "âm nhạc", "phim ảnh", "rạp chiếu", "sân khấu", "art", "music", "movies"],
    "health": ["health", "y tế", "sức khỏe", "bệnh viện", "bác sĩ", "thuốc", "bảo hiểm", "y khoa", "medical", "hospital"],
    "housing": ["housing", "bất động sản", "nhà ở", "thuê nhà", "căn hộ", "xây dựng", "kiến trúc", "real estate", "property"]
}

TOPIC_PART_NAMES = {
    "contract": ["contract", "warranty", "warranties", "business planning", "agreement", "clause", "terms", "legal"],
    "office": ["office", "board meeting", "procedure", "supplies", "stationery", "correspondence", "department"],
    "finance": ["bank", "banking", "account", "accounting", "finance", "financial", "tax", "taxes", "invoice", "invoices", "investment", "investments"],
    "personnel": ["hire", "hiring", "recruit", "interview", "salary", "salaries", "benefit", "benefits", "promotion", "promotions", "pension", "job advertising", "applying"],
    "travel": ["travel", "flight", "airline", "airlines", "hotel", "hotels", "car rental", "train", "trains", "tourism", "passenger"],
    "dining": ["dining", "eat", "eating", "restaurant", "lunch", "dinner", "cooking", "chef", "meal", "catering", "event", "events", "conference", "conferences"],
    "marketing": ["market", "marketing", "media", "product development", "advertising", "campaign", "client"],
    "technology": ["electronic", "electronics", "computer", "computers", "technology", "device", "quality control", "inventory", "shipping"],
    "shopping": ["shopping", "retail", "store", "supermarket", "discount", "merchandise", "goods", "customer"],
    "entertainment": ["entertainment", "theater", "museum", "museums", "movies", "music", "concert", "exhibition", "art"],
    "health": ["health", "doctor", "dentist", "pharmacy", "medical", "hospital", "clinic", "medicine", "prescription"],
    "housing": ["housing", "apartment", "real estate", "property", "tenant", "landlord", "rent", "construction", "renovation"]
}

TOPIC_KEYWORDS = {
    "contract": ["contract", "agree", "agreement", "negotiat", "clause", "term", "terms", "sign", "signat", "partner", "legal", "lawyer", "attorney", "warrant", "penalt", "obligat", "bind", "settle", "compromise", "commit", "provision", "stipulat", "breach"],
    "office": ["office", "desk", "photocopy", "stationer", "meeting", "colleague", "department", "manager", "memo", "report", "filing", "file", "supplies", "clerk", "cabinet", "cubicle", "fax", "stapler", "document", "agenda", "minutes", "schedule", "supervisor", "admin"],
    "finance": ["financ", "bank", "budget", "invoice", "payment", "pay", "revenue", "profit", "expense", "audit", "account", "tax", "cost", "fund", "invest", "loan", "credit", "debt", "cash", "money", "interest", "currency", "shareholder", "dividend", "balance", "fiscal"],
    "personnel": ["employ", "staff", "recruit", "interview", "resume", "cv", "salary", "wage", "promot", "train", "training", "hire", "candidat", "perform", "benefit", "retire", "pension", "qualificat", "applicant", "personnel", "payroll", "job"],
    "travel": ["flight", "hotel", "airport", "reserv", "luggage", "baggage", "ticket", "tour", "destinat", "itinerary", "passenger", "board", "boarding", "airline", "vacat", "trip", "train", "station", "transit", "passport", "visa", "check-in", "cruise", "subway"],
    "dining": ["restaurant", "menu", "chef", "meal", "food", "cater", "beverage", "drink", "dinner", "lunch", "breakfast", "banquet", "buffet", "recipe", "cook", "order", "waiter", "waitress", "dish", "dine", "dining", "table", "snack", "cafe", "coffee"],
    "marketing": ["market", "client", "custom", "product", "launch", "campaign", "advertis", "survey", "brand", "sale", "sales", "discount", "strateg", "promot", "consum", "competit", "buyer", "distribut", "commercial", "publicit", "billboard", "sponsor"],
    "technology": ["softwar", "hardwar", "comput", "system", "network", "data", "devic", "install", "mainten", "technic", "glitch", "error", "machine", "equip", "screen", "monitor", "digit", "program", "internet", "electronic", "repair", "wire", "cable", "battery", "tool"],
    "shopping": ["shop", "store", "buy", "purchase", "cashier", "receipt", "discount", "refund", "exchange", "mall", "retail", "grocer", "supermarket", "shelf", "cart", "basket", "aisle", "barcode"],
    "entertainment": ["music", "concert", "film", "movie", "theater", "cinema", "show", "perform", "artist", "actor", "actress", "exhibit", "museum", "gallery", "ticket", "festival", "audience", "stage"],
    "health": ["doctor", "health", "hospital", "clinic", "patient", "nurse", "dentist", "medic", "prescription", "pharmacy", "drug", "illness", "symptom", "treatment", "cure", "pain", "injury", "checkup"],
    "housing": ["house", "home", "apart", "rent", "lease", "tenant", "landlord", "flat", "room", "build", "construct", "renovat", "estate", "property", "realtor", "furnish", "decorat", "roof", "plumb"]
}

def resolve_topic_id(cat_input: str) -> str:
    if not cat_input or cat_input.lower() == "all":
        return "all"
    c_lower = cat_input.lower().strip()
    for tid, aliases in TOPIC_ALIASES.items():
        if tid == c_lower or any(a in c_lower for a in aliases):
            return tid
    return c_lower

def match_topic(item: dict, topic_id: str) -> bool:
    if not topic_id or topic_id == "all":
        return True
    target = topic_id.lower().strip()
    item_cat = (item.get("category") or item.get("topic") or "").lower().strip()
    if item_cat:
        resolved_cat = resolve_topic_id(item_cat)
        if resolved_cat in TOPIC_ALIASES:
            return resolved_cat == target
        if resolved_cat == target:
            return True
    pname = (item.get("part_name") or "").lower()
    if any(k in pname for k in TOPIC_PART_NAMES.get(target, [])):
        return True
    
    text = f"{item.get('word') or ''} {item.get('meaning') or ''} {item.get('example') or ''}".lower()
    for kw in TOPIC_KEYWORDS.get(target, []):
        if kw in text:
            return True
    return False

def match_level(item: dict, lvl: str) -> bool:
    if not lvl or lvl.lower() == "all":
        return True
    item_lvl = (item.get("level") or "").lower().strip()
    req_lvl = lvl.lower().strip()
    if req_lvl in item_lvl or item_lvl in req_lvl:
        return True
    w = (item.get("word") or "").strip()
    if "500" in req_lvl:
        return "500" in item_lvl or len(w) <= 6
    elif "650" in req_lvl:
        return "650" in item_lvl or (7 <= len(w) <= 9)
    elif "750" in req_lvl or "900" in req_lvl:
        return "750" in item_lvl or len(w) >= 10
    return True

@router.get("/topic-stats")
def get_topic_stats():
    words = get_vocab_bank()
    counts = {tid: 0 for tid in TOPIC_ALIASES}
    counts["total"] = len(words)
    for w in words:
        cat = resolve_topic_id(w.get("category") or w.get("topic") or "office")
        if cat in counts:
            counts[cat] += 1
        else:
            counts["office"] += 1
    return counts

@router.get("")
def list_vocabulary(
    search: str = Query(None),
    part: str = Query(None),
    category: str = Query(None),
    level: str = Query(None),
    limit: int = Query(50, ge=1, le=10000),
    page: int = Query(1, ge=1)
):
    if not isinstance(page, int):
        page = 1
    if not isinstance(limit, int):
        limit = 50
    words = get_vocab_bank()
    filtered = words

    if search and isinstance(search, str):
        kw = search.lower().strip()
        filtered = [
            w for w in filtered
            if kw in (w.get("word") or "").lower() or kw in (w.get("meaning") or "").lower() or kw in (w.get("example") or "").lower()
        ]

    if part and isinstance(part, str) and part != "all":
        p_clean = part.upper()
        filtered = [w for w in filtered if p_clean in (w.get("part_name") or "").upper()]

    if category and isinstance(category, str) and category != "all":
        tid = resolve_topic_id(category)
        if tid in TOPIC_ALIASES or tid in TOPIC_KEYWORDS:
            filtered = [w for w in filtered if match_topic(w, tid)]
        else:
            cat_clean = category.lower().strip()
            filtered = [
                w for w in filtered
                if cat_clean in (w.get("part_name") or "").lower()
                or cat_clean in (w.get("set_name") or "").lower()
                or cat_clean in (w.get("word") or "").lower()
                or cat_clean in (w.get("meaning") or "").lower()
            ]

    if level and isinstance(level, str) and level != "all":
        filtered = [w for w in filtered if match_level(w, level)]

    start = (page - 1) * limit
    paged = [dict(w) for w in filtered[start:start + limit]]

    # Enrich words with category and level attributes for client UI
    for w in paged:
        if not w.get("level"):
            w_len = len(w.get("word") or "")
            w["level"] = "TOEIC 500" if w_len <= 6 else "TOEIC 650" if w_len <= 9 else "TOEIC 750+"
        if not w.get("category"):
            w["category"] = w.get("topic") or "office"
        if "audio_url" in w and not w.get("audio_us"):
            w["audio_us"] = w["audio_url"]

    return {
        "total": len(filtered),
        "total_bank": len(words),
        "page": page,
        "limit": limit,
        "words": paged
    }


# (Using primary TOPIC_KEYWORDS defined above)

def classify_word_topic(word: str, meaning: str, context: str) -> str:
    text = f"{word} {meaning} {context}".lower()
    for topic, kw_list in TOPIC_KEYWORDS.items():
        if any(kw in text for kw in kw_list):
            return topic
    return "general"

@router.get("/review-due")
def get_vocabulary_review_due(
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Returns words due for review via Spaced Repetition (SRS).
    """
    user_id = user.id
    now = utc_now()
    cards = db.query(models.UserFlashcard).filter(
        models.UserFlashcard.user_id == user_id,
        models.UserFlashcard.next_review_at <= now
    ).order_by(models.UserFlashcard.next_review_at.asc()).limit(30).all()

    return {
        "due_count": len(cards),
        "cards": [
            {
                "id": c.id,
                "word_id": c.word_id,
                "word": c.word,
                "ipa": c.ipa,
                "meaning": c.meaning,
                "part_of_speech": c.part_of_speech,
                "example": c.example,
                "audio_url": c.audio_url,
                "srs_stage": c.srs_stage,
                "interval_days": c.interval_days,
                "repetitions": c.repetitions,
                "next_review_at": to_iso_utc(c.next_review_at) or ""
            }
            for c in cards
        ]
    }

@router.post("/review")
def submit_vocabulary_review(
    payload: dict,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Updates flashcard review intervals using SM-2 Spaced Repetition Algorithm.
    Grade: 1=Again, 2=Hard, 3=Good, 4=Easy
    """
    user_id = user.id
    word_id = payload.get("word_id")
    if word_id is None or isinstance(word_id, (bool, dict, list)) or not str(word_id).strip():
        raise HTTPException(status_code=422, detail="Thiếu word_id hợp lệ.")
    raw_grade = payload.get("grade", 3)
    if isinstance(raw_grade, bool):
        raise HTTPException(status_code=422, detail="Điểm đánh giá (grade) phải là số nguyên từ 1 đến 4")
    try:
        grade = int(raw_grade)
    except (TypeError, ValueError, OverflowError):
        raise HTTPException(status_code=422, detail="Điểm đánh giá (grade) phải là số nguyên từ 1 đến 4")
    if grade not in (1, 2, 3, 4):
        raise HTTPException(status_code=422, detail="Điểm đánh giá (grade) chỉ chấp nhận 1, 2, 3 hoặc 4")

    from sqlalchemy import func
    card = db.query(models.UserFlashcard).filter(
        models.UserFlashcard.user_id == user_id,
        (models.UserFlashcard.word_id == str(word_id)) |
        (func.lower(models.UserFlashcard.word) == str(word_id).strip().lower()) |
        (models.UserFlashcard.id == (int(word_id) if (str(word_id).isascii() and str(word_id).isdigit() and int(word_id) <= 9223372036854775807) else -1))
    ).first()

    if not card:
        if not is_user_vip_active(user):
            saved_count = db.query(models.UserFlashcard).filter(
                models.UserFlashcard.user_id == user_id
            ).count()
            if saved_count >= 30:
                raise HTTPException(
                    status_code=403,
                    detail="Tài khoản gói thường giới hạn lưu tối đa 30 từ vựng. Vui lòng nâng cấp VIP Pro để lưu không giới hạn!"
                )
        # Create card if not exists
        bank = get_vocab_bank()
        found = next((w for w in bank if w["id"] == word_id or (w.get("word") or "").lower() == str(word_id).lower()), None)
        if found:
            card = models.UserFlashcard(
                user_id=user_id,
                word_id=found["id"],
                word=found["word"],
                ipa=found.get("ipa", ""),
                meaning=found.get("meaning", ""),
                part_of_speech=found.get("part_of_speech", ""),
                example=found.get("example", ""),
                audio_url=found.get("audio_url", ""),
                srs_stage=1,
                interval_days=1,
                ease_factor=2.5
            )
            db.add(card)
        else:
            raise HTTPException(status_code=404, detail="Không tìm thấy thẻ từ vựng")

    now = utc_now()
    # SM-2 calculation
    if grade < 3:
        card.srs_stage = max(1, (card.srs_stage or 1) - 1)
        card.repetitions = 0
        card.interval_days = 1
        card.lapses = (card.lapses or 0) + 1
    else:
        card.repetitions = (card.repetitions or 0) + 1
        # Ease factor adjustment
        ef = card.ease_factor or 2.5
        ef = max(1.3, ef + (0.1 - (4 - grade) * (0.08 + (4 - grade) * 0.02)))
        card.ease_factor = round(ef, 2)

        if card.repetitions == 1:
            card.interval_days = 1
        elif card.repetitions == 2:
            card.interval_days = 3
        else:
            card.interval_days = max(1, int((card.interval_days or 1) * card.ease_factor))

        card.srs_stage = min(5, (card.srs_stage or 1) + 1)

    card.last_reviewed_at = now
    card.next_review_at = now + timedelta(days=card.interval_days)

    db.commit()
    return {
        "status": "success",
        "word": card.word,
        "srs_stage": card.srs_stage,
        "interval_days": card.interval_days,
        "next_review_at": format_vn_datetime(card.next_review_at, "%d/%m/%Y")
    }

@router.get("/learned")
def get_learned_vocabulary(
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Returns all vocabulary words learned by the user with SRS status.
    """
    user_id = user.id
    cards = db.query(models.UserFlashcard).filter(
        models.UserFlashcard.user_id == user_id
    ).order_by(models.UserFlashcard.last_reviewed_at.desc()).limit(2000).all()

    return {
        "total": len(cards),
        "words": [
            {
                "id": c.id,
                "word_id": c.word_id,
                "word": c.word,
                "ipa": c.ipa,
                "meaning": c.meaning,
                "part_of_speech": c.part_of_speech,
                "example": c.example,
                "audio_url": c.audio_url,
                "srs_stage": c.srs_stage,
                "interval_days": c.interval_days,
                "repetitions": c.repetitions,
                "last_reviewed": format_vn_datetime(c.last_reviewed_at, "%d/%m/%Y") if c.last_reviewed_at else "Mới thêm",
                "next_review": format_vn_datetime(c.next_review_at, "%d/%m/%Y") if c.next_review_at else ""
            }
            for c in cards
        ]
    }

@router.get("/{word_id}")
def get_word_detail(word_id: str):
    words = get_vocab_bank()
    found = next((w for w in words if w["id"] == word_id or (w.get("word") or "").lower() == word_id.lower()), None)
    if not found:
        raise HTTPException(status_code=404, detail="Không tìm thấy từ vựng")
    return found

@router.post("/ai-story", dependencies=[Depends(require_ai_quota)])
def generate_vocabulary_ai_story(
    payload: Optional[Dict[str, Any]] = None,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    raw_words = (payload or {}).get("words") if isinstance(payload, dict) else None
    words_list: List[Dict[str, str]] = []
    if isinstance(raw_words, list):
        for w in raw_words[:8]:
            if isinstance(w, dict) and w.get("word"):
                words_list.append({"word": str(w.get("word")), "meaning": str(w.get("meaning") or "")})
            elif isinstance(w, str) and w.strip():
                words_list.append({"word": w.strip(), "meaning": ""})

    if not words_list:
        due_cards = (
            db.query(models.UserFlashcard)
            .filter(models.UserFlashcard.user_id == user.id)
            .order_by(models.UserFlashcard.next_review_at.asc())
            .limit(8)
            .all()
        )
        words_list = [{"word": c.word, "meaning": c.meaning or ""} for c in due_cards if c.word]

    if not words_list:
        bank = get_vocab_bank()[:6]
        words_list = [{"word": x.get("word", ""), "meaning": x.get("meaning", "")} for x in bank if x.get("word")]

    from ai_enhancements import generate_vocab_srs_story
    return generate_vocab_srs_story(db, words_list)


@router.post("/ai-nuance", dependencies=[Depends(require_ai_quota)])
def explain_vocabulary_nuance(
    payload: Dict[str, Any],
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    word = str((payload or {}).get("word") or "").strip()
    if not word:
        raise HTTPException(status_code=400, detail="Vui lòng cung cấp từ vựng cần phân tích.")
    meaning = str((payload or {}).get("meaning") or "").strip()
    context = str((payload or {}).get("context") or "").strip()
    from ai_enhancements import explain_vocab_nuance
    return explain_vocab_nuance(db, word=word, meaning=meaning, context=context)
