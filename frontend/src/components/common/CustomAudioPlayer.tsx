import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, Repeat, RotateCcw, RotateCw, Volume2, VolumeX } from 'lucide-react';
import { useOptionalSettings } from '../../context/SettingsContext';
import { notifyStudyAudioPlay } from '../../utils/studyAudioSignal';

export const CUSTOM_AUDIO_SPEEDS = [0.75, 1.0, 1.25, 1.5] as const;

export interface CustomAudioPlayerProps {
  src?: string;
  title?: string;
  compact?: boolean;
  autoPlay?: boolean;
  skipIntroSeconds?: number;
  enableKeyboardShortcuts?: boolean;
  className?: string;
  // Optional controlled props when parent owns <audio> element (e.g. FocusedPracticeRoom / Dictation)
  isPlaying?: boolean;
  currentTime?: number;
  duration?: number;
  playbackSpeed?: number;
  isLooping?: boolean;
  isMuted?: boolean;
  onTogglePlay?: () => void;
  onSeek?: (ratioOrSeconds: number, isRatio?: boolean) => void;
  onRewind?: (seconds: number) => void;
  onForward?: (seconds: number) => void;
  onSpeedChange?: (speed: number) => void;
  onToggleLoop?: () => void;
  onToggleMute?: () => void;
  onEnded?: () => void;
  onTimeUpdate?: (currentTime: number, duration: number) => void;
  onError?: () => void;
  extraRightControls?: React.ReactNode;
  playAriaLabel?: string;
  playTitle?: string;
  testId?: string;
}

function formatAudioTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const CustomAudioPlayer: React.FC<CustomAudioPlayerProps> = ({
  src,
  title,
  compact = false,
  autoPlay = false,
  skipIntroSeconds = 0,
  enableKeyboardShortcuts = true,
  className = '',
  isPlaying: controlledPlaying,
  currentTime: controlledCurrentTime,
  duration: controlledDuration,
  playbackSpeed: controlledSpeed,
  isLooping: controlledLooping,
  isMuted: controlledMuted,
  onTogglePlay,
  onSeek,
  onRewind,
  onForward,
  onSpeedChange,
  onToggleLoop,
  onToggleMute,
  onEnded,
  onTimeUpdate,
  onError,
  extraRightControls,
  playAriaLabel,
  playTitle,
  testId,
}) => {
  const settingsCtx = useOptionalSettings();
  const internalAudioRef = useRef<HTMLAudioElement | null>(null);
  const isControlled = controlledPlaying !== undefined && typeof onTogglePlay === 'function';

  const [internalPlaying, setInternalPlaying] = useState(false);
  const [internalCurrentTime, setInternalCurrentTime] = useState(0);
  const [internalDuration, setInternalDuration] = useState(0);
  const [internalSpeed, setInternalSpeed] = useState<number>(() => settingsCtx?.settings?.playbackSpeed || 1.0);
  const [internalLooping, setInternalLooping] = useState(false);
  const [internalMuted, setInternalMuted] = useState(false);

  const isPlaying = isControlled ? Boolean(controlledPlaying) : internalPlaying;
  const currentTime = isControlled ? Number(controlledCurrentTime || 0) : internalCurrentTime;
  const duration = isControlled ? Number(controlledDuration || 0) : internalDuration;
  const playbackSpeed = controlledSpeed !== undefined ? controlledSpeed : internalSpeed;
  const isLooping = controlledLooping !== undefined ? controlledLooping : internalLooping;
  const isMuted = controlledMuted !== undefined ? controlledMuted : internalMuted;

  const resolvedSrc = useMemo(() => {
    if (!src) return '';
    const clean = src.trim();
    if (!clean || clean === 'null' || clean === 'undefined') return '';
    if (clean.startsWith('http://') || clean.startsWith('https://') || clean.startsWith('/') || clean.startsWith('blob:') || clean.startsWith('data:')) {
      return clean;
    }
    return `/${clean}`;
  }, [src]);

  // Pause when another player starts
  useEffect(() => {
    if (isControlled) return;
    const onOtherPlay = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (internalAudioRef.current && detail?.id !== internalAudioRef.current && !internalAudioRef.current.paused) {
        internalAudioRef.current.pause();
        setInternalPlaying(false);
      }
    };
    window.addEventListener('toeic-audio-play', onOtherPlay);
    return () => window.removeEventListener('toeic-audio-play', onOtherPlay);
  }, [isControlled]);

  useEffect(() => {
    if (isControlled || !internalAudioRef.current) return;
    internalAudioRef.current.playbackRate = playbackSpeed;
  }, [isControlled, playbackSpeed]);

  useEffect(() => {
    if (isControlled || !internalAudioRef.current) return;
    internalAudioRef.current.loop = isLooping;
  }, [isControlled, isLooping]);

  useEffect(() => {
    if (isControlled || !internalAudioRef.current) return;
    internalAudioRef.current.muted = isMuted;
  }, [isControlled, isMuted]);

  useEffect(() => {
    if (isControlled || !internalAudioRef.current || !resolvedSrc) return;
    setInternalCurrentTime(0);
    setInternalPlaying(false);
    internalAudioRef.current.load();
    if (autoPlay) {
      const p = internalAudioRef.current.play();
      if (p && typeof p.then === 'function') {
        p.then(() => setInternalPlaying(true)).catch(() => setInternalPlaying(false));
      }
    }
  }, [isControlled, resolvedSrc, autoPlay]);

  const handleTogglePlay = useCallback(() => {
    if (isControlled) {
      if (!controlledPlaying) notifyStudyAudioPlay('custom-audio-player');
      onTogglePlay?.();
      return;
    }
    const audio = internalAudioRef.current;
    if (!audio) return;
    if (audio.paused) {
      if (settingsCtx?.settings?.skipIntro && skipIntroSeconds > 0 && audio.currentTime < skipIntroSeconds) {
        audio.currentTime = skipIntroSeconds;
      }
      window.dispatchEvent(new CustomEvent('toeic-audio-play', { detail: { id: audio } }));
      notifyStudyAudioPlay('custom-audio-player');
      const p = audio.play();
      if (p && typeof p.then === 'function') {
        p.then(() => setInternalPlaying(true)).catch(() => setInternalPlaying(false));
      } else {
        setInternalPlaying(true);
      }
    } else {
      audio.pause();
      setInternalPlaying(false);
    }
  }, [isControlled, onTogglePlay, settingsCtx?.settings?.skipIntro, skipIntroSeconds]);

  const handleSeekSeconds = useCallback((nextTime: number) => {
    const safeDur = duration > 0 ? duration : 20;
    const clamped = Math.max(0, Math.min(safeDur, nextTime));
    if (isControlled) {
      if (onSeek) {
        onSeek(clamped / safeDur, true);
      }
      return;
    }
    if (internalAudioRef.current) {
      internalAudioRef.current.currentTime = clamped;
      setInternalCurrentTime(clamped);
    }
  }, [duration, isControlled, onSeek]);

  const handleRewind = useCallback((sec = 5) => {
    if (onRewind) {
      onRewind(sec);
      return;
    }
    const audio = internalAudioRef.current;
    const base = audio ? audio.currentTime : currentTime;
    const next = Math.max(0, base - sec);
    if (audio) audio.currentTime = next;
    setInternalCurrentTime(next);
  }, [currentTime, onRewind]);

  const handleForward = useCallback((sec = 5) => {
    if (onForward) {
      onForward(sec);
      return;
    }
    const audio = internalAudioRef.current;
    const base = audio ? audio.currentTime : currentTime;
    const maxDur = (audio && Number.isFinite(audio.duration) && audio.duration > 0) ? audio.duration : (duration > 0 ? duration : base + sec);
    const next = Math.min(maxDur, base + sec);
    if (audio) audio.currentTime = next;
    setInternalCurrentTime(next);
  }, [currentTime, duration, onForward]);

  const handleSpeedSelect = useCallback((spd: number) => {
    if (onSpeedChange) {
      onSpeedChange(spd);
    } else {
      setInternalSpeed(spd);
      settingsCtx?.setPlaybackSpeed?.(spd);
      if (internalAudioRef.current) {
        internalAudioRef.current.playbackRate = spd;
      }
    }
  }, [onSpeedChange, settingsCtx]);

  const handleToggleLoop = useCallback(() => {
    if (onToggleLoop) {
      onToggleLoop();
    } else {
      setInternalLooping((prev) => !prev);
    }
  }, [onToggleLoop]);

  const handleToggleMute = useCallback(() => {
    if (onToggleMute) {
      onToggleMute();
    } else {
      setInternalMuted((prev) => !prev);
    }
  }, [onToggleMute]);

  // Desktop keyboard shortcuts: Space (Play/Pause), ArrowLeft (-5s), ArrowRight (+5s)
  useEffect(() => {
    if (!enableKeyboardShortcuts || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleRewind(5);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleForward(5);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enableKeyboardShortcuts, handleTogglePlay, handleRewind, handleForward]);

  if (!isControlled && !resolvedSrc) {
    return null;
  }

  const safeDuration = duration > 0 ? duration : 20;
  const progressPct = Math.max(0, Math.min(100, (currentTime / safeDuration) * 100));

  return (
    <div
      data-testid={testId !== undefined ? (testId || undefined) : (compact ? 'custom-audio-player-compact' : 'custom-audio-player')}
      className={`rounded-lg border border-[#E7E5E4] dark:border-slate-700 bg-white dark:bg-[#131C31] shadow-[0_1px_2px_rgba(15,23,42,0.04)] ${compact ? 'p-2.5 sm:px-3.5 sm:py-2.5' : 'p-3 sm:p-4 space-y-2.5'} ${className}`}
    >
      {!isControlled && resolvedSrc && (
        <audio
          ref={internalAudioRef}
          src={resolvedSrc}
          preload="metadata"
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setInternalDuration(d);
          }}
          onTimeUpdate={(e) => {
            const curr = e.currentTarget.currentTime;
            const d = Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : internalDuration;
            setInternalCurrentTime(curr);
            if (d > 0 && d !== internalDuration) setInternalDuration(d);
            onTimeUpdate?.(curr, d || 0);
          }}
          onPlay={() => setInternalPlaying(true)}
          onPause={() => setInternalPlaying(false)}
          onError={() => onError?.()}
          onEnded={() => {
            if (!isLooping) setInternalPlaying(false);
            onEnded?.();
          }}
        />
      )}

      {title && !compact && (
        <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 truncate">{title}</div>
      )}

      <div className={`flex flex-wrap items-center gap-2 ${compact ? '' : 'sm:flex-nowrap sm:gap-3'}`}>
        {/* Primary Circular Play/Pause Button */}
        <button
          type="button"
          onClick={handleTogglePlay}
          aria-label={isPlaying ? 'Tạm dừng' : (playAriaLabel || 'Phát âm thanh')}
          title={playTitle || (isPlaying ? 'Tạm dừng (Space)' : 'Phát âm thanh (Space)')}
          className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#1E3A8A] hover:bg-[#172554] text-white flex items-center justify-center shadow-xs transition-all active:scale-95 cursor-pointer shrink-0"
        >
          {isPlaying ? <Pause className="w-4 h-4 fill-white" /> : <Play className="w-4 h-4 fill-white ml-0.5" />}
        </button>

        {/* Seek Bar + Tabular-Nums Timestamp */}
        <div className={`flex-1 ${compact ? 'min-w-[120px]' : 'min-w-[140px]'} flex items-center gap-2 sm:gap-2.5`}>
          <input
            type="range"
            min={0}
            max={safeDuration}
            step="0.1"
            value={Math.min(currentTime, safeDuration)}
            onChange={(e) => handleSeekSeconds(Number(e.target.value))}
            aria-label="Thanh tiến trình âm thanh"
            className="flex-1 min-w-0 h-1.5 rounded-full appearance-none cursor-pointer accent-[#1E3A8A]"
            style={{
              background: `linear-gradient(to right, #1E3A8A ${progressPct}%, #E7E5E4 ${progressPct}%)`,
            }}
          />
          <span className="font-mono font-semibold text-[11px] text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap shrink-0">
            {formatAudioTime(currentTime)} / {formatAudioTime(duration)}
          </span>
        </div>

        {/* Transport & Loop Controls */}
        <div className={`flex items-center gap-1 flex-wrap min-w-0 max-w-full ${compact ? '' : 'sm:flex-nowrap sm:shrink-0'}`}>
          <button
            type="button"
            onClick={() => handleRewind(5)}
            aria-label="Tua lùi 5 giây"
            title="Tua lùi 5 giây (←)"
            className="min-h-9 px-2 rounded-lg border border-[#E7E5E4] dark:border-slate-700 bg-[#FAF9F6] dark:bg-slate-800 hover:bg-[#EEF2FF] hover:text-[#1E3A8A] text-slate-700 dark:text-slate-200 font-bold text-[11px] tabular-nums inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3 h-3 shrink-0" />
            <span>-5s</span>
          </button>

          <button
            type="button"
            onClick={() => handleForward(5)}
            aria-label="Tua tiến 5 giây"
            title="Tua tiến 5 giây (→)"
            className="min-h-9 px-2 rounded-lg border border-[#E7E5E4] dark:border-slate-700 bg-[#FAF9F6] dark:bg-slate-800 hover:bg-[#EEF2FF] hover:text-[#1E3A8A] text-slate-700 dark:text-slate-200 font-bold text-[11px] tabular-nums inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RotateCw className="w-3 h-3 shrink-0" />
            <span>+5s</span>
          </button>

          <button
            type="button"
            onClick={handleToggleLoop}
            aria-label="Lặp lại câu"
            aria-pressed={isLooping}
            title="Bật/tắt lặp lại"
            className={`min-h-9 min-w-9 whitespace-nowrap px-2 rounded-lg border text-[11px] font-bold inline-flex items-center justify-center transition-colors cursor-pointer ${
              isLooping
                ? 'bg-[#EEF2FF] text-[#1E3A8A] border-[#1E3A8A]/30 dark:bg-indigo-950/60 dark:text-indigo-200 dark:border-indigo-700'
                : 'bg-[#FAF9F6] dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-[#E7E5E4] dark:border-slate-700 hover:bg-slate-100'
            }`}
          >
            <Repeat className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={handleToggleMute}
            aria-label={isMuted ? 'Bật âm' : 'Tắt âm'}
            title={isMuted ? 'Bật âm' : 'Tắt âm'}
            className="min-h-9 min-w-9 whitespace-nowrap rounded-lg text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center transition-colors cursor-pointer"
          >
            {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>

          {/* Speed Selector: compact dropdown on mobile (<640px), inline pills on sm+ */}
          {(() => {
            const speedOptions = [...CUSTOM_AUDIO_SPEEDS] as number[];
            if (Number.isFinite(playbackSpeed) && !speedOptions.some((s) => Math.abs(s - playbackSpeed) < 0.01)) {
              speedOptions.push(playbackSpeed);
              speedOptions.sort((a, b) => a - b);
            }
            const formatSpeedLabel = (spd: number) => {
              if (Math.abs(spd - 1) < 0.01) return '1.0x';
              if (Math.abs(spd - 0.8) < 0.01) return '0.80x';
              return `${spd}x`;
            };
            const currentIdx = speedOptions.findIndex((s) => Math.abs(s - playbackSpeed) < 0.01);
            const nextSpeed = speedOptions[(currentIdx >= 0 ? currentIdx + 1 : 0) % speedOptions.length];
            const cycleButton = (extraClass = '') => (
              <button
                type="button"
                data-testid="audio-speed-cycle-btn"
                onClick={() => handleSpeedSelect(nextSpeed)}
                aria-label={`Tốc độ phát ${formatSpeedLabel(playbackSpeed)}`}
                title={`Đổi tốc độ phát (tiếp theo: ${formatSpeedLabel(nextSpeed)})`}
                className={`min-h-9 px-2.5 rounded-lg border border-[#E7E5E4] dark:border-slate-700 bg-[#FAF9F6] dark:bg-slate-800 hover:bg-[#EEF2FF] text-[11px] font-bold text-[#1E3A8A] dark:text-indigo-300 tabular-nums whitespace-nowrap transition-colors cursor-pointer ${extraClass}`}
              >
                {formatSpeedLabel(playbackSpeed)}
              </button>
            );
            if (compact) {
              return cycleButton();
            }
            return (
              <>
                {cycleButton('sm:hidden')}
                <div className="hidden sm:inline-flex items-center rounded-lg border border-[#E7E5E4] dark:border-slate-700 bg-[#FAF9F6] dark:bg-slate-800 p-0.5" role="group" aria-label="Tốc độ phát">
                  {speedOptions.map((spd) => {
                    const active = Math.abs(playbackSpeed - spd) < 0.01;
                    return (
                      <button
                        key={spd}
                        type="button"
                        onClick={() => handleSpeedSelect(spd)}
                        className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#1E3A8A] text-white shadow-2xs'
                            : 'text-slate-600 dark:text-slate-300 hover:text-[#1E3A8A]'
                        }`}
                      >
                        {formatSpeedLabel(spd)}
                      </button>
                    );
                  })}
                </div>
              </>
            );
          })()}

          {extraRightControls}
        </div>
      </div>
    </div>
  );
};

export default CustomAudioPlayer;
