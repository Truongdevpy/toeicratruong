// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { MockTestsPage } from './MockTestsPage';
import { SettingsProvider } from '../context/SettingsContext';

const { authState, mockFullTestQuestions } = vi.hoisted(() => ({
  authState: {
    user: { id: 1, role: 'vip', name: 'Test User' } as any,
    profile: null,
  },
  mockFullTestQuestions: [
    // Listening questions (Parts 1-4)
    {
      id: 'q1',
      part: 1,
      question_number: 1,
      question_text: '',
      audio_url: 'https://example.com/audio1.mp3',
      image_url: 'https://example.com/img1.jpg',
      options: { A: '(A)', B: '(B)', C: '(C)', D: '(D)' },
      correct_answer: 'A',
    },
    {
      id: 'q100',
      part: 4,
      question_number: 100,
      question_text: 'What will happen next month?',
      audio_url: 'https://example.com/audio100.mp3',
      options: { A: 'A renovation', B: 'A merger', C: 'An election', D: 'A relocation' },
      correct_answer: 'B',
    },
    // Reading questions (Parts 5-7)
    {
      id: 'q101',
      part: 5,
      question_number: 101,
      question_text: 'The financial report will be released tomorrow morning.',
      options: { A: 'quick', B: 'quickly', C: 'quickness', D: 'quicker' },
      correct_answer: 'B',
    },
    {
      id: 'q102',
      part: 5,
      question_number: 102,
      question_text: 'Please submit your invoice before Friday.',
      options: { A: 'on', B: 'in', C: 'at', D: 'to' },
      correct_answer: 'A',
    },
  ],
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => authState,
}));

vi.mock('../services/api', () => ({
  api: {
    getTests: vi.fn().mockResolvedValue({
      tests: [
        {
          id: 'test-vol-3-04',
          test_id: 'test-vol-3-04',
          title: 'Crack TOEIC Vol 3 - Test 04',
          total_questions: 4,
          duration_minutes: 120,
          difficulty: 'Medium',
          test_type: 'lr_full',
          attempts: 0,
          sections: ['listening', 'reading'],
        },
      ],
      total: 1,
      page: 1,
      totalPages: 1,
    }),
    getTestDetail: vi.fn().mockResolvedValue({
      id: 'test-vol-3-04',
      test_id: 'test-vol-3-04',
      title: 'Crack TOEIC Vol 3 - Test 04',
      total_questions: 4,
      duration_minutes: 120,
      test_type: 'lr_full',
      questions: mockFullTestQuestions,
    }),
    submitTest: vi.fn().mockResolvedValue({
      score: 900,
      listening_score: 450,
      reading_score: 450,
      correct_answers: 4,
      total_questions: 4,
    }),
  },
  getAuthToken: () => 'mock-token',
}));

describe('MockTestsPage Listening Lock & Reading Unlock', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('locks question drawer and hides "Danh sách câu" during listening, unlocks when entering reading', async () => {
    // Start directly with exam room search params (full test)
    window.history.replaceState(
      {},
      '',
      '/mock-tests?test=test-vol-3-04&mode=full'
    );

    render(
      <SettingsProvider>
        <MockTestsPage
          currentPath="/mock-tests?test=test-vol-3-04&mode=full"
          onNavigate={() => {}}
        />
      </SettingsProvider>
    );

    // 1. Wait for exam room to load on Question 1 (Listening - Part 1)
    await waitFor(() => {
      expect(screen.getByText(/Listening:/i)).toBeTruthy();
      expect(screen.getAllByText(/Part 1/i).length).toBeGreaterThan(0);
    });

    // 2. While in Listening (Question 1):
    // "Danh sách câu" button in footer must NOT be present
    expect(screen.queryByRole('button', { name: /Danh sách câu/i })).toBeNull();

    // Topbar answered progress pill must be non-clickable status badge with locking title
    const lockedPill = screen.getByTitle(/Danh sách câu hỏi sẽ mở sau khi hoàn thành phần thi Listening/i);
    expect(lockedPill).toBeTruthy();

    // The drawer / question board must NOT be open
    expect(screen.queryByText(/Bảng câu hỏi/i)).toBeNull();

    // 3. Move from Question 1 to Question 100 (last listening question)
    const nextBtn = screen.getByRole('button', { name: /Câu tiếp theo/i });
    fireEvent.click(nextBtn);

    await waitFor(() => {
      expect(screen.getAllByText(/Question 100/i).length).toBeGreaterThan(0);
      expect(screen.getAllByText(/Part 4/i).length).toBeGreaterThan(0);
    });

    // On last listening question, next button should show transition to Part 5
    const transitionBtn = screen.getByRole('button', { name: /Chuyển sang phần Reading \(Part 5\)/i });
    expect(transitionBtn).toBeTruthy();

    // "Danh sách câu" is still locked in Part 4
    expect(screen.queryByRole('button', { name: /Danh sách câu/i })).toBeNull();

    // 4. Click transition button to advance into Reading (Part 5 - Question 101)
    fireEvent.click(transitionBtn);

    // 5. Verify Reading is active
    await waitFor(() => {
      expect(screen.getByText(/Reading:/i)).toBeTruthy();
      expect(screen.getAllByText(/Part 5/i).length).toBeGreaterThan(0);
      expect(screen.getAllByText(/Question 101/i).length).toBeGreaterThan(0);
    });

    // Unlock toast appears
    await waitFor(() => {
      expect(screen.getByText(/Đã hoàn thành phần thi Listening! Bạn đã bước sang phần thi Reading/i)).toBeTruthy();
    });

    // "Danh sách câu" button in footer is NOW VISIBLE!
    const navBtn = screen.getByRole('button', { name: /Danh sách câu/i });
    expect(navBtn).toBeTruthy();

    // Topbar pill is now an active interactive button with title "Xem danh sách câu hỏi"
    const unlockedPill = screen.getByTitle(/Xem danh sách câu hỏi/i);
    expect(unlockedPill).toBeTruthy();

    // 6. Click "Danh sách câu" to open the Question Navigator Drawer
    fireEvent.click(navBtn);

    await waitFor(() => {
      expect(screen.getByText(/Bảng câu hỏi \(4 câu\)/i)).toBeTruthy();
    });

    // Question drawer displays all questions (1 to 4)
    expect(screen.getByRole('button', { name: '1' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '2' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '3' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '4' })).toBeTruthy();

    // 7. Click Question 1 (in Listening) from the drawer to review it
    fireEvent.click(screen.getByRole('button', { name: '1' }));

    await waitFor(() => {
      expect(screen.getAllByText(/Question 1/i).length).toBeGreaterThan(0);
    });

    // Crucial check: Returning to inspect a listening question must NOT re-lock the drawer
    // The "Danh sách câu" button MUST remain visible
    expect(screen.getByRole('button', { name: /Danh sách câu/i })).toBeTruthy();
  });
});
