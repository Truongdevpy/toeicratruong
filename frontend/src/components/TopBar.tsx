import React, { useState } from 'react';
import {
  Crown,
  Flame,
  Coins,
  Bell,
  Settings,
  Sun,
  Moon,
  MessageSquareHeart,
  Search,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { TRANSLATIONS } from '../i18n/translations';
import { NotificationsDrawer } from './NotificationsDrawer';
import { BrandLogoMark } from './BrandLogo';
import { HeaderMusicControl } from './HeaderMusicControl';
import { isMacPlatform } from '../utils/keyboardPlatform';

interface TopBarProps {
  onNavigate: (path: string) => void;
  onOpenAuth: (tab?: 'login' | 'register') => void;
  onOpenRBAC?: () => void;
  onOpenSettings?: () => void;
  onOpenBgmSettings?: () => void;
  onOpenCoinRewards?: () => void;
  onOpenFeedback?: () => void;
  onOpenChat?: () => void;
  onOpenAITutor?: () => void;
  onOpenCommandPalette?: () => void;
  showAITutor?: boolean;
  showSupportMenu?: boolean;
}

export const TopBar: React.FC<TopBarProps> = ({
  onNavigate,
  onOpenAuth: _onOpenAuth,
  onOpenRBAC,
  onOpenSettings,
  onOpenBgmSettings,
  onOpenCoinRewards,
  onOpenFeedback,
  onOpenChat: _onOpenChat,
  onOpenAITutor: _onOpenAITutor,
  onOpenCommandPalette,
  showAITutor: _showAITutor = false,
  showSupportMenu: _showSupportMenu = false,
}) => {
  const { user, profile, unreadNotifications, updateUnreadNotifications } = useAuth();
  const { settings, updateSettings } = useSettings();
  const lang = settings.language || (typeof window !== 'undefined' && localStorage.getItem('app_language') === 'en' ? 'en' : 'vi');
  const t = TRANSLATIONS[lang] || TRANSLATIONS.vi;
  const [isNotifOpen, setIsNotifOpen] = useState(false);

  const isDark = settings.theme === 'dark';
  const toggleTheme = () => {
    updateSettings({ theme: isDark ? 'light' : 'dark' });
  };

  return (
    <header className="sticky top-0 z-30 h-14 bg-[#FAF9F5]/80 dark:bg-[#0B1120]/80 backdrop-blur-md border-b border-[#E7E5E4] dark:border-slate-800 shadow-[0_1px_2px_rgba(0,0,0,0.02)] flex items-center justify-between gap-2 px-2.5 min-[421px]:px-3 sm:px-6 font-sans">
      {/* Brand logo mark on mobile/tablet + Quick Search Trigger on Tablet & Desktop */}
      <div className="flex items-center gap-2.5 min-w-0 flex-1 lg:flex-initial">
        <button
          type="button"
          onClick={() => onNavigate('/')}
          data-testid="topbar-brand-logo"
          aria-label="TOEIC Ra Trường"
          title="TOEIC Ra Trường"
          className="lg:hidden inline-flex items-center shrink-0 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer"
        >
          <BrandLogoMark sizeClass="w-8 h-8" />
        </button>

        <button
          type="button"
          onClick={() => {
            if (onOpenCommandPalette) {
              onOpenCommandPalette();
            } else {
              window.dispatchEvent(new CustomEvent('toeic:open-command-palette'));
            }
          }}
          data-testid="topbar-command-palette-btn"
          aria-label={lang === 'en' ? 'Quick Search (Ctrl+K)' : 'Tìm kiếm nhanh (Ctrl+K)'}
          title={lang === 'en' ? 'Quick Search & Navigation (Ctrl+K)' : 'Tìm kiếm & Điều hướng nhanh (Ctrl+K)'}
          className="hidden md:inline-flex items-center justify-between gap-2 flex-1 min-w-0 max-w-[200px] lg:flex-none lg:w-64 lg:max-w-none px-3 py-1.5 rounded-lg bg-white/90 dark:bg-slate-900/80 border border-[#E7E5E4] dark:border-slate-700/80 text-xs text-slate-500 dark:text-slate-400 hover:border-indigo-300 dark:hover:border-indigo-700 hover:text-slate-700 dark:hover:text-slate-200 transition-all active:scale-[0.98] cursor-pointer shadow-2xs"
        >
          <span className="flex items-center gap-2 min-w-0 truncate">
            <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="truncate">{lang === 'en' ? 'Quick jump, tests...' : 'Tìm nhanh trang, đề ETS...'}</span>
          </span>
          <kbd className="hidden lg:inline-flex px-1.5 py-0.5 rounded-md bg-[#FAF9F5] dark:bg-slate-800 border border-[#E7E5E4] dark:border-slate-700 text-[10px] font-bold text-slate-500 dark:text-slate-300 tabular-nums shrink-0">
            {isMacPlatform() ? '⌘K' : 'Ctrl K'}
          </kbd>
        </button>
      </div>

      {/* Right Utility Controls: Tablet/Mobile keeps max 4 compact right items; Desktop shows full set */}
      <div className="flex items-center gap-1 min-[421px]:gap-1.5 lg:gap-2.5 shrink-0">
        {/* Compact single status pill on Mobile/Tablet (< 1024px): VIP (for VIP/Admin/Guest) or Xu (for logged-in Free user) */}
        {user && !(user.is_vip || user.role === 'vip' || user.role === 'admin') ? (
          <button
            type="button"
            data-testid="topbar-compact-status-pill"
            onClick={onOpenCoinRewards}
            className="lg:hidden flex items-center gap-1.5 px-2.5 py-1.5 min-h-[36px] text-xs font-bold text-[#B45309] dark:text-amber-300 tabular-nums bg-gradient-to-r from-amber-50 to-orange-50 dark:from-amber-950/60 dark:to-orange-950/60 border border-amber-200/90 dark:border-amber-800 rounded-lg cursor-pointer hover:bg-amber-100/80 active:scale-[0.98] transition-all duration-100 shadow-2xs whitespace-nowrap shrink-0"
            title={lang === "en" ? "Study Coins & Exchange VIP (100% Ad-Free)" : "Tích xu đổi VIP (100% Không quảng cáo)"}
          >
            <Coins className="w-3.5 h-3.5 text-amber-500 fill-amber-500 shrink-0" />
            <span>{(profile?.coins ?? (user as any)?.coins ?? 0).toLocaleString()}</span>
            <span className="text-[11px] text-amber-600 font-semibold">Xu</span>
          </button>
        ) : (
          <button
            type="button"
            data-testid="topbar-compact-status-pill"
            onClick={onOpenRBAC}
            className={`lg:hidden inline-flex shrink-0 items-center gap-1 px-2.5 py-1.5 text-xs font-bold rounded-lg border transition-all active:scale-[0.98] duration-100 cursor-pointer shadow-2xs min-h-[36px] whitespace-nowrap ${
              user && (user.is_vip || user.role === 'vip' || user.role === 'admin')
                ? 'border-amber-300 bg-gradient-to-r from-amber-100 to-amber-200/90 text-amber-950 hover:from-amber-200 hover:to-amber-300'
                : 'border-amber-400 bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 hover:from-amber-500 hover:to-amber-600'
            }`}
            title={lang === "en" ? "VIP & Plan Benefits" : "Gói VIP & Quyền lợi"}
          >
            <Crown className={`w-3.5 h-3.5 shrink-0 ${user && (user.is_vip || user.role === 'vip' || user.role === 'admin') ? 'fill-amber-600 text-amber-700' : 'fill-slate-950 text-slate-950'}`} />
            <span>{user && (user.is_vip || user.role === 'vip' || user.role === 'admin') ? 'VIP' : 'Gói VIP'}</span>
          </button>
        )}

        {/* Merged VIP & Perks Button (Desktop >= 1024px) */}
        <button
          type="button"
          onClick={onOpenRBAC}
          className={`hidden lg:inline-flex shrink-0 items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg border transition-all active:scale-[0.98] duration-100 cursor-pointer shadow-2xs min-h-[36px] whitespace-nowrap ${
            user && (user.is_vip || user.role === 'admin')
              ? 'border-amber-300 bg-gradient-to-r from-amber-100 to-amber-200/90 text-amber-950 hover:from-amber-200 hover:to-amber-300'
              : 'border-amber-400 bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 hover:from-amber-500 hover:to-amber-600'
          }`}
          title={lang === "en" ? "VIP & Plan Benefits" : "Gói VIP & Quyền lợi"}
        >
          <Crown className={`w-3.5 h-3.5 ${user && (user.is_vip || user.role === 'admin') ? 'fill-amber-600 text-amber-700' : 'fill-slate-950 text-slate-950'}`} />
          <span>{user && (user.is_vip || user.role === 'admin') ? 'VIP & Quyền lợi' : 'Gói VIP & Quyền lợi'}</span>
        </button>

        {/* Streak & XP (Desktop >= 1024px, when logged in) */}
        {user && (
          <div
            onClick={() => onNavigate('/statistics')}
            className="hidden lg:flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-[#B45309] bg-[#FEF3C7] border border-amber-200/80 tabular-nums rounded-xl cursor-pointer hover:bg-amber-100/70 transition-colors whitespace-nowrap"
            title={lang === "en" ? "Daily Study Streak" : "Chuỗi ngày học liên tục (Streak)"}
          >
            <Flame className="w-3.5 h-3.5 fill-amber-500 text-amber-500 animate-flame-glow" />
            <span>{profile?.streak_days ?? 0}</span>
            <span>{t.daysStreak}</span>
          </div>
        )}

        {/* Study Coins & VIP Exchange (Desktop >= 1024px, when logged in) */}
        {user && (
          <button
            type="button"
            onClick={onOpenCoinRewards}
            className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold text-[#B45309] dark:text-amber-300 tabular-nums bg-gradient-to-r from-amber-50 to-orange-50 dark:from-amber-950/60 dark:to-orange-950/60 border border-amber-200/90 dark:border-amber-800 rounded-lg cursor-pointer hover:bg-amber-100/80 active:scale-[0.98] transition-all duration-100 shadow-2xs group whitespace-nowrap"
            title={lang === "en" ? "Study Coins & Exchange VIP (100% Ad-Free)" : "Tích xu đổi VIP (100% Không quảng cáo)"}
          >
            <Coins className="w-3.5 h-3.5 text-amber-500 fill-amber-500 group-hover:scale-110 transition-transform" />
            <span>{(profile?.coins ?? (user as any)?.coins ?? 0).toLocaleString()}</span>
            <span className="text-[11px] text-amber-600 font-semibold">Xu</span>
          </button>
        )}

        {/* Focus Background Music Quick Control */}
        <HeaderMusicControl onOpenBgmSettings={onOpenBgmSettings || onOpenSettings} />

        {/* Notification Drawer */}
        {user && (
          <div className="relative">
            <button
              type="button"
              onClick={() => setIsNotifOpen(!isNotifOpen)}
              className="relative p-2.5 sm:p-2 min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
              title={t.studyNotifications}
              aria-label={t.studyNotifications}
            >
              <Bell className="w-4 h-4" />
              {unreadNotifications > 0 && (
                <span className="absolute -top-1 -right-1 px-1.5 py-0.5 bg-rose-500 text-white text-[10px] font-bold rounded-md min-w-[18px] text-center leading-none ring-2 ring-white dark:ring-slate-900 shadow-sm pointer-events-none">
                  {unreadNotifications > 99 ? '99+' : unreadNotifications}
                </span>
              )}
            </button>
            <NotificationsDrawer
              isOpen={isNotifOpen}
              onClose={() => setIsNotifOpen(false)}
              onUnreadCountChange={updateUnreadNotifications}
              onNavigate={onNavigate}
            />
          </div>
        )}

        {/* Dark / Light Mode Toggle Button. It remains available on small screens. */}
        <button
          type="button"
          onClick={toggleTheme}
          data-testid="theme-toggle-btn"
          className="inline-flex p-2 min-h-[40px] min-w-[40px] items-center justify-center text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
          title={isDark ? (lang === 'en' ? 'Switch to Light Mode' : 'Chuyển sang giao diện Sáng') : (lang === 'en' ? 'Switch to Dark Mode' : 'Chuyển sang giao diện Tối')}
          aria-label={isDark ? (lang === 'en' ? 'Switch to Light Mode' : 'Chuyển sang giao diện Sáng') : (lang === 'en' ? 'Switch to Dark Mode' : 'Chuyển sang giao diện Tối')}
        >
          {isDark ? (
            <Sun className="w-4 h-4 text-amber-400 hover:text-amber-300 transition-colors" />
          ) : (
            <Moon className="w-4 h-4 text-slate-600 dark:text-slate-300 hover:text-slate-900 transition-colors" />
          )}
        </button>

        {/* Send Feedback & Bug Report Button (Desktop >= 1024px; on mobile/tablet consolidated inside Settings modal) */}
        {onOpenFeedback && (
          <button
            type="button"
            onClick={onOpenFeedback}
            className="hidden lg:flex p-2 min-h-[44px] min-w-[44px] items-center justify-center text-amber-500 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/30 rounded-xl transition-colors cursor-pointer"
            title="Góp ý & Báo lỗi"
            aria-label="Góp ý & Báo lỗi"
          >
            <MessageSquareHeart className="w-4 h-4" />
          </button>
        )}

        {/* Unified Settings Gear Button */}
        <button
          type="button"
          onClick={onOpenSettings}
          data-testid="topbar-settings-btn"
          className="p-2.5 sm:p-2 min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
          title={t.systemSettings}
          aria-label={t.systemSettings}
        >
          <Settings className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
};
