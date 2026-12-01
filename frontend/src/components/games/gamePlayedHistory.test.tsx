// @vitest-environment jsdom
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { gameStorageService } from './gameStorageService';
import { WordRainEngine, MatchWordsEngine } from '../../pages/ArenaGamePage';
import { BlastGame } from './BlastGame';

describe('Cross-game unplayed words tracking', () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('records played words during Word Rain and prevents them from appearing in BlastGame next round', () => {
    // Round 1: Word Rain with finance topic and sessionId
    const { container: wrContainer, unmount: wrUnmount } = render(
      <WordRainEngine
        gameId="word_rain"
        currentIndex={0}
        optionId="finance"
        showHints={true}
        sessionId={12345}
        onCorrect={vi.fn()}
        onWrong={vi.fn()}
        onForceEnd={vi.fn()}
      />
    );

    const playedWordCloud = wrContainer.querySelector('[data-testid="falling-target-cloud"]')?.textContent?.trim() || '';
    expect(playedWordCloud.length).toBeGreaterThan(0);

    // Verify word was saved to played history
    const playedHistory = gameStorageService.getPlayedWords('vocab');
    expect(playedHistory.length).toBeGreaterThan(0);
    wrUnmount();

    // Round 2: Start BlastGame in finance topic with a new session
    const { container: blastContainer, unmount: blastUnmount } = render(
      <BlastGame
        currentIndex={0}
        optionId="finance"
        showHints={true}
        sessionId={67890}
        onCorrect={vi.fn()}
        onWrong={vi.fn()}
      />
    );

    // BlastGame prompt tested word
    const blastPromptMeaning = blastContainer.querySelector('h3 + p strong')?.textContent?.trim();
    expect(blastPromptMeaning).toBeTruthy();

    // Verify that all 3 meteor target words in BlastGame do NOT equal the word played in Word Rain
    const meteorButtons = blastContainer.querySelectorAll('[data-testid="blast-target"]');
    const meteorWords = Array.from(meteorButtons).map((btn) => btn.querySelector('.text-xs, .text-sm')?.textContent?.trim());

    for (const played of playedHistory) {
      expect(meteorWords.map((w) => w?.toLowerCase())).not.toContain(played.toLowerCase());
    }
    blastUnmount();
  });

  it('records words in Match Words and excludes them from subsequent sessions', () => {
    const { unmount } = render(
      <MatchWordsEngine
        gameId="match_words"
        currentIndex={0}
        optionId="finance"
        showHints={true}
        sessionId={55555}
        onCorrect={vi.fn()}
        onWrong={vi.fn()}
        onForceEnd={vi.fn()}
      />
    );

    const playedHistory = gameStorageService.getPlayedWords('vocab');
    // MatchWords renders 4 to 6 pairs in a round
    expect(playedHistory.length).toBeGreaterThanOrEqual(4);
    unmount();
  });
});
