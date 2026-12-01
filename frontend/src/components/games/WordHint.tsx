import { useState } from 'react';

export type HintLevel = 0 | 25 | 50 | 75;

export function revealWordHint(answer: string, level: HintLevel): string {
  if (level === 0) return '';
  return answer.replace(/[\p{L}\p{N}]+/gu, word => {
    const letters = Array.from(word);
    const count = Math.max(1, Math.ceil(letters.length * level / 100));
    return letters.slice(0, count).join('') + '_'.repeat(letters.length - count);
  });
}

export function WordHint({ answer }: { answer: string }) {
  const [level, setLevel] = useState<HintLevel>(() => {
    try {
      const saved = localStorage.getItem('toeic_game_hint_level');
      if (saved === '0') return 0;
      return saved === '50' ? 50 : saved === '75' ? 75 : 25;
    } catch { return 25; }
  });
  const handleLevelChange = (value: string) => {
    const next = Number(value) as HintLevel;
    setLevel(next);
    try { localStorage.setItem('toeic_game_hint_level', String(next)); } catch { /* Optional preference. */ }
  };
  return <div className="flex flex-wrap items-center justify-center gap-3 text-sm text-amber-800 dark:text-amber-300">
    <label className="flex items-center gap-2">Mức gợi ý
      <select aria-label="Mức gợi ý" value={level} onChange={event => handleLevelChange(event.target.value)} className="rounded-lg border border-amber-400 bg-white dark:bg-slate-900 px-2 py-2">
        <option value={0}>0% (Tắt gợi ý)</option>
        {[25, 50, 75].map(value => <option key={value} value={value}>{value}%</option>)}
      </select>
    </label>
    {level > 0 && <span data-testid="word-hint" className="font-mono tracking-widest break-words">{revealWordHint(answer, level)}</span>}
  </div>;
}
