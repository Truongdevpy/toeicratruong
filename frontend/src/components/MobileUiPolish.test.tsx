// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SettingsProvider } from '../context/SettingsContext';
import { FloatingDockProvider } from '../context/FloatingDockContext';
import { BottomTabBar } from './BottomTabBar';
import { FloatingChatButton } from './FloatingChatButton';
import { Sidebar } from './Sidebar';
import { VocabPathView, VOCAB_UNITS } from './vocabulary/VocabPathView';
import { DuolingoPathView } from './grammar/DuolingoPathView';
import { cleanDisplayName } from '../utils/displayName';
import { PaymentPage } from '../pages/PaymentPage';
import { CommunityPage } from '../pages/CommunityPage';
import { SpeakingPracticePage } from '../pages/SpeakingPracticePage';
import { StatisticsPage } from '../pages/StatisticsPage';
import { LearningPathPage } from '../pages/LearningPathPage';
import { HomePage } from '../pages/HomePage';
import { DashboardPage } from '../pages/DashboardPage';
import { PracticeHubPage } from '../pages/PracticeHubPage';
import { VocabularyPage } from '../pages/VocabularyPage';

const authState = vi.hoisted(() => ({
  user: {
    id: 9,
    full_name: 'Nguy\u1ec5n Ho\u00e0ng Nam (VIP \u{1F451})',
    avatar_url: '/media/avatar-vip.jpg',
    role: 'vip',
    is_vip: true,
  } as any,
  profile: { streak_days: 5, coins: 120 },
  unreadNotifications: 0,
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => authState,
}));

vi.mock('../services/api', () => ({
  api: {
    getPlans: vi.fn().mockResolvedValue({ plans: [] }),
    getVipPlans: vi.fn().mockResolvedValue({ plans: [] }),
    getPublicBankInfo: vi.fn().mockResolvedValue({}),
    getBankInfo: vi.fn().mockResolvedValue({}),
    getPaymentHistory: vi.fn().mockResolvedValue({ payments: [] }),
    getReferralInfo: vi.fn().mockResolvedValue({ referral_code: 'REF123', total_referrals: 0, total_commission: 0 }),
    getCommunityPosts: vi.fn().mockResolvedValue({ posts: [] }),
    getStudyGroups: vi.fn().mockResolvedValue({ groups: [] }),
    getLeaderboard: vi.fn().mockResolvedValue({}),
    getShadowingLessons: vi.fn().mockResolvedValue({
      lessons: [
        {
          id: 'l1',
          title: 'Shadowing 1',
          category: 'toeic',
          channel_name: 'ETS',
          level: 'B1',
          accent: 'US',
          duration_seconds: 60,
          duration_formatted: '01:00',
          sentence_count: 5,
        },
      ],
      total: 93,
      category_counts: { all: 265, toeic: 64 },
      accent_counts: { all: 265, US: 93, UK: 172 },
    }),
    getSWTests: vi.fn().mockResolvedValue({
      tests: Array.from({ length: 45 }, (_, idx) => ({
        id: `t-${idx}`,
        name: `Test ${idx + 1}`,
        total_questions: 11,
        duration_minutes: 20,
      })),
    }),
    getStatisticsSummary: vi.fn().mockResolvedValue({
      total_study_hours: 0,
      total_questions_completed: 0,
      overall_accuracy_pct: 0,
      score_history: [],
      study_time_week: [],
    }),
    getStudyTimeBreakdown: vi.fn().mockResolvedValue({ by_day: [], by_week: [], by_month: [] }),
    getWeeklyReport: vi.fn().mockResolvedValue({ period: '7 ng\u00e0y', ai_summary: '', actionable_recommendations: [] }),
    getLearningInsights: vi.fn().mockResolvedValue({
      days: 30,
      minimum_unique: 20,
      recommendation: null,
      parts: [],
    }),
    getPracticeByPart: vi.fn().mockResolvedValue({ parts: [] }),
    getLearningPath: vi.fn().mockResolvedValue({
      title: 'L\u1ed9 tr\u00ecnh m\u1ee5c ti\u00eau 850',
      estimated_weeks: 8,
      current_score: 650,
      target_score: 850,
      adaptation_reason: 'D\u1ef1a tr\u00ean b\u00e0i l\u00e0m g\u1ea7n \u0111\u00e2y',
      weights: { grammar: 35, listening: 30, reading: 20, vocabulary: 15 },
      nodes: [],
    }),
    getDashboardOverview: vi.fn().mockResolvedValue({
      greeting: 'Xin ch\u00e0o Nam',
      subtitle: 'Ti\u1ebfp t\u1ee5c l\u1ed9 tr\u00ecnh 850+',
      current_goal: { current_score: 650, target_score: 850, progress_pct: 76 },
      daily_goal: { completed_minutes: 20, target_minutes: 45, remaining_minutes: 25 },
      skill_overview: { listening: 65, reading: 70, grammar: 75, vocabulary: 80 },
      weak_areas: [],
    }),
    getVocabulary: vi.fn().mockResolvedValue({ words: [], total: 0 }),
    getFlashcards: vi.fn().mockResolvedValue({ deck: [], total: 0 }),
    getVocabularyReviewDue: vi.fn().mockResolvedValue({ cards: [] }),
  },
}));

