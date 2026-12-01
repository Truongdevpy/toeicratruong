import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface TabItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  badge?: string | number;
}

export interface TabsProps {
  items: TabItem[];
  activeId: string;
  onChange: (id: string) => void;
  className?: string;
}

export const Tabs: React.FC<TabsProps> = ({
  items,
  activeId,
  onChange,
  className = '',
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [indicator, setIndicator] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  });

  const measure = useCallback(() => {
    const activeEl = tabRefs.current[activeId];
    if (!activeEl || activeEl.offsetWidth <= 0) {
      setIndicator((prev) => (prev.ready ? { left: 0, width: 0, ready: false } : prev));
      return;
    }
    setIndicator({ left: activeEl.offsetLeft, width: activeEl.offsetWidth, ready: true });
  }, [activeId]);

  useLayoutEffect(() => {
    measure();
  }, [measure, items]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.addEventListener('resize', measure);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && trackRef.current) {
      ro = new ResizeObserver(() => measure());
      ro.observe(trackRef.current);
    }
    return () => {
      window.removeEventListener('resize', measure);
      ro?.disconnect();
    };
  }, [measure]);

  return (
    <div className={`relative w-full ${className}`}>
      <div
        ref={trackRef}
        role="tablist"
        className="relative flex items-center gap-1.5 overflow-x-auto p-1 bg-surface dark:bg-slate-800/90 rounded-lg border border-hairline dark:border-slate-700 no-scrollbar"
      >
        {indicator.ready && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1 bottom-1 left-0 rounded-lg bg-primary shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_1px_2px_rgba(30,58,138,0.3)] transition-[transform,width] duration-200 ease-out"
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
              role="tab"
              aria-selected={isActive}
              onClick={() => onChange(tab.id)}
              className={`relative z-10 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-[color,transform] duration-150 active:scale-[0.98] whitespace-nowrap cursor-pointer select-none min-h-[36px] ${
                !indicator.ready && isActive ? 'bg-primary shadow-xs' : ''
              } ${
                isActive
                  ? 'text-on-primary'
                  : 'text-slate-custom dark:text-slate-300 hover:text-charcoal dark:hover:text-white'
              }`}
            >
              {tab.icon && <span className="shrink-0">{tab.icon}</span>}
              <span>{tab.label}</span>
              {tab.badge !== undefined && (
                <span
                  className={`ml-1 px-1.5 py-0.2 rounded-md text-[11px] font-bold ${
                    isActive ? 'bg-white/20 text-white' : 'bg-surface-soft text-slate-custom'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};
