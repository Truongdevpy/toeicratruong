// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { VocabularyPage } from './VocabularyPage';
import { SettingsProvider } from '../context/SettingsContext';
import { api } from '../services/api';
import { clearSwrCache } from '../utils/swrCache';

const auth = vi.hoisted(() => ({ user: { id: 1, role: 'student', is_vip: false } }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => auth }));

vi.mock('../services/api', () => ({
  api: {
    getVocabulary: vi.fn(),
    getFlashcards: vi.fn(),
    getVocabularyReviewDue: vi.fn(),
    reviewVocabularyCard: vi.fn(),
    addToFlashcards: vi.fn(),
    removeFromFlashcards: vi.fn(),
    submitVocabularyReview: vi.fn(),
  }
}));

// Mock VocabPathView to keep test isolated and focused on tab switching
vi.mock('../components/vocabulary/VocabPathView', () => ({
  VocabPathView: ({ onSelectNode }: { onSelectNode: (node: { id: string; title: string; unitIndex: number; nodeIndex: number; type: 'theory'; wordCount: number }) => void }) => (
    <div data-testid="vocab-path-view">
      <button onClick={() => onSelectNode({ id: 'u1-n1', title: 'Lesson 1', unitIndex: 1, nodeIndex: 0, type: 'theory', wordCount: 1 })}>
        Mở bài từ vựng
      </button>
    </div>
  ),
  VOCAB_UNITS: [
    {
      id: 'unit-1',
      unitIndex: 1,
      title: 'Unit 1: Test Unit',
      nodes: [
        { id: 'u1-n1', title: 'Lesson 1', unitIndex: 1, nodeIndex: 0, status: 'unlocked' }
      ]
    }
  ]
}));

