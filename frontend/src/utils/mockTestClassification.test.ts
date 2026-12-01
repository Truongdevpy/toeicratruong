import { describe, expect, it } from 'vitest';
import { matchesMockCategory } from './mockTestClassification';

describe('mock test categories', () => {
  const full = { test_type: 'lr_full', total_questions: 200, parts: [1, 2, 3, 4, 5, 6, 7] };
  it('does not repeat full tests in listening-only and reading-only lists', () => {
    expect(matchesMockCategory(full, 'full_test')).toBe(true);
    expect(matchesMockCategory(full, 'listening')).toBe(false);
    expect(matchesMockCategory(full, 'reading')).toBe(false);
    expect(matchesMockCategory(full, 'part')).toBe(true);
  });
  it('classifies by actual parts rather than misleading section labels', () => {
    const reading = { test_type: 'reading_practice', total_questions: 100, parts: [5, 6, 7], sections: ['Listening', 'Reading'] };
    expect(matchesMockCategory(reading, 'reading')).toBe(true);
    expect(matchesMockCategory(reading, 'listening')).toBe(false);
    expect(matchesMockCategory({ ...reading, parts: [1, 2, 3, 4] }, 'listening')).toBe(true);
  });
  it('keeps speaking and writing outside LR practice and rejects incomplete full tests', () => {
    expect(matchesMockCategory({ test_type: 'sw_writing', total_questions: 8, parts: [8] }, 'sw')).toBe(true);
    expect(matchesMockCategory({ test_type: 'sw_speaking', total_questions: 11, parts: [11] }, 'part')).toBe(false);
    expect(matchesMockCategory({ ...full, total_questions: 199 }, 'full_test')).toBe(false);
  });
});
