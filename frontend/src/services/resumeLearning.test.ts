// @vitest-environment jsdom
import { beforeEach, expect, it } from 'vitest';
import { readResumeItems } from './resumeLearning';
const catalog = { grammar: [{ id: 'nouns', title_vi: 'Danh từ' }], vocabulary: [{ id: 'v_u1_n1', title: 'Từ công sở' }] };
beforeEach(() => localStorage.clear());
function seed(owner = '1') {
  localStorage.setItem(`toeic_grammar_duo_progress_${owner}`, JSON.stringify({ userId: owner, nodes: {
    'nouns-node-0': { status: 'unlocked', checkpoint: { mode: 'theory', theoryCardIdx: 2, updatedAt: '2026-11-21T00:00:00Z' } },
  } }));
  localStorage.setItem(`toeic_vocab_checkpoint_v1:${owner}:v_u1_n1`, JSON.stringify({ wordIds: 'a|b|c', stepIndex: 1, exerciseMode: 'fill', updatedAt: '2026-11-21T01:00:00Z' }));
}
it('reads two existing checkpoints without modifying storage and sorts newest first', () => {
  seed(); const before = JSON.stringify(localStorage);
  const { items } = readResumeItems(localStorage, '1', catalog);
  expect(items).toHaveLength(2); expect(items[0].module).toBe('vocabulary');
  expect(items[1].route).toBe('/practice/grammar?topic=nouns&node=nouns-node-0');
  expect(items[0].position).toBe(2); expect(items[0].total).toBe(3);
  expect(JSON.stringify(localStorage)).toBe(before);
});
it('never reads another account and excludes completed checkpoints', () => {
  seed(); expect(readResumeItems(localStorage, '2', catalog).items).toEqual([]);
  localStorage.setItem('toeic_vocab_user_progress_1', JSON.stringify({ userId: '1', nodes: { v_u1_n1: { status: 'completed' } } }));
  expect(readResumeItems(localStorage, '1', catalog).items).toHaveLength(1);
});
it('isolates malformed storage and preserves unavailable content without inventing a date', () => {
  seed(); localStorage.setItem('toeic_grammar_duo_progress_1', '{');
  localStorage.setItem('toeic_vocab_checkpoint_v1:1:old', JSON.stringify({ wordIds: 'a', stepIndex: 0, exerciseMode: 'card' }));
  const result = readResumeItems(localStorage, '1', catalog);
  expect(result.errors).toHaveLength(1);
  expect(result.items.find(i => i.id === 'vocabulary:old')).toMatchObject({ unavailable: true, updatedAt: null });
});
it('rejects an invalid saved index instead of linking to a different step', () => {
  localStorage.setItem('toeic_vocab_checkpoint_v1:1:v_u1_n1', JSON.stringify({ wordIds: 'a', stepIndex: 12, exerciseMode: 'fill' }));
  expect(readResumeItems(localStorage, '1', catalog).items).toEqual([]);
});
