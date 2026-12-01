import React, { useEffect, useRef, useState } from 'react';
import { Music, Pause, Play, Settings, Volume2, VolumeX, AlertCircle } from 'lucide-react';
import { useOptionalBackgroundMusic, parseYouTubeUrl } from '../context/BackgroundMusicContext';
import { useSettings } from '../context/SettingsContext';

interface HeaderMusicControlProps {
  onOpenBgmSettings?: () => void;
}

export const HeaderMusicControl: React.FC<HeaderMusicControlProps> = ({ onOpenBgmSettings }) => {
  const { settings, updateSettings } = useSettings();
  const bgm = useOptionalBackgroundMusic();
  const lang = settings.language === 'en' ? 'en' : 'vi';

  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const isEnabled = bgm ? bgm.isEnabled : Boolean(settings.bgmEnabled);
  const youtubeUrl = bgm ? bgm.youtubeUrl : settings.bgmYoutubeUrl || '';
  const hasValidUrl = bgm ? bgm.hasValidUrl : parseYouTubeUrl(youtubeUrl).isValid;
  const isPlaying = bgm ? bgm.isPlaying : false;
  const autoplayBlocked = bgm ? bgm.autoplayBlocked : false;
  const pausedByStudyAudio = bgm ? bgm.pausedByStudyAudio : false;
  const volume = bgm ? bgm.volume : typeof settings.bgmVolume === 'number' ? settings.bgmVolume : 25;
  const error = bgm ? bgm.error : null;

  const fallbackTitle = bgm?.parsedUrl?.playlistId && !bgm?.parsedUrl?.videoId
    ? (lang === 'en' ? 'YouTube Study Playlist' : 'Playlist nhạc nền YouTube')
    : (lang === 'en' ? 'YouTube Focus Music' : 'Nhạc nền YouTube');
  const displayTitle = (bgm?.trackTitle || '').trim() || fallbackTitle;

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleTogglePlayPause = () => {
    if (bgm) {
      bgm.togglePlayPause();
    } else if (hasValidUrl) {
      updateSettings({ bgmEnabled: !isEnabled });
    }
  };

  const handleVolumeChange = (nextVol: number) => {
    if (bgm) {
      bgm.setVolume(nextVol);
    } else {
      updateSettings({ bgmVolume: nextVol });
    }
  };

  const handleOpenSettings = () => {
    setIsOpen(false);
    onOpenBgmSettings?.();
  };

  const statusLabel = isPlaying
    ? (lang === 'en' ? 'Playing' : 'Đang phát')
    : autoplayBlocked
    ? (lang === 'en' ? 'Tap Play to resume' : 'Chạm Phát để tiếp tục')
    : pausedByStudyAudio
    ? (lang === 'en' ? 'Paused for study audio' : 'Tạm dừng khi có audio bài học')
    : (lang === 'en' ? 'Paused' : 'Đang tạm dừng');

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        data-testid="topbar-music-btn"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        aria-label={lang === 'en' ? 'Focus background music' : 'Nhạc nền tập trung'}
        title={lang === 'en' ? 'Focus background music (YouTube)' : 'Nhạc nền tập trung (YouTube)'}
        className={`relative p-2 min-h-[36px] min-w-[36px] sm:min-h-[44px] sm:min-w-[44px] flex items-center justify-center rounded-xl transition-all active:scale-[0.98] duration-100 cursor-pointer ${
          isPlaying
            ? 'bg-[#EEF2FF] text-[#1E3A8A] border border-[#1E3A8A]/20 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-700/60'
            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
        }`}
      >
        {isPlaying ? (
          <span
            data-testid="topbar-music-equalizer"
            className="inline-flex items-end gap-[2px] h-4 px-0.5"
            aria-hidden="true"
          >
            <span className="w-[3px] h-2 rounded-full bg-[#0F766E] dark:bg-teal-400 animate-pulse" />
            <span className="w-[3px] h-3.5 rounded-full bg-[#1E3A8A] dark:bg-teal-300 animate-pulse [animation-delay:150ms]" />
            <span className="w-[3px] h-2.5 rounded-full bg-[#0F766E] dark:bg-teal-400 animate-pulse [animation-delay:300ms]" />
          </span>
        ) : (
          <span className="relative inline-flex items-center justify-center">
            <Music className={`w-4 h-4 ${!hasValidUrl || !isEnabled ? 'opacity-75' : ''}`} />
            {(!hasValidUrl || !isEnabled) && !autoplayBlocked && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute w-4 h-[1.5px] bg-current rotate-45 opacity-60 rounded-md"
              />
            )}
          </span>
        )}

        {autoplayBlocked && isEnabled && hasValidUrl && !isPlaying && (
          <span
            data-testid="topbar-music-autoplay-dot"
            className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#0F766E] ring-2 ring-white dark:ring-[#131C31]"
          />
        )}
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-label={lang === 'en' ? 'Focus Music Controls' : 'Điều khiển nhạc nền tập trung'}
          data-testid="topbar-music-popover"
          className="absolute right-0 mt-2 w-72 max-w-[calc(100vw-1rem)] z-50 rounded-xl bg-[#FAF9F5] dark:bg-[#131C31] border border-[#E7E5E4] dark:border-slate-700 shadow-xl dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06),0_16px_32px_rgba(2,6,23,0.55)] p-4 space-y-3 text-left animate-surface-enter"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#1E3A8A] dark:text-indigo-300 flex items-center gap-1.5">
              <Music className="w-3.5 h-3.5 text-[#0F766E] dark:text-teal-400" />
              <span>{lang === 'en' ? 'Focus Music' : 'Nhạc nền tập trung'}</span>
            </span>
            {hasValidUrl && (
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                  isPlaying
                    ? 'bg-teal-50 text-[#0F766E] border border-teal-200 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800'
                    : 'bg-slate-100 text-slate-600 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                }`}
              >
                {statusLabel}
              </span>
            )}
          </div>

          {!hasValidUrl ? (
            <div className="space-y-3">
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {lang === 'en'
                  ? 'No YouTube music link saved yet. Paste a lofi or instrumental link in Settings to listen while studying.'
                  : 'Chưa có link nhạc nền YouTube. Hãy dán link lofi hoặc nhạc không lời để vừa học vừa nghe tập trung.'}
              </p>
              <button
                type="button"
                data-testid="popover-open-bgm-settings"
                onClick={handleOpenSettings}
                className="w-full py-2.5 px-3 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs transition-colors cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5" />
                <span>{lang === 'en' ? 'Open Music in Settings' : 'Mở mục Nhạc nền trong Cài đặt'}</span>
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="p-2.5 rounded-xl bg-white dark:bg-slate-800/80 border border-[#E7E5E4] dark:border-slate-700">
                <div
                  data-testid="popover-music-title"
                  className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate"
                  title={displayTitle}
                >
                  {displayTitle}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  YouTube Study Audio
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-1.5 p-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-[11px] text-rose-700 dark:text-rose-300"
                >
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="button"
                data-testid="popover-music-toggle-play"
                onClick={handleTogglePlayPause}
                className={`w-full py-2.5 px-4 rounded-lg text-xs font-bold flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer ${
                  isPlaying
                    ? 'bg-[#0F766E] hover:bg-[#0D5F59] text-white'
                    : 'bg-[#1E3A8A] hover:bg-[#172554] text-white'
                }`}
              >
                {isPlaying ? (
                  <>
                    <Pause className="w-4 h-4 fill-current" />
                    <span>{lang === 'en' ? 'Pause' : 'Tạm dừng'}</span>
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4 fill-current" />
                    <span>
                      {autoplayBlocked
                        ? (lang === 'en' ? 'Resume Music' : 'Tiếp tục phát')
                        : (lang === 'en' ? 'Play Music' : 'Phát nhạc nền')}
                    </span>
                  </>
                )}
              </button>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  <span className="flex items-center gap-1.5">
                    {volume <= 0 ? (
                      <VolumeX className="w-3.5 h-3.5 text-slate-400" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5 text-[#1E3A8A] dark:text-indigo-400" />
                    )}
                    <span>{lang === 'en' ? 'Volume' : 'Âm lượng'}</span>
                  </span>
                  <span className="tabular-nums font-bold text-[#1E3A8A] dark:text-indigo-300">
                    {volume}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={volume}
                  aria-label={lang === 'en' ? 'Background music volume' : 'Âm lượng nhạc nền'}
                  data-testid="popover-music-volume-slider"
                  onChange={(e) => handleVolumeChange(Number(e.target.value))}
                  className="w-full h-1.5 rounded-lg appearance-none cursor-pointer bg-slate-200 dark:bg-slate-700 accent-[#1E3A8A]"
                />
              </div>

              <button
                type="button"
                data-testid="popover-open-bgm-settings"
                onClick={handleOpenSettings}
                className="w-full py-1.5 px-2.5 rounded-lg text-[11px] font-semibold text-[#1E3A8A] dark:text-indigo-300 hover:bg-[#EEF2FF] dark:hover:bg-slate-800 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5" />
                <span>{lang === 'en' ? 'Change music link in Settings' : 'Đổi link nhạc trong Cài đặt'}</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};