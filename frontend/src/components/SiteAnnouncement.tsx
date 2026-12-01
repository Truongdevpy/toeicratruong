import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../services/api';

function sanitizeSafeImageUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('http://') || lower.startsWith('https://')) {
    return trimmed;
  }
  return null;
}

export interface SiteAnnouncementProps {
  previewNotice?: {
    id?: number | string;
    title: string;
    message: string;
    image_url?: string | null;
  } | null;
  onClosePreview?: () => void;
  isReady?: boolean;
}

export function SiteAnnouncement({ previewNotice, onClosePreview, isReady = true }: SiteAnnouncementProps = {}) {
  const [notice, setNotice] = useState<any>(null);
  const [imgBroken, setImgBroken] = useState(false);

  useEffect(() => {
    setImgBroken(false);
  }, [notice?.image_url]);

  useEffect(() => {
    if (previewNotice) {
      setNotice(previewNotice);
      return;
    }
    if (!isReady) return;
    let alive = true;
    api.getSiteAnnouncement().then(({ notice }) => {
      if (!notice || !alive) return;
      try {
        if (
          Number(localStorage.getItem(`site-notice-until-${notice.id}`)) > Date.now() ||
          sessionStorage.getItem(`site-notice-closed-${notice.id}`) ||
          sessionStorage.getItem(`dismissed_announcement_${notice.id}`) ||
          sessionStorage.getItem(`site-notice-shown-${notice.id}`)
        ) {
          return;
        }
        sessionStorage.setItem(`site-notice-shown-${notice.id}`, '1');
      } catch { /* Storage may be unavailable; still display the announcement. */ }
      setNotice(notice);
    }).catch(() => {});
    return () => { alive = false; };
  }, [previewNotice, isReady]);

  const close = useCallback((day = false) => {
    if (previewNotice && onClosePreview) {
      onClosePreview();
      return;
    }
    if (notice) {
      try {
        if (day) localStorage.setItem(`site-notice-until-${notice.id}`, String(Date.now() + 86400000));
        else {
          sessionStorage.setItem(`site-notice-closed-${notice.id}`, '1');
          sessionStorage.setItem(`dismissed_announcement_${notice.id}`, '1');
        }
      } catch { /* Closing still works without storage. */ }
    }
    setNotice(null);
  }, [previewNotice, onClosePreview, notice]);

  useEffect(() => {
    if (!notice) return;
    const handler = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [notice, close]);

  if (!notice) return null;

  const safeImageUrl = sanitizeSafeImageUrl(notice.image_url);
  const showBannerImage = Boolean(safeImageUrl && !imgBroken);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <aside
        role="region"
        aria-label="Thông báo website"
        className="relative w-full max-w-lg overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl transition-all"
      >
        {/* Nút Đóng X ở góc trên bên phải */}
        <button
          aria-label="Đóng thông báo"
          onClick={() => close()}
          className="absolute right-3.5 top-3.5 z-20 flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900/60 text-white backdrop-blur-md hover:bg-slate-900/80 transition"
        >
          <span className="text-xl leading-none font-bold">×</span>
        </button>

        {/* Ảnh đính kèm (nếu có) */}
        {showBannerImage ? (
          <div className="relative w-full max-h-60 overflow-hidden bg-slate-100 dark:bg-slate-800 border-b border-slate-100 dark:border-slate-800">
            <img
              src={safeImageUrl!}
              alt={notice.title}
              className="w-full h-full object-cover max-h-60"
              onError={() => setImgBroken(true)}
            />
          </div>
        ) : (previewNotice && safeImageUrl && imgBroken) ? (
          <div className="flex h-28 w-full items-center justify-center bg-amber-50/70 dark:bg-slate-800 px-4 text-center text-xs font-medium text-amber-800 dark:text-amber-300 border-b border-dashed border-amber-300 dark:border-amber-700">
            Không tải được ảnh xem trước — kiểm tra lại URL
          </div>
        ) : null}

        <div className="p-6">
          <div className="flex items-start gap-3">
            {!showBannerImage && (
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-blue-500 to-indigo-600 text-white shadow-md shadow-blue-500/20">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                </svg>
              </div>
            )}
            <div className="min-w-0 flex-1">
              <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white leading-snug">
                {notice.title}
              </h2>
            </div>
          </div>

          <div className="mt-3.5 max-h-64 overflow-y-auto pr-1">
            <p className="whitespace-pre-wrap break-words text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              {notice.message}
            </p>
          </div>

          {/* Nhóm nút hành động */}
          <div className="mt-6 flex flex-col-reverse sm:flex-row items-center justify-end gap-2.5">
            <button
              onClick={() => close(true)}
              className="w-full sm:w-auto min-h-11 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700/60 transition"
            >
              Không hiện lại trong 24 giờ
            </button>
            <button
              onClick={() => close()}
              className="w-full sm:w-auto min-h-11 rounded-lg bg-[#1E3A8A] px-4 sm:px-6 py-2 text-sm font-semibold text-white hover:bg-[#172554] shadow-md shadow-blue-500/20 transition"
            >
              Đóng
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
