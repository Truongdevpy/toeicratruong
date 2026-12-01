// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StudyHeatmap, StudyHeatmapDay, getHeatmapLevel } from '../components/charts/StudyHeatmap';
import { TargetScoreArc } from '../components/charts/TargetScoreArc';
import { SkillBalanceRadar } from '../components/charts/SkillBalanceRadar';
import { DashboardPage } from '../pages/DashboardPage';
import { StatisticsPage } from '../pages/StatisticsPage';
import { clearSwrCache } from './swrCache';
import * as AuthContext from '../context/AuthContext';
import { api } from '../services/api';

vi.mock('../services/api', () => ({
  api: {
    getDashboardOverview: vi.fn(),
    getStatisticsSummary: vi.fn(),
    getStudyTimeBreakdown: vi.fn(),
    getWeeklyReport: vi.fn(),
    getLearningInsights: vi.fn(),
    getPracticeByPart: vi.fn(),
  },
}));

function buildSample84Days(): StudyHeatmapDay[] {
  const days: StudyHeatmapDay[] = [];
  const start = new Date(2026, 8, 7); // 2026-09-07 Monday
  for (let i = 0; i < 84; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const iso = `${yyyy}-${mm}-${dd}`;
    const label = `${dd}/${mm}/${yyyy}`;
    if (i === 80) {
      days.push({ date: iso, label, minutes: 45, questions: 32, is_future: false });
    } else if (i === 10) {
      days.push({ date: iso, label, minutes: 10, questions: 5, is_future: false });
    } else if (i === 20) {
      days.push({ date: iso, label, minutes: 25, questions: 18, is_future: false });
    } else if (i === 30) {
      days.push({ date: iso, label, minutes: 50, questions: 30, is_future: false });
    } else if (i === 40) {
      days.push({ date: iso, label, minutes: 75, questions: 55, is_future: false });
    } else {
      days.push({ date: iso, label, minutes: 0, questions: 0, is_future: i > 81 });
    }
  }
  return days;
}

