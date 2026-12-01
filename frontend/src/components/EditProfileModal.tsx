import React, { useState, useEffect, useRef } from 'react';
import { useSafeTimers } from '../hooks/useSafeTimers';
import { X, User as UserIcon, Camera, Save, Check } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import { validateAvatarFile } from '../utils/avatarUpload';

interface EditProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const _svgAvatar = (bg1: string, bg2: string, emoji: string) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bg1}"/><stop offset="100%" stop-color="${bg2}"/></linearGradient></defs><rect width="80" height="80" rx="40" fill="url(#g)"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" font-size="34">${emoji}</text></svg>`
  )}`;

const PRESET_AVATARS = [
  _svgAvatar('#1E3A8A', '#0F766E', '🎓'),
  _svgAvatar('#0ea5e9', '#0284c7', '🎧'),
  _svgAvatar('#10b981', '#059669', '📚'),
  _svgAvatar('#f59e0b', '#d97706', '🏆'),
  _svgAvatar('#ec4899', '#db2777', '✨'),
  _svgAvatar('#8b5cf6', '#6d28d9', '🚀'),
];

export const EditProfileModal: React.FC<EditProfileModalProps> = ({ isOpen, onClose }) => {
  const { setSafeTimeout } = useSafeTimers();
  const { user, profile, refreshMe } = useAuth();
  const [fullName, setFullName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [targetScore, setTargetScore] = useState<number>(750);
  const [isLoading, setIsLoading] = useState(false);
  const saving = useRef(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setFullName(user?.full_name || '');
      setAvatarUrl(user?.avatar_url || '');
      setTargetScore(profile?.target_score || 750);
      setIsSuccess(false);
      setErrorMessage('');
    }
  }, [isOpen, user?.full_name, user?.avatar_url, profile?.target_score]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving.current || isSuccess) return;
    if (!fullName.trim()) {
      setErrorMessage('Vui lòng nhập họ và tên');
      return;
    }

    saving.current = true;
    setIsLoading(true);
    setErrorMessage('');
    try {
      await api.updateProfile({
        full_name: fullName.trim(),
        avatar_url: avatarUrl.trim(),
        target_score: targetScore,
      });
      await refreshMe();
      setIsSuccess(true);
      setSafeTimeout(() => {
        setIsSuccess(false);
        onClose();
      }, 800);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Cập nhật thông tin thất bại, vui lòng thử lại.');
    } finally {
      saving.current = false;
      setIsLoading(false);
    }
  };

  const handleAvatarFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      validateAvatarFile(file);
      setIsUploadingAvatar(true);
      const result = await api.uploadAvatar(file);
      setAvatarUrl(result.avatar_url);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Không thể tải ảnh đại diện lên.');
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white w-full max-w-md rounded-xl shadow-2xl border border-slate-100 overflow-hidden animate-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/50">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center">
              <UserIcon className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-slate-800 text-base">Chỉnh sửa hồ sơ</h3>
              <p className="text-xs text-slate-500">Cập nhật thông tin cá nhân của bạn</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {errorMessage && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
              {errorMessage}
            </div>
          )}

          {isSuccess && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold flex items-center gap-2">
              <Check className="w-4 h-4" />
              <span>Cập nhật hồ sơ thành công!</span>
            </div>
          )}

          {/* Avatar Preview & Selection */}
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
              Ảnh đại diện
            </label>
            <div className="flex items-center gap-4 mb-3">
              <div className="relative w-16 h-16 rounded-full overflow-hidden border-2 border-blue-500 bg-slate-100 shrink-0 shadow-xs">
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt="Avatar"
                    className="w-full h-full object-cover"
                    onError={() => {
                      setAvatarUrl('');
                    }}
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-slate-400">
                    <UserIcon className="w-8 h-8" />
                  </div>
                )}
                <div className="absolute inset-0 bg-black/20 flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity cursor-pointer">
                  <Camera className="w-5 h-5 text-white" />
                </div>
              </div>
              <div className="flex-1">
                <label className="inline-flex items-center gap-2 px-3 py-2 mb-2 rounded-xl border border-blue-200 bg-blue-50 text-blue-700 text-xs font-bold cursor-pointer hover:bg-blue-100">
                  <Camera className="w-3.5 h-3.5" />
                  <span>{isUploadingAvatar ? 'Đang tải...' : 'Chọn ảnh từ máy'}</span>
                  <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleAvatarFileChange} disabled={isUploadingAvatar} className="sr-only" />
                </label>
                <input
                  type="text"
                  value={avatarUrl}
                  onChange={(e) => setAvatarUrl(e.target.value)}
                  placeholder="Dán link ảnh (URL)..."
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500 transition-all"
                />
                <p className="text-[11px] text-slate-400 mt-1">Dán liên kết ảnh hoặc chọn mẫu bên dưới</p>
              </div>
            </div>

            {/* Preset Avatars */}
            <div className="flex items-center gap-2 pt-1">
              {PRESET_AVATARS.map((url, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setAvatarUrl(url)}
                  className={`w-9 h-9 rounded-full overflow-hidden border-2 transition-all cursor-pointer ${
                    avatarUrl === url ? 'border-blue-600 scale-110 shadow-xs' : 'border-transparent opacity-70 hover:opacity-100'
                  }`}
                >
                  <img src={url} alt={`Preset ${idx}`} className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          </div>

          {/* Full Name */}
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Họ và tên
            </label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Nhập họ và tên..."
              className="w-full px-3.5 py-2.5 text-sm font-semibold border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500 transition-all text-slate-800"
            />
          </div>

          {/* Target Score */}
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Mục tiêu điểm TOEIC: <span className="text-blue-600 font-extrabold">{targetScore}</span>
            </label>
            <input
              type="range"
              min={250}
              max={990}
              step={10}
              value={targetScore}
              onChange={(e) => setTargetScore(Number(e.target.value))}
              className="w-full accent-blue-600 cursor-pointer"
            />
            <div className="flex justify-between text-[11px] text-slate-400 font-mono mt-1">
              <span>250</span>
              <span>550</span>
              <span>750</span>
              <span>990</span>
            </div>
          </div>

          {/* Footer Action */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={isLoading}
              className="px-4 py-2.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isLoading}
              className="px-3.5 sm:px-5 py-2.5 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white text-xs font-bold transition-all shadow-md shadow-blue-500/20 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {isLoading ? (
                <span>Đang lưu...</span>
              ) : (
                <>
                  <Save className="w-3.5 h-3.5" />
                  <span>Lưu thay đổi</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
