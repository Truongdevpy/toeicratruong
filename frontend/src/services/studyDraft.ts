import { useEffect, useState } from 'react';

export function studyDraftKey(kind: string, userId: number | string | undefined, identity: string) {
  return `toeic-study-draft:v1:${kind}:${encodeURIComponent(String(userId ?? 'guest'))}:${encodeURIComponent(identity)}`;
}

export function readStudyDraft<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return null;
    const value: unknown = JSON.parse(raw);
    if (value && typeof value === 'object' && !Array.isArray(value)) return value as T;
  } catch {
    // A malformed value can no longer be restored.
  }
  clearStudyDraft(key);
  return null;
}

export function saveStudyDraft(key: string, value: object): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function clearStudyDraft(key: string) {
  try { localStorage.removeItem(key); } catch { /* Storage can be disabled. */ }
}

export function savedPosition(value: number, count: number): number {
  return Number.isInteger(value) ? Math.max(0, Math.min(count - 1, value)) : 0;
}

export function useStudyConnectivity(warnOnClose: boolean) {
  const [offline, setOffline] = useState(() => typeof navigator !== 'undefined' && !navigator.onLine);
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  useEffect(() => {
    if (!warnOnClose) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [warnOnClose]);
  return offline;
}
