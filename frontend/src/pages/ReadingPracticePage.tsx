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

  RotateCcw,

  BarChart3,

  FileText,

  ShoppingBag,
  Trash2,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  MoreHorizontal,
} from 'lucide-react';

import { FocusedPracticeRoom } from '../components/FocusedPracticeRoom';

import { useAuth } from '../context/AuthContext';

import { api } from '../services/api';
import { getSwrCache, setSwrCache } from '../utils/swrCache';

import { Question } from '../types';

import { practiceProgressStore } from '../services/practiceProgressStore';

import { historyStore } from '../services/historyStore';

import { VocabBasketModal } from '../components/VocabBasketModal';

import { LevelTheoryModal } from '../components/LevelTheoryModal';

import { AIAssessmentDrawer } from '../components/AIAssessmentDrawer';

import { Sparkles } from 'lucide-react';



interface ReadingPracticePageProps {

  onNavigate: (path: string) => void;

  onFocusModeChange?: (active: boolean) => void;

  onOpenAuth?: (tab?: 'login' | 'register') => void;

  onOpenRBAC?: () => void;

}



type TabType = 'grammar' | 'part5' | 'part6' | 'part7';

type GrammarFilter = 'all' | 'word_type' | 'verbs' | 'others';



interface LevelCardInfo {

  levelKey: string;

  title: string;

  badge: string;

  scoreRange: string;

}



const LEVEL_CONFIGS: LevelCardInfo[] = [

  { levelKey: 'Level 1', title: 'Level 1 – Dưới 200', badge: '< 200', scoreRange: 'Dưới 200' },

  { levelKey: 'Level 2', title: 'Level 2 – 200–300', badge: '200–300', scoreRange: '200–300' },

  { levelKey: 'Level 3', title: 'Level 3 – 300–400', badge: '300–400', scoreRange: '300–400' },

  { levelKey: 'Level 4', title: 'Level 4 – 400–495', badge: '400–495', scoreRange: '400–495' },

  { levelKey: 'Level 5', title: 'Level 5 – 500–600', badge: '500–600', scoreRange: '500–600' },

  { levelKey: 'Level 6', title: 'Level 6 – 600–700', badge: '600–700', scoreRange: '600–700' },

  { levelKey: 'Level 7', title: 'Level 7 – 700–800', badge: '700–800', scoreRange: '700–800' },

  { levelKey: 'Level 8', title: 'Level 8 – 800–990', badge: '800–990', scoreRange: '800–990 (Master)' },

];



interface GrammarTopicDef {

  key: string;

  group: 'Từ loại' | 'Động từ' | 'Ngữ pháp khác';

  title: string;

  subtitle: string;

  lessonsCount: number;

  questionsCount: number;

}



