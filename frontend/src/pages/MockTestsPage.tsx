import { AuthRequiredGate } from '../components/AuthRequiredGate';
import { reportClientEvent } from '../monitoring';
import { ExamAnswerOption } from '../components/ExamAnswerOption';
import DOMPurify from 'dompurify';
import { matchesStudyId } from '../utils/publicStudyId';
import React, { useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback } from 'react';
import { StudyDraftRecovery, StudyOfflineNotice } from '../components/StudyDraftNotice';
import { clearStudyDraft, readStudyDraft, saveStudyDraft, savedPosition, studyDraftKey, useStudyConnectivity } from '../services/studyDraft';
import { useSafeTimers } from '../hooks/useSafeTimers';
import {
  GraduationCap,
  Send,
  Crown,
  Trophy,
  Clock,
  CheckCircle2,
  Award,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  ChevronUp,
  Flag,
  RotateCcw,
  Sparkles,
  Play,
  Check,
  X,
  Search,

  SlidersHorizontal,
  Volume2,
  VolumeX,
  BookOpen,
  Headphones,
  Image as ImageIcon,
  Mic,
  MicOff,
  FileText,
  Target,
  Layers,
  LayoutGrid,
  Eye,
  Trash2,
  Calendar,
  Link2,
} from 'lucide-react';
import {
  buildMockTestDeeplink,
  getMockTestRoute,
  parseMockTestDeeplink,
  copyTextToClipboard,
} from '../utils/deeplink';
import { api } from '../services/api';
import { createClientAttemptId } from '../utils/clientAttemptId';
import { getSwrCache, setSwrCache } from '../utils/swrCache';
import { historyStore, TestHistoryRecord, QuestionHistoryRecord } from '../services/historyStore';
import { useAuth } from '../context/AuthContext';
import { AudioPlayer } from '../components/AudioPlayer';
import { CustomAudioPlayer } from '../components/common/CustomAudioPlayer';
import { QuestionImage, preloadQuestionImage } from '../components/QuestionImage';
import { createMediaRecorder, createAudioBlob } from '../utils/audioRecorderHelper';
import { splitMultiPassage, inferDocumentMeta } from '../utils/passageSplitter';
import { FocusedPracticeRoom } from '../components/FocusedPracticeRoom';
import { usePagination } from '../hooks/usePagination';
import { Pagination } from '../components/common/Pagination';
import { EmptyState } from '../components/common/EmptyState';
import { useReportPageLoading } from '../context/PageLoadingContext';
import { triggerAcademicConfetti } from '../utils/microCelebration';
import { notifyStudyAudioPlay } from '../utils/studyAudioSignal';

const safeFormatDateTime = (dateStr?: any): string => {
  if (!dateStr) return '--';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '--';
    return d.toLocaleString('vi-VN');
  } catch {
    return '--';
  }
};

interface MockTestsPageProps {
  onNavigate: (path: string) => void;
  onExamActiveChange?: (active: boolean) => void;
  initialTab?: 'catalog' | 'test_history' | 'question_history';
  onOpenAuth?: (tab?: 'login' | 'register') => void;
  onOpenRBAC?: () => void;
  currentPath?: string;
}

interface TestItem {
  id: string;
  test_id: string;
  title: string;
  site: string;
  test_type: string;
  collection_id?: string;
  topic?: string;
  year: number;
  total_questions: number;
  duration_minutes: number;
  difficulty: string;
  sections: string[];
  parts?: number[];
  attempts: number;
  views?: number;
  has_audio?: boolean;
  has_image?: boolean;
  is_vip?: boolean;
  name?: string;
  is_old_format?: boolean;
  format_badge?: string;
}

interface UserTestHistoryItem {
  testId: string;
  testTitle: string;
  score: number;
  listeningScore?: number;
  readingScore?: number;
  completedAt: string;
  timeSpentSeconds: number;
}

interface InProgressExamRecord {
  testId: string;
  testTitle: string;
  startedAt: string;
  answeredCount: number;
  totalQuestions: number;
  answers: Record<string, string>;
  timeLeft: number;
  mode?: string;
  targetPart?: number;
}

type SkillCategory = 'all' | 'full_test' | 'listening' | 'reading' | 'part' | 'sw';
type DifficultyFilter = 'all' | 'Easy' | 'Medium' | 'Hard';
type QuestionCountFilter = 'all' | 'under_50' | '50_to_100' | '200';
type DurationFilter = 'all' | 'under_45' | '45_to_75' | '120';
type StatusFilter = 'all' | 'completed' | 'in_progress' | 'unattempted';
type ScoreRangeFilter = 'all' | 'under_500' | '500_695' | '700_850' | '855_990';
type SortOption = 'name_asc' | 'name_desc' | 'newest' | 'oldest' | 'popular' | 'highest_score' | 'unattempted' | 'in_progress';

const HISTORY_STORAGE_KEY = 'toeic_test_attempt_history';
const IN_PROGRESS_STORAGE_KEY = 'toeic_test_in_progress_state';
const ACTIVE_EXAM_STORAGE_KEY = 'toeic_active_exam_session_v2';
const mockDraftKey = (userId: number | string | undefined, testId: string) => studyDraftKey('mock', userId, testId);
const getScopedTestKey = (base: string, uid?: number | string | null): string =>
  `${base}_${uid !== undefined && uid !== null && uid !== '' ? String(uid) : 'guest'}`;

interface ActiveExamSession {
  clientAttemptId?: string;
  testId: string;
  testTitle: string;
  mode: 'full' | 'listening' | 'reading' | 'part' | 'parts';
  targetPart?: number;
  questions: any[];
  overallAudio: string | null;
  currentIndex: number;
  answers: Record<string, string>;
  flagged: Record<number, boolean>;
  timeLeft: number;
  lastSavedAt: number;
  viewMode: 'single' | 'continuous';
  durationSeconds?: number;
  parts?: number[];
  hasCompletedListening?: boolean;
  submitQueued?: boolean;
}

function readMockDraft(userId: number | string | undefined, testId: string) {
  type StoredDraft = ActiveExamSession & { examMode?: ActiveExamSession['mode'] };
  const draft = readStudyDraft<ActiveExamSession>(mockDraftKey(userId, testId))
    ?? readStudyDraft<StoredDraft>(getScopedTestKey(ACTIVE_EXAM_STORAGE_KEY, userId));
  if (!matchesStudyId(draft?.testId, testId) || !draft || !Array.isArray(draft.questions) || !draft.questions.length
    || !draft.questions.every(question => question && typeof question === 'object' && !Array.isArray(question))) return null;
  const mode = draft.mode ?? (draft as StoredDraft).examMode ?? 'full';
  const defaultSeconds = mode === 'reading' ? 4500 : mode === 'listening' ? 2700 : mode === 'full' ? 7200 : 1200;
  const savedDuration = draft.durationSeconds;
  const durationSeconds = typeof savedDuration === 'number' && Number.isFinite(savedDuration) && savedDuration > 0
    ? Math.ceil(savedDuration) : Math.max(defaultSeconds, Number.isFinite(draft.timeLeft) ? Math.ceil(draft.timeLeft) : 0);
  const timeLeft = Number.isFinite(draft.timeLeft) ? Math.max(0, Math.min(durationSeconds, Math.ceil(draft.timeLeft))) : durationSeconds;
  return { ...draft, mode, timeLeft, durationSeconds };
}



const TOEIC_PARTS_INFO: Record<number, { title: string; desc: string; defaultQs: number; recommendedMins: number; section: 'listening' | 'reading' }> = {
  1: { title: 'Part 1', desc: 'Mô tả hình ảnh', defaultQs: 6, recommendedMins: 5, section: 'listening' },
  2: { title: 'Part 2', desc: 'Hỏi & Đáp', defaultQs: 25, recommendedMins: 10, section: 'listening' },
  3: { title: 'Part 3', desc: 'Đoạn hội thoại', defaultQs: 39, recommendedMins: 15, section: 'listening' },
  4: { title: 'Part 4', desc: 'Bài nói ngắn', defaultQs: 30, recommendedMins: 15, section: 'listening' },
  5: { title: 'Part 5', desc: 'Hoàn thành câu', defaultQs: 30, recommendedMins: 12, section: 'reading' },
  6: { title: 'Part 6', desc: 'Điền đoạn văn', defaultQs: 16, recommendedMins: 10, section: 'reading' },
  7: { title: 'Part 7', desc: 'Đọc hiểu văn bản', defaultQs: 54, recommendedMins: 35, section: 'reading' },
};

const cleanDisplayQuestionText = (text?: string, part?: number, qNum?: number | string): string => {
  if (!text) return '';
  let clean = text.trim();
  if (part === 1 || part === 2) {
    return '';
  }
  if (part === 6) {
    if (/^[A-D][.)]/i.test(clean) || !clean || /^[A-D.\s]+$/.test(clean) || clean.toLowerCase().startsWith('câu hỏi')) {
      return `Chọn từ hoặc câu thích hợp nhất để điền vào vị trí [${qNum || ''}].`;
    }
  }
  // Strip trailing embedded options like " A. of B. from C. in D. for"
  clean = clean.replace(/\s+[A-D][.)]\s+.*$/i, '').trim();
  return clean;
};

const cleanOptionText = (text?: string, letter?: string): string => {
  if (!text) return '';
  let clean = text.trim();
  if (letter) {
    clean = clean.replace(new RegExp(`^(?:\\(${letter}\\)|${letter}[\\.\\)\\:\\-])\\s*`, 'i'), '').trim();
  }
  return clean;
};

const isFullTapeUrl = (url?: string | null, overall?: string | null): boolean => {
  if (!url) return false;
  if (overall && (url === overall || url.split('/').pop()?.toLowerCase() === overall.split('/').pop()?.toLowerCase())) return true;
  const name = url.split('/').pop()?.toLowerCase() || '';
  if (/^t\d+_audio/i.test(name) || /^test\d+\.mp3$/i.test(name) || name.includes('economy_toeic') || name.includes('sample_toeic') || name.includes('new_real_toeic')) {
    if (!name.includes('part_') && !name.includes('q0') && !name.includes('passage_')) {
      return true;
    }
  }
  return false;
};

const cleanBranding = (text: string): string => {
  if (!text) return '';
  return text
    .replace(/\[\s*Đậu\s*TOEIC\s*\]/gi, '')
    .replace(/\[\s*Study4\s*\]/gi, '')
    .replace(/Đậu\s*TOEIC/gi, 'TOEIC ETS')
    .replace(/Study4/gi, 'Crack TOEIC')
    .replace(/dautoeic[_\s]*/gi, '')
    .replace(/study4[_\s]*/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
};


export interface PracticeSessionRecord {
  id: string;
  testId?: string;
  testTitle?: string;
  parts: number[];
  completedAt: string;
  totalQuestions: number;
  correctCount: number;
  wrongCount: number;
  timeSpentSeconds?: number;
  wrongQuestions?: any[];
  questions?: any[];
  userAnswers?: Record<string, string>;
}

const PRACTICE_SESSIONS_STORAGE_KEY = 'toeic_practice_sessions_history_v2';

const _DEFAULT_PRACTICE_SESSIONS: PracticeSessionRecord[] = [];

const _formatSessionDateTime = (dateStr?: any): string => {
  if (!dateStr) return '--';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return String(dateStr);
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();
    const hours = String(d.getHours()).padStart(2, '0');
    const mins = String(d.getMinutes()).padStart(2, '0');
    return `${day}/${month}/${year} ${hours}:${mins}`;
  } catch {
    return '--';
  }
};

