export interface ReviewQuestion {
  prompt: string;
  options: string[];
  correct: string;
}

// Spaced Repetition Service for TOEIC learning
class SRSService {
  public getDueQuestions(userId?: string | number, now = Date.now()) {
    try {
      const items = JSON.parse(localStorage.getItem(`toeic_srs_items_${userId ?? 'guest'}`) || '{}');
      return Object.entries(items as Record<string, { interval: number; lastReviewed: string; question?: ReviewQuestion }>)
        .flatMap(([id, item]) => {
          const due = Date.parse(item?.lastReviewed) + item?.interval * 86400000;
          return item?.question && Number.isFinite(due) && due <= now ? [{ id, due, ...item.question }] : [];
        })
        .sort((a, b) => a.due - b.due)
        .slice(0, 10);
    } catch {
      return [];
    }
  }
  private getReviewKey(userId?: string | number): string {
    return 'toeic_daily_review_date_' + (userId || 'guest');
  }

  public isDailyReviewCompletedToday(userId?: string | number): boolean {
    try {
      const today = new Date().toISOString().slice(0, 10);
      const saved = localStorage.getItem(this.getReviewKey(userId));
      return saved === today;
    } catch {
      return false;
    }
  }

  public markDailyReviewCompletedToday(userId?: string | number): void {
    try {
      const today = new Date().toISOString().slice(0, 10);
      localStorage.setItem(this.getReviewKey(userId), today);
    } catch {
      // ignore
    }
  }

  public processItemReview(
    userId: string | number | undefined,
    itemId: string,
    topicId: string,
    tags: string[],
    result: { isCorrect: boolean; responseTimeMs?: number; question?: ReviewQuestion }
  ): void {
    // Record review attempt in local storage for SRS tracking
    try {
      const key = 'toeic_srs_items_' + (userId ?? 'guest');
      const raw = localStorage.getItem(key);
      const data = raw ? JSON.parse(raw) : {};
      const current = data[itemId] || {
        reps: 0,
        interval: 1,
        ease: 2.5,
        lastReviewed: null
      };

      if (result.isCorrect) {
        current.reps += 1;
        current.interval = current.reps === 1 ? 1 : Math.round(current.interval * current.ease);
      } else {
        current.reps = 0;
        current.interval = 1;
      }
      current.lastReviewed = new Date().toISOString();
      if (result.question) current.question = result.question;
      data[itemId] = current;
      localStorage.setItem(key, JSON.stringify(data));
    } catch {
      // ignore
    }
  }
}

export const srsService = new SRSService();
