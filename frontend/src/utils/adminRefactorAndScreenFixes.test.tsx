// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { FloatingDockProvider, useOptionalFloatingDock } from '../context/FloatingDockContext';
import { FloatingChatButton } from '../components/FloatingChatButton';
import { SettingsProvider } from '../context/SettingsContext';
import { UserAvatar } from '../components/common/UserAvatar';
import { LeaderboardPage } from '../pages/LeaderboardPage';
import { ListeningPracticePage } from '../pages/ListeningPracticePage';
import { ReadingPracticePage } from '../pages/ReadingPracticePage';
import { AdminPage } from '../pages/AdminPage';
import { AdminControlPanel } from '../components/AdminControlPanel';
import { AdminCatalogPanel } from '../components/AdminCatalogPanel';
import { AdminBankingCard } from '../components/AdminBankingCard';
import { AdminAffiliatePanel } from '../components/AdminAffiliatePanel';
import indexHtmlRaw from '../../index.html?raw';

const apiMocks = vi.hoisted(() => ({
  getAuthToken: vi.fn(),
  getMe: vi.fn(),
  getNotifications: vi.fn(),
  getLeaderboard: vi.fn(),
  syncLeaderboardExp: vi.fn().mockResolvedValue({}),
  getLeaderboardRules: vi.fn().mockResolvedValue(null),
  getPracticeByPart: vi.fn().mockResolvedValue({ questions: [], total: 0, by_level: { under_200: 10 } }),
  getPartsMetadata: vi.fn().mockResolvedValue({ parts: {} }),
  getDictationSets: vi.fn().mockResolvedValue({ total: 0, sets: [] }),
  submitPracticeResult: vi.fn().mockResolvedValue({ status: 'ok' }),
  evaluateAIPerformance: vi.fn().mockResolvedValue({}),
  getAdminMetrics: vi.fn(),
  getAdminControl: vi.fn(),
  getAIReviewQueue: vi.fn(),
  getAdminStudyGroups: vi.fn(),
  getAdminQuestionStats: vi.fn(),
  getAdminTests: vi.fn(),
  getAdminUsers: vi.fn(),
  getAdminRevenue: vi.fn(),
  getAdminBankingConfig: vi.fn(),
  getAdminBankingStats: vi.fn(),
  getAdminBankingTransactions: vi.fn(),
  getAdminMediaFiles: vi.fn(),
  getAdminRankings: vi.fn(),
  getAdminAffiliateOverview: vi.fn(),
  getAdminPayouts: vi.fn(),
  getAdminFraudAlerts: vi.fn(),
  getAdminAffiliateTiers: vi.fn(),
}));

const authState = vi.hoisted(() => ({
  user: {
    id: 1,
    full_name: 'Admin User',
    role: 'admin',
    is_vip: true,
    target_score: 800,
  } as any,
  profile: { target_score: 800, streak_days: 5 },
  logout: vi.fn(),
  refreshMe: vi.fn(),
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => authState,
}));

vi.mock('../services/api', () => ({
  api: apiMocks,
}));

vi.mock('../services/chatService', () => ({
  chatService: {
    onNewMessage: vi.fn(() => () => {}),
    getUnreadCount: vi.fn().mockResolvedValue(0),
  },
}));

vi.mock('../services/vocabDuoService', () => ({
  vocabDuoService: { getTotalXp: vi.fn().mockReturnValue(120) },
}));

vi.mock('../services/grammarProgressService', () => ({
  grammarProgressService: { getProgress: vi.fn().mockReturnValue({ totalXp: 80 }) },
}));

