import { useEffect, useId, useRef } from 'react';
import { WifiOff } from 'lucide-react';

interface RecoveryProps {
  answered: number;
  total: number;
  remainingSeconds?: number;
  onResume: () => void;
  onRestart: () => void;
}

export function StudyDraftRecovery({ answered, total, remainingSeconds, onResume, onRestart }: RecoveryProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const description = useId();
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) {
      if (typeof element.showModal === 'function') element.showModal();
      else element.setAttribute('open', '');
    }
  }, []);
  const seconds = typeof remainingSeconds === 'number' && Number.isFinite(remainingSeconds)
    ? Math.max(0, Math.floor(remainingSeconds)) : 0;
  const time = `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;
  return (
    <dialog ref={dialog} aria-labelledby={title} aria-describedby={description} onCancel={event => event.preventDefault()}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-xl border border-stone-200 bg-[#FAF9F6] p-5 text-slate-900 shadow-xl backdrop:bg-slate-950/60 dark:border-slate-700 dark:bg-[#131C31] dark:text-slate-100 sm:p-6">
      <h2 id={title} className="text-lg font-bold">Phát hiện bài làm dang dở</h2>
      <p id={description} className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
        Đã làm {answered}/{total} câu{remainingSeconds === undefined ? '.' : `, còn ${time}.`}
      </p>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onRestart} className="min-h-11 rounded-lg border border-stone-300 px-3 text-sm font-semibold dark:border-slate-600">Làm lại từ đầu</button>
        <button type="button" autoFocus onClick={onResume} className="min-h-11 rounded-lg bg-[#1E3A8A] px-4 text-sm font-semibold text-white hover:bg-[#172554]">Tiếp tục làm bài</button>
      </div>
    </dialog>
  );
}

export function StudyOfflineNotice({ saved = true }: { saved?: boolean }) {
  return (
    <div role="status" className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-950 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100 sm:px-5">
      <WifiOff aria-hidden="true" className="size-4 shrink-0" />
      {saved ? 'Mất kết nối mạng — đáp án đang được lưu tạm trên máy' : 'Mất kết nối mạng — trình duyệt không lưu được bản nháp trên máy'}
    </div>
  );
}
