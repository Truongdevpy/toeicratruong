import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  BarChart3,
  Clock,
  DollarSign,
  FileCheck2,
  Layers,
  TrendingUp,
  Users,
} from 'lucide-react';
import { api } from '../services/api';
import { withRequestTimeout } from '../utils/requestTimeout';
import { getSwrCache, setSwrCache } from '../utils/swrCache';
import { Pagination } from './common/Pagination';
import { AdminOperationsPanel } from './AdminOperationsPanel';
import { AdminCatalogPanel } from './AdminCatalogPanel';
import { AdminChatPanel } from './AdminChatPanel';
import { AdminSettingsPanel } from './AdminSettingsPanel';

export type ControlModule = 'dashboard' | 'community' | 'messages' | 'notifications' | 'settings' | 'audit' | 'media' | 'leaderboard';
export const controlLabels: Record<ControlModule, string> = {
  dashboard: 'Trung tâm điều hành',
  community: 'Quản lý cộng đồng',
  messages: 'Tin nhắn',
  notifications: 'Thông báo trên website',
  settings: 'Cấu hình hệ thống',
  audit: 'Nhật ký hệ thống',
  media: 'Thư viện Media',
  leaderboard: 'Bảng xếp hạng',
};

const fieldLabels: Record<string, string> = {
  id: 'ID',
  user_id: 'User ID',
  title: 'Tiêu đề',
  category: 'Danh mục',
  comments_count: 'Bình luận',
  created_at: 'Ngày tạo',
  sender_id: 'Người gửi ID',
  recipient_id: 'Người nhận ID',
  is_read: 'Đã đọc',
  type: 'Loại',
  key: 'Tên cấu hình',
  description: 'Mô tả',
  updated_at: 'Cập nhật',
};

const unavailable: Partial<Record<ControlModule, string>> = {
  audit: 'Chưa kết nối kho audit bất biến. Hiện chỉ có security logger; cần migration được duyệt trước khi lưu và tra cứu lịch sử.',
};

interface OverviewMetricsProp {
  total_questions?: number;
  total_vocab_words?: number;
  total_grammar_topics?: number;
  pending_ai_reviews?: number;
}

