import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  ClipboardList,
  Search,
  RefreshCw,
  Trash2,
  Crown,
  User,
  Target,
  Clock,
  Compass,
  Users,
  Check,
  Download,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  BookOpen,
} from 'lucide-react';
import { api } from '../services/api';
import { useSafeTimers } from '../hooks/useSafeTimers';

interface SurveyItem {
  id: number;
  user_id: number;
  user_name: string;
  user_email: string;
  user_role?: string;
  is_vip?: boolean;
  avatar_url?: string | null;
  source: string;
  purpose: string;
  target_score: number;
  current_level: string;
  exam_timeline: string;
  daily_minutes: number;
  weakest_skills: string[];
  is_completed: boolean;
  education_status?: string;
  education_status_label?: string;
  school_name?: string;
  updated_at?: string | null;
  updated_at_vn?: string;
  is_updated?: boolean;
  current_score?: number;
  created_at?: string | null;
  created_at_vn?: string;
}

interface SurveyStats {
  total_surveys: number;
  unique_users: number;
  total_students: number;
  skipped_or_no_survey: number;
  avg_target_score: number;
  avg_daily_minutes: number;
  top_source: string | null;
  by_source: Array<{ label: string; count: number }>;
  by_purpose: Array<{ label: string; count: number }>;
  by_target_score: Array<{ label: string; score: number; count: number }>;
  by_exam_timeline: Array<{ label: string; count: number }>;
}

const DEFAULT_STATS: SurveyStats = {
  total_surveys: 0,
  unique_users: 0,
  total_students: 0,
  skipped_or_no_survey: 0,
  avg_target_score: 0,
  avg_daily_minutes: 0,
  top_source: null,
  by_source: [],
  by_purpose: [],
  by_target_score: [],
  by_exam_timeline: [],
};

