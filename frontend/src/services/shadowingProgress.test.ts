// @vitest-environment jsdom
import { beforeEach, expect, it } from 'vitest';
import { loadShadowingScores, shadowingScoreKey } from './shadowingProgress';
beforeEach(() => localStorage.clear());
it('restores scores only for the same learner and lesson', () => {
  const key = shadowingScoreKey(1, 'lesson-a');
  localStorage.setItem(key, JSON.stringify({ 0: 88 }));
  expect(loadShadowingScores(key)).toEqual({ 0: 88 });
  expect(loadShadowingScores(shadowingScoreKey(2, 'lesson-a'))).toEqual({});
  expect(loadShadowingScores(shadowingScoreKey(1, 'lesson-b'))).toEqual({});
});
it('recovers corrupted or invalid score storage without reusing unowned legacy data', () => {
  localStorage.setItem('toeic_speaking_scores', '{"0":99}');
  expect(loadShadowingScores(shadowingScoreKey(1, 'lesson-a'))).toEqual({});
  localStorage.setItem('broken', '{');
  expect(loadShadowingScores('broken')).toEqual({});
  localStorage.setItem('invalid', JSON.stringify({ 0: 105, 1: 70, 2: '99', wrong: 80 }));
  expect(loadShadowingScores('invalid')).toEqual({ 1: 70 });
});
