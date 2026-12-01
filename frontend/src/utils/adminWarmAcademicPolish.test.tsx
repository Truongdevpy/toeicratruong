// @ts-nocheck
// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const apiMocks = vi.hoisted(() => ({
  getAdminMetrics: vi.fn(),
  getAIReviewQueue: vi.fn(),
  getAdminReviews: vi.fn(),
  getAdminControl: vi.fn(),
  getAdminMediaFiles: vi.fn(),
  getAdminRankings: vi.fn(),
  getAdminCoupons: vi.fn(),
  getAnnouncementConfig: vi.fn(),
  getAdminFeedbacks: vi.fn(),
  getAdminUsers: vi.fn(),
  adminGetTests: vi.fn(),
  getAdminAIProviders: vi.fn(),
  getAdminGeminiKeys: vi.fn(),
  getAdminStudyGroups: vi.fn(),
  getAdminPoolStats: vi.fn(),
  getAdminRevenue: vi.fn(),
  getAdminBanking: vi.fn(),
}));

vi.mock('../services/api', () => ({
  api: apiMocks,
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 1, full_name: 'Admin Root', role: 'admin' },
    logout: vi.fn(),
  }),
}));

vi.mock('../components/AdminBankingCard', () => ({
  AdminBankingCard: () => null,
}));

import { AdminOperationsPanel } from '../components/AdminOperationsPanel';
import { AdminControlPanel } from '../components/AdminControlPanel';
import { AdminCouponsPanel } from '../components/AdminCouponsPanel';
import { Pagination } from '../components/common/Pagination';
import { AdminPage } from '../pages/AdminPage';
import { clearSwrCache } from './swrCache';

