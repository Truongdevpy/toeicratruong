import { useAuth } from '../context/AuthContext';
import { getSwrCache, setSwrCache } from '../utils/swrCache';
import { useReportPageLoading } from '../context/PageLoadingContext';

import { RoadmapProgressStats } from '../components/RoadmapProgressStats';

import { AuthRequiredGate } from '../components/AuthRequiredGate';

import React, { useState, useEffect, useMemo, useRef } from 'react';

import {

  BookOpen,

  Search,

  CheckCircle2,

  AlertTriangle,

  Lightbulb,

  Sparkles,

  HelpCircle,

  Check,

  X,

  RotateCcw,

  ChevronRight,

  ArrowLeft,

  Compass,

  ListOrdered,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';

import { api } from '../services/api';

import { sanitizeHtml } from '../utils/sanitize';

import { GrammarTopic } from '../types';

import {

  GrammarLessonNode,

  GrammarUserProgress,

  grammarProgressService

} from '../services/grammarProgressService';

import { DuolingoPathView } from '../components/grammar/DuolingoPathView';

import { DuolingoNodeModal } from '../components/grammar/DuolingoNodeModal';

import { DuolingoPracticeModal } from '../components/grammar/DuolingoPracticeModal';

import { DailyReviewModal } from '../components/grammar/DailyReviewModal';

import { srsService } from '../services/srsService';



interface GrammarPageProps {

  onNavigate: (path: string) => void;

  onFocusModeChange?: (active: boolean) => void;

}



export const GrammarPage: React.FC<GrammarPageProps> = ({ onNavigate, onFocusModeChange }) => {

  const { user } = useAuth();

  const isVip = Boolean(user?.is_vip || user?.role === 'admin');



  const GRAMMAR_TOPICS_CACHE_KEY = `toeic_grammar_topics_cached_user_${user?.id ?? 'guest'}`;

  const GRAMMAR_SWR_KEY = `grammar:topics:${user?.id ?? 'guest'}`;

  const [topics, setTopics] = useState<GrammarTopic[]>(() => {
    const swr = getSwrCache<GrammarTopic[]>(GRAMMAR_SWR_KEY);
    if (swr && swr.length > 0) return swr;
    try {
      const cached = localStorage.getItem(GRAMMAR_TOPICS_CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return [];
  });

  const [loading, setLoading] = useState(() => {
    const swr = getSwrCache<GrammarTopic[]>(GRAMMAR_SWR_KEY);
    if (swr && swr.length > 0) return false;
    try {
      const cached = localStorage.getItem(GRAMMAR_TOPICS_CACHE_KEY);
      if (cached && JSON.parse(cached)?.length > 0) return false;
    } catch {}
    return true;
  });

  useReportPageLoading('grammar', loading);

  const [selectedTopicId, setSelectedTopicId] = useState<string>('');

  const [searchQuery, setSearchQuery] = useState('');

  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [showMobileFilters, setShowMobileFilters] = useState<boolean>(false);

  

  // View mode: 'path' (Full screen Duolingo road, default) vs 'list' (Tra cứu chi tiết)

  const [viewMode, setViewMode] = useState<'path' | 'list'>('path');



  // Duolingo Progress & Modals

  const [duoProgress, setDuoProgress] = useState<GrammarUserProgress>(() =>

    grammarProgressService.getProgress(user?.id, isVip)

  );

  const [selectedNode, setSelectedNode] = useState<{

    node: GrammarLessonNode;

    topic: GrammarTopic;

  } | null>(null);

  const [activePracticeNode, setActivePracticeNode] = useState<{

    node: GrammarLessonNode;

    topic: GrammarTopic;

  } | null>(null);

  const [isDailyReviewOpen, setIsDailyReviewOpen] = useState(false);



  // Detail panel ref for auto-scrolling

  const _detailPanelRef = useRef<HTMLDivElement>(null);

  

  // Interactive quiz state for Right Panel

  const [quizAnswers, setQuizAnswers] = useState<Record<number, string>>({});

  const [quizSubmitted, setQuizSubmitted] = useState(false);

  const [quizBatchIndex, setQuizBatchIndex] = useState(0);

  const [grammarAiMap, setGrammarAiMap] = useState<Record<string, {
    explanation: string;
    tip?: string;
    trap?: string;
    ai_used?: boolean;
    provider?: string;
    model?: string;
    error?: string;
  }>>({});
  const [grammarAiLoadingMap, setGrammarAiLoadingMap] = useState<Record<string, boolean>>({});
  const [grammarAiErrorMap, setGrammarAiErrorMap] = useState<Record<string, string>>({});

  const handleExplainGrammarQuestion = async (qItem: any, idx: number, forceRefresh = false) => {
    const qKey = String(qItem.id || idx);
    if (grammarAiLoadingMap[qKey]) return;
    setGrammarAiLoadingMap((prev) => ({ ...prev, [qKey]: true }));
    setGrammarAiErrorMap((prev) => ({ ...prev, [qKey]: '' }));
    try {
      const res = await api.explainGrammarWithAI({
        question: qItem.question || '',
        options: Array.isArray(qItem.options) ? qItem.options : [],
        correct_answer: qItem.correct || 'A',
        user_choice: quizAnswers[idx] || '',
        topic_title: currentTopic?.title_vi || '',
        force_refresh: forceRefresh,
      });
      if (res?.ai_used === false || res?.success === false || !res?.explanation) {
        setGrammarAiMap((prev) => {
          if (!prev[qKey]) return prev;
          const next = { ...prev };
          delete next[qKey];
          return next;
        });
        setGrammarAiErrorMap((prev) => ({
          ...prev,
          [qKey]: res?.error || res?.explanation || 'Không thể kết nối AI Pool lúc này. Vui lòng kiểm tra cấu hình AI trong Admin.',
        }));
      } else {
        setGrammarAiMap((prev) => ({
          ...prev,
          [qKey]: {
            explanation: res.explanation,
            tip: res.tip || '',
            trap: res.trap || '',
            ai_used: res.ai_used,
            provider: res.provider,
            model: res.model,
            error: res.error,
          },
        }));
      }
    } catch (err: any) {
      setGrammarAiErrorMap((prev) => ({
        ...prev,
        [qKey]: err?.message || 'Không thể kết nối AI Pool lúc này.',
      }));
    } finally {
      setGrammarAiLoadingMap((prev) => ({ ...prev, [qKey]: false }));
    }
  };



  const BATCH_SIZE = 5;



  // Sync user progress when user changes

  useEffect(() => {

    if (user?.id) {

      setDuoProgress(grammarProgressService.getProgress(user.id, isVip));

    }

  }, [user?.id, isVip]);



  // Keep focus mode standard unless practicing

  useEffect(() => {

    onFocusModeChange?.(Boolean(activePracticeNode));

    return () => {

      onFocusModeChange?.(false);

    };

  }, [activePracticeNode, onFocusModeChange]);



  // Deeplink synchronization

  const deeplinkInitializedRef = useRef(false);



  useEffect(() => {

    if (topics.length === 0) return;



    const applyDeeplinkFromUrl = () => {

      if (typeof window === 'undefined') return;

      const p = new URLSearchParams(window.location.search);

      const urlTopic = p.get('topic');

      const urlNode = p.get('node');

      const urlLesson = p.get('lesson');

      const urlView = p.get('view') || p.get('tab');



      if (urlView === 'list') {

        setViewMode('list');

      }



      // If neither node nor lesson nor topic is in URL, close any active practice

      if (!urlTopic && !urlNode && !urlLesson) {

        if (deeplinkInitializedRef.current) {

          setActivePracticeNode(null);

          setSelectedNode(null);

        }

        return;

      }



      // Find topic

      let targetTopic: GrammarTopic | undefined;

      if (urlTopic) {

        targetTopic = topics.find(

          (t) =>

            t.id === urlTopic ||

            t.id.toLowerCase() === urlTopic.toLowerCase() ||

            t.title_en.toLowerCase() === urlTopic.toLowerCase() ||

            t.title_vi.toLowerCase().includes(urlTopic.toLowerCase())

        );

      } else if (urlNode) {

        targetTopic = topics.find((t) => urlNode.startsWith(t.id));

      }



      if (!targetTopic && topics.length > 0) {

        targetTopic = topics[0];

      }



      if (targetTopic) {

        setSelectedTopicId(targetTopic.id);



        if (urlNode || urlLesson) {

          const topicNodes = grammarProgressService.getLessonNodes(targetTopic);

          let targetNode: GrammarLessonNode | undefined;



          if (urlNode) {

            targetNode = topicNodes.find((n) => n.id === urlNode || n.id.toLowerCase() === urlNode.toLowerCase());

          }

          if (!targetNode && urlLesson) {

            const lIdx = parseInt(urlLesson, 10) - 1;

            if (lIdx >= 0 && lIdx < topicNodes.length) {

              targetNode = topicNodes[lIdx];

            }

          }



          if (targetNode) {

            const allNodesInOrder = topics.flatMap((t) => grammarProgressService.getLessonNodes(t));

            const isAccessible = grammarProgressService.isNodeAccessible(targetNode.id, allNodesInOrder, duoProgress, isVip);



            if (isAccessible || isVip) {

              setActivePracticeNode({ node: targetNode, topic: targetTopic });

              setSelectedNode(null);

            } else {

              setSelectedNode({ node: targetNode, topic: targetTopic });

              setActivePracticeNode(null);

            }

          }

        }

      }

    };



    if (!deeplinkInitializedRef.current) {

      deeplinkInitializedRef.current = true;

      applyDeeplinkFromUrl();

    }



    window.addEventListener('popstate', applyDeeplinkFromUrl);

    return () => window.removeEventListener('popstate', applyDeeplinkFromUrl);

  }, [topics, duoProgress, isVip]);



  // Sync active topic and node into URL

  useEffect(() => {

    if (typeof window === 'undefined' || !deeplinkInitializedRef.current) return;

    try {

      const url = new URL(window.location.href);



      if (activePracticeNode) {

        url.searchParams.set('topic', activePracticeNode.topic.id);

        url.searchParams.set('node', activePracticeNode.node.id);

        url.searchParams.set('lesson', String(activePracticeNode.node.nodeIndex + 1));

        if (url.search !== window.location.search) {

          window.history.replaceState({ topic: activePracticeNode.topic.id, node: activePracticeNode.node.id }, '', url.pathname + url.search);

        }

      } else if (selectedNode) {

        url.searchParams.set('topic', selectedNode.topic.id);

        url.searchParams.set('node', selectedNode.node.id);

        url.searchParams.set('lesson', String(selectedNode.node.nodeIndex + 1));

        if (url.search !== window.location.search) {

          window.history.replaceState({ topic: selectedNode.topic.id, node: selectedNode.node.id }, '', url.pathname + url.search);

        }

      } else {

        let changed = false;

        if (url.searchParams.has('node')) {

          url.searchParams.delete('node');

          changed = true;

        }

        if (url.searchParams.has('lesson')) {

          url.searchParams.delete('lesson');

          changed = true;

        }

        if (viewMode === 'list') {

          if (selectedTopicId && url.searchParams.get('topic') !== selectedTopicId) {

            url.searchParams.set('topic', selectedTopicId);

            changed = true;

          }

          if (url.searchParams.get('view') !== 'list') {

            url.searchParams.set('view', 'list');

            changed = true;

          }

        } else {

          if (url.searchParams.has('view')) {

            url.searchParams.delete('view');

            changed = true;

          }

          if (url.searchParams.has('tab')) {

            url.searchParams.delete('tab');

            changed = true;

          }

        }

        if (changed && window.location.pathname.includes('/grammar')) {

          window.history.replaceState({}, '', url.pathname + url.search);

        }

      }

    } catch {}

  }, [activePracticeNode, selectedNode, viewMode, selectedTopicId]);



  const loadTopics = async () => {

    try {

      if (topics.length === 0) {

        setLoading(true);

      }

      const res = await api.getGrammarTopics();

      if (res && res.topics && res.topics.length > 0) {
        setTopics(res.topics);
        setSwrCache(GRAMMAR_SWR_KEY, res.topics);
        try {
          localStorage.setItem(GRAMMAR_TOPICS_CACHE_KEY, JSON.stringify(res.topics));

        } catch {}

        if (!selectedTopicId) {

          setSelectedTopicId(res.topics[0].id);

        }

      } else {

        const fallback: GrammarTopic[] = [

          {

            id: 'tenses-present-perfect',

            title_en: 'Verb Tenses',

            title_vi: 'Thì động từ',

            description_vi: '12 thì tiếng Anh trọng điểm trong TOEIC Part 5 & 6.',

            category: 'Động từ & Các thì',

            theory_html: '<p>Trong bài thi TOEIC, bẫy thường gặp nhất là sự nhầm lẫn giữa <strong>Quá khứ đơn</strong> và <strong>Hiện tại hoàn thành</strong>.</p>',

            formula: 'S + have/has + V3/ed | S + V2/ed | S + will + V',

            examples: [

              { en: 'Ms. Carter has managed the marketing team since 2021.', vi: 'Bà Carter đã quản lý đội ngũ marketing từ năm 2021.' }

            ],

            tips: ['Khi thấy "since", "for + khoảng thời gian" -> Chọn Hiện tại hoàn thành.'],

            questions_count: 2,

            practice_questions: [

              {

                id: 'fb-t-1',

                question_text: 'Ms. Clara ________ as the regional sales director for the past five years.',

                options: ['A. served', 'B. has served', 'C. serves', 'D. is serving'],

                correct_answer: 'B',

                explanation_vi: 'Dấu hiệu "for the past five years" -> Dùng thì Hiện tại hoàn thành (has served).',

                translation_vi: 'Cô Clara đã giữ chức vụ giám đốc bán hàng khu vực được 5 năm qua.'

              },

              {

                id: 'fb-t-2',

                question_text: 'The financial report ________ ready as soon as the audit is completed.',

                options: ['A. will be', 'B. was', 'C. has been', 'D. being'],

                correct_answer: 'A',

                explanation_vi: 'Mệnh đề trạng ngữ thời gian với as soon as + hiện tại, mệnh đề chính chia tương lai đơn (will be).',

                translation_vi: 'Báo cáo tài chính sẽ sẵn sàng ngay khi cuộc kiểm toán hoàn thành.'

              }

            ]

          }

        ];

        setTopics(fallback);

        setSelectedTopicId(fallback[0].id);

      }

    } catch {

      // Fallback

    } finally {

      setLoading(false);

    }

  };



  useEffect(() => {

    if (!user) return;

    loadTopics();

  }, [user]);



  const categories = ['all', ...Array.from(new Set(topics.map((t) => t.category)))];



  const filteredTopics = topics.filter((t) => {

    const matchCategory = selectedCategory === 'all' || t.category === selectedCategory;

    const matchSearch =

      t.title_vi.toLowerCase().includes(searchQuery.toLowerCase()) ||

      t.title_en.toLowerCase().includes(searchQuery.toLowerCase()) ||

      t.category.toLowerCase().includes(searchQuery.toLowerCase());

    return matchCategory && matchSearch;

  });



  const currentTopic = topics.find((t) => t.id === selectedTopicId) || topics[0];



  // Derive mini-quiz dynamically from the current topic questions

  const allTopicQuestions = useMemo(() => {

    return currentTopic?.practice_questions || [];

  }, [currentTopic]);



  const totalBatches = Math.max(1, Math.ceil(allTopicQuestions.length / BATCH_SIZE));



  const miniQuiz = useMemo(() => {

    if (!allTopicQuestions || allTopicQuestions.length === 0) {

      return [];

    }

    const start = quizBatchIndex * BATCH_SIZE;

    return allTopicQuestions.slice(start, start + BATCH_SIZE).map((q: any, idx: number) => {

      const options = q.options && q.options.length === 4

        ? q.options

        : [

            `A. ${q.option_a || ''}`,

            `B. ${q.option_b || ''}`,

            `C. ${q.option_c || ''}`,

            `D. ${q.option_d || ''}`,

          ];

      return {

        id: q.id || `${selectedTopicId}-${quizBatchIndex}-${idx}`,

        question: q.question_text || q.question || '',

        options,

        correct: (q.correct_answer || q.correct || 'A').trim().toUpperCase().charAt(0),

        explanation: q.explanation_vi || q.explanation || 'Xem lại lý thuyết và công thức ở phần trên để nắm vững dạng bài này.',

        translation: q.translation_vi || q.translation || ''

      };

    });

  }, [allTopicQuestions, quizBatchIndex, selectedTopicId]);



  const handleSelectTopic = (topicId: string) => {

    setSelectedTopicId(topicId);

    setQuizAnswers({});

    setQuizSubmitted(false);

    setQuizBatchIndex(0);

    setGrammarAiMap({});

    setGrammarAiErrorMap({});

  };



  const handleSelectAnswer = (qIndex: number, optionLetter: string) => {

    if (quizSubmitted) return;

    setQuizAnswers((prev) => ({ ...prev, [qIndex]: optionLetter }));

  };



  const handleResetQuiz = () => {

    setQuizAnswers({});

    setQuizSubmitted(false);

    setGrammarAiMap({});

    setGrammarAiErrorMap({});

  };



  const handleNextBatch = () => {

    if (quizBatchIndex + 1 < totalBatches) {

      setQuizBatchIndex((prev) => prev + 1);

      setQuizAnswers({});

      setQuizSubmitted(false);

    }

  };



  // Duolingo Handlers

  const handleOpenNode = (node: GrammarLessonNode, topic: GrammarTopic) => {

    if (!grammarProgressService.isNodeAccessible(node.id, topics.flatMap(t => grammarProgressService.getLessonNodes(t)), duoProgress, isVip)) return;

    setSelectedTopicId(topic.id);

    setSelectedNode({ node, topic });

  };



  const handleStartLessonFromModal = () => {

    if (!selectedNode) return;

    const { node, topic } = selectedNode;

    setSelectedNode(null);

    setActivePracticeNode({ node, topic });

  };



  const handleViewTheoryOnlyFromModal = () => {

    setSelectedNode(null);

    setViewMode('list');

  };



  const handleSkipTopic = (topicId: string, topicNodes: GrammarLessonNode[]) => {

    if (window.confirm('Bạn có muốn vượt cấp chuyên đề này không? Tất cả 5 bài học sẽ được mở khóa hoàn thành.')) {

      const updated = grammarProgressService.skipTopic(user?.id, topicId, topicNodes, isVip);

      setDuoProgress({ ...updated });

    }

  };



  const handleSkipNode = (node: GrammarLessonNode) => {

    const updated = grammarProgressService.getProgress(user?.id, isVip);

    updated.nodes[node.id] = {

      status: 'completed', stars: 3, scorePercent: 100,

      completedAt: new Date().toISOString(), attemptsCount: 1, wrongQuestionIds: [],

    };

    const orderedNodes = topics.flatMap((topic) => grammarProgressService.getLessonNodes(topic));

    const nodeIndex = orderedNodes.findIndex((candidate) => candidate.id === node.id);

    const nextNode = nodeIndex >= 0 ? orderedNodes[nodeIndex + 1] : undefined;

    if (nextNode && !updated.nodes[nextNode.id]) {

      updated.nodes[nextNode.id] = { status: 'unlocked', stars: 0, scorePercent: 0, attemptsCount: 0 };

    }

    updated.totalXp += node.xpReward || 0;

    grammarProgressService.saveProgress(updated);

    setDuoProgress({ ...updated, nodes: { ...updated.nodes } });

  };



  const handlePracticeComplete = (_earnedXp: number, _stars: number) => {

    const updated = grammarProgressService.getProgress(user?.id, isVip);

    setDuoProgress({ ...updated });

  };



  const handleAskAITutor = (promptText: string) => {

    sessionStorage.setItem('toeic_ai_tutor_draft', promptText);

    onNavigate('/ai-tutor');

  };



  // Calculate total units completed

  const totalUnitsDone = useMemo(() => {

    let done = 0;

    topics.forEach((t) => {

      let topicNodesDone = 0;

      for (let i = 0; i < 5; i++) {

        if (duoProgress.nodes[`${t.id}-node-${i}`]?.status === 'completed') {

          topicNodesDone++;

        }

      }

      if (topicNodesDone === 5 || duoProgress.skippedTopics.includes(t.id)) {

        done++;

      }

    });

    return done;

  }, [topics, duoProgress]);



  if (!user) {

    return (

      <AuthRequiredGate

        featureName="Ngữ pháp TOEIC 38 chuyên đề"

        featureDesc="Lý thuyết từ loại, thì, mệnh đề quan hệ và bài tập phân tích bẫy đề thi ETS."

        onNavigate={onNavigate}

      />

    );

  }



  return (

    <div className="min-h-screen bg-slate-50/70 py-6 sm:py-8">

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">

        

        {/* Navigation Breadcrumb / Top Bar */}

        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">

          <div className="flex items-center gap-2 sm:gap-3">

            <button

              type="button"

              onClick={() => onNavigate('/practice')}

              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer bg-white px-3 py-1.5 rounded-lg border border-slate-200 shadow-2xs hover:bg-slate-50 transition-colors"

            >

              <ArrowLeft className="w-4 h-4 text-slate-400" />

              Luyện tập

            </button>

            <button

              type="button"

              onClick={() => onNavigate('/dashboard')}

              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-slate-700 cursor-pointer"

            >

              Dashboard

            </button>

          </div>



          <RoadmapProgressStats

            xp={duoProgress.totalXp}

            hearts={duoProgress.hearts}

            unlimitedHearts={isVip}

            completedUnits={totalUnitsDone}

            totalUnits={topics.length}

          />

        </div>



        



        {/* Global Controls & Mode Switcher Bar */}

        <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-2xs space-y-3 mb-8">

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">

            {/* View Mode Switcher */}

            <div className="inline-flex bg-slate-100 p-1 rounded-lg w-full sm:w-auto">

              <button

                type="button"

                onClick={() => setViewMode('path')}

                className={`flex-1 sm:flex-none px-3.5 sm:px-5 py-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${

                  viewMode === 'path'

                    ? 'bg-[#1E3A8A] text-white shadow-md shadow-blue-500/20'

                    : 'text-slate-600 hover:text-slate-900'

                }`}

              >

                <Compass className="w-4 h-4" />

                Lộ trình Chinh phục

              </button>

              <button

                type="button"

                onClick={() => setViewMode('list')}

                className={`flex-1 sm:flex-none px-3.5 sm:px-5 py-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${

                  viewMode === 'list'

                    ? 'bg-[#1E3A8A] text-white shadow-md shadow-blue-500/20'

                    : 'text-slate-600 hover:text-slate-900'

                }`}

              >

                <ListOrdered className="w-4 h-4" />

                Tra cứu chi tiết & Bài tập

              </button>

            </div>



            {/* Search Input + Mobile Single Filter Button */}
            <div className="flex items-center gap-2 w-full sm:w-72">
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Tìm chuyên đề ngữ pháp..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-lg bg-slate-50 border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-colors"
                />
              </div>
              <button
                type="button"
                data-testid="grammar-filter-toggle"
                aria-expanded={showMobileFilters}
                onClick={() => setShowMobileFilters((prev) => !prev)}
                className={`sm:hidden px-3 py-2 min-h-[36px] rounded-lg border text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                  showMobileFilters || selectedCategory !== 'all'
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Bộ lọc</span>
                {showMobileFilters ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          {/* Filter Categories Chips */}
          <div className={`${showMobileFilters ? 'flex' : 'hidden'} sm:flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100`}>

            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mr-1">

              Nhóm:

            </span>

            {categories.map((cat) => (

              <button

                key={cat}

                onClick={() => setSelectedCategory(cat)}

                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${

                  selectedCategory === cat

                    ? 'bg-slate-900 text-white shadow-xs'

                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80'

                }`}

              >

                {cat === 'all' ? 'Tất cả 15 chuyên đề' : cat}

              </button>

            ))}

          </div>

        </div>



        {/* MAIN DISPLAY AREA */}

        {viewMode === 'path' ? (

          /* ================= FULL SCREEN DUOLINGO ROAD ================= */

          <div className="w-full">

            {loading && topics.length === 0 ? (
              <div data-testid="grammar-path-skeleton" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div key={idx} className="bg-white dark:bg-[#131C31] rounded-xl border border-[#E7E5E4] dark:border-slate-800 p-5 space-y-3 animate-pulse">
                    <div className="flex items-center justify-between">
                      <div className="h-5 w-24 rounded-md bg-stone-200 dark:bg-slate-800" />
                      <div className="h-5 w-14 rounded-md bg-stone-200 dark:bg-slate-800" />
                    </div>
                    <div className="h-5 w-4/5 rounded-lg bg-stone-200 dark:bg-slate-800" />
                    <div className="h-12 w-full rounded-lg bg-stone-100 dark:bg-slate-800/70" />
                  </div>
                ))}
              </div>

            ) : filteredTopics.length === 0 ? (

              <div className="p-16 text-center text-sm font-semibold text-slate-400 bg-white rounded-xl border border-slate-200">

                Không tìm thấy chuyên đề phù hợp với tìm kiếm

              </div>

            ) : (

              <DuolingoPathView

                topics={filteredTopics}

                allNodes={topics.flatMap(t => grammarProgressService.getLessonNodes(t))}

                progress={duoProgress}

                isVip={isVip}

                selectedTopicId={selectedTopicId}

                onSelectTopic={handleSelectTopic}

                onOpenNode={handleOpenNode}

                onSkipTopic={handleSkipTopic}

                onSkipNode={handleSkipNode}

                onOpenReviewModal={() => setIsDailyReviewOpen(true)}

                isDailyReviewCompletedToday={srsService.isDailyReviewCompletedToday(user?.id)}

              />

            )}

          </div>

        ) : (

          /* ================= 2-COLUMN CATALOG TRA CỨU VIEW ================= */

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">

            

            {/* Left list */}

            <div className="lg:col-span-4 bg-white rounded-xl border border-slate-200/80 shadow-xs divide-y divide-slate-100 max-h-[780px] overflow-y-auto">

              {loading ? (
                <div data-testid="grammar-list-skeleton" className="p-4 space-y-3 animate-pulse">
                  {Array.from({ length: 6 }).map((_, idx) => (
                    <div key={idx} className="h-14 rounded-lg bg-stone-100 dark:bg-slate-800/70" />
                  ))}
                </div>

              ) : filteredTopics.length === 0 ? (

                <div className="p-8 text-center text-xs text-slate-400">Không tìm thấy chuyên đề phù hợp</div>

              ) : (

                filteredTopics.map((topic, index) => {

                  const isSelected = topic.id === selectedTopicId;

                  const qCount = topic.questions_count ?? topic.practice_questions?.length ?? 0;

                  return (

                    <button

                      key={topic.id}

                      onClick={() => handleSelectTopic(topic.id)}

                      className={`w-full text-left p-4 transition-all flex items-start gap-3 cursor-pointer ${

                        isSelected

                          ? 'bg-blue-50/70 border-l-4 border-[#1E3A8A]'

                          : 'hover:bg-slate-50 border-l-4 border-transparent'

                      }`}

                    >

                      <div

                        className={`w-7 h-7 rounded-lg text-xs font-black flex items-center justify-center shrink-0 mt-0.5 ${

                          isSelected ? 'bg-[#1E3A8A] text-white' : 'bg-slate-100 text-slate-600'

                        }`}

                      >

                        {index + 1}

                      </div>

                      <div className="flex-1 min-w-0">

                        <div className="flex items-center gap-1.5 mb-0.5">

                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600 truncate max-w-[140px]">

                            {topic.category}

                          </span>

                          {qCount > 0 && (

                            <span className="text-[10px] text-[#1E3A8A] font-extrabold bg-blue-50 px-2 py-0.5 rounded">

                              {qCount} câu

                            </span>

                          )}

                        </div>

                        <h4 className="text-xs sm:text-sm font-bold text-slate-900 truncate">{topic.title_vi}</h4>

                        <p className="text-[11px] text-slate-500 truncate">{topic.title_en}</p>

                      </div>

                    </button>

                  );

                })

              )}

            </div>



            {/* Right Column: Topic Detail Content */}

          <div className="lg:col-span-8 space-y-6">

            {currentTopic ? (

              <>

                <div className="bg-white p-6 rounded-xl border border-slate-200/80 shadow-xs space-y-4">

                  <div className="flex flex-wrap items-center justify-between gap-2">

                    <span className="px-3 py-1 rounded-md text-xs font-semibold bg-blue-100 text-blue-700">

                      {currentTopic.category}

                    </span>

                    <span className="text-xs text-amber-600 font-semibold flex items-center gap-1">

                      <Sparkles className="w-3.5 h-3.5" /> Xuất hiện 95% đề thi ETS

                    </span>

                  </div>



                  <div>

                    <h2 className="text-xl sm:text-2xl font-black text-slate-900 leading-tight">

                      {currentTopic.title_vi}

                    </h2>

                    <p className="text-sm font-medium text-slate-500 mt-1">{currentTopic.title_en}</p>

                  </div>



                  {currentTopic.description_vi && (

                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/60 text-xs text-slate-700 leading-relaxed">

                      {currentTopic.description_vi}

                    </div>

                  )}



                  {currentTopic.formula && (

                    <div className="p-4 rounded-xl bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200/60">

                      <div className="text-[11px] font-bold text-blue-800 uppercase tracking-wider mb-1 flex items-center gap-1.5">

                        <Lightbulb className="w-4 h-4 text-[#1E3A8A]" />

                        Công thức cốt lõi (Formula)

                      </div>

                      <code className="text-xs sm:text-sm font-bold text-blue-950 font-mono tracking-wide">

                        {currentTopic.formula}

                      </code>

                    </div>

                  )}

                </div>



                <div className="bg-white p-6 rounded-xl border border-slate-200/80 shadow-xs space-y-4">

                  <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">

                    <BookOpen className="w-4 h-4 text-[#1E3A8A]" />

                    Lý thuyết & Quy tắc nhận diện

                  </h3>



                  <div

                    className="prose prose-sm toeic-reading-prose max-w-[68ch] text-xs sm:text-sm text-slate-700 leading-relaxed space-y-3 [&_table]:block [&_table]:max-w-full [&_table]:overflow-x-auto"

                    dangerouslySetInnerHTML={{ __html: sanitizeHtml(currentTopic.theory_html) }}

                  />



                  {currentTopic.tips && currentTopic.tips.length > 0 && (

                    <div className="mt-4 p-4 rounded-xl bg-amber-50/70 border border-amber-200/70 space-y-2">

                      <div className="text-xs font-bold text-amber-900 flex items-center gap-1.5">

                        <AlertTriangle className="w-4 h-4 text-amber-600" />

                        Mẹo làm bài & Cảnh giác bẫy ETS (Exam Tips)

                      </div>

                      <ul className="space-y-1.5">

                        {currentTopic.tips.map((tip, idx) => (

                          <li key={idx} className="text-xs text-amber-900/90 flex items-start gap-2">

                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 mt-1.5 shrink-0" />

                            <span>{tip}</span>

                          </li>

                        ))}

                      </ul>

                    </div>

                  )}

                </div>



                {currentTopic.examples && currentTopic.examples.length > 0 && (

                  <div className="bg-white p-6 rounded-xl border border-slate-200/80 shadow-xs space-y-4">

                    <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">

                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />

                      Ví dụ thực tế trong đề thi (Authentic Examples)

                    </h3>



                    <div className="space-y-3">

                      {currentTopic.examples.map((ex, idx) => (

                        <div key={idx} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/60 space-y-1">

                          <p className="text-xs sm:text-sm font-semibold text-slate-900">{ex.en}</p>

                          <p className="text-xs text-slate-600 italic">👉 {ex.vi}</p>

                        </div>

                      ))}

                    </div>

                  </div>

                )}



                {/* Instant Mini-Quiz */}

                <div className="bg-white p-6 rounded-xl border border-slate-200/80 shadow-xs space-y-5">

                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-100 pb-4">

                    <div>

                      <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">

                        <HelpCircle className="w-4 h-4 text-purple-600" />

                        Bài tập vận dụng tức thì: {currentTopic.title_vi}

                      </h3>

                      <p className="text-xs text-slate-500 mt-0.5">

                        Luyện tập {miniQuiz.length} câu hỏi trọng điểm chuyên đề này

                        {totalBatches > 1 && ` (Bộ ${quizBatchIndex + 1}/${totalBatches})`}

                      </p>

                    </div>



                    <div className="flex items-center gap-2">

                      {quizSubmitted && (

                        <button

                          onClick={handleResetQuiz}

                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors cursor-pointer"

                        >

                          <RotateCcw className="w-3.5 h-3.5" /> Làm lại

                        </button>

                      )}

                      {totalBatches > 1 && quizBatchIndex + 1 < totalBatches && (

                        <button

                          onClick={handleNextBatch}

                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 transition-colors cursor-pointer"

                        >

                          Bộ tiếp theo <ChevronRight className="w-3.5 h-3.5" />

                        </button>

                      )}

                    </div>

                  </div>



                  {miniQuiz.length === 0 ? (

                    <div className="p-8 text-center text-xs text-slate-400">

                      Chuyên đề đang được cập nhật câu hỏi bài tập.

                    </div>

                  ) : (

                    <div className="space-y-5">

                      {miniQuiz.map((q, idx) => {

                        const selected = quizAnswers[idx];

                        const isCorrect = selected === q.correct;

                        return (

                          <div key={q.id} className="p-4 rounded-xl bg-slate-50 border border-slate-200/60 space-y-3">

                            <p className="text-xs sm:text-sm font-bold text-slate-900">

                              <span className="text-[#1E3A8A] font-black mr-1.5">

                                Câu {quizBatchIndex * BATCH_SIZE + idx + 1}:

                              </span>

                              {q.question}

                            </p>



                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">

                              {q.options.map((opt: string) => {

                                const letter = opt.substring(0, 1).toUpperCase();

                                const isChoice = selected === letter;

                                let btnClass = 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100';



                                if (quizSubmitted) {

                                  if (letter === q.correct) {

                                    btnClass = 'bg-emerald-50 border-emerald-400 text-emerald-900 font-bold';

                                  } else if (isChoice && !isCorrect) {

                                    btnClass = 'bg-rose-50 border-rose-400 text-rose-900';

                                  }

                                } else if (isChoice) {

                                  btnClass = 'bg-blue-50 border-blue-500 text-blue-700 font-semibold ring-1 ring-blue-500';

                                }



                                return (

                                  <button

                                    key={opt}

                                    onClick={() => handleSelectAnswer(idx, letter)}

                                    disabled={quizSubmitted}

                                    className={`p-2.5 rounded-lg border text-left text-xs transition-all flex items-center justify-between cursor-pointer ${btnClass}`}

                                  >

                                    <span>{opt}</span>

                                    {quizSubmitted && letter === q.correct && (

                                      <Check className="w-4 h-4 text-emerald-600 shrink-0" />

                                    )}

                                    {quizSubmitted && isChoice && !isCorrect && (

                                      <X className="w-4 h-4 text-rose-600 shrink-0" />

                                    )}

                                  </button>

                                );

                              })}

                            </div>



                            {quizSubmitted && (

                              <div className="space-y-2 mt-2">

                                {q.translation && (

                                  <div className="p-3 rounded-lg bg-emerald-50/70 border border-emerald-100 text-xs text-emerald-950 space-y-1">

                                    <span className="font-bold flex items-center gap-1 text-emerald-800">

                                      👉 Dịch nghĩa câu:

                                    </span>

                                    <p className="text-slate-700 italic">{q.translation}</p>

                                  </div>

                                )}

                                <div className="p-3.5 rounded-lg bg-blue-50/70 border border-blue-100 text-xs text-blue-900 space-y-1.5">

                                  <div className="flex flex-wrap items-center justify-between gap-2">

                                    <span className="font-bold flex items-center gap-1 text-blue-800">

                                      💡 Phân tích & Giải thích chi tiết:

                                    </span>

                                    <button

                                      type="button"

                                      onClick={() => handleExplainGrammarQuestion(q, idx, grammarAiMap[String(q.id || idx)]?.ai_used === false)}

                                      disabled={Boolean(grammarAiLoadingMap[String(q.id || idx)])}

                                      className="px-2.5 py-1 rounded-lg bg-purple-50 hover:bg-purple-100 border border-purple-200 text-purple-700 font-bold text-[11px] inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"

                                    >

                                      <Sparkles className={`w-3.5 h-3.5 text-purple-600 ${grammarAiLoadingMap[String(q.id || idx)] ? 'animate-spin' : ''}`} />

                                      <span>

                                        {grammarAiLoadingMap[String(q.id || idx)]

                                          ? 'AI đang phân tích...'

                                          : grammarAiMap[String(q.id || idx)]?.ai_used === false

                                            ? 'Phân tích lại bằng AI'

                                            : '✨ Giải thích chi tiết bằng AI'}

                                      </span>

                                    </button>

                                  </div>

                                  <p className="text-slate-700 whitespace-pre-line toeic-reading-prose max-w-[68ch] leading-relaxed">{q.explanation}</p>

                                  {grammarAiErrorMap[String(q.id || idx)] && (

                                    <div role="alert" className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 flex flex-wrap items-center justify-between gap-2">

                                      <span>{grammarAiErrorMap[String(q.id || idx)]}</span>

                                      <button
                                        type="button"
                                        onClick={() => handleExplainGrammarQuestion(q, idx, true)}
                                        className="px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] cursor-pointer"
                                      >
                                        Thử lại
                                      </button>

                                    </div>

                                  )}

                                  {grammarAiMap[String(q.id || idx)] && (

                                    <div className="mt-2 p-3 rounded-lg bg-white dark:bg-slate-900 border border-purple-200 dark:border-purple-800/70 space-y-2 text-xs">

                                      <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-purple-100">

                                        <span className="font-bold text-purple-900 dark:text-purple-200 flex items-center gap-1.5">

                                          <Sparkles className="w-3.5 h-3.5 text-purple-600" />

                                          <span>Phân tích Giảng viên AI</span>

                                        </span>

                                        <span className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold ${

                                          grammarAiMap[String(q.id || idx)].ai_used

                                            ? 'bg-purple-50 border-purple-200 text-purple-700'

                                            : 'bg-amber-50 border-amber-200 text-amber-800'

                                        }`}>

                                          {grammarAiMap[String(q.id || idx)].ai_used

                                            ? `${grammarAiMap[String(q.id || idx)].provider || 'AI'} • ${grammarAiMap[String(q.id || idx)].model || 'AI'}`

                                            : 'Chế độ dự phòng (AI Pool chưa khả dụng)'}

                                        </span>

                                      </div>

                                      <p className="text-slate-700 dark:text-slate-200 whitespace-pre-line leading-relaxed">

                                        {grammarAiMap[String(q.id || idx)].explanation}

                                      </p>

                                      {grammarAiMap[String(q.id || idx)].tip && (

                                        <div className="p-2 rounded-lg bg-emerald-50/70 border border-emerald-200 text-emerald-900">

                                          <span className="font-bold">Mẹo giải nhanh: </span>

                                          {grammarAiMap[String(q.id || idx)].tip}

                                        </div>

                                      )}

                                      {grammarAiMap[String(q.id || idx)].trap && (

                                        <div className="p-2 rounded-lg bg-amber-50/70 border border-amber-200 text-amber-900">

                                          <span className="font-bold">Cảnh báo bẫy ETS: </span>

                                          {grammarAiMap[String(q.id || idx)].trap}

                                        </div>

                                      )}

                                    </div>

                                  )}

                                </div>

                              </div>

                            )}

                          </div>

                        );

                      })}

                    </div>

                  )}



                  {miniQuiz.length > 0 && (

                    !quizSubmitted ? (

                      <button

                        onClick={() => setQuizSubmitted(true)}

                        disabled={Object.keys(quizAnswers).length < miniQuiz.length}

                        className={`w-full py-2.5 rounded-lg font-bold text-xs text-white shadow-xs transition-all ${

                          Object.keys(quizAnswers).length < miniQuiz.length

                            ? 'bg-slate-300 cursor-not-allowed'

                            : 'bg-[#1E3A8A] hover:bg-[#172554] cursor-pointer'

                        }`}

                      >

                        Kiểm tra đáp án ({Object.keys(quizAnswers).length}/{miniQuiz.length} câu)

                      </button>

                    ) : (

                      <div className="p-4 rounded-xl bg-slate-900 text-white flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">

                        <div>

                          <div className="text-xs text-slate-400">Kết quả bài tập chuyên đề: {currentTopic.title_vi}</div>

                          <div className="text-base font-bold text-emerald-400">

                            Đúng {Object.entries(quizAnswers).filter(([idx, ans]) => ans === miniQuiz[Number(idx)].correct).length}/{miniQuiz.length} câu

                          </div>

                        </div>

                        <div className="flex items-center gap-2">

                          {totalBatches > 1 && quizBatchIndex + 1 < totalBatches && (

                            <button

                              onClick={handleNextBatch}

                              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-xs font-semibold rounded-lg transition-colors cursor-pointer flex items-center gap-1.5"

                            >

                              Làm 5 câu tiếp theo

                              <ChevronRight className="w-3.5 h-3.5" />

                            </button>

                          )}

                          <button

                            onClick={() => onNavigate('/practice/reading')}

                            className="px-3.5 py-2 bg-[#1E3A8A] hover:bg-[#172554] text-xs font-semibold rounded-lg transition-colors cursor-pointer"

                          >

                            Luyện thêm Part 5

                          </button>

                        </div>

                      </div>

                    )

                  )}

                </div>

              </>

            ) : null}

          </div>



          </div>

        )}

      </div>



      {/* Duolingo Lesson Node Modal (Bottom Sheet on mobile, centered dialog on desktop) */}

      {selectedNode && (

        <DuolingoNodeModal

          node={selectedNode.node}

          topic={selectedNode.topic}

          progress={duoProgress}

          isVip={isVip}

          onClose={() => setSelectedNode(null)}

          onStartLesson={handleStartLessonFromModal}

          onViewTheoryOnly={handleViewTheoryOnlyFromModal}

        />

      )}



      {/* Duolingo Full-Screen Practice Modal */}

      {isDailyReviewOpen && <DailyReviewModal

          isOpen={isDailyReviewOpen}

          onClose={() => setIsDailyReviewOpen(false)}

          userId={user?.id}

        />}



        {activePracticeNode && (

        

        <DuolingoPracticeModal

          node={activePracticeNode.node}

          topic={activePracticeNode.topic}

          allTopicNodes={[]}

          progress={duoProgress}

          isVip={isVip}

          userId={user?.id}

          onClose={() => setActivePracticeNode(null)}

          onComplete={handlePracticeComplete}

          onAskAI={handleAskAITutor}

        />

      )}

    </div>

  );

};

