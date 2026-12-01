// @ts-nocheck
// @vitest-environment jsdom
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { EmptyState, EmptyStateIconType } from '../components/common/EmptyState';
import { HomePage } from '../pages/HomePage';
import { DashboardPage } from '../pages/DashboardPage';
import { PaymentPage } from '../pages/PaymentPage';
import { LeaderboardPage } from '../pages/LeaderboardPage';
import { StatisticsPage } from '../pages/StatisticsPage';
import { VocabBasketModal } from '../components/VocabBasketModal';
import { SettingsProvider } from '../context/SettingsContext';
import App from '../App';
import * as AuthContext from '../context/AuthContext';
import { practiceProgressStore } from '../services/practiceProgressStore';

vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/api')>();
  return {
    ...actual,
    api: {
      ...actual.api,
      getDashboardOverview: vi.fn().mockResolvedValue({
        greeting: 'Xin chào Học viên',
        subtitle: 'Chúc bạn học tập hiệu quả',
        current_goal: { current_score: 450, target_score: 750, progress_pct: 60 },
        daily_goal: { completed_minutes: 20, target_minutes: 45, remaining_minutes: 25 },
        skill_overview: { listening: 60, reading: 65, grammar: 70, vocabulary: 75 },
        weak_areas: [],
        study_heatmap: [],
        streak_days: 3,
        longest_streak: 7,
      }),
      getPublicBankInfo: vi.fn().mockResolvedValue({}),
      getPaymentPackages: vi.fn().mockResolvedValue([]),
      getMyOrders: vi.fn().mockResolvedValue([]),
      getActiveBanner: vi.fn().mockResolvedValue(null),
      getNotifications: vi.fn().mockResolvedValue({ notifications: [], unread_count: 0 }),
      getActivePopupAnnouncement: vi.fn().mockResolvedValue(null),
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
      getStatisticsSummary: vi.fn().mockResolvedValue({
        total_study_hours: 0,
        total_questions_completed: 0,
        overall_accuracy_pct: 0,
        score_history: [],
        study_time_week: [],
      }),
      getStudyTimeBreakdown: vi.fn().mockResolvedValue({ by_day: [], by_week: [], by_month: [] }),
      getWeeklyReport: vi.fn().mockResolvedValue({
        period: '7 ngày',
        ai_summary: 'Chưa có hoạt động.',
        actionable_recommendations: [],
      }),
      getLearningInsights: vi.fn().mockResolvedValue({
        days: 30,
        minimum_unique: 20,
        recommendation: null,
        parts: [],
      }),
      getPracticeByPart: vi.fn().mockResolvedValue({ parts: [] }),
      getTests: vi.fn().mockResolvedValue({ tests: [] }),
      getVideoLessons: vi.fn().mockResolvedValue({ videos: [] }),
    },
  };
});

