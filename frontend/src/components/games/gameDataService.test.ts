// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import rawGameData from '../../data/arenaGamesData.json';
import { VOCAB_TOPICS } from './gameConfig';
import { GAME_VOCAB_FULL_POOL, getVocabularyGamePool, shuffleArray, prioritizeUnplayedItems } from './gameDataService';

describe('game vocabulary topic filters', () => {
  const vocabulary = rawGameData.vocab as { category?: string; collocations?: string[] }[];

  it('contains exact topic metadata matched to the vocabulary bank', () => {
    expect(vocabulary).toHaveLength(120);
    expect(vocabulary.every((item) => Boolean(item.category))).toBe(true);
  });

  it('provides an extended pool of 600 authentic words with categories', () => {
    expect(GAME_VOCAB_FULL_POOL.length).toBe(600);
    expect(GAME_VOCAB_FULL_POOL.every((item) => Boolean(item.word && item.meaning))).toBe(true);
  });

  it('shuffles arrays deterministically with seed and differently with different seeds', () => {
    const list = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    const s1 = shuffleArray(list, 12345);
    const s2 = shuffleArray(list, 12345);
    const s3 = shuffleArray(list, 67890);

    // Deterministic with same seed
    expect(s1).toEqual(s2);
    // Preserves elements
    expect(new Set(s1)).toEqual(new Set(list));
    // Different seed yields different permutation
    expect(s1).not.toEqual(s3);
  });

  it('returns only words from each selected topic', () => {
    for (const topic of VOCAB_TOPICS.filter((item) => item.id !== 'all')) {
      const pool = getVocabularyGamePool(vocabulary, topic.id);
      expect(pool.length, topic.id).toBeGreaterThanOrEqual(4);
      expect(pool.every((item) => item.category === categoryFor(topic.id)), topic.id).toBe(true);
    }
  });

  it('prioritizes unplayed items first so recently played words do not repeat in the next game', () => {
    const words = [
      { word: 'revenue' },
      { word: 'audit' },
      { word: 'dividend' },
      { word: 'liability' },
      { word: 'deficit' },
      { word: 'capital' },
    ];
    const played = ['revenue', 'audit'];
    const result = prioritizeUnplayedItems(words, played, (item) => item.word, 9999);

    // Unplayed items (dividend, liability, deficit, capital) must appear first before played items
    const top4 = result.slice(0, 4).map((w) => w.word);
    expect(top4).not.toContain('revenue');
    expect(top4).not.toContain('audit');
    expect(top4).toHaveLength(4);

    // Played items are moved to the end
    const last2 = result.slice(4).map((w) => w.word);
    expect(last2).toContain('revenue');
    expect(last2).toContain('audit');

    // If all words were played, recycles gracefully without empty results
    const allPlayed = words.map((w) => w.word);
    const recycled = prioritizeUnplayedItems(words, allPlayed, (item) => item.word, 9999);
    expect(recycled).toHaveLength(words.length);
  });

  it('keeps deterministic order without reordering if seed is omitted (test safety)', () => {
    const words = [{ word: 'a' }, { word: 'b' }, { word: 'c' }];
    expect(prioritizeUnplayedItems(words, ['a'], (w) => w.word)).toEqual(words);
  });
});

function categoryFor(topicId: string): string {
  if (topicId === 'business') return 'contract';
  if (topicId === 'hr') return 'personnel';
  return topicId;
}
