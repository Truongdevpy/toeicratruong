// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  authState: {
    user: { id: 1, full_name: 'Free Tester', role: 'student', is_vip: false, current_score: 400, target_score: 650 } as any,
  },
  api: {
    getVocabulary: vi.fn(),
    getFlashcards: vi.fn(),
    getVocabularyReviewDue: vi.fn(),
    getPlacementQuestions: vi.fn(),
    submitPlacementTest: vi.fn(),
    getPracticeByPart: vi.fn(),
    getPracticeStats: vi.fn(),
    getUserProgress: vi.fn(),
  },
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => mocks.authState,
}));

vi.mock('../context/PageLoadingContext', () => ({
  useReportPageLoading: vi.fn(),
}));

vi.mock('../services/api', () => ({
  api: mocks.api,
}));

vi.mock('../components/vocabulary/VocabPathView', () => ({
  VocabPathView: () => <div data-testid="vocab-path" />,
  VOCAB_UNITS: [],
}));

vi.mock('../components/AudioPlayer', () => ({
  AudioPlayer: () => <div data-testid="mock-audio-player" />,
}));

vi.mock('../components/QuestionImage', () => ({
  QuestionImage: () => <div data-testid="mock-question-image" />,
}));

import { SettingsProvider } from '../context/SettingsContext';
import { VocabularyPage } from '../pages/VocabularyPage';
import { PlacementTestPage } from '../pages/PlacementTestPage';
import { ReadingPracticePage } from '../pages/ReadingPracticePage';
import { RBACMatrixModal } from '../components/RBACMatrixModal';

