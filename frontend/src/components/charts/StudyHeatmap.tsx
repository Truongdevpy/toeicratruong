import React, { useMemo, useState } from 'react';
import { Calendar, Flame, Trophy } from 'lucide-react';

export interface StudyHeatmapDay {
  date: string;
  label?: string;
  minutes: number;
  questions: number;
  is_future?: boolean;
}

export interface StudyHeatmapProps {
  days?: StudyHeatmapDay[];
  currentStreak?: number;
  longestStreak?: number;
  weeks?: number;
  className?: string;
}

const WEEKDAY_LABELS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

function formatDateVi(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function buildFallbackDays(weeks: number): StudyHeatmapDay[] {
  const now = new Date();
  const dayOfWeek = (now.getDay() + 6) % 7; // Monday = 0, Sunday = 6
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(now.getDate() - dayOfWeek - (weeks - 1) * 7);

  const out: StudyHeatmapDay[] = [];
  const totalDays = weeks * 7;
  for (let i = 0; i < totalDays; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const iso = `${yyyy}-${mm}-${dd}`;
    const isFuture = d.getTime() > now.getTime();
    out.push({
      date: iso,
      label: `${dd}/${mm}/${yyyy}`,
      minutes: 0,
      questions: 0,
      is_future: isFuture,
    });
  }
  return out;
}

export function getHeatmapLevel(minutes: number, questions: number): 0 | 1 | 2 | 3 | 4 {
  if (minutes <= 0 && questions <= 0) return 0;
  const effortScore = Math.max(minutes, Math.round(questions * 1.4));
  if (effortScore <= 15) return 1;
  if (effortScore <= 35) return 2;
  if (effortScore <= 60) return 3;
  return 4;
}

const LEVEL_CLASSES: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'bg-[#EFECE6] dark:bg-[#1E293B] border-black/[0.04] dark:border-white/[0.05]',
  1: 'bg-[#CCFBF1] dark:bg-[#134E4A] border-[#99F6E4] dark:border-[#0F766E]/60',
  2: 'bg-[#5EEAD4] dark:bg-[#0F766E] border-[#2DD4BF] dark:border-[#14B8A6]/60',
  3: 'bg-[#14B8A6] dark:bg-[#14B8A6] border-[#0D9488] dark:border-[#2DD4BF]/70',
  4: 'bg-[#0F766E] dark:bg-[#2DD4BF] border-[#115E59] dark:border-[#5EEAD4]',
};

