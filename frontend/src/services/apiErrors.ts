/** Convert FastAPI error payloads to text without exposing validation input values. */
export function apiErrorMessage(payload: unknown, fallback: string): string {
  if (!payload || typeof payload !== 'object') return fallback;
  const detail = (payload as { detail?: unknown }).detail;
  if (typeof detail === 'string' && detail.trim()) return detail;
  if (!Array.isArray(detail)) return fallback;
  const messages = detail.flatMap(entry => {
    if (!entry || typeof entry !== 'object' || typeof entry.msg !== 'string') return [];
    const field = Array.isArray(entry.loc) ? entry.loc.filter((part: unknown) => typeof part === 'string' && !['body', 'query', 'path'].includes(part)).join('.') : '';
    return [field ? `${field}: ${entry.msg}` : entry.msg];
  });
  return [...new Set(messages)].join('; ') || fallback;
}
