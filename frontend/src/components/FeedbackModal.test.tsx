// @vitest-environment jsdom
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { FeedbackModal } from './FeedbackModal';
import { api } from '../services/api';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: 1,
      full_name: 'Nguyễn Văn Test',
      email: 'test@example.com',
      role: 'student',
    },
    logout: vi.fn(),
  }),
}));

vi.mock('../services/api', () => ({
  api: {
    submitFeedback: vi.fn(),
  },
}));

describe('FeedbackModal component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('renders modal with category choices, star rating, and user pre-fills when open', () => {
    render(<FeedbackModal isOpen={true} onClose={vi.fn()} />);

    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByText('Góp ý & Phản hồi')).toBeTruthy();
    expect(screen.getByText('Góp ý tính năng')).toBeTruthy();
    expect(screen.getByText('Báo lỗi hệ thống')).toBeTruthy();

    // Check prefilled inputs
    const nameInput = screen.getByPlaceholderText('VD: Nguyễn Văn A') as HTMLInputElement;
    const emailInput = screen.getByPlaceholderText('VD: email@example.com') as HTMLInputElement;
    expect(nameInput.value).toBe('Nguyễn Văn Test');
    expect(emailInput.value).toBe('test@example.com');
  });

  it('submits feedback successfully and displays success screen', async () => {
    vi.mocked(api.submitFeedback).mockResolvedValueOnce({
      status: 'success',
      message: 'Cảm ơn bạn!',
      feedback_id: 123,
    });

    render(<FeedbackModal isOpen={true} onClose={vi.fn()} />);

    const textarea = screen.getByPlaceholderText(/Hãy chia sẻ cụ thể góp ý của bạn/i);
    fireEvent.change(textarea, { target: { value: 'Ứng dụng chạy rất tốt!' } });

    // Click Báo lỗi hệ thống category
    const bugBtn = screen.getByText('Báo lỗi hệ thống');
    fireEvent.click(bugBtn);

    const submitBtn = screen.getByRole('button', { name: /Gửi phản hồi/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(api.submitFeedback).toHaveBeenCalledWith(
        expect.objectContaining({
          category: 'bug',
          content: 'Ứng dụng chạy rất tốt!',
          rating: 5,
        })
      );
    });

    expect(await screen.findByText('Cảm ơn bạn rất nhiều!')).toBeTruthy();
  });
});
