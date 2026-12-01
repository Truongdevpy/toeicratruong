// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  chatWithTutor: vi.fn(),
  getTutorConversations: vi.fn(),
  getAIMemory: vi.fn(),
  getGrammarTopics: vi.fn(),
  explainGrammarWithAI: vi.fn(),
  getAdminFeedbacks: vi.fn(),
  aiTriageAdminFeedbacks: vi.fn(),
  explainQuestionWithAI: vi.fn(),
}));

vi.mock('../services/api', () => ({
  api: mocks,
}));

const stableAuth = {
  user: { id: 1, full_name: 'Tester', role: 'vip', is_vip: true, current_score: 550, target_score: 800 },
  logout: vi.fn(),
};

vi.mock('../context/AuthContext', () => ({
  useAuth: () => stableAuth,
}));

vi.mock('../context/PageLoadingContext', () => ({
  useReportPageLoading: vi.fn(),
}));

import { AITutorPage } from '../pages/AITutorPage';
import { GrammarPage } from '../pages/GrammarPage';
import { AdminFeedbackPanel } from '../components/AdminFeedbackPanel';
import { FocusedPracticeRoom } from '../components/FocusedPracticeRoom';
import { SettingsProvider } from '../context/SettingsContext';

describe('AI No-Boilerplate Transparency UI regressions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Element.prototype.scrollIntoView = vi.fn();
    sessionStorage.clear();
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it('AITutorPage shows honest error and never generates fake canned quiz on AI failure', async () => {
    mocks.getTutorConversations.mockResolvedValue({ conversations: [] });
    mocks.getAIMemory.mockResolvedValue({ notes: '' });
    mocks.chatWithTutor.mockRejectedValue(new Error('API key kh\u00f4ng h\u1ee3p l\u1ec7'));

    render(<AITutorPage onNavigate={vi.fn()} />);

    const input = await screen.findByPlaceholderText(/Hỏi AI bất kỳ/i);
    fireEvent.change(input, { target: { value: 'Cho m\u00ecnh 1 c\u00e2u quiz Part 5' } });
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });

    await waitFor(() => {
      expect(mocks.chatWithTutor).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByText(/Ch\u01b0a k\u1ebft n\u1ed1i \u0111\u01b0\u1ee3c AI Pool/i)).toBeTruthy();
    expect(screen.queryByText(/The newly hired director/i)).toBeNull();
    expect(screen.queryByText(/The management team is considering/i)).toBeNull();
  });

  it('GrammarPage right-panel quiz connects inline AI explanation and shows provider badge', async () => {
    mocks.getGrammarTopics.mockResolvedValue({
      topics: [
        {
          id: 'tenses',
          title_vi: 'Th\u00ec \u0111\u1ed9ng t\u1eeb',
          title_en: 'Verb Tenses',
          category: '\u0110\u1ed9ng t\u1eeb',
          formula: 'S + V2/Ved',
          tips: ['Ch\u00fa \u00fd tr\u1ea1ng t\u1eeb ch\u1ec9 th\u1eddi gian'],
          examples: [],
          practice_questions: [
            {
              id: 'gq-1',
              question_text: 'Mr. Kim _____ the contract yesterday.',
              options: ['A. signed', 'B. signs', 'C. sign', 'D. signing'],
              correct_answer: 'A',
              explanation_vi: 'C\u00f3 yesterday n\u00ean chia qu\u00e1 kh\u1ee9 \u0111\u01a1n.',
            },
          ],
        },
      ],
    });
    mocks.explainGrammarWithAI.mockResolvedValue({
      success: true,
      ai_used: true,
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      explanation: 'D\u1ea5u hi\u1ec7u yesterday n\u00ean ch\u1ecdn A. signed.',
      tip: 'Nh\u00ecn m\u1ed1c th\u1eddi gian cu\u1ed1i c\u00e2u.',
      trap: 'Tr\u00e1nh nh\u1ea7m hi\u1ec7n t\u1ea1i \u0111\u01a1n signs.',
    });

    render(<GrammarPage onNavigate={vi.fn()} />);

    const listSwitch = await screen.findByRole('button', { name: /Tra c\u1ee9u chi ti\u1ebft/i });
    fireEvent.click(listSwitch);

    const optBtn = await screen.findByRole('button', { name: /A\. signed/i });
    fireEvent.click(optBtn);

    const submitBtn = screen.getByRole('button', { name: /Ki\u1ec3m tra \u0111\u00e1p \u00e1n/i });
    fireEvent.click(submitBtn);

    const aiBtn = await screen.findByRole('button', { name: /Gi\u1ea3i th\u00edch chi ti\u1ebft b\u1eb1ng AI/i });
    fireEvent.click(aiBtn);

    expect(await screen.findByText(/D\u1ea5u hi\u1ec7u yesterday n\u00ean ch\u1ecdn A\. signed\./i)).toBeTruthy();
    expect(screen.getByText(/gemini \u2022 gemini-2\.5-flash/i)).toBeTruthy();
    expect(mocks.explainGrammarWithAI).toHaveBeenCalledTimes(1);
  });

  it('AdminFeedbackPanel shows amber fallback badge when AI triage returns ai_used=false', async () => {
    mocks.getAdminFeedbacks.mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      size: 10,
      stats: { total: 1, pending: 1, processing: 0, resolved: 0, average_rating: 3 },
    });
    mocks.aiTriageAdminFeedbacks.mockResolvedValue({
      ai_used: false,
      provider: 'fallback',
      model: 'rule_based',
      fallback_reason: 'Ch\u01b0a c\u00f3 API key',
      summary_vi: '\u0110\u00e3 gom nh\u00f3m theo danh m\u1ee5c.',
      clusters: [],
    });

    render(<AdminFeedbackPanel />);
    const btn = await screen.findByRole('button', { name: /AI Ph\u00e2n lo\u1ea1i/i });
    fireEvent.click(btn);

    expect(await screen.findByText(/Ch\u1ebf \u0111\u1ed9 d\u1ef1 ph\u00f2ng \(AI Pool ch\u01b0a kh\u1ea3 d\u1ee5ng\)/i)).toBeTruthy();
  });

  it('FocusedPracticeRoom shows inline AI Explain button even when dataset explanation is empty, renders inline error, and auto-retries fallback in modal', async () => {
    mocks.explainQuestionWithAI
      .mockRejectedValueOnce(new Error('Network timeout'))
      .mockResolvedValueOnce({
        success: true,
        ai_used: false,
        fallback: true,
        provider: 'fallback',
        model: 'ai_unavailable',
        explanation: 'Fallback lan 1',
      })
      .mockResolvedValueOnce({
        success: true,
        ai_used: true,
        provider: 'groq',
        model: 'llama-3.3-70b-versatile',
        explanation: 'Phan tich that tu Groq AI.',
      });

    render(
      <SettingsProvider>
        <FocusedPracticeRoom
          title="Part 5 Empty Exp"
          partNumber={5}
          levelKey="empty-exp-ai"
          onExit={vi.fn()}
          questions={[
            {
              id: 'q-empty-exp-1',
              question_number: 101,
              part: 5,
              question_text: 'The report _____ by Friday.',
              option_a: 'is due',
              option_b: 'due',
              option_c: 'duly',
              option_d: 'dues',
              correct_answer: 'A',
              explanation: '',
            } as any,
          ]}
        />
      </SettingsProvider>
    );

    // Answer question so inline explanation area appears despite empty dataset explanation
    fireEvent.click(screen.getByText('is due'));

    const inlineAiBtn = await screen.findByRole('button', { name: /Giải thích chi tiết bằng AI/i });
    fireEvent.click(inlineAiBtn);

    // Inline error appears with Retry button
    const alertBox = await screen.findByRole('alert');
    expect(alertBox.textContent).toMatch(/Network timeout/i);

    // Retry inline -> receives ai_used=false fallback
    const retryBtn = screen.getByRole('button', { name: /Thử lại/i });
    fireEvent.click(retryBtn);
    expect(await screen.findByText(/Fallback lan 1/i)).toBeTruthy();

    // Clicking "H?i AI" modal button after prior ai_used=false fallback auto-retries with forceRefresh=true
    const headerAskBtn = screen.getByRole('button', { name: /Hỏi Gia sư AI/i });
    fireEvent.click(headerAskBtn);

    expect((await screen.findAllByText(/Phan tich that tu Groq AI\./i)).length).toBeGreaterThanOrEqual(1);
    expect(mocks.explainQuestionWithAI).toHaveBeenCalledTimes(3);
    expect(mocks.explainQuestionWithAI.mock.calls[2][0].force_refresh).toBe(true);
  });

  it('FocusedPracticeRoom never opens AI purple box with pre-existing bank explanation when ai_used=false and refunds Free quota', async () => {
    const todayStr = new Date().toISOString().slice(0, 10);
    stableAuth.user = { id: 303, full_name: 'Free Tester', role: 'student', is_vip: false, current_score: 450, target_score: 650 } as any;
    localStorage.setItem(`toeic_ai_tutor_queries_${todayStr}_u303`, '0');

    mocks.explainQuestionWithAI.mockResolvedValue({
      success: true,
      ai_used: false,
      fallback: true,
      provider: 'fallback',
      model: 'ai_unavailable',
      error: 'Chưa cấu hình API key trong Admin',
      explanation: '',
    });

    try {
      render(
        <SettingsProvider>
          <FocusedPracticeRoom
            title="Part 5 Bank Exp"
            partNumber={5}
            levelKey="bank-exp-ai"
            onExit={vi.fn()}
            questions={[
              {
                id: 'q-bank-exp-1',
                question_number: 102,
                part: 5,
                question_text: 'Ms. Park _____ the schedule yesterday.',
                option_a: 'updated',
                option_b: 'updates',
                option_c: 'updating',
                option_d: 'update',
                correct_answer: 'A',
                explanation: 'Giải thích có sẵn từ ngân hàng đề.',
              } as any,
            ]}
          />
        </SettingsProvider>
      );

      fireEvent.click(screen.getByText('updated'));
      const inlineAiBtn = await screen.findByRole('button', { name: /Giải thích chi tiết bằng AI/i });
      fireEvent.click(inlineAiBtn);

      const alertBox = await screen.findByRole('alert');
      expect(alertBox.textContent).toMatch(/Chưa cấu hình API key trong Admin/i);
      expect(screen.queryByText(/Phân tích Giảng viên AI/i)).toBeNull();

      // Clicking modal Hỏi Gia sư AI increments quota then refunds on ai_used=false
      const headerAskBtn = screen.getByRole('button', { name: /Hỏi Gia sư AI/i });
      fireEvent.click(headerAskBtn);

      await waitFor(() => {
        expect(mocks.explainQuestionWithAI).toHaveBeenCalledTimes(2);
      });
      await waitFor(() => {
        expect(localStorage.getItem(`toeic_ai_tutor_queries_${todayStr}_u303`)).toBe('0');
      });
    } finally {
      stableAuth.user = { id: 1, full_name: 'Tester', role: 'vip', is_vip: true, current_score: 550, target_score: 800 };
    }
  });

  it('GrammarPage shows alert with retry button and hides AI box when explainGrammarWithAI returns ai_used=false', async () => {
    mocks.getGrammarTopics.mockResolvedValue({
      topics: [
        {
          id: 'tenses-err',
          title_vi: 'Thì động từ',
          title_en: 'Verb Tenses',
          category: 'Động từ',
          formula: 'S + V2/Ved',
          tips: [],
          examples: [],
          practice_questions: [
            {
              id: 'gq-err-1',
              question_text: 'Mr. Lee _____ to Tokyo last week.',
              options: ['A. flew', 'B. flies', 'C. flying', 'D. fly'],
              correct_answer: 'A',
              explanation_vi: 'Giải thích ngữ pháp có sẵn.',
            },
          ],
        },
      ],
    });
    mocks.explainGrammarWithAI.mockResolvedValue({
      success: false,
      ai_used: false,
      provider: 'fallback',
      error: 'AI Pool chưa có API key hợp lệ',
      explanation: '',
      tip: '',
      trap: '',
    });

    render(<GrammarPage onNavigate={vi.fn()} />);
    const listSwitch = await screen.findByRole('button', { name: /Tra cứu chi tiết/i });
    fireEvent.click(listSwitch);

    fireEvent.click(await screen.findByRole('button', { name: /A\. flew/i }));
    fireEvent.click(screen.getByRole('button', { name: /Kiểm tra đáp án/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Giải thích chi tiết bằng AI/i }));

    const alertBox = await screen.findByRole('alert');
    expect(alertBox.textContent).toMatch(/AI Pool chưa có API key hợp lệ/i);
    expect(screen.getByRole('button', { name: /Thử lại/i })).toBeTruthy();
    expect(screen.queryByText(/Phân tích Giảng viên AI/i)).toBeNull();
  });
});