export const AdminOnboardingSurveysPanel: React.FC = () => {
  const { setSafeTimeout } = useSafeTimers();
  const [items, setItems] = useState<SurveyItem[]>([]);
  const [stats, setStats] = useState<SurveyStats>(DEFAULT_STATS);
  const [availableSources, setAvailableSources] = useState<string[]>([]);
  const [availablePurposes, setAvailablePurposes] = useState<string[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');

  const [page, setPage] = useState<number>(1);
  const [pageSize] = useState<number>(12);
  const [total, setTotal] = useState<number>(0);

  const [search, setSearch] = useState<string>('');
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  const [purposeFilter, setPurposeFilter] = useState<string>('all');
  const [targetScoreFilter, setTargetScoreFilter] = useState<number>(0);
  const [latestOnly, setLatestOnly] = useState<boolean>(true);
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'target_desc' | 'target_asc'>('newest');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const requestIdRef = useRef<number>(0);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setSafeTimeout(() => setToastMessage(null), 3000);
  };

  const loadSurveys = useCallback(async () => {
    const reqId = ++requestIdRef.current;
    setLoading(true);
    setError('');
    try {
      const res = await api.getAdminOnboardingSurveys({
        page,
        size: pageSize,
        search: search.trim() || undefined,
        source: sourceFilter,
        purpose: purposeFilter,
        target_score: targetScoreFilter > 0 ? targetScoreFilter : undefined,
        latest_only: latestOnly,
        sort: sortBy,
      });
      if (reqId !== requestIdRef.current) return;

      setItems(res?.items || []);
      setTotal(res?.total || 0);
      if (res?.stats) {
        setStats(res.stats);
      }
      if (res?.filters) {
        setAvailableSources(res.filters.sources || []);
        setAvailablePurposes(res.filters.purposes || []);
      }
    } catch (err: any) {
      if (reqId !== requestIdRef.current) return;
      setError(err?.message || 'Không tải được dữ liệu khảo sát đầu vào.');
    } finally {
      if (reqId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, [page, pageSize, search, sourceFilter, purposeFilter, targetScoreFilter, latestOnly, sortBy]);

  useEffect(() => {
    loadSurveys();
  }, [loadSurveys]);

  const handleDelete = async (id: number) => {
    if (!window.confirm(`Bạn có chắc muốn xóa bản ghi khảo sát #${id} không?`)) {
      return;
    }
    try {
      await api.deleteAdminOnboardingSurvey(id);
      showToast(`Đã xóa bản ghi khảo sát #${id}`);
      loadSurveys();
    } catch {
      alert('Không thể xóa bản ghi khảo sát. Vui lòng thử lại.');
    }
  };

  const handleResetFilters = () => {
    setSearch('');
    setSourceFilter('all');
    setPurposeFilter('all');
    setTargetScoreFilter(0);
    setLatestOnly(true);
    setSortBy('newest');
    setPage(1);
  };

  const handleExportCsv = async () => {
    try {
      const res = await api.getAdminOnboardingSurveys({
        page: 1,
        size: 100,
        search: search.trim() || undefined,
        source: sourceFilter,
        purpose: purposeFilter,
        target_score: targetScoreFilter > 0 ? targetScoreFilter : undefined,
        latest_only: latestOnly,
        sort: sortBy,
      });
      const rows: SurveyItem[] = res?.items || items;
      const escapeCsv = (val: any) => {
        const s = String(val ?? '').replace(/"/g, '""');
        return `"${s}"`;
      };
      const header = [
        'ID',
        'User ID',
        'Học viên',
        'Email',
        'Nguồn biết đến',
        'Mục đích học',
        'Mục tiêu điểm',
        'Trình độ hiện tại',
        'Thời gian thi dự kiến',
        'Phút học/ngày',
        'Kỹ năng cần cải thiện',
        'Trường học',
        'Ngày gửi',
      ];
      const csvLines = [
        header.map(escapeCsv).join(','),
        ...rows.map((r) =>
          [
            r.id,
            r.user_id,
            r.user_name,
            r.user_email,
            r.source,
            r.purpose,
            r.target_score,
            r.current_level,
            r.exam_timeline,
            r.daily_minutes,
            (r.weakest_skills || []).join('; '),
            r.school_name || '',
            r.created_at_vn || r.created_at || '',
          ]
            .map(escapeCsv)
            .join(',')
        ),
      ];
      const blob = new Blob(['\uFEFF' + csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `khao-sat-dau-vao-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast(`Đã xuất ${rows.length} bản ghi khảo sát ra CSV`);
    } catch {
      alert('Không thể xuất file CSV.');
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const hasActiveFilters =
    Boolean(search.trim()) ||
    sourceFilter !== 'all' ||
    purposeFilter !== 'all' ||
    targetScoreFilter > 0 ||
    !latestOnly ||
    sortBy !== 'newest';

  const breakdownDenominator = Math.max(
    1,
    stats.by_source.reduce((acc, cur) => acc + cur.count, 0)
  );
  const purposeDenominator = Math.max(
    1,
    stats.by_purpose.reduce((acc, cur) => acc + cur.count, 0)
  );

  return (
    <div className="space-y-6">
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-xl shadow-xl text-xs font-bold flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <ClipboardList className="w-6 h-6 text-blue-600" />
              <span>Khảo sát đầu vào học viên</span>
            </h1>
            <span className="px-2.5 py-0.5 rounded-md text-xs font-bold bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
              {stats.total_surveys} lượt khảo sát
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Tổng hợp dữ liệu học viên điền sau khi đăng ký: kênh biết đến nền tảng, mục đích học, mục tiêu điểm và thời lượng học mỗi ngày.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={loading || items.length === 0}
            className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Xuất CSV</span>
          </button>
          <button
            type="button"
            onClick={() => loadSurveys()}
            disabled={loading}
            className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold transition-colors flex items-center gap-2 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Làm mới</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
            <ClipboardList className="w-3.5 h-3.5 text-blue-500" />
            Tổng khảo sát
          </span>
          <div className="text-2xl font-black text-slate-900 dark:text-white mt-1">
            {stats.total_surveys.toLocaleString('vi-VN')}
          </div>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">Tất cả lượt gửi</span>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs">
          <span className="text-[11px] font-bold text-emerald-500 uppercase tracking-wider flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5" />
            Học viên đã gửi
          </span>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
            {stats.unique_users.toLocaleString('vi-VN')}
          </div>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Trên {stats.total_students} học viên · Bỏ qua: {stats.skipped_or_no_survey}
          </span>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs">
          <span className="text-[11px] font-bold text-indigo-500 uppercase tracking-wider flex items-center gap-1.5">
            <Target className="w-3.5 h-3.5" />
            Mục tiêu TB
          </span>
          <div className="text-2xl font-black text-indigo-600 dark:text-indigo-400 mt-1">
            {stats.avg_target_score || '—'}
          </div>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">Điểm TOEIC kỳ vọng</span>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs">
          <span className="text-[11px] font-bold text-amber-500 uppercase tracking-wider flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" />
            Thời lượng TB
          </span>
          <div className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-1">
            {stats.avg_daily_minutes ? `${stats.avg_daily_minutes}p` : '—'}
          </div>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">Phút học mỗi ngày</span>
        </div>

        <div className="col-span-2 lg:col-span-1 bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs">
          <span className="text-[11px] font-bold text-rose-500 uppercase tracking-wider flex items-center gap-1.5">
            <Compass className="w-3.5 h-3.5" />
            Kênh dẫn đầu
          </span>
          <div className="text-lg font-black text-slate-900 dark:text-white mt-1 truncate" title={stats.top_source || ''}>
            {stats.top_source || 'Chưa có'}
          </div>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">Nguồn phổ biến nhất</span>
        </div>
      </div>

      {/* Analytics Breakdown */}
      {(stats.by_source.length > 0 || stats.by_purpose.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Source Breakdown */}
          <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Compass className="w-4 h-4 text-blue-600" />
                <span>Học viên biết đến qua đâu?</span>
              </h2>
              <span className="text-[11px] text-slate-400">Nhấn để lọc</span>
            </div>
            <div className="space-y-2.5">
              {stats.by_source.map((item) => {
                const pct = Math.round((item.count / breakdownDenominator) * 100);
                const isActive = sourceFilter === item.label;
                return (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => {
                      setSourceFilter(isActive ? 'all' : item.label);
                      setPage(1);
                    }}
                    className={`w-full text-left p-2 rounded-xl border transition-all cursor-pointer ${
                      isActive
                        ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-900/20'
                        : 'border-transparent hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-bold text-slate-700 dark:text-slate-200">{item.label}</span>
                      <span className="font-bold text-slate-600 dark:text-slate-300">
                        {item.count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#1E3A8A] rounded-full transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Purpose & Target Score Breakdown */}
          <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-emerald-600" />
                  <span>Mục đích học TOEIC</span>
                </h2>
                <span className="text-[11px] text-slate-400">Nhấn để lọc</span>
              </div>
              <div className="space-y-2">
                {stats.by_purpose.map((item) => {
                  const pct = Math.round((item.count / purposeDenominator) * 100);
                  const isActive = purposeFilter === item.label;
                  return (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => {
                        setPurposeFilter(isActive ? 'all' : item.label);
                        setPage(1);
                      }}
                      className={`w-full text-left p-2 rounded-xl border transition-all cursor-pointer ${
                        isActive
                          ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-900/20'
                          : 'border-transparent hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="font-bold text-slate-700 dark:text-slate-200">{item.label}</span>
                        <span className="font-bold text-slate-600 dark:text-slate-300">
                          {item.count} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#0F766E] rounded-full transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {stats.by_target_score.length > 0 && (
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                <span className="text-xs font-extrabold text-slate-700 dark:text-slate-200 block mb-2">
                  Phân bổ mục tiêu điểm
                </span>
                <div className="flex flex-wrap gap-2">
                  {stats.by_target_score.map((ts) => {
                    const active = targetScoreFilter === ts.score;
                    return (
                      <button
                        key={ts.score}
                        type="button"
                        onClick={() => {
                          setTargetScoreFilter(active ? 0 : ts.score);
                          setPage(1);
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                          active
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                        }`}
                      >
                        {ts.label}: {ts.count}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      {/* Search & Filter Toolbar */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Tìm tên, email, nguồn, mục đích, trường..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <select
            value={sourceFilter}
            onChange={(e) => {
              setSourceFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Lọc theo nguồn"
            className="px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
          >
            <option value="all">Tất cả nguồn</option>
            {availableSources.map((src) => (
              <option key={src} value={src}>
                {src}
              </option>
            ))}
          </select>

          <select
            value={purposeFilter}
            onChange={(e) => {
              setPurposeFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Lọc theo mục đích"
            className="px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
          >
            <option value="all">Tất cả mục đích</option>
            {availablePurposes.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => {
              setSortBy(e.target.value as any);
              setPage(1);
            }}
            aria-label="Sắp xếp khảo sát"
            className="px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
          >
            <option value="newest">Mới nhất</option>
            <option value="oldest">Cũ nhất</option>
            <option value="target_desc">Mục tiêu cao → thấp</option>
            <option value="target_asc">Mục tiêu thấp → cao</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={latestOnly}
              onChange={(e) => {
                setLatestOnly(e.target.checked);
                setPage(1);
              }}
              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span>Chỉ hiển thị khảo sát mới nhất của mỗi học viên</span>
          </label>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              Đặt lại bộ lọc
            </button>
          )}
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div className="p-4 rounded-lg bg-rose-50 dark:bg-rose-900/20 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold">
          {error}
        </div>
      )}

      {/* Content List / Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        {loading ? (
          <div data-testid="admin-surveys-skeleton" className="p-4 space-y-3 animate-pulse">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="h-12 rounded-lg bg-stone-100 dark:bg-slate-800/70" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <Sparkles className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
            <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
              Chưa có dữ liệu khảo sát phù hợp
            </p>
            <p className="text-xs text-slate-400">
              Khi học viên hoàn tất khảo sát sau khi đăng ký, kết quả sẽ tự động đồng bộ về đây.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Card List */}
            <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {items.map((item) => (
                <div key={item.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-sm font-bold text-slate-900 dark:text-white truncate">
                          {item.user_name}
                        </span>
                        {item.is_vip && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-extrabold bg-amber-100 text-amber-800">
                            <Crown className="w-2.5 h-2.5" /> VIP
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {item.user_email} · #{item.user_id}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDelete(item.id)}
                      aria-label={`Xóa khảo sát #${item.id}`}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/20 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    <span className="px-2 py-0.5 rounded-lg bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 font-bold">
                      Nguồn: {item.source}
                    </span>
                    <span className="px-2 py-0.5 rounded-lg bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 font-bold">
                      Mục tiêu: {item.target_score}+
                    </span>
                    <span className="px-2 py-0.5 rounded-lg bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 font-bold">
                      {item.daily_minutes} phút/ngày
                    </span>
                  </div>

                  <div className="text-xs text-slate-700 dark:text-slate-300 space-y-1">
                    <div>
                      <span className="font-semibold text-slate-500">Mục đích:</span> {item.purpose}
                    </div>
                    <div>
                      <span className="font-semibold text-slate-500">Trình độ / Lộ trình:</span> {item.current_level} · {item.exam_timeline}
                    </div>
                    {item.weakest_skills.length > 0 && (
                      <div>
                        <span className="font-semibold text-slate-500">Kỹ năng yếu:</span> {item.weakest_skills.join(', ')}
                      </div>
                    )}
                    {(item.education_status_label || item.school_name) && (
                      <div>
                        <span className="font-semibold text-slate-500">Trường / Trạng thái:</span>{' '}
                        {[item.education_status_label, item.school_name].filter(Boolean).join(' · ')}
                      </div>
                    )}
                    <div className="text-[11px] text-slate-400">
                      Gửi lúc: {item.created_at_vn || item.created_at || '—'}
                      {item.is_updated && item.updated_at_vn && (
                        <span className="ml-2 text-emerald-600 dark:text-emerald-400 font-semibold">
                          · Cập nhật: {item.updated_at_vn}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[960px] text-left text-xs text-slate-600 dark:text-slate-300">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-3.5 px-4">Học viên</th>
                    <th className="py-3.5 px-4">Nguồn biết đến</th>
                    <th className="py-3.5 px-4">Mục đích học</th>
                    <th className="py-3.5 px-4">Mục tiêu</th>
                    <th className="py-3.5 px-4">Trình độ & Thời gian</th>
                    <th className="py-3.5 px-4">Kỹ năng cần cải thiện</th>
                    <th className="py-3.5 px-4">Ngày gửi</th>
                    <th className="py-3.5 px-4 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {items.map((item) => (
                    <tr
                      key={item.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-md bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-300 flex items-center justify-center shrink-0">
                            <User className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-slate-900 dark:text-white truncate max-w-[160px]">
                                {item.user_name}
                              </span>
                              {item.is_vip && (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-extrabold bg-amber-100 text-amber-800">
                                  <Crown className="w-2.5 h-2.5" /> VIP
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400 truncate max-w-[200px]">
                              {item.user_email || `#${item.user_id}`}
                            </div>
                            {(item.education_status_label || item.school_name) && (
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[220px]">
                                {[item.education_status_label, item.school_name].filter(Boolean).join(' · ')}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <span className="inline-flex px-2.5 py-1 rounded-lg text-[11px] font-bold bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 border border-blue-100 dark:border-blue-800">
                          {item.source}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 max-w-[200px]">
                        <span className="font-semibold text-slate-800 dark:text-slate-100">
                          {item.purpose}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="inline-flex px-2.5 py-1 rounded-lg text-[11px] font-extrabold bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 border border-indigo-100 dark:border-indigo-800">
                          {item.target_score}+
                        </span>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">
                          {item.current_level}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {item.exam_timeline} · {item.daily_minutes} phút/ngày
                        </div>
                      </td>

                      <td className="py-3.5 px-4 max-w-[180px]">
                        {item.weakest_skills.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {item.weakest_skills.map((sk, idx) => (
                              <span
                                key={`${item.id}-${idx}`}
                                className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                              >
                                {sk}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap text-[11px] text-slate-500 dark:text-slate-400">
                        <div>{item.created_at_vn || item.created_at || '—'}</div>
                        {item.is_updated && item.updated_at_vn && (
                          <div className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">
                            Cập nhật: {item.updated_at_vn}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleDelete(item.id)}
                          aria-label={`Xóa khảo sát #${item.id}`}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/20 transition-colors cursor-pointer"
                          title="Xóa bản ghi khảo sát"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* Pagination */}
        {total > 0 && (
          <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
            <span>
              Hiển thị {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} trên {total} bản ghi
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                aria-label="Trang trước"
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-2.5 font-bold text-slate-700 dark:text-slate-200">
                Trang {page} / {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                aria-label="Trang sau"
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
