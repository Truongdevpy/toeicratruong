import React, { useState, useEffect, useCallback } from 'react';
import { useSafeTimers } from '../hooks/useSafeTimers';
import {
  MessageSquareHeart,
  Star,
  Search,
  RefreshCw,
  Trash2,
  Crown,
  User,
  Lightbulb,
  Bug,
  BookOpen,
  Layout,
  MessageCircle,
  Save,
  Check,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Copy,
  X,
} from 'lucide-react';
import { api } from '../services/api';

const CATEGORY_MAP: Record<string, { label: string; icon: React.ComponentType<{ className?: string }>; color: string }> = {
  suggestion: { label: 'Góp ý tính năng', icon: Lightbulb, color: 'bg-amber-50 text-amber-700 border-amber-200' },
  bug: { label: 'Báo lỗi hệ thống', icon: Bug, color: 'bg-rose-50 text-rose-700 border-rose-200' },
  content: { label: 'Nội dung đề / câu hỏi', icon: BookOpen, color: 'bg-blue-50 text-blue-700 border-blue-200' },
  ui: { label: 'Giao diện & Trải nghiệm', icon: Layout, color: 'bg-purple-50 text-purple-700 border-purple-200' },
  other: { label: 'Ý kiến khác', icon: MessageCircle, color: 'bg-slate-50 text-slate-700 border-slate-200' },
};

