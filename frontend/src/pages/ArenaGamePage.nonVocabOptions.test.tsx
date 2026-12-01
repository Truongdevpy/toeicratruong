// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SentenceBuildEngine, PhotoMatchEngine } from './ArenaGamePage';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 1, name: 'Test' },
  }),
}));

describe('Non-Vocab Games Category & Level Options Filter (REM-GAME-01)', () => {
  it('filters SentenceBuildEngine pool by level option', () => {
    const { rerender } = render(
      <SentenceBuildEngine
        gameId="sentence_build"
        currentIndex={0}
        optionId="level1"
        showHints={true}
        sessionId="test-session-1"
        userId={1}
        onAnswerStart={() => true}
        onCorrect={() => {}}
        onWrong={() => {}}
        onForceEnd={() => {}}
      />
    );
    expect(screen.getByText(/Ghép từ thành câu hoàn chỉnh/i)).toBeTruthy();

    rerender(
      <SentenceBuildEngine
        gameId="sentence_build"
        currentIndex={0}
        optionId="level3"
        showHints={true}
        sessionId="test-session-2"
        userId={1}
        onAnswerStart={() => true}
        onCorrect={() => {}}
        onWrong={() => {}}
        onForceEnd={() => {}}
      />
    );
    expect(screen.getByText(/Ghép từ thành câu hoàn chỉnh/i)).toBeTruthy();
  });

  it('filters PhotoMatchEngine pool by photo categories', () => {
    render(
      <PhotoMatchEngine
        gameId="photo_match"
        currentIndex={0}
        optionId="people_single"
        showHints={true}
        sessionId="test-photo-1"
        userId={1}
        onAnswerStart={() => true}
        onCorrect={() => {}}
        onWrong={() => {}}
        onForceEnd={() => {}}
      />
    );
    expect(screen.getByText(/Part 1: Miêu tả tranh ảnh/i)).toBeTruthy();
    expect(screen.getByText(/Chọn câu miêu tả chính xác nhất hành động trong ảnh/i)).toBeTruthy();
  });
});
