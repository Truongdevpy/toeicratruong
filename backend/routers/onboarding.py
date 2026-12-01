from fastapi import APIRouter, Depends, HTTPException, Body
from sqlalchemy.orm import Session
import json
from typing import Optional, List, Dict, Any
from datetime import datetime

from database import get_db
import models
import schemas
from auth import get_current_user
from personalization_engine import generate_default_roadmap
from timezone_utils import utc_now

router = APIRouter(prefix="/api/onboarding", tags=["onboarding"])


def _safe_json_list(raw: Optional[str]) -> List[Any]:
    if not raw:
        return []
    try:
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, list) else []
    except (ValueError, TypeError):
        return []

@router.get("/status")
def get_onboarding_status(
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    profile = user.profile
    survey = db.query(models.OnboardingSurvey).filter(models.OnboardingSurvey.user_id == user.id).order_by(models.OnboardingSurvey.id.desc()).first()
    has_placement = db.query(models.PlacementAttempt).filter(models.PlacementAttempt.user_id == user.id).count() > 0

    return {
        "status": "success",
        "onboarding_completed": bool(profile and profile.onboarding_completed),
        "placement_completed": bool(has_placement or (profile and profile.placement_completed)),
        "has_survey": survey is not None,
        "target_score": profile.target_score if profile else 750,
        "education_status": profile.education_status if profile else "vn",
        "school_name": profile.school_name if profile else "",
        "survey": {
            "source": survey.source,
            "purpose": survey.purpose,
            "target_score": survey.target_score,
            "current_level": survey.current_level,
            "exam_timeline": survey.exam_timeline,
            "daily_minutes": survey.daily_minutes,
            "weakest_skills": _safe_json_list(survey.weakest_skills)
        } if survey else None
    }

@router.get("/survey")
def get_survey(
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    survey = db.query(models.OnboardingSurvey).filter(models.OnboardingSurvey.user_id == user.id).order_by(models.OnboardingSurvey.id.desc()).first()
    if not survey:
        return {"status": "success", "survey": None}

    return {
        "status": "success",
        "survey": {
            "id": survey.id,
            "source": survey.source,
            "purpose": survey.purpose,
            "target_score": survey.target_score,
            "current_level": survey.current_level,
            "exam_timeline": survey.exam_timeline,
            "daily_minutes": survey.daily_minutes,
            "weakest_skills": _safe_json_list(survey.weakest_skills)
        }
    }

@router.post("/survey")
def submit_survey(
    payload: Dict[str, Any] = Body(...),
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    profile = user.profile
    if not profile:
        profile = models.UserProfile(user_id=user.id)
        db.add(profile)
        db.flush()

    source = str(payload.get("source") or "").strip()[:120]
    purpose = (str(payload.get("purpose") or "").strip() or "Tốt nghiệp & Xin việc")[:200]
    raw_target = payload.get("target_score")
    if isinstance(raw_target, bool):
        raise HTTPException(status_code=400, detail="Điểm mục tiêu không hợp lệ.")
    try:
        target_score = max(0, min(990, int(raw_target if raw_target not in (None, "") else 750)))
    except (ValueError, TypeError, OverflowError):
        raise HTTPException(status_code=400, detail="Điểm mục tiêu không hợp lệ.")
    current_level = (str(payload.get("current_level") or "").strip() or "Chưa biết")[:100]
    exam_timeline = (str(payload.get("exam_timeline") or "").strip() or "3-6 tháng")[:100]
    raw_minutes = payload.get("daily_minutes")
    if isinstance(raw_minutes, bool):
        raise HTTPException(status_code=400, detail="Thời lượng học mỗi ngày không hợp lệ.")
    try:
        daily_minutes = max(5, min(600, int(raw_minutes if raw_minutes not in (None, "") else 45)))
    except (ValueError, TypeError, OverflowError):
        raise HTTPException(status_code=400, detail="Thời lượng học mỗi ngày không hợp lệ.")
    raw_weakest_skills = payload.get("weakest_skills") or []
    if isinstance(raw_weakest_skills, list):
        weakest_skills = [str(s).strip()[:100] for s in raw_weakest_skills if isinstance(s, (str, int, float)) and not isinstance(s, bool) and str(s).strip()][:20]
    elif isinstance(raw_weakest_skills, str) and raw_weakest_skills.strip():
        weakest_skills = [raw_weakest_skills.strip()[:100]]
    else:
        weakest_skills = []

    survey = models.OnboardingSurvey(
        user_id=user.id,
        source=source,
        purpose=purpose,
        target_score=target_score,
        current_level=current_level,
        exam_timeline=exam_timeline,
        daily_minutes=daily_minutes,
        weakest_skills=json.dumps(weakest_skills, ensure_ascii=False),
        is_completed=True
    )
    db.add(survey)

    # Sync into profile
    profile.study_purpose = purpose
    profile.target_score = target_score
    profile.daily_minutes = daily_minutes
    profile.exam_timeline = exam_timeline
    profile.weak_skills = json.dumps(weakest_skills, ensure_ascii=False)
    profile.onboarding_completed = True

    # Update or recreate personalized learning path
    path = user.learning_path
    if not path:
        path = models.LearningPath(user_id=user.id)
        db.add(path)
        db.flush()

    path.target_score = target_score
    path.title = f"Lộ trình TOEIC {target_score} cá nhân hóa"

    # Seed roadmap nodes
    db.query(models.LearningNode).filter(models.LearningNode.path_id == path.id).delete()
    nodes_data = generate_default_roadmap(profile.current_score or 425, target_score)
    for nd in nodes_data:
        db.add(models.LearningNode(
            path_id=path.id,
            order_index=nd["order_index"],
            title=nd["title"],
            description=nd["description"],
            skill=nd["skill"],
            status=nd["status"],
            progress_pct=nd["progress_pct"],
            estimated_hours=nd["estimated_hours"],
            target_score_checkpoint=nd["target_score_checkpoint"],
            lessons_count=nd["lessons_count"],
            completed_lessons=nd["completed_lessons"]
        ))

    db.commit()

    return {
        "status": "success",
        "message": "Đã lưu khảo sát đầu vào và thiết lập lộ trình học cá nhân hóa thành công.",
        "next_step": "/onboarding/placement"
    }

@router.post("/skip")
def skip_onboarding(
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    profile = user.profile
    if not profile:
        profile = models.UserProfile(user_id=user.id)
        db.add(profile)
    profile.onboarding_completed = True
    db.commit()
    return {
        "status": "success",
        "message": "Đã bỏ qua khảo sát. Bạn có thể cập nhật thông tin bất kỳ lúc nào trong Hồ sơ học viên.",
        "next_step": "/dashboard"
    }

@router.post("/submit")
def submit_onboarding_legacy(
    data: schemas.OnboardingRequest,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    profile = user.profile
    if not profile:
        profile = models.UserProfile(user_id=user.id)
        db.add(profile)

    skills_list = list(data.focus_skills or [])
    skills_json = json.dumps(skills_list, ensure_ascii=False)
    profile.study_purpose = data.study_purpose
    profile.target_score = data.target_score
    profile.daily_minutes = data.daily_minutes
    profile.focus_skills = skills_json
    profile.weak_skills = skills_json
    profile.onboarding_completed = True

    existing_survey = (
        db.query(models.OnboardingSurvey)
        .filter(models.OnboardingSurvey.user_id == user.id)
        .order_by(models.OnboardingSurvey.id.desc())
        .first()
    )
    if existing_survey:
        existing_survey.purpose = data.study_purpose
        existing_survey.target_score = data.target_score
        existing_survey.daily_minutes = data.daily_minutes
        existing_survey.weakest_skills = skills_json
        existing_survey.is_completed = True
        existing_survey.updated_at = utc_now()
    else:
        db.add(models.OnboardingSurvey(
            user_id=user.id,
            source="legacy_onboarding",
            purpose=data.study_purpose,
            target_score=data.target_score,
            current_level="Chưa biết",
            exam_timeline=profile.exam_timeline or "3-6 tháng",
            daily_minutes=data.daily_minutes,
            weakest_skills=skills_json,
            is_completed=True,
        ))

    path = user.learning_path
    if not path:
        path = models.LearningPath(user_id=user.id)
        db.add(path)
        db.flush()

    path.target_score = data.target_score
    path.title = f"Lộ trình TOEIC {data.target_score} cá nhân hóa"

    db.query(models.LearningNode).filter(models.LearningNode.path_id == path.id).delete()
    nodes_data = generate_default_roadmap(profile.current_score or 425, data.target_score)
    for nd in nodes_data:
        db.add(models.LearningNode(
            path_id=path.id,
            order_index=nd["order_index"],
            title=nd["title"],
            description=nd["description"],
            skill=nd["skill"],
            status=nd["status"],
            progress_pct=nd["progress_pct"],
            estimated_hours=nd["estimated_hours"],
            target_score_checkpoint=nd["target_score_checkpoint"],
            lessons_count=nd["lessons_count"],
            completed_lessons=nd["completed_lessons"]
        ))

    db.commit()

    return {
        "status": "success",
        "message": "Mục tiêu học tập đã được thiết lập thành công",
        "next_step": "/placement-test"
    }
