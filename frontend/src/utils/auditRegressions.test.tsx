// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { historyStore } from '../services/historyStore';
import { practiceProgressStore } from '../services/practiceProgressStore';
import { QuickPlacementTestPage } from '../pages/QuickPlacementTestPage';
import { AchievementsPage } from '../pages/AchievementsPage';
import { CommunityPage } from '../pages/CommunityPage';
import { UserProfileModal } from '../components/UserProfileModal';
import { api } from '../services/api';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 101, role: 'student', full_name: 'Regression User' },
    refreshMe: vi.fn().mockResolvedValue(undefined),
  }),
}));

vi.mock('../services/chatService', () => ({
  chatService: {
    getFriendshipStatus: vi.fn().mockResolvedValue({ status: 'none' }),
    sendFriendRequest: vi.fn(),
    respondFriendRequest: vi.fn(),
    removeFriend: vi.fn(),
  },
}));

vi.mock('../services/api', () => ({
  api: {
    getQuickPlacementQuestions: vi.fn(),
    submitPlacementAnswers: vi.fn(),
    getAchievements: vi.fn(),
    getCommunityPosts: vi.fn(),
    getStudyGroups: vi.fn(),
    getLeaderboard: vi.fn(),
    getPublicProfile: vi.fn(),
  },
}));

describe('Audit Regression Suite (Wave 6 Frontend)', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    historyStore.setUserScope(null);
    practiceProgressStore.setUserScope(null);
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    historyStore.setUserScope(null);
    practiceProgressStore.setUserScope(null);
  });

  it('isolates historyStore and practiceProgressStore data by user scope (BUG-AUDIT-034)', () => {
    historyStore.setUserScope(10);
    historyStore.saveTestAttempt({
      id: 'att-10',
      testId: 'test_a',
      testTitle: 'Test A',
      mode: 'full',
      totalScore: 800,
      listeningScore: 400,
      readingScore: 400,
      totalCorrect: 160,
      totalQuestions: 200,
      accuracy: 80,
      timeSpentSeconds: 3600,
      completedAt: new Date().toISOString(),
    });
    expect(historyStore.getTestAttempts().length).toBe(1);

    historyStore.setUserScope(20);
    expect(historyStore.getTestAttempts().length).toBe(0);

    historyStore.setUserScope(10);
    expect(historyStore.getTestAttempts().length).toBe(1);

    practiceProgressStore.setUserScope(10);
    practiceProgressStore.recordAnswer('part5_Level 1', 'p5_q1', 'A', true, 10);
    expect(practiceProgressStore.getLevelStats('part5_Level 1', 10).answered).toBe(1);

    practiceProgressStore.setUserScope(20);
    expect(practiceProgressStore.getLevelStats('part5_Level 1', 10).answered).toBe(0);
  });

  it('preserves QuickPlacementTestPage answers on submit failure and retries cleanly (BUG-AUDIT-035)', async () => {
    const onNavigate = vi.fn();
    vi.mocked(api.getQuickPlacementQuestions)
      .mockRejectedValueOnce(new Error('Network down'))
      .mockResolvedValueOnce({
        questions: [
          {
            id: 'qp-1',
            part: 5,
            part_name: 'Reading · Part 5',
            question_number: 1,
            question_text: 'The meeting will begin ______ noon.',
            options: { A: 'at', B: 'on', C: 'in', D: 'to' },
          },
        ],
      });

    vi.mocked(api.submitPlacementAnswers)
      .mockRejectedValueOnce(new Error('Submit timeout'))
      .mockResolvedValueOnce({
        result: {
          estimated_score: 620,
          listening_score: 310,
          reading_score: 310,
          cefr_level: 'B1',
          summary: 'Done',
          weak_areas: [],
          strengths: [],
          error_patterns: [],
        },
      });

    render(<QuickPlacementTestPage onNavigate={onNavigate} />);

    // 1. Load failure renders retry button instead of fake Q1-Q3
    expect(await screen.findByText('Không thể tải đề kiểm tra năng lực')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Thử tải lại' }));

    // 2. Question appears; select option A
    expect(await screen.findByText(/The meeting will begin/)).toBeTruthy();
    fireEvent.click(screen.getByText('at'));

    // 3. Submit fails: alert shown, answers preserved, no redirect to /dashboard
    fireEvent.click(screen.getByRole('button', { name: 'Nộp bài đánh giá' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(onNavigate).not.toHaveBeenCalledWith('/dashboard');

    // 4. Retry button succeeds with preserved answers (including option A)
    fireEvent.click(screen.getByRole('button', { name: 'Thử nộp lại' }));
    const scoreMatches = await screen.findAllByText(/620/);
    expect(scoreMatches.length).toBeGreaterThan(0);
    expect(vi.mocked(api.submitPlacementAnswers)).toHaveBeenLastCalledWith({
      answers: { 'qp-1': 'A' },
      test_type: 'quick',
    });
  });

  it('renders 0% instead of NaN% when achievements array is empty (BUG-AUDIT-032)', async () => {
    vi.mocked(api.getAchievements).mockResolvedValueOnce({ achievements: [] });
    render(<AchievementsPage onNavigate={vi.fn()} />);

    expect(await screen.findByText('Chưa có huy hiệu nào để hiển thị.')).toBeTruthy();
    expect(screen.queryByText(/NaN%/)).toBeNull();
    expect(screen.getByText('0%')).toBeTruthy();
  });

  it('does not render fake fallback profile or community seeds when API fails (BUG-AUDIT-011/031/037)', async () => {
    vi.mocked(api.getPublicProfile).mockRejectedValueOnce(new Error('403 Forbidden'));
    render(<UserProfileModal isOpen={true} onClose={vi.fn()} userId={55} />);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByText('680')).toBeNull();
    expect(screen.queryByText('Chiến Binh Chăm Chỉ')).toBeNull();
    cleanup();

    vi.mocked(api.getCommunityPosts).mockRejectedValueOnce(new Error('offline'));
    vi.mocked(api.getStudyGroups).mockRejectedValueOnce(new Error('offline'));
    vi.mocked(api.getLeaderboard).mockRejectedValueOnce(new Error('offline'));
    render(<CommunityPage onNavigate={vi.fn()} />);
    expect(await screen.findByText('Mẹo Luyện Thi Nhanh')).toBeTruthy();
    expect(screen.queryByText('Chú Trọ')).toBeNull();
    expect(screen.queryByText('Minh Nhật')).toBeNull();
  });
});
