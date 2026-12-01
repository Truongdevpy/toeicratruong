"""Non-destructive post removal using the existing settings table, and profanity filtering."""
import re
import unicodedata
from sqlalchemy import Integer, cast
from fastapi import HTTPException
import models

PREFIX = 'community_removed_post_'


def visible_posts(query, db):
    removed = db.query(cast(models.SystemSetting.value, Integer)).filter(models.SystemSetting.key.startswith(PREFIX))
    return query.filter(models.CommunityPost.id.notin_(removed))


def post_removed(db, identity):
    return db.query(models.SystemSetting.id).filter(models.SystemSetting.key == PREFIX + str(identity)).first() is not None


ACCENTED_AND_MASKED_PATTERNS = [
    # Explicit accented vulgar words
    r'(?:^|\b|[^\wÀ-ỹ])(?:đ[iịy][t|ch]|đ[ụu]|l[ồoò]n|c[ặa]c|b[uù][ồoò]i|đ[éée]o|đ[ĩi]|điếm|c[a|à]ve|ch[óo]\s*đ[ẻe]|th[ằa]ng\s*ch[óo]|đ[ồo]\s*ch[óo]|m[ẹe]\s*ki[ếe]p|h[ãa]m\s*l[ồo]n|[óo]c\s*ch[óo]|ngu\s*l[ồo]n|b[úu]\s*c[uù]|b[úu]\s*l[ồo]n|m[óo]c\s*l[ồo]n|v[ãa]i\s*l[ồo]n|v[ãa]i\s*c[ặa]c|v[ãa]i\s*đ[áa]i|l[ồo]n\s*qu[èe]|th[ằa]ng\s*l[ồo]n|m[ặa]t\s*l[ồo]n)(?:$|\b|[^\wÀ-ỹ])',
    # Masked / leetspeak words
    r'(?:^|\b|[^\wÀ-ỹ])[đd][\s*._-]*[*xX\?iị1]+[\s*._-]*t(?:$|\b|[^\wÀ-ỹ])',
    r'(?:^|\b|[^\wÀ-ỹ])đ[\s*._-]*[ụu]',
    r'(?:^|\b|[^\wÀ-ỹ])l[\s*._-]*[*xX\?]+[\s*._-]*n(?:$|\b|[^\wÀ-ỹ])',
    r'(?:^|\b|[^\wÀ-ỹ])c[\s*._-]*[*xX\?]+[\s*._-]*c(?:$|\b|[^\wÀ-ỹ])',
    r'(?:^|\b|[^\wÀ-ỹ])b[\s*._-]*[*xX\?]+[\s*._-]*i(?:$|\b|[^\wÀ-ỹ])',
    r'(?:^|\b|[^\wÀ-ỹ])đ[\s*._-]*[éée][\s*._-]*o(?:$|\b|[^\wÀ-ỹ])',
    # English profanities
    r'(?:^|\b|[^\wÀ-ỹ])(?:fuck|fucking|fucker|motherfucker|fck|f\*ck|shit|bullshit|bitch|bitches|asshole|cunt|dick|pussy|bastard|whore|slut|blowjob)(?:$|\b|[^\wÀ-ỹ])',
    r'(?:^|\b|[^\wÀ-ỹ])f[\s*._-]*[*u]+[\s*._-]*c[\s*._-]*k(?:$|\b|[^\wÀ-ỹ])',
    r'(?:^|\b|[^\wÀ-ỹ])b[\s*._-]*[*i]+[\s*._-]*t[\s*._-]*c[\s*._-]*h(?:$|\b|[^\wÀ-ỹ])',
    r'(?:^|\b|[^\wÀ-ỹ])s[\s*._-]*h[\s*._-]*[*i]+[\s*._-]*t(?:$|\b|[^\wÀ-ỹ])',
]

