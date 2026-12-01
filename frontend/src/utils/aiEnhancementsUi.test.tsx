// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  getAdminFeedbacks: vi.fn(),
  updateAdminFeedback: vi.fn(),
  deleteAdminFeedback: vi.fn(),
  aiTriageAdminFeedbacks: vi.fn(),
  getAIReviewQueue: vi.fn(),
  updateAIQuestionStatus: vi.fn(),
  aiAuditReviewQueue: vi.fn(),
  getAdminMetrics: vi.fn(),
  getAdminStudyGroups: vi.fn(),
  getAdminControl: vi.fn(),
  getCommunityPosts: vi.fn(),
  getStudyGroups: vi.fn(),
  suggestCommunityPostAI: vi.fn(),
  explainQuestionWithAI: vi.fn(),
}));

vi.mock('../services/api', () => ({
  api: mocks,
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 1, full_name: 'Tester', role: 'vip', is_vip: true },
    logout: vi.fn(),
  }),
}));

vi.mock('../components/AdminBankingCard', () => ({
  AdminBankingCard: () => null,
}));

import { AdminFeedbackPanel } from '../components/AdminFeedbackPanel';
import { AdminPage } from '../pages/AdminPage';
import { CommunityPage } from '../pages/CommunityPage';
import { FocusedPracticeRoom } from '../components/FocusedPracticeRoom';
import { SettingsProvider } from '../context/SettingsContext';

