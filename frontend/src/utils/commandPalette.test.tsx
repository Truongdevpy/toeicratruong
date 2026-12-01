// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SettingsProvider } from '../context/SettingsContext';
import { CommandPalette } from '../components/CommandPalette';
import { TopBar } from '../components/TopBar';
import App from '../App';
import * as AuthContext from '../context/AuthContext';
import { api } from '../services/api';

vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/api')>();
  return {
    ...actual,
    api: {
      ...actual.api,
      getTests: vi.fn().mockResolvedValue({ tests: [] }),
      getVideoLessons: vi.fn().mockResolvedValue({ videos: [] }),
      getPublicBankInfo: vi.fn().mockResolvedValue({}),
      getActiveBanner: vi.fn().mockResolvedValue(null),
      getNotifications: vi.fn().mockResolvedValue({ notifications: [], unread_count: 0 }),
      getLeaderboard: vi.fn().mockResolvedValue({
        podium: [],
        rankings: [],
        my_rank: null,
        total_participants: 0,
        period_label: 'Tuần thi đua',
        reset_countdown: '2 ngày',
        category: 'score',
        period: 'weekly',
        league: 'all',
        summary: { total_learners: 0, avg_score: 0, total_questions: 0 },
        leagues: [],
        cheered_today: [],
      }),
      getLeaderboardRules: vi.fn().mockResolvedValue(null),
      syncLeaderboardExp: vi.fn().mockResolvedValue({}),
      getActivePopupAnnouncement: vi.fn().mockResolvedValue(null),
    },
  };
});

