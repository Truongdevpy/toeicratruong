// @vitest-environment jsdom
// @ts-nocheck
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  authState: {
    user: { id: 2, full_name: 'H\u1ecdc vi\u00ean Minh', email: 'minh@toeic.vn', role: 'student', is_vip: false } as any,
    isAuthenticated: true,
    isInitializing: false,
    isLoading: false,
    refreshMe: vi.fn(),
    logout: vi.fn(),
  },
  api: {
    getQuickPlacementQuestions: vi.fn(),
    getPracticeByPart: vi.fn(),
    getPracticeMetadata: vi.fn(),
    getSpeakingTopics: vi.fn(),
    getSpeakingPrompts: vi.fn(),
    getLeaderboard: vi.fn(),
    getCommunityFeed: vi.fn(),
    getCommunityGroups: vi.fn(),
    getCommunityStats: vi.fn(),
    getStudyGroups: vi.fn(),
    getNotifications: vi.fn(),
    getAdminControl: vi.fn(),
  },
  chatService: {
    getUnreadCount: vi.fn(),
    onNewMessage: vi.fn(() => () => {}),
  },
}));

vi.mock('../services/api', () => ({
  api: mocks.api,
}));

vi.mock('../services/chatService', () => ({
  chatService: mocks.chatService,
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => mocks.authState,
  AuthProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock('../context/PageLoadingContext', () => ({
  useReportPageLoading: vi.fn(),
}));

import { useSettings, SettingsProvider } from '../context/SettingsContext';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { FloatingChatButton } from '../components/FloatingChatButton';
import { LevelTheoryModal } from '../components/LevelTheoryModal';
import { QuickPlacementTestPage } from '../pages/QuickPlacementTestPage';
import { Sidebar } from '../components/Sidebar';
import { StudyHeatmap } from '../components/charts/StudyHeatmap';
import { SpeakingPracticePage } from '../pages/SpeakingPracticePage';
import { ListeningPracticePage } from '../pages/ListeningPracticePage';
import { CommunityPage } from '../pages/CommunityPage';
import { AdminControlPanel } from '../components/AdminControlPanel';
import { clearSwrCache } from './swrCache';

const SettingsConsumerProbe: React.FC = () => {
  const s = useSettings();
  return <div data-testid="settings-probe">{s.settings.language}-{String(s.settings.sfx)}</div>;
};

const Bomb: React.FC = () => {
  throw new Error('Test crash');
};

describe('Operational Crashes, Popover/Focus Mode, Loading/SWR & 5 Data Fixes [BUG-062]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearSwrCache();
    localStorage.clear();
    sessionStorage.clear();
    Element.prototype.scrollIntoView = vi.fn();
    mocks.authState.user = { id: 2, full_name: 'H\u1ecdc vi\u00ean Minh', email: 'minh@toeic.vn', role: 'student', is_vip: false };
    mocks.authState.isAuthenticated = true;
    mocks.authState.isInitializing = false;
    mocks.authState.isLoading = false;
    mocks.chatService.getUnreadCount.mockResolvedValue({ unread_count: 0 });
    mocks.chatService.onNewMessage.mockImplementation(() => () => {});
    mocks.api.getQuickPlacementQuestions.mockResolvedValue({
      questions: [{ id: 'qp-1', part: 5, question_text: 'Sample?', options: ['A', 'B', 'C', 'D'] }],
    });
    mocks.api.getPracticeByPart.mockResolvedValue({
      questions: [],
      total: 0,
      by_level: { 'Level 1': 10, 'Level 2': 10, 'Level 3': 10, 'Level 4': 10, 'Level 5': 10, 'Level 6': 10, 'Level 7': 10, 'Level 8': 10 },
      by_photo_type: {},
      by_question_type: {},
      by_topic: {},
    });
    mocks.api.getPracticeMetadata.mockResolvedValue({
      by_level: { 'Level 1': 10, 'Level 2': 10, 'Level 3': 10, 'Level 4': 10, 'Level 5': 10, 'Level 6': 10, 'Level 7': 10, 'Level 8': 10 },
    });
    mocks.api.getSpeakingTopics.mockResolvedValue({ topics: [] });
    mocks.api.getSpeakingPrompts.mockResolvedValue({ prompts: [], total: 45 });
  });

  afterEach(() => {
    cleanup();
  });

  it('useSettings never throws outside SettingsProvider and ErrorBoundary renders #1E3A8A rounded-lg retry button', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const process = await import('node:process');
    render(<SettingsConsumerProbe />);
    expect(screen.getByTestId('settings-probe').textContent).toBe('vi-true');

    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <ErrorBoundary>
        <Bomb />
      </ErrorBoundary>
    );
    const retryBtn = screen.getByRole('button', { name: /Th\u1eed t\u1ea3i l\u1ea1i/i });
    expect(retryBtn.className).toContain('bg-[#1E3A8A]');
    expect(retryBtn.className).toContain('rounded-lg');
    errSpy.mockRestore();

    const mainSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/main.tsx'), 'utf8');
    expect(mainSrc).toContain('<SettingsProvider>');
    const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    expect(appSrc).toContain('EnsureSettingsProvider');
  });

  it('FloatingChatButton auto-closes popover on route change, Escape, outside click, and modal open; LevelTheoryModal portals with z-[70]', async () => {
    const { rerender } = render(
      <div>
        <div data-testid="outside-area">outside</div>
        <FloatingChatButton
          isOpen={false}
          onToggle={vi.fn()}
          currentPath="/dashboard"
          showAITutor
          onOpenAITutor={vi.fn()}
          onOpenFeedback={vi.fn()}
        />
      </div>
    );

    const toggleBtn = screen.getByRole('button', { name: /H\u1ed7 tr\u1ee3/i });
    fireEvent.click(toggleBtn);
    expect(screen.getByText('Gia s\u01b0 AI')).toBeTruthy();

    rerender(
      <div>
        <div data-testid="outside-area">outside</div>
        <FloatingChatButton
          isOpen={false}
          onToggle={vi.fn()}
          currentPath="/practice/listening"
          showAITutor
          onOpenAITutor={vi.fn()}
          onOpenFeedback={vi.fn()}
        />
      </div>
    );
    await waitFor(() => expect(screen.queryByText('Gia s\u01b0 AI')).toBeNull());

    fireEvent.click(toggleBtn);
    expect(screen.getByText('Gia s\u01b0 AI')).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByText('Gia s\u01b0 AI')).toBeNull());

    fireEvent.click(toggleBtn);
    expect(screen.getByText('Gia s\u01b0 AI')).toBeTruthy();
    fireEvent.mouseDown(screen.getByTestId('outside-area'));
    await waitFor(() => expect(screen.queryByText('Gia s\u01b0 AI')).toBeNull());

    fireEvent.click(toggleBtn);
    expect(screen.getByText('Gia s\u01b0 AI')).toBeTruthy();
    window.dispatchEvent(new CustomEvent('toeic:modal-open'));
    await waitFor(() => expect(screen.queryByText('Gia s\u01b0 AI')).toBeNull());

    render(<LevelTheoryModal isOpen title="Level 1" onClose={vi.fn()} />);
    const dialog = screen.getByRole('dialog');
    expect(dialog.parentElement).toBe(document.body);
    expect(dialog.className).toContain('z-[70]');
  });

  it('QuickPlacementTestPage enables focus mode and App.tsx hides floating support on placement/flashcards/games routes', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const process = await import('node:process');
    const onFocusModeChange = vi.fn();
    render(<QuickPlacementTestPage onNavigate={vi.fn()} onFocusModeChange={onFocusModeChange} />);
    await waitFor(() => expect(onFocusModeChange).toHaveBeenCalledWith(true));

    const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    expect(appSrc).toContain('/placement-test');
    expect(appSrc).toContain('/onboarding/placement');
    expect(appSrc).toContain('/practice/flashcards');
    expect(appSrc).toContain('/games');
    expect(appSrc).toContain('hideFloatingSupport');
  });

  it('Sidebar renders skeleton instead of guest login/register flash when toeic_token exists while auth initializes', () => {
    localStorage.setItem('toeic_token', 'fake-jwt-token');
    mocks.authState.user = null;
    mocks.authState.isAuthenticated = false;
    mocks.authState.isInitializing = true;

    render(
      <SettingsProvider>
        <Sidebar currentPath="/dashboard" onNavigate={vi.fn()} isCollapsed={false} onToggleCollapse={vi.fn()} onOpenAuth={vi.fn()} />
      </SettingsProvider>
    );
    expect(screen.getByTestId('sidebar-user-skeleton')).toBeTruthy();
    expect(screen.queryByText(/\u0110\u0103ng nh\u1eadp/i)).toBeNull();
    expect(screen.queryByText(/\u0110\u0103ng k\u00fd/i)).toBeNull();
  });

  it('AdminControlPanel uses SWR cache for instant tab switching without blocking', async () => {
    mocks.api.getAdminControl.mockResolvedValue({
      metrics: { completed_revenue: 55000000, active_accounts: 12, new_users_30d: 4, total_users: 20, test_attempts: 30 },
      time_series: { days_7: [{ date: '2026-11-27', label: '27/11', revenue: 1000000, orders: 2 }], days_30: [] },
      learning_breakdown: { questions: 100, vocab_words: 50, grammar_topics: 10, test_attempts: 30, question_attempts: 40, groups: 2, posts: 3 },
      unavailable: [],
    });
    const { unmount } = render(<AdminControlPanel module="dashboard" />);
    await waitFor(() => expect(mocks.api.getAdminControl).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/55\.000\.000|55,000,000/)).toBeTruthy();
    unmount();

    mocks.api.getAdminControl.mockReturnValue(new Promise(() => {}));
    render(<AdminControlPanel module="dashboard" />);
    expect(screen.getByText(/55\.000\.000|55,000,000/)).toBeTruthy();
    expect(screen.queryByText(/\u0110ang t\u1ea3i d\u1eef li\u1ec7u/i)).toBeNull();
  });

  it('SpeakingPracticePage keeps ETS Speaking (45) count constant before and after clicking', async () => {
    render(<SpeakingPracticePage onNavigate={vi.fn()} />);
    const etsTab = await screen.findByRole('button', { name: /ETS Speaking \(45\)/i });
    fireEvent.click(etsTab);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /ETS Speaking \(45\)/i })).toBeTruthy();
    });
    expect(screen.queryByText(/ETS Speaking \(285\)/i)).toBeNull();
  });

  it('ListeningPracticePage Part 1-4 shows 4-level TOEIC target heading and 4 milestones', async () => {
    render(<ListeningPracticePage onNavigate={vi.fn()} />);
    expect(await screen.findByText(/Luy\u1ec7n theo 4 c\u1ea5p \u0111\u1ed9 \(M\u1ee5c ti\u00eau TOEIC\)/i)).toBeTruthy();
    expect(screen.getAllByText(/< 300/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/300\u2013500/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/500\u2013700/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/700\u2013990/i).length).toBeGreaterThanOrEqual(1);
  });

  it('StudyHeatmap ensures today is colored and at least 1 active day when currentStreak >= 1', () => {
    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');
    const todayIso = `${yyyy}-${mm}-${dd}`;

    const { container } = render(
      <StudyHeatmap
        days={[{ date: todayIso, label: `${dd}/${mm}/${yyyy}`, minutes: 0, questions: 0, is_future: false }]}
        currentStreak={1}
        longestStreak={1}
        weeks={1}
      />
    );
    expect(screen.getByText(/1 ng\u00e0y c\u00f3 h\u1ecdc trong 12 tu\u1ea7n qua/i)).toBeTruthy();
    const todayCell = container.querySelector(`[data-testid="heatmap-cell-${todayIso}"]`);
    expect(todayCell?.getAttribute('data-level')).toBe('1');
  });

  it('CommunityPage Top Tich Cuc Tuan Nay excludes admin role and admin display name', async () => {
    mocks.api.getCommunityFeed.mockResolvedValue({ posts: [], total: 0 });
    mocks.api.getCommunityGroups.mockResolvedValue({ groups: [] });
    mocks.api.getCommunityStats.mockResolvedValue({ total_posts: 0, active_members: 2, study_groups: 0 });
    mocks.api.getStudyGroups.mockResolvedValue({ groups: [] });
    mocks.api.getLeaderboard.mockResolvedValue({
      rankings: [
        { user_id: 1, full_name: 'Qu\u1ea3n tr\u1ecb vi\u00ean H\u1ec7 th\u1ed1ng', role: 'admin', score: 990, streak_days: 30, exp_points: 9999 },
        { user_id: 2, full_name: 'H\u1ecdc vi\u00ean Minh', role: 'student', score: 650, streak_days: 5, exp_points: 1200 },
      ],
    });

    render(<CommunityPage onNavigate={vi.fn()} />);
    expect(await screen.findByText('Top T\u00edch C\u1ef1c Tu\u1ea7n N\u00e0y')).toBeTruthy();
    expect(await screen.findByText('H\u1ecdc vi\u00ean Minh')).toBeTruthy();
    expect(screen.queryByText('Qu\u1ea3n tr\u1ecb vi\u00ean H\u1ec7 th\u1ed1ng')).toBeNull();
  });
});