function formatAdminDateTime(value: unknown): string {
  if (value == null || value === '') return '—';
  const d = new Date(String(value));
  if (Number.isNaN(d.getTime())) return String(value);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

export function AdminControlPanel({
  module,
  onSwitchTab,
  overviewMetrics,
}: {
  module: ControlModule;
  onSwitchTab?: (tab: string) => void;
  overviewMetrics?: OverviewMetricsProp | null;
}) {
  if (module === 'settings') return <AdminSettingsPanel onSwitchTab={onSwitchTab} />;
  if (module === 'messages') return <AdminChatPanel />;
  if (module === 'notifications' || module === 'audit') return <AdminOperationsPanel key={module} module={module} />;
  if (module === 'media' || module === 'leaderboard') return <AdminCatalogPanel key={module} module={module} />;
  return <AdminReadOnlyPanel key={module} module={module} overviewMetrics={overviewMetrics} onSwitchTab={onSwitchTab} />;
}

function AdminReadOnlyPanel({
  module,
  overviewMetrics,
  onSwitchTab,
}: {
  module: ControlModule;
  overviewMetrics?: OverviewMetricsProp | null;
  onSwitchTab?: (tab: string) => void;
}) {
  const [page, setPage] = useState(1);
  const [size, setSize] = useState<number | 'all'>(12);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('newest');
  const [reload, setReload] = useState(0);
  const cacheKey = `admin:control:${module}:${page}:${size}:${search}:${sort}`;
  const [result, setResult] = useState<any>(() => getSwrCache<any>(cacheKey));
  const [error, setError] = useState('');
  const [loading, setLoading] = useState<boolean>(() => !unavailable[module] && !getSwrCache<any>(cacheKey));
  const [deletingPost, setDeletingPost] = useState<number | null>(null);
  const [chartRange, setChartRange] = useState<'7d' | '30d'>('7d');

  const removePost = async (id: number) => {
    if (!window.confirm(`Xóa bài viết #${id} khỏi cộng đồng? Bài sẽ không còn hiển thị cho người dùng; dữ liệu và bình luận được giữ lại.`)) return;
    setDeletingPost(id);
    try {
      await api.deleteAdminPost(id);
      if (result?.items?.length === 1 && page > 1) setPage((value) => value - 1);
      setReload((value) => value + 1);
    } catch {
      setError('Không xóa được bài viết. Vui lòng thử lại.');
    } finally {
      setDeletingPost(null);
    }
  };

  const requestId = useRef(0);
  useEffect(() => {
    setPage(1);
    setSearch('');
    const cached = getSwrCache<any>(`admin:control:${module}:1:${size}::${sort}`);
    setResult(cached ?? null);
    setLoading(!unavailable[module] && !cached);
  }, [module]);

  useEffect(() => {
    let active = true;
    const id = ++requestId.current;
    if (unavailable[module]) return;
    const cached = getSwrCache<any>(cacheKey);
    if (cached) {
      setResult(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError('');
    withRequestTimeout(api.getAdminControl(module, { page, limit: Number(size), search, sort }))
      .then((data) => {
        if (active && requestId.current === id) {
          setResult(data);
          setSwrCache(cacheKey, data);
        }
      })
      .catch(() => {
        if (active && requestId.current === id && !cached) {
          setError('Không tải được dữ liệu. Kiểm tra quyền hoặc thử lại.');
        }
      })
      .finally(() => {
        if (active && requestId.current === id) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [module, page, size, search, sort, reload, cacheKey]);

  const metrics = result?.metrics || {};
  const pendingAiCount = Number(overviewMetrics?.pending_ai_reviews ?? metrics.pending_ai ?? 0);
  const totalQuestionsCount = Number(overviewMetrics?.total_questions ?? result?.learning_breakdown?.questions ?? 0);
  const totalVocabCount = Number(overviewMetrics?.total_vocab_words ?? result?.learning_breakdown?.vocab_words ?? 0);
  const totalGrammarCount = Number(overviewMetrics?.total_grammar_topics ?? result?.learning_breakdown?.grammar_topics ?? 0);

  const seriesPoints: Array<{ date: string; label: string; revenue: number; orders: number }> = useMemo(() => {
    const raw = chartRange === '30d' ? result?.time_series?.days_30 : result?.time_series?.days_7;
    if (Array.isArray(raw) && raw.length > 0) return raw;
    return [];
  }, [result, chartRange]);

  const maxRevenue = useMemo(
    () => Math.max(1, ...seriesPoints.map((d) => Number(d.revenue || 0))),
    [seriesPoints]
  );
  const maxOrders = Math.max(1, ...seriesPoints.map((d) => Number(d.orders || 0)));
  const rangeRevenueTotal = useMemo(
    () => seriesPoints.reduce((acc, d) => acc + Number(d.revenue || 0), 0),
    [seriesPoints]
  );
  const rangeOrdersTotal = useMemo(
    () => seriesPoints.reduce((acc, d) => acc + Number(d.orders || 0), 0),
    [seriesPoints]
  );

  const breakdownRows = useMemo(() => {
    const rows = [
      { label: 'Câu hỏi đã lưu', value: totalQuestionsCount, color: 'bg-[#1E3A8A] dark:bg-indigo-500' },
      { label: 'Từ vựng đã lưu', value: totalVocabCount, color: 'bg-emerald-600 dark:bg-emerald-500' },
      { label: 'Chủ đề ngữ pháp', value: totalGrammarCount, color: 'bg-amber-500' },
      { label: 'Lượt trả lời câu hỏi', value: Number(metrics.question_attempts || 0), color: 'bg-sky-600 dark:bg-sky-500' },
    ];
    const maxVal = Math.max(1, ...rows.map((r) => r.value));
    return rows.map((r) => ({ ...r, pct: Math.max(4, Math.round((r.value / maxVal) * 100)) }));
  }, [totalQuestionsCount, totalVocabCount, totalGrammarCount, metrics.question_attempts]);

  const revenueDeltaPct = Number(result?.growth?.revenue_7d_pct ?? 0);
  const newUsersPct = Number(result?.growth?.new_users_30d_pct ?? 0);

  return (
    <section
      className="min-w-0 space-y-5 rounded-xl border border-[#E7E5E4] dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-6 transition-colors"
      aria-label={controlLabels[module]}
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          {module !== 'dashboard' ? (
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">{controlLabels[module]}</h2>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Tổng quan vận hành, doanh thu VIP và tiến độ kiểm duyệt học liệu thời gian thực.
            </p>
          )}
        </div>
        {module === 'dashboard' && (
          <div className="inline-flex items-center gap-2 self-start sm:self-auto px-3 py-1.5 rounded-md bg-[#FAF9F6] dark:bg-slate-800 border border-[#E7E5E4] dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span>Hệ thống đang hoạt động</span>
          </div>
        )}
      </div>

      {unavailable[module] ? (
        <div role="status" className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/30 p-4 text-sm text-amber-900 dark:text-amber-200">
          {unavailable[module]}
        </div>
      ) : (
        <>
          {module !== 'dashboard' && (
            <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2.5 sm:gap-3">
              <input
                type="search"
                aria-label="Tìm kiếm"
                placeholder="Tìm theo từ khóa hoặc ID"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="min-h-11 w-full sm:flex-1 sm:min-w-[220px] rounded-lg border border-[#E7E5E4] dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A]"
              />
              <div className="grid grid-cols-2 sm:flex sm:items-center gap-2">
                <select
                  aria-label="Sắp xếp"
                  value={sort}
                  onChange={(e) => {
                    setSort(e.target.value);
                    setPage(1);
                  }}
                  className="min-h-11 rounded-lg border border-[#E7E5E4] dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A]"
                >
                  <option value="newest">Mới nhất</option>
                  <option value="oldest">Cũ nhất</option>
                </select>
                <button
                  type="button"
                  onClick={() => setReload((value) => value + 1)}
                  className="min-h-11 rounded-lg border border-[#E7E5E4] dark:border-slate-700 bg-white dark:bg-slate-800 px-4 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-[#FAF9F6] dark:hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] cursor-pointer"
                >
                  Làm mới
                </button>
              </div>
            </div>
          )}

          <div aria-live="polite">
            {loading && (
              <p role="status" className={result ? 'text-xs text-slate-500 dark:text-slate-400' : 'sr-only'}>
                Đang tải…
              </p>
            )}
            {error && (
              <p role="alert" className="text-sm font-medium text-rose-700 dark:text-rose-400">
                {error}
              </p>
            )}
          </div>

          {loading && !result && !error && (
            <div data-testid="admin-control-skeleton" className="space-y-4 animate-pulse">
              {module === 'dashboard' ? (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                    {[1, 2, 3, 4].map((item) => (
                      <div key={item} className="rounded-lg border border-[#E7E5E4] dark:border-slate-800 bg-[#FAF9F6] dark:bg-slate-800/50 p-4 space-y-3">
                        <div className="h-4 w-28 rounded bg-stone-200 dark:bg-slate-700" />
                        <div className="h-7 w-24 rounded bg-stone-200 dark:bg-slate-700" />
                        <div className="h-3 w-20 rounded bg-stone-200 dark:bg-slate-700" />
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="h-56 rounded-lg border border-[#E7E5E4] dark:border-slate-800 bg-[#FAF9F6] dark:bg-slate-800/50" />
                    <div className="h-56 rounded-lg border border-[#E7E5E4] dark:border-slate-800 bg-[#FAF9F6] dark:bg-slate-800/50" />
                  </div>
                </>
              ) : (
                <div className="h-48 rounded-xl border border-[#E7E5E4] dark:border-slate-800 bg-[#FAF9F6] dark:bg-slate-800/50" />
              )}
            </div>
          )}

          {!error && result && (
            module === 'dashboard' ? (
              <div className="space-y-5">
                {/* Tier 1: 4 Hero KPI Cards */}
                <div data-testid="admin-dashboard-hero-kpis" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                  <div className="min-w-0 rounded-lg border border-[#E7E5E4] dark:border-slate-800 bg-[#FAF9F6] dark:bg-slate-800/50 p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                        <DollarSign className="w-4 h-4" />
                      </span>
                      <span className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md text-[11px] font-bold tabular-nums ${
                        revenueDeltaPct >= 0
                          ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                          : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                      }`}>
                        <TrendingUp className="w-3 h-3" />
                        {revenueDeltaPct >= 0 ? `+${revenueDeltaPct}%` : `${revenueDeltaPct}%`}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">Tổng doanh thu</p>
                    <p className="text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                      {Number(metrics.completed_revenue || 0).toLocaleString('vi-VN')} đ
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Đơn hàng đã hoàn tất</p>
                  </div>

                  <div className="min-w-0 rounded-lg border border-[#E7E5E4] dark:border-slate-800 bg-[#FAF9F6] dark:bg-slate-800/50 p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-[#EEF2FF] dark:bg-indigo-950/60 text-[#1E3A8A] dark:text-indigo-300">
                        <Users className="w-4 h-4" />
                      </span>
                      <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md text-[11px] font-bold tabular-nums bg-[#EEF2FF] dark:bg-indigo-950/50 text-[#1E3A8A] dark:text-indigo-300 border border-[#C7D2FE] dark:border-indigo-800">
                        +{newUsersPct}% / 30d
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">Học viên hoạt động / VIP</p>
                    <p className="text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                      {Number(metrics.active_accounts || 0).toLocaleString('vi-VN')}{' '}
                      <span className="text-sm font-bold text-amber-600 dark:text-amber-400">
                        · {Number(metrics.vip_accounts || 0).toLocaleString('vi-VN')} VIP
                      </span>
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      +{Number(metrics.new_users_30d || 0).toLocaleString('vi-VN')} học viên mới 30 ngày
                    </p>
                  </div>

                  <div className="min-w-0 rounded-lg border border-[#E7E5E4] dark:border-slate-800 bg-[#FAF9F6] dark:bg-slate-800/50 p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300">
                        <FileCheck2 className="w-4 h-4" />
                      </span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold tabular-nums bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
                        <BarChart3 className="w-3 h-3" />
                        Thực hành
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">Lượt làm bài</p>
                    <p className="text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                      {Number(metrics.test_attempts || 0).toLocaleString('vi-VN')}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {Number(metrics.question_attempts || 0).toLocaleString('vi-VN')} lượt trả lời câu hỏi
                    </p>
                  </div>

                  <button
                    type="button"
                    data-testid="dashboard-pending-ai-card"
                    onClick={() => onSwitchTab?.('queue')}
                    className="min-w-0 text-left rounded-lg border border-[#C7D2FE] dark:border-indigo-800 bg-[#EEF2FF]/70 dark:bg-indigo-950/40 hover:bg-[#EEF2FF] dark:hover:bg-indigo-950/60 p-4 space-y-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-[#1E3A8A] text-white">
                        <Clock className="w-4 h-4" />
                      </span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-white/90 dark:bg-slate-900 text-[#1E3A8A] dark:text-indigo-300 border border-[#C7D2FE] dark:border-indigo-700">
                        <span>Mở hàng đợi</span>
                        <ArrowUpRight className="w-3 h-3" />
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-[#1E3A8A] dark:text-indigo-200">Câu hỏi AI chờ duyệt</p>
                    <p className="text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                      {pendingAiCount.toLocaleString('vi-VN')}
                    </p>
                    <p className="text-[11px] text-[#1E3A8A]/80 dark:text-indigo-300">Nhấn để kiểm duyệt ngay →</p>
                  </button>
                </div>

                {/* Tier 2: 2 Lightweight SVG Charts */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="rounded-xl border border-[#E7E5E4] dark:border-slate-800 bg-[#FAF9F6] dark:bg-slate-800/40 p-4 sm:p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">Doanh thu & Đơn VIP</h3>
                        {seriesPoints.length > 0 && (
                          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            {rangeRevenueTotal.toLocaleString('vi-VN')} đ · {rangeOrdersTotal} đơn thành công
                          </p>
                        )}
                      </div>
                      <div className="inline-flex rounded-xl border border-[#E7E5E4] dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5">
                        {(['7d', '30d'] as const).map((r) => (
                          <button
                            key={r}
                            type="button"
                            aria-pressed={chartRange === r}
                            onClick={() => setChartRange(r)}
                            className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                              chartRange === r
                                ? 'bg-[#1E3A8A] text-white'
                                : 'text-slate-600 dark:text-slate-300 hover:text-[#1E3A8A]'
                            }`}
                          >
                            {r === '7d' ? '7 ngày' : '30 ngày'}
                          </button>
                        ))}
                      </div>
                    </div>

                    {seriesPoints.length > 0 && rangeOrdersTotal > 0 ? (
                      <div className="space-y-2">
                        <svg viewBox="0 0 320 120" className="w-full h-36 overflow-visible" role="img" aria-label="Biểu đồ xu hướng doanh thu">
                          {seriesPoints.map((pt, idx) => {
                            const step = 304 / seriesPoints.length;
                            const barWidth = step * 0.32;
                            const x = 8 + idx * step + step * 0.14;
                            const rev = Number(pt.revenue || 0);
                            const orders = Number(pt.orders || 0);
                            const revenueHeight = rev > 0 ? Math.max(4, (rev / maxRevenue) * 92) : 0;
                            const orderHeight = orders > 0 ? Math.max(4, (orders / maxOrders) * 92) : 0;
                            return (
                              <g key={pt.date}>
                                <title>{`${pt.label}: ${rev.toLocaleString('vi-VN')} đ (${orders} đơn)`}</title>
                                <rect x={x} y={104 - revenueHeight} width={barWidth} height={revenueHeight} rx={2} className="fill-[#1E3A8A] dark:fill-indigo-400" />
                                <rect x={x + barWidth + step * 0.08} y={104 - orderHeight} width={barWidth} height={orderHeight} rx={2} className="fill-emerald-600 dark:fill-emerald-400" />
                              </g>
                            );
                          })}
                          <line x1="6" y1="106" x2="314" y2="106" className="stroke-stone-300 dark:stroke-slate-700" strokeWidth="1" />
                        </svg>
                        {seriesPoints.length <= 7 ? (
                          <div className="flex items-center justify-between text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 tabular-nums gap-1">
                            {seriesPoints.map((pt) => (
                              <span key={pt.date} className="flex-1 text-center whitespace-nowrap">
                                {pt.label}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            <span>{seriesPoints[0]?.label}</span>
                            <span>{seriesPoints[Math.floor(seriesPoints.length / 2)]?.label}</span>
                            <span>{seriesPoints[seriesPoints.length - 1]?.label}</span>
                          </div>
                        )}
                        <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                          <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-sm bg-[#1E3A8A] dark:bg-indigo-400" />Doanh thu</span>
                          <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-sm bg-emerald-600 dark:bg-emerald-400" />Đơn thành công</span>
                        </div>
                      </div>
                    ) : (
                      <div role="status" className="h-36 flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[#E7E5E4] dark:border-slate-700 px-3 text-center text-xs text-slate-500 dark:text-slate-400">
                        {seriesPoints.length > 0
                          ? 'Chưa có giao dịch hoàn tất trong khoảng thời gian này.'
                          : loading ? 'Đang tải số liệu doanh thu…' : 'Không tải được số liệu doanh thu.'}
                        {!loading && seriesPoints.length === 0 && (
                          <button type="button" onClick={() => setReload((value) => value + 1)} className="min-h-9 px-2 font-semibold text-[#1E3A8A] underline dark:text-indigo-300">
                            Thử tải biểu đồ
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl border border-[#E7E5E4] dark:border-slate-800 bg-[#FAF9F6] dark:bg-slate-800/40 p-4 sm:p-5 space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">Kho học liệu & Lượt luyện tập</h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">Phân bổ tài nguyên học tập đang lưu</p>
                      </div>
                      <Layers className="w-4 h-4 text-[#1E3A8A] dark:text-indigo-400" />
                    </div>
                    <div className="space-y-3">
                      {breakdownRows.map((row) => (
                        <div key={row.label} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-slate-700 dark:text-slate-300">{row.label}</span>
                            <span className="font-bold text-slate-900 dark:text-white tabular-nums">
                              {row.value.toLocaleString('vi-VN')}
                            </span>
                          </div>
                          <div className="h-2 w-full rounded-full bg-stone-200 dark:bg-slate-700 overflow-hidden">
                            <div className={`h-full rounded-full ${row.color}`} style={{ width: `${row.pct}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Compact Secondary Metrics Strip (non-duplicated metrics only) */}
                <div data-testid="admin-secondary-metrics-strip" className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                  {[
                    { label: 'Tổng tài khoản', value: Number(metrics.total_users || 0) },
                    { label: 'Nhóm học', value: Number(metrics.groups || 0) },
                    { label: 'Bài cộng đồng', value: Number(metrics.posts || 0) },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="rounded-xl border border-[#E7E5E4] dark:border-slate-800 bg-white dark:bg-slate-900/70 px-3.5 py-2.5 flex items-center justify-between gap-2"
                    >
                      <span className="text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">{item.label}</span>
                      <span className="text-sm font-extrabold text-slate-900 dark:text-white tabular-nums shrink-0">
                        {item.value.toLocaleString('vi-VN')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <>
                {module === 'community' ? (
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    Quản lý bài viết cộng đồng. Xóa bài sẽ gỡ bài khỏi website, giữ lại dữ liệu và bình luận.
                  </p>
                ) : (
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    Chỉ xem dữ liệu hiện có.
                  </p>
                )}
                {result.items?.length ? (
                  <>
                    <div data-testid="admin-community-mobile-list" className="block md:hidden space-y-3">
                      {result.items.map((item: any) => (
                        <article key={item.id} className="rounded-xl border border-[#E7E5E4] dark:border-slate-800 bg-[#FAF9F6] dark:bg-slate-800/50 p-4 space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <span className="inline-block px-2 py-0.5 rounded bg-[#EEF2FF] dark:bg-indigo-950/60 text-[#1E3A8A] dark:text-indigo-200 text-[10px] font-bold">
                                #{item.id} · {item.category || 'Chung'}
                              </span>
                              <h3 className="text-sm font-bold text-slate-900 dark:text-white mt-1 break-words">{item.title}</h3>
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
                            <span>User #{item.user_id}</span>
                            <span>{item.comments_count ?? 0} bình luận</span>
                            <span>{formatAdminDateTime(item.created_at)}</span>
                          </div>
                          {module === 'community' && (
                            <div className="pt-2 border-t border-[#E7E5E4] dark:border-slate-700 flex justify-end">
                              <button
                                type="button"
                                disabled={deletingPost !== null}
                                onClick={() => void removePost(item.id)}
                                className="min-h-10 whitespace-nowrap rounded-lg border border-rose-200 dark:border-rose-800 px-3 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-50 cursor-pointer"
                              >
                                {deletingPost === item.id ? 'Đang xóa…' : 'Xóa bài'}
                              </button>
                            </div>
                          )}
                        </article>
                      ))}
                    </div>

                    <div className="hidden md:block w-full overflow-x-auto">
                      <table className="w-full min-w-[720px] text-left text-sm">
                        <thead>
                          <tr className="bg-[#FAF9F6] dark:bg-slate-800/70 text-slate-700 dark:text-slate-200">
                            {Object.keys(result.items[0]).map((key) => (
                              <th key={key} className="whitespace-nowrap border-b border-[#E7E5E4] dark:border-slate-800 p-3 font-bold">
                                {fieldLabels[key] || key}
                              </th>
                            ))}
                            {module === 'community' && (
                              <th className="whitespace-nowrap border-b border-[#E7E5E4] dark:border-slate-800 p-3 pr-4 text-right font-bold">
                                Thao tác
                              </th>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E7E5E4] dark:divide-slate-800">
                          {result.items.map((item: any) => (
                            <tr key={item.id} className="hover:bg-[#FAF9F6]/70 dark:hover:bg-slate-800/40">
                              {Object.entries(item).map(([key, value]) => (
                                <td key={key} className={`max-w-xs break-words p-3 text-slate-700 dark:text-slate-200 ${key === 'created_at' || key === 'updated_at' || key === 'category' ? 'whitespace-nowrap tabular-nums' : ''}`}>
                                  {(key === 'created_at' || key === 'updated_at')
                                    ? formatAdminDateTime(value)
                                    : typeof value === 'boolean'
                                    ? (value ? 'Có' : 'Không')
                                    : String(value ?? '—')}
                                </td>
                              ))}
                              {module === 'community' && (
                                <td className="p-3 pr-4 text-right whitespace-nowrap">
                                  <button
                                    type="button"
                                    disabled={deletingPost !== null}
                                    onClick={() => void removePost(item.id)}
                                    className="min-h-10 whitespace-nowrap rounded-lg border border-rose-200 dark:border-rose-800 px-3 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-50 cursor-pointer"
                                  >
                                    {deletingPost === item.id ? 'Đang xóa…' : 'Xóa bài'}
                                  </button>
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                ) : (
                  <p role="status" className="text-sm text-slate-500 dark:text-slate-400">
                    Chưa có dữ liệu phù hợp.
                  </p>
                )}
                <Pagination
                  currentPage={page}
                  pageSize={size}
                  totalItems={result.total}
                  totalPages={Math.max(1, Math.ceil(result.total / Number(size)))}
                  onPageChange={setPage}
                  onPageSizeChange={(value) => {
                    setSize(value);
                    setPage(1);
                  }}
                  pageSizeOptions={[6, 12, 30, 60]}
                />
              </>
            )
          )}
        </>
      )}
    </section>
  );
}
