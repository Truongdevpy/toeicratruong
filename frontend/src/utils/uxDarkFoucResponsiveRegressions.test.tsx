// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import indexHtmlRaw from '../../index.html?raw';
import appRaw from '../App.tsx?raw';
import { cleanDisplayName } from './displayName';
import { SiteAnnouncement } from '../components/SiteAnnouncement';
import { TopBar } from '../components/TopBar';
import { FloatingChatButton } from '../components/FloatingChatButton';
import { SettingsProvider, useSettings } from '../context/SettingsContext';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { LeaderboardPage } from '../pages/LeaderboardPage';
import { DictationPracticePage } from '../pages/DictationPracticePage';
import { HomePage } from '../pages/HomePage';
import { AdminPage } from '../pages/AdminPage';
import { AdminCouponsPanel } from '../components/AdminCouponsPanel';
import { AdminAdsPanel } from '../components/AdminAdsPanel';

const apiMocks = vi.hoisted(() => ({
  getAuthToken: vi.fn(() => localStorage.getItem('toeic_token')),
  setAuthToken: vi.fn((t: string) => localStorage.setItem('toeic_token', t)),
  clearAuthToken: vi.fn(() => localStorage.removeItem('toeic_token')),
  getMe: vi.fn(),
  getNotifications: vi.fn(),
  getSiteAnnouncement: vi.fn(),
  getLeaderboard: vi.fn(),
  getDictationSets: vi.fn(),
  getDictationHistory: vi.fn(),
  getAdminMetrics: vi.fn(),
  getAIReviewQueue: vi.fn(),
  getAdminStudyGroups: vi.fn(),
  getAdminControl: vi.fn(),
  getAdminUsers: vi.fn(),
  getAdminCoupons: vi.fn(),
  getAdminAdBanners: vi.fn(),
}));

vi.mock('../services/api', () => ({
  api: apiMocks,
  getAuthToken: apiMocks.getAuthToken,
  setAuthToken: apiMocks.setAuthToken,
  clearAuthToken: apiMocks.clearAuthToken,
}));

vi.mock('../services/chatService', () => ({
  chatService: {
    getUnreadCount: vi.fn().mockResolvedValue(0),
    connect: vi.fn(),
    disconnect: vi.fn(),
    subscribe: vi.fn(() => () => {}),
    onMessage: vi.fn(() => () => {}),
    onNewMessage: vi.fn(() => () => {}),
    onTyping: vi.fn(() => () => {}),
    onStatus: vi.fn(() => () => {}),
    getFriends: vi.fn().mockResolvedValue([]),
    getRooms: vi.fn().mockResolvedValue([]),
    getMessages: vi.fn().mockResolvedValue([]),
  },
}));

vi.mock('../components/AdminBankingCard', () => ({
  AdminBankingCard: () => null,
}));

vi.mock('../components/AdBanner', () => ({
  AdBanner: () => null,
}));

