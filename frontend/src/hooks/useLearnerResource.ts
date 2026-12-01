import { useCallback, useEffect, useRef, useState } from 'react';
import { getSwrCache, setSwrCache } from '../utils/swrCache';

export function useLearnerResource<T>(key: string, load: (signal: AbortSignal) => Promise<T>, revision: number) {
  const activeRequest = useRef<AbortController | null>(null);
  const cached = key ? getSwrCache<T>(key) : null;
  const [state, setState] = useState({ key, data: cached, isLoading: !cached, hasError: false });

  const reload = useCallback(async () => {
    if (!key) return;
    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    setState((previous) => {
      const data = (previous.key === key ? previous.data : null) ?? getSwrCache<T>(key);
      return { key, data, isLoading: !data, hasError: false };
    });
    try {
      const data = await load(controller.signal);
      if (controller.signal.aborted || activeRequest.current !== controller) return;
      setSwrCache(key, data);
      setState({ key, data, isLoading: false, hasError: false });
    } catch (error) {
      if (controller.signal.aborted || activeRequest.current !== controller) return;
      setState((previous) => ({ ...previous, isLoading: false, hasError: (error as Error)?.name !== 'AbortError' }));
    }
  }, [key, load]);

  useEffect(() => {
    void reload();
    return () => activeRequest.current?.abort();
  }, [reload, revision]);

  return {
    ...(state.key === key ? state : { data: cached, isLoading: Boolean(key) && !cached, hasError: false }),
    reload,
  };
}
