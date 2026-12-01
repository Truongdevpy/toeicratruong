// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import indexHtmlRaw from '../../index.html?raw';
const nodeProc = (globalThis as unknown as { process: { cwd: () => string; getBuiltinModule: (id: string) => any } }).process;
const nodeFs = nodeProc.getBuiltinModule('node:fs');
const nodePath = nodeProc.getBuiltinModule('node:path');
const indexCssRaw: string = nodeFs.readFileSync(nodePath.resolve(nodeProc.cwd(), 'src/index.css'), 'utf8');
import { SettingsProvider } from '../context/SettingsContext';
import { PageLoadingProvider, useOptionalPageLoading, useReportPageLoading } from '../context/PageLoadingContext';
import { FloatingDockProvider } from '../context/FloatingDockContext';
import { ProgressBar } from '../components/ui/ProgressBar';
import { Pagination } from '../components/common/Pagination';
import { Sidebar } from '../components/Sidebar';
import { VocabPathView } from '../components/vocabulary/VocabPathView';
import { DuolingoPathView } from '../components/grammar/DuolingoPathView';
import { SiteAnnouncement } from '../components/SiteAnnouncement';
import { GeneralSettingsModal } from '../components/GeneralSettingsModal';
import { CustomAudioPlayer } from '../components/common/CustomAudioPlayer';
import { getNavGroups, isPracticeNavRoute } from '../config/navConfig';
import { soundEffects, isSoundEffectsEnabled } from './soundEffects';
import { VideoLessonsPage, stripSpamHashtags } from '../pages/VideoLessonsPage';
import { SpeakingPracticePage } from '../pages/SpeakingPracticePage';
import { MockTestsPage } from '../pages/MockTestsPage';
import { ProfilePage } from '../pages/ProfilePage';
import { CommunityPage } from '../pages/CommunityPage';
import { LeaderboardPage } from '../pages/LeaderboardPage';
import { PaymentPage, getPlanDiscountPercent } from '../pages/PaymentPage';
import * as AuthContext from '../context/AuthContext';
import { api } from '../services/api';

vi.mock('../services/api', () => ({
  api: {
    getSiteAnnouncement: vi.fn(),
    getPublicAdBanners: vi.fn().mockResolvedValue([]),
    getVideoLessons: vi.fn().mockResolvedValue({ videos: [] }),
    getShadowingLessons: vi.fn(),
    getSWTests: vi.fn(),
    getTests: vi.fn(),
    getMockTestHistory: vi.fn().mockResolvedValue({ attempts: [] }),
    getCommunityPosts: vi.fn().mockResolvedValue({ posts: [] }),
    getStudyGroups: vi.fn().mockResolvedValue({ groups: [] }),
    getLeaderboard: vi.fn(),
    syncLeaderboardExp: vi.fn().mockResolvedValue({}),
    getLeaderboardRules: vi.fn().mockResolvedValue(null),
    getVipPlans: vi.fn(),
    getPublicBankInfo: vi.fn().mockResolvedValue({}),
    getPaymentHistory: vi.fn().mockResolvedValue({ payments: [] }),
    getReferralInfo: vi.fn().mockResolvedValue({
      status: 'success',
      referral_code: 'ACADEMIC2026',
      share_url: 'https://toeicratruong.vn/ref/ACADEMIC2026',
      stats: {
        clicks_count: 10,
        registered_count: 2,
        vip_buyers_count: 1,
        total_commission: 150000,
        formatted_total_commission: '150.000\u0111',
        available_balance: 150000,
        formatted_available_balance: '150.000\u0111',
      },
      tier: { tier_name: '\u0110\u1ed3ng', rate_percent: 10 },
      history: [],
    }),
  },
}));

vi.mock('../services/chatService', () => ({
  chatService: {
    onNewMessage: vi.fn(() => () => {}),
    getUnreadCount: vi.fn().mockResolvedValue(0),
  },
}));

vi.mock('../services/vocabDuoService', () => ({
  vocabDuoService: { getTotalXp: vi.fn().mockReturnValue(120) },
}));

