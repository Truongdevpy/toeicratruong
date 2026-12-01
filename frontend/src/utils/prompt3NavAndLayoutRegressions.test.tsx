// @ts-nocheck
// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SettingsProvider } from '../context/SettingsContext';
import { getNavGroups } from '../config/navConfig';
import { Sidebar } from '../components/Sidebar';
import { TopBar } from '../components/TopBar';
import { GeneralSettingsModal } from '../components/GeneralSettingsModal';
import { VocabPathView, VOCAB_UNITS } from '../components/vocabulary/VocabPathView';
import { DuolingoPathView } from '../components/grammar/DuolingoPathView';
import { DictationPracticePage } from '../pages/DictationPracticePage';
import { SpeakingPracticePage } from '../pages/SpeakingPracticePage';
import { MockTestsPage } from '../pages/MockTestsPage';
import { PaymentPage } from '../pages/PaymentPage';
import * as AuthContext from '../context/AuthContext';

const nodeProc = (globalThis as any).process;
const fs = nodeProc.getBuiltinModule('node:fs');
const path = nodeProc.getBuiltinModule('node:path');

vi.mock('../services/api', () => ({
  api: {
    getDictationChallenges: vi.fn().mockResolvedValue({ challenges: [], total: 0 }),
    getDictationSets: vi.fn().mockResolvedValue({ sets: [] }),
    getShadowingLessons: vi.fn().mockResolvedValue({
      lessons: [],
      total: 265,
      category_counts: { all: 265 },
      accent_counts: { all: 265 },
    }),
    getSWTests: vi.fn().mockResolvedValue({
      tests: [
        {
          id: 'sw-1',
          name: 'ETS Speaking Test 1',
          question_count: 2,
          questions: [
            { question_type: 'Read a text aloud', prompt: 'Read the announcement.', context: 'Welcome to the conference.' },
            { question_type: 'Describe a picture', prompt: 'Describe the photo.' },
          ],
        },
      ],
    }),
    getTests: vi.fn().mockResolvedValue({
      tests: [
        {
          id: 'ets-1',
          title: 'ETS 2026 Test 1',
          total_questions: 200,
          duration_minutes: 120,
          difficulty: 'Medium',
          is_vip: true,
          test_type: 'lr_full',
          category: 'ETS 2026',
          status: 'active',
        },
      ],
    }),
    getMockTestHistory: vi.fn().mockResolvedValue({ attempts: [] }),
    getVipPlans: vi.fn().mockResolvedValue({
      plans: [
        { id: 'vip-lifetime', name: 'VIP Trọn Đời', price: 999000, original_price: 1999000, duration_days: 36500 },
      ],
    }),
    getPublicBankInfo: vi.fn().mockResolvedValue({}),
    getPaymentHistory: vi.fn().mockResolvedValue({ payments: [] }),
    getNotifications: vi.fn().mockResolvedValue({ notifications: [] }),
  },
}));

