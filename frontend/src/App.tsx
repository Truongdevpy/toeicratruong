import { BrandLogo } from './components/BrandLogo';
import { SiteAnnouncement } from './components/SiteAnnouncement';
import { AdBanner } from './components/AdBanner';
import React, { useState, useEffect, useRef } from 'react';
import { cancelNavigationRequests, readSessionRevision, REQUEST_FAILED, SESSION_EXPIRED } from './services/apiRequest';
import type { RequestFailureNotice } from './services/apiRequest';
import { api } from './services/api';
import { AuthProvider } from './context/AuthContext';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { BottomTabBar } from './components/BottomTabBar';
import { LegalLinks, LegalPage, MaintenancePage } from './pages/LegalPage';
import { FloatingChatButton } from './components/FloatingChatButton';
import { MessageToast } from './components/MessageToast';
import { SelectionTranslator } from './components/SelectionTranslator';
import { AuthRequiredGate } from './components/AuthRequiredGate';
import { ErrorBoundary } from './components/ErrorBoundary';
import { useAuth } from './context/AuthContext';
import { SettingsProvider, useOptionalSettings, useSettings } from './context/SettingsContext';
import { BackgroundMusicProvider } from './context/BackgroundMusicContext';
import { FloatingDockProvider } from './context/FloatingDockContext';
import { PageLoadingProvider, useOptionalPageLoading } from './context/PageLoadingContext';
import { TRANSLATIONS } from './i18n/translations';
import { publicStudyPath } from './utils/publicStudyId';
import { getMockTestIdFromPath } from './utils/deeplink';
import { EmptyState } from './components/common/EmptyState';
import { applySeoMetadata } from './utils/seo';
import { guides } from './utils/seoPages';

// Eagerly loaded landing page
import { HomePage } from './pages/HomePage';

// Code-split lazy-loaded pages for high performance
const OnboardingPage = React.lazy(() => import('./pages/OnboardingPage').then(m => ({ default: m.OnboardingPage })));
const PlacementTestPage = React.lazy(() => import('./pages/PlacementTestPage').then(m => ({ default: m.PlacementTestPage })));
const PlacementResultPage = React.lazy(() => import('./pages/PlacementResultPage').then(m => ({ default: m.PlacementResultPage })));
const LearningPathPage = React.lazy(() => import('./pages/LearningPathPage').then(m => ({ default: m.LearningPathPage })));
const DashboardPage = React.lazy(() => import('./pages/DashboardPage').then(m => ({ default: m.DashboardPage })));
const PracticeHubPage = React.lazy(() => import('./pages/PracticeHubPage').then(m => ({ default: m.PracticeHubPage })));
const ListeningPracticePage = React.lazy(() => import('./pages/ListeningPracticePage').then(m => ({ default: m.ListeningPracticePage })));
const ReadingPracticePage = React.lazy(() => import('./pages/ReadingPracticePage').then(m => ({ default: m.ReadingPracticePage })));
const DictationPracticePage = React.lazy(() => import('./pages/DictationPracticePage').then(m => ({ default: m.DictationPracticePage })));
const FlashcardsPage = React.lazy(() => import('./pages/FlashcardsPage').then(m => ({ default: m.FlashcardsPage })));
const VocabularyPage = React.lazy(() => import('./pages/VocabularyPage').then(m => ({ default: m.VocabularyPage })));
const GrammarPage = React.lazy(() => import('./pages/GrammarPage').then(m => ({ default: m.GrammarPage })));
const AITutorPage = React.lazy(() => import('./pages/AITutorPage').then(m => ({ default: m.AITutorPage })));
const MockTestsPage = React.lazy(() => import('./pages/MockTestsPage').then(m => ({ default: m.MockTestsPage })));
const StatisticsPage = React.lazy(() => import('./pages/StatisticsPage').then(m => ({ default: m.StatisticsPage })));
const CommunityPage = React.lazy(() => import('./pages/CommunityPage').then(m => ({ default: m.CommunityPage })));
const AchievementsPage = React.lazy(() => import('./pages/AchievementsPage').then(m => ({ default: m.AchievementsPage })));
const AdminPage = React.lazy(() => import('./pages/AdminPage').then(m => ({ default: m.AdminPage })));
const LeaderboardPage = React.lazy(() => import('./pages/LeaderboardPage').then(m => ({ default: m.LeaderboardPage })));
const SpeakingPracticePage = React.lazy(() => import('./pages/SpeakingPracticePage').then(m => ({ default: m.SpeakingPracticePage })));
const WritingPracticePage = React.lazy(() => import('./pages/WritingPracticePage').then(m => ({ default: m.WritingPracticePage })));
const VideoLessonsPage = React.lazy(() => import('./pages/VideoLessonsPage').then(m => ({ default: m.VideoLessonsPage })));
const PaymentPage = React.lazy(() => import('./pages/PaymentPage').then(m => ({ default: m.PaymentPage })));
const DesignPreviewPage = React.lazy(() => import('./pages/DesignPreviewPage').then(m => ({ default: m.DesignPreviewPage })));
const ArenaGamePage = React.lazy(() => import('./pages/ArenaGamePage').then(m => ({ default: m.ArenaGamePage })));
const ProfilePage = React.lazy(() => import('./pages/ProfilePage').then(m => ({ default: m.ProfilePage })));
const OnboardingSurveyPage = React.lazy(() => import('./pages/OnboardingSurveyPage').then(m => ({ default: m.OnboardingSurveyPage })));
const QuickPlacementTestPage = React.lazy(() => import('./pages/QuickPlacementTestPage').then(m => ({ default: m.QuickPlacementTestPage })));
const ReferralPage = React.lazy(() => import('./pages/ReferralPage').then(m => ({ default: m.ReferralPage })));
const SeoLandingPage = React.lazy(() => import('./pages/SeoLandingPage').then(m => ({ default: m.SeoLandingPage })));
const AuthModal = React.lazy(() => import('./components/AuthModal').then(m => ({ default: m.AuthModal })));
const ChatModal = React.lazy(() => import('./components/ChatModal').then(m => ({ default: m.ChatModal })));
const UserProfileModal = React.lazy(() => import('./components/UserProfileModal').then(m => ({ default: m.UserProfileModal })));
const EditProfileModal = React.lazy(() => import('./components/EditProfileModal').then(m => ({ default: m.EditProfileModal })));
const CommandPalette = React.lazy(() => import('./components/CommandPalette').then(m => ({ default: m.CommandPalette })));
const FeedbackModal = React.lazy(() => import('./components/FeedbackModal').then(m => ({ default: m.FeedbackModal })));
const FloatingAITutor = React.lazy(() => import('./components/FloatingAITutor').then(m => ({ default: m.FloatingAITutor })));
const RBACMatrixModal = React.lazy(() => import('./components/RBACMatrixModal').then(m => ({ default: m.RBACMatrixModal })));
const CoinRewardModal = React.lazy(() => import('./components/CoinRewardModal').then(m => ({ default: m.CoinRewardModal })));
const GeneralSettingsModal = React.lazy(() => import('./components/GeneralSettingsModal').then(m => ({ default: m.GeneralSettingsModal })));

function DeferredOverlay({ active, children }: { active: boolean; children: React.ReactNode }) {
  const [opened, setOpened] = useState(active);
  if (active && !opened) setOpened(true);
  if (!active && !opened) return null;
  return <ErrorBoundary fallbackTitle="Không thể tải cửa sổ"><React.Suspense fallback={active ? (
    <div role="status" className="fixed inset-x-4 top-[18vh] z-[180] mx-auto max-w-sm rounded-xl border border-stone-200 bg-white p-5 text-sm font-semibold text-slate-700 shadow-lg dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
      Đang tải…
    </div>
  ) : null}>{children}</React.Suspense></ErrorBoundary>;
}

const PageSkeleton = () => (
  <div
    data-testid="page-skeleton"
    className="min-h-[60vh] w-full bg-[#FAF9F5] dark:bg-[#0B1120] px-4 sm:px-6 lg:px-8 py-8 space-y-6 animate-pulse"
  >
    <div className="max-w-7xl mx-auto space-y-6">
      <div className="h-8 w-56 rounded-xl bg-stone-200/80 dark:bg-slate-800/80" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="h-28 rounded-xl bg-stone-200/70 dark:bg-slate-800/70" />
        <div className="h-28 rounded-xl bg-stone-200/70 dark:bg-slate-800/70" />
        <div className="h-28 rounded-xl bg-stone-200/70 dark:bg-slate-800/70 hidden sm:block" />
        <div className="h-28 rounded-xl bg-stone-200/70 dark:bg-slate-800/70 hidden lg:block" />
      </div>
      <div className="h-64 rounded-xl bg-stone-200/70 dark:bg-slate-800/70" />
    </div>
  </div>
);