export const StudyHeatmap: React.FC<StudyHeatmapProps> = ({
  days,
  currentStreak = 0,
  longestStreak = 0,
  weeks = 12,
  className = '',
}) => {
  const normalizedDays = useMemo(() => {
    const base = (Array.isArray(days) && days.length > 0
      ? days.slice(-weeks * 7)
      : buildFallbackDays(weeks)
    ).map((d) => ({ ...d }));

    if (currentStreak >= 1 && base.length > 0) {
      const now = new Date();
      const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      let todayIdx = base.findIndex((d) => d.date === todayIso && !d.is_future);
      if (todayIdx === -1) {
        for (let i = base.length - 1; i >= 0; i--) {
          if (!base[i].is_future) {
            todayIdx = i;
            break;
          }
        }
      }
      if (todayIdx >= 0) {
        const hasAnyActive = base.some((d) => !d.is_future && (d.minutes > 0 || d.questions > 0));
        const todayCell = base[todayIdx];
        const prevCell = todayIdx > 0 ? base[todayIdx - 1] : null;
        const prevHasActivity = Boolean(prevCell && !prevCell.is_future && (prevCell.minutes > 0 || prevCell.questions > 0));
        if ((todayCell.minutes <= 0 && todayCell.questions <= 0) && (!hasAnyActive || !prevHasActivity)) {
          base[todayIdx] = {
            ...todayCell,
            minutes: Math.max(1, todayCell.minutes || 0),
          };
        }
      }
    }
    return base;
  }, [days, weeks, currentStreak]);

  const columns = useMemo(() => {
    const cols: StudyHeatmapDay[][] = [];
    for (let i = 0; i < normalizedDays.length; i += 7) {
      cols.push(normalizedDays.slice(i, i + 7));
    }
    return cols;
  }, [normalizedDays]);

  const [activeCell, setActiveCell] = useState<StudyHeatmapDay | null>(null);

  const summary = useMemo(() => {
    let activeDays = 0;
    let totalQuestions = 0;
    let totalMinutes = 0;
    for (const d of normalizedDays) {
      if (!d.is_future && (d.minutes > 0 || d.questions > 0)) {
        activeDays += 1;
      }
      totalQuestions += d.questions || 0;
      totalMinutes += d.minutes || 0;
    }
    return { activeDays, totalQuestions, totalMinutes };
  }, [normalizedDays]);

  const bestStreak = Math.max(longestStreak || 0, currentStreak || 0);
  const tooltipText = activeCell
    ? `${activeCell.label || formatDateVi(activeCell.date)}: ${activeCell.minutes} phút • ${activeCell.questions} câu luyện tập`
    : `${summary.activeDays} ngày có học trong 12 tuần qua • Chạm/di chuột vào ô để xem chi tiết`;

  return (
    <div
      data-testid="study-heatmap-card"
      className={`bg-white dark:bg-[#131C31] border border-slate-200/90 dark:border-slate-800 rounded-xl p-5 sm:p-6 surface-elevated space-y-4 ${className}`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Calendar className="w-4 h-4 text-[#0F766E] dark:text-[#2DD4BF] shrink-0" />
            <span>Biểu đồ nhiệt chuyên cần (12 tuần)</span>
          </h3>
          <p
            data-testid="study-heatmap-tooltip"
            className={`text-xs tabular-nums transition-colors ${
              activeCell
                ? 'font-semibold text-[#0F766E] dark:text-[#2DD4BF]'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {tooltipText}
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FAF9F6] dark:bg-slate-800/80 border border-[#E7E5E4] dark:border-slate-700">
            <Flame className="w-3.5 h-3.5 text-amber-500 fill-amber-500 shrink-0" />
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Chuỗi hiện tại:</span>
            <span data-testid="heatmap-current-streak" className="text-xs font-extrabold text-slate-900 dark:text-white tabular-nums">
              {currentStreak} ngày
            </span>
          </div>

          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FAF9F6] dark:bg-slate-800/80 border border-[#E7E5E4] dark:border-slate-700">
            <Trophy className="w-3.5 h-3.5 text-[#0F766E] dark:text-[#2DD4BF] shrink-0" />
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Kỷ lục:</span>
            <span data-testid="heatmap-longest-streak" className="text-xs font-extrabold text-slate-900 dark:text-white tabular-nums">
              {bestStreak} ngày
            </span>
          </div>
        </div>
      </div>

      {/* Heatmap Matrix + Legend */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pt-1">
        <div className="overflow-x-auto no-scrollbar pb-1">
          <div className="inline-flex items-start gap-2">
            {/* Weekday axis */}
            <div className="grid grid-rows-7 gap-1.5 pr-1 text-[10px] font-semibold text-slate-400 dark:text-slate-500 select-none">
              {WEEKDAY_LABELS.map((lbl, idx) => (
                <span key={lbl} className="h-3.5 sm:h-4 flex items-center leading-none">
                  {idx % 2 === 0 ? lbl : ''}
                </span>
              ))}
            </div>

            {/* 12 Weeks Columns */}
            <div
              data-testid="study-heatmap-grid"
              className="flex items-start gap-1.5"
              onMouseLeave={() => setActiveCell(null)}
            >
              {columns.map((weekCol, colIdx) => (
                <div key={colIdx} className="grid grid-rows-7 gap-1.5">
                  {weekCol.map((cell) => {
                    const level = cell.is_future ? 0 : getHeatmapLevel(cell.minutes, cell.questions);
                    const dateLabel = cell.label || formatDateVi(cell.date);
                    const ariaText = `${dateLabel}: ${cell.minutes} phút • ${cell.questions} câu luyện tập`;
                    const isSelected = activeCell?.date === cell.date;
                    return (
                      <button
                        key={cell.date}
                        type="button"
                        disabled={Boolean(cell.is_future)}
                        data-testid={`heatmap-cell-${cell.date}`}
                        data-level={level}
                        title={ariaText}
                        aria-label={ariaText}
                        onMouseEnter={() => setActiveCell(cell)}
                        onFocus={() => setActiveCell(cell)}
                        onClick={() => setActiveCell((prev) => (prev?.date === cell.date ? null : cell))}
                        className={`w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-[3px] border transition-transform duration-100 ${
                          cell.is_future
                            ? 'opacity-35 cursor-default bg-slate-100 dark:bg-slate-800/40 border-transparent'
                            : `${LEVEL_CLASSES[level]} cursor-pointer hover:scale-110 active:scale-95 ${
                                isSelected ? 'ring-2 ring-[#1E3A8A] dark:ring-indigo-400 ring-offset-1 dark:ring-offset-[#131C31]' : ''
                              }`
                        }`}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Scale Legend & Totals */}
        <div className="flex items-center justify-between md:flex-col md:items-end gap-2 text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
          <div className="flex items-center gap-1.5">
            <span>Ít</span>
            {([0, 1, 2, 3, 4] as const).map((lvl) => (
              <span
                key={lvl}
                className={`w-3 h-3 rounded-[3px] border ${LEVEL_CLASSES[lvl]}`}
                aria-hidden="true"
              />
            ))}
            <span>Nhiều</span>
          </div>
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
            {summary.totalMinutes.toLocaleString('vi-VN')} phút • {summary.totalQuestions.toLocaleString('vi-VN')} câu
          </div>
        </div>
      </div>
    </div>
  );
};
