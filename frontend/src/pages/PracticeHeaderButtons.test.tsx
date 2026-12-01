// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import { ListeningPracticePage } from './ListeningPracticePage';
import { ReadingPracticePage } from './ReadingPracticePage';
import { SettingsProvider } from '../context/SettingsContext';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 1, role: 'vip', name: 'Test User', is_vip: true },
    profile: { streak_days: 2, coins: 50 },
  }),
}));

vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal<any>();
  return {
    ...actual,
    api: {
      ...actual.api,
      getPracticeByPart: vi.fn().mockResolvedValue({
        questions: [],
        total: 0,
        by_level: { under_200: 10 },
      }),
      getDictationSets: vi.fn().mockResolvedValue({ total: 0, sets: [] }),
      submitPracticeResult: vi.fn().mockResolvedValue({ status: 'ok' }),
      evaluateAIPerformance: vi.fn().mockResolvedValue({}),
    },
  };
});

describe('Practice Catalog Header Buttons (No Duplicate AI Button, No Line Wrapping)', () => {
  beforeEach(() => {
    localStorage.clear();
    window.history.replaceState({}, '', '/practice/listening?part=2');
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('ListeningPracticePage renders only 1 AI assessment button and keeps action buttons whitespace-nowrap', async () => {
    render(
      <SettingsProvider>
        <ListeningPracticePage onNavigate={vi.fn()} />
      </SettingsProvider>
    );

    const aiButtons = await screen.findAllByRole('button', { name: /Đánh giá.*AI/i });
    expect(aiButtons).toHaveLength(1);
    expect(screen.queryByText('Đánh giá kết quả luyện tập bằng AI')).toBeNull();
    expect(aiButtons[0].className).toContain('whitespace-nowrap');
    expect(aiButtons[0].className).toContain('shrink-0');

    const bagBtn = screen.getByRole('button', { name: /Giỏ từ \(/i });
    expect(bagBtn.className).toContain('whitespace-nowrap');
    expect(bagBtn.className).toContain('shrink-0');
  });

  it('ReadingPracticePage renders 1 AI assessment button and keeps action buttons whitespace-nowrap', async () => {
    window.history.replaceState({}, '', '/practice/reading?part=5');
    render(
      <SettingsProvider>
        <ReadingPracticePage onNavigate={vi.fn()} />
      </SettingsProvider>
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Đánh giá.*AI/i })).toBeTruthy();
    });

    const aiButtons = screen.getAllByRole('button', { name: /Đánh giá.*AI/i });
    expect(aiButtons).toHaveLength(1);
    expect(aiButtons[0].className).toContain('whitespace-nowrap');
    expect(aiButtons[0].className).toContain('shrink-0');

    const bagBtn = screen.getByRole('button', { name: /Giỏ từ \(/i });
    expect(bagBtn.className).toContain('whitespace-nowrap');
    expect(bagBtn.className).toContain('shrink-0');
  });
});
