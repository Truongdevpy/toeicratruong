import { getSwrCache, setSwrCache } from '../utils/swrCache';
import { normalizePlaybackSpeed, MIN_PLAYBACK_SPEED } from '../utils/playbackSpeed';
import React, { useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback } from 'react';
import { useSafeTimers } from '../hooks/useSafeTimers';
import {
  Headphones,
  Clock,
  CheckCircle2,
  AlertCircle,
  RotateCcw,
  Play,
  Send,
  Sparkles,
  ChevronRight,
  Bookmark,
  Check,
  ArrowRight,
  ArrowLeft,
  Search,
  Lock,
  FileText,
  FastForward,
  Maximize2,
  Minimize2,
  List,
  SlidersHorizontal,
  Settings,
  ChevronDown,
  ChevronUp,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useSettings } from '../context/SettingsContext';
import { calculateSkipIntroSeconds } from '../utils/audioSkipIntro';
import { triggerAcademicConfetti } from '../utils/microCelebration';
import { api } from '../services/api';
import { backendAssetUrl } from '../services/backendUrl';
import { publicStudyId } from '../utils/publicStudyId';
import { createClientAttemptId } from '../utils/clientAttemptId';
import { DictationChallenge, DictationCheckResponse } from '../types';
import { useAuth } from '../context/AuthContext';
import { AuthRequiredGate } from '../components/AuthRequiredGate';
import { Pagination } from '../components/common/Pagination';
import { PageHeader } from '../components/common/PageHeader';
import { CustomAudioPlayer } from '../components/common/CustomAudioPlayer';
import { soundEffects } from '../utils/soundEffects';
import { notifyStudyAudioPlay } from '../utils/studyAudioSignal';
import { useReportPageLoading } from '../context/PageLoadingContext';

interface DictationPracticePageProps {
  onNavigate: (path: string) => void;
  onFocusModeChange?: (active: boolean) => void;
  onOpenAuth?: (tab?: 'login' | 'register') => void;
  onOpenRBAC?: () => void;
}

const DICTATION_HISTORY_KEY = 'toeic_dictation_history_v2';
const DICTATION_SEGMENT_MODE_KEY = 'toeic_dictation_segment_mode_v1';
const getDictationHistoryKey = (userId?: number | string | null) =>
  `${DICTATION_HISTORY_KEY}_${userId ? String(userId) : 'guest'}`;

function updateDictationSetUrl(setId: string | null, questionIndex?: number) {
  const url = new URL(window.location.href);
  if (setId) url.searchParams.set('set', publicStudyId(setId));
  else url.searchParams.delete('set');
  if (setId && questionIndex !== undefined && questionIndex > 0) url.searchParams.set('q', String(questionIndex + 1));
  else url.searchParams.delete('q');
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
}

interface ChallengeHistoryRecord {
  challengeId: string;
  bestAccuracy: number;
  lastAccuracy: number;
  completedAt: string;
  isCorrect: boolean;
}

interface DictationSet {
  id: string;
  title: string;
  part: number;
  difficulty: string;
  item_count: number;
  line_count: number;
  item_ids: string[];
}

function extractQuestionNumber(challenge?: { id?: string; title?: string }): number | undefined {
  if (!challenge) return undefined;
  const idMatch = challenge.id?.match(/_q(\d+)/i);
  if (idMatch) return parseInt(idMatch[1], 10);
  const titleMatch = challenge.title?.match(/(?:Câu|Question)\s*(\d+)/i);
  if (titleMatch) return parseInt(titleMatch[1], 10);
  return undefined;
}

