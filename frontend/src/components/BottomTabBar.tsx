import React from 'react';
import { getBottomTabs, getActiveBottomTabId } from '../config/navConfig';
import { useSettings } from '../context/SettingsContext';
import { useAuth } from '../context/AuthContext';

interface BottomTabBarProps {
  currentPath: string;
  onNavigate: (path: string) => void;
  onOpenAuth: (tab?: 'login' | 'register') => void;
  onOpenMoreDrawer: () => void;
}

export const BottomTabBar: React.FC<BottomTabBarProps> = ({
  currentPath,
  onNavigate,
  onOpenAuth,
  onOpenMoreDrawer,
}) => {
  const { user } = useAuth();
  const { settings } = useSettings();
  const lang = settings.language || (typeof window !== 'undefined' && localStorage.getItem('app_language') === 'en' ? 'en' : 'vi');
  const tabs = React.useMemo(() => getBottomTabs(lang, Boolean(user)), [lang, user]);
  const activeTabId = React.useMemo(() => getActiveBottomTabId(currentPath), [currentPath]);

  const isGuestAllowed = (path?: string) => {
    if (!path) return true;
    return path === '/' || path === '/practice/dictation' || path === '/leaderboard' || path === '/community';
  };

  const handleTabClick = (path?: string, isMore?: boolean) => {
    if (isMore) {
      onOpenMoreDrawer();
      return;
    }
    if (path) {
      if (!user && !isGuestAllowed(path)) {
        onOpenAuth('login');
        return;
      }
      onNavigate(path);
    }
  };

  return (
    <nav
      className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#FAF9F5]/80 dark:bg-[#0B1120]/80 backdrop-blur-md border-t border-[#E7E5E4] dark:border-slate-800 shadow-[0_-2px_10px_rgba(0,0,0,0.04)] pb-[env(safe-area-inset-bottom)] select-none font-sans"
      aria-label={lang === "en" ? "Mobile bottom navigation" : "Thanh điều hướng dưới di động"}
    >
      <div className="flex items-center justify-around h-14 w-full max-w-3xl mx-auto px-1 min-[421px]:px-2">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = tab.id === activeTabId;

          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleTabClick(tab.path, tab.isMore)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex-1 flex flex-col items-center justify-center min-h-[44px] py-1 px-1 rounded-lg transition-all active:scale-[0.98] duration-100 cursor-pointer ${
                isActive
                  ? 'text-[#1E3A8A] dark:text-indigo-300 font-bold'
                  : 'text-slate-500 hover:text-slate-900 font-medium'
              }`}
            >
              <Icon className={`w-5 h-5 shrink-0 transition-transform ${isActive ? 'scale-110' : ''}`} />
              <span className="text-xs leading-tight mt-1 truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
