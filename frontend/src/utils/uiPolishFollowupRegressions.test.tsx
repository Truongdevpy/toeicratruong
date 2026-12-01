// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { FloatingDockProvider, useOptionalFloatingDock } from '../context/FloatingDockContext';
import { FloatingChatButton } from '../components/FloatingChatButton';
import { SettingsProvider } from '../context/SettingsContext';
import { PaymentPage, getPlanDiscountPercent } from '../pages/PaymentPage';
import { ReadingPracticePage } from '../pages/ReadingPracticePage';
import { SpeakingPracticePage } from '../pages/SpeakingPracticePage';
import { StatisticsPage } from '../pages/StatisticsPage';
import { LeaderboardPage } from '../pages/LeaderboardPage';
import { AdminControlPanel } from '../components/AdminControlPanel';
import { AdminCatalogPanel } from '../components/AdminCatalogPanel';
import { AdminOperationsPanel } from '../components/AdminOperationsPanel';

const apiMocks = vi.hoisted(() => ({
  getVipPlans: vi.fn(),
  getPublicBankInfo: vi.fn(),
  getPaymentHistory: vi.fn(),
  getPartsMetadata: vi.fn(),
  getPracticeByPart: vi.fn(),
  getShadowingLessons: vi.fn(),
  getSWTests: vi.fn(),
  getStatisticsSummary: vi.fn(),
  getStudyTimeBreakdown: vi.fn(),
  getWeeklyReport: vi.fn(),
  getLearningInsights: vi.fn(),
  getLeaderboard: vi.fn(),
  syncLeaderboardExp: vi.fn().mockResolvedValue({}),
  getLeaderboardRules: vi.fn().mockResolvedValue(null),
  getAdminControl: vi.fn(),
  getAdminRankings: vi.fn(),
  getAnnouncementConfig: vi.fn(),
  saveAnnouncement: vi.fn(),
  deleteAnnouncement: vi.fn(),
  uploadAnnouncementImage: vi.fn(),
}));

const authState = vi.hoisted(() => ({
  user: {
    id: 42,
    full_name: 'Học viên Mẫu',
    role: 'vip',
    is_vip: true,
    target_score: 750,
  } as any,
  profile: { target_score: 750, streak_days: 4 },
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
  vocabDuoService: { getTotalXp: vi.fn().mockReturnValue(100) },
}));

vi.mock('../services/grammarProgressService', () => ({
  grammarProgressService: { getProgress: vi.fn().mockReturnValue({ totalXp: 80 }) },
}));

