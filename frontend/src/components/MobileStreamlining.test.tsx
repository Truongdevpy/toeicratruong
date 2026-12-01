// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { SettingsProvider } from '../context/SettingsContext';
import { TopBar } from './TopBar';
import { GeneralSettingsModal } from './GeneralSettingsModal';
import { VideoLessonsPage } from '../pages/VideoLessonsPage';
import { FlashcardsPage } from '../pages/FlashcardsPage';
import { DictationPracticePage } from '../pages/DictationPracticePage';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 1, full_name: 'Mobile Tester', is_vip: false, role: 'student' },
    profile: { streak_days: 3, coins: 20 },
    unreadNotifications: 0,
  }),
}));

vi.mock('../services/api', () => ({
  api: {
    getVideoLessons: vi.fn().mockResolvedValue({ videos: [] }),
    getDictationSets: vi.fn().mockResolvedValue({
      total: 1,
      sets: [
        {
          id: 'set1',
          title: 'Dictation Mobile Set',
          part: 1,
          difficulty: 'Easy',
          item_count: 2,
          line_count: 4,
          item_ids: ['q1', 'q2'],
        },
      ],
    }),
    getDictationHistory: vi.fn().mockResolvedValue({ status: 'success', history: {} }),
    getFlashcards: vi.fn().mockResolvedValue({
      deck: [
        {
          id: 1,
          word: 'agenda',
          meaning: 'chương trình nghị sự',
          ipa: '/əˈdʒen.də/',
          part_of_speech: 'noun',
          example: 'Check the agenda.',
          source_context: 'Kho từ vựng TOEIC',
          topic: 'office',
          topic_name: 'Văn phòng',
          srs_stage: 1,
          repetitions: 0,
          is_learned: false,
          is_due: false,
        },
      ],
      total: 1,
      learned_cards: 0,
      cards_due_today: 0,
      mastered_cards: 0,
      topics: [{ id: 'all', name: 'Tất cả chủ đề', count: 1 }],
    }),
    syncFlashcards: vi.fn().mockResolvedValue({}),
  },
}));

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('Mobile UI Streamlining Regressions', () => {
  it('consolidates TopBar settings into 1 button on mobile and exposes Feedback inside GeneralSettingsModal', () => {
    const onOpenSettings = vi.fn();
    const onOpenFeedback = vi.fn();
    render(
      <SettingsProvider>
        <TopBar
          onNavigate={vi.fn()}
          onOpenAuth={vi.fn()}
          onOpenSettings={onOpenSettings}
          onOpenFeedback={onOpenFeedback}
        />
        <GeneralSettingsModal
          isOpen={true}
          onClose={vi.fn()}
          onOpenFeedback={onOpenFeedback}
        />
      </SettingsProvider>
    );

    const brandLogoBtn = screen.getByTestId('topbar-brand-logo');
    expect(brandLogoBtn.className).toContain('lg:hidden');
    expect(screen.queryByText('TOEIC Ra Trường')).toBeNull();

    const desktopThemeBtn = screen.getByTestId('theme-toggle-btn');
    expect(desktopThemeBtn.className).toContain('inline-flex');

    const settingsBtn = screen.getByTestId('topbar-settings-btn');
    expect(settingsBtn.className).toContain('flex');
    fireEvent.click(settingsBtn);
    expect(onOpenSettings).toHaveBeenCalledTimes(1);

    const feedbackBtns = screen.getAllByRole('button', { name: /Góp ý & Báo lỗi/i });
    expect(feedbackBtns).toHaveLength(2);
    expect(feedbackBtns[0].className).toContain('hidden lg:flex');
    fireEvent.click(feedbackBtns[1]);
    expect(onOpenFeedback).toHaveBeenCalledTimes(1);
  });

  it('collapses filters behind 1 Bộ lọc button and keeps video cards concise on mobile in VideoLessonsPage', () => {
    render(
      <SettingsProvider>
        <VideoLessonsPage onNavigate={vi.fn()} onOpenAuth={vi.fn()} />
      </SettingsProvider>
    );

    const filterToggle = screen.getByTestId('videos-filter-toggle');
    expect(filterToggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(filterToggle);
    expect(filterToggle.getAttribute('aria-expanded')).toBe('true');

    const cards = screen.getAllByTestId('video-card');
    expect(cards.length).toBeGreaterThan(0);
    // Card summary wrapper hidden on mobile (< sm); bottom hashtag row removed per PROMPT 4/7
    expect(cards[0].innerHTML).toContain('hidden sm:block');
    expect(cards[0].textContent).not.toMatch(/#(?:Part|Listening|Reading)/i);
  });

  it('toggles Flashcards mobile Bộ lọc button', async () => {
    render(
      <SettingsProvider>
        <FlashcardsPage onNavigate={vi.fn()} />
      </SettingsProvider>
    );

    const filterToggle = await screen.findByTestId('flashcards-filter-toggle');
    expect(filterToggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(filterToggle);
    expect(filterToggle.getAttribute('aria-expanded')).toBe('true');
  });

  it('toggles Dictation mobile Bộ lọc button and keeps cards concise', async () => {
    render(
      <SettingsProvider>
        <DictationPracticePage onNavigate={vi.fn()} />
      </SettingsProvider>
    );

    await waitFor(() => expect(screen.getByText('Dictation Mobile Set')).toBeTruthy());
    const filterToggle = screen.getByTestId('dictation-filter-toggle');
    expect(filterToggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(filterToggle);
    expect(filterToggle.getAttribute('aria-expanded')).toBe('true');
  });
});
