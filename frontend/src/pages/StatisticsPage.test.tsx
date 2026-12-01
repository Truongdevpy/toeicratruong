// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { StatisticsPage } from './StatisticsPage';
import { api } from '../services/api';
const auth = vi.hoisted(() => ({ user: { id: 1 } as { id: number } | null, profile: null }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../services/api', () => ({ api: { getStatisticsSummary: vi.fn(), getStudyTimeBreakdown: vi.fn(), getWeeklyReport: vi.fn(), getLearningInsights: vi.fn(), getPracticeByPart: vi.fn() } }));
const empty = { total_study_hours: 0, total_questions_completed: 0, overall_accuracy_pct: 0, score_history: [], study_time_week: [] };
beforeEach(() => {
  auth.user = { id: 1 }; vi.resetAllMocks();
  vi.mocked(api.getStatisticsSummary).mockResolvedValue(empty);
  vi.mocked(api.getStudyTimeBreakdown).mockResolvedValue({ by_day: [], by_week: [], by_month: [] });
  vi.mocked(api.getWeeklyReport).mockResolvedValue({ period: '7 ngày', ai_summary: 'Chưa có hoạt động.', actionable_recommendations: [] });
  vi.mocked(api.getLearningInsights).mockResolvedValue({ days: 30, minimum_unique: 20, recommendation: null, parts: Array.from({ length: 7 }, (_, i) => ({ part: i+1, accuracy: null, first_accuracy: null, total_attempts: 0, unique_questions: 0, evidence: 'none' })) });
});
afterEach(cleanup);
it('shows missing data rather than sample achievements and requests the selected window', async () => {
  render(<StatisticsPage onNavigate={vi.fn()} />);
  await screen.findByText('Chưa có bài full L/R');
  expect(screen.queryByText(/24.5|840|195 Điểm|45 điểm|55 phút/)).toBeNull();
  await screen.findByText('Part 1');
  expect((await screen.findAllByText('Chưa luyện')).length).toBeGreaterThanOrEqual(7);
  fireEvent.change(screen.getByLabelText('Khoảng thời gian thống kê'), { target: { value: '7' } });
  expect(api.getLearningInsights).toHaveBeenLastCalledWith(7);
});
it('distinguishes failed summary from an empty account and supports retry', async () => {
  vi.mocked(api.getStatisticsSummary).mockRejectedValueOnce(new Error('offline'));
  render(<StatisticsPage onNavigate={vi.fn()} />);
  await screen.findByRole('alert');
  expect(screen.queryByText('Chưa có bài full L/R')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
  await screen.findByText('Chưa có bài full L/R');
});
it('does not show prior account data after switching users', async () => {
  vi.mocked(api.getStatisticsSummary).mockResolvedValueOnce({ ...empty, score_history: [{ score: 555, date: '2026-11-20T00:00:00Z' }] });
  const view = render(<StatisticsPage onNavigate={vi.fn()} />);
  await screen.findAllByText('555');
  auth.user = { id: 2 }; view.rerender(<StatisticsPage onNavigate={vi.fn()} />);
  await screen.findByText('Chưa có bài full L/R');
  expect(screen.queryByText('555')).toBeNull();
});
