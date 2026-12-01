// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
const mocks = vi.hoisted(() => ({
  getAnnouncementConfig: vi.fn(),
  saveAnnouncement: vi.fn(),
  deleteAnnouncement: vi.fn(),
  uploadAnnouncementImage: vi.fn(),
  getAdminMessages: vi.fn(),
  deleteAdminMessage: vi.fn(),
  replyAdminMessage: vi.fn(),
  getAdminEvents: vi.fn()
}));
vi.mock('../services/api', () => ({ api: mocks }));
import { AdminOperationsPanel } from './AdminOperationsPanel';
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
it('loads and saves a real announcement setting', async () => {
  mocks.getAnnouncementConfig.mockResolvedValue({ notice: { title: 'Lịch học', message: 'Thông tin mới', enabled: true } });
  mocks.saveAnnouncement.mockResolvedValue({});
  render(<AdminOperationsPanel module="notifications" />);
  await screen.findByDisplayValue('Lịch học');
  fireEvent.click(screen.getByRole('button', { name: 'Lưu thông báo' }));
  await waitFor(() => expect(mocks.saveAnnouncement).toHaveBeenCalledWith({ title: 'Lịch học', message: 'Thông tin mới', enabled: true }));
});
it('does not delete another user message when confirmation is cancelled', async () => {
  mocks.getAdminMessages.mockResolvedValue({ items: [{ id: 7, sender_id: 2, recipient_id: 3, sender_name: 'A', recipient_name: 'B', content: 'Nội dung thử', created_at: '2026-11-19T00:00:00Z' }], total: 1 });
  mocks.deleteAdminMessage.mockClear();
  vi.spyOn(window, 'confirm').mockReturnValue(false);
  render(<AdminOperationsPanel module="messages" />);
  fireEvent.click(await screen.findByRole('button', { name: 'Xóa tin nhắn' }));
  expect(mocks.deleteAdminMessage).not.toHaveBeenCalled();
});
it('shows a recoverable error for an unavailable system log', async () => {
  mocks.getAdminEvents.mockRejectedValue(new Error('offline'));
  render(<AdminOperationsPanel module="audit" />);
  expect((await screen.findByRole('alert')).textContent).toContain('Không tải được dữ liệu');
  expect(screen.getByRole('button', { name: 'Làm mới' })).toBeTruthy();
});
it('shows readable system history with actor and payment references', async () => {
  mocks.getAdminEvents.mockResolvedValue({ items: [{ action: 'ADMIN_MANUAL_APPROVE_PAYMENT', actor_id: 1, timestamp: '2026-11-19T00:00:00Z', resource: { payment_id: 42, amount: 99000 } }], total: 1 });
  render(<AdminOperationsPanel module="audit" />);
  expect(await screen.findByText('Duyệt thanh toán thủ công')).toBeTruthy();
  expect(screen.getByText('Mã đơn:')).toBeTruthy();
  expect(screen.getByText('42')).toBeTruthy();
  expect(screen.getByText('99000')).toBeTruthy();
});

it('supports editing, image URL, start/end time and deleting announcements', async () => {
  const sampleNotice = {
    id: 101,
    title: 'Khuyến mãi Tết',
    message: 'Giảm 50% học phí',
    image_url: 'https://example.com/banner.jpg',
    enabled: true,
    start_time: '2026-02-01T00:00:00',
    end_time: '2026-02-15T23:59:59'
  };
  mocks.getAnnouncementConfig.mockResolvedValue({
    notice: sampleNotice,
    notices: [sampleNotice]
  });
  mocks.saveAnnouncement.mockResolvedValue({ notices: [sampleNotice] });
  mocks.deleteAnnouncement.mockResolvedValue({ items: [] });
  vi.spyOn(window, 'confirm').mockReturnValue(true);

  render(<AdminOperationsPanel module="notifications" />);
  expect(await screen.findByDisplayValue('Khuyến mãi Tết')).toBeTruthy();
  expect(screen.getAllByText('Giảm 50% học phí').length).toBeGreaterThan(0);
  expect(screen.getAllByText('Xem thử PopUp thực tế').length).toBeGreaterThan(0);

  // Test Sửa
  fireEvent.click(screen.getByRole('button', { name: 'Sửa' }));
  expect(screen.getByDisplayValue('Khuyến mãi Tết')).toBeTruthy();

  // Test Xóa
  fireEvent.click(screen.getByRole('button', { name: 'Xóa' }));
  await waitFor(() => expect(mocks.deleteAnnouncement).toHaveBeenCalledWith(101));
});
