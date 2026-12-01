import React from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';

export interface ExamAnswerOptionProps {
  letter: string;
  label?: React.ReactNode;
  subLabel?: React.ReactNode;
  isSelected: boolean;
  isSubmitted?: boolean;
  isCorrect?: boolean;
  isWrong?: boolean;
  disabled?: boolean;
  compact?: boolean;
  isUnflipped?: boolean;
  unflippedBadge?: React.ReactNode;
  trailingBadge?: React.ReactNode;
  ariaLabel?: string;
  variant?: 'exam' | 'practice';
  onSelect: () => void;
}

export const ExamAnswerOption: React.FC<ExamAnswerOptionProps> = ({
  letter,
  label,
  subLabel,
  isSelected,
  isSubmitted = false,
  isCorrect = false,
  isWrong = false,
  disabled = false,
  compact = false,
  isUnflipped = false,
  unflippedBadge,
  trailingBadge,
  ariaLabel,
  variant = 'exam',
  onSelect,
}) => {
  // Always keep border-2 so selecting/deselecting never changes height or shifts options
  let containerClass =
    'border-2 border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:border-blue-300 dark:hover:border-blue-500 hover:bg-slate-50/80 dark:hover:bg-slate-800/70';
  let letterBadgeClass =
    'border border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200';

  if (isSubmitted) {
    if (isCorrect) {
      containerClass =
        'border-2 border-emerald-500 bg-emerald-50/80 dark:bg-emerald-950/40 text-emerald-950 dark:text-emerald-100 font-semibold ring-1 ring-emerald-400/60';
      letterBadgeClass = 'border border-emerald-600 bg-emerald-600 text-white';
    } else if (isSelected || isWrong) {
      containerClass =
        'border-2 border-rose-400 bg-rose-50/80 dark:bg-rose-950/40 text-rose-950 dark:text-rose-100 font-medium ring-1 ring-rose-300/60';
      letterBadgeClass = 'border border-rose-600 bg-rose-600 text-white';
    } else {
      containerClass =
        'border-2 border-slate-200/60 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 text-slate-400 dark:text-slate-500 opacity-75';
      letterBadgeClass =
        'border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-400';
    }
  } else if (isSelected) {
    containerClass =
      'border-2 border-blue-600 bg-blue-50/85 dark:bg-blue-950/45 text-blue-950 dark:text-blue-50 font-semibold shadow-xs ring-2 ring-blue-400/35';
    letterBadgeClass = 'border border-[#1E3A8A] bg-[#1E3A8A] text-white shadow-xs';
  } else if (isUnflipped) {
    containerClass =
      'border-2 border-dashed border-amber-300/80 dark:border-amber-600/70 bg-amber-50/35 dark:bg-amber-950/20 hover:bg-amber-100/50 text-slate-800 dark:text-amber-100 hover:border-amber-400';
    letterBadgeClass =
      'border border-amber-300 dark:border-amber-600 bg-amber-100 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200';
  }

  return (
    <button
      type="button"
      role={isUnflipped ? 'button' : 'radio'}
      aria-checked={isUnflipped ? undefined : isSelected}
      aria-label={ariaLabel}
      disabled={disabled || isSubmitted}
      onClick={onSelect}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        event.stopPropagation();
        if (!disabled && !isSubmitted) {
          onSelect();
        }
      }}
      className={`w-full min-h-[48px] text-left rounded-xl sm:rounded-xl transition-[transform,colors,border-color,background-color] duration-100 ${!disabled && !isSubmitted ? 'active:scale-[0.98]' : ''} flex items-center justify-between gap-2.5 sm:gap-3 cursor-pointer disabled:cursor-default focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
        compact ? 'px-3 py-2.5 sm:p-3.5 justify-center sm:justify-between' : 'p-3 sm:p-3.5'
      } ${containerClass}`}
    >
      <div className={`flex items-center gap-2.5 sm:gap-3 min-w-0 ${compact ? 'sm:flex-1' : 'flex-1'}`}>
        <span
          className={`w-7 h-7 sm:w-8 sm:h-8 flex items-center justify-center text-xs font-bold shrink-0 transition-colors ${
            variant === 'exam' ? 'rounded-md' : 'rounded-xl'
          } ${letterBadgeClass}`}
        >
          {variant === 'exam' && isSelected && !isSubmitted ? '●' : letter}
        </span>

        {(!compact || label) && (
          <div className="min-w-0 flex-1 text-xs sm:text-sm leading-relaxed break-words">
            {label}
            {subLabel && <div className="mt-0.5">{subLabel}</div>}
          </div>
        )}
      </div>

      {/* Non-color status icons & trailing badges */}
      <div className="flex items-center gap-1.5 shrink-0">
        {unflippedBadge}
        {trailingBadge}
        {isSubmitted && isCorrect && (
          <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-label="Đáp án đúng" />
        )}
        {isSubmitted && isSelected && !isCorrect && (
          <XCircle className="w-5 h-5 text-rose-500 dark:text-rose-400 shrink-0" aria-label="Đáp án sai" />
        )}
        {!isSubmitted && variant === 'exam' && (
          <span
            aria-hidden="true"
            className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
              compact ? 'hidden sm:flex' : 'flex'
            } ${
              isSelected
                ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
                : 'border-slate-300 dark:border-slate-600'
            }`}
          >
            {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
          </span>
        )}
      </div>
    </button>
  );
};