UNACCENTED_PHRASES_PATTERNS = [
    # Acronyms & abbreviations
    r'(?:^|\b|[^\wÀ-ỹ])(?:đm|dm|dmm|đmm|vcl|clgt|cmm|dcm|đcm|vkl|đkmm|đcmm|vcll)(?:$|\b|[^\wÀ-ỹ])',
    r'(?:^|\b|[^\wÀ-ỹ])d[\s*._-]+m(?:$|\b|[^\wÀ-ỹ])',
    r'(?:^|\b|[^\wÀ-ỹ])v[\s*._-]+c[\s*._-]+l(?:$|\b|[^\wÀ-ỹ])',
    r'(?:^|\b|[^\wÀ-ỹ])c[\s*._-]+l[\s*._-]+g[\s*._-]+t(?:$|\b|[^\wÀ-ỹ])',
    # Compound unaccented abusive phrases
    r'(?:^|\b|[^\wÀ-ỹ])(?:dit\s*me|dit\s*con\s*me|du\s*ma|du\s*me|con\s*cac|an\s*cac|dau\s*cac|dau\s*buoi|nhu\s*buoi|ngu\s*lon|ham\s*lon|mat\s*lon|thang\s*lon|cho\s*de|do\s*cho|con\s*cho|con\s*me\s*may|bu\s*cu|bu\s*lon|moc\s*lon|vai\s*lon|vai\s*cac|vai\s*dai|oc\s*cho|lon\s*que|nhu\s*cac|nhu\s*lon|cai\s*cc|do\s*cc|an\s*cc|nhu\s*cc)(?:$|\b|[^\wÀ-ỹ])'
]

_COMPILED_RAW = [re.compile(p, re.IGNORECASE | re.UNICODE) for p in ACCENTED_AND_MASKED_PATTERNS]
_COMPILED_UNACC = [re.compile(p, re.IGNORECASE | re.UNICODE) for p in UNACCENTED_PHRASES_PATTERNS]


def remove_accents(text: str) -> str:
    s = text.replace('đ', 'd').replace('Đ', 'D')
    nfkd = unicodedata.normalize('NFKD', s)
    return ''.join([c for c in nfkd if not unicodedata.combining(c)])


def check_profanity(text: str | None) -> tuple[bool, str | None]:
    """Returns (is_profane, matched_word_or_None)."""
    if not text:
        return False, None

    # Check raw text for accented and masked profanities
    for pattern in _COMPILED_RAW:
        match = pattern.search(text)
        if match:
            return True, match.group(0).strip()

    # Check unaccented text for compound abusive phrases and abbreviations
    unacc = remove_accents(text)
    for pattern in _COMPILED_UNACC:
        match = pattern.search(unacc)
        if match:
            return True, match.group(0).strip()

    return False, None


def validate_content(text: str | None, field_label: str = "Nội dung"):
    """Raises HTTPException 400 if text contains prohibited words."""
    is_bad, matched = check_profanity(text)
    if is_bad:
        raise HTTPException(
            status_code=400,
            detail=f"{field_label} chứa từ ngữ không phù hợp hoặc vi phạm tiêu chuẩn cộng đồng ({matched}). Vui lòng điều chỉnh lại."
        )



_SCRIPT_STYLE_RE = re.compile(r"<\s*(script|style|iframe|object|embed)[^>]*>.*?</\s*\1\s*>", re.IGNORECASE | re.DOTALL)
_HTML_TAG_RE = re.compile(r"<\s*/?[a-zA-Z!][^>]*>")
_DANGEROUS_SCHEME_RE = re.compile(r"(?:javascript|vbscript)\s*:|data\s*:\s*text/html", re.IGNORECASE)
_INLINE_EVENT_RE = re.compile(r"\bon[a-z]+\s*=", re.IGNORECASE)


def sanitize_user_text(text: str | None) -> str:
    """Strip HTML tags, script/style blocks, and dangerous URI/event handlers from user-submitted text."""
    if not text:
        return ""
    cleaned = _SCRIPT_STYLE_RE.sub("", str(text))
    cleaned = _HTML_TAG_RE.sub("", cleaned)
    cleaned = _DANGEROUS_SCHEME_RE.sub("", cleaned)
    cleaned = _INLINE_EVENT_RE.sub("", cleaned)
    return cleaned.strip()
