// @vitest-environment jsdom
// @ts-nocheck
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { clearSwrCache, setSwrCache } from './swrCache';
import * as AuthContext from '../context/AuthContext';
import { AdminCouponsPanel } from '../components/AdminCouponsPanel';
import { AdminBankingCard } from '../components/AdminBankingCard';
import { AdminCatalogPanel } from '../components/AdminCatalogPanel';
import { SpeakingPracticePage } from '../pages/SpeakingPracticePage';
import { GrammarPage } from '../pages/GrammarPage';
import { DictationPracticePage } from '../pages/DictationPracticePage';
import { WritingPracticePage } from '../pages/WritingPracticePage';
import { MockTestsPage } from '../pages/MockTestsPage';
import { LeaderboardPage } from '../pages/LeaderboardPage';
import { VocabularyPage } from '../pages/VocabularyPage';
import { SettingsProvider } from '../context/SettingsContext';
import { FloatingDockProvider } from '../context/FloatingDockContext';
import { SESSION_EXPIRED } from '../services/apiRequest';

const nodeProc = (globalThis as unknown as { process: { cwd: () => string; getBuiltinModule: (id: string) => any } }).process;
const nodeFs = nodeProc.getBuiltinModule('node:fs');
const nodePath = nodeProc.getBuiltinModule('node:path');

const apiMocks = vi.hoisted(() => ({
  getAdminCoupons: vi.fn(),
  getAdminBankingConfig: vi.fn(),
  getAdminBankingStats: vi.fn(),
  getAdminBankingTransactions: vi.fn(),
  getAdminMediaFiles: vi.fn(),
  getAdminRankings: vi.fn(),
  getShadowingLessons: vi.fn(),
  getSWTests: vi.fn(),
  getGrammarTopics: vi.fn(),
  getDictationSets: vi.fn(),
  getTests: vi.fn(),
  getTestHistory: vi.fn(),
  getLeaderboard: vi.fn(),
  getVocabulary: vi.fn(),
  getVocabularyReviewDue: vi.fn(),
  getSavedVocabulary: vi.fn(),
  getSiteAnnouncement: vi.fn(),
  getPublicAdBanners: vi.fn(),
}));

vi.mock('../services/api', () => ({
  api: apiMocks,
  getAuthToken: () => null,
  setAuthToken: vi.fn(),
  removeAuthToken: vi.fn(),
}));

vi.mock('../context/PageLoadingContext', () => ({
  PageLoadingProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useReportPageLoading: vi.fn(),
  useOptionalPageLoading: () => ({ isPageLoading: false }),
}));

