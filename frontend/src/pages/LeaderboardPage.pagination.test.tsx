// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SettingsProvider } from '../context/SettingsContext';
import { api } from '../services/api';
import type { LeaderboardEntry } from '../types';
import { clearSwrCache } from '../utils/swrCache';
import { LeaderboardPage } from './LeaderboardPage';

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: null }) }));
vi.mock('../services/api', () => ({ api: { getLeaderboard: vi.fn() } }));

function renderRankings(count: number) {
  const entries: LeaderboardEntry[] = Array.from({ length: count }, (_, index) => ({
    id: index + 1,
    rank: index + 1,
    full_name: `Học viên ${index + 1}`,
    avatar_url: '',
    school_or_org: 'TOEIC',
    current_score: 500,
    target_score: 750,
    streak_days: 1,
    questions_count: 10,
    exp_points: 100,
    score_growth: 0,
    accuracy_pct: 50,
    badge: 'Thành viên mới',
    cheer_count: 0,
    rank_change: 0,
    primary_value: '500 điểm',
    primary_num: 500,
    is_me: false,
  }));
  vi.mocked(api.getLeaderboard).mockResolvedValue({
    category: 'score', period: 'weekly', period_label: 'Tuần này', reset_countdown: '',
    league: 'all', total_participants: count,
    podium: entries.slice(0, 3), rankings: entries.slice(3), my_rank: null,
    summary: {
      total_participants: count, average_score: 500, highest_streak: 1,
      total_questions_completed: count * 10, reward_headline: '',
    },
    leagues: [],
  });
  render(<SettingsProvider><LeaderboardPage onNavigate={vi.fn()} /></SettingsProvider>);
}

async function findTableBody() {
  const table = await screen.findByRole('table');
  return within(table).getAllByRole('rowgroup')[1];
}

afterEach(() => {
  cleanup();
  clearSwrCache('leaderboard:');
});

describe('LeaderboardPage page size', () => {
  it('keeps the page-size choices visible when all four detail rows fit on one page', async () => {
    renderRankings(7);
    expect(within(await findTableBody()).getAllByRole('row')).toHaveLength(4);
    const selector = screen.getByRole('combobox');
    expect(within(selector).getAllByRole('option').map((option) => option.textContent)).toEqual(['15', '30', '50', '100', '200', 'Tất cả']);
    fireEvent.change(selector, { target: { value: '50' } });
    expect(screen.getByText(/Đang xem hạng #4 – #7/)).toBeTruthy();
  });

  it('changes the number of rows and resets to page one when the size changes', async () => {
    renderRankings(37);
    const body = within(await findTableBody());
    const selector = screen.getByRole('combobox');
    expect(within(selector).getAllByRole('option').map((option) => option.textContent)).toEqual(['15', '30', '50', '100', '200', 'Tất cả']);
    expect(body.getAllByRole('row')).toHaveLength(15);

    fireEvent.click(screen.getByTitle('Trang tiếp theo'));
    expect(screen.getByText(/Đang xem hạng #19 – #33/)).toBeTruthy();

    fireEvent.change(selector, { target: { value: '30' } });
    expect(body.getAllByRole('row')).toHaveLength(30);
    expect(screen.getByText(/Đang xem hạng #4 – #33/)).toBeTruthy();

    fireEvent.change(selector, { target: { value: 'all' } });
    expect(body.getAllByRole('row')).toHaveLength(34);
    expect(screen.getByText(/Đang xem hạng #4 – #37/)).toBeTruthy();
  });

  it('shows learners in the table if there are too few for a podium', async () => {
    renderRankings(2);
    expect(within(await findTableBody()).getAllByRole('row')).toHaveLength(2);
    expect(screen.getByText(/Đang xem hạng #1 – #2/)).toBeTruthy();
  });
});
