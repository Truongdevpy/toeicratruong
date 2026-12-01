export function buildSpeakingDeeplink(currentUrl: string, updates: Record<string, string | null>): string {
  const url = new URL(currentUrl);
  Object.entries(updates).forEach(([key, value]) => {
    if (value === null || value === '') url.searchParams.delete(key);
    else url.searchParams.set(key, value);
  });
  return `${url.pathname}${url.search}${url.hash}`;
}
