import rawGameData from '../../data/arenaGamesData.json';
import gameVocabExtended from '../../data/gameVocabExtended.json';

export interface GameVocabularyItem {
  id?: string;
  word?: string;
  meaning?: string;
  ipa?: string;
  pos?: string;
  category?: string;
  collocations?: string[];
  example?: string;
}

export const GAME_VOCAB_FULL_POOL: GameVocabularyItem[] = [
  ...((rawGameData.vocab || []) as GameVocabularyItem[]),
  ...((gameVocabExtended || []) as GameVocabularyItem[]),
];

function hashString(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (Math.imul(31, hash) + str.charCodeAt(i)) | 0;
  }
  return hash;
}

export function shuffleArray<T>(array: T[], seed?: number | string): T[] {
  if (!array || array.length <= 1) return array ? [...array] : [];
  const result = [...array];

  let random = Math.random;
  if (seed !== undefined && seed !== null) {
    let s = typeof seed === 'number' ? seed : hashString(String(seed));
    random = () => {
      s |= 0;
      s = (s + 0x6D2B79F5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const temp = result[i];
    result[i] = result[j];
    result[j] = temp;
  }
  return result;
}

export function prioritizeUnplayedItems<T>(
  items: T[],
  playedKeys: string[],
  getKey: (item: T) => string,
  seed?: number | string
): T[] {
  if (!items || items.length <= 1) return items ? [...items] : [];
  if (!seed) return items;

  const playedSet = new Set((playedKeys || []).map((k) => (k || '').trim().toLowerCase()));
  const unplayed: T[] = [];
  const played: T[] = [];

  for (const item of items) {
    const key = (getKey(item) || '').trim().toLowerCase();
    if (key && playedSet.has(key)) {
      played.push(item);
    } else {
      unplayed.push(item);
    }
  }

  if (unplayed.length === 0) {
    return shuffleArray(items, seed);
  }

  const shuffledUnplayed = shuffleArray(unplayed, seed);
  const shuffledPlayed = shuffleArray(played, typeof seed === 'number' ? seed + 1 : `${seed}_p`);
  return [...shuffledUnplayed, ...shuffledPlayed];
}

const TOPIC_CATEGORY: Record<string, string> = {
  office: 'office',
  business: 'contract',
  finance: 'finance',
  travel: 'travel',
  hr: 'personnel',
  marketing: 'marketing',
  technology: 'technology',
};

export function getVocabularyGamePool<T extends GameVocabularyItem>(
  vocabulary: T[],
  topicId: string,
  requireCollocations = false,
): T[] {
  const category = topicId && topicId !== 'all' ? TOPIC_CATEGORY[topicId] : undefined;
  const topicPool = category
    ? vocabulary.filter((item) => item.category === category)
    : vocabulary;

  return requireCollocations
    ? topicPool.filter((item) => Boolean(item.collocations?.length))
    : topicPool;
}
