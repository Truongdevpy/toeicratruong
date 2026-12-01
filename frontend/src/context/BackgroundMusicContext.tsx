import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useSettings } from './SettingsContext';
import { STUDY_AUDIO_PLAY_EVENT } from '../utils/studyAudioSignal';

export interface ParsedYouTubeUrl {
  videoId: string | null;
  playlistId: string | null;
  normalizedUrl: string;
  isValid: boolean;
}

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'music.youtube.com',
  'youtube-nocookie.com',
  'youtu.be',
]);

const VIDEO_ID_REGEX = /^[A-Za-z0-9_-]{6,20}$/;
const PLAYLIST_ID_REGEX = /^[A-Za-z0-9_-]{6,80}$/;

export function parseYouTubeUrl(rawUrl: string): ParsedYouTubeUrl {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    return { videoId: null, playlistId: null, normalizedUrl: '', isValid: false };
  }

  let candidate = trimmed;
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { videoId: null, playlistId: null, normalizedUrl: '', isValid: false };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { videoId: null, playlistId: null, normalizedUrl: '', isValid: false };
  }

  const host = parsed.hostname.toLowerCase().replace(/^(www\.|m\.)/, '');
  if (!YOUTUBE_HOSTS.has(host)) {
    return { videoId: null, playlistId: null, normalizedUrl: '', isValid: false };
  }

  const rawList = parsed.searchParams.get('list')?.trim() || '';
  const playlistId = rawList && PLAYLIST_ID_REGEX.test(rawList) ? rawList : null;

  const segments = parsed.pathname.split('/').filter(Boolean);
  let rawVideoId: string | null = null;

  if (host === 'youtu.be') {
    rawVideoId = segments[0] || null;
  } else {
    const first = segments[0]?.toLowerCase() || '';
    if (!first || first === 'watch') {
      rawVideoId = parsed.searchParams.get('v')?.trim() || null;
    } else if (first === 'live' || first === 'shorts' || first === 'embed' || first === 'v') {
      rawVideoId = segments[1] || null;
    } else if (first === 'playlist') {
      rawVideoId = null;
    } else {
      // Fallback: support ?v=... on channel/other paths if present
      rawVideoId = parsed.searchParams.get('v')?.trim() || null;
    }
  }

  const videoId = rawVideoId && VIDEO_ID_REGEX.test(rawVideoId) ? rawVideoId : null;
  if (!videoId && !playlistId) {
    return { videoId: null, playlistId: null, normalizedUrl: '', isValid: false };
  }

  let normalizedUrl = '';
  if (videoId && playlistId) {
    normalizedUrl = `https://www.youtube.com/watch?v=${videoId}&list=${playlistId}`;
  } else if (videoId) {
    normalizedUrl = `https://www.youtube.com/watch?v=${videoId}`;
  } else if (playlistId) {
    normalizedUrl = `https://www.youtube.com/playlist?list=${playlistId}`;
  }

  return {
    videoId,
    playlistId,
    normalizedUrl,
    isValid: true,
  };
}

interface YTPlayerInstance {
  playVideo?: () => void;
  pauseVideo?: () => void;
  stopVideo?: () => void;
  seekTo?: (seconds: number, allowSeekAhead?: boolean) => void;
  setVolume?: (volume: number) => void;
  mute?: () => void;
  unMute?: () => void;
  loadVideoById?: (videoId: string) => void;
  cueVideoById?: (videoId: string) => void;
  loadPlaylist?: (playlist: { list: string; listType?: string; index?: number }) => void;
  cuePlaylist?: (playlist: { list: string; listType?: string; index?: number }) => void;
  getPlayerState?: () => number;
  getVideoData?: () => { title?: string; video_id?: string } | undefined;
  destroy?: () => void;
}

