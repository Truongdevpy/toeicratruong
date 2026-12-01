# -*- coding: utf-8 -*-
import logging
import re
from concurrent.futures import ThreadPoolExecutor
from typing import Dict, Any, List
import urllib.parse
import urllib.request
import json

logger = logging.getLogger("video_health")
_YOUTUBE_ID_RE = re.compile(r"^[A-Za-z0-9_-]{5,32}$")


def verify_single_youtube_video(youtube_id: str, timeout: float = 3.0) -> Dict[str, Any]:
    """
    Kiểm tra tính khả dụng của 1 video YouTube thông qua YouTube oEmbed API chuẩn không cần API Key.
    Endpoint: https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v={youtube_id}&format=json
    """
    if not isinstance(youtube_id, str) or not _YOUTUBE_ID_RE.match(youtube_id.strip()):
        return {"youtube_id": youtube_id, "available": False, "error": "Invalid youtube ID"}

    clean_id = youtube_id.strip()
    safe_id = urllib.parse.quote(clean_id, safe="")
    url = f"https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v={safe_id}&format=json"
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) TOEICMaster/1.0"}
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as response:
            if response.status == 200:
                data = json.loads(response.read().decode("utf-8"))
                return {
                    "youtube_id": youtube_id,
                    "available": True,
                    "title": data.get("title", ""),
                    "author_name": data.get("author_name", "")
                }
            return {"youtube_id": youtube_id, "available": False, "status_code": response.status}
    except Exception as e:
        logger.debug(f"[VideoHealth] Video {youtube_id} unavailable or check timed out: {e}")
        return {"youtube_id": youtube_id, "available": False, "error": f"Video check failed ({type(e).__name__})"}

def batch_verify_youtube_videos(youtube_ids: List[str], max_workers: int = 5) -> Dict[str, Any]:
    """
    Kiểm tra hàng loạt danh sách video YouTube.
    """
    results = []
    available = 0
    unavailable = []

    worker_count = max(1, min(max_workers, len(youtube_ids)))
    with ThreadPoolExecutor(max_workers=worker_count) as executor:
        results = list(executor.map(verify_single_youtube_video, youtube_ids))

    for res in results:
        if res.get("available"):
            available += 1
        else:
            unavailable.append(res)

    return {
        "total_checked": len(youtube_ids),
        "available_count": available,
        "unavailable_count": len(unavailable),
        "unavailable_videos": unavailable,
        "results": results
    }
