import React from 'react';
import { ArrowRight } from 'lucide-react';

export type EmptyStateIconType =
  | 'trophy'
  | 'vocab'
  | 'history'
  | 'search'
  | 'chart'
  | 'document'
  | 'not-found';

export interface EmptyStateProps {
  icon?: EmptyStateIconType | React.ReactNode;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  compact?: boolean;
  className?: string;
  testId?: string;
}

const MinimalDuotoneSvg: React.FC<{ type: EmptyStateIconType }> = ({ type }) => {
  switch (type) {
    case 'trophy':
      return (
        <svg viewBox="0 0 72 72" fill="none" className="w-16 h-16" aria-hidden="true">
          <rect x="8" y="8" width="56" height="56" rx="14" className="fill-[#F5F4F0] dark:fill-slate-800/80" />
          <path
            d="M24 22h24v12c0 6.627-5.373 12-12 12s-12-5.373-12-12V22Z"
            className="fill-[#EEF2FF] dark:fill-indigo-950/70 stroke-[#1E3A8A] dark:stroke-indigo-300"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <path
            d="M24 26h-6c0 6 2.5 9.5 6 10.5M48 26h6c0 6-2.5 9.5-6 10.5"
            className="stroke-slate-400 dark:stroke-slate-500"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M36 46v7M27 53h18"
            className="stroke-[#1E3A8A] dark:stroke-indigo-300"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <circle cx="52" cy="18" r="2" className="fill-[#0F766E] dark:fill-[#2DD4BF]" />
        </svg>
      );
    case 'vocab':
      return (
        <svg viewBox="0 0 72 72" fill="none" className="w-16 h-16" aria-hidden="true">
          <rect x="8" y="8" width="56" height="56" rx="14" className="fill-[#F5F4F0] dark:fill-slate-800/80" />
          <rect
            x="20"
            y="22"
            width="28"
            height="32"
            rx="4"
            className="fill-white dark:fill-slate-900 stroke-slate-300 dark:stroke-slate-600"
            strokeWidth="1.5"
          />
          <rect
            x="24"
            y="18"
            width="28"
            height="32"
            rx="4"
            className="fill-[#EEF2FF] dark:fill-indigo-950/70 stroke-[#1E3A8A] dark:stroke-indigo-300"
            strokeWidth="1.6"
          />
          <path
            d="M30 28h16M30 34h12M30 40h8"
            className="stroke-[#1E3A8A] dark:stroke-indigo-300"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <circle cx="50" cy="48" r="4" className="fill-[#0F766E]/20 stroke-[#0F766E] dark:stroke-[#2DD4BF]" strokeWidth="1.5" />
        </svg>
      );
    case 'history':
      return (
        <svg viewBox="0 0 72 72" fill="none" className="w-16 h-16" aria-hidden="true">
          <rect x="8" y="8" width="56" height="56" rx="14" className="fill-[#F5F4F0] dark:fill-slate-800/80" />
          <circle
            cx="36"
            cy="36"
            r="15"
            className="fill-[#EEF2FF] dark:fill-indigo-950/70 stroke-[#1E3A8A] dark:stroke-indigo-300"
            strokeWidth="1.6"
          />
          <path
            d="M36 27v9l6 4"
            className="stroke-[#1E3A8A] dark:stroke-indigo-300"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M21 25l-3 4 4.5.8"
            className="stroke-slate-400 dark:stroke-slate-500"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'search':
      return (
        <svg viewBox="0 0 72 72" fill="none" className="w-16 h-16" aria-hidden="true">
          <rect x="8" y="8" width="56" height="56" rx="14" className="fill-[#F5F4F0] dark:fill-slate-800/80" />
          <circle
            cx="33"
            cy="33"
            r="12"
            className="fill-[#EEF2FF] dark:fill-indigo-950/70 stroke-[#1E3A8A] dark:stroke-indigo-300"
            strokeWidth="1.6"
          />
          <path
            d="M42 42l10 10"
            className="stroke-[#1E3A8A] dark:stroke-indigo-300"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <path
            d="M28 33h10"
            className="stroke-slate-400 dark:stroke-slate-500"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'chart':
      return (
        <svg viewBox="0 0 72 72" fill="none" className="w-16 h-16" aria-hidden="true">
          <rect x="8" y="8" width="56" height="56" rx="14" className="fill-[#F5F4F0] dark:fill-slate-800/80" />
          <path
            d="M20 50h32"
            className="stroke-slate-300 dark:stroke-slate-600"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <rect x="23" y="36" width="6" height="14" rx="2" className="fill-slate-200 dark:fill-slate-700 stroke-slate-400 dark:stroke-slate-500" strokeWidth="1.3" />
          <rect x="33" y="29" width="6" height="21" rx="2" className="fill-[#EEF2FF] dark:fill-indigo-950/70 stroke-[#1E3A8A] dark:stroke-indigo-300" strokeWidth="1.5" />
          <rect x="43" y="22" width="6" height="28" rx="2" className="fill-[#CCFBF1] dark:fill-[#134E4A] stroke-[#0F766E] dark:stroke-[#2DD4BF]" strokeWidth="1.5" />
          <path
            d="M24 31l11-8 11-5"
            className="stroke-[#1E3A8A] dark:stroke-indigo-300"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="2.5 2.5"
          />
        </svg>
      );
    case 'not-found':
      return (
        <svg viewBox="0 0 72 72" fill="none" className="w-16 h-16" aria-hidden="true">
          <rect x="8" y="8" width="56" height="56" rx="14" className="fill-[#F5F4F0] dark:fill-slate-800/80" />
          <circle
            cx="36"
            cy="36"
            r="15"
            className="fill-[#EEF2FF] dark:fill-indigo-950/70 stroke-[#1E3A8A] dark:stroke-indigo-300"
            strokeWidth="1.6"
          />
          <path
            d="M36 27l5 9-5 9-5-9 5-9Z"
            className="fill-white dark:fill-slate-900 stroke-[#0F766E] dark:stroke-[#2DD4BF]"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <circle cx="36" cy="36" r="1.8" className="fill-[#1E3A8A] dark:fill-indigo-300" />
        </svg>
      );
    case 'document':
    default:
      return (
        <svg viewBox="0 0 72 72" fill="none" className="w-16 h-16" aria-hidden="true">
          <rect x="8" y="8" width="56" height="56" rx="14" className="fill-[#F5F4F0] dark:fill-slate-800/80" />
          <path
            d="M25 20h15l9 9v23a3 3 0 0 1-3 3H25a3 3 0 0 1-3-3V23a3 3 0 0 1 3-3Z"
            className="fill-[#EEF2FF] dark:fill-indigo-950/70 stroke-[#1E3A8A] dark:stroke-indigo-300"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <path
            d="M40 20v9h9M28 36h15M28 42h11"
            className="stroke-slate-400 dark:stroke-slate-500"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
  }
};

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon = 'document',
  title,
  description,
  actionLabel,
  onAction,
  secondaryActionLabel,
  onSecondaryAction,
  compact = false,
  className = '',
  testId,
}) => {
  const renderedIcon =
    typeof icon === 'string' ? (
      <MinimalDuotoneSvg type={icon as EmptyStateIconType} />
    ) : (
      icon
    );

  return (
    <div
      data-testid={testId || 'empty-state'}
      className={`flex flex-col items-center justify-center text-center ${
        compact ? 'py-8 px-4 space-y-3' : 'py-12 px-6 space-y-4'
      } ${className}`}
    >
      <div className="flex items-center justify-center shrink-0">{renderedIcon}</div>

      <div className="space-y-1.5 max-w-md mx-auto">
        <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 tracking-tight leading-tight">
          {title}
        </h3>
        {description && (
          <p className="text-xs sm:text-[13px] text-slate-500 dark:text-slate-400 leading-relaxed max-w-[52ch] mx-auto">
            {description}
          </p>
        )}
      </div>

      {(actionLabel || secondaryActionLabel) && (
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
          {actionLabel && onAction && (
            <button
              type="button"
              onClick={onAction}
              className="px-4 py-2.5 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white text-xs font-bold btn-primary-elevated btn-tactile active:scale-[0.98] transition-all duration-100 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>{actionLabel}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
          {secondaryActionLabel && onSecondaryAction && (
            <button
              type="button"
              onClick={onSecondaryAction}
              className="px-4 py-2.5 rounded-lg bg-white dark:bg-slate-800 border border-[#E7E5E4] dark:border-slate-700 hover:bg-[#F5F4F0] dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold btn-tactile active:scale-[0.98] transition-all duration-100 cursor-pointer"
            >
              {secondaryActionLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export default EmptyState;