describe('AI Enhancements UI integrations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('triggers AdminFeedbackPanel AI triage and renders clusters', async () => {
    mocks.getAdminFeedbacks.mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      size: 10,
      stats: { total: 2, pending: 2, processing: 0, resolved: 0, average_rating: 4.5 },
    });
    mocks.aiTriageAdminFeedbacks.mockResolvedValue({
      ai_used: true,
      provider: 'groq',
      model: 'llama-3.3-70b-versatile',
      summary_vi: 'Đã gom 2 phản hồi thành 1 nhóm ưu tiên cao.',
      clusters: [
        {
          topic: 'Lỗi audio Part 2',
          priority: 'high',
          count_estimate: 2,
          feedback_ids: [1, 2],
          action_vi: 'Kiểm tra file mp3 Part 2 test 03.',
          suggested_reply_vi: 'Cảm ơn bạn, đội kỹ thuật đang xử lý ngay.',
        },
      ],
    });

    render(<AdminFeedbackPanel />);
    const btn = await screen.findByRole('button', { name: /AI Phân loại/i });
    fireEvent.click(btn);

    expect(await screen.findByText('Lỗi audio Part 2')).toBeTruthy();
    expect(screen.getByText(/Kiểm tra file mp3 Part 2 test 03/i)).toBeTruthy();
    expect(mocks.aiTriageAdminFeedbacks).toHaveBeenCalledTimes(1);
  });

  it('triggers AdminPage AI Review Queue quality audit and renders per-card verdict', async () => {
    window.history.replaceState({}, '', '/admin?tab=queue');
    mocks.getAdminMetrics.mockResolvedValue({ total_users: 1, total_questions: 1, total_vocab_words: 0, pending_ai_reviews: 1 });
    mocks.getAdminStudyGroups.mockResolvedValue({ groups: [] });
    mocks.getAdminControl.mockResolvedValue({ metrics: { total_users: 1 } });
    mocks.getAIReviewQueue.mockResolvedValue({
      items: [
        {
          id: 99,
          skill: 'reading',
          topic: 'Part 5',
          difficulty: '650',
          status: 'pending_review',
          question_text: 'Ms. Tanaka ___ the proposal yesterday.',
          option_a: 'signed',
          option_b: 'signs',
          option_c: 'sign',
          option_d: 'signing',
          correct_answer: 'A',
          explanation: 'Past simple with yesterday.',
        },
      ],
    });
    mocks.aiAuditReviewQueue.mockResolvedValue({
      ai_used: true,
      provider: 'gemini',
      model: 'gemini-3.1-flash-lite',
      summary_vi: '1/1 câu đạt chuẩn ETS.',
      results: [
        {
          id: 99,
          verdict: 'pass',
          issues: [],
          suggested_ets_type: 'Part 5 - Verb Tense',
          suggested_difficulty: '650',
        },
      ],
    });

    render(<AdminPage onNavigate={vi.fn()} />);
    expect(await screen.findByText(/Ms\. Tanaka ___ the proposal yesterday\./i)).toBeTruthy();

    const auditBtn = screen.getByRole('button', { name: /AI Rà soát chất lượng/i });
    fireEvent.click(auditBtn);

    expect(await screen.findByText(/1\/1 câu đạt chuẩn ETS/i)).toBeTruthy();
    expect(screen.getByText(/AI Audit: Đạt chuẩn ETS/i)).toBeTruthy();
    expect(mocks.aiAuditReviewQueue).toHaveBeenCalledTimes(1);
  });

  it('fetches inline AI suggestion on CommunityPage post', async () => {
    mocks.getCommunityPosts.mockResolvedValue({
      posts: [
        {
          id: 501,
          author_id: 2,
          author_name: 'Minh Anh',
          title: 'Hỏi về despite và although',
          content: 'Khi nào dùng despite thay vì although trong Part 5?',
          category: 'Part 5',
          likes_count: 3,
          comments_count: 0,
          comments: [],
          created_at: '2026-11-27T10:00:00',
        },
      ],
    });
    mocks.getStudyGroups.mockResolvedValue({ groups: [] });
    mocks.suggestCommunityPostAI.mockResolvedValue({
      post_id: 501,
      ai_used: true,
      label: 'Gợi ý nhanh từ AI',
      provider: 'cerebras',
      model: 'llama3.3-70b',
      suggestion_vi: 'Despite + N/V-ing, còn Although + Mệnh đề (S + V).',
      key_rule_vi: 'Kiểm tra xem phía sau chỗ trống có động từ chia thì hay không.',
    });

    render(<CommunityPage onNavigate={vi.fn()} />);
    expect(await screen.findByText(/Hỏi về despite và although/i)).toBeTruthy();

    const suggestBtn = screen.getByRole('button', { name: /Gợi ý AI/i });
    fireEvent.click(suggestBtn);

    await waitFor(() => {
      expect(screen.getByText(/Despite \+ N\/V-ing/i)).toBeTruthy();
    });
    expect(screen.getByText(/Kiểm tra xem phía sau chỗ trống/i)).toBeTruthy();
    expect(mocks.suggestCommunityPostAI).toHaveBeenCalledWith(501);
  });


  it('calls real AI explain endpoint when clicking Hỏi AI in FocusedPracticeRoom instead of showing hardcoded text', async () => {
    mocks.explainQuestionWithAI.mockResolvedValueOnce({
      success: true,
      ai_used: true,
      provider: 'groq',
      model: 'llama-3.3-70b-versatile',
      explanation: '### Phân tích Part 5\n**Our** là tính từ sở hữu đứng trước danh từ invoice.',
    });
    mocks.explainQuestionWithAI.mockResolvedValueOnce({
      success: true,
      ai_used: true,
      provider: 'groq',
      model: 'llama-3.3-70b-versatile',
      explanation: '**Ours** là đại từ sở hữu nên đứng một mình, không đi kèm danh từ phía sau.',
    });

    render(
      <SettingsProvider>
      <FocusedPracticeRoom
        title="Part 5 · Level 1"
        partNumber={5}
        onExit={vi.fn()}
        questions={[
          {
            id: 'q_part5_101',
            question_number: 1,
            part: 5,
            question_text: '___ invoice will be processed once the accounting department confirms the payment.',
            option_a: 'Us',
            option_b: 'Ours',
            option_c: 'Our',
            option_d: 'We',
            correct_answer: 'C',
            explanation: 'Giải thích gốc trong DB.',
          } as any,
        ]}
      />
      </SettingsProvider>
    );

    const askAiButtons = screen.getAllByRole('button', { name: /Hỏi.*AI/i });
    fireEvent.click(askAiButtons[0]);

    expect(await screen.findByText(/là tính từ sở hữu đứng trước danh từ invoice/i)).toBeTruthy();
    expect(screen.queryByText(/kiểm tra phản xạ nhận diện ý chính và bẫy phát âm/i)).toBeNull();
    expect(screen.getByText(/AI Pool: groq/i)).toBeTruthy();

    const followupInput = screen.getByPlaceholderText(/Hỏi thêm AI về câu này/i);
    fireEvent.change(followupInput, { target: { value: 'Tại sao không dùng Ours?' } });
    fireEvent.click(screen.getByRole('button', { name: /Hỏi thêm/i }));

    expect(await screen.findByText(/đứng một mình, không đi kèm danh từ phía sau/i)).toBeTruthy();
    expect(mocks.explainQuestionWithAI).toHaveBeenCalledTimes(2);
  });
});