const MockTestsPageInner: React.FC<MockTestsPageProps> = ({
  onNavigate,
  onExamActiveChange,
  initialTab,
  onOpenAuth,
  onOpenRBAC,
  currentPath,
}) => {
  const { setSafeTimeout, clearSafeTimeout } = useSafeTimers();
  const { user } = useAuth();
  const viewedInSessionRef = useRef<Set<string>>(new Set());


  const [catalogTab, setCatalogTab] = useState<'catalog' | 'progress' | 'test_history' | 'question_history'>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('tab') === 'progress') return 'progress';
    }
    return initialTab === 'test_history' || initialTab === 'question_history' ? initialTab : 'catalog';
  });
  const [_progressSubtab, _setProgressSubtab] = useState<'practice' | 'exam'>('practice');
  const [progressPartFilter, _setProgressPartFilter] = useState<'all' | number>('all');
  const [_reviewPracticeSession, _setReviewPracticeSession] = useState<PracticeSessionRecord | null>(null);
  const [_practiceSessions, _setPracticeSessions] = useState<PracticeSessionRecord[]>(() => {
    try {
      const pKey = getScopedTestKey(PRACTICE_SESSIONS_STORAGE_KEY, user?.id);
      const raw = localStorage.getItem(pKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const cleaned = parsed.filter((p: any) => !String(p?.id || '').startsWith('psess-') && p?.testId !== 'study4_6852');
          localStorage.setItem(pKey, JSON.stringify(cleaned));
          return cleaned;
        }
      }
    } catch {}
    return [];
  });
  const [testHistoryList, setTestHistoryList] = useState<TestHistoryRecord[]>(() =>
    historyStore.getTestAttempts().filter((a) => a?.testId !== 'study4_6852')
  );
  const [questionHistoryList, setQuestionHistoryList] = useState<QuestionHistoryRecord[]>(() => historyStore.getQuestionAttempts());
  const [historySearchQuery, setHistorySearchQuery] = useState('');
  const [historyModeFilter, setHistoryModeFilter] = useState<'all' | 'full' | 'listening' | 'reading' | 'part'>('all');
  const [historySortBy, setHistorySortBy] = useState<'latest' | 'score_high' | 'score_low'>('latest');
  const [qHistoryStatusFilter, setQHistoryStatusFilter] = useState<'all' | 'correct' | 'wrong'>('all');
  const [qHistoryPartFilter, setQHistoryPartFilter] = useState<'all' | number>('all');
  const [qHistorySearch, setQHistorySearch] = useState('');
  const [_qHistoryLimit, _setQHistoryLimit] = useState(30);

  const [tests, setTests] = useState<TestItem[]>(() => getSwrCache<TestItem[]>('mocktests:catalog') || []);
  const [loading, setLoading] = useState(() => !getSwrCache<TestItem[]>('mocktests:catalog'));
  const [catalogError, setCatalogError] = useState('');
  useReportPageLoading('mock-tests', loading);

  // User History & In-Progress State
  const [userHistory, setUserHistory] = useState<UserTestHistoryItem[]>([]);
  const [inProgressMap, setInProgressMap] = useState<Record<string, InProgressExamRecord>>({});

  // Filter & Search states
  const [selectedCategory, setSelectedCategory] = useState<SkillCategory>('all');
  const [selectedPart, setSelectedPart] = useState<number | 'all'>('all');
  const [selectedDifficulty, setSelectedDifficulty] = useState<DifficultyFilter>('all');
  const [selectedQuestionCount, setSelectedQuestionCount] = useState<QuestionCountFilter>('all');
  const [selectedDuration, setSelectedDuration] = useState<DurationFilter>('all');
  const [selectedStatus, setSelectedStatus] = useState<StatusFilter>('all');
  const [selectedRecentScore, setSelectedRecentScore] = useState<ScoreRangeFilter>('all');
  const [selectedHighestScore, setSelectedHighestScore] = useState<ScoreRangeFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('name_asc');
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);

  // Section / Part selection modal for starting exam (Screenshot 1 & 2)
  const [selectedTestForModal, setSelectedTestForModal] = useState<TestItem | null>(null);
  const [modalModeTab, setModalModeTab] = useState<'exam' | 'practice'>('exam');
  const [examSelectedParts, setExamSelectedParts] = useState<number[]>([1]);
  const [isCustomExamTime, setIsCustomExamTime] = useState<boolean>(false);
  const [customExamMinutes, setCustomExamMinutes] = useState<number>(5);
  const [practiceSelectedParts, setPracticeSelectedParts] = useState<number[]>([1]);
  const [_partModalTest, setPartModalTest] = useState<TestItem | null>(null);

  // Practice session state (FocusedPracticeRoom runner)
  const [practiceSession, setPracticeSession] = useState<{
    title: string;
    partNumber: number;
    questions: any[];
    passages?: any[];
    testId?: string;
    parts?: number[];
    initialIndex?: number;
  } | null>(null);

  const [activeExamParts, setActiveExamParts] = useState<number[]>([]);
  const [aiReviewData, setAiReviewData] = useState<any>(null);
  const [aiReviewLoading, setAiReviewLoading] = useState(false);
  const [aiReviewError, setAiReviewError] = useState<string | null>(null);
  const [questionAiExplainMap, setQuestionAiExplainMap] = useState<Record<string, {
    explanation: string;
    ai_used?: boolean;
    provider?: string;
    model?: string;
    error?: string;
  }>>({});
  const [questionAiLoadingMap, setQuestionAiLoadingMap] = useState<Record<string, boolean>>({});
  const [questionAiErrorMap, setQuestionAiErrorMap] = useState<Record<string, string>>({});

  const renderInlineBold = (lineText: string) => {
    const nodes: React.ReactNode[] = [];
    let pos = 0;
    let keyIdx = 0;
    while (pos < lineText.length) {
      const start = lineText.indexOf('**', pos);
      if (start === -1) {
        nodes.push(<React.Fragment key={keyIdx++}>{lineText.slice(pos)}</React.Fragment>);
        break;
      }
      const end = lineText.indexOf('**', start + 2);
      if (end === -1) {
        nodes.push(<React.Fragment key={keyIdx++}>{lineText.slice(pos)}</React.Fragment>);
        break;
      }
      if (start > pos) {
        nodes.push(<React.Fragment key={keyIdx++}>{lineText.slice(pos, start)}</React.Fragment>);
      }
      nodes.push(
        <strong key={keyIdx++} className="font-bold text-slate-900 dark:text-white">
          {lineText.slice(start + 2, end)}
        </strong>
      );
      pos = end + 2;
    }
    return nodes;
  };

  const renderSafeAiText = (rawText: string) => {
    const lines = String(rawText || '').split(/\r?\n/);
    return (
      <div className="space-y-1.5 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
        {lines.map((rawLine, idx) => {
          const line = rawLine.trim();
          if (!line) return <div key={idx} className="h-1" />;
          if (/^#{1,4}\s+/.test(line)) {
            return (
              <div key={idx} className="font-bold text-[#1E3A8A] dark:text-indigo-300 pt-1 border-b border-slate-200/70 dark:border-slate-700/70 pb-0.5">
                {line.replace(/^#{1,4}\s+/, '').replaceAll('**', '')}
              </div>
            );
          }
          if (/^[-\u2022*]\s+/.test(line)) {
            return (
              <div key={idx} className="flex items-start gap-1.5 pl-1">
                <span className="text-purple-600 dark:text-purple-400 font-bold">\u2022</span>
                <span className="flex-1">{renderInlineBold(line.replace(/^[-\u2022*]\s+/, ''))}</span>
              </div>
            );
          }
          return <p key={idx}>{renderInlineBold(line)}</p>;
        })}
      </div>
    );
  };

  const handleExplainReviewQuestion = async (qItem: any, forceRefresh = false) => {
    const qKey = String(qItem.question_id || qItem.id || qItem.question_number);
    if (questionAiLoadingMap[qKey]) return;
    setQuestionAiLoadingMap((prev) => ({ ...prev, [qKey]: true }));
    setQuestionAiErrorMap((prev) => ({ ...prev, [qKey]: '' }));
    try {
      const optsObj: Record<string, string> = {};
      if (qItem.options && typeof qItem.options === 'object') {
        Object.entries(qItem.options).forEach(([k, v]) => {
          optsObj[String(k)] = String(v || '');
        });
      }
      const res = await api.explainQuestionWithAI({
        part: Number(qItem.part || 5),
        question_number: Number(qItem.question_number || 1),
        question_id: qItem.question_id || qItem.id || undefined,
        question_text: qItem.question_text || '',
        passage_text: qItem.passage_text || '',
        transcript: qItem.transcript || '',
        options: optsObj,
        correct_answer: qItem.correct_answer || 'A',
        selected_option: qItem.user_choice || '',
        explanation: qItem.explanation || '',
        force_refresh: forceRefresh,
      });
      if (res?.ai_used === false || !res?.explanation) {
        setQuestionAiExplainMap((prev) => {
          if (!prev[qKey]) return prev;
          const next = { ...prev };
          delete next[qKey];
          return next;
        });
        setQuestionAiErrorMap((prev) => ({
          ...prev,
          [qKey]: res?.error || res?.explanation || 'AI Pool chưa phản hồi. Vui lòng kiểm tra cấu hình AI trong Admin rồi thử lại.',
        }));
      } else {
        setQuestionAiExplainMap((prev) => ({
          ...prev,
          [qKey]: {
            explanation: res.explanation,
            ai_used: res.ai_used,
            provider: res.provider,
            model: res.model,
            error: res.error,
          },
        }));
      }
    } catch (err: any) {
      setQuestionAiErrorMap((prev) => ({
        ...prev,
        [qKey]: err?.message || 'Kh\u00f4ng th\u1ec3 t\u1ea3i gi\u1ea3i th\u00edch AI l\u00fac n\u00e0y.',
      }));
    } finally {
      setQuestionAiLoadingMap((prev) => ({ ...prev, [qKey]: false }));
    }
  };

  const handleFetchAIReview = async (forceRefresh = false) => {
    const attId = testResult?.attempt_id;
    if (!attId || aiReviewLoading) return;
    setAiReviewLoading(true);
    setAiReviewError(null);
    try {
      const res = await api.getMockTestAttemptAIReview(attId, forceRefresh);
      setAiReviewData(res);
    } catch (err: any) {
      setAiReviewError(err?.message || 'Không thể phân tích AI lúc này. Vui lòng thử lại.');
    } finally {
      setAiReviewLoading(false);
    }
  };

  const handleStartRemedialPractice = () => {
    if (!aiReviewData?.remedial_questions?.length) return;
    const weakParts: number[] = Array.isArray(aiReviewData.weak_parts) && aiReviewData.weak_parts.length > 0
      ? aiReviewData.weak_parts
      : [5];
    setPracticeSession({
      title: `Luyện bù ${aiReviewData.remedial_questions.length} câu yếu (${weakParts.map((p) => `Part ${p}`).join(', ')})`,
      partNumber: weakParts[0] || 5,
      questions: aiReviewData.remedial_questions,
      parts: weakParts,
    });
  };

  // Deeplink synchronization & copy states
  const deeplinkInitializedRef = useRef(false);
  const pendingDeeplinkRef = useRef<Promise<void> | null>(null);
  const [copiedTestId, setCopiedTestId] = useState<string | null>(null);
  const [copiedModal, setCopiedModal] = useState(false);
  const [copiedExamRoom, setCopiedExamRoom] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setSafeTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 2500);
  }, []);

  const handleCopyTestDeeplink = useCallback(async (testId: string) => {
    if (typeof window === 'undefined') return;
    const url = buildMockTestDeeplink(window.location.origin, { testId });
    await copyTextToClipboard(url);
    setCopiedTestId(testId);
    setSafeTimeout(() => setCopiedTestId(null), 2500);
    showToast('Đã sao chép liên kết đề thi!');
  }, [showToast]);

  const handleCopyModalDeeplink = useCallback(async (testId: string, tab: 'exam' | 'practice') => {
    if (typeof window === 'undefined') return;
    const url = buildMockTestDeeplink(window.location.origin, { testId, tab });
    await copyTextToClipboard(url);
    setCopiedModal(true);
    setSafeTimeout(() => setCopiedModal(false), 2500);
    showToast('Đã sao chép liên kết đề thi!');
  }, [showToast]);

  const handleCopyOptionDeeplink = useCallback(async (testId: string, options: { mode?: any; parts?: number[] }) => {
    if (typeof window === 'undefined') return;
    const url = buildMockTestDeeplink(window.location.origin, { testId, ...options });
    await copyTextToClipboard(url);
    showToast('Đã sao chép liên kết bài thi!');
  }, [showToast]);

  const handleCopyPracticeDeeplink = useCallback(async (testId: string, parts: number[]) => {
    if (typeof window === 'undefined') return;
    const url = buildMockTestDeeplink(window.location.origin, { testId, mode: 'practice', parts });
    await copyTextToClipboard(url);
    showToast('Đã sao chép liên kết bài luyện tập!');
  }, [showToast]);

  // Exam Audio State without seekbar ("khi thi thì k có tua lại audio và tự chuyển câu")
  const examAudioRef = useRef<HTMLAudioElement | null>(null);
  const [isExamAudioPlaying, setIsExamAudioPlaying] = useState(false);
  const examAudioVolumeKey = `toeic_exam_audio_volume_user_${user?.id ?? 'guest'}`;
  const [examAudioVolume, setExamAudioVolume] = useState<number>(() => {
    const saved = localStorage.getItem(examAudioVolumeKey);
    return saved !== null ? parseFloat(saved) : 1.0;
  });
  useEffect(() => {
    const saved = localStorage.getItem(examAudioVolumeKey);
    const vol = saved !== null ? parseFloat(saved) : 1.0;
    setExamAudioVolume(Number.isFinite(vol) ? vol : 1.0);
  }, [examAudioVolumeKey]);
  const [isExamAudioMuted, setIsExamAudioMuted] = useState(false);
  const [showVolumePopup, setShowVolumePopup] = useState(false);
  const [autoAdvanceSecondsLeft, setAutoAdvanceSecondsLeft] = useState<number | null>(null);

  // Exam room state
  const [activeTestId, setActiveTestId] = useState<string | null>(null);
  const examSubmissionRef = useRef<string | null>(null);
  const examSubmittingRef = useRef(false);
  const [testTitle, setTestTitle] = useState('');
  const [examMode, setExamMode] = useState<'full' | 'listening' | 'reading' | 'part' | 'parts'>('full');
  const [targetPart, setTargetPart] = useState<number | undefined>(undefined);
  const [questions, setQuestions] = useState<any[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [mockExamDocIndex, setMockExamDocIndex] = useState<'all' | number>('all');

  useEffect(() => {
    setMockExamDocIndex('all');
    if (!questions || questions.length === 0) return;
    for (let i = currentIndex; i <= Math.min(currentIndex + 4, questions.length - 1); i++) {
      const q = questions[i];
      if (q?.image_url) {
        preloadQuestionImage(q.image_url);
      }
    }
  }, [currentIndex, questions]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [flagged, setFlagged] = useState<Record<number, boolean>>({});
  const [timeLeft, setTimeLeft] = useState(7200);
  const [isPaused, _setIsPaused] = useState(false);
  const [isSubmitModalOpen, setIsSubmitModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [recovery, setRecovery] = useState<ActiveExamSession | null>(null);
  const [submitQueued, setSubmitQueued] = useState(false);
  const [draftSaved, setDraftSaved] = useState(true);
  const examDuration = useRef(7200);
  const handleSubmitTestRef = useRef<() => void>(() => {});
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const [navPartFilter, setNavPartFilter] = useState<'all' | 'flagged' | number>('all');
  const [mockMobileTab, setMockMobileTab] = useState<'passage' | 'questions'>('passage');

  useEffect(() => {
    if (!isMobileNavOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setIsMobileNavOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isMobileNavOpen]);
  // In full/multi-part exams, lock question navigation drawer during listening; unlock when listening is completed
  const [hasCompletedListening, setHasCompletedListening] = useState<boolean>(false);

  const handleCopyExamRoomDeeplink = useCallback(async () => {
    if (typeof window === 'undefined' || !activeTestId) return;
    const url = buildMockTestDeeplink(window.location.origin, {
      testId: activeTestId,
      mode: examMode,
      parts: activeExamParts.length > 0 ? activeExamParts : targetPart ? [targetPart] : undefined,
    });
    await copyTextToClipboard(url);
    setCopiedExamRoom(true);
    setSafeTimeout(() => setCopiedExamRoom(false), 2500);
    showToast('Đã sao chép liên kết phòng thi!');
  }, [activeTestId, examMode, activeExamParts, targetPart, showToast]);

  // Audio Bar state
  const [overallAudio, setOverallAudio] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [_audioProgress, setAudioProgress] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const [_playbackSpeed, setPlaybackSpeed] = useState(1.0);
  const [_isMuted, _setIsMuted] = useState(false);

  // Result state
  const [testResult, setTestResult] = useState<any | null>(null);
  const offline = useStudyConnectivity(Boolean(activeTestId && !testResult && timeLeft > 0));
  const [reviewFilter, setReviewFilter] = useState<'all' | 'incorrect'>('all');
  const [viewMode, setViewMode] = useState<'single' | 'continuous'>('single');

  // Notify parent layout (App.tsx) of active exam session to hide marketing header
  useEffect(() => {
    onExamActiveChange?.(Boolean(activeTestId || testResult || practiceSession));
  }, [activeTestId, testResult, practiceSession, onExamActiveChange]);

  useEffect(() => {
    

  return () => {
      onExamActiveChange?.(false);
    };
  }, [onExamActiveChange]);

  // Navigation refs for shortcuts
  const handlePrevGroupRef = useRef<() => void>(() => {});
  const handleNextGroupRef = useRef<() => void>(() => {});

  // Speaking Recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const [recordedAudioUrl, setRecordedAudioUrl] = useState<string | null>(null);

  // Initialize history & in-progress scoped per user (strictly real data - no fake seeds)
  useEffect(() => {
    const histKey = getScopedTestKey(HISTORY_STORAGE_KEY, user?.id);
    const inProgKey = getScopedTestKey(IN_PROGRESS_STORAGE_KEY, user?.id);
    const practiceKey = getScopedTestKey(PRACTICE_SESSIONS_STORAGE_KEY, user?.id);

    historyStore.setUserScope(user?.id ?? null);
    setTestHistoryList(historyStore.getTestAttempts().filter((a) => a?.testId !== 'study4_6852'));
    setQuestionHistoryList(historyStore.getQuestionAttempts());

    try {
      const rawPractice = localStorage.getItem(practiceKey);
      if (rawPractice) {
        const parsedPractice = JSON.parse(rawPractice);
        _setPracticeSessions(
          Array.isArray(parsedPractice)
            ? parsedPractice.filter((p: any) => !String(p?.id || '').startsWith('psess-') && p?.testId !== 'study4_6852')
            : []
        );
      } else {
        _setPracticeSessions([]);
      }
    } catch (error) {
      reportClientEvent('microphone_error', { name: error instanceof Error ? error.name : 'get_user_media_failed' });
      _setPracticeSessions([]);
    }

    try {
      const rawHist = localStorage.getItem(histKey);
      if (rawHist) {
        try {
          const parsed = JSON.parse(rawHist);
          const cleaned = Array.isArray(parsed)
            ? parsed.filter(
                (h: any) =>
                  h?.testId !== 'study4_6852' &&
                  h?.testId !== 'dautoeic_0ab9cd18-cf4b-4b5e-909f-ec524c2a9af8'
              )
            : [];
          setUserHistory(cleaned);
          localStorage.setItem(histKey, JSON.stringify(cleaned));
        } catch {
          setUserHistory([]);
          localStorage.setItem(histKey, JSON.stringify([]));
        }
      } else {
        setUserHistory([]);
      }

      const rawInProg = localStorage.getItem(inProgKey);
      if (rawInProg) {
        try {
          const parsed = JSON.parse(rawInProg);
          if (parsed && typeof parsed === 'object') {
            delete parsed['dautoeic_220ee419-fb7d-4005-9142-af7070cdac57'];
            setInProgressMap(parsed);
            localStorage.setItem(inProgKey, JSON.stringify(parsed));
          } else {
            setInProgressMap({});
            localStorage.setItem(inProgKey, JSON.stringify({}));
          }
        } catch {
          setInProgressMap({});
          localStorage.setItem(inProgKey, JSON.stringify({}));
        }
      } else {
        setInProgressMap({});
      }

    } catch {}
  }, [user?.id]);

  const saveHistoryRecord = (rec: UserTestHistoryItem) => {
    try {
      const updated = [rec, ...userHistory.filter((h) => h.testId !== rec.testId || h.completedAt !== rec.completedAt)];
      setUserHistory(updated);
      localStorage.setItem(getScopedTestKey(HISTORY_STORAGE_KEY, user?.id), JSON.stringify(updated));
    } catch {}
  };

  const updateInProgressRecord = (rec: InProgressExamRecord) => {
    try {
      const updated = { ...inProgressMap, [rec.testId]: rec };
      setInProgressMap(updated);
      localStorage.setItem(getScopedTestKey(IN_PROGRESS_STORAGE_KEY, user?.id), JSON.stringify(updated));
    } catch {}
  };

  const removeInProgressRecord = (testId: string) => {
    clearStudyDraft(mockDraftKey(user?.id, testId));
    try {
      const updated = { ...inProgressMap };
      delete updated[testId];
      setInProgressMap(updated);
      localStorage.setItem(getScopedTestKey(IN_PROGRESS_STORAGE_KEY, user?.id), JSON.stringify(updated));
      localStorage.removeItem(getScopedTestKey(ACTIVE_EXAM_STORAGE_KEY, user?.id));
    } catch {}
  };

  // Helper stats for each test
  const getTestStats = useCallback((testId: string) => {
    const attempts = userHistory.filter((h) => h.testId === testId);
    const inProg = inProgressMap[testId] || null;
    const isCompleted = attempts.length > 0;
    const isInProgress = Boolean(inProg && inProg.answeredCount > 0);
    const isUnattempted = !isCompleted && !isInProgress;

    const recentScore = attempts.length > 0 ? attempts[0].score : null;
    const highestScore = attempts.length > 0 ? Math.max(...attempts.map((a) => a.score)) : null;

    return {
      attempts,
      inProg,
      isCompleted,
      isInProgress,
      isUnattempted,
      recentScore,
      highestScore,
    };
  }, [userHistory, inProgressMap]);

  const matchesScore = (score: number | null, range: ScoreRangeFilter) => {
    if (range === 'all') return true;
    if (score === null) return false;
    if (range === 'under_500') return score < 500;
    if (range === '500_695') return score >= 500 && score < 700;
    if (range === '700_850') return score >= 700 && score <= 850;
    if (range === '855_990') return score > 850;
    return true;
  };

  const loadTestsCatalog = async () => {
    const cached = getSwrCache<TestItem[]>('mocktests:catalog');
    if (!cached) setLoading(true);
    setCatalogError('');
    try {
      const res = await api.getTests({ limit: 200, page: 1, sort: 'name_asc' });
      const list = res?.tests || [];
      setTests(list);
      if (list.length > 0) setSwrCache('mocktests:catalog', list);
    } catch {
      if (!cached && tests.length === 0) {
        setCatalogError('Không tải được danh sách đề thi. Vui lòng thử lại.');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTestsCatalog();
  }, []);

  const handleReviewPastAttempt = async (attempt: TestHistoryRecord) => {
    setLoading(true);
    try {
      let reviewAnswers = attempt.reviewAnswers || [];
      if (!reviewAnswers || reviewAnswers.length === 0) {
        try {
          const detail = await api.getTestAttemptDetail(attempt.id);
          if (detail && detail.review_answers && detail.review_answers.length > 0) {
            reviewAnswers = detail.review_answers;
          }
        } catch {}
      }

      setTestTitle(attempt.testTitle);
      setActiveTestId(attempt.testId);
      setExamMode((attempt.mode as any) || 'full');
      setTargetPart(attempt.targetPart || 1);
      setAiReviewData(null);
      setAiReviewError(null);
      setQuestionAiExplainMap({});
      setQuestionAiErrorMap({});
      setTestResult({
        attempt_id: typeof attempt.id === 'number' || /^\d+$/.test(String(attempt.id)) ? Number(attempt.id) : undefined,
        total_score: attempt.totalScore,
        listening_score: attempt.listeningScore,
        reading_score: attempt.readingScore,
        listening_correct: attempt.listeningCorrect,
        reading_correct: attempt.readingCorrect,
        total_correct: attempt.totalCorrect,
        time_spent_minutes: Math.max(1, Math.round((attempt.timeSpentSeconds || 3600) / 60)),
        ai_recommendation:
          attempt.accuracy >= 80
            ? 'Kết quả bài thi này rất xuất sắc! Độ chính xác cao ở cả hai phần Listening và Reading. Hãy tiếp tục duy trì phong độ và luyện thêm các đề ETS mới nhất.'
            : 'Bạn đã hoàn thành tốt bài thi thử. Hãy xem lại kỹ các câu trả lời sai, phân tích transcript và ghi chú lại từ mới để khắc phục bẫy thường gặp trong kỳ thi thật.',
        review_answers: reviewAnswers,
      });
    } finally {
      setLoading(false);
    }
  };


  const handleDeleteAttempt = async (id: number | string) => {
    if (!window.confirm('Bạn có chắc chắn muốn xóa bài làm này khỏi lịch sử?')) return;
    const isServerAttempt = typeof id === 'number' || /^\d+$/.test(String(id));
    if (isServerAttempt && user) {
      try {
        await api.deleteTestAttempt(id);
      } catch (err: any) {
        if (err?.status !== 404) {
          alert(err?.message || 'Không thể xóa bài làm trên máy chủ. Vui lòng thử lại.');
          return;
        }
      }
    }
    historyStore.deleteTestAttempt(id);
    setTestHistoryList(historyStore.getTestAttempts().filter((a) => a?.testId !== 'study4_6852'));
  };

  const handleJumpToQuestion = (idx: number) => {
    setCurrentIndex(idx);
    setIsMobileNavOpen(false);
    if (viewMode === 'continuous') {
      const el = document.getElementById(`exam-q-${idx}`);
      if (el && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    } else {
      const targetQNum = questions[idx]?.question_number || idx + 1;
      setSafeTimeout(() => {
        const cardEl = document.getElementById(`mock-question-card-${targetQNum}`);
        if (cardEl && typeof cardEl.scrollIntoView === 'function') {
          cardEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      }, 100);
    }
  };

  const answersRef = useRef<Record<string, string>>(answers);
  const recordingStartedAtRef = useRef<number>(0);
  const recordedAudioUrlRef = useRef<string | null>(null);
  const autoSubmittedExamRef = useRef<boolean>(false);
  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);
  useEffect(() => {
    return () => {
      const recorder = mediaRecorderRef.current;
      if (recorder) {
        recorder.ondataavailable = null;
        recorder.onstop = null;
        recorder.onerror = null;
        if (recorder.state !== 'inactive') {
          try { recorder.stop(); } catch {}
        }
        recorder.stream.getTracks().forEach((track) => track.stop());
        mediaRecorderRef.current = null;
      }
      if (recordedAudioUrlRef.current) {
        try { URL.revokeObjectURL(recordedAudioUrlRef.current); } catch {}
        recordedAudioUrlRef.current = null;
      }
    };
  }, []);

  const handleSelectAnswer = (qId: string, choiceLetter: string) => {
    if (submitQueued || isSubmitting || timeLeft === 0) return;
    const updated = { ...answersRef.current, [qId]: choiceLetter };
    answersRef.current = updated;
    setAnswers(updated);
    if (activeTestId) {
      updateInProgressRecord({
        testId: activeTestId,
        testTitle: testTitle,
        startedAt: inProgressMap[activeTestId]?.startedAt || new Date().toISOString(),
        answeredCount: Object.keys(updated).length,
        totalQuestions: questions.length,
        answers: updated,
        timeLeft: timeLeft,
      });
    }
  };

  const toggleFlag = (idx: number) => {
    setFlagged((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = createMediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      recorder.onstop = () => {
        const audioBlob = createAudioBlob(audioChunksRef.current, recorder.mimeType);
        const url = URL.createObjectURL(audioBlob);
        if (recordedAudioUrlRef.current) {
          try { URL.revokeObjectURL(recordedAudioUrlRef.current); } catch {}
        }
        recordedAudioUrlRef.current = url;
        setRecordedAudioUrl(url);
        const elapsedSec = Math.max(1, Math.round((Date.now() - recordingStartedAtRef.current) / 1000));
        const currentQKey = currentQ?.id || `sim-${activeTestId}-q${currentQ?.question_number}`;
        handleSelectAnswer(currentQKey, `[Đã thu âm: ${elapsedSec}s] ${answersRef.current[currentQKey] || ''}`.trim());
      };

      recordingStartedAtRef.current = Date.now();
      recorder.start();
      setIsRecording(true);
      setRecordingSeconds(0);
    } catch {
      alert('Không thể mở micro. Vui lòng cấp quyền micro để luyện Nói.');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      mediaRecorderRef.current.stream.getTracks().forEach((track) => track.stop());
      mediaRecorderRef.current = null;
    }
  };

  const handleWritingInput = (text: string) => {
    const currentQKey = currentQ?.id || `sim-${activeTestId}-q${currentQ?.question_number}`;
    handleSelectAnswer(currentQKey, text);
  };

  useEffect(() => {
    let t: any;
    if (isRecording) {
      t = setInterval(() => setRecordingSeconds((s) => s + 1), 1000);
    }
    return () => clearInterval(t);
  }, [isRecording]);

  // Sync with initialTab prop
  useEffect(() => {
    if (initialTab) {
      setCatalogTab(initialTab);
    }
  }, [initialTab]);

  // Sync test & question history with backend
  useEffect(() => {
    historyStore.syncWithBackend().then(() => {
      setTestHistoryList(historyStore.getTestAttempts().filter((a) => a?.testId !== 'study4_6852'));
      setQuestionHistoryList(historyStore.getQuestionAttempts());
    });
  }, []);


  const lastKnownTime = useRef(timeLeft);
  useLayoutEffect(() => { lastKnownTime.current = timeLeft; }, [timeLeft]);
  const saveTick = Math.floor(timeLeft / 15);

  // Save answers immediately and the countdown at least every 15 seconds.
  useLayoutEffect(() => {
    if (!activeTestId || questions.length === 0 || testResult) return;
    const session: ActiveExamSession = {
        clientAttemptId: examSubmissionRef.current ?? undefined,
        testId: activeTestId,
        testTitle,
        mode: examMode,
        targetPart,
        questions,
        overallAudio,
        currentIndex,
        answers,
        flagged,
        timeLeft: lastKnownTime.current,
        lastSavedAt: Date.now(),
        viewMode,
        durationSeconds: examDuration.current,
        parts: activeExamParts,
        hasCompletedListening,
        submitQueued,
    };
    const key = mockDraftKey(user?.id, activeTestId);
    setDraftSaved(saveStudyDraft(key, session));
    const flush = () => { saveStudyDraft(key, { ...session, timeLeft: lastKnownTime.current, lastSavedAt: Date.now() }); };
    window.addEventListener('pagehide', flush);
    return () => window.removeEventListener('pagehide', flush);
  }, [activeTestId, testTitle, examMode, targetPart, questions, overallAudio, currentIndex, answers, flagged, saveTick, viewMode, testResult, user?.id, activeExamParts, hasCompletedListening, submitQueued]);

  useEffect(() => {
    autoSubmittedExamRef.current = false;
  }, [activeTestId]);

  useEffect(() => {
    if (!activeTestId || testResult || isPaused || submitQueued) return;
    const timer = setInterval(() => {
      setTimeLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [activeTestId, testResult, isPaused, submitQueued]);

  useEffect(() => {
    if (activeTestId && !testResult && !isPaused && questions.length > 0 && timeLeft === 0 && !autoSubmittedExamRef.current) {
      autoSubmittedExamRef.current = true;
      handleSubmitTestRef.current();
    }
  }, [activeTestId, testResult, isPaused, questions.length, timeLeft]);

  // Audio progress tracking
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const handleTimeUpdate = () => {
      setAudioProgress(audio.currentTime);
      setAudioDuration(audio.duration || 0);
    };
    const handleEnded = () => setIsPlayingAudio(false);

    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('ended', handleEnded);

    return () => {
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('ended', handleEnded);
    };
  }, [overallAudio]);




  const handleOpenTestModal = useCallback((test: TestItem, tab: 'exam' | 'practice' = 'exam') => {
    setSelectedTestForModal(test);
    setModalModeTab(tab);
    if (!viewedInSessionRef.current.has(test.id)) {
      viewedInSessionRef.current.add(test.id);
      api.recordTestView?.(test.id);
      setTests((prev) =>
        prev.map((t) => (t.id === test.id || t.test_id === test.id ? { ...t, views: (t.views || 0) + 1 } : t))
      );
    }
  }, []);

  const handleCloseTestModal = useCallback(() => {
    setSelectedTestForModal(null);
  }, []);

  const handleStartExam = useCallback(async (
    testId: string,
    mode: 'full' | 'listening' | 'reading' | 'part' | 'parts' = 'full',
    targetPartOrParts?: number | number[],
    customDurationSeconds?: number
  ) => {
    if (!user) {
      onOpenAuth?.('login');
      return;
    }

    const targetTestObj = tests.find((t) => matchesStudyId(t.id, testId));
    if (targetTestObj?.is_vip && !user.is_vip && user.role !== 'vip' && user.role !== 'admin') {
      onOpenRBAC?.();
      return;
    }

    const draft = readMockDraft(user.id, testId);
    if (draft) {
      setRecovery(draft);
      return;
    }

    if (!viewedInSessionRef.current.has(testId)) {
      viewedInSessionRef.current.add(testId);
      api.recordTestView?.(testId);
      setTests((prev) =>
        prev.map((t) => (t.id === testId || t.test_id === testId ? { ...t, views: (t.views || 0) + 1 } : t))
      );
    }

    try {
      setLoading(true);
      const res = await api.getTestDetail(testId);
      if (res && res.questions) {
        const canonicalDraft = res.test_id && res.test_id !== testId ? readMockDraft(user.id, res.test_id) : null;
        if (canonicalDraft) {
          setRecovery(canonicalDraft);
          return;
        }
        let loadedQs = res.questions;
        let testDuration = res.duration_seconds || 7200;
        let titleSuffix = '';

        if (mode === 'listening') {
          loadedQs = res.questions.filter((q: any) => q.section === 'listening' || q.part <= 4);
          testDuration = 2700;
          titleSuffix = ' (Phần Nghe: Parts 1-4)';
        } else if (mode === 'reading') {
          loadedQs = res.questions.filter((q: any) => q.section === 'reading' || q.part >= 5);
          testDuration = 4500;
          titleSuffix = ' (Phần Đọc: Parts 5-7)';
        } else if (Array.isArray(targetPartOrParts)) {
          loadedQs = res.questions.filter((q: any) => targetPartOrParts.includes(q.part));
          const defaultSecs = targetPartOrParts.reduce((acc, p) => acc + (TOEIC_PARTS_INFO[p]?.recommendedMins || 10) * 60, 0);
          testDuration = customDurationSeconds || defaultSecs;
          titleSuffix = ` (Parts ${targetPartOrParts.join(', ')})`;
        } else if (typeof targetPartOrParts === 'number') {
          loadedQs = res.questions.filter((q: any) => q.part === targetPartOrParts);
          const defaultSecs = (TOEIC_PARTS_INFO[targetPartOrParts]?.recommendedMins || 10) * 60;
          testDuration = customDurationSeconds || defaultSecs;
          titleSuffix = ` (Part ${targetPartOrParts})`;
        }

        const fullTitle = `${res.title || `TOEIC Exam ${testId}`}${titleSuffix}`;
        examDuration.current = testDuration;
        setSubmitQueued(false);
        const savedInProg = inProgressMap[res.test_id || testId];
        const initialAnswers = savedInProg?.answers || {};
        const initialTime = savedInProg?.timeLeft ? Math.min(savedInProg.timeLeft, testDuration) : testDuration;

        const finalParts = Array.isArray(targetPartOrParts)
          ? targetPartOrParts
          : typeof targetPartOrParts === 'number'
          ? [targetPartOrParts]
          : [];
        const resolvedTargetPart = typeof targetPartOrParts === 'number' ? targetPartOrParts : finalParts[0] || undefined;
        setActiveExamParts(finalParts);

        setQuestions(loadedQs);
        setTestTitle(fullTitle);
        setExamMode(mode);
        setTargetPart(resolvedTargetPart);
        setOverallAudio(res.overall_audio || null);
        examSubmissionRef.current = createClientAttemptId();
        setActiveTestId(res.test_id || testId);
        setCurrentIndex(0);
        setAnswers(initialAnswers);
        setFlagged({});
        setTimeLeft(initialTime);
        setTestResult(null);
        setIsPlayingAudio(false);
        const hasListening = (loadedQs || []).some((q: any) => (q.part || 1) <= 4);
        const startQPart = loadedQs?.[0]?.part || 1;
        setHasCompletedListening(!hasListening || startQPart >= 5);
        setPartModalTest(null);
        setSelectedTestForModal(null);
        setAutoAdvanceSecondsLeft(null);
        setViewMode('single');

        // Immediately persist initial active session
        try {
          const session: ActiveExamSession = {
            clientAttemptId: examSubmissionRef.current ?? undefined,
            testId,
            testTitle: fullTitle,
            mode,
            targetPart: resolvedTargetPart,
            questions: loadedQs,
            overallAudio: res.overall_audio || null,
            currentIndex: 0,
            answers: initialAnswers,
            flagged: {},
            timeLeft: initialTime,
            lastSavedAt: Date.now(),
            viewMode: 'single',
          };
          localStorage.setItem(getScopedTestKey(ACTIVE_EXAM_STORAGE_KEY, user?.id), JSON.stringify(session));
        } catch {}

        updateInProgressRecord({
          testId,
          testTitle: fullTitle,
          startedAt: savedInProg?.startedAt || new Date().toISOString(),
          answeredCount: Object.keys(initialAnswers).length,
          totalQuestions: loadedQs.length,
          answers: initialAnswers,
          timeLeft: initialTime,
          mode,
          targetPart: resolvedTargetPart,
        });
      }
    } catch (e: any) {
      const msg = e?.statusCode || e?.isNetworkError
        ? e.message
        : 'Vui lòng kiểm tra kết nối mạng và thử lại.';
      alert('Không thể tải bài thi: ' + msg);
    } finally {
      setLoading(false);
    }
  }, [user, onOpenAuth, tests, onOpenRBAC, inProgressMap, updateInProgressRecord]);

  const openRecoveredExam = (draft: ActiveExamSession, restart: boolean) => {
    const index = restart ? 0 : savedPosition(draft.currentIndex, draft.questions.length);
    examDuration.current = draft.durationSeconds ?? (draft.mode === 'reading' ? 4500 : draft.mode === 'listening' ? 2700 : draft.mode === 'full' ? 7200 : Math.max(1200, draft.timeLeft));
    examSubmissionRef.current = restart ? createClientAttemptId() : draft.clientAttemptId ?? createClientAttemptId();
    if (restart) removeInProgressRecord(draft.testId);
    setRecovery(null);
    setSelectedTestForModal(null);
    setPartModalTest(null);
    setActiveTestId(draft.testId);
    setTestTitle(draft.testTitle);
    setExamMode(draft.mode);
    setTargetPart(draft.targetPart);
    setActiveExamParts(draft.parts ?? (draft.targetPart ? [draft.targetPart] : []));
    setQuestions(draft.questions);
    setOverallAudio(draft.overallAudio);
    setCurrentIndex(index);
    setAnswers(restart ? {} : draft.answers ?? {});
    setFlagged(restart ? {} : draft.flagged ?? {});
    setTimeLeft(restart ? examDuration.current : Math.max(0, draft.timeLeft));
    setSubmitQueued(!restart && Boolean(draft.submitQueued));
    setSubmitError('');
    setTestResult(null);
    setViewMode(draft.viewMode ?? 'single');
    const listening = draft.questions.some(q => (q.part || 1) <= 4);
    setHasCompletedListening(!listening || (!restart && (draft.hasCompletedListening ?? draft.questions[index]?.part >= 5)));
    const url = new URL(buildMockTestDeeplink(window.location.origin, { testId: draft.testId, mode: draft.mode, parts: draft.parts }));
    try { window.history.replaceState({}, '', url.pathname + url.search); } catch { /* The draft is still available. */ }
  };


  const _togglePlayAudio = () => {
    if (!audioRef.current) return;
    if (isPlayingAudio) {
      audioRef.current.pause();
      setIsPlayingAudio(false);
    } else {
      audioRef.current.play().then(() => setIsPlayingAudio(true)).catch(() => {});
    }
  };

  const _seekAudio = (secondsDelta: number) => {
    if (!audioRef.current) return;
    audioRef.current.currentTime = Math.max(0, Math.min(audioDuration, audioRef.current.currentTime + secondsDelta));
  };

  const examKeyActionsRef = useRef({
    handleSelectAnswer,
    toggleFlag,
  });
  useEffect(() => {
    examKeyActionsRef.current = {
      handleSelectAnswer,
      toggleFlag,
    };
  });

  // Keyboard navigation for realistic exam experience
  useEffect(() => {
    if (!activeTestId) return;

    const handleExamKeyDown = (e: KeyboardEvent) => {
      const active = document.activeElement;
      if (active) {
        const tag = active.tagName.toLowerCase();
        const isInput = tag === 'input' || tag === 'textarea' || tag === 'select';
        const isContentEditable = active.getAttribute('contenteditable') === 'true';
        if (isInput || isContentEditable) return;
      }

      const key = e.key.toUpperCase();
      const currentQuestion = questions[currentIndex];

      // A, B, C, D to answer directly
      if (['A', 'B', 'C', 'D'].includes(key) && currentQuestion) {
        if (currentQuestion.part === 2 && key === 'D') return; // Part 2 only has choices A, B, C
        const qKey = currentQuestion.id || `sim-${activeTestId}-q${currentQuestion.question_number || currentIndex + 1}`;
        examKeyActionsRef.current.handleSelectAnswer(qKey, key);
      } else if (key === 'F') {
        e.preventDefault();
        examKeyActionsRef.current.toggleFlag(currentIndex);
      } else if (e.key === 'ArrowLeft' || e.key === 'p' || e.key === 'P') {
        e.preventDefault();
        handlePrevGroupRef.current();
      } else if (e.key === 'ArrowRight' || e.key === 'Enter' || e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        handleNextGroupRef.current();
      }
    };

    window.addEventListener('keydown', handleExamKeyDown);
    return () => window.removeEventListener('keydown', handleExamKeyDown);
  }, [activeTestId, currentIndex, questions, overallAudio, isPlayingAudio, audioDuration]);

  const _handleSpeedChange = (spd: number) => {
    setPlaybackSpeed(spd);
    if (audioRef.current) {
      audioRef.current.playbackRate = spd;
    }
  };



  const handleSubmitTest = async () => {
    if (!activeTestId || examSubmittingRef.current) return;
    if (!navigator.onLine) {
      setSubmitQueued(true);
      setSubmitError('Bài thi sẽ được gửi khi kết nối trở lại.');
      setIsSubmitModalOpen(true);
      return;
    }
    examSubmittingRef.current = true;
    setSubmitQueued(true);
    setSubmitError('');
    setIsSubmitting(true);

    try {
      const totalTimeLimit = examDuration.current;
      const timeSpent = Math.max(0, totalTimeLimit - timeLeft);
      const clientAttemptId = examSubmissionRef.current ??= createClientAttemptId();
      const res = await api.submitTest(activeTestId, {
        user_answers: answers,
        time_spent_seconds: timeSpent,
        mode: examMode,
        target_part: targetPart,
        question_ids: questions.map(q => q.id),
        client_attempt_id: clientAttemptId,
      });
      if (!res || typeof res !== 'object') throw new Error('Máy chủ chưa trả kết quả bài thi.');
      setSubmitQueued(false);
      removeInProgressRecord(activeTestId);
      if (examSubmissionRef.current !== clientAttemptId) return;
      setIsSubmitModalOpen(false);
      setAiReviewData(null);
      setAiReviewError(null);
      setQuestionAiExplainMap({});
      setQuestionAiErrorMap({});
      setTestResult(res);
      if (audioRef.current) audioRef.current.pause();

      // Record each question into historyStore
      if (res && res.review_answers && Array.isArray(res.review_answers)) {
        res.review_answers.forEach((ans: any, idx: number) => {
          const qObj = questions[idx] || {};
          const qId = qObj.id || ans.question_id || `sim-${activeTestId}-q${ans.question_number || idx + 1}`;
          const altId = `${activeTestId}_${ans.question_number || idx + 1}`;
          if (ans.is_correct) {
            historyStore.markQuestionCorrect(qId, {
              testId: activeTestId,
              questionNumber: ans.question_number || idx + 1,
              part: ans.part || qObj.part || 1,
              section: (ans.part || qObj.part || 1) <= 4 ? 'listening' : 'reading',
              questionText: ans.question_text || qObj.question_text || '',
              selectedOption: ans.user_answer,
              correctOption: ans.correct_answer,
            }, false);
            if (altId !== qId) {
              historyStore.markQuestionCorrect(altId, undefined, false);
            }
          } else {
            historyStore.markQuestionIncorrect(qId, {
              testId: activeTestId,
              questionNumber: ans.question_number || idx + 1,
              part: ans.part || qObj.part || 1,
              section: (ans.part || qObj.part || 1) <= 4 ? 'listening' : 'reading',
              questionText: ans.question_text || qObj.question_text || '',
              selectedOption: ans.user_answer,
              correctOption: ans.correct_answer,
            }, false);
          }
        });
      }

      const newAttemptRec: TestHistoryRecord = {
        id: res.attempt_id || `attempt-${Date.now()}`,
        testId: activeTestId,
        testTitle: testTitle,
        testType: tests.find((t) => t.id === activeTestId || t.test_id === activeTestId)?.test_type || 'lr_full',
        mode: examMode,
        targetPart: targetPart,
        totalScore: res.total_score ?? (res.sw_score ?? 0),
        listeningScore: res.listening_score,
        readingScore: res.reading_score,
        listeningCorrect: res.listening_correct,
        readingCorrect: res.reading_correct,
        totalCorrect: res.total_correct ?? (res.listening_correct ? parseInt(res.listening_correct) + (res.reading_correct ? parseInt(res.reading_correct) : 0) : 0),
        totalQuestions: questions.length || 200,
        accuracy: res.accuracy ?? Math.round(((res.total_correct || 0) / Math.max(1, questions.length)) * 100),
        timeSpentSeconds: timeSpent,
        completedAt: new Date().toISOString(),
        reviewAnswers: res.review_answers || []
      };
      historyStore.saveTestAttempt(newAttemptRec);
      setTestHistoryList(historyStore.getTestAttempts());
      setQuestionHistoryList(historyStore.getQuestionAttempts());

      // 1 attempt counts if it is 200 questions (full), 100 listening, 100 reading, or SW test
      const isEligibleExamAttempt =
        examMode === 'full' ||
        examMode === 'listening' ||
        examMode === 'reading' ||
        questions.length >= 100 ||
        tests.find((t) => t.id === activeTestId || t.test_id === activeTestId)?.test_type === 'sw_speaking' ||
        tests.find((t) => t.id === activeTestId || t.test_id === activeTestId)?.test_type === 'sw_writing';

      if (isEligibleExamAttempt) {
        saveHistoryRecord({
          testId: activeTestId,
          testTitle: testTitle,
          score: res.total_score ?? (res.sw_score ?? 0),
          listeningScore: res.listening_score,
          readingScore: res.reading_score,
          completedAt: new Date().toISOString(),
          timeSpentSeconds: timeSpent,
        });
      }

      triggerAcademicConfetti({ particleCount: 42, spread: 60, origin: { y: 0.6 } });
      try {
        localStorage.removeItem(getScopedTestKey(ACTIVE_EXAM_STORAGE_KEY, user?.id));
      } catch {}
    } catch (error) {
      if (navigator.onLine && !(error && typeof error === 'object' && 'isNetworkError' in error && error.isNetworkError)) setSubmitQueued(false);
      setSubmitError(error instanceof Error ? error.message : 'Không thể lưu bài thi. Vui lòng thử lại.');
      setIsSubmitModalOpen(true);
    } finally {
      examSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  useEffect(() => {
    handleSubmitTestRef.current = handleSubmitTest;
  });

  const retriedQueuedExam = useRef(false);
  useEffect(() => {
    if (!submitQueued || !activeTestId || testResult) {
      retriedQueuedExam.current = false;
      return;
    }
    const retry = () => { if (navigator.onLine) handleSubmitTestRef.current(); };
    if (!offline && !retriedQueuedExam.current) {
      retriedQueuedExam.current = true;
      retry();
    }
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [submitQueued, activeTestId, testResult, offline]);

  const handleExitExam = useCallback(() => {
    setAiReviewData(null);
    setAiReviewError(null);
    // 1. Update in-progress record so user work is preserved in catalog
    if (activeTestId && questions.length > 0 && !testResult) {
      updateInProgressRecord({
        testId: activeTestId,
        testTitle,
        startedAt: inProgressMap[activeTestId]?.startedAt || new Date().toISOString(),
        answeredCount: Object.keys(answers).length,
        totalQuestions: questions.length,
        answers,
        timeLeft,
        mode: examMode,
        targetPart,
      });
    }

    // 2. CRUCIAL: Remove the active exam session from localStorage
    // This prevents the exam from auto-opening questions when user visits /mock-tests or clicks the tab
    try {
      localStorage.removeItem(getScopedTestKey(ACTIVE_EXAM_STORAGE_KEY, user?.id));
    } catch {}

    // 3. Pause & reset audio & auto-advance
    if (examAudioRef.current) {
      examAudioRef.current.pause();
    }
    setIsExamAudioPlaying(false);
    setAutoAdvanceSecondsLeft(null);

    // 4. Reset component state back to catalog
    setActiveTestId(null);
    examSubmissionRef.current = null;
    setSubmitQueued(false);
    setPracticeSession(null);
    setTestResult(null);
    setSelectedTestForModal(null);
    setPartModalTest(null);
    setHasCompletedListening(false);

    // 5. Turn off focus mode
    onExamActiveChange?.(false);

    // 6. Clean URL search parameters back to pathname (e.g. /mock-tests)
    try {
      if (typeof window !== 'undefined') {
        const pathname = window.location.pathname;
        const cleanUrl = getMockTestRoute(pathname)?.catalogPath || pathname || '/mock-tests';
        window.history.replaceState(window.history.state, '', cleanUrl);
      }
    } catch {}
  }, [
    inProgressMap,
    activeTestId,
    questions,
    testResult,
    testTitle,
    examMode,
    targetPart,
    user,
    answers,
    timeLeft,
    onExamActiveChange,
    updateInProgressRecord,
    user?.id,
  ]);

  const confirmExitExam = useCallback(() => {
    if (typeof window === 'undefined' || window.confirm('Bạn có chắc chắn muốn tạm dừng và thoát khỏi phòng thi? Tiến độ hiện tại sẽ được lưu lại.')) {
      handleExitExam();
    }
  }, [handleExitExam]);

  // Listen for navigation to clean /mock-tests or /tests tab (e.g., clicking 'Đề thi' in Navbar/Sidebar)
  // When user clicks the catalog tab without test params, exit any active test runner cleanly
  useEffect(() => {
    const cleanCurrent = (currentPath || '').split('?')[0].replace(/\/+$/, '').toLowerCase();
    const isMockTestsTab =
      cleanCurrent === '/mock-tests' ||
      cleanCurrent === '/practice/mock-tests' ||
      cleanCurrent === '/mock-test' ||
      cleanCurrent === '/tests' ||
      cleanCurrent === '/test';

    const hasTestParam =
      (typeof window !== 'undefined' && Boolean(new URLSearchParams(window.location.search).get('test'))) ||
      Boolean(currentPath && currentPath.includes('test='));

    if (isMockTestsTab && !hasTestParam) {
      if (activeTestId || practiceSession || testResult) {
        confirmExitExam();
      }
    }
  }, [currentPath, activeTestId, practiceSession, testResult, confirmExitExam]);

  const formatTimer = (secs: number) => {
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = Math.floor(secs % 60);
    if (h > 0) {
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    }
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  // In full/multi-part exams with listening, automatically unlock question navigation when candidate advances to Reading (Part 5+)
  useEffect(() => {
    if (activeTestId && questions.length > 0) {
      const hasListening = questions.some((q) => (q.part || 1) <= 4);
      if (!hasListening) {
        setHasCompletedListening(true);
      } else {
        const currentPart = questions[currentIndex]?.part || 1;
        if (currentPart >= 5 && !hasCompletedListening) {
          setHasCompletedListening(true);
          showToast('🎉 Đã hoàn thành phần thi Listening! Bạn đã bước sang phần thi Reading. Danh sách câu hỏi đã được mở khóa.');
        }
      }
    }
  }, [currentIndex, questions, activeTestId, hasCompletedListening, showToast]);

  // Helper to group Part 3 & Part 4 questions belonging to the same audio conversation / talk
  const getAudioGroup = useCallback((targetIndex: number) => {
    const targetQ = questions[targetIndex];
    if (!targetQ) return [];
    if (targetQ.part !== 3 && targetQ.part !== 4) {
      return [targetQ];
    }

    if ((targetQ as any).passage_id) {
      const pid = (targetQ as any).passage_id;
      let start = targetIndex;
      while (start > 0 && questions[start - 1].part === targetQ.part && (questions[start - 1] as any).passage_id === pid) {
        start--;
      }
      let end = targetIndex;
      while (end < questions.length - 1 && questions[end + 1].part === targetQ.part && (questions[end + 1] as any).passage_id === pid) {
        end++;
      }
      if (end >= start) {
        return questions.slice(start, end + 1);
      }
    }

    if (targetQ.audio_url && !isFullTapeUrl(targetQ.audio_url, overallAudio)) {
      let start = targetIndex;
      while (start > 0 && questions[start - 1].part === targetQ.part && questions[start - 1].audio_url === targetQ.audio_url) {
        start--;
      }
      let end = targetIndex;
      while (end < questions.length - 1 && questions[end + 1].part === targetQ.part && questions[end + 1].audio_url === targetQ.audio_url) {
        end++;
      }
      if (end >= start) {
        return questions.slice(start, end + 1);
      }
    }

    const partQs = questions.filter((q) => q.part === targetQ.part);
    const idxInPart = partQs.findIndex((q) => q.id === targetQ.id || q.question_number === targetQ.question_number);
    if (idxInPart >= 0) {
      const groupStartIdx = Math.floor(idxInPart / 3) * 3;
      const group = partQs.slice(groupStartIdx, groupStartIdx + 3);
      if (group.length > 0) return group;
    }

    return [targetQ];
  }, [questions, overallAudio]);

  const getPassageGroup = useCallback((targetIndex: number) => {
    const targetQ = questions[targetIndex];
    if (!targetQ) return [];
    if (targetQ.part !== 6 && targetQ.part !== 7) {
      return [targetQ];
    }

    if ((targetQ as any).passage_id) {
      const pid = (targetQ as any).passage_id;
      let start = targetIndex;
      while (
        start > 0 &&
        questions[start - 1].part === targetQ.part &&
        (questions[start - 1] as any).passage_id === pid
      ) {
        start--;
      }
      let end = targetIndex;
      while (
        end < questions.length - 1 &&
        questions[end + 1].part === targetQ.part &&
        (questions[end + 1] as any).passage_id === pid
      ) {
        end++;
      }
      if (end >= start) {
        return questions.slice(start, end + 1);
      }
    }

    if (targetQ.passage_text && targetQ.passage_text.trim().length > 0) {
      const norm = targetQ.passage_text.trim();
      let start = targetIndex;
      while (
        start > 0 &&
        questions[start - 1].part === targetQ.part &&
        questions[start - 1].passage_text &&
        questions[start - 1].passage_text!.trim() === norm
      ) {
        start--;
      }
      let end = targetIndex;
      while (
        end < questions.length - 1 &&
        questions[end + 1].part === targetQ.part &&
        questions[end + 1].passage_text &&
        questions[end + 1].passage_text!.trim() === norm
      ) {
        end++;
      }
      if (end >= start) {
        return questions.slice(start, end + 1);
      }
    }

    // Fallback for Part 6 if neither passage_id nor passage_text is shared: group 4 questions
    if (targetQ.part === 6) {
      const partQs = questions.filter((q) => q.part === 6);
      const idxInPart = partQs.findIndex((q) => q.id === targetQ.id || q.question_number === targetQ.question_number);
      if (idxInPart >= 0) {
        const groupStartIdx = Math.floor(idxInPart / 4) * 4;
        const group = partQs.slice(groupStartIdx, groupStartIdx + 4);
        if (group.length > 0) return group;
      }
    }

    return [targetQ];
  }, [questions]);

  // Unified active question group getter for all TOEIC parts
  const getActiveGroup = useCallback((targetIndex: number) => {
    const targetQ = questions[targetIndex];
    if (!targetQ) return [];
    if (targetQ.part === 3 || targetQ.part === 4) {
      return getAudioGroup(targetIndex);
    }
    if (targetQ.part === 6 || targetQ.part === 7) {
      return getPassageGroup(targetIndex);
    }
    return [targetQ];
  }, [questions, getAudioGroup, getPassageGroup]);

  const currentQ = questions[currentIndex] || null;
  const hasQuestions = questions.length > 0;
  const currentActiveGroup = useMemo(() => {
    return hasQuestions ? getActiveGroup(currentIndex) : [];
  }, [hasQuestions, currentIndex, getActiveGroup]);
  const currentAudioGroup = currentActiveGroup;

  const groupFirstIndex = useMemo(() => {
    if (!currentActiveGroup.length) return currentIndex;
    const firstQ = currentActiveGroup[0];
    const idx = questions.findIndex((q) => q === firstQ || (q.id && q.id === firstQ?.id));
    return idx >= 0 ? idx : currentIndex;
  }, [currentActiveGroup, questions, currentIndex]);

  const groupLastIndex = useMemo(() => {
    if (!currentActiveGroup.length) return currentIndex;
    const lastQ = currentActiveGroup[currentActiveGroup.length - 1];
    const idx = questions.findIndex((q) => q === lastQ || (q.id && q.id === lastQ?.id));
    return idx >= 0 ? idx : currentIndex;
  }, [currentActiveGroup, questions, currentIndex]);

  const firstQNum = useMemo(() => {
    return currentActiveGroup[0]?.question_number || (groupFirstIndex + 1);
  }, [currentActiveGroup, groupFirstIndex]);

  const lastQNum = useMemo(() => {
    return currentActiveGroup[currentActiveGroup.length - 1]?.question_number || (groupLastIndex + 1);
  }, [currentActiveGroup, groupLastIndex]);

  const handlePrevGroup = useCallback(() => {
    if (groupFirstIndex > 0) {
      const targetPrevIdx = groupFirstIndex - 1;
      const prevGroup = getActiveGroup(targetPrevIdx);
      const prevFirstQ = prevGroup[0];
      const prevFirstIdx = prevFirstQ ? questions.findIndex((q) => q === prevFirstQ || (q.id && q.id === prevFirstQ?.id)) : targetPrevIdx;
      setCurrentIndex(prevFirstIdx >= 0 ? prevFirstIdx : targetPrevIdx);
    } else {
      setCurrentIndex(0);
    }
  }, [groupFirstIndex, getActiveGroup, questions]);

  const handleNextGroup = useCallback(() => {
    if (groupLastIndex < questions.length - 1) {
      setCurrentIndex(groupLastIndex + 1);
    } else {
      setCurrentIndex(questions.length - 1);
    }
  }, [groupLastIndex, questions.length]);

  useEffect(() => {
    handlePrevGroupRef.current = handlePrevGroup;
    handleNextGroupRef.current = handleNextGroup;
  });

  const currentQPart = currentQ?.part;
  const currentQAudioUrl = currentQ?.audio_url;
  const groupAudioUrl = currentAudioGroup[0]?.audio_url;

  // Active audio URL for exam mode
  const activeExamAudioUrl = useMemo(() => {
    if (currentQPart && currentQPart > 4) return null;

    if (currentQAudioUrl && !isFullTapeUrl(currentQAudioUrl, overallAudio)) {
      return currentQAudioUrl;
    }
    if (groupAudioUrl && !isFullTapeUrl(groupAudioUrl, overallAudio)) {
      return groupAudioUrl;
    }
    if (overallAudio && (!currentQPart || currentQPart <= 4)) {
      return overallAudio;
    }
    return null;
  }, [currentQAudioUrl, currentQPart, groupAudioUrl, overallAudio]);

  const lastPlayedAudioUrlRef = useRef<string | null>(null);

  // Auto-play audio when question/audio changes in exam mode (no seekbar, auto-advance)
  useEffect(() => {
    if (!activeTestId) {
      lastPlayedAudioUrlRef.current = null;
      return;
    }
    setAutoAdvanceSecondsLeft(null);

    const audioEl = examAudioRef.current;
    if (!audioEl) return;
    audioEl.volume = isExamAudioMuted ? 0 : examAudioVolume;

    if (!activeExamAudioUrl) {
      setIsExamAudioPlaying(false);
      return;
    }

    if (activeExamAudioUrl !== lastPlayedAudioUrlRef.current) {
      lastPlayedAudioUrlRef.current = activeExamAudioUrl;
      audioEl.src = activeExamAudioUrl;
      audioEl.load();
      const p = audioEl.play();
      if (p !== undefined) {
        p.then(() => setIsExamAudioPlaying(true)).catch(() => setIsExamAudioPlaying(false));
      }
    }
  }, [activeExamAudioUrl, activeTestId, isExamAudioMuted, examAudioVolume]);

  // Audio ended: auto-advance to next question or passage group
  const handleExamAudioEnded = () => {
    setIsExamAudioPlaying(false);
    if (currentQ && currentQ.part <= 4 && groupLastIndex < questions.length - 1) {
      setAutoAdvanceSecondsLeft(3);
    }
  };

  // Countdown effect for auto-advance
  useEffect(() => {
    if (autoAdvanceSecondsLeft === null) return;
    if (autoAdvanceSecondsLeft <= 0) {
      setAutoAdvanceSecondsLeft(null);
      if (groupLastIndex < questions.length - 1) {
        handleNextGroup();
      }
      return;
    }
    const timer = setSafeTimeout(() => {
      setAutoAdvanceSecondsLeft((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);
    return () => clearSafeTimeout(timer);
  }, [autoAdvanceSecondsLeft, groupLastIndex, handleNextGroup, questions.length]);

  const handleStartPractice = useCallback(async (testId: string, selectedParts: number[], questionNumber?: string) => {
    if (!user) {
      onOpenAuth?.('login');
      return;
    }
    const targetTestObj = tests.find((t) => matchesStudyId(t.id, testId));
    if (targetTestObj?.is_vip && !user.is_vip && user.role !== 'vip' && user.role !== 'admin') {
      onOpenRBAC?.();
      return;
    }

    if (!viewedInSessionRef.current.has(testId)) {
      viewedInSessionRef.current.add(testId);
      api.recordTestView?.(testId);
      setTests((prev) =>
        prev.map((t) => (t.id === testId || t.test_id === testId ? { ...t, views: (t.views || 0) + 1 } : t))
      );
    }

    try {
      setLoading(true);
      const res = await api.getTestDetail(testId);
      if (res && res.questions) {
        let filteredQs = res.questions;
        if (selectedParts.length > 0 && selectedParts.length < 7) {
          filteredQs = res.questions.filter((q: any) => selectedParts.includes(q.part));
        }
        const initialIndex = questionNumber
          ? filteredQs.findIndex((question: { question_number: number | string }) => String(question.question_number) === questionNumber)
          : 0;
        if (initialIndex < 0) {
          alert('Không tìm thấy câu hỏi này trong phần đã chọn.');
          return;
        }
        setSelectedTestForModal(null);
        setPracticeSession({
          title: cleanBranding(res.title || targetTestObj?.title || 'Đề thi TOEIC'),
          partNumber: selectedParts[0] || 1,
          questions: filteredQs,
          passages: res.passages || [],
          testId: res.test_id || testId,
          parts: selectedParts,
          initialIndex,
        });
        onExamActiveChange?.(true);
      }
    } catch (err: any) {
      const msg = err?.statusCode || err?.isNetworkError
        ? err.message
        : 'Vui lòng kiểm tra kết nối mạng và thử lại.';
      alert('Không thể tải bài luyện tập: ' + msg);
    } finally {
      setLoading(false);
    }
  }, [user, onOpenAuth, tests, onOpenRBAC, onExamActiveChange]);


  const _handleRedoWrongQuestions = async (session: PracticeSessionRecord) => {
    if (session.wrongQuestions && session.wrongQuestions.length > 0) {
      setPracticeSession({
        title: `${cleanBranding(session.testTitle || 'Buổi luyện tập')} · Làm lại ${session.wrongQuestions.length} câu sai`,
        partNumber: session.parts[0] || 1,
        questions: session.wrongQuestions,
      });
      onExamActiveChange?.(true);
      return;
    }

    try {
      setLoading(true);
      const targetId = session.testId || (tests[0]?.id || 'study4_6852');
      const res = await api.getTestDetail(targetId);
      if (res && res.questions) {
        let pool = res.questions;
        if (session.parts && session.parts.length > 0) {
          pool = pool.filter((q: any) => session.parts.includes(q.part));
        }
        const needed = Math.max(1, session.wrongCount || 1);
        const wrongQs = pool.slice(0, needed);
        setPracticeSession({
          title: `${cleanBranding(res.title || session.testTitle)} · Làm lại ${wrongQs.length} câu sai`,
          partNumber: session.parts[0] || 1,
          questions: wrongQs,
          passages: res.passages || [],
          testId: targetId,
          parts: session.parts,
        });
        onExamActiveChange?.(true);
      }
    } catch {
      alert('Không thể tải bài làm lại.');
    } finally {
      setLoading(false);
    }
  };

  // 1. Initial URL load and popstate listener
  useEffect(() => {
    const applyDeeplinkFromUrl = async () => {
      if (typeof window === 'undefined') return;
      const parsed = parseMockTestDeeplink(window.location.search);
      const path = getMockTestRoute(window.location.pathname);
      const pathId = path?.testId;
      if (path?.part && path.questionNumber) {
        let testId: string;
        try { testId = decodeURIComponent(path.testId); } catch { return; }
        await handleStartPractice(testId, [path.part], path.questionNumber);
        return;
      }
      if (!parsed.testId && pathId) {
        try { parsed.testId = decodeURIComponent(pathId); } catch { return; }
      }

      // Tab sync
      if (
        parsed.tab === 'progress' ||
        parsed.tab === 'test_history' ||
        parsed.tab === 'question_history' ||
        parsed.tab === 'catalog'
      ) {
        setCatalogTab(parsed.tab);
      }

      // Filter sync
      if (parsed.series) {
        setSearchQuery(parsed.series);
      }
      if (parsed.q) {
        setSearchQuery(parsed.q);
      }

      // Test deeplink
      if (parsed.testId) {
        const tId = tests.find(t => matchesStudyId(t.id, parsed.testId) || matchesStudyId(t.test_id, parsed.testId))?.id
          || parsed.testId;

        // Practice mode
        if (parsed.mode === 'practice' || parsed.action === 'practice') {
          const parts = parsed.parts && parsed.parts.length > 0 ? parsed.parts : [1, 2, 3, 4, 5, 6, 7];
          await handleStartPractice(tId, parts);
          return;
        }

        const draft = user ? readMockDraft(user.id, tId) : null;
        if (draft) {
          setRecovery(draft);
          return;
        }
        if (pathId && !parsed.mode) {
          await handleStartExam(tId);
          return;
        }

        // Exam mode
        if (
          parsed.mode === 'full' ||
          parsed.mode === 'listening' ||
          parsed.mode === 'reading' ||
          parsed.mode === 'parts' ||
          parsed.mode === 'part'
        ) {
          const em = parsed.mode === 'part' ? 'parts' : parsed.mode;
          const parts = parsed.parts && parsed.parts.length > 0 ? parsed.parts : undefined;
          await handleStartExam(tId, em, parts);
          return;
        }

        // Open modal for test
        try {
          let testItem = tests.find((t) => t.id === tId || t.test_id === tId);
          if (!testItem) {
            const detail = typeof api.getTestDetail === 'function' ? await api.getTestDetail(tId) : null;
            if (detail) {
              testItem = {
                id: detail.test_id || tId,
                test_id: detail.test_id || tId,
                title: detail.title || `TOEIC Exam ${tId}`,
                total_questions: detail.total_questions || detail.questions?.length || 200,
                duration_minutes: Math.round((detail.duration_seconds || 7200) / 60),
                difficulty: detail.difficulty || 'Medium',
                test_type: detail.test_type || 'lr_full',
                attempts: detail.attempts || 0,
                is_vip: detail.is_vip || false,
                has_audio: detail.has_audio ?? true,
                has_image: detail.has_image ?? true,
              } as TestItem;
            }
          }
          if (testItem) {
            setSelectedTestForModal(testItem);
            if ((parsed as any).tab === 'practice' || (parsed as any).action === 'practice') {
              setModalModeTab('practice');
            } else {
              setModalModeTab('exam');
            }
            if (parsed.parts && parsed.parts.length > 0) {
              setPracticeSelectedParts(parsed.parts);
              setExamSelectedParts(parsed.parts);
            }
          }
        } catch (e) {
          console.warn('Failed to resolve test from URL deeplink', e);
        }
      }
    };

    const loadDeeplink = () => {
      const request = applyDeeplinkFromUrl();
      pendingDeeplinkRef.current = request;
      const finish = () => {
        if (pendingDeeplinkRef.current === request) pendingDeeplinkRef.current = null;
      };
      void request.then(finish, finish);
    };

    if (!deeplinkInitializedRef.current) {
      deeplinkInitializedRef.current = true;
      loadDeeplink();
    }

    window.addEventListener('popstate', loadDeeplink);
    return () => window.removeEventListener('popstate', loadDeeplink);
  }, [tests, handleStartExam, handleStartPractice, user]);

  // 2. Synchronize active state back into URL (two-way sync)
  useEffect(() => {
    if (typeof window === 'undefined' || !deeplinkInitializedRef.current ||
      pendingDeeplinkRef.current || recovery || getMockTestRoute(window.location.pathname)?.questionNumber) return;
    try {
      let targetSearch = '';

      if (practiceSession?.testId) {
        const parts = practiceSession.parts && practiceSession.parts.length > 0 ? practiceSession.parts : [practiceSession.partNumber];
        targetSearch = buildMockTestDeeplink('', {
          testId: practiceSession.testId,
          mode: 'practice',
          parts,
        }).split('?')[1] || '';
      } else if (activeTestId) {
        targetSearch = buildMockTestDeeplink('', {
          testId: activeTestId,
          mode: examMode,
          parts: activeExamParts.length > 0 ? activeExamParts : targetPart ? [targetPart] : undefined,
        }).split('?')[1] || '';
      } else if (selectedTestForModal?.id) {
        targetSearch = buildMockTestDeeplink('', {
          testId: selectedTestForModal.id,
          tab: modalModeTab,
        }).split('?')[1] || '';
      } else if (catalogTab && catalogTab !== 'catalog') {
        targetSearch = `tab=${catalogTab}`;
      }

      const currentSearch = window.location.search.replace(/^\?/, '');
      if (targetSearch !== currentSearch) {
        const newUrl = targetSearch
          ? `${window.location.pathname}?${targetSearch}`
          : window.location.pathname;
        window.history.replaceState({}, '', newUrl);
      }
    } catch {
      // Ignore URL sync errors in restricted environments
    }
  }, [
    practiceSession,
    activeTestId,
    examMode,
    activeExamParts,
    targetPart,
    selectedTestForModal,
    modalModeTab,
    catalogTab,
    recovery,
  ]);


  const _partStatsList = useMemo(() => {
    return [
      { part: 1, title: 'Part 1', icon: Headphones, correct: 18, total: 24, percent: 75 },
      {
        part: 2,
        title: 'Part 2',
        icon: Headphones,
        correct: progressPartFilter === 2 ? 42 : 52,
        total: progressPartFilter === 2 ? 66 : 100,
        percent: progressPartFilter === 2 ? 64 : 52,
      },
      { part: 3, title: 'Part 3', icon: Headphones, correct: 1, total: 3, percent: 33 },
      { part: 4, title: 'Part 4', icon: Headphones, correct: 15, total: 25, percent: 60 },
      { part: 5, title: 'Part 5', icon: BookOpen, correct: 24, total: 30, percent: 80 },
      { part: 6, title: 'Part 6', icon: BookOpen, correct: 10, total: 16, percent: 62 },
      { part: 7, title: 'Part 7', icon: BookOpen, correct: 36, total: 54, percent: 67 },
    ];
  }, [progressPartFilter]);

  const _filteredSessions = useMemo(() => {
    if (progressPartFilter === 'all') return _practiceSessions;
    return _practiceSessions.filter((s: any) => s.parts.includes(progressPartFilter));
  }, [_practiceSessions, progressPartFilter]);

  const _isPart3or4 = currentQ && (currentQ.part === 3 || currentQ.part === 4);
  const currentPassageGroup = currentQ ? getPassageGroup(currentIndex) : [];
  const _isPart6or7Group =
    currentQ &&
    (currentQ.part === 6 || currentQ.part === 7) &&
    (currentPassageGroup.length > 1 || (currentQ.passage_text && currentQ.passage_text.trim().length > 0));
  const answeredCount = Object.keys(answers).length;
  const flaggedCount = Object.values(flagged).filter(Boolean).length;

  const filteredTests = useMemo(() => {
    return tests
      .filter((t) => {
        const stats = getTestStats(t.id);

        if (selectedCategory === 'full_test') {
          if (t.test_type !== 'lr_full' || t.total_questions < 200) return false;
        } else if (selectedCategory === 'listening') {
          const hasListening = t.test_type === 'lr_full' || t.sections?.some((s) => s.toLowerCase().includes('listening'));
          if (!hasListening) return false;
        } else if (selectedCategory === 'reading') {
          const hasReading = t.test_type === 'lr_full' || t.sections?.some((s) => s.toLowerCase().includes('reading'));
          if (!hasReading) return false;
        } else if (selectedCategory === 'sw') {
          if (t.test_type !== 'sw_speaking' && t.test_type !== 'sw_writing') return false;
        } else if (selectedCategory === 'part') {
          if (selectedPart !== 'all') {
            const hasPart = t.parts?.includes(selectedPart) || (t.test_type === 'lr_full' && selectedPart >= 1 && selectedPart <= 7);
            if (!hasPart) return false;
          }
        }

        if (selectedPart !== 'all') {
          const hasPart = t.parts?.includes(selectedPart) || (t.test_type === 'lr_full' && selectedPart >= 1 && selectedPart <= 7);
          if (!hasPart) return false;
        }

        if (selectedDifficulty !== 'all') {
          if (t.difficulty.toLowerCase() !== selectedDifficulty.toLowerCase()) return false;
        }

        if (selectedQuestionCount === 'under_50' && t.total_questions >= 50) return false;
        if (selectedQuestionCount === '50_to_100' && (t.total_questions < 50 || t.total_questions > 100)) return false;
        if (selectedQuestionCount === '200' && t.total_questions < 200) return false;

        if (selectedDuration === 'under_45' && t.duration_minutes >= 45) return false;
        if (selectedDuration === '45_to_75' && (t.duration_minutes < 45 || t.duration_minutes > 75)) return false;
        if (selectedDuration === '120' && t.duration_minutes < 120) return false;

        if (selectedStatus === 'completed' && !stats.isCompleted) return false;
        if (selectedStatus === 'in_progress' && !stats.isInProgress) return false;
        if (selectedStatus === 'unattempted' && !stats.isUnattempted) return false;

        if (selectedRecentScore !== 'all' && !matchesScore(stats.recentScore, selectedRecentScore)) return false;
        if (selectedHighestScore !== 'all' && !matchesScore(stats.highestScore, selectedHighestScore)) return false;

        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase().trim();
          const matchesTitle = t.title.toLowerCase().includes(q);
          const matchesCode = t.id.toLowerCase().includes(q) || (t.test_id && t.test_id.toLowerCase().includes(q));
          const matchesTopic = t.topic && t.topic.toLowerCase().includes(q);
          const matchesDiff = t.difficulty.toLowerCase().includes(q);

          let matchesPartKeyword = false;
          for (let p = 1; p <= 7; p++) {
            if (q.includes(`part ${p}`) || q.includes(`part${p}`) || q.includes(`p${p}`)) {
              if (t.parts?.includes(p) || t.test_type === 'lr_full') {
                matchesPartKeyword = true;
                break;
              }
            }
          }
          if (q.includes('listening') && (t.test_type === 'lr_full' || t.sections?.some((s) => s.toLowerCase().includes('listening')))) {
            matchesPartKeyword = true;
          }
          if (q.includes('reading') && (t.test_type === 'lr_full' || t.sections?.some((s) => s.toLowerCase().includes('reading')))) {
            matchesPartKeyword = true;
          }

          if (!matchesTitle && !matchesCode && !matchesTopic && !matchesDiff && !matchesPartKeyword) {
            return false;
          }
        }

        return true;
      })
      .sort((a, b) => {
        const statsA = getTestStats(a.id);
        const statsB = getTestStats(b.id);

        if (sortBy === 'name_asc') {
          return a.title.localeCompare(b.title, 'vi', { numeric: true, sensitivity: 'base' });
        }
        if (sortBy === 'name_desc') {
          return b.title.localeCompare(a.title, 'vi', { numeric: true, sensitivity: 'base' });
        }
        if (sortBy === 'newest') {
          if (b.year !== a.year) return b.year - a.year;
          return b.id.localeCompare(a.id);
        }
        if (sortBy === 'oldest') {
          if (a.year !== b.year) return a.year - b.year;
          return a.id.localeCompare(b.id);
        }
        if (sortBy === 'popular') {
          return b.attempts - a.attempts;
        }
        if (sortBy === 'highest_score') {
          const sA = statsA.highestScore ?? -1;
          const sB = statsB.highestScore ?? -1;
          return sB - sA;
        }
        if (sortBy === 'unattempted') {
          return (statsB.isUnattempted ? 1 : 0) - (statsA.isUnattempted ? 1 : 0);
        }
        if (sortBy === 'in_progress') {
          return (statsB.isInProgress ? 1 : 0) - (statsA.isInProgress ? 1 : 0);
        }
        return 0;
      });
  }, [
    tests,
    selectedCategory,
    selectedPart,
    selectedDifficulty,
    selectedQuestionCount,
    selectedDuration,
    selectedStatus,
    selectedRecentScore,
    selectedHighestScore,
    searchQuery,
    sortBy,
    getTestStats,
  ]);

  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (selectedCategory !== 'all') count++;
    if (selectedPart !== 'all') count++;
    if (selectedDifficulty !== 'all') count++;
    if (selectedQuestionCount !== 'all') count++;
    if (selectedDuration !== 'all') count++;
    if (selectedStatus !== 'all') count++;
    if (selectedRecentScore !== 'all') count++;
    if (selectedHighestScore !== 'all') count++;
    if (searchQuery.trim() !== '') count++;
    if (sortBy !== 'name_asc') count++;
    return count;
  }, [
    selectedCategory,
    selectedPart,
    selectedDifficulty,
    selectedQuestionCount,
    selectedDuration,
    selectedStatus,
    selectedRecentScore,
    selectedHighestScore,
    searchQuery,
    sortBy,
  ]);

  const handleResetFilters = () => {
    setSelectedCategory('all');
    setSelectedPart('all');
    setSelectedDifficulty('all');
    setSelectedQuestionCount('all');
    setSelectedDuration('all');
    setSelectedStatus('all');
    setSelectedRecentScore('all');
    setSelectedHighestScore('all');
    setSearchQuery('');
    setSortBy('name_asc');
  };

  const _completedCountTotal = userHistory.length;
  const _inProgressCountTotal = Object.keys(inProgressMap).length;
  const _bestScoreTotal = userHistory.length > 0 ? Math.max(...userHistory.map((h) => h.score)) : 0;

  const filteredTestHistory = useMemo(() => {
    return testHistoryList
      .filter((item) => {
        if (historyModeFilter !== 'all' && item.mode !== historyModeFilter) return false;
        if (historySearchQuery) {
          const q = historySearchQuery.toLowerCase();
          return (item.testTitle && item.testTitle.toLowerCase().includes(q)) || (item.testId && item.testId.toLowerCase().includes(q));
        }
        return true;
      })
      .sort((a, b) => {
        if (historySortBy === 'score_high') return (Number(b.totalScore) || 0) - (Number(a.totalScore) || 0);
        if (historySortBy === 'score_low') return (Number(a.totalScore) || 0) - (Number(b.totalScore) || 0);
        const timeA = a.completedAt ? new Date(a.completedAt).getTime() : 0;
        const timeB = b.completedAt ? new Date(b.completedAt).getTime() : 0;
        return (isNaN(timeB) ? 0 : timeB) - (isNaN(timeA) ? 0 : timeA);
      });
  }, [testHistoryList, historyModeFilter, historySearchQuery, historySortBy]);

  const filteredQuestionHistory = useMemo(() => {
    return questionHistoryList.filter((item) => {
      if (qHistoryStatusFilter === 'correct' && !item.isCorrect) return false;
      if (qHistoryStatusFilter === 'wrong' && item.isCorrect) return false;
      if (qHistoryPartFilter !== 'all' && item.part !== qHistoryPartFilter) return false;
      if (qHistorySearch) {
        const q = qHistorySearch.toLowerCase();
        return (
          (item.questionText && item.questionText.toLowerCase().includes(q)) ||
          (item.questionId && String(item.questionId).toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [questionHistoryList, qHistoryStatusFilter, qHistoryPartFilter, qHistorySearch]);

  const testsPagination = usePagination<TestItem>({
    data: filteredTests,
    initialPageSize: 9,
      });

  const testHistoryPagination = usePagination<TestHistoryRecord>({
    data: filteredTestHistory,
    initialPageSize: 10,
      });

  const qHistoryPagination = usePagination<QuestionHistoryRecord>({
    data: filteredQuestionHistory,
    initialPageSize: 15,
      });

  useEffect(() => {
    testsPagination.resetPage();
  }, [searchQuery, selectedCategory, selectedPart, selectedDifficulty, sortBy]);

  useEffect(() => {
    testHistoryPagination.resetPage();
  }, [historySearchQuery, historyModeFilter, historySortBy]);

  useEffect(() => {
    qHistoryPagination.resetPage();
  }, [qHistorySearch, qHistoryPartFilter, qHistoryStatusFilter]);

  // 1. Result View
  if (recovery) {
    return <StudyDraftRecovery answered={Object.values(recovery.answers ?? {}).filter(Boolean).length}
      total={recovery.questions.length} remainingSeconds={recovery.timeLeft}
      onResume={() => openRecoveredExam(recovery, false)} onRestart={() => openRecoveredExam(recovery, true)} />;
  }

  if (testResult) {
    return (
      <div className="min-h-screen bg-slate-50 py-8">
        <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
          <div className="bg-gradient-to-r from-blue-700 via-indigo-700 to-blue-900 rounded-xl p-6 sm:p-8 text-white shadow-xl">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-bold bg-white/20 text-white backdrop-blur-xs">
                    <Award className="w-3.5 h-3.5" /> Báo Cáo Điểm Thi Thử Chuẩn ETS
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate('/leaderboard')}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-black bg-amber-400 hover:bg-amber-300 text-slate-950 shadow-md transition-colors cursor-pointer"
                  >
                    <Trophy className="w-3.5 h-3.5 fill-slate-950" />
                    Xem vị trí trên BXH
                  </button>
                </div>
                <h1 className="text-2xl sm:text-3xl font-black mt-2">{testTitle}</h1>
                <p className="text-xs text-blue-100 mt-1">
                  Thời gian làm bài: {testResult.time_spent_minutes} phút | Tổng {questions.length || 200} câu hỏi
                </p>
              </div>

              <div className="flex items-center gap-4 bg-white/10 p-4 rounded-xl border border-white/20 backdrop-blur-xs">
                <div className="text-center px-2">
                  <div className="text-3xl sm:text-4xl font-black text-amber-300">
                    {testResult.total_score ?? testResult.sw_score ?? 0}
                  </div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-blue-100">
                    Tổng điểm ETS
                  </div>
                </div>
                <div className="h-10 w-px bg-white/20" />
                <div className="text-center px-1">
                  <div className="text-lg sm:text-xl font-bold tabular-nums">{testResult.listening_score ?? '-'}</div>
                  <div className="text-[10px] text-blue-200">Listening</div>
                </div>
                <div className="h-10 w-px bg-white/20" />
                <div className="text-center px-1">
                  <div className="text-lg sm:text-xl font-bold tabular-nums">{testResult.reading_score ?? '-'}</div>
                  <div className="text-[10px] text-blue-200">Reading</div>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-blue-50 border border-blue-200 rounded-xl p-5 flex items-start gap-4">
            <Sparkles className="w-6 h-6 text-[#1E3A8A] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h4 className="text-xs font-bold uppercase tracking-wider text-blue-800">
                Tổng kết nhanh kết quả bài thi
              </h4>
              <p className="text-xs sm:text-sm text-blue-900 leading-relaxed">
                {testResult.ai_recommendation ||
                  'Bạn đã hoàn thành tốt bài thi thử. Hãy tập trung cải thiện các phần câu hỏi chưa đạt độ chính xác cao.'}
              </p>
            </div>
          </div>

          {/* AI Deep Post-Exam Diagnosis & Remedial Practice */}
          {testResult.attempt_id && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-5 space-y-4 shadow-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-[#0F766E]" />
                    <span>Mổ xẻ bài thi bằng AI & Bộ câu luyện bù</span>
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Phân tích nguyên nhân mất điểm theo Part, dấu hiệu hụt thời gian và trích xuất câu luyện bù trúng điểm yếu.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleFetchAIReview(Boolean(aiReviewData))}
                  disabled={aiReviewLoading}
                  className="px-4 py-2.5 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white btn-primary-elevated btn-tactile active:scale-[0.98] text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                >
                  <Sparkles className={`w-3.5 h-3.5 ${aiReviewLoading ? 'animate-spin' : ''}`} />
                  <span>
                    {aiReviewLoading
                      ? 'Đang phân tích AI...'
                      : aiReviewData
                        ? 'Phân tích lại'
                        : 'AI Mổ xẻ bài thi & Đề xuất luyện bù'}
                  </span>
                </button>
              </div>

              {aiReviewError && (
                <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                  {aiReviewError}
                </div>
              )}

              {aiReviewData && (
                <div className="space-y-4 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border ${
                      aiReviewData.ai_used
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                        : 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                    }`}>
                      {aiReviewData.ai_used
                        ? `Phân tích bởi ${aiReviewData.provider || 'AI'} • ${aiReviewData.model || 'AI'}`
                        : 'Chế độ dự phòng (AI Pool chưa khả dụng)'}
                    </span>
                    {!aiReviewData.ai_used && aiReviewData.fallback_reason && (
                      <span className="text-[11px] text-amber-700 dark:text-amber-300">
                        Lý do: {aiReviewData.fallback_reason}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-1">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#1E3A8A] dark:text-blue-300 block">
                        Chẩn đoán tổng quan
                      </span>
                      <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">{aiReviewData.summary_vi}</p>
                    </div>
                    <div className="p-3.5 rounded-lg bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800 space-y-1">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#0F766E] dark:text-teal-300 block">
                        Chiến lược phân bổ thời gian
                      </span>
                      <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">{aiReviewData.time_strategy_vi}</p>
                    </div>
                  </div>

                  {Array.isArray(aiReviewData.top_weaknesses) && aiReviewData.top_weaknesses.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {aiReviewData.top_weaknesses.map((w: any, idx: number) => (
                        <div key={idx} className="p-3 rounded-lg bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/60 space-y-1">
                          <div className="text-xs font-bold text-amber-900 dark:text-amber-300">{w.title}</div>
                          <div className="text-[11px] text-slate-600 dark:text-slate-300">{w.detail}</div>
                          {w.action && <div className="text-[11px] font-semibold text-[#1E3A8A] dark:text-blue-300 pt-0.5">→ {w.action}</div>}
                        </div>
                      ))}
                    </div>
                  )}

                  {Array.isArray(aiReviewData.next_7_days_plan) && aiReviewData.next_7_days_plan.length > 0 && (
                    <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1.5">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 block">
                        Kế hoạch 7 ngày kế tiếp
                      </span>
                      <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-200 list-disc pl-4">
                        {aiReviewData.next_7_days_plan.map((step: string, i: number) => (
                          <li key={i}>{step}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {Array.isArray(aiReviewData.remedial_questions) && aiReviewData.remedial_questions.length > 0 && (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-lg bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800">
                      <div className="text-xs text-blue-900 dark:text-blue-200">
                        Đã lọc sẵn <strong>{aiReviewData.remedial_questions.length} câu hỏi luyện bù</strong> thuộc các phần yếu nhất (
                        {(aiReviewData.weak_parts || []).map((p: number) => `Part ${p}`).join(', ')}).
                      </div>
                      <button
                        type="button"
                        onClick={handleStartRemedialPractice}
                        className="px-4 py-2 rounded-lg bg-[#0F766E] hover:bg-[#0D5F59] text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0"
                      >
                        <Target className="w-3.5 h-3.5" />
                        <span>Luyện bù {aiReviewData.remedial_questions.length} câu yếu ngay</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {testResult.part_breakdown && (
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
              {Object.entries(testResult.part_breakdown || {}).map(([key, item]: [string, any]) => (
                <div key={key} className="bg-white p-3.5 rounded-lg border border-slate-200 shadow-xs text-center space-y-1">
                  <div className="text-xs font-bold text-slate-500">Part {item.part}</div>
                  <div className="text-base font-black text-slate-900">{item.accuracy}%</div>
                  <div className="text-[11px] text-slate-400">
                    {item.correct}/{item.total} câu
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
              <h3 className="text-lg font-bold text-slate-900">Chi tiết đáp án & Giải thích</h3>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setReviewFilter('all')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    reviewFilter === 'all' ? 'bg-[#1E3A8A] text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  Tất cả ({testResult.review_answers?.length || 0})
                </button>
                <button
                  onClick={() => setReviewFilter('incorrect')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    reviewFilter === 'incorrect' ? 'bg-rose-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  Chỉ câu sai ({testResult.review_answers?.filter((q: any) => !q.is_correct).length || 0})
                </button>
              </div>
            </div>

            <div className="space-y-4">
              {/* Overall Full Listening Audio Player in Review Mode (Only for Full Mock Exam) */}
              {(testResult.overall_audio || overallAudio) && examMode === 'full' && (
                <div className="p-4 sm:p-5 bg-gradient-to-r from-slate-900 to-indigo-950 text-white rounded-xl space-y-3 shadow-sm border border-slate-800">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-blue-500/20 text-blue-400 flex items-center justify-center font-bold shrink-0">
                        <Headphones className="w-4 h-4" />
                      </div>
                      <div>
                        <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                          Băng Nghe Toàn Bộ Bài Thi (Full Listening Tape)
                        </h4>
                        <p className="text-[11px] text-slate-400">
                          Nghe lại toàn bộ bài nghe chuẩn phòng thi ETS (Parts 1–4)
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] font-bold text-blue-300 bg-blue-500/20 border border-blue-400/30 px-2.5 py-0.5 rounded-md w-fit">
                      Full Listening Track
                    </span>
                  </div>
                  <div className="bg-white/10 rounded-xl p-2 border border-white/10">
                    <AudioPlayer src={testResult.overall_audio || overallAudio} />
                  </div>
                </div>
              )}

              {testResult.review_answers
                ?.filter((q: any) => (reviewFilter === 'incorrect' ? !q.is_correct : true))
                .map((q: any, idx: number) => (
                  <div
                    key={idx}
                    className={`p-4 rounded-xl border transition-all space-y-3 ${
                      q.is_correct ? 'bg-emerald-50/40 border-emerald-200' : 'bg-rose-50/40 border-rose-200'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-slate-900 text-white">
                          Câu {q.question_number}
                        </span>
                        <span className="text-xs font-semibold text-slate-500">Part {q.part}</span>
                      </div>
                      <span
                        className={`text-xs font-bold px-2.5 py-0.5 rounded-md ${
                          q.is_correct ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {q.is_correct ? 'Đúng' : 'Chưa đúng'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 sm:gap-4 text-xs pt-1">
                      <div className="flex items-center gap-2 px-3.5 py-1 rounded-xl bg-slate-50 border border-slate-200 shadow-2xs whitespace-nowrap shrink-0">
                        <span className="text-slate-500 font-medium">Bạn chọn:</span>
                        <strong className={q.is_correct ? 'text-emerald-700 font-bold' : 'text-rose-700 font-bold'}>
                          {q.user_choice || 'Chưa trả lời'}
                        </strong>
                      </div>
                      <div className="flex items-center gap-2 px-3.5 py-1 rounded-xl bg-blue-50/80 border border-blue-200/80 shadow-2xs whitespace-nowrap shrink-0">
                        <span className="text-blue-700 font-medium">Đáp án đúng:</span>
                        <strong className="text-blue-900 font-bold">{q.correct_answer}</strong>
                      </div>
                    </div>

                    {(() => {
                      const hasMediaOrPassage = !!(q.image_url || q.part === 1 || q.passage_text);

                      const mediaCol = (
                        <div className="space-y-3">
                          {q.audio_url && q.part <= 4 && !isFullTapeUrl(q.audio_url, testResult.overall_audio || overallAudio) && (
                            <div className="p-2.5 bg-white rounded-xl border border-slate-200 shadow-2xs">
                              <AudioPlayer src={q.audio_url} compact={true} />
                            </div>
                          )}

                          {q.passage_text && (() => {
                            const isPart7 = q.part === 7;
                            const docs = isPart7 ? splitMultiPassage(q.passage_text) : [q.passage_text];
                            const isMulti = isPart7 && docs.length > 1;

                            if (isMulti) {
                              return (
                                <div className="space-y-2">
                                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#1E3A8A]">
                                    <BookOpen className="w-3.5 h-3.5" />
                                    <span>
                                      {docs.length === 2
                                        ? 'Đoạn văn kép (Double Passage · 2 văn bản)'
                                        : `Đoạn văn ba (Triple Passage · ${docs.length} văn bản)`}
                                    </span>
                                  </div>
                                  <div className="space-y-3 max-h-[360px] overflow-y-auto">
                                    {docs.map((doc, idx) => {
                                      const meta = inferDocumentMeta(doc, idx + 1);
                                      const hasHtml = /<[a-z][\s\S]*>/i.test(doc);
                                      return (
                                        <div key={idx} className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
                                          <div className="bg-slate-100/70 px-3 py-1.5 border-b border-slate-200/80 flex items-center justify-between">
                                            <div className="flex items-center gap-2">
                                              <span className="inline-flex items-center justify-center w-4 h-4 rounded bg-[#1E3A8A] text-white font-bold text-[10px]">
                                                {idx + 1}
                                              </span>
                                              <span className="text-xs font-bold text-slate-800">{meta.title}</span>
                                            </div>
                                            {meta.badge && (
                                              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-blue-50 text-[#1E3A8A]">
                                                {meta.badge}
                                              </span>
                                            )}
                                          </div>
                                          <div className="p-3 text-xs text-slate-800 leading-relaxed font-serif">
                                            {hasHtml ? (
                                              <div
                                                className="prose prose-sm max-w-none text-slate-800 space-y-2 [&_p]:mb-2 font-serif"
                                                dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(doc) }}
                                              />
                                            ) : (
                                              <div className="whitespace-pre-line">{doc}</div>
                                            )}
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            }

                            return (
                              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200/80 text-xs text-slate-800 leading-relaxed max-h-[360px] overflow-y-auto font-serif">
                                {/<[a-z][\s\S]*>/i.test(q.passage_text) ? (
                                  <div
                                    className="prose prose-sm max-w-none text-slate-800 space-y-2 [&_p]:mb-2 [&_table]:block [&_table]:max-w-full [&_table]:overflow-x-auto [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-slate-300 [&_td]:p-2 [&_th]:border [&_th]:border-slate-300 [&_th]:p-2 [&_th]:bg-slate-100 [&_th]:font-bold font-serif"
                                    dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(q.passage_text) }}
                                  />
                                ) : (
                                  <div className="whitespace-pre-line">{q.passage_text}</div>
                                )}
                              </div>
                            );
                          })()}

                          {(q.image_url || q.part === 1) && (
                            <div className="rounded-xl border border-slate-200 bg-slate-50/40 p-2 flex justify-center">
                              <QuestionImage
                                src={q.image_url}
                                alt={`Câu hỏi ${q.question_number}`}
                                part={q.part}
                                questionNumber={q.question_number}
                                maxHeight="max-h-[180px] sm:max-h-[280px] md:max-h-[420px] lg:max-h-[580px]"
                                className="w-full flex justify-center my-0 border-0 bg-transparent p-0"
                              />
                            </div>
                          )}
                        </div>
                      );

                      const questionCol = (
                        <div className="space-y-3">
                          {!hasMediaOrPassage && q.audio_url && q.part <= 4 && !isFullTapeUrl(q.audio_url, testResult.overall_audio || overallAudio) && (
                            <div className="p-2.5 bg-white rounded-xl border border-slate-200 shadow-2xs">
                              <AudioPlayer src={q.audio_url} compact={true} />
                            </div>
                          )}

                          {q.question_text && (
                            <div className="text-xs sm:text-sm font-bold text-slate-900 leading-snug">
                              {q.part === 1 && (/^[A-D]\./i.test(q.question_text) || q.question_text.startsWith('Câu hỏi') || q.question_text.startsWith('Câu'))
                                ? `Câu ${q.question_number}: Chọn câu miêu tả đúng nhất bức tranh`
                                : q.part === 2 && (/^[A-D]\./i.test(q.question_text) || q.question_text.startsWith('Câu hỏi') || q.question_text.startsWith('Câu'))
                                ? `Câu ${q.question_number}: Nghe câu hỏi và chọn câu phản hồi phù hợp`
                                : q.question_text}
                            </div>
                          )}

                          {q.options && Object.keys(q.options).length > 0 && (
                            <div className="space-y-1.5 pt-1">
                              {Object.entries(q.options).map(([letter, text]: [string, any]) => {
                                if (q.part === 2 && letter === 'D') return null;
                                if (!text && !q.options?.[letter]) return null;
                                const isUser = q.user_choice === letter;
                                const isCorrect = q.correct_answer === letter;
                                const isDummyText = !text || text.trim() === `${letter}.` || text.trim() === `(${letter})`;
                                let renderedOptText = text;
                                if (isDummyText) {
                                  if (q.transcript) {
                                    const match = q.transcript.match(new RegExp(`\\(?${letter}\\)?(?:\\.|:|\\s)+([^\\n\\r]+)`, 'i'));
                                    if (match && match[1]) {
                                      renderedOptText = match[1].trim();
                                    } else {
                                      renderedOptText = `Phương án (${letter})`;
                                    }
                                  } else {
                                    renderedOptText = `Phương án (${letter})`;
                                  }
                                }
                                return (
                                  <div
                                    key={letter}
                                    className={`px-3 py-2 rounded-lg border text-xs flex items-center gap-2.5 ${
                                      isCorrect
                                        ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold'
                                        : isUser && !isCorrect
                                        ? 'bg-rose-50 border-rose-300 text-rose-900 font-medium'
                                        : 'bg-white border-slate-200/80 text-slate-700'
                                    }`}
                                  >
                                    <span
                                      className={`w-5 h-5 rounded-md flex items-center justify-center text-[10px] font-bold shrink-0 ${
                                        isCorrect
                                          ? 'bg-emerald-600 text-white'
                                          : isUser && !isCorrect
                                          ? 'bg-rose-600 text-white'
                                          : 'bg-slate-100 text-slate-600'
                                      }`}
                                    >
                                      {letter}
                                    </span>
                                    <span className="leading-snug">{renderedOptText}</span>
                                    {isCorrect && <Check className="w-3.5 h-3.5 text-emerald-600 ml-auto shrink-0" />}
                                    {isUser && !isCorrect && <X className="w-3.5 h-3.5 text-rose-600 ml-auto shrink-0" />}
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {q.transcript && (
                            <div className="p-3 bg-amber-50/50 rounded-xl border border-amber-200/60 text-xs text-amber-900 space-y-1">
                              <span className="font-bold text-amber-800 block">Transcript lời thoại:</span>
                              <p className="leading-relaxed whitespace-pre-line">{q.transcript}</p>
                            </div>
                          )}

                          {(q.evidence || (q.explanation && /Dẫn chứng|Script:/i.test(q.explanation))) && (
                            <div className="p-3.5 bg-emerald-50/90 rounded-lg border border-emerald-200/90 text-xs space-y-2 shadow-2xs">
                              <div className="flex items-center justify-between gap-1.5 font-bold text-emerald-950">
                                <span className="flex items-center gap-1.5">
                                  <span className="text-sm">🎯</span>
                                  <span>Dẫn chứng đáp án (Part {q.part} #{q.question_number}):</span>
                                </span>
                                <span className="px-2 py-0.5 rounded-md bg-emerald-200/80 text-emerald-900 text-[10px] font-black">CHÍNH XÁC</span>
                              </div>
                              {q.evidence && (
                                <div className="p-2.5 bg-white rounded-xl border border-emerald-100 font-serif italic text-slate-800 border-l-4 border-l-emerald-500 text-xs sm:text-sm leading-relaxed select-text shadow-2xs">
                                  "{q.evidence}"
                                </div>
                              )}
                              {q.evidence_vi && (
                                <div className="text-[11px] text-emerald-900 flex items-start gap-1 font-sans pl-1">
                                  <span className="font-semibold text-emerald-700 shrink-0">🇻🇳 Dịch nghĩa dẫn chứng:</span>
                                  <span>{q.evidence_vi}</span>
                                </div>
                              )}
                              {q.paraphrase && (
                                <div className="text-[11px] text-blue-900 bg-blue-50/80 p-2.5 rounded-xl border border-blue-200/80 flex items-start gap-1.5 font-sans">
                                  <span className="font-bold text-blue-700 shrink-0">🔄 Paraphrase đối ứng:</span>
                                  <span>{q.paraphrase}</span>
                                </div>
                              )}
                            </div>
                          )}

                          {q.explanation && (
                            <div className="p-3 bg-white/80 rounded-xl border border-slate-200/60 text-xs text-slate-700 space-y-1">
                              <span className="font-bold text-slate-900 block">Giải thích chi tiết:</span>
                              <p className="leading-relaxed whitespace-pre-line">{q.explanation}</p>
                            </div>
                          )}

                          {q.vietnamese_translation && (
                            <div className="p-3 bg-blue-50/50 rounded-xl border border-blue-100 text-xs text-blue-900 space-y-1">
                              <span className="font-bold text-blue-800 block">Dịch nghĩa tiếng Việt:</span>
                              <p className="leading-relaxed">{q.vietnamese_translation}</p>
                            </div>
                          )}

                          {(() => {
                            const qKey = String(q.question_id || q.id || q.question_number);
                            const aiInfo = questionAiExplainMap[qKey];
                            const aiLoading = Boolean(questionAiLoadingMap[qKey]);
                            const aiErr = questionAiErrorMap[qKey];
                            return (
                              <div className="space-y-2 pt-1">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <button
                                    type="button"
                                    onClick={() => handleExplainReviewQuestion(q, aiInfo?.ai_used === false)}
                                    disabled={aiLoading}
                                    className="px-3 py-1.5 rounded-lg bg-purple-50 hover:bg-purple-100 border border-purple-200 text-purple-700 font-bold text-[11px] inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
                                  >
                                    <Sparkles className={`w-3.5 h-3.5 text-purple-600 ${aiLoading ? 'animate-spin' : ''}`} />
                                    <span>
                                      {aiLoading
                                        ? 'AI đang phân tích...'
                                        : aiInfo?.ai_used === false
                                          ? 'Phân tích lại bằng AI'
                                          : '✨ Giải thích chi tiết bằng AI'}
                                    </span>
                                  </button>
                                </div>
                                {aiErr && (
                                  <div role="alert" className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 flex flex-wrap items-center justify-between gap-2">
                                    <span>{aiErr}</span>
                                    <button
                                      type="button"
                                      onClick={() => handleExplainReviewQuestion(q, true)}
                                      className="px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] cursor-pointer"
                                    >
                                      Thử lại
                                    </button>
                                  </div>
                                )}
                                {aiInfo?.explanation && (
                                  <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-purple-200 dark:border-purple-800/70 space-y-2 text-xs shadow-2xs">
                                    <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-purple-100 dark:border-purple-800/50">
                                      <span className="font-bold text-purple-900 dark:text-purple-200 flex items-center gap-1.5">
                                        <Sparkles className="w-3.5 h-3.5 text-purple-600" />
                                        <span>Phân tích Giảng viên AI</span>
                                      </span>
                                      <span className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold ${
                                        aiInfo.ai_used
                                          ? 'bg-purple-50 border-purple-200 text-purple-700'
                                          : 'bg-amber-50 border-amber-200 text-amber-800'
                                      }`}>
                                        {aiInfo.ai_used
                                          ? `${aiInfo.provider || 'AI'} • ${aiInfo.model || 'AI'}`
                                          : 'Chế độ dự phòng (AI Pool chưa khả dụng)'}
                                      </span>
                                    </div>
                                    {renderSafeAiText(aiInfo.explanation)}
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                        </div>
                      );

                      if (hasMediaOrPassage) {
                        return (
                          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start pt-1">
                            <div className="lg:col-span-5">{mediaCol}</div>
                            <div className="lg:col-span-7">{questionCol}</div>
                          </div>
                        );
                      }

                      return <div className="pt-1">{questionCol}</div>;
                    })()}

                  </div>
                ))}
            </div>

            <div className="pt-4 border-t border-slate-100 flex items-center justify-between">
              <button
                onClick={handleExitExam}
                className="px-3.5 sm:px-5 py-2.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                Về danh mục đề thi
              </button>
              <button
                onClick={() => handleStartExam(activeTestId || '')}
                className="px-3.5 sm:px-5 py-2.5 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white btn-primary-elevated btn-tactile active:scale-[0.98] text-xs font-bold shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" /> Làm lại đề này
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 1.5 Practice Runner (FocusedPracticeRoom with Instant Feedback, Vocab Basket, AI Tutor)
  if (practiceSession) {
    const practiceDeeplink = practiceSession.testId
      ? buildMockTestDeeplink(typeof window !== 'undefined' ? window.location.origin : '', {
          testId: practiceSession.testId,
          mode: 'practice',
          parts: practiceSession.parts && practiceSession.parts.length > 0 ? practiceSession.parts : [practiceSession.partNumber],
        })
      : undefined;

    return (
      <FocusedPracticeRoom
        title={`${practiceSession.title} · Luyện tập`}
        levelBadge="Luyện tập"
        partNumber={practiceSession.partNumber}
        questions={practiceSession.questions}
        passages={practiceSession.passages}
        initialIndex={practiceSession.initialIndex}
        shareUrl={practiceDeeplink}
        onGradeAnswers={
          practiceSession.testId
            ? async (answers) => {
                const res = await api.checkMockTestPractice(practiceSession.testId!, answers);
                return res?.results || {};
              }
            : undefined
        }
        onExit={confirmExitExam}
        onNavigate={onNavigate}
      />
    );
  }

  // 2. Exam Room Active View (Authentic ETS TOEIC Interface matching Screenshot 3)
  if (activeTestId && questions.length > 0) {
    const isSpeakingTest = questions.some((q) => q.part === 11 || q.is_speaking);
    const isWritingTest = questions.some((q) => q.part === 8 || q.is_writing);
    const _progressPercent = Math.round((answeredCount / questions.length) * 100);

    const isListeningSection = currentQ?.part ? currentQ.part <= 4 : true;
    const currentQKey = currentQ?.id || `sim-${activeTestId}-q${currentQ?.question_number || currentIndex + 1}`;
    const isCurrentFlagged = Boolean(flagged[currentIndex]);

    const hasListeningQuestions = questions.some((q) => (q.part || 1) <= 4);
    const hasReadingQuestions = questions.some((q) => (q.part || 1) >= 5);
    const isFullOrCompositeTest = examMode === 'full' || (hasListeningQuestions && hasReadingQuestions);
    const isListeningLockActive = isFullOrCompositeTest && hasListeningQuestions && !hasCompletedListening;

    return (
      <div className="min-h-dvh-safe bg-[#F4F6F8] flex flex-col justify-between selection:bg-[#1E3A8A] selection:text-white">
        {offline && <StudyOfflineNotice saved={draftSaved} />}
        {submitQueued && !isSubmitting && <p role="status" className="bg-amber-50 px-4 py-2 text-xs text-amber-950 dark:bg-amber-950 dark:text-amber-100">Bài thi đang chờ đồng bộ.</p>}
        {/* Hidden Audio Player for Exam (NO seekbar, NO tua lại audio) */}
        <audio
          ref={examAudioRef}
          src={activeExamAudioUrl || undefined}
          onEnded={handleExamAudioEnded}
          onPlay={() => { notifyStudyAudioPlay('mock-test-audio'); setIsExamAudioPlaying(true); }}
          onPause={() => setIsExamAudioPlaying(false)}
        />

        {/* Top Bar - Authentic ETS Blue Header (#1E3A8A) */}
        <header className="bg-[#1E3A8A] text-white px-2.5 sm:px-6 py-2 sticky top-0 z-50 flex items-center justify-between gap-1.5 sm:gap-3 shadow-md">
          {/* Left: Exit button & Section Title */}
          <div className="flex items-center gap-1.5 sm:gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => {
                confirmExitExam();
              }}
              className="min-w-[40px] min-h-[40px] flex items-center justify-center p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer shrink-0"
              title="Thoát phòng thi"
              aria-label="Thoát phòng thi"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            <GraduationCap className="w-5 h-5 text-amber-300 shrink-0 hidden sm:block" />

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                <span className="hidden sm:inline text-xs sm:text-sm font-bold truncate max-w-md">
                  {isListeningSection ? 'Listening' : 'Reading'}: {currentActiveGroup.length > 1 ? `Questions ${firstQNum}–${lastQNum}` : `Question ${currentQ?.question_number || currentIndex + 1}`} of {questions.length}
                </span>
                <span className="sm:hidden text-xs font-bold truncate">
                  {currentActiveGroup.length > 1 ? `Q${firstQNum}–${lastQNum}` : `Q${currentQ?.question_number || currentIndex + 1}`}/{questions.length}
                </span>
                <span className="hidden sm:inline-flex px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-white/20 text-white shrink-0">
                  Part {currentQ?.part || 1}
                </span>
                <span className="sm:hidden px-1.5 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-white/20 text-white shrink-0">
                  P{currentQ?.part || 1}
                </span>
              </div>
            </div>
          </div>

          {/* Right: Sound, Counter, Timer, Submit */}
          <div className="flex items-center gap-1 sm:gap-2.5 shrink-0">
            {/* Share / Copy Exam Deeplink (hidden on < sm to avoid 320px header overflow) */}
            <button
              type="button"
              onClick={handleCopyExamRoomDeeplink}
              className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 min-h-[38px] rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition-colors cursor-pointer"
              title="Sao chép liên kết phòng thi"
              aria-label="Sao chép liên kết phòng thi"
            >
              {copiedExamRoom ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Link2 className="w-3.5 h-3.5 text-white/90" />}
              <span className="hidden md:inline">{copiedExamRoom ? 'Đã sao chép link' : 'Sao chép link'}</span>
            </button>

            {/* Sound / Volume Control */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowVolumePopup(!showVolumePopup)}
                className="min-w-[38px] min-h-[38px] flex items-center justify-center p-1.5 sm:p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
                title="Điều chỉnh âm lượng"
                aria-label="Điều chỉnh âm lượng"
              >
                {isExamAudioMuted || examAudioVolume === 0 ? (
                  <VolumeX className="w-4 h-4 sm:w-5 sm:h-5 text-rose-300" />
                ) : (
                  <Volume2 className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
                )}
              </button>

              {showVolumePopup && (
                <div className="absolute right-0 top-full mt-2 w-48 bg-white rounded-xl shadow-xl border border-slate-200 p-3 z-50 text-slate-800 space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                    <span>Âm lượng</span>
                    <button
                      type="button"
                      onClick={() => {
                        const nextMuted = !isExamAudioMuted;
                        setIsExamAudioMuted(nextMuted);
                        if (examAudioRef.current) examAudioRef.current.volume = nextMuted ? 0 : examAudioVolume;
                      }}
                      className="text-[#1E3A8A] hover:underline text-[11px]"
                    >
                      {isExamAudioMuted ? 'Bật âm' : 'Tắt tiếng'}
                    </button>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={isExamAudioMuted ? 0 : examAudioVolume}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      setExamAudioVolume(val);
                      setIsExamAudioMuted(val === 0);
                      localStorage.setItem(examAudioVolumeKey, String(val));
                      if (examAudioRef.current) examAudioRef.current.volume = val;
                    }}
                    className="w-full accent-[#1E3A8A] cursor-pointer"
                  />
                </div>
              )}
            </div>

            {/* Answered Progress Pill (Click to open question navigator) */}
            {isListeningLockActive ? (
              <div
                className="px-2.5 py-1 rounded-lg bg-white/10 text-white/80 text-xs font-mono font-bold flex items-center gap-1.5 cursor-default select-none"
                title="Danh sách câu hỏi sẽ mở sau khi hoàn thành phần thi Listening"
              >
                <LayoutGrid className="w-3.5 h-3.5 text-blue-200/60" />
                <span>{answeredCount}/{questions.length}</span>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setIsMobileNavOpen(true)}
                className="min-h-[38px] px-2 sm:px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] sm:text-xs font-mono font-bold transition-colors cursor-pointer flex items-center gap-1 sm:gap-1.5"
                title="Xem danh sách câu hỏi"
              >
                <LayoutGrid className="w-3.5 h-3.5 text-blue-200" />
                <span>{answeredCount}/{questions.length}</span>
              </button>
            )}

            {/* Countdown Timer Pill */}
            <div
              className={`px-2.5 sm:px-3 py-1 rounded-lg font-mono text-xs sm:text-sm font-bold border transition-colors flex items-center gap-1.5 ${
                timeLeft < 300
                  ? 'bg-rose-500/30 border-rose-400 text-rose-200 animate-pulse'
                  : 'bg-white/10 border-white/20 text-white'
              }`}
            >
              <Clock className="w-3.5 h-3.5 text-amber-300" />
              <span>{formatTimer(timeLeft)}</span>
            </div>

            {/* Submit Button (Amber #F59E0B with Send icon) */}
            <button
              type="button"
              onClick={() => setIsSubmitModalOpen(true)}
              disabled={isSubmitting}
              className="min-h-[38px] px-2.5 sm:px-4 py-1.5 rounded-lg bg-[#F59E0B] hover:bg-[#D97706] text-white text-xs sm:text-sm font-bold shadow-xs transition-colors cursor-pointer flex items-center gap-1 sm:gap-1.5 shrink-0"
            >
              <Send className="w-3.5 h-3.5 fill-current" />
              <span>Submit</span>
            </button>
          </div>
        </header>

        {/* Main 2-Column Split Layout */}
        <main className="flex-1 w-full max-w-[1600px] mx-auto p-2.5 sm:p-5 lg:p-6 grid grid-cols-1 lg:grid-cols-2 gap-3.5 sm:gap-5 lg:gap-6 items-stretch">
          {/* Mobile Segmented Switcher for Part 6 & Part 7 (keeps passage scroll intact!) */}
          {(currentQ?.part === 6 || currentQ?.part === 7) && (
            <div className="lg:hidden flex items-center p-1 bg-slate-200/90 rounded-xl border border-slate-300/80 select-none">
              <button
                type="button"
                onClick={() => setMockMobileTab('passage')}
                className={`flex-1 min-h-[40px] py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  mockMobileTab === 'passage'
                    ? 'bg-white text-[#1E3A8A] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Đoạn văn</span>
              </button>
              <button
                type="button"
                onClick={() => setMockMobileTab('questions')}
                className={`flex-1 min-h-[40px] py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  mockMobileTab === 'questions'
                    ? 'bg-white text-[#1E3A8A] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>Câu hỏi ({currentActiveGroup.length})</span>
              </button>
            </div>
          )}

          {/* ================= LEFT COLUMN: Directions + Image/Passage + Audio Status ================= */}
          <div className={`bg-white rounded-xl border border-slate-200/90 shadow-xs ${currentQ?.part === 1 ? 'p-2.5 sm:p-6 space-y-2 sm:space-y-4' : 'p-3.5 sm:p-6 space-y-3 sm:space-y-4'} flex-col justify-between lg:min-h-[480px] lg:max-h-[calc(100dvh-120px)] lg:overflow-y-auto ${
            (currentQ?.part === 6 || currentQ?.part === 7)
              ? (mockMobileTab === 'passage' ? 'flex' : 'hidden lg:flex')
              : 'flex'
          }`}>
            {/* Directions Box */}
            <div className={`${currentQ?.part === 1 ? 'px-2.5 py-1.5 sm:p-3 text-[11px] sm:text-sm' : 'p-3 text-xs sm:text-sm'} bg-blue-50/70 rounded-xl border border-blue-100/90 font-semibold text-blue-900 leading-snug`}>
              {(() => {
                const p = currentQ?.part || 1;
                if (p === 1) return 'Directions: Select the one statement that best describes what you see in the picture.';
                if (p === 2) return 'Directions: Mark your answer on your answer sheet.';
                if (p === 3) return currentActiveGroup.length > 1
                  ? `Directions: Questions ${firstQNum} through ${lastQNum} refer to the following conversation.`
                  : 'Directions: Questions refer to the following conversation.';
                if (p === 4) return currentActiveGroup.length > 1
                  ? `Directions: Questions ${firstQNum} through ${lastQNum} refer to the following talk.`
                  : 'Directions: Questions refer to the following talk.';
                if (p === 5) return 'Directions: Select the best answer to complete the sentence.';
                if (p === 6) return currentActiveGroup.length > 1
                  ? `Directions: Questions ${firstQNum} through ${lastQNum} refer to the following text.`
                  : 'Directions: Questions refer to the following text.';
                if (p === 7) return currentActiveGroup.length > 1
                  ? `Directions: Questions ${firstQNum} through ${lastQNum} refer to the following passage(s).`
                  : 'Directions: Questions refer to the following passage(s).';
                return 'Directions: Select the best answer for each question.';
              })()}
            </div>

            {/* Center Content: Image (Part 1, 3, 4) or Passage (Part 6, 7) */}
            <div className={`flex-1 min-h-0 flex flex-col justify-center ${currentQ?.part === 1 ? 'py-0.5 sm:py-2' : 'py-2'}`}>
              {/* Part 1: Centered Image */}
              {currentQ?.part === 1 && currentQ?.image_url && (
                <div className="flex justify-center items-center p-0 sm:p-2">
                  <QuestionImage
                    src={currentQ.image_url}
                    alt={`Hình ảnh câu ${currentIndex + 1}`}
                    part={1}
                    questionNumber={currentQ.question_number || currentIndex + 1}
                    maxHeight="max-h-[245px] sm:max-h-[440px]"
                    flush={true}
                    className="w-full rounded-xl border border-slate-200 max-w-full my-0 p-0"
                    imageClassName="w-full sm:w-auto object-contain"
                  />
                </div>
              )}

              {/* Part 3 & 4: Graphic Image if exists */}
              {(currentQ?.part === 3 || currentQ?.part === 4) && (() => {
                const groupImgQ = currentAudioGroup.find((q) => !!q.image_url) || (currentQ?.image_url ? currentQ : null);
                if (!groupImgQ) return null;
                return (
                  <div className="flex justify-center items-center p-2">
                    <QuestionImage
                      src={groupImgQ.image_url}
                      alt="Hình ảnh tham khảo"
                      part={currentQ.part}
                      questionNumber={groupImgQ.question_number || currentIndex + 1}
                      maxHeight="max-h-[320px]"
                      className="rounded-xl border border-slate-200 max-w-full"
                    />
                  </div>
                );
              })()}

              {/* Part 6 & 7: Reading Passage */}
              {(currentQ?.part === 6 || currentQ?.part === 7) && (() => {
                const passage = currentPassageGroup[0]?.passage_text || currentQ?.passage_text;
                if (!passage) return null;
                const isPart7 = currentQ?.part === 7;
                const docs = isPart7 ? splitMultiPassage(passage) : [passage];
                const isMulti = isPart7 && docs.length > 1;

                return (
                  <div className="space-y-3 flex-1 flex flex-col min-h-0">
                    <div className="flex items-center justify-between px-1">
                      <span className="text-xs font-bold text-[#1E3A8A] uppercase tracking-wider flex items-center gap-1.5">
                        <BookOpen className="w-3.5 h-3.5" />
                        {currentQ?.part === 6
                          ? 'Đoạn văn đọc hiểu (Text Completion)'
                          : isMulti
                          ? (docs.length === 2
                              ? 'Đoạn văn kép (Double Passage · 2 văn bản)'
                              : `Đoạn văn ba (Triple Passage · ${docs.length} văn bản)`)
                          : 'Đoạn văn đọc hiểu (Reading Comprehension)'}
                      </span>
                      {currentPassageGroup.length > 1 && (
                        <span className="text-[11px] font-semibold text-slate-500">
                          {currentPassageGroup.length} câu hỏi liên quan
                        </span>
                      )}
                    </div>

                    {/* Multi-document Switcher Tabs */}
                    {isMulti && (
                      <div className="flex items-center gap-1.5 bg-slate-100/90 p-1 rounded-xl border border-slate-200/80 overflow-x-auto shrink-0 shadow-2xs">
                        <button
                          type="button"
                          onClick={() => setMockExamDocIndex('all')}
                          className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 shrink-0 ${
                            mockExamDocIndex === 'all'
                              ? 'bg-white text-[#1E3A8A] shadow-2xs font-bold'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          <Layers className="w-3.5 h-3.5 text-[#1E3A8A]" />
                          <span>Tất cả ({docs.length} văn bản)</span>
                        </button>
                        {docs.map((doc, idx) => {
                          const meta = inferDocumentMeta(doc, idx + 1);
                          const isSelected = mockExamDocIndex === idx;
                          return (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => setMockExamDocIndex(idx)}
                              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 shrink-0 ${
                                isSelected
                                  ? 'bg-white text-[#1E3A8A] shadow-2xs font-bold'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              <FileText className={`w-3.5 h-3.5 ${isSelected ? 'text-[#1E3A8A]' : 'text-slate-400'}`} />
                              <span>Văn bản {idx + 1}{meta.badge ? ` (${meta.badge})` : ''}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <div className="overflow-y-auto max-h-[62dvh] lg:max-h-[560px] p-3.5 sm:p-4 bg-slate-50/70 rounded-xl border border-slate-200 font-serif text-slate-800 text-xs sm:text-sm leading-relaxed select-text shadow-2xs space-y-4">
                      {isMulti ? (
                        (mockExamDocIndex === 'all'
                          ? docs.map((doc, i) => ({ doc, index: i + 1 }))
                          : [{ doc: docs[mockExamDocIndex as number], index: (mockExamDocIndex as number) + 1 }]
                        ).map(({ doc, index }) => {
                          const meta = inferDocumentMeta(doc, index);
                          const hasHtml = /<[a-z][\s\S]*>/i.test(doc);
                          return (
                            <div
                              key={index}
                              data-testid={`mock-multi-passage-doc-${index}`}
                              className="bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-hidden"
                            >
                              <div className="bg-slate-100/70 px-3 py-1.5 border-b border-slate-200/80 flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                  <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-[#1E3A8A] text-white font-bold text-[11px] shadow-2xs">
                                    {index}
                                  </span>
                                  <span className="text-xs font-bold text-slate-800 tracking-wide">
                                    {meta.title}
                                  </span>
                                </div>
                                {meta.badge && (
                                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-blue-50 text-[#1E3A8A] border border-blue-200/70">
                                    {meta.badge}
                                  </span>
                                )}
                              </div>
                              <div className="p-3.5 sm:p-4 text-slate-800 text-xs sm:text-sm leading-relaxed select-text font-serif">
                                {hasHtml ? (
                                  <div
                                    className="prose prose-sm max-w-none text-slate-800 space-y-2 [&_p]:mb-2 [&_table]:block [&_table]:max-w-full [&_table]:overflow-x-auto [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-slate-300 [&_td]:p-2 [&_th]:border [&_th]:border-slate-300 [&_th]:p-2 [&_th]:bg-slate-100 [&_th]:font-bold font-serif"
                                    dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(doc) }}
                                  />
                                ) : (
                                  <div className="whitespace-pre-line">{doc}</div>
                                )}
                              </div>
                            </div>
                          );
                        })
                      ) : (
                        /<[a-z][\s\S]*>/i.test(passage) ? (
                          <div
                            className="prose prose-sm max-w-none text-slate-800 space-y-2 [&_p]:mb-2 [&_table]:block [&_table]:max-w-full [&_table]:overflow-x-auto [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-slate-300 [&_td]:p-2 [&_th]:border [&_th]:border-slate-300 [&_th]:p-2 [&_th]:bg-slate-100 [&_th]:font-bold font-serif"
                            dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(passage) }}
                          />
                        ) : (
                          <div className="whitespace-pre-line">{passage}</div>
                        )
                      )}
                    </div>
                    <div className="lg:hidden pt-1">
                      <button
                        type="button"
                        onClick={() => setMockMobileTab('questions')}
                        className="w-full min-h-[44px] py-2.5 px-4 bg-[#1E3A8A] hover:bg-[#172554] text-white btn-primary-elevated btn-tactile active:scale-[0.98] rounded-lg text-xs font-bold flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
                      >
                        <span>Trả lời câu hỏi ({currentActiveGroup.length} câu)</span>
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })()}

              {/* Part 2 & Part 5 without image: Clean Listening/Reading Guide */}
              {!currentQ?.image_url && (!currentQ?.passage_text || currentQ.part <= 5) && (
                <div className="flex flex-col items-center justify-center text-center p-3 sm:p-6 space-y-2 sm:space-y-3">
                  <div className="w-16 h-16 rounded-md bg-blue-50 text-[#1E3A8A] flex items-center justify-center">
                    {isListeningSection ? (
                      <Headphones className="w-8 h-8" />
                    ) : (
                      <BookOpen className="w-8 h-8" />
                    )}
                  </div>
                  <p className="text-xs sm:text-sm text-slate-500 max-w-sm">
                    {isListeningSection
                      ? 'Lắng nghe audio cẩn thận và chọn phương án trả lời đúng ở cột bên phải.'
                      : 'Đọc kỹ câu hỏi và chọn phương án chính xác nhất để hoàn thành câu.'}
                  </p>
                </div>
              )}
            </div>

            {/* Audio Status Indicator (NO tua lại audio / seekbar) */}
            {isListeningSection && (
              <div className="pt-2 sm:pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <div className={`w-2.5 h-2.5 rounded-full ${isExamAudioPlaying ? 'bg-emerald-500 animate-ping' : 'bg-slate-300'}`} />
                  <span className="font-semibold text-slate-700">
                    {isExamAudioPlaying ? (
                      <span className="flex items-center gap-1.5 text-blue-700">
                        <Volume2 className="w-4 h-4 animate-pulse" /> Đang phát audio {currentActiveGroup.length > 1 ? `câu ${firstQNum}–${lastQNum}` : `câu ${currentIndex + 1}`}...
                      </span>
                    ) : autoAdvanceSecondsLeft !== null ? (
                      <span className="text-amber-600 font-bold flex items-center gap-1">
                        <Clock className="w-4 h-4 animate-spin" /> Tự động chuyển {currentActiveGroup.length > 1 ? 'đoạn' : 'câu'} sau {autoAdvanceSecondsLeft}s...
                      </span>
                    ) : (
                      <span className="text-slate-400">Audio chuẩn ETS (Không tua lại)</span>
                    )}
                  </span>
                </div>
                <span className="text-[11px] text-slate-400 font-medium">
                  Part {currentQ?.part || 1}
                </span>
              </div>
            )}
          </div>

          {/* ================= RIGHT COLUMN: Question(s) + Options + Bottom Nav ================= */}
          <div className={`bg-white rounded-xl border border-slate-200/90 shadow-xs ${currentQ?.part === 1 ? 'p-2.5 sm:p-6 space-y-2.5 sm:space-y-4' : 'p-3.5 sm:p-6 space-y-4'} flex-col justify-between lg:min-h-[480px] lg:max-h-[calc(100dvh-120px)] lg:overflow-hidden ${
            (currentQ?.part === 6 || currentQ?.part === 7)
              ? (mockMobileTab === 'questions' ? 'flex' : 'hidden lg:flex')
              : 'flex'
          }`}>
            {(currentQ?.part === 6 || currentQ?.part === 7) && (
              <div className="lg:hidden flex items-center justify-between pb-2 border-b border-slate-100">
                <button
                  type="button"
                  onClick={() => setMockMobileTab('passage')}
                  className="min-h-[38px] text-xs font-bold text-[#1E3A8A] hover:text-blue-800 flex items-center gap-1.5 cursor-pointer py-1.5 px-3 rounded-lg bg-blue-50/80 border border-blue-100"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>← Quay lại đọc bài</span>
                </button>
                <span className="text-[11px] font-semibold text-slate-500">
                  {currentActiveGroup.length} câu hỏi
                </span>
              </div>
            )}
            {/* Group Header Badge (when 2+ questions belong to this passage/audio) */}
            {currentActiveGroup.length > 1 && (
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 shrink-0">
                <span className="px-2.5 py-1 rounded-lg bg-blue-50 text-[#1E3A8A] border border-blue-200/80 text-xs font-bold">
                  Part {currentQ?.part} · {currentActiveGroup.length} câu hỏi liên quan ({firstQNum}–{lastQNum})
                </span>
                <span className="text-xs font-semibold text-slate-500">
                  Đã làm: <strong className="text-blue-700 font-bold">{currentActiveGroup.filter((q) => {
                    const k = q.id || `sim-${activeTestId}-q${q.question_number || (questions.indexOf(q) + 1)}`;
                    return Boolean(answers[k]);
                  }).length}</strong>/{currentActiveGroup.length}
                </span>
              </div>
            )}

            {/* Speaking / Writing Special Modes */}
            {isSpeakingTest ? (
              <div className="space-y-4 py-4 flex-1 flex flex-col justify-center items-center text-center">
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 max-w-sm w-full space-y-3">
                  <div className="text-xs font-bold text-slate-700">Ghi âm câu trả lời của bạn:</div>
                  <div className="flex items-center justify-center gap-3">
                    {!isRecording ? (
                      <button
                        type="button"
                        onClick={startRecording}
                        className="px-4 py-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-2 cursor-pointer shadow-xs"
                      >
                        <Mic className="w-4 h-4" /> Bắt đầu ghi âm
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={stopRecording}
                        className="px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold flex items-center gap-2 cursor-pointer shadow-xs animate-pulse"
                      >
                        <MicOff className="w-4 h-4" /> Dừng ghi âm ({recordingSeconds}s)
                      </button>
                    )}
                  </div>
                  {recordedAudioUrl && (
                    <CustomAudioPlayer src={recordedAudioUrl} compact enableKeyboardShortcuts={false} className="w-full mt-2" />
                  )}
                </div>
              </div>
            ) : isWritingTest ? (
              <div className="space-y-3 py-2 flex-1 flex flex-col justify-center">
                <label className="text-xs font-bold text-slate-700">Nhập câu trả lời Writing:</label>
                <textarea
                  value={answers[currentQKey] || ''}
                  onChange={(e) => handleWritingInput(e.target.value)}
                  placeholder="Type your response here..."
                  rows={6}
                  className="w-full p-3.5 rounded-xl border border-slate-300 focus:border-[#1E3A8A] focus:ring-1 focus:ring-blue-600 text-sm font-sans"
                />
              </div>
            ) : (
              /* Question List: renders all questions belonging to this audio/passage */
              <div className="flex-1 min-h-0 overflow-y-auto pr-1 space-y-6">
                {currentActiveGroup.map((qItem, gIdx) => {
                  const qIndexInAll = questions.indexOf(qItem);
                  const qKey = qItem.id || `sim-${activeTestId}-q${qItem.question_number || (qIndexInAll >= 0 ? qIndexInAll + 1 : gIdx + 1)}`;
                  const qNum = qItem.question_number || (qIndexInAll >= 0 ? qIndexInAll + 1 : gIdx + 1);
                  const isFlagged = Boolean(flagged[qIndexInAll >= 0 ? qIndexInAll : currentIndex]);
                  const isFocusedInGroup = qIndexInAll === currentIndex;

                  return (
                    <div
                      key={qItem.id || qItem.question_number || gIdx}
                      id={`mock-question-card-${qNum}`}
                      className={`${qItem.part === 1 ? 'space-y-2 sm:space-y-3 pb-2 sm:pb-5' : 'space-y-3 pb-5'} ${gIdx < currentActiveGroup.length - 1 ? 'border-b border-slate-100' : ''} ${
                        isFocusedInGroup && currentActiveGroup.length > 1 ? 'rounded-xl p-2.5 bg-blue-50/30 border border-blue-200/70' : ''
                      }`}
                    >
                      {/* Question Header */}
                      <div className="flex items-center sm:items-start justify-between gap-2 sm:gap-3">
                        <div className={`${qItem.part === 1 ? 'flex items-baseline gap-2 sm:block sm:space-y-1' : 'space-y-1'} flex-1 min-w-0`}>
                          <span className={`text-xs font-bold text-slate-400 uppercase tracking-wider ${qItem.part === 1 ? 'inline sm:block' : 'block'}`}>
                            Question {qNum}
                          </span>
                          <div className="flex items-baseline gap-2 flex-wrap">
                            <span className={`${qItem.part === 1 ? 'text-base sm:text-2xl' : 'text-xl sm:text-2xl'} font-black text-slate-900`}>
                              {qNum}.
                            </span>
                            {(() => {
                              const prompt = cleanDisplayQuestionText(qItem.question_text, qItem.part, qNum);
                              if (!prompt) return null;
                              return (
                                <span className="text-sm sm:text-base font-bold text-slate-800 leading-snug">
                                  {prompt}
                                </span>
                              );
                            })()}
                          </div>
                        </div>

                        {/* Question-level flag button */}
                        {qIndexInAll >= 0 && (
                          <button
                            type="button"
                            onClick={() => toggleFlag(qIndexInAll)}
                            className={`min-w-[36px] min-h-[36px] flex items-center justify-center p-1.5 rounded-xl border transition-colors cursor-pointer shrink-0 ${
                              isFlagged
                                ? 'bg-amber-100 text-amber-800 border-amber-300'
                                : 'border-slate-200 text-slate-400 hover:text-amber-500 hover:bg-amber-50'
                            }`}
                            title={isFlagged ? `Bỏ đánh dấu câu ${qNum}` : `Đánh dấu câu ${qNum} để xem lại`}
                            aria-label={isFlagged ? `Bỏ đánh dấu câu ${qNum}` : `Đánh dấu câu ${qNum} để xem lại`}
                          >
                            <Flag className={`w-4 h-4 ${isFlagged ? 'fill-amber-500 text-amber-500' : ''}`} />
                          </button>
                        )}
                      </div>

                      {/* Options List */}
                      <div
                        role="radiogroup"
                        aria-label={`Các phương án câu ${qNum}`}
                        className={
                          qItem.part === 1
                            ? 'grid grid-cols-2 sm:grid-cols-1 gap-2.5 pt-1'
                            : 'grid grid-cols-1 gap-2.5 pt-1'
                        }
                      >
                        {['A', 'B', 'C', 'D'].map((letter) => {
                          if (qItem.part === 2 && letter === 'D') return null;
                          const isSelected = answers[qKey] === letter;
                          const rawOptionText = qItem.options ? qItem.options[letter] : (qItem as any)?.[`option_${letter.toLowerCase()}`];
                          const isLabelOnly = qItem.part <= 2;

                          return (
                            <ExamAnswerOption
                              key={letter}
                              letter={letter}
                              variant="exam"
                              compact={qItem.part === 1}
                              label={
                                isLabelOnly
                                  ? `(${letter})`
                                  : cleanOptionText(rawOptionText, letter) || `(${letter})`
                              }
                              isSelected={isSelected}
                              onSelect={() => handleSelectAnswer(qKey, letter)}
                            />
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Bottom Navigation Controls: Responsive Grid on mobile, Flex on desktop */}
            <div className="pt-3 sm:pt-4 border-t border-slate-100 grid grid-cols-2 sm:flex sm:items-center sm:justify-between gap-2 shrink-0">
              <button
                type="button"
                onClick={handlePrevGroup}
                disabled={groupFirstIndex === 0}
                className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-3.5 py-2 rounded-lg border border-slate-200 text-xs sm:text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer flex items-center justify-center sm:justify-start gap-1.5 order-1"
              >
                <ChevronLeft className="w-4 h-4" /> {currentActiveGroup.length > 1 ? 'Đoạn trước' : 'Câu trước'}
              </button>

              <button
                type="button"
                onClick={handleNextGroup}
                disabled={groupLastIndex >= questions.length - 1}
                className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-3.5 py-2 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white btn-primary-elevated btn-tactile active:scale-[0.98] text-xs sm:text-sm font-bold disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer flex items-center justify-center sm:justify-start gap-1.5 shadow-xs order-2 sm:order-3"
              >
                {isListeningLockActive && groupLastIndex < questions.length - 1 && (questions[groupLastIndex + 1]?.part || 1) >= 5
                  ? 'Chuyển sang phần Reading (Part 5)'
                  : (currentActiveGroup.length > 1 ? 'Đoạn tiếp theo' : 'Câu tiếp theo')} <ChevronRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => toggleFlag(currentIndex)}
                className={`w-full sm:w-auto min-h-[40px] sm:min-h-0 px-3.5 py-2 rounded-lg border text-xs sm:text-sm font-bold transition-colors cursor-pointer flex items-center justify-center sm:justify-start gap-1.5 order-3 sm:order-2 ${
                  isCurrentFlagged
                    ? 'bg-amber-100 text-amber-800 border-amber-300'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Flag className={`w-4 h-4 ${isCurrentFlagged ? 'fill-amber-500 text-amber-500' : ''}`} />
                {isCurrentFlagged ? 'Đã đánh dấu' : 'Đánh dấu'}
              </button>

              {!isListeningLockActive && (
                <button
                  type="button"
                  onClick={() => setIsMobileNavOpen(true)}
                  className="w-full sm:w-auto min-h-[40px] sm:min-h-0 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs sm:text-sm font-bold transition-colors cursor-pointer flex items-center justify-center sm:justify-start gap-1.5 order-4"
                >
                  <LayoutGrid className="w-4 h-4 text-[#1E3A8A]" /> Danh sách câu
                </button>
              )}
            </div>
          </div>
        </main>

        {/* Question Navigator Drawer / Sheet */}
        {isMobileNavOpen && !isListeningLockActive && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Bảng điều hướng câu hỏi"
            onClick={() => setIsMobileNavOpen(false)}
            className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-200"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-xl max-w-xl w-full p-4 sm:p-6 space-y-3.5 sm:space-y-4 shadow-2xl max-h-[88dvh] flex flex-col"
            >
              <div className="flex items-center justify-between pb-2 border-b border-slate-100 gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900">Bảng câu hỏi ({questions.length} câu)</h3>
                  <p className="text-xs text-slate-500">Đã làm: {answeredCount} • Còn lại: {questions.length - answeredCount}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsMobileNavOpen(false)}
                  aria-label="Đóng bảng câu hỏi"
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center p-2 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Part & Flagged Filter Pills */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar text-[11px]">
                <button
                  type="button"
                  onClick={() => setNavPartFilter('all')}
                  className={`px-2.5 py-1.5 rounded-lg font-bold transition-colors cursor-pointer shrink-0 ${
                    navPartFilter === 'all' ? 'bg-[#1E3A8A] text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  Tất cả
                </button>
                <button
                  type="button"
                  onClick={() => setNavPartFilter('flagged')}
                  className={`px-2.5 py-1.5 rounded-lg font-bold transition-colors cursor-pointer shrink-0 flex items-center gap-1 ${
                    navPartFilter === 'flagged' ? 'bg-amber-500 text-white' : 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100'
                  }`}
                >
                  <Flag className="w-3 h-3" />
                  <span>Đánh dấu ({Object.values(flagged).filter(Boolean).length})</span>
                </button>
                {[1, 2, 3, 4, 5, 6, 7].map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setNavPartFilter(p)}
                    className={`px-2.5 py-1.5 rounded-lg font-bold transition-colors cursor-pointer shrink-0 ${
                      navPartFilter === p ? 'bg-[#1E3A8A] text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    Part {p}
                  </button>
                ))}
              </div>

              {/* Question Matrix */}
              <div className="flex-1 overflow-y-auto pr-1 grid grid-cols-5 sm:grid-cols-8 gap-2 py-2">
                {questions.map((q, idx) => {
                  if (navPartFilter === 'flagged' && !flagged[idx]) return null;
                  if (typeof navPartFilter === 'number' && q.part !== navPartFilter) return null;
                  const qKey = q.id || `sim-${activeTestId}-q${q.question_number || idx + 1}`;
                  const isAnswered = Boolean(answers[qKey]);
                  const isCurrent = currentIndex === idx;
                  const isFlag = Boolean(flagged[idx]);

                  let stateStyle = 'bg-slate-100 text-slate-700 border-slate-200/80 hover:bg-slate-200';
                  if (isCurrent && isAnswered) {
                    stateStyle = 'bg-[#1E3A8A] text-white ring-2 ring-amber-400 font-black shadow-xs';
                  } else if (isCurrent) {
                    stateStyle = 'bg-blue-50 text-blue-900 border-blue-400 ring-2 ring-blue-600 font-black shadow-xs';
                  } else if (isFlag) {
                    stateStyle = 'bg-amber-100 text-amber-900 border-2 border-amber-400 font-bold';
                  } else if (isAnswered) {
                    stateStyle = 'bg-[#1E3A8A] text-white border-[#1E3A8A] font-bold shadow-2xs';
                  }

                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleJumpToQuestion(idx)}
                      className={`min-h-[44px] sm:h-9 sm:min-h-[36px] rounded-lg border text-xs font-semibold flex items-center justify-center transition-all cursor-pointer relative ${stateStyle}`}
                      title={`Câu ${idx + 1} (Part ${q.part || 1})`}
                    >
                      {idx + 1}
                      {isFlag && (
                        <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-500" />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Legend */}
              <div className="pt-2 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10px] text-slate-500 text-center">
                <span className="flex items-center justify-center gap-1">
                  <span className="w-2.5 h-2.5 rounded bg-[#1E3A8A]" /> Đã chọn
                </span>
                <span className="flex items-center justify-center gap-1">
                  <span className="w-2.5 h-2.5 rounded bg-slate-100 border border-slate-300" /> Chưa làm
                </span>
                <span className="flex items-center justify-center gap-1">
                  <span className="w-2.5 h-2.5 rounded bg-blue-50 border border-[#1E3A8A]" /> Đang xem
                </span>
                <span className="flex items-center justify-center gap-1">
                  <span className="w-2.5 h-2.5 rounded bg-amber-100 border border-amber-400" /> Đánh dấu
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Submit Confirmation Modal */}
        {isSubmitModalOpen && (
          <div className="fixed inset-0 z-[60] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-200">
            <div className="bg-white rounded-xl max-w-md w-full p-6 space-y-5 shadow-2xl">
              <div className="text-center space-y-2">
                <div className="w-12 h-12 rounded-lg bg-blue-50 text-[#1E3A8A] flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <h3 className="text-lg font-bold text-slate-900">Xác nhận nộp bài thi?</h3>
                {submitError && <p role="alert" className="text-sm text-rose-700">{submitError}</p>}
                <p className="text-xs text-slate-500">
                  Bạn đã trả lời <strong className="text-[#1E3A8A]">{answeredCount}</strong> / {questions.length} câu hỏi.
                  {answeredCount < questions.length && (
                    <span className="block text-amber-600 font-medium mt-1">
                      Còn {questions.length - answeredCount} câu chưa điền đáp án!
                    </span>
                  )}
                  {flaggedCount > 0 && (
                    <span className="block text-amber-700 font-medium">
                      Có {flaggedCount} câu đang được đánh dấu cần xem lại.
                    </span>
                  )}
                </p>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setIsSubmitModalOpen(false)}
                  disabled={isSubmitting}
                  className="flex-1 py-2.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  Tiếp tục làm bài
                </button>
                <button
                  type="button"
                  onClick={handleSubmitTest}
                  disabled={isSubmitting}
                  className="flex-1 py-2.5 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white btn-primary-elevated btn-tactile active:scale-[0.98] text-xs font-bold shadow-xs transition-colors cursor-pointer"
                >
                  {isSubmitting ? 'Đang chấm điểm...' : submitError ? 'Thử lại' : 'Nộp bài ngay'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Floating Toast Notification in Exam Room */}
        {toastMessage && (
          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-slate-900/90 text-white text-sm font-semibold px-4 py-2.5 rounded-lg shadow-lg border border-slate-700/50 backdrop-blur-sm animate-in fade-in slide-in-from-bottom-2 duration-200 flex items-center gap-2">
            <span>{toastMessage}</span>
          </div>
        )}
      </div>
    );
  }


  // 3. Main Catalog / Filter View
  return (
    <div className="min-h-screen bg-slate-50 py-8 pb-32 md:pb-24 selection:bg-[#1E3A8A] selection:text-white">
      <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        {/* Navigation Tabs Bar: Kho đề thi / Lịch sử làm đề / Lịch sử câu hỏi */}
        <div className="relative">
          <div className="flex items-center gap-1.5 sm:gap-2 p-1.5 bg-white rounded-lg border border-slate-200/90 shadow-2xs overflow-x-auto no-scrollbar pr-8 sm:pr-1.5">
          <button
            type="button"
            onClick={() => setCatalogTab('catalog')}
            className={`flex items-center gap-2 px-4 sm:px-5 py-2.5 rounded-lg text-xs sm:text-sm font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              catalogTab === 'catalog'
                ? 'bg-[#1E3A8A] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
            }`}
          >
            <BookOpen className="w-4 h-4" />
            <span>Đề thi{loading && tests.length === 0 ? '' : ` (${tests.length})`}</span>
          </button>

          <button
            type="button"
            onClick={() => setCatalogTab('test_history')}
            className={`flex items-center gap-2 px-4 sm:px-5 py-2.5 rounded-lg text-xs sm:text-sm font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              catalogTab === 'test_history'
                ? 'bg-[#1E3A8A] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
            }`}
          >
            <Clock className="w-4 h-4" />
            <span>Lịch sử làm đề ({testHistoryList.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setCatalogTab('question_history')}
            className={`flex items-center gap-2 px-4 sm:px-5 py-2.5 rounded-lg text-xs sm:text-sm font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              catalogTab === 'question_history'
                ? 'bg-[#1E3A8A] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
            }`}
          >
            <Target className="w-4 h-4" />
            <span>Lịch sử câu hỏi ({questionHistoryList.length})</span>
          </button>
        </div>
          <div className="pointer-events-none absolute inset-y-0 right-0 w-8 rounded-r-xl bg-gradient-to-l from-white to-transparent sm:hidden" aria-hidden="true" />
        </div>

        {/* ----------------- TAB 1: KHO ĐỀ THI ----------------- */}
        {catalogTab === 'catalog' && (
          <div className="space-y-8">
            {/* Filter & Search Bar */}
        <div className="bg-white rounded-xl p-3.5 sm:p-6 border border-slate-200/80 shadow-xs space-y-3 sm:space-y-4">
          {/* Top Search & Primary Actions */}
          <div className="flex flex-row flex-wrap md:flex-nowrap items-center gap-2 sm:gap-3">
            {/* Search Input */}
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm tên đề, part..."
                className="w-full pl-10 pr-9 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-hidden focus:bg-white focus:ring-2 focus:ring-blue-600/20 focus:border-[#1E3A8A] transition-all"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Sort Dropdown (Desktop always visible; Mobile inside unified Bộ lọc panel) & Single Filter Toggle */}
            <div className="flex items-center gap-2 shrink-0">
              <div className={`${showAdvancedFilters ? 'flex w-full sm:w-auto order-last sm:order-none' : 'hidden sm:flex'} items-center gap-2`}>
                <label htmlFor="sort-by-select" className="text-xs font-semibold text-slate-500 shrink-0 hidden sm:inline">
                  Sắp xếp:
                </label>
                <select
                  id="sort-by-select"
                  aria-label="Sắp xếp đề thi"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortOption)}
                  className="px-3.5 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs font-bold text-slate-700 focus:outline-hidden focus:bg-white focus:ring-2 focus:ring-blue-600/20 focus:border-[#1E3A8A] transition-all cursor-pointer"
                >
                  <option value="name_asc">Tên đề: A → Z (Mặc định)</option>
                  <option value="name_desc">Tên đề: Z → A</option>
                  <option value="newest">Mới nhất</option>
                  <option value="oldest">Cũ nhất</option>
                  <option value="popular">Nhiều lượt làm nhất</option>
                  <option value="highest_score">Điểm cao nhất của tôi</option>
                  <option value="unattempted">Đề chưa làm</option>
                  <option value="in_progress">Đề đang làm dở</option>
                </select>
              </div>

              {/* Unified Filter Toggle Button */}
              <button
                type="button"
                data-testid="mocktests-filter-toggle"
                aria-expanded={showAdvancedFilters}
                onClick={() => setShowAdvancedFilters((prev) => !prev)}
                className={`px-3.5 py-2.5 min-h-[42px] rounded-lg border text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 shrink-0 ${
                  showAdvancedFilters || activeFiltersCount > 0
                    ? 'bg-blue-50 border-blue-300 text-blue-700'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Bộ lọc</span>
                {activeFiltersCount > 0 && (
                  <span className="w-5 h-5 rounded-md bg-[#1E3A8A] text-white text-[10px] font-black flex items-center justify-center ml-0.5">
                    {activeFiltersCount}
                  </span>
                )}
                {showAdvancedFilters ? <ChevronUp className="w-3.5 h-3.5 ml-0.5" /> : <ChevronDown className="w-3.5 h-3.5 ml-0.5" />}
              </button>
            </div>
          </div>

          {/* Primary Skill Category Tabs (Desktop always visible; Mobile inside Bộ lọc toggle) */}
          <div className="relative">
            <div className={`${showAdvancedFilters ? 'flex' : 'hidden sm:flex'} items-center gap-1.5 overflow-x-auto pb-1 text-xs no-scrollbar pr-8 sm:pr-0`}>
            {[
              { id: 'all', label: 'Tất cả đề' },
              { id: 'full_test', label: 'Full Test (200 câu)' },
              { id: 'listening', label: 'TOEIC Listening' },
              { id: 'reading', label: 'TOEIC Reading' },
              { id: 'part', label: 'Luyện theo Part' },
              { id: 'sw', label: 'Speaking & Writing' },
            ].map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setSelectedCategory(cat.id as SkillCategory);
                  if (cat.id !== 'part' && selectedPart !== 'all') {
                    setSelectedPart('all');
                  }
                }}
                className={`px-3.5 py-2 rounded-lg font-bold shrink-0 whitespace-nowrap transition-all cursor-pointer ${
                  selectedCategory === cat.id
                    ? 'bg-[#1E3A8A] text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
            <div className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-white to-transparent sm:hidden" aria-hidden="true" />
          </div>

          {/* Quick Part Pills (when Part category selected or filter active) */}
          {(selectedCategory === 'part' || selectedPart !== 'all') && (
            <div className={`${showAdvancedFilters ? 'block' : 'hidden sm:block'} relative`}>
            <div className="flex p-3 bg-blue-50/60 rounded-lg border border-blue-100 items-center gap-1.5 overflow-x-auto text-xs no-scrollbar pr-8 sm:pr-3 animate-in fade-in duration-200">
              <span className="text-slate-500 font-bold px-1 shrink-0">Chọn Part:</span>
              <button
                type="button"
                onClick={() => setSelectedPart('all')}
                className={`px-2.5 py-1 rounded-lg font-bold shrink-0 transition-colors cursor-pointer ${
                  selectedPart === 'all' ? 'bg-[#1E3A8A] text-white' : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                }`}
              >
                Tất cả Part
              </button>
              {[1, 2, 3, 4, 5, 6, 7].map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setSelectedPart(p)}
                  className={`px-2.5 py-1 rounded-lg font-bold shrink-0 transition-colors cursor-pointer ${
                    selectedPart === p ? 'bg-[#1E3A8A] text-white' : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                  }`}
                >
                  Part {p}
                </button>
              ))}
            </div>
            <div className="pointer-events-none absolute inset-y-0 right-0 w-8 rounded-r-lg bg-gradient-to-l from-blue-50 to-transparent sm:hidden" aria-hidden="true" />
            </div>
          )}

          {/* Collapsible Advanced Filters Drawer */}
          {showAdvancedFilters && (
            <div className="pt-4 border-t border-slate-100 space-y-4 animate-in fade-in slide-in-from-top-2 duration-200">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 text-xs">
                {/* 1. Difficulty */}
                <div className="space-y-1">
                  <label htmlFor="filter-difficulty-select" className="font-bold text-slate-700 block">Độ khó</label>
                  <select
                    id="filter-difficulty-select"
                    aria-label="Lọc theo độ khó"
                    value={selectedDifficulty}
                    onChange={(e) => setSelectedDifficulty(e.target.value as DifficultyFilter)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 font-semibold text-slate-800 cursor-pointer"
                  >
                    <option value="all">Tất cả độ khó</option>
                    <option value="Easy">Dễ (Easy)</option>
                    <option value="Medium">Trung bình (Medium)</option>
                    <option value="Hard">Khó (Hard)</option>
                  </select>
                </div>

                {/* 2. Question count */}
                <div className="space-y-1">
                  <label htmlFor="filter-qcount-select" className="font-bold text-slate-700 block">Số lượng câu</label>
                  <select
                    id="filter-qcount-select"
                    aria-label="Lọc theo số câu hỏi"
                    value={selectedQuestionCount}
                    onChange={(e) => setSelectedQuestionCount(e.target.value as QuestionCountFilter)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 font-semibold text-slate-800 cursor-pointer"
                  >
                    <option value="all">Tất cả số câu</option>
                    <option value="under_50">Dưới 50 câu</option>
                    <option value="50_to_100">50 - 100 câu</option>
                    <option value="200">200 câu (Full)</option>
                  </select>
                </div>

                {/* 3. Duration */}
                <div className="space-y-1">
                  <label htmlFor="filter-duration-select" className="font-bold text-slate-700 block">Thời lượng</label>
                  <select
                    id="filter-duration-select"
                    aria-label="Lọc theo thời lượng"
                    value={selectedDuration}
                    onChange={(e) => setSelectedDuration(e.target.value as DurationFilter)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 font-semibold text-slate-800 cursor-pointer"
                  >
                    <option value="all">Tất cả thời lượng</option>
                    <option value="under_45">Dưới 45 phút</option>
                    <option value="45_to_75">45 - 75 phút</option>
                    <option value="120">120 phút (Chuẩn ETS)</option>
                  </select>
                </div>

                {/* 4. Status */}
                <div className="space-y-1">
                  <label htmlFor="filter-status-select" className="font-bold text-slate-700 block">Trạng thái làm</label>
                  <select
                    id="filter-status-select"
                    aria-label="Lọc theo trạng thái bài làm"
                    value={selectedStatus}
                    onChange={(e) => setSelectedStatus(e.target.value as StatusFilter)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 font-semibold text-slate-800 cursor-pointer"
                  >
                    <option value="all">Tất cả trạng thái</option>
                    <option value="unattempted">Chưa làm</option>
                    <option value="in_progress">Đang làm dở</option>
                    <option value="completed">Đã hoàn thành</option>
                  </select>
                </div>

                {/* 5. Recent score */}
                <div className="space-y-1">
                  <label htmlFor="filter-recent-score-select" className="font-bold text-slate-700 block">Điểm gần nhất</label>
                  <select
                    id="filter-recent-score-select"
                    aria-label="Lọc theo điểm gần nhất"
                    value={selectedRecentScore}
                    onChange={(e) => setSelectedRecentScore(e.target.value as ScoreRangeFilter)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 font-semibold text-slate-800 cursor-pointer"
                  >
                    <option value="all">Tất cả mức điểm</option>
                    <option value="under_500">Dưới 500</option>
                    <option value="500_695">500 - 695</option>
                    <option value="700_850">700 - 850</option>
                    <option value="855_990">855 - 990 (Xuất sắc)</option>
                  </select>
                </div>

                {/* 6. Highest score */}
                <div className="space-y-1">
                  <label htmlFor="filter-highest-score-select" className="font-bold text-slate-700 block">Điểm cao nhất</label>
                  <select
                    id="filter-highest-score-select"
                    aria-label="Lọc theo điểm cao nhất"
                    value={selectedHighestScore}
                    onChange={(e) => setSelectedHighestScore(e.target.value as ScoreRangeFilter)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 font-semibold text-slate-800 cursor-pointer"
                  >
                    <option value="all">Tất cả mức điểm</option>
                    <option value="under_500">Dưới 500</option>
                    <option value="500_695">500 - 695</option>
                    <option value="700_850">700 - 850</option>
                    <option value="855_990">855 - 990 (Xuất sắc)</option>
                  </select>
                </div>
              </div>

              {/* Reset Filters Action */}
              <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                <span className="text-slate-500">
                  Đang lọc theo <strong className="text-[#1E3A8A]">{activeFiltersCount}</strong> điều kiện
                </span>
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold transition-colors cursor-pointer flex items-center gap-1"
                >
                  <RotateCcw className="w-3 h-3 text-slate-400" />
                  <span>Đặt lại tất cả bộ lọc</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Results Counter & Catalog Grid */}
        <div className="space-y-4">
          {!loading && (
          <div className="flex items-center justify-between text-xs text-slate-600 px-1">
            <span className="tabular-nums">
              Tìm thấy <strong className="text-[#1E3A8A] font-bold">{filteredTests.length}</strong> đề thi phù hợp
            </span>
            {activeFiltersCount > 0 && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="text-[#1E3A8A] hover:underline font-bold cursor-pointer"
              >
                Xóa tất cả bộ lọc ({activeFiltersCount})
              </button>
            )}
          </div>
          )}

          {loading ? (
            <div data-testid="mocktests-skeleton" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="bg-white dark:bg-[#131C31] rounded-xl border border-[#E7E5E4] dark:border-slate-800 p-5 sm:p-6 space-y-4 animate-pulse"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <div className="h-5 w-14 rounded-lg bg-slate-200/80 dark:bg-slate-800" />
                      <div className="h-5 w-16 rounded-lg bg-slate-200/70 dark:bg-slate-800" />
                    </div>
                    <div className="h-5 w-16 rounded-md bg-slate-200/80 dark:bg-slate-800" />
                  </div>
                  <div className="h-5 w-4/5 rounded-lg bg-slate-200/90 dark:bg-slate-800" />
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div className="h-4 w-20 rounded bg-slate-200/70 dark:bg-slate-800" />
                    <div className="h-4 w-24 rounded bg-slate-200/70 dark:bg-slate-800" />
                  </div>
                  <div className="h-10 w-full rounded-xl bg-slate-200/80 dark:bg-slate-800 mt-2" />
                </div>
              ))}
            </div>
          ) : catalogError && tests.length === 0 ? (
            <div role="alert" className="bg-white dark:bg-[#131C31] rounded-xl border border-rose-200 dark:border-rose-900 p-8 text-center space-y-3">
              <p className="text-sm font-semibold text-rose-700 dark:text-rose-300">{catalogError}</p>
              <button type="button" onClick={loadTestsCatalog} className="px-4 py-2 rounded-lg bg-[#1E3A8A] text-white text-xs font-bold cursor-pointer">Thử lại</button>
            </div>
          ) : filteredTests.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
              <EmptyState
                testId="mock-tests-filter-empty"
                icon="search"
                title="Không tìm thấy đề thi phù hợp"
                description="Hãy thử điều chỉnh hoặc xóa bớt tiêu chí lọc để xem thêm các bộ đề thi TOEIC khác."
                actionLabel="Đặt lại bộ lọc"
                onAction={handleResetFilters}
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {testsPagination.paginatedData.map((test) => {
                const stats = getTestStats(test.id);
                const displayTitle = cleanBranding(test.title);

                return (
                  <div
                    key={test.id}
                    data-testid="mocktest-card"
                    className="bg-white rounded-xl border border-slate-200/80 interactive-card p-4 sm:p-6 flex flex-col justify-between space-y-3 sm:space-y-4 relative group"
                  >
                    <div className="space-y-3.5">
                      {/* Card Header Badges */}
                      <div className="flex items-center justify-between gap-2 flex-nowrap">
                        <div className="flex items-center gap-1.5 min-w-0 overflow-hidden flex-nowrap">
                          {test.is_vip && (
                            <span className="px-2 py-0.5 rounded-lg bg-amber-50 text-amber-800 border border-amber-300 font-bold text-[11px] flex items-center gap-1 shadow-2xs whitespace-nowrap shrink-0">
                              <Crown className="w-3 h-3 text-amber-500 fill-amber-500 shrink-0" /> VIP Pro
                            </span>
                          )}

                          {Boolean(test.is_old_format || /old\s*format/i.test(test.title || test.name || '') || ['study4_229', 'study4_230', 'study4_231', 'study4_232', 'study4_265', 'study4_266', 'study4_267'].includes(test.id)) && (
                            <span className="px-2 py-0.5 rounded-lg bg-amber-100 text-amber-900 border border-amber-300 font-bold text-[10px] flex items-center gap-1 shadow-2xs whitespace-nowrap shrink-0">
                              Format Cũ - Tham Khảo
                            </span>
                          )}

                          <span
                            className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 ${
                              test.difficulty === 'Easy'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/60'
                                : test.difficulty === 'Hard'
                                ? 'bg-purple-50 text-purple-700 border border-purple-200/60'
                                : 'bg-amber-50 text-amber-700 border border-amber-200/60'
                            }`}
                          >
                            {test.difficulty}
                          </span>

                          <span className="hidden sm:inline-flex px-2 py-0.5 rounded-lg bg-blue-50 text-blue-700 border border-blue-200/60 text-[10px] font-bold whitespace-nowrap shrink-0">
                            {test.test_type === 'lr_full'
                              ? 'Full Test L&R'
                              : test.test_type === 'sw_speaking'
                              ? 'Speaking Test'
                              : test.test_type === 'sw_writing'
                              ? 'Writing Test'
                              : 'Luyện đề chuẩn'}
                          </span>
                        </div>

                        {/* Status badge */}
                        {stats.isInProgress ? (
                          <span className="px-2 py-0.5 rounded-md bg-[#EEF2FF] text-[#1E3A8A] border border-indigo-200 text-[10px] font-bold flex items-center gap-1 shrink-0 whitespace-nowrap">
                            <Clock className="w-3 h-3 text-sky-600" /> Đang làm dở
                          </span>
                        ) : stats.isCompleted ? (
                          <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-[#0F766E] border border-emerald-200 text-[10px] font-bold flex items-center gap-1 shrink-0 whitespace-nowrap">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" /> Đã làm
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-md bg-slate-50 text-slate-500 border border-slate-200 text-[10px] font-semibold shrink-0 whitespace-nowrap">
                            Chưa làm
                          </span>
                        )}
                      </div>

                      {/* Card Title */}
                      <h3
                        onClick={() => handleOpenTestModal(test, 'exam')}
                        title="Xem chi tiết đề thi"
                        className="text-base font-bold text-slate-900 group-hover:text-[#1E3A8A] transition-colors line-clamp-2 leading-snug cursor-pointer"
                      >
                        {displayTitle}
                      </h3>

                      {/* Meta Chips */}
                      <div className="grid grid-cols-2 gap-2 text-xs text-slate-600 pt-1">
                        <div className="flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>{test.duration_minutes} phút</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>{test.total_questions} câu hỏi</span>
                        </div>
                        <div className="hidden sm:flex items-center gap-1.5">
                          <Eye className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>{(test.views || 0).toLocaleString()} lượt xem</span>
                        </div>
                        <div className="hidden sm:flex items-center gap-1.5">
                          <Layers className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>{(test.attempts || 0).toLocaleString()} lượt thi</span>
                        </div>
                      </div>

                      {/* Audio & Image Availability Badges (Phase 11 - Desktop) */}
                      <div className="hidden sm:flex items-center gap-1.5 flex-wrap pt-0.5">
                        {(test.has_audio ?? (test.test_type === 'lr_full' || test.test_type === 'sw_speaking')) ? (
                          <span className="px-2 py-0.5 rounded-md bg-sky-50 text-sky-700 border border-sky-200/80 text-[10px] font-bold flex items-center gap-1">
                            <Headphones className="w-3 h-3 text-sky-600" /> Audio có sẵn
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 text-[10px] font-medium flex items-center gap-1">
                            <VolumeX className="w-3 h-3 text-slate-400" /> Audio đang cập nhật
                          </span>
                        )}

                        {(test.has_image ?? (test.test_type !== 'sw_writing')) ? (
                          <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200/80 text-[10px] font-bold flex items-center gap-1">
                            <ImageIcon className="w-3 h-3 text-indigo-600" /> Hình ảnh có sẵn
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 text-[10px] font-medium flex items-center gap-1">
                            <ImageIcon className="w-3 h-3 text-slate-400 opacity-60" /> Không có hình
                          </span>
                        )}
                      </div>

                      {/* Completed Scores Box */}
                      {stats.isCompleted && (
                        <div className="p-2.5 sm:p-3 bg-emerald-50/50 rounded-lg border border-emerald-100/80 flex items-center justify-between text-xs">
                          <div className="hidden sm:block">
                            <span className="text-emerald-800 text-[11px] block">Điểm gần nhất</span>
                            <strong className="text-emerald-700 text-sm font-black tabular-nums">{stats.recentScore}/990</strong>
                          </div>
                          <div className="flex items-center justify-between w-full sm:w-auto sm:block sm:text-right">
                            <span className="text-emerald-800 text-[11px] block">Điểm cao nhất</span>
                            <strong className="text-purple-700 text-sm font-black tabular-nums">{stats.highestScore}/990</strong>
                          </div>
                        </div>
                      )}

                      {/* In-progress bar */}
                      {stats.isInProgress && stats.inProg && (
                        <div className="p-3 bg-sky-50/50 rounded-lg border border-sky-100/80 space-y-1.5 text-xs">
                          <div className="flex items-center justify-between text-[11px] text-sky-800 font-semibold">
                            <span>Tiến độ đã lưu:</span>
                            <strong>
                              {stats.inProg.answeredCount} / {stats.inProg.totalQuestions} câu
                            </strong>
                          </div>
                          <div className="w-full h-1.5 bg-sky-200/60 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-sky-600 rounded-full transition-all duration-300"
                              style={{
                                width: `${Math.round(
                                  (stats.inProg.answeredCount / (stats.inProg.totalQuestions || 200)) * 100
                                )}%`,
                              }}
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Action Buttons */}
                    <div className="pt-3 border-t border-slate-100 space-y-2">
                      {stats.isInProgress ? (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleStartExam(test.id)}
                            className="w-full sm:flex-1 py-2.5 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white btn-primary-elevated btn-tactile active:scale-[0.98] text-xs font-bold shadow-xs transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" /> Tiếp tục làm bài
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenTestModal(test, 'exam')}
                            className="px-3 py-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
                            title="Chọn chế độ khác"
                          >
                            Đổi
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleCopyTestDeeplink(test.id);
                            }}
                            title="Sao chép liên kết đề thi"
                            aria-label="Sao chép liên kết đề thi"
                            className={`hidden sm:flex p-2.5 rounded-xl border transition-all cursor-pointer shrink-0 ${
                              copiedTestId === test.id
                                ? 'bg-emerald-50 border-emerald-300 text-emerald-600'
                                : 'border-slate-200 hover:border-blue-300 hover:bg-blue-50/50 text-slate-500 hover:text-[#1E3A8A]'
                            }`}
                          >
                            {copiedTestId === test.id ? <Check className="w-4 h-4 text-emerald-600" /> : <Link2 className="w-4 h-4" />}
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenTestModal(test, 'exam')}
                            className="w-full sm:flex-1 py-2.5 px-3 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white btn-primary-elevated btn-tactile active:scale-[0.98] text-xs font-bold shadow-xs transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" /> Thi thử
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenTestModal(test, 'practice')}
                            className="w-full sm:flex-1 py-2.5 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5 border border-slate-200"
                          >
                            <BookOpen className="w-3.5 h-3.5 text-[#1E3A8A]" /> Luyện tập
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleCopyTestDeeplink(test.id);
                            }}
                            title="Sao chép liên kết đề thi"
                            aria-label="Sao chép liên kết đề thi"
                            className={`hidden sm:flex p-2.5 rounded-xl border transition-all cursor-pointer shrink-0 ${
                              copiedTestId === test.id
                                ? 'bg-emerald-50 border-emerald-300 text-emerald-600'
                                : 'border-slate-200 hover:border-blue-300 hover:bg-blue-50/50 text-slate-500 hover:text-[#1E3A8A]'
                            }`}
                          >
                            {copiedTestId === test.id ? <Check className="w-4 h-4 text-emerald-600" /> : <Link2 className="w-4 h-4" />}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Catalog Pagination */}
          {filteredTests.length > 0 && (
            <div className="pt-4">
              <Pagination
                currentPage={testsPagination.currentPage}
                totalPages={testsPagination.totalPages}
                totalItems={testsPagination.totalItems}
                pageSize={testsPagination.pageSize}
                onPageChange={testsPagination.setPage}
                onPageSizeChange={testsPagination.setPageSize}
                pageSizeOptions={[6, 9, 12, 18, 30, 'all']}
                itemLabel="đề thi"
              />
            </div>
          )}
        </div>
      </div>
    )}

    {/* ----------------- TAB 2: LỊCH SỬ LÀM ĐỀ ----------------- */}
    {catalogTab === 'test_history' && (
      <div className="space-y-6">
        {/* Summary metrics for Test History */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
          <div className="p-4 bg-white rounded-xl border border-slate-200/80 shadow-xs">
            <div className="flex items-center gap-2 text-slate-500 text-xs font-semibold">
              <FileText className="w-4 h-4 text-[#1E3A8A]" />
              Tổng đề đã làm
            </div>
            <div className="text-2xl font-black text-slate-900 mt-1.5">
              {testHistoryList.length}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">lượt thi hoàn tất</div>
          </div>

          <div className="p-4 bg-white rounded-xl border border-slate-200/80 shadow-xs">
            <div className="flex items-center gap-2 text-slate-500 text-xs font-semibold">
              <Award className="w-4 h-4 text-purple-600" />
              Điểm cao nhất
            </div>
            <div className="text-2xl font-black text-purple-600 mt-1.5">
              {testHistoryList.length > 0 ? `${Math.max(0, ...testHistoryList.map(t => Number(t?.totalScore) || 0))}/990` : '--'}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">kỷ lục cá nhân</div>
          </div>

          <div className="p-4 bg-white rounded-xl border border-slate-200/80 shadow-xs">
            <div className="flex items-center gap-2 text-slate-500 text-xs font-semibold">
              <Clock className="w-4 h-4 text-[#1E3A8A]" />
              Điểm gần nhất
            </div>
            <div className="text-2xl font-black text-[#1E3A8A] mt-1.5">
              {testHistoryList.length > 0 && testHistoryList[0]?.totalScore !== undefined ? `${testHistoryList[0].totalScore}/990` : '--'}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">bài làm mới nhất</div>
          </div>

          <div className="p-4 bg-white rounded-xl border border-slate-200/80 shadow-xs">
            <div className="flex items-center gap-2 text-slate-500 text-xs font-semibold">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              Tỉ lệ đúng TB
            </div>
            <div className="text-2xl font-black text-emerald-600 mt-1.5">
              {testHistoryList.length > 0
                ? `${Math.round(testHistoryList.reduce((acc, t) => acc + (Number(t?.accuracy) || 0), 0) / Math.max(1, testHistoryList.length))}%`
                : '--'}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">độ chính xác trung bình</div>
          </div>
        </div>

        {/* Filter & Search Bar for Test History */}
        <div className="p-4 sm:p-5 bg-white rounded-xl border border-slate-200/80 shadow-xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={historySearchQuery}
              onChange={(e) => setHistorySearchQuery(e.target.value)}
              placeholder="Tìm theo tên đề hoặc mã đề..."
              className="w-full pl-10 pr-4 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-hidden focus:bg-white focus:ring-2 focus:ring-blue-600/20 focus:border-[#1E3A8A]"
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <select
              value={historyModeFilter}
              onChange={(e) => setHistoryModeFilter(e.target.value as any)}
              aria-label="Lọc chế độ thi"
              className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer focus:outline-hidden"
            >
              <option value="all">Tất cả chế độ</option>
              <option value="full">Full Test (200 câu)</option>
              <option value="listening">Listening (100 câu)</option>
              <option value="reading">Reading (100 câu)</option>
              <option value="part">Luyện từng Part</option>
            </select>

            <select
              value={historySortBy}
              onChange={(e) => setHistorySortBy(e.target.value as any)}
              aria-label="Sắp xếp kết quả"
              className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer focus:outline-hidden"
            >
              <option value="latest">Mới nhất trước</option>
              <option value="score_high">Điểm cao nhất</option>
              <option value="score_low">Điểm thấp nhất</option>
            </select>
          </div>
        </div>

        {/* Test History List */}
        {filteredTestHistory.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
            <EmptyState
              testId="test-history-empty"
              icon="history"
              title="Chưa có bài thi nào được ghi nhận"
              description="Bạn chưa làm đề thi nào theo bộ lọc này. Hãy vào Kho đề thi để thử sức với các bài thi chuẩn format ETS!"
              actionLabel="Vào kho đề thi ngay"
              onAction={() => setCatalogTab('catalog')}
            />
          </div>
        ) : (
          <div className="space-y-3">
            {testHistoryPagination.paginatedData.map((item) => {
              const modeLabel =
                item.mode === 'listening'
                  ? 'Listening'
                  : item.mode === 'reading'
                  ? 'Reading'
                  : item.mode === 'part'
                  ? `Part ${item.targetPart || 1}`
                  : 'Full Test';

                

return (
                <div
                  key={item.id}
                  className="p-4 sm:p-5 bg-white rounded-xl border border-slate-200/80 hover:border-blue-400 hover:shadow-sm transition-all flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2.5 py-0.5 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 text-xs font-bold">
                        {modeLabel}
                      </span>
                      <h4 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                        {cleanBranding(item.testTitle || item.testId)}
                      </h4>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5 text-slate-400" />
                        {safeFormatDateTime(item.completedAt)}
                      </span>
                      <span>•</span>
                      <span>Thời gian: {Math.max(1, Math.round((item.timeSpentSeconds || 0) / 60))} phút</span>
                      <span>•</span>
                      <span>
                        Số câu đúng: <strong className="text-slate-800">{item.totalCorrect}/{item.totalQuestions}</strong> ({item.accuracy}%)
                      </span>
                    </div>

                    {(item.listeningScore !== undefined || item.readingScore !== undefined) && (
                      <div className="flex items-center gap-3 pt-1 text-xs">
                        {item.listeningScore !== undefined && (
                          <span className="px-2.5 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 font-semibold text-[11px]">
                            LC: {item.listeningScore} pts {item.listeningCorrect ? `(${item.listeningCorrect})` : ''}
                          </span>
                        )}
                        {item.readingScore !== undefined && (
                          <span className="px-2.5 py-0.5 rounded-md bg-indigo-50 text-indigo-800 border border-indigo-200 font-semibold text-[11px]">
                            RC: {item.readingScore} pts {item.readingCorrect ? `(${item.readingCorrect})` : ''}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Score Badge and Actions */}
                  <div className="flex items-center gap-3 sm:gap-4 shrink-0 pt-2 md:pt-0 border-t md:border-t-0 border-slate-100 justify-between md:justify-end">
                    <div className="text-right">
                      <div className="text-xl sm:text-2xl font-black text-[#1E3A8A]">
                        {item.totalScore}
                        <span className="text-xs text-slate-400 font-normal"> / 990</span>
                      </div>
                      <div className="text-[10px] text-slate-400 font-semibold uppercase">Điểm đạt được</div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleReviewPastAttempt(item)}
                        className="px-3.5 py-2 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white btn-primary-elevated btn-tactile active:scale-[0.98] text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
                        title="Xem lại chi tiết từng câu hỏi và lời giải"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Xem lại</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleStartExam(item.testId, item.mode as any, item.targetPart)}
                        className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
                        title="Làm lại đề thi này"
                      >
                        <RotateCcw className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleCopyTestDeeplink(item.testId)}
                        className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 hover:text-[#1E3A8A] transition-colors cursor-pointer"
                        title="Sao chép liên kết đề thi"
                      >
                        <Link2 className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteAttempt(item.id)}
                        className="p-2 rounded-xl border border-slate-200 hover:bg-rose-50 text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
                        title="Xóa bài thi khỏi lịch sử"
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

        {/* Test History Pagination */}
        {filteredTestHistory.length > 0 && (
          <div className="pt-4">
            <Pagination
              currentPage={testHistoryPagination.currentPage}
              totalPages={testHistoryPagination.totalPages}
              totalItems={testHistoryPagination.totalItems}
              pageSize={testHistoryPagination.pageSize}
              onPageChange={testHistoryPagination.setPage}
              onPageSizeChange={testHistoryPagination.setPageSize}
              pageSizeOptions={[5, 10, 20, 50, 'all']}
              itemLabel="bài thi"
            />
          </div>
        )}
      </div>
    )}

    {/* ----------------- TAB 3: LỊCH SỬ CÂU HỎI ----------------- */}
    {catalogTab === 'question_history' && (
      <div className="space-y-6">
        {/* Summary metrics for Question History */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
          <div className="p-4 bg-white rounded-xl border border-slate-200/80 shadow-xs">
            <div className="flex items-center gap-2 text-slate-500 text-xs font-semibold">
              <Target className="w-4 h-4 text-[#1E3A8A]" />
              Tổng câu đã luyện
            </div>
            <div className="text-2xl font-black text-slate-900 mt-1.5">
              {questionHistoryList.length}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">lượt trả lời câu hỏi</div>
          </div>

          <div className="p-4 bg-white rounded-xl border border-slate-200/80 shadow-xs">
            <div className="flex items-center gap-2 text-slate-500 text-xs font-semibold">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              Số câu làm đúng
            </div>
            <div className="text-2xl font-black text-emerald-600 mt-1.5">
              {questionHistoryList.filter(q => q.isCorrect).length}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              {questionHistoryList.length > 0
                ? `${Math.round((questionHistoryList.filter(q => q.isCorrect).length / questionHistoryList.length) * 100)}% độ chính xác`
                : '--'}
            </div>
          </div>

          <div className="p-4 bg-white rounded-xl border border-slate-200/80 shadow-xs">
            <div className="flex items-center gap-2 text-slate-500 text-xs font-semibold">
              <X className="w-4 h-4 text-rose-500" />
              Số câu làm sai
            </div>
            <div className="text-2xl font-black text-rose-600 mt-1.5">
              {questionHistoryList.filter(q => !q.isCorrect).length}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">cần ôn luyện lại</div>
          </div>

          <div className="p-4 bg-white rounded-xl border border-slate-200/80 shadow-xs">
            <div className="flex items-center gap-2 text-slate-500 text-xs font-semibold">
              <Award className="w-4 h-4 text-purple-600" />
              Đã từng làm đúng
            </div>
            <div className="text-2xl font-black text-purple-600 mt-1.5">
              {historyStore.getCorrectQuestionsList().length}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">câu hỏi đã chinh phục</div>
          </div>
        </div>

        {/* Filter & Search Bar for Question History */}
        <div className="p-4 sm:p-5 bg-white rounded-xl border border-slate-200/80 shadow-xs space-y-3">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={qHistorySearch}
                onChange={(e) => setQHistorySearch(e.target.value)}
                placeholder="Tìm theo nội dung câu hỏi, mã câu..."
                className="w-full pl-10 pr-4 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-hidden focus:bg-white focus:ring-2 focus:ring-blue-600/20 focus:border-[#1E3A8A]"
              />
            </div>

            {/* Status Filter Buttons */}
            <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => setQHistoryStatusFilter('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  qHistoryStatusFilter === 'all'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Tất cả ({questionHistoryList.length})
              </button>
              <button
                type="button"
                onClick={() => setQHistoryStatusFilter('correct')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  qHistoryStatusFilter === 'correct'
                    ? 'bg-emerald-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Chỉ câu đúng ({questionHistoryList.filter(q => q.isCorrect).length})
              </button>
              <button
                type="button"
                onClick={() => setQHistoryStatusFilter('wrong')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  qHistoryStatusFilter === 'wrong'
                    ? 'bg-rose-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Chỉ câu sai ({questionHistoryList.filter(q => !q.isCorrect).length})
              </button>
            </div>
          </div>

          {/* Part filter pills */}
          <div className="relative">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1 pb-0.5 pr-8 sm:pr-0">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider shrink-0 mr-1">
              Part:
            </span>
            <button
              type="button"
              onClick={() => setQHistoryPartFilter('all')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold shrink-0 transition-colors cursor-pointer ${
                qHistoryPartFilter === 'all'
                  ? 'bg-[#1E3A8A] text-white shadow-2xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Tất cả
            </button>
            {[1, 2, 3, 4, 5, 6, 7].map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setQHistoryPartFilter(p)}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold shrink-0 transition-colors cursor-pointer ${
                  qHistoryPartFilter === p
                    ? 'bg-[#1E3A8A] text-white shadow-2xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                Part {p}
              </button>
            ))}
          </div>
          <div className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-white to-transparent sm:hidden" aria-hidden="true" />
          </div>
        </div>

        {/* Question History Cards List */}
        {filteredQuestionHistory.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
            <EmptyState
              testId="question-history-empty"
              icon="document"
              title="Chưa có câu hỏi nào theo bộ lọc này"
              description="Hãy luyện tập các phần Nghe, Đọc hoặc thi thử để hệ thống tự động lưu trữ câu hỏi và phân tích lịch sử làm bài của bạn."
            />
          </div>
        ) : (
          <div className="space-y-3">
            {qHistoryPagination.paginatedData.map((item) => (
              <div
                key={item.id}
                className={`p-4 sm:p-5 rounded-xl border transition-all ${
                  item.isCorrect
                    ? 'bg-white border-slate-200/80 hover:border-emerald-300'
                    : 'bg-white border-slate-200/80 hover:border-rose-300'
                }`}
              >
                <div className="flex items-center justify-between gap-3 pb-2.5 border-b border-slate-100 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2.5 py-0.5 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 text-xs font-bold">
                      Part {item.part} • {item.part <= 4 ? 'Listening' : 'Reading'}
                    </span>
                    {item.questionNumber && (
                      <span className="text-xs font-bold text-slate-600">
                        Câu #{item.questionNumber}
                      </span>
                    )}
                    {item.testId && (
                      <span className="text-[11px] text-slate-400">
                        ({item.testId})
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="text-[11px] text-slate-400">
                      {safeFormatDateTime(item.createdAt)}
                    </span>
                    {item.isCorrect ? (
                      <span className="px-2.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold inline-flex items-center gap-1 shadow-2xs">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Đã làm đúng
                      </span>
                    ) : (
                      <span className="px-2.5 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200 text-xs font-bold inline-flex items-center gap-1 shadow-2xs">
                        <X className="w-3.5 h-3.5 text-rose-600" /> Làm sai
                      </span>
                    )}
                  </div>
                </div>

                <div className="pt-3 space-y-2.5">
                  <p className="text-xs sm:text-sm font-semibold text-slate-900 leading-relaxed">
                    {item.questionText || `Câu hỏi Part ${item.part} chuẩn format ETS`}
                  </p>

                  <div className="flex flex-wrap items-center gap-3 text-xs pt-1">
                    <div className="flex items-center gap-2 px-3 py-1 rounded-xl bg-slate-50 border border-slate-200">
                      <span className="text-slate-500 font-medium">Bạn chọn:</span>
                      <strong className={item.isCorrect ? 'text-emerald-700 font-bold' : 'text-rose-700 font-bold'}>
                        {item.selectedOption || '--'}
                      </strong>
                    </div>

                    <div className="flex items-center gap-2 px-3 py-1 rounded-xl bg-emerald-50 border border-emerald-200">
                      <span className="text-emerald-700 font-medium">Đáp án chuẩn:</span>
                      <strong className="text-emerald-800 font-bold">{item.correctOption || '--'}</strong>
                    </div>

                    {item.testId && (
                      <button
                        type="button"
                        onClick={() => handleStartExam(item.testId || "")}
                        className="ml-auto text-xs font-bold text-[#1E3A8A] hover:text-blue-800 flex items-center gap-1 cursor-pointer"
                      >
                        <span>Luyện đề này</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}

            {/* Question History Pagination */}
            {filteredQuestionHistory.length > 0 && (
              <div className="pt-4">
                <Pagination
                  currentPage={qHistoryPagination.currentPage}
                  totalPages={qHistoryPagination.totalPages}
                  totalItems={qHistoryPagination.totalItems}
                  pageSize={qHistoryPagination.pageSize}
                  onPageChange={qHistoryPagination.setPage}
                  onPageSizeChange={qHistoryPagination.setPageSize}
                  pageSizeOptions={[10, 15, 30, 50, 'all']}
                  itemLabel="câu hỏi"
                />
              </div>
            )}
          </div>
        )}
      </div>
    )}

        {/* Mode & Part Selection Modal (Screenshots 1 & 2) */}
        {selectedTestForModal && (
          <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-200">
            <div className="bg-white rounded-xl max-w-2xl w-full p-5 sm:p-7 space-y-5 shadow-2xl max-h-[92vh] overflow-y-auto">
              {/* Modal Header */}
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="min-w-0 pr-3">
                  <h3 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                    {cleanBranding(selectedTestForModal.title)}
                  </h3>
                  <div className="text-xs text-slate-500 font-medium mt-1 flex items-center gap-2.5 flex-wrap">
                    <span>Chọn chế độ làm bài</span>
                    <span>•</span>
                    <span className="flex items-center gap-1 font-semibold text-slate-600">
                      <Eye className="w-3.5 h-3.5 text-slate-400" />
                      {(selectedTestForModal.views || 0).toLocaleString()} lượt xem
                    </span>
                    <span>•</span>
                    <span className="flex items-center gap-1 font-semibold text-slate-600">
                      <Layers className="w-3.5 h-3.5 text-slate-400" />
                      {(selectedTestForModal.attempts || 0).toLocaleString()} lượt thi
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleCopyModalDeeplink(selectedTestForModal.id, modalModeTab)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 hover:border-blue-300 hover:bg-blue-50/50 text-xs font-semibold text-slate-700 hover:text-[#1E3A8A] transition-colors cursor-pointer"
                    title="Sao chép liên kết đề thi"
                  >
                    {copiedModal ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Link2 className="w-3.5 h-3.5 text-slate-500" />}
                    <span className="hidden sm:inline">{copiedModal ? 'Đã sao chép link' : 'Sao chép link'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCloseTestModal}
                    className="p-1.5 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {Boolean(selectedTestForModal.is_old_format || /old\s*format/i.test(selectedTestForModal.title || selectedTestForModal.name || '') || ['study4_229', 'study4_230', 'study4_231', 'study4_232', 'study4_265', 'study4_266', 'study4_267'].includes(selectedTestForModal.id)) && (
                <div className="flex items-center gap-2.5 p-3 rounded-lg bg-amber-50 border border-amber-200/80 text-amber-900 text-xs font-medium">
                  <span className="px-2 py-0.5 rounded-md bg-amber-200/90 text-amber-900 font-bold text-[10px] shrink-0">
                    Format Cũ
                  </span>
                  <span>
                    Bộ đề theo cấu trúc giai đoạn trước năm 2018 (đoạn hội thoại ngắn hơn đề ETS mới), thích hợp luyện tập làm quen và tham khảo kiến thức nền tảng.
                  </span>
                </div>
              )}

              {/* Mode Tabs: [ 📝 Luyện thi ] vs [ 🎯 Luyện tập ] */}
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100/90 rounded-lg">
                <button
                  type="button"
                  onClick={() => setModalModeTab('exam')}
                  className={`py-2.5 px-4 rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                    modalModeTab === 'exam'
                      ? 'bg-[#1E3A8A] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <FileText className="w-4 h-4" /> Luyện thi
                </button>
                <button
                  type="button"
                  onClick={() => setModalModeTab('practice')}
                  className={`py-2.5 px-4 rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                    modalModeTab === 'practice'
                      ? 'bg-[#1E3A8A] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Target className="w-4 h-4" /> Luyện tập
                </button>
              </div>

              {modalModeTab === 'exam' ? (
                /* ================= TAB 1: LUYỆN THI (Screenshot 2) ================= */
                <div className="space-y-6 animate-in fade-in duration-150">
                  {/* Top 3 Quick Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {/* Full Test Card */}
                    <div className="p-4 rounded-lg border border-slate-200/90 bg-slate-50/60 hover:bg-blue-50/40 hover:border-blue-300 transition-all flex flex-col justify-between space-y-3">
                      <div>
                        <div className="font-bold text-slate-900 text-sm">Full Test</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">Làm như thi thật</div>
                        <div className="text-[11px] font-semibold text-slate-600 mt-2 flex items-center gap-1.5 flex-wrap">
                          <span>⏱ 120 phút</span>
                          <span>•</span>
                          <span>📄 200 câu</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleStartExam(selectedTestForModal.id, 'full')}
                          className="flex-1 py-2 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white btn-primary-elevated btn-tactile active:scale-[0.98] text-xs font-bold shadow-xs transition-colors cursor-pointer flex items-center justify-center gap-1"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" /> Bắt đầu
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopyOptionDeeplink(selectedTestForModal.id, { mode: 'full' })}
                          title="Sao chép liên kết Full Test"
                          className="p-2 rounded-xl border border-slate-200 hover:bg-blue-50 hover:border-blue-300 text-slate-500 hover:text-[#1E3A8A] transition-colors cursor-pointer shrink-0"
                        >
                          <Link2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Thi Listening Card */}
                    <div className="p-4 rounded-lg border border-slate-200/90 bg-slate-50/60 hover:bg-blue-50/40 hover:border-blue-300 transition-all flex flex-col justify-between space-y-3">
                      <div>
                        <div className="font-bold text-slate-900 text-sm">Thi Listening</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">Thi riêng phần nghe</div>
                        <div className="text-[11px] font-semibold text-slate-600 mt-2 flex items-center gap-1.5 flex-wrap">
                          <span>⏱ 45 phút</span>
                          <span>•</span>
                          <span>📄 100 câu</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleStartExam(selectedTestForModal.id, 'listening')}
                          className="flex-1 py-2 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white btn-primary-elevated btn-tactile active:scale-[0.98] text-xs font-bold shadow-xs transition-colors cursor-pointer flex items-center justify-center gap-1"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" /> Bắt đầu
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopyOptionDeeplink(selectedTestForModal.id, { mode: 'listening' })}
                          title="Sao chép liên kết Thi Listening"
                          className="p-2 rounded-xl border border-slate-200 hover:bg-blue-50 hover:border-blue-300 text-slate-500 hover:text-[#1E3A8A] transition-colors cursor-pointer shrink-0"
                        >
                          <Link2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Thi Reading Card */}
                    <div className="p-4 rounded-lg border border-slate-200/90 bg-slate-50/60 hover:bg-blue-50/40 hover:border-blue-300 transition-all flex flex-col justify-between space-y-3">
                      <div>
                        <div className="font-bold text-slate-900 text-sm">Thi Reading</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">Thi riêng phần đọc</div>
                        <div className="text-[11px] font-semibold text-slate-600 mt-2 flex items-center gap-1.5 flex-wrap">
                          <span>⏱ 75 phút</span>
                          <span>•</span>
                          <span>📄 100 câu</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleStartExam(selectedTestForModal.id, 'reading')}
                          className="flex-1 py-2 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white btn-primary-elevated btn-tactile active:scale-[0.98] text-xs font-bold shadow-xs transition-colors cursor-pointer flex items-center justify-center gap-1"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" /> Bắt đầu
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopyOptionDeeplink(selectedTestForModal.id, { mode: 'reading' })}
                          title="Sao chép liên kết Thi Reading"
                          className="p-2 rounded-xl border border-slate-200 hover:bg-blue-50 hover:border-blue-300 text-slate-500 hover:text-[#1E3A8A] transition-colors cursor-pointer shrink-0"
                        >
                          <Link2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Section: Thi theo Part */}
                  <div className="p-4 sm:p-5 rounded-xl border border-slate-200 bg-white space-y-4 shadow-2xs">
                    <div className="flex items-center justify-between pb-3 border-b border-slate-100 flex-wrap gap-2">
                      <div>
                        <h4 className="font-bold text-slate-900 text-sm">Thi theo Part</h4>
                        <p className="text-[11px] text-slate-500">Chọn Part cụ thể để thi thử</p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={examSelectedParts.length === 0}
                          onClick={() => {
                            const suggestedSecs = examSelectedParts.reduce(
                              (acc, p) => acc + (TOEIC_PARTS_INFO[p]?.recommendedMins || 10) * 60,
                              0
                            );
                            const chosenSecs = isCustomExamTime ? customExamMinutes * 60 : suggestedSecs;
                            handleStartExam(selectedTestForModal.id, 'parts', examSelectedParts, chosenSecs);
                          }}
                          className="py-2 px-4 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white btn-primary-elevated btn-tactile active:scale-[0.98] text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" /> Bắt đầu
                        </button>
                        <button
                          type="button"
                          disabled={examSelectedParts.length === 0}
                          onClick={() => handleCopyOptionDeeplink(selectedTestForModal.id, { mode: 'parts', parts: examSelectedParts })}
                          title="Sao chép liên kết Thi theo Part đã chọn"
                          className="p-2 rounded-xl border border-slate-200 hover:bg-blue-50 hover:border-blue-300 text-slate-500 hover:text-[#1E3A8A] transition-colors cursor-pointer disabled:opacity-40 shrink-0"
                        >
                          <Link2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Listening parts */}
                    <div className="space-y-2">
                      <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                        LISTENING
                      </span>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {[1, 2, 3, 4].map((p) => {
                          const isChecked = examSelectedParts.includes(p);
                          const info = TOEIC_PARTS_INFO[p];
                          return (
                            <button
                              key={p}
                              type="button"
                              onClick={() => {
                                setExamSelectedParts((prev) =>
                                  isChecked
                                    ? prev.length > 1
                                      ? prev.filter((x) => x !== p)
                                      : prev
                                    : [...prev, p].sort((a, b) => a - b)
                                );
                              }}
                              className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between ${
                                isChecked
                                  ? 'bg-blue-50/90 border-[#1E3A8A] text-blue-900 font-bold shadow-2xs'
                                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              <div>
                                <div className="text-xs font-bold">Part {p}</div>
                                <div className="text-[10px] text-slate-500 font-normal">({info?.defaultQs || 0} câu)</div>
                              </div>
                              <span
                                className={`w-4 h-4 rounded-md flex items-center justify-center text-[10px] ${
                                  isChecked ? 'bg-[#1E3A8A] text-white' : 'border border-slate-300 bg-white'
                                }`}
                              >
                                {isChecked && '✓'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Reading parts */}
                    <div className="space-y-2">
                      <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                        READING
                      </span>
                      <div className="grid grid-cols-3 gap-2">
                        {[5, 6, 7].map((p) => {
                          const isChecked = examSelectedParts.includes(p);
                          const info = TOEIC_PARTS_INFO[p];
                          return (
                            <button
                              key={p}
                              type="button"
                              onClick={() => {
                                setExamSelectedParts((prev) =>
                                  isChecked
                                    ? prev.length > 1
                                      ? prev.filter((x) => x !== p)
                                      : prev
                                    : [...prev, p].sort((a, b) => a - b)
                                );
                              }}
                              className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between ${
                                isChecked
                                  ? 'bg-blue-50/90 border-[#1E3A8A] text-blue-900 font-bold shadow-2xs'
                                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              <div>
                                <div className="text-xs font-bold">Part {p}</div>
                                <div className="text-[10px] text-slate-500 font-normal">({info?.defaultQs || 0} câu)</div>
                              </div>
                              <span
                                className={`w-4 h-4 rounded-md flex items-center justify-center text-[10px] ${
                                  isChecked ? 'bg-[#1E3A8A] text-white' : 'border border-slate-300 bg-white'
                                }`}
                              >
                                {isChecked && '✓'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Row: Thời gian làm bài with toggle Tự đặt */}
                    {(() => {
                      const suggestedMins = examSelectedParts.reduce(
                        (acc, p) => acc + (TOEIC_PARTS_INFO[p]?.recommendedMins || 10),
                        0
                      );
                      const totalQs = examSelectedParts.reduce(
                        (acc, p) => acc + (TOEIC_PARTS_INFO[p]?.defaultQs || 0),
                        0
                      );

                      return (
                        <div className="pt-3 border-t border-slate-100 space-y-3">
                          <div className="flex items-center justify-between flex-wrap gap-2 text-xs">
                            <span className="font-semibold text-slate-700 flex items-center gap-1.5">
                              <Clock className="w-4 h-4 text-slate-500" /> Thời gian làm bài:
                            </span>

                            <div className="flex items-center gap-3">
                              <label className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer font-medium">
                                <span>Tự đặt:</span>
                                <input
                                  type="checkbox"
                                  checked={isCustomExamTime}
                                  onChange={(e) => {
                                    setIsCustomExamTime(e.target.checked);
                                    if (e.target.checked && customExamMinutes <= 0) {
                                      setCustomExamMinutes(suggestedMins);
                                    }
                                  }}
                                  className="w-4 h-4 rounded accent-[#1E3A8A] cursor-pointer"
                                />
                              </label>

                              {isCustomExamTime ? (
                                <div className="flex items-center gap-1">
                                  <input
                                    type="number"
                                    min={1}
                                    max={180}
                                    value={customExamMinutes}
                                    onChange={(e) => setCustomExamMinutes(Math.max(1, parseInt(e.target.value) || 1))}
                                    className="w-16 px-2 py-1 border border-slate-300 rounded-lg text-xs font-bold text-center"
                                  />
                                  <span className="text-xs text-slate-600 font-semibold">phút</span>
                                </div>
                              ) : (
                                <span className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 font-bold text-xs border border-blue-200">
                                  ⏱ {suggestedMins} phút (thời gian đề xuất)
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center justify-between text-xs text-slate-500 font-medium pt-1">
                            <span>
                              📄 <strong>{totalQs}</strong> câu hỏi • Đã chọn {examSelectedParts.length} part
                            </span>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                </div>
              ) : (
                /* ================= TAB 2: LUYỆN TẬP (Screenshot 1) ================= */
                <div className="space-y-5 animate-in fade-in duration-150">
                  {/* Notice banner */}
                  <div className="p-3.5 bg-blue-50/80 rounded-lg border border-blue-200/80 text-blue-900 text-xs sm:text-sm font-medium flex items-center gap-2.5">
                    <Sparkles className="w-4 h-4 text-[#1E3A8A] shrink-0" />
                    <span>Chế độ Luyện tập: Xem đáp án và giải thích ngay sau mỗi câu/nhóm câu hỏi.</span>
                  </div>

                  {/* Section: Chọn Part để luyện tập */}
                  <div className="p-4 sm:p-5 rounded-xl border border-slate-200 bg-white space-y-4 shadow-2xs">
                    <div className="flex items-center justify-between pb-3 border-b border-slate-100 flex-wrap gap-2">
                      <div>
                        <h4 className="font-bold text-slate-900 text-sm">Chọn Part để luyện tập</h4>
                        <p className="text-[11px] text-slate-500">Hỗ trợ tra từ, lưu từ vựng, song ngữ và dẫn chứng</p>
                      </div>
                      <button
                        type="button"
                        disabled={practiceSelectedParts.length === 0}
                        onClick={() => handleStartPractice(selectedTestForModal.id, practiceSelectedParts)}
                        className="py-2 px-4 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white btn-primary-elevated btn-tactile active:scale-[0.98] text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" /> Bắt đầu
                      </button>
                    </div>

                    {/* Option: Chọn tất cả 7 Part */}
                    {(() => {
                      const isAll7 = practiceSelectedParts.length === 7;
                      return (
                        <button
                          type="button"
                          onClick={() => {
                            setPracticeSelectedParts(isAll7 ? [1] : [1, 2, 3, 4, 5, 6, 7]);
                          }}
                          className={`w-full p-3 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between ${
                            isAll7
                              ? 'bg-blue-50/90 border-[#1E3A8A] text-blue-900 font-bold'
                              : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <span
                              className={`w-4 h-4 rounded-md flex items-center justify-center text-[10px] ${
                                isAll7 ? 'bg-[#1E3A8A] text-white' : 'border border-slate-300 bg-white'
                              }`}
                            >
                              {isAll7 && '✓'}
                            </span>
                            <span className="text-xs font-bold">Chọn tất cả 7 Part (200 câu)</span>
                          </div>
                          <span className="text-[11px] text-[#1E3A8A] font-semibold">Full Test</span>
                        </button>
                      );
                    })()}

                    {/* Part list checkboxes */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      {[1, 2, 3, 4, 5, 6, 7].map((p) => {
                        const isChecked = practiceSelectedParts.includes(p);
                        const info = TOEIC_PARTS_INFO[p];
                        return (
                          <button
                            key={p}
                            type="button"
                            onClick={() => {
                              setPracticeSelectedParts((prev) =>
                                isChecked
                                  ? prev.length > 1
                                    ? prev.filter((x) => x !== p)
                                    : prev
                                  : [...prev, p].sort((a, b) => a - b)
                              );
                            }}
                            className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between ${
                              isChecked
                                ? 'bg-blue-50/90 border-[#1E3A8A] text-blue-900 font-bold'
                                : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            <div className="flex items-center gap-2.5">
                              <span
                                className={`w-4 h-4 rounded-md flex items-center justify-center text-[10px] ${
                                  isChecked ? 'bg-[#1E3A8A] text-white' : 'border border-slate-300 bg-white'
                                }`}
                              >
                                {isChecked && '✓'}
                              </span>
                              <div>
                                <span className="font-bold">{info?.title || `Part ${p}`}</span>
                                <span className="text-[11px] text-slate-500 block font-normal">{info?.desc}</span>
                              </div>
                            </div>
                            <span className="text-[11px] font-semibold text-slate-500">
                              {info?.defaultQs || 0} câu
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Footer */}
                    {(() => {
                      const totalQs = practiceSelectedParts.length === 7
                        ? 200
                        : practiceSelectedParts.reduce(
                            (acc, p) => acc + (TOEIC_PARTS_INFO[p]?.defaultQs || 0),
                            0
                          );
                      return (
                        <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600 font-medium">
                          <span>
                            📄 <strong>{totalQs}</strong> câu hỏi • Đã chọn {practiceSelectedParts.length} part
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleStartPractice(selectedTestForModal.id, practiceSelectedParts)}
                              className="py-1.5 px-3 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white btn-primary-elevated btn-tactile active:scale-[0.98] text-xs font-bold transition-colors cursor-pointer flex items-center gap-1"
                            >
                              <Play className="w-3 h-3 fill-current" /> Bắt đầu luyện
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCopyPracticeDeeplink(selectedTestForModal.id, practiceSelectedParts)}
                              title="Sao chép liên kết Luyện tập các Part đã chọn"
                              className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 hover:border-blue-300 text-slate-600 hover:text-[#1E3A8A] transition-colors cursor-pointer shrink-0"
                            >
                              <Link2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Floating Toast Notification */}
        {toastMessage && (
          <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-xl shadow-xl text-xs font-bold flex items-center gap-2 animate-in fade-in slide-in-from-bottom-2">
            <Check className="w-4 h-4 text-emerald-400" />
            <span>{toastMessage}</span>
          </div>
        )}
      </div>
    </div>
  );
};

export const MockTestsPage: React.FC<MockTestsPageProps> = (props) => {
  const { user } = useAuth();

  if (!user) {
    return (
      <AuthRequiredGate
        featureName="Kho Đề thi thử TOEIC"
        featureDesc="Thi thử 200 câu format chuẩn ETS với audio phòng thi, đồng hồ đếm ngược và chấm điểm tự động. Vui lòng đăng nhập để bắt đầu thi thử."
        onNavigate={props.onNavigate}
        onOpenAuth={props.onOpenAuth}
        onOpenRBAC={props.onOpenRBAC}
      />
    );
  }

  return <MockTestsPageInner {...props} />;
};