const GRAMMAR_TOPICS: GrammarTopicDef[] = [

  // Từ loại (3 topics)

  { key: 'noun', group: 'Từ loại', title: 'Danh từ', subtitle: 'Vị trí, phân loại, đuôi danh từ đếm được/không đếm được', lessonsCount: 12, questionsCount: 145 },

  { key: 'adj', group: 'Từ loại', title: 'Tính từ', subtitle: 'Vị trí tính từ, đuôi tính từ, tính từ phân từ -ing/-ed', lessonsCount: 10, questionsCount: 120 },

  { key: 'adv', group: 'Từ loại', title: 'Trạng từ', subtitle: 'Vị trí trạng từ, cấu tạo trạng từ, các trạng từ đặc biệt', lessonsCount: 8, questionsCount: 95 },



  // Động từ (6 topics)

  { key: 'tense', group: 'Động từ', title: 'Thì', subtitle: 'Hiện tại đơn, tiếp diễn, hoàn thành, quá khứ, tương lai', lessonsCount: 14, questionsCount: 180 },

  { key: 'sv_agree', group: 'Động từ', title: 'Hòa hợp chủ ngữ – động từ', subtitle: 'Quy tắc số ít/số nhiều, chủ ngữ kép, đại từ bất định', lessonsCount: 9, questionsCount: 110 },

  { key: 'passive', group: 'Động từ', title: 'Chủ động – bị động', subtitle: 'Cấu trúc bị động, bị động đặc biệt, khiếm khuyết', lessonsCount: 11, questionsCount: 135 },

  { key: 'gerund', group: 'Động từ', title: 'Danh động từ', subtitle: 'Gerund & To-Infinitive, động từ đi kèm V-ing / To V', lessonsCount: 8, questionsCount: 95 },

  { key: 'imperative', group: 'Động từ', title: 'Câu mệnh lệnh', subtitle: 'Câu cầu khiến, mệnh lệnh thức, câu giả định subjunctive', lessonsCount: 6, questionsCount: 70 },

  { key: 'verb_form', group: 'Động từ', title: 'Dạng động từ', subtitle: 'Phân từ hiện tại, quá khứ phân từ, rút gọn mệnh đề', lessonsCount: 10, questionsCount: 125 },



  // Ngữ pháp khác (6 topics)

  { key: 'pronoun', group: 'Ngữ pháp khác', title: 'Đại từ', subtitle: 'Đại từ nhân xưng, sở hữu, phản thân, chỉ định', lessonsCount: 8, questionsCount: 90 },

  { key: 'comparison', group: 'Ngữ pháp khác', title: 'So sánh', subtitle: 'So sánh bằng, hơn, nhất, so sánh kép càng... càng...', lessonsCount: 7, questionsCount: 85 },

  { key: 'conjunction', group: 'Ngữ pháp khác', title: 'Liên từ giới từ', subtitle: 'Phân biệt liên từ & giới từ chỉ thời gian, lý do, nhượng bộ', lessonsCount: 12, questionsCount: 150 },

  { key: 'relative', group: 'Ngữ pháp khác', title: 'Mệnh đề quan hệ', subtitle: 'Who, Whom, Whose, Which, That, rút gọn MĐQH', lessonsCount: 10, questionsCount: 130 },

  { key: 'conditional', group: 'Ngữ pháp khác', title: 'Câu điều kiện', subtitle: 'Loại 1, Loại 2, Loại 3, đảo ngữ câu điều kiện', lessonsCount: 8, questionsCount: 95 },

  { key: 'adverb_clause', group: 'Ngữ pháp khác', title: 'Mệnh đề trạng ngữ', subtitle: 'MĐ chỉ thời gian, nguyên nhân, mục đích, kết quả', lessonsCount: 7, questionsCount: 85 },

];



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