interface YTGlobal {
  Player: new (
    element: HTMLElement | string,
    options: {
      height?: string | number;
      width?: string | number;
      videoId?: string;
      playerVars?: Record<string, string | number | undefined>;
      events?: {
        onReady?: (event: { target: YTPlayerInstance }) => void;
        onStateChange?: (event: { data: number; target: YTPlayerInstance }) => void;
        onError?: (event: { data: number; target: YTPlayerInstance }) => void;
      };
    }
  ) => YTPlayerInstance;
  PlayerState?: {
    UNSTARTED: number;
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

declare global {
  interface Window {
    YT?: YTGlobal;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const YT_API_SRC = 'https://www.youtube.com/iframe_api';
let ytApiLoadPromise: Promise<YTGlobal> | null = null;

export function resetYouTubeIframeApiLoaderForTests(): void {
  ytApiLoadPromise = null;
}

export function loadYouTubeIframeApi(): Promise<YTGlobal> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('YouTube IFrame API requires a browser environment'));
  }

  if (window.YT && typeof window.YT.Player === 'function') {
    return Promise.resolve(window.YT);
  }

  if (ytApiLoadPromise) {
    return ytApiLoadPromise;
  }

  ytApiLoadPromise = new Promise<YTGlobal>((resolve, reject) => {
    const existingReady = window.onYouTubeIframeAPIReady;
    let settled = false;

    const finishResolve = () => {
      if (settled) return;
      if (window.YT && typeof window.YT.Player === 'function') {
        settled = true;
        resolve(window.YT);
      }
    };

    window.onYouTubeIframeAPIReady = () => {
      if (typeof existingReady === 'function') {
        try {
          existingReady();
        } catch {
          // Ignore prior callback error
        }
      }
      finishResolve();
    };

    const existingScript = document.querySelector<HTMLScriptElement>(`script[src="${YT_API_SRC}"]`);
    if (existingScript) {
      // Script tag already exists; wait for onYouTubeIframeAPIReady or polling fallback
      const pollTimer = window.setInterval(() => {
        if (window.YT && typeof window.YT.Player === 'function') {
          window.clearInterval(pollTimer);
          finishResolve();
        }
      }, 100);
      window.setTimeout(() => {
        window.clearInterval(pollTimer);
        if (!settled) {
          ytApiLoadPromise = null;
          reject(new Error('Timed out loading YouTube IFrame API'));
        }
      }, 15000);
      return;
    }

    const script = document.createElement('script');
    script.src = YT_API_SRC;
    script.async = true;
    script.onerror = () => {
      if (!settled) {
        settled = true;
        ytApiLoadPromise = null;
        reject(new Error('Failed to load YouTube IFrame API'));
      }
    };
    document.head.appendChild(script);
  });

  return ytApiLoadPromise;
}

export function mapYouTubeErrorCode(code: number, lang: 'vi' | 'en' = 'vi'): string {
  if (code === 101 || code === 150) {
    return lang === 'en'
      ? 'This video cannot be embedded by its channel owner. Please try another YouTube link.'
      : 'Video này bị chủ kênh chặn phát nhúng, hãy thử link YouTube khác';
  }
  if (code === 2 || code === 100) {
    return lang === 'en'
      ? 'YouTube video not found or unavailable. Please check the link.'
      : 'Không tìm thấy video YouTube hoặc link không hợp lệ, hãy thử link khác.';
  }
  if (code === 5) {
    return lang === 'en'
      ? 'YouTube HTML5 player encountered an error. Please try again or pick another link.'
      : 'Trình phát YouTube gặp sự cố phát HTML5, hãy thử lại hoặc đổi link khác.';
  }
  return lang === 'en'
    ? 'Unable to play this YouTube link. Please try another one.'
    : 'Không thể phát link YouTube này, hãy thử link YouTube khác.';
}

export interface BackgroundMusicContextValue {
  isEnabled: boolean;
  youtubeUrl: string;
  volume: number;
  loop: boolean;
  autoPauseOnStudyAudio: boolean;
  isPlaying: boolean;
  isBuffering: boolean;
  isReady: boolean;
  hasValidUrl: boolean;
  parsedUrl: ParsedYouTubeUrl;
  trackTitle: string;
  error: string | null;
  autoplayBlocked: boolean;
  pausedByStudyAudio: boolean;
  toggleEnabled: (next?: boolean) => void;
  togglePlayPause: () => void;
  play: () => void;
  pause: () => void;
  saveAndPlayUrl: (url: string) => { ok: boolean; error?: string };
  clearUrl: () => void;
  setVolume: (volume: number) => void;
  setLoop: (loop: boolean) => void;
  setAutoPauseOnStudyAudio: (enabled: boolean) => void;
  clearError: () => void;
}

const BackgroundMusicContext = createContext<BackgroundMusicContextValue | undefined>(undefined);

export const BackgroundMusicProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { settings, updateSettings } = useSettings();
  const lang = settings.language === 'en' ? 'en' : 'vi';

