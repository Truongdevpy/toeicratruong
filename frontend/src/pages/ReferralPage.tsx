import React, { useState, useEffect, useRef } from 'react';
import { useSafeTimers } from '../hooks/useSafeTimers';

import {

  Share2,

  Copy,

  Check,

  Coins,

  Crown,

  ArrowRight,

  X,

} from 'lucide-react';

import { api } from '../services/api';

import { useAuth } from '../context/AuthContext';



interface ReferralPageProps {
  onNavigate: (path: string) => void;
  onOpenAuth?: (tab?: 'login' | 'register') => void;
  embedded?: boolean;
}



export const ReferralPage: React.FC<ReferralPageProps> = ({ onNavigate: _onNavigate, onOpenAuth, embedded = false }) => {
  const { setSafeTimeout } = useSafeTimers();

  const { user } = useAuth();



  const [referralData, setReferralData] = useState<any>(null);

  const [_isLoading, setIsLoading] = useState<boolean>(true);

  const [copied, setCopied] = useState<boolean>(false);



  // Payout request modal

  const [isPayoutModalOpen, setIsPayoutModalOpen] = useState<boolean>(false);

  const [payoutAmount, setPayoutAmount] = useState<number>(0);

  const [bankName, setBankName] = useState<string>('MB Bank');

  const [accountNumber, setAccountNumber] = useState<string>('');

  const [accountName, setAccountName] = useState<string>('');

  const [payoutNote, setPayoutNote] = useState<string>('');

  const [isSubmittingPayout, setIsSubmittingPayout] = useState<boolean>(false);

  const [payoutSuccessMsg, setPayoutSuccessMsg] = useState<string>('');

  const [payoutErrorMsg, setPayoutErrorMsg] = useState<string>('');



  const fetchReferralInfo = async () => {

    try {

      const res = await api.getReferralInfo();

      if (res && res.status === 'success') {

        setReferralData(res);

        const avail = Number(res.stats?.available_balance || 0);

        setPayoutAmount(avail > 0 ? Math.max(100000, Math.floor(avail)) : 0);

      }

    } catch (err) {

      console.error('Failed to load referral data:', err);

    } finally {

      setIsLoading(false);

    }

  };



  useEffect(() => {

    if (user) {

      fetchReferralInfo();

    } else {

      setIsLoading(false);

    }

  }, [user]);



  const handleCopyLink = () => {

    if (!referralData?.share_url) return;

    navigator.clipboard.writeText(referralData.share_url);

    setCopied(true);

    setSafeTimeout(() => setCopied(false), 2500);

  };



  const submittingForm = useRef(false);
  const handleSubmitPayout = async (e: React.FormEvent) => {
    if (submittingForm.current) return;

    e.preventDefault();

    if (!bankName.trim() || !accountNumber.trim() || !accountName.trim()) {

      setPayoutErrorMsg('Vui lòng điền đầy đủ thông tin ngân hàng.');

      return;

    }

    if (payoutAmount < 100000) {

      setPayoutErrorMsg('Số tiền rút tối thiểu là 100.000đ.');

      return;

    }



    submittingForm.current = true;
    setIsSubmittingPayout(true);

    setPayoutErrorMsg('');

    setPayoutSuccessMsg('');



    try {

      const res = await api.requestPayout({

        amount: payoutAmount,

        bank_name: bankName.trim(),

        account_number: accountNumber.trim(),

        account_name: accountName.trim().toUpperCase(),

        note: payoutNote.trim(),

      });

      setPayoutSuccessMsg(res?.message || 'Đã gửi yêu cầu rút tiền thành công!');

      setSafeTimeout(() => {

        setIsPayoutModalOpen(false);

        setPayoutSuccessMsg('');

        fetchReferralInfo();

      }, 2000);

    } catch (err: any) {

      setPayoutErrorMsg(err?.message || 'Không thể tạo yêu cầu rút tiền, vui lòng kiểm tra lại.');

    } finally {

      submittingForm.current = false;
      setIsSubmittingPayout(false);

    }

  };



  if (!user) {

    return (

      <div className="min-h-[70vh] flex items-center justify-center p-6">

        <div className="max-w-md w-full bg-white rounded-xl p-8 border border-slate-200/90 shadow-xl text-center space-y-4">

          <div className="w-14 h-14 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center mx-auto border border-amber-200 font-bold text-xl">

            🪙

          </div>

          <div className="space-y-1">

            <h2 className="text-lg font-bold text-slate-900">Vui lòng đăng nhập</h2>

            <p className="text-xs text-slate-500 leading-relaxed">

              Bạn cần đăng nhập để xem liên kết giới thiệu riêng và quản lý ví hoa hồng tích lũy.

            </p>

          </div>

          <button

            type="button"

            onClick={() => onOpenAuth?.('login')}

            className="w-full py-2.5 rounded-lg bg-[#1E3A8A] text-white font-bold text-xs hover:bg-[#172554] shadow-xs cursor-pointer"

          >

            Đăng nhập tài khoản

          </button>

        </div>

      </div>

    );

  }



  const stats = referralData?.stats || {

    clicks_count: 0,

    registered_count: 0,

    vip_buyers_count: 0,

    total_commission: 0,

    formatted_total_commission: '0đ',

    available_balance: 0,

    formatted_available_balance: '0đ',

  };



  const tier = referralData?.tier || {

    tier_name: 'Đồng',

    rate_percent: 10,

  };



  const history = referralData?.history || [];



  const refCode = referralData?.referral_code || `RT${100000 + user.id}`;

  const configuredSiteUrl = String(import.meta.env.VITE_PUBLIC_SITE_URL || '').trim().replace(/\/+$/, '');
  const currentSiteUrl = typeof window !== 'undefined' ? window.location.origin : '';
  const shareUrl = referralData?.share_url || `${configuredSiteUrl || currentSiteUrl || 'https://toeicratruong.top'}/ref/${refCode}`;



  return (

    <div className={embedded ? "font-sans" : "min-h-screen bg-[#FAF9F6] dark:bg-[#0B1120] py-8 px-4 sm:px-6 lg:px-8 font-sans"}>

      <div className="max-w-5xl mx-auto space-y-6">

        {/* Breadcrumb & Title */}

        <div>

          <div className="text-[11px] font-bold text-slate-400 tracking-wider uppercase mb-1">

            TRANG CHỦ / GIỚI THIỆU & HOA HỒNG

          </div>

          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight flex items-center gap-2.5">

            <span className="text-amber-500">♧</span> Giới thiệu & Nhận hoa hồng

          </h1>

          <p className="text-xs sm:text-sm text-slate-500 mt-1">

            Mời bạn bè sử dụng TOEIC Ra Trường AI và nhận hoa hồng cho đơn VIP hợp lệ.

          </p>

        </div>



        {/* Top 2 Cards: Link & Balance (Mockup 06) */}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">

          {/* Card 1: Link giới thiệu */}

          <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200/90 p-6 sm:p-7 shadow-xs space-y-4">

            <div className="flex items-center gap-2">

              <Share2 className="w-4 h-4 text-[#1E3A8A]" />

              <h2 className="text-base font-bold text-slate-900">Link giới thiệu của bạn</h2>

            </div>

            <p className="text-xs text-slate-500">

              Chia sẻ liên kết. Người mua phải là khách hàng hợp lệ và đơn hàng đã qua đối soát.

            </p>



            <div className="flex items-center gap-2 pt-1">

              <input

                type="text"

                readOnly

                value={shareUrl}

                className="w-full h-11 px-4 rounded-lg bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-800 font-medium outline-none select-all"

              />

              <button

                type="button"

                onClick={handleCopyLink}

                className="px-5 h-11 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white font-bold text-xs shrink-0 flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"

              >

                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}

                <span>{copied ? 'Đã chép' : 'Sao chép'}</span>

              </button>

            </div>



            <div className="p-3.5 rounded-lg bg-blue-50/70 border border-blue-200 text-xs text-blue-900 font-medium">

              Mã giới thiệu của bạn: <strong>{refCode}</strong> · Hoa hồng trực tiếp, không có nhiều cấp.

            </div>

          </div>



          {/* Card 2: Hoa hồng có thể rút */}

          <div className="lg:col-span-5 bg-gradient-to-br from-blue-50 to-indigo-50/40 rounded-xl border border-blue-200/80 p-6 sm:p-7 shadow-xs flex flex-col justify-between">

            <div>

              <div className="flex items-center justify-between mb-1">

                <span className="text-[11px] font-bold text-[#1E3A8A] uppercase tracking-wider">

                  HOA HỒNG CÓ THỂ RÚT

                </span>

                <span className="text-2xl">🪙</span>

              </div>

              <div className="text-3xl sm:text-4xl font-black text-[#1E3A8A] dark:text-blue-400 tracking-tight my-1">

                {stats.formatted_available_balance || '0đ'}

              </div>

              <p className="text-xs text-slate-500">Đã qua thời gian đối soát an toàn</p>

            </div>



            <button

              type="button"

              onClick={() => setIsPayoutModalOpen(true)}

              className="w-full mt-4 py-3 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white font-bold text-xs sm:text-sm shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"

            >

              <span>Rút tiền</span>

              <ArrowRight className="w-4 h-4" />

            </button>

          </div>

        </div>



        {/* 4 Stats Cards */}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">

          <div className="bg-white p-5 rounded-xl border border-slate-200/90 shadow-xs space-y-1">

            <span className="text-xs font-bold text-slate-400">Lượt mở link</span>

            <div className="text-2xl font-black text-[#1E3A8A]">{stats.clicks_count}</div>

          </div>

          <div className="bg-white p-5 rounded-xl border border-slate-200/90 shadow-xs space-y-1">

            <span className="text-xs font-bold text-slate-400">Bạn bè đăng ký</span>

            <div className="text-2xl font-black text-[#1E3A8A]">{stats.registered_count}</div>

          </div>

          <div className="bg-white p-5 rounded-xl border border-slate-200/90 shadow-xs space-y-1">

            <span className="text-xs font-bold text-slate-400">Khách đã mua VIP</span>

            <div className="text-2xl font-black text-[#1E3A8A]">{stats.vip_buyers_count}</div>

          </div>

          <div className="bg-white p-5 rounded-xl border border-slate-200/90 shadow-xs space-y-1">

            <span className="text-xs font-bold text-slate-400">Tổng hoa hồng</span>

            <div className="text-2xl font-black text-[#1E3A8A]">{stats.formatted_total_commission}</div>

          </div>

        </div>



        {/* Bottom 2 Cards: Bậc hoa hồng & Lịch sử hoa hồng */}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">

          {/* Bậc hoa hồng */}

          <div className="lg:col-span-6 bg-white rounded-xl border border-slate-200/90 p-6 sm:p-7 shadow-xs space-y-5">

            <div>

              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">

                <Crown className="w-4 h-4 text-amber-500" />

                Bậc nhận hoa hồng

              </h3>

              <p className="text-xs text-slate-500 mt-0.5">

                Tính theo số khách mua VIP hợp lệ do bạn giới thiệu trực tiếp.

              </p>

            </div>



            <div className="grid grid-cols-3 gap-3">

              {[

                { name: 'ĐỒNG', range: '1–4 khách', rate: '10%', color: 'text-amber-700', active: tier.tier_name === 'Đồng' },

                { name: 'BẠC', range: '5–19 khách', rate: '15%', color: 'text-slate-500', active: tier.tier_name === 'Bạc' },

                { name: 'VÀNG', range: 'Từ 20 khách', rate: '20%', color: 'text-amber-500', active: tier.tier_name === 'Vàng' },

              ].map((t) => (

                <div

                  key={t.name}

                  className={`p-4 rounded-xl border text-center transition-all ${

                    t.active

                      ? 'border-[#1E3A8A] bg-blue-50/50 shadow-xs ring-2 ring-blue-500/10'

                      : 'border-slate-200 bg-white'

                  }`}

                >

                  <Crown className={`w-5 h-5 mx-auto mb-1 ${t.color}`} />

                  <div className="text-xs font-black text-slate-900">{t.name}</div>

                  <div className="text-[10px] text-slate-400">{t.range}</div>

                  <div className="text-lg font-black text-[#1E3A8A] mt-1">{t.rate}</div>

                </div>

              ))}

            </div>



            <div className="p-3.5 rounded-lg bg-amber-50/80 border border-amber-200 text-xs text-amber-900">

              Bậc hiện tại: <strong>{tier.tier_name.toUpperCase()} ({tier.rate_percent}%)</strong>. Chỉ thưởng cho giao dịch được xác thực; tự giới thiệu và đơn hoàn tiền không tính.

            </div>

          </div>



          {/* Lịch sử hoa hồng */}

          <div className="lg:col-span-6 bg-white rounded-xl border border-slate-200/90 p-6 sm:p-7 shadow-xs space-y-4">

            <div className="flex items-center justify-between">

              <h3 className="text-base font-bold text-slate-900">▤ Lịch sử hoa hồng</h3>

              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700">

                Tự động đối soát

              </span>

            </div>



            <div className="overflow-x-auto">

              <table className="w-full text-left text-xs">

                <thead>

                  <tr className="border-b border-slate-100 text-[10px] text-slate-400 font-bold uppercase tracking-wider">

                    <th className="pb-2">Ngày</th>

                    <th className="pb-2">Đơn hàng</th>

                    <th className="pb-2">Hoa hồng</th>

                    <th className="pb-2">Trạng thái</th>

                  </tr>

                </thead>

                <tbody className="divide-y divide-slate-100">

                  {history.map((row: any) => (

                    <tr key={row.id}>

                      <td className="py-3 text-slate-500">{row.created_at}</td>

                      <td className="py-3 font-semibold text-slate-800">{row.plan_name}</td>

                      <td className="py-3 font-bold text-emerald-600">{row.formatted_amount}</td>

                      <td className="py-3">

                        <span

                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${

                            row.status === 'approved' || row.status === 'paid'

                              ? 'bg-emerald-50 text-emerald-700'

                              : 'bg-amber-50 text-amber-700'

                          }`}

                        >

                          {row.status_label || (row.status === 'approved' ? 'Đã duyệt' : 'Chờ duyệt')}

                        </span>

                      </td>

                    </tr>

                  ))}

                </tbody>

              </table>

            </div>

          </div>

        </div>



        {/* Payout Modal */}

        {isPayoutModalOpen && (

          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">

            <div className="bg-white w-full max-w-md rounded-xl shadow-2xl border border-slate-100 overflow-hidden">

              <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50">

                <div className="flex items-center gap-2">

                  <Coins className="w-5 h-5 text-amber-500" />

                  <h3 className="font-bold text-slate-900 text-sm">Yêu cầu rút hoa hồng</h3>

                </div>

                <button

                  type="button"

                  onClick={() => setIsPayoutModalOpen(false)}

                  className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600"

                >

                  <X className="w-4 h-4" />

                </button>

              </div>



              <form onSubmit={handleSubmitPayout} className="p-6 space-y-4">

                {payoutErrorMsg && (

                  <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-xs font-semibold">

                    {payoutErrorMsg}

                  </div>

                )}

                {payoutSuccessMsg && (

                  <div className="p-3 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-semibold">

                    {payoutSuccessMsg}

                  </div>

                )}



                <div>

                  <label className="text-xs font-bold text-slate-700 block mb-1">

                    Số tiền rút (VNĐ)

                  </label>

                  <input

                    type="number"

                    min={100000}

                    step={10000}

                    value={payoutAmount}

                    onChange={(e) => setPayoutAmount(Number(e.target.value))}

                    className="w-full h-10 px-3 rounded-lg bg-slate-50 border border-slate-200 text-xs font-bold text-slate-900 focus:bg-white focus:border-[#1E3A8A] outline-none"

                  />

                  <span className="text-[11px] text-slate-400">Tối thiểu: 100.000đ</span>

                </div>



                <div>

                  <label className="text-xs font-bold text-slate-700 block mb-1">

                    Ngân hàng thụ hưởng

                  </label>

                  <input

                    type="text"

                    value={bankName}

                    onChange={(e) => setBankName(e.target.value)}

                    placeholder="MB Bank, Vietcombank, Techcombank..."

                    className="w-full h-10 px-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:bg-white focus:border-[#1E3A8A] outline-none"

                  />

                </div>



                <div>

                  <label className="text-xs font-bold text-slate-700 block mb-1">

                    Số tài khoản ngân hàng

                  </label>

                  <input

                    type="text"

                    value={accountNumber}

                    onChange={(e) => setAccountNumber(e.target.value)}

                    placeholder="Nhập số tài khoản nhận tiền"

                    className="w-full h-10 px-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:bg-white focus:border-[#1E3A8A] outline-none"

                  />

                </div>



                <div>

                  <label className="text-xs font-bold text-slate-700 block mb-1">

                    Họ và tên chủ tài khoản (Viết in hoa không dấu)

                  </label>

                  <input

                    type="text"

                    value={accountName}

                    onChange={(e) => setAccountName(e.target.value.toUpperCase())}

                    placeholder="NGUYEN VAN A"

                    className="w-full h-10 px-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-900 font-semibold uppercase focus:bg-white focus:border-[#1E3A8A] outline-none"

                  />

                </div>



                <div>

                  <label className="text-xs font-bold text-slate-700 block mb-1">

                    Ghi chú (tùy chọn)

                  </label>

                  <input

                    type="text"

                    value={payoutNote}

                    onChange={(e) => setPayoutNote(e.target.value)}

                    placeholder="Rút hoa hồng đợt..."

                    className="w-full h-10 px-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:bg-white focus:border-[#1E3A8A] outline-none"

                  />

                </div>



                <div className="pt-2 flex gap-2">

                  <button

                    type="button"

                    onClick={() => setIsPayoutModalOpen(false)}

                    className="w-1/2 py-2.5 rounded-lg border border-slate-200 text-slate-600 font-bold text-xs"

                  >

                    Hủy

                  </button>

                  <button

                    type="submit"

                    disabled={isSubmittingPayout}

                    className="w-1/2 py-2.5 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white font-bold text-xs shadow-xs disabled:opacity-50"

                  >

                    {isSubmittingPayout ? 'Đang gửi...' : 'Gửi yêu cầu rút'}

                  </button>

                </div>

              </form>

            </div>

          </div>

        )}

      </div>

    </div>

  );

};