const ReadingPracticePageInner: React.FC<ReadingPracticePageProps> = ({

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

      if (partParam === '5' || partParam === 'part5') return 'part5';

      if (partParam === '6' || partParam === 'part6') return 'part6';

      if (partParam === '7' || partParam === 'part7') return 'part7';

    }

    return 'part5';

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

  const [activeLevelKey, setActiveLevelKey] = useState<string>('part5_Level 1');

  const [grammarFilter, setGrammarFilter] = useState<GrammarFilter>('all');
  const [showMobileFilters, setShowMobileFilters] = useState<boolean>(false);



  const [partMeta, setPartMeta] = useState<{

    by_level: Record<string, number>;

    by_topic: Record<string, number>;

    by_question_type: Record<string, number>;

  }>({

    by_level: {},

    by_topic: {},

    by_question_type: {},



  });

  const [partMetaLoaded, setPartMetaLoaded] = useState(false);

  const [partMetaFailed, setPartMetaFailed] = useState(false);

  const partMetaRequestId = useRef(0);



  const [runnerQuestions, setRunnerQuestions] = useState<Question[]>([]);

  const [runnerPassages, setRunnerPassages] = useState<any[]>([]);

  const [currentIndex, setCurrentIndex] = useState(0);

  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [isRunnerLoading, setIsRunnerLoading] = useState(false);

  const partCountLabel = (count: number) => !partMetaLoaded

    ? 'Đang tải số câu'

    : partMetaFailed ? 'Không tải được số câu' : `${count} câu hỏi`;



  // Modals state

  const [isVocabBasketOpen, setIsVocabBasketOpen] = useState(false);

  const [theoryModalData, setTheoryModalData] = useState<{

    isOpen: boolean;

    title: string;

    levelKey?: string;

  } | null>(null);

  const [resetConfirmModal, setResetConfirmModal] = useState<{

    isOpen: boolean;

    levelKey: string;

    title: string;

  } | null>(null);



  // Track progress store updates

  const [, setProgressVersion] = useState(0);



  const getPartNumber = (tab: TabType): number => {

    switch (tab) {

      case 'part5': return 5;

      case 'part6': return 6;

      case 'part7': return 7;

      default: return 5;

    }

  };


  const handleTabChange = (newTab: TabType) => {

    setActiveTab(newTab);

    setCurrentIndex(0);

    try {

      const url = new URL(window.location.href);

      const partVal = newTab === 'grammar' ? 'grammar' : String(getPartNumber(newTab));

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

      setProgressVersion((v) => v + 1);

    });

    return unsub;

  }, []);







  const showToast = (msg: string) => {

    setToastMessage(msg);

    setSafeTimeout(() => {

      setToastMessage(null);

    }, 2800);

  };



  const loadCatalogMeta = async (tab: TabType) => {

    const requestId = ++partMetaRequestId.current;

    if (tab === 'grammar') {

      setPartMetaLoaded(true);

      return;

    }

    const partNum = getPartNumber(tab);
    const cacheKey = `reading:meta:${partNum}`;
    const cachedMeta = getSwrCache<any>(cacheKey);
    if (cachedMeta) {
      setPartMeta({
        by_level: cachedMeta.display_levels || cachedMeta.by_level || {},
        by_topic: cachedMeta.by_topic || {},
        by_question_type: cachedMeta.by_question_type || {},
      });
      setPartMetaFailed(false);
      setPartMetaLoaded(true);
    } else {
      setPartMetaLoaded(false);
      setPartMetaFailed(false);
      setPartMeta({ by_level: {}, by_topic: {}, by_question_type: {} });
    }
    try {
      const res = await api.getPracticeByPart(partNum, { limit: 1, metadataOnly: true });
      if (requestId !== partMetaRequestId.current) return;
      setSwrCache(cacheKey, res);
      const levelCounts = res.display_levels || res.by_level || {};
      setPartMeta({
        by_level: levelCounts,
        by_topic: res.by_topic || {},
        by_question_type: res.by_question_type || {},
      });

      if (Object.keys(levelCounts).length) {

        Object.entries(levelCounts).forEach(([lvl, count]) => {

          if (typeof count === 'number' && count > 0) {

            practiceProgressStore.updateTotalQuestions(`${tab}_${lvl}`, count);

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



  // Start practicing a level or topic: skips questions already answered correctly

  const handleStartPractice = async (

    filterType: 'level' | 'topic',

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

    const targetTab: TabType = partNum === 5 ? 'part5' : partNum === 6 ? 'part6' : partNum === 7 ? 'part7' : activeTab;

    if (activeTab !== targetTab) {

      setActiveTab(targetTab);

    }

    const fullKey = filterType === 'level' ? `${targetTab}_${filterValue}` : `${targetTab}_topic_${filterValue}`;

    setActiveLevelKey(fullKey);

    setIsRunnerLoading(true);

    setRunnerQuestions([]);

    setRunnerPassages([]);

    setViewMode('runner');

    setActiveFilterName(titleLabel);

    setCurrentIndex(0);



    const cachedContentKey = studyDraftKey('practice-content', user.id, 'reading');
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

        params.level = filterValue;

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

      const answeredIds = new Set([

        ...practiceProgressStore.getAnsweredQuestionIds(partNum),

        ...stats.correctIds,

        ...stats.wrongIds,

        ...Object.keys(practiceProgressStore.getLevelData(fullKey).answeredQuestions || {})

      ].map(String));

      const questionKeys = (q: Question) => [q.id, q.question_number, (q as any).source_question_id]

        .filter((value) => value != null && String(value).trim() !== '')

        .map(String);

      const isAnswered = (q?: Question) => Boolean(q && questionKeys(q).some((key) => answeredIds.has(key)));



      // Keep all questions so drawer, indicator and progress match total questions

      let finalQs = allQs;

      const isVipUser = Boolean(user?.is_vip || user?.role === 'vip' || user?.role === 'admin');
      const levelNum = parseInt(String(filterValue || '').replace(/\D+/g, ''), 10);
      if (filterType === 'level' && Number.isFinite(levelNum) && levelNum >= 3 && !isVipUser) {
        let freeEnd = Math.min(5, allQs.length);
        if ((partNum === 6 || partNum === 7) && freeEnd > 0 && freeEnd < allQs.length) {
          const lastQ = allQs[freeEnd - 1] as any;
          const lastPid = String(lastQ?.passage_id || '').trim();
          const lastText = String(lastQ?.passage_text || '').trim();
          if (lastPid) {
            while (freeEnd < allQs.length && String((allQs[freeEnd] as any)?.passage_id || '').trim() === lastPid) {
              freeEnd++;
            }
          } else if (lastText) {
            while (freeEnd < allQs.length && String(allQs[freeEnd]?.passage_text || '').trim() === lastText) {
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

      let startIndex = 0;

      // Keep an explicit deeplink only when it still points to an unanswered

      // question. Old q/qid parameters are commonly left in the URL after a

      // previous session and must not bring the learner back to a completed row.

      if (typeof requestedIndex === 'number' && requestedIndex >= 0 && requestedIndex < finalQs.length && !isAnswered(finalQs[requestedIndex])) {

        startIndex = requestedIndex;

        setCurrentIndex(startIndex);

      } else {

        // Automatically jump to the first unanswered question, regardless of

        // whether it was answered from a level or a topic filter.

        const firstUnansweredIndex = finalQs.findIndex((q) => !isAnswered(q));

        if (firstUnansweredIndex > 0) {

          startIndex = firstUnansweredIndex;

          setCurrentIndex(startIndex);

          showToast(`Tự động chuyển đến câu ${firstUnansweredIndex + 1} chưa làm! (${stats.answered} câu đã hoàn thành)`);

        } else if (firstUnansweredIndex === -1 && finalQs.length > 0) {

          startIndex = finalQs.length - 1;

          setCurrentIndex(startIndex);

          showToast(`Bạn đã hoàn thành tất cả ${finalQs.length} câu của phần này!`);

        } else {

          setCurrentIndex(0);

        }

      }

      const passages = (partNum === 6 || partNum === 7) ? (res.passages || []) : [];
      setRunnerPassages(passages);
      if (finalQs.length) saveStudyDraft(cachedContentKey, { levelKey: fullKey, questions: finalQs, passages, vip: hasVip });

      // Sync URL immediately

      try {

        const url = new URL(window.location.href);

        url.searchParams.set('part', String(partNum));

        if (filterType === 'level') {

          url.searchParams.set('level', filterValue);

        } else {

          url.searchParams.set('category', filterValue);

        }

        url.searchParams.set('q', String(startIndex + 1));

        const activeQuestion = finalQs[startIndex];

        if (activeQuestion?.id != null) url.searchParams.set('qid', publicStudyId(String(activeQuestion.id)));

        window.history.replaceState({}, '', url.toString());

      } catch {}

    } catch (err) {
      if ((!navigator.onLine || (err && typeof err === 'object' && 'isNetworkError' in err && err.isNetworkError)) && restoreCachedContent()) return;

      console.error('Failed to load reading questions', err);

      setViewMode('catalog');

      setRunnerQuestions([]);

      setRunnerPassages([]);

      showToast('Không thể tải câu hỏi luyện đọc. Vui lòng thử lại!');

    } finally {

      setIsRunnerLoading(false);

    }

  };



  // Deeplink auto-resume on mount or URL change

  useEffect(() => {

    if (typeof window === 'undefined') return;

    const params = new URLSearchParams(window.location.search);

    const urlPart = params.get('part');

    if (urlPart === 'grammar') {

      onNavigate('/practice/grammar');

      return;

    }

    if (urlPart) {

      if ((urlPart === '5' || urlPart === 'part5') && activeTab !== 'part5') {

        setActiveTab('part5');

        return;

      }

      if ((urlPart === '6' || urlPart === 'part6') && activeTab !== 'part6') {

        setActiveTab('part6');

        return;

      }

      if ((urlPart === '7' || urlPart === 'part7') && activeTab !== 'part7') {

        setActiveTab('part7');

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

      handleStartPractice('topic', urlCategory, urlCategory, urlQ > 0 ? urlQ - 1 : 0);

    }

  }, [activeTab]);


  // Retry ONLY wrong questions in a level

  const handleRetryWrong = async (levelKey: string, titleLabel: string, partOverride?: number) => {

    const partNum = partOverride || getPartNumber(activeTab);

    const targetTab: TabType = partNum === 5 ? 'part5' : partNum === 6 ? 'part6' : partNum === 7 ? 'part7' : activeTab;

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



    try {

      const res = await api.getPracticeByPart(partNum, { level: levelKey, limit: 5000 });

      const rawQs: Question[] = res.questions || [];

      const allQs: Question[] = rawQs.filter((q) => !q.part || Number(q.part) === partNum);



      let wrongQs = allQs.filter((q) => stats.wrongIds.includes(String(q.id)));

      if (wrongQs.length === 0) {

        const fromHistory = allQs.filter((q) => historyStore.isQuestionMarkedIncorrect(String(q.id)));

        wrongQs = fromHistory.length > 0 ? fromHistory : allQs.slice(0, Math.min(stats.wrong, allQs.length));

      }



      setRunnerQuestions(wrongQs);

      setRunnerPassages((partNum === 6 || partNum === 7) ? (res.passages || []) : []);

      showToast(`Bắt đầu làm lại ${wrongQs.length} câu sai! Cố lên nhé!`);

    } catch (err) {

      console.error(err);

      setViewMode('catalog');

      setRunnerQuestions([]);

      setRunnerPassages([]);

      showToast('Không thể tải danh sách câu sai. Vui lòng thử lại!');

    } finally {

      setIsRunnerLoading(false);

    }

  };



  const handleStartGrammarPractice = async (topic: GrammarTopicDef) => {

    setIsRunnerLoading(true);

    setViewMode('runner');

    setActiveLevelKey(`grammar_${topic.key}`);

    setActiveFilterName(`Ngữ pháp · ${topic.title}`);

    setCurrentIndex(0);



    try {

      const res = await api.getPracticeByPart(5, { category: topic.title, limit: 100 });

      let qs = res.questions || [];

      if (!qs || qs.length === 0) {

        const fallback = await api.getPracticeByPart(5, { limit: 100 });

        qs = fallback.questions || [];

      }

      setRunnerQuestions(qs);

      setRunnerPassages([]);

    } catch (err) {

      console.error('Failed to load grammar questions', err);

      showToast('Không thể tải câu hỏi ngữ pháp. Vui lòng thử lại!');

    } finally {

      setIsRunnerLoading(false);

    }

  };



  const filteredGrammarTopics = GRAMMAR_TOPICS.filter((t) => {

    if (grammarFilter === 'all') return true;

    if (grammarFilter === 'word_type') return t.group === 'Từ loại';

    if (grammarFilter === 'verbs') return t.group === 'Động từ';

    if (grammarFilter === 'others') return t.group === 'Ngữ pháp khác';

    return true;

  });



    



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

        title={activeFilterName ? activeFilterName.replace(/^(?:PART\s*\d+\s*[-·•–]\s*)+/i, '') : `Luyện đọc TOEIC Part ${getPartNumber(activeTab)}`}

        levelBadge={activeFilterName?.includes('Level') ? (activeFilterName.match(/Level\s*\d+/i)?.[0] || 'Level 1') : `Part ${getPartNumber(activeTab)}`}

        levelKey={activeLevelKey}

        partNumber={Number(runnerQuestions[0]?.part || runnerPassages[0]?.part || getPartNumber(activeTab) || 5)}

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



      <div className="max-w-7xl mx-auto space-y-6">

        <PageHeader
          title="Luyện đọc TOEIC (Part 5–7)"
          subtitle="Luyện câu hỏi đọc hiểu theo cấp độ mục tiêu, chủ điểm ngữ pháp và cấu trúc đoạn văn ETS."
          backLabel="Quay lại Luyện tập"
          onBack={() => onNavigate('/practice')}
        />







        {/* TOP MODE TABS (Part 5, Part 6, Part 7) */}
        {viewMode === 'catalog' && (
          <div className="relative">
            <SegmentedTabs
              items={[
                { id: 'part5', label: 'Part 5' },
                { id: 'part6', label: 'Part 6' },
                { id: 'part7', label: 'Part 7' },
              ]}
              activeId={activeTab}
              onChange={(id) => handleTabChange(id as TabType)}
              ariaLabel="Chọn Part Luyện đọc"
            />
          </div>
        )}



        {/* ========================================================================= */}

        {/* TAB 1: NGỮ PHÁP                                                           */}

        {/* ========================================================================= */}

        {viewMode === 'catalog' && activeTab === 'grammar' && (

          <div className="space-y-6">

            {/* Mobile Single Filter Button + Sub-filter Pills */}
            <div className="sm:hidden">
              <button
                type="button"
                data-testid="reading-filter-toggle"
                aria-expanded={showMobileFilters}
                onClick={() => setShowMobileFilters((prev) => !prev)}
                className={`px-3 py-2 min-h-[38px] rounded-lg border text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  showMobileFilters || grammarFilter !== 'all'
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                    : 'bg-white border-slate-200 text-slate-700'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Bộ lọc</span>
                {showMobileFilters ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            </div>
            <div className={`${showMobileFilters ? 'flex' : 'hidden'} sm:flex items-center gap-2 overflow-x-auto no-scrollbar pb-1`}>

              {[

                { id: 'all', label: 'Tất cả' },

                { id: 'word_type', label: 'Từ loại' },

                { id: 'verbs', label: 'Động từ' },

                { id: 'others', label: 'Ngữ pháp khác' },

              ].map((pill) => {

                const isActive = grammarFilter === pill.id;

                return (

                  <button

                    key={pill.id}

                    type="button"

                    onClick={() => setGrammarFilter(pill.id as GrammarFilter)}

                    className={`px-4 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer whitespace-nowrap ${

                      isActive

                        ? 'bg-emerald-600 text-white shadow-xs'

                        : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'

                    }`}

                  >

                    {pill.label}

                  </button>

                );

              })}

            </div>



            {/* Sections: Từ loại, Động từ, Ngữ pháp khác */}

            {['Từ loại', 'Động từ', 'Ngữ pháp khác'].map((groupName) => {

              const items = filteredGrammarTopics.filter((t) => t.group === groupName);

              if (items.length === 0) return null;



              return (

                <div key={groupName} className="space-y-4">

                  <div className="flex items-center gap-2 text-base font-extrabold text-slate-900">

                    <span className="text-emerald-600 font-black text-lg">|</span>

                    <span>{groupName}</span>

                    <span className="text-xs font-normal text-slate-400">({items.length} chủ điểm)</span>

                  </div>



                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">

                    {items.map((topic) => (

                      <div

                        key={topic.key}

                        className="bg-white border border-slate-200/90 hover:border-emerald-300 rounded-xl p-5 shadow-xs transition-all flex flex-col justify-between group hover:shadow-sm"

                      >

                        <div className="space-y-2.5">

                          <div className="flex items-center justify-between">

                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200/60">

                              {topic.group}

                            </span>

                            <span className="text-[11px] font-semibold text-slate-400">

                              Chưa học

                            </span>

                          </div>



                          <h3 className="text-sm font-extrabold text-slate-900 group-hover:text-emerald-700 transition-colors">

                            {topic.title}

                          </h3>



                          <p className="hidden sm:line-clamp-2 text-[11px] text-slate-500 leading-relaxed">
                            {topic.subtitle}
                          </p>



                          <div className="text-[11px] font-semibold text-slate-400 pt-1">

                            {topic.lessonsCount} bài học · {topic.questionsCount} câu hỏi

                          </div>

                        </div>



                        <div className="pt-4 border-t border-slate-100 mt-4 flex justify-end">

                          <button

                            type="button"

                            onClick={() => handleStartGrammarPractice(topic)}

                            className="px-4 py-1.5 bg-emerald-50 text-emerald-700 hover:bg-emerald-600 hover:text-white font-bold text-xs rounded-lg transition-all cursor-pointer shadow-2xs"

                          >

                            Học ngay

                          </button>

                        </div>

                      </div>

                    ))}

                  </div>

                </div>

              );

            })}

          </div>

        )}



        {/* ========================================================================= */}

        {/* TABS 2-4: PART 5, 6, 7 CATALOG VIEW                                       */}

        {/* ========================================================================= */}

        {viewMode === 'catalog' && activeTab !== 'grammar' && (
          <div key={activeTab} className="space-y-8 animate-surface-enter">

            {/* Top Row: 4 Level Cards in a 4-Col Grid (Screenshot 2 Design) */}

            <div className="space-y-3">

              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                <h2 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-[#1E3A8A] shrink-0" />
                  <span>Luyện theo 8 cấp độ (Mục tiêu TOEIC)</span>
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

                {LEVEL_CONFIGS.map((lvl, lvlIdx) => {

                  const fullKey = `${activeTab}_${lvl.levelKey}`;

                  const levelCount = partMeta.by_level?.[lvl.levelKey] ?? partMeta.by_level?.[lvl.levelKey.toLowerCase()] ?? 0;

                  const stats = practiceProgressStore.getLevelStats(fullKey, levelCount);

                  const savedVocabsCount = practiceProgressStore.getSavedVocabs().length;

                  const progressPct = levelCount > 0 ? Math.min(100, Math.round((stats.answered / levelCount) * 100)) : 0;
                  const isRecommended = isLevelRecommendedForTarget(lvl.levelKey, targetScore, false);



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



                        {/* Stats line matching Screenshot 2: 171/272   ✓ 164   ✕ 7 */}

                        <div className="flex items-center justify-between text-xs font-bold pt-0.5">

                          <span className="text-slate-700 font-extrabold">

                            {partMetaFailed ? 'Không tải được số câu' : partMetaLoaded ? `${stats.answered}/${levelCount}` : 'Đang tải số câu'}

                          </span>

                          <div className="flex items-center gap-3">

                            <span className="text-[#1E3A8A] font-bold flex items-center gap-1">

                              ✓ {stats.correct}

                            </span>

                            <span className="text-rose-600 font-bold flex items-center gap-1">

                              ✕ {stats.wrong}

                            </span>

                          </div>

                        </div>



                        {/* Progress Bar */}

                        <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">

                          <div

                            className="bg-[#0F766E] h-full rounded-full transition-all duration-300"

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



            {/* Part 5: Luyện theo chủ điểm */}

            {activeTab === 'part5' && (

              <div className="space-y-4">

                <div className="flex items-center gap-2 text-base font-extrabold text-slate-900">

                  <span className="text-emerald-600 font-black text-lg">|</span>

                  <span>Luyện theo chủ điểm</span>

                </div>



                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">

                  {[

                    { key: 'Từ vựng', label: 'Từ vựng', subtitle: 'Danh · động · tính · trạng · ngữ cảnh' },

                    { key: 'Từ loại', label: 'Từ loại (Word Form)', subtitle: 'Cùng gốc, khác hậu tố' },

                    { key: 'Chia thì & Dạng động từ', label: 'Động từ', subtitle: 'Thì · dạng động từ · bị động' },

                    { key: 'Giới từ & Liên từ', label: 'Giới từ & Liên từ', subtitle: 'Liên từ · đại từ · mệnh đề nối câu' },

                  ].map((topic) => {

                    const count = partMeta.by_topic[topic.key] ?? 0;

                    return (

                      <div

                        key={topic.key}

                        className="bg-white border border-slate-200/90 hover:border-blue-300 rounded-xl p-5 shadow-xs transition-all flex flex-col justify-between group hover:shadow-sm"

                      >

                        <div className="space-y-2">

                          <h3 className="text-sm font-extrabold text-slate-900 group-hover:text-[#172554] transition-colors">

                            {topic.label}

                          </h3>

                          <p className="text-[11px] text-slate-500 font-medium">

                            {topic.subtitle}

                          </p>

                          <div className="text-[11px] text-slate-400 font-medium pt-1">

                            {partCountLabel(count)}

                          </div>

                        </div>



                        <div className="pt-4 border-t border-slate-100 mt-4 flex justify-end">

                          <button

                            type="button"

                            onClick={() => handleStartPractice('topic', topic.key, `Part 5 · ${topic.label}`, undefined, 5)}

                            className="px-4 py-1.5 bg-blue-50 text-blue-700 hover:bg-[#1E3A8A] hover:text-white font-bold text-xs rounded-lg transition-all cursor-pointer"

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



            {/* Part 6: Phân loại dạng bài */}

            {activeTab === 'part6' && (

              <div className="space-y-4">

                <div className="flex items-center gap-2 text-base font-extrabold text-slate-900">

                  <span className="text-[#1E3A8A] font-black text-lg">|</span>

                  <span>Phân loại dạng bài Part 6</span>

                </div>



                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">

                  {[

                    { key: 'Chia thì & Dạng động từ', label: 'Chia thì & Dạng động từ', subtitle: 'Thì, dạng động từ & thể bị động' },

                    { key: 'Giới từ & Liên từ', label: 'Giới từ & Liên từ', subtitle: 'Liên từ nối câu & giới từ' },

                    { key: 'Từ loại', label: 'Từ loại (Word Form)', subtitle: 'Nhận diện danh, tính, động, trạng từ' },

                    { key: 'Điền câu vào đoạn', label: 'Điền câu vào đoạn văn', subtitle: 'Khớp ngữ cảnh và logic câu trước sau' },

                    { key: 'Từ vựng theo ngữ cảnh', label: 'Từ vựng theo ngữ cảnh', subtitle: 'Chọn từ vựng chính xác theo văn cảnh' },

                  ].map((item) => {

                    const count = partMeta.by_question_type[item.key] ?? partMeta.by_topic[item.key] ?? 0;

                    return (

                      <div

                        key={item.key}

                        className="bg-white border border-slate-200/90 hover:border-blue-300 rounded-xl p-5 shadow-xs transition-all flex flex-col justify-between group hover:shadow-sm"

                      >

                        <div className="space-y-2">

                          <h3 className="text-sm font-extrabold text-slate-900 group-hover:text-[#172554] transition-colors">

                            {item.label}

                          </h3>

                          <p className="text-[11px] text-slate-500 font-medium">

                            {item.subtitle}

                          </p>

                          <div className="text-[11px] text-slate-400 font-medium pt-1">

                            {partCountLabel(count)}

                          </div>

                        </div>



                        <div className="pt-4 border-t border-slate-100 mt-4 flex justify-end">

                          <button

                            type="button"

                            onClick={() => handleStartPractice('topic', item.key, `Part 6 · ${item.label}`, undefined, 6)}

                            className="px-4 py-1.5 bg-blue-50 text-blue-700 hover:bg-[#1E3A8A] hover:text-white font-bold text-xs rounded-lg transition-all cursor-pointer"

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



            {/* Part 7: Phân loại dạng bài */}

            {activeTab === 'part7' && (

              <div className="space-y-4">

                <div className="flex items-center gap-2 text-base font-extrabold text-slate-900">

                  <span className="text-[#1E3A8A] font-black text-lg">|</span>

                  <span>Phân loại dạng bài Part 7</span>

                </div>



                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">

                  {[

                    { key: 'Câu hỏi chi tiết', label: 'Câu hỏi thông tin chi tiết', subtitle: 'Xác định dữ kiện cụ thể xuất hiện trong bài đọc' },

                    { key: 'Câu hỏi suy luận & Liên kết đoạn', label: 'Suy luận & Liên kết đoạn', subtitle: 'Suy luận gián tiếp và xâu chuỗi thông tin' },

                    { key: 'Ý chính & Mục đích bài đọc', label: 'Ý chính & Mục đích bài đọc', subtitle: 'Nắm bắt chủ đề bao quát và mục đích thông điệp' },

                    { key: 'Từ vựng trong bài đọc', label: 'Từ vựng trong bài đọc', subtitle: 'Câu hỏi từ đồng nghĩa / nghĩa theo ngữ cảnh dùng văn' },

                    { key: 'Điền câu vào văn bản', label: 'Điền câu vào vị trí [1]-[4]', subtitle: 'Xác định vị trí thích hợp nhất để chèn câu văn' },

                    { key: 'Đọc biểu đồ & Biểu mẫu', label: 'Biểu đồ, lịch & hoá đơn', subtitle: 'Khai thác số liệu bảng giá, lịch trình, voucher' },

                    { key: 'Câu hỏi phủ định (NOT/TRUE)', label: 'Câu hỏi NOT / TRUE', subtitle: 'Tìm chi tiết KHÔNG được đề cập hoặc đúng' },

                    { key: 'Đoạn kép & Ba (Multi-passages)', label: 'Đoạn kép & Ba (Multi-passages)', subtitle: 'Luyện tập các đoạn văn ghép 2-3 văn bản phức hợp' },

                  ].map((item) => {

                    const count = partMeta.by_question_type[item.key] ?? partMeta.by_topic[item.key] ?? 0;

                    return (

                      <div

                        key={item.key}

                        className="bg-white border border-slate-200/90 hover:border-blue-300 rounded-xl p-5 shadow-xs transition-all flex flex-col justify-between group hover:shadow-sm"

                      >

                        <div className="space-y-2">

                          <h3 className="text-sm font-extrabold text-slate-900 group-hover:text-[#172554] transition-colors">

                            {item.label}

                          </h3>

                          <p className="text-[11px] text-slate-500 font-medium">

                            {item.subtitle}

                          </p>

                          <div className="text-[11px] text-slate-400 font-medium pt-1">

                            {partCountLabel(count)}

                          </div>

                        </div>



                        <div className="pt-4 border-t border-slate-100 mt-4 flex justify-end">

                          <button

                            type="button"

                            onClick={() => handleStartPractice('topic', item.key, `Part 7 · ${item.label}`, undefined, 7)}

                            className="px-4 py-1.5 bg-blue-50 text-blue-700 hover:bg-[#1E3A8A] hover:text-white font-bold text-xs rounded-lg transition-all cursor-pointer"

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



export const ReadingPracticePage: React.FC<ReadingPracticePageProps> = (props) => {

  const { user } = useAuth();



  if (!user) {

    return (

      <AuthRequiredGate

        featureName="Luyện đọc (Reading Parts 5-7)"

        featureDesc="Luyện đọc chia đôi màn hình chuẩn thi thật, phân tích ngữ pháp và tra từ ngữ cảnh."

        onNavigate={props.onNavigate}

        onOpenAuth={props.onOpenAuth}

        onOpenRBAC={props.onOpenRBAC}

      />

    );

  }



  return <ReadingPracticePageInner {...props} />;

};

