import React from 'react';

import {

  LayoutDashboard,

  Compass,

  Headphones,

  Volume2,

  BookOpen,

  Bookmark,

  CheckSquare,

  Mic,

  PenTool,

  Gamepad2,

  FileText,

  Sparkles,

  BarChart3,

  Trophy,

  Users,

  Home,

  Layers,

  Menu,

  Crown,

  Video,

} from 'lucide-react';



export interface NavItemConfig {

  id: string;

  label: string;

  path?: string;

  icon?: React.ComponentType<{ className?: string }>;

  desc?: string;

  isAction?: boolean;

  actionType?: 'settings' | 'rbac';
  subItems?: NavItemConfig[];

}



export interface NavGroupConfig {

  id: string;

  title: string;

  items: NavItemConfig[];

}



export interface BottomTabConfig {

  id: string;

  label: string;

  path?: string;

  icon: React.ComponentType<{ className?: string }>;

  isMore?: boolean;

}



export const isRouteActive = (currentPath: string, targetPath?: string): boolean => {

  if (!targetPath) return false;

  const current = (currentPath.split('?')[0].split('#')[0].replace(/\/+$/, '') || '/').toLowerCase();

  const target = (targetPath.split('?')[0].split('#')[0].replace(/\/+$/, '') || '/').toLowerCase();



  if (target === '/') return current === '/';

  return current === target || current.startsWith(target + '/');

};



export const getNavGroups = (lang: string = 'vi'): NavGroupConfig[] => {
  const isEn = lang === 'en';

  return [
    {
      id: 'study',
      title: isEn ? 'Study' : 'Học tập',
      items: [
        {
          id: 'dashboard',
          label: isEn ? 'Dashboard' : 'Bảng điều khiển',
          path: '/dashboard',
          icon: LayoutDashboard,
          desc: isEn ? 'Personal overview & statistics' : 'Tổng quan học tập cá nhân',
        },
        {
          id: 'learning-path',
          label: isEn ? 'Learning Path' : 'Lộ trình TOEIC',
          path: '/learning-path',
          icon: Compass,
          desc: isEn ? 'Customized study roadmap' : 'Lộ trình chinh phục mục tiêu',
        },
        {
          id: 'practice-hub',
          label: isEn ? 'Practice Skills' : 'Luyện kỹ năng',
          path: '/practice',
          icon: Layers,
          desc: isEn ? 'Listening, Reading, Vocab, Grammar, Speaking, Writing & Games' : 'Trung tâm luyện nghe, đọc, từ vựng, ngữ pháp, nói, viết & game',
          subItems: [
            {
              id: 'listening',
              label: isEn ? 'Listening (Part 1-4)' : 'Luyện nghe (Part 1-4)',
              path: '/practice/listening',
              icon: Volume2,
              desc: isEn ? 'TOEIC Listening simulation' : 'Luyện nghe theo Part chuẩn ETS',
            },
            {
              id: 'reading',
              label: isEn ? 'Reading (Part 5-7)' : 'Luyện đọc (Part 5-7)',
              path: '/practice/reading',
              icon: BookOpen,
              desc: isEn ? 'TOEIC Reading training' : 'Luyện đọc hiểu & ngữ pháp',
            },
            {
              id: 'dictation',
              label: isEn ? 'Dictation' : 'Nghe chép chính tả',
              path: '/practice/dictation',
              icon: Headphones,
              desc: isEn ? 'ETS listening dictation' : 'Luyện tai nghe chuyên sâu',
            },
            {
              id: 'vocabulary',
              label: isEn ? 'Vocabulary Path' : 'Lộ trình Từ vựng',
              path: '/practice/vocabulary',
              icon: Bookmark,
              desc: isEn ? '600 essential TOEIC words' : 'Lộ trình Chinh phục Từ vựng',
            },
            {
              id: 'grammar',
              label: isEn ? 'Grammar Master' : 'Ngữ pháp',
              path: '/practice/grammar',
              icon: CheckSquare,
              desc: isEn ? 'Gamified grammar lessons' : 'Lộ trình Chinh phục Ngữ pháp',
            },
            {
              id: 'speaking',
              label: isEn ? 'Speaking' : 'Luyện Speaking (AI)',
              path: '/practice/speaking',
              icon: Mic,
              desc: isEn ? 'AI pronunciation scoring' : 'Chấm điểm phát âm tự động',
            },
            {
              id: 'writing',
              label: isEn ? 'Writing' : 'Luyện Writing (AI)',
              path: '/practice/writing',
              icon: PenTool,
              desc: isEn ? 'Sentence & essay writing' : 'Chấm bài viết tiếng Anh AI',
            },
            {
              id: 'games',
              label: isEn ? 'Mini-Games' : 'Đấu trường Game',
              path: '/games',
              icon: Gamepad2,
              desc: isEn ? 'Vocabulary & Grammar games' : 'Luyện từ vựng & phản xạ qua 9 mini-games',
            },
          ],
        },
        {
          id: 'mock-tests',
          label: isEn ? 'Mock Tests' : 'Phòng thi thử',
          path: '/mock-tests',
          icon: FileText,
          desc: isEn ? 'Real exam conditions' : 'Kho đề thi chuẩn format ETS',
        },
        {
          id: 'videos',
          label: isEn ? 'Video Lessons' : 'Video bài giảng',
          path: '/videos',
          icon: Video,
          desc: isEn ? 'Curated YouTube TOEIC video lessons' : 'Kho bài giảng 7 Parts từ cao thủ 990',
        },
      ],
    },
    {
      id: 'progress',
      title: isEn ? 'Progress & Community' : 'Tiến độ & Cộng đồng',
      items: [
        {
          id: 'statistics',
          label: isEn ? 'Score Analytics' : 'Thống kê điểm số',
          path: '/statistics',
          icon: BarChart3,
          desc: isEn ? 'Detailed score breakdown' : 'Phân tích điểm mạnh & điểm yếu',
        },
        {
          id: 'leaderboard',
          label: isEn ? 'Leaderboard' : 'Bảng xếp hạng',
          path: '/leaderboard',
          icon: Trophy,
          desc: isEn ? 'Compete with peers' : 'Vinh danh học viên xuất sắc',
        },
        {
          id: 'ai-tutor',
          label: isEn ? 'AI Tutor' : 'Gia sư AI',
          path: '/ai-tutor',
          icon: Sparkles,
          desc: isEn ? 'Personal 1-on-1 tutoring' : 'Giải đáp mọi thắc mắc 24/7',
        },
        {
          id: 'community',
          label: isEn ? 'Community' : 'Cộng đồng học viên',
          path: '/community',
          icon: Users,
          desc: isEn ? 'Discussion & study groups' : 'Chia sẻ kinh nghiệm luyện thi',
        },
      ],
    },
    {
      id: 'account',
      title: isEn ? 'Account' : 'Tài khoản',
      items: [
        {
          id: 'vip',
          label: isEn ? 'VIP & Offers' : 'Gói VIP & Ưu đãi',
          path: '/vip',
          icon: Crown,
          desc: isEn ? 'Upgrade VIP Pro & Referral commissions' : 'Nâng cấp VIP Pro & Giới thiệu nhận hoa hồng',
        },
      ],
    },
  ];
};

