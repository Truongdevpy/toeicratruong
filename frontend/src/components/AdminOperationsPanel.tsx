import React, { useCallback, useEffect, useState, useRef } from 'react';
import { FieldError } from './common/FieldError';
import { isMediaUrl } from '../utils/formValidation';
import { api } from '../services/api';
import { Pagination } from './common/Pagination';
import { adminEventLabel, adminResourceLabels } from '../utils/adminEventLabels';
import { SiteAnnouncement } from './SiteAnnouncement';

function NoticeThumbnail({ imageUrl }: { imageUrl?: string | null }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    setBroken(false);
  }, [imageUrl]);
  if (imageUrl && !broken) {
    return (
      <img
        src={imageUrl}
        alt=""
        onError={() => setBroken(true)}
        className="w-14 h-14 rounded-lg object-cover shrink-0 border border-slate-200"
      />
    );
  }
  return (
    <div className="w-14 h-14 rounded-lg bg-slate-100 flex items-center justify-center shrink-0 text-slate-400">
      <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
      </svg>
    </div>
  );
}

function getNoticeStatus(item: any) {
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

export function AdminOperationsPanel({ module }: { module: 'messages' | 'notifications' | 'audit' }) {
  const [page, setPage] = useState(1), [size, setSize] = useState(12), [search, setSearch] = useState('');
  const [result, setResult] = useState<any>({ items: [], total: 0 });
  const [title, setTitle] = useState(''), [message, setMessage] = useState(''), [enabled, setEnabled] = useState(false);
  const [editingId, setEditingId] = useState<string | number | null>(null);
  const [imageUrl, setImageUrl] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [noticesList, setNoticesList] = useState<any[]>([]);
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [previewImgError, setPreviewImgError] = useState(false);
  const bannerUrl = imageUrl.trim();
  const updateImageUrl = useCallback((nextUrl: string) => {
    setPreviewImgError(false);
    setImageUrl(nextUrl);
  }, []);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [recipient, setRecipient] = useState(''), [reply, setReply] = useState('');
  const [loading, setLoading] = useState(false), [saving, setSaving] = useState(false), [error, setError] = useState(''), [success, setSuccess] = useState(''), [reload, setReload] = useState(0);
  const mutationPending = useRef(false);
  const [noticeValidated, setNoticeValidated] = useState(false);
  const titleError = !title.trim() ? 'Nhập tiêu đề thông báo.' : null;
  const messageError = !message.trim() ? 'Nhập nội dung thông báo.' : null;
  const imageError = bannerUrl && !isMediaUrl(bannerUrl) ? 'Dùng link ảnh HTTP(S) hoặc tải ảnh từ máy.' : null;
  const timeError = startTime && endTime && endTime <= startTime ? 'Thời gian kết thúc phải sau thời gian bắt đầu.' : null;

  useEffect(() => {
    if (module !== 'audit') return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setReload(value => value + 1);
    }, 15000);
    return () => window.clearInterval(timer);
  }, [module]);

  useEffect(() => {
    let alive = true;
    setLoading(true); setError('');
    const request = module === 'notifications' ? api.getAnnouncementConfig() : module === 'messages' ? api.getAdminMessages(page, size, search) : api.getAdminEvents(page, size, search);
    request.then(data => {
      if (!alive) return;
      setResult(data);
      if (module === 'notifications') {
        const activeNotice = data.notice;
        setTitle(activeNotice?.title ?? '');
        setMessage(activeNotice?.message ?? '');
        setEnabled(activeNotice?.enabled ?? false);
        updateImageUrl(activeNotice?.image_url ?? '');
        setStartTime(activeNotice?.start_time ? activeNotice.start_time.slice(0, 16) : '');
        setEndTime(activeNotice?.end_time ? activeNotice.end_time.slice(0, 16) : '');
        setEditingId(activeNotice?.id ?? null);
        if (Array.isArray(data.notices)) {
          setNoticesList(data.notices);
        } else if (activeNotice) {
          setNoticesList([activeNotice]);
        } else {
          setNoticesList([]);
        }
      }
    }).catch(() => { if (alive) setError('Không tải được dữ liệu. Vui lòng thử lại.'); }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [module, page, size, search, reload, updateImageUrl]);

  const mutate = async (action: () => Promise<any>) => {
    if (mutationPending.current) return false;
    mutationPending.current = true;
    setSaving(true); setError(''); setSuccess('');
    try { await action(); setSuccess('Đã lưu thay đổi.'); setReload(value => value + 1); return true; }
    catch { setError('Không lưu được thay đổi. Nội dung nhập vẫn được giữ lại.'); return false; }
    finally { mutationPending.current = false; setSaving(false); }
  };

  const handleResetToNew = () => {
    setEditingId(null);
    setTitle('');
    setMessage('');
    updateImageUrl('');
    setStartTime('');
    setEndTime('');
    setEnabled(true);
    setError('');
    setSuccess('Đang tạo thông báo mới');
  };

  const handleSelectEdit = (item: any) => {
    setEditingId(item.id);
    setTitle(item.title || '');
    setMessage(item.message || '');
    updateImageUrl(item.image_url || '');
    setStartTime(item.start_time ? item.start_time.slice(0, 16) : '');
    setEndTime(item.end_time ? item.end_time.slice(0, 16) : '');
    setEnabled(item.enabled ?? false);
    setError('');
    setSuccess(`Đang chỉnh sửa: "${item.title}"`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDeleteNotice = async (id: string | number) => {
    if (!window.confirm('Bạn có chắc chắn muốn xóa thông báo này không?')) return;
    void mutate(async () => {
      if (typeof api.deleteAnnouncement === 'function') {
        const res = await api.deleteAnnouncement(id);
        if (res?.items) setNoticesList(res.items);
        else setNoticesList(prev => prev.filter(n => String(n.id) !== String(id)));
      } else {
        setNoticesList(prev => prev.filter(n => String(n.id) !== String(id)));
      }
      if (String(editingId) === String(id)) {
        handleResetToNew();
      }
    });
  };

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    setError('');
    try {
      const res = await api.uploadAnnouncementImage(file);
      if (res?.image_url) {
        updateImageUrl(res.image_url);
        setSuccess('Đã tải ảnh lên thành công!');
      }
    } catch (err: any) {
      setError('Không tải được ảnh: ' + (err?.message || 'Vui lòng thử lại.'));
    } finally {
      setUploadingImage(false);
      e.target.value = '';
    }
  };

  const input = 'min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-[#1E3A8A]';
  const button = 'min-h-11 rounded-lg border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50';

  return <section className="min-w-0 space-y-5 rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-lg font-bold">
        {module === 'notifications' ? 'Cài đặt thông báo trên website' : module === 'messages' ? 'Quản lý tin nhắn' : 'Nhật ký hệ thống'}
      </h2>
      <button className={button} onClick={() => setReload(value => value + 1)}>Làm mới</button>
    </div>

    <div aria-live="polite">
      {loading && (
        <div data-testid="admin-operations-skeleton" aria-busy="true" className="space-y-3 py-2 animate-pulse">
          <div className="h-10 w-full rounded-lg bg-stone-100 dark:bg-slate-800/70" />
          <div className="h-10 w-full rounded-lg bg-stone-100 dark:bg-slate-800/70" />
          <div className="h-24 w-full rounded-lg bg-stone-100 dark:bg-slate-800/70" />
        </div>
      )}
      {error && <p role="alert" className="text-red-700">{error}</p>}
      {success && <p role="status" className="text-emerald-700">{success}</p>}
    </div>

    {module === 'notifications' ? (
      <>
        {/* Form Cài đặt / Chỉnh sửa Thông báo */}
        <form
          noValidate
          className="space-y-4"
          onSubmit={event => {
            event.preventDefault();
            setNoticeValidated(true);
            if (titleError || messageError || imageError || timeError) return;
            const payload: any = { title: title.trim(), message: message.trim(), enabled };
            if (imageUrl.trim()) payload.image_url = imageUrl.trim();
            if (startTime) payload.start_time = startTime;
            if (endTime) payload.end_time = endTime;
            if (editingId) payload.id = editingId;
            void mutate(async () => {
              const res = await api.saveAnnouncement(payload);
              if (res?.notices) setNoticesList(res.notices);
              return res;
            });
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
            <p className="text-sm text-slate-600">
              Thông báo hiển thị dạng PopUp ở giữa màn hình khi người dùng vào website. Người dùng có thể đóng hoặc ẩn trong 24 giờ.
            </p>
            {editingId && (
              <button
                type="button"
                onClick={handleResetToNew}
                className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 transition"
              >
                + Chuyển sang tạo mới
              </button>
            )}
          </div>

          <label className="block text-sm font-semibold">
            Tiêu đề
            <input
              required
              maxLength={150}
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder="Ví dụ: Ưu đãi Lễ hội TOEIC - Giảm 50% Gói VIP"
              className={input}
            />
            <FieldError message={noticeValidated ? titleError : null} />
          </label>

          <label className="block text-sm font-semibold">
            Nội dung
            <textarea
              required
              maxLength={4000}
              rows={4}
              value={message}
              onChange={e => setMessage(e.target.value)}
              placeholder="Nhập nội dung chi tiết của thông báo..."
              className={input}
            />
            <FieldError message={noticeValidated ? messageError : null} />
          </label>

          {/* Thiết lập Ảnh cho thông báo */}
          <div className="space-y-2">
            <span className="block text-sm font-semibold">Ảnh thông báo (Banner PopUp)</span>
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="url"
                aria-label="URL ảnh thông báo"
                value={imageUrl}
                onChange={e => updateImageUrl(e.target.value)}
                placeholder="Dán đường link ảnh hoặc tải lên bên cạnh (https://... hoặc /avatars/...)"
                className={`${input} flex-1`}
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
                className={`${button} whitespace-nowrap bg-[#EEF2FF] border-[#C7D2FE] text-[#1E3A8A] hover:bg-indigo-100`}
              >
                {uploadingImage ? 'Đang tải lên…' : 'Tải ảnh từ máy'}
              </button>
              {imageUrl && (
                <button
                  type="button"
                  onClick={() => updateImageUrl('')}
                  className="text-xs font-medium text-red-600 hover:underline px-2 py-1"
                >
                  Xóa ảnh
                </button>
              )}
            </div>
            <FieldError message={noticeValidated ? imageError : null} />
          </div>

          {/* Thiết lập Hẹn giờ phát thông báo */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-xl border border-slate-200 bg-slate-50/50 p-3 sm:p-4">
            <label className="block text-sm font-semibold">
              Thời gian bắt đầu hiển thị
              <input
                type="datetime-local"
                value={startTime}
                onChange={e => setStartTime(e.target.value)}
                className={`${input} mt-1`}
              />
              <span className="block text-xs text-slate-500 font-normal mt-1">Để trống nếu muốn hiển thị ngay lập tức</span>
            </label>
            <label className="block text-sm font-semibold">
              Thời gian kết thúc hiển thị
              <input
                type="datetime-local"
                value={endTime}
                onChange={e => setEndTime(e.target.value)}
                className={`${input} mt-1`}
              />
              <span className="block text-xs text-slate-500 font-normal mt-1">Để trống nếu không có hạn kết thúc</span>
              <FieldError message={noticeValidated ? timeError : null} />
            </label>
          </div>

          <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              checked={enabled}
              onChange={e => setEnabled(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-[#1E3A8A] focus:ring-[#1E3A8A]"
            />
            <span>Bật hiển thị thông báo trên website</span>
          </label>

          {/* Preview xem trước trực tiếp */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">XEM TRƯỚC GIAO DIỆN</p>
            </div>
            {bannerUrl && (
              <div className="mb-3">
                {previewImgError ? (
                  <p role="status" data-testid="notice-image-error-fallback" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-300">
                    Không thể tải ảnh từ URL này (có thể bị chặn hotlink) — hãy tải ảnh trực tiếp từ máy
                  </p>
                ) : (
                  <img
                    key={bannerUrl}
                    src={bannerUrl}
                    alt="Ảnh thông báo preview"
                    onError={() => setPreviewImgError(true)}
                    className="aspect-[16/7] w-full object-cover rounded-lg"
                  />
                )}
              </div>
            )}
            <h3 className="font-bold text-slate-900">{title || 'Tiêu đề thông báo'}</h3>
            <p className="whitespace-pre-wrap break-words text-sm text-slate-700 mt-1">{message || 'Nội dung thông báo'}</p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              disabled={saving || loading}
              className="min-h-11 rounded-lg bg-[#1E3A8A] px-6 font-semibold text-white hover:bg-[#172554] transition cursor-pointer"
            >
              {saving ? 'Đang lưu…' : editingId ? 'Cập nhật thông báo' : 'Lưu thông báo'}
            </button>
            <button
              type="button"
              onClick={() => setShowPreviewModal(true)}
              className={button}
            >
              Xem thử PopUp thực tế
            </button>
            {editingId && (
              <button
                type="button"
                onClick={handleResetToNew}
                className={button}
              >
                Hủy sửa
              </button>
            )}
          </div>
        </form>

        {/* Modal xem trước PopUp thực tế */}
        {showPreviewModal && (
          <SiteAnnouncement
            previewNotice={{
              id: 'preview',
              title: title || 'Tiêu đề thông báo xem trước',
              message: message || 'Nội dung thông báo hiển thị khi người dùng vào website...',
              image_url: imageUrl || null
            }}
            onClosePreview={() => setShowPreviewModal(false)}
          />
        )}

        {/* Danh sách quản lý các thông báo (Xóa, Sửa, Hẹn giờ) */}
        <div className="mt-8 pt-6 border-t border-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">Danh sách thông báo đã lưu</h3>
              <p className="text-xs text-slate-500">Quản lý, chỉnh sửa, xóa và theo dõi trạng thái các thông báo</p>
            </div>
            <button
              type="button"
              onClick={handleResetToNew}
              className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-teal-50 text-[#0F766E] border border-teal-200 hover:bg-teal-100 transition"
            >
              + Tạo thông báo mới
            </button>
          </div>

          {noticesList.length === 0 ? (
            <div className="rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">
              Chưa có thông báo nào được lưu.
            </div>
          ) : (
            <div className="space-y-3">
              {noticesList.map((item, idx) => {
                const status = getNoticeStatus(item);
                const isCurrentEditing = String(editingId) === String(item.id);
                return (
                  <div
                    key={item.id ?? idx}
                    className={`p-4 rounded-xl border transition flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 ${
                      isCurrentEditing ? 'border-[#1E3A8A] bg-[#EEF2FF]/30 ring-1 ring-[#1E3A8A]' : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <NoticeThumbnail imageUrl={item.image_url} />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="font-bold text-sm text-slate-900 truncate">{item.title}</h4>
                          <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border ${status.color}`}>
                            {status.label}
                          </span>
                          {isCurrentEditing && (
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-[#EEF2FF] text-[#1E3A8A]">
                              Đang sửa
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-600 mt-1 line-clamp-1">{item.message}</p>
                        <div className="text-[11px] text-slate-400 mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
                          {item.start_time && <span>Bắt đầu: {new Date(item.start_time).toLocaleString('vi-VN')}</span>}
                          {item.end_time && <span>Kết thúc: {new Date(item.end_time).toLocaleString('vi-VN')}</span>}
                          {!item.start_time && !item.end_time && <span>Thời hạn: Vô thời hạn</span>}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setTitle(item.title || '');
                          setMessage(item.message || '');
                          updateImageUrl(item.image_url || '');
                          setShowPreviewModal(true);
                        }}
                        className="text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 font-medium"
                      >
                        Xem trước
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSelectEdit(item)}
                        className="text-xs px-3 py-1.5 rounded-lg bg-[#EEF2FF] border border-[#C7D2FE] text-[#1E3A8A] hover:bg-indigo-100 font-semibold"
                      >
                        Sửa
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteNotice(item.id)}
                        className="text-xs px-2.5 py-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 font-medium"
                      >
                        Xóa
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </>
    ) : <>
      <input aria-label={module === 'messages' ? 'Tìm người gửi hoặc người nhận' : 'Tìm sự kiện hoặc mã quản trị viên'} placeholder={module === 'messages' ? 'Tên, email hoặc ID người gửi/nhận' : 'Tên sự kiện hoặc mã quản trị viên'} value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} className={input} />
      {module === 'messages' && <form className="grid gap-3 rounded-xl border bg-slate-50 p-4" onSubmit={async e => { e.preventDefault(); if (await mutate(() => api.replyAdminMessage(Number(recipient), reply))) setReply(''); }}>
        <h3 className="font-semibold">Gửi tin nhắn với tư cách quản trị viên</h3><input aria-label="ID người nhận" placeholder="ID người nhận" type="number" min={1} required value={recipient} onChange={e => setRecipient(e.target.value)} className={input} />
        <textarea aria-label="Nội dung trả lời" placeholder="Nội dung tin nhắn" required maxLength={4000} rows={3} value={reply} onChange={e => setReply(e.target.value)} className={input} /><button disabled={saving} className={button}>Gửi tin nhắn</button>
      </form>}
      {!loading && result.items?.length === 0 && <p role="status" className="rounded-xl bg-slate-50 p-6 text-sm text-slate-600">Chưa có dữ liệu phù hợp.{module === 'audit' && ' Các thao tác mới được ghi tự động và cập nhật mỗi 15 giây. Lịch sử chưa từng được lưu không thể khôi phục tại đây.'}</p>}
      <div className="space-y-3">{result.items?.map((item: any, index: number) => <article key={item.id ?? index} className="rounded-xl border border-slate-200 p-4 text-sm">
        {module === 'messages' ? <><div className="flex flex-wrap justify-between gap-2"><strong>{item.sender_name} (#{item.sender_id}) → {item.recipient_name} (#{item.recipient_id})</strong><time className="text-xs text-slate-500">{new Date(item.created_at).toLocaleString('vi-VN')}</time></div><p className="my-3 whitespace-pre-wrap break-words">{item.content}</p><div className="flex flex-wrap gap-2"><button className={button} onClick={() => { setRecipient(String(item.reply_to_id ?? item.sender_id)); document.querySelector<HTMLTextAreaElement>('[aria-label="Nội dung trả lời"]')?.focus(); }}>Trả lời người gửi</button><button disabled={saving || item.content === '[Tin nhắn đã bị quản trị viên xóa]'} className={button + ' text-red-700'} onClick={() => { if (window.confirm('Xóa nội dung tin nhắn này đối với tất cả người dùng? Không thể khôi phục nội dung.')) void mutate(() => api.deleteAdminMessage(item.id)); }}>Xóa tin nhắn</button></div></> : <><strong>{adminEventLabel(item.action)}</strong><p>{item.actor_id != null ? `Ng\u01b0\u1eddi th\u1ef1c hi\u1ec7n #${item.actor_id}` : 'H\u1ec7 th\u1ed1ng'} | {new Date(item.timestamp).toLocaleString('vi-VN')}</p><p className="mt-1 break-words text-xs text-slate-500">{item.action}</p><dl className="mt-2 grid gap-1 text-xs text-slate-600">{Object.entries(item.resource ?? {}).map(([key, value]) => <div key={key} className="break-words"><dt className="inline font-semibold">{adminResourceLabels[key] ?? key}: </dt><dd className="inline">{Array.isArray(value) ? value.join(', ') : String(value)}</dd></div>)}</dl></>}
      </article>)}</div>
      <Pagination currentPage={page} totalItems={result.total ?? 0} totalPages={Math.max(1, Math.ceil((result.total ?? 0) / size))} pageSize={size} onPageChange={setPage} pageSizeOptions={[6, 12, 30, 60]} onPageSizeChange={value => { if (typeof value === 'number') { setSize(value); setPage(1); } }} />
    </>}
  </section>;
}
