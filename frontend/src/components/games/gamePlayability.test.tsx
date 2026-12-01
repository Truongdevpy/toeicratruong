// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { BlastGame } from './BlastGame';
import { WordHint, revealWordHint } from './WordHint';
import { SentenceBuildEngine } from '../../pages/ArenaGamePage';
import data from '../../data/arenaGamesData.json';

afterEach(() => { cleanup(); vi.useRealTimers(); localStorage.clear(); });

describe('phrase hints', () => {
  it('reveals the beginning of every word while retaining punctuation', () => {
    expect(revealWordHint('make a decision!', 25)).toBe('m___ a de______!');
    expect(revealWordHint('make a decision!', 50)).toBe('ma__ a deci____!');
    expect(revealWordHint('make a decision!', 75)).toBe('mak_ a decisi__!');
  });
  it('changes level and remembers it', () => {
    render(<WordHint answer="make a decision" />);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '75' } });
    expect(screen.getByTestId('word-hint').textContent).toBe('mak_ a decisi__');
    expect(localStorage.getItem('toeic_game_hint_level')).toBe('75');
  });
  it('hides the hint and restores 0% after reopening', () => {
    const view = render(<WordHint answer="make a decision" />);
    expect(screen.getByRole('option', { name: '0% (Tắt gợi ý)' }).getAttribute('value')).toBe('0');
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '0' } });
    expect(screen.queryByTestId('word-hint')).toBeNull();
    view.unmount();
    render(<WordHint answer="next phrase" />);
    expect((screen.getByRole('combobox') as HTMLSelectElement).value).toBe('0');
    expect(screen.queryByTestId('word-hint')).toBeNull();
  });
});

describe('Word Blast', () => {
  it('shoots the selected answer once without typing', () => {
    vi.useFakeTimers();
    const onCorrect = vi.fn(), onWrong = vi.fn();
    render(<BlastGame currentIndex={0} optionId="all" showHints={false} onCorrect={onCorrect} onWrong={onWrong} />);
    expect(screen.getAllByTestId('blast-target')).toHaveLength(3);
    expect(screen.queryByRole('textbox')).toBeNull();
    fireEvent.click(screen.getAllByTestId('blast-target')[0]);
    fireEvent.click(screen.getByTestId('blast-shoot'));
    act(() => vi.advanceTimersByTime(15000));
    expect(onCorrect).toHaveBeenCalledExactlyOnceWith(20);
    expect(onWrong).not.toHaveBeenCalled();
  });
  it('fires the selected target with Space and automatically advances after a hit', () => {
    vi.useFakeTimers();
    const onCorrect = vi.fn();
    const view = render(<BlastGame currentIndex={0} optionId="all" showHints={false} onCorrect={onCorrect} onWrong={vi.fn()} />);
    fireEvent.click(screen.getAllByTestId('blast-target')[0]);
    fireEvent.keyDown(window, { code: 'Space', key: ' ' });
    expect(screen.getByRole('status').textContent).toContain('Bắn trúng');
    act(() => vi.advanceTimersByTime(450));
    expect(onCorrect).toHaveBeenCalledExactlyOnceWith(20);
    expect(view.container.querySelector('input')).toBeNull();
    expect(view.container.querySelectorAll('svg')).toHaveLength(0);
  });
  it('shows a visible miss response when the selected target is wrong', () => {
    vi.useFakeTimers();
    const onCorrect = vi.fn();
    const onWrong = vi.fn();
    render(<BlastGame currentIndex={0} optionId="all" showHints={false} onCorrect={onCorrect} onWrong={onWrong} />);

    fireEvent.click(screen.getAllByTestId('blast-target')[1]);
    fireEvent.click(screen.getByTestId('blast-shoot'));

    expect(screen.getByRole('status').textContent).toContain('Bắn trượt');
    expect(onCorrect).not.toHaveBeenCalled();
    expect(onWrong).not.toHaveBeenCalled();
  });
  it('ends a timed-out wave and clears pending callbacks on exit', () => {
    vi.useFakeTimers();
    const onWrong = vi.fn();
    const view = render(<BlastGame currentIndex={0} optionId="all" showHints={false} onCorrect={vi.fn()} onWrong={onWrong} />);
    act(() => vi.advanceTimersByTime(12000));
    expect(screen.getByRole('status').textContent).toContain('Hết lượt');
    view.unmount();
    act(() => vi.advanceTimersByTime(5000));
    expect(onWrong).not.toHaveBeenCalled();
  });
  it('records a miss once after three incorrect shots', () => {
    vi.useFakeTimers();
    const onWrong = vi.fn();
    render(<BlastGame currentIndex={0} optionId="all" showHints={false} onCorrect={vi.fn()} onWrong={onWrong} />);
    for (let i = 0; i < 3; i++) {
      fireEvent.click(screen.getAllByTestId('blast-target')[1]);
      fireEvent.click(screen.getByTestId('blast-shoot'));
    }
    act(() => vi.advanceTimersByTime(20000));
    expect(onWrong).toHaveBeenCalledTimes(1);
  });
});

describe('sentence order', () => {
  it('shows the answer and advances after the first complete wrong order', () => {
    vi.useFakeTimers();
    const onWrong = vi.fn();
    render(<SentenceBuildEngine gameId="sentence_build" currentIndex={0} optionId="all" showHints={false}
      onCorrect={vi.fn()} onWrong={onWrong} onForceEnd={vi.fn()} />);
    const words = data.listening.find(item => item.sentence && item.sentence.length > 10)!.sentence.replace(/[.,?!]/g, '').trim().split(/\s+/).reverse();
    // Only the word bank uses this hover class; selected tokens remain separate buttons.
    for (const word of words) {
      const token = Array.from(document.querySelectorAll('button')).find(button => button.className.includes('hover:bg-indigo-600') && button.textContent?.trim() === word)!;
      fireEvent.click(token);
    }
    expect(screen.getByText(/Chưa chính xác/).textContent).toContain('Đáp án chuẩn');
    act(() => vi.advanceTimersByTime(1500));
    expect(onWrong).toHaveBeenCalledTimes(1);
  });
});