export const DictationPracticePage: React.FC<DictationPracticePageProps> = ({
  onNavigate,
  onFocusModeChange,
  onOpenAuth,
  onOpenRBAC,
}) => {
  const { setSafeTimeout, clearSafeTimeout } = useSafeTimers();
  const { user } = useAuth();
  const isAuthenticated = Boolean(user);
  const { settings, toggleSkipIntro, toggleSfx, setPlaybackSpeed: setGlobalPlaybackSpeed } = useSettings();
  const isSoundEnabled = settings?.soundEffectsEnabled ?? settings?.sfx ?? true;
  const isSkipIntro = Boolean(settings?.skipIntro);

  // Mode: 'catalog' (Danh sách đề nghe chép) vs 'runner' (Phòng luyện nghe chép)
  const [viewMode, setViewMode] = useState<'catalog' | 'runner'>('catalog');

  // Activate focus mode only in runner mode
  useEffect(() => {
    onFocusModeChange?.(viewMode === 'runner');
    return () => {
      onFocusModeChange?.(false);
    };
  }, [viewMode, onFocusModeChange]);

  // Catalog Filter State
  const [_categoryFilter, setCategoryFilter] = useState<'all' | 'listening' | 'reading' | 'full'>('listening');
  const [partFilter, setPartFilter] = useState<number | 'all'>('all');
  const [difficultyFilter, setDifficultyFilter] = useState<string>('all');
  const [lengthFilter, setLengthFilter] = useState<string>('all');
  const [durationFilter, setDurationFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'uncompleted'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOption, setSortOption] = useState<string>('newest');
  const [showMobileFilters, setShowMobileFilters] = useState<boolean>(false);
  const [showMobileRunnerSettings, setShowMobileRunnerSettings] = useState<boolean>(false);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number | 'all'>(12);

  // Challenges data
  const [allChallenges, setAllChallenges] = useState<DictationChallenge[]>([]);
  const [sets, setSets] = useState<DictationSet[]>(() => getSwrCache<DictationSet[]>('dictation:sets') || []);
  const [loadError, setLoadError] = useState('');
  const openingSet = useRef(false);
  const processedSetDeepLink = useRef<string | null>(null);
  const [isLoading, setIsLoading] = useState(() => !getSwrCache<DictationSet[]>('dictation:sets'));
  const [isAudioLooping, setIsAudioLooping] = useState(false);
  useReportPageLoading('dictation', isLoading);

  // User History State (synced between localStorage and backend DB)
  const [historyMap, setHistoryMap] = useState<Record<string, ChallengeHistoryRecord>>({});
  const [segmentPlaybackEnabled, setSegmentPlaybackEnabled] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const challengeOpenedAtRef = useRef<number>(0);
  const submissionRef = useRef<{ id: string; challengeId: string; openedAt: number } | null>(null);
  useEffect(() => {
    if (!challengeOpenedAtRef.current) {
      challengeOpenedAtRef.current = Date.now();
    }
  }, []);

  useEffect(() => {
    const storageKey = getDictationHistoryKey(user?.id);
    let localMap: Record<string, ChallengeHistoryRecord> = {};
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        for (const [id, saved] of Object.entries(JSON.parse(raw) as Record<string, ChallengeHistoryRecord>)) {
          const challengeId = publicStudyId(id);
          const previous = localMap[challengeId];
          const latest = previous && previous.completedAt > saved.completedAt ? previous : saved;
          localMap[challengeId] = {
            ...latest,
            challengeId,
            bestAccuracy: Math.max(previous?.bestAccuracy ?? 0, saved.bestAccuracy),
            isCorrect: Boolean(previous?.isCorrect || saved.isCorrect),
          };
        }
      }
    } catch {
      localMap = {};
    }
    setHistoryMap(localMap);

    const userId = user?.id;
    if (userId && typeof api.getDictationHistory === 'function') {
      let active = true;
      Promise.resolve(api.getDictationHistory())
        .then((res) => {
          if (!active || !res?.history) return;
          setHistoryMap((prev) => {
            const merged = { ...prev };
            for (const [storedId, srv] of Object.entries(res.history as Record<string, ChallengeHistoryRecord>)) {
              const id = publicStudyId(storedId);
              const cur = merged[id];
              merged[id] = cur
                ? {
                    challengeId: id,
                    bestAccuracy: Math.max(cur.bestAccuracy || 0, srv.bestAccuracy || 0),
                    lastAccuracy: srv.lastAccuracy ?? cur.lastAccuracy,
                    completedAt: (srv.completedAt || '') >= (cur.completedAt || '') ? srv.completedAt : cur.completedAt,
                    isCorrect: Boolean(cur.isCorrect || srv.isCorrect),
                  }
                : { ...srv, challengeId: id };
            }
            try {
              localStorage.setItem(storageKey, JSON.stringify(merged));
            } catch {}
            return merged;
          });
        })
        .catch(() => {});
      return () => {
        active = false;
      };
    }
  }, [user?.id]);

  useEffect(() => {
    try {
      setSegmentPlaybackEnabled(localStorage.getItem(DICTATION_SEGMENT_MODE_KEY) === '1');
    } catch {}
  }, []);

  useEffect(() => {
    const onFullscreenChange = () => setIsFullscreen(document.fullscreenElement !== null);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const toggleSegmentPlayback = () => {
    setSegmentPlaybackEnabled((enabled) => {
      const next = !enabled;
      try { localStorage.setItem(DICTATION_SEGMENT_MODE_KEY, next ? '1' : '0'); } catch {}
      if (!next) setActiveSegmentIndex(null);
      return next;
    });
  };

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      setToastMessage('Trình duyệt không hỗ trợ chế độ toàn màn hình');
      setSafeTimeout(() => setToastMessage(null), 2500);
    }
  };

  const saveHistory = async (
    challengeId: string,
    accuracy: number,
    isCorrect: boolean,
    meta?: { setId?: string; part?: number }
  ) => {
    const elapsedSec = Math.max(5, Math.min(1800, Math.round((Date.now() - challengeOpenedAtRef.current) / 1000)));
    if (user && typeof api.submitDictationAttempt === 'function') {
      if (submissionRef.current?.challengeId !== challengeId || submissionRef.current?.openedAt !== challengeOpenedAtRef.current) {
        submissionRef.current = { id: createClientAttemptId(), challengeId, openedAt: challengeOpenedAtRef.current };
      }
      await api.submitDictationAttempt({
        challenge_id: challengeId,
        set_id: meta?.setId,
        part: meta?.part,
        accuracy_pct: accuracy,
        is_correct: isCorrect,
        time_spent_sec: elapsedSec,
        client_attempt_id: submissionRef.current.id,
      });
    }

    setHistoryMap((prev) => {
      const existing = prev[challengeId];
      const updated: ChallengeHistoryRecord = {
        challengeId,
        bestAccuracy: existing ? Math.max(existing.bestAccuracy, accuracy) : accuracy,
        lastAccuracy: accuracy,
        completedAt: new Date().toISOString(),
        isCorrect: isCorrect || (existing?.isCorrect ?? false),
      };
      const nextMap = { ...prev, [challengeId]: updated };
      try {
        localStorage.setItem(getDictationHistoryKey(user?.id), JSON.stringify(nextMap));
      } catch {}
      return nextMap;
    });
  };

  // Load Challenges
  const loadChallenges = async () => {
    const cached = getSwrCache<DictationSet[]>('dictation:sets');
    if (!cached) setIsLoading(true);
    setLoadError('');
    try {
      const data = await api.getDictationSets({ limit: 500, page: 1 });
      const list = data.sets || [];
      for (let page = 2; list.length < data.total; page++) {
        const next = await api.getDictationSets({ limit: 500, page });
        if (!next.sets?.length) throw new Error('Incomplete catalog');
        list.push(...next.sets);
      }
      setSets(list);
      setSwrCache('dictation:sets', list);
    } catch (err) {
      console.error('Error loading dictation challenges:', err);
      if (!cached && sets.length === 0) {
        setLoadError('Không tải được kho bài nghe. Hãy kiểm tra kết nối và thử lại.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadChallenges();
  }, []);

  // Runner State
  const [activeChallengeIndex, setActiveChallengeIndex] = useState(0);
  const [userInput, setUserInput] = useState('');
  const [result, setResult] = useState<DictationCheckResponse | null>(null);
  const [aiDiagnosis, setAiDiagnosis] = useState<any>(null);
  const [aiDiagLoading, setAiDiagLoading] = useState(false);
  const [aiDiagError, setAiDiagError] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const checkingAnswer = useRef(false);
  const [showFirstLetterHint, setShowFirstLetterHint] = useState(false);
  const [listenCount, setListenCount] = useState<number>(0);
  const [activeSegmentIndex, setActiveSegmentIndex] = useState<number | null>(null);

  // Audio player state
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const isUserSeeking = useRef(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const playbackRate = normalizePlaybackSpeed(settings.playbackSpeed, MIN_PLAYBACK_SPEED);
  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = playbackRate;
  }, [playbackRate]);
  const [autoPlayOnNext, _setAutoPlayOnNext] = useState<boolean>(true);

  // Saved Vocab & Toast State
  const [savedVocabWords, setSavedVocabWords] = useState<Record<string, boolean>>({});
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Filtered Challenges for Catalog
  const filteredChallenges = useMemo(() => {
    return sets.filter((item) => {
      if (item.item_count < 2) return false;
      // 1. Category Filter
      // Dictation is STRICTLY for TOEIC Listening (Part 1 - 4)
      if (item.part > 4) return false;

      // 2. Part Filter
      if (partFilter !== 'all' && item.part !== partFilter) return false;

      // 3. Difficulty Filter
      if (difficultyFilter !== 'all' && (item.difficulty || '').toLowerCase() !== difficultyFilter.toLowerCase()) {
        return false;
      }

      // 4. Sentences count
      const lineCount = item.line_count;
      if (lengthFilter === 'short' && lineCount > 2) return false;
      if (lengthFilter === 'medium' && (lineCount <= 2 || lineCount > 5)) return false;
      if (lengthFilter === 'long' && lineCount <= 5) return false;

      // 5. Duration filter
      const durEst = lineCount * 1.5;
      if (durationFilter === 'quick' && durEst > 3) return false;
      if (durationFilter === 'standard' && (durEst <= 3 || durEst > 8)) return false;
      if (durationFilter === 'extended' && durEst <= 8) return false;

      // 6. Status filter
      const hist = item.item_ids.every(id => historyMap[id]);
      if (statusFilter === 'completed' && !hist) return false;
      if (statusFilter === 'uncompleted' && hist) return false;

      // 7. Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const titleMatch = item.title?.toLowerCase().includes(q);
        const idMatch = item.id?.toLowerCase().includes(q);
        const partMatch = `part ${item.part}`.includes(q);
        if (!titleMatch && !idMatch && !partMatch) return false;
      }

      return true;
    }).sort((a, b) => {
      if (sortOption === 'newest') return b.id.localeCompare(a.id);
      if (sortOption === 'oldest') return a.id.localeCompare(b.id);
      if (sortOption === 'high_score') {
        const scoreA = a.item_ids.reduce((sum, id) => sum + (historyMap[id]?.bestAccuracy || 0), 0) / a.item_count;
        const scoreB = b.item_ids.reduce((sum, id) => sum + (historyMap[id]?.bestAccuracy || 0), 0) / b.item_count;
        return scoreB - scoreA;
      }
      if (sortOption === 'uncompleted') {
        const histA = a.item_ids.every(id => historyMap[id]) ? 1 : 0;
        const histB = b.item_ids.every(id => historyMap[id]) ? 1 : 0;
        return histA - histB;
      }
      return 0;
    });
  }, [sets, partFilter, difficultyFilter, lengthFilter, durationFilter, statusFilter, searchQuery, sortOption, historyMap]);

  // Paginated Catalog items
  const totalCatalogPages = pageSize === 'all' ? 1 : Math.max(1, Math.ceil(filteredChallenges.length / pageSize));
  const pagedChallenges = useMemo(() => {
    if (pageSize === 'all') return filteredChallenges;
    const start = (currentPage - 1) * pageSize;
    return filteredChallenges.slice(start, start + pageSize);
  }, [filteredChallenges, currentPage, pageSize]);

  const currentChallenge = allChallenges[activeChallengeIndex];

  // Skip intro calculation based on challenge part, question number & source
  const skipIntroSeconds = useMemo(() => {
    return calculateSkipIntroSeconds({
      part: currentChallenge?.part || 1,
      audioUrl: currentChallenge?.audio_url,
      duration,
      questionNumber: extractQuestionNumber(currentChallenge),
      skipIntroSecondsPart2: settings?.skipIntroSecondsPart2,
    });
  }, [currentChallenge, duration, settings?.skipIntroSecondsPart2]);

  // Handler: Start practicing from Catalog
  const handleStartChallenge = useCallback(async (challengeId: string, requestedQuestion?: number) => {
    // RBAC: Guest MUST be prompted to log in when clicking practice
    if (!isAuthenticated) {
      if (onOpenAuth) {
        onOpenAuth('login');
      } else {
        onNavigate('/');
      }
      return;
    }

    if (openingSet.current) return;
    openingSet.current = true;
    setIsLoading(true);
    setLoadError('');
    try {
      const data = await api.getDictationSetItems(challengeId);
      if (!data.items?.length) throw new Error('Empty set');
      const requestedIndex = requestedQuestion && requestedQuestion > 0
        ? Math.min(requestedQuestion - 1, data.items.length - 1)
        : 0;
      setAllChallenges(data.items);
      setActiveChallengeIndex(requestedIndex);
    } catch {
      setLoadError('Không tải được bộ bài nghe này. Vui lòng thử lại.');
      return;
    } finally {
      openingSet.current = false;
      setIsLoading(false);
    }
    updateDictationSetUrl(challengeId, requestedQuestion && requestedQuestion > 1 ? requestedQuestion - 1 : undefined);
    processedSetDeepLink.current = publicStudyId(challengeId);
    setViewMode('runner');
    setUserInput('');
    setResult(null);
    setAiDiagnosis(null);
    setAiDiagError(null);
    setShowFirstLetterHint(false);
    setListenCount(0);
    setActiveSegmentIndex(null);
  }, [isAuthenticated, onNavigate, onOpenAuth]);

  useEffect(() => {
    const searchParams = new URLSearchParams(window.location.search);
    const requestedSetId = searchParams.get('set');
    const requestedQuestion = Number(searchParams.get('q') || 0);
    if (!requestedSetId || !isAuthenticated || sets.length === 0 || processedSetDeepLink.current === requestedSetId) return;

    processedSetDeepLink.current = requestedSetId;

    void handleStartChallenge(requestedSetId, requestedQuestion);
  }, [handleStartChallenge, isAuthenticated, sets]);

  const handleReturnToCatalog = () => {
    updateDictationSetUrl(null);
    setViewMode('catalog');
  };

  // Audio Metadata & Playhead Synchronization
  const handleLoadedMetadata = () => {
    if (!audioRef.current) return;
    audioRef.current.playbackRate = playbackRate;
    const dur = audioRef.current.duration || 0;
    setDuration(dur);
    const skipSec = calculateSkipIntroSeconds({
      part: currentChallenge?.part || 1,
      audioUrl: currentChallenge?.audio_url,
      duration: dur,
      questionNumber: extractQuestionNumber(currentChallenge),
      skipIntroSecondsPart2: settings?.skipIntroSecondsPart2,
    });
    if (isSkipIntro && skipSec > 0 && audioRef.current.currentTime < skipSec) {
      const canSeek = !Number.isFinite(dur) || dur > skipSec;
      if (canSeek) {
        audioRef.current.currentTime = skipSec;
        setCurrentTime(skipSec);
      }
    }
  };

  const handleCanPlay = () => {
    if (!audioRef.current) return;
    const dur = audioRef.current.duration || duration || 0;
    const skipSec = calculateSkipIntroSeconds({
      part: currentChallenge?.part || 1,
      audioUrl: currentChallenge?.audio_url,
      duration: dur,
      questionNumber: extractQuestionNumber(currentChallenge),
      skipIntroSecondsPart2: settings?.skipIntroSecondsPart2,
    });
    if (isSkipIntro && skipSec > 0 && audioRef.current.currentTime < skipSec) {
      const canSeek = !Number.isFinite(dur) || dur > skipSec;
      if (canSeek) {
        audioRef.current.currentTime = skipSec;
        setCurrentTime(skipSec);
      }
    }
  };

  // Audio Controls
  const handlePlayAudio = () => {
    if (!user) {
      onOpenAuth?.('login');
      return;
    }
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      if (segmentPlaybackEnabled && activeSegmentIndex === null) {
        const segments = currentChallenge?.segments || currentChallenge?.lines || [];
        if (segments.length > 0) {
          const windowDuration = Math.max(1, (audio.duration || duration || 0) - ((isSkipIntro && skipIntroSeconds > 0) ? skipIntroSeconds : 0));
          const start = (isSkipIntro && skipIntroSeconds > 0) ? skipIntroSeconds : 0;
          const segmentDuration = windowDuration / segments.length;
          const nextSegment = Math.min(segments.length - 1, Math.max(0, Math.floor((audio.currentTime - start) / segmentDuration)));
          setActiveSegmentIndex(nextSegment);
        }
      }
      if (isSkipIntro && skipIntroSeconds > 0 && audio.currentTime < skipIntroSeconds) {
        const canSeek = !Number.isFinite(audio.duration) || audio.duration > skipIntroSeconds;
        if (canSeek) {
          audio.currentTime = skipIntroSeconds;
          setCurrentTime(skipIntroSeconds);
        }
      }
      audio.playbackRate = playbackRate;
      audio.play().then(() => {
        setIsPlaying(true);
        if (isSkipIntro && skipIntroSeconds > 0 && audio.currentTime < skipIntroSeconds - 0.2) {
          audio.currentTime = skipIntroSeconds;
          setCurrentTime(skipIntroSeconds);
        }
      }).catch(() => setIsPlaying(false));
      setListenCount((prev) => prev + 1);
    }
  };

  const runnerSwitchRef = useRef({
    isSkipIntro,
    skipIntroSeconds,
    autoPlayOnNext,
    audioUrl: currentChallenge?.audio_url,
    handlePlayAudio,
  });
  useLayoutEffect(() => {
    runnerSwitchRef.current = {
      isSkipIntro,
      skipIntroSeconds,
      autoPlayOnNext,
      audioUrl: currentChallenge?.audio_url,
      handlePlayAudio,
    };
  });

  // Switch challenge in runner (must NOT wipe userInput/result when duration loads or skip-intro toggles)
  useLayoutEffect(() => {
    if (viewMode === 'runner') {
      challengeOpenedAtRef.current = Date.now();
      setUserInput('');
      setResult(null);
    setAiDiagnosis(null);
    setAiDiagError(null);
      setShowFirstLetterHint(false);
      setListenCount(0);
      setActiveSegmentIndex(null);
      setIsPlaying(false);
      if (inputRef.current) inputRef.current.focus();

      const {
        isSkipIntro: skipOn,
        skipIntroSeconds: skipSec,
        autoPlayOnNext: autoPlay,
        audioUrl,
      } = runnerSwitchRef.current;
      const startSeek = skipOn && skipSec > 0 ? skipSec : 0;
      setCurrentTime(startSeek);
      if (audioRef.current) {
        audioRef.current.currentTime = startSeek;
      }

      if (autoPlay && audioUrl) {
        const timer = setSafeTimeout(() => {
          runnerSwitchRef.current.handlePlayAudio();
        }, 300);
        return () => clearSafeTimeout(timer);
      }
    }
  }, [activeChallengeIndex, viewMode, clearSafeTimeout, setSafeTimeout]);

  const handlePauseAudio = () => {
    if (!audioRef.current) return;
    audioRef.current.pause();
    setIsPlaying(false);
  };

  const handleTogglePlay = () => {
    if (isPlaying) handlePauseAudio();
    else handlePlayAudio();
  };

  const handleSkipIntro = () => {
    if (!audioRef.current) return;
    const skipAmount = skipIntroSeconds > 0
      ? skipIntroSeconds
      : calculateSkipIntroSeconds({
          part: currentChallenge?.part || 1,
          audioUrl: currentChallenge?.audio_url,
          duration,
          questionNumber: extractQuestionNumber(currentChallenge),
          skipIntroSecondsPart2: settings?.skipIntroSecondsPart2,
        });
    const effectiveDur = (audioRef.current.duration && Number.isFinite(audioRef.current.duration)) ? audioRef.current.duration : (duration || 10);
    if (!isSkipIntro) {
      toggleSkipIntro();
    }
    const target = Math.min(Math.max(0, effectiveDur - 1), skipAmount);
    audioRef.current.currentTime = target;
    setCurrentTime(target);
    setToastMessage(`Đã bỏ qua ${skipAmount.toFixed(1)}s mở đầu`);
    setSafeTimeout(() => setToastMessage(null), 2500);
  };

  const handleToggleSkipIntro = () => {
    toggleSkipIntro();
    const willBeOn = !isSkipIntro;
    if (willBeOn) {
      if (audioRef.current && skipIntroSeconds > 0 && audioRef.current.currentTime < skipIntroSeconds) {
        audioRef.current.currentTime = skipIntroSeconds;
        setCurrentTime(skipIntroSeconds);
      }
      setToastMessage(`Đã bật: Tự động bỏ qua ${skipIntroSeconds.toFixed(1)}s intro mở đầu`);
    } else {
      setToastMessage('Đã tắt tự động bỏ qua intro');
    }
    setSafeTimeout(() => setToastMessage(null), 2500);
  };

  const handleReplayFull = () => {
    if (!user) {
      onOpenAuth?.('login');
      return;
    }
    if (!audioRef.current) return;
    const dur = audioRef.current.duration || duration || 0;
    const canSkip = isSkipIntro && skipIntroSeconds > 0 && (!Number.isFinite(dur) || dur > skipIntroSeconds);
    const startSeek = canSkip ? skipIntroSeconds : 0;
    if (segmentPlaybackEnabled && (currentChallenge?.segments || currentChallenge?.lines)?.length) {
      setActiveSegmentIndex(0);
    }
    audioRef.current.currentTime = startSeek;
    setCurrentTime(startSeek);
    audioRef.current.playbackRate = playbackRate;
    audioRef.current
      .play()
      .then(() => {
        setIsPlaying(true);
        setListenCount((prev) => prev + 1);
      })
      .catch(() => {});
  };

  const handleReplayBack3s = () => {
    if (!user) {
      onOpenAuth?.('login');
      return;
    }
    if (!audioRef.current) return;
    const minTime = (isSkipIntro && skipIntroSeconds > 0) ? skipIntroSeconds : 0;
    audioRef.current.currentTime = Math.max(minTime, audioRef.current.currentTime - 3);
    audioRef.current
      .play()
      .then(() => setIsPlaying(true))
      .catch(() => {});
  };

  const handleChangeSpeed = (speed: number) => {
    setGlobalPlaybackSpeed(speed);
    if (audioRef.current) {
      audioRef.current.playbackRate = speed;
    }
  };

  const handleReplaySegment = (segIndex: number) => {
    if (!user) {
      onOpenAuth?.('login');
      return;
    }
    if (!audioRef.current || !currentChallenge) return;
    const segs = currentChallenge.segments || currentChallenge.lines || [currentChallenge.full_sentence];
    const totalSegs = segs.length;
    const dur = audioRef.current.duration || 5.0;
    const baseStart = (isSkipIntro && skipIntroSeconds > 0) ? skipIntroSeconds : 0;
    const usableDur = Math.max(1, dur - baseStart);
    const segDuration = usableDur / totalSegs;
    const startTime = baseStart + segIndex * segDuration;

    setActiveSegmentIndex(segIndex);
    audioRef.current.currentTime = startTime;
    audioRef.current.playbackRate = playbackRate;
    audioRef.current
      .play()
      .then(() => {
        setIsPlaying(true);
        setListenCount((prev) => prev + 1);
      })
      .catch(() => {});
  };

  const getSegmentWindow = (segIndex: number) => {
    const segments = currentChallenge?.segments || currentChallenge?.lines || [];
    const total = Math.max(1, segments.length);
    const baseStart = (isSkipIntro && skipIntroSeconds > 0) ? skipIntroSeconds : 0;
    const usableDuration = Math.max(1, (duration || audioRef.current?.duration || 0) - baseStart);
    const segmentDuration = usableDuration / total;
    return { start: baseStart + segIndex * segmentDuration, end: baseStart + (segIndex + 1) * segmentDuration };
  };

  const handleAudioEnded = () => {
    setIsPlaying(false);
    setActiveSegmentIndex(null);
  };

  const handleDiagnoseDictation = async () => {
    if (!currentChallenge || !userInput.trim() || aiDiagLoading) return;
    setAiDiagLoading(true);
    setAiDiagError(null);
    try {
      const diag = await api.diagnoseDictationAI({
        challenge_id: currentChallenge.id,
        target_text: currentChallenge.full_sentence,
        user_text: userInput,
        part: currentChallenge.part || 1,
      });
      setAiDiagnosis(diag);
    } catch (err: any) {
      setAiDiagError(err?.message || 'Không thể phân tích lỗi nghe nhầm lúc này.');
    } finally {
      setAiDiagLoading(false);
    }
  };

  // Submit & Check Dictation
  const handleCheck = async () => {
    if (!userInput.trim() || !currentChallenge || checkingAnswer.current) return;
    checkingAnswer.current = true;
    try {
      setIsChecking(true);
      const res: DictationCheckResponse = await api.checkDictation({
        challenge_id: currentChallenge.id,
        target_text: currentChallenge.full_sentence,
        user_text: userInput
      });

      await saveHistory(currentChallenge.id, res.accuracy_pct || 0, res.is_correct || false, {
        setId: currentChallenge.set_id,
        part: currentChallenge.part,
      });
      setResult(res);

      if (res.is_correct) {
        soundEffects.playCorrectChime();
        triggerAcademicConfetti({ particleCount: 40, spread: 58, origin: { y: 0.7 } });
      } else {
        soundEffects.playWrongThud();
      }
    } catch (err) {
      setToastMessage(err instanceof Error ? err.message : 'Không thể lưu bài nghe. Vui lòng thử lại.');
    } finally {
      checkingAnswer.current = false;
      setIsChecking(false);
    }
  };

  const handleGiveUp = async () => {
    if (!currentChallenge || checkingAnswer.current) return;
    checkingAnswer.current = true;
    setIsChecking(true);
    try {
      const res: DictationCheckResponse = await api.checkDictation({
        challenge_id: currentChallenge.id,
        target_text: currentChallenge.full_sentence,
        user_text: userInput.trim() || '(Chưa điền đáp án)'
      });
      await saveHistory(currentChallenge.id, 0, false, {
        setId: currentChallenge.set_id,
        part: currentChallenge.part,
      });
      setResult(res);
    } catch (err) {
      setToastMessage(err instanceof Error ? err.message : 'Không thể lưu bài nghe. Vui lòng thử lại.');
    } finally {
      checkingAnswer.current = false;
      setIsChecking(false);
    }
  };

  const handleNextChallenge = () => {
    if (activeChallengeIndex < allChallenges.length - 1) {
      setActiveChallengeIndex((prev) => {
        const next = prev + 1;
        if (currentChallenge?.set_id) updateDictationSetUrl(currentChallenge.set_id, next);
        return next;
      });
    }
  };

  const handlePrevChallenge = () => {
    if (activeChallengeIndex > 0) {
      setActiveChallengeIndex((prev) => {
        const next = prev - 1;
        if (currentChallenge?.set_id) updateDictationSetUrl(currentChallenge.set_id, next);
        return next;
      });
    }
  };

  // Insert Template for Multi-line Options / Dialogue
  const handleInsertTemplate = () => {
    if (!currentChallenge) return;
    let template = '';
    if (currentChallenge.part === 1) {
      template = "(A) \n(B) \n(C) \n(D) ";
    } else if (currentChallenge.part === 2) {
      template = "Câu hỏi:\n(A) \n(B) \n(C) ";
    } else if (currentChallenge.part === 3) {
      template = "M: \nW: \nM: \nW: ";
    } else {
      template = "Dòng 1:\nDòng 2:\nDòng 3: ";
    }
    setUserInput(template);
    if (inputRef.current) inputRef.current.focus();
  };

  // Save Vocab Word into Flashcards
  const handleSaveWord = async (wordItem: { word: string; meaning: string; ipa?: string; part_of_speech?: string }) => {
    if (!user) {
      onOpenAuth?.('login');
      return;
    }
    try {
      await api.addToFlashcards({
        word: wordItem.word,
        meaning: wordItem.meaning,
        ipa: wordItem.ipa,
        part_of_speech: wordItem.part_of_speech,
        example: currentChallenge?.full_sentence || ''
      });
      setSavedVocabWords((prev) => ({ ...prev, [wordItem.word.toLowerCase()]: true }));
      setToastMessage(`Đã lưu từ "${wordItem.word}" vào giỏ từ / Flashcards!`);
      setSafeTimeout(() => setToastMessage(null), 3000);
    } catch (err: any) {
      setToastMessage(err?.message || 'Không thể lưu từ vào Flashcards. Vui lòng thử lại.');
      setSafeTimeout(() => setToastMessage(null), 3500);
    }
  };

  // First letter hint
  const getInitialLetterHint = (sentenceText: string) => {
    if (!sentenceText) return '';
    return sentenceText
      .split('\n')
      .map((line) => {
        return line
          .split(/\s+/)
          .map((word) => {
            const match = word.match(/^([a-zA-Z0-9()]+)(.*)$/);
            if (!match) return word;
            if (word.startsWith('(') && word.endsWith(')')) return word;
            const first = word[0];
            const rest = word.slice(1).replace(/[a-zA-Z0-9]/g, '_');
            return first + rest;
          })
          .join(' ');
      })
      .join('\n');
  };

  // Format time mm:ss

  // Keyboard Shortcuts in Runner (stable listener using ref)
  const keyDownHandlerRef = useRef<(e: KeyboardEvent) => void>(() => {});
  useLayoutEffect(() => {
    keyDownHandlerRef.current = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || e.keyCode === 229 || e.repeat) return;
      const target = e.target instanceof HTMLElement ? e.target : null;
      if (target?.closest('[role="dialog"], [aria-modal="true"]')) return;
      const editing = Boolean(target?.closest('input, textarea, select, [contenteditable="true"]'));
      const control = Boolean(target?.closest('button, a, input, select, [role="slider"]'));
      const plain = !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey;
      let action: (() => void) | undefined;
      if (e.key === 'Enter' && !e.shiftKey && !e.altKey && (!control || e.ctrlKey || e.metaKey)) {
        action = () => { if (!isChecking) { if (result) handleNextChallenge(); else void handleCheck(); } };
      } else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') &&
        !e.ctrlKey && !e.metaKey && !e.shiftKey && (e.altKey || (!editing && !control))) {
        action = () => { if (!isChecking) { if (e.key === 'ArrowRight') handleNextChallenge(); else handlePrevChallenge(); } };
      } else if (plain && (e.key === 'F2' || (e.code === 'Space' && !editing && !control))) {
        action = handleTogglePlay;
      } else if ((plain && e.key === 'F3') || (e.ctrlKey && !e.altKey && !e.shiftKey && e.code === 'Space')) {
        action = handleReplayFull;
      } else if (plain && e.key === 'F4') {
        action = () => setShowFirstLetterHint(prev => !prev);
      } else if (plain && e.key === 'F6') {
        action = () => inputRef.current?.focus();
      } else if (plain && e.key === 'Escape') {
        action = handlePauseAudio;
      } else if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.key.toLowerCase() === 'i') {
        action = handleSkipIntro;
      }
      if (action) {
        e.preventDefault();
        action();
      }
    };
  });

  useEffect(() => {
    if (viewMode !== 'runner') return;
    const listener = (e: KeyboardEvent) => keyDownHandlerRef.current(e);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [viewMode]);

  // Guidance subtitle based on Part
  const getPartInstruction = () => {
    if (!currentChallenge) return 'Nghe và chép lại toàn bộ bài nghe:';
    if (currentChallenge.part === 1) {
      return 'Nghe và chép toàn bộ 4 phương án (A, B, C, D) - mỗi phương án trên 1 dòng:';
    }
    if (currentChallenge.part === 2) {
      return 'Nghe và chép câu hỏi và toàn bộ 3 câu trả lời (A, B, C) - cách dòng để phân biệt:';
    }
    if (currentChallenge.part === 3) {
      return 'Nghe và chép toàn bộ bài hội thoại (mỗi lượt người nói trên 1 dòng):';
    }
    return 'Nghe và chép toàn bộ bài nói ngắn (mỗi câu hoặc ý trên 1 dòng):';
  };

  // ==========================================
  // RENDER VIEW: RUNNER MODE (Phòng nghe chép)
  // ==========================================
  if (viewMode === 'runner') {
    if (!user) {
      return (
        <AuthRequiredGate
          featureName="Luyện nghe chép chính tả (Daily Dictation)"
          featureDesc="Khách trải nghiệm chỉ xem danh sách đề nghe chép. Vui lòng đăng nhập để nghe audio và nộp bài."
          onNavigate={handleReturnToCatalog}
          onOpenAuth={onOpenAuth}
          onOpenRBAC={onOpenRBAC}
        />
      );
    }

    return (
      <div className="min-h-screen bg-slate-50/80 py-6 px-4 sm:px-6 lg:px-8 font-sans">
        {/* Toast Alert */}
        {toastMessage && (
          <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white text-xs font-bold px-4 py-3 rounded-xl shadow-2xl border border-slate-700 flex items-center gap-2 animate-in fade-in slide-in-from-bottom-4 duration-150">
            <Sparkles className="w-4 h-4 text-amber-400" />
            <span>{toastMessage}</span>
          </div>
        )}

        {/* Hidden Audio Element */}
        {currentChallenge?.audio_url && (
          <audio
            ref={audioRef}
            src={backendAssetUrl(currentChallenge.audio_url)}
            preload="auto"
            loop={isAudioLooping}
            onTimeUpdate={() => {
              if (!audioRef.current) return;
              const curr = audioRef.current.currentTime;
              if (isSkipIntro && skipIntroSeconds > 0 && !audioRef.current.paused && curr < skipIntroSeconds - 0.2 && !isUserSeeking.current) {
                audioRef.current.currentTime = skipIntroSeconds;
                setCurrentTime(skipIntroSeconds);
                return;
              }
              if (segmentPlaybackEnabled && activeSegmentIndex !== null && curr >= getSegmentWindow(activeSegmentIndex).end - 0.05) {
                const end = getSegmentWindow(activeSegmentIndex).end;
                audioRef.current.pause();
                audioRef.current.currentTime = end;
                setCurrentTime(end);
                setIsPlaying(false);
                return;
              }
              setCurrentTime(curr);
            }}
            onLoadedMetadata={handleLoadedMetadata}
            onCanPlay={handleCanPlay}
            onPlay={() => {
              notifyStudyAudioPlay('dictation-audio');
              setIsPlaying(true);
              if (isSkipIntro && skipIntroSeconds > 0 && audioRef.current && audioRef.current.currentTime < skipIntroSeconds - 0.2) {
                audioRef.current.currentTime = skipIntroSeconds;
                setCurrentTime(skipIntroSeconds);
              }
            }}
            onPlaying={() => {
              setIsPlaying(true);
              if (isSkipIntro && skipIntroSeconds > 0 && audioRef.current && audioRef.current.currentTime < skipIntroSeconds - 0.2) {
                audioRef.current.currentTime = skipIntroSeconds;
                setCurrentTime(skipIntroSeconds);
              }
            }}
            onPause={() => setIsPlaying(false)}
            onEnded={handleAudioEnded}
          />
        )}

        <div className="max-w-4xl mx-auto space-y-5 pb-24 sm:pb-12">
          {/* Top Return Bar & Challenge Info */}
          <div className="flex flex-col gap-3 bg-white p-3 sm:p-4 rounded-lg border border-slate-200/90 shadow-2xs">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleReturnToCatalog}
                className="px-3 py-2 min-h-[44px] rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Quay lại danh sách đề</span>
              </button>

              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-lg bg-blue-50 text-blue-700 font-bold text-xs border border-blue-200">
                  Part {currentChallenge?.part || 1}
                </span>
                <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 font-semibold text-xs">
                  {currentChallenge?.difficulty || 'Medium'}
                </span>
              </div>
            </div>

            <div className="flex w-full flex-wrap items-center justify-between gap-2.5 sm:w-auto sm:justify-end">
              {/* Nút Toggle Bỏ intro (Desktop top bar; mobile consolidated into runner settings) */}
              <button
                type="button"
                onClick={handleToggleSkipIntro}
                className={`hidden sm:flex px-3 py-2 min-h-[44px] rounded-lg border text-xs font-semibold items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                  isSkipIntro
                    ? 'bg-[#1E3A8A] text-white border-[#1E3A8A] font-bold shadow-2xs'
                    : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                }`}
                title={isSkipIntro ? 'Đang bật tự động bỏ qua intro mở đầu' : 'Đang tắt tự động bỏ qua intro'}
              >
                <FastForward className="w-3.5 h-3.5" />
                <span>{isSkipIntro ? 'Bỏ intro: Bật' : 'Bỏ intro: Tắt'}</span>
              </button>

              <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs font-semibold text-slate-500">
                <span className="min-w-0 max-w-full break-words">Đề: <strong>{currentChallenge?.title || `Bài nghe #${activeChallengeIndex + 1}`}</strong></span>
                <span>•</span>
                <span>Câu <strong>{activeChallengeIndex + 1}</strong> / {allChallenges.length}</span>
                <button type="button" onClick={toggleFullscreen} className="p-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700" title={isFullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'} aria-label={isFullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'}>
                  {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200/90 rounded-lg p-3 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
                <List className="w-4 h-4 text-[#1E3A8A]" />
                <span>Danh sách câu</span>
                <span className="text-slate-400">Đã làm {allChallenges.filter((item) => historyMap[item.id]).length}/{allChallenges.length}</span>
              </div>
              <button type="button" onClick={toggleSegmentPlayback} aria-pressed={segmentPlaybackEnabled} className={`px-3 py-1.5 rounded-lg border text-xs font-bold ${segmentPlaybackEnabled ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]' : 'bg-slate-50 text-slate-700 border-slate-200'}`}>
                Phát theo đoạn: {segmentPlaybackEnabled ? 'Bật' : 'Tắt'}
              </button>
            </div>
            <div className="flex gap-1.5 overflow-x-auto pb-1" aria-label="Danh sách câu hỏi">
              {allChallenges.map((item, index) => {
                const history = historyMap[item.id];
                return <button key={item.id} type="button" onClick={() => { setActiveChallengeIndex(index); if (item.set_id) updateDictationSetUrl(item.set_id, index); }} aria-label={`Câu ${index + 1}${history ? (history.isCorrect ? ' đã đúng' : ' đã làm') : ' chưa làm'}`} className={`min-w-9 h-9 rounded-lg border text-xs font-bold ${index === activeChallengeIndex ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]' : history?.isCorrect ? 'bg-emerald-50 text-emerald-700 border-emerald-300' : history ? 'bg-rose-50 text-rose-700 border-rose-300' : 'bg-slate-50 text-slate-600 border-slate-200'}`}>{index + 1}</button>;
              })}
            </div>
          </div>

          {/* Audio Player Control Deck */}
          <details className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
            <summary className="cursor-pointer font-bold">Phím tắt: Enter nộp bài · Alt + → câu tiếp · F2 phát/dừng</summary>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              <li>Enter: nộp bài; khi có kết quả: câu tiếp theo.</li>
              <li>Shift + Enter: xuống dòng khi chép hội thoại.</li>
              <li>← / →: câu trước / sau khi không gõ hoặc chọn nút.</li>
              <li>Alt + ← / →: chuyển câu ngay cả khi đang gõ.</li>
              <li>F2: phát / dừng. Space: phát / dừng khi không gõ.</li>
              <li>F3 hoặc Ctrl + Space: nghe lại từ đầu.</li>
              <li>F4: bật / tắt gợi ý chữ cái đầu.</li>
              <li>F6: đưa con trỏ vào ô nhập đáp án.</li>
              <li>Alt + I: bỏ qua intro. Escape: tạm dừng audio.</li>
              <li>Tab / Shift + Tab: chuyển tới nút tiếp / trước.</li>
            </ul>
          </details>
          {!result && (
            <div className="flex justify-between gap-3">
              <button type="button" onClick={handlePrevChallenge} disabled={activeChallengeIndex <= 0}
                className="px-4 py-2 rounded-lg border text-xs font-bold disabled:opacity-40">← Câu trước</button>
              <button type="button" onClick={handleNextChallenge} disabled={activeChallengeIndex >= allChallenges.length - 1}
                className="px-4 py-2 rounded-lg bg-[#1E3A8A] text-white text-xs font-bold disabled:opacity-40">
                {activeChallengeIndex >= allChallenges.length - 1 ? 'Đã đến cuối bộ' : 'Câu tiếp theo'}
              </button>
            </div>
          )}
          <div className="bg-white dark:bg-[#131C31] border border-[#E7E5E4] dark:border-slate-800 rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] space-y-4">
            <CustomAudioPlayer
              enableKeyboardShortcuts={false}
              playAriaLabel="Phát audio"
              playTitle={isPlaying ? 'Tạm dừng (F2)' : 'Phát audio (F2)'}
              isPlaying={isPlaying}
              currentTime={currentTime}
              duration={duration}
              playbackSpeed={playbackRate}
              isLooping={isAudioLooping}
              onTogglePlay={handleTogglePlay}
              onSeek={(val, isRatio) => {
                const dur = duration || 100;
                const next = isRatio ? val * dur : val;
                setCurrentTime(next);
                if (audioRef.current) audioRef.current.currentTime = next;
              }}
              onRewind={() => handleReplayBack3s()}
              onForward={(sec) => {
                if (!audioRef.current) return;
                const dur = duration || audioRef.current.duration || 9999;
                const next = Math.min(dur, audioRef.current.currentTime + sec);
                audioRef.current.currentTime = next;
                setCurrentTime(next);
              }}
              onSpeedChange={handleChangeSpeed}
              onToggleLoop={() => setIsAudioLooping((prev) => !prev)}
            />

            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleReplayFull}
                  className="px-3.5 py-2 min-h-[40px] bg-[#FAF9F6] hover:bg-[#EEF2FF] text-slate-800 hover:text-[#1E3A8A] font-bold text-xs rounded-lg border border-[#E7E5E4] transition-colors flex items-center gap-1.5 cursor-pointer shadow-2xs whitespace-nowrap"
                  title="Nghe lại từ đầu (F3 hoặc Ctrl+Space)"
                >
                  <RotateCcw className="w-4 h-4 text-[#1E3A8A]" />
                  <span>Nghe lại</span>
                  <kbd className="hidden md:inline-block text-[10px] bg-slate-200/70 text-slate-600 px-1.5 py-0.5 rounded border border-slate-300 font-mono">
                    F3
                  </kbd>
                </button>

                {/* Mobile Single Runner Settings Toggle */}
                <button
                  type="button"
                  onClick={() => setShowMobileRunnerSettings((prev) => !prev)}
                  aria-expanded={showMobileRunnerSettings}
                  className={`sm:hidden px-3 py-2 min-h-[40px] rounded-lg border font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs ${
                    showMobileRunnerSettings
                      ? 'bg-[#EEF2FF] border-[#1E3A8A]/30 text-[#1E3A8A]'
                      : 'bg-[#FAF9F6] hover:bg-slate-100 text-slate-700 border-[#E7E5E4]'
                  }`}
                  title="Cài đặt phát âm thanh"
                >
                  <Settings className="w-4 h-4" />
                  <span>Cài đặt</span>
                </button>

                {/* Bỏ qua Intro button */}
                <button
                  type="button"
                  onClick={handleToggleSkipIntro}
                  className={`${showMobileRunnerSettings ? 'flex' : 'hidden'} sm:flex px-3 py-2 min-h-[40px] rounded-lg border font-bold text-xs items-center gap-1.5 transition-colors cursor-pointer shadow-2xs whitespace-nowrap ${
                    isSkipIntro
                      ? 'bg-[#1E3A8A] text-white border-[#1E3A8A] shadow-2xs'
                      : 'bg-[#FAF9F6] hover:bg-slate-100 text-slate-700 border-[#E7E5E4]'
                  }`}
                  title={`Bỏ qua đoạn intro (${(skipIntroSeconds > 0 ? skipIntroSeconds : (currentChallenge?.part === 2 ? 1.0 : 5.0)).toFixed(1)}s)`}
                >
                  <FastForward className="w-4 h-4" />
                  <span>{isSkipIntro ? `Bỏ intro: Bật (${skipIntroSeconds.toFixed(1)}s)` : 'Bỏ intro: Tắt'}</span>
                </button>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  data-testid="dictation-sound-toggle"
                  onClick={toggleSfx}
                  aria-pressed={isSoundEnabled}
                  title={isSoundEnabled ? 'Tắt âm hiệu đúng/sai' : 'Bật âm hiệu đúng/sai'}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    isSoundEnabled
                      ? 'bg-[#EEF2FF] text-[#1E3A8A] border-[#1E3A8A]/25'
                      : 'bg-slate-100 text-slate-500 border-slate-200'
                  }`}
                >
                  {isSoundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                  <span>Âm hiệu</span>
                </button>

                <div className="px-3 py-1.5 rounded-xl bg-[#EEF2FF] border border-[#1E3A8A]/20 text-[#1E3A8A] text-xs font-bold tabular-nums flex items-center gap-1.5">
                  <Headphones className="w-3.5 h-3.5 text-[#1E3A8A]" />
                  <span>Đã nghe: <strong>{listenCount}</strong> lần</span>
                </div>
              </div>
            </div>

            {/* Segment by Segment Replay */}
            {currentChallenge && (currentChallenge.segments || currentChallenge.lines) && (
              <div className="pt-2 border-t border-slate-100 space-y-1.5">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                  Nghe lại từng đoạn / phương án:
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {(currentChallenge.segments || currentChallenge.lines || []).map((seg, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleReplaySegment(idx)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                        activeSegmentIndex === idx
                          ? 'bg-[#1E3A8A] text-white shadow-xs font-bold'
                          : 'bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700'
                      }`}
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>Đoạn {idx + 1}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Typing Input Workspace */}
          <div className="bg-white border border-slate-200/90 rounded-xl p-5 sm:p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-[#1E3A8A]" />
                <span>{getPartInstruction()}</span>
              </label>

              <button
                type="button"
                onClick={handleInsertTemplate}
                className="text-xs font-bold text-[#1E3A8A] hover:text-blue-700 hover:underline cursor-pointer"
              >
                + Chèn mẫu (A, B, C, D)
              </button>
            </div>

            <textarea
              ref={inputRef}
              rows={4}
              value={userInput}
              onChange={(e) => setUserInput(e.target.value)}
              onFocus={(e) => {
                // Mobile keyboard ergonomics: scroll textarea & submit deck smoothly into view
                const target = e.target;
                setSafeTimeout(() => {
                  if (typeof target?.scrollIntoView === 'function') {
                    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  }
                }, 300);
              }}
              placeholder="Gõ toàn bộ câu hỏi và các phương án bạn nghe được vào đây (xuống dòng cho mỗi câu/lựa chọn)..."
              className="w-full p-4 rounded-lg bg-slate-50 border border-slate-200 text-sm font-medium text-slate-900 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all leading-relaxed"
            />

            {/* Hint Box (if enabled) */}
            {showFirstLetterHint && currentChallenge && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 font-mono whitespace-pre-wrap leading-relaxed">
                <span className="font-bold block mb-1">💡 Gợi ý chữ cái đầu:</span>
                {getInitialLetterHint(currentChallenge.full_sentence)}
              </div>
            )}

            {/* Action Buttons Deck */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowFirstLetterHint((prev) => !prev)}
                  className="flex-1 sm:flex-initial px-3.5 py-2.5 min-h-[44px] rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                  <span>{showFirstLetterHint ? 'Ẩn gợi ý' : 'Gợi ý chữ cái đầu'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleGiveUp}
                  className="flex-1 sm:flex-initial px-3.5 py-2.5 min-h-[44px] rounded-lg border border-slate-200 text-slate-500 hover:text-slate-800 hover:bg-slate-100 text-xs font-semibold flex items-center justify-center transition-colors cursor-pointer"
                >
                  Xem đáp án chuẩn
                </button>
              </div>

              <button
                type="button"
                onClick={handleCheck}
                disabled={isChecking || !userInput.trim()}
                className="w-full sm:w-auto px-6 py-3 min-h-[48px] rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white font-bold text-xs sm:text-sm shadow-md shadow-blue-500/20 flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
              >
                {isChecking ? (
                  <span>Đang chấm...</span>
                ) : (
                  <>
                    <Send className="w-4 h-4" />
                    <span>Nộp bài & So sánh (Enter)</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Results Comparison & Diff Highlight Deck */}
          {result && (
            <div className="bg-white border border-slate-200/90 rounded-xl p-5 sm:p-7 shadow-md space-y-6 animate-in fade-in duration-200">
              {/* Accuracy Banner */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-lg bg-slate-50 border border-slate-200">
                <div className="flex items-center gap-3">
                  <div className={`w-12 h-12 rounded-lg flex items-center justify-center font-black text-lg text-white shadow-xs ${
                    result.accuracy_pct >= 90 ? 'bg-emerald-600' : result.accuracy_pct >= 60 ? 'bg-amber-500' : 'bg-rose-600'
                  }`}>
                    {Math.round(result.accuracy_pct)}%
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      {result.accuracy_pct >= 90 ? 'Xuất sắc! Tai nghe cực nhạy' : result.accuracy_pct >= 60 ? 'Khá tốt! Đã nắm bắt được ý chính' : 'Cần cố gắng hơn'}
                    </h3>
                    <p className="text-xs text-slate-500">{result.feedback}</p>
                  </div>
                </div>

                {/* Diff Legend Pills */}
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200">
                    Đúng: {result.stats?.correct_words || 0}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200">
                    Sai: {result.stats?.wrong_words || 0}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 border border-amber-200">
                    Thiếu: {result.stats?.missing_words || 0}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-purple-50 text-purple-700 border border-purple-200">
                    Thừa: {result.stats?.extra_words || 0}
                  </span>
                </div>
              </div>

              {/* Detailed Diff Highlighting */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  Chi tiết so khớp từng từ (Diff Highlights):
                </h4>

                {result.line_diffs && result.line_diffs.length > 0 ? (
                  <div className="space-y-3">
                    {result.line_diffs.map((ld, lIdx) => (
                      <div key={lIdx} className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                        <div className="flex items-center justify-between text-xs font-bold text-slate-700 border-b border-slate-200/80 pb-1.5">
                          <span>{ld.label}</span>
                          <span className={ld.accuracy_pct >= 85 ? 'text-emerald-700' : 'text-slate-500'}>
                            {ld.accuracy_pct}%
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium leading-relaxed">
                          {ld.diff.map((token, tIdx) => {
                            if (token.status === 'correct') {
                              return (
                                <span key={tIdx} className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold border border-emerald-300">
                                  {token.word}
                                </span>
                              );
                            }
                            if (token.status === 'wrong') {
                              return (
                                <span key={tIdx} className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 line-through border border-rose-300" title={`Đáp án chuẩn: ${token.target}`}>
                                  {token.word} ({token.target})
                                </span>
                              );
                            }
                            if (token.status === 'missing') {
                              return (
                                <span key={tIdx} className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300">
                                  [Thiếu: {token.word}]
                                </span>
                              );
                            }
                            return (
                              <span key={tIdx} className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 border border-purple-300">
                                [Thừa: {token.word}]
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg flex flex-wrap items-center gap-1.5 text-xs">
                    {result.diff?.map((token, idx) => {
                      if (token.status === 'correct') {
                        return <span key={idx} className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold">{token.word}</span>;
                      }
                      if (token.status === 'wrong') {
                        return <span key={idx} className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 line-through">{token.word} ({token.target})</span>;
                      }
                      if (token.status === 'missing') {
                        return <span key={idx} className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">[Thiếu: {token.word}]</span>;
                      }
                      return <span key={idx} className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-800">[Thừa: {token.word}]</span>;
                    })}
                  </div>
                )}
              </div>

              {/* AI Mishearing Diagnosis (On-demand when wrong/partial) */}
              {result && !result.is_correct && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={handleDiagnoseDictation}
                      disabled={aiDiagLoading}
                      className="px-3.5 py-2 rounded-lg bg-[#0F766E] hover:bg-[#0D5F59] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Sparkles className={`w-3.5 h-3.5 ${aiDiagLoading ? 'animate-spin' : ''}`} />
                      <span>{aiDiagLoading ? 'AI đang phân tích ngữ âm...' : 'Vì sao tôi nghe nhầm?'}</span>
                    </button>
                    {aiDiagError && <span className="text-xs text-rose-600">{aiDiagError}</span>}
                  </div>

                  {aiDiagnosis && (
                    <div className={`p-4 rounded-xl border space-y-2.5 text-xs ${
                      aiDiagnosis.ai_used === false
                        ? 'bg-amber-50/70 dark:bg-amber-950/20 border-amber-200 dark:border-amber-800'
                        : 'bg-teal-50/70 dark:bg-teal-950/30 border-teal-200 dark:border-teal-800'
                    }`}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className={`font-bold flex items-center gap-1.5 ${
                          aiDiagnosis.ai_used === false ? 'text-amber-800 dark:text-amber-300' : 'text-[#0F766E] dark:text-teal-300'
                        }`}>
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Phân tích lỗi nghe nhầm (AI Ngữ âm)</span>
                        </div>
                        <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                          aiDiagnosis.ai_used !== false
                            ? 'bg-teal-100/70 border-teal-200 text-teal-800'
                            : 'bg-amber-100/80 border-amber-200 text-amber-800'
                        }`}>
                          {aiDiagnosis.ai_used !== false
                            ? `${aiDiagnosis.provider || 'AI'} • ${aiDiagnosis.model || 'AI'}`
                            : 'Chế độ dự phòng (AI Pool chưa khả dụng)'}
                        </span>
                      </div>
                      {aiDiagnosis.ai_used === false && aiDiagnosis.fallback_reason && (
                        <div className="text-[11px] text-amber-700 dark:text-amber-300">
                          Lý do: {aiDiagnosis.fallback_reason}
                        </div>
                      )}
                      <p className="text-slate-700 dark:text-slate-200 leading-relaxed">{aiDiagnosis.reason_summary}</p>
                      {Array.isArray(aiDiagnosis.phonetic_phenomena) && aiDiagnosis.phonetic_phenomena.length > 0 && (
                        <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                          {aiDiagnosis.phonetic_phenomena.map((item: string, idx: number) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                      )}
                      {Array.isArray(aiDiagnosis.word_comparisons) && aiDiagnosis.word_comparisons.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                          {aiDiagnosis.word_comparisons.map((cmp: any, idx: number) => (
                            <div key={idx} className="p-2 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-teal-200/70 dark:border-teal-800/60">
                              <div className="font-bold text-slate-800 dark:text-slate-100">
                                {cmp.expected} <span className="text-rose-600 font-normal">vs</span> {cmp.heard}
                              </div>
                              {cmp.ipa_note && <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">{cmp.ipa_note}</div>}
                            </div>
                          ))}
                        </div>
                      )}
                      {aiDiagnosis.quick_tip && (
                        <div className="text-[11px] font-semibold text-[#1E3A8A] dark:text-blue-300 pt-1 border-t border-teal-200/60 dark:border-teal-800/60">
                          Mẹo nghe nhanh: {aiDiagnosis.quick_tip}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Standard Transcript & Vietnamese Translation */}
              <div className="p-4 rounded-lg bg-blue-50/60 border border-blue-200/80 space-y-2">
                <span className="text-[11px] font-bold text-blue-700 uppercase tracking-wider block">
                  Transcript chuẩn thi thật ETS:
                </span>
                <p className="text-xs sm:text-sm font-semibold text-slate-900 whitespace-pre-wrap leading-relaxed">
                  {currentChallenge?.full_sentence}
                </p>
                {currentChallenge?.vietnamese_translation && (
                  <p className="text-xs text-slate-600 pt-1 border-t border-blue-200/50 italic whitespace-pre-wrap">
                    Dịch nghĩa: {currentChallenge.vietnamese_translation}
                  </p>
                )}
              </div>

              {/* Key Vocabulary with Save Button */}
              {currentChallenge?.key_vocab && currentChallenge.key_vocab.length > 0 && (
                <div className="space-y-2">
                  <span className="text-xs font-bold text-slate-800 uppercase tracking-wider block">
                    Từ vựng trọng tâm trong bài:
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {currentChallenge.key_vocab.map((v, idx) => {
                      const isSaved = savedVocabWords[v.word.toLowerCase()];
                      return (
                        <div key={idx} className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-xs font-bold text-slate-900">{v.word}</span>
                            {v.ipa && <span className="text-[11px] text-slate-400 font-mono ml-1.5">{v.ipa}</span>}
                            <p className="text-[11px] text-slate-600 truncate">{v.meaning}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleSaveWord(v)}
                            className={`p-1.5 rounded-lg border text-xs font-bold shrink-0 transition-colors cursor-pointer ${
                              isSaved
                                ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                                : 'bg-white hover:bg-slate-100 border-slate-300 text-slate-700'
                            }`}
                            title={isSaved ? 'Đã lưu' : 'Lưu từ vào giỏ từ'}
                          >
                            {isSaved ? <Check className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Navigation for Next Challenge */}
              <div className="pt-2 flex items-center justify-between border-t border-slate-100">
                <button
                  type="button"
                  disabled={activeChallengeIndex <= 0}
                  onClick={handlePrevChallenge}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-bold transition-colors cursor-pointer disabled:opacity-40"
                >
                  ← Câu trước
                </button>

                <button
                  type="button"
                  onClick={handleNextChallenge}
                  disabled={activeChallengeIndex >= allChallenges.length - 1}
                  className="px-3.5 sm:px-5 py-2 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <span>{activeChallengeIndex >= allChallenges.length - 1 ? 'Đã đến cuối bộ' : 'Câu tiếp theo'}</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ==========================================
  // RENDER VIEW: CATALOG MODE (Danh sách đề)
  // Accessible to Khách (view only) & Logged in users
  // ==========================================
  return (
    <div className="min-h-screen bg-slate-50/70 py-8 pb-32 md:pb-24 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-7xl mx-auto space-y-6">
        <PageHeader
          title="Nghe chép chính tả"
          subtitle="Luyện nghe sâu từng câu, chép chính tả chuẩn xác và làm quen giọng đọc ETS."
          backLabel="Quay lại Luyện tập"
          onBack={() => onNavigate('/practice')}
        />

        {/* Guest Banner if not logged in */}
        {!user && (
          <div className="p-4 bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200 rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-xs">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-amber-500/10 border border-amber-300 text-amber-700 flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5 text-amber-600" />
              </div>
              <div className="space-y-0.5">
                <div className="text-xs font-black text-amber-950 uppercase tracking-wide">
                  Chế độ Khách: Xem danh sách đề nghe chép
                </div>
                <p className="text-xs text-amber-900/80">
                  Bạn có thể tự do xem danh sách, lọc và tìm kiếm đề. Vui lòng đăng nhập để bấm <strong>Luyện tập</strong> và làm bài.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onOpenAuth?.('login')}
              className="px-4 py-2 bg-[#1E3A8A] hover:bg-[#172554] text-white font-bold text-xs rounded-lg shadow-xs transition-colors shrink-0 cursor-pointer"
            >
              Đăng nhập ngay
            </button>
          </div>
        )}



        {/* Filter Controls Suite */}
        <div className="bg-white border border-slate-200/90 rounded-xl p-3.5 sm:p-6 shadow-xs space-y-3 sm:space-y-4">
          {/* Top Search & Mobile Unified Filter Button */}
          <div className="flex items-center gap-2 sm:gap-3">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Tìm tên đề, part..."
                className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-blue-500 focus:bg-white"
              />
            </div>

            <button
              type="button"
              data-testid="dictation-filter-toggle"
              aria-expanded={showMobileFilters}
              onClick={() => setShowMobileFilters((prev) => !prev)}
              className={`sm:hidden px-3 py-2.5 min-h-[42px] rounded-lg border text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                showMobileFilters || partFilter !== 'all' || difficultyFilter !== 'all' || lengthFilter !== 'all' || durationFilter !== 'all' || statusFilter !== 'all'
                  ? 'bg-blue-50 border-blue-300 text-blue-700'
                  : 'bg-slate-50 border-slate-200 text-slate-700'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Bộ lọc</span>
              {showMobileFilters ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>

            <div className="hidden sm:flex items-center gap-2">
              <select
                value={sortOption}
                onChange={(e) => setSortOption(e.target.value)}
                className="px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
              >
                <option value="newest">Mới nhất</option>
                <option value="oldest">Cũ nhất</option>
                <option value="high_score">Điểm cao nhất</option>
                <option value="uncompleted">Chưa làm trước</option>
              </select>

              {(searchQuery || difficultyFilter !== 'all' || partFilter !== 'all' || statusFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setDifficultyFilter('all');
                    setPartFilter('all');
                    setLengthFilter('all');
                    setDurationFilter('all');
                    setStatusFilter('all');
                    setCategoryFilter('all');
                  }}
                  className="px-3 py-2 rounded-lg text-xs font-bold text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors whitespace-nowrap cursor-pointer"
                >
                  Đặt lại lọc
                </button>
              )}
            </div>
          </div>

          <div className={`${showMobileFilters ? 'block' : 'hidden'} sm:block space-y-3 sm:space-y-4 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100`}>
            {/* 2. Parts Quick Filter Chips - Listening Parts Only */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold text-slate-400 uppercase mr-1">Part:</span>
              {[
                { id: 'all', label: 'Tất cả Part 1-4' },
                { id: 1, label: 'Part 1 (Tranh)' },
                { id: 2, label: 'Part 2 (Hỏi & Đáp)' },
                { id: 3, label: 'Part 3 (Hội thoại)' },
                { id: 4, label: 'Part 4 (Bài nói ngắn)' },
              ].map((p) => (
                <button
                  key={String(p.id)}
                  type="button"
                  onClick={() => {
                    setPartFilter(p.id as any);
                    setCurrentPage(1);
                  }}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    partFilter === p.id
                      ? 'bg-[#1E3A8A] text-white shadow-xs'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                  }`}
                >
                  {p.label}
                </button>
              ))}
              {/* Quick Toggle Bỏ qua Intro (Desktop) */}
              <button
                type="button"
                onClick={handleToggleSkipIntro}
                className={`hidden sm:flex px-3 py-1.5 rounded-lg border text-xs font-semibold items-center gap-1.5 transition-all cursor-pointer ${
                  isSkipIntro
                    ? 'bg-[#1E3A8A] text-white border-[#1E3A8A] font-bold shadow-2xs'
                    : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                }`}
                title={isSkipIntro ? 'Đang bật tự động bỏ qua intro mở đầu cho phần nghe chép' : 'Đang tắt tự động bỏ qua intro'}
              >
                <FastForward className="w-3.5 h-3.5" />
                <span>{isSkipIntro ? 'Bỏ intro: Bật' : 'Bỏ intro: Tắt'}</span>
              </button>
            </div>

            {/* 3. Difficulty, Length, Duration, Status Dropdowns */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
              {/* Độ khó */}
              <div>
                <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                  Độ khó:
                </label>
                <select
                  value={difficultyFilter}
                  onChange={(e) => {
                    setDifficultyFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                >
                  <option value="all">Tất cả độ khó</option>
                  <option value="easy">Dễ (Easy)</option>
                  <option value="medium">Trung bình (Medium)</option>
                  <option value="hard">Khó (Hard)</option>
                </select>
              </div>

              {/* Số câu */}
              <div>
                <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                  Số câu / Độ dài:
                </label>
                <select
                  value={lengthFilter}
                  onChange={(e) => {
                    setLengthFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                >
                  <option value="all">Tất cả độ dài</option>
                  <option value="short">Ngắn (1-2 câu)</option>
                  <option value="medium">Vừa (3-5 câu)</option>
                  <option value="long">Dài (&gt; 5 câu)</option>
                </select>
              </div>

              {/* Thời lượng */}
              <div>
                <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                  Thời lượng:
                </label>
                <select
                  value={durationFilter}
                  onChange={(e) => {
                    setDurationFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                >
                  <option value="all">Tất cả thời lượng</option>
                  <option value="quick">&lt; 3 phút</option>
                  <option value="standard">3 - 8 phút</option>
                  <option value="extended">&gt; 8 phút</option>
                </select>
              </div>

              {/* Trạng thái làm */}
              <div>
                <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                  Trạng thái:
                </label>
                <select
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value as any);
                    setCurrentPage(1);
                  }}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                >
                  <option value="all">Tất cả</option>
                  <option value="uncompleted">Chưa làm</option>
                  <option value="completed">Đã làm</option>
                </select>
              </div>
            </div>

            {/* Mobile Sort & Reset */}
            <div className="flex sm:hidden items-center justify-between gap-2 pt-1">
              <select
                value={sortOption}
                onChange={(e) => setSortOption(e.target.value)}
                aria-label="Sắp xếp bài nghe chép"
                className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800"
              >
                <option value="newest">Mới nhất</option>
                <option value="oldest">Cũ nhất</option>
                <option value="high_score">Điểm cao nhất</option>
                <option value="uncompleted">Chưa làm trước</option>
              </select>
              {(searchQuery || difficultyFilter !== 'all' || partFilter !== 'all' || statusFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setDifficultyFilter('all');
                    setPartFilter('all');
                    setLengthFilter('all');
                    setDurationFilter('all');
                    setStatusFilter('all');
                    setCategoryFilter('all');
                  }}
                  className="px-3 py-2 rounded-lg text-xs font-bold text-[#1E3A8A] bg-blue-50 cursor-pointer"
                >
                  Đặt lại
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Catalog Grid Cards */}
        {isLoading ? (
          <div data-testid="dictation-catalog-skeleton" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="bg-white dark:bg-[#131C31] rounded-xl border border-[#E7E5E4] dark:border-slate-800 p-5 space-y-3 animate-pulse"
              >
                <div className="flex items-center justify-between">
                  <div className="h-5 w-16 rounded-md bg-stone-200 dark:bg-slate-800" />
                  <div className="h-5 w-20 rounded-md bg-stone-200 dark:bg-slate-800" />
                </div>
                <div className="h-5 w-3/4 rounded-lg bg-stone-200 dark:bg-slate-800" />
                <div className="h-3.5 w-1/2 rounded-lg bg-stone-100 dark:bg-slate-800/70" />
                <div className="h-9 w-full rounded-lg bg-stone-100 dark:bg-slate-800/70 pt-2" />
              </div>
            ))}
          </div>
        ) : loadError ? (
          <div role="alert" className="bg-white rounded-xl p-10 text-center space-y-4">
            <p>{loadError}</p>
            <button type="button" onClick={loadChallenges} className="px-4 py-2 bg-[#1E3A8A] text-white rounded-lg">Thử lại</button>
          </div>
        ) : filteredChallenges.length === 0 ? (
          <div className="bg-white rounded-xl p-16 text-center border border-slate-200/90 shadow-xs space-y-3">
            <AlertCircle className="w-10 h-10 text-slate-400 mx-auto" />
            <h3 className="text-sm font-bold text-slate-800">Không tìm thấy bài nghe chép phù hợp</h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Hãy thử chọn bộ lọc khác hoặc từ khóa tìm kiếm rộng hơn.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {pagedChallenges.map((item, idx) => {
              const completed = item.item_ids.filter(id => historyMap[id]).length;
              const hist = completed === item.item_count ? {
                bestAccuracy: item.item_ids.reduce((sum, id) => sum + historyMap[id].bestAccuracy, 0) / item.item_count,
              } : null;
              const lineCount = item.line_count;
              const durMinutes = Math.max(2, Math.round(lineCount * 1.5));

              return (
                <div
                  key={item.id}
                  onClick={() => handleStartChallenge(item.id)}
                  className="bg-white border border-slate-200/90 hover:border-blue-400 rounded-xl p-4 sm:p-5 shadow-xs hover:shadow-md transition-all flex flex-col justify-between group cursor-pointer"
                >
                  <div className="space-y-3">
                    {/* Header Badges */}
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <span className="px-2.5 py-0.5 rounded-lg bg-blue-50 text-blue-700 font-bold text-xs border border-blue-200">
                          Part {item.part}
                        </span>
                        <span className={`px-2 py-0.5 rounded-lg text-xs font-semibold ${
                          item.difficulty === 'Easy'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : item.difficulty === 'Hard'
                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                            : 'bg-amber-50 text-amber-700 border border-amber-200'
                        }`}>
                          {item.difficulty}
                        </span>
                      </div>

                      {hist ? (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-[11px] font-bold border border-emerald-200 flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>{Math.round(hist.bestAccuracy)}%</span>
                        </span>
                      ) : (
                        <span className="text-[11px] text-slate-400 font-medium">{completed}/{item.item_count} đã luyện</span>
                      )}
                    </div>

                    {/* Title */}
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 group-hover:text-[#1E3A8A] transition-colors line-clamp-2">
                        {item.title || `Bài luyện nghe Part ${item.part} #${idx + 1}`}
                      </h3>
                      
                    </div>

                    {/* Metadata summary */}
                    <div className="flex items-center gap-3 text-xs text-slate-500 pt-1">
                      <span className="flex items-center gap-1">
                        <FileText className="w-3.5 h-3.5 text-slate-400" />
                        {item.item_count} {item.part < 3 ? 'câu nghe' : 'đoạn nghe'}
                      </span>
                      <span>•</span>
                      <span className="flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                        ~{durMinutes} phút
                      </span>
                    </div>
                  </div>

                  {/* Card Action Button */}
                  <div className="pt-3 sm:pt-4 mt-2.5 sm:mt-3 border-t border-slate-100 flex items-center justify-end">

                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); handleStartChallenge(item.id); }}
                      className={`w-full sm:w-auto justify-center px-4 py-2.5 sm:py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                        !user
                          ? 'bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300'
                          : 'bg-[#1E3A8A] hover:bg-[#172554] text-white shadow-xs group-hover:translate-x-0.5'
                      }`}
                    >
                      {!user ? (
                        <>
                          <Lock className="w-3.5 h-3.5 text-amber-600" />
                          <span>Luyện tập 🔒</span>
                        </>
                      ) : (
                        <>
                          <span>Luyện tập</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Catalog Pagination */}
        {filteredChallenges.length > 0 && (
          <div className="pt-4">
            <Pagination
              currentPage={currentPage}
              totalPages={totalCatalogPages}
              totalItems={filteredChallenges.length}
              pageSize={pageSize}
              onPageChange={(p) => setCurrentPage(p)}
              onPageSizeChange={(s) => { setPageSize(s); setCurrentPage(1); }}
              pageSizeOptions={[6, 12, 24, 48, "all"]}
              showPageSizeSelector={true}
              itemLabel="bộ nghe"
            />
          </div>
        )}

      </div>
    </div>
  );
};