const AdminShellSkeleton = () => (
  <div
    data-testid="page-skeleton"
    className="min-h-screen w-full bg-[#FAF9F6] dark:bg-[#0B1120] flex"
  >
    <aside
      id="admin-navigation"
      className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 lg:left-0 bg-white dark:bg-[#0F172A] border-r border-stone-200 dark:border-slate-800 z-30 p-4 space-y-4 animate-pulse"
    >
      <div className="h-10 w-40 rounded-lg bg-stone-200/80 dark:bg-slate-800/80" />
      <div className="space-y-2 pt-2">
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
          <div key={i} className="h-9 rounded-lg bg-stone-100 dark:bg-slate-800/70" />
        ))}
      </div>
    </aside>
    <div data-testid="admin-shell-skeleton" className="flex-1 lg:pl-64 p-4 sm:p-6 lg:p-8 space-y-6 animate-pulse">
      <div className="h-8 w-64 rounded-xl bg-stone-200/80 dark:bg-slate-800/80" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-28 rounded-xl bg-white dark:bg-[#131C31] border border-stone-200 dark:border-slate-800" />
        ))}
      </div>
      <div className="h-72 rounded-xl bg-white dark:bg-[#131C31] border border-stone-200 dark:border-slate-800" />
    </div>
  </div>
);

