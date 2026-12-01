/**
 * Automated content moderation utility for Community posts and comments.
 * Detects vulgar words, profanity, insults, and common evasion / leetspeak variations
 * in Vietnamese and English.
 */

export function removeAccents(text: string): string {
  if (!text) return '';
  return text
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export const ACCENTED_AND_MASKED_PATTERNS: RegExp[] = [
  // Explicit accented vulgar words
  /(?:^|\b|[^\wÀ-ỹ])(?:đ[iịy][t|ch]|đ[ụu]|l[ồoò]n|c[ặa]c|b[uù][ồoò]i|đ[éée]o|đ[ĩi]|điếm|c[a|à]ve|ch[óo]\s*đ[ẻe]|th[ằa]ng\s*ch[óo]|đ[ồo]\s*ch[óo]|m[ẹe]\s*ki[ếe]p|h[ãa]m\s*l[ồo]n|[óo]c\s*ch[óo]|ngu\s*l[ồo]n|b[úu]\s*c[uù]|b[úu]\s*l[ồo]n|m[óo]c\s*l[ồo]n|v[ãa]i\s*l[ồo]n|v[ãa]i\s*c[ặa]c|v[ãa]i\s*đ[áa]i|l[ồo]n\s*qu[èe]|th[ằa]ng\s*l[ồo]n|m[ặa]t\s*l[ồo]n)(?:$|\b|[^\wÀ-ỹ])/iu,
  // Masked / leetspeak words
  /(?:^|\b|[^\wÀ-ỹ])[đd][\s*._-]*[*xX?iị1]+[\s*._-]*t(?:$|\b|[^\wÀ-ỹ])/iu,
  /(?:^|\b|[^\wÀ-ỹ])đ[\s*._-]*[ụu]/iu,
  /(?:^|\b|[^\wÀ-ỹ])l[\s*._-]*[*xX?]+[\s*._-]*n(?:$|\b|[^\wÀ-ỹ])/iu,
  /(?:^|\b|[^\wÀ-ỹ])c[\s*._-]*[*xX?]+[\s*._-]*c(?:$|\b|[^\wÀ-ỹ])/iu,
  /(?:^|\b|[^\wÀ-ỹ])b[\s*._-]*[*xX?]+[\s*._-]*i(?:$|\b|[^\wÀ-ỹ])/iu,
  /(?:^|\b|[^\wÀ-ỹ])đ[\s*._-]*[éée][\s*._-]*o(?:$|\b|[^\wÀ-ỹ])/iu,
  // English profanities
  /(?:^|\b|[^\wÀ-ỹ])(?:fuck|fucking|fucker|motherfucker|fck|f\*ck|shit|bullshit|bitch|bitches|asshole|cunt|dick|pussy|bastard|whore|slut|blowjob)(?:$|\b|[^\wÀ-ỹ])/iu,
  /(?:^|\b|[^\wÀ-ỹ])f[\s*._-]*[*u]+[\s*._-]*c[\s*._-]*k(?:$|\b|[^\wÀ-ỹ])/iu,
  /(?:^|\b|[^\wÀ-ỹ])b[\s*._-]*[*i]+[\s*._-]*t[\s*._-]*c[\s*._-]*h(?:$|\b|[^\wÀ-ỹ])/iu,
  /(?:^|\b|[^\wÀ-ỹ])s[\s*._-]*h[\s*._-]*[*i]+[\s*._-]*t(?:$|\b|[^\wÀ-ỹ])/iu,
];

export const UNACCENTED_PHRASES_PATTERNS: RegExp[] = [
  // Acronyms & abbreviations
  /(?:^|\b|[^\wÀ-ỹ])(?:đm|dm|dmm|đmm|vcl|clgt|cmm|dcm|đcm|vkl|đkmm|đcmm|vcll)(?:$|\b|[^\wÀ-ỹ])/iu,
  /(?:^|\b|[^\wÀ-ỹ])d[\s*._-]+m(?:$|\b|[^\wÀ-ỹ])/iu,
  /(?:^|\b|[^\wÀ-ỹ])v[\s*._-]+c[\s*._-]+l(?:$|\b|[^\wÀ-ỹ])/iu,
  /(?:^|\b|[^\wÀ-ỹ])c[\s*._-]+l[\s*._-]+g[\s*._-]+t(?:$|\b|[^\wÀ-ỹ])/iu,
  // Compound unaccented abusive phrases
  /(?:^|\b|[^\wÀ-ỹ])(?:dit\s*me|dit\s*con\s*me|du\s*ma|du\s*me|con\s*cac|an\s*cac|dau\s*cac|dau\s*buoi|nhu\s*buoi|ngu\s*lon|ham\s*lon|mat\s*lon|thang\s*lon|cho\s*de|do\s*cho|con\s*cho|con\s*me\s*may|bu\s*cu|bu\s*lon|moc\s*lon|vai\s*lon|vai\s*cac|vai\s*dai|oc\s*cho|lon\s*que|nhu\s*cac|nhu\s*lon|cai\s*cc|do\s*cc|an\s*cc|nhu\s*cc)(?:$|\b|[^\wÀ-ỹ])/iu,
];

export interface ModerationResult {
  isProfane: boolean;
  matchedWord?: string;
  warning?: string;
}

export function checkProfanity(text: string | null | undefined): ModerationResult {
  if (!text || typeof text !== 'string') {
    return { isProfane: false };
  }

  // Check raw text for accented and masked profanities
  for (const pattern of ACCENTED_AND_MASKED_PATTERNS) {
    const match = text.match(pattern);
    if (match) {
      const word = match[0].trim();
      return {
        isProfane: true,
        matchedWord: word,
        warning: `Nội dung chứa từ ngữ không phù hợp ("${word}"). Vui lòng điều chỉnh lại.`
      };
    }
  }

  // Check unaccented text for compound abusive phrases and abbreviations
  const unacc = removeAccents(text);
  for (const pattern of UNACCENTED_PHRASES_PATTERNS) {
    const match = unacc.match(pattern);
    if (match) {
      const word = match[0].trim();
      return {
        isProfane: true,
        matchedWord: word,
        warning: `Nội dung chứa từ ngữ không phù hợp ("${word}"). Vui lòng điều chỉnh lại.`
      };
    }
  }

  return { isProfane: false };
}
