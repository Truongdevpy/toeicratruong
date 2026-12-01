// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const apiMocks = vi.hoisted(() => ({
  getAdminMetrics: vi.fn(),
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

import { AdminControlPanel } from '../components/AdminControlPanel';
import { AdminCatalogPanel } from '../components/AdminCatalogPanel';
import { AdminCouponsPanel } from '../components/AdminCouponsPanel';
import { AdminOperationsPanel } from '../components/AdminOperationsPanel';
import { AdminFeedbackPanel } from '../components/AdminFeedbackPanel';
import { CustomAudioPlayer } from '../components/common/CustomAudioPlayer';
import { Pagination } from '../components/common/Pagination';
import { AdminPage } from '../pages/AdminPage';

describe('Admin Deep Optimization, Data Accuracy & Responsive Regressions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiMocks.getAdminMetrics.mockResolvedValue({
      total_users: 8,
      total_questions: 4250,
      total_vocab_words: 300,
      total_grammar_topics: 24,
      pending_ai_reviews: 13,
    });
    apiMocks.getAdminReviews.mockResolvedValue({ items: [], total: 0 });
    apiMocks.getAdminStudyGroups.mockResolvedValue({ groups: [], total: 6 });
    apiMocks.getAdminControl.mockResolvedValue({
      metrics: {
        total_users: 8,
        active_accounts: 8,
        new_users_30d: 4,
        vip_accounts: 2,
        groups: 6,
        posts: 11,
        pending_ai: 13,
        test_attempts: 1,
        question_attempts: 1119,
        completed_revenue: 97498200,
      },
      time_series: {
        days_7: [
          { date: '2026-11-21', label: '21/11', revenue: 13854200, orders: 46 },
          { date: '2026-11-22', label: '22/11', revenue: 2691000, orders: 9 },
          { date: '2026-11-23', label: '23/11', revenue: 5783000, orders: 17 },
          { date: '2026-11-24', label: '24/11', revenue: 12558000, orders: 42 },
          { date: '2026-11-25', label: '25/11', revenue: 5382000, orders: 18 },
          { date: '2026-11-26', label: '26/11', revenue: 0, orders: 0 },
          { date: '2026-11-27', label: '27/11', revenue: 0, orders: 0 },
        ],
        days_30: [],
      },
      learning_breakdown: {
        questions: 4250,
        vocab_words: 300,
        grammar_topics: 24,
      },
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('Section 1: removes duplicate Trung tâm điều hành heading in AdminControlPanel and deduplicates bottom summary strip', async () => {
    render(<AdminControlPanel module="dashboard" />);
    const strip = await screen.findByTestId('admin-secondary-metrics-strip');
    expect(screen.queryByRole('heading', { name: 'Trung tâm điều hành' })).toBeNull();
    expect(within(strip).getByText('Tổng tài khoản')).toBeTruthy();
    expect(within(strip).getByText('Nhóm học')).toBeTruthy();
    expect(within(strip).getByText('Bài cộng đồng')).toBeTruthy();
    expect(within(strip).queryByText('Câu hỏi đã lưu')).toBeNull();
    expect(within(strip).queryByText('Từ vựng đã lưu')).toBeNull();
    expect(screen.getByText(/40\.268\.200 đ · 132 đơn thành công/)).toBeTruthy();
  });

  it('Section 2.1: CustomAudioPlayer compact uses cycle speed button and Media Library has quick filter tabs', async () => {
    const onSpeedChange = vi.fn();
    const { unmount } = render(
      <CustomAudioPlayer
        src="/media/audio/part1.mp3"
        compact
        playbackSpeed={1.0}
        onSpeedChange={onSpeedChange}
      />
    );
    const cycleBtn = screen.getByTestId('audio-speed-cycle-btn');
    expect(cycleBtn.textContent).toContain('1.0x');
    fireEvent.click(cycleBtn);
    expect(onSpeedChange).toHaveBeenCalledWith(1.25);
    unmount();

    apiMocks.getAdminMediaFiles.mockResolvedValue({
      items: [
        { path: '/media/audio/test.mp3', url: '/media/audio/test.mp3', type: 'audio', content_type: 'audio/mpeg', size: 12000 },
      ],
      total: 1,
    });
    render(<AdminCatalogPanel module="media" />);
    const tabs = await screen.findByTestId('media-quick-filter-tabs');
    expect(within(tabs).getByRole('tab', { name: 'Tất cả' })).toBeTruthy();
    expect(within(tabs).getByRole('tab', { name: 'Hình ảnh' })).toBeTruthy();
    const audioTab = within(tabs).getByRole('tab', { name: 'Âm thanh' });
    fireEvent.click(audioTab);
    await waitFor(() => {
      expect(apiMocks.getAdminMediaFiles).toHaveBeenCalledWith(1, 12, '', 'audio', 'newest');
    });
  });

  it('Section 2.2: Tests toolbar has primary solid Tạo đề thi mới, outline Thêm câu hỏi, min-w-[220px] search, and no redundant Tìm button', async () => {
    window.history.replaceState({}, '', '/admin?tab=tests');
    apiMocks.adminGetTests.mockResolvedValue({
      tests: [{ id: 't1', name: 'ETS Test 1', status: 'active_mock', status_label: 'Đang mở thi thử', total_questions: 200, duration_minutes: 120 }],
      total: 1,
      stats: { total: 1, active_mock: 1, practice_only: 0, audio_pending: 0, missing_file: 0 },
    });
    render(<AdminPage onNavigate={vi.fn()} />);

    const toolbar = await screen.findByTestId('admin-tests-toolbar');
    const createBtn = within(toolbar).getByRole('button', { name: /Tạo đề thi mới/i });
    const addQBtn = within(toolbar).getByRole('button', { name: /Thêm câu hỏi/i });
    expect(createBtn.className).toContain('bg-[#1E3A8A]');
    expect(addQBtn.className).toContain('border-[#1E3A8A]');
    expect(within(toolbar).queryByRole('button', { name: 'Tìm' })).toBeNull();
    const searchInput = within(toolbar).getByPlaceholderText('Tìm đề thi theo tên, ID...');
    expect(searchInput.parentElement?.className).toContain('min-w-[220px]');
  });

  it('Section 2.3 & 2.4: Coupons table uses sticky HÀNH ĐỘNG column and Pagination keeps Hiển thị: nowrap', async () => {
    apiMocks.getAdminCoupons.mockResolvedValue({
      coupons: [{ id: 1, code: 'SALE20', discount_type: 'percent', discount_value: 20, is_active: true }],
      stats: { total_active: 1, total_used: 0, total_revenue: '0đ', total_discount: '0đ' },
    });
    render(<AdminCouponsPanel />);
    const table = await screen.findByTestId('coupons-table');
    const actionHeader = within(table).getByText('HÀNH ĐỘNG');
    expect(actionHeader.className).toContain('sticky');
    expect(actionHeader.className).toContain('right-0');

    const { container } = render(
      <Pagination currentPage={1} totalPages={3} totalItems={30} pageSize={10} onPageChange={vi.fn()} onPageSizeChange={vi.fn()} />
    );
    const labelSpan = Array.from(container.querySelectorAll('span')).find((el) => el.textContent === 'Hiển thị:');
    expect(labelSpan?.className).toContain('whitespace-nowrap');
  });

  it('Section 3.1 & 3.2: Deduplicates Xem thử PopUp thực tế, sets image fallback text, and aligns Gemini models/badges', async () => {
    apiMocks.getAnnouncementConfig.mockResolvedValue({
      notice: { id: 1, title: 'TB', message: 'Noi dung', image_url: 'https://bad.invalid/img.png', enabled: true },
      notices: [{ id: 1, title: 'TB', message: 'Noi dung', image_url: 'https://bad.invalid/img.png', enabled: true }],
    });
    const { unmount } = render(<AdminOperationsPanel module="notifications" />);
    const previewImg = await screen.findByAltText('Ảnh thông báo preview');
    expect(screen.getAllByRole('button', { name: 'Xem thử PopUp thực tế' })).toHaveLength(1);
    fireEvent.error(previewImg);
    const fallback = await screen.findByTestId('notice-image-error-fallback');
    expect(fallback.textContent).toContain('Không thể tải ảnh từ URL này (có thể bị chặn hotlink) — hãy tải ảnh trực tiếp từ máy');
    unmount();

    window.history.replaceState({}, '', '/admin?tab=gemini');
    apiMocks.getAdminGeminiKeys.mockResolvedValue({ keys: [] });
    apiMocks.getAdminAIProviders.mockResolvedValue({
      primary_provider: 'gemini',
      providers: {
        gemini: {
          models: ['gemini-3.1-flash-lite', 'gemini-3.5-flash'],
          active_model: 'gemini-3.1-flash-lite',
          keys_count: 1,
          keys: [{ id: 1, masked_key: 'AIzaSy...1234', is_available: true, request_count: 12, error_count: 0 }],
        },
      },
    });
    render(<AdminPage onNavigate={vi.fn()} />);

    const runningBadge = await screen.findByText('Đang chạy');
    expect(runningBadge.className).toContain('bg-teal-50');
    expect(runningBadge.className).toContain('text-teal-700');
    expect(screen.getByText(/Nhẹ, phản hồi ~180ms/)).toBeTruthy();
    expect(screen.getByText(/Cân bằng tốc độ & độ chính xác/)).toBeTruthy();
    expect(screen.queryByText(/Tốc độ phản hồi cực nhanh ~200ms/)).toBeNull();
    expect(screen.getByTestId('gemini-key-pool-mobile-list')).toBeTruthy();
  });

  it('Section 3.3: Replaces loading spinners with Skeletons on Users, Feedbacks, and Tests tabs', async () => {
    apiMocks.getAdminFeedbacks.mockImplementation(() => new Promise(() => {}));
    const fbRender = render(<AdminFeedbackPanel />);
    expect(screen.getByTestId('feedback-kpis-skeleton')).toBeTruthy();
    expect(screen.getByTestId('feedback-list-skeleton')).toBeTruthy();
    expect(screen.queryByText(/Đang tải danh sách phản hồi/)).toBeNull();
    fbRender.unmount();

    window.history.replaceState({}, '', '/admin?tab=users');
    apiMocks.getAdminUsers.mockImplementation(() => new Promise(() => {}));
    const usersRender = render(<AdminPage onNavigate={vi.fn()} />);
    expect(screen.getByTestId('admin-users-kpis-skeleton')).toBeTruthy();
    expect(screen.getByTestId('admin-users-skeleton')).toBeTruthy();
    expect(screen.queryByText(/Đang tải danh sách người dùng/)).toBeNull();
    usersRender.unmount();

    window.history.replaceState({}, '', '/admin?tab=tests');
    apiMocks.adminGetTests.mockImplementation(() => new Promise(() => {}));
    render(<AdminPage onNavigate={vi.fn()} />);
    expect(screen.getByTestId('admin-tests-stats-skeleton')).toBeTruthy();
    expect(screen.getByTestId('admin-tests-skeleton')).toBeTruthy();
    expect(screen.queryByText(/Đang tải danh sách đề thi/)).toBeNull();
  });
});