vi.mock('../services/grammarProgressService', async (importActual) => {
  const actual = await importActual<typeof import('../services/grammarProgressService')>();
  const proto = Object.getPrototypeOf(actual.grammarProgressService);
  const service = Object.assign(Object.create(proto), actual.grammarProgressService, {
    getProgress: vi.fn().mockReturnValue({ userId: 77, hearts: 5, nodes: {}, skippedTopics: [], totalXp: 90 }),
  });
  return {
    ...actual,
    grammarProgressService: service,
  };
});

const studentUser = {
  id: 77,
  email: 'hocvien@toeicai.vn',
  full_name: 'Tr\u1ea7n Minh Kh\u00f4i',
  avatar_url: '/media/khoi.jpg',
  role: 'student',
  is_vip: false,
  target_score: 750,
};

describe('Warm Academic Modern UI/UX Redesign (4 Pillars)', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.clearAllMocks();
    Element.prototype.scrollIntoView = vi.fn();
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({
      user: studentUser,
      profile: { target_score: 750, streak_days: 7, coins: 200 },
      unreadNotifications: 0,
      isLoading: false,
      logout: vi.fn(),
      refreshMe: vi.fn(),
    } as any);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    window.history.pushState({}, '', '/');
  });

  it('Pillar 1: enforces Warm Academic fonts, color tokens, tabular-nums, and muted Vocab/Grammar banners', () => {
    expect(indexHtmlRaw).toContain('Plus+Jakarta+Sans');
    expect(indexHtmlRaw).toContain('Be+Vietnam+Pro');
    expect(indexHtmlRaw).toContain('#FAF9F6');
    expect(indexHtmlRaw).toContain('#0B1120');

    expect(indexCssRaw).toContain('--color-primary: #1E3A8A');
    expect(indexCssRaw).toContain('--color-canvas: #FAF9F6');
    expect(indexCssRaw).toContain('--color-hairline: #E7E5E4');
    expect(indexCssRaw).toContain('.tabular-nums');

    const { container: pbContainer } = render(<ProgressBar value={65} showValueLabel label="Ti\u1ebfn \u0111\u1ed9" />);
    expect(pbContainer.innerHTML).toContain('#0F766E');
    expect(pbContainer.innerHTML).toContain('tabular-nums');

    const { container: vocabContainer } = render(
      <VocabPathView progress={{ userId: 77, hearts: 5, nodes: {}, skippedTopics: [], totalXp: 0 }} onSelectNode={vi.fn()} />
    );
    expect(vocabContainer.innerHTML).not.toContain('pink-');
    expect(vocabContainer.innerHTML).not.toContain('fuchsia-');

    const { container: grammarContainer } = render(
      <DuolingoPathView
        topics={[{ id: 'noun', title_vi: 'Danh t\u1eeb', title_en: 'Nouns' } as any]}
        allNodes={[{ id: 'noun-1', unitId: 'noun', title: 'B\u00e0i 1', subtitle: 'C\u01a1 b\u1ea3n', type: 'lesson', xpReward: 20, level: 1, order: 1 } as any]}
        progress={{ userId: 77, hearts: 5, nodes: {}, skippedTopics: [], totalXp: 0 }}
        isVip={false}
        onSelectTopic={vi.fn()}
        onOpenNode={vi.fn()}
      />
    );
    expect(grammarContainer.innerHTML).not.toContain('pink-');
    expect(grammarContainer.innerHTML).not.toContain('fuchsia-');
  });

  it('Pillar 2: consolidates Sidebar into 3 collapsible groups with merged VIP & Offers and keeps Profile tabs scrollable', () => {
    const groups = getNavGroups('vi');
    expect(groups).toHaveLength(3);
    expect(groups.map((g) => g.id)).toEqual(['study', 'progress', 'account']);
    const studyGroup = groups.find((g) => g.id === 'study')!;
    expect(studyGroup.items.some((i) => i.id === 'videos')).toBe(true);
    expect(studyGroup.items.find((i) => i.id === 'practice-hub')?.subItems?.length).toBe(8);
    const accountGroup = groups.find((g) => g.id === 'account')!;
    expect(accountGroup.items.some((i) => i.id === 'vip' && i.path === '/vip')).toBe(true);
    expect(isPracticeNavRoute('/practice/listening')).toBe(true);
    expect(isPracticeNavRoute('/dashboard')).toBe(false);

    // Practice group expanded on practice route, collapsed on /dashboard
    const { rerender } = render(
      <SettingsProvider>
        <Sidebar currentPath="/practice/listening" isCollapsed={false} onToggleCollapse={vi.fn()} onNavigate={vi.fn()} onOpenAuth={vi.fn()} />
      </SettingsProvider>
    );
    expect(screen.getByText('Luy\u1ec7n nghe (Part 1-4)')).toBeTruthy();

    rerender(
      <SettingsProvider>
        <Sidebar currentPath="/dashboard" isCollapsed={false} onToggleCollapse={vi.fn()} onNavigate={vi.fn()} onOpenAuth={vi.fn()} />
      </SettingsProvider>
    );
    expect(screen.queryByText('Luy\u1ec7n nghe (Part 1-4)')).toBeNull();

    // ProfilePage scrollable tab bar
    render(
      <SettingsProvider>
        <ProfilePage onNavigate={vi.fn()} />
      </SettingsProvider>
    );
    const studyTab = screen.getByRole('button', { name: /Th\u00f4ng tin h\u1ecdc t\u1eadp/i });
    expect(studyTab.className).toContain('shrink-0');
    expect(studyTab.parentElement?.className).toContain('overflow-x-auto');
    expect(studyTab.parentElement?.className).toContain('whitespace-nowrap');
  });

  it('Pillar 2 & 3: renders Speaking mobile 2-col tabs & horizontal cards, MockTests loading skeleton & flex-nowrap badges', async () => {
    vi.mocked(api.getShadowingLessons).mockResolvedValue({
      lessons: [
        {
          id: 'ipa-1',
          title: 'Nguy\u00ean \u00e2m d\u00e0i /i:/',
          category: 'pronunciation',
          channel_name: 'BBC Learning English',
          level: 'A2',
          accent: 'UK',
          duration_seconds: 95,
          duration_formatted: '01:35',
          sentence_count: 8,
          ipa_symbol: '/i:/',
          thumbnail_url: '/media/ipa-i.jpg',
        },
      ],
      total: 1,
      category_counts: { all: 265, pronunciation: 44 },
      accent_counts: { all: 265, UK: 172, US: 93 },
    } as any);
    vi.mocked(api.getSWTests).mockResolvedValue({ tests: [] } as any);

    render(
      <SettingsProvider>
        <SpeakingPracticePage onNavigate={vi.fn()} />
      </SettingsProvider>
    );

    const shadowingTab = await screen.findByRole('button', { name: /Shadowing \(265\)/i });
    const etsTab = screen.getByRole('button', { name: /ETS Speaking/i });
    expect(shadowingTab.parentElement?.className).toContain('grid-cols-2');
    expect(etsTab).toBeTruthy();
    expect(await screen.findByTestId('shadowing-horizontal-card')).toBeTruthy();
    cleanup();

    // MockTestsPage skeleton while loading (hiding 0-count flash), then flex-nowrap badge header
    let resolveTests!: (v: any) => void;
    vi.mocked(api.getTests).mockImplementation(
      () => new Promise((res) => { resolveTests = res; })
    );
    render(
      <SettingsProvider>
        <MockTestsPage onNavigate={vi.fn()} />
      </SettingsProvider>
    );
    expect(screen.getByTestId('mocktests-skeleton')).toBeTruthy();
    expect(screen.queryByText(/T\u00ecm th\u1ea5y 0 \u0111\u1ec1 thi/i)).toBeNull();

    resolveTests({
      tests: [
        {
          id: 't-100',
          title: 'ETS 2026 Test 1',
          total_questions: 200,
          duration_minutes: 120,
          is_vip: false,
          category: 'ETS 2026',
          status: 'active',
        },
      ],
    });
    const testTitle = await screen.findByText('ETS 2026 Test 1');
    const card = testTitle.closest('div[class*="rounded-"]')!;
    expect(card.innerHTML).toContain('flex-nowrap');
  });

  it('Pillar 3: cleans VideoLessons thumbnails/hashtags, filters admins from Community Top Active, stabilizes Leaderboard & PaymentPage -60%', async () => {
    expect(stripSpamHashtags('H\u01b0\u1edbng d\u1eabn Part 1 #toeic2025 #luyenthitoeic #study4')).toBe('H\u01b0\u1edbng d\u1eabn Part 1');

    const { container: vidContainer } = render(
      <SettingsProvider>
        <VideoLessonsPage onNavigate={vi.fn()} />
      </SettingsProvider>
    );
    const firstHeading = vidContainer.querySelector('h3');
    expect(firstHeading).toBeTruthy();
    expect(firstHeading?.previousElementSibling?.textContent).toBeTruthy();
    // No top-left part badge overlay inside aspect-video thumbnail
    const firstThumb = vidContainer.querySelector('.aspect-video');
    expect(firstThumb?.querySelector('.top-2.left-2')).toBeNull();
    cleanup();

    // CommunityPage non-admin Top Active
    vi.mocked(api.getLeaderboard).mockResolvedValue({
      rankings: [
        { id: 1, full_name: 'Admin Root', role: 'admin', exp_points: 9999, avatar_url: '' },
        { id: 2, full_name: 'H\u1ecdc vi\u00ean B\u00ecnh', role: 'student', exp_points: 540, avatar_url: '/media/binh.jpg' },
      ],
    } as any);
    render(
      <SettingsProvider>
        <CommunityPage onNavigate={vi.fn()} />
      </SettingsProvider>
    );
    await waitFor(() => expect(api.getLeaderboard).toHaveBeenCalledWith(expect.objectContaining({ excludeAdmins: true })));
    expect(await screen.findByText('H\u1ecdc vi\u00ean B\u00ecnh')).toBeTruthy();
    expect(screen.queryByText('Admin Root')).toBeNull();
    cleanup();

    // LeaderboardPage skeleton + rank-range Pagination
    vi.mocked(api.getLeaderboard).mockImplementation(() => new Promise(() => {}));
    render(
      <SettingsProvider>
        <FloatingDockProvider>
          <LeaderboardPage onNavigate={vi.fn()} />
        </FloatingDockProvider>
      </SettingsProvider>
    );
    expect(screen.getByTestId('leaderboard-myrank-skeleton')).toBeTruthy();
    expect(screen.queryByText('#1')).toBeNull();
    cleanup();

    const { container: pagContainer } = render(
      <Pagination
        currentPage={2}
        totalPages={4}
        totalItems={20}
        pageSize={5}
        onPageChange={vi.fn()}
        onPageSizeChange={vi.fn()}
        rangeSummary={"\u0110ang xem h\u1ea1ng #4 \u2013 #8"}
      />
    );
    expect(pagContainer.textContent).toContain('\u0110ang xem h\u1ea1ng #4 \u2013 #8');
    cleanup();

    // PaymentPage -60% & warm header & embedded Referral tab
    expect(getPlanDiscountPercent({ price: 799000, original_price: 1990000, discount_percent: 85 })).toBe(60);
    vi.mocked(api.getVipPlans).mockResolvedValue({
      plans: [
        {
          id: 'vip_lifetime',
          name: 'VIP Pro Tr\u1ecdn \u0110\u1eddi',
          price: 799000,
          original_price: 1990000,
          duration_days: 3650,
          badge: 'Ti\u1ebft ki\u1ec7m 60%',
          discount_percent: 60,
          description: 'S\u1edf h\u1eefu v\u0129nh vi\u1ec5n',
          features: ['Full'],
        },
      ],
    } as any);
    render(
      <SettingsProvider>
        <PaymentPage onNavigate={vi.fn()} />
      </SettingsProvider>
    );
    expect(await screen.findByText('-60%')).toBeTruthy();
    const referralTab = screen.getByRole('button', { name: /Gi\u1edbi thi\u1ec7u & Hoa h\u1ed3ng/i });
    fireEvent.click(referralTab);
    expect(await screen.findByText('ACADEMIC2026')).toBeTruthy();
  });

  it('Pillar 3 & 4: gates SiteAnnouncement on PageLoadingContext, supports CustomAudioPlayer shortcuts, and persists soundEffectsEnabled', async () => {
    vi.mocked(api.getSiteAnnouncement).mockResolvedValue({
      notice: { id: 99, title: 'Th\u00f4ng b\u00e1o m\u1edbi', message: 'S\u1eb5n s\u00e0ng!' },
    } as any);

    const GateHarness: React.FC<{ pageBusy: boolean; authReady: boolean }> = ({ pageBusy, authReady }) => {
      useReportPageLoading('harness', pageBusy);
      const ctx = useOptionalPageLoading();
      return <SiteAnnouncement isReady={authReady && !ctx?.isPageLoading} />;
    };

    const { rerender } = render(
      <PageLoadingProvider>
        <GateHarness pageBusy={true} authReady={false} />
      </PageLoadingProvider>
    );
    rerender(
      <PageLoadingProvider>
        <GateHarness pageBusy={true} authReady={true} />
      </PageLoadingProvider>
    );
    expect(api.getSiteAnnouncement).not.toHaveBeenCalled();

    rerender(
      <PageLoadingProvider>
        <GateHarness pageBusy={false} authReady={true} />
      </PageLoadingProvider>
    );
    expect(await screen.findByText('Th\u00f4ng b\u00e1o m\u1edbi')).toBeTruthy();
    cleanup();

    // CustomAudioPlayer controlled callbacks & keyboard shortcuts (Space, ArrowLeft, ArrowRight; ignores input)
    const onTogglePlay = vi.fn();
    const onRewind = vi.fn();
    const onForward = vi.fn();
    const onSpeedChange = vi.fn();
    const onToggleLoop = vi.fn();

    render(
      <div>
        <input aria-label="Text field" />
        <CustomAudioPlayer
          isPlaying={false}
          currentTime={10}
          duration={60}
          playbackSpeed={1.0}
          isLooping={false}
          onTogglePlay={onTogglePlay}
          onRewind={onRewind}
          onForward={onForward}
          onSpeedChange={onSpeedChange}
          onToggleLoop={onToggleLoop}
        />
      </div>
    );

    fireEvent.click(screen.getByRole('button', { name: '1.25x' }));
    expect(onSpeedChange).toHaveBeenCalledWith(1.25);

    fireEvent.click(screen.getByRole('button', { name: /L\u1eb7p l\u1ea1i c\u00e2u/i }));
    expect(onToggleLoop).toHaveBeenCalledTimes(1);

    // Shortcuts fire on window when not inside input
    fireEvent.keyDown(document.body, { code: 'Space', key: ' ' });
    fireEvent.keyDown(document.body, { key: 'ArrowLeft' });
    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    expect(onTogglePlay).toHaveBeenCalledTimes(1);
    expect(onRewind).toHaveBeenCalledWith(5);
    expect(onForward).toHaveBeenCalledWith(5);

    // Ignored inside text input
    const input = screen.getByLabelText('Text field');
    fireEvent.keyDown(input, { code: 'Space', key: ' ' });
    expect(onTogglePlay).toHaveBeenCalledTimes(1);
    cleanup();

    // soundEffects & GeneralSettingsModal persistence
    const oscMock = {
      type: 'sine',
      frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
      connect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    };
    const gainMock = {
      gain: { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
      connect: vi.fn(),
    };
    (window as any).AudioContext = vi.fn(function () {
      return {
        currentTime: 0,
        state: 'running',
        resume: vi.fn().mockResolvedValue(undefined),
        createOscillator: () => oscMock,
        createGain: () => gainMock,
        destination: {},
      };
    });

    render(
      <SettingsProvider>
        <GeneralSettingsModal isOpen={true} onClose={vi.fn()} />
      </SettingsProvider>
    );
    expect(isSoundEffectsEnabled()).toBe(true);
    soundEffects.playCorrectChime();
    expect(oscMock.start).toHaveBeenCalled();

    const callsBeforeDisable = oscMock.start.mock.calls.length;
    const toggle = screen.getByTestId('settings-sound-effects-toggle');
    fireEvent.click(toggle);
    expect(isSoundEffectsEnabled()).toBe(false);
    const saved = JSON.parse(localStorage.getItem('toeic_global_app_settings_v1') || '{}');
    expect(saved.soundEffectsEnabled).toBe(false);

    soundEffects.playWrongThud();
    expect(oscMock.start.mock.calls.length).toBe(callsBeforeDisable);
  });
});
