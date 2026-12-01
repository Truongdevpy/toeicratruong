export function shadowingScoreKey(userId: string | number, lessonId: string | number): string {
  return `toeic_speaking_scores:${userId}:${lessonId}`;
}

export function loadShadowingScores(key: string): Record<number, number> {
  try {
    const value = JSON.parse(localStorage.getItem(key) || '{}');
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value).filter(([index, score]) =>
      /^\d+$/.test(index) && typeof score === 'number' && Number.isFinite(score) && score >= 0 && score <= 100
    )) as Record<number, number>;
  } catch {
    return {};
  }
}
