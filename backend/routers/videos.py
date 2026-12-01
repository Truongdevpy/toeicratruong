from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from database import get_db
from auth import get_current_user
from rate_limit import require_ai_quota
import models
from typing import Optional, List, Dict, Any
from pathlib import Path
import json
import threading

router = APIRouter(prefix="/api/videos", tags=["videos"])

VIDEOS_FILE = Path(__file__).resolve().parent.parent.parent / "data" / "data" / "web_ready" / "video_lessons.json"
_videos_lock = threading.Lock()
_cached_videos = None

def get_all_videos() -> List[Dict[str, Any]]:
    global _cached_videos
    with _videos_lock:
        if _cached_videos is None:
            if VIDEOS_FILE.exists():
                try:
                    _cached_videos = json.loads(VIDEOS_FILE.read_text(encoding="utf-8"))
                except Exception:
                    _cached_videos = []
            else:
                _cached_videos = []
        return _cached_videos

@router.get("")
def list_video_lessons(
    category: Optional[str] = Query(None, description="Filter by category"),
    part: Optional[str] = Query(None, description="Filter by TOEIC part"),
    search: Optional[str] = Query(None, description="Search keyword in title or tags")
):
    videos = get_all_videos()
    if category and category != "all":
        videos = [v for v in videos if v.get("category") == category]
    if part and part != "all":
        videos = [v for v in videos if v.get("part") == part]
    if search and search.strip():
        kw = search.strip().lower()
        videos = [
            v for v in videos
            if kw in (v.get("title") or "").lower()
            or kw in (v.get("instructor") or "").lower()
            or any(kw in str(t).lower() for t in v.get("tags", []))
        ]
    return {
        "status": "success",
        "total": len(videos),
        "videos": videos
    }

@router.post("/{video_id}/ai-summary", dependencies=[Depends(require_ai_quota)])
def get_video_ai_summary(
    video_id: str,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    videos = get_all_videos()
    target = next((v for v in videos if str(v.get("id")) == str(video_id)), None)
    if not target:
        raise HTTPException(status_code=404, detail="Không tìm thấy video bài giảng.")
    from ai_enhancements import generate_video_ai_summary
    return generate_video_ai_summary(db, target)
