import { readStudyDraft, saveStudyDraft, studyDraftKey } from '../services/studyDraft';
import { matchesStudyId, publicStudyId } from '../utils/publicStudyId';
import { AuthRequiredGate } from '../components/AuthRequiredGate';
import { PageHeader } from '../components/common/PageHeader';
import { SegmentedTabs } from '../components/ui/SegmentedTabs';

import React, { useState, useEffect, useRef } from 'react';
import { useSafeTimers } from '../hooks/useSafeTimers';

import {
  ArrowRight,

  CheckCircle2,

  XCircle,

  RotateCcw,

  ChevronRight,

  BarChart3,

  ShoppingBag,

  FileText,

  Trash2,
  MoreHorizontal
} from 'lucide-react';

import { practiceProgressStore } from '../services/practiceProgressStore';
import { getSwrCache, setSwrCache } from '../utils/swrCache';

import { VocabBasketModal } from '../components/VocabBasketModal';

import { LevelTheoryModal } from '../components/LevelTheoryModal';

import { AIAssessmentDrawer } from '../components/AIAssessmentDrawer';

import { Sparkles } from 'lucide-react';

import { historyStore } from '../services/historyStore';

import { api, createClientAttemptId } from '../services/api';

import { Question } from '../types';

import { FocusedPracticeRoom } from '../components/FocusedPracticeRoom';

import { useAuth } from '../context/AuthContext';



interface ListeningPracticePageProps {

  onNavigate: (path: string) => void;

  onFocusModeChange?: (active: boolean) => void;

  onOpenAuth?: (tab?: 'login' | 'register') => void;

  onOpenRBAC?: () => void;

}



type TabType = 'dictation' | 'part1' | 'part2' | 'part3' | 'part4';

type YearFilter = '2026' | '2024' | '2023' | 'retry';



interface LevelCardInfo {

  levelKey: string;

  title: string;

  badge: string;

  scoreRange: string;

}



const PART1_LEVEL_CONFIGS: LevelCardInfo[] = [

  { levelKey: 'Level 1', title: 'Level 1 – Dưới 300', badge: '< 300', scoreRange: 'Dưới 300' },

  { levelKey: 'Level 2', title: 'Level 2 – 300–500', badge: '300–500', scoreRange: '300–500' },

  { levelKey: 'Level 3', title: 'Level 3 – 500–700', badge: '500–700', scoreRange: '500–700' },

  { levelKey: 'Level 4', title: 'Level 4 – 700–990', badge: '700–990', scoreRange: '700–990 (Master)' },

];

const getMappedListeningLevelKeys = (fourLevelKey: string, byLevel?: Record<string, number>): string[] => {
  const hasEightLevels = Boolean(
    byLevel && ['Level 5', 'Level 6', 'Level 7', 'Level 8'].some((k) => (byLevel[k] ?? byLevel[k.toLowerCase()] ?? 0) > 0)
  );
  if (!hasEightLevels) return [fourLevelKey];
  switch (fourLevelKey) {
    case 'Level 1': return ['Level 1', 'Level 2'];
    case 'Level 2': return ['Level 3', 'Level 4'];
    case 'Level 3': return ['Level 5', 'Level 6'];
    case 'Level 4': return ['Level 7', 'Level 8'];
    default: return [fourLevelKey];
  }
};



const isLevelRecommendedForTarget = (levelKey: string, targetScore: number, isFourLevels = false): boolean => {
  if (isFourLevels) {
    if (targetScore < 300) return levelKey === 'Level 1';
    if (targetScore < 500) return levelKey === 'Level 2';
    if (targetScore < 700) return levelKey === 'Level 3';
    return levelKey === 'Level 4';
  }
  if (targetScore < 200) return levelKey === 'Level 1';
  if (targetScore < 300) return levelKey === 'Level 2';
  if (targetScore < 400) return levelKey === 'Level 3';
  if (targetScore < 500) return levelKey === 'Level 4';
  if (targetScore < 600) return levelKey === 'Level 5';
  if (targetScore < 700) return levelKey === 'Level 6';
  if (targetScore <= 800) return levelKey === 'Level 7';
  return levelKey === 'Level 8';
};

