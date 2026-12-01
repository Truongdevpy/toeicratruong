from functools import lru_cache
import hashlib
import json
import logging
import os

logger = logging.getLogger(__name__)
import sqlite3
import threading
import stat
from pathlib import Path
from urllib.parse import unquote

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data" / "data"
MEDIA_DIR = DATA_DIR / "media"
DAU_DIR = DATA_DIR / "dautoeic"
CRAWLER_DB = Path(os.getenv("CRAWLER_DB_PATH") or DATA_DIR / "crawler.db")

_downloads_map = {}
if CRAWLER_DB.exists():
    conn = None
    try:
        conn = sqlite3.connect(str(CRAWLER_DB))
        c = conn.cursor()
        c.execute("SELECT url, local_path FROM downloads WHERE status='completed'")
        for u, p in c.fetchall():
            if u and p:
                _downloads_map[u] = p
    except Exception as e:
        logger.warning("Warning loading downloads_map: %s", type(e).__name__)
    finally:
        if conn is not None:
            conn.close()

IMAGE_CACHE_DIR = MEDIA_DIR / "cache" / "images"
CACHE_MAP_FILE = MEDIA_DIR / "cache" / "image_cache_map.json"
_resolver_lock = threading.Lock()
_image_cache_map = {}

def _load_image_cache_map():
    global _image_cache_map
    _image_cache_map = {}
    if CACHE_MAP_FILE.is_file():
        try:
            with open(CACHE_MAP_FILE, "r", encoding="utf-8") as f:
                _image_cache_map = json.load(f)
        except Exception as e:
            logger.warning("Warning loading image_cache_map: %s", type(e).__name__)

_load_image_cache_map()

LOCAL_MEDIA_MAP_FILE = MEDIA_DIR / "local_downloaded_media_map.json"
_local_downloaded_map = {}

def _load_local_downloaded_map():
    global _local_downloaded_map
    _local_downloaded_map = {}
    if LOCAL_MEDIA_MAP_FILE.is_file():
        try:
            with open(LOCAL_MEDIA_MAP_FILE, "r", encoding="utf-8") as f:
                _local_downloaded_map = json.load(f)
        except Exception as e:
            logger.warning("Warning loading local_downloaded_media_map: %s", type(e).__name__)

_load_local_downloaded_map()

# Fast filename lookup for 4000+ local media files
_filename_map = {}

def _build_filename_index():
    global _filename_map
    _filename_map = {}
    def remember(name, url):
        key = name.lower()
        # The same basename can belong to unrelated tests or sources.
        if key in _filename_map and _filename_map[key] != url:
            _filename_map[key] = ""
        else:
            _filename_map[key] = url
    # 1. Index DauTOEIC media (exclude dictation_trimmed so regular practice keeps full audio)
    if DAU_DIR.exists():
        for root, _, files in os.walk(DAU_DIR):
            if "dictation_trimmed" in root.replace("\\", "/"):
                continue
            for f in files:
                ext = os.path.splitext(f)[1].lower()
                if ext in {".mp3", ".wav", ".ogg", ".m4a", ".jpg", ".jpeg", ".png", ".webp", ".gif"}:
                    rel = os.path.relpath(os.path.join(root, f), DAU_DIR).replace("\\", "/")
                    remember(f, f"/dautoeic_media/{rel}")

    # 2. Index Study4 / general media
    if MEDIA_DIR.exists():
        for root, _, files in os.walk(MEDIA_DIR):
            for f in files:
                ext = os.path.splitext(f)[1].lower()
                if ext in {".mp3", ".wav", ".ogg", ".m4a", ".jpg", ".jpeg", ".png", ".webp", ".gif"}:
                    rel = os.path.relpath(os.path.join(root, f), MEDIA_DIR).replace("\\", "/")
                    remember(f, f"/media/{rel}")

_build_filename_index()

@lru_cache(maxsize=4096)
def _resolved_media_root(root: Path) -> Path:
    return root.resolve()


