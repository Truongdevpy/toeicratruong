import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { StudyDraftRecovery, StudyOfflineNotice } from '../components/StudyDraftNotice';
import { clearStudyDraft, readStudyDraft, saveStudyDraft, savedPosition, studyDraftKey, useStudyConnectivity } from '../services/studyDraft';
import { useReportPageLoading } from '../context/PageLoadingContext';
import { useSafeTimers } from '../hooks/useSafeTimers';
import { getSwrCache, setSwrCache } from '../utils/swrCache';
import samplePhotos from '../data/samplePhotoPaths.json';

import {

  Clock,

  ChevronRight,

  ChevronLeft,

  Search,

  Sparkles,

  Award,

  HelpCircle,

  Eye,

  EyeOff,

  ArrowRight,

  Copy,

  FileCheck,
  Flag,

  Bot,

  Loader2,

  CheckCircle2,
  ImageOff,
  RefreshCw
} from 'lucide-react';

import { api } from '../services/api';
import { backendAssetUrl } from '../services/backendUrl';
import { createClientAttemptId } from '../utils/clientAttemptId';

import { usePagination } from '../hooks/usePagination';

import { Pagination } from '../components/common/Pagination';
import { PageHeader } from '../components/common/PageHeader';
import { matchesStudyId, publicStudyId } from '../utils/publicStudyId';
import { useAuth } from '../context/AuthContext';



interface WritingPracticePageProps {

  onNavigate: (path: string) => void;

  onFocusModeChange?: (active: boolean) => void;

  onOpenAuth?: (tab?: 'login' | 'register') => void;

  onOpenRBAC?: () => void;

}

interface WritingDraft {
  test: SWTest;
  questions: SWQuestion[];
  answers: Record<number, string>;
  flaggedQuestions: Record<number, boolean>;
  remainingSeconds: number;
  currentQuestionIndex: number;
  attempt: { id: string; openedAt: number };
  submitQueued: boolean;
}



// Writing prompts can come from JSON/API payloads with escaped line breaks.

// Normalize them at the presentation boundary so every writing question keeps

// its intended email/essay formatting without changing the stored source text.

const normalizeWritingText = (value?: string | null): string =>

  (value ?? '').replace(/\\r\\n/g, '\n').replace(/\\n/g, '\n').replace(/\\r/g, '\n');



interface SWQuestion {

  question_number: number;

  question_type: string;

  prompt: string;

  context: string;

  sample_sentences?: string[];

  words?: string[];

  image_url?: string;

}



interface SWTest {

  id: string;

  name: string;

  slug: string;

  test_type: string;

  total_questions: number;

  duration_minutes: number;

}



interface WritingTestProgress {
  answeredCount: number;
  totalQuestions: number;
  latestScore?: number | null;
  completed?: boolean;
  updatedAt: string;
}