beforeEach(() => {
  localStorage.clear();
  clearSwrCache();
  auth.user = { id: 1, role: 'student', is_vip: false };
  vi.mocked(api.getVocabulary).mockResolvedValue({
    words: [
      { id: 1, word: 'contract', meaning: 'hợp đồng', ipa: '/kɒntrækt/', part_of_speech: 'noun', example: 'Sign the contract' }
    ],
    total: 1
  });
  vi.mocked(api.getFlashcards).mockResolvedValue({
    deck: [
      { id: 101, word: 'negotiate', meaning: 'đàm phán', ipa: '/nɪˈɡoʊʃieɪt/', part_of_speech: 'verb', example: 'Negotiate terms' }
    ],
    total: 1
  });
  vi.mocked(api.getVocabularyReviewDue).mockResolvedValue({
    cards: [
      { id: 201, word: 'abide by', meaning: 'tuân theo', ipa: '/əˈbaɪd baɪ/', part_of_speech: 'verb', example: 'Abide by the rules' }
    ]
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

const mount = () =>
  render(
    <SettingsProvider>
      <VocabularyPage onNavigate={vi.fn()} />
    </SettingsProvider>
  );

it('shows saved XP, finite hearts and completed units in the roadmap header', async () => {
  localStorage.setItem('toeic_vocab_user_progress_1', JSON.stringify({
    userId: '1', hearts: 7, totalXp: 125, skippedTopics: [],
    nodes: { 'u1-n1': { status: 'completed' } },
  }));
  mount();
  expect(await screen.findByText('125 XP')).toBeTruthy();
  expect(screen.getByLabelText('7 tim').textContent).toBe('7');
  expect(screen.getByText('1/1 Unit')).toBeTruthy();
});

it.each([
  { role: 'vip', is_vip: false },
  { role: 'student', is_vip: true },
])('shows unlimited hearts for $role with is_vip=$is_vip', async (membership) => {
  auth.user = { id: 1, ...membership };
  mount();
  expect((await screen.findByLabelText('Tim vô hạn')).textContent).toBe('∞');
  expect(screen.getByText('0/1 Unit')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Mở bài từ vựng' }));
  expect((await screen.findAllByText('∞')).length).toBe(2);
});

it('starts daily vocabulary SRS from the roadmap card', async () => {
  mount();
  expect(await screen.findByText('Ôn tập ngắt quãng (SRS) hằng ngày')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu ôn' }));
  expect(await screen.findByText('abide by')).toBeTruthy();
  expect(screen.queryByTestId('vocab-path-view')).toBeNull();
});

it('shows a retry when daily SRS cannot load', async () => {
  vi.mocked(api.getVocabularyReviewDue).mockRejectedValue(new Error('offline'));
  mount();
  fireEvent.click(await screen.findByRole('button', { name: 'Bắt đầu ôn' }));
  expect(await screen.findByRole('alert')).toBeTruthy();
  vi.mocked(api.getVocabularyReviewDue).mockResolvedValue({ cards: [{ id: 201, word: 'abide by', meaning: 'tuân theo' }] });
  fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
  expect(await screen.findByText('abide by')).toBeTruthy();
});

it('renders roadmap by default and switches to Saved Vocabulary view when clicked', async () => {
  mount();
  expect(await screen.findByTestId('vocab-path-view')).toBeTruthy();

  // Click "Từ vựng đã lưu"
  const savedButton = screen.getByRole('button', { name: /Từ vựng đã lưu/i });
  fireEvent.click(savedButton);

  // Path view should disappear, saved words container should appear
  await waitFor(() => {
    expect(screen.queryByTestId('vocab-path-view')).toBeNull();
  });
  expect(await screen.findByText('negotiate')).toBeTruthy();
  expect(screen.getByText('đàm phán')).toBeTruthy();

  // Click "Bản đồ Lộ trình" to switch back
  const roadmapButton = screen.getByRole('button', { name: /Bản đồ Lộ trình/i });
  fireEvent.click(roadmapButton);
  expect(await screen.findByTestId('vocab-path-view')).toBeTruthy();
});

it('switches to Spaced Repetition SRS review session when clicked', async () => {
  mount();
  expect(await screen.findByTestId('vocab-path-view')).toBeTruthy();

  // Click "Ôn tập SRS"
  const srsButton = screen.getByRole('button', { name: /Ôn tập SRS/i });
  fireEvent.click(srsButton);

  await waitFor(() => {
    expect(screen.queryByTestId('vocab-path-view')).toBeNull();
  });

  // Due card should be visible
  expect(await screen.findByText('abide by')).toBeTruthy();
  expect(screen.getByText('/əˈbaɪd baɪ/')).toBeTruthy();

  // Reveal card
  const revealBtn = screen.getByRole('button', { name: /Hiện nghĩa & Ví dụ/i });
  fireEvent.click(revealBtn);

  // Ratings should be visible
  expect(screen.getByRole('button', { name: /Nhớ tốt/i })).toBeTruthy();
  expect(screen.getByRole('button', { name: /Quên/i })).toBeTruthy();
});

it('displays zero-state message accurately when user has not saved any words or due cards', async () => {
  vi.mocked(api.getFlashcards).mockResolvedValue({ deck: [], total: 0 });
  vi.mocked(api.getVocabularyReviewDue).mockResolvedValue({ cards: [] });

  mount();
  expect(await screen.findByTestId('vocab-path-view')).toBeTruthy();

  // "Từ vựng đã lưu" should not show a false badge count
  const savedButton = screen.getByRole('button', { name: 'Từ vựng đã lưu' });
  fireEvent.click(savedButton);

  expect(await screen.findByText('Chưa có từ vựng nào trong danh sách đã lưu')).toBeTruthy();

  // "Ôn tập SRS" should show empty state when no cards due
  const srsButton = screen.getByRole('button', { name: 'Ôn tập SRS' });
  fireEvent.click(srsButton);

  expect(await screen.findByText('Tuyệt vời! Không có từ vựng nào cần ôn hôm nay')).toBeTruthy();
});


it('does not mutate saved words or advance SRS when API calls reject', async () => {
  vi.mocked(api.removeFromFlashcards).mockRejectedValueOnce(new Error('Lỗi máy chủ khi bỏ lưu'));
  vi.mocked(api.submitVocabularyReview!).mockRejectedValueOnce(new Error('Không thể lưu SRS'));

  mount();
  expect(await screen.findByTestId('vocab-path-view')).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: /Từ vựng đã lưu/i }));
  expect(await screen.findByText('negotiate')).toBeTruthy();

  const unsaveBtn = screen.getByTitle('Bỏ lưu từ này (Unsave)');
  fireEvent.click(unsaveBtn);
  expect(await screen.findByText('Lỗi máy chủ khi bỏ lưu')).toBeTruthy();
  expect(screen.getByText('negotiate')).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Ôn tập SRS' }));
  expect(await screen.findByText('abide by')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /Hiện nghĩa & Ví dụ/i }));
  fireEvent.click(screen.getByRole('button', { name: /Nhớ tốt/i }));

  expect(await screen.findByText('Không thể lưu SRS')).toBeTruthy();
  expect(screen.getByText('abide by')).toBeTruthy();
});
