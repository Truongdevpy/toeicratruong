import React, { useEffect, useId, useState } from 'react';
import { isReducedMotionPreferred, MotionMode } from '../../utils/motionHelper';

export interface TargetScoreArcProps {
  currentScore?: number | null;
  targetScore?: number | null;
  progressPct?: number | null;
  className?: string;
}

export const TargetScoreArc: React.FC<TargetScoreArcProps> = ({
  currentScore,
  targetScore,
  progressPct,
  className = '',
}) => {
  const gradId = useId();
  const safeCurrent = typeof currentScore === 'number' && !Number.isNaN(currentScore) ? Math.max(0, Math.min(990, currentScore)) : 0;
  const hasTarget = typeof targetScore === 'number' && !Number.isNaN(targetScore) && targetScore > 0;
  const safeTarget = hasTarget ? Math.min(990, targetScore!) : 0;

  const computedPct =
    typeof progressPct === 'number' && !Number.isNaN(progressPct)
      ? Math.max(0, Math.min(100, progressPct))
      : hasTarget
      ? Math.max(0, Math.min(100, Math.round((safeCurrent / safeTarget) * 100)))
      : 0;

  const [animatedPct, setAnimatedPct] = useState<number>(() => {
    if (typeof document !== 'undefined') {
      const mode = (document.documentElement.getAttribute('data-motion') as MotionMode) || 'full';
      if (isReducedMotionPreferred(mode)) return computedPct;
    }
    return 0;
  });

  useEffect(() => {
    const mode =
      typeof document !== 'undefined'
        ? ((document.documentElement.getAttribute('data-motion') as MotionMode) || 'full')
        : 'full';
    if (isReducedMotionPreferred(mode)) {
      setAnimatedPct(computedPct);
      return;
    }
    const raf = window.requestAnimationFrame(() => {
      setAnimatedPct(computedPct);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [computedPct]);

  const radius = 82;
  const arcLength = Math.PI * radius;
  const dashOffset = arcLength * (1 - animatedPct / 100);
  const gapPoints = hasTarget ? Math.max(0, safeTarget - safeCurrent) : 0;

  return (
    <div data-testid="target-score-arc" className={`flex flex-col items-center ${className}`}>
      <div className="relative w-full max-w-[230px] flex flex-col items-center">
        <svg
          viewBox="0 0 220 124"
          className="w-full h-auto overflow-visible"
          role="img"
          aria-label={`Điểm hiện tại ${safeCurrent} trên mục tiêu ${hasTarget ? safeTarget : 'chưa đặt'}`}
        >
          <defs>
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#1E3A8A" />
              <stop offset="100%" stopColor="#0F766E" />
            </linearGradient>
          </defs>

          {/* Track Arc */}
          <path
            d={`M 28 106 A ${radius} ${radius} 0 0 1 192 106`}
            fill="none"
            stroke="currentColor"
            className="text-[#E7E5E4] dark:text-slate-800"
            strokeWidth="14"
            strokeLinecap="round"
          />

          {/* Animated Progress Arc */}
          <path
            data-testid="target-score-arc-progress"
            d={`M 28 106 A ${radius} ${radius} 0 0 1 192 106`}
            fill="none"
            stroke={`url(#${gradId})`}
            strokeWidth="14"
            strokeLinecap="round"
            strokeDasharray={arcLength}
            strokeDashoffset={dashOffset}
            style={{
              transition: 'stroke-dashoffset 850ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          />
        </svg>

        {/* Center Readout inside the arc */}
        <div className="absolute inset-x-0 bottom-2 flex flex-col items-center text-center pointer-events-none">
          <span
            data-testid="target-score-arc-current"
            className="text-3xl font-black text-slate-900 dark:text-white leading-none tabular-nums"
          >
            {currentScore != null ? safeCurrent : '—'}
          </span>
          <span className="mt-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Mục tiêu{' '}
            <strong className="text-[#1E3A8A] dark:text-indigo-300 tabular-nums">
              {hasTarget ? `TOEIC ${safeTarget}` : 'Chưa đặt mục tiêu'}
            </strong>
          </span>
        </div>
      </div>

      {/* Gap Status Pill */}
      <div className="mt-2 w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-[#FAF9F6] dark:bg-slate-800/70 border border-[#E7E5E4] dark:border-slate-700/80 text-xs">
        <span className="font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
          {!hasTarget
            ? 'Cập nhật mục tiêu điểm để theo dõi'
            : gapPoints > 0
            ? `Còn +${gapPoints} điểm để đạt mục tiêu`
            : `Đã đạt mục tiêu TOEIC ${safeTarget}!`}
        </span>
        <span className="font-extrabold text-[#0F766E] dark:text-[#2DD4BF] tabular-nums shrink-0">
          {computedPct}%
        </span>
      </div>
    </div>
  );
};
