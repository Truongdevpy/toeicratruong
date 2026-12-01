import { publicStudyId } from '../utils/publicStudyId';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  LayoutDashboard,
  Map,
  Headphones,
  BookOpen,
  PenLine,
  Layers,
  Mic,
  FileEdit,
  FileText,
  Trophy,
  Users,
  Video,
  Sun,
  Moon,
  Music,
  Volume2,
  VolumeX,
  Bot,
  ShieldCheck,
  Sparkles,
  BarChart3,
  CornerDownLeft,
  ArrowUp,
  ArrowDown,
  X,
  Loader2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { useOptionalBackgroundMusic } from '../context/BackgroundMusicContext';
import { api } from '../services/api';
import { isMacPlatform } from '../utils/keyboardPlatform';

export interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigate: (path: string) => void;
  onOpenAITutor?: () => void;
}

type CommandGroup = 'navigation' | 'catalog' | 'system';

interface CommandItem {
  id: string;
  group: CommandGroup;
  label: string;
  subtitle?: string;
  badge?: string;
  keywords?: string;
  icon: React.ComponentType<{ className?: string }>;
  onSelect: () => void;
}

export function normalizeSearchText(text: string): string {
  return (text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\u0111/g, 'd')
    .replace(/\u0110/g, 'D')
    .toLowerCase()
    .trim();
}