const ListeningPracticePageInner: React.FC<ListeningPracticePageProps> = ({

  onNavigate,

  onFocusModeChange,

  onOpenAuth,

  onOpenRBAC: _onOpenRBAC,

}) => {
  const { setSafeTimeout } = useSafeTimers();

  const { user, profile } = useAuth();
  const targetScore = Number(profile?.target_score ?? (user as any)?.target_score ?? 650);
  const [openMenuLevelKey, setOpenMenuLevelKey] = useState<string | null>(null);
  useEffect(() => {
    if (!openMenuLevelKey) return;
    const close = () => setOpenMenuLevelKey(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [openMenuLevelKey]);





  const [activeTab, setActiveTab] = useState<TabType>(() => {

    if (typeof window !== 'undefined') {

      const p = new URLSearchParams(window.location.search);

      const partParam = p.get('part');

      if (partParam === '1' || partParam === 'part1') return 'part1';

      if (partParam === '2' || partParam === 'part2') return 'part2';

      if (partParam === '3' || partParam === 'part3') return 'part3';

      if (partParam === '4' || partParam === 'part4') return 'part4';

      if (partParam === 'dictation') return 'dictation';

    }

    return 'part1';

  });

  const [isAIAssessmentOpen, setIsAIAssessmentOpen] = useState<boolean>(() => {

    if (typeof window !== 'undefined') {

      const p = new URLSearchParams(window.location.search);

      return p.get('ai') === '1' || p.get('ai') === 'true';

    }

    return false;

  });

  const [aiTimeRange, _setAiTimeRange] = useState<'7d' | '30d' | 'all'>(() => {

    if (typeof window !== 'undefined') {

      const p = new URLSearchParams(window.location.search);

      const r = p.get('range');

      if (r === '7d' || r === '30d' || r === 'all') return r;

    }

    return 'all';

  });



  const syncAssessmentUrl = (open: boolean, range?: string) => {

    if (typeof window === 'undefined') return;

    try {

      const url = new URL(window.location.href);

      if (open) {

        url.searchParams.set('ai', '1');

        if (range) url.searchParams.set('range', range);

      } else {

        url.searchParams.delete('ai');

        url.searchParams.delete('range');

      }

      window.history.replaceState({}, '', url.toString());

    } catch {}

  };

  const [viewMode, setViewMode] = useState<'catalog' | 'runner'>('catalog');



  useEffect(() => {

    onFocusModeChange?.(viewMode === "runner");

    return () => {

      onFocusModeChange?.(false);

    };

  }, [viewMode, onFocusModeChange]);

  const [activeFilterName, setActiveFilterName] = useState<string>('');



  const [, setStoreVersion] = useState(0);

  const [isVocabBasketOpen, setIsVocabBasketOpen] = useState(false);

  const [theoryModalData, setTheoryModalData] = useState<{ isOpen: boolean; title: string; levelKey: string } | null>(null);

  const [resetConfirmModal, setResetConfirmModal] = useState<{ isOpen: boolean; levelKey: string; title: string } | null>(null);

  const [activeLevelKey, setActiveLevelKey] = useState<string>('part1_Level 1');



  const getPartNumber = (tab: TabType): number => {

    switch (tab) {

      case 'part1': return 1;

      case 'part2': return 2;

      case 'part3': return 3;

      case 'part4': return 4;

      default: return 1;

    }

  };


  const handleTabChange = (newTab: TabType) => {

    setActiveTab(newTab);

    setCurrentIndex(0);

    try {

      const url = new URL(window.location.href);

      const partVal = newTab === 'dictation' ? 'dictation' : String(getPartNumber(newTab));

      url.searchParams.set('part', partVal);

      url.searchParams.delete('level');

      url.searchParams.delete('category');

      url.searchParams.delete('q');

      url.searchParams.delete('qid');

      window.history.replaceState({}, '', url.toString());

    } catch {}

  };



  // Sync URL when question changes in runner

  const handleRunnerIndexChange = (newIdx: number) => {

    if (typeof window === 'undefined' || viewMode !== 'runner') return;

    try {

      const url = new URL(window.location.href);

      url.searchParams.set('part', String(getPartNumber(activeTab)));

      if (activeFilterName?.includes('Level')) {

        const lvl = activeFilterName.match(/Level \d+/i)?.[0];

        if (lvl) url.searchParams.set('level', lvl);

      }

      url.searchParams.set('q', String(newIdx + 1));

      const currentQuestion = runnerQuestions[newIdx];

      if (currentQuestion?.id != null) url.searchParams.set('qid', publicStudyId(String(currentQuestion.id)));

      window.history.replaceState({}, '', url.toString());

    } catch {}

  };



  useEffect(() => {

    const unsub = practiceProgressStore.subscribe(() => {

      setStoreVersion((v) => v + 1);

    });

    return unsub;

  }, []);



  const [dictationYear, setDictationYear] = useState<YearFilter>('2026');



  const [partMeta, setPartMeta] = useState<{

    by_level: Record<string, number>;
    display_levels?: Record<string, number>;

    by_photo_type: Record<string, number>;

    by_question_type: Record<string, number>;

    by_special_type: Record<string, number>;

  }>({

    by_level: {},

    by_photo_type: {},

    by_question_type: {},

    by_special_type: {},

  });

  const [partMetaLoaded, setPartMetaLoaded] = useState(false);

  const [partMetaFailed, setPartMetaFailed] = useState(false);

  const partMetaRequestId = useRef(0);

  const partCountLabel = (count: number) => !partMetaLoaded

    ? 'Đang tải số câu'

    : partMetaFailed ? 'Không tải được số câu' : `${count} câu hỏi`;



  const [runnerQuestions, setRunnerQuestions] = useState<Question[]>([]);

  const [runnerPassages, setRunnerPassages] = useState<any[]>([]);

  const [currentPassageIndex, setCurrentPassageIndex] = useState(0);

  const [_passageAnswers, setPassageAnswers] = useState<Record<string, string>>({});

  const [_submittedPassages, setSubmittedPassages] = useState<Record<number, boolean>>({});

  const [_showPassageTranscript, setShowPassageTranscript] = useState(false);

  const [currentIndex, setCurrentIndex] = useState(0);

  const [userAnswers, setUserAnswers] = useState<Record<number, string>>({});

  const [submittedQuestions, setSubmittedQuestions] = useState<Record<number, boolean>>({});

  const [_flaggedQuestions, setFlaggedQuestions] = useState<Record<number, boolean>>({});

  const [_showTranscript, setShowTranscript] = useState(false);

  const [_hideChoicesWhileListening, _setHideChoicesWhileListening] = useState(false);

  const [_savedVocabs, setSavedVocabs] = useState<Record<string, boolean>>({});

  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [isRunnerLoading, setIsRunnerLoading] = useState(false);



  const audioRef = useRef<HTMLAudioElement | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);

  const [_audioCurrentTime, setAudioCurrentTime] = useState(0);

  const [_audioDuration, setAudioDuration] = useState(0);

  const [playbackRate, setPlaybackRate] = useState<number>(1.0);

  const [_listenCount, setListenCount] = useState<number>(0);



  const showToast = (msg: string) => {

    setToastMessage(msg);

    setSafeTimeout(() => {

      setToastMessage(null);

    }, 2800);

  };



  const loadCatalogMeta = async (tab: TabType) => {

    const requestId = ++partMetaRequestId.current;

    if (tab === 'dictation') {

      setPartMetaLoaded(true);

      return;

    }

    const partNum = getPartNumber(tab);
    const cacheKey = `listening:meta:${partNum}`;
    const cachedMeta = getSwrCache<any>(cacheKey);
    if (cachedMeta) {
      setPartMeta({
        by_level: cachedMeta.by_level || {},
        display_levels: cachedMeta.display_levels,
        by_photo_type: cachedMeta.by_photo_type || {},
        by_question_type: cachedMeta.by_question_type || {},
        by_special_type: cachedMeta.by_special_type || {},
      });
      setPartMetaFailed(false);
      setPartMetaLoaded(true);
    } else {
      setPartMetaLoaded(false);
      setPartMetaFailed(false);
      setPartMeta({ by_level: {}, by_photo_type: {}, by_question_type: {}, by_special_type: {} });
    }
    try {
      const res = await api.getPracticeByPart(partNum, { limit: 1, metadataOnly: true });
      if (requestId !== partMetaRequestId.current) return;
      setSwrCache(cacheKey, res);
      setPartMeta({
        by_level: res.by_level || {},
        display_levels: res.display_levels,
        by_photo_type: res.by_photo_type || {},
        by_question_type: res.by_question_type || {},
        by_special_type: res.by_special_type || {},
      });

      if (res.by_level) {

        PART1_LEVEL_CONFIGS.forEach((cfg) => {

          const mappedKeys = getMappedListeningLevelKeys(cfg.levelKey, res.by_level);

          const mappedTotal = res.display_levels?.[cfg.levelKey] ?? mappedKeys.reduce(

            (sum, key) => sum + Number(res.by_level?.[key] ?? res.by_level?.[key.toLowerCase()] ?? 0),

            0

          );

          if (mappedTotal > 0) {

            practiceProgressStore.updateTotalQuestions(`${tab}_${cfg.levelKey}`, mappedTotal);

          }

        });

      }

    } catch (err) {

      console.error('Failed to load part metadata', err);

      if (requestId === partMetaRequestId.current) setPartMetaFailed(true);

    } finally {

      if (requestId === partMetaRequestId.current) setPartMetaLoaded(true);

    }

  };



  useEffect(() => {

    if (viewMode === 'catalog') {

      loadCatalogMeta(activeTab);

    }

  }, [activeTab, viewMode]);



  const handleStartPractice = async (

    filterType: 'level' | 'category',

    filterValue: string,

    titleLabel: string,

    targetQIndex?: number,

    partOverride?: number

  ) => {

    if (!user) {

      onOpenAuth?.('login');

      return;

    }

    const partNum = partOverride || getPartNumber(activeTab);

    const targetTab: TabType = partNum === 1 ? 'part1' : partNum === 2 ? 'part2' : partNum === 3 ? 'part3' : partNum === 4 ? 'part4' : activeTab;

    if (activeTab !== targetTab) {

      setActiveTab(targetTab);

    }

    const fullKey = filterType === 'level' ? `${targetTab}_${filterValue}` : `${targetTab}_${filterValue}`;

    setActiveLevelKey(fullKey);

    setIsRunnerLoading(true);

    setRunnerQuestions([]);

    setRunnerPassages([]);

    setViewMode('runner');

    setActiveFilterName(titleLabel);

    setCurrentIndex(0);

    setUserAnswers({});

    setSubmittedQuestions({});

    setFlaggedQuestions({});

    setShowTranscript(false);

    setListenCount(0);

    setIsPlaying(false);



    const cachedContentKey = studyDraftKey('practice-content', user.id, 'listening');
    const hasVip = Boolean(user.is_vip || user.role === 'vip' || user.role === 'admin');
    const restoreCachedContent = () => {
      const cached = readStudyDraft<{ levelKey: string; questions: Question[]; passages: any[]; vip: boolean }>(cachedContentKey);
      if (cached?.levelKey !== fullKey || !Array.isArray(cached.questions) || !cached.questions.length || (cached.vip && !hasVip)) return false;
      setRunnerQuestions(cached.questions);
      setRunnerPassages(cached.passages ?? []);
      setViewMode('runner');
      return true;
    };

    try {
      if (!navigator.onLine && restoreCachedContent()) return;

      const params: any = { limit: 5000 };

      if (filterType === 'level') {

        params.level = getMappedListeningLevelKeys(filterValue, partMeta.by_level).join(',');

      } else {

        params.category = filterValue;

      }

      const res = await api.getPracticeByPart(partNum, params);

      const rawQs: Question[] = res.questions || [];

      const allQs: Question[] = rawQs.filter((q) => !q.part || Number(q.part) === partNum);

      const requestedQuestionId = new URLSearchParams(window.location.search).get('qid');

      const effectiveTotal = res.total && res.total > allQs.length ? res.total : allQs.length;

      practiceProgressStore.updateTotalQuestions(fullKey, effectiveTotal);

      const stats = practiceProgressStore.getLevelStats(fullKey, effectiveTotal);



      // Keep all questions so drawer, indicator and progress match total questions

      let finalQs = allQs;

      const isVipUser = Boolean(user?.is_vip || user?.role === 'vip' || user?.role === 'admin');
      const mappedLevelsForGate = getMappedListeningLevelKeys(filterValue, partMeta.by_level);
      const isAdvancedLevel = mappedLevelsForGate.some((lvlKey) => {
        const lvlNum = parseInt(String(lvlKey || '').replace(/\D+/g, ''), 10);
        return Number.isFinite(lvlNum) && lvlNum >= 3;
      });
      if (filterType === 'level' && isAdvancedLevel && !isVipUser) {
        let freeEnd = Math.min(5, allQs.length);
        if ((partNum === 3 || partNum === 4) && freeEnd > 0 && freeEnd < allQs.length) {
          const lastQ = allQs[freeEnd - 1] as any;
          const lastPid = String(lastQ?.passage_id || '').trim();
          const lastAud = String(lastQ?.audio_url || '').trim();
          if (lastPid) {
            while (freeEnd < allQs.length && String((allQs[freeEnd] as any)?.passage_id || '').trim() === lastPid) {
              freeEnd++;
            }
          } else if (lastAud) {
            while (freeEnd < allQs.length && String(allQs[freeEnd]?.audio_url || '').trim() === lastAud) {
              freeEnd++;
            }
          }
        }
        finalQs = allQs.slice(0, freeEnd);
        showToast('👑 Gói Thường: Giới hạn 5 câu luyện tập ở Level nâng cao. Nâng cấp VIP để mở toàn bộ câu hỏi!');
      }

      setRunnerQuestions(finalQs);

      const questionIdIndex = requestedQuestionId

        ? finalQs.findIndex((question) => matchesStudyId(question.id || question.question_number, requestedQuestionId))

        : -1;

      const requestedIndex = questionIdIndex >= 0 ? questionIdIndex : targetQIndex;



      // If explicit target question index was requested via deeplink (e.g. ?q=1), respect it

      if (typeof requestedIndex === 'number' && requestedIndex >= 0 && requestedIndex < finalQs.length) {

        setCurrentIndex(requestedIndex);

      } else {

        // Automatically jump to the first unanswered question (skip both correct & wrong)

        const answeredIds = new Set([

          ...stats.correctIds,

          ...stats.wrongIds,

          ...Object.keys(practiceProgressStore.getLevelData(fullKey).answeredQuestions || {})

        ]);

        const firstUnansweredIndex = finalQs.findIndex((q) => !answeredIds.has(String(q.id)));

        if (firstUnansweredIndex > 0) {

          setCurrentIndex(firstUnansweredIndex);

          showToast(`Tự động chuyển đến câu ${firstUnansweredIndex + 1} chưa làm! (${stats.answered} câu đã hoàn thành)`);

        } else if (firstUnansweredIndex === -1 && finalQs.length > 0) {

          setCurrentIndex(finalQs.length - 1);

          showToast(`Bạn đã hoàn thành tất cả ${finalQs.length} câu của phần này!`);

        } else {

          setCurrentIndex(0);

        }

      }

      const passages = (partNum === 3 || partNum === 4) ? (res.passages || []) : [];
      setRunnerPassages(passages);
      if (finalQs.length) saveStudyDraft(cachedContentKey, { levelKey: fullKey, questions: finalQs, passages, vip: hasVip });

      setCurrentPassageIndex(0);

      setPassageAnswers({});

      setSubmittedPassages({});

      setShowPassageTranscript(false);



      // Sync URL immediately

      try {

        const url = new URL(window.location.href);

        url.searchParams.set('part', String(partNum));

        if (filterType === 'level') {

          url.searchParams.set('level', filterValue);

        } else {

          url.searchParams.set('category', filterValue);

        }

        const activeIndex = typeof requestedIndex === 'number' && requestedIndex >= 0 ? requestedIndex : 0;

        url.searchParams.set('q', String(activeIndex + 1));

        const activeQuestion = finalQs[activeIndex];

        if (activeQuestion?.id != null) url.searchParams.set('qid', publicStudyId(String(activeQuestion.id)));

        window.history.replaceState({}, '', url.toString());

      } catch {}

    } catch (err) {
      if ((!navigator.onLine || (err && typeof err === 'object' && 'isNetworkError' in err && err.isNetworkError)) && restoreCachedContent()) return;

      console.error('Failed to load runner questions', err);

      setViewMode('catalog');

      setRunnerQuestions([]);

      setRunnerPassages([]);

      showToast('Không thể tải danh sách câu hỏi. Vui lòng thử lại!');

    } finally {

      setIsRunnerLoading(false);

    }

  };



  // Deeplink auto-resume on mount or URL change

  useEffect(() => {

    if (typeof window === 'undefined') return;

    const params = new URLSearchParams(window.location.search);

    const urlPart = params.get('part');

    if (urlPart === 'dictation') {

      onNavigate(`/practice/dictation${window.location.search}`);

      return;

    }

    if (urlPart) {

      if ((urlPart === '1' || urlPart === 'part1') && activeTab !== 'part1') {

        setActiveTab('part1');

        return;

      }

      if ((urlPart === '2' || urlPart === 'part2') && activeTab !== 'part2') {

        setActiveTab('part2');

        return;

      }

      if ((urlPart === '3' || urlPart === 'part3') && activeTab !== 'part3') {

        setActiveTab('part3');

        return;

      }

      if ((urlPart === '4' || urlPart === 'part4') && activeTab !== 'part4') {

        setActiveTab('part4');

        return;

      }

      if (urlPart === 'dictation' && activeTab !== 'dictation') {

        setActiveTab('dictation');

        return;

      }

    }

    const urlLevel = params.get('level');

    const urlCategory = params.get('category');

    const urlQ = parseInt(params.get('q') || '1', 10);



    if (urlLevel && viewMode === 'catalog') {

      const targetLvl = urlLevel.startsWith('Level') ? urlLevel : `Level ${urlLevel}`;

      const partNum = getPartNumber(activeTab);

      const filterTitle = `Part ${partNum} · ${targetLvl}`;

      handleStartPractice('level', targetLvl, filterTitle, urlQ > 0 ? urlQ - 1 : 0, partNum);

    } else if (urlCategory && viewMode === 'catalog') {

      handleStartPractice('category', urlCategory, urlCategory, urlQ > 0 ? urlQ - 1 : 0);

    }

  }, [activeTab]);


  // Retry ONLY wrong questions in a level

  const handleRetryWrong = async (levelKey: string, titleLabel: string, partOverride?: number) => {

    const partNum = partOverride || getPartNumber(activeTab);

    const targetTab: TabType = partNum === 1 ? 'part1' : partNum === 2 ? 'part2' : partNum === 3 ? 'part3' : partNum === 4 ? 'part4' : activeTab;

    const fullKey = `${targetTab}_${levelKey}`;

    const stats = practiceProgressStore.getLevelStats(fullKey);



    if (stats.wrong === 0) {

      showToast('Chưa có câu sai nào trong cấp độ này! Bạn đang làm rất tốt.');

      return;

    }



    setIsRunnerLoading(true);

    setRunnerQuestions([]);

    setRunnerPassages([]);

    setViewMode('runner');

    setActiveLevelKey(fullKey);

    setActiveFilterName(`Làm lại câu sai · ${titleLabel}`);

    setCurrentIndex(0);

    setUserAnswers({});

    setSubmittedQuestions({});

    setFlaggedQuestions({});

    setShowTranscript(false);

    setListenCount(0);

    setIsPlaying(false);



    try {

      const mappedRetryLevel = getMappedListeningLevelKeys(levelKey, partMeta.by_level).join(',');
      const res = await api.getPracticeByPart(partNum, { level: mappedRetryLevel, limit: 5000 });

      const rawQs: Question[] = res.questions || [];

      const allQs: Question[] = rawQs.filter((q) => !q.part || Number(q.part) === partNum);



      let wrongQs = allQs.filter((q) => stats.wrongIds.includes(String(q.id)));

      if (wrongQs.length === 0) {

        const fromHistory = allQs.filter((q) => historyStore.isQuestionMarkedIncorrect(String(q.id)));

        wrongQs = fromHistory.length > 0 ? fromHistory : allQs.slice(0, Math.min(stats.wrong, allQs.length));

      }



      if (wrongQs.length === 0 && allQs.length > 0) {

        wrongQs = allQs.slice(0, Math.min(5, allQs.length));

      }



      setRunnerQuestions(wrongQs);

      setRunnerPassages((partNum === 3 || partNum === 4) ? (res.passages || []) : []);

      setCurrentPassageIndex(0);

      setPassageAnswers({});

      setSubmittedPassages({});

      setShowPassageTranscript(false);

      showToast(`Bắt đầu làm lại ${wrongQs.length} câu sai! Cố lên nhé!`);

    } catch (err) {

      console.error('Failed to load wrong questions', err);

      setViewMode('catalog');

      setRunnerQuestions([]);

      setRunnerPassages([]);

      showToast('Không thể tải câu hỏi làm lại. Vui lòng thử lại!');

    } finally {

      setIsRunnerLoading(false);

    }

  };



  const currentQ = runnerQuestions[currentIndex];



  useEffect(() => {

    if (audioRef.current) {

      audioRef.current.playbackRate = playbackRate;

    }

  }, [playbackRate]);



  useEffect(() => {

    setIsPlaying(false);

    setAudioCurrentTime(0);

    setAudioDuration(0);

    setShowTranscript(false);

  }, [currentIndex]);



  useEffect(() => {

    setIsPlaying(false);

    setAudioCurrentTime(0);

    setAudioDuration(0);

    setShowPassageTranscript(false);

  }, [currentPassageIndex]);



  const handleToggleAudio = () => {

    if (!audioRef.current) return;

    if (isPlaying) {

      audioRef.current.pause();

      setIsPlaying(false);

    } else {

      audioRef.current.play().then(() => {

        setIsPlaying(true);

        setListenCount((prev) => prev + 1);

      }).catch(() => {});

    }

  };



  const _handleReplay5s = () => {

    if (!audioRef.current) return;

    audioRef.current.currentTime = Math.max(0, audioRef.current.currentTime - 5);

    if (!isPlaying) {

      audioRef.current.play().catch(() => {});

      setIsPlaying(true);

    }

  };



  const _handleRateChange = (rate: number) => {

    setPlaybackRate(rate);

    if (audioRef.current) {

      audioRef.current.playbackRate = rate;

    }

  };



  const handleCheckAnswer = async () => {

    if (!userAnswers[currentIndex] || !currentQ) return;

    setSubmittedQuestions((prev) => ({ ...prev, [currentIndex]: true }));

    try {

      const clientAttemptId = createClientAttemptId();

      await api.submitPracticeAnswer({

        question_id: currentQ.id,

        selected_option: userAnswers[currentIndex],

        client_attempt_id: clientAttemptId,

      });

    } catch (err) {

      console.error(err);

    }

  };



  const handleNextQuestion = () => {

    if (currentIndex < runnerQuestions.length - 1) {

      setCurrentIndex((prev) => prev + 1);

      setShowTranscript(false);

    }

  };



  const toggleFlagCurrent = () => {

    setFlaggedQuestions((prev) => {

      const next = !prev[currentIndex];

      showToast(next ? `Đã đánh dấu câu ${currentIndex + 1}` : `Bỏ đánh dấu câu ${currentIndex + 1}`);

      return { ...prev, [currentIndex]: next };

    });

  };



  const listeningKeyActionsRef = useRef({
    handleToggleAudio,
    handleCheckAnswer,
    handleNextQuestion,
    toggleFlagCurrent,
  });
  useEffect(() => {
    listeningKeyActionsRef.current = {
      handleToggleAudio,
      handleCheckAnswer,
      handleNextQuestion,
      toggleFlagCurrent,
    };
  });

  useEffect(() => {

    // When viewMode is 'runner', FocusedPracticeRoom owns all shortcuts and question state

    if (viewMode === 'runner' || !currentQ) return;



    const handleKeyDown = (e: KeyboardEvent) => {

      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement).tagName)) return;



      if (e.code === 'Space') {

        e.preventDefault();

        listeningKeyActionsRef.current.handleToggleAudio();

        return;

      }

      if (e.key === 'r' || e.key === 'R') {

        e.preventDefault();

        if (audioRef.current) {

          audioRef.current.currentTime = 0;

          audioRef.current.play().then(() => setIsPlaying(true)).catch(() => {});

        }

        return;

      }



      const key = e.key.toUpperCase();

      if (['A', 'B', 'C', 'D'].includes(key)) {

        if (!submittedQuestions[currentIndex]) {

          setUserAnswers((prev) => ({ ...prev, [currentIndex]: key }));

        }

      } else if (['1', '2', '3', '4'].includes(e.key)) {

        const mapNumToOpt: Record<string, string> = { '1': 'A', '2': 'B', '3': 'C', '4': 'D' };

        if (!submittedQuestions[currentIndex]) {

          setUserAnswers((prev) => ({ ...prev, [currentIndex]: mapNumToOpt[e.key] }));

        }

      } else if (e.key === 'Enter') {

        e.preventDefault();

        if (!submittedQuestions[currentIndex] && userAnswers[currentIndex]) {

          listeningKeyActionsRef.current.handleCheckAnswer();

        } else if (submittedQuestions[currentIndex] && currentIndex < runnerQuestions.length - 1) {

          listeningKeyActionsRef.current.handleNextQuestion();

        }

      } else if (e.key === 'ArrowRight') {

        if (currentIndex < runnerQuestions.length - 1) {

          listeningKeyActionsRef.current.handleNextQuestion();

        }

      } else if (e.key === 'ArrowLeft') {

        if (currentIndex > 0) {

          setCurrentIndex((prev) => prev - 1);

        }

      } else if (e.key === 'f' || e.key === 'F') {

        listeningKeyActionsRef.current.toggleFlagCurrent();

      }

    };



    window.addEventListener('keydown', handleKeyDown);

    return () => window.removeEventListener('keydown', handleKeyDown);

  }, [viewMode, currentQ, currentIndex, userAnswers, submittedQuestions, runnerQuestions.length]);







  const _handleSaveVocab = async (word: string, meaning: string) => {

    try {

      await api.addToFlashcards({ word, meaning });

      setSavedVocabs((prev) => ({ ...prev, [word]: true }));

      showToast(`Đã lưu "${word}" vào sổ từ vựng!`);

    } catch (err) {

      console.error(err);

    }

  };



  const _handleCopyLink = (label: string) => {

    const url = window.location.origin + `/practice/listening?tab=${activeTab}`;

    navigator.clipboard?.writeText(url);

    showToast(`Đã sao chép liên kết ${label}!`);

  };



  const DICTATION_TESTS = Array.from({ length: 10 }, (_, i) => ({

    testNum: i + 1,

    name: `Test ${i + 1}`,

    parts: [

      { part: 1, name: 'Part 1', questions: 6, status: 'Chưa bắt đầu' },

      { part: 2, name: 'Part 2', questions: 25, status: 'Chưa bắt đầu' },

      { part: 3, name: 'Part 3', questions: 39, status: 'Chưa bắt đầu' },

      { part: 4, name: 'Part 4', questions: 30, status: 'Chưa bắt đầu' },

    ],

  }));



    