const PRACTICE_TAB_PREFIXES = [
  '/practice',
  '/listening',
  '/reading',
  '/speaking',
  '/writing',
  '/vocabulary',
  '/grammar',
  '/flashcards',
  '/dictation',
  '/games',
  '/game',
  '/arena',
  '/videos',
  '/video',
];

const MOCK_TEST_TAB_PREFIXES = [
  '/practice/mock-tests',
  '/mock-tests',
  '/mock-test',
  '/tests',
  '/test',
];

export const isPracticeNavRoute = (currentPath: string): boolean => {
  const clean = (currentPath.split('?')[0].split('#')[0].replace(/\/+$/, '') || '/').toLowerCase();
  return PRACTICE_TAB_PREFIXES.some((prefix) => clean === prefix || clean.startsWith(prefix + '/'));
};

export const getBottomTabs = (lang: string = 'vi', isAuthenticated: boolean = false): BottomTabConfig[] => {
  const isEn = lang === 'en';

  return [
    {
      id: 'home',
      label: isAuthenticated ? (isEn ? 'Dashboard' : 'Tổng quan') : (isEn ? 'Home' : 'Trang chủ'),
      path: isAuthenticated ? '/dashboard' : '/',
      icon: isAuthenticated ? LayoutDashboard : Home,
    },
    {
      id: 'learning-path',
      label: isEn ? 'Roadmap' : 'Lộ trình',
      path: '/learning-path',
      icon: Compass,
    },
    {
      id: 'practice',
      label: isEn ? 'Practice' : 'Luyện tập',
      path: '/practice',
      icon: Layers,
    },
    {
      id: 'mock-tests',
      label: isEn ? 'Tests' : 'Đề thi',
      path: '/mock-tests',
      icon: FileText,
    },
    {
      id: 'more',
      label: isEn ? 'More' : 'Thêm',
      icon: Menu,
      isMore: true,
    },
  ];
};

export const getActiveBottomTabId = (currentPath: string): string => {
  const clean = (currentPath.split('?')[0].split('#')[0].replace(/\/+$/, '') || '/').toLowerCase();

  if (clean === '/' || clean === '/dashboard' || clean.startsWith('/dashboard/') || clean.startsWith('/ref/')) {
    return 'home';
  }
  if (clean === '/learning-path' || clean.startsWith('/learning-path/')) {
    return 'learning-path';
  }
  if (MOCK_TEST_TAB_PREFIXES.some((prefix) => clean === prefix || clean.startsWith(prefix + '/'))) {
    return 'mock-tests';
  }
  if (PRACTICE_TAB_PREFIXES.some((prefix) => clean === prefix || clean.startsWith(prefix + '/'))) {
    return 'practice';
  }
  return 'more';
};
