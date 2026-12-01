// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SettingsProvider } from '../context/SettingsContext';
import { FloatingDockProvider } from '../context/FloatingDockContext';
import { DuolingoPathView } from '../components/grammar/DuolingoPathView';
import { grammarProgressService } from '../services/grammarProgressService';
import { VocabPathView, VOCAB_UNITS } from '../components/vocabulary/VocabPathView';
import { PaymentPage } from '../pages/PaymentPage';
import { BlastGame } from '../components/games/BlastGame';
import { GameSetupModal } from '../components/games/GameSetupModal';
import { ArenaGamePage, GameArenaPlayArea } from '../pages/ArenaGamePage';
import { GAME_DEFINITIONS } from '../components/games/gameConfig';
import { FloatingChatButton } from '../components/FloatingChatButton';
import { FlashcardsPage } from '../pages/FlashcardsPage';
import { FocusedPracticeRoom } from '../components/FocusedPracticeRoom';
import { Sidebar } from '../components/Sidebar';
import { ReadingPracticePage } from '../pages/ReadingPracticePage';
import { ListeningPracticePage } from '../pages/ListeningPracticePage';
import { stripSpamHashtags } from '../pages/VideoLessonsPage';
import { LeaderboardPage } from '../pages/LeaderboardPage';
import { PracticeHubPage } from '../pages/PracticeHubPage';
import { DashboardPage } from '../pages/DashboardPage';
import { LearningPathPage } from '../pages/LearningPathPage';
import { clearSwrCache, getSwrCache, setSwrCache } from './swrCache';
import * as AuthContext from '../context/AuthContext';
import { api } from '../services/api';

const nodeProc = (globalThis as unknown as { process: { cwd: () => string; getBuiltinModule: (id: string) => any } }).process;
const nodeFs = nodeProc.getBuiltinModule('node:fs');
const nodePath = nodeProc.getBuiltinModule('node:path');

vi.mock('../services/api', () => ({
  api: {
    getVipPlans: vi.fn().mockResolvedValue([]),
    getPublicBankInfo: vi.fn().mockResolvedValue({}),
    getPaymentHistory: vi.fn().mockResolvedValue({ payments: [] }),
    getPartQuestionCounts: vi.fn().mockResolvedValue({ counts: {} }),
    getVideoLessons: vi.fn().mockResolvedValue({ videos: [] }),
    getShadowingLessons: vi.fn().mockResolvedValue({ lessons: [], total: 0 }),
    getShadowingLessonDetail: vi.fn(),
    getSWTests: vi.fn().mockResolvedValue({ tests: [] }),
    getSWTestDetail: vi.fn(),
    getLeaderboard: vi.fn().mockResolvedValue({
      podium: [],
      rankings: [],
      my_rank: null,
      total_participants: 0,
      period_label: 'Tuần thi đua',
      reset_countdown: '2 ngày',
      category: 'score',
      period: 'weekly',
      league: 'all',
      summary: { total_learners: 0, avg_score: 0, total_questions: 0 },
      leagues: [],
      cheered_today: [],
    }),
    syncLeaderboardExp: vi.fn().mockResolvedValue({}),
    getLeaderboardRules: vi.fn().mockResolvedValue(null),
    getDashboardOverview: vi.fn(),
    getLearningPath: vi.fn(),
    recalculateLearningPath: vi.fn(),
    getFlashcards: vi.fn().mockResolvedValue({ items: [] }),
    getFlashcardDecks: vi.fn().mockResolvedValue({ decks: [] }),
    getSavedVocabulary: vi.fn().mockResolvedValue({ items: [] }),
    getUserVocabulary: vi.fn().mockResolvedValue({ items: [] }),
  },
}));

vi.mock('../services/chatService', () => ({
  chatService: {
    onNewMessage: vi.fn(() => () => {}),
    getUnreadCount: vi.fn().mockResolvedValue(0),
  },
}));

const studentUser = {
  id: 901,
  email: 'polish@toeicai.vn',
  full_name: 'Nguyễn Minh Quân',
  avatar_url: '',
  role: 'student',
  is_vip: false,
  target_score: 750,
};