function AppContent() {
  const { user, isLoading: isAuthLoading, refreshMe } = useAuth();
  const pageLoadingCtx = useOptionalPageLoading();
  const isPageLoading = Boolean(pageLoadingCtx?.isPageLoading);
  const { settings } = useSettings();
  const lang = settings.language || (typeof window !== 'undefined' && localStorage.getItem('app_language') === 'en' ? 'en' : 'vi');
  const t = TRANSLATIONS[lang] || TRANSLATIONS.vi;
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [settingsInitialSection, setSettingsInitialSection] = useState<'general' | 'bgm'>('general');
  const [currentPath, setCurrentPath] = useState<string>(() => {
    if (typeof window !== 'undefined' && window.location.pathname && window.location.pathname !== '/') {
      return publicStudyPath(window.location.pathname + window.location.search);
    }
    return '/';
  });

  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [requestNotice, setRequestNotice] = useState<RequestFailureNotice | null>(null);
  const [pageRetry, setPageRetry] = useState(0);
  const resumeAfterLogin = useRef<string | null>(null);
  const trackedRefCodesRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    try {
      const pathOnly = currentPath.split('?')[0].replace(/\/+$/, '');
      const pathRef = pathOnly.toLowerCase().startsWith('/ref/')
        ? pathOnly.slice(5).split('/')[0]
        : '';
      const searchStr = currentPath.includes('?') ? currentPath.slice(currentPath.indexOf('?')) : window.location.search;
      const searchParams = new URLSearchParams(searchStr);
      const refParam = pathRef || searchParams.get('ref');
      if (refParam) {
        const cleanRef = refParam.trim().toUpperCase();
        if (cleanRef && !trackedRefCodesRef.current.has(cleanRef)) {
          trackedRefCodesRef.current.add(cleanRef);
          localStorage.setItem('referral_code', cleanRef);
          sessionStorage.setItem('referral_code', cleanRef);
          api.trackReferralVisit(cleanRef).catch(() => {});
        }
      }
    } catch {}
  }, [currentPath]);

  useEffect(() => {
    const path = currentPath.split('?')[0].replace(/\/+$/, '').toLowerCase();
    if (user?.role === 'admin' && (path === '' || path === '/dashboard')) {
      window.history.replaceState({}, '', '/admin');
      setCurrentPath('/admin');
      return;
    }
    if (
      user &&
      user.role !== 'admin' &&
      (path === '' || path === '/') &&
      typeof window !== 'undefined' &&
      window.innerWidth < 1024
    ) {
      window.history.replaceState({}, '', '/dashboard');
      setCurrentPath('/dashboard');
    }
  }, [user, currentPath]);
  const [isRBACModalOpen, setIsRBACModalOpen] = useState(false);
  const [isCoinRewardsOpen, setIsCoinRewardsOpen] = useState(false);
  const [isFocusMode, setIsFocusMode] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('toeic_sidebar_collapsed') === 'true';
    }
    return false;
  });
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  const [isEditProfileOpen, setIsEditProfileOpen] = useState(false);
  const [isFeedbackOpen, setIsFeedbackOpen] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);

  const handleOpenRBAC = () => setIsRBACModalOpen(true);
  const handleOpenCoinRewards = () => setIsCoinRewardsOpen(true);

  // Focus mode is controlled by active runners in child components
  const [authModalTab, setAuthModalTab] = useState<'login' | 'register'>('login');
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [isAITutorOpen, setIsAITutorOpen] = useState(false);
  const [chatInitialUserId, setChatInitialUserId] = useState<number | null>(null);
  const [viewProfileUserId, setViewProfileUserId] = useState<number | null>(null);

  const handleOpenChat = (userId?: number | null) => {
    setIsAITutorOpen(false);
    setChatInitialUserId(userId || null);
    setIsChatOpen(true);
  };

  const handleToggleAITutor = () => {
    if (!isAITutorOpen) {
      setIsChatOpen(false);
    }
    setIsAITutorOpen((prev) => !prev);
  };

  const handleViewProfile = (userId: number) => {
    setViewProfileUserId(userId);
  };

  useEffect(() => {
    const syncStudyPath = () => {
      const current = window.location.pathname + window.location.search + window.location.hash;
      const canonical = publicStudyPath(current);
      if (canonical !== current) window.history.replaceState(window.history.state, '', canonical);
      return canonical.split('#')[0];
    };
    syncStudyPath();
    const handlePopState = () => {
      cancelNavigationRequests();
      setRequestNotice(null);
      setIsFocusMode(false);
      setCurrentPath(syncStudyPath());
    };
    const handleGlobalCommandShortcut = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
      }
    };
    const handleOpenCommandEvent = () => setIsCommandPaletteOpen(true);
    const handleSessionExpired = () => {
      resumeAfterLogin.current = window.location.pathname + window.location.search;
      window.history.replaceState({}, '', '/');
      setCurrentPath('/');
      setIsFocusMode(false);
      setIsAITutorOpen(false);
      setIsChatOpen(false);
      setAuthModalTab('login');
      setIsAuthModalOpen(true);
      setRequestNotice({ message: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.', canRetry: false });
    };
    const handleRequestFailure = (event: Event) => {
      const notice = (event as CustomEvent<RequestFailureNotice>).detail;
      if (notice?.message) setRequestNotice(notice);
    };
    window.addEventListener('popstate', handlePopState);
    window.addEventListener('keydown', handleGlobalCommandShortcut);
    window.addEventListener('toeic:open-command-palette', handleOpenCommandEvent);
    window.addEventListener(SESSION_EXPIRED, handleSessionExpired);
    window.addEventListener(REQUEST_FAILED, handleRequestFailure);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('keydown', handleGlobalCommandShortcut);
      window.removeEventListener('toeic:open-command-palette', handleOpenCommandEvent);
      window.removeEventListener(SESSION_EXPIRED, handleSessionExpired);
      window.removeEventListener(REQUEST_FAILED, handleRequestFailure);
    };
  }, []);

  const isGuestAllowedPath = (path: string) => {
    const p = (path.split('?')[0].split('#')[0].replace(/\/+$/, '') || '/').toLowerCase();
    return (
      p === '/' ||
      p === '/practice/dictation' ||
      p === '/dictation' ||
      p.startsWith('/practice/dictation') ||
      p === '/practice/listening/dictation' ||
      p === '/leaderboard' ||
      p === '/community' ||
      guides.some(guide => guide.path === p) ||
      p === '/referral' ||
      p === '/affiliate' ||
      p === '/pricing' ||
      p === '/vip' ||
      p === '/payment'
    );
  };

  const handleProtectedNavigate = (path: string) => {
    if (!user && !isGuestAllowedPath(path)) {
      handleOpenAuth('login');
      return;
    }
    handleNavigate(path);
  };

  const handleNavigate = (requestedPath: string) => {
    const path = publicStudyPath(requestedPath);
    if (window.location.pathname + window.location.search !== path) {
      cancelNavigationRequests();
      setRequestNotice(null);
    }
    setIsFocusMode(false);
    setCurrentPath(path);
    window.history.pushState({}, '', path);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenAuth = (tab: 'login' | 'register' = 'login') => {
    setAuthModalTab(tab);
    setIsAuthModalOpen(true);
  };
  const renderCurrentPage = () => {
    const pathname = (currentPath.split('?')[0].split('#')[0].replace(/\/+$/, '') || '/').toLowerCase();
    const cleanPath = pathname.startsWith('/admin/') ? '/admin' : getMockTestIdFromPath(pathname) ? '/mock-tests' : pathname;
    const guide = guides.find(item => item.path === cleanPath);
    if (guide) return <SeoLandingPage path={guide.path} />;

    const isPublicRoute =
      cleanPath === '/' ||
      cleanPath.startsWith('/ref/') ||
      cleanPath === '/practice/dictation' ||
      cleanPath === '/dictation' ||
      cleanPath.startsWith('/practice/dictation') ||
      cleanPath === '/practice/listening/dictation' ||
      cleanPath === '/leaderboard' ||
      cleanPath === '/community' ||
      ['/forgot-password', '/reset-password', '/terms', '/privacy', '/refund-policy', '/maintenance'].includes(cleanPath) ||
      cleanPath === '/design-preview' ||
      cleanPath === '/payment' ||
      cleanPath === '/checkout' ||
      cleanPath === '/pricing' ||
      cleanPath === '/vip';

    const isMobileHomeRedirectPending = cleanPath === '/' && Boolean(readSessionRevision())
      && typeof window !== 'undefined' && window.innerWidth < 1024;
    if (isAuthLoading && !user && (!isPublicRoute || isMobileHomeRedirectPending)) {
      return cleanPath === '/admin' ? <AdminShellSkeleton /> : <PageSkeleton />;
    }

    // Module prefix matching for subpaths and deep-links
    if (
      cleanPath === '/games' ||
      cleanPath === '/game' ||
      cleanPath === '/practice/games' ||
      cleanPath.startsWith('/games/') ||
      cleanPath.startsWith('/game/') ||
      cleanPath.startsWith('/practice/games/')
    ) {
      if (!user) {
        return (
          <AuthRequiredGate
            featureName="Đấu trường mini-game TOEIC (Arena Games)"
            featureDesc="Luyện phản xạ nhanh với 10 mini-game: Nghe chép Part 1-2, Bắn từ vựng, Cơn mưa từ và Nối từ. Vui lòng đăng nhập để tham gia đấu trường và lưu điểm số."
            onNavigate={handleNavigate}
            onOpenAuth={handleOpenAuth}
            onOpenRBAC={handleOpenRBAC}
          />
        );
      }
      return <ArenaGamePage onNavigate={handleNavigate} onFocusModeChange={setIsFocusMode} onOpenAuth={handleOpenAuth} onOpenRBAC={handleOpenRBAC} />;
    }

    if (
      cleanPath === '/practice/dictation' ||
      cleanPath === '/dictation' ||
      cleanPath.startsWith('/practice/dictation') ||
      cleanPath === '/practice/listening/dictation'
    ) {
      return <DictationPracticePage onNavigate={handleNavigate} onFocusModeChange={setIsFocusMode} onOpenAuth={handleOpenAuth} />;
    }

    if (
      cleanPath === '/practice/listening' ||
      cleanPath === '/listening' ||
      cleanPath.startsWith('/practice/listening') ||
      cleanPath.startsWith('/listening/')
    ) {
      if (!user) {
        return (
          <AuthRequiredGate
            featureName="Luyện nghe (Listening Parts 1-4)"
            featureDesc="Luyện nghe 4 Parts chuẩn ETS với audio phòng thi, transcript song ngữ và chấm điểm AI."
            onNavigate={handleNavigate}
            onOpenAuth={handleOpenAuth}
            onOpenRBAC={handleOpenRBAC}
          />
        );
      }
      return <ListeningPracticePage onNavigate={handleNavigate} onFocusModeChange={(active) => setIsFocusMode(active)} onOpenAuth={handleOpenAuth} onOpenRBAC={handleOpenRBAC} />;
    }

    if (
      cleanPath === '/practice/reading' ||
      cleanPath === '/reading' ||
      cleanPath.startsWith('/practice/reading') ||
      cleanPath.startsWith('/reading/')
    ) {
      if (!user) {
        return (
          <AuthRequiredGate
            featureName="Luyện đọc (Reading Parts 5-7)"
            featureDesc="Luyện đọc chia đôi màn hình chuẩn thi thật, phân tích ngữ pháp và tra từ ngữ cảnh."
            onNavigate={handleNavigate}
            onOpenAuth={handleOpenAuth}
            onOpenRBAC={handleOpenRBAC}
          />
        );
      }
      return <ReadingPracticePage onNavigate={handleNavigate} onFocusModeChange={(active) => setIsFocusMode(active)} onOpenAuth={handleOpenAuth} onOpenRBAC={handleOpenRBAC} />;
    }

    if (
      cleanPath === '/practice/writing' ||
      cleanPath === '/writing' ||
      cleanPath.startsWith('/practice/writing') ||
      cleanPath.startsWith('/writing/')
    ) {
      if (!user) {
        return (
          <AuthRequiredGate
            featureName="Luyện viết (TOEIC Writing)"
            featureDesc="45 đề thi viết câu theo tranh, phản hồi email và bài luận 300+ từ với chấm điểm AI."
            onNavigate={handleNavigate}
            onOpenAuth={handleOpenAuth}
            onOpenRBAC={handleOpenRBAC}
          />
        );
      }
      return <WritingPracticePage onNavigate={handleNavigate} onFocusModeChange={setIsFocusMode} onOpenAuth={handleOpenAuth} onOpenRBAC={handleOpenRBAC} />;
    }

    if (
      cleanPath === '/practice/speaking' ||
      cleanPath === '/speaking' ||
      cleanPath.startsWith('/practice/speaking') ||
      cleanPath.startsWith('/speaking/')
    ) {
      if (!user) {
        return (
          <AuthRequiredGate
            featureName="Luyện nói (TOEIC Speaking)"
            featureDesc="45 đề thi nói đọc to văn bản, miêu tả tranh và trả lời câu hỏi kèm phòng thu âm."
            onNavigate={handleNavigate}
            onOpenAuth={handleOpenAuth}
            onOpenRBAC={handleOpenRBAC}
          />
        );
      }
      return <SpeakingPracticePage onNavigate={handleNavigate} onFocusModeChange={setIsFocusMode} onOpenAuth={handleOpenAuth} onOpenRBAC={handleOpenRBAC} />;
    }

    if (
      cleanPath === '/videos' ||
      cleanPath === '/video' ||
      cleanPath === '/practice/videos' ||
      cleanPath === '/practice/video' ||
      cleanPath.startsWith('/videos/') ||
      cleanPath.startsWith('/video/') ||
      cleanPath.startsWith('/practice/videos/')
    ) {
      if (!user) {
        return (
          <AuthRequiredGate
            featureName="Kho Video Bài giảng TOEIC"
            featureDesc="Video bài giảng thực chiến từ chuyên gia: bóc tách chiến thuật 7 Parts, mẹo ngữ pháp 5 giây và giải đề thi thật ETS."
            onNavigate={handleNavigate}
            onOpenAuth={handleOpenAuth}
            onOpenRBAC={handleOpenRBAC}
          />
        );
      }
      return <VideoLessonsPage onNavigate={handleNavigate} onOpenAuth={handleOpenAuth} onOpenRBAC={handleOpenRBAC} />;
    }

    if (cleanPath.startsWith('/ref/')) {
      return <HomePage onNavigate={handleNavigate} onOpenAuth={handleOpenAuth} onOpenRBAC={handleOpenRBAC} />;
    }

    switch (cleanPath) {
      case '/terms':
      case '/privacy':
      case '/refund-policy':
        return <LegalPage path={cleanPath} />;
      case '/maintenance':
        return <MaintenancePage />;
      case '/forgot-password':
      case '/reset-password': {
        const params = new URLSearchParams(window.location.hash.slice(1));
        const recovery = cleanPath === '/reset-password'
          ? { email: params.get('email') ?? undefined, token: params.get('token') ?? undefined }
          : {};
        const leaveRecovery = (path: string) => {
          if (window.location.hash) window.history.replaceState({}, '', window.location.pathname);
          handleNavigate(path);
        };
        return <AuthModal key={cleanPath} isOpen recovery={recovery}
          onClose={() => leaveRecovery('/')}
          onSuccess={() => leaveRecovery('/dashboard')}
          onOtpVerified={(email, token) => handleNavigate(`/reset-password#${new URLSearchParams({ email, token })}`)} />;
      }
      case '/':
        if (user?.role === 'admin') return <AdminPage onNavigate={handleNavigate} />;
        return <HomePage onNavigate={handleNavigate} onOpenAuth={handleOpenAuth} onOpenRBAC={handleOpenRBAC} />;

      case '/practice':
        if (!user) {
          return (
            <AuthRequiredGate
              featureName="Khu vực Luyện tập Kỹ năng (Practice Hub)"
              featureDesc="Học viên cần đăng nhập để mở khóa Luyện Nghe, Đọc, Viết, Nói, Từ vựng và Đề thi."
              onNavigate={handleNavigate}
              onOpenAuth={handleOpenAuth}
              onOpenRBAC={handleOpenRBAC}
            />
          );
        }
        return <PracticeHubPage onNavigate={handleNavigate} onOpenAuth={handleOpenAuth} onOpenRBAC={handleOpenRBAC} />;

      case '/games':
      case '/game':
      case '/practice/games':
        if (!user) {
          return (
            <AuthRequiredGate
              featureName="Đấu trường mini-game TOEIC (Arena Games)"
              featureDesc="Luyện phản xạ nhanh với 10 mini-game: Nghe chép Part 1-2, Bắn từ vựng, Cơn mưa từ và Nối từ. Vui lòng đăng nhập để tham gia đấu trường và lưu điểm số."
              onNavigate={handleNavigate}
              onOpenAuth={handleOpenAuth}
              onOpenRBAC={handleOpenRBAC}
            />
          );
        }
        return <ArenaGamePage onNavigate={handleNavigate} onFocusModeChange={setIsFocusMode} onOpenAuth={handleOpenAuth} onOpenRBAC={handleOpenRBAC} />;

      case '/practice/dictation':
      case '/dictation':
        // RBAC: Guest can view dictation list, but practicing prompts auth
        return <DictationPracticePage onNavigate={handleNavigate} onFocusModeChange={setIsFocusMode} onOpenAuth={handleOpenAuth} />;

      case '/leaderboard':
        // RBAC: Public Leaderboard
        return <LeaderboardPage onNavigate={handleNavigate} onOpenAuth={handleOpenAuth} onViewProfile={handleViewProfile} onOpenChat={handleOpenChat} />;

      case '/community':
        // RBAC: Public Community Forum
        return <CommunityPage onNavigate={handleNavigate} onOpenChat={handleOpenChat} onViewProfile={handleViewProfile} onOpenAuth={handleOpenAuth} />;

      // GATED LEARNING MODULES: Require logged in user (Khách: ❌)
      case '/practice/listening':
      case '/listening':
        if (!user) {
          return (
            <AuthRequiredGate
              featureName="Luyện nghe (Listening Parts 1-4)"
              featureDesc="Luyện nghe 4 Parts chuẩn ETS với audio phòng thi, transcript song ngữ và chấm điểm AI."
              onNavigate={handleNavigate}
              onOpenAuth={handleOpenAuth}
              onOpenRBAC={handleOpenRBAC}
            />
          );
        }
        return <ListeningPracticePage onNavigate={handleNavigate} onFocusModeChange={(active) => setIsFocusMode(active)} onOpenAuth={handleOpenAuth} onOpenRBAC={handleOpenRBAC} />;

      case '/practice/reading':
      case '/reading':
        if (!user) {
          return (
            <AuthRequiredGate
              featureName="Luyện đọc (Reading Parts 5-7)"
              featureDesc="Luyện đọc chia đôi màn hình chuẩn thi thật, phân tích ngữ pháp và tra từ ngữ cảnh."
              onNavigate={handleNavigate}
              onOpenAuth={handleOpenAuth}
              onOpenRBAC={handleOpenRBAC}
            />
          );
        }
        return <ReadingPracticePage onNavigate={handleNavigate} onFocusModeChange={(active) => setIsFocusMode(active)} onOpenAuth={handleOpenAuth} onOpenRBAC={handleOpenRBAC} />;

      case '/practice/writing':
      case '/writing':
        if (!user) {
          return (
            <AuthRequiredGate
              featureName="Luyện viết (TOEIC Writing)"
              featureDesc="45 đề thi viết câu theo tranh, phản hồi email và bài luận 300+ từ với chấm điểm AI."
              onNavigate={handleNavigate}
              onOpenAuth={handleOpenAuth}
              onOpenRBAC={handleOpenRBAC}
            />
          );
        }
        return <WritingPracticePage onNavigate={handleNavigate} onFocusModeChange={setIsFocusMode} onOpenAuth={handleOpenAuth} onOpenRBAC={handleOpenRBAC} />;

      case '/practice/speaking':
      case '/speaking':
        if (!user) {
          return (
            <AuthRequiredGate
              featureName="Luyện nói (TOEIC Speaking)"
              featureDesc="45 đề thi nói đọc to văn bản, miêu tả tranh và trả lời câu hỏi kèm phòng thu âm."
              onNavigate={handleNavigate}
              onOpenAuth={handleOpenAuth}
              onOpenRBAC={handleOpenRBAC}
            />
          );
        }
        return <SpeakingPracticePage onNavigate={handleNavigate} onFocusModeChange={setIsFocusMode} onOpenAuth={handleOpenAuth} onOpenRBAC={handleOpenRBAC} />;

      case '/practice/vocabulary':
      case '/vocabulary':
        if (!user) {
          return (
            <AuthRequiredGate
              featureName="Kho Từ vựng theo lộ trình"
              featureDesc="Kho từ vựng cốt lõi phân theo band điểm, chủ đề thương mại và collocations thi thật."
              onNavigate={handleNavigate}
              onOpenAuth={handleOpenAuth}
              onOpenRBAC={handleOpenRBAC}
            />
          );
        }
        return <VocabularyPage onNavigate={handleNavigate} onFocusModeChange={setIsFocusMode} />;

      case '/practice/flashcards':
      case '/flashcards':
        if (!user) {
          return (
            <AuthRequiredGate
              featureName="Flashcards SRS Lặp lại ngắt quãng"
              featureDesc="Ghi nhớ từ vựng vĩnh viễn với thuật toán SuperMemo SM-2 và phát âm chuẩn IPA."
              onNavigate={handleNavigate}
              onOpenAuth={handleOpenAuth}
              onOpenRBAC={handleOpenRBAC}
            />
          );
        }
        return <FlashcardsPage onNavigate={handleNavigate} onFocusModeChange={setIsFocusMode} />;

      case '/practice/grammar':
      case '/grammar':
        if (!user) {
          return (
            <AuthRequiredGate
              featureName="Ngữ pháp TOEIC 38 chuyên đề"
              featureDesc="Lý thuyết từ loại, thì, mệnh đề quan hệ và bài tập phân tích bẫy đề thi ETS."
              onNavigate={handleNavigate}
              onOpenAuth={handleOpenAuth}
              onOpenRBAC={handleOpenRBAC}
            />
          );
        }
        return <GrammarPage onNavigate={handleNavigate} onFocusModeChange={setIsFocusMode} />;

      case '/videos':
      case '/video':
      case '/practice/videos':
      case '/practice/video':
        if (!user) {
          return (
            <AuthRequiredGate
              featureName="Kho Video Bài giảng TOEIC"
              featureDesc="Video bài giảng thực chiến từ chuyên gia 990: bóc tách chiến thuật 7 Parts và mẹo ngữ pháp 5 giây."
              onNavigate={handleNavigate}
              onOpenAuth={handleOpenAuth}
              onOpenRBAC={handleOpenRBAC}
            />
          );
        }
        return <VideoLessonsPage onNavigate={handleNavigate} onOpenAuth={handleOpenAuth} onOpenRBAC={handleOpenRBAC} />;

      case '/mock-tests':
      case '/practice/mock-tests':
      case '/mock-test':
      case '/tests':
      case '/test':
        if (!user) {
          return (
            <AuthRequiredGate
              featureName="Kho Đề thi thử TOEIC"
              featureDesc="Thi thử 200 câu format chuẩn ETS với audio phòng thi, đồng hồ đếm ngược và chấm điểm tự động."
              onNavigate={handleNavigate}
              onOpenAuth={(tab) => {
                resumeAfterLogin.current = window.location.pathname + window.location.search + window.location.hash;
                handleOpenAuth(tab);
              }}
              onOpenRBAC={handleOpenRBAC}
            />
          );
        }
        return (
          <MockTestsPage
            currentPath={currentPath}
            onNavigate={handleNavigate}
            onExamActiveChange={setIsFocusMode}
            onOpenAuth={handleOpenAuth}
            onOpenRBAC={handleOpenRBAC}
          />
        );

      case '/history':
      case '/history/tests':
      case '/history/questions':
        if (!user) {
          return (
            <AuthRequiredGate
              featureName="Lịch sử làm bài thi & câu hỏi"
              featureDesc="Xem lại chi tiết từng bài thi đã nộp, bảng điểm và các câu hỏi đã từng làm đúng/sai."
              onNavigate={handleNavigate}
              onOpenAuth={handleOpenAuth}
              onOpenRBAC={handleOpenRBAC}
            />
          );
        }
        return (
          <MockTestsPage
            currentPath={currentPath}
            onNavigate={handleNavigate}
            onExamActiveChange={setIsFocusMode}
            initialTab="test_history"
            onOpenAuth={handleOpenAuth}
            onOpenRBAC={handleOpenRBAC}
          />
        );

      case '/dashboard':
        if (user?.role === 'admin') return <AdminPage onNavigate={handleNavigate} />;
        if (!user) {
          return (
            <AuthRequiredGate
              featureName="Bảng điều khiển học viên"
              featureDesc="Theo dõi mục tiêu điểm số, thời gian học tập hôm nay, chuỗi streak và lộ trình bài học."
              onNavigate={handleNavigate}
              onOpenAuth={handleOpenAuth}
              onOpenRBAC={handleOpenRBAC}
            />
          );
        }
        return <DashboardPage onNavigate={handleNavigate} />;

      case '/statistics':
        if (!user) {
          return (
            <AuthRequiredGate
              featureName="Thống kê & Phân tích điểm số"
              featureDesc="Biểu đồ tiến độ tăng điểm, tỷ lệ chính xác 7 Parts và gợi ý tối ưu thời gian học."
              onNavigate={handleNavigate}
              onOpenAuth={handleOpenAuth}
              onOpenRBAC={handleOpenRBAC}
            />
          );
        }
        return <StatisticsPage onNavigate={handleNavigate} />;

      case '/learning-path':
        if (!user) {
          return (
            <AuthRequiredGate
              featureName="Lộ trình học thích ứng AI"
              featureDesc="Kế hoạch học tập cá nhân hóa dựa trên band điểm đầu vào và mục tiêu điểm ra trường."
              onNavigate={handleNavigate}
              onOpenAuth={handleOpenAuth}
              onOpenRBAC={handleOpenRBAC}
            />
          );
        }
        return <LearningPathPage onNavigate={handleNavigate} />;

      case '/ai-tutor':
        if (!user) {
          return (
            <AuthRequiredGate
              featureName="Trợ lý Gia sư AI TOEIC"
              featureDesc="Hỏi đáp thắc mắc ngữ pháp, phân tích bẫy câu hỏi và làm mini-quiz củng cố 1-kèm-1."
              onNavigate={handleNavigate}
              onOpenAuth={handleOpenAuth}
              onOpenRBAC={handleOpenRBAC}
            />
          );
        }
        return <AITutorPage onNavigate={handleNavigate} />;

      case '/placement':
      case '/placement-test':
        if (!user) {
          return (
            <AuthRequiredGate
              featureName="Đánh giá năng lực TOEIC"
              featureDesc="Kiểm tra trình độ nhanh 20-30 phút để AI chẩn đoán điểm số và xếp lớp lộ trình chuẩn."
              onNavigate={handleNavigate}
              onOpenAuth={handleOpenAuth}
              onOpenRBAC={handleOpenRBAC}
            />
          );
        }
        return <PlacementTestPage onNavigate={handleNavigate} onFocusModeChange={setIsFocusMode} />;

      case '/placement-result':
      case '/placement-test/result':
        if (!user) {
          return (
            <AuthRequiredGate
              featureName="Kết quả Đánh giá năng lực"
              featureDesc="Xem phân tích chi tiết điểm mạnh, điểm yếu và gợi ý lộ trình học tập cá nhân hóa."
              onNavigate={handleNavigate}
              onOpenAuth={handleOpenAuth}
              onOpenRBAC={handleOpenRBAC}
            />
          );
        }
        return <PlacementResultPage onNavigate={handleNavigate} />;

      case '/achievements':
        if (!user) {
          return (
            <AuthRequiredGate
              featureName="Bộ sưu tập Huy hiệu & Thành tích"
              featureDesc="Ghi nhận nỗ lực học tập, chuỗi ngày liên tục và các cột mốc bứt phá điểm số."
              onNavigate={handleNavigate}
              onOpenAuth={handleOpenAuth}
              onOpenRBAC={handleOpenRBAC}
            />
          );
        }
        return <AchievementsPage onNavigate={handleNavigate} />;

      case '/profile':
        if (!user) {
          return (
            <AuthRequiredGate
              featureName="Hồ sơ học viên"
              featureDesc="Cập nhật trường đại học, mục tiêu điểm số TOEIC và thiết lập lộ trình học tập cá nhân hóa."
              onNavigate={handleNavigate}
              onOpenAuth={handleOpenAuth}
              onOpenRBAC={handleOpenRBAC}
            />
          );
        }
        return <ProfilePage onNavigate={handleNavigate} onOpenAuth={handleOpenAuth} />;

      case '/survey':
      case '/onboarding/survey':
        return <OnboardingSurveyPage onNavigate={handleNavigate} />;

      case '/onboarding/placement':
        if (!user) {
          return <AuthRequiredGate featureName="Kiểm tra năng lực đầu vào"
            featureDesc="Đăng nhập để làm bài và lưu kết quả đánh giá."
            onNavigate={handleNavigate} onOpenAuth={handleOpenAuth} onOpenRBAC={handleOpenRBAC} />;
        }
        return <QuickPlacementTestPage onNavigate={handleNavigate} onFocusModeChange={setIsFocusMode} />;

      case '/referral':
      case '/affiliate':
        return <ReferralPage onNavigate={handleNavigate} onOpenAuth={handleOpenAuth} />;

      case '/onboarding':
        if (!user) {
          return (
            <AuthRequiredGate
              featureName="Cài đặt mục tiêu học tập"
              featureDesc="Cá nhân hóa mục tiêu điểm TOEIC và thời gian học mỗi ngày."
              onNavigate={handleNavigate}
              onOpenAuth={handleOpenAuth}
              onOpenRBAC={handleOpenRBAC}
            />
          );
        }
        return <OnboardingPage onNavigate={handleNavigate} />;
      case '/design-preview':
        return <DesignPreviewPage />;
      case '/payment':
      case '/checkout':
      case '/pricing':
      case '/vip':
        return <PaymentPage onNavigate={handleNavigate} onOpenAuth={handleOpenAuth} />;
      case '/admin':
        if (user?.role !== 'admin') {
          return (
            <div className="min-h-[60vh] flex items-center justify-center p-6">
              <div className="max-w-md w-full bg-white rounded-xl p-8 border border-slate-200/90 shadow-xl text-center space-y-4">
                <div className="w-14 h-14 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center mx-auto border border-amber-200 font-bold text-xl">
                  403
                </div>
                <div className="space-y-1">
                  <h2 className="text-lg font-bold text-slate-900">Khu vực dành riêng cho Quản trị viên</h2>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Bạn cần đăng nhập tài khoản Quản trị viên (Admin) để có quyền truy cập bảng điều khiển và hệ thống kiểm duyệt AI.
                  </p>
                </div>
                <div className="flex items-center justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => handleNavigate('/dashboard')}
                    className="px-3.5 sm:px-5 py-2.5 rounded-lg bg-[#1E3A8A] text-white font-bold text-xs hover:bg-[#172554] shadow-xs cursor-pointer"
                  >
                    Về Dashboard học viên
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenAuth('login')}
                    className="px-3.5 sm:px-5 py-2.5 rounded-lg border border-slate-200 text-slate-700 font-semibold text-xs hover:bg-slate-50 cursor-pointer"
                  >
                    Đăng nhập tài khoản khác
                  </button>
                </div>
              </div>
            </div>
          );
        }
        return <AdminPage onNavigate={handleNavigate} />;
      default:
        return (
          <div className="min-h-[65vh] flex items-center justify-center p-6">
            <div className="max-w-lg w-full bg-white dark:bg-slate-900 rounded-xl border border-[#E7E5E4] dark:border-slate-800 shadow-xs">
              <EmptyState
                testId="not-found-page"
                icon="not-found"
                title="404 — Không tìm thấy trang"
                description={`Đường dẫn "${cleanPath}" không tồn tại hoặc đã được di chuyển.`}
                actionLabel={user ? 'Về Bảng điều khiển' : 'Về Trang chủ'}
                onAction={() => handleNavigate(user ? '/dashboard' : '/')}
                secondaryActionLabel="Mở Kho Đề thi"
                onSecondaryAction={() => handleNavigate('/mock-tests')}
              />
            </div>
          </div>
        );
    }
  };

  const isPracticeOrExamMode = isFocusMode;
  const adminPath = currentPath.split('?')[0].split('#')[0].toLowerCase();
  const normalizedCurrentPath = adminPath.replace(/\/+$/, '') || '/';
  const isPlacementOrExamFocusRoute =
    normalizedCurrentPath === '/placement' ||
    normalizedCurrentPath === '/placement-test' ||
    normalizedCurrentPath === '/onboarding/placement' ||
    normalizedCurrentPath === '/practice/flashcards' ||
    normalizedCurrentPath === '/flashcards' ||
    normalizedCurrentPath === '/games' ||
    normalizedCurrentPath === '/game' ||
    normalizedCurrentPath === '/practice/games' ||
    normalizedCurrentPath.startsWith('/games/') ||
    normalizedCurrentPath.startsWith('/game/') ||
    normalizedCurrentPath.startsWith('/practice/games/');
  const isOnboardingFlow = normalizedCurrentPath === '/onboarding' ||
    normalizedCurrentPath === '/survey' ||
    normalizedCurrentPath === '/onboarding/survey' ||
    normalizedCurrentPath === '/onboarding/placement';
  const hideFloatingSupport = isPracticeOrExamMode || isPlacementOrExamFocusRoute || isOnboardingFlow;
  const isAnyGlobalModalOpen =
    isAuthModalOpen ||
    isRBACModalOpen ||
    isCoinRewardsOpen ||
    isSettingsModalOpen ||
    isFeedbackOpen ||
    isCommandPaletteOpen ||
    isEditProfileOpen ||
    Boolean(viewProfileUserId);
  const isAdminWorkspace = adminPath === '/admin' || adminPath.startsWith('/admin/') ||
    (user?.role === 'admin' && ['', '/dashboard'].includes(adminPath.replace(/\/+$/, '')));
  const isHomePage = (() => {
    const p = (currentPath.split('?')[0].split('#')[0].replace(/\/+$/, '') || '/').toLowerCase();
    return p === '/' || p === '';
  })();

  useEffect(() => {
    const p = normalizedCurrentPath;
    const isEn = lang === 'en';
    let pageTitle = isEn
      ? 'TOEIC Ra Truong - ETS Standard Prep'
      : 'TOEIC Ra Trường - Luyện Thi TOEIC Chuẩn ETS';
    if (p === '/dashboard') pageTitle = isEn ? 'Dashboard | TOEIC Ra Truong' : 'Bảng điều khiển | TOEIC Ra Trường';
    else if (p === '/learning-path') pageTitle = isEn ? 'Learning Path | TOEIC Ra Truong' : 'Lộ trình TOEIC | TOEIC Ra Trường';
    else if (p === '/profile') pageTitle = isEn ? 'Student Profile | TOEIC Ra Truong' : 'Hồ sơ học viên | TOEIC Ra Trường';
    else if (p === '/practice') pageTitle = isEn ? 'Practice Hub | TOEIC Ra Truong' : 'Không gian Luyện tập | TOEIC Ra Trường';
    else if (p === '/practice/listening' || p === '/listening') pageTitle = isEn ? 'Listening Practice | TOEIC Ra Truong' : 'Luyện nghe (Part 1-4) | TOEIC Ra Trường';
    else if (p === '/practice/reading' || p === '/reading') pageTitle = isEn ? 'Reading Practice | TOEIC Ra Truong' : 'Luyện đọc (Part 5-7) | TOEIC Ra Trường';
    else if (p === '/practice/dictation' || p === '/dictation' || p.startsWith('/practice/dictation') || p === '/practice/listening/dictation') pageTitle = isEn ? 'Dictation Practice | TOEIC Ra Truong' : 'Nghe chép chính tả | TOEIC Ra Trường';
    else if (p === '/practice/vocabulary' || p === '/vocabulary') pageTitle = isEn ? 'Vocabulary Path | TOEIC Ra Truong' : 'Lộ trình Từ vựng | TOEIC Ra Trường';
    else if (p === '/practice/flashcards' || p === '/flashcards') pageTitle = isEn ? 'Flashcards SRS | TOEIC Ra Truong' : 'Flashcards SRS | TOEIC Ra Trường';
    else if (p === '/practice/grammar' || p === '/grammar') pageTitle = isEn ? 'Grammar Master | TOEIC Ra Truong' : 'Ngữ pháp TOEIC | TOEIC Ra Trường';
    else if (p === '/videos' || p === '/video' || p === '/practice/videos' || p === '/practice/video') pageTitle = isEn ? 'Video Lessons | TOEIC Ra Truong' : 'Video bài giảng TOEIC | TOEIC Ra Trường';
    else if (p === '/practice/speaking' || p === '/speaking') pageTitle = isEn ? 'Speaking Practice (AI) | TOEIC Ra Truong' : 'Luyện Speaking (AI) | TOEIC Ra Trường';
    else if (p === '/practice/writing' || p === '/writing') pageTitle = isEn ? 'Writing Practice (AI) | TOEIC Ra Truong' : 'Luyện Writing (AI) | TOEIC Ra Trường';
    else if (p === '/games' || p === '/game' || p === '/practice/games' || p.startsWith('/games/') || p.startsWith('/game/') || p.startsWith('/practice/games/')) pageTitle = isEn ? 'TOEIC Arena Games | TOEIC Ra Truong' : 'Đấu trường Game TOEIC | TOEIC Ra Trường';
    else if (p === '/mock-tests' || p === '/mock-test' || p === '/tests' || p === '/test' || p.startsWith('/practice/mock-tests')) pageTitle = isEn ? 'ETS Mock Tests | TOEIC Ra Truong' : 'Đề thi thử TOEIC | TOEIC Ra Trường';
    else if (p.startsWith('/history')) pageTitle = isEn ? 'Exam History | TOEIC Ra Truong' : 'Lịch sử làm bài | TOEIC Ra Trường';
    else if (p === '/statistics') pageTitle = isEn ? 'Score Statistics | TOEIC Ra Truong' : 'Thống kê điểm số | TOEIC Ra Trường';
    else if (p === '/ai-tutor') pageTitle = isEn ? 'AI Tutor | TOEIC Ra Truong' : 'Gia sư AI TOEIC | TOEIC Ra Trường';
    else if (p === '/placement' || p === '/placement-test') pageTitle = isEn ? 'Placement Test | TOEIC Ra Truong' : 'Đánh giá năng lực TOEIC | TOEIC Ra Trường';
    else if (p === '/placement-result' || p === '/placement-test/result') pageTitle = isEn ? 'Placement Result | TOEIC Ra Truong' : 'Kết quả đánh giá năng lực | TOEIC Ra Trường';
    else if (p === '/achievements') pageTitle = isEn ? 'Achievements | TOEIC Ra Truong' : 'Huy hiệu & Thành tích | TOEIC Ra Trường';
    else if (p === '/leaderboard') pageTitle = isEn ? 'Leaderboard | TOEIC Ra Truong' : 'Bảng Xếp Hạng - Điểm TOEIC | TOEIC Ra Trường';
    else if (p === '/community') pageTitle = isEn ? 'Community | TOEIC Ra Truong' : 'Cộng đồng học viên | TOEIC Ra Trường';
    else if (p === '/vip' || p === '/pricing' || p === '/payment' || p === '/checkout') pageTitle = isEn ? 'Upgrade VIP | TOEIC Ra Truong' : 'Nâng cấp VIP | TOEIC Ra Trường';
    else if (p === '/referral' || p === '/affiliate' || p.startsWith('/ref/')) pageTitle = isEn ? 'Referral & Commission | TOEIC Ra Truong' : 'Giới thiệu & Hoa hồng | TOEIC Ra Trường';
    else if (p === '/onboarding' || p === '/survey' || p === '/onboarding/survey') pageTitle = isEn ? 'Onboarding Survey | TOEIC Ra Truong' : 'Khảo sát mục tiêu | TOEIC Ra Trường';
    else if (p === '/onboarding/placement') pageTitle = isEn ? 'Quick Placement | TOEIC Ra Truong' : 'Kiểm tra năng lực đầu vào | TOEIC Ra Trường';
    else if (p === '/admin' || p.startsWith('/admin/')) pageTitle = isEn ? 'Admin Portal | TOEIC Ra Truong' : 'Quản trị hệ thống | TOEIC Ra Trường';
    applySeoMetadata(p, pageTitle);
  }, [normalizedCurrentPath, lang]);

  return (
    <div className="min-h-screen bg-[#FAF9F6] dark:bg-[#0B1120] flex overflow-x-clip font-sans text-slate-900 dark:text-slate-100 antialiased selection:bg-[#1E3A8A] selection:text-white transition-colors">
      {!isAdminWorkspace && <SiteAnnouncement isReady={!isAuthLoading && !isPageLoading} />}
      {!isAdminWorkspace && !isAuthLoading && !isPageLoading && <AdBanner position="center_popup" isReady={!isAuthLoading && !isPageLoading} />}
      {!isPracticeOrExamMode && !isAdminWorkspace && !isOnboardingFlow && (
        <>
          {/* Desktop Left Sidebar (>=1024px) */}
          <div className="hidden lg:block shrink-0">
            <Sidebar
              currentPath={currentPath}
              isCollapsed={isSidebarCollapsed}
              onToggleCollapse={() => {
                setIsSidebarCollapsed((prev) => {
                  const next = !prev;
                  if (typeof window !== 'undefined') {
                    localStorage.setItem('toeic_sidebar_collapsed', String(next));
                  }
                  return next;
                });
              }}
              onNavigate={handleProtectedNavigate}
              onOpenAuth={handleOpenAuth}
              onOpenRBAC={handleOpenRBAC}
              onOpenSettings={() => { setSettingsInitialSection('general'); setIsSettingsModalOpen(true); }}
              onOpenProfileModal={() => setIsEditProfileOpen(true)}
              onOpenFeedback={() => setIsFeedbackOpen(true)}
            />
          </div>

          {/* Mobile Drawer Navigation (<1024px) */}
          {isMobileDrawerOpen && (
            <div className="lg:hidden fixed inset-0 z-50 flex">
              <div
                className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs transition-opacity"
                onClick={() => setIsMobileDrawerOpen(false)}
                aria-hidden="true"
              />
              <Sidebar
                currentPath={currentPath}
                isCollapsed={false}
                isMobileDrawer={true}
                onCloseMobileDrawer={() => setIsMobileDrawerOpen(false)}
                onToggleCollapse={() => {}}
                onNavigate={handleProtectedNavigate}
                onOpenAuth={handleOpenAuth}
                onOpenRBAC={handleOpenRBAC}
                onOpenSettings={() => { setSettingsInitialSection('general'); setIsSettingsModalOpen(true); }}
                onOpenProfileModal={() => setIsEditProfileOpen(true)}
                onOpenFeedback={() => setIsFeedbackOpen(true)}
              />
            </div>
          )}
        </>
      )}

      {/* Main Content Area with Dynamic Padding for Collapsed/Expanded Sidebar */}
      <div
        className={`flex-1 flex flex-col min-w-0 overflow-x-clip transition-[padding] duration-200 ease-in-out ${
          !isPracticeOrExamMode && !isAdminWorkspace && !isOnboardingFlow ? (isSidebarCollapsed ? 'lg:pl-[72px]' : 'lg:pl-[260px]') : ''
        }`}
      >
        {/* Slim TopBar (56px) */}
        {!isPracticeOrExamMode && !isAdminWorkspace && !isOnboardingFlow && (
          <TopBar
            onNavigate={handleProtectedNavigate}
            onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
            onOpenAuth={handleOpenAuth}
            onOpenRBAC={handleOpenRBAC}
            onOpenSettings={() => { setSettingsInitialSection('general'); setIsSettingsModalOpen(true); }}
            onOpenBgmSettings={() => { setSettingsInitialSection('bgm'); setIsSettingsModalOpen(true); }}
            onOpenCoinRewards={handleOpenCoinRewards}
            onOpenFeedback={() => setIsFeedbackOpen(true)}
            showAITutor={settings.showFloatingAITutor}
            onOpenAITutor={() => setIsAITutorOpen(true)}
            onOpenChat={() => {
              if (!isChatOpen) {
                setIsAITutorOpen(false);
              }
              setIsChatOpen((prev) => !prev);
            }}
          />
        )}

        {/* Main Page Area with ErrorBoundary & Lazy Suspense */}
        <main className={`flex-1 min-w-0 overflow-x-clip ${isAdminWorkspace ? '' : 'pb-28 md:pb-24'} transition-opacity duration-200`}>
          <ErrorBoundary key={`${isAdminWorkspace ? '/admin' : currentPath}:${pageRetry}`}>
            <React.Suspense fallback={isAdminWorkspace ? <AdminShellSkeleton /> : <PageSkeleton />}>
              {renderCurrentPage()}
            </React.Suspense>
          </ErrorBoundary>
        </main>

        {/* Footer - Chỉ hiển thị duy nhất tại trang chủ (/) */}
      {!isPracticeOrExamMode && !isAdminWorkspace && isHomePage && (
        <footer className="bg-[#F3F0E8] text-[#646058] py-10 border-t border-[#E6E2D8] dark:bg-[#090D16] dark:text-slate-400 dark:border-[#232E45]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 md:grid-cols-4 gap-8">
          <div className="space-y-3">
            <BrandLogo variant={settings.theme === 'dark' ? 'light' : 'dark'} size="sm" showSubtitle={true} subtitle="Nền tảng luyện thi chuẩn ETS" />
            <p className="text-xs text-[#646058] dark:text-slate-400 leading-relaxed">
              Nền tảng luyện thi TOEIC ứng dụng AI cá nhân hóa lộ trình học, chẩn đoán lỗi sai và mô phỏng phòng thi chuẩn ETS.
            </p>
          </div>

          <div>
            <h4 className="text-xs font-bold text-[#18181B] dark:text-white uppercase tracking-wider mb-3">{t.practiceGroup}</h4>
            <ul className="space-y-2 text-xs">
              <li><button onClick={() => handleProtectedNavigate('/practice/listening')} className="hover:text-[#1E3A8A] dark:hover:text-white cursor-pointer">{lang === 'en' ? 'Listening Practice (Parts 1-4)' : 'Luyện nghe Parts 1-4'}</button></li>
              <li><button onClick={() => handleProtectedNavigate('/practice/reading')} className="hover:text-[#1E3A8A] dark:hover:text-white cursor-pointer">{lang === 'en' ? 'Reading Practice (Parts 5-7)' : 'Luyện đọc Parts 5-7'}</button></li>
              <li><button onClick={() => handleNavigate('/practice/dictation')} className="hover:text-[#1E3A8A] dark:hover:text-white cursor-pointer">{lang === 'en' ? 'Dictation Practice' : 'Nghe chép chính tả'}</button></li>
              <li><button onClick={() => handleProtectedNavigate('/practice/speaking')} className="hover:text-[#1E3A8A] dark:hover:text-white cursor-pointer">{lang === 'en' ? 'Speaking Practice' : 'Luyện nói (Speaking)'}</button></li>
              <li><button onClick={() => handleProtectedNavigate('/practice/writing')} className="hover:text-[#1E3A8A] dark:hover:text-white cursor-pointer">{lang === 'en' ? 'Writing Practice' : 'Luyện viết (Writing)'}</button></li>
              <li><button onClick={() => handleProtectedNavigate('/practice/flashcards')} className="hover:text-[#1E3A8A] dark:hover:text-white cursor-pointer">{lang === 'en' ? 'Flashcards SRS' : 'Flashcards SRS'}</button></li>
            </ul>
          </div>

          <div>
            <h4 className="text-xs font-bold text-[#18181B] dark:text-white uppercase tracking-wider mb-3">{t.aiFeatures}</h4>
            <ul className="space-y-2 text-xs">
              <li><button onClick={() => handleProtectedNavigate('/learning-path')} className="hover:text-[#1E3A8A] dark:hover:text-white cursor-pointer">{lang === 'en' ? 'Adaptive AI Learning Path' : 'Lộ trình học thích ứng'}</button></li>
              <li><button onClick={() => handleProtectedNavigate('/ai-tutor')} className="hover:text-[#1E3A8A] dark:hover:text-white cursor-pointer">{lang === 'en' ? 'AI Tutor' : 'Gia sư AI'}</button></li>
              <li><button onClick={() => handleProtectedNavigate('/mock-tests')} className="hover:text-[#1E3A8A] dark:hover:text-white cursor-pointer">{lang === 'en' ? 'ETS Mock Tests Simulation' : 'Đề thi Crack TOEIC Vol 2'}</button></li>
              <li><button onClick={() => handleProtectedNavigate('/statistics')} className="hover:text-[#1E3A8A] dark:hover:text-white cursor-pointer">{lang === 'en' ? 'Score Statistics & Analytics' : 'Thống kê điểm số'}</button></li>
            </ul>
          </div>

          <div>
            <h4 className="text-xs font-bold text-[#18181B] dark:text-white uppercase tracking-wider mb-3">{t.accountSystem}</h4>
            <ul className="space-y-2 text-xs">
              <li><button onClick={() => handleOpenAuth('login')} className="hover:text-[#1E3A8A] dark:hover:text-white cursor-pointer">{t.login}</button></li>
              <li><button onClick={() => handleOpenAuth('register')} className="hover:text-[#1E3A8A] dark:hover:text-white cursor-pointer">{lang === 'en' ? 'Sign Up' : 'Đăng ký tài khoản'}</button></li>
              <li><button onClick={handleOpenRBAC} className="text-[#B45309] dark:text-amber-300 hover:underline font-bold flex items-center gap-1 cursor-pointer">👑 {t.planBenefits}</button></li>
              <li><button onClick={() => handleNavigate('/leaderboard')} className="text-[#1E3A8A] dark:text-[#5B7CFA] hover:underline font-semibold cursor-pointer">{t.leaderboard}</button></li>
              <li><button onClick={() => handleNavigate('/community')} className="hover:text-[#1E3A8A] dark:hover:text-white cursor-pointer">{t.community}</button></li>
              {user?.role === 'admin' && (<li><button onClick={() => handleNavigate('/admin')} className="text-[#1E3A8A] dark:text-[#5B7CFA] hover:underline font-semibold cursor-pointer">{lang === 'en' ? 'Admin Portal' : 'Cổng Quản trị Admin'}</button></li>)}
            </ul>
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 mt-8 border-t border-[#E6E2D8] dark:border-[#232E45] flex flex-col sm:flex-row items-center justify-between text-xs text-[#646058] dark:text-slate-500">
          <div>© 2026 TOEIC Ra Trường Platform. All rights reserved.</div>
          <div className="mt-2 flex flex-wrap items-center gap-4 sm:mt-0">
            <LegalLinks />
            <button
              type="button"
              onClick={() => setIsSettingsModalOpen(true)}
              className="hover:text-[#1E3A8A] dark:hover:text-[#5B7CFA] text-[#646058] dark:text-slate-400 transition-colors cursor-pointer"
            >
              ⚙️ {t.settingsTitle}
            </button>
          </div>
        </div>
      </footer>
      )}
      </div>

      {/* Mobile Bottom Tab Bar (<1024px) */}
      {!isPracticeOrExamMode && !isAdminWorkspace && (
        <BottomTabBar
          currentPath={currentPath}
          onNavigate={handleProtectedNavigate}
          onOpenAuth={handleOpenAuth}
          onOpenMoreDrawer={() => setIsMobileDrawerOpen(true)}
        />
      )}

      {/* Global Realtime Message Toast Popup */}
      {!isPracticeOrExamMode && !isAdminWorkspace && (
        <MessageToast
          currentChatUserId={isChatOpen ? chatInitialUserId : null}
          onOpenConversation={(id) => handleOpenChat(id)}
        />
      )}

      {/* Global Floating AI Tutor (DeepTutor + Gemini Socratic) */}
      {!hideFloatingSupport && !isAdminWorkspace && settings.showFloatingAITutor && (
        <ErrorBoundary fallbackTitle="Gia sư AI">
          <DeferredOverlay active={isAITutorOpen || !settings.showFloatingChat}>
            <FloatingAITutor
              isOpen={isAITutorOpen}
              onToggle={handleToggleAITutor}
              onClose={() => setIsAITutorOpen(false)}
              onOpenAuth={handleOpenAuth}
              onNavigate={handleNavigate}
              showFloatingChat={settings.showFloatingChat}
              hideTrigger={settings.showFloatingChat}
            />
          </DeferredOverlay>
        </ErrorBoundary>
      )}

      {/* Global Floating Chat Button (Góc Dưới Bên Phải) */}
      {!hideFloatingSupport && !isAdminWorkspace && normalizedCurrentPath !== '/ai-tutor' && settings.showFloatingChat && (
        <ErrorBoundary fallbackTitle="Nút tin nhắn">
          <FloatingChatButton
            isOpen={isChatOpen}
            currentPath={normalizedCurrentPath}
            isModalOpen={isAnyGlobalModalOpen}
            showAITutor={settings.showFloatingAITutor}
            onOpenAITutor={() => setIsAITutorOpen(true)}
            onOpenFeedback={() => setIsFeedbackOpen(true)}
            onToggle={() => {
              if (!isChatOpen) {
                setIsAITutorOpen(false);
              }
              setIsChatOpen((prev) => !prev);
            }}
          />
        </ErrorBoundary>
      )}

      {/* Global Private Messaging Modal */}
      <ErrorBoundary fallbackTitle="Cửa sổ tin nhắn">
        <DeferredOverlay active={!isAdminWorkspace && isChatOpen}>
          <ChatModal
            isOpen={!isAdminWorkspace && isChatOpen}
            onClose={() => setIsChatOpen(false)}
            initialUserId={chatInitialUserId}
            onViewProfile={handleViewProfile}
            onOpenAuth={handleOpenAuth}
            onOpenAITutor={() => {
              setIsChatOpen(false);
              setIsAITutorOpen(true);
            }}
          />
        </DeferredOverlay>
      </ErrorBoundary>

      {/* Global User Public Profile Modal */}
      <DeferredOverlay active={Boolean(viewProfileUserId)}>
        <UserProfileModal
          isOpen={Boolean(viewProfileUserId)}
          userId={viewProfileUserId}
          onClose={() => setViewProfileUserId(null)}
          onOpenChat={(targetUserId) => {
            setViewProfileUserId(null);
            handleOpenChat(targetUserId);
          }}
          onOpenRBAC={handleOpenRBAC}
          onNavigate={handleNavigate}
        />
      </DeferredOverlay>

      {/* Edit Profile Modal (Name & Avatar) */}
      <DeferredOverlay active={isEditProfileOpen}>
        <EditProfileModal
          isOpen={isEditProfileOpen}
          onClose={() => setIsEditProfileOpen(false)}
        />
      </DeferredOverlay>

      {/* Global Command Palette (Ctrl+K / Cmd+K) */}
      <DeferredOverlay active={isCommandPaletteOpen}>
        <CommandPalette
          isOpen={isCommandPaletteOpen}
          onClose={() => setIsCommandPaletteOpen(false)}
          onNavigate={handleProtectedNavigate}
          onOpenAITutor={() => {
            setIsChatOpen(false);
            setIsAITutorOpen(true);
          }}
        />
      </DeferredOverlay>

      {/* Global Student Feedback & Bug Report Modal */}
      <DeferredOverlay active={isFeedbackOpen}>
        <FeedbackModal
          isOpen={isFeedbackOpen}
          onClose={() => setIsFeedbackOpen(false)}
        />
      </DeferredOverlay>

      {/* Auth Modal */}
      {requestNotice && (
        <div role="alert" className="fixed inset-x-4 top-4 z-[220] mx-auto flex max-w-md items-center gap-3 rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-900 shadow-lg">
          <span className="flex-1">{requestNotice.message}</span>
          {requestNotice.canRetry && (
            <button type="button" className="shrink-0 font-bold text-[#1E3A8A]" onClick={() => {
              setRequestNotice(null);
              if (requestNotice.refreshSession) void refreshMe();
              else {
                cancelNavigationRequests();
                setPageRetry((value) => value + 1);
              }
            }}>Thử lại</button>
          )}
          <button type="button" aria-label="Đóng thông báo lỗi" onClick={() => setRequestNotice(null)}>✕</button>
        </div>
      )}
      <DeferredOverlay active={isAuthModalOpen}>
        <AuthModal
          isOpen={isAuthModalOpen}
          initialTab={authModalTab}
          onForgotPassword={() => { setIsAuthModalOpen(false); handleNavigate('/forgot-password'); }}
          onClose={() => setIsAuthModalOpen(false)}
          onSuccess={(mode?: 'login' | 'register') => {
            setIsAuthModalOpen(false);
            const pendingPath = resumeAfterLogin.current;
            resumeAfterLogin.current = null;
            setRequestNotice(null);
            if (mode === 'register') {
              handleNavigate('/onboarding/survey');
            } else {
              handleNavigate(pendingPath && pendingPath !== '/' ? pendingPath : '/dashboard');
            }
          }}
        />
      </DeferredOverlay>

      {/* Global RBAC Matrix & VIP Upgrade Modal */}
      <DeferredOverlay active={isRBACModalOpen}>
        <RBACMatrixModal
          isOpen={isRBACModalOpen}
          onClose={() => setIsRBACModalOpen(false)}
          onOpenAuth={handleOpenAuth}
          onNavigate={handleNavigate}
          onOpenCoinRewards={handleOpenCoinRewards}
        />
      </DeferredOverlay>

      {/* Global Coin Rewards & VIP Exchange Modal */}
      <DeferredOverlay active={isCoinRewardsOpen}>
        <CoinRewardModal
          isOpen={isCoinRewardsOpen}
          onClose={() => setIsCoinRewardsOpen(false)}
          onOpenAuth={handleOpenAuth}
        />
      </DeferredOverlay>

      {/* Global General Settings Modal */}
      <DeferredOverlay active={isSettingsModalOpen}>
        <GeneralSettingsModal
          isOpen={isSettingsModalOpen}
          initialSection={settingsInitialSection}
          onClose={() => { setIsSettingsModalOpen(false); setSettingsInitialSection('general'); }}
          onOpenRBAC={handleOpenRBAC}
          onOpenFeedback={() => {
            setIsSettingsModalOpen(false);
            setIsFeedbackOpen(true);
          }}
        />
      </DeferredOverlay>

      {/* Global Selection Translator (Bôi Đen Để Dịch) */}
      <SelectionTranslator />
    </div>
  );
}

const EnsureSettingsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const existing = useOptionalSettings();
  if (existing) return <>{children}</>;
  return <SettingsProvider>{children}</SettingsProvider>;
};

export default function App() {
  return (
    <AuthProvider>
      <EnsureSettingsProvider>
        <BackgroundMusicProvider>
          <PageLoadingProvider>
            <FloatingDockProvider>
              <AppContent />
            </FloatingDockProvider>
          </PageLoadingProvider>
        </BackgroundMusicProvider>
      </EnsureSettingsProvider>
    </AuthProvider>
  );
}
