import { Award, Heart, Sparkles } from 'lucide-react';

interface RoadmapProgressStatsProps {
  xp: number;
  hearts: number;
  unlimitedHearts: boolean;
  completedUnits: number;
  totalUnits: number;
}

export function RoadmapProgressStats({
  xp, hearts, unlimitedHearts, completedUnits, totalUnits,
}: RoadmapProgressStatsProps) {
  const badge = 'flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3.5 py-1 sm:py-1.5 bg-white rounded-md border border-slate-200/90 shadow-2xs text-xs font-bold';

  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Tiến độ lộ trình">
      <div className={`${badge} text-amber-600`}>
        <Sparkles aria-hidden="true" className="w-4 h-4 fill-amber-500 text-amber-500" />
        <span>{xp} XP</span>
      </div>
      <div className={`${badge} text-rose-500`}>
        <Heart aria-hidden="true" className="w-4 h-4 fill-rose-500 text-rose-500 animate-pulse" />
        <span aria-label={unlimitedHearts ? 'Tim vô hạn' : `${hearts} tim`}>{unlimitedHearts ? '∞' : hearts}</span>
      </div>
      <div className={`${badge} text-emerald-600`}>
        <Award aria-hidden="true" className="w-4 h-4 text-emerald-600" />
        <span>{completedUnits}/{totalUnits} Unit</span>
      </div>
    </div>
  );
}
