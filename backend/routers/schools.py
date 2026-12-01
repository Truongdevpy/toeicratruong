import unicodedata
from typing import Optional, List, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from sqlalchemy import or_

from database import get_db
import models

router = APIRouter(prefix="/api/schools", tags=["Schools & Universities"])

def remove_accents(input_str: str) -> str:
    if not input_str:
        return ""
    nfkd = unicodedata.normalize('NFKD', input_str)
    return "".join([c for c in nfkd if not unicodedata.combining(c)]).replace("đ", "d").replace("Đ", "D").lower()

@router.get("")
def list_schools(
    query: Optional[str] = Query(None, description="Tên trường, tên viết tắt, mã trường hoặc không dấu"),
    city: Optional[str] = Query(None, description="Lọc theo tỉnh/thành phố"),
    limit: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db)
):
    """
    Tìm kiếm trường đại học, học viện tại Việt Nam.
    Hỗ trợ tìm kiếm theo tên tiếng Việt, tên viết tắt (HUST, NEU, FTU...),
    mã trường (BKA, KHA, NTH...) và tìm kiếm không dấu.
    """
    schools_query = db.query(models.School).filter(models.School.is_active == True)

    if city and city.strip():
        schools_query = schools_query.filter(models.School.city == city.strip())

    all_schools = schools_query.limit(500).all()

    if not query or not query.strip():
        results = all_schools[:limit]
        return {
            "status": "success",
            "total": len(all_schools),
            "count": len(results),
            "items": [
                {
                    "id": s.id,
                    "code": s.code,
                    "name": s.name,
                    "short_name": s.short_name,
                    "city": s.city,
                    "display_name": f"{s.name} ({s.short_name})" if s.short_name else s.name
                }
                for s in results
            ]
        }

    q_clean = query.strip()
    q_norm = remove_accents(q_clean)
    q_upper = q_clean.upper()

    matched = []
    for s in all_schools:
        score = 0
        s_code = (s.code or "").upper()
        s_short = (s.short_name or "").upper()
        s_name = s.name or ""
        s_search = (s.search_text or "").lower()

        # Exact match on short name or code gets highest priority
        if q_upper == s_short or q_upper == s_code:
            score += 100
        elif s_short.startswith(q_upper) or s_code.startswith(q_upper):
            score += 80
        elif q_upper in s_short or q_upper in s_code:
            score += 60
        
        # Match in unaccented search text
        if q_norm in s_search:
            score += 40
        elif any(part in s_search for part in q_norm.split() if len(part) > 1):
            score += 20

        if score > 0:
            matched.append((score, s))

    # Sort by relevance score descending, then by name
    matched.sort(key=lambda x: (-x[0], x[1].name))
    paged = [item[1] for item in matched[:limit]]

    return {
        "status": "success",
        "total": len(matched),
        "count": len(paged),
        "items": [
            {
                "id": s.id,
                "code": s.code,
                "name": s.name,
                "short_name": s.short_name,
                "city": s.city,
                "display_name": f"{s.name} ({s.short_name})" if s.short_name else s.name
            }
            for s in paged
        ]
    }

@router.get("/{school_id}")
def get_school_detail(school_id: int, db: Session = Depends(get_db)):
    school = db.query(models.School).filter(models.School.id == school_id).first()
    if not school:
        raise HTTPException(status_code=404, detail="Không tìm thấy trường đại học này.")
    return {
        "status": "success",
        "school": {
            "id": school.id,
            "code": school.code,
            "name": school.name,
            "short_name": school.short_name,
            "city": school.city,
            "display_name": f"{school.name} ({school.short_name})" if school.short_name else school.name
        }
    }
