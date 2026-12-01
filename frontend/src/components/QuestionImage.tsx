import React, { useState } from 'react';
import { Image as ImageIcon, ImageOff, ZoomIn, X, RefreshCw } from 'lucide-react';
import { backendAssetUrl } from '../services/backendUrl';

export interface QuestionImageProps {
  src?: string | null;
  alt?: string;
  part?: number;
  questionNumber?: number;
  className?: string;
  imageClassName?: string;
  maxHeight?: string;
  allowZoom?: boolean;
  loading?: 'eager' | 'lazy';
  smartEdgeCrop?: boolean;
  flush?: boolean;
}

const loadedImageCache = new Set<string>();

export const preloadQuestionImage = (src?: string | null) => {
  if (!src || typeof window === 'undefined' || typeof Image === 'undefined') return;
  const clean = src.trim().split('\\').join('/');
  const finalSrc = backendAssetUrl((clean.startsWith('http://') || clean.startsWith('https://'))
    ? `/api/media/proxy?url=${encodeURIComponent(clean)}`
    : clean.startsWith('/') ? clean : `/${clean}`);
  if (loadedImageCache.has(finalSrc)) return;
  const img = new Image();
  img.onload = () => loadedImageCache.add(finalSrc);
  img.src = finalSrc;
};

export const QuestionImage: React.FC<QuestionImageProps> = ({
  src,
  alt,
  part,
  questionNumber,
  className = '',
  imageClassName = '',
  maxHeight,
  allowZoom = true,
  loading,
  smartEdgeCrop = true,
  flush = false,
}) => {
  const [useProxy, setUseProxy] = useState(true);

  // Normalize image URL
  const resolvedSrc = React.useMemo(() => {
    if (!src) return '';
    const clean = src.trim().split('\\').join('/');
    if (clean.startsWith('http://') || clean.startsWith('https://')) {
      if (useProxy) {
        return backendAssetUrl(`/api/media/proxy?url=${encodeURIComponent(clean)}`);
      }
      return clean;
    }
    if (clean.startsWith('data:') || clean.startsWith('blob:')) {
      return clean;
    }
    return backendAssetUrl(clean.startsWith('/') ? clean : `/${clean}`);
  }, [src, useProxy]);

  const [isLoading, setIsLoading] = useState(() => {
    if (!resolvedSrc) return false;
    return !loadedImageCache.has(resolvedSrc);
  });
  const [hasError, setHasError] = useState(false);
  const [retryKey, setRetryKey] = useState(0);
  const [isZoomed, setIsZoomed] = useState(false);
  const zoomTriggerRef = React.useRef<HTMLButtonElement | null>(null);
  const closeModalBtnRef = React.useRef<HTMLButtonElement | null>(null);

  React.useEffect(() => {
    setHasError(false);
    setIsLoading(Boolean(resolvedSrc) && !loadedImageCache.has(resolvedSrc));
    setRetryKey(0);
    setIsZoomed(false);
  }, [resolvedSrc]);

  React.useEffect(() => {
    if (!isZoomed) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusTimer = window.setTimeout(() => {
      closeModalBtnRef.current?.focus();
    }, 10);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setIsZoomed(false);
        zoomTriggerRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [isZoomed]);

  // Timeout guard: prevent infinite spinning if image network stalls
  React.useEffect(() => {
    if (!isLoading) return;
    const timer = setTimeout(() => {
      if (useProxy && (src?.startsWith('http://') || src?.startsWith('https://'))) {
        setUseProxy(false);
      } else {
        setIsLoading(false);
        setHasError(true);
      }
    }, 4000);
    return () => clearTimeout(timer);
  }, [isLoading, useProxy, src]);

  // Determine appropriate max height based on part if not explicitly passed
  const resolvedMaxHeight = React.useMemo(() => {
    if (maxHeight) return maxHeight;
    // Parts 3, 4, 7 typically contain schedules, tables, graphics, maps, receipts
    if (part === 3 || part === 4 || part === 7) {
      return 'max-h-[320px] sm:max-h-[640px]';
    }
    // Part 1 photos (optimized for mobile viewport so answers fit above the fold)
    return 'max-h-[220px] sm:max-h-[440px]';
  }, [maxHeight, part]);

  // Strip restrictive max-h / object classes from container className if passed accidentally
  const containerClass = React.useMemo(() => {
    return className
      .replace(/\bmax-h-\S+/g, '')
      .replace(/\bobject-\S+/g, '')
      .trim();
  }, [className]);

  const hasFlushSpacing = flush || /\b(?:my-0|p-0|border-0|bg-transparent)\b/.test(containerClass);

  // Handle retry loading
  const handleRetry = () => {
    setHasError(false);
    setIsLoading(true);
    setUseProxy(true);
    setRetryKey((prev) => prev + 1);
  };

  // If no source is provided
  if (!resolvedSrc) {
    if (part === 1) {
      return (
        <div className={`my-3 p-4 bg-slate-50 border border-dashed border-slate-200 rounded-lg flex flex-col items-center justify-center text-center space-y-1.5 ${containerClass}`}>
          <ImageIcon className="w-6 h-6 text-slate-400" />
          <p className="text-xs font-semibold text-slate-600">
            Hình ảnh câu hỏi {questionNumber ? `câu ${questionNumber}` : ''} (Part {part})
          </p>
          <span className="text-[11px] text-slate-400">Ảnh đang được cập nhật trên hệ thống</span>
        </div>
      );
    }
    return null;
  }

  const isPart1Frame = part === 1;

  return (
    <>
      <div className={`relative ${hasFlushSpacing ? '' : 'my-3 rounded-xl border border-[#E7E5E4] dark:border-slate-700 bg-stone-100/70 dark:bg-slate-800/70 p-2'} ${isPart1Frame ? 'aspect-[4/3] w-full max-w-md mx-auto rounded-xl overflow-hidden' : ''} flex flex-col items-center justify-center group ${containerClass}`}>
        {/* Loading Skeleton */}
        {isLoading && (
          <div
            data-testid="question-image-skeleton"
            aria-label="Đang tải hình ảnh"
            className={`absolute inset-0 bg-stone-200/80 dark:bg-slate-800 ${isPart1Frame ? 'rounded-xl' : 'rounded-lg min-h-[160px]'} flex items-center justify-center z-10 animate-pulse`}
          >
            <ImageIcon className="w-7 h-7 text-stone-400 dark:text-slate-600" />
          </div>
        )}

        {/* Error Fallback */}
        {hasError ? (
          <div className="w-full py-8 px-4 flex flex-col items-center justify-center text-center space-y-2 bg-slate-50 rounded-xl">
            <ImageOff className="w-8 h-8 text-slate-400" />
            <p className="text-xs font-semibold text-slate-700">
              Không thể tải hình ảnh {questionNumber ? `câu ${questionNumber}` : ''}
            </p>
            <p className="text-[11px] text-slate-400 max-w-xs">
              Vui lòng kiểm tra lại kết nối mạng hoặc nhấn nút bên dưới để thử lại.
            </p>
            <button
              type="button"
              onClick={handleRetry}
              className="mt-1 px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Thử tải lại
            </button>
          </div>
        ) : (
          <div className={`relative max-w-full w-full ${isPart1Frame ? 'h-full' : ''} flex items-center justify-center ${smartEdgeCrop && part === 1 ? 'overflow-hidden rounded-xl' : ''}`}>
            <img
              key={`${retryKey}-${resolvedSrc}`}
              src={resolvedSrc}
              alt={alt || `Hình ảnh minh họa TOEIC ${questionNumber ? `câu ${questionNumber}` : ''}`}
              loading={loading}
              decoding="async"
              onClick={() => {
                if (!isLoading && allowZoom) setIsZoomed(true);
              }}
              onLoad={() => {
                if (resolvedSrc) loadedImageCache.add(resolvedSrc);
                setIsLoading(false);
              }}
              onError={() => {
                if (useProxy && (src?.startsWith('http://') || src?.startsWith('https://'))) {
                  setUseProxy(false);
                  return;
                }
                setIsLoading(false);
                setHasError(true);
              }}
              className={`${isPart1Frame ? 'w-full h-full ' : (/\bw-(?!auto)\S+/.test(imageClassName) ? '' : 'w-auto ')}max-w-full ${isPart1Frame ? '' : 'h-auto '+resolvedMaxHeight+' '}object-contain rounded-xl shadow-2xs transition-opacity duration-200 ${
                smartEdgeCrop && part === 1 ? 'scale-[1.02] transform' : ''
              } ${
                allowZoom && !isLoading ? 'cursor-zoom-in' : ''
              } ${
                isLoading ? 'opacity-0' : 'opacity-100'
              } ${imageClassName}`}
            />

            {/* Zoom Action Button (visible on touch screens, hover-reveal on desktop) */}
            {!isLoading && allowZoom && (
              <button
                ref={zoomTriggerRef}
                type="button"
                onClick={() => setIsZoomed(true)}
                className="absolute top-2 right-2 min-w-[40px] min-h-[40px] flex items-center justify-center p-2 bg-white/90 hover:bg-white text-slate-700 rounded-lg shadow-sm border border-slate-200/80 opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 transition-opacity cursor-pointer z-10"
                title="Phóng to xem chi tiết"
                aria-label="Phóng to hình ảnh"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Lightbox Modal for Zooming In */}
      {isZoomed && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={alt || `Phóng to hình ảnh ${questionNumber ? `câu ${questionNumber}` : ''}`}
          className="fixed inset-0 z-[70] bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150"
          onClick={() => {
            setIsZoomed(false);
            zoomTriggerRef.current?.focus();
          }}
        >
          <div
            className="relative w-full max-w-5xl max-h-[90dvh] bg-white dark:bg-slate-900 rounded-xl p-2 sm:p-3 shadow-2xl flex flex-col items-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-full flex items-center justify-between pb-2 px-2 border-b border-slate-100 dark:border-slate-800 gap-2">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200 truncate">
                {alt || `Hình ảnh chi tiết ${questionNumber ? `câu ${questionNumber}` : ''}`}
              </span>
              <button
                ref={closeModalBtnRef}
                type="button"
                onClick={() => {
                  setIsZoomed(false);
                  zoomTriggerRef.current?.focus();
                }}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-slate-800 dark:text-slate-300 transition-colors cursor-pointer shrink-0"
                title="Đóng (Esc)"
                aria-label="Đóng ảnh phóng to"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-2 overflow-auto max-h-[80dvh] w-full flex items-center justify-center">
              <img
                src={resolvedSrc}
                alt={alt || 'Phóng to ảnh'}
                className="max-w-full max-h-[76dvh] w-auto h-auto object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
};
