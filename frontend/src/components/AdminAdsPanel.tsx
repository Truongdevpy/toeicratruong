import React, { useEffect, useState, useRef } from 'react';
import { api } from '../services/api';
import { AdBanner, AdBannerItem } from './AdBanner';
import {
  Sparkles,
  Trash2,
  Edit2,
  Eye,
  Upload,
  CheckCircle2,
  AlertCircle,
  Clock,
  ShieldCheck,
  ExternalLink,
  Layers
} from 'lucide-react';

function getAdStatus(item: any) {
  if (!item.enabled) return { label: 'Đang tắt', color: 'bg-slate-100 text-slate-600 border-slate-200' };
  const now = new Date();
  if (item.start_time && new Date(item.start_time) > now) {
    return { label: 'Hẹn giờ phát', color: 'bg-amber-50 text-amber-700 border-amber-200' };
  }
  if (item.end_time && new Date(item.end_time) < now) {
    return { label: 'Đã hết hạn', color: 'bg-rose-50 text-rose-700 border-rose-200' };
  }
  return { label: 'Đang hiển thị', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
}

const positionLabels: Record<string, string> = {
  center_popup: 'Popup trung tâm trang',
  dashboard: 'Trang chủ (Dashboard)',
  practice: 'Khu vực Luyện tập & Đề thi',
  sidebar: 'Thanh bên (Sidebar)',
  all: 'Tất cả vị trí'
};

export function AdminAdsPanel() {
  const [banners, setBanners] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Form State
  const [editingId, setEditingId] = useState<string | number | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [targetUrl, setTargetUrl] = useState('');
  const [position, setPosition] = useState<string>('center_popup');
  const [badgeText, setBadgeText] = useState('Đối tác tài trợ');
  const [ctaText, setCtaText] = useState('Xem ngay');
  const [enabled, setEnabled] = useState(true);
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');

  // Upload & Preview State
  const [uploadingImage, setUploadingImage] = useState(false);
  const [previewingBanner, setPreviewingBanner] = useState<AdBannerItem | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadBanners = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getAdminAdBanners();
      setBanners(res?.items || []);
    } catch {
      setError('Không thể tải danh sách banner quảng cáo.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBanners();
  }, []);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setDescription('');
    setImageUrl('');
    setTargetUrl('');
    setPosition('center_popup');
    setBadgeText('Đối tác tài trợ');
    setCtaText('Xem ngay');
    setEnabled(true);
    setStartTime('');
    setEndTime('');
    setError('');
    setSuccess('');
  };

  const handleEdit = (item: any) => {
    setEditingId(item.id);
    setTitle(item.title || '');
    setDescription(item.description || '');
    setImageUrl(item.image_url || '');
    setTargetUrl(item.target_url || '');
    setPosition(item.position || 'center_popup');
    setBadgeText(item.badge_text || 'Đối tác tài trợ');
    setCtaText(item.cta_text || 'Xem ngay');
    setEnabled(item.enabled ?? true);
    setStartTime(item.start_time ? item.start_time.slice(0, 16) : '');
    setEndTime(item.end_time ? item.end_time.slice(0, 16) : '');
    setError('');
    setSuccess(`Đang sửa: "${item.title}"`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToggleEnabled = async (item: any) => {
    try {
      const updated = { ...item, enabled: !item.enabled };
      await api.updateAdminAdBanner(item.id, updated);
      setBanners(prev => prev.map(b => b.id === item.id ? { ...b, enabled: !item.enabled } : b));
      setSuccess(`Đã ${!item.enabled ? 'bật' : 'tắt'} banner: "${item.title}"`);
    } catch {
      setError('Không cập nhật được trạng thái.');
    }
  };

  const handleDelete = async (id: string | number) => {
    if (!window.confirm('Bạn có chắc chắn muốn xóa banner quảng cáo này?')) return;
    try {
      await api.deleteAdminAdBanner(id);
      setBanners(prev => prev.filter(b => String(b.id) !== String(id)));
      if (String(editingId) === String(id)) resetForm();
      setSuccess('Đã xóa banner quảng cáo thành công.');
    } catch {
      setError('Không xóa được banner quảng cáo.');
    }
  };

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    setError('');
    try {
      const res = await api.uploadAdBannerImage(file);
      if (res?.image_url) {
        setImageUrl(res.image_url);
        setSuccess('Đã tải ảnh banner lên thành công!');
      }
    } catch (err: any) {
      setError('Lỗi tải ảnh: ' + (err?.message || 'Vui lòng thử lại.'));
    } finally {
      setUploadingImage(false);
      e.target.value = '';
    }
  };

  const submittingForm = useRef(false);
  const handleSubmit = async (e: React.FormEvent) => {
    if (submittingForm.current) return;
    e.preventDefault();
    if (!title.trim() || !imageUrl.trim() || !targetUrl.trim()) {
      setError('Vui lòng điền đủ Tiêu đề, Link ảnh banner và Đường dẫn liên kết.');
      return;
    }

    submittingForm.current = true;
    setSaving(true);
    setError('');
    setSuccess('');

    const payload = {
      title: title.trim(),
      description: description.trim(),
      image_url: imageUrl.trim(),
      target_url: targetUrl.trim(),
      position,
      badge_text: badgeText.trim() || 'Quảng cáo',
      cta_text: ctaText.trim() || 'Xem ngay',
      enabled,
      start_time: startTime || null,
      end_time: endTime || null,
    };

    try {
      if (editingId) {
        const res = await api.updateAdminAdBanner(editingId, payload);
        if (res?.items) setBanners(res.items);
        else await loadBanners();
        setSuccess('Đã cập nhật banner quảng cáo thành công!');
      } else {
        const res = await api.createAdminAdBanner(payload);
        if (res?.items) setBanners(res.items);
        else await loadBanners();
        setSuccess('Đã tạo banner quảng cáo mới thành công!');
        resetForm();
      }
    } catch (err: any) {
      setError('Lỗi khi lưu banner: ' + (err?.message || 'Vui lòng thử lại.'));
    } finally {
      submittingForm.current = false;
      setSaving(false);
    }
  };

  const currentPreviewData: AdBannerItem = {
    id: editingId || 'preview',
    title: title || 'Tiêu đề Banner Quảng Cáo Khóa Học',
    description: description || 'Mô tả chi tiết về chương trình ưu đãi học viên, lộ trình TOEIC hoặc liên kết đối tác.',
    image_url: imageUrl,
    target_url: targetUrl || 'https://google.com',
    position: (position as any) || 'center_popup',
    badge_text: badgeText || 'Đối tác tài trợ',
    cta_text: ctaText || 'Xem ngay',
    enabled: true
  };

  const inputClass = 'min-h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white focus-visible:ring-2 focus-visible:ring-blue-600 transition';
  const buttonClass = 'min-h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 transition';

  return (
    <div className="min-w-0 space-y-6">
      {/* Top Banner Notice: VIP Guarantee */}
      <div className="flex items-center gap-3 p-4 rounded-xl bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-transparent border border-amber-300 dark:border-amber-700/50">
        <ShieldCheck className="w-6 h-6 text-amber-600 dark:text-amber-400 shrink-0" />
        <div className="text-xs sm:text-sm text-amber-900 dark:text-amber-200">
          <span className="font-bold">Đặc quyền VIP & Quản trị viên:</span> Hệ thống bảo vệ tuyệt đối không hiển thị bất kỳ quảng cáo nào cho người dùng VIP (<code className="px-1 py-0.5 rounded bg-amber-100 dark:bg-amber-950 font-bold">role: vip</code>) và Admin. Quảng cáo chỉ hiển thị với người dùng miễn phí và khách vãng lai.
        </div>
      </div>

      {/* Main Section */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-blue-600" />
              {editingId ? 'Chỉnh sửa Banner Quảng cáo' : 'Tạo mới Banner Quảng cáo & Đối tác'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Tạo và quản lý các banner giới thiệu trung tâm TOEIC, khóa học, ưu đãi hoặc đối tác tài trợ
            </p>
          </div>
          <div className="flex items-center gap-2">
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 transition"
              >
                + Chuyển sang tạo mới
              </button>
            )}
            <button
              type="button"
              onClick={loadBanners}
              className={buttonClass}
            >
              Làm mới
            </button>
          </div>
        </div>

        {/* Status Alerts */}
        <div className="mt-4" aria-live="polite">
          {loading && (
            <div data-testid="admin-ads-skeleton" className="space-y-2.5 animate-pulse">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-14 rounded-lg bg-stone-100 dark:bg-slate-800/70" />
              ))}
            </div>
          )}
          {error && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-sm font-semibold text-red-700 dark:text-red-300">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          {success && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{success}</span>
            </div>
          )}
        </div>

        {/* Create / Edit Form */}
        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0">
            <label className="flex flex-col gap-1.5 min-w-0 text-sm font-semibold text-slate-800 dark:text-slate-200">
              <span>Tiêu đề quảng cáo <span className="text-red-500">*</span></span>
              <input
                required
                maxLength={200}
                value={title}
                onChange={e => setTitle(e.target.value)}
                placeholder="VD: Khóa luyện thi cấp tốc TOEIC 800+ cùng Jaxtina"
                className={inputClass}
              />
            </label>

            <label className="flex flex-col gap-1.5 min-w-0 text-sm font-semibold text-slate-800 dark:text-slate-200">
              <span>Vị trí hiển thị <span className="text-red-500">*</span></span>
              <select
                value={position}
                onChange={e => setPosition(e.target.value)}
                className={inputClass}
              >
                <option value="center_popup">🎯 Popup trung tâm (Mở trang hiển thị giữa màn hình)</option>
                <option value="dashboard">🏠 Banner Trang chủ (Dashboard)</option>
                <option value="practice">📚 Banner Luyện tập & Đề thi</option>
                <option value="sidebar">📌 Thanh bên (Sidebar)</option>
                <option value="all">🌐 Tất cả các vị trí</option>
              </select>
            </label>
          </div>

          <label className="flex flex-col gap-1.5 min-w-0 text-sm font-semibold text-slate-800 dark:text-slate-200">
            <span>Mô tả ngắn / Thông tin khuyến mãi</span>
            <textarea
              rows={2}
              maxLength={2000}
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="VD: Đăng ký ngay trong tháng này để nhận ưu đãi giảm 40% học phí cùng giáo trình độc quyền..."
              className={inputClass}
            />
          </label>

          {/* Image Upload / URL */}
          <div className="space-y-2">
            <span className="block text-sm font-semibold text-slate-800 dark:text-slate-200">
              Hình ảnh Banner <span className="text-red-500">*</span>
            </span>
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 min-w-0">
              <input
                type="url"
                required
                value={imageUrl}
                onChange={e => setImageUrl(e.target.value)}
                placeholder="Dán link ảnh (https://... hoặc /avatars/...) hoặc tải từ máy"
                className={`${inputClass} min-w-0 flex-1`}
              />
              <input
                type="file"
                ref={fileInputRef}
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={handleUploadImage}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingImage}
                onClick={() => fileInputRef.current?.click()}
                className={`${buttonClass} whitespace-nowrap bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 hover:bg-blue-100 inline-flex items-center gap-1.5`}
              >
                <Upload className="w-4 h-4" />
                <span>{uploadingImage ? 'Đang tải…' : 'Tải ảnh từ máy'}</span>
              </button>
            </div>
            {imageUrl && (
              <div className="mt-2 flex items-center gap-3">
                <div className="relative h-20 w-36 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800">
                  <img
                    src={imageUrl}
                    alt="Preview"
                    className="w-full h-full object-cover"
                    onError={() => setError('Không tải được ảnh từ đường dẫn hiện tại.')}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setImageUrl('')}
                  className="text-xs font-semibold text-red-600 dark:text-red-400 hover:underline"
                >
                  Xóa ảnh
                </button>
              </div>
            )}
          </div>

          {/* Target URL & Custom Badges */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 min-w-0">
            <label className="flex flex-col gap-1.5 min-w-0 text-sm font-semibold text-slate-800 dark:text-slate-200">
              <span>Đường dẫn khi click (Target URL) <span className="text-red-500">*</span></span>
              <input
                type="url"
                required
                value={targetUrl}
                onChange={e => setTargetUrl(e.target.value)}
                placeholder="https://jaxtina.com/khoa-hoc-toeic"
                className={inputClass}
              />
            </label>

            <label className="flex flex-col gap-1.5 min-w-0 text-sm font-semibold text-slate-800 dark:text-slate-200">
              <span>Huy hiệu (Badge)</span>
              <input
                maxLength={50}
                value={badgeText}
                onChange={e => setBadgeText(e.target.value)}
                placeholder="VD: Đối tác tài trợ, Khóa học Hot"
                className={inputClass}
              />
            </label>

            <label className="flex flex-col gap-1.5 min-w-0 text-sm font-semibold text-slate-800 dark:text-slate-200">
              <span>Chữ nút bấm (CTA Button)</span>
              <input
                maxLength={50}
                value={ctaText}
                onChange={e => setCtaText(e.target.value)}
                placeholder="VD: Xem ngay, Nhận ưu đãi"
                className={inputClass}
              />
            </label>
          </div>

          {/* Schedule Start / End */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 min-w-0 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 p-4">
            <label className="flex flex-col gap-1.5 min-w-0 text-sm font-semibold text-slate-800 dark:text-slate-200">
              <span>Thời gian bắt đầu hiển thị</span>
              <input
                type="datetime-local"
                value={startTime}
                onChange={e => setStartTime(e.target.value)}
                className={inputClass}
              />
              <span className="block text-xs text-slate-500 dark:text-slate-400 font-normal">Để trống nếu muốn chạy ngay</span>
            </label>

            <label className="flex flex-col gap-1.5 min-w-0 text-sm font-semibold text-slate-800 dark:text-slate-200">
              <span>Thời gian kết thúc hiển thị</span>
              <input
                type="datetime-local"
                value={endTime}
                onChange={e => setEndTime(e.target.value)}
                className={inputClass}
              />
              <span className="block text-xs text-slate-500 dark:text-slate-400 font-normal">Để trống nếu không có thời hạn</span>
            </label>
          </div>

          {/* Enabled Checkbox */}
          <label className="flex items-center gap-2.5 text-sm font-medium text-slate-800 dark:text-slate-200 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={enabled}
              onChange={e => setEnabled(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span>Kích hoạt hiển thị banner này trên hệ thống</span>
          </label>

          {/* Buttons: Submit, Preview, Cancel */}
          <div className="flex flex-wrap items-center gap-3 pt-3">
            <button
              type="submit"
              disabled={saving}
              className="min-h-11 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] px-6 font-semibold text-white shadow-md shadow-blue-500/20 active:scale-98 transition disabled:opacity-50"
            >
              {saving ? 'Đang lưu…' : editingId ? 'Cập nhật banner' : 'Lưu & Đăng banner'}
            </button>

            <button
              type="button"
              onClick={() => setPreviewingBanner(currentPreviewData)}
              className={`${buttonClass} inline-flex items-center gap-1.5`}
            >
              <Eye className="w-4 h-4 text-blue-600" />
              <span>Xem trước giao diện</span>
            </button>

            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className={buttonClass}
              >
                Hủy chỉnh sửa
              </button>
            )}
          </div>
        </form>

        {/* Modal Live Preview */}
        {previewingBanner && (
          <AdBanner
            position={previewingBanner.position === 'all' ? 'center_popup' : (previewingBanner.position as any)}
            previewBanner={previewingBanner}
            onClosePreview={() => setPreviewingBanner(null)}
          />
        )}

        {/* Banners List Table */}
        <div className="mt-10 pt-6 border-t border-slate-200 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Layers className="w-4 h-4 text-slate-500" />
                Danh sách banner quảng cáo đã tạo ({banners.length})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Theo dõi hiệu lực, bật tắt nhanh hoặc xóa các banner trên hệ thống
              </p>
            </div>
          </div>

          {banners.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/20 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              Chưa có banner quảng cáo nào. Nhập thông tin ở trên để tạo banner đầu tiên.
            </div>
          ) : (
            <div className="space-y-3">
              {banners.map((item) => {
                const status = getAdStatus(item);
                const isEditing = String(editingId) === String(item.id);

                return (
                  <div
                    key={item.id}
                    className={`rounded-xl border p-4 transition ${
                      isEditing
                        ? 'border-blue-500 bg-blue-50/20 dark:bg-blue-950/20 shadow-xs ring-1 ring-blue-500'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                      {/* Image Thumbnail */}
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        {item.image_url ? (
                          <div className="w-20 h-14 shrink-0 rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                            <img src={item.image_url} alt="" className="w-full h-full object-cover" />
                          </div>
                        ) : (
                          <div className="w-20 h-14 shrink-0 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400">
                            <Sparkles className="w-6 h-6" />
                          </div>
                        )}

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2 mb-1">
                            <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold border ${status.color}`}>
                              {status.label}
                            </span>
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                              {positionLabels[item.position] || item.position}
                            </span>
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300">
                              {item.badge_text || 'Quảng cáo'}
                            </span>
                          </div>

                          <h4 className="font-bold text-sm text-slate-900 dark:text-white truncate">
                            {item.title}
                          </h4>

                          <div className="flex flex-wrap items-center gap-3 mt-1 text-xs text-slate-500 dark:text-slate-400">
                            <a
                              href={item.target_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 max-w-xs truncate"
                            >
                              <span>{item.target_url}</span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                            {(item.start_time || item.end_time) && (
                              <span className="inline-flex items-center gap-1 text-[11px]">
                                <Clock className="w-3 h-3" />
                                {item.start_time ? item.start_time.replace('T', ' ') : 'Bắt đầu'} → {item.end_time ? item.end_time.replace('T', ' ') : 'Vô thời hạn'}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Action buttons */}
                      <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                        <button
                          type="button"
                          onClick={() => handleToggleEnabled(item)}
                          className={`text-xs font-semibold px-3 py-1.5 rounded-lg border transition ${
                            item.enabled
                              ? 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100'
                              : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100'
                          }`}
                        >
                          {item.enabled ? 'Tắt' : 'Bật'}
                        </button>

                        <button
                          type="button"
                          onClick={() => setPreviewingBanner(item)}
                          className="p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                          title="Xem thử"
                        >
                          <Eye className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleEdit(item)}
                          className="p-2 rounded-xl text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition"
                          title="Chỉnh sửa"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDelete(item.id)}
                          className="p-2 rounded-xl text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition"
                          title="Xóa banner"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