describe('UI/UX Follow-up Polish Regressions', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.clearAllMocks();
    apiMocks.getVipPlans.mockResolvedValue({
      plans: [
        {
          id: 'vip_6m',
          name: 'VIP Pro 6 Tháng',
          price: 499000,
          original_price: 899000,
          duration_days: 180,
          badge: 'Phổ biến nhất',
          discount_percent: 45,
          description: 'Gói học toàn diện',
          features: ['Toàn bộ đề thi'],
        },
        {
          id: 'vip_lifetime',
          name: 'VIP Pro Trọn Đời',
          price: 799000,
          original_price: 1990000,
          duration_days: 3650,
          badge: 'Tiết kiệm 65%',
          discount_percent: 65,
          description: 'Sở hữu vĩnh viễn',
          features: ['Cập nhật trọn đời'],
        },
      ],
    });
    apiMocks.getPublicBankInfo.mockResolvedValue({});
    apiMocks.getPaymentHistory.mockResolvedValue({ payments: [] });
    apiMocks.getPartsMetadata.mockResolvedValue({
      parts: {
        '5': {
          count: 800,
          levels: [
            { levelKey: '700-800', title: 'Level 7 – 700–800', badge: '700–800', count: 100 },
            { levelKey: '800-900', title: 'Level 8 – 800–900', badge: '800–900', count: 100 },
          ],
        },
      },
    });
    apiMocks.getShadowingLessons.mockResolvedValue({
      lessons: [],
      total: 0,
      category_counts: { all: 10 },
      accent_counts: { all: 10, UK: 4, US: 6 },
    });
    apiMocks.getSWTests.mockResolvedValue({ tests: [] });
    apiMocks.getStatisticsSummary.mockResolvedValue({
      total_study_hours: 0,
      total_questions_completed: 0,
      overall_accuracy_pct: 0,
      score_history: [],
      study_time_week: [],
    });
    apiMocks.getStudyTimeBreakdown.mockResolvedValue({ by_day: [], by_week: [], by_month: [] });
    apiMocks.getWeeklyReport.mockResolvedValue(null);
    apiMocks.getLearningInsights.mockResolvedValue({ days: 30, minimum_unique: 20, parts: [], recommendation: null });
    apiMocks.getLeaderboard.mockResolvedValue({
      category: 'score',
      period: 'weekly',
      period_label: 'Tuần 1',
      reset_countdown: '2 ngày',
      league: 'all',
      total_participants: 1,
      podium: [],
      rankings: [
        {
          rank: 4,
          id: 101,
          user_id: 42,
          role: 'student',
          full_name: 'Học viên A',
          avatar_url: '',
          school_or_org: 'Bách Khoa',
          current_score: 750,
          target_score: 850,
          streak_days: 5,
          questions_count: 100,
          exp_points: 1200,
          score_growth: 40,
          accuracy_pct: 80,
          badge: 'Top',
          cheer_count: 2,
          rank_change: 1,
          primary_value: '750 điểm',
          primary_num: 750,
          is_me: true,
        },
        {
          rank: 5,
          id: 102,
          user_id: 1,
          role: 'admin',
          full_name: 'Admin Hệ Thống',
          avatar_url: '',
          school_or_org: 'Admin',
          current_score: 990,
          target_score: 990,
          streak_days: 99,
          questions_count: 999,
          exp_points: 9999,
          score_growth: 0,
          accuracy_pct: 100,
          badge: 'Admin',
          cheer_count: 0,
          rank_change: 0,
          primary_value: '990 điểm',
          primary_num: 990,
          is_me: false,
        },
      ],
      my_rank: null,
      summary: { total_participants: 1, average_score: 750, highest_streak: 5, total_questions_completed: 100, reward_headline: '' },
      leagues: [{ id: 'all', label: 'Tất cả', desc: '' }],
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('raises FloatingChatButton when bottomOffset is active and keeps pb-24 & accurate discount on PaymentPage', async () => {
    const DockToggler = () => {
      const dock = useOptionalFloatingDock();
      return (
        <button type="button" onClick={() => dock?.setBottomOffset(true)}>
          Enable Offset
        </button>
      );
    };

    const { unmount } = render(
      <FloatingDockProvider>
        <DockToggler />
        <FloatingChatButton isOpen={false} onToggle={vi.fn()} />
      </FloatingDockProvider>
    );

    const dockContainer = screen.getByTestId('floating-actions-container');
    expect(dockContainer.className).toContain('lg:bottom-6');
    fireEvent.click(screen.getByRole('button', { name: 'Enable Offset' }));
    expect(screen.getByTestId('floating-actions-container').className).toContain('lg:bottom-24');
    expect(screen.getByTestId('floating-actions-container').className).toContain('bottom-36');
    unmount();

    expect(getPlanDiscountPercent({ price: 499000, original_price: 899000, discount_percent: 45 })).toBe(44);
    expect(getPlanDiscountPercent({ price: 799000, original_price: 1990000, discount_percent: 85 })).toBe(60);
    expect(getPlanDiscountPercent({ price: 1999000, original_price: 1999000, discount_percent: 85 })).toBe(0);

    const { container } = render(<PaymentPage onNavigate={vi.fn()} />);
    expect((await screen.findAllByText('VIP Pro 6 Tháng')).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('-44%')).toBeTruthy();
    expect(screen.getByText('-60%')).toBeTruthy();
    expect(screen.queryByText('-99%')).toBeNull();
    expect((container.firstChild as HTMLElement).className).toContain('pb-24');
  });

  it('keeps Reading card title single-line, equal height, and replaces Quay lại Luyện tập + blue Speaking accent pills', async () => {
    window.history.replaceState({}, '', '/practice/reading?part=5');
    render(
      <SettingsProvider>
        <ReadingPracticePage onNavigate={vi.fn()} />
      </SettingsProvider>
    );

    const levelTitle = await screen.findByText('Level 7 – 700–800');
    expect(levelTitle.className).toContain('whitespace-nowrap');
    expect(screen.getByRole('button', { name: /Quay lại Luyện tập/i })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Quay lại Practice Hub/i })).toBeNull();
    const cardRoot = levelTitle.closest('div[class*="rounded-xl"]');
    expect(cardRoot?.className).toContain('h-full');

    cleanup();
    render(
      <SettingsProvider>
        <SpeakingPracticePage onNavigate={vi.fn()} />
      </SettingsProvider>
    );
    expect(await screen.findByRole('button', { name: /Quay lại Luyện tập/i })).toBeTruthy();
    const ukAccentBtn = screen.getByRole('button', { name: /Anh – Anh/i });
    fireEvent.click(ukAccentBtn);
    expect(ukAccentBtn.className).toContain('bg-[#1E3A8A]');
    expect(ukAccentBtn.className).toContain('text-white');
    expect(ukAccentBtn.className).not.toContain('bg-slate-900');
  });

  it('centers StatisticsPage empty score chart and excludes admins on LeaderboardPage', async () => {
    render(<StatisticsPage onNavigate={vi.fn()} />);
    const emptyBox = await screen.findByTestId('score-history-empty-state');
    expect(emptyBox.className).toContain('flex-1');
    expect(emptyBox.className).toContain('justify-center');
    cleanup();

    apiMocks.getLeaderboard.mockResolvedValueOnce({
      category: 'score',
      period: 'weekly',
      period_label: 'Tuần 1',
      reset_countdown: '2 ngày',
      league: 'all',
      total_participants: 1,
      podium: [],
      rankings: [
        {
          rank: 4,
          id: 101,
          user_id: 42,
          role: 'student',
          full_name: 'Học viên A',
          avatar_url: '',
          school_or_org: 'Bách Khoa',
          current_score: 750,
          target_score: 850,
          streak_days: 5,
          questions_count: 100,
          exp_points: 1200,
          score_growth: 40,
          accuracy_pct: 80,
          badge: 'Top',
          cheer_count: 2,
          rank_change: 1,
          primary_value: '750 điểm',
          primary_num: 750,
          is_me: true,
        },
        {
          rank: 5,
          id: 102,
          user_id: 1,
          role: 'admin',
          full_name: 'Admin Hệ Thống',
          avatar_url: '',
          school_or_org: 'Admin',
          current_score: 990,
          target_score: 990,
          streak_days: 99,
          questions_count: 999,
          exp_points: 9999,
          score_growth: 0,
          accuracy_pct: 100,
          badge: 'Admin',
          cheer_count: 0,
          rank_change: 0,
          primary_value: '990 điểm',
          primary_num: 990,
          is_me: false,
        },
      ],
      my_rank: {
        rank: 4,
        id: 101,
        user_id: 42,
        role: 'student',
        full_name: 'Học viên A',
        avatar_url: '',
        school_or_org: 'Bách Khoa',
        current_score: 750,
        target_score: 850,
        streak_days: 5,
        questions_count: 100,
        exp_points: 1200,
        score_growth: 40,
        accuracy_pct: 80,
        badge: 'Top',
        cheer_count: 2,
        rank_change: 1,
        primary_value: '750 điểm',
        primary_num: 750,
        is_me: true,
        percentile_label: 'Top 10%',
      },
      summary: { total_participants: 1, average_score: 750, highest_streak: 5, total_questions_completed: 100, reward_headline: '' },
      leagues: [{ id: 'all', label: 'Tất cả', desc: '' }],
    });
    render(
      <SettingsProvider>
        <FloatingDockProvider>
          <LeaderboardPage onNavigate={vi.fn()} />
          <FloatingChatButton isOpen={false} onToggle={vi.fn()} />
        </FloatingDockProvider>
      </SettingsProvider>
    );

    await waitFor(() => expect(apiMocks.getLeaderboard).toHaveBeenCalledWith(expect.objectContaining({ excludeAdmins: true })));
    expect((await screen.findAllByText('Học viên A')).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText('Admin Hệ Thống')).toBeNull();
    expect(await screen.findByTestId('sticky-user-rank-bar')).toBeTruthy();
    expect(screen.getByTestId('floating-actions-container').className).toContain('lg:bottom-24');
  });

  it('eliminates Admin dashboard blank white flash, pads right column in rankings table, and shows broken notice image fallback', async () => {
    apiMocks.getAdminControl.mockImplementation(() => new Promise(() => {}));
    const { unmount } = render(<AdminControlPanel module="dashboard" />);
    expect(screen.getByTestId('admin-control-skeleton')).toBeTruthy();
    unmount();

    apiMocks.getAdminRankings.mockResolvedValue({
      items: [
        {
          id: 9,
          rank: 1,
          full_name: 'Nguyễn Văn B',
          current_score: 700,
          exp_points: 500,
          streak_days: 4,
          questions_count: 50,
          accuracy_pct: 80,
          vocab_exp: 200,
          grammar_exp: 300,
          updated_at: '2026-11-27T10:00:00Z',
        },
      ],
      total: 1,
    });
    render(<AdminCatalogPanel module="leaderboard" />);
    const updateHeader = await screen.findByText('Cập nhật');
    expect(updateHeader.className).toContain('whitespace-nowrap');
    expect(updateHeader.className).toContain('pr-6');
    const tableEl = updateHeader.closest('table');
    expect(tableEl?.className).toContain('min-w-[920px]');
    expect(tableEl?.parentElement?.className).toContain('overflow-x-auto');
    cleanup();

    apiMocks.getAnnouncementConfig.mockResolvedValue({
      notice: {
        id: 1,
        title: 'Thông báo ảnh lỗi',
        message: 'Nội dung',
        image_url: 'https://invalid.local/broken.png',
        enabled: true,
      },
      notices: [
        {
          id: 1,
          title: 'Thông báo ảnh lỗi',
          message: 'Nội dung',
          image_url: 'https://invalid.local/broken.png',
          enabled: true,
        },
      ],
    });
    render(<AdminOperationsPanel module="notifications" />);
    const previewImg = await screen.findByAltText('Ảnh thông báo preview');
    fireEvent.error(previewImg);
    expect(await screen.findByTestId('notice-image-error-fallback')).toBeTruthy();
    expect(screen.queryByAltText('Ảnh thông báo preview')).toBeNull();
  });
});
