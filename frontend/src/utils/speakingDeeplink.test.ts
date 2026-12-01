import { expect, it } from 'vitest';
import { buildSpeakingDeeplink } from './speakingDeeplink';

it('keeps Speaking tab, category and filters in the lesson deep link', () => {
  expect(buildSpeakingDeeplink('http://localhost:5173/practice/speaking?tab=shadowing&category=toeic', {
    accent: 'UK', lesson: 'lesson-42', sentence: '3', test: null, q: null,
  })).toBe('/practice/speaking?tab=shadowing&category=toeic&accent=UK&lesson=lesson-42&sentence=3');
});

it('replaces the sentence number while preserving the lesson and removes stale test state', () => {
  expect(buildSpeakingDeeplink('http://localhost:5173/practice/speaking?tab=ets&test=test-2&q=4#runner', {
    tab: 'shadowing', lesson: 'lesson-1', sentence: '2', test: null, q: null,
  })).toBe('/practice/speaking?tab=shadowing&lesson=lesson-1&sentence=2#runner');
});
