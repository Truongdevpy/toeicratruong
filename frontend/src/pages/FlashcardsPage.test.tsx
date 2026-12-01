// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { FlashcardsPage } from './FlashcardsPage';
import { SettingsProvider } from '../context/SettingsContext';
import { api } from '../services/api';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 1, role: 'student', is_vip: false } })
}));

vi.mock('../services/api', () => ({
  api: {
    getFlashcards: vi.fn(),
    syncFlashcards: vi.fn(),
    reviewFlashcard: vi.fn(),
    addToFlashcards: vi.fn(),
    removeFromFlashcards: vi.fn(),
  }
}));

beforeEach(() => {
  localStorage.clear();
  vi.mocked(api.getFlashcards).mockResolvedValue({
    deck: [
      {
        id: 100001,
        word: 'liaison',
        meaning: 'sự liên lạc, sự phối hợp',
        ipa: '/liˈeɪ.zɒn/',
        part_of_speech: 'noun',
        example: 'She acts as a liaison between departments.',
        source_context: 'Kho từ vựng TOEIC',
        topic: 'office',
        topic_name: 'Văn phòng & Công sở',
        srs_stage: 1,
        repetitions: 0,
        is_learned: false,
        is_due: false,
      }
    ],
    total: 1,
    learned_cards: 0,
    cards_due_today: 0,
    mastered_cards: 0,
    topics: [{ id: 'all', name: 'Tất cả chủ đề', count: 1 }]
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
      <FlashcardsPage onNavigate={vi.fn()} />
    </SettingsProvider>
  );

it('renders core vocabulary cards with "Kho từ vựng TOEIC" badge instead of false "Giỏ từ đã lưu"', async () => {
  mount();

  expect(await screen.findByText(/liaison/i)).toBeTruthy();
  // Must have "Kho từ vựng TOEIC" tag
  expect(screen.getByText('Kho từ vựng TOEIC')).toBeTruthy();
  // Must NOT label a core bank word as "Giỏ từ TOEIC đã lưu"
  expect(screen.queryByText('Giỏ từ TOEIC đã lưu')).toBeNull();
});

it('shows empty state when viewing saved filter and no words are saved', async () => {
  vi.mocked(api.getFlashcards).mockResolvedValue({
    deck: [],
    total: 0,
    learned_cards: 0,
    cards_due_today: 0,
    mastered_cards: 0,
    topics: [{ id: 'all', name: 'Tất cả chủ đề', count: 0 }]
  });

  window.history.pushState({}, '', '/practice/flashcards?part=saved');

  mount();

  expect(await screen.findByText('Không có thẻ từ vựng nào trong mục này.')).toBeTruthy();

  window.history.pushState({}, '', '/practice/flashcards');
});

it('triggers onNavigate when clicking exit buttons', async () => {
  const onNavigateMock = vi.fn();
  render(
    <SettingsProvider>
      <FlashcardsPage onNavigate={onNavigateMock} />
    </SettingsProvider>
  );

  const exitButtons = await screen.findAllByRole('button', { name: /Thoát/i });
  expect(exitButtons).toHaveLength(1);
  exitButtons[0].click();
  expect(onNavigateMock).toHaveBeenCalledWith('/practice');
});
