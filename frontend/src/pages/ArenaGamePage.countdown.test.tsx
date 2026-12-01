// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { GameArenaPlayArea } from './ArenaGamePage';
import { GAME_DEFINITIONS } from '../components/games/gameConfig';
import { SettingsProvider } from '../context/SettingsContext';
import { GAME_VOCAB_FULL_POOL } from '../components/games/gameDataService';
import data from '../data/arenaGamesData.json';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function renderGame(game: (typeof GAME_DEFINITIONS)[number]) {
  vi.useFakeTimers();
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  render(<SettingsProvider><GameArenaPlayArea game={game} questionCount={10}
    optionId={game.options[0].id} showHints={false} onExit={() => {}} onRecordScore={() => {}} /></SettingsProvider>);
}

it.each(GAME_DEFINITIONS)('$id displays a live countdown and both counts', (game) => {
  renderGame(game);
  if (game.id === 'photo_match') fireEvent.load(screen.getByRole('img', { name: 'Part 1 Toeic Photo' }));
  const timer = screen.getByRole('timer', { name: 'Thời gian còn lại' });
  const before = timer.textContent;
  act(() => { vi.advanceTimersByTime(1000); });
  expect(timer.textContent).not.toBe(before);
  const stats = within(screen.getByTestId('game-live-stats'));
  expect(stats.getByText('Đúng 0')).toBeTruthy();
  expect(stats.getByText('Sai 0')).toBeTruthy();
});

it('waits for a photo and lets players skip a failed image without losing points', () => {
  renderGame(GAME_DEFINITIONS.find((game) => game.id === 'photo_match')!);
  const image = () => screen.getByRole('img', { name: 'Part 1 Toeic Photo' });
  const photoTimer = () => screen.queryByRole('timer', { name: 'Thời gian còn lại' });
  const choices = within(screen.getByTestId('game-content')).getAllByRole<HTMLButtonElement>('button');
  expect(choices).toHaveLength(4);
  expect(choices.every((button) => button.disabled)).toBe(true);
  expect(photoTimer()).toBeNull();

  act(() => { vi.advanceTimersByTime(30_000); });
  expect(screen.getByText('Câu 1 / 10')).toBeTruthy();
  fireEvent.error(image());
  fireEvent.click(screen.getByRole('button', { name: 'Thử tải lại ảnh' }));
  expect(photoTimer()).toBeNull();
  fireEvent.error(image());
  fireEvent.click(screen.getByRole('button', { name: 'Bỏ qua câu này' }));
  expect(screen.getByText('Câu 2 / 10')).toBeTruthy();
  expect(screen.getByText('Sai 0')).toBeTruthy();
  expect(photoTimer()).toBeNull();

  fireEvent.load(image());
  expect(photoTimer()?.textContent).toBe('Còn 25s');
  const nextChoices = within(screen.getByTestId('game-content')).getAllByRole<HTMLButtonElement>('button');
  expect(nextChoices.every((button) => !button.disabled)).toBe(true);
  act(() => { vi.advanceTimersByTime(1000); });
  expect(photoTimer()?.textContent).toBe('Còn 24s');
});

it('scores a last-second answer once and advances after an unanswered timeout', () => {
  renderGame(GAME_DEFINITIONS.find((game) => game.id === 'quiz')!);
  const stats = within(screen.getByTestId('game-live-stats'));
  act(() => { vi.advanceTimersByTime(14_750); });
  const headingWord = screen.getByRole('heading', { level: 3 }).textContent?.trim();
  const foundWord = (data.vocab as any[]).concat(GAME_VOCAB_FULL_POOL).find((item) => item.word === headingWord);
  const correctMeaning = foundWord?.meaning || data.vocab[0].meaning;
  fireEvent.click(screen.getByRole('button', { name: new RegExp(correctMeaning.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) }));
  act(() => { vi.advanceTimersByTime(1000); });
  expect(stats.getByText('Đúng 1')).toBeTruthy();
  expect(stats.getByText('Sai 0')).toBeTruthy();
  expect(screen.getByText('Câu 2 / 10')).toBeTruthy();
  act(() => { vi.advanceTimersByTime(15_000); });
  expect(stats.getByText('Đúng 1')).toBeTruthy();
  expect(stats.getByText('Sai 1')).toBeTruthy();
  expect(screen.getByText('Câu 3 / 10')).toBeTruthy();
  expect(screen.getByRole('timer').textContent).toBe('Còn 15s');
});

it('supports game duration countdown (timeLimit) and finishes when time runs out (REM-GAME-02)', () => {
  vi.useFakeTimers();
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  render(
    <SettingsProvider>
      <GameArenaPlayArea
        game={GAME_DEFINITIONS.find((g) => g.id === 'quiz')!}
        questionCount={10}
        timeLimit={60}
        optionId="all"
        showHints={false}
        onExit={() => {}}
        onRecordScore={() => {}}
      />
    </SettingsProvider>
  );
  const matchTimer = screen.getByRole('timer', { name: 'Thời gian ván đấu còn lại' });
  expect(matchTimer.textContent).toContain('60s');
  act(() => { vi.advanceTimersByTime(5000); });
  expect(matchTimer.textContent).toContain('55s');
  act(() => { vi.advanceTimersByTime(56_000); });
  expect(screen.getByText('Kết quả luyện tập')).toBeTruthy();
});
