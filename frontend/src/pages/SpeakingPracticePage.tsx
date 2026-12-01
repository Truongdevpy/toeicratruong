import { useSettings } from '../context/SettingsContext';
import { CustomAudioPlayer } from '../components/common/CustomAudioPlayer';
import { useReportPageLoading } from '../context/PageLoadingContext';
import { PlaybackSpeedControl } from '../components/PlaybackSpeedControl';
import { normalizePlaybackSpeed, MIN_PLAYBACK_SPEED } from '../utils/playbackSpeed';
import { getSwrCache, setSwrCache } from '../utils/swrCache';
import samplePhotos from '../data/samplePhotoPaths.json';
import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useSafeTimers } from '../hooks/useSafeTimers';
import { useIsTouchDevice } from '../hooks/useIsTouchDevice';
import {
  Mic,
  MicOff,
  Volume2,
  Clock,

  RotateCcw,
  CheckCircle2,
  ChevronRight,
  ChevronLeft,
  Search,
  Sparkles,
  Award,
  ArrowRight,
  ArrowLeft,
  Bot,
  Loader2,
  Bookmark,
  Film,
  BookOpen,
  Headphones,
  X,
  Keyboard
} from 'lucide-react';
import { api } from '../services/api';
import { backendAssetUrl } from '../services/backendUrl';
import { createClientAttemptId } from '../utils/clientAttemptId';
import { useAuth } from '../context/AuthContext';
import { matchesStudyId, publicStudyId } from '../utils/publicStudyId';
import { AuthRequiredGate } from '../components/AuthRequiredGate';
import { Pagination } from '../components/common/Pagination';
import { PageHeader } from '../components/common/PageHeader';
import { SegmentedTabs } from '../components/ui/SegmentedTabs';
import { loadShadowingScores, shadowingScoreKey } from '../services/shadowingProgress';
import { SPEECH_AUDIO_CONSTRAINTS, getSpeechRecognition, collectSpeechResult } from '../services/speechService';
import { buildSpeakingDeeplink } from '../utils/speakingDeeplink';
import { saveSpeakingAudioBlob } from '../services/speakingAudioCache';
import { createMediaRecorder, createAudioBlob } from '../utils/audioRecorderHelper';
import { notifyStudyAudioPlay } from '../utils/studyAudioSignal';

interface SpeakingPracticePageProps {
  onNavigate: (path: string) => void;
  onFocusModeChange?: (active: boolean) => void;
  onOpenAuth?: (tab?: 'login' | 'register') => void;
  onOpenRBAC?: () => void;
}

interface ShadowingSentence {
  s: number;
  e: number;
  t: string;
  vi: string;
  w?: number[];
}

interface ShadowingLessonSummary {
  id: string;
  title: string;
  title_vi?: string;
  category: string;
  channel_name: string;
  level: string;
  accent: string;
  youtube_id?: string;
  thumbnail_url?: string;
  duration_seconds: number;
  duration_formatted: string;
  sentence_count: number;
}

interface ShadowingLessonDetail extends ShadowingLessonSummary {
  sentences: ShadowingSentence[];
}

interface WordEvaluation {
  word: string;
  status: 'correct' | 'missing' | 'incorrect' | 'extra';
  spoken?: string;
}

interface EvaluationResult {
  accuracy: number;
  status: 'excellent' | 'good' | 'needs_work' | 'retry';
  feedback_vi: string;
  words: WordEvaluation[];
}

interface SWQuestion {
  question_number: number;
  question_type: string;
  prompt: string;
  context: string;
  image_url?: string;
}

interface SWTest {
  id: string;
  name: string;
  total_questions: number;
  duration_minutes: number;
}

const CATEGORY_TABS = [
  { id: 'all', label: 'Tất cả' },
  { id: 'pronunciation', label: 'Pronunciation' },
  { id: 'toeic', label: 'TOEIC' },
  { id: 'conversation', label: 'Conversation' },
  { id: 'movie', label: 'Movie' },
  { id: 'vlog', label: 'Vlog' },
  { id: 'business', label: 'Business English' },
];

