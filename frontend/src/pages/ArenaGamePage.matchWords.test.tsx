// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MatchWordsEngine } from './ArenaGamePage';
import gameData from '../data/arenaGamesData.json';
import { getVocabularyGamePool } from '../components/games/gameDataService';

const vocabulary = getVocabularyGamePool(gameData.vocab, 'all').slice(0, 4);

afterEach(() => cleanup());

const renderMatchWords = () => render(
  <MatchWordsEngine
    gameId="match_words"
    currentIndex={0}
    optionId="all"
    showHints={false}
    onCorrect={vi.fn()}
    onWrong={vi.fn()}
    onForceEnd={vi.fn()}
  />,
);

describe('Match Words feedback', () => {
  it('removes a correctly matched pair and announces the result', () => {
    renderMatchWords();
    expect(screen.getAllByRole('button')).toHaveLength(12);

    fireEvent.click(screen.getByRole('button', { name: vocabulary[0].word }));
    fireEvent.click(screen.getByRole('button', { name: vocabulary[0].meaning }));

    expect(screen.queryByRole('button', { name: vocabulary[0].word })).toBeNull();
    expect(screen.queryByRole('button', { name: vocabulary[0].meaning })).toBeNull();
    expect(screen.getByRole('status').textContent).toContain('Ghép đúng');

    // Total grid children remains 12 so that slots are preserved without reshuffling
    const grid = screen.getByRole('status').previousElementSibling;
    expect(grid?.children).toHaveLength(12);
  });

  it('highlights an incorrect pair and explains that it did not match', () => {
    renderMatchWords();

    fireEvent.click(screen.getByRole('button', { name: vocabulary[0].word }));
    fireEvent.click(screen.getByRole('button', { name: vocabulary[1].meaning }));

    expect(screen.getByRole('status').textContent).toContain('Chưa đúng cặp');
    expect(screen.getByRole('button', { name: vocabulary[0].word }).className).toContain('border-rose-500');
    expect(screen.getByRole('button', { name: vocabulary[1].meaning }).className).toContain('border-rose-500');
  });
});