describe('UX, Dark Mode FOUC & Responsive Regressions', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.clearAllMocks();
    apiMocks.getAuthToken.mockImplementation(() => localStorage.getItem('toeic_token'));
    apiMocks.getMe.mockResolvedValue({ user: null });
    apiMocks.getNotifications.mockResolvedValue({ notifications: [] });
    document.documentElement.classList.remove('dark');
    document.documentElement.style.backgroundColor = '';
    document.documentElement.style.colorScheme = '';
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('locks initial theme and dark canvas #0B1120 in index.html and syncs SettingsProvider dark canvas', () => {
    expect(indexHtmlRaw).toContain("localStorage.getItem('toeic_global_app_settings_v1')");
    expect(indexHtmlRaw).toContain('prefers-color-scheme: dark');
    expect(indexHtmlRaw).toContain('#0B1120');
    expect(indexHtmlRaw).toContain('#FAF9F6');
    expect(indexHtmlRaw).toContain('html.dark, html.dark body, html.dark #root');
    expect(appRaw).not.toContain('\u0110ang x\xe1c th\u1ef1c phi\xean \u0111\u0103ng nh\u1eadp');
    expect(appRaw).toContain('<PageSkeleton />');

    const ThemeProbe = () => {
      const { updateSettings } = useSettings();
      return (
        <button type="button" onClick={() => updateSettings({ theme: 'dark' })}>
          Enable Dark
        </button>
      );
    };
    render(
      <SettingsProvider>
        <ThemeProbe />
      </SettingsProvider>
    );
    fireEvent.click(screen.getByRole('button', { name: 'Enable Dark' }));
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.style.colorScheme).toBe('dark');
    expect(document.documentElement.style.backgroundColor).toBe('rgb(11, 17, 32)');
  });

  it('hydrates cached AuthContext user synchronously from sessionStorage without flashing Guest UI', async () => {
    localStorage.setItem('toeic_session_revision', 'cached-session');
    sessionStorage.setItem(
      'toeic_auth_user_cache_v1',
      JSON.stringify({
        revision: 'cached-session',
        user: { id: 1, full_name: 'Cached Student', role: 'student', email: 's@test.local' },
        profile: { current_score: 550, target_score: 750 },
        unreadNotifications: 2,
      })
    );
    apiMocks.getMe.mockReturnValue(new Promise(() => {}));

    const Probe = () => {
      const { user, isLoading, isInitializing } = useAuth();
      return (
        <div>
          <span data-testid="probe-user">{user?.full_name || 'guest'}</span>
          <span data-testid="probe-loading">{String(isLoading)}</span>
          <span data-testid="probe-init">{String(isInitializing)}</span>
        </div>
      );
    };

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>
    );

    expect(screen.getByTestId('probe-user').textContent).toBe('Cached Student');
    expect(screen.getByTestId('probe-loading').textContent).toBe('false');
    expect(screen.getByTestId('probe-init').textContent).toBe('false');
  });

  it('gates SiteAnnouncement on isReady and persists dismissal per session ID', async () => {
    apiMocks.getSiteAnnouncement.mockResolvedValue({
      notice: { id: 77, title: 'B\u1ea3o tr\xec h\u1ec7 th\u1ed1ng', message: 'Th\u1eddi gian ng\u1eafn' },
    });

    const { rerender } = render(<SiteAnnouncement isReady={false} />);
    expect(apiMocks.getSiteAnnouncement).not.toHaveBeenCalled();

    rerender(<SiteAnnouncement isReady={true} />);
    expect(await screen.findByText('B\u1ea3o tr\xec h\u1ec7 th\u1ed1ng')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '\u0110\u00f3ng' }));
    expect(sessionStorage.getItem('dismissed_announcement_77')).toBe('1');
    expect(screen.queryByText('B\u1ea3o tr\xec h\u1ec7 th\u1ed1ng')).toBeNull();

    cleanup();
    render(<SiteAnnouncement isReady={true} />);
    await waitFor(() => expect(apiMocks.getSiteAnnouncement).toHaveBeenCalledTimes(2));
    expect(screen.queryByText('B\u1ea3o tr\xec h\u1ec7 th\u1ed1ng')).toBeNull();
  });

  it('keeps a single Support button via FloatingChatButton and removes duplicate TopBar support button', () => {
    render(
      <AuthProvider>
        <SettingsProvider>
          <TopBar onNavigate={vi.fn()} onOpenAuth={vi.fn()} />
          <FloatingChatButton isOpen={false} onToggle={vi.fn()} />
        </SettingsProvider>
      </AuthProvider>
    );

    expect(screen.queryByTestId('topbar-support-btn')).toBeNull();
    const supportBtns = screen.getAllByRole('button', { name: /Trung t\xe2m h\u1ed7 tr\u1ee3/i });
    expect(supportBtns).toHaveLength(1);
    expect(supportBtns[0].className).toContain('w-12 h-12');
    expect(supportBtns[0].className).toContain('md:h-11 md:px-4');
  });

  it('renders LeaderboardPage nowrap EXP tabs and Empty State CTA when rankings are empty', async () => {
    apiMocks.getLeaderboard.mockResolvedValue({
      rankings: [],
      top_3: [],
      my_rank: null,
      total_students: 0,
    });

    render(
      <AuthProvider>
        <SettingsProvider>
          <LeaderboardPage onNavigate={vi.fn()} />
        </SettingsProvider>
      </AuthProvider>
    );

    const emptyState = await screen.findByTestId('leaderboard-empty-state');
    expect(emptyState).toBeTruthy();
    expect(screen.getByRole('button', { name: /Luy\u1ec7n b\xe0i \u0111\u1ec3 ghi danh/i })).toBeTruthy();

    const expTab = screen.getByRole('button', { name: /EXP Ng\u1eef ph\u00e1p/i });
    expect(expTab.className).toContain('shrink-0');
    expect(expTab.className).toContain('whitespace-nowrap');
  });

  it('updates DictationPracticePage title/backLabel, HomePage Hero alignment, and cleanDisplayName', async () => {
    expect(cleanDisplayName('Nguy\u1ec5n V\u0103n A (VIP \u{1F451})')).toBe('Nguy\u1ec5n V\u0103n A');
    expect(cleanDisplayName('Tr\u1ea7n Th\u1ecb B (VIP Pro \u{1F451})')).toBe('Tr\u1ea7n Th\u1ecb B');
    expect(cleanDisplayName('Admin \u{1F451} (Admin)')).toBe('Admin');

    const { unmount } = render(
      <AuthProvider>
        <HomePage onNavigate={vi.fn()} onOpenAuth={vi.fn()} />
      </AuthProvider>
    );
    const heroHeading = screen.getByText(/H\u1ecdc t\u1eeb k\u1ebft qu\u1ea3 c\u1ee7a ch\xednh b\u1ea1n/i);
    const heroCard = heroHeading.closest('div[class*="self-center"]');
    expect(heroCard).toBeTruthy();
    unmount();

    apiMocks.getDictationSets.mockResolvedValue({ sets: [], total: 0 });
    apiMocks.getDictationHistory.mockResolvedValue({ status: 'success', history: {} });

    render(
      <AuthProvider>
        <SettingsProvider>
          <DictationPracticePage onNavigate={vi.fn()} />
        </SettingsProvider>
      </AuthProvider>
    );

    expect(await screen.findByText('Nghe ch\xe9p ch\xednh t\u1ea3')).toBeTruthy();
    expect(screen.queryByText(/\(Dictation\)/)).toBeNull();
    expect(screen.getByRole('button', { name: /Quay l\u1ea1i Luy\u1ec7n t\u1eadp/i })).toBeTruthy();
  });

  it('renders AdminPage with sticky <lg topbar, lg:pl-64 drawer, single Dashboard KPI grid, clean VIP names, and responsive groups', async () => {
    window.history.replaceState({}, '', '/admin');
    apiMocks.getAdminMetrics.mockResolvedValue({
      total_users: 8,
      total_questions: 1200,
      total_vocab_words: 3400,
      pending_ai_reviews: 13,
    });
    apiMocks.getAdminControl.mockResolvedValue({
      metrics: {
        total_users: 8,
        pending_ai: 13,
      },
    });
    apiMocks.getAIReviewQueue.mockResolvedValue({ items: [] });
    apiMocks.getAdminStudyGroups.mockResolvedValue({
      groups: [
        {
          id: 5,
          name: 'Nh\u00f3m TOEIC 750+',
          target_score: '750',
          description: 'Luy\u1ec7n Part 5-7 m\u1ed7i t\u1ed1i c\u00f9ng nhau.',
          schedule_info: '20:00 T2-T6',
          members_count: 14,
          active_online: 3,
          created_at: '2026-10-01',
        },
      ],
    });
    apiMocks.getAdminUsers.mockResolvedValue({
      users: [
        {
          id: 2,
          full_name: 'L\xea Minh Tu\u1ea5n (VIP \u{1F451})',
          email: 'tuan@test.local',
          role: 'vip',
          target_score: 800,
          is_active: true,
        },
      ],
      total: 1,
      role_counts: { vip: 1, student: 0, admin: 0 },
    });

    render(
      <AuthProvider>
        <AdminPage onNavigate={vi.fn()} />
      </AuthProvider>
    );

    const topbar = screen.getByTestId('admin-mobile-topbar');
    expect(topbar.className).toContain('lg:hidden');
    expect(topbar.className).toContain('sticky top-0');

    const nav = screen.getByRole('navigation', { name: /C\xf4ng c\u1ee5 \u0111i\u1ec1u h\xe0nh/i });
    expect(nav.className).toContain('lg:flex');
    expect(nav.className).toContain('lg:w-64');

    // Single deduplicated dashboard KPI row merges overviewMetrics without repeating \"Tài khoản trong hệ thống\"
    expect(await screen.findByText('T\u1ed5ng t\xe0i kho\u1ea3n')).toBeTruthy();
    expect(screen.getAllByText('C\xe2u h\u1ecfi \u0111\xe3 l\u01b0u').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('T\u1eeb v\u1ef1ng \u0111\xe3 l\u01b0u').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText('T\xe0i kho\u1ea3n trong h\u1ec7 th\u1ed1ng')).toBeNull();

    // Switch to Community hub -> Groups sub-tab and verify responsive mobile card list
    fireEvent.click(screen.getByRole('button', { name: /C\u1ed9ng \u0111\u1ed3ng & T\u01b0\u01a1ng t\xe1c/i }));
    fireEvent.click(await screen.findByRole('tab', { name: /Nh\xf3m h\u1ecdc/i }));
    const mobileGroupsList = await screen.findByTestId('admin-groups-mobile-list');
    expect(mobileGroupsList.className).toContain('md:hidden');
    expect(screen.getAllByText('Nh\xf3m TOEIC 750+').length).toBeGreaterThanOrEqual(1);

    // Switch to Users tab and verify VIP name & badge have no raw crown emoji
    fireEvent.click(screen.getByRole('button', { name: /Ng\u01b0\u1eddi d\u00f9ng & VIP/i }));
    expect((await screen.findAllByText(/L\xea Minh Tu\u1ea5n/)).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/\(VIP/)).toBeNull();
    expect(screen.queryByText(/\u{1F451}/u)).toBeNull();
  });

  it('renders AdminCouponsPanel mobile cards and AdminAdsPanel vertical flex-col labels', async () => {
    apiMocks.getAdminCoupons.mockResolvedValue({
      coupons: [
        {
          id: 1,
          code: 'SAVE20',
          description: 'Gi\u1ea3m 20% g\u00f3i VIP',
          discount_type: 'percent',
          discount_value: 20,
          applicable_plans: 'all',
          used_count: 3,
          total_usage_limit: 50,
          end_date: '2026-12-31',
          is_active: true,
        },
      ],
      stats: { total_active: 1, total_used: 3, total_revenue: '1.000.000\u0111', total_discount: '200.000\u0111' },
    });
    apiMocks.getAdminAdBanners.mockResolvedValue({ banners: [] });

    const { container, unmount } = render(<AdminCouponsPanel />);
    expect((await screen.findAllByText('SAVE20')).length).toBe(2);
    expect(container.querySelector('.md\\:hidden')).toBeTruthy();
    expect(container.querySelector('.min-w-\\[720px\\]')).toBeTruthy();
    unmount();

    const adsRender = render(<AdminAdsPanel />);
    const fieldLabels = Array.from(adsRender.container.querySelectorAll('label')).filter(
      (lbl) => !lbl.querySelector('input[type="checkbox"]')
    );
    expect(fieldLabels.length).toBeGreaterThan(0);
    fieldLabels.forEach((lbl) => {
      expect(lbl.className).toContain('flex-col');
      expect(lbl.className).toContain('min-w-0');
    });
  });
});