@lru_cache(maxsize=32768)
def _file_exists_on_disk(url: str) -> bool:
    for prefix, root in (("/media/", MEDIA_DIR), ("/dautoeic_media/", DAU_DIR), ("/data/", DATA_DIR)):
        if url.startswith(prefix):
            rel = unquote(url[len(prefix):].split("?", 1)[0]).replace("\\", "/")
            resolved_root = _resolved_media_root(root)
            try:
                candidate = resolved_root / rel
                candidate = _resolved_media_root(candidate.parent) / candidate.name
                if not candidate.is_relative_to(resolved_root):
                    return False
                metadata = candidate.lstat()
                if stat.S_ISLNK(metadata.st_mode) or getattr(metadata, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT:
                    return candidate.resolve().is_relative_to(resolved_root) and candidate.is_file()
                return stat.S_ISREG(metadata.st_mode)
            except (OSError, RuntimeError, ValueError):
                return False
    return False

@lru_cache(maxsize=32768)
def _resolve_media_url_cached(raw_str: str) -> str:
    if raw_str.startswith("/api/dictation/tts?"):
        return raw_str

    # Imported Writing media is stored under MEDIA_DIR/dauenglish/de_thi_viet.
    if raw_str.startswith('/de_thi_viet/'):
        raw_str = f"/media/dauenglish{raw_str}"

    # Already formatted web paths
    if raw_str.startswith("/media/") or raw_str.startswith("/dautoeic_media/") or raw_str.startswith("/data/"):
        if _file_exists_on_disk(raw_str):
            return raw_str
        return ""

    # Check pre-cached image map or hash for remote URLs
    if raw_str.startswith("http://") or raw_str.startswith("https://"):
        with _resolver_lock:
            cached = _image_cache_map.get(raw_str)
        if cached and _file_exists_on_disk(cached):
            return cached
        h = hashlib.sha256(raw_str.strip().encode("utf-8")).hexdigest()[:20]
        hash_candidate = f"/media/cache/images/{h}.webp"
        if _file_exists_on_disk(hash_candidate):
            with _resolver_lock:
                _image_cache_map[raw_str] = hash_candidate
            return hash_candidate
        with _resolver_lock:
            downloaded = _local_downloaded_map.get(raw_str)
            if not downloaded and "?" in raw_str:
                base_url = raw_str.split("?", 1)[0]
                downloaded = _local_downloaded_map.get(base_url) or _image_cache_map.get(base_url)
        if downloaded and _file_exists_on_disk(downloaded):
            return downloaded

    # Resolve exact source URL mappings before considering bare filenames.
    local_path = _downloads_map.get(raw_str) or raw_str
    clean = str(local_path).replace("\\", "/")

    # Absolute download destinations must stay within a known media root.
    candidate_path = Path(local_path)
    if candidate_path.is_absolute() and not clean.startswith(("http://", "https://")):
        try:
            resolved_path = candidate_path.resolve()
            for root, prefix in ((MEDIA_DIR, "/media/"), (DAU_DIR, "/dautoeic_media/")):
                resolved_root = _resolved_media_root(root)
                if resolved_path.is_relative_to(resolved_root) and resolved_path.is_file():
                    return prefix + resolved_path.relative_to(resolved_root).as_posix()
        except (OSError, RuntimeError, ValueError):
            pass

    # Only a bare, unique filename is eligible for the legacy lookup. A source
    # URL or declared test path must never resolve to another test's file.
    if "/" not in clean and ":" not in clean:
        indexed = _filename_map.get(clean.lower())
        if indexed and _file_exists_on_disk(indexed):
            return indexed

    resolved = ""

    # Check dautoeic media folder
    if "/data/dautoeic/" in clean:
        sub = clean.split("/data/dautoeic/", 1)[1]
        resolved = f"/dautoeic_media/{sub}"
    elif clean.startswith("data/dautoeic/"):
        resolved = f"/dautoeic_media/{clean[len('data/dautoeic/'):]}"
    elif clean.startswith("dautoeic/"):
        resolved = f"/dautoeic_media/{clean[len('dautoeic/'):]}"
    # Check study4 media folder
    elif "/data/media/" in clean:
        sub = clean.split("/data/media/", 1)[1]
        resolved = f"/media/{sub}"
    elif clean.startswith("data/media/"):
        resolved = f"/media/{clean[len('data/media/'):]}"
    elif clean.startswith("media/"):
        resolved = f"/media/{clean[len('media/'):]}"
    elif "/data/study4/" in clean:
        sub = clean.split("/data/study4/", 1)[1]
        resolved = f"/data/study4/{sub}"
    elif clean.startswith("http://") or clean.startswith("https://"):
        return clean
    elif clean.startswith("/"):
        resolved = clean
    else:
        resolved = f"/media/{clean}"

    # Verify if local file actually exists
    if resolved and _file_exists_on_disk(resolved):
        return resolved

    # If it's a valid remote URL, return it
    if clean.startswith("http://") or clean.startswith("https://"):
        return clean

    # Return empty string if media does not exist on disk
    return ""

def resolve_media_url(raw_url: str, media_type: str = "auto") -> str:
    if not raw_url:
        return ""
    raw_str = str(raw_url).strip()
    if not raw_str or "\0" in raw_str or "%00" in raw_str or ".." in raw_str:
        return ""
    return _resolve_media_url_cached(raw_str)
