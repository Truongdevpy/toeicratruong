// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  adminGetTests: vi.fn(),
  adminCreateTest: vi.fn(),
  adminUpdateTest: vi.fn(),
  adminDeleteTest: vi.fn(),
  adminGetTestQuestions: vi.fn(),
  adminAddTestQuestion: vi.fn(),
  getAdminPoolQuestions: vi.fn(),
  getAdminPoolStats: vi.fn(),
  createAdminPoolQuestion: vi.fn(),
  updateAdminPoolQuestion: vi.fn(),
  getAdminMetrics: vi.fn(),
  getAdminStudyGroups: vi.fn(),
  getAdminControl: vi.fn(),
  getAdminUsers: vi.fn(),
}));

vi.mock('../services/api', () => ({
  api: mocks,
}));
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ logout: vi.fn() }),
}));
vi.mock('../components/AdminBankingCard', () => ({
  AdminBankingCard: () => null,
}));

import { AdminPage } from './AdminPage';

describe('AdminPage Tests & Question Modals', () => {
  beforeEach(() => {
    window.history.replaceState({}, '', '/admin?tab=tests');
    mocks.getAdminMetrics.mockResolvedValue({ total_users: 10, total_questions: 1000, total_vocab_words: 500, pending_ai_reviews: 0 });
    mocks.getAdminStudyGroups.mockResolvedValue({ groups: [] });
    mocks.getAdminControl.mockResolvedValue({ metrics: { total_users: 10 } });
    mocks.adminGetTests.mockResolvedValue({
      tests: [
        { id: 'ets-2026-test-01', name: 'ETS 2026 Test 1', slug: 'ets-2026-test-01', test_type: 'lr_full', total_questions: 200, duration_minutes: 120, year: 2026, is_vip: false }
      ],
      total: 1
    });
    mocks.getAdminPoolStats.mockResolvedValue({ total: 1000, by_part: {} });
    mocks.getAdminPoolQuestions.mockResolvedValue({ questions: [], total: 0 });
    mocks.createAdminPoolQuestion.mockResolvedValue({ message: 'Success' });
    mocks.adminCreateTest.mockResolvedValue({ test: { id: 'test-new-01', total_questions: 200 } });
  });

  afterEach(() => cleanup());

  it('opens question modal when clicking "+ Thêm câu hỏi" on tab=tests and allows adding question', async () => {
    render(<AdminPage onNavigate={vi.fn()} />);

    // Wait for tests list to render
    await waitFor(() => {
      expect(screen.getAllByText('ETS 2026 Test 1').length).toBeGreaterThan(0);
    });

    // Find the "+ Thêm câu hỏi" button
    const addQuestionBtn = screen.getByRole('button', { name: /Thêm câu hỏi/i });
    expect(addQuestionBtn).toBeTruthy();

    // Click "+ Thêm câu hỏi"
    fireEvent.click(addQuestionBtn);

    // Modal should now be visible on screen
    await waitFor(() => {
      expect(screen.getByText('Thêm câu hỏi mới')).toBeTruthy();
    });

    expect(screen.getByText(/Gán vào Đề thi \/ Kho câu hỏi/i)).toBeTruthy();
    expect(screen.getByText(/Đáp án đúng/i)).toBeTruthy();

    // Close modal
    const closeBtn = screen.getByRole('button', { name: 'Đóng form câu hỏi' });
    fireEvent.click(closeBtn);

    await waitFor(() => {
      expect(screen.queryByText('Thêm câu hỏi mới')).toBeNull();
    });
  });

  it('opens test modal when clicking "+ Tạo đề thi mới" and renders detailed 2-method instructions', async () => {
    render(<AdminPage onNavigate={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getAllByText('ETS 2026 Test 1').length).toBeGreaterThan(0);
    });

    const createTestBtn = screen.getByRole('button', { name: /Tạo đề thi mới/i });
    fireEvent.click(createTestBtn);

    // Assert modal header and detailed instructions are rendered
    await waitFor(() => {
      expect(screen.getAllByText('Tạo đề thi mới').length).toBeGreaterThan(0);
    });

    expect(screen.getByText(/Cách 1: Nhập bằng tệp JSON/i)).toBeTruthy();
    expect(screen.getByText(/Cách 2: Tạo đề trống rồi thêm từng câu/i)).toBeTruthy();
    expect(screen.getByText(/Tải file JSON mẫu chuẩn/i)).toBeTruthy();
    expect(screen.getByText(/Đề thi độc quyền VIP/i)).toBeTruthy();

    // Close modal
    const closeBtn = screen.getByRole('button', { name: 'Đóng form đề thi' });
    fireEvent.click(closeBtn);

    await waitFor(() => {
      expect(screen.queryByText(/Cách 1: Nhập bằng tệp JSON/i)).toBeNull();
    });
  });

  it('renders test status summary cards and allows filtering by status', async () => {
    mocks.adminGetTests.mockResolvedValue({
      tests: [
        { id: 'ets-01', name: 'ETS Test 1', status: 'active_mock', status_label: 'Đang mở thi thử', total_questions: 200, duration_minutes: 120 },
        { id: 'tooich-01', name: 'Tooich Part 5', status: 'practice_only', status_label: 'Kho luyện tập', total_questions: 30, duration_minutes: 20 }
      ],
      total: 294,
      stats: { total: 294, active_mock: 55, practice_only: 156, audio_pending: 77, missing_file: 6 }
    });

    render(<AdminPage onNavigate={vi.fn()} />);

    // Verify summary cards are visible
    expect(await screen.findByText('Mở thi thử học viên')).toBeTruthy();
    expect(screen.getAllByText('Kho luyện tập').length).toBeGreaterThan(0);
    expect(screen.getByText('Chờ audio chuẩn')).toBeTruthy();

    // Verify numbers
    expect(screen.getByText('55')).toBeTruthy();
    expect(screen.getByText('156')).toBeTruthy();

    // Click on "Mở thi thử học viên" card to filter
    const activeMockCard = screen.getByText('Mở thi thử học viên').closest('div');
    fireEvent.click(activeMockCard!);

    expect(mocks.adminGetTests).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'active_mock' })
    );
  });
});

