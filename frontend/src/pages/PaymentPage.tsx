import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { LegalLinks } from './LegalPage';
import { useSafeTimers } from '../hooks/useSafeTimers';
import {
  Crown, Check, Copy, CheckCircle2, Clock, Sparkles, ArrowRight,
  ArrowLeft, RefreshCw, AlertCircle, QrCode, Shield, Zap, Building2,
  History as HistoryIcon, Lock, Tag, FileText
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import { ReferralPage } from './ReferralPage';

interface PaymentPageProps {
  onNavigate: (path: string) => void;
  onOpenAuth?: (tab?: 'login' | 'register') => void;
}

interface VipPlan {
  id: string;
  name: string;
  price: number;
  original_price: number;
  duration_days: number | null;
  badge: string;
  is_popular?: boolean;
  discount_percent?: number;
  description: string;
  features: string[];
}

interface BankInfo {
  checkout_available: boolean;
}

interface PaymentOrder {
  order_id: number;
  user_id: number;
  user_name: string;
  plan_id: string;
  plan_name: string;
  amount: number;
  formatted_amount: string;
  transaction_code: string;
  status: string;
  bank_name: string;
  bank_code: string;
  bank_bin: string;
  account_number: string;
  account_name: string;
  qr_url: string;
  created_at: string;
}

const parsePlanPrice = (value: unknown): number => {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (typeof value === "string") {
    const digits = value.replace(/[^\d]/g, "");
    const parsed = digits ? Number(digits) : 0;
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
};

export const getPlanDiscountPercent = (plan: Pick<VipPlan, "price" | "original_price" | "discount_percent">): number => {
  const price = parsePlanPrice(plan.price);
  const originalPrice = parsePlanPrice(plan.original_price);
  return originalPrice > 0 && price > 0 && price < originalPrice
    ? Math.round((1 - price / originalPrice) * 100)
    : 0;
};

const PAYMENT_POLL_INTERVAL_MS = 5_000;
const PAYMENT_POLL_DURATION_MS = 15 * 60_000;
const MANUAL_CHECK_DURATION_MS = 30_000;
const PENDING_PAYMENT_MESSAGE = 'Chưa thấy ngân hàng xác nhận. Hệ thống vẫn tự đối soát. Nếu đã chuyển tiền, hãy giữ nguyên đơn và không chuyển lại.';

export const PaymentPage: React.FC<PaymentPageProps> = ({ onNavigate, onOpenAuth }) => {
  const { setSafeTimeout } = useSafeTimers();
  const { user, refreshMe } = useAuth();

  const [plans, setPlans] = useState<VipPlan[]>([]);
  const [plansError, setPlansError] = useState(false);
  const [bankInfo, setBankInfo] = useState<BankInfo | null>(null);
  const [selectedPlanId, setSelectedPlanId] = useState<string>('vip_6m');
  const [activeTab, setActiveTab] = useState<'checkout' | 'referral' | 'history'>(() => {
    if (typeof window !== 'undefined') {
      const tab = new URLSearchParams(window.location.search).get('tab');
      if (tab === 'referral') return 'referral';
      if (tab === 'history') return 'history';
    }
    return 'checkout';
  });

  // Coupon & discount states (Section 5)
  const [couponInput, setCouponInput] = useState<string>('');
  const [appliedCoupon, setAppliedCoupon] = useState<any>(null);
  const [validatingCoupon, setValidatingCoupon] = useState<boolean>(false);
  const [couponError, setCouponError] = useState<string>('');
  const couponRequest = useRef<{ code: string } | null>(null);

  const [currentOrder, setCurrentOrder] = useState<PaymentOrder | null>(null);
  const [loadingOrder, setLoadingOrder] = useState<boolean>(false);
  const creatingOrder = useRef(false);
  const [activeCheck, setActiveCheck] = useState<{ orderId: number; controller: AbortController } | null>(null);
  const manualCheck = useRef<AbortController | null>(null);
  const [isSuccessModalOpen, setIsSuccessModalOpen] = useState<boolean>(false);
  const [checkMessage, setCheckMessage] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [historyOrders, setHistoryOrders] = useState<any[]>([]);
  const [loadingHistory, setLoadingHistory] = useState<boolean>(false);

  const [timeLeft, setTimeLeft] = useState(PAYMENT_POLL_DURATION_MS / 1000);

  const loadPlansAndBank = async () => {
    setPlansError(false);
    try {
      const [plansSettled, bankSettled] = await Promise.allSettled([
        api.getVipPlans(),
        api.getPublicBankInfo()
      ]);
      const plansRes = plansSettled.status === 'fulfilled' ? plansSettled.value : null;
      const bankRes = bankSettled.status === 'fulfilled' ? bankSettled.value : null;
      if (plansRes && plansRes.plans) {
        setPlans(plansRes.plans);
      } else {
        setPlansError(true);
      }
      if (bankRes) {
        setBankInfo(bankRes);
      }
    } catch (err) {
      console.error('Failed to load plans or bank info:', err);
      setPlansError(true);
    }
  };

  useEffect(() => {
    loadPlansAndBank();
  }, []);

  const loadHistory = async () => {
    setLoadingHistory(true);
    try {
      const res = await api.getUserPaymentHistory();
      if (res && res.payments) {
        setHistoryOrders(res.payments);
      }
    } catch (err) {
      console.error('Failed to load user history:', err);
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'history' && user) {
      loadHistory();
    }
  }, [activeTab, user]);

  const formatCountdown = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const orderCode = currentOrder?.transaction_code;
  const orderStatus = currentOrder?.status;
  const orderOwner = currentOrder?.user_id;
  const userId = user?.id;
  const orderId = currentOrder?.order_id;
  const checkingPayment = !!activeCheck && activeCheck.orderId === orderId && !activeCheck.controller.signal.aborted;
  useLayoutEffect(() => () => {
    manualCheck.current?.abort();
    manualCheck.current = null;
  }, [orderId, orderStatus, userId]);

  useEffect(() => {
    if (!orderCode || orderStatus !== 'PENDING' || userId === undefined || userId !== orderOwner) return;
    const controller = new AbortController();
    const deadline = Date.now() + PAYMENT_POLL_DURATION_MS;
    let checking = false;

    const poll = window.setInterval(async () => {
      if (manualCheck.current || checking || Date.now() >= deadline) return;
      checking = true;
      try {
        const res = await api.checkTransactionStatus(orderCode, controller.signal);
        if (!res.is_completed || controller.signal.aborted) return;
        stopPolling();
        setCurrentOrder((prev) => prev?.transaction_code === orderCode ? { ...prev, status: 'COMPLETED' } : prev);
        setCheckMessage(null);
        setIsSuccessModalOpen(true);
        await refreshMe();
      } catch {
        // A failed read is retried at the next interval.
      } finally {
        checking = false;
      }
    }, PAYMENT_POLL_INTERVAL_MS);

    const countdown = window.setInterval(() => {
      setTimeLeft(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    }, 1000);
    const timeout = window.setTimeout(() => {
      setTimeLeft(0);
      stopPolling();
    }, PAYMENT_POLL_DURATION_MS);

    function stopPolling() {
      controller.abort();
      window.clearInterval(poll);
      window.clearInterval(countdown);
      window.clearTimeout(timeout);
    }

    return stopPolling;
  }, [orderCode, orderStatus, orderOwner, userId, refreshMe]);

  const clearCoupon = () => {
    couponRequest.current = null;
    setAppliedCoupon(null);
    setCouponError('');
    setValidatingCoupon(false);
  };

  const handleApplyCoupon = async (code = couponInput.trim(), planId = selectedPlanId) => {
    if (creatingOrder.current) return;
    clearCoupon();
    if (!code) return;
    const request = { code };
    couponRequest.current = request;
    setValidatingCoupon(true);
    try {
      const res = await api.validateCoupon(code, planId);
      if (couponRequest.current !== request) return;
      if (res && res.valid) {
        setAppliedCoupon(res);
        setCurrentOrder(null);
      } else {
        setCouponError('Mã ưu đãi không hợp lệ hoặc đã hết hạn.');
      }
    } catch (err: any) {
      if (couponRequest.current !== request) return;
      setCouponError(err?.message || 'Mã ưu đãi không hợp lệ hoặc đã hết hạn.');
    } finally {
      if (couponRequest.current === request) {
        couponRequest.current = null;
        setValidatingCoupon(false);
      }
    }
  };

  const selectPlan = (planId: string) => {
    if (creatingOrder.current || selectedPlanId === planId) return;
    const code = couponRequest.current?.code || appliedCoupon?.code;
    setSelectedPlanId(planId);
    setCurrentOrder(null);
    setCheckMessage(null);
    if (code) void handleApplyCoupon(code, planId);
    else clearCoupon();
  };

  const handleCreateOrder = async (planId: string) => {
    if (couponRequest.current || creatingOrder.current || currentOrder?.status === 'PENDING') return;
    if (!user) {
      if (onOpenAuth) onOpenAuth('login');
      return;
    }

    creatingOrder.current = true;
    setLoadingOrder(true);
    setCheckMessage(null);
    try {
      const couponCode = appliedCoupon?.code || undefined;
      const res = await api.createVipOrder(planId, couponCode);
      if (res && res.order) {
        setCurrentOrder(res.order);
        if (res.order.status === 'COMPLETED') {
          setIsSuccessModalOpen(true);
          await refreshMe();
        } else {
          setTimeLeft(PAYMENT_POLL_DURATION_MS / 1000);
          setSafeTimeout(() => {
            document.getElementById('vietqr-box')?.scrollIntoView({ behavior: 'smooth' });
          }, 100);
        }
      }
    } catch (err: any) {
      alert(err.message || 'Không thể tạo đơn hàng, vui lòng thử lại.');
    } finally {
      creatingOrder.current = false;
      setLoadingOrder(false);
    }
  };

  const handleCheckNow = () => {
    if (!currentOrder || currentOrder.user_id !== userId || manualCheck.current) return;
    const controller = new AbortController();
    manualCheck.current = controller;
    const { order_id: checkedOrderId, transaction_code: checkedOrderCode } = currentOrder;
    setActiveCheck({ orderId: checkedOrderId, controller });
    setCheckMessage(null);

    const stop = () => {
      controller.abort();
      if (manualCheck.current === controller) {
        manualCheck.current = null;
      }
      setActiveCheck((prev) => prev?.controller === controller ? null : prev);
    };
    const confirm = ({ is_completed }: { is_completed?: boolean }) => {
      if (!is_completed || controller.signal.aborted) return;
      stop();
      setCurrentOrder((prev) => prev?.order_id === checkedOrderId ? { ...prev, status: 'COMPLETED' } : prev);
      setCheckMessage(null);
      setIsSuccessModalOpen(true);
      void refreshMe();
    };
    const handleError = (error: unknown) => {
      const status = (error as { status?: number } | null)?.status;
      if (controller.signal.aborted || (status !== 401 && status !== 403 && status !== 404)) return;
      stop();
      setCheckMessage(error instanceof Error ? error.message : 'Vui lòng đăng nhập lại để kiểm tra đơn.');
    };
    let checking = false;
    const poll = window.setInterval(() => {
      if (checking || controller.signal.aborted) return;
      checking = true;
      void api.checkTransactionStatus(checkedOrderCode, controller.signal)
        .then(confirm, handleError)
        .finally(() => { checking = false; });
    }, PAYMENT_POLL_INTERVAL_MS);
    const deadline = window.setTimeout(() => {
      stop();
      setCheckMessage(PENDING_PAYMENT_MESSAGE);
    }, MANUAL_CHECK_DURATION_MS);
    controller.signal.addEventListener('abort', () => {
      window.clearInterval(poll);
      window.clearTimeout(deadline);
    }, { once: true });
    // The bank refresh and local status reads can complete independently.
    void api.checkOrderNow(checkedOrderId, controller.signal).then((result) => confirm(result ?? {}), handleError);
  };

  const handleCopy = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setSafeTimeout(() => setCopiedKey(null), 2000);
  };

  const selectedPlan = plans.find((p) => p.id === selectedPlanId) || null;
  const isFreeCheckout = appliedCoupon != null && Number(appliedCoupon.final_amount) === 0;
  const vietqrUnavailable = bankInfo?.checkout_available === false && !isFreeCheckout;
  const orderPending = currentOrder?.status === 'PENDING';

  return (
    <div className="min-h-screen bg-[#FAF9F6] dark:bg-[#0B1120] font-sans pb-32 md:pb-24">
      {/* Top Header */}
      <div className="bg-white/95 dark:bg-[#131C31]/95 border-b border-[#E7E5E4] dark:border-slate-800 text-slate-900 dark:text-slate-100 sticky top-14 z-20 backdrop-blur-md shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 min-h-14 py-2.5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <button
              onClick={() => onNavigate('/')}
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-[#F5F4F0] dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
              title="Quay lại"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-7 h-7 rounded-lg bg-[#FEF3C7] border border-amber-300/70 flex items-center justify-center text-[#B45309] font-black shadow-2xs shrink-0">
                <Crown className="w-4 h-4 fill-[#B45309]/20" />
              </span>
              <div className="min-w-0">
                <h1 className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-tight truncate">Gói VIP & Ưu đãi</h1>
                <p className="text-[11px] text-[#B45309] dark:text-amber-300 font-medium truncate">Kích hoạt đặc quyền học tập & nhận hoa hồng giới thiệu</p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('checkout')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                activeTab === 'checkout'
                  ? 'bg-[#1E3A8A] text-white font-bold shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-[#F5F4F0] dark:hover:bg-slate-800'
              }`}
            >
              Gói VIP Pro
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('referral')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                activeTab === 'referral'
                  ? 'bg-[#1E3A8A] text-white font-bold shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-[#F5F4F0] dark:hover:bg-slate-800'
              }`}
            >
              Giới thiệu & Hoa hồng
            </button>
            {user && (
              <button
                type="button"
                onClick={() => setActiveTab('history')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-all cursor-pointer ${
                  activeTab === 'history'
                    ? 'bg-[#1E3A8A] text-white font-bold shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-[#F5F4F0] dark:hover:bg-slate-800'
                }`}
              >
                <HistoryIcon className="w-3.5 h-3.5 shrink-0" /> Lịch sử
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-6 sm:pt-8">
        {activeTab !== 'referral' && (
        <div className="bg-academic-dots rounded-xl border border-[#E7E5E4] dark:border-slate-800 p-6 sm:p-8 text-center max-w-4xl mx-auto mb-8 sm:mb-10 surface-elevated relative overflow-hidden">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-[#EEF2FF] dark:bg-indigo-950/70 text-[#1E3A8A] dark:text-indigo-300 text-[11px] font-semibold uppercase tracking-wider border border-indigo-200/80 dark:border-indigo-800/70 mb-3">
            <Sparkles className="w-3.5 h-3.5 text-[#1E3A8A] dark:text-indigo-300" />
            <span>NÂNG CẤP TÀI KHOẢN VIP PRO</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tabular-nums tracking-tight leading-tight max-w-2xl mx-auto">
            Mở khóa toàn diện mọi công cụ bứt phá TOEIC
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-2.5 max-w-2xl mx-auto leading-relaxed">
            Học không giới hạn với bộ đề ETS bản quyền, tra từ song ngữ, annotator vẽ trên đề thi và gia sư trí tuệ nhân tạo Gemini 24/7.
          </p>

          {user && (user.role === 'vip' || user.is_vip) && (
            <div
              data-testid="vip-member-status-card"
              className="vip-member-card mt-5 inline-flex items-center gap-2.5 px-4 py-2.5 rounded-xl text-amber-950 dark:text-amber-200 text-xs font-bold"
            >
              <Crown className="w-4 h-4 text-amber-600 dark:text-amber-400 fill-amber-500/20 shrink-0" />
              <span>Tài khoản của bạn hiện đang kích hoạt gói VIP Pro! Bạn vẫn có thể mua thêm để gia hạn.</span>
            </div>
          )}
        </div>

        )}
        {activeTab === 'referral' && (
          <ReferralPage onNavigate={onNavigate} onOpenAuth={onOpenAuth} embedded />
        )}

        {activeTab === 'checkout' && (
          <div className="space-y-8">
            <div>
              <div className="flex items-center gap-2 mb-4">
                <span className="w-6 h-6 rounded-md bg-[#1E3A8A] text-white text-xs font-bold flex items-center justify-center">
                  1
                </span>
                <h3 className="text-sm sm:text-base font-bold text-slate-900 uppercase tracking-wide">
                  Chọn gói học viên VIP Pro phù hợp
                </h3>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {plansError ? (
                  <div role="alert" className="md:col-span-3 flex items-center justify-between gap-4 rounded-lg border border-rose-200 bg-rose-50 p-4 text-rose-900">
                    <span className="text-sm font-semibold">Không tải được danh sách gói VIP. Chưa thể tạo đơn hàng khi giá chưa được xác nhận.</span>
                    <button type="button" onClick={() => void loadPlansAndBank()} className="min-h-10 shrink-0 rounded-lg bg-rose-600 px-3 py-2 text-xs font-bold text-white hover:bg-rose-700">Thử lại</button>
                  </div>
                ) : plans.length === 0 ? (
                  <div data-testid="payment-plans-skeleton" className="md:col-span-3 grid grid-cols-1 md:grid-cols-3 gap-4 animate-pulse">
                    {[0, 1, 2].map((i) => (
                      <div key={i} className="h-56 rounded-xl border border-[#E7E5E4] dark:border-slate-800 bg-white dark:bg-[#131C31] p-5 space-y-3">
                        <div className="h-5 w-1/2 rounded bg-stone-200 dark:bg-slate-800" />
                        <div className="h-8 w-2/3 rounded bg-stone-200 dark:bg-slate-800" />
                        <div className="h-20 w-full rounded-lg bg-stone-100 dark:bg-slate-800/70" />
                      </div>
                    ))}
                  </div>
                ) : plans.map((p) => {
                  const isSelected = selectedPlanId === p.id;
                  return (
                    <div
                      key={p.id}
                      onClick={() => selectPlan(p.id)}
                      className={`relative rounded-xl p-5 sm:p-6 transition-all duration-200 cursor-pointer flex flex-col justify-between ${
                        isSelected
                          ? 'bg-white border-2 border-amber-500 shadow-xl ring-4 ring-amber-500/10'
                          : 'bg-white border border-[#E7E5E4] hover:border-slate-300 shadow-xs hover:shadow-md'
                      }`}
                    >
                      {p.badge && (
                        <div
                          className={`absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-0.5 rounded-md text-[11px] font-bold uppercase tracking-wider shadow-xs whitespace-nowrap ${
                            p.id === 'vip_lifetime' || p.badge.includes('Tiết kiệm')
                              ? 'bg-[#FEF3C7] text-[#B45309] border border-[#FDE68A] dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-700/60'
                              : 'bg-[#1E3A8A] text-white'
                          }`}
                        >
                          {p.badge}
                        </div>
                      )}

                      <div>
                        <div className="flex items-center justify-between mb-3 mt-1">
                          <h4 className="text-base sm:text-lg font-bold text-slate-900">
                            {p.name}
                          </h4>
                          <span
                            className={`w-5 h-5 rounded-md border flex items-center justify-center ${
                              isSelected
                                ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
                                : 'border-slate-300 bg-slate-50'
                            }`}
                          >
                            {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                          </span>
                        </div>

                        <p className="text-xs text-slate-500 mb-4 line-clamp-2">{p.description}</p>

                        <div className="mb-5 pb-5 border-b border-slate-100">
                          <div className="flex items-baseline gap-2">
                            <span className="text-2xl sm:text-3xl font-black text-slate-900 tabular-nums tabular-nums">
                              {Number(p.price).toLocaleString()}
                            </span>
                            <span className="text-xs font-bold text-slate-500">VNĐ</span>
                          </div>
                          {(() => {
                            const priceNum = parsePlanPrice(p.price);
                            const origNum = parsePlanPrice(p.original_price);
                            const discountPct = getPlanDiscountPercent(p);
                            if (!origNum || origNum <= priceNum || discountPct <= 0) return null;
                            return (
                              <div className="flex items-center gap-2 mt-1">
                                <span className="text-xs text-slate-400 line-through">
                                  {origNum.toLocaleString()} đ
                                </span>
                                <span className="text-[10px] font-bold text-rose-600 bg-rose-50 px-1.5 py-0.5 rounded-md">
                                  -{discountPct}%
                                </span>
                              </div>
                            );
                          })()}
                        </div>

                        <div className="space-y-2.5">
                          <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                            Đặc quyền gói này:
                          </div>
                          {p.features?.map((f, idx) => (
                            <div key={idx} className="flex items-start gap-2 text-xs text-slate-700">
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                              <span>{f}</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="mt-6 pt-4 border-t border-slate-100">
                        <button
                          type="button"
                          disabled={loadingOrder || (isSelected && (orderPending || validatingCoupon || (Boolean(user) && vietqrUnavailable)))}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (isSelected) {
                              void handleCreateOrder(p.id);
                            } else {
                              selectPlan(p.id);
                            }
                          }}
                          className={`w-full py-2.5 rounded-lg font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer ${
                            isSelected
                              ? 'bg-[#1E3A8A] hover:bg-[#172554] dark:bg-[#5B7CFA] dark:hover:bg-[#4A6CF7] text-white shadow-sm'
                              : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
                          }`}
                        >
                          {isSelected ? (
                            <>
                              <span>Thanh toán gói này</span>
                              <ArrowRight className="w-4 h-4" />
                            </>
                          ) : (
                            'Chọn gói này'
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Khối Mã giảm giá & Tóm tắt đơn hàng (Mockup 05) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2">
              {/* Mã giảm giá */}
              <div className="bg-white rounded-xl border border-[#E7E5E4] p-5 sm:p-6 shadow-xs flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="w-6 h-6 rounded-lg bg-blue-50 text-[#1E3A8A] flex items-center justify-center">
                      <Tag className="w-3.5 h-3.5" />
                    </span>
                    <h4 className="text-sm font-bold text-slate-900">Mã giảm giá</h4>
                  </div>
                  <p className="text-xs text-slate-500 mb-4">Nhập mã ưu đãi để xem giá sau giảm.</p>

                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={couponInput}
                      disabled={loadingOrder || orderPending}
                      onChange={(e) => {
                        setCouponInput(e.target.value.toUpperCase());
                        clearCoupon();
                      }}
                      placeholder="Ví dụ: SINHVIEN20"
                      className="flex-1 px-3.5 py-2.5 rounded-lg border border-slate-200 text-xs font-semibold uppercase placeholder:normal-case placeholder:font-normal focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => handleApplyCoupon()}
                      disabled={loadingOrder || orderPending || validatingCoupon || !couponInput.trim()}
                      className="px-3.5 sm:px-5 py-2.5 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] disabled:opacity-50 text-white font-bold text-xs shadow-xs transition-colors cursor-pointer"
                    >
                      {validatingCoupon ? 'Đang kiểm tra...' : 'Áp dụng'}
                    </button>
                  </div>

                  {appliedCoupon && (
                    <div className="mt-3 p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>
                          Đã áp dụng mã <strong>{appliedCoupon.code}</strong> ({appliedCoupon.formatted_discount})
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={loadingOrder || orderPending}
                        onClick={() => {
                          clearCoupon();
                          setCouponInput('');
                        }}
                        className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                      >
                        Bỏ mã
                      </button>
                    </div>
                  )}

                  {couponError && (
                    <div className="mt-3 p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
                      <span>{couponError}</span>
                    </div>
                  )}

                  <p className="text-[11px] text-slate-400 mt-2">
                    Nhập mã ưu đãi nếu bạn có. Mã sẽ được máy chủ kiểm tra trước khi thanh toán.
                  </p>
                </div>

                <div className="mt-4 p-3 rounded-lg bg-amber-50/70 border border-amber-200/60 text-[11px] text-amber-900 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>Mọi mã ưu đãi phải được máy chủ xác nhận trước khi tạo thanh toán.</span>
                </div>
              </div>

              {/* Tóm tắt đơn hàng */}
              <div className="bg-white rounded-xl border border-[#E7E5E4] p-5 sm:p-6 shadow-xs flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="w-6 h-6 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center">
                      <FileText className="w-3.5 h-3.5" />
                    </span>
                    <h4 className="text-sm font-bold text-slate-900">Tóm tắt đơn hàng</h4>
                  </div>
                  <div className="space-y-3 mt-4 text-xs">
                    <div className="flex items-center justify-between text-slate-600">
                      <span>Gói đã chọn</span>
                      <span className="font-bold text-slate-900">{selectedPlan?.name || 'Chưa chọn gói'}</span>
                    </div>
                    <div className="flex items-center justify-between text-slate-600">
                      <span>Giá gốc</span>
                      <span className="font-semibold text-slate-800">
                        {selectedPlan ? `${Number(selectedPlan.price).toLocaleString()}đ` : 'Chưa xác định'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-slate-600">
                      <span>Ưu đãi</span>
                      <span className={appliedCoupon ? 'font-bold text-emerald-600' : 'text-slate-400'}>
                        {appliedCoupon ? appliedCoupon.formatted_discount : '0đ'}
                      </span>
                    </div>
                    <div className="pt-3 border-t border-slate-100 flex items-baseline justify-between">
                      <span className="text-xs font-bold text-slate-700">Thành tiền</span>
                      <span className="text-2xl font-black text-[#1E3A8A]">
                        {selectedPlan ? `${Number(appliedCoupon ? appliedCoupon.final_amount : selectedPlan.price).toLocaleString()}đ` : 'Chưa xác định'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 text-[11px] text-slate-400 flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Bảo mật giao dịch 100% qua cổng VietQR ngân hàng Việt Nam</span>
                </div>
              </div>
            </div>

            <div id="vietqr-box" className="pt-4">
              <div className="flex items-center gap-2 mb-4">
                <span className="w-6 h-6 rounded-md bg-[#1E3A8A] text-white text-xs font-bold flex items-center justify-center">
                  2
                </span>
                <h3 className="text-sm sm:text-base font-bold text-slate-900 uppercase tracking-wide">
                  Quét mã VietQR chuyển khoản tự động
                </h3>
              </div>

              {!user ? (
                <div className="bg-white rounded-xl border border-slate-200 p-8 text-center max-w-xl mx-auto space-y-4 shadow-sm">
                  <div className="w-12 h-12 rounded-lg bg-blue-50 text-[#1E3A8A] flex items-center justify-center mx-auto">
                    <Lock className="w-6 h-6" />
                  </div>
                  <h4 className="text-base font-bold text-slate-900">Vui lòng đăng nhập để nâng cấp VIP</h4>
                  <p className="text-xs text-slate-600">
                    Gói VIP sẽ được gắn trực tiếp vào tài khoản của bạn để đồng bộ tiến độ học tập trên mọi thiết bị.
                  </p>
                  <button
                    onClick={() => onOpenAuth?.('login')}
                    className="px-4 sm:px-6 py-2.5 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white font-bold text-xs shadow-md transition-colors cursor-pointer"
                  >
                    Đăng nhập hoặc Đăng ký ngay
                  </button>
                </div>
              ) : !currentOrder ? (
                <div className="bg-gradient-to-br from-white to-slate-50 rounded-xl border border-slate-200 p-6 sm:p-8 text-center max-w-xl mx-auto space-y-4 shadow-xs">
                  <div className="w-12 h-12 rounded-lg bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto">
                    <QrCode className="w-6 h-6" />
                  </div>
                  <div>
                    <h4 className="text-base font-bold text-slate-900">
                      Gói đã chọn: {selectedPlan?.name || 'Chưa chọn gói'}
                    </h4>
                    <p className="text-xs text-slate-500 mt-1">
                      Tổng tiền thanh toán:{' '}
                      <span className="font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                        {selectedPlan ? `${Number(appliedCoupon ? appliedCoupon.final_amount : selectedPlan.price).toLocaleString()} VNĐ` : 'Chưa xác định'}
                      </span>
                    </p>
                  </div>
                  {vietqrUnavailable && (
                    <p role="status" className="text-sm text-amber-700 dark:text-amber-200">
                      Kênh thanh toán VietQR chưa được cấu hình. Vui lòng liên hệ quản trị viên.
                    </p>
                  )}
                  <button
                    onClick={() => handleCreateOrder(selectedPlanId)}
                    disabled={loadingOrder || validatingCoupon || !selectedPlan || vietqrUnavailable}
                    className="w-full sm:w-auto px-8 py-3 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white font-black text-sm shadow-md transition-all flex items-center justify-center gap-2 mx-auto cursor-pointer disabled:opacity-50"
                  >
                    {loadingOrder ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <QrCode className="w-4 h-4" />
                    )}
                    <span>{isFreeCheckout ? 'Kích hoạt VIP bằng mã ưu đãi' : 'Tạo mã QR thanh toán ngay'}</span>
                  </button>
                  <p className="text-[11px] text-slate-400">
                    Hỗ trợ quét qua tất cả ứng dụng ngân hàng: Vietcombank, MB, Techcombank, ACB, MoMo...
                  </p>
                </div>
              ) : currentOrder.status === 'COMPLETED' ? (
                <div role="status" className="mx-auto max-w-xl rounded-xl border border-emerald-200 p-6 text-center text-sm font-semibold text-emerald-800 dark:border-emerald-800 dark:text-emerald-200">
                  {currentOrder.plan_name} đã được kích hoạt.
                </div>
              ) : (
                <div className="bg-white rounded-xl border border-[#E7E5E4] shadow-md p-5 sm:p-7">
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                    <div className="lg:col-span-5 flex flex-col items-center justify-center text-center p-4 bg-slate-50 rounded-lg border border-slate-100">
                      <div className="relative p-3 bg-white rounded-lg shadow-xs border border-slate-200">
                        <img
                          src={currentOrder.qr_url}
                          alt="Mã QR Chuyển khoản VietQR"
                          className="w-56 h-56 sm:w-64 sm:h-64 object-contain rounded-xl"
                        />
                        <div className="absolute top-4 right-4 px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-bold shadow-xs">
                          VietQR
                        </div>
                      </div>

                      <div className="mt-3 flex items-center gap-1.5 text-xs text-slate-500">
                        <Clock className="w-3.5 h-3.5 text-amber-500" />
                        {timeLeft > 0 ? <>
                          <span>Tự kiểm tra trong</span>
                          <span className="font-mono font-bold text-amber-600">{formatCountdown(timeLeft)}</span>
                        </> : <span>Đã dừng tự kiểm tra. Bạn vẫn có thể kiểm tra ngay.</span>}
                      </div>

                      <p className="text-[11px] text-slate-400 mt-1 max-w-xs">
                        Mở App Ngân hàng hoặc MoMo &gt; Quét mã QR &gt; Tiền & Nội dung sẽ tự động điền chính xác.
                      </p>
                    </div>

                    <div className="lg:col-span-7 space-y-4">
                      <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                        <div>
                          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                            Đơn hàng
                          </span>
                          <h4 className="text-base font-bold text-slate-900">{currentOrder.plan_name}</h4>
                        </div>
                        <span className="px-2.5 py-1 rounded-md text-xs font-bold bg-amber-50 text-amber-900 border border-amber-200 flex items-center gap-1">
                          <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" /> Đang chờ chuyển khoản
                        </span>
                      </div>

                      <div className="space-y-2.5 text-xs">
                        <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between">
                          <div>
                            <div className="text-[10px] font-bold text-slate-400 uppercase">Ngân hàng thụ hưởng</div>
                            <div className="font-bold text-slate-900">{currentOrder.bank_name} ({currentOrder.bank_code})</div>
                          </div>
                          <Building2 className="w-5 h-5 text-slate-400" />
                        </div>

                        <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between">
                          <div>
                            <div className="text-[10px] font-bold text-slate-400 uppercase">Số tài khoản</div>
                            <div className="font-mono text-sm font-black text-blue-700 tracking-wider">
                              {currentOrder.account_number}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCopy(currentOrder.account_number, 'acc')}
                            className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 font-semibold text-xs hover:bg-slate-100 flex items-center gap-1 cursor-pointer"
                          >
                            {copiedKey === 'acc' ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            <span>{copiedKey === 'acc' ? 'Đã sao chép' : 'Sao chép'}</span>
                          </button>
                        </div>

                        <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between">
                          <div>
                            <div className="text-[10px] font-bold text-slate-400 uppercase">Chủ tài khoản</div>
                            <div className="font-bold text-slate-900 uppercase">{currentOrder.account_name}</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCopy(currentOrder.account_name, 'holder')}
                            className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 font-semibold text-xs hover:bg-slate-100 flex items-center gap-1 cursor-pointer"
                          >
                            {copiedKey === 'holder' ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            <span>{copiedKey === 'holder' ? 'Đã sao chép' : 'Sao chép'}</span>
                          </button>
                        </div>

                        <div className="p-3 rounded-xl bg-amber-50/60 border border-amber-200/80 flex items-center justify-between">
                          <div>
                            <div className="text-[10px] font-bold text-amber-700 uppercase">Số tiền chuyển khoản chính xác</div>
                            <div className="text-base font-black text-amber-950">
                              {currentOrder.formatted_amount}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCopy(String(currentOrder.amount), 'amt')}
                            className="px-2.5 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-900 font-semibold text-xs hover:bg-amber-50 flex items-center gap-1 cursor-pointer"
                          >
                            {copiedKey === 'amt' ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            <span>{copiedKey === 'amt' ? 'Đã sao chép' : 'Sao chép'}</span>
                          </button>
                        </div>

                        <div className="p-3 rounded-xl bg-blue-50/70 border-2 border-blue-300 flex items-center justify-between">
                          <div>
                            <div className="text-[10px] font-bold text-blue-700 uppercase">
                              Nội dung chuyển khoản (Bắt buộc giữ nguyên)
                            </div>
                            <div className="font-mono text-sm font-black text-blue-900 tracking-wider">
                              {currentOrder.transaction_code}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCopy(currentOrder.transaction_code, 'code')}
                            className="px-3 py-1.5 rounded-lg bg-[#1E3A8A] text-white font-bold text-xs hover:bg-[#172554] flex items-center gap-1 shadow-xs cursor-pointer"
                          >
                            {copiedKey === 'code' ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            <span>{copiedKey === 'code' ? 'Đã sao chép' : 'Sao chép'}</span>
                          </button>
                        </div>
                      </div>

                      <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-[11px] space-y-1">
                        <div className="font-bold flex items-center gap-1.5">
                          <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                          <span>Đối soát chuyển khoản tự động</span>
                        </div>
                        <p className="text-rose-700 leading-relaxed pl-5">
                          Giữ đúng số tiền và nội dung <strong>{currentOrder.transaction_code}</strong>. VIP được kích hoạt khi hệ thống nhận được giao dịch khớp từ ngân hàng.
                        </p>
                      </div>

                      <div className="pt-2 flex flex-col sm:flex-row items-center gap-3">
                        <button
                          type="button"
                          onClick={handleCheckNow}
                          disabled={checkingPayment}
                          className="w-full sm:flex-1 py-3 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white font-bold text-xs flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
                        >
                          {checkingPayment ? (
                            <RefreshCw className="w-4 h-4 animate-spin" />
                          ) : (
                            <CheckCircle2 className="w-4 h-4" />
                          )}
                          <span>{checkingPayment ? 'Đang kiểm tra giao dịch (tối đa 30 giây)' : 'Tôi đã chuyển khoản - Kiểm tra ngay'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setCurrentOrder(null);
                            setCheckMessage(null);
                          }}
                          className="w-full sm:w-auto px-4 py-3 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 font-semibold text-xs cursor-pointer transition-colors"
                        >
                          Hủy / Đổi gói khác
                        </button>
                      </div>

                      {checkMessage && (
                        <div role="status" className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium text-center animate-in fade-in">
                          {checkMessage}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-6 border-t border-slate-200">
              <div className="p-4 rounded-xl bg-white border border-slate-200/80 flex items-center gap-3 shadow-2xs">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                  <Zap className="w-5 h-5" />
                </div>
                <div>
                  <h5 className="text-xs font-bold text-slate-900">Kích hoạt tự động 24/7</h5>
                  <p className="text-[11px] text-slate-500">Hệ thống khớp lệnh ngân hàng tức thì</p>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-white border border-slate-200/80 flex items-center gap-3 shadow-2xs">
                <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#1E3A8A] flex items-center justify-center shrink-0">
                  <Shield className="w-5 h-5" />
                </div>
                <div>
                  <h5 className="text-xs font-bold text-slate-900">An toàn tuyệt đối</h5>
                  <p className="text-[11px] text-slate-500">Chuyển khoản trực tiếp tới tài khoản chính chủ</p>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-white border border-slate-200/80 flex items-center gap-3 shadow-2xs">
                <div className="w-10 h-10 rounded-lg bg-[#EEF2FF] text-[#1E3A8A] flex items-center justify-center shrink-0">
                  <Crown className="w-5 h-5" />
                </div>
                <div>
                  <h5 className="text-xs font-bold text-slate-900">Đặc quyền trọn bộ</h5>
                  <p className="text-[11px] text-slate-500">Mở khóa 100% đề thi & tài liệu độc quyền</p>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'history' && (
          <div className="bg-white rounded-xl border border-[#E7E5E4] shadow-sm p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
                  Lịch sử đơn hàng của bạn
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Danh sách các lần đăng ký và trạng thái thanh toán gói VIP
                </p>
              </div>
              <button
                onClick={loadHistory}
                disabled={loadingHistory}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingHistory ? 'animate-spin' : ''}`} />
                <span>Làm mới</span>
              </button>
            </div>

            {loadingHistory ? (
              <div data-testid="payment-history-skeleton" className="p-5 space-y-3 animate-pulse">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-12 rounded-lg bg-stone-100 dark:bg-slate-800/70" />
                ))}
              </div>
            ) : historyOrders.length === 0 ? (
              <div className="p-12 text-center text-xs text-slate-500 space-y-2">
                <p>Bạn chưa có đơn hàng nào.</p>
                <button
                  onClick={() => setActiveTab('checkout')}
                  className="px-4 py-2 rounded-lg bg-amber-500 text-slate-950 font-bold text-xs shadow-2xs cursor-pointer"
                >
                  Xem các gói VIP Pro ngay
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-600">
                  <thead className="bg-slate-50 border-b border-slate-100 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                    <tr>
                      <th className="py-2.5 px-3">Mã đơn</th>
                      <th className="py-2.5 px-3">Gói học</th>
                      <th className="py-2.5 px-3">Số tiền</th>
                      <th className="py-2.5 px-3">Nội dung chuyển</th>
                      <th className="py-2.5 px-3">Thời gian</th>
                      <th className="py-2.5 px-3">Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {historyOrders.map((ord: any) => (
                      <tr key={ord.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-3 font-mono font-bold text-slate-800">#{ord.id}</td>
                        <td className="py-3 px-3 font-bold text-slate-900">{ord.plan_name}</td>
                        <td className="py-3 px-3 font-semibold text-slate-800">{ord.formatted_amount}</td>
                        <td className="py-3 px-3 font-mono text-slate-500 text-[11px]">{ord.transaction_code}</td>
                        <td className="py-3 px-3 text-slate-400 text-[11px]">{ord.created_at}</td>
                        <td className="py-3 px-3">
                          {ord.status === 'COMPLETED' ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" /> Đã kích hoạt
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                              <Clock className="w-3 h-3 text-amber-600" /> Đang chờ
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="mx-auto max-w-7xl px-4 pb-8 sm:px-6"><LegalLinks /></div>
      {isSuccessModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs animate-in fade-in">
          <div className="relative w-full max-w-md bg-white rounded-xl p-6 sm:p-8 text-center shadow-2xl border border-amber-300 space-y-4">
            <div className="w-16 h-16 rounded-xl bg-gradient-to-tr from-amber-500 to-amber-300 text-slate-950 flex items-center justify-center mx-auto shadow-lg shadow-amber-500/30">
              <Crown className="w-8 h-8 fill-slate-950" />
            </div>

            <div>
              <span className="px-3 py-1 rounded-md text-xs font-black uppercase tracking-wider bg-emerald-100 text-emerald-800">
                THANH TOÁN THÀNH CÔNG
              </span>
              <h3 className="text-xl sm:text-2xl font-black text-slate-900 mt-2">
                Chúc mừng bạn đã là VIP Pro!
              </h3>
              <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                Đặc quyền gói <strong>{currentOrder?.plan_name}</strong> đã được kích hoạt trên tài khoản của bạn. Toàn bộ đề thi ETS, tra song ngữ và gia sư AI đã sẵn sàng.
              </p>
            </div>

            <div className="p-3 rounded-lg bg-amber-50/70 border border-amber-200 text-left text-xs text-amber-900 space-y-1">
              <div className="font-bold flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                <span>Bạn có thể bắt đầu ngay:</span>
              </div>
              <ul className="text-[11px] text-amber-800 pl-4 list-disc space-y-0.5">
                <li>Làm trọn vẹn 200 câu các đề thi ETS mới nhất</li>
                <li>Bật chế độ Tra từ song ngữ và ghi chú màu Annotator</li>
                <li>Tối đa 150 lượt AI mỗi 24 giờ, bao gồm Gia sư AI Gemini</li>
              </ul>
            </div>

            <button
              onClick={() => {
                setIsSuccessModalOpen(false);
                onNavigate('/mock-tests');
              }}
              className="w-full py-3 rounded-lg bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-950 font-black text-sm shadow-md transition-all cursor-pointer"
            >
              Vào luyện thi đề VIP ngay
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
