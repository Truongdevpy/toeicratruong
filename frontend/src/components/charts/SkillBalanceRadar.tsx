import React, { useId, useMemo } from 'react';
import { Compass, ArrowRight } from 'lucide-react';

export interface SkillRadarValues {
  listening?: number | null;
  reading?: number | null;
  grammar?: number | null;
  vocabulary?: number | null;
  speed?: number | null;
}

export interface SkillBalanceRadarProps {
  values?: SkillRadarValues | null;
  onNavigate?: (path: string) => void;
  className?: string;
}

interface AxisConfig {
  key: keyof SkillRadarValues;
  label: string;
}

const AXES: AxisConfig[] = [
  { key: 'listening', label: 'Listening' },
  { key: 'reading', label: 'Reading' },
  { key: 'grammar', label: 'Grammar' },
  { key: 'vocabulary', label: 'Vocabulary' },
  { key: 'speed', label: 'Tốc độ' },
];

const GHOST_SAMPLE_VALUES = [68, 54, 72, 60, 58];

function polarPoint(cx: number, cy: number, radius: number, index: number, total: number): [number, number] {
  const angle = -Math.PI / 2 + (index * 2 * Math.PI) / total;
  return [cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)];
}

function buildPolygonPoints(cx: number, cy: number, maxRadius: number, ratios: number[]): string {
  return ratios
    .map((ratio, idx) => {
      const [x, y] = polarPoint(cx, cy, maxRadius * Math.max(0.06, Math.min(1, ratio)), idx, ratios.length);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

export const SkillBalanceRadar: React.FC<SkillBalanceRadarProps> = ({
  values,
  onNavigate,
  className = '',
}) => {
  const gradId = useId();
  const activeCount = useMemo(() => {
    if (!values) return 0;
    return AXES.filter((a) => typeof values[a.key] === 'number' && !Number.isNaN(values[a.key] as number)).length;
  }, [values]);

  const hasEnoughData = activeCount >= 2;

  const cx = 135;
  const cy = 120;
  const maxR = 78;
  const levels = [0.25, 0.5, 0.75, 1];

  const dataRatios = AXES.map((a) => {
    const val = values?.[a.key];
    return typeof val === 'number' && !Number.isNaN(val) ? Math.max(0, Math.min(100, val)) / 100 : 0;
  });

  const ghostRatios = GHOST_SAMPLE_VALUES.map((v) => v / 100);
  const dataPolygon = buildPolygonPoints(cx, cy, maxR, hasEnoughData ? dataRatios : ghostRatios);

  const weakestAxis = useMemo(() => {
    if (!hasEnoughData || !values) return null;
    const populated = AXES.filter((a) => typeof values[a.key] === 'number');
    if (populated.length === 0) return null;
    return populated.reduce((min, cur) => ((values[cur.key] ?? 100) < (values[min.key] ?? 100) ? cur : min));
  }, [hasEnoughData, values]);

  return (
    <div
      data-testid="skill-balance-radar-card"
      className={`bg-white dark:bg-[#131C31] p-6 rounded-xl border border-slate-200/80 dark:border-slate-800 surface-elevated flex flex-col gap-4 ${className}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider flex items-center gap-2">
            <Compass className="w-4 h-4 text-[#0F766E] dark:text-[#2DD4BF] shrink-0" />
            <span>Phân tích cân bằng kỹ năng</span>
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            5 trục: Listening, Reading, Grammar, Vocabulary & Tốc độ
          </p>
        </div>
        {weakestAxis && values && (
          <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 whitespace-nowrap">
            Cần bù: {weakestAxis.label}
          </span>
        )}
      </div>

      <div className="relative flex items-center justify-center">
        <svg
          viewBox="0 0 270 240"
          className={`w-full max-w-[280px] h-auto transition-opacity ${!hasEnoughData ? 'opacity-35' : 'opacity-100'}`}
          role="img"
          aria-label="Biểu đồ Radar cân bằng 5 kỹ năng TOEIC"
        >
          <defs>
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#1E3A8A" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#0F766E" stopOpacity="0.28" />
            </linearGradient>
          </defs>

          {/* Concentric pentagon grid */}
          {levels.map((lvl) => (
            <polygon
              key={lvl}
              points={buildPolygonPoints(cx, cy, maxR, [lvl, lvl, lvl, lvl, lvl])}
              fill="none"
              stroke="currentColor"
              className="text-slate-200 dark:text-slate-700/80"
              strokeWidth="1"
              strokeDasharray={lvl < 1 ? '3 3' : undefined}
            />
          ))}

          {/* Radial spokes */}
          {AXES.map((axis, idx) => {
            const [x2, y2] = polarPoint(cx, cy, maxR, idx, AXES.length);
            const [lx, ly] = polarPoint(cx, cy, maxR + 22, idx, AXES.length);
            return (
              <g key={axis.key}>
                <line
                  x1={cx}
                  y1={cy}
                  x2={x2}
                  y2={y2}
                  stroke="currentColor"
                  className="text-slate-200 dark:text-slate-700/80"
                  strokeWidth="1"
                />
                <text
                  x={lx}
                  y={ly}
                  textAnchor="middle"
                  dominantBaseline="central"
                  className="fill-slate-600 dark:fill-slate-300 text-[10.5px] font-bold"
                >
                  {axis.label}
                </text>
              </g>
            );
          })}

          {/* Skill Polygon */}
          <polygon
            data-testid={hasEnoughData ? 'radar-data-polygon' : 'radar-ghost-polygon'}
            points={dataPolygon}
            fill={`url(#${gradId})`}
            stroke={hasEnoughData ? '#0F766E' : '#64748B'}
            strokeWidth={hasEnoughData ? '2.2' : '1.5'}
            strokeDasharray={hasEnoughData ? undefined : '4 4'}
            strokeLinejoin="round"
          />

          {/* Data Vertex Dots */}
          {hasEnoughData &&
            dataRatios.map((ratio, idx) => {
              const [px, py] = polarPoint(cx, cy, maxR * Math.max(0.06, ratio), idx, AXES.length);
              return (
                <circle
                  key={AXES[idx].key}
                  cx={px}
                  cy={py}
                  r="3.5"
                  fill="#0F766E"
                  stroke="#FFFFFF"
                  strokeWidth="1.5"
                />
              );
            })}
        </svg>

        {!hasEnoughData && (
          <div
            data-testid="skill-radar-empty-overlay"
            className="absolute inset-0 flex flex-col items-center justify-center text-center p-4 bg-white/55 dark:bg-[#131C31]/65 backdrop-blur-[1px] rounded-xl space-y-2.5"
          >
            <p className="text-xs font-bold text-slate-800 dark:text-slate-100 max-w-[220px]">
              Chưa đủ dữ liệu để phân tích cân bằng 5 kỹ năng
            </p>
            <button
              type="button"
              onClick={() => onNavigate?.('/placement-test')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white text-xs font-bold btn-primary-elevated btn-tactile active:scale-[0.98] transition-all duration-100 cursor-pointer"
            >
              <span>Làm bài đánh giá năng lực</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Axis Value Chips when real data is available */}
      {hasEnoughData && values && (
        <div className="grid grid-cols-5 gap-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
          {AXES.map((axis) => {
            const val = values[axis.key];
            return (
              <div
                key={axis.key}
                className="text-center p-1.5 rounded-lg bg-[#FAF9F6] dark:bg-slate-800/70 border border-[#E7E5E4]/80 dark:border-slate-700/70"
              >
                <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 truncate">{axis.label}</div>
                <div className="text-xs font-extrabold text-[#1E3A8A] dark:text-indigo-300 tabular-nums mt-0.5">
                  {typeof val === 'number' ? `${val}%` : '—'}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