  const isEnabled = Boolean(settings.bgmEnabled);
  const youtubeUrl = settings.bgmYoutubeUrl || '';
  const volume = typeof settings.bgmVolume === 'number' ? settings.bgmVolume : 25;
  const loop = settings.bgmLoop !== false;
  const autoPauseOnStudyAudio = settings.bgmAutoPauseOnStudyAudio !== false;

  const parsedUrl = useMemo(() => parseYouTubeUrl(youtubeUrl), [youtubeUrl]);
  const hasValidUrl = parsedUrl.isValid;

  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [trackTitle, setTrackTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [pausedByStudyAudio, setPausedByStudyAudio] = useState(false);
  const [apiActivationTick, setApiActivationTick] = useState(0);

  const hostWrapperRef = useRef<HTMLDivElement | null>(null);
  const playerContainerRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const loadedKeyRef = useRef<string>('');
  const wantPlayRef = useRef<boolean>(isEnabled && hasValidUrl);
  const userGesturePlayRef = useRef<boolean>(false);
  const autoplayTimerRef = useRef<number | null>(null);

  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const isBufferingRef = useRef(isBuffering);
  isBufferingRef.current = isBuffering;
  const volumeRef = useRef(volume);
  volumeRef.current = volume;
  const loopRef = useRef(loop);
  loopRef.current = loop;
  const langRef = useRef<'vi' | 'en'>(lang);
  langRef.current = lang;
  const autoPauseRef = useRef(autoPauseOnStudyAudio);
  autoPauseRef.current = autoPauseOnStudyAudio;
  const parsedUrlRef = useRef(parsedUrl);
  parsedUrlRef.current = parsedUrl;

  const clearAutoplayTimer = useCallback(() => {
    if (autoplayTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(autoplayTimerRef.current);
      autoplayTimerRef.current = null;
    }
  }, []);

  const syncTitleFromPlayer = useCallback((player?: YTPlayerInstance | null) => {
    try {
      const title = player?.getVideoData?.()?.title?.trim();
      if (title) {
        setTrackTitle(title);
      }
    } catch {
      // Ignore if player is not ready
    }
  }, []);

  const scheduleAutoplayBlockCheck = useCallback(() => {
    clearAutoplayTimer();
    if (typeof window === 'undefined' || userGesturePlayRef.current) return;
    autoplayTimerRef.current = window.setTimeout(() => {
      autoplayTimerRef.current = null;
      if (!wantPlayRef.current) return;
      const state = playerRef.current?.getPlayerState?.();
      // 1 = PLAYING, 3 = BUFFERING
      if (state !== 1 && state !== 3) {
        setIsPlaying(false);
        setIsBuffering(false);
        setAutoplayBlocked(true);
      }
    }, 1200);
  }, [clearAutoplayTimer]);

  // Fetch friendly track title via YouTube oEmbed lazily only when enabled/activated
  useEffect(() => {
    if (!hasValidUrl || (!isEnabled && apiActivationTick === 0)) {
      if (!hasValidUrl) setTrackTitle('');
      return;
    }
    if (typeof fetch !== 'function') return;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(parsedUrl.normalizedUrl)}&format=json`;
    fetch(oembedUrl, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data.title === 'string' && data.title.trim()) {
          setTrackTitle((prev) => prev || data.title.trim());
        }
      })
      .catch(() => {
        // Offline / blocked / aborted — ignore silently
      })
      .finally(() => clearTimeout(timeout));

    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [hasValidUrl, isEnabled, apiActivationTick, parsedUrl.normalizedUrl]);

  // Lazy-load YouTube IFrame API & instantiate player only when bgmEnabled === true or user submits a link
  useEffect(() => {
    const shouldActivate = hasValidUrl && (isEnabled || apiActivationTick > 0);
    if (!shouldActivate) return;

    let cancelled = false;
    const mediaKey = `${parsedUrl.videoId || ''}|${parsedUrl.playlistId || ''}`;

    loadYouTubeIframeApi()
      .then((YT) => {
        if (cancelled || !playerContainerRef.current) return;

        // Player already created: load new source if URL changed
        if (playerRef.current) {
          if (loadedKeyRef.current !== mediaKey) {
            loadedKeyRef.current = mediaKey;
            setError(null);
            setTrackTitle('');
            if (parsedUrl.playlistId && !parsedUrl.videoId) {
              if (wantPlayRef.current) {
                playerRef.current.loadPlaylist?.({ listType: 'playlist', list: parsedUrl.playlistId, index: 0 });
              } else {
                playerRef.current.cuePlaylist?.({ listType: 'playlist', list: parsedUrl.playlistId, index: 0 });
              }
            } else if (parsedUrl.videoId) {
              if (wantPlayRef.current) {
                playerRef.current.loadVideoById?.(parsedUrl.videoId);
              } else {
                playerRef.current.cueVideoById?.(parsedUrl.videoId);
              }
            }
          }
          return;
        }

        loadedKeyRef.current = mediaKey;
        const playerVars: Record<string, string | number | undefined> = {
          autoplay: wantPlayRef.current ? 1 : 0,
          controls: 0,
          disablekb: 1,
          fs: 0,
          rel: 0,
          playsinline: 1,
          loop: loopRef.current ? 1 : 0,
          origin: typeof window !== 'undefined' ? window.location.origin : undefined,
        };

        if (parsedUrl.playlistId) {
          playerVars.listType = 'playlist';
          playerVars.list = parsedUrl.playlistId;
        } else if (loopRef.current && parsedUrl.videoId) {
          playerVars.playlist = parsedUrl.videoId;
        }

        playerRef.current = new YT.Player(playerContainerRef.current, {
          height: '1',
          width: '1',
          videoId: parsedUrl.videoId || undefined,
          playerVars,
          events: {
            onReady: (event) => {
              if (cancelled) return;
              const player = event.target;
              setIsReady(true);
              if (volumeRef.current <= 0) {
                player.mute?.();
                player.setVolume?.(0);
              } else {
                player.unMute?.();
                player.setVolume?.(volumeRef.current);
              }
              syncTitleFromPlayer(player);

              if (wantPlayRef.current) {
                try {
                  player.playVideo?.();
                  scheduleAutoplayBlockCheck();
                } catch {
                  setIsPlaying(false);
                  setAutoplayBlocked(true);
                }
              }
            },
            onStateChange: (event) => {
              if (cancelled) return;
              const state = event.data;
              if (state === 1) {
                // PLAYING
                clearAutoplayTimer();
                setIsPlaying(true);
                setIsBuffering(false);
                setAutoplayBlocked(false);
                setPausedByStudyAudio(false);
                setError(null);
                syncTitleFromPlayer(event.target);
              } else if (state === 3) {
                // BUFFERING
                setIsBuffering(true);
                setAutoplayBlocked(false);
              } else if (state === 2) {
                // PAUSED
                setIsPlaying(false);
                setIsBuffering(false);
              } else if (state === 0) {
                // ENDED
                setIsBuffering(false);
                if (loopRef.current) {
                  try {
                    event.target.seekTo?.(0, true);
                    event.target.playVideo?.();
                  } catch {
                    setIsPlaying(false);
                  }
                } else {
                  wantPlayRef.current = false;
                  setIsPlaying(false);
                }
              } else if (state === 5) {
                // CUED
                setIsBuffering(false);
                syncTitleFromPlayer(event.target);
              }
            },
            onError: (event) => {
              if (cancelled) return;
              clearAutoplayTimer();
              wantPlayRef.current = false;
              setIsPlaying(false);
              setIsBuffering(false);
              setAutoplayBlocked(false);
              setError(mapYouTubeErrorCode(event.data, langRef.current));
            },
          },
        });
      })
      .catch(() => {
        if (cancelled) return;
        setIsPlaying(false);
        setIsBuffering(false);
        setError(
          langRef.current === 'en'
            ? 'Unable to initialize YouTube audio player. Please check your connection.'
            : 'Không thể khởi tạo trình phát YouTube. Vui lòng kiểm tra kết nối mạng.'
        );
      });

    return () => {
      cancelled = true;
    };
  }, [
    hasValidUrl,
    isEnabled,
    apiActivationTick,
    parsedUrl.videoId,
    parsedUrl.playlistId,
    clearAutoplayTimer,
    scheduleAutoplayBlockCheck,
    syncTitleFromPlayer,
  ]);

  // Cleanup player & timers on unmount
  useEffect(() => {
    return () => {
      clearAutoplayTimer();
      try {
        playerRef.current?.destroy?.();
      } catch {
        // Ignore cleanup errors
      }
      playerRef.current = null;
    };
  }, [clearAutoplayTimer]);

  // Sync volume dynamically
  useEffect(() => {
    const player = playerRef.current;
    if (!player || !isReady) return;
    try {
      if (volume <= 0) {
        player.mute?.();
        player.setVolume?.(0);
      } else {
        player.unMute?.();
        player.setVolume?.(volume);
      }
    } catch {
      // Ignore player sync errors
    }
  }, [volume, isReady]);

  const pause = useCallback(() => {
    clearAutoplayTimer();
    wantPlayRef.current = false;
    setIsPlaying(false);
    setIsBuffering(false);
    setAutoplayBlocked(false);
    try {
      playerRef.current?.pauseVideo?.();
    } catch {
      // Ignore
    }
  }, [clearAutoplayTimer]);

  const play = useCallback(() => {
    if (!parsedUrlRef.current.isValid) {
      setError(
        langRef.current === 'en'
          ? 'Please enter a valid YouTube link first.'
          : 'Vui lòng dán link YouTube hợp lệ trước khi phát.'
      );
      return;
    }

    userGesturePlayRef.current = true;
    wantPlayRef.current = true;
    setError(null);
    setAutoplayBlocked(false);
    setPausedByStudyAudio(false);

    if (!isEnabled) {
      updateSettings({ bgmEnabled: true });
    }
    setApiActivationTick((t) => t + 1);

    const player = playerRef.current;
    if (player && isReady) {
      try {
        if (volumeRef.current <= 0) {
          player.mute?.();
          player.setVolume?.(0);
        } else {
          player.unMute?.();
          player.setVolume?.(volumeRef.current);
        }
        player.playVideo?.();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    }
  }, [isEnabled, isReady, updateSettings]);

  const togglePlayPause = useCallback(() => {
    if (isPlayingRef.current || isBufferingRef.current) {
      pause();
    } else {
      play();
    }
  }, [pause, play]);

  const toggleEnabled = useCallback(
    (next?: boolean) => {
      const target = typeof next === 'boolean' ? next : !isEnabled;
      updateSettings({ bgmEnabled: target });
      if (target) {
        if (parsedUrlRef.current.isValid) {
          userGesturePlayRef.current = true;
          wantPlayRef.current = true;
          setError(null);
          setAutoplayBlocked(false);
          setPausedByStudyAudio(false);
          setApiActivationTick((t) => t + 1);
          if (playerRef.current && isReady) {
            try {
              playerRef.current.playVideo?.();
              setIsPlaying(true);
            } catch {
              setIsPlaying(false);
            }
          }
        }
      } else {
        pause();
      }
    },
    [isEnabled, isReady, pause, updateSettings]
  );

  const saveAndPlayUrl = useCallback(
    (rawUrl: string): { ok: boolean; error?: string } => {
      const nextParsed = parseYouTubeUrl(rawUrl);
      if (!nextParsed.isValid) {
        const msg =
          langRef.current === 'en'
            ? 'Invalid YouTube link. Please paste a youtube.com, youtu.be, or music.youtube.com link.'
            : 'Link YouTube không hợp lệ. Vui lòng dán link youtube.com, youtu.be hoặc music.youtube.com.';
        setError(msg);
        return { ok: false, error: msg };
      }

      userGesturePlayRef.current = true;
      wantPlayRef.current = true;
      setError(null);
      setAutoplayBlocked(false);
      setPausedByStudyAudio(false);
      setTrackTitle('');
      updateSettings({
        bgmYoutubeUrl: nextParsed.normalizedUrl,
        bgmEnabled: true,
      });
      setApiActivationTick((t) => t + 1);

      // If player is already mounted with the exact same URL, trigger play directly
      const mediaKey = `${nextParsed.videoId || ''}|${nextParsed.playlistId || ''}`;
      if (playerRef.current && isReady && loadedKeyRef.current === mediaKey) {
        try {
          playerRef.current.seekTo?.(0, true);
          playerRef.current.playVideo?.();
          setIsPlaying(true);
        } catch {
          // Handled via player events
        }
      }

      return { ok: true };
    },
    [isReady, updateSettings]
  );

  const clearUrl = useCallback(() => {
    clearAutoplayTimer();
    wantPlayRef.current = false;
    loadedKeyRef.current = '';
    setIsPlaying(false);
    setIsBuffering(false);
    setAutoplayBlocked(false);
    setPausedByStudyAudio(false);
    setTrackTitle('');
    setError(null);
    updateSettings({
      bgmYoutubeUrl: '',
      bgmEnabled: false,
    });
    try {
      playerRef.current?.stopVideo?.();
    } catch {
      // Ignore
    }
  }, [clearAutoplayTimer, updateSettings]);

  const setVolume = useCallback(
    (nextVol: number) => {
      const clamped = Math.max(0, Math.min(100, Math.round(nextVol)));
      updateSettings({ bgmVolume: clamped });
    },
    [updateSettings]
  );

  const setLoop = useCallback(
    (nextLoop: boolean) => {
      updateSettings({ bgmLoop: nextLoop });
    },
    [updateSettings]
  );

  const setAutoPauseOnStudyAudio = useCallback(
    (enabled: boolean) => {
      updateSettings({ bgmAutoPauseOnStudyAudio: enabled });
    },
    [updateSettings]
  );

  const clearError = useCallback(() => setError(null), []);

  // Auto-pause background music when any study audio/video or TTS speech starts
  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;

    const pauseForStudyAudio = () => {
      if (!autoPauseRef.current) return;
      const playerState = playerRef.current?.getPlayerState?.();
      const active = isPlayingRef.current || isBufferingRef.current || wantPlayRef.current || playerState === 1 || playerState === 3;
      if (!active) return;

      clearAutoplayTimer();
      wantPlayRef.current = false;
      setIsPlaying(false);
      setIsBuffering(false);
      setPausedByStudyAudio(true);
      try {
        playerRef.current?.pauseVideo?.();
      } catch {
        // Ignore
      }
    };

    const handleDocumentPlay = (event: Event) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      const tag = target.tagName?.toUpperCase();
      if (tag !== 'AUDIO' && tag !== 'VIDEO') return;
      if (hostWrapperRef.current && hostWrapperRef.current.contains(target)) return;
      pauseForStudyAudio();
    };

    const handleCustomStudyPlay = (event: Event) => {
      const detail = (event as CustomEvent)?.detail;
      if (detail?.source === 'bgm') return;
      pauseForStudyAudio();
    };

    document.addEventListener('play', handleDocumentPlay, true);
    window.addEventListener(STUDY_AUDIO_PLAY_EVENT, handleCustomStudyPlay);
    window.addEventListener('toeic-audio-play', handleCustomStudyPlay);

    return () => {
      document.removeEventListener('play', handleDocumentPlay, true);
      window.removeEventListener(STUDY_AUDIO_PLAY_EVENT, handleCustomStudyPlay);
      window.removeEventListener('toeic-audio-play', handleCustomStudyPlay);
    };
  }, [clearAutoplayTimer]);

  const value = useMemo<BackgroundMusicContextValue>(
    () => ({
      isEnabled,
      youtubeUrl,
      volume,
      loop,
      autoPauseOnStudyAudio,
      isPlaying,
      isBuffering,
      isReady,
      hasValidUrl,
      parsedUrl,
      trackTitle,
      error,
      autoplayBlocked,
      pausedByStudyAudio,
      toggleEnabled,
      togglePlayPause,
      play,
      pause,
      saveAndPlayUrl,
      clearUrl,
      setVolume,
      setLoop,
      setAutoPauseOnStudyAudio,
      clearError,
    }),
    [
      isEnabled,
      youtubeUrl,
      volume,
      loop,
      autoPauseOnStudyAudio,
      isPlaying,
      isBuffering,
      isReady,
      hasValidUrl,
      parsedUrl,
      trackTitle,
      error,
      autoplayBlocked,
      pausedByStudyAudio,
      toggleEnabled,
      togglePlayPause,
      play,
      pause,
      saveAndPlayUrl,
      clearUrl,
      setVolume,
      setLoop,
      setAutoPauseOnStudyAudio,
      clearError,
    ]
  );

  return (
    <BackgroundMusicContext.Provider value={value}>
      {children}
      {/* Hidden YouTube Player Host: positioned off-screen (NEVER display:none so browsers allow audio) */}
      <div
        ref={hostWrapperRef}
        aria-hidden="true"
        data-testid="bgm-youtube-host-wrapper"
        className="fixed -left-[9999px] w-px h-px opacity-0 pointer-events-none"
      >
        <div ref={playerContainerRef} id="toeic-bgm-youtube-player" />
      </div>
    </BackgroundMusicContext.Provider>
  );
};

export function useBackgroundMusic(): BackgroundMusicContextValue {
  const ctx = useContext(BackgroundMusicContext);
  if (!ctx) {
    throw new Error('useBackgroundMusic must be used within a BackgroundMusicProvider');
  }
  return ctx;
}

export function useOptionalBackgroundMusic(): BackgroundMusicContextValue | undefined {
  return useContext(BackgroundMusicContext);
}
