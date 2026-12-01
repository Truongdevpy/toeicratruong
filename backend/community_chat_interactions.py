"""Community references and per-user reactions using existing setting storage."""
import json
from fastapi import HTTPException
import models

REMOVED = '[Tin nhắn đã bị quản trị viên xóa]'
EMOJIS = ('👍', '❤️', '😂', '😮', '😢', '🔥', '👏')


def reply_reference(db, message_id):
    if message_id is None:
        return None
    row = db.get(models.CommunityChatMessage, message_id)
    if row is None or row.content == REMOVED:
        raise HTTPException(404, 'Tin nhắn được trả lời không còn khả dụng.')
    return {'id': row.id, 'sender_name': row.sender_name, 'content': row.content[:500]}


def visible_reply(db, raw):
    try:
        ref = json.loads(raw) if raw else None
        if isinstance(ref, dict) and isinstance(ref.get('id'), int) and not isinstance(ref.get('id'), bool):
            row = db.get(models.CommunityChatMessage, ref['id'])
            return {'id': ref['id'], 'sender_name': row.sender_name if row else '', 'content': row.content[:500] if row else REMOVED}
        return ref if isinstance(ref, dict) else None
    except (ValueError, TypeError):
        return None


def reactions(db, message_id, actor_id):
    rows = db.query(models.SystemSetting).filter(models.SystemSetting.key.like(f'chat_reaction:{message_id}:%')).all()
    return [{'emoji': emoji, 'count': sum(row.value == emoji for row in rows),
             'mine': any(row.value == emoji and row.key == f'chat_reaction:{message_id}:{actor_id}' for row in rows)}
            for emoji in EMOJIS if any(row.value == emoji for row in rows)]


def batch_visible_replies(db, raw_values):
    """Resolve reply_to_json strings in batch to avoid per-message db.get() N+1 queries."""
    parsed_refs = []
    ref_ids = set()
    for raw in raw_values:
        try:
            ref = json.loads(raw) if raw else None
        except (ValueError, TypeError):
            ref = None
        parsed_refs.append(ref)
        if isinstance(ref, dict) and isinstance(ref.get('id'), int) and not isinstance(ref.get('id'), bool):
            ref_ids.add(ref['id'])
    rows_by_id = {
        r.id: r
        for r in db.query(models.CommunityChatMessage).filter(models.CommunityChatMessage.id.in_(ref_ids)).all()
    } if ref_ids else {}
    out = []
    for ref in parsed_refs:
        if isinstance(ref, dict) and isinstance(ref.get('id'), int) and not isinstance(ref.get('id'), bool):
            row = rows_by_id.get(ref['id'])
            out.append({'id': ref['id'], 'sender_name': row.sender_name if row else '', 'content': row.content[:500] if row else REMOVED})
        else:
            out.append(ref if isinstance(ref, dict) else None)
    return out


def batch_reactions(db, message_ids, actor_id):
    """Load reactions for multiple messages in a single query instead of per-message LIKE."""
    clean_ids = [int(mid) for mid in message_ids if isinstance(mid, int) and not isinstance(mid, bool)]
    if not clean_ids:
        return {}
    from sqlalchemy import or_
    filters = [models.SystemSetting.key.like(f'chat_reaction:{mid}:%') for mid in clean_ids]
    rows = db.query(models.SystemSetting).filter(or_(*filters)).all()
    by_msg = {mid: [] for mid in clean_ids}
    for row in rows:
        parts = (row.key or '').split(':')
        if len(parts) == 3 and parts[1].isascii() and parts[1].isdigit():
            mid = int(parts[1])
            if mid in by_msg:
                by_msg[mid].append(row)
    result = {}
    for mid, m_rows in by_msg.items():
        result[mid] = [
            {
                'emoji': emoji,
                'count': sum(r.value == emoji for r in m_rows),
                'mine': any(r.value == emoji and r.key == f'chat_reaction:{mid}:{actor_id}' for r in m_rows),
            }
            for emoji in EMOJIS
            if any(r.value == emoji for r in m_rows)
        ]
    return result