if (viewMode === 'runner') {

    if (isRunnerLoading) {
      return (
        <div
          data-testid="practice-runner-skeleton"
          className="min-h-screen w-full bg-[#FAF9F5] dark:bg-[#0B1120] px-4 sm:px-6 lg:px-8 py-6 animate-pulse"
        >
          <div className="max-w-5xl mx-auto space-y-5">
            <div className="h-12 w-full rounded-xl bg-white dark:bg-[#131C31] border border-[#E7E5E4] dark:border-slate-800" />
            <div className="h-24 w-full rounded-xl bg-white dark:bg-[#131C31] border border-[#E7E5E4] dark:border-slate-800" />
            <div className="h-80 w-full rounded-xl bg-white dark:bg-[#131C31] border border-[#E7E5E4] dark:border-slate-800" />
          </div>
        </div>
      );
    }

    return (

      <FocusedPracticeRoom

        onIndexChange={handleRunnerIndexChange}

        title={activeFilterName ? activeFilterName.replace(/^(?:PART\s*\d+\s*[-·•–]\s*)+/i, '') : `Luyện nghe TOEIC Part ${getPartNumber(activeTab)}`}

        levelBadge={activeFilterName?.includes('Level') ? (activeFilterName.match(/Level\s*\d+/i)?.[0] || 'Level 1') : `Part ${getPartNumber(activeTab)}`}

        levelKey={activeLevelKey}

        partNumber={getPartNumber(activeTab)}

        questions={runnerQuestions}
        onGradeAnswers={(answers) => api.checkPracticeAnswers(getPartNumber(activeTab), answers)}

        passages={runnerPassages}

        initialIndex={currentIndex}

        onExit={() => {

          setViewMode('catalog');

          if (typeof window !== 'undefined') {

            const url = new URL(window.location.href);

            url.searchParams.delete('level');

            url.searchParams.delete('category');

            url.searchParams.delete('q');

            window.history.replaceState({}, '', url.toString());

          }

        }}

        onNavigate={onNavigate}

      />

    );

  }



  return (

    <div className="min-h-screen bg-[#F8FAFC] py-6 pb-32 md:pb-24 px-4 sm:px-6 lg:px-8">

      {toastMessage && (

        <div className="fixed bottom-6 right-6 z-50 bg-slate-900/90 text-white px-4 py-2.5 rounded-xl shadow-xl backdrop-blur-xs text-xs font-semibold flex items-center gap-2 animate-in fade-in slide-in-from-bottom-2 duration-200">

          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />

          <span>{toastMessage}</span>

        </div>

      )}



      <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 space-y-6">

        <PageHeader
          title="Luyện nghe TOEIC (Part 1–4)"
          subtitle="Luyện phản xạ nghe theo cấp độ mục tiêu và từng dạng bài thi chuẩn ETS."
          backLabel="Quay lại Luyện tập"
          onBack={() => onNavigate('/practice')}
        />



        {/* TOP MODE TABS (Part 1, Part 2, Part 3, Part 4) */}
        {viewMode === 'catalog' && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1">
              <SegmentedTabs
                items={[
                  { id: 'part1', label: 'Part 1' },
                  { id: 'part2', label: 'Part 2' },
                  { id: 'part3', label: 'Part 3' },
                  { id: 'part4', label: 'Part 4' },
                ]}
                activeId={activeTab}
                onChange={(id) => handleTabChange(id as TabType)}
                ariaLabel="Chọn Part Luyện nghe"
              />
            </div>
          </div>
        )}







        {viewMode === 'catalog' && activeTab === 'dictation' && (

          <div className="space-y-6">

            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">

              {[

                { id: '2026', label: '2026' },

                { id: '2024', label: '2024' },

                { id: '2023', label: '2023' },

                { id: 'retry', label: '🔖 Câu cần luyện lại' },

              ].map((pill) => {

                const isActive = dictationYear === pill.id;

                return (

                  <button

                    key={pill.id}

                    type="button"

                    onClick={() => setDictationYear(pill.id as YearFilter)}

                    className={`px-4 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer whitespace-nowrap ${

                      isActive

                        ? 'bg-[#1E3A8A] text-white shadow-xs'

                        : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'

                    }`}

                  >

                    {pill.label}

                  </button>

                );

              })}

            </div>



            <div className="space-y-8">

              {DICTATION_TESTS.map((test) => (

                <div key={test.testNum} className="space-y-3">

                  <div className="flex items-center gap-2 text-base font-extrabold text-slate-900">

                    <span className="text-[#1E3A8A] font-black text-lg">|</span>

                    <span>{test.name}</span>

                  </div>



                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">

                    {test.parts.map((p) => (

                      <div

                        key={p.part}

                        className="bg-white border border-slate-200/90 hover:border-blue-300 rounded-xl p-5 shadow-xs transition-all flex flex-col justify-between group hover:shadow-sm"

                      >

                        <div className="space-y-2">

                          <div className="flex items-center justify-between">

                            <h3 className="text-sm font-extrabold text-slate-900">{p.name}</h3>

                            <span className="text-[11px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md">

                              {p.questions} câu

                            </span>

                          </div>

                          <span className="inline-block text-[11px] font-medium text-slate-400">

                            {p.status}

                          </span>

                        </div>



                        <div className="pt-4 border-t border-slate-100 mt-4 flex justify-end">

                          <button

                            type="button"

                            onClick={() => onNavigate(`/practice/dictation?part=${p.part}&collection=${dictationYear}&chapter=Test%20${test.testNum}`)}

                            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1E3A8A] hover:text-[#172554] bg-blue-50/80 hover:bg-blue-100 px-3.5 py-1.5 rounded-lg transition-colors cursor-pointer group-hover:bg-[#1E3A8A] group-hover:text-white"

                          >

                            <span>Luyện tập</span>

                            <ChevronRight className="w-3.5 h-3.5" />

                          </button>

                        </div>

                      </div>

                    ))}

                  </div>

                </div>

              ))}

            </div>

          </div>

        )}



        {viewMode === 'catalog' && activeTab !== 'dictation' && (
          <div key={activeTab} className="space-y-8 animate-surface-enter">

            <div className="space-y-3">

              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                <h2 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-[#1E3A8A] shrink-0" />
                  <span>Luyện theo 4 cấp độ (Mục tiêu TOEIC)</span>
                </h2>
                <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap shrink-0">
                  {/* Nút Đánh giá bằng AI (chỉ giữ 1 nút duy nhất trên mọi kích thước màn hình, không ngắt dòng) */}
                  <button
                    type="button"
                    onClick={() => {
                      setIsAIAssessmentOpen(true);
                      syncAssessmentUrl(true, aiTimeRange);
                    }}
                    className="whitespace-nowrap shrink-0 text-xs font-bold text-[#1E3A8A] dark:text-indigo-200 bg-[#EEF2FF] hover:bg-[#E0E7FF] dark:bg-indigo-950/60 dark:hover:bg-indigo-900/80 border border-[#C7D2FE] dark:border-indigo-800 px-3.5 py-2 sm:py-1.5 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer shadow-2xs active:scale-95"
                    title="Gia sư AI phân tích kết quả luyện tập, tìm điểm mạnh và khắc phục điểm yếu"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#1E3A8A] dark:text-indigo-300 shrink-0" />
                    <span>Đánh giá bằng AI</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsVocabBasketOpen(true)}
                    className="whitespace-nowrap shrink-0 text-xs font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200/80 px-3 py-2 sm:py-1.5 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer shadow-2xs"
                  >
                    <ShoppingBag className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>Giỏ từ ({practiceProgressStore.getSavedVocabs().length})</span>
                  </button>
                  <span className="text-xs text-slate-400 hidden lg:inline whitespace-nowrap">Chọn cấp độ phù hợp mục tiêu</span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">

                {PART1_LEVEL_CONFIGS.map((lvl, lvlIdx) => {

                  const mappedKeys = getMappedListeningLevelKeys(lvl.levelKey, partMeta.by_level);

                  const levelCount = partMeta.display_levels?.[lvl.levelKey] ?? mappedKeys.reduce(

                    (sum, key) => sum + Number(partMeta.by_level?.[key] ?? partMeta.by_level?.[key.toLowerCase()] ?? 0),

                    0

                  );

                  const fullKey = `${activeTab}_${lvl.levelKey}`;

                  const stats = practiceProgressStore.getLevelStats(fullKey, levelCount);

                  const savedVocabsCount = practiceProgressStore.getSavedVocabs().length;

                  const progressPct = levelCount > 0 ? Math.min(100, Math.round((stats.answered / levelCount) * 100)) : 0;
                  const isRecommended = isLevelRecommendedForTarget(lvl.levelKey, targetScore, true);



                  return (

                    <div

                      key={lvl.levelKey}

                      className={`h-full bg-white dark:bg-[#131B2E] rounded-xl p-5 flex flex-col justify-between group interactive-card animate-slide-up stagger-${(lvlIdx % 8) + 1} ${isRecommended ? 'border-2 border-[#1E3A8A] dark:border-[#5B7CFA] ring-2 ring-[#1E3A8A]/15 dark:ring-[#5B7CFA]/20' : 'border border-[#E6E2D8] dark:border-[#232E45]'}`}

                    >

                      <div className="space-y-3">

                        {/* Header */}

                        <div className="space-y-1.5">
                          <div className="min-h-[22px] flex items-center justify-start">
                            {isRecommended && (
                              <span className="text-[10px] font-bold bg-[#1E3A8A] text-white px-2.5 py-0.5 rounded-md whitespace-nowrap">
                                Phù hợp mục tiêu
                              </span>
                            )}
                          </div>
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h3 className="text-sm font-extrabold text-slate-900 group-hover:text-[#172554] transition-colors whitespace-nowrap">
                                {lvl.title}
                              </h3>
                              <p className="hidden sm:block text-[11px] font-semibold text-[#1E3A8A] mt-0.5 whitespace-nowrap">
                                Mục tiêu TOEIC {lvl.badge}
                              </p>
                            </div>
                            <span className="text-[10px] font-bold bg-[#EEF2FF] text-[#1E3A8A] border border-indigo-200/80 dark:bg-indigo-950/60 dark:text-indigo-200 dark:border-indigo-800/60 px-2 py-0.5 rounded-md shrink-0 whitespace-nowrap">
                              {lvl.badge}
                            </span>
                          </div>
                        </div>



                        {/* Stats line matching Screenshot 2: 171/272   ? 164   ? 7 */}

                        <div className="flex items-center justify-between text-xs font-bold pt-0.5">

                          <span className="text-slate-700 font-extrabold">

                            {partMetaFailed ? 'Không tải được số câu' : partMetaLoaded ? `${stats.answered}/${levelCount}` : 'Đang tải số câu'}

                          </span>

                          <div className="flex items-center gap-3">

                            <span className="text-emerald-600 font-bold flex items-center gap-1">

                              <CheckCircle2 className="w-3.5 h-3.5" />

                              {stats.correct}

                            </span>

                            <span className="text-rose-500 font-bold flex items-center gap-1">

                              <XCircle className="w-3.5 h-3.5" />

                              {stats.wrong}

                            </span>

                          </div>

                        </div>



                        {/* Progress Bar */}

                        <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">

                          <div

                            className="bg-[#0F766E] h-full rounded-full transition-all duration-500 ease-out"

                            style={{ width: `${progressPct}%` }}

                          />

                        </div>



                        {/* Action Row: labeled Lý thuyết + Làm sai + ... overflow menu */}
                        <div className="relative flex items-center gap-1.5 pt-0.5">
                          <button
                            type="button"
                            title="Tóm tắt lý thuyết & Mẹo thi"
                            onClick={() =>
                              setTheoryModalData({
                                isOpen: true,
                                title: `${activeTab.toUpperCase()} · ${lvl.title}`,
                                levelKey: lvl.levelKey
                              })
                            }
                            className="flex-1 min-h-[34px] px-2.5 py-1.5 rounded-lg bg-slate-50 hover:bg-blue-50 border border-slate-200/80 hover:border-blue-200 text-[11px] font-bold text-slate-700 hover:text-[#172554] flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <FileText className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                            <span>Lý thuyết</span>
                          </button>
                          <button
                            type="button"
                            title="Làm lại các câu sai"
                            onClick={() => handleRetryWrong(lvl.levelKey, lvl.title, getPartNumber(activeTab))}
                            className="flex-1 min-h-[34px] px-2.5 py-1.5 rounded-lg bg-slate-50 hover:bg-rose-50 border border-slate-200/80 hover:border-rose-200 text-[11px] font-bold text-slate-700 hover:text-rose-700 flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <RotateCcw className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                            <span>Làm sai ({stats.wrong})</span>
                          </button>
                          <button
                            type="button"
                            aria-label="Tùy chọn khác"
                            aria-expanded={openMenuLevelKey === fullKey}
                            onClick={(e) => {
                              e.stopPropagation();
                              setOpenMenuLevelKey((prev) => (prev === fullKey ? null : fullKey));
                            }}
                            className="min-h-[34px] w-[34px] shrink-0 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200/80 text-slate-500 hover:text-slate-800 flex items-center justify-center transition-colors cursor-pointer"
                          >
                            <MoreHorizontal className="w-4 h-4" />
                          </button>
                          {openMenuLevelKey === fullKey && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="absolute right-0 bottom-full mb-1.5 w-48 bg-white border border-slate-200 rounded-xl shadow-lg py-1.5 z-20 text-xs"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuLevelKey(null);
                                  setIsVocabBasketOpen(true);
                                }}
                                className="w-full px-3 py-2 text-left text-slate-700 hover:bg-amber-50 hover:text-amber-700 font-semibold flex items-center gap-2 cursor-pointer"
                              >
                                <ShoppingBag className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                                <span>Giỏ từ vựng ({savedVocabsCount})</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuLevelKey(null);
                                  setResetConfirmModal({
                                    isOpen: true,
                                    levelKey: fullKey,
                                    title: `Part ${getPartNumber(activeTab)} · ${lvl.title}`
                                  });
                                }}
                                className="w-full px-3 py-2 text-left text-rose-600 hover:bg-rose-50 font-semibold flex items-center gap-2 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                                <span>Xóa tiến độ (Làm lại)</span>
                              </button>
                            </div>
                          )}
                        </div>

                      </div>



                      {/* Action Button: Học ngay */}

                      <div className="pt-4 border-t border-slate-100 mt-4">

                        <button

                          type="button"

                          onClick={() => handleStartPractice('level', lvl.levelKey, lvl.title, undefined, getPartNumber(activeTab))}

                          className={`w-full py-3 min-h-[44px] active:scale-[0.97] font-bold text-xs sm:text-sm rounded-lg transition-all duration-150 cursor-pointer text-center flex items-center justify-center gap-1.5 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 ${isRecommended ? 'bg-[#1E3A8A] hover:bg-[#172554] text-white shadow-xs' : 'bg-blue-50/70 hover:bg-[#1E3A8A] text-blue-700 hover:text-white border border-blue-200'}`}

                        >

                          <span>Học ngay</span>

                          <ArrowRight className="w-3.5 h-3.5" />

                        </button>

                      </div>

                    </div>

                  );

                })}

              </div>

            </div>



            {activeTab === 'part1' && (

              <div className="space-y-4">

                <div className="flex items-center gap-2 text-base font-extrabold text-slate-900">

                  <span className="text-[#1E3A8A] font-black text-lg">|</span>

                  <span>Theo dạng tranh</span>

                </div>



                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">

                  {[

                    { key: 'Tranh một người', label: 'Tranh một người' },

                    { key: 'Tranh nhiều người', label: 'Tranh nhiều người' },

                    { key: 'Tranh tả cảnh', label: 'Tranh tả cảnh' },

                    { key: 'Tranh tả vật', label: 'Tranh tả vật' },

                  ].map((cat) => {

                    const count = partMeta.by_photo_type[cat.key] ?? 0;

                    return (

                      <div

                        key={cat.key}

                        className="bg-white border border-slate-200/90 hover:border-blue-300 rounded-xl p-5 shadow-xs transition-all flex flex-col justify-between group hover:shadow-sm"

                      >

                        <div className="space-y-2">

                          <h3 className="text-sm font-extrabold text-slate-900 group-hover:text-[#1E3A8A] transition-colors">

                            {cat.label}

                          </h3>

                          <div className="text-[11px] text-slate-500 font-medium">

                            {partCountLabel(count)}

                          </div>

                          <span className="inline-block text-[11px] font-medium text-slate-400">

                            Chưa luyện tập

                          </span>

                        </div>



                        <div className="pt-4 border-t border-slate-100 mt-4 flex justify-end">

                          <button

                            type="button"

                            onClick={() => handleStartPractice('category', cat.key, `Part 1 · ${cat.label}`, undefined, 1)}

                            className="px-4 py-1.5 bg-blue-50 text-[#1E3A8A] hover:bg-[#1E3A8A] hover:text-white font-bold text-xs rounded-lg transition-all cursor-pointer"

                          >

                            Học ngay

                          </button>

                        </div>

                      </div>

                    );

                  })}

                </div>

              </div>

            )}



            {activeTab === 'part2' && (

              <div className="space-y-4">

                <div className="flex items-center gap-2 text-base font-extrabold text-slate-900">

                  <span className="text-[#1E3A8A] font-black text-lg">|</span>

                  <span>Theo dạng câu hỏi</span>

                </div>



                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">

                  {[

                    { key: 'Câu hỏi Who', label: 'Who' },

                    { key: 'Câu hỏi When', label: 'When' },

                    { key: 'Câu hỏi Where', label: 'Where' },

                    { key: 'Câu hỏi Why', label: 'Why' },

                    { key: 'Câu hỏi What / Which', label: 'What / Which' },

                    { key: 'Câu hỏi How', label: 'How' },

                    { key: 'Câu hỏi Be/Do/Have', label: 'Be/Do/Have' },

                    { key: 'Câu hỏi Modal verb', label: 'Modal verb' },

                    { key: 'Câu hỏi lựa chọn', label: 'Câu hỏi lựa chọn' },

                    { key: 'Câu hỏi đuôi', label: 'Câu hỏi đuôi' },

                    { key: 'Câu hỏi phủ định', label: 'Câu hỏi phủ định' },

                    { key: 'Câu khẳng định', label: 'Câu khẳng định' },

                  ].map((item) => {

                    const count = partMeta.by_question_type[item.key] ?? 0;

                    return (

                      <div

                        key={item.key}

                        className="bg-white border border-slate-200/90 hover:border-blue-300 rounded-xl p-4 shadow-xs transition-all flex flex-col justify-between group hover:shadow-sm"

                      >

                        <div className="space-y-1.5">

                          <h3 className="text-xs font-extrabold text-slate-900 group-hover:text-[#1E3A8A] transition-colors">

                            {item.label}

                          </h3>

                          <div className="text-[11px] text-slate-500 font-medium">

                            {partCountLabel(count)}

                          </div>

                          <span className="inline-block text-[10px] font-medium text-slate-400">

                            Chưa luyện tập

                          </span>

                        </div>



                        <div className="pt-3 border-t border-slate-100 mt-3 flex justify-end">

                          <button

                            type="button"

                            onClick={() => handleStartPractice('category', item.key, `Part 2 · ${item.label}`, undefined, 2)}

                            className="px-3 py-1 bg-blue-50 text-[#1E3A8A] hover:bg-[#1E3A8A] hover:text-white font-bold text-xs rounded-lg transition-all cursor-pointer"

                          >

                            Học ngay

                          </button>

                        </div>

                      </div>

                    );

                  })}

                </div>

              </div>

            )}



            {activeTab === 'part3' && (

              <div className="space-y-4">

                <div className="flex items-center gap-2 text-base font-extrabold text-slate-900">

                  <span className="text-[#1E3A8A] font-black text-lg">|</span>

                  <span>Dạng đặc biệt</span>

                </div>



                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">

                  {[

                    { key: 'Có hình / bảng biểu', label: 'Có hình / bảng biểu' },

                    { key: 'Hội thoại 3 người nói', label: 'Hội thoại 3 người nói' },

                    { key: 'Câu hỏi hàm ý người nói', label: 'Câu hỏi hàm ý người nói' },

                  ].map((item) => {

                    const count = partMeta.by_special_type[item.key] ?? 0;

                    return (

                      <div

                        key={item.key}

                        className="bg-white border border-slate-200/90 hover:border-blue-300 rounded-xl p-5 shadow-xs transition-all flex flex-col justify-between group hover:shadow-sm"

                      >

                        <div className="space-y-2">

                          <h3 className="text-sm font-extrabold text-slate-900 group-hover:text-[#1E3A8A] transition-colors">

                            {item.label}

                          </h3>

                          <div className="text-[11px] text-slate-500 font-medium">

                            {partCountLabel(count)}

                          </div>

                          <span className="inline-block text-[11px] font-medium text-slate-400">

                            Chưa luyện tập

                          </span>

                        </div>



                        <div className="pt-4 border-t border-slate-100 mt-4 flex justify-end">

                          <button

                            type="button"

                            onClick={() => handleStartPractice('category', item.key, `Part 3 · ${item.label}`, undefined, 3)}

                            className="px-4 py-1.5 bg-blue-50 text-[#1E3A8A] hover:bg-[#1E3A8A] hover:text-white font-bold text-xs rounded-lg transition-all cursor-pointer"

                          >

                            Học ngay

                          </button>

                        </div>

                      </div>

                    );

                  })}

                </div>

              </div>

            )}



            {activeTab === 'part4' && (

              <div className="space-y-4">

                <div className="flex items-center gap-2 text-base font-extrabold text-slate-900">

                  <span className="text-[#1E3A8A] font-black text-lg">|</span>

                  <span>Dạng đặc biệt</span>

                </div>



                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

                  {[

                    { key: 'Có hình / bảng biểu', label: 'Có hình / bảng biểu' },

                    { key: 'Câu hỏi hàm ý người nói', label: 'Câu hỏi hàm ý người nói' },

                  ].map((item) => {

                    const count = partMeta.by_special_type[item.key] ?? 0;

                    return (

                      <div

                        key={item.key}

                        className="bg-white border border-slate-200/90 hover:border-blue-300 rounded-xl p-5 shadow-xs transition-all flex flex-col justify-between group hover:shadow-sm"

                      >

                        <div className="space-y-2">

                          <h3 className="text-sm font-extrabold text-slate-900 group-hover:text-[#1E3A8A] transition-colors">

                            {item.label}

                          </h3>

                          <div className="text-[11px] text-slate-500 font-medium">

                            {partCountLabel(count)}

                          </div>

                          <span className="inline-block text-[11px] font-medium text-slate-400">

                            Chưa luyện tập

                          </span>

                        </div>



                        <div className="pt-4 border-t border-slate-100 mt-4 flex justify-end">

                          <button

                            type="button"

                            onClick={() => handleStartPractice('category', item.key, `Part 4 · ${item.label}`, undefined, 4)}

                            className="px-4 py-1.5 bg-blue-50 text-[#1E3A8A] hover:bg-[#1E3A8A] hover:text-white font-bold text-xs rounded-lg transition-all cursor-pointer"

                          >

                            Học ngay

                          </button>

                        </div>

                      </div>

                    );

                  })}

                </div>

              </div>

            )}

          </div>

        )}

      </div>



      {/* Vocab Basket Modal */}

      <VocabBasketModal

        isOpen={isVocabBasketOpen}

        onClose={() => setIsVocabBasketOpen(false)}

        onNavigate={onNavigate}

      />



      {/* Level Theory & Tips Modal */}

      <LevelTheoryModal

        isOpen={Boolean(theoryModalData?.isOpen)}

        title={theoryModalData?.title || ''}

        onClose={() => setTheoryModalData(null)}

        onStartPractice={() => {

          if (theoryModalData?.levelKey) {

            handleStartPractice('level', theoryModalData.levelKey, theoryModalData.title, undefined, getPartNumber(activeTab));

          }

        }}

      />



      {/* AI Assessment Drawer */}

      <AIAssessmentDrawer

        isOpen={isAIAssessmentOpen}

        onClose={() => {

          setIsAIAssessmentOpen(false);

          syncAssessmentUrl(false);

        }}

        scope={activeTab}

        defaultTimeRange={aiTimeRange}

        onNavigate={onNavigate}

      />



      {/* Reset Level Progress Confirmation Modal */}

      {resetConfirmModal && (

        <div className="fixed inset-0 z-[80] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-200">

          <div className="bg-white rounded-xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">

            <div className="w-12 h-12 rounded-lg bg-rose-100 text-rose-600 flex items-center justify-center shadow-xs">

              <Trash2 className="w-6 h-6" />

            </div>

            <div>

              <h3 className="font-extrabold text-base text-slate-900">

                Xóa dữ liệu tiến độ?

              </h3>

              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">

                Bạn có chắc muốn đặt lại toàn bộ tiến độ cho <strong>{resetConfirmModal.title}</strong>? Lịch sử câu làm đúng và câu sai của cấp độ này sẽ được xóa để bạn có thể học lại từ đầu.

              </p>

            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">

              <button

                type="button"

                onClick={() => setResetConfirmModal(null)}

                className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"

              >

                Hủy bỏ

              </button>

              <button

                type="button"

                onClick={() => {

                  practiceProgressStore.resetLevel(resetConfirmModal.levelKey);

                  showToast(`Đã xóa dữ liệu tiến độ cho ${resetConfirmModal.title}. Bạn có thể bắt đầu lại từ đầu!`);

                  setResetConfirmModal(null);

                }}

                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"

              >

                Xác nhận xóa

              </button>

            </div>

          </div>

        </div>

      )}

    </div>

  );

};



export const ListeningPracticePage: React.FC<ListeningPracticePageProps> = (props) => {

  const { user } = useAuth();



  if (!user) {

    return (

      <AuthRequiredGate

        featureName="Luyện nghe (Listening Parts 1-4)"

        featureDesc="Luyện nghe 4 Parts chuẩn ETS với audio phòng thi, transcript song ngữ và chấm điểm AI."

        onNavigate={props.onNavigate}

        onOpenAuth={props.onOpenAuth}

        onOpenRBAC={props.onOpenRBAC}

      />

    );

  }



  return <ListeningPracticePageInner {...props} />;

};

