import React, { useState, useEffect, useRef } from 'react';
import { useSafeTimers } from '../hooks/useSafeTimers';
import {
  GraduationCap,
  Target,
  Shield,
  Save,
  Check,
  Search,
  Building2,
  ArrowRight,
  AlertCircle,
  Upload,
  UserRound,
  Loader2,
  KeyRound,
  LogOut,
  Link2
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import { validateAvatarFile } from '../utils/avatarUpload';
import { validatePasswordComplexity } from '../utils/formValidation';
import { FieldError } from '../components/common/FieldError';
import { SegmentedTabs } from '../components/ui/SegmentedTabs';

interface ProfilePageProps {
  onNavigate: (path: string) => void;
  onOpenAuth?: (tab?: 'login' | 'register') => void;
}

export const ProfilePage: React.FC<ProfilePageProps> = ({ onNavigate, onOpenAuth }) => {
  const { setSafeTimeout, clearSafeTimeout } = useSafeTimers();
  const { user, profile, refreshMe } = useAuth();

  const [activeTab, setActiveTab] = useState<'study' | 'personal' | 'security'>('study');
  const [educationStatus, setEducationStatus] = useState<'vn' | 'abroad' | 'graduated_working' | 'other'>('vn');
  const [selectedSchoolId, setSelectedSchoolId] = useState<number | null>(null);
  const [schoolSearchQuery, setSchoolSearchQuery] = useState<string>('');
  const [schoolSuggestions, setSchoolSuggestions] = useState<any[]>([]);
  const [isSearchingSchools, setIsSearchingSchools] = useState<boolean>(false);
  const [isDropdownOpen, setIsDropdownOpen] = useState<boolean>(false);

  const [countryName, setCountryName] = useState<string>('');
  const [foreignSchoolName, setForeignSchoolName] = useState<string>('');
  const [targetScore, setTargetScore] = useState<number>(750);
  const [_currentLevel, _setCurrentLevel] = useState<string>('300–500');
  const [dailyMinutes, setDailyMinutes] = useState<number>(45);
  const [examTimeline, setExamTimeline] = useState<string>('3-6 tháng');
  const [showSchoolOnLeaderboard, setShowSchoolOnLeaderboard] = useState<boolean>(false);

  // Personal info tab state
  const [fullName, setFullName] = useState<string>('');
  const [avatarUrl, setAvatarUrl] = useState<string>('');
  const [isUploadingAvatar, setIsUploadingAvatar] = useState<boolean>(false);
  const [showAvatarUrlInput, setShowAvatarUrlInput] = useState<boolean>(false);

  // Security tab state
  const [currentPassword, setCurrentPassword] = useState<string>('');
  const [newPassword, setNewPassword] = useState<string>('');
  const [confirmNewPassword, setConfirmNewPassword] = useState<string>('');
  const [isChangingPassword, setIsChangingPassword] = useState<boolean>(false);
  const savingProfile = useRef(false);
  const changingPassword = useRef(false);
  const [passwordValidated, setPasswordValidated] = useState(false);
  const currentPasswordError = !currentPassword ? 'Nhập mật khẩu hiện tại.' : null;
  const newPasswordError = validatePasswordComplexity(newPassword, 'Mật khẩu mới');
  const confirmPasswordError = !confirmNewPassword || newPassword !== confirmNewPassword
    ? 'Nhập lại đúng mật khẩu mới.' : null;
  const [passwordStatus, setPasswordStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isLoggingOutOthers, setIsLoggingOutOthers] = useState<boolean>(false);
  const [sessionStatus, setSessionStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveSuccess, setSaveSuccess] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string>('');

  const searchDebounceRef = useRef<any>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Initialize fields from user & profile
  useEffect(() => {
    if (user) {
      setFullName(user.full_name || '');
      setAvatarUrl(user.avatar_url || '');
    }
    if (profile) {
      const p = profile as any;
      if (p.education_status) setEducationStatus(p.education_status);
      if (p.school_id) setSelectedSchoolId(p.school_id);
      if (p.school_name) setSchoolSearchQuery(p.school_name);
      if (p.country_name) setCountryName(p.country_name);
      if (p.foreign_school_name) setForeignSchoolName(p.foreign_school_name);
      if (p.target_score) setTargetScore(p.target_score);
      if (p.daily_minutes) setDailyMinutes(p.daily_minutes);
      if (p.exam_timeline) setExamTimeline(p.exam_timeline);
      if (p.show_school_on_leaderboard !== undefined) {
        setShowSchoolOnLeaderboard(Boolean(p.show_school_on_leaderboard));
      }
    }
  }, [user, profile]);

  // Click outside listener for school dropdown
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Debounced school autocomplete query
  const handleSchoolInputChange = (val: string) => {
    setSchoolSearchQuery(val);
    setSelectedSchoolId(null);
    setIsDropdownOpen(true);

    if (searchDebounceRef.current) clearSafeTimeout(searchDebounceRef.current);
    if (!val.trim()) {
      setSchoolSuggestions([]);
      return;
    }

    searchDebounceRef.current = setSafeTimeout(async () => {
      setIsSearchingSchools(true);
      try {
        const res = await api.searchSchools(val, undefined, 8);
        if (res && res.items) {
          setSchoolSuggestions(res.items);
        }
      } catch (err) {
        console.error('Failed to search schools:', err);
      } finally {
        setIsSearchingSchools(false);
      }
    }, 200);
  };

  const handleSelectSchool = (school: any) => {
    setSelectedSchoolId(school.id);
    const displayName = school.short_name ? `${school.name} (${school.short_name})` : school.name;
    setSchoolSearchQuery(displayName);
    setIsDropdownOpen(false);
  };

  const handleSaveProfile = async () => {
    if (savingProfile.current) return;
    savingProfile.current = true;
    setIsSaving(true);
    setErrorMessage('');
    setSaveSuccess(false);

    try {
      await api.updateProfile({
        full_name: fullName.trim(),
        avatar_url: avatarUrl.trim(),
        education_status: educationStatus,
        school_id: educationStatus === 'vn' ? selectedSchoolId : null,
        school_name: educationStatus === 'vn' ? schoolSearchQuery.trim() : '',
        country_name: educationStatus === 'abroad' ? countryName.trim() : '',
        foreign_school_name: educationStatus === 'abroad' ? foreignSchoolName.trim() : '',
        target_score: targetScore,
        daily_minutes: dailyMinutes,
        exam_timeline: examTimeline,
        show_school_on_leaderboard: showSchoolOnLeaderboard,
      });

      await refreshMe();
      setSaveSuccess(true);
      setSafeTimeout(() => setSaveSuccess(false), 3000);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Không thể lưu hồ sơ, vui lòng thử lại.');
    } finally {
      savingProfile.current = false;
      setIsSaving(false);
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

  if (!user) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-xl p-8 border border-slate-200/90 shadow-xl text-center space-y-4">
          <div className="w-14 h-14 rounded-lg bg-blue-50 text-[#1E3A8A] flex items-center justify-center mx-auto border border-blue-200 font-bold text-xl">
            🎓
          </div>
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-slate-900">Vui lòng đăng nhập</h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              Bạn cần đăng nhập để thiết lập trường đại học, mục tiêu điểm số và lộ trình cá nhân hóa.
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

  return (
    <div className="min-h-screen bg-[#F8FAFD] py-8 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Breadcrumb & Title */}
        <div>
          <div className="text-[11px] font-bold text-slate-400 tracking-wider uppercase mb-1">
            TRANG CHỦ / HỒ SƠ HỌC VIÊN
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight flex items-center gap-2.5">
            <span className="text-[#1E3A8A]">♙</span> Hồ sơ học viên
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Quản lý thông tin học tập và mục tiêu TOEIC của bạn.
          </p>
        </div>

        {/* Tabs */}
        <SegmentedTabs
          variant="underline"
          items={[
            { id: 'study', label: 'Thông tin học tập' },
            { id: 'personal', label: 'Thông tin cá nhân' },
            { id: 'security', label: 'Bảo mật & Tài khoản' },
          ]}
          activeId={activeTab}
          onChange={(id) => setActiveTab(id as 'study' | 'personal' | 'security')}
          ariaLabel="Danh mục hồ sơ cá nhân"
        />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => onNavigate('/onboarding/survey')}
            className="flex items-center justify-between rounded-lg border border-blue-200 bg-blue-50/70 px-4 py-3 text-left hover:bg-blue-100 transition-colors"
          >
            <span>
              <strong className="block text-sm text-blue-900">Cập nhật khảo sát mục tiêu</strong>
              <span className="text-xs text-blue-700">Điều chỉnh mục tiêu, thời gian và kỹ năng ưu tiên</span>
            </span>
            <ArrowRight className="w-4 h-4 text-blue-700 shrink-0" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/onboarding/placement')}
            className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-left hover:bg-emerald-100 transition-colors"
          >
            <span>
              <strong className="block text-sm text-emerald-900">Làm bài kiểm tra đầu vào</strong>
              <span className="text-xs text-emerald-700">Cập nhật điểm xuất phát và lộ trình cá nhân</span>
            </span>
            <ArrowRight className="w-4 h-4 text-emerald-700 shrink-0" />
          </button>
        </div>

        {errorMessage && (
          <div className="p-4 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {saveSuccess && (
          <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0 text-emerald-600" />
            <span>Thông tin hồ sơ học viên đã được lưu thành công vào hệ thống!</span>
          </div>
        )}

        {/* TAB 1: THÔNG TIN HỌC TẬP (MOCKUP 04) */}
        {activeTab === 'study' && (
          <div key="study" className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start animate-surface-enter">
            {/* Left Column: Trường đại học đang học */}
            <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200/90 p-6 sm:p-7 shadow-xs space-y-6">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-blue-50 text-[#1E3A8A] flex items-center justify-center">
                  <GraduationCap className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">Trường đại học đang học</h2>
                  <p className="text-xs text-slate-500">
                    Chọn trạng thái học tập để nhận gợi ý lộ trình và tham gia cộng đồng trường.
                  </p>
                </div>
              </div>

              {/* Status Radio Choices */}
              <div className="space-y-2.5">
                {[
                  { id: 'vn', label: 'Đang học đại học tại Việt Nam' },
                  { id: 'abroad', label: 'Du học sinh' },
                  { id: 'graduated_working', label: 'Đã tốt nghiệp / Đi làm / Khác' },
                ].map((st) => (
                  <div
                    key={st.id}
                    onClick={() => setEducationStatus(st.id as any)}
                    className={`flex items-center gap-3 p-3.5 rounded-lg border transition-all cursor-pointer ${
                      educationStatus === st.id
                        ? 'border-[#1E3A8A] bg-blue-50/50 shadow-xs'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div
                      className={`w-4 h-4 rounded-md border-2 flex items-center justify-center ${
                        educationStatus === st.id ? 'border-[#1E3A8A]' : 'border-slate-300'
                      }`}
                    >
                      {educationStatus === st.id && (
                        <div className="w-2 h-2 rounded-full bg-[#1E3A8A]" />
                      )}
                    </div>
                    <span className="text-xs sm:text-sm font-semibold text-slate-800">
                      {st.label}
                    </span>
                  </div>
                ))}
              </div>

              {/* Conditional Inputs */}
              {educationStatus === 'vn' && (
                <div className="space-y-3 pt-2" ref={dropdownRef}>
                  <label className="text-xs font-bold text-slate-700 block">
                    Tìm trường đại học
                  </label>
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={schoolSearchQuery}
                      onChange={(e) => handleSchoolInputChange(e.target.value)}
                      onFocus={() => {
                        if (schoolSuggestions.length > 0) setIsDropdownOpen(true);
                      }}
                      placeholder="Nhập tên trường, tên viết tắt hoặc mã trường (HUST, NEU, FTU...)"
                      className="w-full h-11 pl-10 pr-4 rounded-lg bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-900 focus:bg-white focus:border-[#1E3A8A] focus:ring-2 focus:ring-blue-100 outline-none transition-all"
                    />
                    {isSearchingSchools && (
                      <div className="absolute right-3.5 top-1/2 -translate-y-1/2">
                        <Loader2 className="w-4 h-4 text-[#1E3A8A] animate-spin" />
                      </div>
                    )}

                    {/* Autocomplete Dropdown Menu */}
                    {isDropdownOpen && schoolSuggestions.length > 0 && (
                      <div className="absolute left-0 right-0 top-full mt-1.5 bg-white rounded-xl border border-slate-200 shadow-xl max-h-60 overflow-y-auto z-30 p-1.5 divide-y divide-slate-50">
                        {schoolSuggestions.map((s) => (
                          <div
                            key={s.id}
                            onClick={() => handleSelectSchool(s)}
                            className="p-2.5 rounded-xl hover:bg-blue-50 text-xs text-slate-800 font-semibold cursor-pointer flex items-center justify-between gap-2 transition-colors"
                          >
                            <div className="flex items-center gap-2 line-clamp-1">
                              <Building2 className="w-3.5 h-3.5 text-[#1E3A8A] shrink-0" />
                              <span>{s.display_name}</span>
                            </div>
                            {s.code && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 uppercase shrink-0">
                                {s.code}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Dữ liệu trường học chuẩn hóa theo danh mục Bộ GD&ĐT. Hỗ trợ tìm theo tên chính thức, mã trường và viết tắt.
                  </p>
                </div>
              )}

              {educationStatus === 'abroad' && (
                <div className="space-y-4 pt-2">
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">
                      Quốc gia du học
                    </label>
                    <input
                      type="text"
                      value={countryName}
                      onChange={(e) => setCountryName(e.target.value)}
                      placeholder="Ví dụ: Nhật Bản, Úc, Hàn Quốc, Mỹ, Canada..."
                      className="w-full h-11 px-4 rounded-lg bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-900 focus:bg-white focus:border-[#1E3A8A] focus:ring-2 focus:ring-blue-100 outline-none transition-all"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">
                      Tên trường đang học (không bắt buộc)
                    </label>
                    <input
                      type="text"
                      value={foreignSchoolName}
                      onChange={(e) => setForeignSchoolName(e.target.value)}
                      placeholder="Nhập tên trường đại học nước ngoài"
                      className="w-full h-11 px-4 rounded-lg bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-900 focus:bg-white focus:border-[#1E3A8A] focus:ring-2 focus:ring-blue-100 outline-none transition-all"
                    />
                  </div>
                </div>
              )}

              {educationStatus === 'graduated_working' && (
                <div className="p-4 rounded-lg bg-blue-50/70 border border-blue-200 text-xs text-blue-900 space-y-1">
                  <p className="font-bold">✓ Không cần chọn trường</p>
                  <p className="text-blue-700">
                    Bạn vẫn có thể sử dụng đầy đủ 100% các tính năng luyện thi TOEIC, lộ trình học và đề thi chuẩn ETS.
                  </p>
                </div>
              )}
            </div>

            {/* Right Column: Mục tiêu TOEIC & Quyền riêng tư */}
            <div className="lg:col-span-5 space-y-6">
              {/* Card 1: Mục tiêu TOEIC */}
              <div className="bg-white rounded-xl border border-slate-200/90 p-6 sm:p-7 shadow-xs space-y-5">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                    <Target className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-900">Mục tiêu TOEIC</h2>
                    <p className="text-xs text-slate-500">Mức điểm bạn đang hướng tới</p>
                  </div>
                </div>

                {/* Score Target Grid */}
                <div className="grid grid-cols-3 gap-2.5">
                  {[450, 550, 650, 750, 850, 990].map((sc) => (
                    <button
                      key={sc}
                      type="button"
                      onClick={() => setTargetScore(sc)}
                      className={`py-2.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                        targetScore === sc
                          ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white shadow-xs'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {sc}+
                    </button>
                  ))}
                </div>

                {/* Study Time Per Day */}
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-2">
                    Thời gian học mỗi ngày
                  </label>
                  <div className="grid grid-cols-4 gap-2">
                    {[15, 30, 45, 60].map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setDailyMinutes(m)}
                        className={`py-2 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                          dailyMinutes === m
                            ? 'border-[#1E3A8A] bg-blue-50 text-blue-700'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {m} phút
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-3.5 rounded-lg bg-amber-50/80 border border-amber-200 text-[11px] text-amber-900 font-medium">
                  ✦ Gợi ý: Điểm TOEIC mục tiêu được dùng để điều chỉnh lộ trình bài học và độ khó thích ứng.
                </div>
              </div>

              {/* Card 2: Quyền riêng tư */}
              <div className="bg-white rounded-xl border border-slate-200/90 p-6 sm:p-7 shadow-xs space-y-4">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                    <Shield className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-900">Quyền riêng tư</h2>
                    <p className="text-xs text-slate-500">Kiểm soát thông tin hiển thị công khai</p>
                  </div>
                </div>

                <label className="flex items-start gap-3 p-3.5 rounded-lg border border-slate-200 bg-slate-50/50 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showSchoolOnLeaderboard}
                    onChange={(e) => setShowSchoolOnLeaderboard(e.target.checked)}
                    className="w-4 h-4 rounded text-[#1E3A8A] focus:ring-blue-500 mt-0.5 cursor-pointer"
                  />
                  <div className="text-xs text-slate-700">
                    <span className="font-bold text-slate-900 block">Công khai trường đang học</span>
                    <span>Hiển thị tên trường bên cạnh tên học viên trên Bảng xếp hạng thi đua.</span>
                  </div>
                </label>

                <div className="pt-2">
                  <button
                    type="button"
                    onClick={handleSaveProfile}
                    disabled={isSaving}
                    className="w-full py-3 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white font-bold text-xs sm:text-sm shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {isSaving ? (
                      <Loader2 className="w-4 h-4 text-white animate-spin" />
                    ) : (
                      <Save className="w-4 h-4" />
                    )}
                    <span>{isSaving ? 'Đang lưu...' : '✓ Lưu thay đổi'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: THÔNG TIN CÁ NHÂN */}
        {activeTab === 'personal' && (
          <div key="personal" className="bg-white rounded-xl border border-slate-200/90 p-6 sm:p-8 surface-elevated max-w-2xl space-y-5 animate-surface-enter">
            <h2 className="text-base font-bold text-slate-900">Hồ sơ cá nhân</h2>
            <div className="space-y-4">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Họ và tên</label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full h-11 px-4 rounded-lg bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-900 focus:bg-white focus:border-[#1E3A8A] outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Email đăng nhập</label>
                <input
                  type="email"
                  disabled
                  value={user.email}
                  className="w-full h-11 px-4 rounded-lg bg-slate-100 border border-slate-200 text-xs sm:text-sm text-slate-500 cursor-not-allowed"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Ảnh đại diện</label>
                <div className="flex flex-wrap items-center gap-3 mb-2">
                  <div className="w-16 h-16 rounded-full overflow-hidden border-2 border-indigo-200 bg-slate-100 shrink-0 flex items-center justify-center">
                    {avatarUrl ? <img src={avatarUrl} alt="Ảnh đại diện" className="w-full h-full object-cover" /> : <UserRound className="w-7 h-7 text-slate-400" />}
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-indigo-200 bg-[#EEF2FF] text-[#1E3A8A] text-xs font-bold cursor-pointer hover:bg-indigo-100 transition-colors">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{isUploadingAvatar ? 'Đang tải...' : 'Tải ảnh từ máy'}</span>
                      <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleAvatarFileChange} disabled={isUploadingAvatar} className="sr-only" />
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowAvatarUrlInput((prev) => !prev)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1E3A8A] hover:underline px-2 py-1.5 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      <span>{showAvatarUrlInput ? 'Ẩn ô link ảnh ngoài' : 'Hoặc dùng link ảnh ngoài'}</span>
                    </button>
                  </div>
                </div>
                {showAvatarUrlInput && (
                  <input
                    type="text"
                    value={avatarUrl}
                    onChange={(e) => setAvatarUrl(e.target.value)}
                    placeholder="Dán link ảnh https://..."
                    className="mt-2 w-full h-11 px-4 rounded-lg bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-900 focus:bg-white focus:border-[#1E3A8A] outline-none"
                  />
                )}
              </div>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={handleSaveProfile}
                  disabled={isSaving}
                  className="px-4 sm:px-6 py-2.5 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white font-bold text-xs btn-primary-elevated btn-tactile active:scale-[0.98] transition-all duration-100 cursor-pointer"
                >
                  {isSaving ? 'Đang lưu...' : 'Lưu thông tin cá nhân'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: BẢO MẬT & TÀI KHOẢN */}
        {activeTab === 'security' && (
          <div key="security" className="max-w-2xl space-y-5 animate-surface-enter">
            <div className="bg-white rounded-xl border border-slate-200/90 p-6 sm:p-7 surface-elevated space-y-4">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Shield className="w-4 h-4 text-[#1E3A8A]" />
                <span>Thông tin tài khoản</span>
              </h2>
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-2">
                <div className="flex justify-between items-center">
                  <span>Vai trò tài khoản:</span>
                  <span className="font-bold text-slate-900 uppercase">{user.role}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span>Mã giới thiệu của bạn:</span>
                  <span className="font-bold text-[#1E3A8A]">{(profile as any)?.referral_code || `RT${100000 + user.id}`}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span>Trạng thái bảo mật:</span>
                  <span className="text-[#0F766E] font-bold">✓ Đang hoạt động an toàn</span>
                </div>
              </div>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (changingPassword.current) return;
                setPasswordValidated(true);
                setPasswordStatus(null);
                if (currentPasswordError || newPasswordError || confirmPasswordError) return;
                changingPassword.current = true;
                setIsChangingPassword(true);
                try {
                  await api.changePassword({
                    current_password: currentPassword,
                    new_password: newPassword,
                    confirm_password: confirmNewPassword,
                  });
                  setCurrentPassword('');
                  setNewPassword('');
                  setConfirmNewPassword('');
                  setPasswordValidated(false);
                  setPasswordStatus({ type: 'success', text: 'Đổi mật khẩu thành công! Các phiên cũ trên thiết bị khác đã được thu hồi.' });
                } catch (err: any) {
                  setPasswordStatus({ type: 'error', text: err?.message || 'Không thể đổi mật khẩu lúc này.' });
                } finally {
                  changingPassword.current = false;
                  setIsChangingPassword(false);
                }
              }}
              className="bg-white rounded-xl border border-slate-200/90 p-6 sm:p-7 surface-elevated space-y-4"
            >
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#1E3A8A]" />
                <h3 className="text-base font-bold text-slate-900">Đổi mật khẩu</h3>
              </div>
              <p className="text-xs text-slate-500">
                Mật khẩu mới cần tối thiểu 8 ký tự, gồm chữ hoa, chữ thường và chữ số.
              </p>

              {passwordStatus && (
                <div
                  role={passwordStatus.type === 'error' ? 'alert' : 'status'}
                  className={`p-3 rounded-lg border text-xs font-medium ${
                    passwordStatus.type === 'success'
                      ? 'bg-teal-50 border-teal-200 text-[#0F766E]'
                      : 'bg-rose-50 border-rose-200 text-rose-700'
                  }`}
                >
                  {passwordStatus.text}
                </div>
              )}

              <div className="space-y-3">
                <div>
                  <label htmlFor="profile-current-password" className="text-xs font-bold text-slate-700 block mb-1">Mật khẩu hiện tại</label>
                  <input
                    id="profile-current-password"
                    maxLength={128}
                    aria-describedby={passwordValidated && currentPasswordError ? 'profile-current-password-error' : undefined}
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Nhập mật khẩu hiện tại"
                    className="w-full h-11 px-4 rounded-lg bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-900 focus:bg-white focus:border-[#1E3A8A] outline-none"
                  />
                  <FieldError id="profile-current-password-error" message={passwordValidated ? currentPasswordError : null} />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="profile-new-password" className="text-xs font-bold text-slate-700 block mb-1">Mật khẩu mới</label>
                    <input
                      id="profile-new-password"
                      maxLength={128}
                      aria-describedby={passwordValidated && newPasswordError ? 'profile-new-password-error' : undefined}
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Tối thiểu 8 ký tự"
                      className="w-full h-11 px-4 rounded-lg bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-900 focus:bg-white focus:border-[#1E3A8A] outline-none"
                    />
                    <FieldError id="profile-new-password-error" message={passwordValidated ? newPasswordError : null} />
                  </div>
                  <div>
                    <label htmlFor="profile-confirm-password" className="text-xs font-bold text-slate-700 block mb-1">Xác nhận mật khẩu mới</label>
                    <input
                      id="profile-confirm-password"
                      maxLength={128}
                      aria-describedby={passwordValidated && confirmPasswordError ? 'profile-confirm-password-error' : undefined}
                      type="password"
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      placeholder="Nhập lại mật khẩu mới"
                      className="w-full h-11 px-4 rounded-lg bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-900 focus:bg-white focus:border-[#1E3A8A] outline-none"
                    />
                    <FieldError id="profile-confirm-password-error" message={passwordValidated ? confirmPasswordError : null} />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={isChangingPassword}
                className="px-5 py-2.5 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white font-bold text-xs btn-primary-elevated btn-tactile transition-all disabled:opacity-50 cursor-pointer inline-flex items-center gap-2"
              >
                {isChangingPassword ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <KeyRound className="w-3.5 h-3.5" />}
                <span>{isChangingPassword ? 'Đang cập nhật...' : 'Cập nhật mật khẩu'}</span>
              </button>
            </form>

            <div className="bg-white rounded-xl border border-slate-200/90 p-6 sm:p-7 surface-elevated space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <LogOut className="w-4 h-4 text-[#B45309]" />
                    <span>Phiên đăng nhập trên thiết bị khác</span>
                  </h3>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Thu hồi quyền truy cập của mọi trình duyệt và điện thoại khác đang đăng nhập tài khoản này (giữ nguyên phiên hiện tại).
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isLoggingOutOthers}
                  onClick={async () => {
                    setSessionStatus(null);
                    setIsLoggingOutOthers(true);
                    try {
                      const res = await api.logoutOtherDevices();
                      setSessionStatus({ type: 'success', text: res?.message || 'Đã đăng xuất khỏi các thiết bị khác.' });
                    } catch (err: any) {
                      setSessionStatus({ type: 'error', text: err?.message || 'Không thể thực hiện thao tác lúc này.' });
                    } finally {
                      setIsLoggingOutOthers(false);
                    }
                  }}
                  className="px-4 py-2.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-xs transition-colors shrink-0 disabled:opacity-50 cursor-pointer inline-flex items-center justify-center gap-1.5"
                >
                  {isLoggingOutOthers ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <LogOut className="w-3.5 h-3.5" />}
                  <span>{isLoggingOutOthers ? 'Đang xử lý...' : 'Đăng xuất khỏi các thiết bị khác'}</span>
                </button>
              </div>
              {sessionStatus && (
                <div
                  role={sessionStatus.type === 'error' ? 'alert' : 'status'}
                  className={`p-3 rounded-lg border text-xs font-medium ${
                    sessionStatus.type === 'success'
                      ? 'bg-teal-50 border-teal-200 text-[#0F766E]'
                      : 'bg-rose-50 border-rose-200 text-rose-700'
                  }`}
                >
                  {sessionStatus.text}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
