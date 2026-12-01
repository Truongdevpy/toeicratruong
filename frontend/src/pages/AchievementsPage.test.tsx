// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { AchievementsPage } from './AchievementsPage';
import { api } from '../services/api';

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 9 } }) }));
vi.mock('../services/api', () => ({ api: { getAchievements: vi.fn() } }));

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

it('shows a retry state instead of fabricated achievement progress after a failed request', async () => {
  vi.mocked(api.getAchievements).mockRejectedValueOnce(new Error('offline'));
  vi.mocked(api.getAchievements).mockResolvedValueOnce({ achievements: [] });

  render(<AchievementsPage onNavigate={vi.fn()} />);
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.queryByText('Chiến binh 3 ngày')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /Thử lại/i }));
  expect(await screen.findByText('Chưa có huy hiệu nào để hiển thị.')).toBeTruthy();
});
