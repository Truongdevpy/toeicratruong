import React, { useState, useEffect, useRef } from 'react';
import { useSafeTimers } from '../hooks/useSafeTimers';
import {
  Building2,
  Save,
  RefreshCw,
  CheckCircle2,
  Eye,
  EyeOff,
  Copy,
  Check,
  Zap,
  Play,
  History as HistoryIcon
} from 'lucide-react';
import { api } from '../services/api';
import { backendUrl } from '../services/backendUrl';
import { clearSwrCache, getSwrCache, setSwrCache } from '../utils/swrCache';
import { Pagination } from './common/Pagination';

export interface BankingConfig {
  enabled: boolean;
  api_type: string;
  bank_name: string;
  bank_code: string;
  bank_bin: string;
  account_number: string;
  account_name: string;
  content_prefix: string;
  vietqr_template: string;
  token?: string;
  thueapi_url_template?: string;
  history_poll_seconds?: number | null;
  has_token?: boolean;
  token_masked?: string;
  webhook_secret?: string;
  has_webhook_secret?: boolean;
  webhook_secret_masked?: string;
  vietqr_preview_url?: string;
  bank_transfer_webhook_url?: string;
}

export function AdminBankingCard({ section = 'all' }: { section?: 'config' | 'transactions' | 'all' } = {}) {
  const { setSafeTimeout } = useSafeTimers();
  const [config, setConfig] = useState<BankingConfig>({
    enabled: true,
    api_type: 'thueapi',
    bank_name: 'MB Bank',
    bank_code: 'MBBANK',
    bank_bin: '970422',
    account_number: '',
    account_name: '',
    content_prefix: 'TOEIC',
    vietqr_template: 'compact2',
    token: '',
    has_token: false,
    webhook_secret: '',
    has_webhook_secret: false,
  });

  const [bankDirectory, setBankDirectory] = useState<any[]>([]);
  const webhookUrl = config.bank_transfer_webhook_url || new URL(backendUrl('/api/payments/webhook/bank-transfer'), window.location.origin).href;
  const [stats, setStats] = useState<any>(() => getSwrCache<any>('admin:banking:stats'));
  const [transactions, setTransactions] = useState<any[]>([]);
  const [transactionPage, setTransactionPage] = useState(1);
  const [transactionSize, setTransactionSize] = useState(12);
  const [transactionStatusFilter, setTransactionStatusFilter] = useState('all');
  const [transactionTotal, setTransactionTotal] = useState(0);

  const listRequestId = useRef(0);
  const firstListEffect = useRef(true);
  const [loading, setLoading] = useState<boolean>(() => !getSwrCache<any>('admin:banking:stats'));
  const [saving, setSaving] = useState<boolean>(false);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [approving, setApproving] = useState(false);
  const [testingFetch, setTestingFetch] = useState<boolean>(false);
  const [testModalData, setTestModalData] = useState<any | null>(null);
  const [showToken, setShowToken] = useState<boolean>(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);



  const showToast = (msg: string) => {
    setToastMessage(msg);
    setSafeTimeout(() => setToastMessage(null), 3500);
  };

  const loadAllData = async () => {
    setLoading(true);
    try {
      const [cfgSettled, statsSettled, txsSettled] = await Promise.allSettled([
        api.getAdminBankingConfig(),
        api.getAdminBankingStats(),
        api.getAdminBankingTransactions(transactionSize, transactionPage, transactionStatusFilter)
      ]);
      const cfgRes = cfgSettled.status === 'fulfilled' ? cfgSettled.value : null;
      const statsRes = statsSettled.status === 'fulfilled' ? statsSettled.value : null;
      const txsRes = txsSettled.status === 'fulfilled' ? txsSettled.value : null;

      if (cfgRes && cfgRes.config) {
        setConfig(cfgRes.config);
      }
      if (cfgRes && cfgRes.bank_directory) {
        setBankDirectory(cfgRes.bank_directory);
      }
      if (statsRes) {
        setStats(statsRes);
        setSwrCache('admin:banking:stats', statsRes);
      }
      if (txsRes && txsRes.transactions) {
        setTransactions(txsRes.transactions);
        setTransactionTotal(txsRes.total ?? txsRes.transactions.length);
      }

    } catch (err) {
      console.error('Failed to load banking data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAllData();
  }, []);
  useEffect(() => {
    if (firstListEffect.current) { firstListEffect.current = false; return; }
    let active = true;
    const identity = ++listRequestId.current;
    api.getAdminBankingTransactions(transactionSize, transactionPage, transactionStatusFilter)
      .then((txs) => {
        if (!active || identity !== listRequestId.current) return;
        setTransactions(txs.transactions ?? []);
        setTransactionTotal(txs.total ?? txs.transactions?.length ?? 0);
      })
      .catch(() => {
        if (active && identity === listRequestId.current) showToast('Không tải được danh sách. Vui lòng thử lại.');
      });
    return () => { active = false; };
  }, [transactionPage, transactionSize, transactionStatusFilter]);

  const handleSelectBankPreset = (bankCode: string) => {
    const found = bankDirectory.find((b: any) => b.code === bankCode);
    if (found) {
      setConfig((prev: BankingConfig) => ({
        ...prev,
        bank_name: found.name,
        bank_code: found.code,
        bank_bin: found.bin
      }));
    }
  };

  const handleSaveConfig = async () => {
    setSaving(true);
    try {
      const res = await api.updateAdminBankingConfig(config);
      if (res && res.config) {
        setConfig(res.config);
      }
      showToast('Đã lưu cấu hình ngân hàng & VietQR thành công!');
      // Reload stats & preview
      loadAllData();
    } catch (err: any) {
      alert(err.message || 'Lỗi khi lưu cấu hình.');
    } finally {
      setSaving(false);
    }
  };

  const handleSyncBanking = async () => {
    setSyncing(true);
    try {
      const res = await api.syncAdminBanking();
      clearSwrCache('admin:revenue:');
      clearSwrCache('admin:control:dashboard:');
      showToast(res.message || (res.status === 'ok' ? 'Đã đồng bộ giao dịch.' : 'Không thể đồng bộ giao dịch.'));
      loadAllData();
    } catch (err: any) {
      alert(err.message || 'Lỗi khi đồng bộ ngân hàng.');
    } finally {
      setSyncing(false);
    }
  };

  const handleTestFetch = async () => {
    setTestingFetch(true);
    try {
      const res = await api.testAdminBankingFetch(config);
      setTestModalData(res);
    } catch (err: any) {
      setTestModalData({
        success: false,
        error: err.message || 'Không thể kết nối đến API ngân hàng.'
      });
    } finally {
      setTestingFetch(false);
    }
  };

  const approveReceipt = async (paymentId: number, receiptId: number) => {
    if (approving || !window.confirm(`Xác nhận thanh toán và kích hoạt VIP cho đơn #${paymentId}?`)) return;
    setApproving(true);
    try {
      await api.adminApprovePayment(paymentId, receiptId);
      clearSwrCache('admin:revenue:');
      clearSwrCache('admin:control:dashboard:');
      showToast('Đã đối soát giao dịch và duyệt đơn.');
      await loadAllData();
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Không thể duyệt giao dịch.');
    } finally {
      setApproving(false);
    }
  };

  const renderReceiptApproval = (tx: { can_approve: boolean; payment_id: number; id: number }) => tx.can_approve && (
    <button type="button" disabled={approving} onClick={() => void approveReceipt(tx.payment_id, tx.id)}
      className="mt-1 rounded-md border border-[#E7E5E4] px-2 py-1 text-[11px] font-semibold text-[#1E3A8A] dark:border-slate-700 dark:text-indigo-300 disabled:opacity-50">
      Duyệt giao dịch
    </button>
  );

  const handleCopy = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setSafeTimeout(() => setCopiedKey(null), 2000);
  };

  const previewQrUrl = `https://img.vietqr.io/image/${config.bank_code}-${config.account_number}-${config.vietqr_template || 'compact2'}.png?amount=499000&addInfo=${encodeURIComponent(config.content_prefix + ' DEMO123')}&accountName=${encodeURIComponent(config.account_name)}`;
  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 px-4 py-3 rounded-xl bg-slate-900 text-white text-xs font-bold shadow-2xl border border-slate-700 flex items-center gap-2 animate-in fade-in slide-in-from-bottom-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {section !== 'transactions' && (
        <>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
            <Building2 className="w-4 h-4 text-blue-600" />
            <span>Cấu hình Ngân hàng, VietQR & Tự động duyệt thanh toán</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Tự động tạo mã QR VietQR Napas247, đọc biến động số dư và kích hoạt VIP Pro khi nội dung chuyển khoản trùng khớp
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleTestFetch}
            disabled={testingFetch}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 cursor-pointer transition-colors"
          >
            <Play className={`w-3.5 h-3.5 ${testingFetch ? 'animate-spin' : ''}`} />
            <span>Kiểm tra kết nối</span>
          </button>

          <button
            type="button"
            onClick={handleSyncBanking}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 cursor-pointer transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>Đồng bộ ngay</span>
          </button>

          <button
            type="button"
            onClick={handleSaveConfig}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-bold text-white bg-[#1E3A8A] hover:bg-[#172554] shadow-xs cursor-pointer transition-colors"
          >
            <Save className={`w-3.5 h-3.5 ${saving ? 'animate-spin' : ''}`} />
            <span>Lưu cấu hình</span>
          </button>
        </div>
      </div>

      {/* Metrics Bar */}
      {loading && !stats ? (
        <div data-testid="admin-banking-stats-skeleton" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5 animate-pulse">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="p-3.5 rounded-lg bg-white dark:bg-[#131C31] border border-[#E7E5E4] dark:border-slate-800 space-y-2">
              <div className="h-3 w-24 rounded bg-stone-200 dark:bg-slate-800" />
              <div className="h-6 w-16 rounded bg-stone-200 dark:bg-slate-800" />
              <div className="h-2.5 w-28 rounded bg-stone-100 dark:bg-slate-800/70" />
            </div>
          ))}
        </div>
      ) : (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        <div className="p-3.5 rounded-lg bg-white border border-slate-200/80 shadow-2xs">
          <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Tổng GD Ngân hàng</div>
          <div className="text-xl font-black text-slate-900 mt-1">
            {stats?.total_bank_transactions || 0}
          </div>
          <div className="text-[10px] text-slate-400">Giao dịch thu thập được</div>
        </div>

        <div className="p-3.5 rounded-lg bg-white border border-slate-200/80 shadow-2xs">
          <div className="text-[11px] font-bold text-emerald-600 uppercase tracking-wider">Đã khớp VIP Pro</div>
          <div className="text-xl font-black text-emerald-600 mt-1">
            {stats?.credited_bank_transactions || 0}
          </div>
          <div className="text-[10px] text-emerald-600">Khớp nội dung & kích hoạt</div>
        </div>

        <div className="p-3.5 rounded-lg bg-white border border-slate-200/80 shadow-2xs">
          <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Giao dịch bỏ qua</div>
          <div className="text-xl font-black text-slate-600 mt-1">
            {stats?.ignored_bank_transactions || 0}
          </div>
          <div className="text-[10px] text-slate-400">Không khớp mã hoặc thiếu tiền</div>
        </div>

        <div className="p-3.5 rounded-lg bg-white border border-slate-200/80 shadow-2xs">
          <div className="text-[11px] font-bold text-blue-600 uppercase tracking-wider">Doanh thu thực tế</div>
          <div className="text-xl font-black text-blue-700 mt-1">
            {Number(stats?.total_revenue || 0).toLocaleString()} <span className="text-xs font-normal">đ</span>
          </div>
          <div className="text-[10px] text-blue-600">Đơn hàng hoàn tất</div>
        </div>

        <div className="p-3.5 rounded-lg bg-white border border-slate-200/80 shadow-2xs">
          <div className="text-[11px] font-bold text-amber-600 uppercase tracking-wider">Đơn chờ duyệt</div>
          <div className="text-xl font-black text-amber-600 mt-1">
            {stats?.pending_orders || 0}
          </div>
          <div className="text-[10px] text-amber-600">Có thể duyệt tay thủ công</div>
        </div>
      </div>
      )}

      {/* Main Settings Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Form Settings (8 Cols) */}
        <div className="lg:col-span-8 bg-white rounded-xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
              Thông tin tài khoản thụ hưởng & Kết nối
            </h4>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={config.enabled}
                onChange={(e) => setConfig({ ...config, enabled: e.target.checked })}
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-slate-200 peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-500"></div>
              <span className="text-xs font-bold text-slate-700">
                {config.enabled ? 'Đang bật đối soát tự động' : 'Chỉ duyệt thủ công'}
              </span>
            </label>
          </div>

          {/* Quick Bank Presets */}
          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
              Chọn nhanh ngân hàng hỗ trợ VietQR
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {bankDirectory.slice(0, 8).map((b: any) => (
                <button
                  key={b.code}
                  type="button"
                  onClick={() => handleSelectBankPreset(b.code)}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold text-left transition-all cursor-pointer ${
                    config.bank_code === b.code
                      ? 'border-blue-500 bg-blue-50 text-blue-700 font-bold'
                      : 'border-slate-200 hover:border-slate-300 text-slate-700 bg-slate-50/50'
                  }`}
                >
                  <div className="truncate">{b.short_name}</div>
                  <div className="text-[10px] text-slate-400 font-mono">{b.code}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Tên ngân hàng</label>
              <input
                type="text"
                value={config.bank_name}
                onChange={(e) => setConfig({ ...config, bank_name: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-hidden font-medium"
                placeholder="MB Bank"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Mã ngân hàng (Bank Code / BIN)</label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={config.bank_code}
                  onChange={(e) => setConfig({ ...config, bank_code: e.target.value.toUpperCase() })}
                  className="px-3 py-2 rounded-lg border border-slate-200 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-hidden font-mono font-bold"
                  placeholder="MBBANK"
                />
                <input
                  type="text"
                  value={config.bank_bin}
                  onChange={(e) => setConfig({ ...config, bank_bin: e.target.value })}
                  className="px-3 py-2 rounded-lg border border-slate-200 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-hidden font-mono"
                  placeholder="970422"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Số tài khoản nhận tiền</label>
              <input
                type="text"
                value={config.account_number}
                onChange={(e) => setConfig({ ...config, account_number: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-hidden font-mono font-bold text-blue-700"
                placeholder="Ví dụ: 0868133346"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Tên chủ tài khoản (In hoa không dấu)</label>
              <input
                type="text"
                value={config.account_name}
                onChange={(e) => setConfig({ ...config, account_name: e.target.value.toUpperCase() })}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-hidden font-bold"
                placeholder="NGUYEN THE TRUONG"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Tiền tố nội dung chuyển khoản</label>
              <input
                type="text"
                value={config.content_prefix}
                onChange={(e) => setConfig({ ...config, content_prefix: e.target.value.toUpperCase() })}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-hidden font-mono font-black text-amber-700"
                placeholder="TOEIC"
              />
              <p className="text-[10px] text-slate-400 mt-0.5">Hệ thống tạo mã memo dạng: {config.content_prefix || 'TOEIC'} &lt;USER_ID&gt; &lt;MÃ_ĐƠN&gt;</p>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Mẫu giao diện VietQR</label>
              <select
                value={config.vietqr_template}
                onChange={(e) => setConfig({ ...config, vietqr_template: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-hidden bg-white"
              >
                <option value="compact2">Compact 2 (Chuẩn có khung tiền)</option>
                <option value="compact">Compact (Đơn giản)</option>
                <option value="qr_only">QR Only (Chỉ mã QR thuần)</option>
              </select>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 space-y-3">
            <h5 className="text-[11px] font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5 text-amber-500" />
              <span>Phương thức kết nối tự động</span>
            </h5>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Loại API đồng bộ</label>
                <select
                  value={config.api_type}
                  onChange={(e) => setConfig({ ...config, api_type: e.target.value, token: '', has_token: undefined })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-hidden bg-white font-medium"
                >
                  <option value="thueapi">ThueAPI MBBank (Đọc lịch sử giao dịch qua API Token)</option>
                  <option value="thueapi_techcombank">ThueAPI Techcombank</option>
                  <option value="thueapi_vietinbank">ThueAPI VietinBank (Đọc lịch sử giao dịch qua API Token)</option>
                  <option value="mbbank_internal">API nội bộ MBBank</option>
                  <option value="webhook">Webhook SePay / Casso (Nhận thông báo tức thì)</option>
                </select>
              </div>

              {config.api_type !== 'mbbank_internal' && config.api_type !== 'webhook' && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    API Token ngân hàng
                  </label>
                  <div className="relative">
                    <input
                      type={showToken ? 'text' : 'password'}
                      value={config.token || ''}
                      onChange={(e) => setConfig({ ...config, token: e.target.value })}
                      placeholder={config.has_token ? '•••••••• (Đã cấu hình token)' : 'Nhập API Token của tài khoản nhận tiền'}
                      className="w-full pl-3 pr-9 py-2 rounded-lg border border-slate-200 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-hidden font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setShowToken(!showToken)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {['thueapi_techcombank', 'thueapi_vietinbank'].includes(config.api_type) && (
              <div>
                <label htmlFor="bank-history-poll-seconds" className="block text-xs font-bold text-slate-700 mb-1">Chu kỳ quét giao dịch (giây)</label>
                <input
                  id="bank-history-poll-seconds"
                  type="number"
                  min={15}
                  max={300}
                  step={1}
                  value={config.history_poll_seconds ?? ''}
                  placeholder={config.api_type === 'thueapi_techcombank' ? '15' : '30'}
                  onChange={(e) => setConfig({ ...config, history_poll_seconds: e.target.value === '' ? null : Number(e.target.value) })}
                  className="w-full sm:w-44 px-3 py-2 rounded-lg border border-slate-200 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                />
                <p className="mt-1 text-xs text-slate-500">Từ 15 đến 300 giây. Tự quét khi bật đối soát và có đơn chờ thanh toán.</p>
              </div>
            )}

            {config.api_type === 'thueapi_techcombank' && config.bank_code !== 'TCB' && (
              <p className="text-xs text-amber-800">Chọn Techcombank làm ngân hàng nhận tiền VietQR.</p>
            )}

            {config.api_type === 'thueapi' && config.bank_code !== 'MBBANK' && (
              <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                Kết nối này đọc lịch sử MBBank. Chọn loại ThueAPI tương ứng với ngân hàng nhận tiền.
              </p>
            )}
            {config.api_type === 'thueapi_vietinbank' && (
              <div>
                <label htmlFor="thueapi-vietinbank-history-url" className="block text-xs font-bold text-slate-700 mb-1">URL lịch sử VietinBank</label>
                <input
                  id="thueapi-vietinbank-history-url"
                  type="text"
                  placeholder="https://thueapi.pro/…/{token}"
                  value={config.thueapi_url_template || ''}
                  onChange={(e) => setConfig({ ...config, thueapi_url_template: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:ring-2 focus:ring-blue-500 focus:outline-hidden font-mono"
                />
                <p className="mt-1 text-xs text-slate-500">
                  Lấy URL lịch sử từ dashboard ThueAPI, thay phần token bằng {'{token}'} rồi nhập token ở ô riêng. Lưu cấu hình trước khi đồng bộ.
                </p>
              </div>
            )}

            {config.api_type === 'mbbank_internal' && (
              <p className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900">
                Phiên MBBank được cấu hình trên máy chủ. Dùng số tài khoản nhận tiền ở trên để đọc giao dịch.
              </p>
            )}

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-[11px] text-slate-600 space-y-1">
              <div className="font-bold text-slate-800">Endpoint nhận giao dịch SePay / Casso</div>
              <p>Đặt BANK_WEBHOOK_SECRET trên máy chủ. Chọn Webhook và bật đối soát tự động để tự động duyệt.</p>
              <div className="flex items-center gap-2 font-mono text-[10px] text-blue-700 bg-white p-2 rounded-lg border border-slate-200">
                <span className="flex-1 truncate">{webhookUrl}</span>
                <button
                  type="button"
                  onClick={() => handleCopy(webhookUrl, 'wh')}
                  className="p-1 hover:bg-slate-100 rounded text-slate-500"
                >
                  {copiedKey === 'wh' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Live VietQR Preview (4 Cols) */}
        <div className="lg:col-span-4 bg-white rounded-xl border border-slate-200/90 shadow-xs p-5 flex flex-col justify-between items-center text-center">
          <div className="w-full">
            <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2">
              Xem trước mã VietQR học viên sẽ quét
            </div>
            <div className="p-3 bg-slate-50 rounded-lg border border-slate-100 mb-3 flex items-center justify-center">
              <img
                src={previewQrUrl}
                alt="Xem trước VietQR"
                className="w-48 h-48 object-contain rounded-xl shadow-xs bg-white p-2 border border-slate-200"
              />
            </div>
            <div className="text-xs space-y-1 text-slate-600">
              <div className="font-bold text-slate-900">{config.bank_name}</div>
              <div className="font-mono text-blue-700 font-bold">{config.account_number}</div>
              <div className="font-semibold text-slate-800">{config.account_name}</div>
              <div className="font-mono text-amber-700 font-bold text-[11px] bg-amber-50 p-1 rounded-md">
                Nội dung mẫu: {config.content_prefix || 'TOEIC'} DEMO123
              </div>
            </div>
          </div>

          <div className="w-full pt-4 mt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={handleSaveConfig}
              disabled={saving}
              className="w-full py-2.5 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white font-bold text-xs shadow-xs transition-colors cursor-pointer"
            >
              {saving ? 'Đang lưu cấu hình...' : 'Lưu cấu hình ngân hàng'}
            </button>
          </div>
        </div>
      </div>
        </>
      )}

      {section !== 'config' && (
        <>
          {/* Bank Transaction Logs */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-[#E7E5E4] dark:border-slate-800 shadow-xs p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <HistoryIcon className="w-4 h-4 text-[#1E3A8A] dark:text-indigo-400" />
                  <span>Lịch sử giao dịch ngân hàng</span>
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Giao dịch thực tế nhận được từ tài khoản ngân hàng và kết quả đối soát tự động của hệ thống
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={handleSyncBanking}
                  disabled={syncing}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 cursor-pointer transition-colors whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                  <span>Đồng bộ ngay</span>
                </button>
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap">
                  Trạng thái
                  <select
                    aria-label="Lọc giao dịch theo trạng thái"
                    value={transactionStatusFilter}
                    onChange={(event) => { setTransactionStatusFilter(event.target.value); setTransactionPage(1); }}
                    className="rounded-lg border border-[#E7E5E4] dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-slate-800 dark:text-slate-100"
                  >
                    <option value="all">Tất cả</option>
                    <option value="PENDING">Chờ xử lý</option>
                    <option value="NEEDS_REVIEW">Cần đối soát</option>
                    <option value="PROCESSED">Đã khớp</option>
                    <option value="IGNORED">Bỏ qua</option>
                    <option value="FAILED">Lỗi</option>
                  </select>
                </label>
              </div>
            </div>

            {transactions.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                Chưa có bản ghi giao dịch ngân hàng nào được ghi nhận.
              </div>
            ) : (
              <>
                {/* Mobile Card List (< 768px) */}
                <div data-testid="admin-banking-tx-mobile-list" className="block md:hidden space-y-3">
                  {transactions.map((tx: any) => (
                    <article key={tx.id} className="rounded-lg border border-[#E7E5E4] dark:border-slate-800 bg-[#FAF9F6] dark:bg-slate-800/50 p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-mono text-xs font-bold text-slate-900 dark:text-white break-all">{tx.bank_transaction_id}</span>
                          <div className="text-[11px] font-semibold text-[#1E3A8A] dark:text-indigo-300 mt-0.5">{tx.provider}</div>
                        </div>
                        <span className="font-black text-sm text-slate-900 dark:text-white whitespace-nowrap tabular-nums">
                          {tx.formatted_amount}
                        </span>
                      </div>
                      <p className="font-mono text-[11px] text-slate-700 dark:text-slate-300 break-words bg-white dark:bg-slate-900/70 rounded-lg p-2 border border-[#E7E5E4] dark:border-slate-700">
                        {tx.content}
                      </p>
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">{tx.created_at}</span>
                        {tx.status === 'PROCESSED' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap shrink-0">
                            <Check className="w-3 h-3 text-emerald-600" /> Đã khớp VIP Pro
                          </span>
                        ) : tx.status === 'IGNORED' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[10px] font-medium bg-slate-100 text-slate-600 whitespace-nowrap shrink-0" title={tx.error_message}>
                            Bỏ qua
                          </span>
                        ) : tx.status === 'NEEDS_REVIEW' ? (
                          <span className="rounded-md px-2.5 py-0.5 text-[10px] font-bold bg-amber-50 text-amber-700">
                            Cần đối soát
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-amber-700 whitespace-nowrap shrink-0">
                            Chờ duyệt
                          </span>
                        )}
                      </div>
                      {tx.status === 'NEEDS_REVIEW' && (
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          {tx.payment_id && `Đơn #${tx.payment_id} · `}{tx.error_message}
                        </p>
                      )}
                      {renderReceiptApproval(tx)}
                    </article>
                  ))}
                </div>

                {/* Tablet & Desktop Table (>= 768px) */}
                <div className="hidden md:block w-full overflow-x-auto">
                  <table className="w-full min-w-[760px] text-left text-xs text-slate-600 dark:text-slate-300">
                    <thead className="bg-[#FAF9F6] dark:bg-slate-800/70 border-b border-[#E7E5E4] dark:border-slate-800 text-[11px] font-bold text-slate-500 dark:text-slate-300 uppercase tracking-wider">
                      <tr>
                        <th className="py-2.5 px-3 whitespace-nowrap">Mã GD Bank</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">Ngân hàng</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">Số tiền</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">Nội dung chuyển khoản</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">Thời gian</th>
                        <th className="py-2.5 px-3 pr-4 whitespace-nowrap">Kết quả đối soát</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {transactions.map((tx: any) => (
                        <tr key={tx.id} className="hover:bg-[#FAF9F6]/70 dark:hover:bg-slate-800/40">
                          <td className="py-2.5 px-3 font-mono font-bold text-slate-800 dark:text-slate-100 whitespace-nowrap">{tx.bank_transaction_id}</td>
                          <td className="py-2.5 px-3 font-bold text-[#1E3A8A] dark:text-indigo-300 whitespace-nowrap">{tx.provider}</td>
                          <td className="py-2.5 px-3 font-black text-slate-900 dark:text-white whitespace-nowrap tabular-nums">{tx.formatted_amount}</td>
                          <td className="py-2.5 px-3 font-mono text-[11px] text-slate-800 dark:text-slate-200 max-w-xs truncate" title={tx.content}>
                            {tx.content}
                          </td>
                          <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400 text-[11px] whitespace-nowrap">{tx.created_at}</td>
                          <td className="py-2.5 px-3 pr-4 whitespace-nowrap">
                            {tx.status === 'PROCESSED' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
                                <Check className="w-3 h-3 text-emerald-600" /> Đã khớp VIP Pro
                              </span>
                            ) : tx.status === 'IGNORED' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-slate-100 text-slate-600 whitespace-nowrap" title={tx.error_message}>
                                Bỏ qua
                              </span>
                            ) : tx.status === 'NEEDS_REVIEW' ? (
                              <div className="whitespace-normal max-w-xs">
                                <span className="inline-block rounded-md px-2 py-0.5 text-[10px] font-bold bg-amber-50 text-amber-700">
                                  Cần đối soát
                                </span>
                                <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
                                  {tx.payment_id && `Đơn #${tx.payment_id} · `}{tx.error_message}
                                </p>
                                {renderReceiptApproval(tx)}
                              </div>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-amber-700 whitespace-nowrap">
                                Chờ duyệt
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>

          <Pagination currentPage={transactionPage} totalPages={Math.max(1, Math.ceil(transactionTotal / transactionSize))} totalItems={transactionTotal} pageSize={transactionSize} onPageChange={setTransactionPage} pageSizeOptions={[6, 12, 30, 60]} onPageSizeChange={size => { if (typeof size === 'number') { setTransactionSize(size); setTransactionPage(1); } }} itemLabel="giao dịch" />
        </>
      )}
      {/* Test Connection Modal */}
      {testModalData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in">
          <div className="relative w-full max-w-xl bg-white rounded-xl p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 shrink-0">
              <div className="flex items-center gap-2">
                <span className={`w-3 h-3 rounded-full ${testModalData.success ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                <h4 className="text-sm font-bold text-slate-900">Kết quả kiểm tra kết nối API Ngân hàng</h4>
              </div>
              <button
                type="button"
                onClick={() => setTestModalData(null)}
                className="text-slate-400 hover:text-slate-600 text-sm font-bold p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="overflow-y-auto flex-1 space-y-3 text-xs">
              <div className={`p-3 rounded-xl border ${
                testModalData.success
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}>
                {testModalData.message || testModalData.error}
              </div>

              {testModalData.transactions && testModalData.transactions.length > 0 && (
                <div>
                  <div className="font-bold text-slate-800 mb-2">
                    Các giao dịch ngân hàng đọc được gần đây ({testModalData.transactions.length}):
                  </div>
                  <div className="space-y-2">
                    {testModalData.transactions.map((it: any, idx: number) => (
                      <div key={idx} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 font-mono text-[11px] space-y-0.5">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-blue-700">Mã: {it.transaction_id}</span>
                          <span className="font-bold text-emerald-700">+{Number(it.amount).toLocaleString()} đ</span>
                        </div>
                        <div className="text-slate-700">{it.content}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-slate-100 flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => setTestModalData(null)}
                className="px-4 py-2 rounded-lg bg-slate-900 text-white font-bold text-xs cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
