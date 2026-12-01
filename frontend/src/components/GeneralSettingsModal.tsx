import { PlaybackSpeedControl } from './PlaybackSpeedControl';
import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Settings,
  Bot,
  MessageSquare,
  Sparkles,
  Volume2,
  Zap,
  Crown,
  Lightbulb,
  BookOpen,
  RotateCcw,
  FastForward,
  Check,
  Globe,
  Sliders,
  Sun,
  Moon,
  MessageSquareHeart,
  Music,
  Play,
  Pause,
  Repeat,
  AlertCircle,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import { useSettings } from '../context/SettingsContext';
import { useAuth } from '../context/AuthContext';
import { TRANSLATIONS } from '../i18n/translations';
import { useOptionalBackgroundMusic, parseYouTubeUrl } from '../context/BackgroundMusicContext';

interface GeneralSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenRBAC?: () => void;
  onOpenFeedback?: () => void;
  initialSection?: 'general' | 'bgm';
}

const PRESET_SPEEDS = [0.2, 0.25, 0.5, 0.75, 1.0, 1.25, 1.5, 2.0, 2.5, 3.0];

const BGM_PRESETS = [
  {
    id: 'lofi-chill',
    labelVi: 'Lofi Chill Study',
    labelEn: 'Lofi Chill Study',
    url: 'https://www.youtube.com/watch?v=jfKfPfyJRdk',
  },
  {
    id: 'piano-focus',
    labelVi: 'Piano Tập Trung',
    labelEn: 'Focus Piano',
    url: 'https://www.youtube.com/watch?v=4oStw0r33so',
  },
  {
    id: 'study-1am',
    labelVi: 'Lofi Đêm Khuya',
    labelEn: '1 A.M Study Session',
    url: 'https://www.youtube.com/watch?v=lTRiuFIWV54',
  },
] as const;

