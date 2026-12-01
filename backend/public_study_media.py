import base64
import hashlib
import hmac
import json
import re
from functools import lru_cache
from pathlib import Path, PurePosixPath
from urllib.parse import unquote, urlsplit

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESSIV

from auth import SECRET_KEY


MEDIA_PREFIXES = ("/dautoeic_media/", "/media/", "/data/study4/", "/data/dautoeic/")
STUDY_SOURCE = re.compile(r"(?:dautoeic|dauenglish|study[-_]?4|tooich|(?:crack|eco)[-_ ]?toeic)", re.I)
MEDIA_EXTENSIONS = {".mp3", ".wav", ".ogg", ".m4a", ".jpg", ".jpeg", ".png", ".webp", ".gif", ".mp4", ".webm", ".vtt", ".srt"}
_CONTEXT = b"toeic-study-media-v1"
_CIPHER = AESSIV(hmac.digest(SECRET_KEY.encode(), _CONTEXT, hashlib.sha512))


@lru_cache(maxsize=32768)
def public_media_url(value: str) -> str:
    if not value.startswith(MEDIA_PREFIXES) or not STUDY_SOURCE.search(value):
        return value
    path = unquote(urlsplit(value).path)
    ext = PurePosixPath(path).suffix.lower()
    if ext not in MEDIA_EXTENSIONS:
        return value
    encoded = base64.urlsafe_b64encode(_CIPHER.encrypt(path.encode(), [_CONTEXT])).decode().rstrip("=")
    if len(encoded) > 2048:
        return value
    kind = "trimmed" if "/dictation_trimmed/" in path else "original"
    return f"/api/media/asset/{kind}/{encoded}{ext}"


def decode_media_asset(asset: str) -> str | None:
    token, ext = asset.rsplit(".", 1) if "." in asset else ("", "")
    if not (20 <= len(token) <= 2048 and re.fullmatch(r"[a-zA-Z0-9_-]+", token)):
        return None
    try:
        encoded = base64.urlsafe_b64decode(token + "=" * (-len(token) % 4))
        path = _CIPHER.decrypt(encoded, [_CONTEXT]).decode()
    except (ValueError, InvalidTag):
        return None
    suffix = PurePosixPath(path).suffix.lower()
    if path.startswith(MEDIA_PREFIXES) and suffix in MEDIA_EXTENSIONS and suffix == f".{ext}":
        return path
    return None


@lru_cache(maxsize=1)
def _registered_photos() -> dict[str, str]:
    data_dir = Path(__file__).resolve().parents[1] / "frontend" / "src" / "data"
    samples = json.loads((data_dir / "samplePhotoPaths.json").read_text(encoding="utf-8"))
    games = json.loads((data_dir / "gamePhotoBank.json").read_text(encoding="utf-8"))
    assets = {}
    for source in (*samples.values(), *(item["image_url"] for item in games)):
        path = unquote(urlsplit(source).path)
        suffix = PurePosixPath(path).suffix.lower()
        if not path.startswith("/media/") or suffix not in {".jpg", ".jpeg", ".png", ".webp", ".gif"}:
            continue
        if ".." in PurePosixPath(path).parts or "\\" in path:
            continue
        key = hashlib.sha256(source.encode("utf-8")).hexdigest()[:32]
        assets[key + suffix] = path
    return assets


def resolve_registered_photo(asset: str) -> str | None:
    return _registered_photos().get(asset)


def public_media_payload(value):
    if isinstance(value, dict):
        return {key: public_media_payload(item) for key, item in value.items()}
    if isinstance(value, list):
        return [public_media_payload(item) for item in value]
    if isinstance(value, str) and value.startswith(MEDIA_PREFIXES):
        return public_media_url(value)
    return value