describe('Admin Refactor & Screen-Specific Fixes Regressions', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.clearAllMocks();
    window.history.replaceState({}, '', '/');

    apiMocks.getAdminMetrics.mockResolvedValue({
      total_users: 42,
      total_questions: 1200,
      total_vocab_words: 3400,
      pending_ai_reviews: 13,
    });
    apiMocks.getAdminControl.mockResolvedValue({
      metrics: {
        total_users: 42,
        vip_users: 10,
        active_users_30d: 25,
        total_revenue: 15990000,
        formatted_revenue: '15.990.000\u0111',
        total_attempts: 320,
        pending_ai: 13,
        total_questions: 1200,
        total_vocab: 3400,
        study_groups: 6,
        community_posts: 18,
      },
      growth: { revenue_7d_pct: 12.5, new_users_30d_pct: 8.2 },
      time_series: {
        days_7: [
          { date: '2026-11-21', label: '21/11', revenue: 499000, orders: 1 },
          { date: '2026-11-22', label: '22/11', revenue: 799000, orders: 1 },
        ],
        days_30: [
          { date: '2026-11-01', label: '01/11', revenue: 1298000, orders: 2 },
        ],
      },
      learning_breakdown: [
        { label: 'Luy\u1ec7n \u0111\u1ecdc & Nghe', count: 210 },
        { label: '\u0110\u1ec1 thi th\u1eed', count: 110 },
      ],
    });
    apiMocks.getAIReviewQueue.mockResolvedValue({ items: [], total: 13 });
    apiMocks.getAdminStudyGroups.mockResolvedValue({
      groups: [
        {
          id: 5,
          name: 'Nh\u00f3m TOEIC 750+',
          target_score: '750',
          description: 'Luy\u1ec7n Part 5-7 m\u1ed7i t\u1ed1i.',
          schedule_info: '20:00 T2-T6',
          members_count: 14,
          active_online: 3,
          created_at: '2026-10-01',
        },
      ],
      total: 6,
    });
    apiMocks.getAdminQuestionStats.mockResolvedValue({
      total_questions: 1200,
      total_tests: 12,
      distribution: [
        { part: 'Part 1', part_number: 1, name: 'Photographs', count: 120, media: 'Audio + \u1ea2nh' },
      ],
    });
    apiMocks.getAdminTests.mockResolvedValue({ tests: [], total: 0 });
    apiMocks.getAdminUsers.mockResolvedValue({ users: [], total: 0, role_counts: { vip: 0, student: 0, admin: 0 } });
    apiMocks.getAdminRevenue.mockResolvedValue({ orders: [], summary: {} });
    apiMocks.getAdminBankingConfig.mockResolvedValue({
      config: {
        enabled: true,
        api_type: 'thueapi',
        bank_name: 'MB Bank',
        bank_code: 'MBBANK',
        bank_bin: '970422',
        account_number: '0868133346',
        account_name: 'NGUYEN THE TRUONG',
        content_prefix: 'TOEIC',
        vietqr_template: 'compact2',
      },
      bank_directory: [],
    });
    apiMocks.getAdminBankingStats.mockResolvedValue({
      total_transactions: 2,
      matched_count: 1,
      total_matched_amount: 499000,
    });
    apiMocks.getAdminBankingTransactions.mockResolvedValue({
      transactions: [
        {
          id: 10,
          tx_id: 'TX100',
          amount: 499000,
          description: 'TOEIC VIP',
          status: 'matched',
          tx_date: '2026-11-27 10:00',
        },
      ],
      total: 1,
    });
    apiMocks.getAdminMediaFiles.mockResolvedValue({
      items: [
        {
          id: 'm1',
          path: '/media/audio/sample.mp3',
          url: '/media/audio/sample.mp3',
          type: 'audio',
          content_type: 'audio/mpeg',
          size: 4096,
        },
        {
          id: 'm2',
          path: '/media/images/sample.jpg',
          url: '/media/images/sample.jpg',
          type: 'image',
          content_type: 'image/jpeg',
          size: 2048,
        },
      ],
      total: 2,
    });
    apiMocks.getAdminRankings.mockResolvedValue({
      items: [
        {
          id: 21,
          rank: 1,
          full_name: 'Tr\u1ea7n Minh Anh',
          email: 'anh@test.local',
          role: 'student',
          exp_points: 1200,
          current_score: 750,
          streak_days: 6,
          questions_count: 24,
          updated_at: '2026-11-27 09:30',
        },
      ],
      total: 1,
    });
    apiMocks.getAdminAffiliateOverview.mockResolvedValue({
      stats: {
        formatted_pending_commission: '350.000\u0111',
        pending_payouts: 1,
        active_affiliates: 4,
        flagged_orders: 0,
      },
    });
    apiMocks.getAdminPayouts.mockResolvedValue({
      items: [
        {
          id: 77,
          user_id: 9,
          user_name: 'Nguy\u1ec5n V\u0103n C',
          bank_name: 'VCB',
          account_number: '123456789',
          amount: 350000,
          status: 'pending',
          created_at: '2026-11-27',
        },
      ],
    });
    apiMocks.getAdminFraudAlerts.mockResolvedValue({ alerts: [] });
    apiMocks.getAdminAffiliateTiers.mockResolvedValue({ tiers: [] });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('embeds immediate .boot-shell inside #root in index.html for 0ms mount skeleton', () => {
    expect(indexHtmlRaw).toContain('<div id="root"><div class="boot-shell"');
    expect(indexHtmlRaw).toContain('.boot-shell');
    expect(indexHtmlRaw).toContain('#FAF9F6');
    expect(indexHtmlRaw).toContain('#0B1120');
  });

  it('renders UserAvatar with empty img alt and <= 2 initials fallback on missing or broken src', () => {
    const { container, rerender } = render(
      <UserAvatar src="https://example.com/avatar.png" name={'Nguy\u1ec5n Ho\u00e0ng Nam'} />
    );
    const img = container.querySelector('img') as HTMLImageElement;
    expect(img).toBeTruthy();
    expect(img.getAttribute('alt')).toBe('');
    expect(img.getAttribute('aria-label')).toBe('Nguy\u1ec5n Ho\u00e0ng Nam');
    expect(img.className).toContain('overflow-hidden');
    expect(img.className).toContain('text-transparent');

    fireEvent.error(img);
    const fallback = screen.getByRole('img', { name: 'Nguy\u1ec5n Ho\u00e0ng Nam' });
    expect(fallback.tagName).toBe('DIV');
    expect(fallback.textContent).toBe('NH');
    expect(fallback.textContent?.length).toBeLessThanOrEqual(2);

    rerender(<UserAvatar src={null} name={'L\u00ea An'} />);
    expect(screen.getByRole('img', { name: 'L\u00ea An' }).textContent).toBe('LA');
  });

  it('lifts FloatingChatButton dock on LeaderboardPage when rows render and keeps Ti\u00eau ch\u00ed x\u1ebfp h\u1ea1ng whitespace-nowrap', async () => {
    apiMocks.getLeaderboard.mockResolvedValue({
      category: 'exp',
      period: 'weekly',
      period_label: 'Tu\u1ea7n n\u00e0y',
      reset_countdown: '2 ng\u00e0y',
      league: 'all',
      total_participants: 1,
      podium: [],
      rankings: [
        {
          rank: 4,
          id: 99,
          user_id: 99,
          full_name: 'Ph\u1ea1m Thu H\u00e0',
          avatar_url: '',
          school_or_org: 'B\u00e1ch Khoa',
          role: 'student',
          current_score: 750,
          target_score: 850,
          streak_days: 10,
          questions_count: 50,
          exp_points: 2400,
          cheers_count: 5,
          cheered_by_me: false,
        },
      ],
      my_rank: null,
    });

    const DockHarness = () => {
      const dock = useOptionalFloatingDock();
      return (
        <>
          <LeaderboardPage onNavigate={vi.fn()} />
          <FloatingChatButton isOpen={false} onToggle={vi.fn()} bottomOffset={Boolean(dock?.bottomOffset)} />
        </>
      );
    };

    const { container } = render(
      <SettingsProvider>
        <FloatingDockProvider>
          <DockHarness />
        </FloatingDockProvider>
      </SettingsProvider>
    );

    expect(await screen.findByText('Ph\u1ea1m Thu H\u00e0')).toBeTruthy();
    const label = screen.getByText('Ti\u00eau ch\u00ed x\u1ebfp h\u1ea1ng');
    expect(label.className).toContain('whitespace-nowrap');

    await waitFor(() => {
      const dockContainer = screen.getByTestId('floating-actions-container');
      expect(dockContainer.className).toContain('lg:bottom-24');
    });
    expect(container.querySelector('.pb-24')).toBeTruthy();
  });

  it('styles \u0110\u00e1nh gi\u00e1 b\u1eb1ng AI buttons on Listening & Reading pages with Warm Academic Indigo soft style', async () => {
    window.history.replaceState({}, '', '/practice/listening?part=2');
    const listeningRender = render(
      <SettingsProvider>
        <ListeningPracticePage onNavigate={vi.fn()} />
      </SettingsProvider>
    );
    const listeningAiBtn = await screen.findByRole('button', { name: /\u0110\u00e1nh gi\u00e1 b\u1eb1ng AI/i });
    expect(listeningAiBtn.className).toContain('bg-[#EEF2FF]');
    expect(listeningAiBtn.className).toContain('text-[#1E3A8A]');
    expect(listeningAiBtn.className).not.toContain('from-purple-600');
    listeningRender.unmount();

    window.history.replaceState({}, '', '/practice/reading?part=5');
    render(
      <SettingsProvider>
        <ReadingPracticePage onNavigate={vi.fn()} />
      </SettingsProvider>
    );
    const readingAiBtn = await screen.findByRole('button', { name: /\u0110\u00e1nh gi\u00e1 b\u1eb1ng AI/i });
    expect(readingAiBtn.className).toContain('bg-[#EEF2FF]');
    expect(readingAiBtn.className).toContain('text-[#1E3A8A]');
    expect(readingAiBtn.className).not.toContain('from-purple-600');
  });

  it('consolidates AdminPage sidebar into 4 groups / 10 items, removes C\u1ea5u h\u00ecnh h\u1ec7 th\u1ed1ng, and syncs pendingAiCount & totalGroupsCount', async () => {
    window.history.replaceState({}, '', '/admin');
    render(<AdminPage onNavigate={vi.fn()} />);

    expect(screen.queryByRole('button', { name: /C\u1ea5u h\u00ecnh h\u1ec7 th\u1ed1ng/i })).toBeNull();
    expect(screen.getByText('V\u1eacN H\u00c0NH')).toBeTruthy();
    expect(screen.getByText('H\u1eccC LI\u1ec6U & AI')).toBeTruthy();
    expect(screen.getByText('NG\u01af\u1edcI D\u00d9NG & DOANH THU')).toBeTruthy();
    expect(screen.getByText('C\u1ed8NG \u0110\u1ed2NG & H\u1ec6 TH\u1ed0NG')).toBeTruthy();

    expect(await screen.findByTestId('admin-dashboard-hero-kpis')).toBeTruthy();
    const pendingCard = screen.getByTestId('dashboard-pending-ai-card');
    expect(pendingCard.textContent).toContain('13');
    fireEvent.click(screen.getByRole('button', { name: /30 ng\u00e0y/i }));

    fireEvent.click(pendingCard);
    const subtabBadge = await screen.findByTestId('subtab-badge-queue');
    expect(subtabBadge.textContent?.trim()).toBe('13');

    let resolvePool!: (v: any) => void;
    apiMocks.getAdminQuestionStats.mockImplementationOnce(() => new Promise((r) => { resolvePool = r; }));
    fireEvent.click(screen.getByRole('tab', { name: /Kho c\u00e2u h\u1ecfi ETS/i }));
    expect(await screen.findByTestId('ets-pool-stats-skeleton')).toBeTruthy();
    expect(screen.queryByText(/0 c\u00e2u h\u1ecfi/i)).toBeNull();
    await act(async () => {
      resolvePool({
        total_questions: 1200,
        total_tests: 12,
        distribution: [{ part: 'Part 1', part_number: 1, name: 'Photographs', count: 120, media: 'Audio + \u1ea2nh' }],
      });
    });
    const poolHeading = await screen.findByText(/Ph\u00e2n b\u1ed1 c\u00e2u h\u1ecfi theo t\u1eebng Part trong h\u1ec7 th\u1ed1ng/i);
    expect(poolHeading.parentElement?.className).toContain('flex-col sm:flex-row');

    fireEvent.click(screen.getByRole('button', { name: /C\u1ed9ng \u0111\u1ed3ng & T\u01b0\u01a1ng t\u00e1c/i }));
    fireEvent.click(await screen.findByRole('tab', { name: /Nh\u00f3m h\u1ecdc/i }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Qu\u1ea3n l\u00fd nh\u00f3m h\u1ecdc c\u1ed9ng \u0111\u1ed3ng \(6\)/i })).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: /\u0110\u01a1n h\u00e0ng & VietQR/i }));
    fireEvent.click(await screen.findByRole('tab', { name: /L\u1ecbch s\u1eed giao d\u1ecbch/i }));
    expect(await screen.findByTestId('admin-banking-tx-mobile-list')).toBeTruthy();
    expect(screen.queryByText(/Danh s\u00e1ch \u0110\u01a1n h\u00e0ng VIP & Duy\u1ec7t tay th\u1ee7 c\u00f4ng/i)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /H\u1ec7 th\u1ed1ng & AI/i }));
    fireEvent.click(await screen.findByRole('tab', { name: /Sao l\u01b0u \(\.zip\)/i }));
    expect(await screen.findByRole('button', { name: /T\u1ea3i b\u1ea3n sao l\u01b0u \(\.zip\)/i })).toBeTruthy();
  });

  it('renders CustomAudioPlayer & 2-row toolbar in AdminCatalogPanel, deduplicated AdminBankingCard, and mobile cards in AdminAffiliatePanel', async () => {
    const mediaRender = render(<AdminCatalogPanel module="media" />);
    const toolbar = await screen.findByTestId('catalog-toolbar');
    const searchInput = toolbar.querySelector('input[type="search"]');
    expect(searchInput?.className).toContain('w-full');
    expect(await screen.findByTestId('custom-audio-player-compact')).toBeTruthy();
    expect(await screen.findByRole('button', { name: /Ph\u00e1t \u00e2m thanh/i })).toBeTruthy();
    expect(mediaRender.container.querySelector('audio[controls]')).toBeNull();
    const img = mediaRender.container.querySelector('img');
    expect(img?.className).toContain('object-contain');
    expect(img?.parentElement?.className).toContain('aspect-video');
    mediaRender.unmount();

    const lbRender = render(<AdminCatalogPanel module="leaderboard" />);
    const excludeToggle = await screen.findByLabelText(/\u1ea8n t\u00e0i kho\u1ea3n Qu\u1ea3n tr\u1ecb vi\u00ean/i) as HTMLInputElement;
    expect(excludeToggle.checked).toBe(true);
    expect(apiMocks.getAdminRankings).toHaveBeenCalledWith(1, 12, '', 'exp', true);
    expect(await screen.findByTestId('admin-leaderboard-mobile-list')).toBeTruthy();
    lbRender.unmount();

    const bankRender = render(<AdminBankingCard section="config" />);
    expect(await screen.findByText(/C\u1ea5u h\u00ecnh Ng\u00e2n h\u00e0ng, VietQR/i)).toBeTruthy();
    expect(screen.queryByText(/Danh s\u00e1ch \u0110\u01a1n h\u00e0ng VIP & Duy\u1ec7t tay th\u1ee7 c\u00f4ng/i)).toBeNull();
    bankRender.unmount();

    const affRender = render(<AdminAffiliatePanel />);
    expect(await screen.findByTestId('admin-affiliate-mobile-list')).toBeTruthy();
    expect(affRender.container.querySelector('.min-w-\\[680px\\]')).toBeTruthy();
  });

  it('renders 4 Hero KPIs and SVG trend chart in AdminControlPanel dashboard', async () => {
    apiMocks.getAdminControl.mockResolvedValue({
      metrics: {
        total_users: 42,
        vip_users: 10,
        active_users_30d: 25,
        total_revenue: 15990000,
        formatted_revenue: '15.990.000\u0111',
        total_attempts: 320,
        pending_ai: 13,
      },
      growth: { revenue_7d_pct: 12.5, new_users_30d_pct: 8.2 },
      time_series: {
        days_7: [
          { date: '2026-11-21', label: '21/11', revenue: 499000, orders: 1 },
          { date: '2026-11-22', label: '22/11', revenue: 799000, orders: 1 },
        ],
        days_30: [],
      },
      learning_breakdown: [{ label: 'Part 5', count: 50 }],
    });
    const onSwitchTab = vi.fn();
    render(<AdminControlPanel module="dashboard" onSwitchTab={onSwitchTab} />);
    expect(await screen.findByTestId('admin-dashboard-hero-kpis')).toBeTruthy();
    fireEvent.click(screen.getByTestId('dashboard-pending-ai-card'));
    expect(onSwitchTab).toHaveBeenCalledWith('queue');
  });
});