describe('User App Polish, Focus Mode, Media & Performance Regressions', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    clearSwrCache();
    vi.clearAllMocks();
    Element.prototype.scrollIntoView = vi.fn();
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({
      user: studentUser,
      profile: { target_score: 750, streak_days: 5, coins: 100 },
      unreadNotifications: 0,
      isLoading: false,
      logout: vi.fn(),
      refreshMe: vi.fn(),
    } as any);
  });

  afterEach(() => {
    clearSwrCache();
    cleanup();
  });

  it('Section 1: enforces Warm Academic colors across DuolingoPathView, VocabPathView, PaymentPage, BlastGame, GameSetupModal & ArenaGamePage', () => {
    const topic = { id: 'noun', title_vi: 'Danh từ', title_en: 'Nouns' } as any;
    const nodes = grammarProgressService.getLessonNodes(topic);
    const { container: duoContainer, unmount: u1 } = render(
      <SettingsProvider>
        <DuolingoPathView
          topics={[topic]}
          allNodes={nodes}
          progress={{ userId: 901, hearts: 5, nodes: {}, skippedTopics: [], totalXp: 0 }}
          isVip={false}
          onSelectTopic={vi.fn()}
          onOpenNode={vi.fn()}
        />
      </SettingsProvider>
    );
    fireEvent.click(screen.getByRole('button', { name: nodes[0].title }));
    expect(duoContainer.innerHTML).not.toContain('#EA2B2B');
    expect(duoContainer.innerHTML).not.toContain('#FF4B4B');
    expect(duoContainer.innerHTML).toContain('#1E3A8A');
    u1();

    const { container: vocabContainer, unmount: u2 } = render(
      <SettingsProvider>
        <VocabPathView
          progress={{ userId: 901, hearts: 5, nodes: {}, skippedTopics: [], totalXp: 0 }}
          onSelectNode={vi.fn()}
        />
      </SettingsProvider>
    );
    const firstVocabTitle = screen.getByText(VOCAB_UNITS[0].nodes[0].title);
    fireEvent.click(firstVocabTitle.parentElement!.parentElement!.querySelector('button')!);
    expect(vocabContainer.textContent).toContain('+20 XP');
    expect(vocabContainer.textContent).not.toContain('+20 KN');
    u2();

    const { container: payContainer, unmount: u3 } = render(
      <SettingsProvider>
        <PaymentPage onNavigate={vi.fn()} />
      </SettingsProvider>
    );
    expect(payContainer.innerHTML).toContain('tabular-nums');
    u3();

    const { container: blastContainer, unmount: u4 } = render(
      <BlastGame
        currentIndex={0}
        optionId="all"
        showHints={true}
        onCorrect={vi.fn()}
        onWrong={vi.fn()}
      />
    );
    expect(blastContainer.innerHTML).toContain('#131C31');
    expect(blastContainer.innerHTML).not.toContain('bg-slate-950');
    u4();

    const arenaDef = GAME_DEFINITIONS.find((g) => g.id === 'match_words')!;
    const { unmount: u5 } = render(
      <GameSetupModal
        game={arenaDef}
        isOpen={true}
        initialPreference={{ questionCount: 10, selectedOptionId: 'all', showHints: true, timeLimit: 60 }}
        onClose={vi.fn()}
        onStart={vi.fn()}
      />
    );
    expect(document.body.innerHTML).toContain('#1E3A8A');
    u5();

    const { unmount: u6 } = render(
      <SettingsProvider>
        <ArenaGamePage onNavigate={vi.fn()} onOpenAuth={vi.fn()} />
      </SettingsProvider>
    );
    expect(screen.queryByRole('button', { name: /Chuyển sang tối|Chuyển sang sáng/i })).toBeNull();
    expect(document.body.textContent).not.toContain('QUIZLET');
    u6();

    const { unmount: u6b } = render(
      <SettingsProvider>
        <GameArenaPlayArea
          game={arenaDef}
          questionCount={10}
          optionId="all"
          showHints={true}
          onExit={vi.fn()}
          onRecordScore={vi.fn()}
        />
      </SettingsProvider>
    );
    expect(document.body.textContent).toContain('Ghép cặp từ vựng & nghĩa');
    expect(document.body.textContent).not.toContain('QUIZLET');
    u6b();

    const photoDef = GAME_DEFINITIONS.find((g) => g.id === 'photo_match')!;
    render(
      <SettingsProvider>
        <GameArenaPlayArea
          game={photoDef}
          questionCount={10}
          optionId="all"
          showHints={true}
          onExit={vi.fn()}
          onRecordScore={vi.fn()}
        />
      </SettingsProvider>
    );
    expect(screen.getByTestId('photo-match-skeleton')).toBeTruthy();
  });

  it('Section 2: FloatingChatButton uses z-30, FlashcardsPage activates Focus Mode, Sidebar auto-expands exams on /ai-tutor & /leaderboard, and practice cards align', () => {
    const { unmount: u1 } = render(
      <SettingsProvider>
        <FloatingDockProvider>
          <FloatingChatButton
            isOpen={false}
            onToggle={vi.fn()}
            showAITutor={true}
            onOpenAITutor={vi.fn()}
            onOpenFeedback={vi.fn()}
          />
        </FloatingDockProvider>
      </SettingsProvider>
    );
    const floatingAside = screen.getByTestId('floating-actions-container');
    expect(floatingAside.className).toContain('z-30');
    expect(floatingAside.className).not.toContain('z-40');
    u1();

    const focusSpy = vi.fn();
    const { unmount: u2 } = render(
      <SettingsProvider>
        <FlashcardsPage onNavigate={vi.fn()} onFocusModeChange={focusSpy} />
      </SettingsProvider>
    );
    expect(focusSpy).toHaveBeenCalledWith(true);
    u2();
    expect(focusSpy).toHaveBeenLastCalledWith(false);

    // Sidebar auto-expands exams group even if collapsed in localStorage
    localStorage.setItem('toeic_sidebar_groups', JSON.stringify({ exams: true, practice: true }));
    const { unmount: u3 } = render(
      <SettingsProvider>
        <Sidebar
          currentPath="/ai-tutor"
          isCollapsed={false}
          onToggleCollapse={vi.fn()}
          onNavigate={vi.fn()}
          onOpenAuth={vi.fn()}
        />
      </SettingsProvider>
    );
    expect(screen.getByText('Gia sư AI')).toBeTruthy();
    u3();

    const { unmount: u4 } = render(
      <SettingsProvider>
        <Sidebar
          currentPath="/leaderboard"
          isCollapsed={false}
          onToggleCollapse={vi.fn()}
          onNavigate={vi.fn()}
          onOpenAuth={vi.fn()}
        />
      </SettingsProvider>
    );
    expect(screen.getByText('Bảng xếp hạng')).toBeTruthy();
    u4();

    // Practice cards equal-height badge slot & whitespace-nowrap
    const { container: readContainer, unmount: u5 } = render(
      <SettingsProvider>
        <ReadingPracticePage onNavigate={vi.fn()} onOpenAuth={vi.fn()} />
      </SettingsProvider>
    );
    expect(readContainer.innerHTML).toContain('min-h-[22px]');
    u5();

    const { container: listenContainer } = render(
      <SettingsProvider>
        <ListeningPracticePage onNavigate={vi.fn()} onOpenAuth={vi.fn()} />
      </SettingsProvider>
    );
    expect(listenContainer.innerHTML).toContain('min-h-[22px]');
  });

  it('Section 2: FocusedPracticeRoom streamlines Desktop Top Bar to 3 groups with Tùy chọn popover', () => {
    render(
      <SettingsProvider>
        <FocusedPracticeRoom
          title="Part 5 Test"
          partNumber={5}
          levelKey="p5-header-test"
          questions={[
            {
              id: 'q1',
              part: 5,
              question_number: 101,
              question_text: 'Please review the report.',
              options: { A: 'a', B: 'b', C: 'c', D: 'd' },
              correct_answer: 'A',
            } as any,
          ]}
          onExit={vi.fn()}
        />
      </SettingsProvider>
    );

    expect(screen.getAllByText('Câu 101/1').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Đánh dấu câu hiện tại' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Hỏi Gia sư AI' })).toBeTruthy();
    const optionsBtn = screen.getByRole('button', { name: 'Tùy chọn phòng luyện' });
    expect(screen.queryByRole('dialog', { name: 'Bảng tùy chọn phòng luyện' })).toBeNull();

    fireEvent.click(optionsBtn);
    const dialog = screen.getByRole('dialog', { name: 'Bảng tùy chọn phòng luyện' });
    expect(dialog).toBeTruthy();
    expect(dialog.className).toContain('z-50');
    expect(dialog.textContent).toContain('Song ngữ');
    expect(dialog.textContent).toContain('Giải thích');
    expect(dialog.textContent).toContain('Lật Từ');
    expect(dialog.textContent).toContain('Âm hiệu (SFX)');
    expect(dialog.textContent).toContain('Phím tắt:');
    expect(dialog.textContent).toContain('Báo lỗi');
  });

  it('Section 3: strips hashtags from VideoLessonsPage titles, compacts Speaking shadowing layout, uses UserAvatar on Leaderboard, and renames Dictation copy', async () => {
    expect(stripSpamHashtags('Mẹo TOEIC Part 7 #toeic #tienganh')).toBe('Mẹo TOEIC Part 7');
    const videoLessonsSource = nodeFs.readFileSync(nodePath.resolve(nodeProc.cwd(), 'src/pages/VideoLessonsPage.tsx'), 'utf8');
    expect(videoLessonsSource).toContain('stripSpamHashtags(vid.title)');
    expect(videoLessonsSource).toContain('stripSpamHashtags(activeVideo.title)');
    expect(videoLessonsSource).toContain('stripSpamHashtags(relVid.title)');
    expect(videoLessonsSource).toContain('from-black/75 via-black/25 to-black/15');

    const speakingSource = nodeFs.readFileSync(nodePath.resolve(nodeProc.cwd(), 'src/pages/SpeakingPracticePage.tsx'), 'utf8');
    expect(speakingSource).toContain('max-w-lg mx-auto bg-slate-950 rounded-xl');
    expect(speakingSource).toContain('text-xl sm:text-2xl font-semibold text-white');

    const leaderboardSource = nodeFs.readFileSync(nodePath.resolve(nodeProc.cwd(), 'src/pages/LeaderboardPage.tsx'), 'utf8');
    expect(leaderboardSource).not.toMatch(/<img\b/);
    expect(leaderboardSource).toContain('excludeAdmins: true');

    const appSource = nodeFs.readFileSync(nodePath.resolve(nodeProc.cwd(), 'src/App.tsx'), 'utf8');
    expect(appSource).not.toContain('Chép chính tả (Dictation)');
    expect(appSource).toContain('Nghe chép chính tả');

    const hubSource = nodeFs.readFileSync(nodePath.resolve(nodeProc.cwd(), 'src/pages/PracticeHubPage.tsx'), 'utf8');
    expect(hubSource).not.toContain('Chép chính tả (Dictation)');
    expect(hubSource).toContain('Nghe chép chính tả');
    render(
      <SettingsProvider>
        <PracticeHubPage onNavigate={vi.fn()} onOpenAuth={vi.fn()} />
      </SettingsProvider>
    );
    expect(screen.queryByText('Chép chính tả (Dictation)')).toBeNull();

    // Render LeaderboardPage with an admin entry in mock response to verify defense-in-depth exclusion
    vi.mocked(api.getLeaderboard).mockResolvedValueOnce({
      podium: [
        { rank: 1, id: 1, user_id: 1, full_name: 'Admin Bí Mật', role: 'admin', avatar_url: '', school_or_org: 'Admin', current_score: 990, target_score: 990, streak_days: 10, questions_count: 100, exp_points: 5000, score_growth: 0, accuracy_pct: 100, badge: 'Admin', cheer_count: 0, rank_change: 0, primary_value: '990 điểm', primary_num: 990 },
        { rank: 2, id: 2, user_id: 2, full_name: 'Học Viên A', role: 'student', avatar_url: '', school_or_org: 'FTU', current_score: 850, target_score: 900, streak_days: 7, questions_count: 80, exp_points: 2000, score_growth: 50, accuracy_pct: 90, badge: 'Pro', cheer_count: 3, rank_change: 1, primary_value: '850 điểm', primary_num: 850 },
        { rank: 3, id: 3, user_id: 3, full_name: 'Học Viên B', role: 'student', avatar_url: '', school_or_org: 'NEU', current_score: 800, target_score: 850, streak_days: 5, questions_count: 60, exp_points: 1500, score_growth: 30, accuracy_pct: 85, badge: 'Starter', cheer_count: 1, rank_change: 0, primary_value: '800 điểm', primary_num: 800 },
      ],
      rankings: [],
      my_rank: null,
      total_participants: 2,
      period_label: 'Tuần thi đua',
      reset_countdown: '2 ngày',
      category: 'score',
      period: 'weekly',
      league: 'all',
      summary: { total_learners: 2, avg_score: 825, total_questions: 140 },
      leagues: [],
      cheered_today: [],
    } as any);

    render(
      <SettingsProvider>
        <LeaderboardPage onNavigate={vi.fn()} />
      </SettingsProvider>
    );
    await waitFor(() => expect(api.getLeaderboard).toHaveBeenCalled());
    expect(screen.queryByText('Admin Bí Mật')).toBeNull();
  });

  it('Section 4: swrCache + DashboardPage & LearningPathPage render independent skeletons on cold load and instant cache on revisit', async () => {
    setSwrCache('test:k1', { v: 1 });
    expect(getSwrCache('test:k1')).toEqual({ v: 1 });
    clearSwrCache('test:');
    expect(getSwrCache('test:k1')).toBeNull();

    let resolveDash!: (val: any) => void;
    vi.mocked(api.getDashboardOverview).mockImplementationOnce(
      () => new Promise((res) => { resolveDash = res; })
    );

    const { unmount: uDash } = render(<DashboardPage onNavigate={vi.fn()} />);
    expect(screen.getByTestId('dashboard-widget-skeleton-goal')).toBeTruthy();
    expect(screen.getByTestId('dashboard-widget-skeleton-skills')).toBeTruthy();
    expect(screen.getByText('Làm bài thi thử Full 200 câu')).toBeTruthy();

    resolveDash({
      greeting: 'Chào Minh Quân',
      subtitle: 'Học tập hiệu quả',
      current_goal: { current_score: 700, target_score: 850, progress_pct: 82 },
      daily_goal: { completed_minutes: 20, target_minutes: 45, remaining_minutes: 25 },
      skill_overview: { listening: 70, reading: 65, grammar: 75, vocabulary: 80 },
      weak_areas: [],
    });
    expect(await screen.findByText('Chào Minh Quân')).toBeTruthy();
    uDash();

    // Revisit uses SWR cache immediately without showing skeleton
    vi.mocked(api.getDashboardOverview).mockResolvedValueOnce({
      greeting: 'Chào Minh Quân (Updated)',
      subtitle: 'Học tập hiệu quả',
      current_goal: { current_score: 710, target_score: 850, progress_pct: 84 },
      daily_goal: { completed_minutes: 25, target_minutes: 45, remaining_minutes: 20 },
      skill_overview: { listening: 72, reading: 66, grammar: 75, vocabulary: 80 },
      weak_areas: [],
    });
    render(<DashboardPage onNavigate={vi.fn()} />);
    expect(screen.queryByTestId('dashboard-widget-skeleton-goal')).toBeNull();
    expect(screen.getByText('Chào Minh Quân')).toBeTruthy();
    await waitFor(() => expect(screen.getByText('Chào Minh Quân (Updated)')).toBeTruthy());

    let resolveLp!: (val: any) => void;
    vi.mocked(api.getLearningPath).mockImplementationOnce(
      () => new Promise((res) => { resolveLp = res; })
    );
    const { unmount: uLp } = render(<LearningPathPage onNavigate={vi.fn()} />);
    expect(screen.getByTestId('lp-summary-skeleton')).toBeTruthy();
    expect(screen.getByTestId('lp-nodes-skeleton')).toBeTruthy();

    resolveLp({
      title: 'Lộ trình 750+',
      estimated_weeks: 4,
      current_score: 650,
      target_score: 750,
      adaptation_reason: 'Tối ưu',
      adaptive_weights: { grammar: 30, listening: 30, reading: 25, vocabulary: 15 },
      nodes: [],
    });
    expect(await screen.findByText('Lộ trình 750+')).toBeTruthy();
    uLp();

    vi.mocked(api.getLearningPath).mockResolvedValueOnce({
      title: 'Lộ trình 750+',
      estimated_weeks: 4,
      current_score: 650,
      target_score: 750,
      adaptation_reason: 'Tối ưu',
      adaptive_weights: { grammar: 30, listening: 30, reading: 25, vocabulary: 15 },
      nodes: [],
    });
    render(<LearningPathPage onNavigate={vi.fn()} />);
    expect(screen.queryByTestId('lp-summary-skeleton')).toBeNull();
    expect(screen.getByText('Lộ trình 750+')).toBeTruthy();
  });
});
