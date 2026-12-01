"""Evidence-based read models; never fabricate activity for an empty period."""
from datetime import datetime, timedelta
from timezone_utils import utc_now, to_iso_utc

MIN_UNIQUE_QUESTIONS = 20


def part_insights(attempts, days=30, now=None):
    now = now or utc_now()
    start = now - timedelta(days=days)
    rows = sorted((q for q in attempts if q.created_at and start <= q.created_at <= now
                   and q.part in range(1, 8)), key=lambda q: (q.created_at, q.id or 0))
    parts = []
    for part in range(1, 8):
        selected = [q for q in rows if q.part == part]
        first = {}
        for q in selected:
            # Same question in a test and subsequent practice is one unique question.
            if q.question_id:
                identity = (q.test_id, q.question_number) if q.test_id and getattr(q, 'question_number', None) else (q.test_id or '', q.question_id)
                first.setdefault(identity, q)
        total = len(selected)
        unique = len(first)
        accuracy = round(100 * sum(bool(q.is_correct) for q in selected) / total, 1) if total else None
        first_accuracy = round(100 * sum(bool(q.is_correct) for q in first.values()) / unique, 1) if unique else None
        parts.append(dict(part=part, total_attempts=total, unique_questions=unique,
                          accuracy=accuracy, first_accuracy=first_accuracy,
                          evidence='sufficient' if unique >= MIN_UNIQUE_QUESTIONS else 'limited' if total else 'none'))
    eligible = [p for p in parts if p['evidence'] == 'sufficient' and p['first_accuracy'] < 75]
    weakest = min(eligible, key=lambda p: (p['first_accuracy'], -p['unique_questions'], p['part'])) if eligible else None
    return dict(days=days, from_date=to_iso_utc(start), to_date=to_iso_utc(now),
                minimum_unique=MIN_UNIQUE_QUESTIONS, parts=parts, recommendation=weakest,
                method='first_attempt_per_question_in_period')


def weekly_evidence(attempts, now=None):
    now = now or utc_now()
    # Seven calendar days, including today, in Vietnam; persistence remains UTC.
    local = now + timedelta(hours=7)
    start = datetime.combine(local.date() - timedelta(days=6), datetime.min.time()) - timedelta(hours=7)
    rows = [q for q in attempts if q.created_at and start <= q.created_at <= now]
    total = len(rows)
    accuracy = round(100 * sum(bool(q.is_correct) for q in rows) / total, 1) if total else None
    return dict(start=start, total=total, accuracy=accuracy)


def weekly_report(attempts, now=None):
    now = now or utc_now()
    evidence = weekly_evidence(attempts, now)
    total, accuracy = evidence['total'], evidence['accuracy']
    start_local = evidence['start'] + timedelta(hours=7)
    end_local = now + timedelta(hours=7)
    return {
        'title': 'Báo cáo hoạt động 7 ngày',
        'week_label': '7 ngày gần nhất',
        'period': f'{start_local:%d/%m/%Y} – {end_local:%d/%m/%Y}',
        'metrics': {'questions_completed': total, 'average_accuracy': f'{accuracy}%' if total else None,
                    'score_improvement': None},
        'ai_summary': f'Bạn đã ghi nhận {total} lượt trả lời trong 7 ngày, đúng {accuracy}%.' if total
                      else 'Chưa có lượt trả lời trong 7 ngày gần nhất.',
        'strengths_highlight': [],
        'actionable_recommendations': ['Xem thống kê theo Part để chọn nội dung luyện tập.'] if total
                                      else ['Bắt đầu một bài luyện để có dữ liệu theo dõi.'],
        'target_score': None,
    }
