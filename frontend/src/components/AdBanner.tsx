import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import { backendAssetUrl } from '../services/backendUrl';
import { ExternalLink, Sparkles, X, ShieldCheck } from 'lucide-react';

function sanitizeSafeUrl(raw?: string | null): string | null {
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

export interface AdBannerItem {
  id: string | number;
  title: string;
  description?: string;
  image_url: string;
  target_url: string;
  position: 'center_popup' | 'dashboard' | 'practice' | 'sidebar' | 'all';
  badge_text?: string;
  cta_text?: string;
  enabled?: boolean;
}

export interface AdBannerProps {
  position?: 'center_popup' | 'dashboard' | 'practice' | 'sidebar';
  className?: string;
  previewBanner?: AdBannerItem | null;
  onClosePreview?: () => void;
  onNavigateToVip?: () => void;
  onOpenCoinRewards?: () => void;
  isReady?: boolean;
}

export function AdBanner({
  position = 'center_popup',
  className = '',
  previewBanner,
  onClosePreview,
  onNavigateToVip,
  onOpenCoinRewards,
  isReady = true,
}: AdBannerProps) {
  const { user } = useAuth();
  const [banner, setBanner] = useState<AdBannerItem | null>(null);
  const [dismissed, setDismissed] = useState(false);

  // VIP & ADMIN RULE: Zero advertisements for VIP users and Admins.
  const isVipOrAdmin =
    user?.role === 'vip' ||
    user?.role === 'admin' ||
    Boolean(user?.is_vip) ||
    Boolean(user?.vip_expires_at && new Date(user.vip_expires_at) > new Date());

  useEffect(() => {
    // If preview is explicitly passed (e.g. from Admin preview button)
    if (previewBanner) {
      setBanner(previewBanner);
      setDismissed(false);
      return;
    }

    if (!isReady && position === 'center_popup' && !previewBanner) {
      return;
    }
    // If VIP or Admin, do not even fetch ads
    if (isVipOrAdmin) {
      setBanner(null);
      return;
    }

    if (typeof api?.getPublicAdBanners !== 'function') {
      return;
    }

    let alive = true;
    api.getPublicAdBanners(position)
      .then(res => {
        if (!alive || !res?.banners?.length) return;
        if (res.is_vip) return; // Server confirms VIP

        // Pick the top active banner for this slot
        const candidate = res.banners[0];
        try {
          if (position === 'center_popup') {
            const snoozeUntil = Number(localStorage.getItem(`site-ad-until-${candidate.id}`));
            if (snoozeUntil > Date.now()) return;
            if (sessionStorage.getItem(`site-ad-closed-${candidate.id}`)) return;
          }
        } catch {
          // Storage might be restricted; still display candidate
        }

        setBanner(candidate);
      })
      .catch(() => {});

    return () => { alive = false; };
  }, [position, isVipOrAdmin, previewBanner, isReady]);

  const handleClose = useCallback((snooze24h = false) => {
    if (previewBanner && onClosePreview) {
      onClosePreview();
      return;
    }
    if (banner) {
      try {
        if (snooze24h) {
          localStorage.setItem(`site-ad-until-${banner.id}`, String(Date.now() + 86400000));
        } else {
          sessionStorage.setItem(`site-ad-closed-${banner.id}`, '1');
        }
      } catch {
        // Fallback
      }
    }
    setDismissed(true);
  }, [banner, previewBanner, onClosePreview]);

  // Handle ESC key for center_popup
  useEffect(() => {
    if (!banner || position !== 'center_popup' || dismissed) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [banner, position, dismissed, handleClose]);

  // If user is VIP/Admin, render NOTHING
  if (isVipOrAdmin && !previewBanner) {
    return null;
  }

  if (!banner || dismissed) {
    return null;
  }

  const safeImageUrl = sanitizeSafeUrl(banner.image_url);
  const safeTargetUrl = sanitizeSafeUrl(banner.target_url);

  const handleBannerClick = () => {
    if (!safeTargetUrl) return;
    try {
      window.open(safeTargetUrl, '_blank', 'noopener,noreferrer');
    } catch {
      window.location.href = safeTargetUrl;
    }
  };

  const handleVipClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (onNavigateToVip) {
      onNavigateToVip();
    } else {
      window.location.href = '/profile';
    }
  };

  // 1. CENTER POPUP BANNER MODAL
  if (position === 'center_popup') {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fade-in"
        onClick={(e) => {
          if (e.target === e.currentTarget) handleClose();
        }}
        role="dialog"
        aria-modal="true"
        aria-label="Banner quảng cáo trung tâm"
      >
        <div className="relative w-full max-w-lg overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl transition-all transform scale-100">
          {/* Top Bar with Badge & Close */}
          <div className="absolute top-3 left-3 right-3 z-20 flex items-center justify-between pointer-events-none">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-bold uppercase tracking-wider bg-slate-900/75 text-amber-300 backdrop-blur-md shadow-md pointer-events-auto">
              <Sparkles className="w-3.5 h-3.5" />
              {banner.badge_text || 'Đối tác tài trợ'}
            </span>
            <button
              type="button"
              onClick={() => handleClose()}
              aria-label="Đóng quảng cáo"
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900/75 text-white backdrop-blur-md hover:bg-slate-900 transition shadow-md pointer-events-auto"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Banner Image */}
          {safeImageUrl && (
            <div
              className="relative w-full max-h-64 sm:max-h-72 overflow-hidden bg-slate-100 dark:bg-slate-800 cursor-pointer group"
              onClick={handleBannerClick}
            >
              <img
                src={backendAssetUrl(safeImageUrl)}
                alt={banner.title}
                className="w-full h-full object-cover group-hover:scale-102 transition duration-300"
                onError={(e) => {
                  (e.target as HTMLElement).style.display = 'none';
                }}
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-900/40 to-transparent opacity-0 group-hover:opacity-100 transition" />
            </div>
          )}

          {/* Banner Content */}
          <div className="p-5 sm:p-6">
            <h3
              onClick={handleBannerClick}
              className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white leading-snug cursor-pointer hover:text-blue-600 dark:hover:text-blue-400 transition"
            >
              {banner.title}
            </h3>

            {banner.description && (
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                {banner.description}
              </p>
            )}

            {/* CTA Link Button */}
            <div className="mt-5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleBannerClick}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 px-3.5 sm:px-5 py-2.5 text-sm font-bold text-white shadow-md shadow-blue-500/25 hover:from-blue-700 hover:to-indigo-700 active:scale-98 transition"
              >
                <span>{banner.cta_text || 'Xem ngay'}</span>
                <ExternalLink className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-2 justify-end">
                <button
                  type="button"
                  onClick={() => handleClose(true)}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 transition"
                >
                  Ẩn trong 24h
                </button>
                <button
                  type="button"
                  onClick={() => handleClose(false)}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 transition"
                >
                  Đóng
                </button>
              </div>
            </div>

            {/* VIP Ad-Free Upgrade Banner Perk */}
            <div className="mt-4 pt-3.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 font-medium">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                Tài khoản VIP không bao giờ có quảng cáo
              </span>
              <div className="flex items-center gap-2">
                {onOpenCoinRewards && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenCoinRewards();
                    }}
                    className="font-bold text-amber-600 dark:text-amber-400 hover:underline"
                  >
                    🪙 Đổi Xu VIP
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleVipClick}
                  className="font-bold text-amber-600 dark:text-amber-400 hover:underline inline-flex items-center gap-1"
                >
                  Nâng cấp VIP →
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 2. IN-PAGE BANNER (DASHBOARD, PRACTICE, SIDEBAR)
  return (
    <aside
      aria-label="Quảng cáo đối tác"
      className={`relative overflow-hidden rounded-xl border border-blue-100 dark:border-slate-800 bg-gradient-to-r from-blue-50/70 via-indigo-50/50 to-purple-50/40 dark:from-slate-900 dark:via-slate-900/90 dark:to-indigo-950/30 p-4 sm:p-5 shadow-xs transition hover:shadow-md ${className}`}
    >
      {/* Top action row */}
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <span className="inline-flex items-center gap-1.5 rounded-md bg-blue-100 dark:bg-blue-900/40 px-2 py-0.5 text-[11px] font-bold text-blue-700 dark:text-blue-300">
          <Sparkles className="w-3 h-3 text-amber-500" />
          {banner.badge_text || 'Quảng cáo tài trợ'}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleVipClick}
            className="hidden sm:inline-flex items-center gap-1 text-[11px] font-semibold text-amber-600 dark:text-amber-400 hover:underline"
          >
            ⭐ VIP không quảng cáo
          </button>
          <button
            type="button"
            onClick={() => handleClose(false)}
            aria-label="Ẩn quảng cáo này"
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition p-0.5 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row items-center gap-4">
        {safeImageUrl && (
          <div
            onClick={handleBannerClick}
            className="w-full sm:w-44 md:w-56 h-28 sm:h-24 shrink-0 overflow-hidden rounded-xl bg-slate-200 dark:bg-slate-800 cursor-pointer"
          >
            <img
              src={backendAssetUrl(safeImageUrl)}
              alt={banner.title}
              className="w-full h-full object-cover hover:scale-105 transition duration-300"
              onError={(e) => {
                (e.target as HTMLElement).style.display = 'none';
              }}
            />
          </div>
        )}

        <div className="flex-1 min-w-0 text-left">
          <h4
            onClick={handleBannerClick}
            className="text-sm sm:text-base font-bold text-slate-900 dark:text-white leading-snug cursor-pointer hover:text-blue-600 transition"
          >
            {banner.title}
          </h4>
          {banner.description && (
            <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-300 line-clamp-2">
              {banner.description}
            </p>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleBannerClick}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] px-4 py-1.5 text-xs font-bold text-white shadow-xs transition"
            >
              <span>{banner.cta_text || 'Xem ngay'}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleVipClick}
              className="text-xs text-slate-500 dark:text-slate-400 hover:text-amber-600 dark:hover:text-amber-400 transition"
            >
              Tắt quảng cáo với <span className="font-bold text-amber-500">VIP Pro</span>
            </button>
            {onOpenCoinRewards && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenCoinRewards();
                }}
                className="text-xs text-amber-600 dark:text-amber-400 font-bold hover:underline"
              >
                🪙 Đổi Xu VIP
              </button>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
