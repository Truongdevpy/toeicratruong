import React, { useState, useEffect, useRef } from 'react';
import { FieldError } from './common/FieldError';
import { useSafeTimers } from '../hooks/useSafeTimers';
import {
  Tag, Plus, Search, CheckCircle2, AlertCircle, Edit, 
  X} from 'lucide-react';
import { api } from '../services/api';
import { getSwrCache, setSwrCache } from '../utils/swrCache';

export const AdminCouponsPanel: React.FC = () => {
  const { setSafeTimeout } = useSafeTimers();
  const cachedCoupons = getSwrCache<{ coupons: any[]; stats: any }>('admin:coupons');
  const [coupons, setCoupons] = useState<any[]>(() => cachedCoupons?.coupons || []);
  const [stats, setStats] = useState<any>(() => cachedCoupons?.stats || {
    total_active: 0,
    total_used: 0,
    unlinked_uses: 0,
    total_revenue: '0đ',
    total_discount: '0đ'
  });
  const [hasLoaded, setHasLoaded] = useState<boolean>(() => Boolean(cachedCoupons));
  const [loading, setLoading] = useState<boolean>(() => !cachedCoupons);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Modal create/edit state
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [editingCoupon, setEditingCoupon] = useState<any | null>(null);
  const [formData, setFormData] = useState<{
    code: string;
    description: string;
    discount_type: 'percent' | 'fixed';
    discount_value: number;
    applicable_plans: string;
    total_usage_limit: number;
    per_user_limit: number;
    end_date: string;
    is_active: boolean;
  }>({
    code: '',
    description: '',
    discount_type: 'percent',
    discount_value: 20,
    applicable_plans: 'all',
    total_usage_limit: 200,
    per_user_limit: 1,
    end_date: '2026-12-31',
    is_active: true
  });
  const [saving, setSaving] = useState<boolean>(false);
  const [formError, setFormError] = useState<string>('');
  const savingCoupon = useRef(false);
  const [validated, setValidated] = useState(false);
  const codeError = formData.code.trim().length < 3 ? 'Mã cần ít nhất 3 ký tự.' : null;
  const valueError = formData.discount_type === 'percent'
    ? (formData.discount_value >= 1 && formData.discount_value <= 100 ? null : 'Nhập mức giảm từ 1% đến 100%.')
    : (formData.discount_value > 0 && formData.discount_value <= 1_000_000_000 ? null : 'Nhập mức giảm từ trên 0 đến 1 tỷ đồng.');
  const limitError = !Number.isInteger(formData.total_usage_limit) || formData.total_usage_limit < 1 ? 'Nhập số nguyên từ 1 trở lên.' : null;
  const userLimitError = !Number.isInteger(formData.per_user_limit) || formData.per_user_limit < 1
    ? 'Nhập số nguyên từ 1 trở lên.' : null;
  const applicablePlans = formData.applicable_plans.split(',').map((plan) => plan.trim().toLowerCase()).filter(Boolean);
  const plansError = applicablePlans.some((plan) => !/^(all|vip_1m|vip_monthly|m|vip_6m|vip_quarterly|q|vip_12m|vip_yearly?|y|vip_lifetime)$/.test(plan))
    ? 'Nhập all hoặc mã gói hợp lệ: vip_1m, vip_6m, vip_12m, vip_lifetime.' : null;

  const loadCoupons = async () => {
    const cached = getSwrCache<{ coupons: any[]; stats: any }>('admin:coupons');
    if (!cached && !hasLoaded) setLoading(true);
    try {
      const res = await api.getAdminCoupons();
      if (res) {
        const list = res.coupons || res.items || [];
        const nextStats = res.stats ? {
          total_active: res.stats.total_active ?? res.stats.active_coupons ?? 0,
          total_used: res.stats.total_used ?? res.stats.total_usages ?? 0,
          verified_uses: res.stats.verified_uses,
          unlinked_uses: res.stats.unlinked_uses ?? 0,
          total_revenue: res.stats.revenue_display ?? res.stats.total_revenue ?? '0đ',
          total_discount: res.stats.discount_display ?? res.stats.total_discount ?? '0đ'
        } : stats;
        setCoupons(list);
        if (res.stats) setStats(nextStats);
        setSwrCache('admin:coupons', { coupons: list, stats: nextStats });
        setHasLoaded(true);
      }
    } catch (err: any) {
      console.error('Failed to load coupons:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCoupons();
  }, []);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setSafeTimeout(() => setToastMessage(null), 3000);
  };

  const handleOpenCreate = () => {
    setEditingCoupon(null);
    setFormData({
      code: '',
      description: '',
      discount_type: 'percent',
      discount_value: 20,
      applicable_plans: 'all',
      total_usage_limit: 200,
      per_user_limit: 1,
      end_date: '2026-12-31',
      is_active: true
    });
    setFormError('');
    setIsModalOpen(true);
  };

  const handleOpenEdit = (c: any) => {
    const planIds = c.applicable_plan_ids ?? c.applicable_plans;
    setEditingCoupon(c);
    setFormData({
      code: c.code,
      description: c.description || '',
      discount_type: c.discount_type || 'percent',
      discount_value: c.discount_value || 0,
      applicable_plans: Array.isArray(planIds) ? planIds.join(', ') : (planIds || 'all'),
      total_usage_limit: c.total_usage_limit || 100,
      per_user_limit: c.per_user_limit || 1,
      end_date: c.end_date_input ?? (/^\d{4}-\d{2}-\d{2}/.test(c.end_date) ? c.end_date.slice(0, 10) : ''),
      is_active: c.is_active ?? true
    });
    setFormError('');
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingCoupon.current) return;
    setValidated(true);
    if (codeError || valueError || limitError || userLimitError || plansError) return;

    savingCoupon.current = true;
    setSaving(true);
    setFormError('');
    try {
      const payload = {
        code: formData.code.trim().toUpperCase(),
        description: formData.description.trim(),
        discount_type: formData.discount_type,
        discount_value: Number(formData.discount_value),
        applicable_plans: applicablePlans.length > 0 ? applicablePlans : ['all'],
        total_usage_limit: Number(formData.total_usage_limit),
        per_user_limit: Number(formData.per_user_limit),
        end_date: formData.end_date || null,
        is_active: formData.is_active
      };

      if (editingCoupon) {
        await api.updateAdminCoupon(editingCoupon.id, payload);
        showToast(`Đã cập nhật mã ${payload.code}`);
      } else {
        await api.createAdminCoupon(payload);
        showToast(`Đã tạo mã mới ${payload.code}`);
      }
      setIsModalOpen(false);
      setValidated(false);
      await loadCoupons();
    } catch (err: any) {
      setFormError(err.message || 'Lỗi lưu mã giảm giá');
    } finally {
      savingCoupon.current = false;
      setSaving(false);
    }
  };

  const handleToggleActive = async (c: any) => {
    try {
      await api.deleteAdminCoupon(c.id);
      showToast(`${c.is_active ? 'Đã tắt' : 'Đã kích hoạt'} mã ${c.code}`);
      await loadCoupons();
    } catch (err: any) {
      alert(err.message || 'Không thể thay đổi trạng thái mã');
    }
  };

  // Filter logic
  const filteredCoupons = coupons.filter(c => {
    const matchSearch = c.code.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (c.description || '').toLowerCase().includes(searchQuery.toLowerCase());
    if (!matchSearch) return false;

    if (statusFilter === 'active') return c.is_active;
    if (statusFilter === 'inactive') return !c.is_active;
    return true;
  });

  return (
    <div className="space-y-6">
      {toastMessage && (
        <div className="fixed top-6 right-6 z-50 bg-emerald-600 text-white px-5 py-3 rounded-xl text-xs font-bold shadow-lg flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> {toastMessage}
        </div>
      )}

      {/* Header Info */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <Tag className="w-6 h-6 text-[#1E3A8A]" />
            Quản lý mã giảm giá
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Admin · Tạo, chỉnh sửa, vô hiệu hóa và thống kê hiệu quả khuyến mãi.
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenCreate}
          className="px-3.5 sm:px-5 py-2.5 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white font-bold text-xs shadow-md transition-colors flex items-center gap-2 cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Tạo mã giảm giá</span>
        </button>
      </div>

      {/* 4 Stat Cards matching Mockup 07 */}
      {loading && !hasLoaded ? (
        <div data-testid="coupons-kpis-skeleton" className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4 animate-pulse">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="min-w-0 bg-white dark:bg-[#131C31] rounded-xl border border-[#E7E5E4] dark:border-slate-800 p-4 sm:p-5 space-y-2.5">
              <div className="h-3.5 w-28 max-w-full rounded bg-stone-200 dark:bg-slate-800" />
              <div className="h-8 w-24 rounded-lg bg-stone-200 dark:bg-slate-800" />
            </div>
          ))}
        </div>
      ) : (
      <div data-testid="coupons-kpis" className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <div className="min-w-0 bg-white rounded-xl border border-slate-200/90 p-4 sm:p-5 shadow-xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
            Mã đang hoạt động
          </span>
          <div className="text-2xl sm:text-3xl font-black text-[#1E3A8A]">
            {stats.total_active}
          </div>
        </div>

        <div className="min-w-0 bg-white rounded-xl border border-slate-200/90 p-4 sm:p-5 shadow-xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
            Lượt sử dụng
          </span>
          <div className="text-2xl sm:text-3xl font-black text-[#1E3A8A]">
            {Number(stats.total_used || 0).toLocaleString()}
          </div>
        </div>

        <div className="min-w-0 bg-white rounded-xl border border-slate-200/90 p-4 sm:p-5 shadow-xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
            Doanh thu có mã
          </span>
          <div className="break-words text-lg sm:text-3xl font-black text-[#1E3A8A] tabular-nums">
            {typeof stats.total_revenue === 'number' ? `${stats.total_revenue.toLocaleString('vi-VN')} đ` : stats.total_revenue}
          </div>
        </div>

        <div className="min-w-0 bg-white rounded-xl border border-slate-200/90 p-4 sm:p-5 shadow-xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
            Tiền đã giảm
          </span>
          <div className="break-words text-lg sm:text-3xl font-black text-[#1E3A8A] tabular-nums">
            {typeof stats.total_discount === 'number' ? `${stats.total_discount.toLocaleString('vi-VN')} đ` : stats.total_discount}
          </div>
        </div>
      </div>
      )}
      {stats.unlinked_uses > 0 && (
        <p className="text-xs text-slate-600 dark:text-slate-400">
          {Number(stats.verified_uses ?? (stats.total_used - stats.unlinked_uses)).toLocaleString('vi-VN')} lượt đã đối soát với đơn thành công.
          {' '}{Number(stats.unlinked_uses).toLocaleString('vi-VN')} lượt cũ thiếu giao dịch đối chiếu.
        </p>
      )}

      {/* Table Section */}
      <div className="bg-white rounded-xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">Danh sách mã giảm giá</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Không xóa cứng mã đã gắn với giao dịch; hãy vô hiệu hóa hoặc lưu lịch sử.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Tìm mã, chiến dịch..."
                className="pl-9 pr-3.5 py-2 rounded-lg border border-slate-200 text-xs focus:outline-hidden focus:ring-2 focus:ring-[#1E3A8A]/20 focus:border-[#1E3A8A] w-48 sm:w-60"
              />
            </div>

            <select
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 bg-white cursor-pointer"
            >
              <option value="all">Tất cả trạng thái</option>
              <option value="active">Đang chạy</option>
              <option value="inactive">Đã tắt</option>
            </select>
          </div>
        </div>

        {/* Mobile Card List (< 768px) */}
        <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
          {loading ? (
            <div data-testid="coupons-mobile-skeleton" className="space-y-3 py-2 animate-pulse">
              {[1, 2, 3].map((i) => (
                <div key={i} className="rounded-xl border border-slate-100 p-3.5 space-y-2.5">
                  <div className="flex justify-between gap-2">
                    <div className="h-4 w-28 rounded bg-slate-200" />
                    <div className="h-5 w-16 rounded-md bg-slate-200" />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="h-10 rounded-lg bg-slate-100" />
                    <div className="h-10 rounded-lg bg-slate-100" />
                  </div>
                </div>
              ))}
            </div>
          ) : filteredCoupons.length === 0 ? (
            <div className="py-8 text-center text-slate-400 text-xs">
              Không tìm thấy mã giảm giá nào phù hợp.
            </div>
          ) : (
            filteredCoupons.map(c => {
              const plans = typeof c.applicable_plans === 'string'
                ? c.applicable_plans
                : (Array.isArray(c.applicable_plans)
                    ? (c.applicable_plans.includes('all') ? 'Tất cả gói' : c.applicable_plans.join(', '))
                    : (c.applicable_plans || 'Tất cả gói'));
              const discountDisplay = c.discount_display || (c.discount_type === 'percent'
                ? `${c.discount_value}%`
                : `${Number(c.discount_value).toLocaleString()}đ`);
              const expireDisplay = c.end_date_display || (c.end_date ? c.end_date.split('T')[0] : 'Vô hạn');
              const usageDisplay = c.usage_display || `${c.used_count || 0} / ${c.total_usage_limit || '∞'}`;
              return (
                <div key={`m-${c.id}`} className="py-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-slate-900 font-mono">{c.code}</div>
                      {c.description && <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{c.description}</p>}
                    </div>
                    {c.is_active ? (
                      <span className="shrink-0 whitespace-nowrap px-3 py-1 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
                        Đang chạy
                      </span>
                    ) : (
                      <span className="shrink-0 whitespace-nowrap px-3 py-1 rounded-md text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap">
                        Đã tắt
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-lg bg-slate-50 p-2">
                      <span className="text-[10px] text-slate-400 block">Giảm giá</span>
                      <span className="font-bold text-[#1E3A8A]">{discountDisplay}</span>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-2">
                      <span className="text-[10px] text-slate-400 block">Đã dùng / Giới hạn</span>
                      <span className="font-semibold text-slate-700">{usageDisplay}</span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span className="truncate">Áp dụng: <strong className="text-slate-700">{plans}</strong></span>
                    <span className="shrink-0 font-mono">HSD: {expireDisplay}</span>
                  </div>
                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(c)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 font-medium text-xs transition-colors cursor-pointer inline-flex items-center gap-1"
                    >
                      <Edit className="w-3 h-3" />
                      <span>Sửa</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleActive(c)}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                        c.is_active
                          ? 'border-rose-200 text-rose-600 hover:bg-rose-50'
                          : 'border-emerald-200 text-emerald-600 hover:bg-emerald-50'
                      }`}
                    >
                      {c.is_active ? 'Ẩn' : 'Bật'}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop & Tablet Table (>= 768px) */}
        <div className="hidden md:block w-full overflow-x-auto">
          <table data-testid="coupons-table" className="w-full min-w-[720px] text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-slate-400 font-bold uppercase text-[10px] tracking-wider">
                <th className="py-3 px-3 whitespace-nowrap">MÃ</th>
                <th className="py-3 px-3 whitespace-nowrap">GIẢM GIÁ</th>
                <th className="py-3 px-3 whitespace-nowrap">ÁP DỤNG</th>
                <th className="py-3 px-3 whitespace-nowrap">ĐÃ DÙNG / GIỚI HẠN</th>
                <th className="py-3 px-3 whitespace-nowrap">HẾT HẠN</th>
                <th className="py-3 px-3 whitespace-nowrap">TRẠNG THÁI</th>
                <th className="py-3 px-3 pr-4 text-right whitespace-nowrap sticky right-0 z-10 bg-white dark:bg-slate-900 shadow-[-6px_0_12px_-6px_rgba(0,0,0,0.08)]">HÀNH ĐỘNG</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {loading ? (
                [1, 2, 3, 4].map((row) => (
                  <tr key={`sk-${row}`} className="animate-pulse">
                    <td className="py-3.5 px-3"><div className="h-4 w-24 rounded bg-slate-200" /></td>
                    <td className="py-3.5 px-3"><div className="h-4 w-12 rounded bg-slate-200" /></td>
                    <td className="py-3.5 px-3"><div className="h-4 w-20 rounded bg-slate-200" /></td>
                    <td className="py-3.5 px-3"><div className="h-4 w-16 rounded bg-slate-200" /></td>
                    <td className="py-3.5 px-3"><div className="h-4 w-20 rounded bg-slate-200" /></td>
                    <td className="py-3.5 px-3"><div className="h-5 w-16 rounded-md bg-slate-200" /></td>
                    <td className="py-3.5 px-3 pr-4 text-right"><div className="h-7 w-24 rounded-lg bg-slate-200 ml-auto" /></td>
                  </tr>
                ))
              ) : filteredCoupons.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    Không tìm thấy mã giảm giá nào phù hợp.
                  </td>
                </tr>
              ) : (
                filteredCoupons.map(c => {
                  const plans = typeof c.applicable_plans === 'string'
                    ? c.applicable_plans
                    : (Array.isArray(c.applicable_plans)
                        ? (c.applicable_plans.includes('all') ? 'Tất cả gói' : c.applicable_plans.join(', '))
                        : (c.applicable_plans || 'Tất cả gói'));
                  const discountDisplay = c.discount_display || (c.discount_type === 'percent'
                    ? `${c.discount_value}%`
                    : `${Number(c.discount_value).toLocaleString()}đ`);
                  const expireDisplay = c.end_date || 'Vô thời hạn';
                  const usageDisplay = c.usage_display || `${c.used_count || 0} / ${c.total_usage_limit || '∞'}`;

                  return (
                    <tr key={c.id} className="group hover:bg-slate-50 transition-colors">
                      <td className="py-3.5 px-3 font-bold text-slate-900 font-mono whitespace-nowrap">
                        {c.code}
                      </td>
                      <td className="py-3.5 px-3 font-semibold text-[#1E3A8A] whitespace-nowrap">
                        {discountDisplay}
                      </td>
                      <td className="py-3.5 px-3 text-slate-600 whitespace-nowrap">
                        {plans}
                      </td>
                      <td className="py-3.5 px-3 text-slate-600 whitespace-nowrap">
                        {usageDisplay}
                      </td>
                      <td className="py-3.5 px-3 text-slate-500 font-mono text-[11px] whitespace-nowrap">
                        {expireDisplay}
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        {c.is_active ? (
                          <span className="px-3 py-1 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
                            Đang chạy
                          </span>
                        ) : (
                          <span className="px-3 py-1 rounded-md text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap">
                            Đã tắt
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-3 pr-4 text-right whitespace-nowrap sticky right-0 z-10 bg-white dark:bg-slate-900 group-hover:bg-slate-50 shadow-[-6px_0_12px_-6px_rgba(0,0,0,0.08)]">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(c)}
                            className="px-3 py-1 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 font-medium text-[11px] transition-colors cursor-pointer flex items-center gap-1"
                          >
                            <Edit className="w-3 h-3" />
                            <span>Sửa</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleActive(c)}
                            className={`px-3 py-1 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                              c.is_active
                                ? 'border-rose-200 text-rose-600 hover:bg-rose-50'
                                : 'border-emerald-200 text-emerald-600 hover:bg-emerald-50'
                            }`}
                          >
                            {c.is_active ? 'Ẩn' : 'Bật'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Tạo/Sửa mã giảm giá */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
          <div className="bg-white rounded-xl max-w-lg w-full p-6 shadow-2xl border border-slate-100 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">
                {editingCoupon ? `Sửa mã: ${editingCoupon.code}` : 'Tạo mã giảm giá mới'}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <form noValidate onSubmit={handleSave} className="space-y-4 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Mã giảm giá (Code) *</label>
                <input
                  type="text"
                  value={formData.code}
                  maxLength={50}
                  onChange={e => setFormData({ ...formData, code: e.target.value.toUpperCase() })}
                  placeholder="Ví dụ: SINHVIEN20"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 uppercase font-mono font-bold focus:outline-hidden focus:ring-2 focus:ring-[#1E3A8A]/20 focus:border-[#1E3A8A]"
                  required
                />
                <FieldError message={validated ? codeError : null} />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Mô tả chương trình</label>
                <input
                  type="text"
                  value={formData.description}
                  onChange={e => setFormData({ ...formData, description: e.target.value })}
                  placeholder="Ví dụ: Giảm 20% cho sinh viên các trường đại học"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-[#1E3A8A]/20 focus:border-[#1E3A8A]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Loại giảm giá</label>
                  <select
                    value={formData.discount_type}
                    onChange={e => setFormData({ ...formData, discount_type: e.target.value as any })}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 bg-white"
                  >
                    <option value="percent">Phần trăm (%)</option>
                    <option value="fixed">Số tiền cố định (VNĐ)</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    Giá trị {formData.discount_type === 'percent' ? '(%)' : '(VNĐ)'} *
                  </label>
                  <input
                    type="number"
                    value={formData.discount_value}
                    onChange={e => setFormData({ ...formData, discount_value: Number(e.target.value) })}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 font-bold focus:outline-hidden focus:ring-2 focus:ring-[#1E3A8A]/20 focus:border-[#1E3A8A]"
                    required
                  />
                  <FieldError message={validated ? valueError : null} />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Tổng lượt dùng tối đa</label>
                  <input
                    type="number"
                    value={formData.total_usage_limit}
                    onChange={e => setFormData({ ...formData, total_usage_limit: Number(e.target.value) })}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200"
                  />
                  <FieldError message={validated ? limitError : null} />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Lượt dùng / tài khoản</label>
                  <input
                    type="number"
                    value={formData.per_user_limit}
                    onChange={e => setFormData({ ...formData, per_user_limit: Number(e.target.value) })}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200"
                  />
                  <FieldError message={validated ? userLimitError : null} />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Gói áp dụng (all hoặc vip_1m,vip_6m...)</label>
                  <input
                    type="text"
                    value={formData.applicable_plans}
                    onChange={e => setFormData({ ...formData, applicable_plans: e.target.value })}
                    placeholder="all"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200"
                  />
                  <FieldError message={validated ? plansError : null} />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Ngày hết hạn</label>
                  <input
                    type="date"
                    value={formData.end_date}
                    onChange={e => setFormData({ ...formData, end_date: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <input
                  type="checkbox"
                  id="coupon_is_active"
                  checked={formData.is_active}
                  onChange={e => setFormData({ ...formData, is_active: e.target.checked })}
                  className="rounded border-slate-300 text-[#1E3A8A] focus:ring-[#1E3A8A] cursor-pointer"
                />
                <label htmlFor="coupon_is_active" className="text-xs font-semibold text-slate-700 cursor-pointer">
                  Kích hoạt mã này ngay bây giờ
                </label>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 font-semibold text-xs hover:bg-slate-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-3.5 sm:px-5 py-2 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white font-bold text-xs shadow-md transition-colors cursor-pointer"
                >
                  {saving ? 'Đang lưu...' : (editingCoupon ? 'Cập nhật' : 'Tạo mã')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
