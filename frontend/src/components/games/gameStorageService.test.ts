// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { gameStorageService } from './gameStorageService';

describe('gameStorageService account isolation', () => {
  beforeEach(() => localStorage.clear());

  it('keeps game statistics, preferences, and last played game separate by user', () => {
    gameStorageService.savePreferences('quiz', { questionCount: 20 }, 101);
    gameStorageService.recordGameResult('quiz', 80, 101);
    gameStorageService.savePreferences('word_rain', { questionCount: 50 }, 202);
    gameStorageService.recordGameResult('word_rain', 30, 202);

    expect(gameStorageService.getPreferences('quiz', 'all', 101).questionCount).toBe(20);
    expect(gameStorageService.getPreferences('quiz', 'all', 202).questionCount).toBe(10);
    expect(gameStorageService.getStats('quiz', 101)).toMatchObject({ highScore: 80, playCount: 1 });
    expect(gameStorageService.getStats('quiz', 202)).toMatchObject({ highScore: 0, playCount: 0 });
    expect(gameStorageService.getLastPlayedGameId(101)).toBe('quiz');
    expect(gameStorageService.getLastPlayedGameId(202)).toBe('word_rain');
  });

  it('does not claim unscoped legacy history as guest or account progress', () => {
    localStorage.setItem('toeic_game_user_stats_v1', JSON.stringify({ quiz: { highScore: 900, playCount: 99 } }));

    expect(gameStorageService.getStats('quiz')).toMatchObject({ highScore: 0, playCount: 0 });
    expect(gameStorageService.getStats('quiz', 101)).toMatchObject({ highScore: 0, playCount: 0 });
  });

  it('tracks played item keys with account scoping and deduplication', () => {
    gameStorageService.recordPlayedWord('vocab', 'Revenue', 101);
    gameStorageService.recordPlayedWord('vocab', 'revenue', 101);
    gameStorageService.recordPlayedWord('vocab', '  Audit  ', 101);
    gameStorageService.recordPlayedWord('vocab', 'Budget', 202);

    expect(gameStorageService.getPlayedWords('vocab', 101)).toEqual(['revenue', 'audit']);
    expect(gameStorageService.getPlayedWords('vocab', 202)).toEqual(['budget']);
    expect(gameStorageService.getPlayedWords('vocab')).toEqual([]);

    gameStorageService.clearPlayedWords('vocab', 101);
    expect(gameStorageService.getPlayedWords('vocab', 101)).toEqual([]);
    expect(gameStorageService.getPlayedWords('vocab', 202)).toEqual(['budget']);
  });
});