describe('Command Palette (Ctrl+K / Cmd+K) ([BUG-060])', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    document.documentElement.classList.remove('dark');
    Element.prototype.scrollIntoView = vi.fn();
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({
      user: { id: 10, full_name: 'Học Viên', role: 'student', is_vip: false },
      profile: { streak_days: 4, coins: 50 },
      unreadNotifications: 0,
      isLoading: false,
      logout: vi.fn(),
      refreshMe: vi.fn(),
    } as any);
  });

  afterEach(() => {
    cleanup();
    document.documentElement.classList.remove('dark');
  });

  it('TopBar shows shortcut search trigger button and opens CommandPalette on click', () => {
    const onOpenCmd = vi.fn();
    render(
      <SettingsProvider>
        <TopBar onNavigate={vi.fn()} onOpenAuth={vi.fn()} onOpenCommandPalette={onOpenCmd} />
      </SettingsProvider>
    );

    const btn = screen.getByTestId('topbar-command-palette-btn');
    expect(btn).toBeTruthy();
    expect(btn.className).toContain('rounded-lg');
    expect(btn.textContent).toMatch(/Ctrl K|⌘K/);
    fireEvent.click(btn);
    expect(onOpenCmd).toHaveBeenCalledTimes(1);
  });

  it('supports keyboard navigation (ArrowDown, ArrowUp, Enter, Escape) and backdrop classes', () => {
    const onClose = vi.fn();
    const onNavigate = vi.fn();

    render(
      <SettingsProvider>
        <CommandPalette isOpen={true} onClose={onClose} onNavigate={onNavigate} onOpenAITutor={vi.fn()} />
      </SettingsProvider>
    );

    const modal = screen.getByTestId('command-palette-modal');
    expect(modal.className).toContain('max-w-xl');
    expect(modal.className).toContain('backdrop-blur-md');
    expect(modal.className).toContain('rounded-xl');

    const input = screen.getByTestId('command-palette-input');
    // Move down from index 0 (B?ng ?i?u khi?n) -> index 1 (L? tr?nh TOEIC) -> index 2 (Luy?n nghe) -> back up to index 1
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'ArrowUp' });

    const learningPathBtn = screen.getByTestId('command-item-nav-learning-path');
    expect(learningPathBtn.getAttribute('aria-selected')).toBe('true');

    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onClose).toHaveBeenCalled();
    expect(onNavigate).toHaveBeenCalledWith('/learning-path');

    vi.clearAllMocks();
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('searches ETS, Crack, and Part 5 across tests, videos, and Part shortcuts', async () => {
    vi.mocked(api.getTests).mockResolvedValueOnce({
      tests: [
        { id: 'ets_2024_test_01', name: 'ETS 2024 Test 01', collection_name: 'ETS 2024' },
        { id: 'crack_toeic_02', name: 'Crack TOEIC Vol 2', collection_name: 'Crack TOEIC' },
      ],
    });
    vi.mocked(api.getVideoLessons).mockResolvedValueOnce({
      videos: [
        { id: 'vid_ets_p5', title: 'Giải chi tiết ETS Part 5 #toeic', part: 'Part 5', instructor: 'Ms Hoa', duration: '18:20' },
      ],
    });

    const onNavigate = vi.fn();
    const onClose = vi.fn();

    render(
      <SettingsProvider>
        <CommandPalette isOpen={true} onClose={onClose} onNavigate={onNavigate} />
      </SettingsProvider>
    );

    const input = screen.getByTestId('command-palette-input');
    fireEvent.change(input, { target: { value: 'ETS' } });

    await waitFor(() => expect(api.getTests).toHaveBeenCalledWith({ search: 'ETS', limit: 6 }));
    await waitFor(() => expect(api.getVideoLessons).toHaveBeenCalledWith({ search: 'ETS' }));

    const testItem = await screen.findByTestId('command-item-test-ets_2024_test_01');
    expect(testItem.textContent).toContain('ETS 2024 Test 01');
    fireEvent.click(testItem);
    expect(onNavigate).toHaveBeenCalledWith('/mock-tests?test=ets_2024_test_01');

    // Search Part 5 shortcut without waiting for API
    fireEvent.change(input, { target: { value: 'Part 5' } });
    const part5Item = await screen.findByTestId('command-item-part-5');
    fireEvent.click(part5Item);
    expect(onNavigate).toHaveBeenCalledWith('/practice/reading?part=5');
  });

  it('finds the listening shortcut by its English keyword and displays its Vietnamese label', async () => {
    const onNavigate = vi.fn();
    render(
      <SettingsProvider>
        <CommandPalette isOpen onClose={vi.fn()} onNavigate={onNavigate} />
      </SettingsProvider>
    );
    const input = screen.getByTestId('command-palette-input');
    fireEvent.change(input, { target: { value: 'dictation' } });
    const item = await screen.findByTestId('command-item-nav-dictation');
    expect(item.textContent).toContain('Nghe chép chính tả từng câu');
    expect(item.textContent).not.toContain('(Dictation)');
    fireEvent.click(item);
    expect(onNavigate).toHaveBeenCalledWith('/practice/dictation');
  });

  it('executes instant system actions and restricts Admin action to role === admin', () => {
    const onNavigate = vi.fn();
    const onClose = vi.fn();
    const onOpenAITutor = vi.fn();

    const { rerender } = render(
      <SettingsProvider>
        <CommandPalette
          isOpen={true}
          onClose={onClose}
          onNavigate={onNavigate}
          onOpenAITutor={onOpenAITutor}
        />
      </SettingsProvider>
    );

    // Student should NOT see Admin Portal action
    expect(screen.queryByTestId('command-item-sys-open-admin')).toBeNull();

    // 1. Toggle Light / Dark mode
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    fireEvent.click(screen.getByTestId('command-item-sys-toggle-theme'));
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    // 2. Toggle Focus BGM
    fireEvent.click(screen.getByTestId('command-item-sys-toggle-bgm'));
    const savedAfterBgm = JSON.parse(localStorage.getItem('toeic_global_app_settings_v1') || '{}');
    expect(savedAfterBgm.bgmEnabled).toBe(true);

    // 3. Toggle SFX
    fireEvent.click(screen.getByTestId('command-item-sys-toggle-sfx'));
    const savedAfterSfx = JSON.parse(localStorage.getItem('toeic_global_app_settings_v1') || '{}');
    expect(savedAfterSfx.sfx).toBe(false);

    // 4. Open AI Tutor
    fireEvent.click(screen.getByTestId('command-item-sys-open-ai-tutor'));
    expect(onOpenAITutor).toHaveBeenCalledTimes(1);

    // 5. Switch user to admin -> Admin action appears and navigates to /admin
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({
      user: { id: 1, full_name: 'Admin', role: 'admin', is_vip: true },
      profile: { streak_days: 10 },
      unreadNotifications: 0,
      isLoading: false,
      logout: vi.fn(),
      refreshMe: vi.fn(),
    } as any);

    rerender(
      <SettingsProvider>
        <CommandPalette
          isOpen={true}
          onClose={onClose}
          onNavigate={onNavigate}
          onOpenAITutor={onOpenAITutor}
        />
      </SettingsProvider>
    );

    const adminItem = screen.getByTestId('command-item-sys-open-admin');
    expect(adminItem).toBeTruthy();
    fireEvent.click(adminItem);
    expect(onNavigate).toHaveBeenCalledWith('/admin');
  });

  it('includes all 11 required navigation pages and supports accent-insensitive Vietnamese search', () => {
    render(
      <SettingsProvider>
        <CommandPalette isOpen={true} onClose={vi.fn()} onNavigate={vi.fn()} />
      </SettingsProvider>
    );

    const expectedNavIds = [
      'command-item-nav-dashboard',
      'command-item-nav-learning-path',
      'command-item-nav-listening',
      'command-item-nav-reading',
      'command-item-nav-dictation',
      'command-item-nav-flashcards',
      'command-item-nav-speaking',
      'command-item-nav-writing',
      'command-item-nav-mock-tests',
      'command-item-nav-leaderboard',
      'command-item-nav-community',
    ];
    for (const id of expectedNavIds) {
      expect(screen.getByTestId(id)).toBeTruthy();
    }

    const input = screen.getByTestId('command-palette-input');
    fireEvent.change(input, { target: { value: 'bang xep hang' } });
    expect(screen.getByTestId('command-item-nav-leaderboard')).toBeTruthy();
  });

  it('toggles CommandPalette globally via Ctrl+K and Cmd+K inside App', async () => {
    window.history.pushState({}, '', '/leaderboard');
    window.scrollTo = vi.fn();
    render(<App />);

    expect(screen.queryByTestId('command-palette-modal')).toBeNull();

    // Ctrl+K opens
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    expect(await screen.findByTestId('command-palette-modal')).toBeTruthy();

    // Ctrl+K again closes
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    await waitFor(() => expect(screen.queryByTestId('command-palette-modal')).toBeNull());

    // Cmd+K (metaKey) opens
    fireEvent.keyDown(window, { key: 'k', metaKey: true });
    expect(await screen.findByTestId('command-palette-modal')).toBeTruthy();
  });
});