describe('Craft Layer: Typography, Architectural Textures, VIP Shimmer, EmptyState & Scrollbar ([BUG-061])', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    window.history.replaceState({}, '', '/');
    document.documentElement.classList.remove('dark');
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({
      user: { id: 7, full_name: 'Nguyễn An', role: 'student', is_vip: false },
      profile: { streak_days: 3, target_score: 750, coins: 20 },
      unreadNotifications: 0,
      isLoading: false,
      logout: vi.fn(),
      refreshMe: vi.fn(),
    } as any);
  });

  afterEach(() => {
    cleanup();
    window.history.replaceState({}, '', '/');
    document.documentElement.classList.remove('dark');
  });

  it('index.css defines editorial typography, architectural textures, VIP shimmer, 6px scrollbar & Indigo selection', () => {
    const css = fs.readFileSync(path.resolve(__dirname, '../index.css'), 'utf-8');
    expect(css).toContain('letter-spacing: -0.02em');
    expect(css).toContain('.section-label');
    expect(css).toContain('max-width: 68ch');
    expect(css).toContain('line-height: 1.65');
    expect(css).toContain('.bg-academic-dots');
    expect(css).toContain('.bg-academic-grid');
    expect(css).toContain('.bg-academic-banner');
    expect(css).toContain('.vip-member-card');
    expect(css).toContain('prefers-reduced-motion: reduce');
    expect(css).toContain('::selection');
    expect(css).toContain('width: 6px');
    expect(css).toContain('.custom-scrollbar::-webkit-scrollbar');
  });

  it('EmptyState renders custom minimal duotone SVG for all icon types and triggers primary/secondary actions', () => {
    const types: EmptyStateIconType[] = ['trophy', 'vocab', 'history', 'search', 'chart', 'document', 'not-found'];
    const onPrimary = vi.fn();
    const onSecondary = vi.fn();

    for (const icon of types) {
      const { unmount } = render(
        <EmptyState
          testId={`empty-${icon}`}
          icon={icon}
          title={`Tiêu đề ${icon}`}
          description={`Mô tả ${icon}`}
          actionLabel="Hành động chính"
          onAction={onPrimary}
          secondaryActionLabel="Hành động phụ"
          onSecondaryAction={onSecondary}
        />
      );
      const box = screen.getByTestId(`empty-${icon}`);
      const svg = box.querySelector('svg[aria-hidden="true"]');
      expect(svg).toBeTruthy();
      expect(box.textContent).toContain(`Tiêu đề ${icon}`);
      unmount();
    }

    render(
      <EmptyState
        testId="empty-actions"
        icon="chart"
        title="Trống dữ liệu"
        actionLabel="Bắt đầu"
        onAction={onPrimary}
        secondaryActionLabel="Tìm hiểu"
        onSecondaryAction={onSecondary}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: /Bắt đầu/i }));
    fireEvent.click(screen.getByRole('button', { name: /Tìm hiểu/i }));
    expect(onPrimary).toHaveBeenCalledTimes(1);
    expect(onSecondary).toHaveBeenCalledTimes(1);
  });

  it('HomePage Hero uses bg-academic-grid & tight editorial heading, DashboardPage uses bg-academic-banner', async () => {
    const { container: homeContainer, unmount: unmountHome } = render(
      <HomePage onNavigate={vi.fn()} onOpenAuth={vi.fn()} />
    );
    const heroSection = homeContainer.querySelector('section.bg-academic-grid');
    expect(heroSection).toBeTruthy();
    const h1 = homeContainer.querySelector('h1');
    expect(h1?.className).toContain('tracking-tight');
    expect(h1?.className).toContain('leading-tight');
    unmountHome();

    const { container: dashContainer } = render(<DashboardPage onNavigate={vi.fn()} />);
    expect(await screen.findByText('Xin chào Học viên')).toBeTruthy();
    expect(dashContainer.querySelector('.bg-academic-banner')).toBeTruthy();
  });

  it('PaymentPage uses bg-academic-dots header and vip-member-card shimmer for VIP users', async () => {
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({
      user: { id: 9, full_name: 'Học viên VIP', role: 'vip', is_vip: true, vip_expires_at: '2027-01-01T00:00:00Z' },
      profile: { streak_days: 5 },
      unreadNotifications: 0,
      isLoading: false,
      logout: vi.fn(),
      refreshMe: vi.fn(),
    } as any);

    const { container } = render(<PaymentPage onNavigate={vi.fn()} onOpenAuth={vi.fn()} />);
    expect(container.querySelector('.bg-academic-dots')).toBeTruthy();
    const vipCard = await screen.findByTestId('vip-member-status-card');
    expect(vipCard.className).toContain('vip-member-card');
  });

  it('LeaderboardPage, StatisticsPage, and VocabBasketModal render custom SVG EmptyState', async () => {
    const onNavigate = vi.fn();

    render(<SettingsProvider><LeaderboardPage onNavigate={onNavigate} /></SettingsProvider>);
    const lbEmpty = await screen.findByTestId('leaderboard-empty-state');
    expect(lbEmpty.querySelector('svg[aria-hidden="true"]')).toBeTruthy();
    expect(lbEmpty.textContent).toContain('Chưa có học viên nào trên bảng xếp hạng');
    fireEvent.click(screen.getByRole('button', { name: /Luyện bài để ghi danh/i }));
    expect(onNavigate).toHaveBeenCalledWith('/practice');
    cleanup();

    render(<StatisticsPage onNavigate={onNavigate} />);
    const statsEmpty = await screen.findByTestId('score-history-empty-state');
    expect(statsEmpty.querySelector('svg[aria-hidden="true"]')).toBeTruthy();
    expect(statsEmpty.textContent).toContain('Chưa có lịch sử làm đề Full Test');
    fireEvent.click(screen.getByRole('button', { name: /Làm đề Full Test ngay/i }));
    expect(onNavigate).toHaveBeenCalledWith('/mock-tests');
    cleanup();

    vi.spyOn(practiceProgressStore, 'getSavedVocabs').mockReturnValue([]);
    render(<VocabBasketModal isOpen={true} onClose={vi.fn()} />);
    const vocabEmpty = screen.getByTestId('vocab-basket-empty');
    expect(vocabEmpty.querySelector('svg[aria-hidden="true"]')).toBeTruthy();
    expect(vocabEmpty.textContent).toContain('Giỏ từ đang trống');
  });

  it('FocusedPracticeRoom and GrammarPage enforce max-w-[68ch] & leading-relaxed on reading prose', () => {
    const focused = fs.readFileSync(path.resolve(__dirname, '../components/FocusedPracticeRoom.tsx'), 'utf-8');
    const grammar = fs.readFileSync(path.resolve(__dirname, '../pages/GrammarPage.tsx'), 'utf-8');
    expect(focused).toContain('toeic-reading-prose max-w-[68ch] leading-relaxed');
    expect(grammar).toContain('toeic-reading-prose max-w-[68ch] leading-relaxed');
  });

  it('App renders 404 EmptyState on unknown routes instead of silently falling back to HomePage', async () => {
    window.history.replaceState({}, '', '/route-khong-ton-tai-404');
    render(
      <SettingsProvider>
        <App />
      </SettingsProvider>
    );
    const notFound = await screen.findByTestId('not-found-page');
    expect(notFound.querySelector('svg[aria-hidden="true"]')).toBeTruthy();
    expect(notFound.textContent).toContain('404 — Không tìm thấy trang');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Về Bảng điều khiển/i })).toBeTruthy();
    });
  });
});
