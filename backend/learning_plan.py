"""Update the learning path in the same transaction as skill evidence or a goal change."""

import json

import models
from personalization_engine import generate_default_roadmap, recalculate_adaptive_weights
from timezone_utils import utc_now


def refresh_learning_plan(db, user, profile, evidence=None):
    current = profile.current_score or 0
    target = profile.target_score or 650
    if evidence is None:
        evidence = db.query(models.QuestionAttempt.section, models.QuestionAttempt.is_correct).filter_by(
            user_id=user.id
        ).order_by(models.QuestionAttempt.id.desc()).limit(120).all()
    adaptation = recalculate_adaptive_weights(evidence)
    path = user.learning_path
    if path is None:
        path = models.LearningPath(user_id=user.id)
        user.learning_path = path
        db.add(path)
    path.current_score = current
    path.target_score = target
    path.title = f"Lộ trình TOEIC {target} cá nhân hóa"
    path.adaptive_weights = json.dumps(adaptation["weights"])
    path.last_adaptation_reason = adaptation["reason"]
    path.updated_at = utc_now()

    current_nodes = {node.order_index: node for node in path.nodes}
    active = False
    for item in generate_default_roadmap(current, target):
        node = current_nodes.get(item["order_index"])
        if node is None:
            node = models.LearningNode(**item)
            path.nodes.append(node)
        node.target_score_checkpoint = item["target_score_checkpoint"]
        if item["status"] == "completed":
            node.progress_pct = 100
            node.completed_lessons = node.lessons_count
        if (node.progress_pct or 0) >= 100:
            node.status = "completed"
        elif not active:
            node.status = "in_progress"
            active = True
        else:
            node.status = "locked"
    return path
