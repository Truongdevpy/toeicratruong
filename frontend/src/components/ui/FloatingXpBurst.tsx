import React, { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { isReducedMotionPreferred, MotionMode } from '../../utils/motionHelper';

export interface FloatingXpBurstProps {
  triggerKey: number;
  label?: string;
  className?: string;
}

export const FloatingXpBurst: React.FC<FloatingXpBurstProps> = ({
  triggerKey,
  label = '+10 XP',
  className = '',
}) => {
  const [visibleKey, setVisibleKey] = useState<number>(0);

  useEffect(() => {
    if (!triggerKey) {
      setVisibleKey(0);
      return;
    }
    const motionMode =
      typeof document !== 'undefined'
        ? ((document.documentElement.getAttribute('data-motion') as MotionMode) || 'full')
        : 'full';
    if (isReducedMotionPreferred(motionMode)) {
      setVisibleKey(0);
      return;
    }

    setVisibleKey(triggerKey);
    const timer = window.setTimeout(() => {
      setVisibleKey(0);
    }, 1150);
    return () => window.clearTimeout(timer);
  }, [triggerKey]);

  if (!visibleKey) return null;

  return (
    <span
      key={visibleKey}
      aria-live="polite"
      data-testid="floating-xp-burst"
      className={`pointer-events-none select-none inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#1E3A8A] dark:bg-indigo-600 text-white text-[11px] font-extrabold shadow-md animate-xp-float ${className}`}
    >
      <Sparkles className="w-3 h-3 text-amber-300 shrink-0" />
      <span className="tabular-nums">{label}</span>
    </span>
  );
};
