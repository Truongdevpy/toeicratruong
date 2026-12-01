import { MAX_PLAYBACK_SPEED, MIN_PLAYBACK_SPEED, PLAYBACK_SPEED_STEP, normalizePlaybackSpeed } from '../utils/playbackSpeed';

interface Props {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  className?: string;
  dark?: boolean;
}

export function PlaybackSpeedControl({ value, onChange, min = MIN_PLAYBACK_SPEED, className = '', dark = false }: Props) {
  const speed = normalizePlaybackSpeed(value, min);
  const change = (next: number) => onChange(normalizePlaybackSpeed(next, min));
  const buttonClass = dark
    ? 'h-8 w-8 shrink-0 rounded-lg border border-slate-700 bg-slate-900 text-slate-200 font-bold hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors'
    : 'h-8 w-8 shrink-0 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 font-bold hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors';
  const containerClass = dark
    ? 'flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/80 text-slate-100 p-2 w-full min-w-0 sm:w-64'
    : 'flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 dark:text-slate-100 p-2 w-full min-w-0 sm:w-64';
  return (
    <div className={`${containerClass} ${className}`}
      onKeyDown={(event) => event.stopPropagation()}>
      <button type="button" aria-label="Giảm tốc độ phát" disabled={speed <= min}
        className={buttonClass} onClick={() => change(speed - PLAYBACK_SPEED_STEP)}>-</button>
      <div className="min-w-0 flex-1">
        <div className={`flex items-center justify-between text-[10px] ${dark ? 'text-slate-300' : 'text-slate-500 dark:text-slate-300'}`}>
          <span>Tốc độ</span>
          <output className={`font-mono font-bold tabular-nums ${dark ? 'text-indigo-300' : 'text-[#1E3A8A] dark:text-indigo-300'}`}>{speed.toFixed(2)}x</output>
        </div>
        <input type="range" aria-label="Tốc độ phát" aria-valuetext={`${speed.toFixed(2)}x`}
          min={min} max={MAX_PLAYBACK_SPEED} step={PLAYBACK_SPEED_STEP} value={speed}
          onChange={(event) => change(Number(event.target.value))}
          className={`block w-full h-4 cursor-pointer ${dark ? 'accent-indigo-400' : 'accent-[#1E3A8A] dark:accent-indigo-400'}`} />
        <div className={`flex justify-between text-[9px] font-mono ${dark ? 'text-slate-400' : 'text-slate-500 dark:text-slate-400'}`}>
          <span>{min}x</span><span>1x (ETS)</span><span>3x</span>
        </div>
      </div>
      <button type="button" aria-label="Tăng tốc độ phát" disabled={speed >= MAX_PLAYBACK_SPEED}
        className={buttonClass} onClick={() => change(speed + PLAYBACK_SPEED_STEP)}>+</button>
    </div>
  );
}