describe('Business Logic Audit Regression Guards', () => {
  beforeEach(() => {
    localStorage.clear();
    window.history.replaceState({}, '', '/');
    vi.clearAllMocks();
    mocks.authState.user = {
      id: 1,
      full_name: 'Free Tester',
      role: 'student',
      is_vip: false,
      current_score: 400,
      target_score: 650,
    };
  });

  afterEach(() => {
    cleanup();
  });

  it('VocabularyPage quiz options stay in stable order after clicking an answer', async () => {
    mocks.api.getVocabulary.mockResolvedValue({
      words: [
        { id: 1, word: 'contract', meaning: 'hợp đồng', ipa: 'kɒntrækt', part_of_speech: 'noun', category: 'Business' },
        { id: 2, word: 'deadline', meaning: 'hạn chót', ipa: 'dedlaɪn', part_of_speech: 'noun', category: 'Office' },
        { id: 3, word: 'budget', meaning: 'ngân sách', ipa: 'bʌdʒɪt', part_of_speech: 'noun', category: 'Finance' },
        { id: 4, word: 'invoice', meaning: 'hóa đơn', ipa: 'ɪnvɔɪs', part_of_speech: 'noun', category: 'Finance' },
      ],
      total: 4,
    });
    mocks.api.getFlashcards.mockResolvedValue({ deck: [], total: 0 });
    mocks.api.getVocabularyReviewDue.mockResolvedValue({ cards: [] });

    render(
      <SettingsProvider>
        <VocabularyPage onNavigate={vi.fn()} />
      </SettingsProvider>
    );

    const bankTab = await screen.findByRole('button', { name: /Tra cứu chi tiết/i });
    fireEvent.click(bankTab);

    const quizBtn = await screen.findByRole('button', { name: 'Luyện tập trắc nghiệm' });
    fireEvent.click(quizBtn);

    await screen.findByText('contract');
    const getOptionTexts = () =>
      screen
        .getAllByRole('button')
        .map((btn) => btn.textContent?.trim() || '')
        .filter((txt) => /^[A-D]\./.test(txt));

    const orderBeforeClick = getOptionTexts();
    expect(orderBeforeClick).toHaveLength(4);

    const firstOptionBtn = screen
      .getAllByRole('button')
      .find((btn) => /^[A-D]\./.test(btn.textContent?.trim() || ''));
    expect(firstOptionBtn).toBeTruthy();
    fireEvent.click(firstOptionBtn!);

    const orderAfterClick = getOptionTexts();
    expect(orderAfterClick).toEqual(orderBeforeClick);
  });

  it('PlacementTestPage does not navigate away on submit failure and lets user retry without losing answers', async () => {
    const onNavigate = vi.fn();
    mocks.api.getPlacementQuestions.mockResolvedValue({
      duration_minutes: 25,
      questions: [
        {
          id: 'pl_q1',
          part: 5,
          section: 'reading',
          question_number: 101,
          question_text: 'The manager ______ the report yesterday.',
          option_a: 'review',
          option_b: 'reviewed',
          option_c: 'reviewing',
          option_d: 'reviews',
        },
      ],
    });
    mocks.api.submitPlacementTest
      .mockRejectedValueOnce(new Error('Network error 500'))
      .mockResolvedValueOnce({ status: 'ok' });

    render(<PlacementTestPage onNavigate={onNavigate} />);

    fireEvent.click(await screen.findByRole('button', { name: /Bắt đầu làm bài thi/i }));
    await screen.findByText(/The manager/i);

    // Select option B
    fireEvent.click(screen.getByRole('radio', { name: /reviewed/i }));

    // Open submit modal and confirm
    fireEvent.click(screen.getAllByRole('button', { name: /Nộp bài/i })[0]);
    fireEvent.click(await screen.findByRole('button', { name: /Đồng ý nộp/i }));

    // Should stay on test page and render alert with retry button
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Network error 500');
    expect(onNavigate).not.toHaveBeenCalledWith('/placement-test/result');

    // Retry should succeed and preserve previously selected answer
    fireEvent.click(screen.getByRole('button', { name: /Thử nộp lại/i }));
    await waitFor(() => {
      expect(onNavigate).toHaveBeenCalledWith('/placement-test/result');
    });
    expect(mocks.api.submitPlacementTest).toHaveBeenLastCalledWith(
      expect.objectContaining({
        answers: { pl_q1: 'B' },
      })
    );
  });

  it('PlacementTestPage stays on the intro when the API returns no questions', async () => {
    mocks.api.getPlacementQuestions.mockResolvedValue({ duration_minutes: 25, questions: [] });

    render(<PlacementTestPage onNavigate={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Bắt đầu làm bài thi/i }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Chưa tải được câu hỏi');
    expect(screen.getByRole('button', { name: /Bắt đầu làm bài thi/i })).toBeTruthy();
    expect(screen.queryByText(/Câu hỏi 1 \/ 0/)).toBeNull();
  });

  it('ReadingPracticePage gates Level 5-8 for free users and allows is_vip=true users', async () => {
    const mockQuestions = Array.from({ length: 8 }, (_, idx) => ({
      id: `p5_l6_${idx + 1}`,
      part: 5,
      question_number: 101 + idx,
      question_text: `Question ${idx + 1} text`,
      options: { A: 'optA', B: 'optB', C: 'optC', D: 'optD' },
      correct_answer: 'A',
    }));

    mocks.api.getPracticeByPart.mockImplementation(async (_part: number, params: any) => {
      if (params?.limit === 1) {
        return {
          part: 5,
          total: 8,
          by_level: { 'Level 6': 8 },
          questions: [],
        };
      }
      return {
        part: 5,
        total: 8,
        questions: mockQuestions,
        passages: [],
      };
    });
    mocks.api.getPracticeStats.mockResolvedValue({ total_answered: 0, accuracy: 0 });
    mocks.api.getUserProgress.mockResolvedValue({});

    // 1. Free student clicking Level 6 -> capped to 5 questions
    const { unmount } = render(
      <SettingsProvider>
        <ReadingPracticePage onNavigate={vi.fn()} />
      </SettingsProvider>
    );

    const studyButtons = await screen.findAllByRole('button', { name: /Học ngay/i });
    // Level 6 is index 5 in LEVEL_CONFIGS (Level 1..Level 8)
    fireEvent.click(studyButtons[5]);

    expect(await screen.findByTitle('Mục lục câu hỏi (Câu 101 / 5 câu)')).toBeTruthy();
    unmount();
    window.history.replaceState({}, '', '/');

    // 2. Student with is_vip=true clicking Level 6 -> full 8 questions
    mocks.authState.user = {
      id: 2,
      full_name: 'VIP via Flag',
      role: 'student',
      is_vip: true,
      current_score: 550,
      target_score: 800,
    };

    render(
      <SettingsProvider>
        <ReadingPracticePage onNavigate={vi.fn()} />
      </SettingsProvider>
    );

    const vipStudyButtons = await screen.findAllByRole('button', { name: /Học ngay/i });
    fireEvent.click(vipStudyButtons[5]);

    expect(await screen.findByTitle('Mục lục câu hỏi (Câu 101 / 8 câu)')).toBeTruthy();
  });

  it('RBACMatrixModal recognizes VIP status when is_vip=true even if role is student', async () => {
    mocks.authState.user = {
      id: 9,
      full_name: 'Coin VIP User',
      role: 'student',
      is_vip: true,
    };

    render(<RBACMatrixModal isOpen={true} onClose={vi.fn()} />);
    expect(await screen.findByText('Bạn đang sử dụng Gói VIP Pro')).toBeTruthy();
  });
});
