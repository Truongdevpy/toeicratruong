import { useEffect, useState } from 'react';
import { api } from '../services/api';
import { readResumeItems, ResumeItem } from '../services/resumeLearning';

export default function ResumeLearningHub({ owner, onNavigate }: { owner: string; onNavigate: (path: string) => void }) {
  const [items, setItems] = useState<ResumeItem[]>([]);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    let request = 0;
    const refresh = async () => {
      const current = ++request;
      setLoading(true);
      const [grammar, vocabulary] = await Promise.allSettled([
        api.getGrammarTopics(), import('./vocabulary/VocabPathView'),
      ]);
      if (!active || current !== request) return;
      let result;
      try { result = readResumeItems(localStorage, owner, {
        grammar: grammar.status === 'fulfilled' ? grammar.value?.topics || [] : [],
        vocabulary: vocabulary.status === 'fulfilled' ? vocabulary.value.VOCAB_UNITS.flatMap(unit => unit.nodes) : [],
      }); } catch { setError(true); setLoading(false); return; }
      // A failed catalog request is not evidence that content was deleted.
      setItems(result.items.filter(item => item.module === 'grammar' ? grammar.status === 'fulfilled' : vocabulary.status === 'fulfilled'));
      setError(Boolean(result.errors.length) || grammar.status === 'rejected' || vocabulary.status === 'rejected');
      setLoading(false);
    };
    void refresh();
    const changed = () => { void refresh(); };
    window.addEventListener('storage', changed); window.addEventListener('focus', changed);
    return () => { active = false; window.removeEventListener('storage', changed); window.removeEventListener('focus', changed); };
  }, [owner, revision]);

  return <section aria-label="Tiếp tục học" className="max-w-7xl mx-auto p-4 sm:p-6 text-slate-900 dark:text-slate-100">
    <h2 className="text-2xl font-bold">Tiếp tục học</h2>
    <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Bài ngữ pháp và từ vựng bạn đã lưu trên thiết bị này.</p>
    {loading && <p role="status">Đang tìm bài đang học…</p>}
    {error && <div role="alert" className="py-3">Một phần bài đang học chưa đọc được. <button className="underline" onClick={() => setRevision(v => v + 1)}>Thử lại bài đang học</button></div>}
    {!loading && !error && !items.length && <div className="py-5"><p>Chưa có bài đang dở được lưu.</p><button className="mt-3 px-4 py-3 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white" onClick={() => onNavigate('/practice/grammar')}>Bắt đầu học ngữ pháp</button></div>}
    <div className="grid md:grid-cols-3 gap-4 mt-4">
      {items.map(item => <article key={item.id} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 space-y-3">
        <span className="text-sm">{item.module === 'grammar' ? 'Ngữ pháp' : 'Từ vựng'}</span>
        <h3 className="font-bold">{item.title}</h3>
        <p>{item.total ? `Từ ${item.position}/${item.total}` : `Vị trí đã lưu: ${item.position}`}</p>
        <p className="text-sm">{item.updatedAt ? `Lưu lúc ${new Date(item.updatedAt).toLocaleString('vi-VN')}` : 'Bản lưu cũ chưa có thời gian'}</p>
        {item.unavailable && <p>Bài nguồn đã thay đổi. Bản lưu được giữ nguyên; hãy chọn bài từ danh mục.</p>}
        <button className="rounded-lg px-4 py-3 bg-[#1E3A8A] hover:bg-[#172554] text-white" onClick={() => onNavigate(item.route)}>{item.unavailable ? 'Mở danh mục' : `Tiếp tục: ${item.title}`}</button>
      </article>)}
    </div>
  </section>;
}
