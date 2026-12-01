import React, { useState, useEffect } from 'react';
import { useSafeTimers } from '../hooks/useSafeTimers';
import {
  Users, CheckCircle2, ShieldAlert, Award,
  X, RefreshCw, FileText
} from 'lucide-react';
import { api } from '../services/api';

export const AdminAffiliatePanel: React.FC = () => {
  const { setSafeTimeout } = useSafeTimers();
  const [stats, setStats] = useState<any>({
    formatted_pending_commission: '0đ',
    pending_payouts: 0,
    active_affiliates: 0,
    flagged_orders: 0
  });
  const [payouts, setPayouts] = useState<any[]>([]);
  const [fraudAlerts, setFraudAlerts] = useState<any[]>([]);
  const [tiers, setTiers] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Selected payout detail modal
  const [selectedPayout, setSelectedPayout] = useState<any | null>(null);
  const [actionLoading, setActionLoading] = useState<boolean>(false);

  const loadData = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [ovS, payS, frS, trS] = await Promise.allSettled([
        api.getAdminAffiliateOverview(),
        api.getAdminPayouts(),
        api.getAdminFraudAlerts(),
        api.getAdminAffiliateTiers(),
      ]);
      const overview = ovS.status === 'fulfilled' ? ovS.value : null;
      const payoutResult = payS.status === 'fulfilled' ? payS.value : null;
      const fraudResult = frS.status === 'fulfilled' ? frS.value : null;
      const tierResult = trS.status === 'fulfilled' ? trS.value : null;
      setStats(overview?.stats ?? {
        formatted_pending_commission: '0đ',
        pending_payouts: 0,
        active_affiliates: 0,
        flagged_orders: 0,
      });
      setPayouts(payoutResult?.items ?? []);
      setFraudAlerts(fraudResult?.alerts ?? []);
      setTiers(tierResult?.tiers ?? []);
      if ([ovS, payS, frS, trS].some((item) => item.status === 'rejected')) {
        setLoadError('Không tải được dữ liệu đối soát. Vui lòng thử lại.');
      }
    } catch (err: any) {
      console.error('Failed to load affiliate overview:', err);
      setLoadError('Không tải được dữ liệu đối soát. Vui lòng thử lại.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setSafeTimeout(() => setToastMessage(null), 3000);
  };

  const handleUpdateStatus = async (payoutId: number, status: 'approved' | 'rejected', note?: string) => {
    setActionLoading(true);
    try {
      await api.updateAdminPayoutStatus(payoutId, status, note);
      showToast(`Đã ${status === 'approved' ? 'duyệt chi trả' : 'từ chối'} yêu cầu #${payoutId}`);
      setSelectedPayout(null);
      await loadData();
    } catch (err: any) {
      alert(err.message || 'Lỗi cập nhật trạng thái chi trả');
    } finally {
      setActionLoading(false);
    }
  };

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
            <Users className="w-6 h-6 text-purple-600" />
            Đối soát hoa hồng giới thiệu
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Admin · Duyệt đơn hợp lệ, xử lý gian lận và quản lý rút tiền.
          </p>
        </div>

        <button
          type="button"
          onClick={loadData}
          className="px-4 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold text-xs flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Làm mới dữ liệu</span>
        </button>
      </div>

      {/* 4 Stat Cards matching Mockup 08 */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200/90 p-4 sm:p-5 shadow-xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
            Hoa hồng chờ duyệt
          </span>
          <div className="text-2xl sm:text-3xl font-black text-blue-600">
            {stats.formatted_pending_commission || '0đ'}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/90 p-4 sm:p-5 shadow-xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
            Yêu cầu rút chờ xử lý
          </span>
          <div className="text-2xl sm:text-3xl font-black text-blue-600">
            {stats.pending_payouts ?? 0}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/90 p-4 sm:p-5 shadow-xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
            CTV hoạt động
          </span>
          <div className="text-2xl sm:text-3xl font-black text-blue-600">
            {stats.active_affiliates ?? 0}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/90 p-4 sm:p-5 shadow-xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
            Đơn hoàn / gian lận
          </span>
          <div className="text-2xl sm:text-3xl font-black text-blue-600">
            {stats.flagged_orders ?? 0}
          </div>
        </div>
      </div>

      {loadError && <p role="alert" className="text-sm text-rose-600">{loadError}</p>}

      {/* 2-Column Layout matching Mockup 08 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Payout Requests + Tier Rules */}
        <div className="lg:col-span-8 space-y-6">
          {/* Card: Yêu cầu rút tiền */}
          <div className="bg-white rounded-xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                  <FileText className="w-3.5 h-3.5" />
                </span>
                <h3 className="text-sm font-bold text-slate-900">Yêu cầu rút tiền</h3>
              </div>
              <span className="px-2.5 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                Cần đối soát
              </span>
            </div>

            {loading ? (
              <div data-testid="admin-affiliate-skeleton" className="space-y-3 py-2 animate-pulse">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-14 rounded-lg bg-stone-100 dark:bg-slate-800/70" />
                ))}
              </div>
            ) : payouts.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                Chưa có yêu cầu rút tiền nào cần xử lý.
              </div>
            ) : (
              <>
                <div data-testid="admin-affiliate-mobile-list" className="block md:hidden space-y-3">
                  {payouts.map((p) => {
                    const isPending = p.status === 'pending' || p.status === 'processing';
                    const isApproved = p.status === 'approved' || p.status === 'completed';
                    return (
                      <article key={p.id} className="rounded-lg border border-[#E7E5E4] dark:border-slate-800 bg-[#FAF9F6] dark:bg-slate-800/50 p-4 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-bold text-sm text-slate-900 dark:text-white break-words">
                              {p.user_name || `Học viên #${p.user_id}`}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              {p.bank_name} · {p.account_number}
                            </div>
                          </div>
                          <span className="font-bold text-sm text-slate-900 dark:text-white font-mono whitespace-nowrap tabular-nums">
                            {Number(p.amount).toLocaleString('vi-VN')} đ
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E7E5E4] dark:border-slate-700">
                          <div className="flex items-center gap-2">
                            {isPending ? (
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 whitespace-nowrap">
                                Đang chờ
                              </span>
                            ) : isApproved ? (
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
                                Đã duyệt
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 whitespace-nowrap">
                                Từ chối
                              </span>
                            )}
                            <span className="text-[11px] text-slate-500 whitespace-nowrap">{p.created_at}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setSelectedPayout(p)}
                            className="px-3 py-1.5 rounded-lg border border-[#E7E5E4] dark:border-slate-700 bg-white dark:bg-slate-900 text-[#1E3A8A] dark:text-indigo-300 font-bold text-xs cursor-pointer whitespace-nowrap"
                          >
                            Chi tiết
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>

                <div className="hidden md:block w-full overflow-x-auto">
                  <table className="w-full min-w-[680px] text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-[#E7E5E4] dark:border-slate-800 text-slate-500 dark:text-slate-400 font-bold uppercase text-[10px] tracking-wider">
                        <th className="py-2.5 px-3 whitespace-nowrap">NGƯỜI GIỚI THIỆU</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">SỐ TIỀN</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">NGÀY GỬI</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">TRẠNG THÁI</th>
                        <th className="py-2.5 px-3 pr-4 text-right whitespace-nowrap">THAO TÁC</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700 dark:text-slate-200">
                      {payouts.map((p) => {
                        const isPending = p.status === 'pending' || p.status === 'processing';
                        const isApproved = p.status === 'approved' || p.status === 'completed';
                        return (
                          <tr key={p.id} className="hover:bg-[#FAF9F6]/80 dark:hover:bg-slate-800/40 transition-colors">
                            <td className="py-3 px-3 whitespace-nowrap">
                              <div className="font-bold text-slate-900 dark:text-white">{p.user_name || `Học viên #${p.user_id}`}</div>
                              <div className="text-[11px] text-slate-400">{p.bank_name} · {p.account_number}</div>
                            </td>
                            <td className="py-3 px-3 font-bold text-slate-900 dark:text-white font-mono whitespace-nowrap tabular-nums">
                              {Number(p.amount).toLocaleString('vi-VN')} đ
                            </td>
                            <td className="py-3 px-3 text-slate-500 dark:text-slate-400 text-[11px] whitespace-nowrap">
                              {p.created_at}
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap">
                              {isPending ? (
                                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 whitespace-nowrap">
                                  Đang chờ
                                </span>
                              ) : isApproved ? (
                                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
                                  Đã duyệt
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 whitespace-nowrap">
                                  Từ chối
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-3 pr-4 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => setSelectedPayout(p)}
                                className="px-2.5 py-1 rounded-lg border border-[#E7E5E4] dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[#1E3A8A] dark:text-indigo-300 font-bold text-[11px] transition-colors cursor-pointer whitespace-nowrap"
                              >
                                Chi tiết
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>

          {/* Card: Quy tắc chương trình hoa hồng */}
          <div className="bg-white rounded-xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2 mb-1">
              <Award className="w-4 h-4 text-amber-500" />
              <h3 className="text-sm font-bold text-slate-900">Quy tắc chương trình hoa hồng</h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {tiers.map((tier: any) => (
                <div key={tier.tier_name} className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/80 text-center">
                  <span className="text-[10px] font-bold text-slate-700 uppercase tracking-wider block">
                    {tier.tier_name}: {tier.min_buyers}–{tier.max_buyers ?? '∞'} người mua
                  </span>
                  <div className="text-xl font-black text-slate-900 mt-1">{tier.rate_percent}%</div>
                </div>
              ))}
              {!loading && tiers.length === 0 && (
                <p className="sm:col-span-3 py-3 text-center text-xs text-slate-500">Chưa có quy tắc hoa hồng.</p>
              )}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 text-[11px] text-slate-400">
              <p>Cấu hình bậc hoa hồng phải có ngày hiệu lực và lưu snapshot tỷ lệ tại thời điểm phát sinh đơn.</p>
              <span className="shrink-0">Chính sách hiện hành</span>
            </div>
          </div>
        </div>

        {/* Right Column: Fraud Alerts */}
        <div className="lg:col-span-4 space-y-6">
          <div className="bg-white rounded-xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2 mb-1">
              <ShieldAlert className="w-4 h-4 text-rose-500" />
              <h3 className="text-sm font-bold text-slate-900">Kiểm soát gian lận</h3>
            </div>

            <div className="space-y-2.5">
              {fraudAlerts.map((alert: any) => (
                <div key={alert.id} className="p-3 rounded-lg bg-slate-50 border border-slate-100 flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700">{alert.title}</span>
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                    {alert.count} cảnh báo
                  </span>
                </div>
              ))}
              {!loading && fraudAlerts.length === 0 && (
                <p className="py-3 text-center text-xs text-slate-500">Chưa có dữ liệu cảnh báo.</p>
              )}
            </div>

            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/70 text-[11px] text-slate-500 leading-relaxed">
              Chỉ duyệt hoa hồng khi đơn VIP đã thanh toán và hết thời gian kiểm tra hoàn tiền. Mọi điều chỉnh phải được ghi log.
            </div>
          </div>
        </div>
      </div>

      {/* Detail & Action Modal for Payout */}
      {selectedPayout && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
          <div className="bg-white rounded-xl max-w-md w-full p-6 shadow-2xl border border-slate-100 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">Chi tiết yêu cầu rút #{selectedPayout.id}</h3>
              <button
                type="button"
                onClick={() => setSelectedPayout(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Người yêu cầu</span>
                <span className="font-bold text-slate-900">{selectedPayout.user_name || `Học viên #${selectedPayout.user_id}`}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Số tiền rút</span>
                <span className="font-black text-blue-600 text-sm">{Number(selectedPayout.amount).toLocaleString()}đ</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Ngân hàng</span>
                <span className="font-semibold text-slate-900">{selectedPayout.bank_name}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Số tài khoản</span>
                <span className="font-mono font-bold text-slate-900">{selectedPayout.account_number}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Tên thụ hưởng</span>
                <span className="font-bold text-slate-900">{selectedPayout.account_name}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Ngày tạo</span>
                <span className="text-slate-700">{new Date(selectedPayout.created_at).toLocaleString('vi-VN')}</span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setSelectedPayout(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 font-semibold text-xs hover:bg-slate-50 cursor-pointer"
              >
                Đóng
              </button>
              <button
                type="button"
                disabled={actionLoading}
                onClick={() => handleUpdateStatus(selectedPayout.id, 'rejected', 'Hồ sơ chưa đạt yêu cầu đối soát')}
                className="px-4 py-2 rounded-lg border border-rose-200 text-rose-600 font-bold text-xs hover:bg-rose-50 cursor-pointer"
              >
                Từ chối
              </button>
              <button
                type="button"
                disabled={actionLoading}
                onClick={() => handleUpdateStatus(selectedPayout.id, 'approved', 'Đã chuyển khoản thành công')}
                className="px-3.5 sm:px-5 py-2 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white font-bold text-xs shadow-md transition-colors cursor-pointer"
              >
                {actionLoading ? 'Đang duyệt...' : 'Duyệt chi trả'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