describe('PROMPT 3/7: Navigation, Header, Focus Mode, Safe Padding & Page Layout Regressions', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    Element.prototype.scrollIntoView = vi.fn();
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({
      user: { id: 10, email: 'sv@toeic.vn', full_name: 'Nguyễn Văn A', role: 'student', is_vip: false, target_score: 750 },
      profile: { target_score: 750, streak_days: 4, coins: 120 },
      unreadNotifications: 0,
      isLoading: false,
      logout: vi.fn(),
      refreshMe: vi.fn(),
    } as any);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('1. Streamlines Sidebar to 10 compact items across 3 groups with accordion closed by default on /dashboard and Hồ sơ & mục tiêu on avatar menu', () => {
    const groups = getNavGroups('vi');
    expect(groups.map((g) => g.id)).toEqual(['study', 'progress', 'account']);
    const totalTopItems = groups.reduce((sum, g) => sum + g.items.length, 0);
    expect(totalTopItems).toBe(10);
    expect(groups.flatMap((g) => g.items).some((i) => i.id === 'profile')).toBe(false);

    const { rerender } = render(
      <SettingsProvider>
        <Sidebar currentPath="/dashboard" isCollapsed={false} onToggleCollapse={vi.fn()} onNavigate={vi.fn()} onOpenAuth={vi.fn()} />
      </SettingsProvider>
    );
    expect(screen.queryByText('Luyện nghe (Part 1-4)')).toBeNull();
    fireEvent.click(screen.getByTestId('sidebar-accordion-practice-hub'));
    expect(screen.getByText('Luyện nghe (Part 1-4)')).toBeTruthy();

    // Avatar footer menu contains "Hồ sơ & mục tiêu"
    fireEvent.click(screen.getByRole('button', { name: /Nguyễn Văn A/i }));
    expect(screen.getByText('Hồ sơ & mục tiêu')).toBeTruthy();

    rerender(
      <SettingsProvider>
        <Sidebar currentPath="/practice/listening" isCollapsed={false} onToggleCollapse={vi.fn()} onNavigate={vi.fn()} onOpenAuth={vi.fn()} />
      </SettingsProvider>
    );
    expect(screen.getByText('Luyện nghe (Part 1-4)')).toBeTruthy();
  });

  it('2. Keeps Tablet TopBar (< 1024px) to <= 5 compact elements and provides Fullscreen toggle in GeneralSettingsModal', () => {
    render(
      <SettingsProvider>
        <TopBar
          onNavigate={vi.fn()}
          onOpenAuth={vi.fn()}
          onOpenSettings={vi.fn()}
          onOpenFeedback={vi.fn()}
        />
        <GeneralSettingsModal isOpen={true} onClose={vi.fn()} />
      </SettingsProvider>
    );

    const searchBtn = screen.getByTestId('topbar-command-palette-btn');
    expect(searchBtn.className).toContain('max-w-[200px]');
    expect(screen.getByTestId('topbar-compact-status-pill').className).toContain('lg:hidden');
    expect(screen.getByTestId('theme-toggle-btn').className).toContain('inline-flex');
    expect(screen.getByTestId('settings-fullscreen-btn')).toBeTruthy();
  });

  it('3. Enables Focus Mode on /survey & onboarding routes and enforces pb-32 md:pb-24 safe padding on list pages', async () => {
    const appSrc = fs.readFileSync(path.resolve(nodeProc.cwd(), 'src/App.tsx'), 'utf8');
    expect(appSrc).toContain("case '/survey':");
    expect(appSrc).toContain("normalizedCurrentPath === '/survey'");
    expect(appSrc).toContain('hideFloatingSupport = isPracticeOrExamMode || isPlacementOrExamFocusRoute || isOnboardingFlow');

    for (const rel of [
      'src/pages/ListeningPracticePage.tsx',
      'src/pages/ReadingPracticePage.tsx',
      'src/pages/MockTestsPage.tsx',
      'src/pages/SpeakingPracticePage.tsx',
      'src/pages/PaymentPage.tsx',
      'src/pages/DictationPracticePage.tsx',
      'src/pages/VideoLessonsPage.tsx',
    ]) {
      const content = fs.readFileSync(path.resolve(nodeProc.cwd(), rel), 'utf8');
      expect(content, `${rel} should include pb-32 md:pb-24`).toContain('pb-32 md:pb-24');
    }

    const { container } = render(
      <SettingsProvider>
        <PaymentPage onNavigate={vi.fn()} />
      </SettingsProvider>
    );
    expect(await screen.findByText('VIP Trọn Đời')).toBeTruthy();
    expect(container.firstElementChild?.className).toContain('pb-32 md:pb-24');
  });

  it('4. Replaces floating ↓ with inline "Đi tới bài đang học" button and renders Mobile Bottom Sheet on Vocab & Grammar paths', () => {
    const { unmount } = render(
      <VocabPathView
        progress={{ userId: 10, hearts: 5, nodes: {}, skippedTopics: [], totalXp: 0 }}
        onSelectNode={vi.fn()}
      />
    );
    expect(screen.queryByTitle('Cuộn tới bài đang học')).toBeNull();
    const vocabInlineBtn = screen.getByTestId('vocab-scroll-to-current');
    expect(vocabInlineBtn.textContent).toContain('Đi tới bài đang học');
    expect(vocabInlineBtn.className).not.toContain('fixed');

    const vocabNodeTitle = screen.getByText(VOCAB_UNITS[0].nodes[0].title);
    const vocabNodeBtn = vocabNodeTitle.parentElement!.parentElement!.querySelector('button')!;
    fireEvent.click(vocabNodeBtn);
    const vocabDialog = screen.getByRole('dialog');
    expect(vocabDialog.className).toContain('fixed inset-x-0 bottom-0');
    expect(vocabDialog.className).toContain('rounded-t-xl');
    expect(vocabDialog.className).toContain('sm:bottom-full');
    unmount();

    const topic = { id: 'noun', title_vi: 'Danh từ', title_en: 'Nouns' } as any;
    const nodes = [
      { id: 'noun-node-0', unitId: 'noun', title: 'Danh từ cơ bản', subtitle: 'Cơ bản', type: 'lesson', xpReward: 20, questionCount: 5, level: 1, order: 1 },
    ] as any;
    render(
      <DuolingoPathView
        topics={[topic]}
        allNodes={nodes}
        progress={{ userId: 10, hearts: 5, nodes: {}, skippedTopics: [], totalXp: 0 }}
        isVip={false}
        onSelectTopic={vi.fn()}
        onOpenNode={vi.fn()}
      />
    );
    expect(screen.queryByTitle('Cuộn tới bài đang học')).toBeNull();
    const grammarInlineBtn = screen.getByTestId('grammar-scroll-to-current');
    expect(grammarInlineBtn.textContent).toContain('Đi tới bài đang học');
    fireEvent.click(screen.getByRole('button', { name: 'Lý thuyết trọng tâm' }));
    const grammarPreview = screen.getByTestId('grammar-lesson-preview');
    expect(grammarPreview.className).toContain('fixed inset-x-0 bottom-0');
    expect(grammarPreview.className).toContain('rounded-t-xl');
  });

  it('5. Fixes MockTests VIP Pro nowrap & clickable title, Dictation lg:grid-cols-4, and Speaking mobile ☰ Đề + full-width AI grade button', async () => {
    render(
      <SettingsProvider>
        <MockTestsPage onNavigate={vi.fn()} />
      </SettingsProvider>
    );
    const vipBadge = await screen.findByText('VIP Pro');
    expect(vipBadge.className).toContain('whitespace-nowrap');
    expect(vipBadge.className).toContain('shrink-0');
    const titleEl = screen.getByText('ETS 2026 Test 1');
    expect(titleEl.getAttribute('title')).toBe('Xem chi tiết đề thi');
    cleanup();

    const { container: dictContainer } = render(
      <SettingsProvider>
        <DictationPracticePage onNavigate={vi.fn()} />
      </SettingsProvider>
    );
    await screen.findByText('Nghe chép chính tả');
    expect(dictContainer.innerHTML).toContain('grid-cols-2 lg:grid-cols-4 gap-3 pt-1');
    cleanup();

    render(
      <SettingsProvider>
        <SpeakingPracticePage onNavigate={vi.fn()} />
      </SettingsProvider>
    );
    const etsTab = await screen.findByRole('button', { name: /ETS Speaking/i });
    fireEvent.click(etsTab);
    const startBtn = await screen.findByRole('button', { name: /Luyện ngay/i });
    fireEvent.click(startBtn);

    const backBtn = await screen.findByRole('button', { name: 'Quay lại danh sách đề' });
    expect(backBtn.className).toContain('whitespace-nowrap');
    expect(backBtn.textContent).toContain('☰ Đề');
    const gradeBtn = screen.getByRole('button', { name: /Chấm điểm với AI/i });
    expect(gradeBtn.className).toContain('w-full');
  });
});
