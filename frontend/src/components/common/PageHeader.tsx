import React from 'react';
import { ArrowLeft } from 'lucide-react';

export interface PageHeaderProps {
  title: string;
  subtitle?: string;
  breadcrumb?: string;
  backLabel?: string;
  onBack?: () => void;
  icon?: React.ReactNode;
  rightContent?: React.ReactNode;
  className?: string;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  subtitle,
  breadcrumb,
  backLabel,
  onBack,
  icon,
  rightContent,
  className = '',
}) => {
  return (
    <header className={`space-y-2 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1.5 min-w-0">
          {backLabel && onBack && (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer transition-colors"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span>{backLabel}</span>
            </button>
          )}
          {breadcrumb && (
            <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-slate-400">
              {breadcrumb}
            </div>
          )}
          <div className="flex items-center gap-2.5">
            {icon && (
              <div className="w-9 h-9 rounded-xl bg-[#EEF2FF] dark:bg-indigo-950/60 border border-[#E7E5E4] dark:border-indigo-800/70 text-[#1E3A8A] dark:text-indigo-300 flex items-center justify-center shrink-0">
                {icon}
              </div>
            )}
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-slate-100 tracking-tight leading-tight">
              {title}
            </h1>
          </div>
          {subtitle && (
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
              {subtitle}
            </p>
          )}
        </div>
        {rightContent && (
          <div className="shrink-0">
            {rightContent}
          </div>
        )}
      </div>
    </header>
  );
};

export default PageHeader;
