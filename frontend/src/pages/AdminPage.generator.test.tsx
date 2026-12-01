// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  generateAIQuestion: vi.fn(),
  batchAddAIQuestionsToPractice: vi.fn(),
  addAIQuestionToPractice: vi.fn(),
  createAdminPoolQuestionsBatch: vi.fn(),
  getAdminMetrics: vi.fn(),
  getAIReviewQueue: vi.fn(),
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

describe('AdminPage generator - Bulk Question Generation & Import', () => {
  beforeEach(() => {
    mocks.getAdminMetrics.mockResolvedValue({ total_users: 1, total_questions: 10, total_vocab_words: 50, pending_ai_reviews: 2 });
    mocks.getAIReviewQueue.mockResolvedValue({ items: [] });
    mocks.getAdminStudyGroups.mockResolvedValue({ groups: [] });
    mocks.getAdminControl.mockResolvedValue({ metrics: {} });
    mocks.generateAIQuestion.mockReset();
    mocks.batchAddAIQuestionsToPractice.mockReset();
    mocks.createAdminPoolQuestionsBatch.mockReset();
  });

  afterEach(() => cleanup());

  it('allows selecting question count and generates multiple questions via AI', async () => {
    window.history.replaceState({}, '', '/admin?tab=generator');

    const fakeQuestions = [
      {
        id: 101,
        skill: 'reading',
        topic: 'Business Contract & Negotiations',
        difficulty: '650',
        question_text: 'The vendor will deliver the goods on time.',
        option_a: 'deliver', option_b: 'delivers', option_c: 'delivery', option_d: 'delivered',
        correct_answer: 'A',
        explanation: 'After will use base verb.',
        status: 'pending_review',
      },
      {
        id: 102,
        skill: 'reading',
        topic: 'Business Contract & Negotiations',
        difficulty: '650',
        question_text: 'Please review the attached contract carefully.',
        option_a: 'review', option_b: 'reviews', option_c: 'reviewed', option_d: 'reviewing',
        correct_answer: 'A',
        explanation: 'Imperative sentence requires base verb.',
        status: 'pending_review',
      },
      {
        id: 103,
        skill: 'reading',
        topic: 'Business Contract & Negotiations',
        difficulty: '650',
        question_text: 'The agreement was signed by both parties.',
        option_a: 'sign', option_b: 'signed', option_c: 'signature', option_d: 'signing',
        correct_answer: 'B',
        explanation: 'Passive voice with was + V3/ed.',
        status: 'pending_review',
      },
    ];

    mocks.generateAIQuestion.mockResolvedValueOnce({
      status: 'success',
      count: 3,
      questions: fakeQuestions,
      question: fakeQuestions[0],
    });

    render(<AdminPage onNavigate={vi.fn()} />);

    // Check header
    expect(screen.getByText('Tạo câu hỏi hàng loạt')).toBeTruthy();

    // Select 3 questions count
    const count3Btn = screen.getByRole('button', { name: '3 câu' });
    fireEvent.click(count3Btn);

    // Submit generation
    const submitBtn = screen.getByRole('button', { name: /Tạo 3 câu hỏi hàng loạt ngay/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(mocks.generateAIQuestion).toHaveBeenCalledWith(
        expect.objectContaining({
          skill: 'reading',
          topic: 'Business Contract & Negotiations',
          difficulty: '650',
          count: 3,
        })
      );
    });

    // Check that all 3 questions appear in the result panel
    expect(await screen.findByText('The vendor will deliver the goods on time.')).toBeTruthy();
    expect(screen.getByText('Please review the attached contract carefully.')).toBeTruthy();
    expect(screen.getByText('The agreement was signed by both parties.')).toBeTruthy();

    // Verify bulk add button is present
    const bulkAddBtn = screen.getByRole('button', { name: /Thêm 3 câu đã chọn vào Luyện đọc Part 5/i });
    expect(bulkAddBtn).toBeTruthy();

    // Click bulk add to practice
    mocks.batchAddAIQuestionsToPractice.mockResolvedValueOnce({
      status: 'success',
      added_count: 3,
      already_added_count: 0,
      added_ids: [101, 102, 103],
    });

    fireEvent.click(bulkAddBtn);

    await waitFor(() => {
      expect(mocks.batchAddAIQuestionsToPractice).toHaveBeenCalledWith([101, 102, 103]);
    });

    // Status updated
    expect(await screen.findByText(/Đã thêm thành công 3 câu hỏi vào Luyện đọc Part 5/i)).toBeTruthy();
  });

  it('supports JSON bulk import mode into question bank', async () => {
    window.history.replaceState({}, '', '/admin?tab=generator');

    render(<AdminPage onNavigate={vi.fn()} />);

    // Switch to JSON bulk import mode
    const jsonTabBtn = screen.getByRole('button', { name: /Nhập JSON hàng loạt/i });
    fireEvent.click(jsonTabBtn);

    // Click sample data button
    const sampleBtn = screen.getByRole('button', { name: /Điền mẫu thử/i });
    fireEvent.click(sampleBtn);

    mocks.createAdminPoolQuestionsBatch.mockResolvedValueOnce({
      status: 'success',
      count: 3,
      question_ids: ['pool_1', 'pool_2', 'pool_3'],
    });

    // Submit batch import
    const importSubmitBtn = screen.getByRole('button', { name: /Thêm hàng loạt vào kho luyện tập/i });
    fireEvent.click(importSubmitBtn);

    await waitFor(() => {
      expect(mocks.createAdminPoolQuestionsBatch).toHaveBeenCalled();
    });

    expect(await screen.findByText(/Đã thêm thành công 3 câu hỏi vào kho luyện tập/i)).toBeTruthy();
  });
});
