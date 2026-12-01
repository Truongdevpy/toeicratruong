"""Read-only catalog of files served by the application's existing media mounts."""
import mimetypes
import os
from pathlib import Path
from time import monotonic
from urllib.parse import quote
from threading import Lock

DATA_ROOT = Path(__file__).resolve().parent.parent / 'data/data'
MEDIA_ROOTS = {'/media': DATA_ROOT / 'media', '/dautoeic_media': DATA_ROOT / 'dautoeic'}
EXTENSIONS = {'.mp3', '.wav', '.ogg', '.m4a', '.mp4', '.jpg', '.jpeg', '.png', '.webp', '.gif'}
_cache = None
_cache_time = 0
_lock = Lock()


def _scan_dir(current_dir: str, rel_prefix: str, prefix: str, items: list) -> None:
    try:
        with os.scandir(current_dir) as it:
            entries = sorted(it, key=lambda e: e.name)
    except OSError:
        return
    for entry in entries:
        try:
            if entry.is_symlink():
                continue
            if entry.is_dir(follow_symlinks=False):
                next_rel = f"{rel_prefix}/{entry.name}" if rel_prefix else entry.name
                _scan_dir(entry.path, next_rel, prefix, items)
                continue
            if not entry.is_file(follow_symlinks=False):
                continue
            _, ext = os.path.splitext(entry.name)
            if ext.lower() not in EXTENSIONS:
                continue
            stat = entry.stat(follow_symlinks=False)
        except OSError:
            continue
        relative = f"{rel_prefix}/{entry.name}" if rel_prefix else entry.name
        mime = mimetypes.guess_type(entry.name)[0] or 'application/octet-stream'
        items.append({
            'id': prefix + '/' + relative,
            'path': prefix + '/' + relative,
            'url': prefix + '/' + quote(relative, safe='/'),
            'type': 'image' if mime.startswith('image/') else 'video' if mime.startswith('video/') else 'audio',
            'content_type': mime,
            'size': stat.st_size,
            'modified_at': stat.st_mtime,
        })


def catalog():
    global _cache, _cache_time
    with _lock:
        if _cache is not None and monotonic() - _cache_time < 600:
            return _cache
        items = []
        for prefix, root in MEDIA_ROOTS.items():
            root = root.resolve()
            if not root.is_dir():
                continue
            _scan_dir(str(root), "", prefix, items)
        _cache = sorted(items, key=lambda item: item['path'])
        _cache_time = monotonic()
        return _cache


def list_media(page=1, limit=12, search='', kind='all', sort='newest'):
    items = [item for item in catalog() if search.casefold() in item['path'].casefold() and (kind == 'all' or item['type'] == kind)]
    items = sorted(items, key=lambda item: (item['modified_at'], item['path']), reverse=sort == 'newest')
    return {'items': items[(page - 1) * limit:page * limit], 'total': len(items), 'page': page, 'limit': limit}
