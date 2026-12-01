import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../services/api';

const PracticeRoom = lazy(() => import('./FocusedPracticeRoom').then(m => ({ default: m.FocusedPracticeRoom })));
interface PartEvidence { part: number; total_attempts: number; unique_questions: number; accuracy: number | null; first_accuracy: number | null; evidence: string }
interface Insights { days: number; minimum_unique: number; parts: PartEvidence[]; recommendation: PartEvidence | null }

export function LearningInsights({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [revision, setRevision] = useState(0);
  const [data, setData] = useState<Insights | null>(null);
  const [error, setError] = useState(false);
  const [practiceError, setPracticeError] = useState('');
  const [busy, setBusy] = useState(false);
  const [practice, setPractice] = useState<any>(null);
  const generation = useRef(0);
  const dialogRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let active = true;
    const version = ++generation.current;
    setData(null); setError(false); setBusy(false); setPracticeError('');
    api.getLearningInsights(days).then(value => {
      if (active && version === generation.current) setData(value);
    }).catch(() => { if (active && version === generation.current) setError(true); });
    return () => { active = false; };
  }, [days, revision]);
  const openPractice = async (part: number) => {
    const version = generation.current;
    setBusy(true); setPracticeError('');
    try {
      // This endpoint expands the page boundary to retain complete passage groups.
      const result = await api.getPracticeByPart(part, { limit: 10, page: 1 });
      if (version !== generation.current) return;
      if (!result.questions?.length) throw new Error('empty');
      setPractice({ ...result, part });
    } catch {
      if (version === generation.current) setPracticeError('Chưa tải được câu luyện phù hợp. Bạn có thể thử lại.');
    } finally { if (version === generation.current) setBusy(false); }
  };
  useEffect(() => {
    if (!practice) return;
    const previous = document.body.style.overflow;
    const previousFocus = document.activeElement as HTMLElement | null;
    document.body.style.overflow = 'hidden';
    dialogRef.current?.focus();
    return () => { document.body.style.overflow = previous; previousFocus?.focus(); };
  }, [practice]);

  return <section className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 space-y-4 text-slate-900 dark:text-slate-100">
    <h2 className="font-bold">Độ chính xác theo Part</h2>
    <label className="flex items-center gap-3">Khoảng thời gian
      <select aria-label="Khoảng thời gian thống kê" value={days} onChange={e => setDays(Number(e.target.value) as 7 | 30 | 90)} className="rounded-lg border p-2 bg-white dark:bg-slate-800">
        {[7, 30, 90].map(value => <option key={value} value={value}>{value} ngày</option>)}
      </select>
    </label>
    {error ? <div role="alert">Không tải được phân tích. <button onClick={() => setRevision(v => v + 1)}>Thử lại phân tích</button></div>
      : !data ? <p role="status">Đang tải phân tích…</p> : <>
        <p className="text-sm">Tỷ lệ theo lượt và lần làm đầu mỗi câu trong {days} ngày. Cần {data.minimum_unique ?? 0} câu khác nhau để đề xuất điểm yếu; đây là ngưỡng tham khảo.</p>
        {(Array.isArray(data.parts) ? data.parts : []).map(part => <div key={part.part} className="border-b border-slate-200 dark:border-slate-700 pb-3 space-y-1">
          <div className="flex justify-between gap-2"><strong>Part {part.part}</strong><span>{part.accuracy === null ? 'Chưa luyện' : `${part.accuracy}% theo lượt`}</span></div>
          <p className="text-sm">{part.total_attempts} lượt · {part.unique_questions} câu khác nhau{part.first_accuracy !== null && ` · Lần đầu: ${part.first_accuracy}%`}</p>
          {part.evidence === 'limited' && <p className="text-sm">Chưa đủ dữ liệu để kết luận</p>}
        </div>)}
        {data.recommendation ? <div className="space-y-2">
          <p>Ưu tiên Part {data.recommendation.part}: đúng {data.recommendation.first_accuracy}% lần đầu trên {data.recommendation.unique_questions} câu trong {days} ngày.</p>
          <p className="text-sm">Bộ luyện từ ngân hàng theo Part; có thể gồm câu đã gặp. Giữ nguyên nhóm đoạn văn/hội thoại.</p>
          <button disabled={busy} onClick={() => openPractice(data.recommendation!.part)} className="px-4 py-3 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white disabled:opacity-50">{busy ? 'Đang tải bài…' : `Luyện Part ${data.recommendation.part} — khoảng 10 câu`}</button>
        </div> : <div><p>Chưa có Part đủ bằng chứng để ưu tiên cải thiện.</p><button onClick={() => onNavigate('/placement-test')} className="mt-2 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white px-4 py-3">Đánh giá trình độ</button></div>}
      </>}
    {practiceError && <p role="alert">{practiceError}</p>}
    {practice && createPortal(<div ref={dialogRef} tabIndex={-1} onKeyDown={event => {
      if (event.key !== 'Tab') return;
      const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex="0"]')).filter(el => el.getClientRects().length > 0);
      const first = controls[0], last = controls[controls.length - 1];
      if (!first) { event.preventDefault(); return; }
      if (event.shiftKey && (document.activeElement === first || document.activeElement === event.currentTarget)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }} className="fixed inset-0 z-[100] overflow-auto bg-white dark:bg-slate-950" role="dialog" aria-modal="true" aria-label="Bài luyện theo Part">
      <Suspense fallback={<p>Đang mở phòng luyện…</p>}><PracticeRoom title={`Luyện Part ${practice.part}`} partNumber={practice.part} questions={practice.questions} passages={practice.passages}
        onExit={() => setPractice(null)} onNavigate={onNavigate} /></Suspense>
    </div>, document.body)}
  </section>;
}
