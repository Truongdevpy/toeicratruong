const sourceMarker = /study[-_]?4|dau(?:toeic|english)?[_.-]|tooich|(?:crack|eco)[-_]?toeic/i;

export function publicStudyId(id: string): string {
  if (!sourceMarker.test(id)) return id;
  // This must match backend/public_study_id.py so old bookmarks work across devices.
  let hash = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(id.toLowerCase())) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n);
  }
  return `bai-${hash.toString(16).padStart(16, '0')}`;
}

export function matchesStudyId(id: string | number | null | undefined, requested: string | null | undefined): boolean {
  if (id == null || requested == null) return false;
  return String(id).toLowerCase() === requested.toLowerCase() || publicStudyId(String(id)) === requested;
}

export function getMockTestRoute(pathname: string) {
  const match = pathname.match(/^(\/(?:practice\/)?mock-tests)\/([^/]+)(?:\/part\/([1-7])\/question\/([1-9]\d*))?\/?$/i);
  if (!match) return undefined;
  const [, catalogPath, testId, part, questionNumber] = match;
  return { catalogPath, testId, part: part ? Number(part) : undefined, questionNumber };
}

export function publicStudyPath(path: string): string {
  const url = new URL(path, 'https://example.invalid');
  const rawPath = url.pathname;
  const testPath = getMockTestRoute(rawPath);
  if (testPath) {
    try {
      const id = decodeURIComponent(testPath.testId);
      const alias = publicStudyId(id);
      if (alias !== id) {
        const suffix = rawPath.slice(testPath.catalogPath.length + 1 + testPath.testId.length);
        url.pathname = `${testPath.catalogPath}/${alias}${suffix}`;
      }
    } catch { /* Leave malformed legacy URLs to the router. */ }
  }

  const route = rawPath.replace(/\/+$/, '').toLowerCase();
  let keys: string[] = [];
  if (testPath || /^\/(?:practice\/)?(?:mock-tests?|tests?|speaking|writing)$/.test(route)) {
    keys = ['test', 'testId', 'test_id', 'id'];
    if (route.endsWith('/speaking')) keys.push('lesson');
  } else if (/^\/(?:practice\/(?:listening\/)?)?dictation(?:\/|$)/.test(route)) {
    keys = ['set'];
  } else if (/^\/(?:practice\/)?(?:reading|listening)$/.test(route)) {
    keys = ['qid'];
  }

  for (const key of keys) {
    const id = url.searchParams.get(key);
    if (id === null) continue;
    const alias = publicStudyId(id);
    if (alias !== id) url.searchParams.set(key, alias);
  }
  return `${url.pathname}${url.search}${url.hash}`;
}