const GROUP_LABELS: Record<CommandGroup, string> = {
  navigation: 'Nhảy nhanh đến trang / Kỹ năng',
  catalog: 'Đề thi & Video bài giảng',
  system: 'Thao tác hệ thống tức thì',
};

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  isOpen,
  onClose,
  onNavigate,
  onOpenAITutor,
}) => {
  const { user } = useAuth();
  const { settings, updateSettings, toggleSfx } = useSettings();
  const bgm = useOptionalBackgroundMusic();

  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [catalogTests, setCatalogTests] = useState<any[]>([]);
  const [catalogVideos, setCatalogVideos] = useState<any[]>([]);
  const [isSearchingCatalog, setIsSearchingCatalog] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const searchSeqRef = useRef(0);

  const isDark = settings.theme === 'dark';
  const isBgmOn = bgm ? bgm.isEnabled : Boolean(settings.bgmEnabled);
  const isSfxOn = Boolean(settings.soundEffectsEnabled ?? settings.sfx);
  const isMac = useMemo(() => isMacPlatform(), []);

  // Reset query and focus search input whenever palette opens
  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setActiveIndex(0);
    setCatalogTests([]);
    setCatalogVideos([]);
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 10);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  // Debounced live search for Tests & Video lessons when query >= 2 chars
  useEffect(() => {
    if (!isOpen) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setCatalogTests([]);
      setCatalogVideos([]);
      setIsSearchingCatalog(false);
      return;
    }

    const seq = ++searchSeqRef.current;
    setIsSearchingCatalog(true);

    const timer = window.setTimeout(async () => {
      try {
        const [testsRes, videosRes] = await Promise.allSettled([
          api.getTests({ search: trimmed, limit: 6 }),
          api.getVideoLessons({ search: trimmed }),
        ]);

        if (seq !== searchSeqRef.current) return;

        if (testsRes.status === 'fulfilled' && testsRes.value) {
          const rawTests = Array.isArray(testsRes.value)
            ? testsRes.value
            : Array.isArray(testsRes.value.tests)
            ? testsRes.value.tests
            : [];
          setCatalogTests(rawTests.slice(0, 6));
        } else {
          setCatalogTests([]);
        }

        if (videosRes.status === 'fulfilled' && videosRes.value) {
          const rawVideos = Array.isArray(videosRes.value)
            ? videosRes.value
            : Array.isArray(videosRes.value.videos)
            ? videosRes.value.videos
            : [];
          setCatalogVideos(rawVideos.slice(0, 5));
        } else {
          setCatalogVideos([]);
        }
      } finally {
        if (seq === searchSeqRef.current) {
          setIsSearchingCatalog(false);
        }
      }
    }, 160);

    return () => window.clearTimeout(timer);
  }, [isOpen, query]);

  const go = useCallback(
    (path: string) => {
      onClose();
      onNavigate(path);
    },
    [onClose, onNavigate]
  );

  // Build static Navigation & System items
  const staticItems = useMemo<CommandItem[]>(() => {
    const navItems: CommandItem[] = [
      {
        id: 'nav-dashboard',
        group: 'navigation',
        label: 'Bảng điều khiển',
        subtitle: 'Tổng quan mục tiêu, heatmap & tiến độ',
        keywords: 'dashboard bang dieu khien tong quan trang chu',
        icon: LayoutDashboard,
        onSelect: () => go('/dashboard'),
      },
      {
        id: 'nav-learning-path',
        group: 'navigation',
        label: 'Lộ trình TOEIC',
        subtitle: 'Kế hoạch học cá nhân hóa bằng AI',
        keywords: 'lo trinh toeic learning path roadmap muc tieu',
        icon: Map,
        onSelect: () => go('/learning-path'),
      },
      {
        id: 'nav-listening',
        group: 'navigation',
        label: 'Luyện nghe Part 1–4',
        subtitle: 'Audio chuẩn phòng thi & transcript song ngữ',
        keywords: 'luyen nghe listening part 1 part 2 part 3 part 4 audio',
        icon: Headphones,
        onSelect: () => go('/practice/listening'),
      },
      {
        id: 'nav-reading',
        group: 'navigation',
        label: 'Luyện đọc Part 5–7',
        subtitle: 'Ngữ pháp, điền từ & đọc hiểu chia đôi màn hình',
        keywords: 'luyen doc reading part 5 part 6 part 7 ngu phap',
        icon: BookOpen,
        onSelect: () => go('/practice/reading'),
      },
      {
        id: 'nav-dictation',
        group: 'navigation',
        label: 'Nghe chép',
        subtitle: 'Nghe chép chính tả từng câu',
        keywords: 'nghe chep chinh ta dictation part 1 part 2',
        icon: PenLine,
        onSelect: () => go('/practice/dictation'),
      },
      {
        id: 'nav-flashcards',
        group: 'navigation',
        label: 'Từ vựng SRS',
        subtitle: 'Thẻ ghi nhớ ôn tập ngắt quãng & lộ trình từ vựng',
        keywords: 'tu vung srs flashcards vocabulary on tap',
        icon: Layers,
        onSelect: () => go('/practice/flashcards'),
      },
      {
        id: 'nav-speaking',
        group: 'navigation',
        label: 'Speaking',
        subtitle: 'Shadowing & Luyện nói TOEIC chấm điểm AI',
        keywords: 'speaking luyen noi shadowing phat am anh anh anh my',
        icon: Mic,
        onSelect: () => go('/practice/speaking'),
      },
      {
        id: 'nav-writing',
        group: 'navigation',
        label: 'Writing',
        subtitle: 'Luyện viết TOEIC Writing 3 phần chấm điểm AI',
        keywords: 'writing luyen viet email essay tranh',
        icon: FileEdit,
        onSelect: () => go('/practice/writing'),
      },
      {
        id: 'nav-mock-tests',
        group: 'navigation',
        label: 'Phòng thi thử',
        subtitle: 'Kho đề ETS, Hacker, Jim’s, Economy 200 câu',
        keywords: 'phong thi thu mock tests ets crack full test de thi',
        icon: FileText,
        onSelect: () => go('/mock-tests'),
      },
      {
        id: 'nav-leaderboard',
        group: 'navigation',
        label: 'Bảng xếp hạng',
        subtitle: 'Thi đua điểm số & EXP cùng học viên',
        keywords: 'bang xep hang leaderboard top thi dua exp',
        icon: Trophy,
        onSelect: () => go('/leaderboard'),
      },
      {
        id: 'nav-community',
        group: 'navigation',
        label: 'Cộng đồng',
        subtitle: 'Hỏi bài, chia sẻ kinh nghiệm & nhóm học',
        keywords: 'cong dong community hoi bai nhom hoc',
        icon: Users,
        onSelect: () => go('/community'),
      },
      {
        id: 'nav-videos',
        group: 'navigation',
        label: 'Video bài giảng',
        subtitle: 'Kho video chi?n thuật 7 Parts TOEIC',
        keywords: 'video bai giang youtube huong dan meo thi',
        icon: Video,
        onSelect: () => go('/videos'),
      },
      {
        id: 'nav-statistics',
        group: 'navigation',
        label: 'Thống kê điểm số',
        subtitle: 'Radar kỹ năng, heatmap & phân tích từng Part',
        keywords: 'thong ke diem so statistics radar chart bao cao',
        icon: BarChart3,
        onSelect: () => go('/statistics'),
      },
    ];

    const partQuickItems: CommandItem[] = [
      { id: 'part-1', part: 1, path: '/practice/listening?part=1', name: 'Luyện Part 1 — Mô tả tranh', icon: Headphones },
      { id: 'part-2', part: 2, path: '/practice/listening?part=2', name: 'Luyện Part 2 — Hỏi đáp nhanh', icon: Headphones },
      { id: 'part-3', part: 3, path: '/practice/listening?part=3', name: 'Luyện Part 3 — Hội thoại ngắn', icon: Headphones },
      { id: 'part-4', part: 4, path: '/practice/listening?part=4', name: 'Luyện Part 4 — Bài nói chuyện', icon: Headphones },
      { id: 'part-5', part: 5, path: '/practice/reading?part=5', name: 'Luyện Part 5 — Hoàn thành câu', icon: BookOpen },
      { id: 'part-6', part: 6, path: '/practice/reading?part=6', name: 'Luyện Part 6 — Hoàn thành đoạn văn', icon: BookOpen },
      { id: 'part-7', part: 7, path: '/practice/reading?part=7', name: 'Luyện Part 7 — Đọc hiểu chéo', icon: BookOpen },
    ].map((p) => ({
      id: p.id,
      group: 'catalog' as CommandGroup,
      label: p.name,
      subtitle: 'Mở thẳng bài luyện theo Part',
      badge: `Part ${p.part}`,
      keywords: `part ${p.part} p${p.part} luyen tap bai luyen`,
      icon: p.icon,
      onSelect: () => go(p.path),
    }));

    const sysItems: CommandItem[] = [
      {
        id: 'sys-toggle-theme',
        group: 'system',
        label: 'Đổi giao diện Sáng / Tối',
        subtitle: isDark ? 'Đang dùng chế độ Tối (Dark)' : 'Đang dùng chế độ Sáng (Light)',
        badge: isDark ? 'Tối' : 'Sáng',
        keywords: 'doi giao dien sang toi dark light mode theme',
        icon: isDark ? Sun : Moon,
        onSelect: () => {
          updateSettings({ theme: isDark ? 'light' : 'dark' });
          onClose();
        },
      },
      {
        id: 'sys-toggle-bgm',
        group: 'system',
        label: 'Bật / Tắt nhạc nền tập trung',
        subtitle: isBgmOn ? 'Đang bật nhạc nền YouTube' : 'Đang tắt nhạc nền',
        badge: isBgmOn ? 'Đang bật' : 'Đang tắt',
        keywords: 'bat tat nhac nen tap trung bgm music youtube',
        icon: Music,
        onSelect: () => {
          if (bgm) {
            bgm.toggleEnabled();
          } else {
            updateSettings({ bgmEnabled: !isBgmOn });
          }
          onClose();
        },
      },
      {
        id: 'sys-toggle-sfx',
        group: 'system',
        label: 'Bật / Tắt âm hiệu làm bài',
        subtitle: isSfxOn ? 'Đang bật hiệu ứng âm thanh SFX' : 'Đang tắt âm thanh SFX',
        badge: isSfxOn ? 'Đang bật' : 'Đang tắt',
        keywords: 'bat tat am hieu lam bai sfx sound effects am thanh',
        icon: isSfxOn ? Volume2 : VolumeX,
        onSelect: () => {
          toggleSfx();
          onClose();
        },
      },
      {
        id: 'sys-open-ai-tutor',
        group: 'system',
        label: 'Mở Gia sư AI',
        subtitle: 'Hỏi đáp ngữ pháp, từ vựng & giải thích câu hỏi',
        badge: 'AI Tutor',
        keywords: 'mo gia su ai tutor tro ly hoi dap',
        icon: Bot,
        onSelect: () => {
          onClose();
          if (onOpenAITutor) {
            onOpenAITutor();
          } else {
            onNavigate('/ai-tutor');
          }
        },
      },
    ];

    if (user?.role === 'admin') {
      sysItems.push({
        id: 'sys-open-admin',
        group: 'system',
        label: 'Vào trang Quản trị',
        subtitle: 'Trung tâm điều hành & quản lý hệ thống Admin',
        badge: 'Admin',
        keywords: 'vao trang quan tri admin portal dashboard he thong',
        icon: ShieldCheck,
        onSelect: () => go('/admin'),
      });
    }

    return [...navItems, ...partQuickItems, ...sysItems];
  }, [bgm, go, isBgmOn, isDark, isSfxOn, onClose, onNavigate, onOpenAITutor, toggleSfx, updateSettings, user?.role]);

  // Build visible grouped list based on search query
  const visibleItems = useMemo<CommandItem[]>(() => {
    const q = normalizeSearchText(query);

    const dynamicCatalogItems: CommandItem[] = [
      ...catalogTests.map((t: any) => {
        const testId = String(t.id || t.test_id || '');
        const title = String(t.name || t.title || testId);
        return {
          id: `test-${testId}`,
          group: 'catalog' as CommandGroup,
          label: title,
          subtitle: t.collection_name || t.series || 'Đề thi TOEIC phòng thi thử',
          badge: 'Đề thi',
          keywords: `${title} ${testId}`,
          icon: FileText,
          onSelect: () => go(`/mock-tests?test=${encodeURIComponent(publicStudyId(testId))}`),
        };
      }),
      ...catalogVideos.map((v: any) => {
        const vidId = String(v.id || '');
        const title = String(v.title || '').replace(/#\S+/g, '').trim();
        return {
          id: `video-${vidId}`,
          group: 'catalog' as CommandGroup,
          label: title,
          subtitle: [v.part, v.instructor, v.duration].filter(Boolean).join(' • '),
          badge: 'Video',
          keywords: `${title} ${v.part || ''} ${v.instructor || ''}`,
          icon: Video,
          onSelect: () => go(`/videos?video=${encodeURIComponent(vidId)}`),
        };
      }),
    ];

    if (!q) {
      // Without query: show all primary Navigation + System actions (skip Part shortcuts to keep initial list crisp)
      return staticItems.filter((item) => item.group !== 'catalog');
    }

    const matchedStatic = staticItems.filter((item) => {
      const hay = normalizeSearchText(`${item.label} ${item.subtitle || ''} ${item.badge || ''} ${item.keywords || ''}`);
      return hay.includes(q);
    });

    const combined = [...matchedStatic, ...dynamicCatalogItems];
    // Sort so catalog matches for searches like "ETS", "Crack", "Part 5" stay neatly grouped
    const navMatches = combined.filter((i) => i.group === 'navigation');
    const catalogMatches = combined.filter((i) => i.group === 'catalog');
    const sysMatches = combined.filter((i) => i.group === 'system');
    return [...navMatches, ...catalogMatches, ...sysMatches];
  }, [catalogTests, catalogVideos, go, query, staticItems]);

  // Clamp activeIndex when visibleItems shrinks
  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (activeIndex >= visibleItems.length && visibleItems.length > 0) {
      setActiveIndex(visibleItems.length - 1);
    }
  }, [activeIndex, visibleItems.length]);

  // Scroll active item into view
  useEffect(() => {
    const activeItem = visibleItems[activeIndex];
    if (!activeItem) return;
    const el = itemRefs.current[activeItem.id];
    el?.scrollIntoView?.({ block: 'nearest' });
  }, [activeIndex, visibleItems]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (visibleItems.length > 0) {
        setActiveIndex((prev) => (prev + 1) % visibleItems.length);
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (visibleItems.length > 0) {
        setActiveIndex((prev) => (prev - 1 + visibleItems.length) % visibleItems.length);
      }
      return;
    }
    if (e.key === 'Enter') {
      const chosen = visibleItems[activeIndex];
      if (chosen) {
        e.preventDefault();
        chosen.onSelect();
      }
    }
  };

  if (!isOpen) return null;

  const groupedSections: { group: CommandGroup; items: { item: CommandItem; flatIndex: number }[] }[] = [];
  const order: CommandGroup[] = ['navigation', 'catalog', 'system'];
  for (const grp of order) {
    const itemsInGroup = visibleItems
      .map((item, flatIndex) => ({ item, flatIndex }))
      .filter((entry) => entry.item.group === grp);
    if (itemsInGroup.length > 0) {
      groupedSections.push({ group: grp, items: itemsInGroup });
    }
  }

  return (
    <div
      data-testid="command-palette-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Tìm kiếm & Điều hướng nhanh"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={handleKeyDown}
      className="fixed inset-0 z-[120] flex items-start justify-center pt-[9vh] sm:pt-[13vh] px-3 sm:px-4 bg-slate-950/45 dark:bg-black/65 backdrop-blur-xs"
    >
      <div
        data-testid="command-palette-modal"
        className="w-full max-w-xl bg-[#FAF9F5]/95 dark:bg-[#131C31]/95 backdrop-blur-md border border-[#E7E5E4] dark:border-slate-700/80 rounded-xl shadow-[0_24px_60px_-15px_rgba(15,23,42,0.28)] dark:shadow-[0_24px_60px_-15px_rgba(0,0,0,0.65),inset_0_1px_0_0_rgba(255,255,255,0.06)] overflow-hidden animate-surface-enter"
      >
        {/* Borderless Top Search Input */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[#E7E5E4] dark:border-slate-800">
          <Search className="w-4 h-4 text-[#1E3A8A] dark:text-indigo-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm trang, đề thi ETS, Part 5, Video hoặc lệnh nhanh..."
            aria-label="Tìm kiếm nhanh"
            data-testid="command-palette-input"
            className="flex-1 min-w-0 bg-transparent border-0 outline-none focus:ring-0 text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
          />
          {isSearchingCatalog && (
            <Loader2 className="w-4 h-4 text-[#1E3A8A] dark:text-indigo-400 animate-spin shrink-0" />
          )}
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              aria-label="Xóa từ khóa"
              className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-bold text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-800 border border-[#E7E5E4] dark:border-slate-700 cursor-pointer"
          >
            ESC
          </button>
        </div>

        {/* Grouped Command List */}
        <div
          data-testid="command-palette-results"
          role="listbox"
          aria-label="Kết quả tìm kiếm nhanh"
          className="max-h-[58vh] overflow-y-auto p-2 space-y-3"
        >
          {groupedSections.length === 0 ? (
            <div className="py-10 px-4 text-center space-y-2">
              <Sparkles className="w-6 h-6 text-slate-400 mx-auto" />
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                Không tìm thấy kết quả cho &ldquo;{query}&rdquo;
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Thử gõ &ldquo;ETS&rdquo;, &ldquo;Crack&rdquo;, &ldquo;Part 5&rdquo;, &ldquo;Speaking&rdquo; hoặc &ldquo;Gia sư AI&rdquo;
              </p>
            </div>
          ) : (
            groupedSections.map((section) => (
              <div key={section.group} className="space-y-1">
                <div className="px-2.5 pt-1 pb-0.5 text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  {GROUP_LABELS[section.group]}
                </div>
                {section.items.map(({ item, flatIndex }) => {
                  const Icon = item.icon;
                  const isActive = flatIndex === activeIndex;
                  return (
                    <button
                      key={item.id}
                      ref={(el) => {
                        itemRefs.current[item.id] = el;
                      }}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      data-testid={`command-item-${item.id}`}
                      onMouseEnter={() => setActiveIndex(flatIndex)}
                      onClick={() => item.onSelect()}
                      className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-left transition-all duration-100 active:scale-[0.99] cursor-pointer ${
                        isActive
                          ? 'bg-[#1E3A8A] text-white shadow-xs'
                          : 'text-slate-800 dark:text-slate-200 hover:bg-slate-100/90 dark:hover:bg-slate-800/80'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                            isActive
                              ? 'bg-white/15 text-white'
                              : 'bg-white dark:bg-slate-800 text-[#1E3A8A] dark:text-indigo-300 border border-[#E7E5E4] dark:border-slate-700'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs sm:text-sm font-bold truncate">{item.label}</div>
                          {item.subtitle && (
                            <div
                              className={`text-[11px] truncate ${
                                isActive ? 'text-indigo-100' : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {item.subtitle}
                            </div>
                          )}
                        </div>
                      </div>

                      {item.badge && (
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold whitespace-nowrap shrink-0 ${
                            isActive
                              ? 'bg-white/20 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-[#E7E5E4] dark:border-slate-700'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        {/* Slim Bottom Shortcut Hint Bar */}
        <div className="px-4 py-2 border-t border-[#E7E5E4] dark:border-slate-800 bg-white/60 dark:bg-slate-900/60 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-3 flex-wrap">
            <span className="inline-flex items-center gap-1">
              <kbd className="inline-flex items-center px-1 py-0.5 rounded-md bg-white dark:bg-slate-800 border border-[#E7E5E4] dark:border-slate-700 text-[10px] font-bold">
                <ArrowUp className="w-2.5 h-2.5" />
              </kbd>
              <kbd className="inline-flex items-center px-1 py-0.5 rounded-md bg-white dark:bg-slate-800 border border-[#E7E5E4] dark:border-slate-700 text-[10px] font-bold">
                <ArrowDown className="w-2.5 h-2.5" />
              </kbd>
              <span>Di chuyển</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-white dark:bg-slate-800 border border-[#E7E5E4] dark:border-slate-700 text-[10px] font-bold">
                <CornerDownLeft className="w-2.5 h-2.5" />
              </kbd>
              <span>Chọn</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-white dark:bg-slate-800 border border-[#E7E5E4] dark:border-slate-700 text-[10px] font-bold">
                Esc
              </kbd>
              <span>Đóng</span>
            </span>
          </div>
          <span className="hidden sm:inline-flex items-center gap-1 font-semibold tabular-nums">
            <kbd className="px-1.5 py-0.5 rounded-md bg-white dark:bg-slate-800 border border-[#E7E5E4] dark:border-slate-700 text-[10px] font-bold">
              {isMac ? '⌘K' : 'Ctrl K'}
            </kbd>
          </span>
        </div>
      </div>
    </div>
  );
};
