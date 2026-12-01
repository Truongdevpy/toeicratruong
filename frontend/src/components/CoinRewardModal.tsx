import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useSafeTimers } from '../hooks/useSafeTimers';
import {
  X, Coins, Crown, Sparkles, Check, CheckCircle2,
  Calendar, Gift, ArrowRight, ShieldCheck,
  AlertCircle, RefreshCw, Ban
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';

interface CoinRewardModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenAuth?: () => void;
}

interface VipPackage {
  id: string;
  name: string;
  duration_days: number;
  coins_cost: number;
  badge: string;
  popular?: boolean;
  description: string;
  features: string[];
}

interface RewardInfo {
  coins: number;
  is_vip: boolean;
  role: string;
  vip_expires_at?: string;
  remaining_vip_days?: number;
  can_claim_daily: boolean;
  daily_reward_amount: number;
  streak_days: number;
  packages: VipPackage[];
  earn_ways: { action: string; title: string; reward: string; desc: string }[];
  history: {
    id: number;
    amount: number;
    formatted_amount: string;
    balance_after: number;
    action: string;
    description: string;
    created_at: string;
  }[];
}

export const CoinRewardModal: React.FC<CoinRewardModalProps> = ({
  isOpen,
  onClose,
  onOpenAuth,
}) => {
  const { user, learnerDataVersion } = useAuth();
  const { setSafeTimeout } = useSafeTimers();
  const [_loading, setLoading] = useState(false);
  const [rewardData, setRewardData] = useState<RewardInfo | null>(null);
  const [claiming, setClaiming] = useState(false);
  const [redeemingId, setRedeemingId] = useState<string | null>(null);
  const claimingRef = useRef(false);
  const redeemingRef = useRef(false);
  const [toastMessage, setToastMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [activeTab, setActiveTab] = useState<'packages' | 'earn' | 'history'>('packages');

  const userId = user?.id;
  const loadRewards = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    try {
      const data = await api.getMyRewards();
      setRewardData(data);
    } catch (err: any) {
      console.error('Error loading rewards:', err);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (isOpen) {
      loadRewards();
    }
  }, [isOpen, loadRewards, learnerDataVersion]);

  const showToast = (type: 'success' | 'error', text: string) => {
    setToastMessage({ type, text });
    setSafeTimeout(() => {
      setToastMessage(null);
    }, 4500);
  };

  const handleClaimDaily = async () => {
    if (claimingRef.current) return;
    if (!user) {
      onOpenAuth?.();
      return;
    }
    claimingRef.current = true;
    setClaiming(true);
    try {
      const res = await api.claimDailyCoins();
      if (res.status === 'success') {
        setRewardData((previous) => previous ? {
          ...previous, coins: res.new_balance ?? previous.coins, can_claim_daily: false,
        } : previous);
        showToast('success', res.message || 'Điểm danh thành công!');
      } else {
        showToast('error', res.message || 'Bạn đã điểm danh hôm nay rồi.');
      }
    } catch (err: any) {
      showToast('error', err?.message || 'Không thể điểm danh lúc này.');
    } finally {
      claimingRef.current = false;
      setClaiming(false);
    }
  };

  const handleRedeemVip = async (pkg: VipPackage) => {
    if (redeemingRef.current) return;
    if (!user) {
      onOpenAuth?.();
      return;
    }
    const currentCoins = rewardData?.coins ?? (user as any).coins ?? 0;
    if (currentCoins < pkg.coins_cost) {
      showToast('error', `Bạn chưa đủ xu để đổi gói ${pkg.name}. Cần thêm ${pkg.coins_cost - currentCoins} Xu.`);
      return;
    }

    if (!confirm(`Bạn có chắc muốn dùng ${pkg.coins_cost} Xu để kích hoạt ${pkg.name} (${pkg.duration_days} ngày VIP - 100% Không quảng cáo)?`)) {
      return;
    }

    redeemingRef.current = true;
    setRedeemingId(pkg.id);
    try {
      const res = await api.redeemVipWithCoins(pkg.id);
      setRewardData((previous) => previous ? {
        ...previous,
        coins: res.new_balance ?? previous.coins,
        is_vip: res.is_vip ?? previous.is_vip,
        vip_expires_at: res.vip_expires_at ?? previous.vip_expires_at,
        remaining_vip_days: res.remaining_vip_days ?? previous.remaining_vip_days,
      } : previous);
      showToast('success', res.message || `Đã đổi thành công ${pkg.name}!`);
    } catch (err: any) {
      showToast('error', err?.message || 'Không thể đổi gói VIP. Vui lòng thử lại.');
    } finally {
      redeemingRef.current = false;
      setRedeemingId(null);
    }
  };

  if (!isOpen) return null;

  const currentCoins = rewardData?.coins ?? (user as any)?.coins ?? 100;
  const isVip = rewardData?.is_vip ?? user?.is_vip ?? false;
  const remainingDays = rewardData?.remaining_vip_days;
  const vipExpiry = rewardData?.vip_expires_at;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="relative w-full max-w-2xl bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="p-5 sm:p-6 pb-4 bg-amber-50/90 dark:bg-amber-950/30 border-b border-amber-200/70 dark:border-amber-800/50 text-slate-900 dark:text-slate-100 relative shrink-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="absolute top-4 right-4 p-2 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 rounded-lg hover:bg-amber-100/70 dark:hover:bg-amber-900/40 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-2 mb-2 pr-10 flex-wrap">
            <span className="px-2.5 py-0.5 rounded-md bg-[#FEF3C7] dark:bg-amber-900/50 text-[#B45309] dark:text-amber-300 border border-amber-200/80 dark:border-amber-700/60 text-[11px] font-bold tracking-wider uppercase flex items-center gap-1">
              <Sparkles className="w-3 h-3" /> Đổi Xu Lấy VIP
            </span>
            <span className="px-2.5 py-0.5 rounded-md bg-teal-50 dark:bg-teal-950/50 text-[#0F766E] dark:text-teal-300 text-[11px] font-bold border border-teal-200/80 dark:border-teal-800/60">
              100% Không Quảng Cáo
            </span>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mt-2">
            <div>
              <div className="text-xs text-stone-600 dark:text-slate-400 font-medium">Số dư xu của bạn</div>
              <div className="text-3xl sm:text-4xl font-extrabold flex items-center gap-2 tracking-tight text-[#B45309] dark:text-amber-300 tabular-nums">
                <Coins className="w-8 h-8 text-[#B45309] dark:text-amber-300 fill-amber-200 dark:fill-amber-900/60" />
                <span>{currentCoins.toLocaleString()}</span>
                <span className="text-lg font-bold text-[#B45309]/80 dark:text-amber-400">Xu</span>
              </div>
            </div>

            {/* Daily check-in button */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleClaimDaily}
                disabled={Boolean(claiming || (rewardData && !rewardData.can_claim_daily))}
                className={`px-4 py-2.5 rounded-lg font-bold text-xs shadow-sm transition-all flex items-center gap-2 cursor-pointer active:scale-[0.98] ${
                  rewardData && !rewardData.can_claim_daily
                    ? 'bg-stone-100 dark:bg-slate-800 text-stone-600 dark:text-slate-300 border border-stone-200 dark:border-slate-700 cursor-default'
                    : 'bg-[#1E3A8A] hover:bg-[#172554] dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white'
                }`}
              >
                {claiming ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : rewardData && !rewardData.can_claim_daily ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-[#0F766E] dark:text-teal-400" />
                    <span>Đã điểm danh hôm nay</span>
                  </>
                ) : (
                  <>
                    <Calendar className="w-4 h-4 text-white" />
                    <span>Điểm danh nhận +20 Xu</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Current VIP status indicator */}
          <div className="mt-4 pt-3 border-t border-amber-200/70 dark:border-amber-800/40 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-600 dark:text-slate-300">
            <div className="flex items-center gap-1.5 font-medium">
              <Crown className="w-4 h-4 text-[#B45309] dark:text-amber-300 fill-amber-200 dark:fill-amber-900/50" />
              <span>Trạng thái:</span>
              <strong className="text-slate-900 dark:text-white">
                {isVip ? (
                  remainingDays ? `VIP Pro (còn ${remainingDays} ngày)` : 'VIP Pro Trọn Đời'
                ) : (
                  'Tài khoản Thường'
                )}
              </strong>
              {vipExpiry && (
                <span className="text-stone-500 dark:text-slate-400 text-[11px]">(Hạn đến: {vipExpiry})</span>
              )}
            </div>
            {isVip && (
              <span className="text-[11px] font-semibold text-[#0F766E] dark:text-teal-300 flex items-center gap-1 bg-teal-50 dark:bg-teal-950/50 px-2.5 py-0.5 rounded-md border border-teal-200/80 dark:border-teal-800/60">
                <ShieldCheck className="w-3.5 h-3.5 text-[#0F766E] dark:text-teal-400" /> Đang tắt toàn bộ quảng cáo
              </span>
            )}
          </div>
        </div>

        {/* Global Toast */}
        {toastMessage && (
          <div
            className={`p-3 text-xs font-semibold flex items-center justify-between border-b ${
              toastMessage.type === 'success'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-rose-50 text-rose-800 border-rose-200'
            }`}
          >
            <div className="flex items-center gap-2">
              {toastMessage.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span>{toastMessage.text}</span>
            </div>
            <button onClick={() => setToastMessage(null)} className="p-1 text-slate-400 hover:text-slate-600">
              <X className="w-3 h-3" />
            </button>
          </div>
        )}

        {/* Tabs Bar */}
        <div className="flex border-b border-slate-200 bg-slate-50 px-4 sm:px-6 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('packages')}
            className={`py-3 px-4 text-xs font-bold border-b-2 cursor-pointer transition-colors ${
              activeTab === 'packages'
                ? 'border-amber-500 text-amber-700 bg-white'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Đổi Gói VIP (1, 3, 7, 30 ngày)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('earn')}
            className={`py-3 px-4 text-xs font-bold border-b-2 cursor-pointer transition-colors ${
              activeTab === 'earn'
                ? 'border-amber-500 text-amber-700 bg-white'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Cách Tích Thêm Xu
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`py-3 px-4 text-xs font-bold border-b-2 cursor-pointer transition-colors ${
              activeTab === 'history'
                ? 'border-amber-500 text-amber-700 bg-white'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Lịch Sử Tích & Đổi Xu
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-4 flex-1">
          {/* TAB 1: PACKAGES */}
          {activeTab === 'packages' && (
            <div className="space-y-4">
              {/* Highlight AD-FREE Guarantee */}
              <div className="p-3.5 bg-gradient-to-r from-emerald-50 via-teal-50 to-blue-50 border border-emerald-200/90 rounded-lg flex items-start gap-3">
                <div className="p-2 bg-emerald-600 text-white rounded-xl shrink-0 mt-0.5 shadow-xs">
                  <Ban className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-xs font-extrabold text-emerald-950 flex items-center gap-1.5">
                    CAM KẾT ĐẶC QUYỀN VIP: HOÀN TOÀN KHÔNG CÓ QUẢNG CÁO (100% AD-FREE)
                  </h4>
                  <p className="text-[11px] text-emerald-800 mt-0.5 leading-relaxed">
                    Khi kích hoạt VIP (bằng xu hoặc thanh toán), toàn bộ banner, popup quảng cáo và gợi ý gián đoạn đều bị gỡ bỏ 100%. Bạn có không gian học tập tập trung, tra từ điển nhanh và làm đề ETS mượt mà nhất.
                  </p>
                </div>
              </div>

              {/* Grid 4 Packages */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {(rewardData?.packages || []).map((pkg) => {
                  const canAfford = currentCoins >= pkg.coins_cost;
                  const isRedeeming = redeemingId === pkg.id;

                  return (
                    <div
                      key={pkg.id}
                      className={`p-4 rounded-xl border transition-all flex flex-col justify-between relative ${
                        pkg.popular
                          ? 'border-amber-400 bg-gradient-to-b from-amber-50/70 to-white ring-2 ring-amber-400/20 shadow-xs'
                          : 'border-slate-200 bg-white hover:border-amber-300 shadow-2xs'
                      }`}
                    >
                      {pkg.badge && (
                        <span
                          className={`absolute -top-2.5 right-3 px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase shadow-2xs ${
                            pkg.popular
                              ? 'bg-[#FEF3C7] text-[#B45309] border border-[#FDE68A]'
                              : 'bg-[#EEF2FF] text-[#1E3A8A] border border-indigo-200'
                          }`}
                        >
                          {pkg.badge}
                        </span>
                      )}

                      <div>
                        <div className="flex items-center justify-between">
                          <h3 className="font-extrabold text-sm text-slate-900 flex items-center gap-1.5">
                            <Crown className="w-4 h-4 text-amber-500 fill-amber-500" />
                            {pkg.name}
                          </h3>
                        </div>

                        <div className="mt-2 flex items-baseline gap-1.5">
                          <span className="text-2xl font-black text-amber-600">
                            {pkg.coins_cost.toLocaleString()}
                          </span>
                          <span className="text-xs font-bold text-slate-400">Xu</span>
                          <span className="text-[11px] text-slate-500 ml-1">
                            ({pkg.duration_days} ngày)
                          </span>
                        </div>

                        <p className="text-[11px] text-slate-600 mt-1 mb-3">
                          {pkg.description}
                        </p>

                        <div className="space-y-1.5 pt-2 border-t border-slate-100 mb-4">
                          {pkg.features.map((feat, idx) => (
                            <div key={idx} className="flex items-center gap-1.5 text-[11px] text-slate-700">
                              <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                              <span className={feat.includes('Không có') ? 'font-bold text-emerald-700' : ''}>
                                {feat}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleRedeemVip(pkg)}
                        disabled={!canAfford || isRedeeming}
                        className={`w-full py-2.5 rounded-lg font-bold text-xs flex items-center justify-center gap-1.5 transition-all shadow-xs ${
                          isRedeeming
                            ? 'bg-[#1E3A8A]/80 text-white cursor-wait'
                            : canAfford
                            ? 'bg-[#1E3A8A] hover:bg-[#172554] dark:bg-[#5B7CFA] dark:hover:bg-[#4A6CF7] text-white cursor-pointer active:scale-[0.98]'
                            : 'bg-slate-100 text-slate-400 cursor-not-allowed border border-slate-200'
                        }`}
                      >
                        {isRedeeming ? (
                          <>
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            <span>Đang quy đổi...</span>
                          </>
                        ) : canAfford ? (
                          <>
                            <span>Đổi ngay gói này</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </>
                        ) : (
                          <>
                            <span>Cần thêm {pkg.coins_cost - currentCoins} Xu</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 2: HOW TO EARN */}
          {activeTab === 'earn' && (
            <div className="space-y-3">
              <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-900 font-medium">
                💡 <strong>Mẹo tích xu nhanh:</strong> Điểm danh liên tục mỗi ngày để duy trì Streak và làm đầy đủ các bài thi thử. Xu sẽ được cộng tự động vào tài khoản ngay sau khi hoàn thành!
              </div>

              <div className="space-y-2">
                {(rewardData?.earn_ways || []).map((way, idx) => (
                  <div
                    key={idx}
                    className="p-3.5 rounded-lg border border-slate-200 bg-white hover:border-amber-300 transition-all flex items-center justify-between gap-3 shadow-2xs"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 font-bold shrink-0">
                        <Gift className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="text-xs font-bold text-slate-900">{way.title}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{way.desc}</div>
                      </div>
                    </div>
                    <span className="px-3 py-1 bg-amber-100 text-amber-800 rounded-xl font-extrabold text-xs shrink-0 border border-amber-200">
                      {way.reward}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 3: HISTORY */}
          {activeTab === 'history' && (
            <div className="space-y-2">
              {(!rewardData?.history || rewardData.history.length === 0) ? (
                <div className="py-12 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
                  Chưa có giao dịch xu nào. Hãy điểm danh hoặc làm bài tập để nhận xu thưởng đầu tiên!
                </div>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden bg-white">
                  {rewardData.history.map((tx) => (
                    <div key={tx.id} className="p-3 sm:p-3.5 flex items-center justify-between gap-3 text-xs">
                      <div>
                        <div className="font-semibold text-slate-800">{tx.description}</div>
                        <div className="text-[10px] text-slate-400 mt-0.5">{tx.created_at}</div>
                      </div>
                      <div className="text-right shrink-0">
                        <div
                          className={`font-extrabold text-xs ${
                            tx.amount > 0 ? 'text-emerald-600' : 'text-rose-600'
                          }`}
                        >
                          {tx.formatted_amount}
                        </div>
                        <div className="text-[10px] text-slate-400">Số dư: {tx.balance_after} Xu</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 sm:p-5 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500 shrink-0">
          <span className="flex items-center gap-1.5 font-medium">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            Hệ thống quy đổi minh bạch, 100% tự động & chuẩn xác
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold cursor-pointer transition-colors"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};
