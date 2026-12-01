// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, act } from '@testing-library/react';
import { WordRainEngine } from './ArenaGamePage';
import rawGameData from '../data/arenaGamesData.json';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('WordRainEngine', () => {
  it('does not record a miss after the player answers before the rain timer expires', () => {
    vi.useFakeTimers();
    const onCorrect = vi.fn();
    const onWrong = vi.fn();

    render(
      <WordRainEngine
        gameId="word_rain"
        currentIndex={0}
        optionId="all"
        showHints={true}
        onCorrect={onCorrect}
        onWrong={onWrong}
        onForceEnd={vi.fn()}
      />,
    );

    // Approach the deadline one interval at a time, as the browser animation does.
    for (let tick = 0; tick < 112; tick += 1) {
      act(() => { vi.advanceTimersByTime(70); });
    }
    const answer = rawGameData.vocab[0].word;

    fireEvent.change(screen.getByRole('textbox'), { target: { value: answer } });
    fireEvent.submit(screen.getByRole('textbox').closest('form')!);

    for (let tick = 0; tick < 10; tick += 1) {
      act(() => { vi.advanceTimersByTime(70); });
    }

    expect(onCorrect).toHaveBeenCalledTimes(1);
    expect(onWrong).not.toHaveBeenCalled();
  });

  it('allows time to read and type, then records a miss after about eight seconds', () => {
    vi.useFakeTimers();
    const onWrong = vi.fn();
    render(<WordRainEngine gameId="word_rain" currentIndex={0} optionId="all"
      showHints={true} onCorrect={vi.fn()} onWrong={onWrong} onForceEnd={vi.fn()} />);
    for (let tick = 0; tick < 114; tick += 1) {
      act(() => { vi.advanceTimersByTime(70); });
    }
    expect(onWrong).not.toHaveBeenCalled();
    for (let tick = 0; tick < 2; tick += 1) {
      act(() => { vi.advanceTimersByTime(70); });
    }
    expect(onWrong).toHaveBeenCalledTimes(1);
  });

  it('triggers shoot and calls onCorrect when clicking the Bắn button with correct word', () => {
    vi.useFakeTimers();
    const onCorrect = vi.fn();
    const onWrong = vi.fn();

    render(
      <WordRainEngine
        gameId="word_rain"
        currentIndex={0}
        optionId="all"
        showHints={true}
        onCorrect={onCorrect}
        onWrong={onWrong}
        onForceEnd={vi.fn()}
      />,
    );

    const answer = rawGameData.vocab[0].word;
    const input = screen.getByRole('textbox');
    fireEvent.change(input, { target: { value: answer } });

    const shootBtn = screen.getByRole('button', { name: /Bắn!/i });
    fireEvent.click(shootBtn);

    act(() => {
      vi.advanceTimersByTime(550);
    });

    expect(onCorrect).toHaveBeenCalledWith(20);
    expect(screen.getByTestId('word-rain-feedback').textContent).toContain('BẮN HẠ THÀNH CÔNG');
  });

  it('triggers shoot and calls onCorrect when pressing Enter on input', () => {
    vi.useFakeTimers();
    const onCorrect = vi.fn();

    render(
      <WordRainEngine
        gameId="word_rain"
        currentIndex={0}
        optionId="all"
        showHints={true}
        onCorrect={onCorrect}
        onWrong={vi.fn()}
        onForceEnd={vi.fn()}
      />,
    );

    const answer = rawGameData.vocab[0].word;
    const input = screen.getByRole('textbox');
    fireEvent.change(input, { target: { value: answer } });
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });

    act(() => {
      vi.advanceTimersByTime(550);
    });

    expect(onCorrect).toHaveBeenCalledWith(20);
  });

  it('shows miss feedback and laser when submitting an incorrect answer (e.g. finishfdsdf)', () => {
    vi.useFakeTimers();
    const onCorrect = vi.fn();
    const onWrong = vi.fn();

    render(
      <WordRainEngine
        gameId="word_rain"
        currentIndex={0}
        optionId="all"
        showHints={true}
        onCorrect={onCorrect}
        onWrong={onWrong}
        onForceEnd={vi.fn()}
      />,
    );

    const input = screen.getByRole('textbox');
    fireEvent.change(input, { target: { value: 'finishfdsdf' } });

    const shootBtn = screen.getByRole('button', { name: /Bắn!/i });
    fireEvent.click(shootBtn);

    // Laser should fire
    expect(screen.getByTestId('word-rain-laser')).toBeTruthy();
    expect(screen.getByTestId('word-rain-feedback').textContent).toContain('Bắn trượt');

    // Does not advance or claim wrong yet, player can retype
    expect(onCorrect).not.toHaveBeenCalled();
    expect(onWrong).not.toHaveBeenCalled();

    // Player now types the correct answer and shoots again
    const answer = rawGameData.vocab[0].word;
    fireEvent.change(input, { target: { value: answer } });
    fireEvent.click(shootBtn);

    act(() => {
      vi.advanceTimersByTime(550);
    });

    expect(onCorrect).toHaveBeenCalledWith(20);
  });

  it('shows prompt feedback when shooting with empty input', () => {
    vi.useFakeTimers();
    const onCorrect = vi.fn();

    render(
      <WordRainEngine
        gameId="word_rain"
        currentIndex={0}
        optionId="all"
        showHints={true}
        onCorrect={onCorrect}
        onWrong={vi.fn()}
        onForceEnd={vi.fn()}
      />,
    );

    const shootBtn = screen.getByRole('button', { name: /Bắn!/i });
    fireEvent.click(shootBtn);

    expect(screen.getByTestId('word-rain-feedback').textContent).toContain('Hãy gõ từ tiếng Anh trước khi bắn');
    expect(onCorrect).not.toHaveBeenCalled();
  });

  it('automatically focuses input on mount and when currentIndex changes', () => {
    vi.useFakeTimers();
    const { rerender } = render(
      <WordRainEngine
        gameId="word_rain"
        currentIndex={0}
        optionId="all"
        showHints={true}
        onCorrect={vi.fn()}
        onWrong={vi.fn()}
        onForceEnd={vi.fn()}
      />,
    );

    const input = screen.getByRole('textbox');
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(document.activeElement).toBe(input);

    // Now advance to next question (currentIndex = 1)
    rerender(
      <WordRainEngine
        gameId="word_rain"
        currentIndex={1}
        optionId="all"
        showHints={true}
        onCorrect={vi.fn()}
        onWrong={vi.fn()}
        onForceEnd={vi.fn()}
      />,
    );

    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(document.activeElement).toBe(input);
  });

  it('focuses input immediately when player types on window while unfocused', () => {
    render(
      <WordRainEngine
        gameId="word_rain"
        currentIndex={0}
        optionId="all"
        showHints={true}
        onCorrect={vi.fn()}
        onWrong={vi.fn()}
        onForceEnd={vi.fn()}
      />,
    );

    const input = screen.getByRole('textbox');
    input.blur();
    expect(document.activeElement).not.toBe(input);

    // Player presses key 's'
    fireEvent.keyDown(window, { key: 's' });
    expect(document.activeElement).toBe(input);
  });

  it('shuffles words when sessionId is provided for new sessions so different rounds have different words', () => {
    const { container: round1, unmount } = render(
      <WordRainEngine
        gameId="word_rain"
        currentIndex={0}
        optionId="finance"
        sessionId={1001}
        showHints={true}
        onCorrect={vi.fn()}
        onWrong={vi.fn()}
        onForceEnd={vi.fn()}
      />,
    );

    const _round1Target = round1.querySelector('[data-testid="falling-target-cloud"]')?.textContent;
    unmount();

    // Render 10 sessions to verify that not all sessions yield the same word
    const targets = new Set<string>();
    for (let i = 0; i < 10; i++) {
      const { container, unmount: clean } = render(
        <WordRainEngine
          gameId="word_rain"
          currentIndex={0}
          optionId="finance"
          sessionId={2000 + i}
          showHints={true}
          onCorrect={vi.fn()}
          onWrong={vi.fn()}
          onForceEnd={vi.fn()}
        />,
      );
      const text = container.querySelector('[data-testid="falling-target-cloud"]')?.textContent || '';
      targets.add(text);
      clean();
    }

    // Multiple different words should be picked across sessions
    expect(targets.size).toBeGreaterThan(1);
  });
});
