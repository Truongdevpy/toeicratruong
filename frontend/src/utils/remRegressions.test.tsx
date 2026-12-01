// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { FocusedPracticeRoom } from '../components/FocusedPracticeRoom';
import { SettingsProvider } from '../context/SettingsContext';
import { ReferralPage } from '../pages/ReferralPage';
import { VideoLessonsPage } from '../pages/VideoLessonsPage';
import { grammarProgressService } from '../services/grammarProgressService';
import { practiceProgressStore } from '../services/practiceProgressStore';
import { api } from '../services/api';

const mockUserState = vi.hoisted(() => ({
  user: { id: 101, role: 'vip', full_name: 'REM Test User', email: 'rem@example.com' } as any,
}));

vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/api')>();
  return {
    ...actual,
    api: {
      ...actual.api,
      getReferralInfo: vi.fn(),
      getMe: vi.fn().mockRejectedValue(new Error('unauth')),      explainQuestionWithAI: vi.fn().mockResolvedValue({ ai_used: true, explanation: 'Giải thích từ máy chủ' }),
      loginDemo: vi.fn(),
      recordQuestionAttempt: vi.fn().mockResolvedValue({ status: 'success' }),
      recordQuestionAttempts: vi.fn(async (attempts: unknown[]) => ({ attempts: attempts.map((_, index) => ({ id: index + 1 })) })),
      requestPayout: vi.fn(),
      getVideoLessons: vi.fn().mockResolvedValue({ videos: [] }),
    },
  };
});

vi.mock('../context/AuthContext', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../context/AuthContext')>();
  return {
    ...actual,
    useAuth: () => ({
      user: mockUserState.user,
      token: 'test-token',
      loading: false,
      login: vi.fn(),
      register: vi.fn(),
      googleLogin: vi.fn(),
      loginDemo: vi.fn(),
      logout: vi.fn(),
      refreshMe: vi.fn().mockResolvedValue(undefined),
    }),
    useOptionalAuth: () => ({
      user: mockUserState.user,
      token: 'test-token',
      loading: false,
      logout: vi.fn(),
    }),
  };
});

