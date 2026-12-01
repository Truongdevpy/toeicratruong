"""Structured operational events. No request bodies, message content or secrets."""
import json
import os
from datetime import datetime, timezone
from pathlib import Path
from threading import Lock

EVENT_FILE = Path(os.environ.get('ADMIN_EVENT_FILE', str(Path(__file__).parent / 'logs/admin-events.jsonl')))
_lock = Lock()


def append_event(action, actor, details):
    # Deliberately whitelist identifiers instead of storing arbitrary log payloads.
    identifiers = {key: value for key, value in details.items()
                   if key in {'target_user_id', 'user_id', 'new_user_id', 'question_id', 'message_id', 'recipient_id', 'notice_id', 'is_active', 'post_id', 'payment_id', 'group_id', 'key_id', 'key_count', 'amount', 'enabled', 'model_count'}
                   and isinstance(value, (int, float, bool))}
    for key in ('test_id', 'new_role', 'action', 'status'):
        value = details.get(key)
        if isinstance(value, str) and len(value) <= 100:
            identifiers[key] = value
    fields = details.get('changed_fields')
    if isinstance(fields, list):
        identifiers['changed_fields'] = [str(field)[:80] for field in fields[:50]]
    event = {'timestamp': datetime.now(timezone.utc).isoformat(), 'actor_id': actor,
             'action': str(action)[:100], 'resource': identifiers}
    with _lock:
        EVENT_FILE.parent.mkdir(parents=True, exist_ok=True)
        with EVENT_FILE.open('a', encoding='utf-8') as output:
            output.write(json.dumps(event, ensure_ascii=False) + '\n')


def read_events(search='', page=1, limit=12):
    if not EVENT_FILE.exists():
        return {'items': [], 'total': 0, 'page': page, 'limit': limit}
    # Iterate the file without loading private application logs; skip partial final lines.
    items = []
    with _lock, EVENT_FILE.open(encoding='utf-8') as source:
        for line in source:
            try:
                event = json.loads(line)
            except ValueError:
                continue
            if search.casefold() in (str(event.get('action', '')) + ' ' + str(event.get('actor_id', '')) + ' ' + json.dumps(event.get('resource', {}), ensure_ascii=False)).casefold():
                items.append(event)
    items.reverse()
    return {'items': items[(page - 1) * limit:page * limit], 'total': len(items), 'page': page, 'limit': limit}
