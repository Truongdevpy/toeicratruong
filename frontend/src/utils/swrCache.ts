interface CacheEntry<T> {
  data: T;
  updatedAt: number;
}

const cacheStore = new Map<string, CacheEntry<unknown>>();
const DEFAULT_TTL_MS = 5 * 60 * 1000;

export function getSwrCache<T>(key: string, maxAgeMs: number = DEFAULT_TTL_MS): T | null {
  const entry = cacheStore.get(key);
  if (!entry) return null;
  if (maxAgeMs > 0 && Date.now() - entry.updatedAt > maxAgeMs) {
    cacheStore.delete(key);
    return null;
  }
  return entry.data as T;
}

export function setSwrCache<T>(key: string, data: T): void {
  cacheStore.set(key, { data, updatedAt: Date.now() });
}

export function clearSwrCache(prefix?: string): void {
  if (!prefix) {
    cacheStore.clear();
    return;
  }
  for (const key of Array.from(cacheStore.keys())) {
    if (key.startsWith(prefix)) {
      cacheStore.delete(key);
    }
  }
}
