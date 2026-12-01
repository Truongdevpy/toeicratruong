import { useCallback, useEffect, useRef } from 'react';

export function useSafeTimers() {
  const timeoutsRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const intervalsRef = useRef<Set<ReturnType<typeof setInterval>>>(new Set());
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    const timeouts = timeoutsRef.current;
    const intervals = intervalsRef.current;
    return () => {
      mountedRef.current = false;
      timeouts.forEach((id) => clearTimeout(id));
      timeouts.clear();
      intervals.forEach((id) => clearInterval(id));
      intervals.clear();
    };
  }, []);

  const clearSafeTimeout = useCallback((id?: ReturnType<typeof setTimeout>) => {
    if (id === undefined) return;
    clearTimeout(id);
    timeoutsRef.current.delete(id);
  }, []);

  const setSafeTimeout = useCallback((fn: () => void, delayMs = 0): ReturnType<typeof setTimeout> => {
    const id = setTimeout(() => {
      timeoutsRef.current.delete(id);
      if (mountedRef.current) {
        fn();
      }
    }, delayMs);
    timeoutsRef.current.add(id);
    return id;
  }, []);

  const clearSafeInterval = useCallback((id?: ReturnType<typeof setInterval>) => {
    if (id === undefined) return;
    clearInterval(id);
    intervalsRef.current.delete(id);
  }, []);

  const setSafeInterval = useCallback((fn: () => void, delayMs = 0): ReturnType<typeof setInterval> => {
    const id = setInterval(() => {
      if (mountedRef.current) {
        fn();
      }
    }, delayMs);
    intervalsRef.current.add(id);
    return id;
  }, []);

  const clearAllTimers = useCallback(() => {
    timeoutsRef.current.forEach((id) => clearTimeout(id));
    timeoutsRef.current.clear();
    intervalsRef.current.forEach((id) => clearInterval(id));
    intervalsRef.current.clear();
  }, []);

  return {
    setSafeTimeout,
    clearSafeTimeout,
    setSafeInterval,
    clearSafeInterval,
    clearAllTimers,
  };
}