describe('Dashboard & Statistics Data Visualization ([BUG-059])', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    clearSwrCache();
    vi.clearAllMocks();
    document.documentElement.removeAttribute('data-motion');
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({
      user: { id: 42, full_name: 'Nguyễn Minh An', role: 'student', is_vip: false },
      profile: { target_score: 750, streak_days: 6 },
      unreadNotifications: 0,
      isLoading: false,
      logout: vi.fn(),
      refreshMe: vi.fn(),
    } as any);
  });

  afterEach(() => {
    document.documentElement.removeAttribute('data-motion');
    clearSwrCache();
    cleanup();
  });

  it('StudyHeatmap renders 12x7 Deep Teal grid, streaks with tabular-nums, and hover/tap tooltip', () => {
    const days = buildSample84Days();
    render(<StudyHeatmap days={days} currentStreak={6} longestStreak={14} />);

    const grid = screen.getByTestId('study-heatmap-grid');
    const cells = grid.querySelectorAll('button');
    expect(cells.length).toBe(84);

    expect(getHeatmapLevel(0, 0)).toBe(0);
    expect(getHeatmapLevel(10, 5)).toBe(1);
    expect(getHeatmapLevel(25, 18)).toBe(2);
    expect(getHeatmapLevel(45, 32)).toBe(3);
    expect(getHeatmapLevel(75, 55)).toBe(4);

    // Check rounded-[3px] & 5-level Deep Teal light/dark palette classes
    const targetCell = screen.getByTestId('heatmap-cell-2026-11-26');
    expect(targetCell.className).toContain('rounded-[3px]');
    expect(targetCell.className).toContain('bg-[#14B8A6]');

    const lvl0Cell = grid.querySelector('[data-level="0"]') as HTMLElement;
    expect(lvl0Cell.className).toContain('bg-[#EFECE6]');
    expect(lvl0Cell.className).toContain('dark:bg-[#1E293B]');

    const lvl4Cell = grid.querySelector('[data-level="4"]') as HTMLElement;
    expect(lvl4Cell.className).toContain('bg-[#0F766E]');
    expect(lvl4Cell.className).toContain('dark:bg-[#2DD4BF]');

    // Streak & longest record with tabular-nums
    const curStreak = screen.getByTestId('heatmap-current-streak');
    const maxStreak = screen.getByTestId('heatmap-longest-streak');
    expect(curStreak.textContent).toBe('6 ngày');
    expect(maxStreak.textContent).toBe('14 ngày');
    expect(curStreak.className).toContain('tabular-nums');
    expect(maxStreak.className).toContain('tabular-nums');

    // Hover & mobile tap tooltip
    fireEvent.mouseEnter(targetCell);
    expect(screen.getByTestId('study-heatmap-tooltip').textContent).toBe(
      '26/11/2026: 45 phút • 32 câu luyện tập'
    );

    // Tap another cell on mobile
    const tapCell = grid.querySelector('[data-level="1"]') as HTMLElement;
    fireEvent.click(tapCell);
    expect(screen.getByTestId('study-heatmap-tooltip').textContent).toContain('10 phút • 5 câu luyện tập');
  });

  it('TargetScoreArc renders semi-circle SVG gauge, center score, target gap, and respects reduced motion', () => {
    document.documentElement.setAttribute('data-motion', 'reduced');
    render(<TargetScoreArc currentScore={65} targetScore={750} />);

    expect(screen.getByTestId('target-score-arc-current').textContent).toBe('65');
    expect(screen.getByTestId('target-score-arc-current').className).toContain('tabular-nums');
    expect(screen.getByText('TOEIC 750')).toBeTruthy();
    expect(screen.getByText('Còn +685 điểm để đạt mục tiêu')).toBeTruthy();

    const progressArc = screen.getByTestId('target-score-arc-progress');
    expect(progressArc.getAttribute('stroke-linecap')).toBe('round');
    const dashArray = Number(progressArc.getAttribute('stroke-dasharray'));
    const dashOffset = Number(progressArc.getAttribute('stroke-dashoffset'));
    expect(dashArray).toBeGreaterThan(250);
    // 65 / 750 = ~9% => dashOffset should immediately reflect ~91% remaining under reduced motion
    expect(dashOffset).toBeLessThan(dashArray);
  });

  it('SkillBalanceRadar renders ghost overlay + CTA when empty, and 5-axis polygon when populated', () => {
    const navSpy = vi.fn();
    const { rerender } = render(<SkillBalanceRadar values={{}} onNavigate={navSpy} />);

    expect(screen.getByTestId('radar-ghost-polygon')).toBeTruthy();
    expect(screen.getByTestId('skill-radar-empty-overlay')).toBeTruthy();
    const ctaBtn = screen.getByRole('button', { name: /Làm bài đánh giá năng lực/i });
    fireEvent.click(ctaBtn);
    expect(navSpy).toHaveBeenCalledWith('/placement-test');

    rerender(
      <SkillBalanceRadar
        values={{ listening: 82, reading: 58, grammar: 76, vocabulary: 90, speed: 68 }}
        onNavigate={navSpy}
      />
    );
    expect(screen.getByTestId('radar-data-polygon')).toBeTruthy();
    expect(screen.queryByTestId('skill-radar-empty-overlay')).toBeNull();
    expect(screen.getByText('Cần bù: Reading')).toBeTruthy();
    expect(screen.getByText('82%')).toBeTruthy();
    expect(screen.getByText('58%')).toBeTruthy();
    expect(screen.getByText('68%')).toBeTruthy();
  });

  it('DashboardPage & StatisticsPage integrate StudyHeatmap, TargetScoreArc, and SkillBalanceRadar cleanly', async () => {
    let resolveDash!: (val: any) => void;
    vi.mocked(api.getDashboardOverview).mockImplementationOnce(
      () => new Promise((res) => { resolveDash = res; })
    );

    const { unmount: unmountDash } = render(<DashboardPage onNavigate={vi.fn()} />);
    expect(screen.getByTestId('dashboard-widget-skeleton-goal')).toBeTruthy();
    expect(screen.getByTestId('dashboard-widget-skeleton-heatmap')).toBeTruthy();

    resolveDash({
      greeting: 'Chào Minh An',
      subtitle: 'Hôm nay bạn muốn học gì?',
      current_goal: { current_score: 65, target_score: 750, progress_pct: 9 },
      daily_goal: { completed_minutes: 15, target_minutes: 45, remaining_minutes: 30 },
      streak: { days: 5, longest_streak: 11, active_today: true },
      study_heatmap: buildSample84Days(),
      skill_overview: { listening: 70, reading: 60, grammar: 75, vocabulary: 80 },
      weak_areas: [],
    });

    expect(await screen.findByTestId('target-score-arc')).toBeTruthy();
    expect(screen.getByText('Còn +685 điểm để đạt mục tiêu')).toBeTruthy();
    expect(screen.getByTestId('study-heatmap-card')).toBeTruthy();
    expect(screen.getByTestId('heatmap-longest-streak').textContent).toBe('11 ngày');
    unmountDash();

    vi.mocked(api.getStatisticsSummary).mockResolvedValueOnce({
      total_study_hours: 12.5,
      total_questions_completed: 240,
      overall_accuracy_pct: 78,
      streak_days: 5,
      longest_streak: 12,
      study_heatmap: buildSample84Days(),
      skill_radar: { listening: 80, reading: 62, grammar: 75, vocabulary: 85, speed: 70 },
      score_history: [],
      accuracy_by_part: [],
      study_time_week: [],
      weak_question_types: [],
    });
    vi.mocked(api.getStudyTimeBreakdown).mockResolvedValueOnce({ by_day: [], by_week: [], by_month: [] });
    vi.mocked(api.getWeeklyReport).mockResolvedValueOnce({ period: '7 ngày', ai_summary: 'Tốt', actionable_recommendations: [] });
    vi.mocked(api.getLearningInsights).mockResolvedValueOnce({ days: 30, minimum_unique: 20, recommendation: null, parts: [] });

    render(<StatisticsPage onNavigate={vi.fn()} />);
    await waitFor(() => expect(screen.getByTestId('study-heatmap-card')).toBeTruthy());
    expect(screen.getByTestId('skill-balance-radar-card')).toBeTruthy();
    expect(screen.getByTestId('radar-data-polygon')).toBeTruthy();
    expect(screen.getByText('Cần bù: Reading')).toBeTruthy();
  });
});
