// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
const mocks = vi.hoisted(() => ({ getAdminMediaFiles: vi.fn(), getAdminRankings: vi.fn() }));
vi.mock('../services/api', () => ({ api: mocks }));
import { AdminCatalogPanel } from './AdminCatalogPanel';
afterEach(cleanup);
it('loads image previews and sends the media filter to the API', async () => {
  mocks.getAdminMediaFiles.mockResolvedValue({ items: [{ id: 'a', path: '/media/photo.png', url: '/media/photo.png', type: 'image', content_type: 'image/png', size: 1024 }], total: 1 });
  render(<AdminCatalogPanel module="media" />);
  const image = await screen.findByRole('img', { name: 'photo.png' });
  expect(screen.getByTitle('/media/photo.png').textContent).toBe('photo.png');
  expect(screen.queryByRole('combobox', { name: 'Loại tệp' })).toBeNull();
  fireEvent.error(image);
  expect(screen.getByText('Không tải được tệp xem trước.')).toBeTruthy();
  fireEvent.click(screen.getByRole('tab', { name: 'Âm thanh' }));
  await waitFor(() => expect(mocks.getAdminMediaFiles).toHaveBeenLastCalledWith(1, 12, '', 'audio', 'newest'));
});
it('renders the stored ranking data and changes ranking criteria with excludeAdmins toggle', async () => {
  mocks.getAdminRankings.mockResolvedValue({ items: [{ id: 7, rank: 1, full_name: 'Học viên thật', exp_points: 90, current_score: 650, streak_days: 3, questions_count: 9 }], total: 1 });
  render(<AdminCatalogPanel module="leaderboard" />);
  expect((await screen.findAllByText('Học viên thật')).length).toBeGreaterThanOrEqual(1);
  expect(screen.getAllByText('650').length).toBeGreaterThanOrEqual(1);
  fireEvent.change(screen.getByRole('combobox', { name: 'Tiêu chí xếp hạng' }), { target: { value: 'streak' } });
  await waitFor(() => expect(mocks.getAdminRankings).toHaveBeenLastCalledWith(1, 12, '', 'streak', true));
  fireEvent.click(screen.getByRole('checkbox', { name: /Ẩn tài khoản Quản trị viên/i }));
  await waitFor(() => expect(mocks.getAdminRankings).toHaveBeenLastCalledWith(1, 12, '', 'streak', false));
});
it('shows retry when loading fails', async () => {
  mocks.getAdminMediaFiles.mockRejectedValueOnce(new Error('offline'));
  render(<AdminCatalogPanel module="media" />);
  expect((await screen.findByRole('alert')).textContent).toContain('Không tải được dữ liệu');
  expect(screen.getByRole('button', { name: 'Làm mới' })).toBeTruthy();
});