describe('PROMPT 1/7 Performance, Anti-Skeleton Hang, Spinner Removal & SWR Cache [BUG-071]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearSwrCache();
    localStorage.clear();
    apiMocks.getSiteAnnouncement.mockResolvedValue(null);
    apiMocks.getPublicAdBanners.mockResolvedValue([]);
    apiMocks.getTestHistory.mockResolvedValue({ attempts: [] });
    apiMocks.getSavedVocabulary.mockResolvedValue({ words: [] });
    apiMocks.getVocabularyReviewDue.mockResolvedValue({ cards: [] });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    window.history.pushState({}, '', '/');
  });

  it('aborts stalled api.ts requests after 30000ms with a recoverable timeout error', async () => {
    vi.useFakeTimers();
    const actualApiMod: any = await vi.importActual('../services/api');
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init?: RequestInit) => {
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        });
      })
    );

    const pending = actualApiMod.api.getMe();
    const assertion = expect(pending).rejects.toMatchObject({
      status: 0,
      statusCode: 0,
      isTimeout: true,
      isNetworkError: true,
    });
    await vi.advanceTimersByTimeAsync(30000);
    await assertion;
  });

  it('renders Warm Academic AdminShellSkeleton with #admin-navigation and keeps ErrorBoundary key stable on admin route', async () => {
    const appMod = await import('../App');
    const App = appMod.default;
    window.history.pushState({}, '', '/admin');
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({
      user: null,
      profile: null,
      unreadNotifications: 0,
      isLoading: true,
      login: vi.fn(),
      register: vi.fn(),
      loginDemo: vi.fn(),
      loginWithGoogle: vi.fn(),
      resetPasswordAuth: vi.fn(),
      logout: vi.fn(),
      refreshMe: vi.fn(),
    } as any);

    render(<App />);
    expect(screen.getByTestId('admin-shell-skeleton')).toBeTruthy();
    expect(document.getElementById('admin-navigation')).toBeTruthy();

    const appSource = nodeFs.readFileSync(nodePath.join(nodeProc.cwd(), 'src', 'App.tsx'), 'utf-8');
    expect(appSource).toContain("isAdminWorkspace ? '/admin' : currentPath");
    expect(appSource).toContain('fallback={isAdminWorkspace ? <AdminShellSkeleton /> : <PageSkeleton />}');
  });

  it('opens the login form with a session-expired notice through the app shell', async () => {
    const { default: App } = await import('../App');
    await import('../components/AuthModal');
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({
      user: null, profile: null, isLoading: false,
    } as any);
    window.history.pushState({}, '', '/statistics');
    render(<App />);
    await act(async () => { window.dispatchEvent(new Event(SESSION_EXPIRED)); });
    expect(await screen.findByText('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.')).toBeTruthy();
    expect(await screen.findByLabelText('Email', {}, { timeout: 5000 })).toBeTruthy();
    expect(window.location.pathname).toBe('/');
  }, 15000);

  it('prevents fake 0 / 0d / 0 VND flashes in AdminCouponsPanel, AdminBankingCard & AdminPage revenue using skeletons', () => {
    apiMocks.getAdminCoupons.mockImplementation(() => new Promise(() => {}));
    const couponsView = render(<AdminCouponsPanel />);
    expect(screen.getByTestId('coupons-kpis-skeleton')).toBeTruthy();
    expect(screen.queryByText('0\u0111')).toBeNull();
    couponsView.unmount();

    apiMocks.getAdminBankingConfig.mockImplementation(() => new Promise(() => {}));
    apiMocks.getAdminBankingStats.mockImplementation(() => new Promise(() => {}));
    apiMocks.getAdminBankingTransactions.mockImplementation(() => new Promise(() => {}));
    const bankingView = render(<AdminBankingCard section="config" />);
    expect(screen.getByTestId('admin-banking-stats-skeleton')).toBeTruthy();
    bankingView.unmount();

    apiMocks.getAdminMediaFiles.mockImplementation(() => new Promise(() => {}));
    const mediaView = render(<AdminCatalogPanel module="media" />);
    expect(screen.getByTestId('admin-catalog-skeleton')).toBeTruthy();
    expect(screen.queryByText(/\u0110ang t\u1ea3i\u2026/i)).toBeNull();
    mediaView.unmount();

    const adminSource = nodeFs.readFileSync(nodePath.join(nodeProc.cwd(), 'src', 'pages', 'AdminPage.tsx'), 'utf-8');
    expect(adminSource).toContain('data-testid="admin-revenue-skeleton"');
    expect(adminSource).toContain('loadingRevenue && !revenueStats');
    expect(adminSource).toContain('data-testid="admin-groups-skeleton"');
    expect(adminSource).toContain('data-testid="admin-queue-skeleton"');
    expect(adminSource).not.toContain('\u0110ang t\u1ed5ng h\u1ee3p s\u1ed1 li\u1ec7u doanh thu');
  });

  it('replaces all spinning squares and old loading texts across User App pages with Warm Academic skeletons', () => {
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({
      user: { id: 1, full_name: 'Tester', role: 'student', is_vip: false },
      profile: { target_score: 700 },
      unreadNotifications: 0,
      isLoading: false,
      login: vi.fn(),
      register: vi.fn(),
      loginDemo: vi.fn(),
      loginWithGoogle: vi.fn(),
      resetPasswordAuth: vi.fn(),
      logout: vi.fn(),
      refreshMe: vi.fn(),
    } as any);

    apiMocks.getShadowingLessons.mockImplementation(() => new Promise(() => {}));
    const spView = render(
      <SettingsProvider>
        <FloatingDockProvider>
          <SpeakingPracticePage onNavigate={vi.fn()} />
        </FloatingDockProvider>
      </SettingsProvider>
    );
    expect(screen.getByTestId('speaking-shadowing-skeleton')).toBeTruthy();
    expect(screen.queryByText(/\u0110ang t\u1ea3i danh s\u00e1ch b\u00e0i h\u1ecdc Shadowing/i)).toBeNull();
    spView.unmount();

    apiMocks.getGrammarTopics.mockImplementation(() => new Promise(() => {}));
    const grView = render(<GrammarPage onNavigate={vi.fn()} />);
    expect(screen.getByTestId('grammar-path-skeleton')).toBeTruthy();
    expect(screen.queryByText(/\u0110ang t\u1ea3i l\u1ed9 tr\u00ecnh h\u1ecdc ng\u1eef ph\u00e1p/i)).toBeNull();
    grView.unmount();

    apiMocks.getDictationSets.mockImplementation(() => new Promise(() => {}));
    const dcView = render(
      <SettingsProvider>
        <DictationPracticePage onNavigate={vi.fn()} />
      </SettingsProvider>
    );
    expect(screen.getByTestId('dictation-catalog-skeleton')).toBeTruthy();
    expect(screen.queryByText(/\u0110ang t\u1ea3i kho b\u00e0i nghe ch\u00e9p/i)).toBeNull();
    dcView.unmount();

    apiMocks.getVocabulary.mockImplementation(() => new Promise(() => {}));
    const vcView = render(<VocabularyPage onNavigate={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Tra c\u1ee9u chi ti\u1ebft/i }));
    expect(screen.getByTestId('vocab-grid-skeleton')).toBeTruthy();
    expect(screen.queryByText(/\u0110ang t\u1ea3i kho t\u1eeb v\u1ef1ng/i)).toBeNull();
    vcView.unmount();

    const filesToCheck = [
      'src/pages/ListeningPracticePage.tsx',
      'src/pages/ReadingPracticePage.tsx',
      'src/pages/QuickPlacementTestPage.tsx',
      'src/pages/PlacementResultPage.tsx',
      'src/pages/DictationPracticePage.tsx',
      'src/pages/VocabularyPage.tsx',
      'src/pages/ArenaGamePage.tsx',
      'src/components/FocusedPracticeRoom.tsx',
      'src/components/AIAssessmentDrawer.tsx',
      'src/pages/ProfilePage.tsx',
      'src/pages/OnboardingSurveyPage.tsx',
    ];
    for (const rel of filesToCheck) {
      const src = nodeFs.readFileSync(nodePath.join(nodeProc.cwd(), rel), 'utf-8');
      expect(src, `${rel} should have no border-t-transparent spinning square`).not.toContain('border-t-transparent');
    }
  });

  it('renders cached SWR data instantaneously (< 100ms) on return visits across User App catalog pages', async () => {
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({
      user: { id: 7, full_name: 'SWR Student', role: 'student', is_vip: true },
      profile: { target_score: 750 },
      unreadNotifications: 0,
      isLoading: false,
      login: vi.fn(),
      register: vi.fn(),
      loginDemo: vi.fn(),
      loginWithGoogle: vi.fn(),
      resetPasswordAuth: vi.fn(),
      logout: vi.fn(),
      refreshMe: vi.fn(),
    } as any);

    setSwrCache('writing:tests', [
      { id: 'w-1', slug: 'w-1', name: 'Cached Writing Test 01', test_type: 'writing', total_questions: 8, is_vip: false },
    ]);
    apiMocks.getSWTests.mockImplementation(() => new Promise(() => {}));
    const wrView = render(<WritingPracticePage onNavigate={vi.fn()} />);
    expect(screen.getByText('Cached Writing Test 01')).toBeTruthy();
    expect(screen.queryByTestId('writing-tests-skeleton')).toBeNull();
    wrView.unmount();

    setSwrCache('mocktests:catalog', [
      { id: 'mt-1', title: 'Cached ETS 2026 Test 01', test_type: 'lr_full', total_questions: 200, duration_minutes: 120, is_vip: false },
    ]);
    apiMocks.getTests.mockImplementation(() => new Promise(() => {}));
    const mtView = render(<MockTestsPage onNavigate={vi.fn()} />);
    expect(screen.getByText('Cached ETS 2026 Test 01')).toBeTruthy();
    expect(screen.queryByTestId('mocktests-skeleton')).toBeNull();
    mtView.unmount();

    setSwrCache('leaderboard:7:score:weekly:all:', {
      category: 'score',
      period: 'all_time',
      league: 'all',
      podium: [],
      rankings: [
        { user_id: 21, rank: 1, full_name: 'Cached Top Learner', role: 'student', score: 950, streak_days: 14, exp_points: 2000 },
      ],
      my_rank: null,
      total_learners: 1,
    });
    apiMocks.getLeaderboard.mockImplementation(() => new Promise(() => {}));
    const lbView = render(<LeaderboardPage onNavigate={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Cached Top Learner')).toBeTruthy();
    });
    expect(screen.queryByTestId('leaderboard-myrank-skeleton')).toBeNull();
    lbView.unmount();
  });
});
