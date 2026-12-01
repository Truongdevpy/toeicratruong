import hashlib
import http.client
import io
import ipaddress
import json
import os
import socket
import threading
import uuid
from pathlib import Path
from urllib.parse import urljoin, urlsplit
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
import models
from auth import require_admin
from external_io import HTTP_TIMEOUT_SECONDS, run_external_operation
from fastapi.responses import FileResponse
from PIL import Image
import logging
logger = logging.getLogger(__name__)

MAX_PROXY_BYTES = 15 * 1024 * 1024
MAX_REDIRECTS = 3
MAX_IMAGE_PIXELS = 24_000_000
MAX_DISK_CACHE_BYTES = 512 * 1024 * 1024
_TRUSTED_IMAGE_HOSTS = {
    "odlnhfaygiotcyehuysw.supabase.co", "img.youtube.com", "i.ytimg.com",
    *(host.strip().lower() for host in os.getenv("MEDIA_PROXY_TRUSTED_HOSTS", "").split(",") if host.strip()),
}

router = APIRouter(prefix="/api/media", tags=["media"])

BASE_DIR = Path(__file__).resolve().parent.parent.parent
DATA_DIR = BASE_DIR / "data" / "data"
IMAGE_CACHE_DIR = DATA_DIR / "media" / "cache" / "images"
IMAGE_CACHE_DIR.mkdir(parents=True, exist_ok=True)
CACHE_MAP_FILE = DATA_DIR / "media" / "cache" / "image_cache_map.json"

_MAX_IMAGE_CACHE_MAP = 5000
_image_cache_map = {}
_image_cache_lock = threading.Lock()

def _load_cache_map():
    global _image_cache_map
    with _image_cache_lock:
        if CACHE_MAP_FILE.is_file():
            try:
                with open(CACHE_MAP_FILE, "r", encoding="utf-8") as f:
                    loaded = json.load(f)
                    if isinstance(loaded, dict):
                        _image_cache_map = loaded
            except Exception as exc:
                logger.warning("Media proxy cache failed (line 41): %s", exc)

_load_cache_map()

def get_url_hash(url: str) -> str:
    return hashlib.sha256(url.strip().encode("utf-8")).hexdigest()[:20]

def _is_public_ip(ip: ipaddress._BaseAddress) -> bool:
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped:
        ip = ip.ipv4_mapped
    return ip.is_global and not (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
    )


def _resolve_image_host(url: str):
    try:
        parsed = urlsplit(url)
        if (
            parsed.scheme != "https" or parsed.hostname not in _TRUSTED_IMAGE_HOSTS
            or parsed.username is not None or parsed.password is not None
            or parsed.port not in (None, 443)
        ):
            raise ValueError("Image origin is not allowed")
        addresses = socket.getaddrinfo(parsed.hostname, 443, type=socket.SOCK_STREAM)
        if not addresses or any(not _is_public_ip(ipaddress.ip_address(info[4][0])) for info in addresses):
            raise ValueError("Image origin did not resolve to public addresses")
        return parsed, addresses
    except (ValueError, OSError) as exc:
        raise HTTPException(status_code=400, detail="Invalid or unsafe URL") from exc


def _connect_to_resolved_address(addresses, timeout):
    for family, kind, protocol, _, sockaddr in addresses:
        connection = socket.socket(family, kind, protocol)
        try:
            connection.settimeout(timeout)
            connection.connect(sockaddr)
            return connection
        except OSError:
            connection.close()
    raise OSError("Could not connect to the validated image origin")


def _fetch_safe_remote_bytes(url: str, headers: dict) -> bytes:
    current_url = url
    for _ in range(MAX_REDIRECTS + 1):
        parsed, addresses = _resolve_image_host(current_url)
        connection = http.client.HTTPSConnection(parsed.hostname, timeout=HTTP_TIMEOUT_SECONDS)
        # Keep the original host for TLS certificate verification and HTTP Host.
        connection._create_connection = lambda _address, timeout, _source: _connect_to_resolved_address(addresses, timeout)
        target = parsed.path or "/"
        if parsed.query:
            target += "?" + parsed.query
        try:
            connection.request("GET", target, headers=headers)
            with connection.getresponse() as resp:
                if resp.status in (301, 302, 303, 307, 308) and resp.getheader("Location"):
                    current_url = urljoin(current_url, resp.getheader("Location"))
                    continue
                if resp.status != 200:
                    raise HTTPException(status_code=502, detail="Failed to fetch remote media")
                data = resp.read(MAX_PROXY_BYTES + 1)
                if len(data) > MAX_PROXY_BYTES:
                    raise HTTPException(status_code=413, detail="Remote media exceeds maximum allowed size")
                return data
        finally:
            connection.close()
    raise HTTPException(status_code=400, detail="Too many redirects")