export const GeneralSettingsModal: React.FC<GeneralSettingsModalProps> = ({
  isOpen,
  onClose,
  onOpenRBAC,
  onOpenFeedback,
  initialSection = 'general',
}) => {
  const {
    settings,
    updateSettings,
    setLanguage,
    toggleFloatingAITutor,
    toggleFloatingChat,
    toggleSfx,
    toggleAutoAdvance,
    toggleSkipIntro,
    toggleSongNgu,
    toggleDanChung,
    toggleMeoLamBai,
    toggleTuVung,
    setPlaybackSpeed,
    setVisualEffects,
    resetSettings,
  } = useSettings();

  const { user } = useAuth();
  const isVipUser = Boolean(user?.is_vip || user?.role === 'vip' || user?.role === 'admin');

  const lang = settings.language || (typeof window !== 'undefined' && localStorage.getItem('app_language') === 'en' ? 'en' : 'vi');
  const bgm = useOptionalBackgroundMusic();
  const bgmSectionRef = useRef<HTMLDivElement | null>(null);
  const bgmUrlInputRef = useRef<HTMLInputElement | null>(null);
  const [bgmUrlInput, setBgmUrlInput] = useState(bgm ? bgm.youtubeUrl : (settings.bgmYoutubeUrl || ''));
  const [bgmLocalError, setBgmLocalError] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() =>
    typeof document !== 'undefined' ? Boolean(document.fullscreenElement) : false
  );

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const handleToggleFullscreen = async () => {
    try {
      if (typeof document === 'undefined') return;
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
      } else {
        await document.exitFullscreen?.();
      }
    } catch {
      // Ignore fullscreen denial in restricted browsers/jsdom
    }
  };

  const savedBgmUrl = bgm ? bgm.youtubeUrl : (settings.bgmYoutubeUrl || '');
  const bgmEnabled = bgm ? bgm.isEnabled : Boolean(settings.bgmEnabled);
  const bgmVolume = bgm ? bgm.volume : (typeof settings.bgmVolume === 'number' ? settings.bgmVolume : 25);
  const bgmLoop = bgm ? bgm.loop : settings.bgmLoop !== false;
  const bgmAutoPause = bgm ? bgm.autoPauseOnStudyAudio : settings.bgmAutoPauseOnStudyAudio !== false;
  const bgmHasValidUrl = bgm ? bgm.hasValidUrl : parseYouTubeUrl(savedBgmUrl).isValid;
  const bgmIsPlaying = bgm ? bgm.isPlaying : false;
  const bgmAutoplayBlocked = bgm ? bgm.autoplayBlocked : false;
  const bgmError = bgmLocalError || (bgm ? bgm.error : null);
  const bgmTrackTitle = (bgm?.trackTitle || '').trim() || (lang === 'en' ? 'YouTube Focus Music' : 'Nhạc nền YouTube');

  useEffect(() => {
    if (isOpen) {
      setBgmUrlInput(savedBgmUrl);
      setBgmLocalError(null);
      if (initialSection === 'bgm') {
        window.setTimeout(() => {
          bgmSectionRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
          if (!savedBgmUrl) {
            bgmUrlInputRef.current?.focus?.();
          }
        }, 40);
      }
    }
  }, [isOpen, initialSection, savedBgmUrl]);

  const handleSaveAndPlayBgm = () => {
    if (bgm) {
      const res = bgm.saveAndPlayUrl(bgmUrlInput);
      setBgmLocalError(res.ok ? null : (res.error || null));
    } else {
      const parsed = parseYouTubeUrl(bgmUrlInput);
      if (!parsed.isValid) {
        setBgmLocalError(
          lang === 'en'
            ? 'Invalid YouTube link. Please paste a youtube.com, youtu.be, or music.youtube.com link.'
            : 'Link YouTube không hợp lệ. Vui lòng dán link youtube.com, youtu.be hoặc music.youtube.com.'
        );
        return;
      }
      setBgmLocalError(null);
      updateSettings({ bgmYoutubeUrl: parsed.normalizedUrl, bgmEnabled: true });
    }
  };

  const handleSelectBgmPreset = (presetUrl: string) => {
    setBgmUrlInput(presetUrl);
    setBgmLocalError(null);
    if (bgm) {
      const res = bgm.saveAndPlayUrl(presetUrl);
      setBgmLocalError(res.ok ? null : (res.error || null));
    } else {
      const parsed = parseYouTubeUrl(presetUrl);
      if (parsed.isValid) {
        updateSettings({ bgmYoutubeUrl: parsed.normalizedUrl, bgmEnabled: true });
      }
    }
  };

  const handleClearBgmUrl = () => {
    setBgmUrlInput('');
    setBgmLocalError(null);
    if (bgm) {
      bgm.clearUrl();
    } else {
      updateSettings({ bgmYoutubeUrl: '', bgmEnabled: false });
    }
  };
  const t = TRANSLATIONS[lang] || TRANSLATIONS.vi;

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
      {/* Backdrop */}
      <div className="fixed inset-0" onClick={onClose} />

      {/* Modal Dialog */}
      <div className="relative w-full max-w-lg bg-white dark:bg-[#131C31] rounded-xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[90vh] z-10 animate-surface-enter">
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-[#EEF2FF] text-[#1E3A8A] flex items-center justify-center shadow-xs">
              <Settings className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">{t.settingsTitle}</h2>
              <p className="text-xs text-slate-500">{t.settingsSubtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer"
            title={lang === 'en' ? 'Close settings' : 'Đóng cài đặt'}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-6">
          {/* SECTION 0: NGÔN NGỮ GIAO DIỆN (INTERFACE LANGUAGE) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-[#1E3A8A]" />
                {t.interfaceLanguage}
              </span>
              <span className="text-[11px] text-slate-400 font-medium">
                {lang === 'en' ? 'English (US)' : 'Tiếng Việt'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 bg-slate-100 p-1.5 rounded-lg border border-slate-200">
              <button
                type="button"
                onClick={() => setLanguage('vi')}
                className={`py-2 px-3 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center justify-center gap-2 ${
                  lang === 'vi'
                    ? 'bg-white text-[#1E3A8A] shadow-2xs ring-1 ring-blue-500/20'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span className="text-sm">🇻🇳</span>
                <span>Tiếng Việt</span>
                {lang === 'vi' && <Check className="w-3.5 h-3.5 text-[#1E3A8A] ml-auto" />}
              </button>

              <button
                type="button"
                onClick={() => setLanguage('en')}
                className={`py-2 px-3 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center justify-center gap-2 ${
                  lang === 'en'
                    ? 'bg-white text-[#1E3A8A] shadow-2xs ring-1 ring-blue-500/20'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span className="text-sm">🇺🇸</span>
                <span>English</span>
                {lang === 'en' && <Check className="w-3.5 h-3.5 text-[#1E3A8A] ml-auto" />}
              </button>
            </div>
          </div>

          {/* SECTION 0.5: GIAO DIỆN SÁNG / TỐI (LIGHT / DARK THEME) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                {settings.theme === 'dark' ? <Moon className="w-3.5 h-3.5 text-indigo-500" /> : <Sun className="w-3.5 h-3.5 text-amber-500" />}
                {lang === 'en' ? 'Interface Theme' : 'Giao diện hệ thống'}
              </span>
              <span className="text-[11px] text-slate-400 font-medium">
                {settings.theme === 'dark' ? (lang === 'en' ? 'Dark Mode' : 'Giao diện Tối') : (lang === 'en' ? 'Light Mode' : 'Giao diện Sáng')}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 bg-slate-100 p-1.5 rounded-lg border border-slate-200">
              <button
                type="button"
                data-testid="theme-light-btn"
                onClick={() => updateSettings({ theme: 'light' })}
                className={`py-2 px-3 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center justify-center gap-2 ${
                  settings.theme !== 'dark'
                    ? 'bg-white text-amber-600 shadow-2xs ring-1 ring-amber-500/20'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Sun className="w-4 h-4 text-amber-500" />
                <span>{lang === 'en' ? 'Light Mode' : 'Giao diện Sáng'}</span>
                {settings.theme !== 'dark' && <Check className="w-3.5 h-3.5 text-amber-600 ml-auto" />}
              </button>

              <button
                type="button"
                data-testid="theme-dark-btn"
                onClick={() => updateSettings({ theme: 'dark' })}
                className={`py-2 px-3 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center justify-center gap-2 ${
                  settings.theme === 'dark'
                    ? 'bg-white text-indigo-600 shadow-2xs ring-1 ring-indigo-500/20'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Moon className="w-4 h-4 text-indigo-500" />
                <span>{lang === 'en' ? 'Dark Mode' : 'Giao diện Tối'}</span>
                {settings.theme === 'dark' && <Check className="w-3.5 h-3.5 text-indigo-600 ml-auto" />}
              </button>
            </div>

            <button
              type="button"
              data-testid="settings-fullscreen-btn"
              onClick={handleToggleFullscreen}
              className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2">
                {isFullscreen ? (
                  <Minimize2 className="w-4 h-4 text-[#1E3A8A] dark:text-indigo-400" />
                ) : (
                  <Maximize2 className="w-4 h-4 text-[#1E3A8A] dark:text-indigo-400" />
                )}
                <span>{lang === 'en' ? 'Fullscreen Mode' : 'Chế độ toàn màn hình'}</span>
              </span>
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {isFullscreen ? (lang === 'en' ? 'Exit' : 'Đang bật') : (lang === 'en' ? 'Enter' : 'Mở rộng')}
              </span>
            </button>
          </div>

          {/* SECTION 1: NÚT NỔI TIỆN ÍCH (FLOATING BUTTONS) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                {t.floatingButtonsTitle}
              </span>
              <span className="text-[11px] text-slate-400 font-medium">{t.defaultOn}</span>
            </div>

            {/* Visual preview strip */}
            <div className="p-3 bg-gradient-to-r from-slate-100 via-indigo-50/50 to-blue-50/50 rounded-lg border border-slate-200/80 flex items-center justify-between gap-2 text-xs">
              <span className="text-slate-600 text-[11px] font-medium hidden sm:inline">
                {t.previewRightCorner}
              </span>
              <div className="flex items-center gap-2 ml-auto">
                <div
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-[11px] font-bold transition-all shadow-xs ${
                    settings.showFloatingAITutor
                      ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white opacity-100 scale-100'
                      : 'bg-slate-200 text-slate-400 opacity-40 line-through'
                  }`}
                >
                  <Bot className="w-3 h-3" />
                  <span>{t.aiTutorBadge}</span>
                </div>
                <div
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-[11px] font-bold transition-all shadow-xs ${
                    settings.showFloatingChat
                      ? 'bg-[#1E3A8A] text-white opacity-100 scale-100'
                      : 'bg-slate-200 text-slate-400 opacity-40 line-through'
                  }`}
                >
                  <MessageSquare className="w-3 h-3" />
                  <span>{t.messagesBadge}</span>
                </div>
              </div>
            </div>

            {/* Toggle 1: Nút nổi Gia sư AI */}
            <div className="flex items-center justify-between p-3.5 rounded-lg bg-white border border-slate-200/90 shadow-2xs hover:border-indigo-300 transition-all">
              <div className="flex items-start gap-3 min-w-0 pr-3">
                <div className="w-9 h-9 rounded-xl bg-violet-100 text-violet-700 flex items-center justify-center shrink-0 mt-0.5">
                  <Bot className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs sm:text-sm font-bold text-slate-900">
                      {t.floatingAITutorTitle}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-violet-100 text-violet-800 text-[10px] font-bold">
                      {t.defaultOn}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-relaxed mt-0.5">
                    {t.floatingAITutorDesc}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={toggleFloatingAITutor}
                className={`w-12 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${
                  settings.showFloatingAITutor ? 'bg-gradient-to-r from-violet-600 to-indigo-600' : 'bg-slate-200'
                }`}
                title={settings.showFloatingAITutor ? (lang === 'en' ? 'Enabled - Click to hide' : 'Đang bật - Nhấn để ẩn') : (lang === 'en' ? 'Disabled - Click to show' : 'Đang tắt - Nhấn để hiện')}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform transform ${
                    settings.showFloatingAITutor ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {/* Toggle 2: Nút nổi Tin nhắn */}
            <div className="flex items-center justify-between p-3.5 rounded-lg bg-white border border-slate-200/90 shadow-2xs hover:border-blue-300 transition-all">
              <div className="flex items-start gap-3 min-w-0 pr-3">
                <div className="w-9 h-9 rounded-xl bg-[#EEF2FF] text-[#1E3A8A] flex items-center justify-center shrink-0 mt-0.5">
                  <MessageSquare className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs sm:text-sm font-bold text-slate-900">
                      {t.floatingChatTitle}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-[#EEF2FF] text-blue-800 text-[10px] font-bold">
                      {t.defaultOn}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-relaxed mt-0.5">
                    {t.floatingChatDesc}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={toggleFloatingChat}
                className={`w-12 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${
                  settings.showFloatingChat ? 'bg-[#1E3A8A]' : 'bg-slate-200'
                }`}
                title={settings.showFloatingChat ? (lang === 'en' ? 'Enabled - Click to hide' : 'Đang bật - Nhấn để ẩn') : (lang === 'en' ? 'Disabled - Click to show' : 'Đang tắt - Nhấn để hiện')}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform transform ${
                    settings.showFloatingChat ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </div>

          {/* SECTION 2: TRẢI NGHIỆM HỌC TẬP & LÀM BÀI */}
          <div className="space-y-3">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500 block">
              {t.studyExperienceTitle}
            </span>

            {/* Hiệu ứng âm thanh (SFX) */}
            <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-100">
              <div className="flex items-center gap-2.5">
                <Volume2 className="w-4 h-4 text-slate-600" />
                <div>
                  <div className="text-xs font-bold text-slate-800">{t.sfxTitle}</div>
                  <p className="text-[10px] text-slate-500">{t.sfxDesc}</p>
                </div>
              </div>
              <button
                type="button"
                data-testid="settings-sound-effects-toggle"
                onClick={toggleSfx}
                className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer ${
                  settings.sfx ? 'bg-[#1E3A8A]' : 'bg-slate-200'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform transform ${
                    settings.sfx ? 'translate-x-5' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>

                        {/* Bỏ qua đoạn đọc intro */}
            <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-100">
              <div className="flex items-center gap-2.5">
                <FastForward className="w-4 h-4 text-[#1E3A8A]" />
                <div>
                  <div className="text-xs font-bold text-slate-800">{t.skipIntroTitle}</div>
                  <p className="text-[10px] text-slate-500">{t.skipIntroDesc}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={toggleSkipIntro}
                className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer ${
                  settings.skipIntro ? 'bg-[#1E3A8A]' : 'bg-slate-200'
                }`}
                title={settings.skipIntro ? 'Đang bật bỏ qua intro' : 'Đang tắt'}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform transform ${
                    settings.skipIntro ? 'translate-x-5' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>

{/* Tự động chuyển câu */}
            <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-100">
              <div className="flex items-center gap-2.5">
                <Zap className="w-4 h-4 text-amber-500" />
                <div>
                  <div className="text-xs font-bold text-slate-800">{t.autoAdvanceTitle}</div>
                  <p className="text-[10px] text-slate-500">{t.autoAdvanceDesc}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={toggleAutoAdvance}
                className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer ${
                  settings.autoAdvance ? 'bg-[#1E3A8A]' : 'bg-slate-200'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform transform ${
                    settings.autoAdvance ? 'translate-x-5' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>

            {/* Song ngữ (VIP) */}
            <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-100">
              <div className="flex items-center gap-2.5">
                <Crown className="w-4 h-4 text-amber-500" />
                <div>
                  <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    {t.bilingualTitle}
                    <span className="px-1.5 py-0.2 rounded-md bg-amber-100 text-amber-800 text-[10px] font-black">
                      VIP
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-500">{t.bilingualDesc}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!isVipUser) {
                    onOpenRBAC?.();
                    return;
                  }
                  toggleSongNgu();
                }}
                className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer ${
                  settings.songNgu ? 'bg-amber-400' : 'bg-slate-200'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform transform ${
                    settings.songNgu ? 'translate-x-5' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>

            {/* Dẫn chứng đáp án 👑 (Part 3, 4, 6, 7) */}
            <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-100">
              <div className="flex items-center gap-2.5">
                <Crown className="w-4 h-4 text-emerald-600" />
                <div>
                  <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    {t.evidenceTitle}
                    <span className="px-1.5 py-0.2 rounded-md bg-amber-100 text-amber-800 text-[10px] font-black">
                      VIP
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-500">{t.evidenceDesc}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!isVipUser) {
                    onOpenRBAC?.();
                    return;
                  }
                  toggleDanChung();
                }}
                className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer ${
                  settings.danChung ? 'bg-emerald-500' : 'bg-slate-200'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform transform ${
                    settings.danChung ? 'translate-x-5' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>

            {/* Mẹo làm bài Part 5 */}
            <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-100">
              <div className="flex items-center gap-2.5">
                <Lightbulb className="w-4 h-4 text-amber-500" />
                <div>
                  <div className="text-xs font-bold text-slate-800">{t.tipsTitle}</div>
                  <p className="text-[10px] text-slate-500">{t.tipsDesc}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={toggleMeoLamBai}
                className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer ${
                  settings.meoLamBai ? 'bg-[#1E3A8A]' : 'bg-slate-200'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform transform ${
                    settings.meoLamBai ? 'translate-x-5' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>

            {/* Từ vựng quan trọng */}
            <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-100">
              <div className="flex items-center gap-2.5">
                <BookOpen className="w-4 h-4 text-[#1E3A8A]" />
                <div>
                  <div className="text-xs font-bold text-slate-800">{t.vocabTitle}</div>
                  <p className="text-[10px] text-slate-500">{t.vocabDesc}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={toggleTuVung}
                className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer ${
                  settings.tuVung ? 'bg-emerald-600' : 'bg-slate-200'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform transform ${
                    settings.tuVung ? 'translate-x-5' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>
          </div>

          {/* SECTION 3: TỐC ĐỘ PHÁT ÂM THANH MẶC ĐỊNH (AUDIO SPEED SETTINGS & CUSTOM TUNING) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5 text-[#1E3A8A]" />
                {t.audioSpeedTitle}
              </span>
              <div className="flex items-center gap-1.5 text-xs font-mono font-bold text-[#1E3A8A] bg-blue-50 px-2.5 py-0.5 rounded-lg border border-blue-200/80">
                <span>{settings.playbackSpeed.toFixed(2)}x</span>
                {Math.abs(settings.playbackSpeed - 1.0) < 0.01 && (
                  <span className="text-[10px] font-sans font-semibold text-emerald-600">
                    ({t.etsStandard})
                  </span>
                )}
              </div>
            </div>

            {/* Multi-step preset speed pills */}
            <div className="flex flex-wrap gap-1.5 bg-slate-100 p-1.5 rounded-lg border border-slate-200">
              {PRESET_SPEEDS.map((spd) => {
                const isActive = Math.abs(settings.playbackSpeed - spd) < 0.01;
                return (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => setPlaybackSpeed(spd)}
                    className={`flex-1 min-w-[42px] py-1.5 px-1 text-xs font-bold rounded-lg transition-all cursor-pointer text-center ${
                      isActive
                        ? 'bg-[#1E3A8A] text-white shadow-xs scale-102 ring-1 ring-blue-500/30'
                        : 'bg-white/80 text-slate-700 hover:bg-white hover:text-slate-900'
                    }`}
                  >
                    {spd}x
                  </button>
                );
              })}
            </div>

            <PlaybackSpeedControl value={settings.playbackSpeed} onChange={setPlaybackSpeed} min={0.2} className="sm:w-full" />
          </div>

          {/* SECTION 4: NHẠC NỀN TẬP TRUNG (YOUTUBE) */}
          <div ref={bgmSectionRef} data-testid="settings-bgm-section" className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Music className="w-3.5 h-3.5 text-[#1E3A8A]" />
                {lang === 'en' ? 'Focus Background Music (YouTube)' : 'Nhạc nền tập trung (YouTube)'}
              </span>
              <span
                className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${
                  bgmIsPlaying
                    ? 'bg-teal-50 text-[#0F766E] border border-teal-200'
                    : bgmEnabled && bgmHasValidUrl
                    ? 'bg-indigo-50 text-[#1E3A8A] border border-indigo-200'
                    : 'text-slate-400'
                }`}
              >
                {bgmIsPlaying
                  ? (lang === 'en' ? 'Playing' : 'Đang phát')
                  : bgmEnabled && bgmHasValidUrl
                  ? (lang === 'en' ? 'Paused' : 'Đang tạm dừng')
                  : (lang === 'en' ? 'Off' : 'Đang tắt')}
              </span>
            </div>

            <div className="p-4 bg-[#FAF9F5] dark:bg-slate-800/70 rounded-lg border border-[#E7E5E4] dark:border-slate-700 space-y-3.5">
              {/* Master BGM Enable Toggle */}
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-[#EEF2FF] text-[#1E3A8A] dark:bg-indigo-950/60 dark:text-indigo-300 flex items-center justify-center shrink-0">
                    <Music className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      {lang === 'en' ? 'Enable Focus Music Mode' : 'Bật chế độ nhạc nền'}
                    </div>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">
                      {lang === 'en'
                        ? 'Keeps playing smoothly across study tabs'
                        : 'Phát xuyên suốt khi chuyển các tab học tập'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={bgmEnabled}
                  aria-label={lang === 'en' ? 'Toggle background music' : 'Bật tắt chế độ nhạc nền'}
                  data-testid="settings-bgm-enabled-toggle"
                  onClick={() => {
                    if (bgm) bgm.toggleEnabled();
                    else updateSettings({ bgmEnabled: !bgmEnabled });
                  }}
                  className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${
                    bgmEnabled ? 'bg-[#0F766E]' : 'bg-slate-200 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform transform ${
                      bgmEnabled ? 'translate-x-5' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>

              {/* YouTube URL Input + Save & Play + Clear */}
              <div className="space-y-2">
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1">
                    <input
                      ref={bgmUrlInputRef}
                      type="url"
                      value={bgmUrlInput}
                      onChange={(e) => {
                        setBgmUrlInput(e.target.value);
                        if (bgmLocalError) setBgmLocalError(null);
                        if (bgm?.error) bgm.clearError();
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleSaveAndPlayBgm();
                        }
                      }}
                      data-testid="settings-bgm-url-input"
                      aria-label="Link YouTube nhạc nền"
                      aria-invalid={Boolean(bgmError)}
                      aria-describedby={bgmError ? 'settings-bgm-error' : undefined}
                      placeholder={
                        lang === 'en'
                          ? 'Paste YouTube track or playlist link (e.g. https://youtu.be/...)'
                          : 'Dán link bài nhạc hoặc playlist YouTube (vd: https://youtu.be/...)'
                      }
                      className="w-full pr-8 pl-3 py-2 text-xs rounded-xl bg-white dark:bg-slate-900 border border-[#E7E5E4] dark:border-slate-700 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/30 focus:border-[#1E3A8A]"
                    />
                    {(bgmUrlInput || savedBgmUrl) && (
                      <button
                        type="button"
                        data-testid="settings-bgm-clear-btn"
                        onClick={handleClearBgmUrl}
                        aria-label={lang === 'en' ? 'Clear link' : 'Xóa link nhạc'}
                        title={lang === 'en' ? 'Clear link' : 'Xóa link nhạc'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    data-testid="settings-bgm-save-btn"
                    onClick={handleSaveAndPlayBgm}
                    className="px-3.5 py-2 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white text-xs font-bold btn-primary-elevated btn-tactile active:scale-[0.98] transition-all duration-100 flex items-center justify-center gap-1.5 shrink-0 cursor-pointer whitespace-nowrap"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>{lang === 'en' ? 'Save & Play' : 'Lưu & Phát'}</span>
                  </button>
                </div>

                {bgmError && (
                  <div
                    role="alert" id="settings-bgm-error"
                    data-testid="settings-bgm-error"
                    className="flex items-start gap-1.5 p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-[11px] font-medium text-rose-700 dark:text-rose-300"
                  >
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{bgmError}</span>
                  </div>
                )}

                {/* 3 Quick 1-Tap Lofi / Piano Presets */}
                <div className="space-y-1.5 pt-0.5" data-testid="settings-bgm-presets">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    {lang === 'en' ? 'Quick 1-tap Lofi / Piano presets:' : 'Gợi ý nhanh Lofi / Piano (1 chạm):'}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {BGM_PRESETS.map((preset) => {
                      const isActivePreset = parseYouTubeUrl(savedBgmUrl).normalizedUrl === preset.url;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          data-testid={`settings-bgm-preset-${preset.id}`}
                          onClick={() => handleSelectBgmPreset(preset.url)}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-all active:scale-[0.98] cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap ${
                            isActivePreset
                              ? 'bg-[#1E3A8A] text-white border-[#1E3A8A] shadow-xs'
                              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-[#E7E5E4] dark:border-slate-700 hover:border-[#1E3A8A]/40 hover:bg-[#EEF2FF]/60 dark:hover:bg-slate-800'
                          }`}
                        >
                          <Music className="w-3 h-3 shrink-0" />
                          <span>{lang === 'en' ? preset.labelEn : preset.labelVi}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>


              </div>

              {/* Compact Track Preview Card */}
              {bgmHasValidUrl && (
                <div
                  data-testid="settings-bgm-preview"
                  className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-[#E7E5E4] dark:border-slate-700"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                        bgmIsPlaying
                          ? 'bg-teal-50 text-[#0F766E] dark:bg-teal-950/60 dark:text-teal-300'
                          : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      <Music className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                        {bgmTrackTitle}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">
                        {bgmIsPlaying
                          ? (lang === 'en' ? 'Playing' : 'Đang phát')
                          : bgmAutoplayBlocked
                          ? (lang === 'en' ? 'Blocked by browser autoplay — tap Play' : 'Trình duyệt chặn tự phát — bấm Phát')
                          : (lang === 'en' ? 'Paused' : 'Đang tạm dừng')}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid="settings-bgm-preview-toggle"
                    onClick={() => {
                      if (bgm) bgm.togglePlayPause();
                      else updateSettings({ bgmEnabled: !bgmEnabled });
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 shrink-0 transition-colors cursor-pointer ${
                      bgmIsPlaying
                        ? 'bg-[#0F766E] hover:bg-[#0D5F59] text-white'
                        : 'bg-[#EEF2FF] hover:bg-indigo-100 text-[#1E3A8A]'
                    }`}
                  >
                    {bgmIsPlaying ? (
                      <>
                        <Pause className="w-3 h-3 fill-current" />
                        <span>{lang === 'en' ? 'Pause' : 'Tạm dừng'}</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3 h-3 fill-current" />
                        <span>{lang === 'en' ? 'Play' : 'Phát'}</span>
                      </>
                    )}
                  </button>
                </div>
              )}

              {/* Volume Slider (0% - 100%) */}
              <div className="space-y-1.5 pt-0.5">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <span className="flex items-center gap-1.5">
                    <Volume2 className="w-3.5 h-3.5 text-[#1E3A8A]" />
                    <span>{lang === 'en' ? 'Music volume' : 'Âm lượng nhạc nền'}</span>
                  </span>
                  <span className="tabular-nums font-bold text-[#1E3A8A] dark:text-indigo-300 bg-[#EEF2FF] dark:bg-indigo-950/60 px-2 py-0.5 rounded-md text-[11px]">
                    {bgmVolume}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={bgmVolume}
                  aria-label={lang === 'en' ? 'Music volume' : 'Âm lượng nhạc nền'}
                  data-testid="settings-bgm-volume-slider"
                  onChange={(e) => {
                    const nextVol = Number(e.target.value);
                    if (bgm) bgm.setVolume(nextVol);
                    else updateSettings({ bgmVolume: nextVol });
                  }}
                  className="w-full h-1.5 rounded-lg appearance-none cursor-pointer bg-slate-200 dark:bg-slate-700 accent-[#1E3A8A]"
                />
              </div>

              {/* Loop Toggle */}
              <div className="flex items-center justify-between p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-[#E7E5E4] dark:border-slate-700 gap-3">
                <div className="flex items-center gap-2.5">
                  <Repeat className="w-4 h-4 text-[#0F766E] shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      {lang === 'en' ? 'Loop track' : 'Lặp lại bài nhạc'}
                    </div>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">
                      {lang === 'en' ? 'Automatically replay when track ends' : 'Tự động phát lại khi kết thúc'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={bgmLoop}
                  aria-label={lang === 'en' ? 'Loop track' : 'Lặp lại bài nhạc'}
                  data-testid="settings-bgm-loop-toggle"
                  onClick={() => {
                    if (bgm) bgm.setLoop(!bgmLoop);
                    else updateSettings({ bgmLoop: !bgmLoop });
                  }}
                  className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${
                    bgmLoop ? 'bg-[#1E3A8A]' : 'bg-slate-200 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform transform ${
                      bgmLoop ? 'translate-x-5' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>

              {/* Auto-pause on study audio Toggle */}
              <div className="flex items-center justify-between p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-[#E7E5E4] dark:border-slate-700 gap-3">
                <div className="flex items-center gap-2.5">
                  <Volume2 className="w-4 h-4 text-[#1E3A8A] shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      {lang === 'en'
                        ? 'Auto-pause when study audio or video plays'
                        : 'Tự động tạm dừng khi phát audio luyện nghe / video bài giảng'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={bgmAutoPause}
                  aria-label={
                    lang === 'en'
                      ? 'Auto-pause on study audio'
                      : 'Tự động tạm dừng khi phát audio luyện nghe / video bài giảng'
                  }
                  data-testid="settings-bgm-autopause-toggle"
                  onClick={() => {
                    if (bgm) bgm.setAutoPauseOnStudyAudio(!bgmAutoPause);
                    else updateSettings({ bgmAutoPauseOnStudyAudio: !bgmAutoPause });
                  }}
                  className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${
                    bgmAutoPause ? 'bg-[#0F766E]' : 'bg-slate-200 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform transform ${
                      bgmAutoPause ? 'translate-x-5' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>
            </div>
          </div>

          {/* Visual Effects Level Switcher */}
          <div className="p-4 bg-white rounded-xl border border-slate-200/90 shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-bold text-slate-800">
                    {lang === 'en' ? 'Visual Effects' : 'Hiệu ứng hình ảnh'}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {lang === 'en'
                      ? 'Full (60fps) / Reduced / Off'
                      : 'Đầy đủ (60fps) / Giảm bớt / Tắt hoàn toàn'}
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 bg-slate-100 p-1.5 rounded-lg border border-slate-200">
              {[
                { id: 'full', label: lang === 'en' ? 'Full' : 'Đầy đủ', desc: lang === 'en' ? '60fps' : 'Đầy đủ 60fps' },
                { id: 'reduced', label: lang === 'en' ? 'Reduced' : 'Giảm bớt', desc: lang === 'en' ? 'Soft fade' : 'Chuyển động nhẹ' },
                { id: 'off', label: lang === 'en' ? 'Off' : 'Tắt', desc: lang === 'en' ? 'Instant' : 'Tắt chuyển động' },
              ].map((opt) => {
                const isActive = (settings.visualEffects || 'full') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setVisualEffects(opt.id as 'full' | 'reduced' | 'off')}
                    className={`py-2 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer flex flex-col items-center justify-center gap-0.5 ${isActive ? 'bg-[#1E3A8A] text-white shadow-xs' : 'bg-white/80 text-slate-700 hover:bg-white hover:text-slate-900'}`}
                  >
                    <span>{opt.label}</span>
                    <span className={`text-[9px] font-normal ${isActive ? 'text-indigo-100' : 'text-slate-400'}`}>
                      {opt.desc}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {onOpenFeedback && (
            <button
              type="button"
              onClick={onOpenFeedback}
              className="w-full flex items-center justify-between p-3.5 rounded-lg bg-amber-50/80 hover:bg-amber-100/80 border border-amber-200/80 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-600 flex items-center justify-center shrink-0">
                  <MessageSquareHeart className="w-4 h-4" />
                </div>
                <div className="text-left">
                  <div className="text-xs font-bold text-slate-800">
                    {lang === 'en' ? 'Feedback & Bug Report' : 'Góp ý & Báo lỗi'}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {lang === 'en' ? 'Send feedback to the team' : 'Gửi phản hồi trực tiếp cho đội ngũ'}
                  </div>
                </div>
              </div>
              <span className="text-xs font-bold text-amber-700 px-2.5 py-1 rounded-lg bg-white border border-amber-200">
                {lang === 'en' ? 'Open' : 'Mở'}
              </span>
            </button>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 sm:px-6 py-3.5 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={resetSettings}
            className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 rounded-lg transition-colors cursor-pointer flex items-center gap-1.5"
            title={lang === 'en' ? 'Reset to factory defaults' : 'Khôi phục cài đặt gốc'}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{t.resetDefault}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-3.5 sm:px-5 py-2 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white font-bold text-xs btn-primary-elevated btn-tactile active:scale-[0.98] transition-all duration-100 flex items-center gap-1.5 cursor-pointer"
          >
            <Check className="w-4 h-4" />
            <span>{t.done}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