describe('Admin Panel Warm Academic Polish, Duplicate Tab Removal & Table Responsive Fixes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearSwrCache();
    apiMocks.getAdminMetrics.mockResolvedValue({
      total_users: 8,
      total_questions: 4250,
      total_vocab_words: 300,
      total_grammar_topics: 24,
      pending_ai_reviews: 13,
    });
    apiMocks.getAdminReviews.mockResolvedValue({ items: [], total: 0 });
    apiMocks.getAIReviewQueue.mockResolvedValue({ items: [], total: 0 });
    apiMocks.getAdminStudyGroups.mockResolvedValue({ groups: [], total: 6 });
    apiMocks.getAdminControl.mockResolvedValue({
      items: [
        {
          id: 9,
          user_id: 2,
          category: 'Hỏi đáp',
          title: 'Bài viết test',
          comments_count: 3,
          created_at: '2026-11-21T16:39:47.110227Z',
        },
      ],
      total: 1,
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('1. Sidebar replaces Warm Academic Console with Hệ thống quản trị and adds sub-tabs fade wrapper', async () => {
    window.history.replaceState({}, '', '/admin?tab=queue');
    render(<AdminPage onNavigate={vi.fn()} />);

    expect(await screen.findByText('Hệ thống quản trị')).toBeTruthy();
    expect(screen.queryByText('Warm Academic Console')).toBeNull();
    const subtabs = screen.getByTestId('admin-subtabs');
    expect(subtabs.className).toContain('pr-6');
    expect(screen.getByTestId('admin-subtabs-fade')).toBeTruthy();
  });

  it('shows a pending feedback badge and hides zero or informational sidebar badges', async () => {
    apiMocks.getAdminMetrics.mockResolvedValueOnce({ pending_ai_reviews: 0, pending_feedbacks: 2 });
    window.history.replaceState({}, '', '/admin?tab=queue');
    render(<AdminPage onNavigate={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Mở menu quản trị' }));
    const nav = within(screen.getByRole('navigation', { name: 'Công cụ điều hành' }));
    const feedbackButton = nav.getByRole('button', { name: /Góp ý & Báo lỗi/ });
    await waitFor(() => expect(within(feedbackButton).getByText('2')).toBeTruthy());
    expect(screen.getByRole('button', { name: 'Hệ thống & AI' })).toBeTruthy();
    expect(screen.queryByTestId('subtab-badge-queue')).toBeNull();
  });

  it('displays the Vietnamese plan label and preserves plan IDs in the coupon editor', async () => {
    apiMocks.getAdminCoupons.mockResolvedValueOnce({
      coupons: [{ id: 1, code: 'SALE20', discount_type: 'percent', discount_value: 20, is_active: true,
        applicable_plans: 'VIP 6 Tháng', applicable_plan_ids: ['vip_quarterly', 'vip_6m'], end_date_input: '2026-12-31' }],
      stats: { total_used: 541, unlinked_uses: 540, total_revenue: 399200, total_discount: 99800 },
    });
    render(<AdminCouponsPanel />);
    expect(await screen.findByText('399.200 đ')).toBeTruthy();
    expect(screen.getByText('99.800 đ')).toBeTruthy();
    expect(screen.getByText(/540 lượt cũ thiếu giao dịch/)).toBeTruthy();
    expect(screen.getAllByText('VIP 6 Tháng').length).toBeGreaterThan(0);
    expect(screen.getByTestId('coupons-kpis').classList.contains('grid-cols-2')).toBe(true);
    fireEvent.click(screen.getAllByRole('button', { name: 'Sửa' })[0]);
    expect(screen.getByDisplayValue('vip_quarterly, vip_6m')).toBeTruthy();
    expect(screen.getByDisplayValue('2026-12-31')).toBeTruthy();
  });

  it('2. AdminOperationsPanel removes duplicate notification/ads inner tabs and displays XEM TRƯỚC GIAO DIỆN + soft image error fallback', async () => {
    apiMocks.getAnnouncementConfig.mockResolvedValue({
      notice: { id: 1, title: 'TB', message: 'Noi dung', image_url: 'https://bad.invalid/img.png', enabled: true },
      notices: [{ id: 1, title: 'TB', message: 'Noi dung', image_url: 'https://bad.invalid/img.png', enabled: true }],
    });
    render(<AdminOperationsPanel module="notifications" />);

    const previewImg = await screen.findByAltText('Ảnh thông báo preview');
    expect(screen.queryByRole('button', { name: /Thông báo Popup website/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Banner quảng cáo & Đối tác/i })).toBeNull();
    expect(screen.getByText('XEM TRƯỚC GIAO DIỆN')).toBeTruthy();
    expect(previewImg.classList.contains('aspect-[16/7]')).toBe(true);

    const saveBtn = screen.getByRole('button', { name: 'Cập nhật thông báo' });
    expect(saveBtn.className).toContain('bg-[#1E3A8A]');
    expect(saveBtn.className).toContain('rounded-lg');

    fireEvent.error(previewImg);
    const fallback = await screen.findByTestId('notice-image-error-fallback');
    expect(fallback.textContent).toContain('Không thể tải ảnh từ URL này (có thể bị chặn hotlink) — hãy tải ảnh trực tiếp từ máy');
    fireEvent.change(screen.getByRole('textbox', { name: 'URL ảnh thông báo' }), { target: { value: '/avatars/banner.webp' } });
    expect(screen.getByAltText('Ảnh thông báo preview').getAttribute('src')).toBe('/avatars/banner.webp');
    expect(screen.queryByTestId('notice-image-error-fallback')).toBeNull();
  });

  it('renders paid orders for both dashboard time ranges and lets the admin retry a missing series', async () => {
    const day = { date: '2026-11-25', label: '25/11', revenue: 5382000, orders: 18 };
    apiMocks.getAdminControl.mockResolvedValueOnce({ metrics: {} }).mockResolvedValueOnce({
      metrics: {},
      time_series: { days_7: [day], days_30: [{ ...day, date: '2026-11-01', label: '01/11', revenue: 50135200, orders: 165 }, day] },
    });
    render(<AdminControlPanel module="dashboard" />);

    expect(await screen.findByText('Không tải được số liệu doanh thu.')).toBeTruthy();
    expect(screen.queryByText('0 đ · 0 đơn thành công')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Thử tải biểu đồ' }));
    expect(await screen.findByText('5.382.000 đ · 18 đơn thành công')).toBeTruthy();
    const chart = screen.getByRole('img', { name: 'Biểu đồ xu hướng doanh thu' });
    expect(chart.querySelectorAll('rect')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: '30 ngày' }));
    expect(screen.getByText('55.517.200 đ · 183 đơn thành công')).toBeTruthy();
  });

  it('3. AdminCouponsPanel & AdminPage Users/AI use Deep Indigo #1E3A8A, rounded-lg/rounded-md and no #2563EB', async () => {
    apiMocks.getAdminCoupons.mockResolvedValue({
      coupons: [{ id: 1, code: 'SALE20', discount_type: 'percent', discount_value: 20, is_active: true }],
      stats: { total_active: 1, total_used: 0, total_revenue: '0đ', total_discount: '0đ' },
    });
    const couponsView = render(<AdminCouponsPanel />);
    const createBtn = await screen.findByRole('button', { name: /Tạo mã giảm giá/i });
    expect(createBtn.className).toContain('bg-[#1E3A8A]');
    expect(createBtn.className).toContain('rounded-lg');
    const actionTh = within(screen.getByTestId('coupons-table')).getByText('HÀNH ĐỘNG');
    expect(actionTh.className).toContain('sticky');
    expect(actionTh.className).toContain('right-0');
    couponsView.unmount();

    window.history.replaceState({}, '', '/admin?tab=users');
    apiMocks.getAdminUsers.mockResolvedValue({
      users: [{ id: 2, full_name: 'Nguyễn Văn A', email: 'a@example.com', role: 'vip', is_active: true }],
      total: 1,
      role_counts: { vip: 1, student: 0, admin: 0 },
    });
    const usersView = render(<AdminPage onNavigate={vi.fn()} />);
    const addStudentBtn = await screen.findByRole('button', { name: /Thêm học viên/i });
    expect(addStudentBtn.className).toContain('bg-[#1E3A8A]');
    expect(addStudentBtn.className).toContain('rounded-lg');
    const allRoleBtn = screen.getByRole('button', { name: 'Tất cả' });
    expect(allRoleBtn.className).toContain('bg-[#1E3A8A]');
    usersView.unmount();

    window.history.replaceState({}, '', '/admin?tab=gemini');
    apiMocks.getAdminGeminiKeys.mockResolvedValue({ keys: [] });
    apiMocks.getAdminAIProviders.mockResolvedValue({
      primary_provider: 'gemini',
      providers: {
        gemini: { models: ['gemini-3.1-flash-lite'], active_model: 'gemini-3.1-flash-lite', keys_count: 1, keys: [] },
      },
    });
    render(<AdminPage onNavigate={vi.fn()} />);
    const addKeyBtn = await screen.findByRole('button', { name: /Thêm Key vào Pool/i });
    expect(addKeyBtn.className).toContain('bg-[#1E3A8A]');
    const testBtn = screen.getByRole('button', { name: /Kiểm tra kết nối Google Gemini/i });
    expect(testBtn.className).toContain('text-[#B45309]');
    expect(testBtn.className).not.toContain('bg-amber-500');

    const opsSrc = readFileSync(resolve(process.cwd(), 'src/components/AdminOperationsPanel.tsx'), 'utf8');
    const couponsSrc = readFileSync(resolve(process.cwd(), 'src/components/AdminCouponsPanel.tsx'), 'utf8');
    const adminSrc = readFileSync(resolve(process.cwd(), 'src/pages/AdminPage.tsx'), 'utf8');
    expect(opsSrc).not.toContain('#2563EB');
    expect(couponsSrc).not.toContain('#2563EB');
    expect(adminSrc).not.toContain('#2563EB');
    expect(adminSrc).not.toContain('Warm Academic Console');
  });

  it('4. AdminControlPanel formats ISO timestamps to DD/MM/YYYY HH:mm with tabular-nums and Pagination wraps cleanly on Mobile', async () => {
    render(<AdminControlPanel module="community" />);
    const table = await screen.findByRole('table');
    const cell = within(table).getByText(/21\/11\/2026 \d{2}:39/);
    expect(cell.className).toContain('tabular-nums');
    expect(cell.textContent).not.toContain('T16:39:47');

    const { container } = render(
      <Pagination
        currentPage={1}
        totalPages={3}
        totalItems={36}
        pageSize={12}
        onPageChange={vi.fn()}
        onPageSizeChange={vi.fn()}
      />
    );
    const rootDiv = container.firstElementChild as HTMLElement;
    expect(rootDiv.className).toContain('flex-wrap');
    expect(rootDiv.className).toContain('justify-between');
  });

  it('5. Tests & Part keeps skeleton until loaded, syncs header count, and sticks THAO TÁC column on Tablet', async () => {
    window.history.replaceState({}, '', '/admin?tab=tests');
    let resolveTests!: (value: any) => void;
    apiMocks.adminGetTests.mockImplementationOnce(
      () =>
        new Promise((res) => {
          resolveTests = res;
        })
    );

    render(<AdminPage onNavigate={vi.fn()} />);
    expect(screen.getByTestId('admin-tests-skeleton')).toBeTruthy();
    expect(screen.queryByText('Không tìm thấy đề thi nào.')).toBeNull();
    expect(screen.queryByText(/Danh sách đề thi \(0\)/)).toBeNull();

    await act(async () => {
      resolveTests({
        total: 12,
        stats: { total: 12, active_mock: 5, practice_only: 4, audio_pending: 2, missing_file: 1 },
        tests: [{ id: 'ets-2026-1', name: 'ETS 2026 Test 1', status: 'active_mock', test_type: 'lr_full', total_questions: 200, duration_minutes: 120, year: 2026 }],
      });
    });

    await waitFor(() => {
      expect(screen.queryByTestId('admin-tests-skeleton')).toBeNull();
    });
    expect(screen.getByText(/Danh sách đề thi/)).toBeTruthy();
    expect(screen.getByText('(12)')).toBeTruthy();

    const actionHeader = screen.getByRole('columnheader', { name: 'Thao tác' });
    expect(actionHeader.className).toContain('sticky');
    expect(actionHeader.className).toContain('right-0');
    expect(actionHeader.className).toContain('px-3');
  });
});