describe('REM-001, REM-008 & REM-013 Frontend Regressions', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    mockUserState.user = { id: 101, role: 'vip', full_name: 'REM Test User', email: 'rem@example.com' };
    practiceProgressStore.setUserScope(101);
    window.HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined);
    window.HTMLMediaElement.prototype.pause = vi.fn();
    window.HTMLMediaElement.prototype.load = vi.fn();
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    practiceProgressStore.setUserScope(null);
  });

  it('REM-001: FocusedPracticeRoom grades single-question mode via onGradeAnswers without defaulting missing correct_answer to A', async () => {
    const onGradeAnswers = vi.fn().mockResolvedValue({
      'q-p5-1': {
        question_id: 'q-p5-1',
        question_number: 101,
        correct_answer: 'B',
        is_correct: true,
        explanation: 'Server graded B is correct.',
      },
    });

    const singleQuestionNoAnswer = [
      {
        id: 'q-p5-1',
        question_number: 101,
        part: 5,
        question_text: 'The new policy will _____ next Monday.',
        options: {
          A: 'taking effect',
          B: 'take effect',
          C: 'to take effect',
          D: 'taken effect',
        },
      },
    ];

    render(
      <SettingsProvider>
        <FocusedPracticeRoom
          title="ETS 2026 Test 02 · Luyện tập"
          levelBadge="Luyện tập"
          partNumber={5}
          levelKey="rem001_single_test"
          questions={singleQuestionNoAnswer as any}
          onGradeAnswers={onGradeAnswers}
          onExit={vi.fn()}
          onNavigate={vi.fn()}
        />
      </SettingsProvider>
    );

    const optB = await screen.findByText('take effect');
    fireEvent.click(optB);

    await waitFor(() => {
      expect(onGradeAnswers).toHaveBeenCalledWith({ 'q-p5-1': 'B' }, expect.any(Array));
    });

    await waitFor(() => {
      const saved = practiceProgressStore.getLevelData('rem001_single_test');
      expect(saved?.answeredQuestions?.['q-p5-1']?.choice).toBe('B');
      expect(saved?.answeredQuestions?.['q-p5-1']?.isCorrect).toBe(true);
    });
  });

  it('REM-001: FocusedPracticeRoom refuses to mark answer when both correct_answer and onGradeAnswers are absent', async () => {
    const singleQuestionNoAnswer = [
      {
        id: 'q-p5-no-grade',
        question_number: 102,
        part: 5,
        question_text: 'Please submit the form _____ Friday.',
        options: { A: 'during meeting', B: 'before deadline', C: 'since Monday', D: 'while working' },
      },
    ];

    render(
      <SettingsProvider>
        <FocusedPracticeRoom
          title="No Grade Callback Test"
          levelBadge="Luyện tập"
          partNumber={5}
          levelKey="rem001_no_callback"
          questions={singleQuestionNoAnswer as any}
          onExit={vi.fn()}
          onNavigate={vi.fn()}
        />
      </SettingsProvider>
    );

    const optBtn = await waitFor(() => {
      const btn = Array.from(document.querySelectorAll('[role="button"], button')).find((b) =>
        (b.textContent || '').includes('before deadline')
      );
      if (!btn) throw new Error('Option B button not rendered yet');
      return btn;
    });
    fireEvent.click(optBtn);

    await waitFor(() => {
      expect(screen.getByText(/Không thể kiểm tra đáp án từ máy chủ/i)).toBeTruthy();
    });
    const saved = practiceProgressStore.getLevelData('rem001_no_callback');
    expect(saved?.answeredQuestions?.['q-p5-no-grade']).toBeUndefined();
  });

  it('REM-001: FocusedPracticeRoom grades passage-mode questions via onGradeAnswers and computes accurate stats', async () => {
    const onGradeAnswers = vi.fn().mockResolvedValue({
      'q-p3-1': {
        question_id: 'q-p3-1',
        question_number: 32,
        correct_answer: 'B',
        is_correct: true,
        explanation: 'B is right',
      },
      'q-p3-2': {
        question_id: 'q-p3-2',
        question_number: 33,
        correct_answer: 'D',
        is_correct: false,
        explanation: 'D is right',
      },
    });

    const passageQuestions = [
      {
        id: 'q-p3-1',
        question_number: 32,
        part: 3,
        passage_id: 'p-1',
        question_text: 'Where is the speaker?',
        options: { A: 'Office', B: 'Airport', C: 'Bank', D: 'Cafe' },
      },
      {
        id: 'q-p3-2',
        question_number: 33,
        part: 3,
        passage_id: 'p-1',
        question_text: 'When will the flight depart?',
        options: { A: '8 AM', B: '9 AM', C: '10 AM', D: '11 AM' },
      },
    ];

    render(
      <SettingsProvider>
        <FocusedPracticeRoom
          title="ETS Part 3 Passage"
          levelBadge="Luyện tập"
          partNumber={3}
          levelKey="rem001_passage"
          questions={passageQuestions as any}
          passages={[{ id: 'p-1', part: 3, passage_text: 'Conversation context', questions: passageQuestions }] as any}
          onGradeAnswers={onGradeAnswers}
          onExit={vi.fn()}
          onNavigate={vi.fn()}
        />
      </SettingsProvider>
    );

    fireEvent.click(await screen.findByText('Airport'));
    fireEvent.click(await screen.findByText('10 AM'));

    const submitBtn = await screen.findByRole('button', { name: /Nộp bài/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(onGradeAnswers).toHaveBeenCalledWith(
        { 'q-p3-1': 'B', 'q-p3-2': 'C' },
        expect.any(Array)
      );
    });

    await waitFor(() => {
      const saved = practiceProgressStore.getLevelData('rem001_passage');
      expect(saved?.answeredQuestions?.['q-p3-1']?.isCorrect).toBe(true);
      expect(saved?.answeredQuestions?.['q-p3-2']?.isCorrect).toBe(false);
    });
  });

  it('REM-008: scopes grammar study date and practice notes by user ID and clears guest keys on logout', () => {
    const dummyNode = {
      id: 'lesson-a',
      topicId: 't1',
      unitIndex: 0,
      nodeIndex: 0,
      type: 'theory' as const,
      title: 'Theory',
      subtitle: 'Sub',
      questionCount: 5,
      xpReward: 15,
    };
    grammarProgressService.completeNode(11, dummyNode, 90);
    grammarProgressService.completeNode(22, { ...dummyNode, id: 'lesson-b' }, 80);

    expect(localStorage.getItem('toeic_last_study_date_u11')).toBeTruthy();
    expect(localStorage.getItem('toeic_last_study_date_u22')).toBeTruthy();
    expect(localStorage.getItem('toeic_last_study_date')).toBeNull();

    render(
      <SettingsProvider>
        <FocusedPracticeRoom
          title="Scoped Notes Test"
          levelBadge="Level 1"
          partNumber={5}
          questions={[
            {
              id: 'q-note-1',
              question_number: 1,
              part: 5,
              question_text: 'Test note question',
              options: { A: 'a', B: 'b', C: 'c', D: 'd' },
              correct_answer: 'A',
            },
          ] as any}
          onExit={vi.fn()}
          onNavigate={vi.fn()}
        />
      </SettingsProvider>
    );

    expect(localStorage.getItem('toeic_practice_notes')).toBeNull();
  });

  it('REM-013: ReferralPage initializes payoutAmount to 0 when available_balance is 0', async () => {
    (api.getReferralInfo as any).mockResolvedValue({
      status: 'success',
      referral_code: 'RT100101',
      share_url: 'https://toeicratruong.vn/ref/RT100101',
      stats: {
        total_clicks: 0,
        total_signups: 0,
        total_orders: 0,
        pending_amount: 0,
        approved_amount: 0,
        paid_amount: 0,
        available_balance: 0,
        formatted_available_balance: '0đ',
      },
      tier: { tier_name: 'Đồng', rate_percent: 10 },
      history: [],
    });

    render(<ReferralPage onNavigate={vi.fn()} onOpenAuth={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getAllByText('0đ').length).toBeGreaterThan(0);
    });

    // Open payout modal when balance is 0đ: payoutAmount must be 0, NOT 350000
    const openBtn0 = await screen.findByRole('button', { name: /Rút tiền/i });
    fireEvent.click(openBtn0);
    await waitFor(() => {
      expect(screen.getByDisplayValue('0')).toBeTruthy();
      expect(screen.queryByDisplayValue('350000')).toBeNull();
    });

    // When balance > 0, opening payout modal pre-fills available balance (>= 100000)
    cleanup();
    (api.getReferralInfo as any).mockResolvedValue({
      status: 'success',
      referral_code: 'RT100101',
      share_url: 'https://toeicratruong.vn/ref/RT100101',
      stats: {
        total_clicks: 5,
        total_signups: 2,
        total_orders: 1,
        pending_amount: 0,
        approved_amount: 250000,
        paid_amount: 0,
        available_balance: 250000,
        formatted_available_balance: '250.000đ',
      },
      tier: { tier_name: 'Đồng', rate_percent: 10 },
      history: [],
    });
    render(<ReferralPage onNavigate={vi.fn()} onOpenAuth={vi.fn()} />);
    const openBtn = await screen.findByRole('button', { name: /Rút tiền/i });
    fireEvent.click(openBtn);
    await waitFor(() => {
      expect(screen.getByDisplayValue('250000')).toBeTruthy();
    });
  });

  it('RES-001: VideoLessonsPage scopes video notes per user and reloads on account switch', async () => {
    localStorage.setItem('toeic_user_video_notes_u101', JSON.stringify({ 'vid-01': 'Ghi chú của user 101' }));
    localStorage.setItem('toeic_user_video_notes_u202', JSON.stringify({ 'vid-01': 'Ghi chú của user 202' }));

    mockUserState.user = { id: 101, role: 'vip', full_name: 'User 101', email: 'u101@example.com' };
    const { rerender } = render(
      <SettingsProvider>
        <VideoLessonsPage onNavigate={vi.fn()} />
      </SettingsProvider>
    );

    const firstVideoBtn = await screen.findByText(/Chiến thuật làm bài thi TOEIC Part 1/i);
    fireEvent.click(firstVideoBtn);

    await waitFor(() => {
      expect((screen.getByPlaceholderText(/Ghi lại mẹo thi, từ vựng mới/i) as HTMLTextAreaElement).value).toBe('Ghi chú của user 101');
    });

    mockUserState.user = { id: 202, role: 'vip', full_name: 'User 202', email: 'u202@example.com' };
    rerender(
      <SettingsProvider>
        <VideoLessonsPage onNavigate={vi.fn()} />
      </SettingsProvider>
    );

    await waitFor(() => {
      expect((screen.getByPlaceholderText(/Ghi lại mẹo thi, từ vựng mới/i) as HTMLTextAreaElement).value).toBe('Ghi chú của user 202');
    });
    expect(localStorage.getItem('toeic_user_video_notes')).toBeNull();
  });

  it('RES-001: FocusedPracticeRoom requests AI explanations without modifying legacy local quotas', async () => {
    const todayStr = new Date().toISOString().slice(0, 10);
    localStorage.setItem(`toeic_ai_tutor_queries_${todayStr}_u101`, '3');
    localStorage.setItem(`toeic_ai_tutor_queries_${todayStr}_u202`, '0');

    mockUserState.user = { id: 202, role: 'student', full_name: 'Student 202', email: 's202@example.com' };
    render(
      <SettingsProvider>
        <FocusedPracticeRoom
          partNumber={5}
          title="Part 5 Level 1"
          questions={[
            {
              id: 'res001-q1',
              part: 5,
              section: 'reading',
              question_number: 1,
              question_text: 'Ms. Lee ___ the report yesterday.',
              option_a: 'submit',
              option_b: 'submitted',
              option_c: 'submitting',
              option_d: 'submission',
              options: { A: 'submit', B: 'submitted', C: 'submitting', D: 'submission' },
              correct_answer: 'B',
            },
          ]}
          onExit={vi.fn()}
        />
      </SettingsProvider>
    );

    const tutorBtns = screen.getAllByTitle(/Hỏi Gia sư AI về câu này/i);
    fireEvent.click(tutorBtns[0]);

    await waitFor(() => expect(api.explainQuestionWithAI).toHaveBeenCalledWith(expect.objectContaining({ question_id: 'res001-q1' })));    expect(localStorage.getItem(`toeic_ai_tutor_queries_${todayStr}_u202`)).toBe('0');
    expect(localStorage.getItem(`toeic_ai_tutor_queries_${todayStr}_u101`)).toBe('3');
    expect(localStorage.getItem(`toeic_ai_tutor_queries_${todayStr}`)).toBeNull();
  });
});
