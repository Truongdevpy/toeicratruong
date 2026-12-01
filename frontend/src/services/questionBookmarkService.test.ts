// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { questionBookmarkService, QuestionBookmark } from './questionBookmarkService';

const bookmark: QuestionBookmark = {
  id: '3:q-58',
  questionId: 'q-58',
  partNumber: 3,
  questionNumber: 58,
  questionText: 'What is the conversation mainly about?',
  sourceUrl: '/practice/listening?part=3&level=Level+1&q=4',
  savedAt: '2026-11-21T00:00:00.000Z',
};

describe('questionBookmarkService', () => {
  beforeEach(() => localStorage.clear());

  it('stores bookmarks independently by account and restores the practice URL', () => {
    questionBookmarkService.save(bookmark, 101);

    expect(questionBookmarkService.getAll(101)).toEqual([bookmark]);
    expect(questionBookmarkService.getAll(202)).toEqual([]);
  });

  it('replaces a duplicate bookmark and removes it by its part-scoped ID', () => {
    questionBookmarkService.save(bookmark, 101);
    questionBookmarkService.save({ ...bookmark, questionText: 'Updated prompt' }, 101);

    expect(questionBookmarkService.getAll(101)).toHaveLength(1);
    expect(questionBookmarkService.getAll(101)[0].questionText).toBe('Updated prompt');
    expect(questionBookmarkService.remove(bookmark.id, 101)).toEqual([]);
  });

  it('rejects external and non-practice return URLs from persisted data', () => {
    localStorage.setItem('toeic_question_bookmarks_v1:101', JSON.stringify([
      bookmark,
      { ...bookmark, id: 'external', sourceUrl: 'https://attacker.invalid/' },
      { ...bookmark, id: 'other-route', sourceUrl: '/admin' },
    ]));

    expect(questionBookmarkService.getAll(101)).toEqual([bookmark]);
  });
});
