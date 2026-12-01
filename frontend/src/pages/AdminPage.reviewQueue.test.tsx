// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  updateAIQuestionStatus: vi.fn(),
  getAIReviewQueue: vi.fn(),
  getAdminMetrics: vi.fn(),
  getAdminStudyGroups: vi.fn(),
  getAdminControl: vi.fn(),
  getAdminUsers: vi.fn(),
  toggleUserStatus: vi.fn(),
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

const queueItem = {
  id: 42,
  skill: 'reading',
  topic: 'Office',
  difficulty: '650',
  status: 'pending_review',
  question_text: 'The manager will ___ the report.',
  option_a: 'review',
  option_b: 'reviews',
  option_c: 'reviewed',
  option_d: 'reviewing',
  correct_answer: 'A',
  explanation: 'Use the base form after will.',
};

describe('AdminPage review queue', () => {
  beforeEach(() => {
    mocks.getAdminMetrics.mockResolvedValue({ total_users: 1, total_questions: 0, total_vocab_words: 0, pending_ai_reviews: 1 });
    mocks.getAIReviewQueue.mockResolvedValue({ items: [queueItem] });
    mocks.getAdminStudyGroups.mockResolvedValue({ groups: [] });
    mocks.getAdminControl.mockResolvedValue({ metrics: { total_users: 1 } });
    mocks.updateAIQuestionStatus.mockReset();
  });

  afterEach(() => cleanup());

  it('ignores an older queue response after the selected filter has loaded', async () => {
    window.history.replaceState({}, '', '/admin?tab=queue');
    let resolveOld!: (value: { items: typeof queueItem[] }) => void;
    mocks.getAIReviewQueue.mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve; }));
    mocks.getAIReviewQueue.mockResolvedValueOnce({ items: [{ ...queueItem, status: 'approved' }] });
    render(<AdminPage onNavigate={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Đã duyệt' }));
    expect(await screen.findByText('Đã duyệt nội dung')).toBeTruthy();
    await act(async () => { resolveOld({ items: [queueItem] }); });
    expect(screen.queryByText('Chờ duyệt nội dung')).toBeNull();
    expect(screen.getByText('Đã duyệt nội dung')).toBeTruthy();
  });

  it('keeps the existing status and reports an error when the approval request fails', async () => {
    window.history.replaceState({}, '', '/admin?tab=queue');
    mocks.updateAIQuestionStatus.mockRejectedValueOnce(new Error('Server unavailable'));
    render(<AdminPage onNavigate={vi.fn()} />);

    expect(await screen.findByText('Chờ duyệt nội dung')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Duyệt nội dung' }));

    expect((await screen.findByRole('alert')).textContent).toContain('Server unavailable');
    expect(screen.getByText('Chờ duyệt nội dung')).toBeTruthy();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Duyệt nội dung' }).hasAttribute('disabled')).toBe(false));
  });

  it('changes status only after the approval API succeeds', async () => {
    window.history.replaceState({}, '', '/admin?tab=queue');
    mocks.updateAIQuestionStatus.mockResolvedValueOnce({ status: 'approved' });
    render(<AdminPage onNavigate={vi.fn()} />);

    expect(screen.getByRole('heading', { name: 'Cách kiểm duyệt câu hỏi AI' })).toBeTruthy();
    expect(await screen.findByText('Chờ duyệt nội dung')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Duyệt nội dung' }));

    expect(await screen.findByText('Đã duyệt nội dung')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('Đã lưu kết quả duyệt nội dung.');
    expect(mocks.updateAIQuestionStatus).toHaveBeenCalledWith(42, 'approve');
  });

  it('opens the real dashboard at /admin and leaves the default URL clean', async () => {
    window.history.replaceState({}, '', '/admin');
    render(<AdminPage onNavigate={vi.fn()} />);

    await waitFor(() => expect(mocks.getAdminControl).toHaveBeenCalledWith('dashboard', expect.any(Object)));
    expect(screen.getByRole('button', { name: 'Trung tâm điều hành' }).getAttribute('aria-current')).toBe('page');
    const navigation = screen.getByRole('navigation', { name: 'Công cụ điều hành' });
    const tabs = Array.from(navigation.querySelectorAll('button')).filter(button => button.textContent !== 'Đóng menu');
    expect(tabs.findIndex(button => button.textContent === 'Trung tâm điều hành')).toBeLessThan(tabs.findIndex(button => button.textContent?.includes('Cộng đồng & Tương tác')));
    expect(tabs.findIndex(button => button.textContent?.includes('Người dùng & VIP'))).toBeLessThan(tabs.findIndex(button => button.textContent?.includes('Cộng đồng & Tương tác')));
    expect(window.location.search).toBe('');
    expect(await screen.findByText('Tổng tài khoản')).toBeTruthy();
    fireEvent.click(screen.getByTestId('dashboard-pending-ai-card'));
    expect(screen.queryByText('Tổng tài khoản')).toBeNull();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Hàng đợi duyệt AI');
  });

  it('keeps the newest user search when an earlier response arrives late', async () => {
    window.history.replaceState({}, '', '/admin?tab=users');
    let resolveOld!: (value: any) => void;
    mocks.getAdminUsers.mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve; }));
    mocks.getAdminUsers.mockResolvedValueOnce({ users: [{ id: 7, full_name: 'Newest user', email: 'new@invalid.test', role: 'student' }], total: 1 });
    render(<AdminPage onNavigate={vi.fn()} />);
    fireEvent.change(screen.getByPlaceholderText('Tìm theo tên hoặc email người dùng...'), { target: { value: 'new' } });
    expect(await screen.findByText('Newest user')).toBeTruthy();
    await act(async () => { resolveOld({ users: [{ id: 8, full_name: 'Outdated user', email: 'old@invalid.test', role: 'student' }], total: 1 }); });
    expect(screen.queryByText('Outdated user')).toBeNull();
    expect(screen.getByText('Newest user')).toBeTruthy();
  });

  it('sends user status and sort filters to the server and resets the page', async () => {
    window.history.replaceState({}, '', '/admin?tab=users');
    mocks.getAdminUsers.mockResolvedValue({ users: [], total: 0, role_counts: {} });
    render(<AdminPage onNavigate={vi.fn()} />);
    fireEvent.change(screen.getByRole('combobox', { name: 'Trạng thái người dùng' }), { target: { value: 'inactive' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Sắp xếp người dùng' }), { target: { value: 'email' } });
    await waitFor(() => expect(mocks.getAdminUsers).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, active: false, sort: 'email' })));
  });

  it('does not disable a user when confirmation is cancelled', async () => {
    window.history.replaceState({}, '', '/admin?tab=users');
    mocks.getAdminUsers.mockResolvedValue({ users: [{ id: 7, full_name: 'Confirm user', email: 'confirm@invalid.test', role: 'student', is_active: true }], total: 1 });
    mocks.toggleUserStatus.mockClear();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    try {
      render(<AdminPage onNavigate={vi.fn()} />);
      fireEvent.click(await screen.findByTitle('Khóa tài khoản'));
      expect(confirm).toHaveBeenCalled();
      expect(mocks.toggleUserStatus).not.toHaveBeenCalled();
    } finally { confirm.mockRestore(); }
  });
});
