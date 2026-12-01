import models


PENDING_REVIEW_STATUSES = ("pending", "pending_review")


def pending_ai_review_count(db) -> int:
    return db.query(models.AIReviewQuestion).filter(
        models.AIReviewQuestion.status.in_(PENDING_REVIEW_STATUSES)
    ).count()
