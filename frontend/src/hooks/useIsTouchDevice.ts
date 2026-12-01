import { useEffect, useState } from 'react';

function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (typeof window.matchMedia === 'function') {
      if (window.matchMedia('(pointer: coarse)').matches) {
        return true;
      }
    }
    const hasTouchPoints =
      typeof navigator !== 'undefined' && (navigator.maxTouchPoints || 0) > 0;
    if ('ontouchstart' in window && hasTouchPoints && window.innerWidth < 1024) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export function useIsTouchDevice(): boolean {
  const [isTouch, setIsTouch] = useState<boolean>(() => detectTouchDevice());

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const update = () => setIsTouch(detectTouchDevice());
    update();

    const mq =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(pointer: coarse)')
        : null;
    mq?.addEventListener?.('change', update);
    window.addEventListener('resize', update);
    return () => {
      mq?.removeEventListener?.('change', update);
      window.removeEventListener('resize', update);
    };
  }, []);

  return isTouch;
}