beforeEach(() => {
  localStorage.clear();
  authState.user = {
    id: 9,
    full_name: 'Nguy\u1ec5n Ho\u00e0ng Nam (VIP \u{1F451})',
    avatar_url: '/media/avatar-vip.jpg',
    role: 'vip',
    is_vip: true,
  };
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('Mobile UI Polish & Responsive Design System Regressions', () => {
  it('strips hardcoded VIP/Admin tags from display names', () => {
    expect(cleanDisplayName('Nguy\u1ec5n Ho\u00e0ng Nam (VIP \u{1F451})')).toBe('Nguy\u1ec5n Ho\u00e0ng Nam');
    expect(cleanDisplayName('Tran Van A (VIP)')).toBe('Tran Van A');
    expect(cleanDisplayName('Tr\u1ea7n Quang Tr\u01b0\u1eddng')).toBe('Tr\u1ea7n Quang Tr\u01b0\u1eddng');
  });

  it('activates only one BottomTabBar tab at a time using primary blue #2563EB and activates Th\u00eam on secondary routes', () => {
    const onNavigate = vi.fn();
    const { rerender } = render(
      <SettingsProvider>
        <BottomTabBar
          currentPath="/practice/dictation"
          onNavigate={onNavigate}
          onOpenAuth={vi.fn()}
          onOpenMoreDrawer={vi.fn()}
        />
      </SettingsProvider>
    );

    const activeOnDictation = screen
      .getAllByRole('button')
      .filter((btn) => btn.getAttribute('aria-current') === 'page');
    expect(activeOnDictation).toHaveLength(1);
    expect(activeOnDictation[0].textContent).toContain('Luy\u1ec7n t\u1eadp');
    expect(activeOnDictation[0].className).toContain('text-[#1E3A8A]');

    fireEvent.click(screen.getByRole('button', { name: /T\u1ed5ng quan/i }));
    expect(onNavigate).toHaveBeenCalledWith('/dashboard');

    for (const overflowPath of ['/community', '/statistics', '/vip']) {
      rerender(
        <SettingsProvider>
          <BottomTabBar
            currentPath={overflowPath}
            onNavigate={onNavigate}
            onOpenAuth={vi.fn()}
            onOpenMoreDrawer={vi.fn()}
          />
        </SettingsProvider>
      );
      const activeBtns = screen
        .getAllByRole('button')
        .filter((btn) => btn.getAttribute('aria-current') === 'page');
      expect(activeBtns).toHaveLength(1);
      expect(activeBtns[0].textContent).toContain('Th\u00eam');
    }
  });

  it('renders FloatingChatButton as compact mobile circle + desktop pill inside a single dock container with scroll fade', () => {
    vi.useFakeTimers();
    Element.prototype.scrollIntoView = vi.fn();
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 375 });
    Object.defineProperty(window, 'scrollY', { configurable: true, writable: true, value: 0 });

    render(
      <SettingsProvider>
        <FloatingDockProvider>
          <VocabPathView
            progress={{ userId: 1, hearts: 5, nodes: {}, skippedTopics: [], totalXp: 0 }}
            onSelectNode={vi.fn()}
          />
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

    const container = screen.getByTestId('floating-actions-container');
    expect(container.className).toContain('fixed bottom-20 right-4 lg:bottom-6 lg:right-6 z-30 flex flex-col items-end gap-2.5');
    expect(container.className).not.toContain('hidden lg:block');

    const supportBtn = screen.getByRole('button', { name: 'Trung t\u00e2m h\u1ed7 tr\u1ee3 v\u00e0 g\u00f3p \u00fd' });
    expect(supportBtn.className).toContain('w-12 h-12');
    expect(supportBtn.className).toContain('md:h-11');
    expect(supportBtn.className).toContain('bg-[#1E3A8A]');
    expect(screen.getByTestId('support-online-dot')).toBeTruthy();

    // Inline scroll-to-current button lives in path subheader instead of floating dock
    expect(screen.queryByTitle('Cu\u1ed9n t\u1edbi b\u00e0i \u0111ang h\u1ecdc')).toBeNull();
    const inlineScrollBtn = screen.getByTestId('vocab-scroll-to-current');
    expect(inlineScrollBtn.textContent).toContain('Đi tới bài đang học');
    expect(container.contains(inlineScrollBtn)).toBe(false);

    // Smart scroll opacity: reduces while scrolling on mobile, restores after 300ms
    act(() => {
      window.scrollY = 120;
      window.dispatchEvent(new Event('scroll'));
    });
    expect(container.className).toContain('opacity-70');
    act(() => {
      vi.advanceTimersByTime(320);
    });
    expect(container.className).toContain('opacity-100');
  });

  it('renders close (X) button inside Mobile Drawer Sidebar and hides VIP plan button for VIP users on HomePage', () => {
    const onCloseDrawer = vi.fn();
    const { unmount } = render(
      <SettingsProvider>
        <Sidebar
          currentPath="/dashboard"
          isCollapsed={false}
          isMobileDrawer={true}
          onCloseMobileDrawer={onCloseDrawer}
          onToggleCollapse={vi.fn()}
          onNavigate={vi.fn()}
          onOpenAuth={vi.fn()}
        />
      </SettingsProvider>
    );
    const closeBtn = screen.getByRole('button', { name: '\u0110\u00f3ng menu' });
    fireEvent.click(closeBtn);
    expect(onCloseDrawer).toHaveBeenCalledTimes(1);
    unmount();

    // VIP user: "Quyền lợi gói học" is hidden
    const { unmount: unmountVipHome } = render(
      <HomePage onNavigate={vi.fn()} onOpenAuth={vi.fn()} onOpenRBAC={vi.fn()} />
    );
    expect(screen.queryByRole('button', { name: /Quy\u1ec1n l\u1ee3i g\u00f3i h\u1ecdc/i })).toBeNull();
    unmountVipHome();

    // Free user: "Quyền lợi gói học" is visible
    authState.user = { id: 10, full_name: 'Free User', role: 'student', is_vip: false };
    render(<HomePage onNavigate={vi.fn()} onOpenAuth={vi.fn()} onOpenRBAC={vi.fn()} />);
    expect(screen.getByRole('button', { name: /Quy\u1ec1n l\u1ee3i g\u00f3i h\u1ecdc/i })).toBeTruthy();
  });

  it('clears BottomTabBar on standalone VocabPathView and DuolingoPathView and drops bilingual unit parens', () => {
    Element.prototype.scrollIntoView = vi.fn();
    expect(VOCAB_UNITS[0].title).toBe('Unit 1: H\u1ee3p \u0111\u1ed3ng & \u0110\u00e0m ph\u00e1n');

    const { unmount } = render(
      <VocabPathView
        progress={{ userId: 1, hearts: 5, nodes: {}, skippedTopics: [], totalXp: 0 }}
        onSelectNode={vi.fn()}
      />
    );
    const vocabScrollBtn = screen.getByTestId('vocab-scroll-to-current');
    expect(vocabScrollBtn.textContent).toContain('Đi tới bài đang học');
    expect(vocabScrollBtn.className).not.toContain('fixed');
    unmount();

    render(
      <DuolingoPathView
        topics={[]}
        allNodes={[]}
        progress={{ userId: 1, hearts: 5, nodes: {}, skippedTopics: [], totalXp: 0 }}
        isVip={false}
        onSelectTopic={vi.fn()}
        onOpenNode={vi.fn()}
      />
    );
    const grammarScrollBtn = screen.getByTestId('grammar-scroll-to-current');
    expect(grammarScrollBtn.textContent).toContain('Đi tới bài đang học');
    expect(grammarScrollBtn.className).not.toContain('fixed');
  });

  it('prevents PaymentPage sub-header clipping and stacks vertically on mobile', async () => {
    render(
      <SettingsProvider>
        <PaymentPage onNavigate={vi.fn()} />
      </SettingsProvider>
    );

    const vipTabBtn = await screen.findByRole('button', { name: 'G\u00f3i VIP Pro' });
    expect(vipTabBtn.className).toContain('whitespace-nowrap');
    expect(vipTabBtn.className).toContain('shrink-0');
    const heading = screen.getByText('G\u00f3i VIP & \u01afu \u0111\u00e3i');
    expect(heading.className).toContain('truncate');
    const subHeaderInner = heading.closest('.max-w-6xl');
    expect(subHeaderInner?.className).toContain('flex-col gap-3 sm:flex-row sm:items-center');
  });

  it('renders unified blue segmented control and collapsible slim SRS banner on VocabularyPage', async () => {
    render(
      <SettingsProvider>
        <VocabularyPage onNavigate={vi.fn()} />
      </SettingsProvider>
    );

    const roadmapTab = await screen.findByRole('button', { name: 'B\u1ea3n \u0111\u1ed3 L\u1ed9 tr\u00ecnh' });
    expect(roadmapTab.className).toContain('bg-[#1E3A8A]');
    expect(roadmapTab.className).toContain('whitespace-nowrap');

    expect(screen.getByText('\u00d4n t\u1eadp ng\u1eaft qu\u00e3ng (SRS) h\u1eb1ng ng\u00e0y')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Thu g\u1ecdn banner SRS' }));
    expect(screen.getByRole('button', { name: 'M\u1edf r\u1ed9ng banner SRS' })).toBeTruthy();
  });

  it('uses PageHeader, merged H\u1ecfi b\u00e0i tag, updated composer prompt, and real avatar on CommunityPage', async () => {
    render(
      <SettingsProvider>
        <CommunityPage onNavigate={vi.fn()} />
      </SettingsProvider>
    );

    expect(await screen.findByRole('heading', { name: /C\u1ed9ng \u0111\u1ed3ng h\u1ecdc vi\u00ean TOEIC/i })).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'H\u1ecfi b\u00e0i' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'H\u1ecfi \u0111\u00e1p' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'H\u1ecfi \u0111\u00e1p c\u00e2u h\u1ecfi' })).toBeNull();

    const composerAvatar = screen.getByLabelText('Nguy\u1ec5n Ho\u00e0ng Nam');
    expect(composerAvatar.getAttribute('src')).toBe('/media/avatar-vip.jpg');
    expect(screen.getByText('B\u1ea1n c\u1ea7n h\u1ecfi b\u00e0i ho\u1eb7c chia s\u1ebb kinh nghi\u1ec7m g\u00ec?')).toBeTruthy();
  });

  it('unifies Speaking filter colors, wrapping, and standardized count labels', async () => {
    render(
      <SettingsProvider>
        <SpeakingPracticePage onNavigate={vi.fn()} />
      </SettingsProvider>
    );

    expect(await screen.findByText(/Shadowing \(265\)/)).toBeTruthy();
    expect(screen.getByText(/ETS Speaking \(45\)/)).toBeTruthy();

    const accentBtn = screen.getByRole('button', { name: /T\u1ea5t c\u1ea3 gi\u1ecdng/i });
    expect(accentBtn.className).toContain('bg-[#1E3A8A]');
    expect(accentBtn.className).not.toContain('bg-slate-900');
    expect(accentBtn.className).toContain('whitespace-nowrap');
  });

  it('cleans microcopy & removes pink accents across StatisticsPage, LearningPathPage, DashboardPage, and PracticeHubPage', async () => {
    const { unmount: unmountStats } = render(<StatisticsPage onNavigate={vi.fn()} />);
    expect(await screen.findByRole('heading', { name: /B\u00e1o C\u00e1o Ti\u1ebfn \u0110\u1ed9/i })).toBeTruthy();
    expect(screen.getByText('C\u1eadp nh\u1eadt theo th\u1eddi gian th\u1ef1c')).toBeTruthy();
    expect(screen.queryByText('D\u1eef li\u1ec7u h\u1ecdc t\u1eadp th\u1ef1c t\u1ebf')).toBeNull();
    unmountStats();

    const { unmount: unmountLP } = render(<LearningPathPage onNavigate={vi.fn()} />);
    expect(await screen.findByText('Ph\u00e2n b\u1ed5 tr\u1ecdng s\u1ed1 th\u00f4ng minh')).toBeTruthy();
    expect(screen.queryByText(/Dynamic Personalization/i)).toBeNull();
    unmountLP();

    const { container: dashContainer, unmount: unmountDash } = render(<DashboardPage onNavigate={vi.fn()} />);
    expect(await screen.findByText('T\u1ed5ng quan k\u1ef9 n\u0103ng')).toBeTruthy();
    expect(screen.getByText('\u0110i\u1ec3m y\u1ebfu c\u1ea7n c\u1ea3i thi\u1ec7n')).toBeTruthy();
    expect(dashContainer.innerHTML).not.toContain('Skill Overview');
    expect(dashContainer.innerHTML).not.toContain('Weak Areas');
    expect(dashContainer.innerHTML).not.toContain('pink-');
    unmountDash();

    const { container: hubContainer } = render(<PracticeHubPage onNavigate={vi.fn()} onOpenAuth={vi.fn()} />);
    expect(hubContainer.innerHTML).not.toContain('pink-');
  });
});
