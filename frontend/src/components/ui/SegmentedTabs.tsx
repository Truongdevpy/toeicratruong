import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface SegmentedTabItem<T extends string = string> {
  id: T;
  label: React.ReactNode;
  icon?: React.ReactNode;
  badge?: React.ReactNode;
  testId?: string;
}

export interface SegmentedTabsProps<T extends string = string> {
  items: SegmentedTabItem<T>[];
  activeId: T;
  onChange: (id: T) => void;
  variant?: 'track' | 'underline';
  className?: string;
  trackClassName?: string;
  tabClassName?: string;
  fullWidthOnMobile?: boolean;
  ariaLabel?: string;
  tabRole?: 'button' | 'tab';
}

interface IndicatorState {
  left: number;
  width: number;
  ready: boolean;
}

export function SegmentedTabs<T extends string = string>({
  items,
  activeId,
  onChange,
  variant = 'track',
  className = '',
  trackClassName = '',
  tabClassName = '',
  fullWidthOnMobile = true,
  ariaLabel,
  tabRole = 'button',
}: SegmentedTabsProps<T>) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [indicator, setIndicator] = useState<IndicatorState>({ left: 0, width: 0, ready: false });

  const measureIndicator = useCallback(() => {
    const activeEl = tabRefs.current[activeId];
    if (!activeEl) {
      setIndicator((prev) => (prev.ready ? { left: 0, width: 0, ready: false } : prev));
      return;
    }
    const width = activeEl.offsetWidth;
    const left = activeEl.offsetLeft;
    if (width > 0) {
      setIndicator({ left, width, ready: true });
    } else {
      setIndicator((prev) => (prev.ready ? { left: 0, width: 0, ready: false } : prev));
    }
  }, [activeId]);

  useLayoutEffect(() => {
    measureIndicator();
  }, [measureIndicator, items]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleResize = () => measureIndicator();
    window.addEventListener('resize', handleResize);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && trackRef.current) {
      ro = new ResizeObserver(() => measureIndicator());
      ro.observe(trackRef.current);
    }
    return () => {
      window.removeEventListener('resize', handleResize);
      ro?.disconnect();
    };
  }, [measureIndicator]);

  const isUnderline = variant === 'underline';

  return (
    <div
      ref={trackRef}
      role={tabRole === "tab" ? "tablist" : "group"}
      aria-label={ariaLabel}
      className={
        isUnderline
          ? `relative flex items-center overflow-x-auto no-scrollbar whitespace-nowrap border-b border-[#E7E5E4] dark:border-slate-800 gap-4 sm:gap-8 ${className}`
          : `relative ${trackClassName || 'flex items-center gap-1.5'} p-1.5 bg-[#F5F4F0] dark:bg-slate-800/90 rounded-lg border border-[#E7E5E4] dark:border-slate-700 overflow-x-auto no-scrollbar scroll-smooth ${className}`
      }
    >
      {indicator.ready && (
        <span
          aria-hidden="true"
          data-testid="segmented-tab-indicator"
          className={
            isUnderline
              ? 'pointer-events-none absolute bottom-0 left-0 h-0.5 rounded-sm bg-[#1E3A8A] dark:bg-indigo-400 transition-[transform,width] duration-200 ease-out'
              : 'pointer-events-none absolute top-1.5 bottom-1.5 left-0 rounded-lg bg-white dark:bg-[#131C31] border border-[#E7E5E4]/80 dark:border-slate-700/80 shadow-[0_1px_2px_rgba(15,23,42,0.06)] dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)] transition-[transform,width] duration-200 ease-out'
          }
          style={{
            width: `${indicator.width}px`,
            transform: `translate3d(${indicator.left}px, 0, 0)`,
          }}
        />
      )}

      {items.map((tab) => {
        const isActive = activeId === tab.id;
        return (
          <button
            key={tab.id}
            ref={(el) => {
              tabRefs.current[tab.id] = el;
            }}
            type="button"
            role={tabRole === "tab" ? "tab" : undefined}
            aria-selected={tabRole === "tab" ? isActive : undefined}
            aria-pressed={tabRole === "button" ? isActive : undefined}
            data-testid={tab.testId}
            onClick={() => onChange(tab.id)}
            className={
              isUnderline
                ? `relative z-10 pb-3 text-xs sm:text-sm font-bold transition-colors cursor-pointer shrink-0 whitespace-nowrap active:scale-[0.98] ${
                    !indicator.ready && isActive ? 'border-b-2 border-[#1E3A8A] dark:border-indigo-400' : ''
                  } ${
                    isActive
                      ? 'text-[#1E3A8A] dark:text-indigo-300'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  } ${tabClassName}`
                : `relative z-10 ${fullWidthOnMobile ? 'flex-1 min-w-[90px]' : 'shrink-0'} px-3.5 sm:px-4 py-2 min-h-[40px] rounded-lg text-xs sm:text-sm font-bold transition-[color,transform] duration-150 active:scale-[0.98] cursor-pointer whitespace-nowrap flex items-center justify-center gap-1.5 select-none ${
                    !indicator.ready && isActive
                      ? 'bg-white dark:bg-[#131C31] text-[#1E3A8A] dark:text-indigo-300 shadow-xs'
                      : ''
                  } ${
                    isActive
                      ? 'text-[#1E3A8A] dark:text-indigo-300'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  } ${tabClassName}`
            }
          >
            {tab.icon && <span className="shrink-0">{tab.icon}</span>}
            <span>{tab.label}</span>
            {tab.badge !== undefined && tab.badge !== null && (
              <span
                className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums ${
                  isActive
                    ? 'bg-[#EEF2FF] text-[#1E3A8A] dark:bg-indigo-950/70 dark:text-indigo-200'
                    : 'bg-slate-200/70 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {tab.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
