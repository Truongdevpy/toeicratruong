import { grammarProgressService } from './grammarProgressService';

export interface ResumeItem {
  id: string; module: 'grammar' | 'vocabulary'; title: string; route: string;
  updatedAt: string | null; position: number | null; total: number | null;
  unavailable: boolean;
}
type Catalog = { grammar: any[]; vocabulary: { id: string; title: string }[] };
const object = (value: any) => value && typeof value === 'object' && !Array.isArray(value);
const timestamp = (value: any) => typeof value === 'string' && Number.isFinite(Date.parse(value)) ? value : null;
const index = (value: any) => Number.isInteger(value) && value >= 0;

export function readResumeItems(storage: Storage, owner: string, catalog: Catalog): { items: ResumeItem[]; errors: string[] } {
  const items: ResumeItem[] = [], errors: string[] = [];
  const read = (key: string) => {
    try { return JSON.parse(storage.getItem(key) || 'null'); }
    catch { errors.push(key); return null; }
  };
  const grammar = read(`toeic_grammar_duo_progress_${owner}`);
  if (object(grammar) && String(grammar.userId) === owner && object(grammar.nodes)) {
    const nodes = catalog.grammar.flatMap(topic => grammarProgressService.getLessonNodes(topic).map(node => ({ ...node, topicTitle: topic.title_vi || topic.title_en || topic.id })));
    for (const [id, state] of Object.entries(grammar.nodes) as [string, any][]) {
      if (!object(state) || state.status === 'completed' || !object(state.checkpoint)) continue;
      const cp = state.checkpoint;
      const position = cp.mode === 'theory' ? cp.theoryCardIdx : cp.mode === 'exercise' ? cp.questionIndex : null;
      if (!index(position)) continue;
      const node = nodes.find(n => n.id === id);
      items.push({ id: `grammar:${id}`, module: 'grammar', title: node ? `${node.topicTitle} · ${node.title}` : 'Bài ngữ pháp không còn trong danh mục',
        route: node ? `/practice/grammar?${new URLSearchParams({ topic: node.topicId, node: id })}` : '/practice/grammar',
        updatedAt: timestamp(cp.updatedAt), position: position + 1, total: null, unavailable: !node });
    }
  }
  const progress = read(`toeic_vocab_user_progress_${owner}`);
  const prefix = `toeic_vocab_checkpoint_v1:${owner}:`;
  try {
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (!key?.startsWith(prefix)) continue;
      const id = key.slice(prefix.length), cp = read(key);
      if (!object(cp) || !index(cp.stepIndex) || typeof cp.wordIds !== 'string' || !cp.wordIds || !['card', 'mcq', 'fill', 'speak'].includes(cp.exerciseMode)) continue;
      if (String(progress?.userId) === owner && progress?.nodes?.[id]?.status === 'completed') continue;
      const count = cp.wordIds.split('|').length;
      if (cp.stepIndex >= count) continue;
      const node = catalog.vocabulary.find(n => n.id === id);
      items.push({ id: `vocabulary:${id}`, module: 'vocabulary', title: node?.title || 'Bài từ vựng không còn trong danh mục',
        route: node ? `/practice/vocabulary?${new URLSearchParams({ node: id })}` : '/practice/vocabulary',
        updatedAt: timestamp(cp.updatedAt), position: cp.stepIndex + 1, total: count, unavailable: !node });
    }
  } catch { errors.push(prefix); }
  return { items: items.sort((a, b) => (Date.parse(b.updatedAt || '') || 0) - (Date.parse(a.updatedAt || '') || 0) || a.id.localeCompare(b.id)).slice(0, 3), errors };
}