const STATUS_MAP: Record<string, { label: string; badge: string }> = {
  pending: { label: 'Chờ xử lý', badge: 'bg-amber-100 text-amber-800 border-amber-200' },
  processing: { label: 'Đang xử lý', badge: 'bg-blue-100 text-blue-800 border-blue-200' },
  resolved: { label: 'Đã giải quyết', badge: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
};

const SENDER_ROLES = {
  admin: { label: 'Admin', badge: 'bg-indigo-50 text-indigo-700' },
  vip: { label: 'VIP Pro', badge: 'bg-amber-100 text-amber-800' },
  student: { label: 'Học viên', badge: 'bg-blue-50 text-blue-700' },
  guest: { label: 'Khách', badge: 'bg-slate-100 text-slate-600' },
};

export const AdminFeedbackPanel: React.FC<{ onPendingCountChange?: (count: number) => void }> = ({ onPendingCountChange }) => {
  const { setSafeTimeout } = useSafeTimers();
  const [feedbacks, setFeedbacks] = useState<any[]>([]);
  const [stats, setStats] = useState({
    total: 0,
    pending: 0,
    processing: 0,
    resolved: 0,
    average_rating: 5.0,
  });
  const [loading, setLoading] = useState<boolean>(true);
  const [hasLoadedOnce, setHasLoadedOnce] = useState<boolean>(false);
  const [page, setPage] = useState<number>(1);
  const [pageSize] = useState<number>(10);
  const [total, setTotal] = useState<number>(0);

  const [search, setSearch] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [ratingFilter, setRatingFilter] = useState<number | null>(null);

  const [adminNotes, setAdminNotes] = useState<Record<number, string>>({});
  const [savingNoteId, setSavingNoteId] = useState<number | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [triageLoading, setTriageLoading] = useState(false);
  const [triageError, setTriageError] = useState<string | null>(null);
  const [triageResult, setTriageResult] = useState<{
    ai_used: boolean;
    provider?: string;
    model?: string;
    total_analyzed?: number;
    summary_vi: string;
    clusters: Array<{
      topic: string;
      priority: 'high' | 'medium' | 'low';
      count_estimate: number;
      feedback_ids: number[];
      action_vi: string;
      suggested_reply_vi: string;
    }>;
  } | null>(null);

  const handleRunAITriage = async () => {
    if (triageLoading) return;
    setTriageLoading(true);
    setTriageError(null);
    try {
      const res = await api.aiTriageAdminFeedbacks();
      setTriageResult(res);
    } catch (err: any) {
      setTriageError(err?.message || 'Không thể phân loại phản hồi bằng AI lúc này.');
    } finally {
      setTriageLoading(false);
    }
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setSafeTimeout(() => setToastMessage(null), 3000);
  };

  const loadFeedbacks = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getAdminFeedbacks({
        page,
        size: pageSize,
        status: statusFilter,
        category: categoryFilter,
        rating: ratingFilter || undefined,
        search: search.trim() || undefined,
      });

      setFeedbacks(res?.items || []);
      setTotal(res?.total || 0);
      if (res?.stats) {
        setStats(res.stats);
        onPendingCountChange?.(res.stats.pending);
      }

      // Pre-fill notes state
      const initialNotes: Record<number, string> = {};
      (res?.items || []).forEach((item: any) => {
        initialNotes[item.id] = item.admin_note || '';
      });
      setAdminNotes(initialNotes);
    } catch (err) {
      console.error('Failed to load feedbacks:', err);
    } finally {
      setLoading(false);
      setHasLoadedOnce(true);
    }
  }, [page, pageSize, statusFilter, categoryFilter, ratingFilter, search, onPendingCountChange]);

  useEffect(() => {
    loadFeedbacks();
  }, [loadFeedbacks]);

  const handleUpdateStatus = async (id: number, newStatus: string) => {
    try {
      await api.updateAdminFeedback(id, { status: newStatus });
      setFeedbacks((prev) =>
        prev.map((item) => (item.id === id ? { ...item, status: newStatus } : item))
      );
      showToast('Đã cập nhật trạng thái phản hồi');
      // Refresh stats
      loadFeedbacks();
    } catch {
      alert('Không cập nhật được trạng thái. Vui lòng thử lại.');
    }
  };

  const handleSaveAdminNote = async (id: number) => {
    setSavingNoteId(id);
    try {
      const note = adminNotes[id] || '';
      await api.updateAdminFeedback(id, { admin_note: note });
      setFeedbacks((prev) =>
        prev.map((item) => (item.id === id ? { ...item, admin_note: note } : item))
      );
      showToast('Đã lưu ghi chú quản trị');
    } catch {
      alert('Không lưu được ghi chú. Vui lòng thử lại.');
    } finally {
      setSavingNoteId(null);
    }
  };

  const handleDeleteFeedback = async (id: number) => {
    if (!window.confirm(`Bạn có chắc chắn muốn xóa phản hồi #${id} không? Thao tác này không thể hoàn tác.`)) {
      return;
    }

    try {
      await api.deleteAdminFeedback(id);
      showToast(`Đã xóa phản hồi #${id}`);
      loadFeedbacks();
    } catch {
      alert('Không thể xóa phản hồi. Vui lòng thử lại.');
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-xl shadow-xl text-xs font-bold flex items-center gap-2 animate-in fade-in slide-in-from-bottom-2">
          <Check className="w-4 h-4 text-emerald-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Header and Refresh */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-xl border border-slate-100 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-extrabold text-slate-900 flex items-center gap-2">
              <MessageSquareHeart className="w-6 h-6 text-blue-600" />
              <span>Phản hồi & Góp ý học viên</span>
            </h1>
            <span className="px-2.5 py-0.5 rounded-md text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200">
              {loading && !hasLoadedOnce ? '...' : `${stats.total} ý kiến`}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Theo dõi ý kiến đóng góp, báo lỗi hệ thống và điểm hài lòng của người học để liên tục tối ưu trải nghiệm.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={handleRunAITriage}
            disabled={triageLoading}
            className="px-4 py-2 rounded-lg bg-[#1E3A8A] hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-bold transition-colors flex items-center gap-2 cursor-pointer"
          >
            <Sparkles className={`w-3.5 h-3.5 ${triageLoading ? 'animate-spin' : ''}`} />
            <span>{triageLoading ? 'AI đang gom nhóm...' : 'AI Phân loại & Gợi ý'}</span>
          </button>
          <button
            type="button"
            onClick={() => loadFeedbacks()}
            disabled={loading}
            className="px-4 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors flex items-center gap-2 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Làm mới</span>
          </button>
        </div>
      </div>

      {triageError && (
        <div role="alert" className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
          {triageError}
        </div>
      )}

      {triageResult && (
        <div className="bg-indigo-50/70 border border-indigo-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-bold ${
                  triageResult.ai_used === false
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-indigo-100 text-indigo-800'
                }`}>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    {triageResult.ai_used === false
                      ? 'Chế độ dự phòng (AI Pool chưa khả dụng)'
                      : 'AI Gom nhóm & Đề xuất xử lý'}
                  </span>
                </span>
                {triageResult.ai_used !== false && triageResult.provider && (
                  <span className="text-[11px] text-slate-500">
                    {triageResult.provider} • {triageResult.model}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-700 font-medium">{triageResult.summary_vi}</p>
            </div>
            <button
              type="button"
              onClick={() => setTriageResult(null)}
              className="p-1.5 rounded-lg hover:bg-indigo-100 text-slate-500 cursor-pointer"
              aria-label="Đóng AI triage"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {(triageResult.clusters || []).map((cl, idx) => (
              <div key={idx} className="bg-white rounded-lg border border-indigo-100 p-4 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-900">{cl.topic}</span>
                  <div className="flex items-center gap-1.5">
                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                      cl.priority === 'high'
                        ? 'bg-rose-100 text-rose-700'
                        : cl.priority === 'medium'
                        ? 'bg-amber-100 text-amber-700'
                        : 'bg-slate-100 text-slate-600'
                    }`}>
                      {cl.priority === 'high' ? 'Ưu tiên cao' : cl.priority === 'medium' ? 'Trung bình' : 'Thấp'}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold tabular-nums">
                      ~{cl.count_estimate} ý kiến
                    </span>
                  </div>
                </div>
                <p className="text-slate-600 leading-relaxed">
                  <span className="font-semibold text-slate-800">Hướng xử lý: </span>
                  {cl.action_vi}
                </p>
                {cl.suggested_reply_vi && (
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-700">Mẫu trả lời gợi ý:</span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(cl.suggested_reply_vi).catch(() => {});
                          showToast('Đã chép mẫu trả lời');
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-700 hover:underline cursor-pointer"
                      >
                        <Copy className="w-3 h-3" /> Chép
                      </button>
                    </div>
                    <p className="text-slate-600 italic">{cl.suggested_reply_vi}</p>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* KPI Stats Cards */}
      {loading && !hasLoadedOnce ? (
        <div data-testid="feedback-kpis-skeleton" className="grid grid-cols-2 lg:grid-cols-5 gap-3 animate-pulse">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className={`${i === 5 ? 'col-span-2 sm:col-span-1 flex items-center justify-between gap-2 sm:block' : 'space-y-2'} bg-white p-3 sm:p-4 rounded-xl border border-slate-100 shadow-xs`}>
              <div className="h-3 w-20 rounded bg-slate-200" />
              <div className="h-7 w-12 rounded bg-slate-200" />
              <div className={`h-3 w-24 max-w-full rounded bg-slate-100 ${i === 5 ? 'hidden sm:block' : ''}`} />
            </div>
          ))}
        </div>
      ) : (
        <div data-testid="feedback-kpis" className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="bg-white p-3 sm:p-4 rounded-xl border border-slate-100 shadow-xs">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">Tổng phản hồi</span>
            <div className="text-2xl font-black text-slate-900 mt-1 tabular-nums">{stats.total}</div>
            <span className="text-[11px] text-slate-500">Toàn thời gian</span>
          </div>

          <div className="bg-white p-3 sm:p-4 rounded-xl border border-slate-100 shadow-xs">
            <span className="text-[11px] font-bold text-amber-500 uppercase tracking-wider block">Chờ xử lý</span>
            <div className="text-2xl font-black text-amber-600 mt-1 tabular-nums">{stats.pending}</div>
            <span className="text-[11px] text-amber-700/80">Cần phản hồi</span>
          </div>

          <div className="bg-white p-3 sm:p-4 rounded-xl border border-slate-100 shadow-xs">
            <span className="text-[11px] font-bold text-blue-500 uppercase tracking-wider block">Đang xử lý</span>
            <div className="text-2xl font-black text-blue-600 mt-1 tabular-nums">{stats.processing}</div>
            <span className="text-[11px] text-blue-700/80">Đang triển khai</span>
          </div>

          <div className="bg-white p-3 sm:p-4 rounded-xl border border-slate-100 shadow-xs">
            <span className="text-[11px] font-bold text-emerald-500 uppercase tracking-wider block">Đã giải quyết</span>
            <div className="text-2xl font-black text-emerald-600 mt-1 tabular-nums">{stats.resolved}</div>
            <span className="text-[11px] text-emerald-700/80">Hoàn thành</span>
          </div>

          <div className="col-span-2 sm:col-span-1 flex items-center justify-between gap-2 sm:block bg-white p-3 sm:p-4 rounded-xl border border-slate-100 shadow-xs">
            <span className="text-[11px] font-bold text-amber-400 uppercase tracking-wider block">Điểm hài lòng</span>
            <div className="text-base sm:text-2xl font-black text-slate-900 sm:mt-1 flex items-center gap-1.5 tabular-nums">
              <span>{stats.average_rating}</span>
              <span className="sm:hidden text-[11px] font-medium text-slate-500">/ 5.0</span>
              <Star className="w-4 h-4 sm:w-5 sm:h-5 text-amber-400 fill-amber-400" />
            </div>
            <span className="hidden sm:inline text-[11px] text-slate-500">Thang điểm 5.0</span>
          </div>
        </div>
      )}

      {/* Filters and Search Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-100 shadow-xs space-y-3">
        <div className="flex flex-col md:flex-row gap-3">
          {/* Search Box */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Tìm theo nội dung, tiêu đề, tên hoặc email học viên..."
              className="w-full pl-9 pr-4 py-2 text-xs rounded-lg border border-slate-200 bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 transition-colors"
            />
          </div>

          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="all">Tất cả trạng thái</option>
            <option value="pending">Chờ xử lý</option>
            <option value="processing">Đang xử lý</option>
            <option value="resolved">Đã giải quyết</option>
          </select>

          {/* Category Filter */}
          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="all">Tất cả chủ đề</option>
            <option value="suggestion">Góp ý tính năng</option>
            <option value="bug">Báo lỗi hệ thống</option>
            <option value="content">Nội dung đề / câu hỏi</option>
            <option value="ui">Giao diện & Trải nghiệm</option>
            <option value="other">Ý kiến khác</option>
          </select>

          {/* Rating Filter */}
          <select
            value={ratingFilter || ''}
            onChange={(e) => {
              setRatingFilter(e.target.value ? Number(e.target.value) : null);
              setPage(1);
            }}
            className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">Tất cả số sao</option>
            <option value="5">5 sao (Tuyệt vời)</option>
            <option value="4">4 sao (Tốt)</option>
            <option value="3">3 sao (Bình thường)</option>
            <option value="2">2 sao (Chưa hài lòng)</option>
            <option value="1">1 sao (Rất tệ)</option>
          </select>
        </div>
      </div>

      {/* Feedbacks List */}
      <div className="space-y-3">
        {loading ? (
          <div data-testid="feedback-list-skeleton" className="space-y-3 animate-pulse">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="bg-white rounded-xl p-5 border border-slate-100 shadow-xs space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-full bg-slate-200" />
                    <div className="space-y-1.5">
                      <div className="h-3.5 w-32 rounded bg-slate-200" />
                      <div className="h-3 w-44 rounded bg-slate-100" />
                    </div>
                  </div>
                  <div className="h-6 w-24 rounded-md bg-slate-200" />
                </div>
                <div className="h-4 w-2/3 rounded bg-slate-200" />
                <div className="h-3 w-full rounded bg-slate-100" />
                <div className="h-3 w-4/5 rounded bg-slate-100" />
              </div>
            ))}
          </div>
        ) : feedbacks.length === 0 ? (
          <div className="bg-white rounded-xl p-12 text-center border border-slate-100 shadow-xs">
            <div className="w-12 h-12 rounded-md bg-slate-50 text-slate-400 mx-auto flex items-center justify-center mb-3">
              <MessageSquareHeart className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-bold text-slate-800">Không có phản hồi nào phù hợp</h3>
            <p className="text-xs text-slate-500 mt-1">
              Thử thay đổi từ khóa tìm kiếm hoặc bỏ các bộ lọc để xem danh sách phản hồi.
            </p>
          </div>
        ) : (
          feedbacks.map((item) => {
            const contactOnly = !item.user_role && item.user_id == null && item.contact_role;
            const senderRole = item.user_role ?? (contactOnly || (item.is_vip ? 'vip' : item.user_id != null ? 'student' : 'guest'));
            const sender = SENDER_ROLES[senderRole as keyof typeof SENDER_ROLES] ?? SENDER_ROLES.student;
            const cat = CATEGORY_MAP[item.category] || CATEGORY_MAP.other;
            const CatIcon = cat.icon;
            const statusConfig = STATUS_MAP[item.status] || STATUS_MAP.pending;

            return (
              <div
                key={item.id}
                className="bg-white rounded-xl p-5 border border-slate-100 shadow-xs space-y-4 hover:border-slate-200 transition-colors"
              >
                {/* Header row: User + Badges + Actions */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center font-bold text-sm shrink-0">
                      {item.user_name ? item.user_name.charAt(0).toUpperCase() : <User className="w-5 h-5" />}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-900">{item.user_name || 'Khách vãng lai'}</span>
                        <span className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-semibold ${sender.badge}`}>
                          {senderRole === 'vip' && <Crown className="w-3 h-3" />}
                          {sender.label}
                          {contactOnly && <span>· Email chưa xác minh</span>}
                        </span>
                      </div>
                      <div className="text-xs text-slate-400 flex flex-wrap items-center gap-x-2 mt-0.5">
                        <span className="break-all">{item.user_email || 'Chưa cung cấp email'}</span>
                        <span>•</span>
                        <span>
                          {item.created_at
                            ? new Date(item.created_at).toLocaleString('vi-VN', {
                                hour: '2-digit',
                                minute: '2-digit',
                                day: '2-digit',
                                month: '2-digit',
                                year: 'numeric',
                              })
                            : ''}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Badges & Status Dropdown */}
                  <div className="flex items-center gap-2 self-start sm:self-auto">
                    {/* Category badge */}
                    <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-semibold border ${cat.color}`}>
                      <CatIcon className="w-3.5 h-3.5" />
                      <span>{cat.label}</span>
                    </span>

                    {/* Status dropdown */}
                    <select
                      value={item.status}
                      onChange={(e) => handleUpdateStatus(item.id, e.target.value)}
                      className={`px-3 py-1 rounded-lg text-xs font-bold border focus:outline-none cursor-pointer ${statusConfig.badge}`}
                    >
                      <option value="pending">Chờ xử lý</option>
                      <option value="processing">Đang xử lý</option>
                      <option value="resolved">Đã giải quyết</option>
                    </select>

                    {/* Delete button */}
                    <button
                      type="button"
                      onClick={() => handleDeleteFeedback(item.id)}
                      className="p-1.5 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                      title="Xóa phản hồi này"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Rating & Content */}
                <div className="space-y-2">
                  {item.rating && (
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <Star
                          key={star}
                          className={`w-4 h-4 ${
                            star <= item.rating
                              ? 'text-amber-400 fill-amber-400'
                              : 'text-slate-200'
                          }`}
                        />
                      ))}
                      <span className="text-xs font-bold text-slate-700 ml-1.5">{item.rating}/5 sao</span>
                    </div>
                  )}

                  {item.title && (
                    <h4 className="text-sm font-bold text-slate-900">{item.title}</h4>
                  )}

                  <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap bg-slate-50/70 p-3.5 rounded-lg border border-slate-100">
                    {item.content}
                  </p>
                </div>

                {/* Internal Admin Note */}
                <div className="pt-2">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={adminNotes[item.id] || ''}
                      onChange={(e) =>
                        setAdminNotes({ ...adminNotes, [item.id]: e.target.value })
                      }
                      placeholder="Ghi chú nội bộ cho ban quản trị (VD: Đã fix trong bản v1.4, đã gửi email cảm ơn...)"
                      className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveAdminNote(item.id)}
                      disabled={savingNoteId === item.id}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{savingNoteId === item.id ? 'Đang lưu...' : 'Lưu'}</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between bg-white px-5 py-3 rounded-xl border border-slate-100 shadow-xs">
          <span className="text-xs text-slate-500">
            Trang <strong>{page}</strong> / <strong>{totalPages}</strong> ({total} phản hồi)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="p-1.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="p-1.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
