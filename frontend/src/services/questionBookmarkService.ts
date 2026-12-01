export interface QuestionBookmark {
  id: string;
  questionId: string;
  partNumber: number;
  questionNumber: number;
  questionText: string;
  sourceUrl: string;
  savedAt: string;
}

const storageKey = (userId?: string | number | null) =>
  `toeic_question_bookmarks_v1:${userId == null ? 'guest' : String(userId)}`;

function isPracticeUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value, window.location.origin);
    return url.origin === window.location.origin &&
      (url.pathname === '/practice/listening' || url.pathname === '/practice/reading');
  } catch {
    return false;
  }
}

export const questionBookmarkService = {
  getAll(userId?: string | number | null): QuestionBookmark[] {
    try {
      const raw = localStorage.getItem(storageKey(userId));
      const parsed = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(parsed)) return [];
      return parsed.filter((item): item is QuestionBookmark =>
        item && typeof item.id === 'string' &&
        typeof item.questionId === 'string' &&
        Number.isFinite(item.partNumber) &&
        Number.isFinite(item.questionNumber) &&
        typeof item.questionText === 'string' &&
        isPracticeUrl(item.sourceUrl) &&
        typeof item.savedAt === 'string'
      );
    } catch {
      return [];
    }
  },

  save(bookmark: QuestionBookmark, userId?: string | number | null): QuestionBookmark[] {
    const existing = this.getAll(userId).filter((item) => item.id !== bookmark.id);
    const next = [bookmark, ...existing];
    localStorage.setItem(storageKey(userId), JSON.stringify(next));
    return next;
  },

  remove(bookmarkId: string, userId?: string | number | null): QuestionBookmark[] {
    const next = this.getAll(userId).filter((item) => item.id !== bookmarkId);
    localStorage.setItem(storageKey(userId), JSON.stringify(next));
    return next;
  },
};