const WritingPracticePageInner: React.FC<WritingPracticePageProps> = ({ onNavigate, onFocusModeChange, onOpenAuth }) => {
  const { user } = useAuth();
  const writingProgressStorageKey = `toeic_writing_progress_u${user?.id ?? 'guest'}`;
  const [writingProgressMap, setWritingProgressMap] = useState<Record<string, WritingTestProgress>>({});

  useEffect(() => {
    try {
      const raw = localStorage.getItem(writingProgressStorageKey);
      setWritingProgressMap(raw ? JSON.parse(raw) : {});
    } catch {
      setWritingProgressMap({});
    }
  }, [writingProgressStorageKey]);
  const { setSafeTimeout } = useSafeTimers();





  const [tests, setTests] = useState<SWTest[]>(() => getSwrCache<SWTest[]>('writing:tests') || []);

  const [loading, setLoading] = useState(() => !getSwrCache<SWTest[]>('writing:tests'));
  useReportPageLoading('writing', loading);

  const [searchQuery, setSearchQuery] = useState('');

  const [selectedPartFilter, _setSelectedPartFilter] = useState<'all' | 'q1_5' | 'q6_7' | 'q8'>('all');



  // Active Runner State

  const [activeTest, setActiveTest] = useState<SWTest | null>(null);
  const activeTestIdRef = React.useRef<string | null>(null);
  const swSubmissionRef = React.useRef<{ id: string; openedAt: number } | null>(null);
  activeTestIdRef.current = activeTest?.id ?? null;

  const [questions, setQuestions] = useState<SWQuestion[]>([]);

  const [currentQIndex, setCurrentQIndex] = useState(0);



  useEffect(() => {

    const isExam = Boolean(activeTest);

    onFocusModeChange?.(Boolean(activeTest));

    window.dispatchEvent(new CustomEvent('toeic-exam-mode', { detail: { active: isExam } }));

    return () => {

      onFocusModeChange?.(false);

      window.dispatchEvent(new CustomEvent('toeic-exam-mode', { detail: { active: false } }));

    };

  }, [activeTest, onFocusModeChange]);



  // Sync active test and question index into URL

  useEffect(() => {

    if (activeTest) {

      const qNum = currentQIndex + 1;

      const expectedSearch = `?test=${encodeURIComponent(publicStudyId(activeTest.id))}&q=${qNum}`;

      if (window.location.search !== expectedSearch) {

        window.history.replaceState({ testId: activeTest.id, q: qNum }, '', `/practice/writing${expectedSearch}`);

      }

    }

  }, [activeTest, currentQIndex]);



  // User Essay Answers Map: question_number -> text

  const [answersMap, setAnswersMap] = useState<Record<number, string>>({});
  const [flaggedQuestions, setFlaggedQuestions] = useState<Record<number, boolean>>({});
  const [recovery, setRecovery] = useState<WritingDraft | null>(null);
  const [submitQueued, setSubmitQueued] = useState(false);
  const [draftSaved, setDraftSaved] = useState(true);

  const [timeLeft, setTimeLeft] = useState(60 * 60); // 60 mins for writing test



  // Model Answer & Rubric Toggle

  const [showModelAnswer, setShowModelAnswer] = useState(false);

  const [completedSummary, setCompletedSummary] = useState(false);

  const [copySuccess, setCopySuccess] = useState(false);



  // Gia sư AI Writing Evaluation State

  const [questionAIFeedback, setQuestionAIFeedback] = useState<Record<number, any>>({});

  const [gradingQuestionLoading, setGradingQuestionLoading] = useState(false);

  const [gradingErrorQuestion, setGradingErrorQuestion] = useState<number | null>(null);

  const [fullSessionAIFeedback, setFullSessionAIFeedback] = useState<any | null>(null);
  const offline = useStudyConnectivity(Boolean(activeTest && !fullSessionAIFeedback && timeLeft > 0));
  const draftKey = studyDraftKey('writing', user?.id, activeTest?.id ?? '');
  const lastKnownTime = useRef(timeLeft);
  useLayoutEffect(() => { lastKnownTime.current = timeLeft; }, [timeLeft]);
  const saveTick = Math.floor(timeLeft / 15);

  useLayoutEffect(() => {
    if (!activeTest || !questions.length || fullSessionAIFeedback || !swSubmissionRef.current) return;
    const draft: WritingDraft = {
      test: activeTest, questions, answers: answersMap, flaggedQuestions,
      remainingSeconds: lastKnownTime.current, currentQuestionIndex: currentQIndex,
      attempt: swSubmissionRef.current, submitQueued,
    };
    setDraftSaved(saveStudyDraft(draftKey, draft));
    const flush = () => { saveStudyDraft(draftKey, { ...draft, remainingSeconds: lastKnownTime.current }); };
    window.addEventListener('pagehide', flush);
    return () => window.removeEventListener('pagehide', flush);
  }, [activeTest, questions, answersMap, flaggedQuestions, saveTick, currentQIndex, draftKey, fullSessionAIFeedback, submitQueued]);

  const [gradingSessionLoading, setGradingSessionLoading] = useState(false);
  const gradingSession = useRef<string | null>(null);

  const [gradingSessionError, setGradingSessionError] = useState(false);
  const [writingImageError, setWritingImageError] = useState(false);
  const [writingImageRetry, setWritingImageRetry] = useState(0);

  useEffect(() => {
    if (!activeTest) return;
    const answeredCount = Object.values(answersMap).filter((v) => String(v || '').trim().length > 0).length;
    const qScores = Object.values(questionAIFeedback)
      .map((item: any) => (typeof item?.score_estimate === 'number' ? item.score_estimate : null))
      .filter((v): v is number => v !== null);
    const derivedScore =
      typeof fullSessionAIFeedback?.total_score_estimate === 'number'
        ? fullSessionAIFeedback.total_score_estimate
        : qScores.length > 0
        ? Math.round(qScores.reduce((a, b) => a + b, 0) / qScores.length)
        : null;
    if (answeredCount === 0 && derivedScore === null && !completedSummary) return;
    const totalQ = questions.length || activeTest.total_questions || 8;
    setWritingProgressMap((prev) => {
      const prevEntry = prev[activeTest.id];
      const nextEntry: WritingTestProgress = {
        answeredCount,
        totalQuestions: totalQ,
        latestScore: derivedScore ?? prevEntry?.latestScore ?? null,
        completed: completedSummary || Boolean(fullSessionAIFeedback) || answeredCount >= totalQ || Boolean(prevEntry?.completed),
        updatedAt: new Date().toISOString(),
      };
      const next = { ...prev, [activeTest.id]: nextEntry };
      try {
        localStorage.setItem(writingProgressStorageKey, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, [activeTest, answersMap, questionAIFeedback, fullSessionAIFeedback, completedSummary, questions.length, writingProgressStorageKey]);



  const handleGradeCurrentQuestion = async () => {

    if (!currentQ) return;

    const ans = currentText.trim();

    if (!ans || gradingQuestionLoading) return;

    const requestTestId = activeTest?.id ?? null;
    const targetQIdx = currentQIndex;

    setGradingErrorQuestion(null);

    setGradingQuestionLoading(true);

    try {

      const res = await api.gradeSWQuestion({

        test_type: 'writing',

        question_number: currentQ.question_number,

        prompt: currentQ.prompt,

        context: currentQ.context,

        sample_sentences: currentQ.sample_sentences || [],

        user_answer: ans

      });

      if (

        typeof res?.score_estimate !== 'number' ||

        !Number.isFinite(res.score_estimate) ||

        res.score_estimate < 0 || res.score_estimate > 200 ||

        typeof res.level !== 'string' ||

        typeof res.overall_comment !== 'string' ||

        !Array.isArray(res.corrections) ||

        (res.actionable_tips != null && !Array.isArray(res.actionable_tips))

      ) {

        throw new Error('Invalid writing grading response');

      }

      if (activeTestIdRef.current !== requestTestId) return;

      if (res) {

        setQuestionAIFeedback((prev) => ({ ...prev, [targetQIdx]: res }));

      }

    } catch (err) {

      if (activeTestIdRef.current !== requestTestId) return;

      setGradingErrorQuestion(targetQIdx);

      console.error('Error grading writing question:', err);

    } finally {

      if (activeTestIdRef.current === requestTestId) {
        setGradingQuestionLoading(false);
      }

    }

  };



  const handleGradeFullSession = async () => {

    if (!activeTest || questions.length === 0 || gradingSessionLoading) return;
    if (!navigator.onLine) {
      setSubmitQueued(true);
      return;
    }

    const requestTestId = activeTest.id;
    if (gradingSession.current === requestTestId) return;
    gradingSession.current = requestTestId;
    setSubmitQueued(true);

    setGradingSessionError(false);

    setGradingSessionLoading(true);

    try {

      const answersPayload = questions.map((q, idx) => ({

        question_number: q.question_number,

        question_type: q.question_type,

        prompt: q.prompt,

        context: q.context,

        user_answer: answersMap[idx]?.trim() || ''

      }));



      const res = await api.gradeSWTest({

        test_type: 'writing',
        test_id: String(activeTest.id),
        client_attempt_id: swSubmissionRef.current?.id,
        time_spent_seconds: Math.max(0, 3600 - timeLeft),

        test_name: activeTest.name,

        answers: answersPayload

      });

      if (

        typeof res?.total_score_estimate !== 'number' ||

        !Number.isFinite(res.total_score_estimate) ||

        res.total_score_estimate < 0 || res.total_score_estimate > 200 ||

        typeof res.level !== 'string' ||

        typeof res.overall_comment !== 'string' ||

        (res.action_plan != null && (!Array.isArray(res.action_plan) ||

          res.action_plan.some((item: unknown) => typeof item !== 'string')))

      ) {

        throw new Error('Invalid writing session grading response');

      }

      if (activeTestIdRef.current !== requestTestId) return;

      if (res) {
        clearStudyDraft(draftKey);
        setSubmitQueued(false);
        setFullSessionAIFeedback(res);

      }

    } catch (err) {

      if (activeTestIdRef.current !== requestTestId) return;

      if (navigator.onLine && !(err && typeof err === 'object' && 'isNetworkError' in err && err.isNetworkError)) setSubmitQueued(false);
      setGradingSessionError(true);

      console.error('Error grading full writing test:', err);

    } finally {
      if (gradingSession.current === requestTestId) gradingSession.current = null;

      if (activeTestIdRef.current === requestTestId) {
        setGradingSessionLoading(false);
      }

    }

  };

  const submitWritingRef = useRef(handleGradeFullSession);
  useEffect(() => { submitWritingRef.current = handleGradeFullSession; });
  const retriedWriting = useRef(false);
  useEffect(() => {
    if (!submitQueued || !activeTest || fullSessionAIFeedback) {
      retriedWriting.current = false;
      return;
    }
    const retry = () => { if (navigator.onLine) void submitWritingRef.current(); };
    if (!offline && !retriedWriting.current) {
      retriedWriting.current = true;
      retry();
    }
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [activeTest, fullSessionAIFeedback, submitQueued, offline]);



  const handleExitTest = () => {

    window.history.replaceState({}, '', '/practice/writing');

    setActiveTest(null);
    activeTestIdRef.current = null;
    setSubmitQueued(false);

    setCompletedSummary(false);

    setFullSessionAIFeedback(null);

  };



  const openWritingDraft = (draft: WritingDraft, restart: boolean) => {
    const index = restart ? 0 : savedPosition(draft.currentQuestionIndex, draft.questions.length);
    if (restart) clearStudyDraft(studyDraftKey('writing', user?.id, draft.test.id));
    activeTestIdRef.current = draft.test.id;
    swSubmissionRef.current = restart ? { id: createClientAttemptId(), openedAt: Date.now() } : draft.attempt;
    setRecovery(null);
    setActiveTest(draft.test);
    setQuestions(draft.questions);
    setAnswersMap(restart ? {} : draft.answers);
    setFlaggedQuestions(restart ? {} : draft.flaggedQuestions ?? {});
    setCurrentQIndex(index);
    setTimeLeft(restart ? 3600 : Math.max(0, draft.remainingSeconds));
    setSubmitQueued(!restart && draft.submitQueued);
    setQuestionAIFeedback({});
    setFullSessionAIFeedback(null);
    setGradingSessionError(false);
    setCompletedSummary(!restart && draft.submitQueued);
    setShowModelAnswer(false);
  };

  const handleStartTest = async (test: SWTest, initialIndex?: number) => {
    if (!user) {
      onOpenAuth?.('login');
      return;
    }
    const draft = readStudyDraft<WritingDraft>(studyDraftKey('writing', user?.id, test.id));
    if (draft?.test?.id === test.id && Array.isArray(draft.questions) && draft.questions.length && draft.attempt?.id) {
      setRecovery(draft);
      return;
    }

    activeTestIdRef.current = test.id;

    try {

      swSubmissionRef.current = { id: createClientAttemptId(), openedAt: Date.now() };
      gradingSession.current = null;
      setGradingSessionLoading(false);
      setActiveTest(test);
      setQuestions([]);
      setFlaggedQuestions({});
      setSubmitQueued(false);

      const startIdx = selectedPartFilter === 'q6_7' ? 5 : selectedPartFilter === 'q8' ? 7 : 0;

      setCurrentQIndex(initialIndex ?? startIdx);

      setAnswersMap({});

      setQuestionAIFeedback({});

      setFullSessionAIFeedback(null);

      setShowModelAnswer(false);

      setCompletedSummary(false);

      setTimeLeft(60 * 60);



      const res = await api.getSWTestDetail(test.id);

      if (activeTestIdRef.current !== test.id) return;

      if (res && res.questions && res.questions.length > 0) {

        setQuestions(res.questions);
        setCurrentQIndex(savedPosition(initialIndex ?? startIdx, res.questions.length));

      } else {

        setQuestions(generateSampleQuestions());

      }

    } catch {

      if (activeTestIdRef.current !== test.id) return;

      setQuestions(generateSampleQuestions());

    } finally {

      window.scrollTo({ top: 0, behavior: 'smooth' });

    }

  };



  const generateSampleQuestions = (): SWQuestion[] => [

    {

      question_number: 1,

      question_type: 'Writing',

      prompt: 'Viết một câu hoàn chỉnh dựa trên bức tranh và 2 từ gợi ý: [discuss / project]',

      context: 'Write a sentence based on a picture\\nKey words: discuss, project',

      image_url: samplePhotos.project

    },

    {

      question_number: 2,

      question_type: 'Writing',

      prompt: 'Viết một câu hoàn chỉnh dựa trên bức tranh và 2 từ gợi ý: [review / document]',

      context: 'Write a sentence based on a picture\\nKey words: review, document',

      image_url: samplePhotos.document

    },

    {

      question_number: 3,

      question_type: 'Writing',

      prompt: 'Viết một câu hoàn chỉnh dựa trên bức tranh và 2 từ gợi ý: [type / keyboard]',

      context: 'Write a sentence based on a picture\\nKey words: type, keyboard',

      image_url: samplePhotos.keyboard

    },

    {

      question_number: 4,

      question_type: 'Writing',

      prompt: 'Viết một câu hoàn chỉnh dựa trên bức tranh và 2 từ gợi ý: [wait / counter]',

      context: 'Write a sentence based on a picture\\nKey words: wait, counter',

      image_url: samplePhotos.counter

    },

    {

      question_number: 5,

      question_type: 'Writing',

      prompt: 'Viết một câu hoàn chỉnh dựa trên bức tranh và 2 từ gợi ý: [shake hands / agreement]',

      context: 'Write a sentence based on a picture\\nKey words: shake hands, agreement',

      image_url: samplePhotos.agreement

    },

    {

      question_number: 6,

      question_type: 'Writing',

      prompt: 'Trả lời thư điện tử theo các yêu cầu cụ thể.',

      context: 'Respond to an email\\nFrom: recruitment@nexuscorp.com\\nTo: Applicant\\nSubject: Accounting Supervisor Opening\\nDear Applicant,\\nThank you for your interest in Nexus Corporation. We are currently seeking an experienced Accounting Supervisor to lead our financial reporting team. Please reply to this email outlining your relevant accounting background and asking TWO questions regarding the job responsibilities or company benefits.\\n\\nDirections: Make ONE statement about your experience and ask TWO questions about the position.',

      image_url: ''

    },

    {

      question_number: 7,

      question_type: 'Writing',

      prompt: 'Trả lời thư khiếu nại hoặc thông báo dịch vụ khách hàng.',

      context: 'Respond to an email\\nFrom: Carlos Mendez, Facilities Manager\\nTo: All Office Tenants\\nSubject: Air Conditioning Maintenance Notice\\nSent: July 12\\nDear Tenants,\\nWe will be conducting routine maintenance on the central air conditioning units this coming Saturday from 8:00 AM to 4:00 PM. During this period, the building cooling will be temporarily offline. Please let us know if your office plans to be open during this window and describe any specific accommodations needed.\\n\\nDirections: Respond as a tenant manager. Confirm your weekend plans and ask TWO questions about building access.',

      image_url: ''

    },

    {

      question_number: 8,

      question_type: 'Writing',

      prompt: 'Viết một bài luận hoàn chỉnh thể hiện quan điểm (ít nhất 300 từ).',

      context: 'Write an opinion essay\\nSome companies prefer to promote employees from within the company, while others prefer to hire experienced outsiders for senior management positions. Which approach do you think is more effective? Give specific reasons and examples to support your view.',

      image_url: ''

    }

  ];



  const loadWritingTests = async () => {
    const cached = getSwrCache<SWTest[]>('writing:tests');
    try {
      if (!cached) setLoading(true);
      const res = await api.getSWTests({ test_type: 'writing' });
      if (res && res.tests && res.tests.length > 0) {
        setSwrCache('writing:tests', res.tests);
        setTests(res.tests);
      } else {

        const fallbacks: SWTest[] = Array.from({ length: 45 }, (_, i) => ({

          id: `sw_wr_${i + 1}`,

          name: `TOEIC SW Writing Test ${i + 1}`,

          slug: `toeic-sw-writing-test-${i + 1}`,

          test_type: 'sw_writing',

          total_questions: 8,

          duration_minutes: 60

        }));

        setTests(fallbacks);

      }

    } catch {

      const fallbacks: SWTest[] = Array.from({ length: 45 }, (_, i) => ({

        id: `sw_wr_${i + 1}`,

        name: `TOEIC SW Writing Test ${i + 1}`,

        slug: `toeic-sw-writing-test-${i + 1}`,

        test_type: 'sw_writing',

        total_questions: 8,

        duration_minutes: 60

      }));

      setTests(fallbacks);

    } finally {

      setLoading(false);

    }

  };



  useEffect(() => {

    loadWritingTests();

  }, []);


  // Restore test and question from URL params on mount / after tests loaded

  useEffect(() => {

    if (activeTest || recovery) return;

    try {

      const params = new URLSearchParams(window.location.search);

      const testParam = params.get('test') || params.get('id');

      const qParam = Number(params.get('q'));

      if (testParam) {

        const found = tests.find(t => matchesStudyId(t.id, testParam) || matchesStudyId(t.slug, testParam));
        const testId = found?.id || testParam;
        const draft = readStudyDraft<WritingDraft>(studyDraftKey('writing', user?.id, testId));
        if (draft?.test?.id === testId && Array.isArray(draft.questions) && draft.questions.length && draft.attempt?.id) {
          setRecovery(draft);
          return;
        }

        if (found) {

          void handleStartTest(found, qParam > 0 ? qParam - 1 : undefined);

        }

      }

    } catch (err) {

      console.error('Error restoring writing test from URL:', err);

    }

  }, [tests, user?.id]);


  // Timer countdown

  useEffect(() => {

    let interval: any = null;

    if (activeTest && questions.length && timeLeft > 0 && !fullSessionAIFeedback && !submitQueued) {

      interval = setInterval(() => {

        setTimeLeft((prev) => (prev > 0 ? prev - 1 : 0));

      }, 1000);

    }

    return () => clearInterval(interval);

  }, [activeTest, questions.length, timeLeft, fullSessionAIFeedback, submitQueued]);



  const currentQ = questions[currentQIndex];

  useEffect(() => {
    setWritingImageError(false);
    setWritingImageRetry(0);
  }, [activeTest?.id, currentQIndex, currentQ?.image_url]);

  const resolvedWritingImageSrc = React.useMemo(() => {
    const raw = currentQ?.image_url?.trim();
    if (!raw) return '';
    const cleaned = raw.split('\\').join('/');
    if (cleaned.startsWith('http://') || cleaned.startsWith('https://')) {
      return backendAssetUrl(`/api/media/proxy?url=${encodeURIComponent(cleaned)}`);
    }
    if (cleaned.startsWith('data:') || cleaned.startsWith('blob:')) {
      return cleaned;
    }
    return backendAssetUrl(cleaned.startsWith('/') ? cleaned : `/${cleaned}`);
  }, [currentQ?.image_url]);

  const currentText = answersMap[currentQIndex] || '';



  const getQuestionTypeInfo = (q: SWQuestion) => {

    if (q.question_number <= 5) {

      return {

        badge: 'Questions 1-5',

        type: 'Viết câu theo tranh',

        targetWords: '1 câu hoàn chỉnh',

        criteria: 'Ngữ pháp chính xác & Sử dụng đúng 2 từ cho trước'

      };

    }

    if (q.question_number <= 7) {

      return {

        badge: 'Questions 6-7',

        type: 'Trả lời Email công việc',

        targetWords: '80-120 từ',

        criteria: 'Trang trọng, đáp ứng đủ các yêu cầu đề bài'

      };

    }

    return {

      badge: 'Question 8',

      type: 'Bài luận quan điểm (Opinion Essay)',

      targetWords: '300+ từ',

      criteria: 'Bố cục 4 đoạn, luận điểm rõ ràng, ví dụ thuyết phục'

    };

  };



  const typeInfo = currentQ ? getQuestionTypeInfo(currentQ) : null;

  const wordCount = currentText.trim() ? currentText.trim().split(/\s+/).length : 0;

  const charCount = currentText.length;



  const handleCopy = () => {

    navigator.clipboard.writeText(currentText);

    setCopySuccess(true);

    setSafeTimeout(() => setCopySuccess(false), 2000);

  };



  const filteredTests = tests.filter((t) => {

    return (

      t.name.toLowerCase().includes(searchQuery.toLowerCase()) ||

      t.id.toLowerCase().includes(searchQuery.toLowerCase())

    );

  });

  const selectedPartLabel = selectedPartFilter === 'q1_5'

    ? 'Câu 1–5: Viết câu theo tranh'

    : selectedPartFilter === 'q6_7'

    ? 'Câu 6–7: Trả lời Email'

    : selectedPartFilter === 'q8'

    ? 'Câu 8: Bài luận quan điểm'

    : 'Toàn bộ bài thi';



  const pagination = usePagination<SWTest>({

    data: filteredTests,

    initialPage: 1,

    initialPageSize: 9,

    syncUrl: !activeTest,

    

    

    

    

  });



  useEffect(() => {

    pagination.resetPage();

  }, [searchQuery, selectedPartFilter]);

  return (

    <div className="min-h-screen min-w-0 overflow-x-clip bg-slate-50 pb-16">
      {recovery && <StudyDraftRecovery answered={Object.values(recovery.answers ?? {}).filter(answer => answer.trim()).length}
        total={recovery.questions.length} remainingSeconds={recovery.remainingSeconds}
        onResume={() => openWritingDraft(recovery, false)} onRestart={() => openWritingDraft(recovery, true)} />}
      {activeTest && offline && <StudyOfflineNotice saved={draftSaved} />}
      {activeTest && submitQueued && !gradingSessionLoading && <p role="status" className="bg-amber-50 px-4 py-2 text-sm text-amber-950 dark:bg-amber-950 dark:text-amber-100">Bài Writing đang chờ đồng bộ.</p>}





      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">

        {activeTest && questions.length > 0 ? (

          <div className="space-y-6">

            {/* Top Navigation Bar */}

            <div className="bg-white border border-slate-200/90 rounded-xl p-4 shadow-xs flex flex-wrap items-center justify-between gap-4">

              <div className="flex items-center gap-3 min-w-0">

                <button

                  type="button"

                  onClick={handleExitTest}

                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"

                >

                  ← Danh sách đề

                </button>

                <div className="min-w-0">

                  <h2 className="text-sm sm:text-base font-bold text-slate-900 truncate">

                    {activeTest.name.replace(/^study4_|^dautoeic_/i, '').replace(/Đậu\s*TOEIC\s*/gi, 'TOEIC ')}

                  </h2>

                  <div className="text-xs text-slate-500">

                    Câu hỏi {currentQIndex + 1} / {questions.length} • {typeInfo?.type}

                  </div>

                </div>

              </div>



              {/* Timer & Question Navigator */}

              <div className="flex items-center gap-3">
                <button type="button" aria-label="Đánh dấu câu Writing" aria-pressed={Boolean(flaggedQuestions[currentQIndex])}
                  onClick={() => setFlaggedQuestions(previous => ({ ...previous, [currentQIndex]: !previous[currentQIndex] }))}
                  className="min-h-11 rounded-lg border border-stone-200 px-2.5 text-slate-600 aria-pressed:border-amber-300 aria-pressed:bg-amber-50 aria-pressed:text-amber-900 dark:border-slate-700 dark:text-slate-200">
                  <Flag className="size-4" aria-hidden="true" />
                </button>

                <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-mono font-bold">

                  <Clock className="w-3.5 h-3.5 text-slate-500" />

                  <span>

                    {Math.floor(timeLeft / 60).toString().padStart(2, '0')}:

                    {(timeLeft % 60).toString().padStart(2, '0')}

                  </span>

                </div>



                <div className="flex items-center gap-1.5">

                  {questions.map((q, idx) => {

                    const isCurrent = idx === currentQIndex;

                    const hasAnswer = !!answersMap[idx]?.trim();

                    return (

                      <button

                        key={idx}

                        type="button"

                        onClick={() => {

                          setCurrentQIndex(idx);

                          setShowModelAnswer(false);

                        }}

                        className={`w-8 h-8 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center ${

                          isCurrent

                            ? 'bg-[#1E3A8A] text-white shadow-xs'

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



            {/* Main Split-Screen Workspace */}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">

              {/* Left Pane: Question Prompt & Materials (6 Cols) */}

              <div className="lg:col-span-6 space-y-4">

                <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-7 shadow-xs space-y-5">

                  <div className="flex items-center justify-between">

                    <span className="px-3 py-1 rounded-md bg-blue-50 text-blue-700 border border-blue-200 text-xs font-bold">

                      {typeInfo?.badge} • {typeInfo?.type}

                    </span>

                    <span className="text-xs text-slate-500 font-medium">

                      Mục tiêu: <b>{typeInfo?.targetWords}</b>

                    </span>

                  </div>



                  <div className="text-sm font-semibold text-slate-800 bg-slate-50 border border-slate-200/80 p-3.5 rounded-lg">

                    💡 <b>Yêu cầu:</b> {currentQ.prompt || 'Hoàn thành câu trả lời theo chỉ dẫn bên dưới.'}

                  </div>



                  {currentQ.question_number <= 5 && (
                    <div className="rounded-xl overflow-hidden border border-[#E7E5E4] dark:border-slate-700 bg-stone-100 dark:bg-slate-800 flex items-center justify-center aspect-[4/3] max-h-[380px] w-full">
                      {resolvedWritingImageSrc && !writingImageError ? (
                        <img
                          key={`${writingImageRetry}-${resolvedWritingImageSrc}`}
                          src={resolvedWritingImageSrc}
                          alt="Writing prompt visual"
                          className="w-full h-full object-contain max-h-[380px] bg-stone-100 dark:bg-slate-800"
                          onError={() => setWritingImageError(true)}
                        />
                      ) : (
                        <div className="p-6 text-center space-y-2">
                          <ImageOff className="w-8 h-8 text-stone-400 dark:text-slate-500 mx-auto" />
                          <p className="text-xs font-semibold text-stone-600 dark:text-slate-300">
                            {resolvedWritingImageSrc ? 'Không thể tải hình ảnh đề bài' : 'Ảnh minh họa cho câu hỏi này đang được cập nhật'}
                          </p>
                          {resolvedWritingImageSrc && (
                            <button
                              type="button"
                              onClick={() => {
                                setWritingImageError(false);
                                setWritingImageRetry((r) => r + 1);
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-700 border border-stone-200 dark:border-slate-600 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-stone-50 cursor-pointer"
                            >
                              <RefreshCw className="w-3.5 h-3.5" /> Thử tải lại
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}



                  <div className="p-5 rounded-xl bg-indigo-50/40 border border-indigo-100 text-slate-800 text-sm sm:text-base leading-relaxed whitespace-pre-line font-medium">

                    {normalizeWritingText(currentQ.context)}

                  </div>



                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600">

                    <b>Tiêu chí chấm điểm ETS:</b> {typeInfo?.criteria}

                  </div>

                </div>



                {/* Model Answer Toggle */}

                <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs space-y-4">

                  <div className="flex items-center justify-between">

                    <div className="flex items-center gap-2">

                      <Sparkles className="w-5 h-5 text-amber-500" />

                      <h3 className="font-bold text-sm sm:text-base text-slate-900">

                        Bài viết mẫu đạt điểm tối đa chuẩn ETS

                      </h3>

                    </div>

                    <button

                      type="button"

                      onClick={() => setShowModelAnswer(!showModelAnswer)}

                      className="px-3 py-1.5 rounded-lg text-xs font-bold text-[#1E3A8A] bg-blue-50 hover:bg-blue-100 transition-colors cursor-pointer flex items-center gap-1.5"

                    >

                      {showModelAnswer ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}

                      <span>{showModelAnswer ? 'Ẩn câu mẫu' : 'Xem câu mẫu'}</span>

                    </button>

                  </div>



                  {showModelAnswer && (

                    <div className="space-y-3 pt-3 border-t border-slate-100 text-xs sm:text-sm">

                      <div className="p-4 rounded-lg bg-amber-50/80 border border-amber-200/90 text-amber-950 space-y-2">

                        <div className="font-bold text-xs uppercase tracking-wider text-amber-800">

                          {currentQ.question_number <= 5

                            ? 'Câu mẫu đạt chuẩn ngữ pháp:'

                            : currentQ.question_number <= 7

                            ? 'Email mẫu tiêu chuẩn công sở:'

                            : 'Dàn ý & Đoạn mở bài mẫu:'}

                        </div>

                        <div className="leading-relaxed whitespace-pre-line space-y-2">

                          {currentQ.sample_sentences && currentQ.sample_sentences.length > 0 ? (

                            currentQ.sample_sentences.map((s, idx) => (

                              <div key={idx} className="flex items-start gap-2">

                                <span className="font-bold text-amber-800 select-none">Mẫu {idx + 1}:</span>

                                <span className="italic font-medium text-amber-950">"{normalizeWritingText(s)}"</span>

                              </div>

                            ))

                          ) : (

                            <p className="italic">

                              {currentQ.question_number <= 5 &&

                                `"A waiter is pouring a cold beverage into a clean glass."`}

                              {currentQ.question_number > 5 && currentQ.question_number <= 7 &&

                                `Dear Hiring Team,\n\nI am writing to express my strong interest in the position and provide the requested details.`}

                              {currentQ.question_number === 8 &&

                                `"In today's fast-paced environment, having strong teamwork and clear communication is essential for overall productivity."`}

                            </p>

                          )}

                        </div>

                      </div>



                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-500">

                        💡 <b>Mẹo làm bài:</b> Đảm bảo độ chính xác của thì động từ, sự hòa hợp chủ vị (subject-verb agreement) và sử dụng các liên từ chuyển ý phù hợp như <i>Furthermore</i>, <i>In addition</i>, <i>Consequently</i>.

                      </div>

                    </div>

                  )}

                </div>

              </div>



              {/* Right Pane: Writing Textarea Editor (6 Cols) */}

              <div className="lg:col-span-6 space-y-4">

                <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-7 shadow-xs space-y-4 flex flex-col h-full">

                  <div className="flex items-center justify-between">

                    <h3 className="font-bold text-base text-slate-900">Khu vực làm bài</h3>

                    <div className="flex items-center gap-2">

                      <span className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 text-xs font-mono font-bold">

                        {wordCount} từ

                      </span>

                      <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 text-xs font-mono">

                        {charCount} ký tự

                      </span>

                    </div>

                  </div>



                  {/* Textarea */}

                  <div className="relative flex-1 min-h-[260px] sm:min-h-[340px]">

                    <textarea

                      value={currentText}
                      readOnly={submitQueued || gradingSessionLoading || Boolean(fullSessionAIFeedback)}

                      onChange={(e) => {

                        const val = e.target.value;

                        if (!submitQueued && !gradingSessionLoading && !fullSessionAIFeedback) setAnswersMap((prev) => ({ ...prev, [currentQIndex]: val }));

                      }}

                      onFocus={(e) => {

                        const target = e.target;

                        setSafeTimeout(() => {

                          if (typeof target?.scrollIntoView === 'function') {

                            target.scrollIntoView({ behavior: 'smooth', block: 'center' });

                          }

                        }, 300);

                      }}

                      placeholder={

                        currentQ.question_number <= 5

                          ? 'Nhập câu hoàn chỉnh của bạn tại đây (sử dụng 2 từ khóa đề bài yêu cầu)...'

                          : currentQ.question_number <= 7

                          ? 'Soạn thảo email phản hồi đầy đủ mở đầu, nội dung và lời kết...'

                          : 'Viết bài luận quan điểm hoàn chỉnh (khoảng 300 từ với luận điểm và ví dụ rõ ràng)...'

                      }

                      className="w-full h-full min-h-[260px] sm:min-h-[340px] p-4 text-base sm:text-sm text-slate-800 bg-slate-50/50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 leading-relaxed resize-none font-sans"

                    />

                  </div>



                  {/* Editor Utility Actions */}

                  <div className="flex items-center justify-between pt-2">

                    <button

                      type="button"

                      onClick={handleCopy}

                      disabled={!currentText.trim()}

                      className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 transition-colors cursor-pointer flex items-center gap-1.5 disabled:opacity-40"

                    >

                      <Copy className="w-3.5 h-3.5" />

                      <span>{copySuccess ? 'Đã sao chép!' : 'Sao chép bài viết'}</span>

                    </button>



                    <div className="flex items-center gap-2">

                      <span className="text-[11px] text-slate-400">

                        {currentText.trim() ? '✓ Đã tự động lưu nháp' : 'Chưa nhập câu trả lời'}

                      </span>

                    </div>

                  </div>



                  {/* Gia sư AI Grader Trigger Button */}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">

                    <button

                      type="button"

                      disabled={gradingQuestionLoading || !currentText.trim()}

                      onClick={handleGradeCurrentQuestion}

                      className="w-full sm:w-auto px-4 py-2.5 min-h-[44px] rounded-lg bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 hover:from-blue-700 hover:to-violet-700 text-white text-xs sm:text-sm font-bold shadow-md shadow-indigo-500/20 flex items-center justify-center gap-2 cursor-pointer transition-all disabled:opacity-50"

                    >

                      {gradingQuestionLoading ? (

                        <>

                          <Loader2 className="w-4 h-4 animate-spin text-white" />

                          <span>Gia sư AI đang chấm điểm & sửa lỗi...</span>

                        </>

                      ) : (

                        <>

                          <Sparkles className="w-4 h-4 text-amber-300" />

                          <span>Gia sư AI Chấm điểm & Sửa bài câu này</span>

                        </>

                      )}

                    </button>



                    {questionAIFeedback[currentQIndex] && (

                      <span className="text-xs font-bold text-indigo-700 bg-indigo-50 px-2.5 py-1 rounded-lg border border-indigo-200">

                        🎯 {questionAIFeedback[currentQIndex].score_estimate}/200 TOEIC • {questionAIFeedback[currentQIndex].level}

                      </span>

                    )}

                  </div>



                  {/* Gia sư AI Feedback Result Box */}

                  {gradingErrorQuestion === currentQIndex && (

                    <p role="alert">Chưa thể chấm bài. Vui lòng thử lại.</p>

                  )}

                  {questionAIFeedback[currentQIndex] && (

                    <div className="p-4 rounded-xl bg-gradient-to-br from-indigo-50/90 via-white to-blue-50/80 border border-indigo-200/90 space-y-3 animate-in fade-in zoom-in-95 duration-150">

                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-100 pb-2">

                        <div className="flex items-center gap-2">

                          <div className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center font-bold text-xs">

                            AI

                          </div>

                          <div>

                            <div className="flex items-center gap-2">

                              <h4 className="text-xs font-black text-indigo-950">Gia sư AI Chấm Điểm & Sửa Bài</h4>

                              {questionAIFeedback[currentQIndex]?.model_used && (

                                <span className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold border ${
                                  questionAIFeedback[currentQIndex].ai_powered === false
                                    ? 'bg-amber-100 text-amber-800 border-amber-300'
                                    : 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                }`}>

                                  {questionAIFeedback[currentQIndex].ai_powered === false
                                    ? 'Chế độ dự phòng (AI Pool chưa khả dụng)'
                                    : `⚡ ${questionAIFeedback[currentQIndex].model_used}`}

                                </span>

                              )}

                            </div>

                            <p className="text-[10px] text-slate-500">
                              {questionAIFeedback[currentQIndex]?.ai_powered === false
                                ? 'AI Pool chưa kết nối — chỉ ước lượng sơ bộ theo độ dài & cấu trúc'
                                : 'Chấm trực tiếp bằng AI Pool theo chuẩn ETS'}
                            </p>

                          </div>

                        </div>



                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">

                          {(() => {

                            const rMax = questionAIFeedback[currentQIndex].rubric_max || (currentQIndex < 5 ? 3 : currentQIndex < 7 ? 4 : 5);

                            return (

                              <>

                                <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">

                                  Ngữ pháp: {questionAIFeedback[currentQIndex].grammar_score ?? 0}/{rMax}.0

                                </span>

                                <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800">

                                  Từ vựng: {questionAIFeedback[currentQIndex].vocabulary_score ?? 0}/{rMax}.0

                                </span>

                                {rMax > 3 && (

                                  <span className="px-2 py-0.5 rounded bg-purple-100 text-purple-800">

                                    Bố cục: {questionAIFeedback[currentQIndex].organization_score ?? 0}/{rMax}.0

                                  </span>

                                )}

                              </>

                            );

                          })()}

                        </div>

                      </div>



                      <div className="space-y-1.5">

                        <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">

                          <Bot className="w-3.5 h-3.5 text-indigo-600" />

                          <span>Lời bình của Gia sư AI:</span>

                        </div>

                        <p className="text-xs text-slate-700 leading-relaxed bg-white p-3 rounded-xl border border-indigo-100">

                          {questionAIFeedback[currentQIndex].overall_comment}

                        </p>

                      </div>



                      {(() => {

                        const validCorrections = (questionAIFeedback[currentQIndex].corrections || []).filter(

                          (c: any) => String(c.original || '').trim().toLowerCase() !== String(c.corrected || '').trim().toLowerCase()

                        );

                        if (validCorrections.length === 0) {

                          return (

                            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex items-center gap-2 text-xs font-bold text-emerald-800">

                              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />

                              <span>Câu đúng ngữ pháp, không có lỗi cần sửa.</span>

                            </div>

                          );

                        }

                        return (

                        <div className="space-y-2 bg-white p-3 rounded-xl border border-indigo-100">

                          <span className="text-[11px] font-bold text-indigo-900 block">

                            📝 Sửa lỗi câu & cách diễn đạt chuẩn ETS:

                          </span>

                          <div className="space-y-2">

                            {validCorrections.map((corr: any, idx: number) => (

                              <div key={idx} className="text-xs space-y-1 bg-slate-50 p-2 rounded-lg border border-slate-200/80">

                                {corr.original && (

                                  <div className="text-red-700 line-through">

                                    <span className="font-semibold text-slate-400 mr-1">Gốc:</span>

                                    {corr.original}

                                  </div>

                                )}

                                {corr.corrected && (

                                  <div className="text-emerald-700 font-medium">

                                    <span className="font-semibold text-slate-400 mr-1">Sửa lại:</span>

                                    {corr.corrected}

                                  </div>

                                )}

                                {corr.reason && (

                                  <div className="text-[11px] text-slate-500 italic">

                                    💡 {corr.reason}

                                  </div>

                                )}

                              </div>

                            ))}

                          </div>

                        </div>

                        );

                      })()}



                      {questionAIFeedback[currentQIndex].improved_answer && (

                        <div className="space-y-1 bg-white p-3 rounded-xl border border-indigo-100">

                          <span className="text-[11px] font-bold text-indigo-700">🎯 Bài viết tối ưu chuẩn ETS:</span>

                          <p className="text-xs text-slate-700 italic leading-relaxed whitespace-pre-line">

                            "{questionAIFeedback[currentQIndex].improved_answer}"

                          </p>

                        </div>

                      )}



                      {questionAIFeedback[currentQIndex].actionable_tips && questionAIFeedback[currentQIndex].actionable_tips.length > 0 && (

                        <div className="space-y-1 bg-indigo-50/50 p-2.5 rounded-xl border border-indigo-100">

                          <span className="text-[11px] font-bold text-indigo-900">⚡ Mẹo nâng band từ Gia sư AI:</span>

                          <ul className="text-[11px] text-slate-600 space-y-1 list-disc pl-4">

                            {questionAIFeedback[currentQIndex].actionable_tips.map((tip: string, idx: number) => (

                              <li key={idx}>{tip}</li>

                            ))}

                          </ul>

                        </div>

                      )}

                    </div>

                  )}



                  {/* Prev / Next Bottom Bar */}

                  <div className="pt-4 border-t border-slate-100 flex items-center justify-between">

                    <button

                      type="button"

                      disabled={currentQIndex === 0}

                      onClick={() => {

                        if (currentQIndex > 0) {

                          setCurrentQIndex(currentQIndex - 1);

                          setShowModelAnswer(false);

                        }

                      }}

                      className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5 cursor-pointer"

                    >

                      <ChevronLeft className="w-4 h-4" />

                      <span>Câu trước</span>

                    </button>



                    {currentQIndex < questions.length - 1 ? (

                      <button

                        type="button"

                        onClick={() => {

                          setCurrentQIndex(currentQIndex + 1);

                          setShowModelAnswer(false);

                        }}

                        className="px-4 py-2 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white text-xs font-bold shadow-xs flex items-center gap-1.5 cursor-pointer"

                      >

                        <span>Câu tiếp theo</span>

                        <ChevronRight className="w-4 h-4" />

                      </button>

                    ) : (

                      <button

                        type="button"

                        disabled={gradingSessionLoading || !Object.values(answersMap).some((answer) => answer.trim())}

                        onClick={() => {
                          setCompletedSummary(true);
                          if (!fullSessionAIFeedback) void handleGradeFullSession();
                        }}

                        className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"

                      >

                        <FileCheck className="w-4 h-4" />

                        <span>Nộp bài viết</span>

                      </button>

                    )}

                  </div>

                </div>

              </div>

            </div>



            {/* Completed Modal */}

            {completedSummary && (

              <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">

                <div className="bg-white rounded-xl max-w-xl w-full p-6 sm:p-7 space-y-5 shadow-2xl animate-in fade-in zoom-in-95 duration-150 my-8">

                  <div className="text-center space-y-1.5">

                    <div className="w-12 h-12 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto border border-emerald-200">

                      <Award className="w-6 h-6" />

                    </div>

                    <h3 className="text-lg font-black text-slate-900">Chúc mừng bạn đã hoàn thành bài viết!</h3>

                    <p className="text-xs text-slate-500">

                      Đề thi: <b>{activeTest.name}</b>

                    </p>

                  </div>



                  <div className="grid grid-cols-2 gap-3">

                    <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-center">

                      <div className="text-2xl font-black text-[#1E3A8A]">

                        {Object.values(answersMap).filter((a) => a && a.trim()).length}/{questions.length}

                      </div>

                      <div className="text-[11px] text-slate-500 font-medium">Số câu đã hoàn thành</div>

                    </div>

                    <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-center">

                      <div className="text-2xl font-black text-emerald-600">

                        {fullSessionAIFeedback ? `${fullSessionAIFeedback.total_score_estimate}/200` : 'Chưa chấm'}

                      </div>

                      <div className="text-[11px] text-slate-500 font-medium">Điểm thi Writing ước tính</div>

                    </div>

                  </div>



                  {/* Full Session AI Grader Button & Report */}

                  {gradingSessionError && (

                    <p role="alert">Chưa thể chấm toàn bài. Vui lòng thử lại.</p>

                  )}

                  {!fullSessionAIFeedback ? (

                    <button

                      type="button"

                      disabled={gradingSessionLoading}

                      onClick={handleGradeFullSession}

                      className="w-full py-3 rounded-lg bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 hover:from-blue-700 hover:to-violet-700 text-white font-bold text-xs shadow-md shadow-indigo-500/20 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"

                    >

                      {gradingSessionLoading ? (

                        <>

                          <Loader2 className="w-4 h-4 animate-spin" />

                          <span>Gia sư AI đang phân tích toàn bộ bài thi viết...</span>

                        </>

                      ) : (

                        <>

                          <Sparkles className="w-4 h-4 text-amber-300" />

                          <span>Nhận Đánh Giá & Lời Bình Toàn Bài Từ Gia Sư AI</span>

                        </>

                      )}

                    </button>

                  ) : (

                    <div className="p-4 rounded-lg bg-indigo-50/80 border border-indigo-200 space-y-3 text-left">

                      <div className="flex items-center justify-between border-b border-indigo-200/80 pb-2">

                        <span className="text-xs font-black text-indigo-900 flex items-center gap-1.5">

                          <Bot className="w-4 h-4 text-indigo-600" />

                          Báo cáo đánh giá tổng thể Gia sư AI

                        </span>

                        <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-indigo-600 text-white">

                          {fullSessionAIFeedback.level}

                        </span>

                      </div>



                      <p className="text-xs text-slate-700 leading-relaxed bg-white p-3 rounded-xl border border-indigo-100">

                        {fullSessionAIFeedback.overall_comment}

                      </p>



                      {fullSessionAIFeedback.action_plan && fullSessionAIFeedback.action_plan.length > 0 && (

                        <div className="space-y-1">

                          <span className="text-[11px] font-bold text-indigo-900">🎯 Lộ trình cải thiện điểm số:</span>

                          <ul className="text-xs text-slate-600 space-y-1 list-disc pl-4">

                            {fullSessionAIFeedback.action_plan.map((item: string, idx: number) => (

                              <li key={idx}>{item}</li>

                            ))}

                          </ul>

                        </div>

                      )}

                    </div>

                  )}



                  <div className="flex items-center gap-3 pt-2">

                    <button

                      type="button"

                      onClick={() => setCompletedSummary(false)}

                      className="flex-1 py-2.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"

                    >

                      Tiếp tục xem lại

                    </button>

                    <button

                      type="button"

                      onClick={handleExitTest}

                      className="flex-1 py-2.5 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white text-xs font-bold shadow-xs cursor-pointer"

                    >

                      Luyện đề khác

                    </button>

                  </div>

                </div>

              </div>

            )}

          </div>

        ) : (

          /* Catalog view */
          <div className="space-y-6">
            <PageHeader
              title="Luyện viết TOEIC (Writing AI)"
              subtitle="Luyện viết câu, email công việc và bài luận chuẩn ETS có đếm từ, bài mẫu và chấm điểm AI chi tiết."
              backLabel="Quay lại Luyện tập"
              onBack={() => onNavigate('/practice')}
            />

            <div className="bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5 shadow-xs flex flex-col md:flex-row md:items-center md:justify-between gap-4">

              <div className="relative flex-1 max-w-md">

                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />

                <input

                  type="text"

                  value={searchQuery}

                  onChange={(e) => setSearchQuery(e.target.value)}

                  placeholder="Tìm kiếm bài thi TOEIC Writing (Ví dụ: Test 1, Test 10...)"

                  className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white"

                />

              </div>



              <span className="text-xs font-semibold text-slate-500">{tests.length} đề đầy đủ · 8 câu/đề</span>

            </div>



            {loading ? (
              <div data-testid="writing-tests-skeleton" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="h-44 rounded-xl bg-white dark:bg-[#131C31] border border-[#E7E5E4] dark:border-slate-800 p-5 space-y-3 animate-pulse">
                    <div className="h-5 w-1/2 rounded bg-stone-200 dark:bg-slate-800" />
                    <div className="h-4 w-3/4 rounded bg-stone-100 dark:bg-slate-800/70" />
                    <div className="h-9 w-full rounded-lg bg-stone-200 dark:bg-slate-800" />
                  </div>
                ))}
              </div>

            ) : filteredTests.length === 0 ? (

              <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-3">

                <HelpCircle className="w-10 h-10 text-slate-300 mx-auto" />

                <h3 className="font-bold text-slate-700">Không tìm thấy bài thi phù hợp</h3>

                <p className="text-xs text-slate-400">Hãy thử tìm từ khóa khác như "Test 1" hoặc "Writing".</p>

              </div>

            ) : (

              <div className="space-y-6">

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">

                  {pagination.paginatedData.map((test, index) => {

                    const cleanTitle = test.name

                      .replace(/^study4_|^dautoeic_/i, '')

                      .replace(/Đậu\s*TOEIC\s*/gi, 'TOEIC ');

                    const globalIndex = pagination.startIndex + index + 1;
                    const testProgress = writingProgressMap[test.id];



                    return (

                      <div

                        key={test.id}

                        className="bg-white border border-slate-200/90 hover:border-blue-400 rounded-xl p-5 sm:p-6 shadow-xs hover:shadow-md transition-all flex flex-col justify-between group"

                      >

                        <div className="space-y-3">

                          <div className="flex items-center justify-between">

                            <span className="px-2.5 py-1 rounded-md bg-blue-50 text-blue-700 border border-blue-200/60 text-[10px] font-bold">

                              ETS Writing #{globalIndex.toString().padStart(2, '0')}

                            </span>

                            <span className="text-[11px] font-semibold text-slate-400 flex items-center gap-1">

                              <Clock className="w-3.5 h-3.5" /> 60 phút

                            </span>

                          </div>

                          {selectedPartFilter !== 'all' && (

                            <div className="inline-flex rounded-lg bg-indigo-50 px-2 py-1 text-[10px] font-bold text-indigo-700">

                              Đang luyện: {selectedPartLabel}

                            </div>

                          )}



                          <h3 className="text-base font-bold text-slate-900 group-hover:text-[#1E3A8A] transition-colors line-clamp-2">

                            {cleanTitle}

                          </h3>



                          <div className="flex items-center gap-2 text-xs text-slate-500">

                            <span>{test.total_questions || 8} câu hỏi</span>

                            <span>•</span>

                            <span>Chuẩn format ETS</span>

                          </div>

                        </div>



                        <div className="pt-4 mt-4 border-t border-slate-100 flex items-center justify-between">

                          {testProgress?.latestScore != null ? (
                            <span className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-md">
                              Điểm AI: {Math.round(testProgress.latestScore)}/200
                            </span>
                          ) : testProgress && testProgress.answeredCount > 0 ? (
                            <span className="text-xs font-bold text-blue-700 bg-blue-50 border border-blue-200 px-2.5 py-0.5 rounded-md">
                              Đã làm {testProgress.answeredCount}/{testProgress.totalQuestions || test.total_questions || 8} câu
                            </span>
                          ) : (
                            <span className="text-xs font-semibold text-slate-500 bg-slate-100 px-2.5 py-0.5 rounded-md">
                              Chưa làm
                            </span>
                          )}



                          <button

                            type="button"

                            onClick={() => handleStartTest(test)}

                            className="px-4 py-2 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white text-xs font-bold shadow-xs flex items-center gap-1.5 transition-colors cursor-pointer"

                          >

                            <span>{selectedPartFilter === 'all' ? 'Luyện ngay' : `Luyện ${selectedPartFilter === 'q1_5' ? 'Q1–5' : selectedPartFilter === 'q6_7' ? 'Q6–7' : 'Q8'}`}</span>

                            <ArrowRight className="w-3.5 h-3.5" />

                          </button>

                        </div>

                      </div>

                    );

                  })}

                </div>



                {/* Writing Tests Pagination */}

                <Pagination

                  currentPage={pagination.currentPage}

                  totalPages={pagination.totalPages}

                  totalItems={pagination.totalItems}

                  pageSize={pagination.pageSize}

                  onPageChange={pagination.setPage}

                  onPageSizeChange={pagination.setPageSize}

                  pageSizeOptions={[6, 9, 12, 18, 30, 'all']}

                  itemLabel="đề thi"

                  showPageSizeSelector={true}

                />

              </div>

            )}

          </div>

        )}

      </div>

    </div>

  );

};





export const WritingPracticePage: React.FC<WritingPracticePageProps> = (props) => {

  return <WritingPracticePageInner {...props} />;

};

