// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import * as AuthContext from '../context/AuthContext';
import { SettingsProvider } from '../context/SettingsContext';
import { api } from '../services/api';
import App from '../App';
import { Sidebar } from '../components/Sidebar';
import { ProfilePage } from '../pages/ProfilePage';
import { VideoLessonsPage } from '../pages/VideoLessonsPage';
import { DictationPracticePage } from '../pages/DictationPracticePage';
import { ListeningPracticePage } from '../pages/ListeningPracticePage';
import { ReadingPracticePage } from '../pages/ReadingPracticePage';
import { WritingPracticePage } from '../pages/WritingPracticePage';
import { VocabularyPage } from '../pages/VocabularyPage';

const mockVipUser = {
  id: 42,
  email: 'nam@toeicai.vn',
  full_name: 'Nguyễn Hoàng Nam (VIP 👑)',
  role: 'vip',
  is_vip: true,
  target_score: 750,
};

const mockProfile = {
  target_score: 750,
  streak_days: 5,
  coins: 120,
  education_status: 'vn',
};

describe('UI Design System & Layout Polish Regressions', () => {
  beforeEach(() => {
    localStorage.clear();
    if (typeof Element !== 'undefined') {
      Element.prototype.scrollIntoView = vi.fn();
    }
    vi.clearAllMocks();
    vi.spyOn(api, 'getSiteAnnouncement').mockResolvedValue(null as any);
    vi.spyOn(api, 'getPublicAdBanners').mockResolvedValue([] as any);
    vi.spyOn(api, 'getPracticeByPart').mockResolvedValue({
      questions: [],
      total: 0,
      by_level: { 'Level 1': 5, 'Level 7': 12 },
    } as any);
    vi.spyOn(api, 'getDictationSets').mockResolvedValue({
      total: 1,
      sets: [
        {
          id: 'dict-1',
          title: 'ETS 2024 Test 1 - Part 1',
          part: 1,
          difficulty: 'Easy',
          item_count: 6,
          line_count: 6,
          item_ids: ['d1'],
        },
      ],
    } as any);
    vi.spyOn(api, 'getDictationHistory').mockResolvedValue({ status: 'success', history: {} } as any);
    vi.spyOn(api, 'getSWTests').mockResolvedValue({ tests: [
      {
        id: 'sw-1',
        name: 'ETS Writing Test 1',
        slug: 'ets-writing-test-1',
        test_type: 'writing',
        total_questions: 8,
        duration_minutes: 60,
      },
      {
        id: 'sw-2',
        name: 'ETS Writing Test 2',
        slug: 'ets-writing-test-2',
        test_type: 'writing',
        total_questions: 8,
        duration_minutes: 60,
      },
      {
        id: 'sw-3',
        name: 'ETS Writing Test 3',
        slug: 'ets-writing-test-3',
        test_type: 'writing',
        total_questions: 8,
        duration_minutes: 60,
      },
    ] } as any);
    vi.spyOn(api, 'getVideoLessons').mockResolvedValue({ videos: [] } as any);
    vi.spyOn(api, 'getVocabulary').mockResolvedValue({ words: [], total: 0, topics: [] } as any);
    vi.spyOn(api, 'getFlashcards').mockResolvedValue({ deck: [], total: 0 } as any);
    vi.spyOn(api, 'getVocabularyReviewDue').mockResolvedValue({ cards: [] } as any);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    window.history.pushState({}, '', '/');
  });

  it('synchronizes document.title on /practice/speaking and /practice/writing routes', async () => {
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({
      user: mockVipUser,
      profile: mockProfile,
      unreadNotifications: 0,
      isLoading: false,
      login: vi.fn(),
      register: vi.fn(),
      loginDemo: vi.fn(),
      loginWithGoogle: vi.fn(),
      resetPasswordAuth: vi.fn(),
      logout: vi.fn(),
      refreshMe: vi.fn(),
    } as any);

    window.history.pushState({}, '', '/practice/speaking');
    const { unmount } = render(<App />);
    await waitFor(() => {
      expect(document.title).toContain('Speaking');
      expect(document.title).not.toContain('Bảng Xếp Hạng');
    });
    unmount();

    window.history.pushState({}, '', '/practice/writing');
    render(<App />);
    await waitFor(() => {
      expect(document.title).toContain('Writing');
      expect(document.title).not.toContain('Bảng Xếp Hạng');
    });
  });

  it('keeps Sidebar shrink-0, compacts desktop nav items, and deduplicates VIP suffix in footer name', () => {
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({
      user: mockVipUser,
      profile: mockProfile,
      logout: vi.fn(),
    } as any);

    const { container } = render(
      <SettingsProvider>
        <Sidebar
          currentPath="/practice/writing"
          isCollapsed={false}
          onToggleCollapse={vi.fn()}
          onNavigate={vi.fn()}
          onOpenAuth={vi.fn()}
        />
      </SettingsProvider>
    );

    const aside = container.querySelector('aside');
    expect(aside?.className).toContain('shrink-0');
    expect(screen.getByText('Nguyễn Hoàng Nam')).toBeTruthy();
    expect(screen.queryByText(/Nguyễn Hoàng Nam \(VIP/)).toBeNull();
  });

  it('uses items-start on ProfilePage study grid to eliminate empty card stretching', () => {
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({
      user: mockVipUser,
      profile: mockProfile,
      refreshMe: vi.fn(),
    } as any);

    const { container } = render(
      <SettingsProvider>
        <ProfilePage onNavigate={vi.fn()} />
      </SettingsProvider>
    );

    const grid = container.querySelector('.lg\\:grid-cols-12');
    expect(grid?.className).toContain('items-start');
  });

  it('renders unified PageHeader, non-clipped filter row, and blue active pills on VideoLessonsPage', () => {
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({
      user: mockVipUser,
      profile: mockProfile,
    } as any);

    render(
      <SettingsProvider>
        <VideoLessonsPage onNavigate={vi.fn()} onOpenAuth={vi.fn()} />
      </SettingsProvider>
    );

    expect(screen.getByRole('heading', { name: /Video bài giảng TOEIC/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Quay lại Luyện tập/i })).toBeTruthy();

    const subPartBtn = screen.getByRole('button', { name: /Tất cả phân loại/i });
    expect(subPartBtn.className).toContain('bg-[#1E3A8A]');
    expect(subPartBtn.className).not.toContain('bg-slate-900');

    const vocabCategoryBtn = screen.getByRole('button', { name: /600 Từ vựng TOEIC/i });
    expect(vocabCategoryBtn.parentElement?.className).toContain('flex-wrap');
  });

  it('renders PageHeader, blue Part filter pill, and omits repetitive footer boilerplate on DictationPracticePage', async () => {
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({
      user: mockVipUser,
      profile: mockProfile,
    } as any);

    render(
      <SettingsProvider>
        <DictationPracticePage onNavigate={vi.fn()} />
      </SettingsProvider>
    );

    await waitFor(() => expect(screen.getByText('ETS 2024 Test 1 - Part 1')).toBeTruthy());
    expect(screen.getByRole('heading', { name: /Nghe chép chính tả/i })).toBeTruthy();
    expect(screen.queryByText(/Một Part trong một đề thi/i)).toBeNull();

    const allPartsBtn = screen.getByRole('button', { name: /Tất cả Part 1-4/i });
    expect(allPartsBtn.className).toContain('bg-[#1E3A8A]');
    expect(allPartsBtn.className).not.toContain('bg-slate-900');
  });

  it('shows PageHeader and real per-test progress status on WritingPracticePage cards', async () => {
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({
      user: mockVipUser,
      profile: mockProfile,
    } as any);

    localStorage.setItem(
      'toeic_writing_progress_u42',
      JSON.stringify({
        'sw-1': { answeredCount: 3, totalQuestions: 8, latestScore: null, updatedAt: '2026-11-27T00:00:00Z' },
        'sw-2': { answeredCount: 8, totalQuestions: 8, latestScore: 165, completed: true, updatedAt: '2026-11-27T00:00:00Z' },
      })
    );

    const { container } = render(
      <SettingsProvider>
        <WritingPracticePage onNavigate={vi.fn()} />
      </SettingsProvider>
    );

    await waitFor(() => expect(screen.getByText('ETS Writing Test 1')).toBeTruthy());
    expect(screen.getByRole('heading', { name: /Luyện viết TOEIC/i })).toBeTruthy();
    expect((container.firstChild as HTMLElement)?.className).toContain('overflow-x-clip');
    expect(screen.getByText('Đã làm 3/8 câu')).toBeTruthy();
    expect(screen.getByText('Điểm AI: 165/200')).toBeTruthy();
    expect(screen.getByText('Chưa làm')).toBeTruthy();
  });

  it('submits a Writing attempt when the learner presses Nộp bài viết', async () => {
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({ user: mockVipUser, profile: mockProfile } as any);
    vi.spyOn(api, 'getSWTestDetail').mockResolvedValue({
      questions: [{ question_number: 8, question_type: 'Essay', prompt: 'Explain your opinion.' }],
    } as any);
    const submit = vi.spyOn(api, 'gradeSWTest').mockResolvedValue({
      total_score_estimate: 160, level: 'Level 7', overall_comment: 'Response recorded.',
    } as any);
    render(<SettingsProvider><WritingPracticePage onNavigate={vi.fn()} /></SettingsProvider>);

    fireEvent.click((await screen.findAllByRole('button', { name: 'Luyện ngay' }))[0]);
    const answer = await screen.findByPlaceholderText(/Viết bài luận quan điểm hoàn chỉnh/);
    fireEvent.change(answer, { target: { value: 'A clear opinion with an example.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Nộp bài viết' }));

    await screen.findByText('Response recorded.');
    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit).toHaveBeenCalledWith(expect.objectContaining({
      test_type: 'writing',
      test_id: 'sw-1',
      client_attempt_id: expect.any(String),
      answers: [expect.objectContaining({ question_number: 8, user_answer: 'A clear opinion with an example.' })],
    }));
  });

  it('highlights target-matching level and moves reset/bag actions into ... menu on Listening & Reading', async () => {
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({
      user: mockVipUser,
      profile: mockProfile,
    } as any);

    window.history.replaceState({}, '', '/practice/reading?part=5');
    render(
      <SettingsProvider>
        <ReadingPracticePage onNavigate={vi.fn()} />
      </SettingsProvider>
    );

    await waitFor(() => expect(screen.getByText('Level 7 – 700–800')).toBeTruthy());
    expect(screen.getByRole('heading', { name: /Luyện đọc TOEIC/i })).toBeTruthy();

    const recommendedBadges = screen.getAllByText('Phù hợp mục tiêu');
    expect(recommendedBadges).toHaveLength(1);

    const studyButtons = screen.getAllByRole('button', { name: /Học ngay/i });
    const solidBlueCount = studyButtons.filter((btn) => btn.className.includes('bg-[#1E3A8A] hover:bg-[#172554] text-white')).length;
    expect(solidBlueCount).toBe(1);

    expect(screen.getAllByRole('button', { name: /Lý thuyết/i }).length).toBe(8);
    expect(screen.getAllByRole('button', { name: /Làm sai \(/i }).length).toBe(8);

    const moreMenus = screen.getAllByRole('button', { name: /Tùy chọn khác/i });
    expect(moreMenus).toHaveLength(8);
    fireEvent.click(moreMenus[0]);
    expect(screen.getByRole('button', { name: /Xóa tiến độ/i })).toBeTruthy();

    cleanup();
    window.history.replaceState({}, '', '/practice/listening?part=2');
    render(
      <SettingsProvider>
        <ListeningPracticePage onNavigate={vi.fn()} />
      </SettingsProvider>
    );

    await waitFor(() => expect(screen.getByText('Level 4 – 700–990')).toBeTruthy());
    expect(screen.getByRole('heading', { name: /Luyện nghe TOEIC/i })).toBeTruthy();
    expect(screen.getAllByText('Phù hợp mục tiêu')).toHaveLength(1);
  });

  it('keeps VocabularyPage free of pink accent classes', async () => {
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({
      user: mockVipUser,
      profile: mockProfile,
    } as any);

    const { container } = render(
      <SettingsProvider>
        <VocabularyPage onNavigate={vi.fn()} />
      </SettingsProvider>
    );

    await waitFor(() => expect(screen.getByTestId('vocab-path-container')).toBeTruthy());
    const quizBtn = screen.getByRole('button', { name: /Luyện tập trắc nghiệm/i });
    expect(quizBtn.className).not.toContain('pink-');
    fireEvent.click(screen.getByTestId('vocab-list-view-btn'));
    await waitFor(() => expect(screen.getByText(/từ vựng phù hợp/i)).toBeTruthy());
    expect(container.innerHTML).not.toContain('pink-');
  });
});
