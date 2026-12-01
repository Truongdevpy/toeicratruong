// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DashboardPage } from './DashboardPage';
import { api } from '../services/api';

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 7 } }) }));
vi.mock('../services/api', () => ({ api: { getDashboardOverview: vi.fn() } }));

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

it('shows a retry action after dashboard loading fails', async () => {
  vi.mocked(api.getDashboardOverview).mockRejectedValueOnce(new Error('offline'));
  vi.mocked(api.getDashboardOverview).mockResolvedValueOnce({
    greeting: 'Xin chào',
    subtitle: 'Tiếp tục học',
    current_goal: { current_score: 700, target_score: 850, progress_pct: 82 },
    daily_goal: { completed_minutes: 10, target_minutes: 45, remaining_minutes: 35 },
    skill_overview: { listening: 50, reading: 60, grammar: 70, vocabulary: 80 },
    weak_areas: [],
  });

  render(<DashboardPage onNavigate={vi.fn()} />);
  expect(await screen.findByRole('alert')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /Thử lại/i }));
  expect(await screen.findByText('Xin chào')).toBeTruthy();
  expect(screen.getByText('TOEIC 850')).toBeTruthy();
});
