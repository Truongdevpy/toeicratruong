import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

interface PageLoadingContextValue {
  isPageLoading: boolean;
  reportPageLoading: (key: string, loading: boolean) => void;
}

const PageLoadingContext = createContext<PageLoadingContextValue | undefined>(undefined);

export const PageLoadingProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [loadingKeys, setLoadingKeys] = useState<Record<string, boolean>>({});

  const reportPageLoading = useCallback((key: string, loading: boolean) => {
    setLoadingKeys((prev) => {
      const current = Boolean(prev[key]);
      if (current === loading) return prev;
      if (!loading) {
        const next = { ...prev };
        delete next[key];
        return next;
      }
      return { ...prev, [key]: true };
    });
  }, []);

  const isPageLoading = useMemo(() => Object.values(loadingKeys).some(Boolean), [loadingKeys]);

  const value = useMemo(
    () => ({ isPageLoading, reportPageLoading }),
    [isPageLoading, reportPageLoading]
  );

  return <PageLoadingContext.Provider value={value}>{children}</PageLoadingContext.Provider>;
};

export const useOptionalPageLoading = (): PageLoadingContextValue | undefined => {
  return useContext(PageLoadingContext);
};

export const useReportPageLoading = (key: string, isLoading: boolean) => {
  const ctx = useContext(PageLoadingContext);
  useEffect(() => {
    if (!ctx) return;
    ctx.reportPageLoading(key, isLoading);
  }, [ctx, key, isLoading]);

  useEffect(() => {
    if (!ctx) return;
    return () => {
      ctx.reportPageLoading(key, false);
    };
  }, [ctx, key]);
};
