import React, { useState, useEffect, useRef } from 'react';
import { ArrowDown, Bot, MessageSquare, MessageSquareHeart } from 'lucide-react';
import { chatService, ChatMessage } from '../services/chatService';
import { FloatingScrollAction, useOptionalFloatingDock } from '../context/FloatingDockContext';

interface FloatingChatButtonProps {
  isOpen: boolean;
  onToggle: () => void;
  currentPath?: string;
  isModalOpen?: boolean;
  showAITutor?: boolean;
  onOpenAITutor?: () => void;
  onOpenFeedback?: () => void;
  scrollAction?: FloatingScrollAction | null;
  bottomOffset?: boolean;
}

export const FloatingChatButton: React.FC<FloatingChatButtonProps> = ({
  isOpen,
  onToggle,
  currentPath,
  isModalOpen,
  showAITutor = false,
  onOpenAITutor,
  onOpenFeedback,
  scrollAction: propScrollAction,
  bottomOffset: propBottomOffset,
}) => {
  const dock = useOptionalFloatingDock();
  const activeScrollAction = propScrollAction !== undefined ? propScrollAction : dock?.scrollAction;
  const hasBottomOffset = propBottomOffset !== undefined ? propBottomOffset : Boolean(dock?.bottomOffset);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isScrollingMobile, setIsScrollingMobile] = useState(false);
  const scrollTimerRef = useRef<number | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setIsMenuOpen(false);
  }, [currentPath, isOpen, isModalOpen]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const closeMenu = () => setIsMenuOpen(false);
    window.addEventListener('popstate', closeMenu);
    window.addEventListener('toeic:modal-open', closeMenu);
    return () => {
      window.removeEventListener('popstate', closeMenu);
      window.removeEventListener('toeic:modal-open', closeMenu);
    };
  }, []);

  useEffect(() => {
    if (!isMenuOpen || typeof document === 'undefined') return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (menuContainerRef.current && target && !menuContainerRef.current.contains(target)) {
        setIsMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsMenuOpen(false);
      }
    };
    const observer = typeof MutationObserver !== 'undefined'
      ? new MutationObserver(() => {
          if (document.querySelector('[role="dialog"], [aria-modal="true"]')) {
            setIsMenuOpen(false);
          }
        })
      : null;
    if (observer && document.body) {
      observer.observe(document.body, { childList: true, subtree: true });
    }
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown, { passive: true });
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      observer?.disconnect();
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isMenuOpen]);

  useEffect(() => {
    const unsubMsg = chatService.onNewMessage((msg: ChatMessage) => {
      if (!msg.is_mine && !isOpen) {
        setUnreadCount((prev) => prev + 1);
      }
    });

    return () => {
      unsubMsg();
    };
  }, [isOpen]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let lastY = window.scrollY;
    const handleScroll = () => {
      const currentY = window.scrollY;
      const isMobile = window.innerWidth < 768;
      if (isMobile && Math.abs(currentY - lastY) > 4) {
        setIsScrollingMobile(true);
        if (scrollTimerRef.current !== null) {
          window.clearTimeout(scrollTimerRef.current);
        }
        scrollTimerRef.current = window.setTimeout(() => {
          setIsScrollingMobile(false);
          scrollTimerRef.current = null;
        }, 300);
      }
      lastY = currentY;
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (scrollTimerRef.current !== null) {
        window.clearTimeout(scrollTimerRef.current);
      }
    };
  }, []);

  if (isOpen || isModalOpen) return null;

  return (
    <aside
      aria-label="Hỗ trợ nhanh"
      data-testid="floating-actions-container"
      className={`fixed ${hasBottomOffset ? 'bottom-36 right-4 lg:bottom-24 lg:right-6' : 'bottom-20 right-4 lg:bottom-6 lg:right-6'} z-30 flex flex-col items-end gap-2.5 print:hidden transition-all duration-200 ${
        isScrollingMobile ? 'opacity-70 md:opacity-100' : 'opacity-100'
      }`}
    >
      {activeScrollAction && (
        <button
          type="button"
          onClick={activeScrollAction.onClick}
          className="w-11 h-11 rounded-lg bg-slate-900/85 hover:bg-slate-900 text-white shadow-lg flex items-center justify-center cursor-pointer transition-transform active:scale-90 border border-slate-700"
          title={activeScrollAction.title}
          aria-label={activeScrollAction.title}
        >
          <ArrowDown className="w-5 h-5 animate-pulse" />
        </button>
      )}

      <div ref={menuContainerRef} className="relative">
        {isMenuOpen && (
          <div data-testid="floating-support-popover" className="absolute bottom-full right-0 z-30 mb-3 flex min-w-56 flex-col gap-1 rounded-xl border border-slate-200/80 bg-white/95 backdrop-blur-md p-2 shadow-2xl dark:border-slate-800 dark:bg-[#131C31]/95 animate-surface-enter">
            {showAITutor && (
              <button
                type="button"
                onClick={() => { setIsMenuOpen(false); onOpenAITutor?.(); }}
                className="flex min-h-11 items-center gap-2.5 rounded-lg px-3 text-left text-sm font-semibold text-slate-700 hover:bg-[#EEF2FF] hover:text-[#1E3A8A] dark:text-slate-200 dark:hover:bg-blue-950/40 dark:hover:text-blue-300 transition-colors cursor-pointer"
              >
                <Bot className="h-4 w-4 text-[#1E3A8A]" /> Gia sư AI
              </button>
            )}
            <button
              type="button"
              onClick={() => { setIsMenuOpen(false); setUnreadCount(0); onToggle(); }}
              className="flex min-h-11 items-center gap-2.5 rounded-lg px-3 text-left text-sm font-semibold text-slate-700 hover:bg-[#EEF2FF] hover:text-[#1E3A8A] dark:text-slate-200 dark:hover:bg-blue-950/40 dark:hover:text-blue-300 transition-colors cursor-pointer"
            >
              <MessageSquare className="h-4 w-4 text-[#1E3A8A]" /> Tin nhắn cộng đồng
            </button>
            <button
              type="button"
              onClick={() => { setIsMenuOpen(false); onOpenFeedback?.(); }}
              className="flex min-h-11 items-center gap-2.5 rounded-lg px-3 text-left text-sm font-semibold text-slate-700 hover:bg-amber-50 hover:text-amber-700 dark:text-slate-200 dark:hover:bg-amber-950/40 dark:hover:text-amber-300 transition-colors cursor-pointer"
            >
              <MessageSquareHeart className="h-4 w-4 text-amber-500" /> Góp ý & Báo lỗi
            </button>
          </div>
        )}
        <button
          type="button"
          onClick={() => setIsMenuOpen((open) => !open)}
          aria-expanded={isMenuOpen}
          className="group relative flex items-center justify-center md:gap-2 w-12 h-12 md:w-auto md:h-11 md:px-4 rounded-full md:rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white font-semibold text-sm shadow-lg shadow-[#1E3A8A]/25 transition-all hover:scale-105 active:scale-95 cursor-pointer select-none"
          title="Trung tâm hỗ trợ và góp ý"
          aria-label="Trung tâm hỗ trợ và góp ý"
        >
          <MessageSquare className="w-5 h-5 md:w-4 md:h-4 text-white shrink-0" />
          <span className="hidden md:inline text-sm font-semibold whitespace-nowrap">Hỗ trợ</span>

          {unreadCount === 0 && (
            <span
              data-testid="support-online-dot"
              className="md:hidden absolute top-0.5 right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-white dark:ring-slate-900"
              aria-hidden="true"
            />
          )}

          {unreadCount > 0 && (
            <span className="absolute -top-1 -right-1 flex items-center justify-center px-1.5 py-0.5 min-w-[20px] h-5 text-[10px] font-bold bg-rose-500 text-white rounded-md shadow-md ring-2 ring-white dark:ring-slate-900">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </button>
      </div>
    </aside>
  );
};
