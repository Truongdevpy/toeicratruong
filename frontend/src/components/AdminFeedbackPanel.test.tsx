// @vitest-environment jsdom
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { AdminFeedbackPanel } from './AdminFeedbackPanel';
import { api } from '../services/api';

vi.mock('../services/api', () => ({
  api: {
    getAdminFeedbacks: vi.fn(),
    updateAdminFeedback: vi.fn(),
    deleteAdminFeedback: vi.fn(),
  },
}));

describe('AdminFeedbackPanel component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('loads and renders feedback items and stats', async () => {
    vi.mocked(api.getAdminFeedbacks).mockResolvedValueOnce({
      items: [
        {
          id: 101,
          user_id: 1,
          user_name: 'Nguyễn Văn Học',
          user_email: 'hoc@example.com',
          category: 'suggestion',
          rating: 5,
          title: 'Thêm bài tập ngữ pháp',
          content: 'Cần thêm nhiều câu hỏi ngữ pháp Part 5 về thì hiện tại hoàn thành.',
          status: 'pending',
          admin_note: 'Đang xem xét',
          created_at: '2026-11-23T10:00:00',
          is_vip: true,
        },
      ],
      total: 1,
      page: 1,
      size: 10,
      stats: {
        total: 1,
        pending: 1,
        processing: 0,
        resolved: 0,
        average_rating: 5.0,
      },
    });

    render(<AdminFeedbackPanel />);

    expect(await screen.findByText('Phản hồi & Góp ý học viên')).toBeTruthy();
    expect(await screen.findByText('Nguyễn Văn Học')).toBeTruthy();
    expect(screen.getByText('VIP Pro')).toBeTruthy();
    expect(screen.getByText('Thêm bài tập ngữ pháp')).toBeTruthy();
    expect(screen.getByText(/Cần thêm nhiều câu hỏi ngữ pháp Part 5/i)).toBeTruthy();
  });

  it('shows verified roles and qualifies legacy contact matches', async () => {
    vi.mocked(api.getAdminFeedbacks).mockResolvedValueOnce({
      items: [
        { id: 1, user_id: 1, user_role: 'admin', is_vip: true, user_name: 'Quản trị viên Hệ thống' },
        { id: 2, user_id: 2, user_role: 'student', user_name: 'Nguyễn Văn A' },
        { id: 3, user_id: null, contact_role: 'admin', user_name: 'Liên hệ cũ' },
      ],
      total: 3,
      page: 1,
      size: 10,
      stats: { total: 3, pending: 2, processing: 0, resolved: 1, average_rating: 4 },
    });
    const onPendingCountChange = vi.fn();
    render(<AdminFeedbackPanel onPendingCountChange={onPendingCountChange} />);

    expect(await screen.findByText('Quản trị viên Hệ thống')).toBeTruthy();
    expect(screen.queryByText('Khách')).toBeNull();
    expect(screen.getByText('Học viên')).toBeTruthy();
    expect(screen.getByText('· Email chưa xác minh')).toBeTruthy();
    expect(screen.getByTestId('feedback-kpis').classList.contains('grid-cols-2')).toBe(true);
    expect(onPendingCountChange).toHaveBeenCalledWith(2);
  });

  it('updates feedback status via dropdown', async () => {
    vi.mocked(api.getAdminFeedbacks).mockResolvedValueOnce({
      items: [
        {
          id: 102,
          user_id: null,
          user_name: 'Khách',
          user_email: 'guest@example.com',
          category: 'bug',
          rating: 3,
          title: 'Lỗi phát audio',
          content: 'Audio câu 5 bị giật',
          status: 'pending',
          admin_note: '',
          created_at: '2026-11-23T11:00:00',
          is_vip: false,
        },
      ],
      total: 1,
      page: 1,
      size: 10,
      stats: {
        total: 1,
        pending: 1,
        processing: 0,
        resolved: 0,
        average_rating: 3.0,
      },
    });

    vi.mocked(api.updateAdminFeedback).mockResolvedValueOnce({
      status: 'success',
      message: 'OK',
      feedback: { id: 102, status: 'resolved' },
    });

    render(<AdminFeedbackPanel />);

    await screen.findByText('Lỗi phát audio');

    const select = screen.getByDisplayValue('Chờ xử lý') as HTMLSelectElement;
    fireEvent.change(select, { target: { value: 'resolved' } });

    await waitFor(() => {
      expect(api.updateAdminFeedback).toHaveBeenCalledWith(102, { status: 'resolved' });
    });
  });
});
