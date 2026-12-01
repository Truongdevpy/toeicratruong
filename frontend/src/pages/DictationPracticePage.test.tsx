// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DictationPracticePage } from './DictationPracticePage';
import { SettingsProvider } from '../context/SettingsContext';
import { api } from '../services/api';
import { clearSwrCache } from '../utils/swrCache';
import { publicStudyId } from '../utils/publicStudyId';

vi.mock('canvas-confetti', () => ({ default: vi.fn() }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 1, role: 'student' } }) }));
vi.mock('../services/api', () => ({
  api: {
    getDictationSets: vi.fn(),
    getDictationSetItems: vi.fn(),
    checkDictation: vi.fn(),
    getDictationHistory: vi.fn(),
    submitDictationAttempt: vi.fn(),
    addToFlashcards: vi.fn(),
  },
}));

beforeEach(() => {
  window.history.replaceState({}, '', '/practice/dictation');
  localStorage.clear();
  clearSwrCache();
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  vi.mocked(api.getDictationHistory!).mockResolvedValue({ status: 'success', history: {} });
  vi.mocked(api.submitDictationAttempt!).mockResolvedValue({ status: 'success' });
  vi.mocked(api.getDictationSets).mockResolvedValue({ total: 1, sets: [{
    id: 'test1_part1', title: 'Test One - Part 1', part: 1, difficulty: 'Easy',
    item_count: 2, line_count: 8, item_ids: ['q1', 'q2'],
  }] });
  vi.mocked(api.getDictationSetItems).mockResolvedValue({ items: [1, 2].map(n => ({
    id: `q${n}`, title: `Question ${n}`, part: 1, audio_url: `/audio${n}.mp3`,
    full_sentence: 'A man is working.', lines: ['A man is working.'],
    segments: ['A man is working.'], phonetic_tips: [], key_vocab: [],
  })) });
});
afterEach(() => {
  cleanup();
  window.history.replaceState({}, '', '/');
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

const mount = () => render(<SettingsProvider><DictationPracticePage onNavigate={() => {}} /></SettingsProvider>);

it('matches locally saved progress to the public challenge ID', async () => {
  const legacyId = 'study4_123_part1_q1';
  const id = publicStudyId(legacyId);
  localStorage.setItem('toeic_dictation_history_v2_1', JSON.stringify({
    [legacyId]: {
      challengeId: legacyId, bestAccuracy: 100, lastAccuracy: 100,
      completedAt: '2026-11-25T00:00:00Z', isCorrect: true,
    },
  }));
  vi.mocked(api.getDictationSetItems).mockResolvedValueOnce({ items: [{
    id, title: 'Question 1', part: 1, audio_url: '/audio1.mp3',
    full_sentence: 'A man is working.', lines: ['A man is working.'], segments: ['A man is working.'],
    phonetic_tips: [], key_vocab: [],
  }] });
  mount();
  fireEvent.click(await screen.findByText('Test One - Part 1'));
  expect(await screen.findByRole('button', { name: 'Câu 1 đã đúng' })).toBeTruthy();
});

it('loads a set catalog then opens only that set', async () => {
  mount();
  fireEvent.click(await screen.findByText('Test One - Part 1', {}, { timeout: 5000 }));
  await waitFor(() => expect(api.getDictationSetItems).toHaveBeenCalledWith('test1_part1'), { timeout: 5000 });
  await waitFor(() => expect(document.querySelector('audio')?.getAttribute('src')).toBe('/audio1.mp3'));
  expect(screen.queryByText('Test One - Part 1')).toBeNull();
  expect(document.body.textContent).toContain('/ 2');
  fireEvent.click(screen.getByRole('button', { name: 'Câu tiếp theo' }));
  await waitFor(() => expect(document.querySelector('audio')?.getAttribute('src')).toBe('/audio2.mp3'));
  expect((screen.getByRole('button', { name: 'Đã đến cuối bộ' }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: '← Câu trước' }));
  await waitFor(() => expect(document.querySelector('audio')?.getAttribute('src')).toBe('/audio1.mp3'));
}, 30000);

it('opens a shared set deeplink on load and clears it when returning to the catalog', async () => {
  window.history.replaceState({}, '', '/practice/dictation?set=test1_part1');
  mount();

  await waitFor(() => expect(api.getDictationSetItems).toHaveBeenCalledWith('test1_part1'), { timeout: 5000 });
  await waitFor(() => expect(document.querySelector('audio')?.getAttribute('src')).toBe('/audio1.mp3'));
  expect(window.location.search).toBe('?set=test1_part1');

  fireEvent.click(screen.getByRole('button', { name: /Quay/ }));

  expect(await screen.findByText('Test One - Part 1')).toBeTruthy();
  expect(window.location.search).toBe('');
});

it('ends loading on failure and retries the catalog', async () => {
  vi.mocked(api.getDictationSets).mockRejectedValueOnce(new Error('timeout'));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  mount();
  expect(await screen.findByRole('alert')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
  expect(await screen.findByText('Test One - Part 1')).toBeTruthy();
});

it('does not enter the runner when set detail fails', async () => {
  vi.mocked(api.getDictationSetItems).mockRejectedValueOnce(new Error('missing'));
  mount();
  fireEvent.click(await screen.findByText('Test One - Part 1'));
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(document.querySelector('audio')).toBeNull();
});

it('excludes standalone questions from the catalog', async () => {
  vi.mocked(api.getDictationSets).mockResolvedValueOnce({ total: 1, sets: [{
    id: 'single', title: 'Standalone', part: 1, item_count: 1, item_ids: ['one'],
  }] });
  mount();
  expect(await screen.findByText('Không tìm thấy bài nghe chép phù hợp')).toBeTruthy();
  expect(screen.queryByText('Standalone')).toBeNull();
});

it('supports arrows while preserving text editing, Tab, IME and Shift+Enter', async () => {
  mount();
  fireEvent.click(await screen.findByText('Test One - Part 1'));
  await waitFor(() => expect(document.querySelector('audio')).not.toBeNull());
  const input = screen.getByRole('textbox');
  expect(fireEvent.keyDown(input, { key: 'ArrowRight', cancelable: true })).toBe(true);
  expect(fireEvent.keyDown(input, { key: 'Tab', cancelable: true })).toBe(true);
  expect(fireEvent.keyDown(input, { key: 'Enter', shiftKey: true, cancelable: true })).toBe(true);
  fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
  expect(api.checkDictation).not.toHaveBeenCalled();
  fireEvent.keyDown(input, { key: 'ArrowRight', altKey: true });
  await waitFor(() => expect(document.querySelector('audio')?.getAttribute('src')).toBe('/audio2.mp3'));
  fireEvent.keyDown(window, { key: 'ArrowLeft' });
  await waitFor(() => expect(document.querySelector('audio')?.getAttribute('src')).toBe('/audio1.mp3'));
  fireEvent.keyDown(input, { key: 'F4' });
  expect(screen.getByText('💡 Gợi ý chữ cái đầu:')).toBeTruthy();
  fireEvent.keyDown(input, { key: 'Escape' });
  expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
  expect(api.checkDictation).not.toHaveBeenCalled();
});

it('Enter submits once and prevents navigation while grading', async () => {
  vi.mocked(api.checkDictation).mockImplementationOnce(() => new Promise(() => {}));
  mount();
  fireEvent.click(await screen.findByText('Test One - Part 1'));
  await waitFor(() => expect(document.querySelector('audio')).not.toBeNull());
  const input = screen.getByRole('textbox');
  fireEvent.change(input, { target: { value: 'A man is working.' } });
  fireEvent.keyDown(input, { key: 'Enter' });
  await waitFor(() => expect(api.checkDictation).toHaveBeenCalledTimes(1));
  fireEvent.keyDown(input, { key: 'Enter', repeat: true });
  fireEvent.keyDown(input, { key: 'ArrowRight', altKey: true });
  expect(document.querySelector('audio')?.getAttribute('src')).toBe('/audio1.mp3');
  expect(api.checkDictation).toHaveBeenCalledTimes(1);
});

it('toggles skip intro in runner and seeks to calibrated intro duration', async () => {
  mount();
  fireEvent.click(await screen.findByText('Test One - Part 1'));
  await waitFor(() => expect(document.querySelector('audio')).not.toBeNull());

  // In runner, skip intro toggle button
  const toggleBtn = screen.getAllByRole('button', { name: /Bỏ intro/i })[0];
  expect(toggleBtn.textContent).toContain('Bỏ intro: Tắt');

  fireEvent.click(toggleBtn);
  await waitFor(() => {
    expect(toggleBtn.textContent).toContain('Bỏ intro: Bật');
  });

  const audio = document.querySelector('audio') as HTMLAudioElement;
  expect(audio).not.toBeNull();
  // Part 1 calibrated skip intro is 5.0s
  expect(audio.currentTime).toBe(5.0);
});
it('guards against playhead leaking intro audio by snapping forward during playback', async () => {
  mount();
  fireEvent.click(await screen.findByText('Test One - Part 1'));
  await waitFor(() => expect(document.querySelector('audio')).not.toBeNull());

  const toggleBtn = screen.getAllByRole('button', { name: /Bỏ intro/i })[0];
  fireEvent.click(toggleBtn);
  await waitFor(() => expect(toggleBtn.textContent).toContain('Bỏ intro: Bật'));

  const audio = document.querySelector('audio') as HTMLAudioElement;
  Object.defineProperty(audio, 'paused', { value: false, configurable: true });
  audio.currentTime = 0.5; // Browser somehow starts at 0.5s inside intro
  fireEvent.timeUpdate(audio);

  // Guard must snap currentTime forward to 5.0s
  expect(audio.currentTime).toBe(5.0);
});

it('uses 5.5s calibrated skip intro for Part 4', async () => {
  vi.mocked(api.getDictationSets).mockResolvedValueOnce({ total: 1, sets: [{
    id: 'test4_part4', title: 'Talk Test - Part 4', part: 4, difficulty: 'Hard',
    item_count: 2, line_count: 8, item_ids: ['p4_q1', 'p4_q2'],
  }] });
  vi.mocked(api.getDictationSetItems).mockResolvedValueOnce({ items: [{
    id: 'p4_q1', title: 'Talk Q1', part: 4, audio_url: '/audio_p4.mp3',
    full_sentence: 'Welcome to the annual meeting.', lines: ['Welcome to the annual meeting.'],
    segments: ['Welcome to the annual meeting.'], phonetic_tips: [], key_vocab: [],
  }] });

  mount();
  fireEvent.click(await screen.findByText('Talk Test - Part 4'));
  await waitFor(() => expect(document.querySelector('audio')).not.toBeNull());
  expect(screen.getByText('Part 4')).toBeTruthy();
  expect(document.querySelector('audio')?.getAttribute('src')).toBe('/audio_p4.mp3');

  const toggleBtn = screen.getAllByRole('button', { name: /Bỏ intro/i })[0];
  fireEvent.click(toggleBtn);
  await waitFor(() => expect(toggleBtn.textContent).toContain('Bỏ intro: Bật'));

  const audio = document.querySelector('audio') as HTMLAudioElement;
  const runnerToggle = screen.getAllByRole('button', { name: /intro/i })[1];
  expect(runnerToggle.textContent).toContain('5.5s');
  expect(audio.currentTime).toBe(5.5);
});

it('keeps dictation controls readable and touch-sized in narrow layouts', async () => {
  mount();
  fireEvent.click(await screen.findByText('Test One - Part 1'));
  await waitFor(() => expect(document.querySelector('audio')).not.toBeNull());

  const skipIntroButtons = screen.getAllByRole('button', { name: /intro/i });
  expect(skipIntroButtons).toHaveLength(2);
  for (const button of skipIntroButtons) {
    expect(button.className).toContain('whitespace-nowrap');
  }

  expect(screen.getByRole('button', { name: /Nghe lại/ }).className).toContain('whitespace-nowrap');
  expect(screen.getByRole('button', { name: /Phát audio/ }).className).toContain('shrink-0');
});

it('opens the requested question from a dictation deep link and exposes progress list', async () => {
  window.history.replaceState({}, '', '/practice/dictation?set=test1_part1&q=2');
  mount();
  await waitFor(() => expect(document.querySelector('audio')?.getAttribute('src')).toBe('/audio2.mp3'));
  expect(screen.getByRole('button', { name: 'Câu 2 chưa làm' }).className).toContain('bg-[#1E3A8A]');
  expect(window.location.search).toBe('?set=test1_part1&q=2');
});

it('persists the optional segment playback mode', async () => {
  mount();
  fireEvent.click(await screen.findByText('Test One - Part 1'));
  const toggle = await screen.findByRole('button', { name: /Phát theo đoạn/i });
  expect(toggle.textContent).toContain('Tắt');
  fireEvent.click(toggle);
  expect(toggle.textContent).toContain('Bật');
  expect(localStorage.getItem('toeic_dictation_segment_mode_v1')).toBe('1');
});

it('syncs server dictation history on load and submits attempt to backend when checking', async () => {
  vi.mocked(api.getDictationHistory!).mockResolvedValueOnce({
    status: 'success',
    history: {
      q1: { challengeId: 'q1', bestAccuracy: 95, lastAccuracy: 95, completedAt: '2026-11-25T00:00:00Z', isCorrect: true },
    },
  });
  vi.mocked(api.checkDictation).mockResolvedValueOnce({
    accuracy_pct: 100,
    is_correct: true,
    diff: [],
    segments: ['A man is working.'],
    stats: { total_words: 4, correct_words: 4, missing_words: 0, wrong_words: 0, extra_words: 0 },
  } as any);
  vi.mocked(api.submitDictationAttempt!).mockResolvedValueOnce({ status: 'success', streak_days: 1 });

  mount();
  await waitFor(() => expect(api.getDictationHistory).toHaveBeenCalledTimes(1));

  fireEvent.click(await screen.findByText('Test One - Part 1'));
  await waitFor(() => expect(document.querySelector('audio')).not.toBeNull());

  const input = screen.getByRole('textbox');
  fireEvent.change(input, { target: { value: 'A man is working.' } });
  fireEvent.keyDown(input, { key: 'Enter' });

  await waitFor(() => expect(api.submitDictationAttempt).toHaveBeenCalledWith(expect.objectContaining({
    challenge_id: 'q1',
    client_attempt_id: expect.any(String),
    part: 1,
    accuracy_pct: 100,
    is_correct: true,
  })));
});


it('does not mark word saved or show success toast when addToFlashcards rejects', async () => {
  vi.mocked(api.getDictationSetItems).mockResolvedValueOnce({
    items: [{
      id: 'q1',
      title: 'Question 1',
      part: 1,
      audio_url: '/audio1.mp3',
      full_sentence: 'A man is working.',
      lines: ['A man is working.'],
      segments: ['A man is working.'],
      phonetic_tips: [],
      key_vocab: [{ word: 'deadline', meaning: 'hạn chót', ipa: '/ˈdedlaɪn/' }],
    }],
  });
  vi.mocked(api.checkDictation).mockResolvedValueOnce({
    accuracy_pct: 100,
    is_correct: true,
    diff: [],
    segments: ['A man is working.'],
    stats: { total_words: 4, correct_words: 4, missing_words: 0, wrong_words: 0, extra_words: 0 },
  } as any);
  vi.mocked(api.addToFlashcards!).mockRejectedValueOnce(new Error('Gói Thường giới hạn tối đa 30 từ'));

  mount();
  fireEvent.click(await screen.findByText('Test One - Part 1'));
  await waitFor(() => expect(document.querySelector('audio')).not.toBeNull());

  const input = screen.getByRole('textbox');
  fireEvent.change(input, { target: { value: 'A man is working.' } });
  fireEvent.keyDown(input, { key: 'Enter' });

  const saveBtn = await screen.findByTitle('Lưu từ vào giỏ từ');
  fireEvent.click(saveBtn);

  expect(await screen.findByText('Gói Thường giới hạn tối đa 30 từ')).toBeTruthy();
  expect(screen.queryByText(/Đã lưu từ/)).toBeNull();
  expect(screen.getByTitle('Lưu từ vào giỏ từ')).toBeTruthy();
});