const ACCENT_TABS = [
  { id: 'all', label: 'Tất cả giọng' },
  { id: 'UK', label: 'Anh – Anh (UK)' },
  { id: 'US', label: 'Anh – Mỹ (US)' },
];
export const SpeakingPracticePageInner: React.FC<SpeakingPracticePageProps> = ({
  onNavigate,
  onFocusModeChange,
}) => {
  const { setSafeTimeout, clearSafeTimeout } = useSafeTimers();
  const isTouchDevice = useIsTouchDevice();
  const [isPlayingModel, setIsPlayingModel] = useState(false);
  const { user } = useAuth();
  const readSpeakingParams = () => new URLSearchParams(window.location.search);
  const initialParams = readSpeakingParams();
  const [activeMode, setActiveMode] = useState<'shadowing' | 'ets_tests'>(() => initialParams.get('tab') === 'ets' || initialParams.get('tab') === 'ets_tests' ? 'ets_tests' : 'shadowing');

  // Shadowing Catalog state
  const [shadowingLessons, setShadowingLessons] = useState<ShadowingLessonSummary[]>([]);
  const [shadowingLoading, setShadowingLoading] = useState(true);
  const [shadowingLoadError, setShadowingLoadError] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>(() => CATEGORY_TABS.some((tab) => tab.id === initialParams.get('category')) ? initialParams.get('category')! : 'pronunciation');
  const [selectedAccent, setSelectedAccent] = useState<string>(() => ACCENT_TABS.some((tab) => tab.id === initialParams.get('accent')) ? initialParams.get('accent')! : 'all');
  const [searchQuery, setSearchQuery] = useState(() => initialParams.get('search') || '');
  const [categoryCounts, setCategoryCounts] = useState<Record<string, number>>({});
  const [accentCounts, setAccentCounts] = useState<Record<string, number>>({});
  const [page, setPage] = useState(() => Math.max(1, Number(initialParams.get('page')) || 1));
  const [pageSize, setPageSize] = useState<number | 'all'>(() => initialParams.get('limit') === 'all' ? 'all' : Math.max(1, Number(initialParams.get('limit')) || 24));
  const [totalLessons, setTotalLessons] = useState(0);
  useReportPageLoading('speaking', shadowingLoading && activeMode === 'shadowing');

  // Shadowing Studio state
  const [activeShadowingLesson, setActiveShadowingLesson] = useState<ShadowingLessonDetail | null>(null);
  const [_loadingLessonDetail, setLoadingLessonDetail] = useState(false);
  const [currentSentenceIndex, setCurrentSentenceIndex] = useState(0);
  const { settings: audioSettings, setPlaybackSpeed } = useSettings();
  const playbackSpeed = normalizePlaybackSpeed(audioSettings.playbackSpeed, MIN_PLAYBACK_SPEED);
  const [autoNextOnSuccess, setAutoNextOnSuccess] = useState(true);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingError, setRecordingError] = useState('');
  const [liveTranscript, setLiveTranscript] = useState('');
  const [manualInput, setManualInput] = useState('');
  const [showManualInput, setShowManualInput] = useState(false);
  const [evaluationResult, setEvaluationResult] = useState<EvaluationResult | null>(null);
  const [evaluating, setEvaluating] = useState(false);
  const scoreKey = user && activeShadowingLesson ? shadowingScoreKey(user.id, activeShadowingLesson.id) : null;
  const [sentenceScores, setSentenceScores] = useState<Record<number, number>>({});
  useEffect(() => {
    setSentenceScores(scoreKey ? loadShadowingScores(scoreKey) : {});
  }, [scoreKey]);

  const updateSentenceScore = (idx: number, score: number) => {
    setSentenceScores((prev) => {
      const updated = { ...prev, [idx]: score };
      try {
        if (scoreKey) localStorage.setItem(scoreKey, JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };
  const [recordedAudioUrl, setRecordedAudioUrl] = useState<string | null>(null);
  const recordedAudioUrlRef = useRef<string | null>(null);
  const latestAudioBlobRef = useRef<Blob | null>(null);
  const [aiAudioEval, setAiAudioEval] = useState<{
    ai_used: boolean;
    analysis_mode: 'audio_multimodal' | 'transcript_ipa' | 'fallback';
    provider: string;
    model: string;
    score: number;
    ending_sounds_note: string;
    stress_intonation_note: string;
    words_to_fix: Array<{ word: string; issue_vi: string; ipa: string }>;
    coach_tip_vi: string;
  } | null>(null);
  const [aiAudioEvalLoading, setAiAudioEvalLoading] = useState(false);
  const [aiAudioEvalError, setAiAudioEvalError] = useState<string | null>(null);
  const updateRecordedAudioUrl = useCallback((nextUrl: string | null) => {
    if (recordedAudioUrlRef.current && recordedAudioUrlRef.current !== nextUrl) {
      try { URL.revokeObjectURL(recordedAudioUrlRef.current); } catch {}
    }
    recordedAudioUrlRef.current = nextUrl;
    setRecordedAudioUrl(nextUrl);
  }, []);
  useEffect(() => {
    return () => {
      if (recordedAudioUrlRef.current) {
        try { URL.revokeObjectURL(recordedAudioUrlRef.current); } catch {}
        recordedAudioUrlRef.current = null;
      }
    };
  }, []);
  const liveTranscriptRef = useRef<string>('');
  const evaluateCurrentSentenceRef = useRef<() => void>(() => {});
  const nextSentenceRef = useRef<() => void>(() => {});
  const autoNextTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [videoKey, setVideoKey] = useState(0);
  const [showShortcutsHint, setShowShortcutsHint] = useState(false);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const segmentTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const targetEndSecRef = useRef<number>(0);
  const prevSentenceIndexRef = useRef<number>(-1);
  const prevLessonIdRef = useRef<string | null>(null);

  const sendPlayerCommand = useCallback((func: string, args: any[] = []) => {
    try {
      if (iframeRef.current?.contentWindow) {
        iframeRef.current.contentWindow.postMessage(
          JSON.stringify({ event: 'command', func, args }),
          '*'
        );
      }
    } catch (err) {
      if (import.meta.env.DEV) console.warn('Failed to send YouTube command:', err);
    }
  }, []);

  const playSentenceSegment = useCallback(
    (startSec: number, endSec: number) => {
      if (segmentTimerRef.current) {
        clearSafeTimeout(segmentTimerRef.current);
        segmentTimerRef.current = null;
      }
      targetEndSecRef.current = endSec;

      sendPlayerCommand('seekTo', [startSec, true]);
      sendPlayerCommand('setPlaybackRate', [playbackSpeed]);
      notifyStudyAudioPlay('speaking-shadowing');
      sendPlayerCommand('playVideo', []);

      const durationSec = Math.max(0.4, endSec - startSec);
      const timeoutMs = (durationSec / playbackSpeed) * 1000;

      segmentTimerRef.current = setSafeTimeout(() => {
        sendPlayerCommand('pauseVideo', []);
        targetEndSecRef.current = 0;
        segmentTimerRef.current = null;
      }, timeoutMs);
    },
    [sendPlayerCommand, playbackSpeed]
  );

  const savedVocabStorageKey = user?.id ? `toeic_saved_vocab_u${user.id}` : 'toeic_saved_vocab_guest';
  const [savedWords, setSavedWords] = useState<Set<string>>(() => {
    try {
      const stored = localStorage.getItem(savedVocabStorageKey);
      if (stored) {
        const arr = JSON.parse(stored);
        return new Set(arr.map((item: any) => (item.word || '').toLowerCase()));
      }
    } catch {}
    return new Set();
  });

  useEffect(() => {
    try {
      const stored = localStorage.getItem(savedVocabStorageKey);
      if (stored) {
        const arr = JSON.parse(stored);
        setSavedWords(new Set(arr.map((item: any) => (item.word || '').toLowerCase())));
      } else {
        setSavedWords(new Set());
      }
    } catch {
      setSavedWords(new Set());
    }
  }, [savedVocabStorageKey]);

  const recognitionRef = useRef<any>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  // ETS Tests state
  const [tests, setTests] = useState<SWTest[]>([]);
  const [etsTestCount, setEtsTestCount] = useState(45);
  const [loadingTests, setLoadingTests] = useState(false);
  const [etsLoadError, setEtsLoadError] = useState('');
  const [etsSearchQuery, setEtsSearchQuery] = useState(() => initialParams.get('testSearch') || '');
  const [activeTest, setActiveTest] = useState<SWTest | null>(null);
  const activeTestIdRef = useRef<string | null>(null);
  activeTestIdRef.current = activeTest?.id ?? null;
  const activeShadowingLessonIdRef = useRef<string | null>(null);
  activeShadowingLessonIdRef.current = activeShadowingLesson?.id ?? null;
  const [questions, setQuestions] = useState<SWQuestion[]>([]);
  const [currentQIndex, setCurrentQIndex] = useState(0);
  const currentQIndexRef = useRef<number>(0);
  currentQIndexRef.current = currentQIndex;
  const [_recordingsMap, setRecordingsMap] = useState<Record<number, string>>({});
  const [transcriptMap, setTranscriptMap] = useState<Record<number, string>>({});
  const [questionAIFeedback, setQuestionAIFeedback] = useState<Record<number, any>>({});
  const [gradingQuestionLoading, setGradingQuestionLoading] = useState(false);
  const [gradingQuestionError, setGradingQuestionError] = useState<number | null>(null);
  const [fullSessionAIFeedback, setFullSessionAIFeedback] = useState<any | null>(null);
  const [gradingSessionLoading, setGradingSessionLoading] = useState(false);
  const gradingSession = useRef<string | null>(null);
  const [gradingSessionError, setGradingSessionError] = useState(false);
  const [etsTimeLeft, setEtsTimeLeft] = useState(20 * 60);
  const openingDeepLinkRef = useRef<string | null>(null);

  const updateSpeakingUrl = useCallback((updates: Record<string, string | null>, usePush = false) => {
    const method = usePush ? 'pushState' : 'replaceState';
    window.history[method](window.history.state, '', buildSpeakingDeeplink(window.location.href, updates));
  }, []);

  useEffect(() => {
    updateSpeakingUrl({
      tab: activeMode === 'ets_tests' ? 'ets' : 'shadowing',
      category: activeMode === 'shadowing' ? selectedCategory : null,
      accent: activeMode === 'shadowing' ? selectedAccent : null,
      search: activeMode === 'shadowing' && searchQuery ? searchQuery : null,
      page: activeMode === 'shadowing' && page > 1 ? String(page) : null,
      limit: activeMode === 'shadowing' && pageSize !== 24 ? String(pageSize) : null,
      testSearch: activeMode === 'ets_tests' && etsSearchQuery ? etsSearchQuery : null,
    });
  }, [activeMode, selectedCategory, selectedAccent, searchQuery, page, pageSize, etsSearchQuery, updateSpeakingUrl]);

  useEffect(() => {
    const isFocus = Boolean(activeShadowingLesson || activeTest);
    onFocusModeChange?.(isFocus);
    return () => {
      onFocusModeChange?.(false);
    };
  }, [activeShadowingLesson, activeTest, onFocusModeChange]);

  const loadShadowingLessons = useCallback(async () => {
    const cacheKey = `speaking:shadowing:${selectedCategory}:${selectedAccent}:${searchQuery}:${page}:${pageSize}`;
    const cached = getSwrCache<any>(cacheKey);
    if (cached && cached.lessons) {
      setShadowingLessons(cached.lessons);
      setTotalLessons(cached.total || cached.lessons.length);
      if (cached.category_counts) setCategoryCounts(cached.category_counts);
      if (cached.accent_counts) setAccentCounts(cached.accent_counts);
      setShadowingLoadError('');
      setShadowingLoading(false);
    } else {
      setShadowingLoading(true);
      setShadowingLoadError('');
    }
    try {
      const res = await api.getShadowingLessons({
        category: selectedCategory === 'all' ? undefined : selectedCategory,
        accent: selectedAccent === 'all' ? undefined : selectedAccent,
        search: searchQuery || undefined,
        page,
        limit: pageSize === 'all' ? 1000 : pageSize,
      });
      if (res && res.lessons) {
        setSwrCache(cacheKey, res);
        setShadowingLessons(res.lessons);
        setTotalLessons(res.total || res.lessons.length);
        if (res.category_counts) setCategoryCounts(res.category_counts);
        if (res.accent_counts) setAccentCounts(res.accent_counts);
      }
    } catch (err) {
      if (import.meta.env.DEV) console.error('Error loading shadowing lessons:', err);
      if (!cached) {
        setShadowingLoadError('Không tải được danh sách bài Shadowing. Vui lòng thử lại.');
      }
    } finally {
      setShadowingLoading(false);
    }
  }, [selectedCategory, selectedAccent, searchQuery, page, pageSize]);

  useEffect(() => {
    if (activeMode === 'shadowing') {
      loadShadowingLessons();
    }
  }, [activeMode, loadShadowingLessons]);
  const handleOpenShadowingLesson = async (lesson: ShadowingLessonSummary, sentenceIndex = 0) => {
    try {
      setLoadingLessonDetail(true);
      const detail = await api.getShadowingLessonDetail(lesson.id);
      if (detail && detail.sentences && detail.sentences.length > 0) {
        setActiveShadowingLesson(detail);
        const safeSentenceIndex = Math.min(Math.max(0, sentenceIndex), detail.sentences.length - 1);
        setCurrentSentenceIndex(safeSentenceIndex);
        setEvaluationResult(null);
        setSentenceScores({});
        setLiveTranscript('');
        setManualInput('');
        setShowManualInput(false);
        setRecordedAudioUrl(null);
        setVideoKey((prev) => prev + 1);
        updateSpeakingUrl({ tab: 'shadowing', category: selectedCategory, accent: selectedAccent, lesson: publicStudyId(lesson.id), sentence: String(safeSentenceIndex + 1), test: null, q: null }, true);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch (err) {
      if (import.meta.env.DEV) console.error('Error loading lesson detail:', err);
    } finally {
      setLoadingLessonDetail(false);
    }
  };

  const handleOpenShadowingLessonById = async (lessonId: string, sentenceIndex = 0) => {
    try {
      setLoadingLessonDetail(true);
      const detail = await api.getShadowingLessonDetail(lessonId);
      if (!detail?.sentences?.length) return;
      const safeSentenceIndex = Math.min(Math.max(0, sentenceIndex), detail.sentences.length - 1);
      setActiveShadowingLesson(detail);
      setCurrentSentenceIndex(safeSentenceIndex);
      setEvaluationResult(null);
      setSentenceScores({});
      setLiveTranscript('');
      setManualInput('');
      setShowManualInput(false);
      liveTranscriptRef.current = '';
      updateRecordedAudioUrl(null);
      setVideoKey((prev) => prev + 1);
      updateSpeakingUrl({ tab: 'shadowing', lesson: publicStudyId(lessonId), sentence: String(safeSentenceIndex + 1), test: null, q: null }, false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      if (import.meta.env.DEV) console.error('Error loading linked shadowing lesson:', err);
    } finally {
      setLoadingLessonDetail(false);
    }
  };

  const handleExitShadowing = () => {
    if (segmentTimerRef.current) {
      clearSafeTimeout(segmentTimerRef.current);
      segmentTimerRef.current = null;
    }
    if (autoNextTimerRef.current) {
      clearSafeTimeout(autoNextTimerRef.current);
      autoNextTimerRef.current = null;
    }
    targetEndSecRef.current = 0;
    sendPlayerCommand('pauseVideo', []);
    stopRecordingInternal(true);
    setIsPlayingModel(false);
    try { window.speechSynthesis?.cancel(); } catch {}
    activeShadowingLessonIdRef.current = null;
    setActiveShadowingLesson(null);
    setEvaluationResult(null);
    liveTranscriptRef.current = '';
    setLiveTranscript('');
    updateRecordedAudioUrl(null);
    updateSpeakingUrl({ lesson: null, sentence: null });
  };

  const handleExitETSTest = () => {
    stopRecordingInternal(true);
    activeTestIdRef.current = null;
    liveTranscriptRef.current = '';
    setLiveTranscript('');
    setActiveTest(null);
    setQuestions([]);
    setCurrentQIndex(0);
    updateSpeakingUrl({ test: null, q: null });
  };

  const currentSentence = activeShadowingLesson?.sentences[currentSentenceIndex];
  useEffect(() => {
    if (!activeShadowingLesson) return;
    updateSpeakingUrl({
      tab: 'shadowing', lesson: activeShadowingLesson.id,
      sentence: String(currentSentenceIndex + 1), test: null, q: null,
    });
  }, [activeShadowingLesson?.id, currentSentenceIndex, updateSpeakingUrl]);

  const initialLessonStartSec = useMemo(() => {
    if (!activeShadowingLesson?.sentences?.length) return 0;
    const target = activeShadowingLesson.sentences[currentSentenceIndex] || activeShadowingLesson.sentences[0];
    return target ? Math.max(0, Math.floor(target.s)) : 0;
  }, [activeShadowingLesson?.id]);

  const handleReplayVideoSegment = useCallback(() => {
    if (!currentSentence) return;
    const s = Math.max(0, currentSentence.s);
    const e = currentSentence.e;
    playSentenceSegment(s, e);
  }, [currentSentence, playSentenceSegment]);

  const handleIframeLoad = useCallback(() => {
    try {
      iframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({ event: 'listening' }),
        '*'
      );
    } catch {}
    if (currentSentence) {
      const s = Math.max(0, currentSentence.s);
      const e = currentSentence.e;
      playSentenceSegment(s, e);
    }
  }, [currentSentence, playSentenceSegment]);

  useEffect(() => {
    const handleWindowMessage = (event: MessageEvent) => {
      if (typeof event.origin === 'string' && !event.origin.includes('youtube.com')) {
        return;
      }
      try {
        const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (!data) return;

        if (data.event === 'infoDelivery' && data.info) {
          const currentTime = data.info.currentTime;
          if (typeof currentTime === 'number' && targetEndSecRef.current > 0) {
            if (currentTime >= targetEndSecRef.current) {
              sendPlayerCommand('pauseVideo', []);
              targetEndSecRef.current = 0;
              if (segmentTimerRef.current) {
                clearSafeTimeout(segmentTimerRef.current);
                segmentTimerRef.current = null;
              }
            }
          }
        }
      } catch {}
    };

    window.addEventListener('message', handleWindowMessage);
    return () => {
      window.removeEventListener('message', handleWindowMessage);
    };
  }, [sendPlayerCommand]);

  useEffect(() => {
    if (!activeShadowingLesson) {
      prevLessonIdRef.current = null;
      prevSentenceIndexRef.current = -1;
      if (segmentTimerRef.current) {
        clearSafeTimeout(segmentTimerRef.current);
        segmentTimerRef.current = null;
      }
      targetEndSecRef.current = 0;
      return;
    }

    if (prevLessonIdRef.current !== activeShadowingLesson.id) {
      prevLessonIdRef.current = activeShadowingLesson.id;
      prevSentenceIndexRef.current = currentSentenceIndex;
      return;
    }

    if (prevSentenceIndexRef.current !== currentSentenceIndex) {
      prevSentenceIndexRef.current = currentSentenceIndex;
      const cur = activeShadowingLesson.sentences[currentSentenceIndex];
      if (cur) {
        const s = Math.max(0, cur.s);
        const e = cur.e;
        playSentenceSegment(s, e);
      }
    }
  }, [activeShadowingLesson, currentSentenceIndex, playSentenceSegment]);

  useEffect(() => {
    sendPlayerCommand('setPlaybackRate', [playbackSpeed]);
  }, [playbackSpeed, sendPlayerCommand]);

  const startRecording = async () => {
    if (segmentTimerRef.current) {
      clearSafeTimeout(segmentTimerRef.current);
      segmentTimerRef.current = null;
    }
    targetEndSecRef.current = 0;
    sendPlayerCommand('pauseVideo', []);
    if (autoNextTimerRef.current) {
      clearSafeTimeout(autoNextTimerRef.current);
      autoNextTimerRef.current = null;
    }
    setRecordingError('');
    liveTranscriptRef.current = '';
    setLiveTranscript('');
    setEvaluationResult(null);
    setAiAudioEval(null);
    setAiAudioEvalError(null);
    latestAudioBlobRef.current = null;
    updateRecordedAudioUrl(null);
    audioChunksRef.current = [];

    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: SPEECH_AUDIO_CONSTRAINTS });
      const mediaRecorder = createMediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = () => {
        const audioBlob = createAudioBlob(audioChunksRef.current);
        latestAudioBlobRef.current = audioBlob;
        const url = URL.createObjectURL(audioBlob);
        updateRecordedAudioUrl(url);
        const cacheKey = activeShadowingLesson 
          ? `speaking_shadow_${activeShadowingLesson.id}_s${currentSentenceIndex}`
          : `speaking_ets_q${currentQIndex + 1}`;
        saveSpeakingAudioBlob(cacheKey, audioBlob).catch(() => {});
        stream?.getTracks().forEach((track) => track.stop());
      };

      mediaRecorder.start();
    } catch (err) {
      if (import.meta.env.DEV) console.warn('Microphone error:', err);
      stream?.getTracks().forEach((track) => track.stop());
      setIsRecording(false);
      setRecordingError('Không thể mở microphone. Hãy cho phép truy cập micro trong trình duyệt hoặc nhập câu trả lời bằng tay.');
      return;
    }

    const SpeechRecognition = getSpeechRecognition();

    if (SpeechRecognition) {
      try {
        const recognition = new SpeechRecognition();
        recognitionRef.current = recognition;
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = activeShadowingLesson?.accent === 'UK' ? 'en-GB' : 'en-US';

        let finalTranscript = '';

        recognition.onresult = (event: any) => {
          const { finalTranscript: resultFinal, interimTranscript } = collectSpeechResult(event);
          if (resultFinal) finalTranscript += `${resultFinal} `;
          const full = (finalTranscript + interimTranscript).trim();
          liveTranscriptRef.current = full;
          setLiveTranscript(full);
          if (activeTestIdRef.current && full) {
            const qIdx = currentQIndexRef.current;
            setTranscriptMap((prev) => ({ ...prev, [qIdx]: full }));
          }
        };

        recognition.onerror = (e: any) => {
          if (import.meta.env.DEV) console.warn('Speech recognition error:', e.error);
        };

        recognition.onend = () => {
          setIsRecording(false);
          if (activeTestIdRef.current && liveTranscriptRef.current) {
            const qIdx = currentQIndexRef.current;
            setTranscriptMap((prev) => ({ ...prev, [qIdx]: liveTranscriptRef.current }));
          }
        };

        recognition.start();
        setIsRecording(true);
      } catch (err) {
        if (import.meta.env.DEV) console.warn('Recognition start error:', err);
        setIsRecording(true);
      }
    } else {
      setIsRecording(true);
    }
  };

  const stopRecording = () => stopRecordingInternal(false);

  const stopRecordingInternal = (skipEvaluate = false) => {
    if (!isRecording) return;
    setIsRecording(false);

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {}
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {}
    }

    if (!skipEvaluate && activeShadowingLessonIdRef.current) {
      setSafeTimeout(() => {
        if (activeShadowingLessonIdRef.current) {
          evaluateCurrentSentenceRef.current();
        }
      }, 450);
    }
  };

  const handleEvaluateCurrentSentence = async (overrideText?: string) => {
    if (!currentSentence) return;
    const spokenText = (overrideText !== undefined ? overrideText : (liveTranscriptRef.current || liveTranscript || manualInput)).trim();

    if (!spokenText) {
      setEvaluationResult({
        accuracy: 0,
        status: 'retry',
        feedback_vi: 'Chưa phát hiện được giọng nói. Bạn hãy bấm mic và phát âm to, rõ ràng theo câu mẫu nhé!',
        words: currentSentence.t
          .replace(/[^\w\s']/g, ' ')
          .split(/\s+/)
          .filter(Boolean)
          .map((w) => ({ word: w, status: 'missing' })),
      });
      return;
    }

    setEvaluating(true);
    try {
      const res = await api.evaluateShadowing({
        target_text: currentSentence.t,
        user_speech: spokenText,
        lesson_id: activeShadowingLesson?.id,
        sentence_index: currentSentenceIndex,
      });

      if (res) {
        setEvaluationResult(res);
        updateSentenceScore(currentSentenceIndex, res.accuracy);

        if (autoNextOnSuccess && res.accuracy >= 80 && activeShadowingLesson) {
          if (currentSentenceIndex < activeShadowingLesson.sentences.length - 1) {
            if (autoNextTimerRef.current) {
              clearSafeTimeout(autoNextTimerRef.current);
            }
            autoNextTimerRef.current = setSafeTimeout(() => {
              autoNextTimerRef.current = null;
              nextSentenceRef.current();
            }, 1800);
          }
        }
      }
    } catch (err) {
      if (import.meta.env.DEV) console.error('Error evaluating shadowing:', err);
    } finally {
      setEvaluating(false);
    }
  };

  const handleEvaluateShadowingAIAudio = async () => {
    if (!currentSentence?.t || aiAudioEvalLoading) return;
    setAiAudioEvalLoading(true);
    setAiAudioEvalError(null);
    try {
      const spokenText = (liveTranscriptRef.current || liveTranscript || manualInput).trim();
      const res = await api.evaluateShadowingAIAudio({
        targetText: currentSentence.t,
        userSpeech: spokenText,
        audioBlob: latestAudioBlobRef.current,
      });
      setAiAudioEval(res);
    } catch (err: any) {
      setAiAudioEvalError(err?.message || 'Không thể phân tích âm thanh AI lúc này.');
    } finally {
      setAiAudioEvalLoading(false);
    }
  };
  const handlePlayModelPronunciation = () => {
    if (!currentSentence?.t) return;
    if (segmentTimerRef.current) {
      clearSafeTimeout(segmentTimerRef.current);
      segmentTimerRef.current = null;
    }
    targetEndSecRef.current = 0;
    sendPlayerCommand('pauseVideo', []);
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(currentSentence.t);
      utterance.lang = activeShadowingLesson?.accent === 'UK' ? 'en-GB' : 'en-US';
      utterance.rate = playbackSpeed;
      setIsPlayingModel(true);
      utterance.onend = () => setIsPlayingModel(false);
      utterance.onerror = () => setIsPlayingModel(false);
      notifyStudyAudioPlay('speaking-tts');
      window.speechSynthesis.speak(utterance);
    } catch (e) {
      setIsPlayingModel(false);
      if (import.meta.env.DEV) console.warn('TTS error:', e);
    }
  };

  const handleNextSentence = () => {
    if (autoNextTimerRef.current) {
      clearSafeTimeout(autoNextTimerRef.current);
      autoNextTimerRef.current = null;
    }
    if (!activeShadowingLesson) return;
    if (currentSentenceIndex < activeShadowingLesson.sentences.length - 1) {
      setCurrentSentenceIndex((prev) => prev + 1);
      setEvaluationResult(null);
      liveTranscriptRef.current = '';
      setLiveTranscript('');
      setManualInput('');
      setShowManualInput(false);
      setAiAudioEval(null);
      setAiAudioEvalError(null);
      latestAudioBlobRef.current = null;
      updateRecordedAudioUrl(null);
    }
  };

  const handlePrevSentence = () => {
    if (autoNextTimerRef.current) {
      clearSafeTimeout(autoNextTimerRef.current);
      autoNextTimerRef.current = null;
    }
    if (currentSentenceIndex > 0) {
      setCurrentSentenceIndex((prev) => prev - 1);
      setEvaluationResult(null);
      liveTranscriptRef.current = '';
      setLiveTranscript('');
      setManualInput('');
      setShowManualInput(false);
      setAiAudioEval(null);
      setAiAudioEvalError(null);
      latestAudioBlobRef.current = null;
      updateRecordedAudioUrl(null);
    }
  };

  const handleJumpToSentence = (idx: number) => {
    if (autoNextTimerRef.current) {
      clearSafeTimeout(autoNextTimerRef.current);
      autoNextTimerRef.current = null;
    }
    setCurrentSentenceIndex(idx);
    setEvaluationResult(null);
    liveTranscriptRef.current = '';
    setLiveTranscript('');
    setManualInput('');
    setShowManualInput(false);
    setAiAudioEval(null);
    setAiAudioEvalError(null);
    latestAudioBlobRef.current = null;
    updateRecordedAudioUrl(null);
  };

  useEffect(() => {
    evaluateCurrentSentenceRef.current = () => { void handleEvaluateCurrentSentence(); };
    nextSentenceRef.current = handleNextSentence;
  });

  const handleToggleSaveVocab = (word: string) => {
    const clean = word.toLowerCase().replace(/[^a-z0-9]/g, '').trim();
    if (!clean) return;

    try {
      const stored = localStorage.getItem(savedVocabStorageKey);
      let arr: any[] = stored ? JSON.parse(stored) : [];
      const exists = arr.some((item) => (item.word || '').toLowerCase() === clean);

      if (exists) {
        arr = arr.filter((item) => (item.word || '').toLowerCase() !== clean);
        setSavedWords((prev) => {
          const next = new Set(prev);
          next.delete(clean);
          return next;
        });
      } else {
        arr.push({
          word: clean,
          meaning: currentSentence?.vi || 'Từ vựng Shadowing',
          context: currentSentence?.t || '',
          savedAt: new Date().toISOString(),
        });
        setSavedWords((prev) => new Set([...prev, clean]));
      }
      localStorage.setItem(savedVocabStorageKey, JSON.stringify(arr));
    } catch (e) {
      if (import.meta.env.DEV) console.error('Error saving vocab:', e);
    }
  };
  const shadowingKeyActionsRef = useRef({
    isRecording,
    stopRecording,
    startRecording,
    handlePlayModelPronunciation,
    handleReplayVideoSegment,
    handleNextSentence,
    handlePrevSentence,
  });
  useEffect(() => {
    shadowingKeyActionsRef.current = {
      isRecording,
      stopRecording,
      startRecording,
      handlePlayModelPronunciation,
      handleReplayVideoSegment,
      handleNextSentence,
      handlePrevSentence,
    };
  });

  useEffect(() => {
    if (!activeShadowingLesson) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      const actions = shadowingKeyActionsRef.current;
      if (e.code === 'Space') {
        e.preventDefault();
        if (actions.isRecording) {
          actions.stopRecording();
        } else {
          actions.startRecording();
        }
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        actions.handlePlayModelPronunciation();
      } else if (e.key === 'p' || e.key === 'P') {
        e.preventDefault();
        actions.handleReplayVideoSegment();
      } else if (e.key === 'ArrowRight' || e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        actions.handleNextSentence();
      } else if (e.key === 'ArrowLeft' || e.key === 'b' || e.key === 'B') {
        e.preventDefault();
        actions.handlePrevSentence();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeShadowingLesson]);

  const lessonStats = useMemo(() => {
    if (!activeShadowingLesson) return { avg: 0, completed: 0, total: 0 };
    const total = activeShadowingLesson.sentences.length;
    const scores = Object.values(sentenceScores);
    const completed = scores.length;
    const avg = completed > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / completed) : 0;
    return { avg, completed, total };
  }, [activeShadowingLesson, sentenceScores]);

  const loadETSTests = async () => {
    const cached = getSwrCache<SWTest[]>('speaking:ets');
    if (cached && cached.length > 0) {
      setTests(cached);
      setEtsLoadError('');
      setLoadingTests(false);
    } else {
      setLoadingTests(true);
      setEtsLoadError('');
    }
    try {
      const res = await api.getSWTests({ test_type: 'speaking', collection: 'ets' });
      if (Number.isInteger(res?.speaking_count)) setEtsTestCount(res.speaking_count);
      if (res && res.tests && res.tests.length > 0) {
        setTests(res.tests);
        setSwrCache('speaking:ets', res.tests);
      }
    } catch (e) {
      if (import.meta.env.DEV) console.error('Error loading ETS tests:', e);
      if (!cached) {
        setEtsLoadError('Không tải được danh sách đề thi TOEIC Speaking. Vui lòng thử lại.');
      }
    } finally {
      setLoadingTests(false);
    }
  };

  useEffect(() => {
    if (activeMode === 'ets_tests' && tests.length === 0) {
      loadETSTests();
    }
  }, [activeMode, tests.length]);

  const generateSampleSpeakingQuestions = (): SWQuestion[] => [
    {
      question_number: 1,
      question_type: 'Read a text aloud',
      prompt: 'Đọc to đoạn thông báo cho sẵn với phát âm chuẩn, ngắt nghỉ đúng chỗ.',
      context: 'Good afternoon, passengers. This is the pre-boarding announcement for flight 402 to Chicago. We are now inviting passengers with small children and those requiring special assistance to begin boarding at Gate 14. Please have your boarding pass and photo identification ready.',
      image_url: ''
    },
    {
      question_number: 2,
      question_type: 'Read a text aloud',
      prompt: 'Đọc to thông điệp quảng cáo dịch vụ với ngữ điệu tự nhiên, lôi cuốn.',
      context: 'Welcome to Riverside Fitness! Whether you want to build strength, improve flexibility, or simply stay healthy, our expert trainers are here to guide you every step of the way. Visit our reception desk today to claim your complimentary two-week trial pass.',
      image_url: ''
    },
    {
      question_number: 3,
      question_type: 'Describe a picture',
      prompt: 'Miêu tả chi tiết bức ảnh trong vòng 45 giây.',
      context: 'Describe a picture showing people in an office meeting room discussing a project on a whiteboard.',
      image_url: samplePhotos.project
    },
    {
      question_number: 4,
      question_type: 'Describe a picture',
      prompt: 'Miêu tả chi tiết bức ảnh tại quán cà phê trong 45 giây.',
      context: 'Describe a picture showing a barista preparing coffee behind a wooden counter while customers wait in line.',
      image_url: samplePhotos.counter
    },
    {
      question_number: 5,
      question_type: 'Respond to questions',
      prompt: 'Trả lời phỏng vấn: How often do you buy books, and what genre do you prefer?',
      context: 'Imagine an interviewer calling to ask about your reading habits.',
      image_url: ''
    },
    {
      question_number: 6,
      question_type: 'Respond to questions',
      prompt: 'Trả lời phỏng vấn: Do you prefer physical printed books or e-books? Why?',
      context: 'State your preference clearly with 2 supporting reasons.',
      image_url: ''
    },
    {
      question_number: 7,
      question_type: 'Respond to questions',
      prompt: 'Trả lời phỏng vấn: What factors influence your decision when purchasing a new book?',
      context: 'Provide detailed examples (author reputation, reviews, recommendations).',
      image_url: ''
    },
    {
      question_number: 8,
      question_type: 'Respond using information provided',
      prompt: 'Trả lời thông tin dựa trên lịch trình hội nghị cho trước.',
      context: 'Conference Schedule:\n9:00 AM - Keynote Address by Dr. Angela Vance\n10:30 AM - AI in Business Seminar (Room B)\n12:00 PM - Catered Lunch\nQuestion: Where will the AI seminar take place and who is speaking?',
      image_url: ''
    },
    {
      question_number: 9,
      question_type: 'Respond using information provided',
      prompt: 'Xác nhận thông tin thời gian ăn trưa theo lịch trình.',
      context: 'Question: I heard the keynote speech starts at 11:00 AM, is that correct?',
      image_url: ''
    },
    {
      question_number: 10,
      question_type: 'Respond using information provided',
      prompt: 'Liệt kê các phiên hội thảo buổi chiều theo lịch trình.',
      context: 'Question: Can you tell me all the sessions scheduled after the lunch break?',
      image_url: ''
    },
    {
      question_number: 11,
      question_type: 'Express an opinion',
      prompt: 'Bày tỏ quan điểm (60 giây): Is it better for university students to live on campus or off campus with their family?',
      context: 'State your opinion clearly and support it with reasons and personal experiences.',
      image_url: ''
    }
  ];


  const handleStartETSTest = async (test: SWTest, questionIndex = 0, pushUrl = true) => {
    activeTestIdRef.current = test.id;
    liveTranscriptRef.current = '';
    setLiveTranscript('');
    try {
      swSubmissionRef.current = { id: createClientAttemptId(), openedAt: Date.now() };
      gradingSession.current = null;
      setGradingSessionLoading(false);
      setActiveTest(test);
      const safeQuestionIndex = Math.max(0, questionIndex);
      setCurrentQIndex(safeQuestionIndex);
      setRecordingsMap({});
      setTranscriptMap({});
      setGradingQuestionError(null);
      setQuestionAIFeedback({});
      setFullSessionAIFeedback(null);
      setGradingSessionError(false);
      setEtsTimeLeft(20 * 60);

      const res = await api.getSWTestDetail(test.id);
      if (activeTestIdRef.current !== test.id) return;
      if (res && res.questions && res.questions.length > 0) {
        setQuestions(res.questions);
        const boundedIndex = Math.min(safeQuestionIndex, res.questions.length - 1);
        setCurrentQIndex(boundedIndex);
        updateSpeakingUrl({ tab: 'ets', test: publicStudyId(test.id), q: String(boundedIndex + 1), lesson: null, sentence: null }, pushUrl);
      } else {
        setQuestions(generateSampleSpeakingQuestions());
        const boundedIndex = Math.min(safeQuestionIndex, generateSampleSpeakingQuestions().length - 1);
        setCurrentQIndex(boundedIndex);
        updateSpeakingUrl({ tab: 'ets', test: publicStudyId(test.id), q: String(boundedIndex + 1), lesson: null, sentence: null }, pushUrl);
      }
    } catch {
      if (activeTestIdRef.current !== test.id) return;
      setQuestions(generateSampleSpeakingQuestions());
    } finally {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  useEffect(() => {
    const params = readSpeakingParams();
    const lessonId = params.get('lesson');
    if (activeMode === 'shadowing' && lessonId && !activeShadowingLesson) {
      const key = `lesson:${lessonId}:${params.get('sentence') || '1'}`;
      if (openingDeepLinkRef.current !== key) {
        openingDeepLinkRef.current = key;
        void handleOpenShadowingLessonById(lessonId, Math.max(0, Number(params.get('sentence') || 1) - 1));
      }
      return;
    }

    const testId = params.get('test');
    if (activeMode === 'ets_tests' && testId && tests.length > 0 && !activeTest) {
      const test = tests.find((item) => matchesStudyId(item.id, testId));
      const key = `test:${testId}:${params.get('q') || '1'}`;
      if (test && openingDeepLinkRef.current !== key) {
        openingDeepLinkRef.current = key;
        void handleStartETSTest(test, Math.max(0, Number(params.get('q') || 1) - 1), false);
      }
    }
  }, [activeMode, activeShadowingLesson, activeTest, tests]);

  useEffect(() => {
    const syncFromHistory = () => {
      const params = readSpeakingParams();
      const mode = params.get('tab') === 'ets' || params.get('tab') === 'ets_tests' ? 'ets_tests' : 'shadowing';
      setActiveMode(mode);
      if (params.has('category') && CATEGORY_TABS.some((tab) => tab.id === params.get('category'))) setSelectedCategory(params.get('category')!);
      if (params.has('accent') && ACCENT_TABS.some((tab) => tab.id === params.get('accent'))) setSelectedAccent(params.get('accent')!);
      setSearchQuery(params.get('search') || '');
      setEtsSearchQuery(params.get('testSearch') || '');
      setPage(Math.max(1, Number(params.get('page')) || 1));
      setPageSize(params.get('limit') === 'all' ? 'all' : Math.max(1, Number(params.get('limit')) || 24));
      openingDeepLinkRef.current = null;
      if (mode === 'shadowing') {
        setActiveTest(null);
        setQuestions([]);
        const lessonId = params.get('lesson');
        if (lessonId) void handleOpenShadowingLessonById(lessonId, Math.max(0, Number(params.get('sentence') || 1) - 1));
        else setActiveShadowingLesson(null);
      } else {
        setActiveShadowingLesson(null);
        const testId = params.get('test');
        const test = tests.find((item) => matchesStudyId(item.id, testId));
        if (test) void handleStartETSTest(test, Math.max(0, Number(params.get('q') || 1) - 1), false);
        else setActiveTest(null);
      }
    };
    window.addEventListener('popstate', syncFromHistory);
    return () => window.removeEventListener('popstate', syncFromHistory);
  }, [tests]);

  useEffect(() => {
    if (!activeTest || questions.length === 0) return;
    updateSpeakingUrl({ tab: 'ets', test: publicStudyId(activeTest.id), q: String(currentQIndex + 1), lesson: null, sentence: null });
  }, [activeTest?.id, questions.length, currentQIndex, updateSpeakingUrl]);

  const isEtsTimerRunning = Boolean(activeTest && etsTimeLeft > 0);
  useEffect(() => {
    if (!isEtsTimerRunning) return;
    const interval = setInterval(() => {
      setEtsTimeLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [isEtsTimerRunning]);

  const handleGradeCurrentETSQuestion = async () => {
    const q = questions[currentQIndex];
    if (!q) return;
    const spoken = transcriptMap[currentQIndex]?.trim();
    if (!spoken || gradingQuestionLoading) return;
    const requestTestId = activeTest?.id ?? null;
    const targetQIdx = currentQIndex;
    setGradingQuestionError(null);
    setGradingQuestionLoading(true);
    try {
      const res = await api.gradeSWQuestion({
        test_type: 'speaking',
        question_number: q.question_number,
        question_type: q.question_type,
        prompt: q.prompt,
        context: q.context,
        user_answer: spoken,
      });
      if (
        typeof res?.score_estimate !== 'number' ||
        !Number.isFinite(res.score_estimate) ||
        res.score_estimate < 0 || res.score_estimate > 200 ||
        typeof res.level !== 'string' ||
        typeof res.overall_comment !== 'string' ||
        (res.sample_answer != null && typeof res.sample_answer !== 'string')
      ) {
        throw new Error('Invalid speaking question grading response');
      }
      if (activeTestIdRef.current !== requestTestId) return;
      if (res) {
        setQuestionAIFeedback((prev) => ({ ...prev, [targetQIdx]: res }));
      }
    } catch (err) {
      if (activeTestIdRef.current !== requestTestId) return;
      if (import.meta.env.DEV) console.error('Error grading speaking question:', err);
      setGradingQuestionError(targetQIdx);
    } finally {
      if (activeTestIdRef.current === requestTestId) {
        setGradingQuestionLoading(false);
      }
    }
  };

  const swSubmissionRef = useRef<{ id: string; openedAt: number } | null>(null);
  const handleGradeFullETSSession = async () => {
    if (!activeTest || questions.length === 0) return;
    if (gradingSessionLoading) return;
    const requestTestId = activeTest.id;
    if (gradingSession.current === requestTestId) return;
    gradingSession.current = requestTestId;
    setGradingSessionError(false);
    setGradingSessionLoading(true);
    try {
      const answersPayload = questions.map((q, idx) => ({
        question_number: q.question_number,
        question_type: q.question_type,
        prompt: q.prompt,
        context: q.context,
        user_answer: transcriptMap[idx]?.trim() || 'No answer recorded',
      }));

      const res = await api.gradeSWTest({
        test_type: 'speaking',
        test_id: String(activeTest.id),
        test_name: activeTest.name,
        client_attempt_id: swSubmissionRef.current?.id,
        time_spent_seconds: swSubmissionRef.current ? Math.floor((Date.now() - swSubmissionRef.current.openedAt) / 1000) : undefined,
        answers: answersPayload,
      });
      if (
        typeof res?.total_score_estimate !== 'number' ||
        !Number.isFinite(res.total_score_estimate) ||
        res.total_score_estimate < 0 || res.total_score_estimate > 200 ||
        typeof res.overall_comment !== 'string' ||
        (res.action_plan != null && (!Array.isArray(res.action_plan) ||
          res.action_plan.some((item: unknown) => typeof item !== 'string')))
      ) {
        throw new Error('Invalid speaking session grading response');
      }
      if (activeTestIdRef.current !== requestTestId) return;
      if (res) {
        setFullSessionAIFeedback(res);
      }
    } catch (err) {
      if (activeTestIdRef.current !== requestTestId) return;
      if (import.meta.env.DEV) console.error('Error grading full speaking test:', err);
      setGradingSessionError(true);
    } finally {
      if (gradingSession.current === requestTestId) gradingSession.current = null;
      if (activeTestIdRef.current === requestTestId) {
        setGradingSessionLoading(false);
      }
    }
  };
  if (activeShadowingLesson && currentSentence) {
    const totalSentences = activeShadowingLesson.sentences.length;
    const progressPercent = Math.round(((currentSentenceIndex + 1) / totalSentences) * 100);
    const trimmedYoutubeId = (activeShadowingLesson.youtube_id || '').trim();
    const hasRealVideo = Boolean(
      trimmedYoutubeId &&
      !['none', 'null', 'undefined', 'tts', 'audio'].includes(trimmedYoutubeId.toLowerCase())
    );
    const lessonIpaMatch = `${activeShadowingLesson.title} ${activeShadowingLesson.title_vi || ''}`.match(/\/([^\/\s]{1,12})\//);
    const activeIpa =
      (currentSentence as any)?.ipa ||
      (activeShadowingLesson as any)?.ipa_symbol ||
      (lessonIpaMatch ? `/${lessonIpaMatch[1]}/` : null);

    return (
      <div className="min-h-screen bg-slate-900 text-slate-100 flex flex-col font-sans">
        {/* Studio Topbar */}
        <header className="bg-slate-950/90 border-b border-slate-800 sticky top-0 z-30 px-4 py-3 backdrop-blur-md">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={handleExitShadowing}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
                <span className="hidden sm:inline">Thoát Studio</span>
              </button>
              <div className="min-w-0">
                <h1 className="text-sm sm:text-base font-bold text-white truncate flex items-center gap-2">
                  <span>{activeShadowingLesson.title}</span>
                </h1>
                <div className="flex items-center gap-2 text-xs text-slate-400 mt-0.5">
                  <span className="px-2 py-0.5 rounded-md bg-blue-900/60 text-blue-300 font-bold text-[11px]">
                    {activeShadowingLesson.accent === 'UK' ? '🇬🇧 Anh – Anh' : '🇺🇸 Anh – Mỹ'}
                  </span>
                  <span>•</span>
                  <span>{activeShadowingLesson.channel_name}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              <PlaybackSpeedControl value={playbackSpeed} onChange={setPlaybackSpeed} dark />

              <button
                type="button"
                onClick={() => setAutoNextOnSuccess(!autoNextOnSuccess)}
                className={`hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                  autoNextOnSuccess
                    ? 'bg-emerald-950/60 border-emerald-700/80 text-emerald-300'
                    : 'bg-slate-800 border-slate-700 text-slate-400'
                }`}
                title="Tự động nhảy câu tiếp theo khi chấm đạt từ 80%"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Tự động qua câu (&gt;=80%)</span>
              </button>

              {!isTouchDevice && (
                <button
                  type="button"
                  onClick={() => setShowShortcutsHint(!showShortcutsHint)}
                  className="hidden md:inline-flex p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors cursor-pointer"
                  title="Phím tắt luyện nói"
                >
                  <Keyboard className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={handleExitShadowing}
                className="p-2 rounded-xl hover:bg-slate-800 text-slate-400 hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="max-w-7xl mx-auto mt-2.5">
            <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono mb-1">
              <span>Câu {currentSentenceIndex + 1} / {totalSentences}</span>
              <span>{progressPercent}% Hoàn thành</span>
            </div>
            <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-blue-500 via-indigo-500 to-emerald-400 transition-all duration-300 rounded-full"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        </header>

        {showShortcutsHint && (
          <div className="bg-slate-950 border-b border-slate-800 px-4 py-2.5 text-xs text-slate-300 animate-in fade-in">
            <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-4">
                <span className="font-bold text-white flex items-center gap-1.5">
                  <Keyboard className="w-3.5 h-3.5 text-blue-400" /> Phím tắt:
                </span>
                <span><kbd className="px-2 py-0.5 rounded bg-slate-800 font-mono text-[11px] text-blue-300">Space</kbd> : Bật/Tắt Mic</span>
                <span><kbd className="px-2 py-0.5 rounded bg-slate-800 font-mono text-[11px] text-blue-300">R</kbd> : Nghe giọng mẫu</span>
                <span><kbd className="px-2 py-0.5 rounded bg-slate-800 font-mono text-[11px] text-blue-300">P</kbd> : Phát lại video đoạn này</span>
                <span><kbd className="px-2 py-0.5 rounded bg-slate-800 font-mono text-[11px] text-blue-300">→</kbd> : Câu tiếp</span>
                <span><kbd className="px-2 py-0.5 rounded bg-slate-800 font-mono text-[11px] text-blue-300">←</kbd> : Câu trước</span>
              </div>
              <button
                type="button"
                onClick={() => setShowShortcutsHint(false)}
                className="text-slate-400 hover:text-white text-xs underline cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        )}

        <div className="max-w-7xl mx-auto px-3 sm:px-4 py-3 sm:py-6 w-full flex-1 grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-6">
          <div className="lg:col-span-8 space-y-3 sm:space-y-6">
            {hasRealVideo ? (
              <div
                className="max-w-lg mx-auto bg-slate-950 rounded-xl overflow-hidden border border-slate-800 shadow-lg"
                data-testid="shadowing-video-player"
              >
                <div className="relative h-32 sm:h-auto sm:aspect-video w-full bg-slate-950 overflow-hidden">
                  <img
                    src={`https://img.youtube.com/vi/${trimmedYoutubeId}/hqdefault.jpg`}
                    alt={activeShadowingLesson.title || 'Video Lesson'}
                    className="absolute inset-0 w-full h-32 sm:h-full object-cover rounded-lg sm:rounded-none opacity-60 filter blur-xs pointer-events-none select-none"
                    loading="lazy"
                  />
                  <iframe
                    ref={iframeRef}
                    key={`${trimmedYoutubeId}_${videoKey}`}
                    src={`https://www.youtube.com/embed/${trimmedYoutubeId}?enablejsapi=1&autoplay=1&rel=0&playsinline=1&start=${initialLessonStartSec}`}
                    title="YouTube Video Lesson"
                    className="relative z-10 w-full h-full border-0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    onLoad={handleIframeLoad}
                  />
                </div>
                <div className="px-3.5 py-2 bg-slate-950/90 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-indigo-300 font-bold tabular-nums">
                      {Math.floor((currentSentence?.s || 0) / 60)}:{(Math.floor(currentSentence?.s || 0) % 60).toString().padStart(2, '0')} - {Math.floor((currentSentence?.e || 0) / 60)}:{(Math.floor(currentSentence?.e || 0) % 60).toString().padStart(2, '0')}
                    </span>
                    <span>• Đoạn câu hiện tại</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleReplayVideoSegment}
                      className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3 text-indigo-300" />
                      <span>Phát lại đoạn video</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : activeShadowingLesson.thumbnail_url && !isRecording ? (
              <div className="max-w-lg mx-auto hidden sm:block overflow-hidden rounded-lg border border-slate-800 bg-slate-950/70">
                <img
                  src={backendAssetUrl(activeShadowingLesson.thumbnail_url)}
                  alt={activeShadowingLesson.title || 'Lesson illustration'}
                  className="w-full h-32 object-cover rounded-lg opacity-85"
                  loading="lazy"
                />
              </div>
            ) : null}

            <div className="bg-slate-800/60 rounded-xl border border-slate-700/80 p-4 sm:p-8 space-y-4 sm:space-y-5 shadow-lg backdrop-blur-xs">
              <div className="flex flex-col items-center text-center gap-3 sm:gap-4">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-[#1E3A8A]/40 border border-indigo-400/30 text-[11px] font-bold uppercase tracking-wider text-indigo-300">
                  <Sparkles className="w-3.5 h-3.5 text-indigo-300" />
                  <span>{hasRealVideo ? 'Câu mẫu cần nói theo (Shadowing)' : 'Phòng luyện phát âm & sóng âm (Audio Studio)'}</span>
                </div>

                {!hasRealVideo && (
                  <div
                    data-testid="shadowing-audio-waveform"
                    className="w-full max-w-md mx-auto rounded-lg bg-slate-900/80 border border-slate-700/80 px-4 py-3 flex flex-col items-center gap-2"
                  >
                    <div className="flex items-center justify-center gap-1 h-10" aria-hidden="true">
                      {[28, 52, 76, 44, 88, 64, 96, 56, 84, 48, 92, 68, 80, 42, 72, 54, 62, 36].map((h, barIdx) => {
                        const isActiveWave = isPlayingModel || isRecording;
                        return (
                          <span
                            key={barIdx}
                            className={`w-1.5 rounded-full transition-all duration-200 ${
                              isRecording
                                ? 'bg-rose-400 animate-pulse'
                                : isPlayingModel
                                ? 'bg-teal-400 animate-pulse'
                                : 'bg-indigo-400/65'
                            }`}
                            style={{
                              height: `${isActiveWave ? Math.max(24, Math.min(100, h + ((barIdx % 3) * 8 - 8))) : Math.round(h * 0.45)}%`,
                              animationDelay: `${barIdx * 45}ms`,
                            }}
                          />
                        );
                      })}
                    </div>
                    <span className="text-[11px] font-medium text-slate-300">
                      {isRecording
                        ? 'Đang thu âm giọng nói của bạn...'
                        : isPlayingModel
                        ? 'Đang phát giọng mẫu chuẩn...'
                        : 'Sóng âm mẫu sẵn sàng — bấm Nghe phát âm mẫu hoặc Micro'}
                    </span>
                  </div>
                )}

                <div className="text-xl sm:text-2xl font-semibold text-white tracking-tight leading-relaxed select-text max-w-2xl mx-auto">
                  {currentSentence.t.split(/(\s+)/).map((segment, idx) => {
                    const cleanWord = segment.toLowerCase().replace(/[^a-z0-9]/g, '').trim();
                    const isWord = Boolean(cleanWord);
                    const isSaved = isWord && savedWords.has(cleanWord);

                    if (!isWord) return <span key={idx}>{segment}</span>;

                    return (
                      <span
                        key={idx}
                        onClick={() => handleToggleSaveVocab(cleanWord)}
                        title="Click để lưu từ vựng này vào Sổ tay"
                        className={`cursor-pointer rounded px-1.5 py-0.5 transition-all ${
                          isSaved
                            ? 'bg-amber-500/25 text-amber-200 underline decoration-amber-400 underline-offset-4 font-bold'
                            : 'hover:bg-[#1E3A8A]/45 hover:text-indigo-200'
                        }`}
                      >
                        {segment}
                      </span>
                    );
                  })}
                </div>

                {activeIpa && (
                  <div
                    data-testid="shadowing-ipa-display"
                    className="inline-flex items-center gap-2 px-3 py-1 rounded-md bg-indigo-950/70 border border-indigo-400/30 font-mono text-base sm:text-lg font-bold text-indigo-200 tracking-wide"
                  >
                    <span>{activeIpa}</span>
                  </div>
                )}

                <div className="text-sm sm:text-base text-slate-300 font-medium italic max-w-xl mx-auto">
                  "{currentSentence.vi}"
                </div>

                <button
                  type="button"
                  onClick={handlePlayModelPronunciation}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white text-xs font-bold shadow-md transition-all cursor-pointer group"
                  title={isTouchDevice ? 'Nghe phát âm chuẩn người bản xứ' : 'Nghe phát âm chuẩn người bản xứ (Phím R)'}
                >
                  <Volume2 className="w-4 h-4 group-hover:scale-110 transition-transform" />
                  <span>
                    Nghe phát âm mẫu
                    {!isTouchDevice && <span className="hidden md:inline"> (R)</span>}
                  </span>
                </button>
              </div>

              <div className="pt-2 border-t border-slate-700/60 flex items-center justify-between text-xs text-slate-400">
                <span className="flex items-center gap-1">
                  <Bookmark className="w-3.5 h-3.5 text-amber-400" />
                  Mẹo: Click vào bất kỳ từ tiếng Anh nào ở trên để lưu vào Sổ từ vựng.
                </span>
                <button
                  type="button"
                  onClick={() => setShowManualInput(!showManualInput)}
                  className="text-slate-400 hover:text-white underline cursor-pointer"
                >
                  {showManualInput ? 'Ẩn nhập tay' : 'Không có mic? Nhập tay'}
                </button>
              </div>

              {showManualInput && (
                <div className="pt-2 space-y-2">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={manualInput}
                      onChange={(e) => setManualInput(e.target.value)}
                      placeholder="Gõ lại câu bạn vừa nói..."
                      className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-hidden focus:border-blue-500"
                    />
                    <button
                      type="button"
                      onClick={() => handleEvaluateCurrentSentence(manualInput)}
                      className="px-4 py-2 bg-[#1E3A8A] hover:bg-[#172554] text-white rounded-lg text-xs font-bold transition-colors cursor-pointer"
                    >
                      Chấm câu này
                    </button>
                  </div>
                </div>
              )}
            </div>

            {recordingError && <p role="alert" className="text-sm text-rose-300">{recordingError}</p>}
            <div className="bg-slate-800/40 rounded-xl border border-slate-700/80 p-4 sm:p-6 flex flex-col items-center justify-center space-y-3 sm:space-y-4 shadow-lg text-center">
              <div className="relative">
                {isRecording && (
                  <div className="absolute -inset-3 rounded-lg bg-rose-500/20 animate-ping pointer-events-none" />
                )}
                <button
                  type="button"
                  onClick={isRecording ? stopRecording : startRecording}
                  className={`relative w-16 h-16 sm:w-20 sm:h-20 rounded-lg flex items-center justify-center transition-all cursor-pointer shadow-xl ${
                    isRecording
                      ? 'bg-rose-600 hover:bg-rose-700 text-white ring-4 ring-rose-400/50 scale-105'
                      : 'bg-[#1E3A8A] hover:bg-[#172554] text-white hover:scale-105 shadow-[#1E3A8A]/30'
                  }`}
                  title={isRecording ? 'Bấm để dừng và chấm điểm' : 'Bấm để bắt đầu nói theo câu'}
                >
                  {isRecording ? (
                    <MicOff className="w-8 h-8 animate-pulse" />
                  ) : (
                    <Mic className="w-8 h-8" />
                  )}
                </button>
              </div>

              <div className="space-y-1">
                <div className="text-sm font-bold text-white">
                  {isRecording ? (
                    <span className="text-rose-400 flex items-center justify-center gap-1.5 animate-pulse">
                      <span className="w-2 h-2 rounded-full bg-rose-500 inline-block" />
                      Đang lắng nghe... Nói to, rõ ràng theo câu mẫu
                    </span>
                  ) : isTouchDevice ? (
                    <span>Chạm vào Micro để bắt đầu nói</span>
                  ) : (
                    <span>
                      <span className="md:hidden">Chạm vào Micro để bắt đầu nói</span>
                      <span className="hidden md:inline">
                        Chạm vào Micro để bắt đầu nói hoặc nhấn{' '}
                        <kbd className="px-1.5 py-0.5 rounded bg-slate-700 text-indigo-300 font-mono text-xs">Space</kbd>
                      </span>
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-400">
                  {isRecording ? 'Bấm lại micro khi bạn nói xong để AI chấm từng từ' : 'Máy sẽ nhận diện giọng nói và chấm điểm từng từ'}
                </div>
              </div>

              {(liveTranscript || isRecording) && (
                <div className="w-full max-w-xl bg-slate-950/70 border border-slate-700 rounded-xl p-3 text-left">
                  <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                    Âm thanh thu được từ bạn:
                  </div>
                  <div className="text-sm sm:text-base font-medium text-blue-200 min-h-[28px] font-sans">
                    {liveTranscript || <span className="text-slate-500 italic">Đang chờ giọng nói của bạn...</span>}
                  </div>
                </div>
              )}

              {recordedAudioUrl && !isRecording && (
                <div className="flex items-center gap-3 bg-slate-900/90 border border-slate-700 rounded-xl px-4 py-2 text-xs">
                  <Headphones className="w-4 h-4 text-emerald-400" />
                  <span className="text-slate-300">Nghe lại giọng vừa thu của bạn:</span>
                  <CustomAudioPlayer src={recordedAudioUrl} compact enableKeyboardShortcuts={false} />
                </div>
              )}
            </div>

            {evaluating && (
              <div className="p-6 bg-slate-800/80 rounded-xl border border-slate-700 flex items-center justify-center gap-3 text-sm text-blue-300">
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>AI đang phân tích ngữ âm và so khớp từng từ...</span>
              </div>
            )}

            {evaluationResult && !evaluating && (
              <div className="bg-slate-800/90 rounded-xl border border-slate-700 p-6 space-y-5 shadow-xl animate-in fade-in">
                <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-700/80">
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-14 h-14 rounded-xl flex items-center justify-center font-black text-xl shadow-lg ${
                        evaluationResult.accuracy >= 90
                          ? 'bg-emerald-500 text-slate-950'
                          : evaluationResult.accuracy >= 70
                          ? 'bg-[#1E3A8A] text-white'
                          : evaluationResult.accuracy >= 40
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-rose-500 text-white'
                      }`}
                    >
                      {evaluationResult.accuracy}%
                    </div>
                    <div>
                      <div className="text-base font-bold text-white flex items-center gap-2">
                        <span>
                          {evaluationResult.accuracy >= 90
                            ? 'Xuất sắc! 🎉'
                            : evaluationResult.accuracy >= 70
                            ? 'Rất tốt! 👏'
                            : evaluationResult.accuracy >= 40
                            ? 'Cần cải thiện thêm 💪'
                            : 'Thử lại nhé 🔄'}
                        </span>
                      </div>
                      <div className="text-xs text-slate-300 mt-0.5">
                        {evaluationResult.feedback_vi}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={startRecording}
                      className="px-3.5 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-blue-400" />
                      <span>Nói lại câu này</span>
                    </button>
                    {currentSentenceIndex < totalSentences - 1 && (
                      <button
                        type="button"
                        onClick={handleNextSentence}
                        className="px-4 py-2 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow-md shadow-[#1E3A8A]/25"
                      >
                        <span>Câu tiếp theo</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
                    <span>Chi tiết chấm từng từ:</span>
                    <div className="flex items-center gap-3 text-[11px] font-normal normal-case">
                      <span className="flex items-center gap-1 text-emerald-400">
                        <span className="w-2 h-2 rounded-full bg-emerald-500" /> Đúng
                      </span>
                      <span className="flex items-center gap-1 text-amber-400">
                        <span className="w-2 h-2 rounded-full bg-amber-500" /> Thiếu/Lướt
                      </span>
                      <span className="flex items-center gap-1 text-rose-400">
                        <span className="w-2 h-2 rounded-full bg-rose-500" /> Cần sửa
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 p-4 bg-slate-950/70 rounded-xl border border-slate-800">
                    {evaluationResult.words.map((w, idx) => {
                      if (w.status === 'correct') {
                        return (
                          <span
                            key={idx}
                            className="px-2.5 py-1 rounded-lg bg-emerald-950/80 border border-emerald-600/80 text-emerald-300 font-bold text-sm"
                            title="Phát âm chuẩn xác"
                          >
                            {w.word}
                          </span>
                        );
                      }
                      if (w.status === 'missing') {
                        return (
                          <span
                            key={idx}
                            className="px-2.5 py-1 rounded-lg bg-amber-950/70 border border-amber-600/80 text-amber-300 line-through decoration-amber-400 font-medium text-sm"
                            title="Từ bị thiếu hoặc phát âm quá nhỏ"
                          >
                            {w.word}
                          </span>
                        );
                      }
                      if (w.status === 'incorrect') {
                        return (
                          <span
                            key={idx}
                            className="px-2.5 py-1 rounded-lg bg-rose-950/80 border border-rose-600/80 text-rose-300 font-bold text-sm"
                            title={w.spoken ? `Bạn nói: "${w.spoken}"` : 'Phát âm chưa chuẩn'}
                          >
                            {w.word}
                            {w.spoken && (
                              <span className="text-[10px] text-rose-400 block font-normal">
                                (nghe: {w.spoken})
                              </span>
                            )}
                          </span>
                        );
                      }
                      return (
                        <span
                          key={idx}
                          className="px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-600 text-slate-400 font-normal text-xs"
                          title="Từ nói thừa"
                        >
                          +{w.word}
                        </span>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-700/80 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs text-slate-300">
                      <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
                      <span className="font-semibold">Chấm phát âm chuyên sâu bằng AI (Ending sounds &amp; Ngữ điệu)</span>
                      <span className="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/30 text-[10px] font-bold text-amber-300">VIP</span>
                    </div>
                    <button
                      type="button"
                      onClick={handleEvaluateShadowingAIAudio}
                      disabled={aiAudioEvalLoading}
                      className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      {aiAudioEvalLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                      <span>{aiAudioEvalLoading ? 'AI đang nghe...' : 'Phân tích Audio bằng AI'}</span>
                    </button>
                  </div>

                  {aiAudioEvalError && (
                    <div role="alert" className="p-3 rounded-lg bg-rose-950/70 border border-rose-700/80 text-xs text-rose-200">
                      {aiAudioEvalError}
                    </div>
                  )}

                  {aiAudioEval && (
                    <div className="p-4 rounded-xl bg-slate-950/80 border border-indigo-500/40 space-y-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="px-2.5 py-1 rounded-md bg-indigo-600 text-white font-black tabular-nums">
                            Điểm AI: {aiAudioEval.score}/100
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-slate-300 font-semibold">
                            {aiAudioEval.analysis_mode === 'audio_multimodal' ? 'Audio Multimodal' : aiAudioEval.analysis_mode === 'transcript_ipa' ? 'Transcript + IPA' : 'Phân tích nhanh'}
                          </span>
                        </div>
                        <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                          aiAudioEval.ai_used !== false
                            ? 'bg-indigo-950/60 border-indigo-500/40 text-indigo-200'
                            : 'bg-amber-950/60 border-amber-500/40 text-amber-300'
                        }`}>
                          {aiAudioEval.ai_used !== false && aiAudioEval.provider
                            ? `${aiAudioEval.provider} • ${aiAudioEval.model}`
                            : 'Chế độ dự phòng (AI Pool chưa khả dụng)'}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                          <div className="font-bold text-indigo-300 mb-1">Âm cuối &amp; Nối âm</div>
                          <p className="text-slate-300 leading-relaxed">{aiAudioEval.ending_sounds_note}</p>
                        </div>
                        <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                          <div className="font-bold text-emerald-300 mb-1">Trọng âm &amp; Ngữ điệu</div>
                          <p className="text-slate-300 leading-relaxed">{aiAudioEval.stress_intonation_note}</p>
                        </div>
                      </div>

                      {aiAudioEval.words_to_fix?.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="font-bold text-amber-300">Từ cần chỉnh phát âm:</div>
                          <div className="flex flex-wrap gap-2">
                            {aiAudioEval.words_to_fix.map((item, idx) => (
                              <div key={idx} className="px-2.5 py-1.5 rounded-lg bg-amber-950/50 border border-amber-700/60 text-amber-200">
                                <span className="font-bold text-white">{item.word}</span>{' '}
                                {item.ipa && <span className="font-mono text-amber-300">{item.ipa}</span>}
                                {item.issue_vi && <span className="block text-[11px] text-slate-300 mt-0.5">{item.issue_vi}</span>}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {aiAudioEval.coach_tip_vi && (
                        <div className="p-2.5 rounded-lg bg-indigo-950/60 border border-indigo-700/50 text-indigo-200">
                          <span className="font-bold text-white">Lời khuyên Coach: </span>
                          {aiAudioEval.coach_tip_vi}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={handlePrevSentence}
                disabled={currentSentenceIndex === 0}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-30 disabled:pointer-events-none text-slate-300 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Câu trước</span>
              </button>

              <div className="text-xs text-slate-400 font-mono">
                {currentSentenceIndex + 1} / {totalSentences}
              </div>

              <button
                type="button"
                onClick={handleNextSentence}
                disabled={currentSentenceIndex === totalSentences - 1}
                className="px-4 py-2 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] disabled:opacity-30 disabled:pointer-events-none text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow-md shadow-[#1E3A8A]/25"
              >
                <span>Câu tiếp theo</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="lg:col-span-4 space-y-4">
            <div className="bg-slate-800/70 border border-slate-700 rounded-xl p-4 shadow-lg">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Tiến độ bài học
                  </div>
                  <div className="text-lg font-black text-white mt-0.5">
                    {lessonStats.completed} / {lessonStats.total} câu
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Điểm trung bình
                  </div>
                  <div
                    className={`text-lg font-black mt-0.5 ${
                      lessonStats.avg >= 80
                        ? 'text-emerald-400'
                        : lessonStats.avg >= 50
                        ? 'text-blue-400'
                        : 'text-slate-300'
                    }`}
                  >
                    {lessonStats.completed > 0 ? `${lessonStats.avg}%` : '—'}
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-4 shadow-lg space-y-3">
              <div className="flex items-center justify-between text-xs font-bold text-white">
                <span className="flex items-center gap-1.5">
                  <BookOpen className="w-4 h-4 text-blue-400" />
                  Danh sách câu ({totalSentences})
                </span>
                <span className="text-[11px] text-slate-400 font-normal">Click để nhảy câu</span>
              </div>

              <div className="max-h-[520px] overflow-y-auto space-y-2 pr-1 custom-scrollbar">
                {activeShadowingLesson.sentences.map((sent, idx) => {
                  const isCurrent = idx === currentSentenceIndex;
                  const score = sentenceScores[idx];
                  const hasScore = score !== undefined;

                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleJumpToSentence(idx)}
                      className={`w-full text-left p-2.5 rounded-xl border transition-all cursor-pointer flex items-start gap-2.5 ${
                        isCurrent
                          ? 'bg-[#1E3A8A]/20 border-blue-500 text-white shadow-xs'
                          : 'bg-slate-900/50 border-slate-750 hover:bg-slate-800 text-slate-300'
                      }`}
                    >
                      <span
                        className={`w-6 h-6 rounded-lg text-xs font-bold font-mono flex items-center justify-center shrink-0 ${
                          isCurrent
                            ? 'bg-[#1E3A8A] text-white'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {idx + 1}
                      </span>

                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-semibold truncate leading-tight">
                          {sent.t}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate mt-0.5">
                          {sent.vi}
                        </div>
                      </div>

                      {hasScore && (
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold font-mono shrink-0 ${
                            score >= 80
                              ? 'bg-emerald-950 text-emerald-300 border border-emerald-700'
                              : score >= 50
                              ? 'bg-blue-950 text-blue-300 border border-blue-700'
                              : 'bg-rose-950 text-rose-300 border border-rose-700'
                          }`}
                        >
                          {score}%
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }
  if (activeTest && questions.length > 0) {
    const currentQ = questions[currentQIndex];
    const totalQ = questions.length;
    const currentTranscript = transcriptMap[currentQIndex] || '';

    return (
      <div className="min-h-screen bg-slate-50 pb-16 font-sans">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={handleExitETSTest}
                aria-label="Quay lại danh sách đề"
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <span className="sm:hidden">☰ Đề</span>
                <span className="hidden sm:inline">← Danh sách đề</span>
              </button>
              <div className="min-w-0">
                <h1 className="text-base font-bold text-slate-900 truncate">
                  {activeTest.name}
                </h1>
                <div className="text-xs text-slate-500">
                  Câu hỏi {currentQIndex + 1} / {totalQ} • {currentQ?.question_type}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-mono font-bold">
                <Clock className="w-3.5 h-3.5 text-slate-500" />
                <span>
                  {Math.floor(etsTimeLeft / 60).toString().padStart(2, '0')}:
                  {(etsTimeLeft % 60).toString().padStart(2, '0')}
                </span>
              </div>

              <div className="flex items-center gap-1">
                {questions.map((q, idx) => {
                  const isCurrent = idx === currentQIndex;
                  const hasAnswer = Boolean(transcriptMap[idx]?.trim());
                  return (
                    <button
                      key={q.question_number}
                      type="button"
                      onClick={() => setCurrentQIndex(idx)}
                      className={`w-7 h-7 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        isCurrent
                          ? 'bg-[#1E3A8A] text-white shadow-xs scale-105'
                          : hasAnswer
                          ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {idx + 1}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {currentQ && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-6 space-y-4">
                <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4 shadow-xs">
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-blue-50 text-blue-700 font-bold text-xs">
                    <span>Part / Type: {currentQ.question_type}</span>
                  </div>
                  <h2 className="text-base font-bold text-slate-900">
                    {currentQ.prompt}
                  </h2>

                  {currentQ.image_url && (
                    <div className="rounded-xl overflow-hidden border border-slate-200">
                      <img
                        src={currentQ.image_url}
                        alt="Question visual"
                        className="w-full h-auto object-cover max-h-72"
                      />
                    </div>
                  )}

                  {currentQ.context && (
                    <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 text-sm text-slate-700 whitespace-pre-line leading-relaxed font-sans">
                      {currentQ.context}
                    </div>
                  )}
                </div>
              </div>

              <div className="lg:col-span-6 space-y-4">
                <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4 shadow-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                      Thu âm câu trả lời của bạn:
                    </span>
                  </div>

                  <div className="flex flex-col items-center justify-center p-6 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
                    <button
                      type="button"
                      onClick={() => {
                        if (isRecording) {
                          stopRecording();
                          const latestTranscript = liveTranscriptRef.current || liveTranscript;
                          setTranscriptMap((prev) => ({
                            ...prev,
                            [currentQIndex]: latestTranscript,
                          }));
                        } else {
                          startRecording();
                        }
                      }}
                      className={`w-16 h-16 rounded-lg flex items-center justify-center transition-all cursor-pointer shadow-md ${
                        isRecording
                          ? 'bg-rose-600 text-white ring-4 ring-rose-300 animate-pulse'
                          : 'bg-[#1E3A8A] hover:bg-[#172554] text-white'
                      }`}
                    >
                      {isRecording ? <MicOff className="w-7 h-7" /> : <Mic className="w-7 h-7" />}
                    </button>
                    <div className="text-xs font-semibold text-slate-600">
                      {isRecording ? 'Đang thu âm... Bấm lại để hoàn tất' : 'Bấm mic để bắt đầu trả lời'}
                    </div>
                    {recordingError && <p role="alert" className="text-sm text-rose-600">{recordingError}</p>}
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-600 block mb-1">
                      Nội dung bài nói ghi nhận được:
                    </label>
                    <textarea
                      value={currentTranscript || liveTranscript}
                      onChange={(e) =>
                        setTranscriptMap((prev) => ({
                          ...prev,
                          [currentQIndex]: e.target.value,
                        }))
                      }
                      rows={4}
                      placeholder="Bấm mic để nói hoặc tự nhập nội dung bài nói vào đây..."
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm text-slate-800 focus:outline-hidden focus:border-blue-500"
                    />
                  </div>

                  {gradingQuestionError === currentQIndex && (
                    <p role="alert">Chưa thể chấm câu này. Vui lòng thử lại.</p>
                  )}
                  {questionAIFeedback[currentQIndex] && (
                    <div className="p-4 bg-blue-50/80 rounded-xl border border-blue-200 space-y-2 text-xs text-blue-950">
                      <div className="flex items-center justify-between">
                        <span className="font-bold flex items-center gap-1.5 text-blue-900">
                          <Bot className="w-4 h-4 text-[#1E3A8A]" />
                          {questionAIFeedback[currentQIndex].ai_powered === false
                            ? 'Chế độ dự phòng (AI Pool chưa khả dụng)'
                            : `Đánh giá AI: ${questionAIFeedback[currentQIndex].level || 'B2'}`}
                        </span>
                        <span className="font-black text-blue-700">
                          {questionAIFeedback[currentQIndex].score_estimate}
                        </span>
                      </div>
                      <p className="text-slate-700">
                        {questionAIFeedback[currentQIndex].overall_comment}
                      </p>
                      {questionAIFeedback[currentQIndex].sample_answer && (
                        <div className="mt-2 pt-2 border-t border-blue-200/80">
                          <div className="font-bold text-blue-900 mb-0.5">Câu trả lời mẫu:</div>
                          <div className="italic text-slate-600">
                            {questionAIFeedback[currentQIndex].sample_answer}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="pt-2 space-y-2.5 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={handleGradeCurrentETSQuestion}
                      disabled={gradingQuestionLoading || !currentTranscript?.trim()}
                      className="w-full py-2.5 px-4 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-xs"
                    >
                      {gradingQuestionLoading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Bot className="w-3.5 h-3.5" />
                      )}
                      <span>Chấm điểm với AI</span>
                    </button>
                    <div className="flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => {
                        liveTranscriptRef.current = '';
                        setLiveTranscript('');
                        setCurrentQIndex((prev) => Math.max(0, prev - 1));
                      }}
                      disabled={currentQIndex === 0}
                      className="px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                    >
                      ← Câu trước
                    </button>
                    {currentQIndex < totalQ - 1 ? (
                      <button
                        type="button"
                        onClick={() => {
                          liveTranscriptRef.current = '';
                          setLiveTranscript('');
                          setCurrentQIndex((prev) => Math.min(totalQ - 1, prev + 1));
                        }}
                        className="px-4 py-2 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                      >
                        <span>Câu sau</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleGradeFullETSSession}
                        disabled={gradingSessionLoading}
                        className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                      >
                        {gradingSessionLoading ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Award className="w-3.5 h-3.5" />
                        )}
                        <span>Hoàn thành & Chấm toàn bài</span>
                      </button>
                    )}
                    </div>
                  </div>
                </div>

                {gradingSessionError && (
                  <p role="alert">Chưa thể chấm toàn bài. Vui lòng thử lại.</p>
                )}
                {fullSessionAIFeedback && (
                  <div className="bg-white rounded-xl border-2 border-emerald-400 p-6 shadow-xl space-y-4">
                    <div className="flex items-center justify-between">
                      <div className="text-base font-black text-slate-900">
                        Kết quả toàn bài thi TOEIC Speaking
                      </div>
                      <div className="px-3 py-1 rounded-xl bg-emerald-100 text-emerald-800 font-black text-sm">
                        {fullSessionAIFeedback.total_score_estimate}/200
                      </div>
                    </div>
                    <div className="text-xs text-slate-600 leading-relaxed">
                      {fullSessionAIFeedback.overall_comment}
                    </div>
                    {fullSessionAIFeedback.action_plan && (
                      <div className="p-3 bg-slate-50 rounded-xl text-xs text-slate-700 space-y-1">
                        <div className="font-bold text-slate-900">Kế hoạch cải thiện:</div>
                        <div>{fullSessionAIFeedback.action_plan}</div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }
  return (
    <div className="min-h-screen bg-slate-50/70 pb-32 md:pb-24 font-sans">
      {/* 1. Header Banner (Inspired by DauEnglish /speak) */}
      <section className="bg-gradient-to-b from-blue-50/90 via-white to-slate-50/70 border-b border-slate-200/80 pt-6 pb-8 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto space-y-4">
          <PageHeader
            title="Luyện nói TOEIC (Speaking & Shadowing)"
            subtitle="Luyện phát âm qua video Shadowing và bộ đề thi TOEIC Speaking chấm điểm AI."
            backLabel="Quay lại Luyện tập"
            onBack={() => onNavigate('/practice')}
          />
          

          <div className="pt-4 flex items-center justify-start">
            <SegmentedTabs
              trackClassName="grid grid-cols-2 w-full sm:w-auto sm:inline-flex gap-1"
              tabClassName="tabular-nums sm:px-5"
              items={[
                {
                  id: 'shadowing',
                  label: `Shadowing (${categoryCounts.all || accentCounts.all || totalLessons || 265})`,
                  icon: <Film className="w-4 h-4 text-[#1E3A8A] dark:text-indigo-300 shrink-0" />,
                },
                {
                  id: 'ets_tests',
                  label: `ETS Speaking (${etsTestCount})`,
                  icon: <Mic className="w-4 h-4 text-[#1E3A8A] dark:text-indigo-300 shrink-0" />,
                },
              ]}
              activeId={activeMode}
              onChange={(mode) => {
                if (mode === 'shadowing') {
                  setActiveMode('shadowing');
                  setActiveTest(null);
                  updateSpeakingUrl({ tab: 'shadowing', lesson: null, sentence: null, test: null, q: null }, true);
                } else {
                  setActiveMode('ets_tests');
                  setActiveShadowingLesson(null);
                  updateSpeakingUrl({ tab: 'ets', lesson: null, sentence: null, test: null, q: null }, true);
                }
              }}
              ariaLabel="Chế độ luyện nói"
            />
          </div>
        </div>
      </section>

      {/* 2. MODE: SHADOWING CATALOG */}
      {activeMode === 'shadowing' && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6 animate-surface-enter">
          <div className="space-y-4">
            {/* Category Tabs */}
            <div className="relative">
              <div className="flex items-center gap-1.5 sm:gap-2 pb-1 overflow-x-auto no-scrollbar pr-8">
              {CATEGORY_TABS.map((tab) => {
                const count = categoryCounts[tab.id];
                const isSelected = selectedCategory === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setSelectedCategory(tab.id);
                      setPage(1);
                      updateSpeakingUrl({ tab: 'shadowing', category: tab.id, page: null, lesson: null, sentence: null });
                    }}
                    className={`px-4 py-2 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer flex items-center gap-1.5 ${
                      isSelected
                        ? 'bg-[#1E3A8A] dark:bg-[#1E3A8A] text-white dark:text-white shadow-xs'
                        : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span>{tab.label}</span>
                    {count !== undefined && (
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded-md ${
                          isSelected ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
              </div>
              <div className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-[#FAF9F6] dark:from-[#0B1120] to-transparent" aria-hidden="true" />
            </div>

            {/* Sub-filters: Accent & Search */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              {/* Accent Selector */}
              <div className="relative">
                <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar sm:flex-wrap pr-8 sm:pr-0">
                {ACCENT_TABS.map((acc) => {
                  const isSelected = selectedAccent === acc.id;
                  const count = accentCounts[acc.id];
                  return (
                    <button
                      key={acc.id}
                      type="button"
                      onClick={() => {
                        setSelectedAccent(acc.id);
                        setPage(1);
                        updateSpeakingUrl({ tab: 'shadowing', accent: acc.id, page: null });
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer flex items-center gap-1.5 ${
                        isSelected
                          ? 'bg-[#1E3A8A] dark:bg-[#1E3A8A] text-white dark:text-white shadow-xs'
                          : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span>{acc.label}</span>
                      {count !== undefined && (
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded-md ${
                            isSelected ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {count}
                        </span>
                      )}
                    </button>
                  );
                })}
                </div>
                <div className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-[#FAF9F6] dark:from-[#0B1120] to-transparent sm:hidden" aria-hidden="true" />
              </div>

              {/* Search box */}
              <div className="relative w-full sm:w-72 shrink-0">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Tìm video, kênh, chủ đề..."
                  className="w-full pl-9 pr-3 py-2 bg-white border border-[#E6E2D8] rounded-lg text-xs text-slate-800 placeholder-slate-400 focus:outline-hidden focus:border-[#1E3A8A] shadow-2xs"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Video Grid (4 Columns Responsive) */}
          {shadowingLoading ? (
            <div data-testid="speaking-shadowing-skeleton" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="bg-white dark:bg-[#131C31] rounded-xl border border-[#E7E5E4] dark:border-slate-800 p-4 space-y-3 animate-pulse">
                  <div className="aspect-video w-full rounded-lg bg-stone-200 dark:bg-slate-800" />
                  <div className="h-4 w-3/4 rounded bg-stone-200 dark:bg-slate-800" />
                  <div className="h-3.5 w-1/2 rounded bg-stone-100 dark:bg-slate-800/70" />
                </div>
              ))}
            </div>
          ) : shadowingLoadError && shadowingLessons.length === 0 ? (
            <div role="alert" className="bg-white dark:bg-[#131C31] rounded-xl border border-rose-200 dark:border-rose-900 p-8 text-center space-y-3">
              <p className="text-sm font-semibold text-rose-700 dark:text-rose-300">{shadowingLoadError}</p>
              <button type="button" onClick={loadShadowingLessons} className="px-4 py-2 rounded-lg bg-[#1E3A8A] text-white text-xs font-bold cursor-pointer">Thử lại</button>
            </div>
          ) : shadowingLessons.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-12 text-center space-y-3">
              <div className="w-12 h-12 rounded-md bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                <Film className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-slate-800">
                Không tìm thấy video phù hợp
              </h3>
              <p className="text-xs text-slate-500">
                Hãy thử đổi từ khóa tìm kiếm hoặc chọn chủ đề khác.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {shadowingLessons.map((lesson) => {
                const thumb =
                  lesson.thumbnail_url ||
                  (lesson.youtube_id
                    ? `https://img.youtube.com/vi/${lesson.youtube_id}/mqdefault.jpg`
                    : '');
                const ipaMatch = `${lesson.title} ${lesson.title_vi || ''}`.match(/\/([^\/\s]{1,12})\//);
                const ipaSymbol = ipaMatch ? `/${ipaMatch[1]}/` : null;
                const isPronunciation = lesson.category === 'pronunciation' || Boolean(ipaSymbol);
                const savedScores = user ? loadShadowingScores(shadowingScoreKey(user.id, lesson.id)) : {};
                const completedCount = Object.values(savedScores).filter((s) => Number(s) >= 60).length;
                const totalSentences = Math.max(1, lesson.sentence_count || 1);
                const progressPct = Math.min(100, Math.round((completedCount / totalSentences) * 100));

                const handlePlaySample = (e: React.MouseEvent) => {
                  e.stopPropagation();
                  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
                    try {
                      window.speechSynthesis.cancel();
                      const sampleWord = lesson.title.replace(/\/[^\/]+\//g, '').split(/[-:|]/)[0].trim() || lesson.title;
                      const utt = new SpeechSynthesisUtterance(sampleWord);
                      utt.lang = lesson.accent === 'UK' ? 'en-GB' : 'en-US';
                      utt.rate = 0.9;
                      notifyStudyAudioPlay('speaking-tts');
                      window.speechSynthesis.speak(utt);
                    } catch {}
                  }
                };

                return (
                  <div
                    key={lesson.id}
                    data-testid="shadowing-horizontal-card"
                    onClick={() => handleOpenShadowingLesson(lesson)}
                    className="group bg-white dark:bg-[#131C31] rounded-xl border border-[#E7E5E4] dark:border-slate-800 interactive-card p-3.5 flex items-center gap-3.5 cursor-pointer"
                  >
                    {/* Left Compact Media / IPA Pronunciation Tile */}
                    {isPronunciation && ipaSymbol ? (
                      <div className="w-28 h-20 rounded-lg bg-[#EEF2FF] dark:bg-indigo-950/70 border border-[#E7E5E4] dark:border-indigo-800/60 shrink-0 flex flex-col items-center justify-center gap-1.5 relative">
                        <span className="text-base font-extrabold text-[#1E3A8A] dark:text-indigo-200 font-mono">
                          {ipaSymbol}
                        </span>
                        <button
                          type="button"
                          onClick={handlePlaySample}
                          aria-label={`Nghe mẫu ${ipaSymbol}`}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white text-[10px] font-bold transition-colors cursor-pointer"
                        >
                          <Volume2 className="w-3 h-3" />
                          <span>Nghe mẫu</span>
                        </button>
                      </div>
                    ) : (
                      <div className="relative w-28 h-20 rounded-lg bg-slate-900 overflow-hidden shrink-0">
                        {thumb ? (
                          <img
                            src={backendAssetUrl(thumb)}
                            alt={lesson.title}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            loading="lazy"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center bg-slate-800 text-slate-400">
                            <Film className="w-6 h-6" />
                          </div>
                        )}
                        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-black/75 to-transparent" />
                        <div className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/75 text-white font-mono text-[10px] font-bold tabular-nums">
                          {lesson.duration_formatted}
                        </div>
                      </div>
                    )}

                    {/* Right Info + Progress */}
                    <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {lesson.level && (
                              <span className="px-1.5 py-0.5 rounded bg-[#EEF2FF] dark:bg-indigo-950/70 text-[#1E3A8A] dark:text-indigo-200 text-[10px] font-bold uppercase shrink-0">
                                {lesson.level}
                              </span>
                            )}
                            <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 shrink-0">
                              {lesson.accent === 'UK' ? 'UK' : 'US'}
                            </span>
                          </div>
                          <span className="text-[11px] font-bold text-[#1E3A8A] dark:text-indigo-300 tabular-nums shrink-0">
                            {lesson.sentence_count} câu
                          </span>
                        </div>

                        <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 group-hover:text-[#1E3A8A] transition-colors line-clamp-1">
                          {lesson.title}
                        </h2>
                        {lesson.title_vi && (
                          <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                            {lesson.title_vi}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2.5">
                        <div className="flex-1 h-1.5 rounded-full bg-[#F5F4F0] dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#0F766E] transition-all duration-300"
                            style={{ width: `${progressPct}%` }}
                          />
                        </div>
                        <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                          {completedCount > 0 ? `${progressPct}%` : lesson.channel_name}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Pagination */}
          {totalLessons > 0 && (
            <div className="pt-4">
              <Pagination
                currentPage={page}
                totalPages={pageSize === "all" ? 1 : Math.max(1, Math.ceil(totalLessons / pageSize))}
                totalItems={totalLessons}
                pageSize={pageSize}
                onPageChange={(p) => setPage(p)}
                onPageSizeChange={(s) => { setPageSize(s); setPage(1); }}
                pageSizeOptions={[12, 24, 48, 96, "all"]}
                showPageSizeSelector={true}
                itemLabel="bài học"
              />
            </div>
          )}
        </section>
      )}

      {/* 3. MODE: ETS SPEAKING TESTS CATALOG */}
      {activeMode === 'ets_tests' && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6 animate-surface-enter">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold text-slate-900">
                Bộ đề thi thử TOEIC Speaking chuẩn ETS
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {etsTestCount} đề thi với tối đa 11 câu hỏi theo định dạng ETS.
              </p>
            </div>

            <div className="relative max-w-xs w-full">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={etsSearchQuery}
                onChange={(e) => setEtsSearchQuery(e.target.value)}
                placeholder="Tìm đề thi..."
                className="w-full pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-800 placeholder-slate-400 focus:outline-hidden focus:border-blue-500 shadow-2xs"
              />
            </div>
          </div>

          {loadingTests ? (
            <div data-testid="speaking-ets-skeleton" className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-5">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="bg-white dark:bg-[#131C31] rounded-xl border border-[#E7E5E4] dark:border-slate-800 p-5 space-y-3 animate-pulse">
                  <div className="h-5 w-1/2 rounded bg-stone-200 dark:bg-slate-800" />
                  <div className="h-4 w-3/4 rounded bg-stone-100 dark:bg-slate-800/70" />
                  <div className="h-9 w-full rounded-lg bg-stone-200 dark:bg-slate-800" />
                </div>
              ))}
            </div>
          ) : etsLoadError && tests.length === 0 ? (
            <div role="alert" className="bg-white dark:bg-[#131C31] rounded-xl border border-rose-200 dark:border-rose-900 p-8 text-center space-y-3">
              <p className="text-sm font-semibold text-rose-700 dark:text-rose-300">{etsLoadError}</p>
              <button type="button" onClick={loadETSTests} className="px-4 py-2 rounded-lg bg-[#1E3A8A] text-white text-xs font-bold cursor-pointer">Thử lại</button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-5">
              {tests
                .filter((t) => t.name.toLowerCase().includes(etsSearchQuery.toLowerCase()))
                .map((t) => (
                  <div
                    key={t.id}
                    className="bg-white rounded-xl border border-slate-200 p-5 interactive-card flex flex-col justify-between space-y-4"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="px-2 py-0.5 rounded-md bg-[#EEF2FF] text-[#1E3A8A] text-[11px] font-bold border border-indigo-200/70">
                          ETS Speaking
                        </span>
                        <span className="text-xs text-slate-400 font-mono">
                          {t.duration_minutes || 20} phút
                        </span>
                      </div>
                      <h3 className="text-base font-bold text-slate-900 leading-snug">
                        {t.name}
                      </h3>
                      <div className="text-xs text-slate-500">
                        11 câu hỏi • Đọc văn bản, miêu tả tranh, trả lời câu hỏi và bày tỏ quan điểm.
                      </div>
                    </div>

                    <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <span className="text-xs font-semibold text-slate-500">
                        Chấm điểm AI 1-1
                      </span>
                      <button
                        type="button"
                        onClick={() => handleStartETSTest(t)}
                        className="w-full sm:w-auto justify-center px-4 py-2 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white text-xs font-bold flex items-center gap-1.5 btn-primary-elevated btn-tactile active:scale-[0.98] transition-all duration-100 cursor-pointer"
                      >
                        <span>Luyện ngay</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};

export const SpeakingPracticePage: React.FC<SpeakingPracticePageProps> = (props) => {
  const { user } = useAuth();

  if (!user) {
    return (
      <AuthRequiredGate
        featureName="Luyện nói (TOEIC Speaking & Shadowing)"
        featureDesc="265 video luyện nói Shadowing chấm từng từ theo chuẩn DauEnglish và 45 đề thi thử ETS Speaking có chấm AI."
        onNavigate={props.onNavigate}
        onOpenAuth={props.onOpenAuth}
        onOpenRBAC={props.onOpenRBAC}
      />
    );
  }

  return <SpeakingPracticePageInner {...props} />;
};

export default SpeakingPracticePage;
