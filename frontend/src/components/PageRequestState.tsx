import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface PageLoadingStateProps {
  label: string;
}

export const PageLoadingState: React.FC<PageLoadingStateProps> = ({ label }) => (
  <main aria-label={label} aria-busy="true" className="min-h-[calc(100vh-4rem)] bg-[#FAF9F5] px-4 py-8 dark:bg-[#0B1120]">
    <div className="mx-auto max-w-7xl animate-pulse space-y-5">
      <div className="h-8 w-56 rounded-lg bg-slate-200 dark:bg-slate-800" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((item) => <div key={item} className="h-32 rounded-xl border border-[#E7E5E4] bg-white dark:border-slate-800 dark:bg-[#131C31]" />)}
      </div>
      <div className="h-64 rounded-xl border border-[#E7E5E4] bg-white dark:border-slate-800 dark:bg-[#131C31]" />
      <p className="sr-only">{label}</p>
    </div>
  </main>
);

interface PageErrorStateProps {
  title: string;
  message: string;
  onRetry: () => void;
}

export const PageErrorState: React.FC<PageErrorStateProps> = ({ title, message, onRetry }) => (
  <main className="flex min-h-[calc(100vh-4rem)] items-center justify-center bg-[#FAF9F5] px-4 py-8 dark:bg-[#0B1120]">
    <section role="alert" className="w-full max-w-md rounded-xl border border-rose-200 bg-white p-5 shadow-sm dark:border-rose-900 dark:bg-slate-900">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <h1 className="text-sm font-bold text-slate-900 dark:text-slate-100">{title}</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{message}</p>
          <button type="button" onClick={onRetry} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#1E3A8A] px-4 py-2 text-sm font-bold text-white hover:bg-[#172554]">
            <RefreshCw className="h-4 w-4" aria-hidden="true" /> Thử lại
          </button>
        </div>
      </div>
    </section>
  </main>
);
