import { ApiRequestError, requestApi } from '../services/apiRequest';
import React, { useState } from 'react';
import { Bell, Building2, KeyRound, History, ChevronRight, ArrowLeft, Download } from 'lucide-react';
import { AdminOperationsPanel } from './AdminOperationsPanel';

export function AdminSettingsPanel({ onSwitchTab }: { onSwitchTab?: (tab: string) => void } = {}) {
  const handleTabLink = (tab: string) => (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (onSwitchTab && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      onSwitchTab(tab);
    }
  };
  const [editingNotice, setEditingNotice] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [backupError, setBackupError] = useState<string | null>(null);

  const handleDownloadBackup = async () => {
    if (downloading) return;
    try {
      setDownloading(true);
      setBackupError(null);
      const blob = await requestApi<Blob>('/admin/system/backup-archive', { credentials: 'include' }, 'blob');
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `toeic_platform_backup_${new Date().toISOString().slice(0, 10)}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        setBackupError(error instanceof ApiRequestError ? error.message : 'Không thể tải bản sao lưu. Vui lòng thử lại.');
      }
    } finally {
      setDownloading(false);
    }
  };

  if (editingNotice) return <div className="space-y-4">
    <button onClick={() => setEditingNotice(false)} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"><ArrowLeft className="h-4 w-4" /> Trở về cấu hình hệ thống</button>
    <AdminOperationsPanel module="notifications" />
  </div>;
  const card = 'group flex min-w-0 items-start gap-4 rounded-lg border border-slate-200 bg-white p-5 text-left transition hover:border-blue-300 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600';
  return <section aria-label="Các cài đặt hệ thống" className="min-w-0 space-y-6">
    {backupError && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">{backupError}</div>}
    <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6"><h2 className="text-lg font-bold text-slate-900">Cài đặt website</h2><p className="mt-2 text-sm text-slate-600">Chọn nhóm cấu hình cần thay đổi. Mỗi nhóm có màn hình chỉnh sửa và lưu riêng.</p></div>
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      <button onClick={() => setEditingNotice(true)} className={card}><span className="rounded-xl bg-blue-50 p-3 text-blue-600"><Bell className="h-6 w-6" /></span><span className="min-w-0 flex-1"><strong className="block text-base text-slate-900">Thông báo trên website</strong><span className="mt-1 block text-sm leading-6 text-slate-500">Soạn tiêu đề và nội dung, xem trước, bật hoặc tắt thông báo. Người dùng có thể đóng hoặc ẩn 24 giờ.</span><span className="mt-3 block text-sm font-semibold text-blue-700">Chỉnh sửa thông báo</span></span><ChevronRight className="mt-3 h-4 w-4 shrink-0 text-slate-400" /></button>
      <a href="/admin?tab=banking" onClick={handleTabLink('banking')} className={card}><span className="rounded-xl bg-emerald-50 p-3 text-emerald-600"><Building2 className="h-6 w-6" /></span><span className="min-w-0 flex-1"><strong className="block text-base text-slate-900">Ngân hàng & thanh toán</strong><span className="mt-1 block text-sm leading-6 text-slate-500">Tài khoản nhận tiền, nội dung chuyển khoản, mẫu VietQR và kết nối đối soát ngân hàng.</span><span className="mt-3 block text-sm font-semibold text-blue-700">Mở cấu hình ngân hàng</span></span><ChevronRight className="mt-3 h-4 w-4 shrink-0 text-slate-400" /></a>
      <a href="/admin?tab=gemini" onClick={handleTabLink('gemini')} className={card}><span className="rounded-xl bg-violet-50 p-3 text-violet-600"><KeyRound className="h-6 w-6" /></span><span className="min-w-0 flex-1"><strong className="block text-base text-slate-900">Trí tuệ nhân tạo Gemini</strong><span className="mt-1 block text-sm leading-6 text-slate-500">Thêm, sửa, xóa và kiểm tra API key. Chọn mô hình chính và thứ tự mô hình dự phòng.</span><span className="mt-3 block text-sm font-semibold text-blue-700">Mở cấu hình AI</span></span><ChevronRight className="mt-3 h-4 w-4 shrink-0 text-slate-400" /></a>
      <a href="/admin?tab=audit" onClick={handleTabLink('audit')} className={card}><span className="rounded-xl bg-amber-50 p-3 text-amber-600"><History className="h-6 w-6" /></span><span className="min-w-0 flex-1"><strong className="block text-base text-slate-900">Lịch sử thay đổi</strong><span className="mt-1 block text-sm leading-6 text-slate-500">Tra cứu sự kiện hệ thống và các thao tác quản trị đã được ghi nhận.</span><span className="mt-3 block text-sm font-semibold text-blue-700">Xem nhật ký hệ thống</span></span><ChevronRight className="mt-3 h-4 w-4 shrink-0 text-slate-400" /></a>
      <button onClick={handleDownloadBackup} disabled={downloading} className={`${card} border-cyan-200 bg-cyan-50/20 hover:border-cyan-400`}><span className="rounded-xl bg-cyan-50 p-3 text-cyan-700"><Download className={`h-6 w-6 ${downloading ? 'animate-bounce' : ''}`} /></span><span className="min-w-0 flex-1"><strong className="block text-base text-slate-900">Sao lưu toàn bộ hệ thống (.zip)</strong><span className="mt-1 block text-sm leading-6 text-slate-500">Xuất file nén chứa cơ sở dữ liệu `platform.db` và danh mục câu hỏi `tests_catalog.json` một chạm.</span><span className="mt-3 block text-sm font-semibold text-cyan-700">{downloading ? 'Đang tạo bản sao lưu...' : 'Tải bản sao lưu tức thì (.zip)'}</span></span><ChevronRight className="mt-3 h-4 w-4 shrink-0 text-slate-400" /></button>
    </div>
  </section>;
}