@router.get("/proxy")
async def proxy_image(
    request: Request,
    url: str = Query(..., description="Target image URL to cache and proxy"),
    max_dim: int = Query(1400, ge=100, le=3000),
    q: int = Query(85, ge=50, le=100),
):
    url_hash = get_url_hash(url)
    cache_file = IMAGE_CACHE_DIR / f"{url_hash}.webp"
    etag = f'"{url_hash}"'

    # 1. Return from disk cache if already present
    if cache_file.is_file() and cache_file.stat().st_size > 0:
        if_none_match = request.headers.get("if-none-match")
        if if_none_match and if_none_match.strip() == etag:
            return Response(status_code=304)
        return FileResponse(
            path=str(cache_file),
            media_type="image/webp",
            headers={
                "Cache-Control": "public, max-age=31536000, immutable",
                "ETag": etag,
                "Access-Control-Allow-Origin": "*",
            }
        )

    # 2. Download and optimize on-demand in a worker thread so the event loop stays non-blocking
    def _download_and_cache_sync() -> bytes | None:
        headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
        }
        data = _fetch_safe_remote_bytes(url, headers)

        if data.startswith(b"<!DOCTYPE") or data.startswith(b"<html") or data.startswith(b"<?xml"):
            raise HTTPException(status_code=404, detail="Remote resource is not a valid image")

        with Image.open(io.BytesIO(data)) as img:
            w, h = img.size
            if w * h > MAX_IMAGE_PIXELS:
                raise HTTPException(status_code=413, detail="Remote image exceeds maximum pixel count")
            if max(w, h) > max_dim:
                scale = max_dim / max(w, h)
                new_size = (max(1, int(w * scale)), max(1, int(h * scale)))
                img = img.resize(new_size, Image.Resampling.LANCZOS)

            has_alpha = img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info)
            converted = io.BytesIO()
            img.convert("RGBA" if has_alpha else "RGB").save(converted, format="WEBP", quality=q, optimize=True)
            encoded_image = converted.getvalue()

        rel_path = f"/media/cache/images/{url_hash}.webp"
        with _image_cache_lock:
            if cache_file.is_file() and cache_file.stat().st_size > 0:
                return None
            existing = list(IMAGE_CACHE_DIR.glob("*.webp"))
            if len(existing) >= _MAX_IMAGE_CACHE_MAP or sum(p.stat().st_size for p in existing) + len(encoded_image) > MAX_DISK_CACHE_BYTES:
                return encoded_image
            temp_file = IMAGE_CACHE_DIR / f"{url_hash}.{uuid.uuid4().hex[:8]}.tmp"
            try:
                temp_file.write_bytes(encoded_image)
                temp_file.replace(cache_file)
            finally:
                temp_file.unlink(missing_ok=True)
            _image_cache_map[url] = rel_path
            while len(_image_cache_map) > _MAX_IMAGE_CACHE_MAP:
                oldest_key = next(iter(_image_cache_map))
                _image_cache_map.pop(oldest_key, None)
            try:
                tmp_map = CACHE_MAP_FILE.with_suffix(".json.tmp")
                tmp_map.write_text(json.dumps(_image_cache_map, indent=2, ensure_ascii=False), encoding="utf-8")
                tmp_map.replace(CACHE_MAP_FILE)
            except Exception as exc:
                logger.warning("Media proxy cache failed (line 199): %s", exc)

    try:
        uncached_image = await run_external_operation(_download_and_cache_sync)
        if uncached_image is not None:
            return Response(uncached_image, media_type="image/webp", headers={"Cache-Control": "public, max-age=3600"})

        return FileResponse(
            path=str(cache_file),
            media_type="image/webp",
            headers={
                "Cache-Control": "public, max-age=31536000, immutable",
                "ETag": etag,
                "Access-Control-Allow-Origin": "*",
            }
        )
    except HTTPException:
        raise
    except TimeoutError:
        raise HTTPException(status_code=504, detail="Máy chủ ảnh phản hồi quá chậm.")
    except Exception:
        raise HTTPException(status_code=502, detail="Failed to fetch or process remote media")

@router.get("/stats")
async def media_stats(admin: models.User = Depends(require_admin)):
    files = list(IMAGE_CACHE_DIR.glob("*.webp"))
    total_bytes = sum(f.stat().st_size for f in files)
    return {
        "status": "healthy",
        "cached_images_count": len(files),
        "total_cache_bytes": total_bytes,
        "total_cache_mb": round(total_bytes / (1024 * 1024), 2)
    }
