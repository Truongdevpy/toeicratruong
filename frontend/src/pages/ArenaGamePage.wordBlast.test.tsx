// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameArenaPlayArea } from './ArenaGamePage';
import { GAME_DEFINITIONS } from '../components/games/gameConfig';
import { SettingsProvider } from '../context/SettingsContext';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const wordBlastDef = GAME_DEFINITIONS.find((g) => g.id === 'word_blast')!;

describe('Word Blast wrong shot increments Sai', () => {
  it('correctly increments Sai count when a wrong target is shot', async () => {
    vi.useFakeTimers();
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();

    render(
      <SettingsProvider>
        <GameArenaPlayArea
          game={wordBlastDef}
          questionCount={10}
          optionId={wordBlastDef.options[0].id}
          showHints={false}
          onExit={() => {}}
          onRecordScore={() => {}}
        />
      </SettingsProvider>
    );

    const stats = within(screen.getByTestId('game-live-stats'));
    expect(stats.getByText('Đúng 0')).toBeTruthy();
    expect(stats.getByText('Sai 0')).toBeTruthy();
    expect(screen.getByText('Câu 1 / 10')).toBeTruthy();

    const blastContainer = screen.getByTestId('blast-game');
    const meteorButtons = blastContainer.querySelectorAll('button[aria-pressed]');
    // Target 0 is inspiring (correct for question 0)
    // Target 1 is attitude (wrong for question 0)
    act(() => {
      fireEvent.click(meteorButtons[1]);
    });
    // Click again or click blast-shoot to fire
    act(() => {
      fireEvent.click(screen.getByTestId('blast-shoot'));
    });

    // Advance 1000ms past feedback animation
    act(() => {
      vi.advanceTimersByTime(1000);
    });

    // Now Sai should be 1 and question should be Câu 2 / 10
    expect(stats.getByText('Sai 1')).toBeTruthy();
    expect(stats.getByText('Đúng 0')).toBeTruthy();
    expect(screen.getByText('Câu 2 / 10')).toBeTruthy();
  });

  it('correctly increments Đúng count and score when correct target is shot', async () => {
    vi.useFakeTimers();
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();

    render(
      <SettingsProvider>
        <GameArenaPlayArea
          game={wordBlastDef}
          questionCount={10}
          optionId={wordBlastDef.options[0].id}
          showHints={false}
          onExit={() => {}}
          onRecordScore={() => {}}
        />
      </SettingsProvider>
    );

    const stats = within(screen.getByTestId('game-live-stats'));
    expect(stats.getByText('Đúng 0')).toBeTruthy();
    expect(stats.getByText('Sai 0')).toBeTruthy();

    const blastContainer = screen.getByTestId('blast-game');
    const meteorButtons = blastContainer.querySelectorAll('button[aria-pressed]');

    // Target 0 is correct
    act(() => {
      fireEvent.click(meteorButtons[0]);
    });
    act(() => {
      fireEvent.click(screen.getByTestId('blast-shoot'));
    });

    // Advance 700ms
    act(() => {
      vi.advanceTimersByTime(700);
    });

    expect(stats.getByText('Đúng 1')).toBeTruthy();
    expect(stats.getByText('Sai 0')).toBeTruthy();
    expect(screen.getByText('Câu 2 / 10')).toBeTruthy();
    expect(screen.getByText('điểm').parentElement?.textContent).toContain('20');
  });

  it('records a wrong question and advances when 12s timer expires', async () => {
    vi.useFakeTimers();
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();

    render(
      <SettingsProvider>
        <GameArenaPlayArea
          game={wordBlastDef}
          questionCount={10}
          optionId={wordBlastDef.options[0].id}
          showHints={false}
          onExit={() => {}}
          onRecordScore={() => {}}
        />
      </SettingsProvider>
    );

    const stats = within(screen.getByTestId('game-live-stats'));
    expect(stats.getByText('Sai 0')).toBeTruthy();

    // Advance 12 seconds to let time expire
    act(() => {
      vi.advanceTimersByTime(12000);
    });
    // Advance past transition
    act(() => {
      vi.advanceTimersByTime(1000);
    });

    expect(stats.getByText('Sai 1')).toBeTruthy();
    expect(stats.getByText('Đúng 0')).toBeTruthy();
    expect(screen.getByText('Câu 2 / 10')).toBeTruthy();
  });
});
