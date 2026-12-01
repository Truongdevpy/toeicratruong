/**
 * Strip hardcoded VIP/Admin tag suffixes (e.g. "(VIP \u{1F451})" or "(VIP)") from display names
 * so membership badges render once via dedicated UI badge components instead of duplicating.
 */
export function cleanDisplayName(name?: string | null): string {
  if (!name) return '';
  return String(name)
    .replace(/\s*\(\s*(?:VIP|Admin)(?:\s*Pro)?(?:\s*\u{1F451})?\s*\)\s*/giu, ' ')
    .replace(/\u{1F451}/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
