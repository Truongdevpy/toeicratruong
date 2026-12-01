import { useAuth } from '../context/AuthContext';
import { useReportPageLoading } from '../context/PageLoadingContext';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useSafeTimers } from '../hooks/useSafeTimers';
import { useIsTouchDevice } from '../hooks/useIsTouchDevice';

import {

  Layers,

  Volume2,

  Star,

  RotateCw,

  CheckCircle2,

  Sparkles,

  BookOpen,

  Shuffle,

  ChevronLeft,

  ChevronRight,

  GraduationCap,

  Check,

  X,

  HelpCircle,

  ListFilter,

  Edit3,

  LogOut,

  SlidersHorizontal,

  ChevronDown,

  ChevronUp

} from 'lucide-react';

import { api } from '../services/api';

import { Flashcard } from '../types';

import { practiceProgressStore } from '../services/practiceProgressStore';
import { notifyStudyAudioPlay } from '../utils/studyAudioSignal';
import { soundEffects } from '../utils/soundEffects';



interface FlashcardsPageProps {

  onNavigate: (path: string) => void;

  onFocusModeChange?: (active: boolean) => void;

  onOpenAuth?: (tab?: 'login' | 'register') => void;

  onOpenRBAC?: () => void;

}



interface TopicOption {

  id: string;

  name: string;

  icon: string;

  count?: number;

}





interface PartOption {

  id: string;

  name: string;

  shortLabel: string;

  color: string;

}



const PART_OPTIONS: PartOption[] = [

  { id: 'all', name: 'Tất cả nguồn bài', shortLabel: 'Tất cả Part', color: 'bg-slate-100 text-slate-700 border-slate-300' },

  { id: 'core', name: 'Kho từ vựng TOEIC', shortLabel: 'Từ cốt lõi', color: 'bg-blue-50 text-blue-700 border-blue-200' },

  { id: 'part1', name: 'Part 1: Hình ảnh', shortLabel: 'Part 1', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },

  { id: 'part2', name: 'Part 2: Hỏi - Đáp', shortLabel: 'Part 2', color: 'bg-cyan-50 text-cyan-700 border-cyan-200' },

  { id: 'part3', name: 'Part 3: Hội thoại', shortLabel: 'Part 3', color: 'bg-blue-50 text-blue-700 border-blue-200' },

  { id: 'part4', name: 'Part 4: Bài nói ngắn', shortLabel: 'Part 4', color: 'bg-indigo-50 text-indigo-700 border-indigo-200' },

  { id: 'part5', name: 'Part 5: Hoàn thành câu', shortLabel: 'Part 5', color: 'bg-purple-50 text-purple-700 border-purple-200' },

  { id: 'part6', name: 'Part 6: Điền đoạn văn', shortLabel: 'Part 6', color: 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200' },

  { id: 'part7', name: 'Part 7: Đọc hiểu đoạn', shortLabel: 'Part 7', color: 'bg-rose-50 text-rose-700 border-rose-200' },

  { id: 'dictation', name: 'Dictation: Chép chính tả', shortLabel: 'Dictation', color: 'bg-amber-50 text-amber-700 border-amber-200' },

  { id: 'saved', name: 'Giỏ từ TOEIC đã lưu', shortLabel: 'Giỏ từ lưu', color: 'bg-teal-50 text-teal-700 border-teal-200' },

];



const POS_BADGES: Record<string, { label: string; badgeClass: string }> = {

  n: { label: 'Danh từ', badgeClass: 'bg-blue-50 text-blue-700 border-blue-200' },

  noun: { label: 'Danh từ', badgeClass: 'bg-blue-50 text-blue-700 border-blue-200' },

  v: { label: 'Động từ', badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200' },

  verb: { label: 'Động từ', badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200' },

  adj: { label: 'Tính từ', badgeClass: 'bg-purple-50 text-purple-700 border-purple-200' },

  adjective: { label: 'Tính từ', badgeClass: 'bg-purple-50 text-purple-700 border-purple-200' },

  adv: { label: 'Phó từ', badgeClass: 'bg-amber-50 text-amber-700 border-amber-200' },

  adverb: { label: 'Phó từ', badgeClass: 'bg-amber-50 text-amber-700 border-amber-200' },

  prep: { label: 'Giới từ', badgeClass: 'bg-pink-50 text-pink-700 border-pink-200' },

  conj: { label: 'Liên từ', badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200' },

  phrase: { label: 'Cụm từ', badgeClass: 'bg-cyan-50 text-cyan-700 border-cyan-200' },

  idiom: { label: 'Thành ngữ', badgeClass: 'bg-orange-50 text-orange-700 border-orange-200' }

};



const DEFAULT_TOPICS: TopicOption[] = [

  { id: 'all', name: 'Tất cả chủ đề', icon: '🌟' },

  { id: 'office', name: 'Văn phòng & Công sở', icon: '🏢' },

  { id: 'personnel', name: 'Nhân sự & Tuyển dụng', icon: '👔' },

  { id: 'finance', name: 'Tài chính & Ngân hàng', icon: '💰' },

  { id: 'marketing', name: 'Marketing & Bán hàng', icon: '📢' },

  { id: 'contract', name: 'Hợp đồng & Đàm phán', icon: '📝' },

  { id: 'travel', name: 'Du lịch & Khách sạn', icon: '✈️' },

  { id: 'dining', name: 'Nhà hàng & Sự kiện', icon: '🍽️' },

  { id: 'technology', name: 'Kỹ thuật & Công nghệ', icon: '💻' },

  { id: 'general', name: 'Giao tiếp đời sống', icon: '🌐' },

];



export const FlashcardsPage: React.FC<FlashcardsPageProps> = ({ onNavigate, onFocusModeChange }) => {
  const { setSafeTimeout } = useSafeTimers();
  const isTouchDevice = useIsTouchDevice();

  const { user: _user } = useAuth();



  const [deck, setDeck] = useState<Flashcard[]>([]);

  const [currentIndex, setCurrentIndex] = useState(0);

  const [isFlipped, setIsFlipped] = useState(false);

  const [filterType, setFilterType] = useState<'all' | 'learned' | 'due' | 'mastered'>(() => {

    if (typeof window !== 'undefined') {

      const p = new URLSearchParams(window.location.search);

      const f = p.get('filter');

      if (f === 'learned' || f === 'due' || f === 'mastered') return f;

    }

    return 'all';

  });

  const [selectedTopic, setSelectedTopic] = useState('all');

  const [selectedPart, setSelectedPart] = useState(() => {

    if (typeof window !== 'undefined') {

      const p = new URLSearchParams(window.location.search);

      const part = p.get('part');

      if (part) return part;

    }

    return 'all';

  });

  const [studyMode, setStudyMode] = useState<'srs' | 'quiz' | 'spelling'>('srs');

  const [quizOptions, setQuizOptions] = useState<string[]>([]);

  const [selectedQuizAnswer, setSelectedQuizAnswer] = useState<string | null>(null);

  const [isQuizAnswerSubmitted, setIsQuizAnswerSubmitted] = useState<boolean>(false);

  const [spellingInput, setSpellingInput] = useState<string>('');

  const [isSpellingSubmitted, setIsSpellingSubmitted] = useState<boolean>(false);

  const [isSpellingCorrect, setIsSpellingCorrect] = useState<boolean | null>(null);

  const [hasSyncedLocalVocabs, setHasSyncedLocalVocabs] = useState<boolean>(false);

  const [showAdvancedFilters, setShowAdvancedFilters] = useState<boolean>(false);
  const [showMobileFilters, setShowMobileFilters] = useState<boolean>(false);

  const [topics, setTopics] = useState<TopicOption[]>(DEFAULT_TOPICS);

  const [isLoading, setIsLoading] = useState(true);
  useReportPageLoading('flashcards', isLoading);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [nuanceData, setNuanceData] = useState<any>(null);
  const [nuanceLoading, setNuanceLoading] = useState(false);

  useEffect(() => {
    setNuanceData(null);
  }, [currentIndex, deck.length]);

  const handleExplainNuance = async (e: React.MouseEvent, card: any) => {
    e.stopPropagation();
    if (!card?.word || nuanceLoading) return;
    setNuanceLoading(true);
    try {
      const res = await api.explainVocabNuanceAI({
        word: card.word,
        meaning: card.meaning || '',
        context: card.example || '',
      });
      setNuanceData(res);
    } catch {
      showToast('Không thể phân tích từ dễ nhầm lúc này.');
    } finally {
      setNuanceLoading(false);
    }
  };

  const [stats, setStats] = useState({

    total: 0,

    learned: 0,

    due: 0,

    mastered: 0,

  });



  const showToast = (msg: string) => {

    setToastMessage(msg);

    setSafeTimeout(() => setToastMessage(null), 3000);

  };



  const audioRef = useRef<HTMLAudioElement | null>(null);
  const reviewPending = useRef(false);
  const keyActionsRef = useRef<any>({});

  useEffect(() => {

    onFocusModeChange?.(true);

    return () => {

      onFocusModeChange?.(false);
      if (audioRef.current) {
        audioRef.current.onended = null;
        audioRef.current.onerror = null;
        audioRef.current.pause();
        audioRef.current = null;
      }
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }

    };

  }, [onFocusModeChange]);



  // Auto sync local basket vocabs to DB on first render

  useEffect(() => {

    if (hasSyncedLocalVocabs) return;

    const syncLocal = async () => {

      try {

        const localVocabs = practiceProgressStore.getSavedVocabs();

        if (localVocabs && localVocabs.length > 0) {

          const itemsToSync = localVocabs.map((v) => ({

            word: v.word,

            meaning: v.meaning,

            context: v.context || '',

            part: v.part || 'saved',

            level: v.level || '',

          }));

          await api.syncFlashcards(itemsToSync);

        }

      } catch (err) {

        console.warn('Auto sync local vocabs:', err);

      } finally {

        setHasSyncedLocalVocabs(true);

      }

    };

    syncLocal();

  }, [hasSyncedLocalVocabs]);



  const loadDeck = useCallback(async (overrideFilter?: string, overrideTopic?: string, overridePart?: string) => {

    setIsLoading(true);

    const fType = overrideFilter !== undefined ? overrideFilter : filterType;

    const tTopic = overrideTopic !== undefined ? overrideTopic : selectedTopic;

    const pPart = overridePart !== undefined ? overridePart : selectedPart;

    try {

      const savedDeck = pPart === 'saved';
      const data = await api.getFlashcards(savedDeck && fType === 'all' ? 'saved' : fType, tTopic, savedDeck ? 'all' : pPart);

      let loadedDeck: Flashcard[] = data.deck || [];



      // If user selected "saved", ensure local basket items are also reflected

      if (savedDeck && fType === 'all') {

        const localItems = practiceProgressStore.getSavedVocabs();

        const existingWords = new Set(loadedDeck.map((c) => c.word.toLowerCase()));

        localItems.forEach((lv, idx) => {

          if (!existingWords.has(lv.word.toLowerCase())) {

            loadedDeck.push({

              id: 990000 + idx,

              word: lv.word,

              ipa: '/toeic-basket/',

              meaning: lv.meaning,

              part_of_speech: 'noun',

              example: lv.context || '',

              example_vi: '',

              srs_stage: 1,

              interval_days: 1,

              repetitions: 0,

              is_favorite: true,

              part: 'saved',

              source_context: lv.part ? `Part ${lv.part}` : 'Giỏ từ đã lưu',

              topic: 'general',

              topic_name: 'Giỏ từ lưu trữ',

              topic_icon: '📦',

              is_learned: false,

              is_due: false,

              is_mastered: false,

            });

            existingWords.add(lv.word.toLowerCase());

          }

        });

      }



      setDeck(loadedDeck);



      if (data.topics && Array.isArray(data.topics) && data.topics.length > 0) {

        setTopics(data.topics);

      }



      setStats({

        total: data.total_cards || loadedDeck.length,

        learned: data.learned_cards ?? data.total_learned ?? loadedDeck.filter((c) => c.is_learned).length,

        due: data.cards_due_today ?? loadedDeck.filter((c) => c.is_due).length,

        mastered: data.mastered_cards || loadedDeck.filter((c) => c.is_mastered).length,

      });



      setCurrentIndex(0);

      setIsFlipped(false);

      setSelectedQuizAnswer(null);

      setIsQuizAnswerSubmitted(false);

      setSpellingInput('');

      setIsSpellingSubmitted(false);

      setIsSpellingCorrect(null);

    } catch (err) {

      console.error('Error loading flashcards deck:', err);

    } finally {

      setIsLoading(false);

    }

  }, [filterType, selectedTopic, selectedPart]);



  useEffect(() => {

    loadDeck(filterType, selectedTopic, selectedPart);

  }, [loadDeck, filterType, selectedTopic, selectedPart]);



  const currentCard = deck[currentIndex];

  // Prepare Quiz options when card changes

  useEffect(() => {

    if (!currentCard || deck.length === 0) return;

    const correctMeaning = currentCard.meaning;

    const distractors = deck

      .filter((c) => c.word.toLowerCase() !== currentCard.word.toLowerCase() && c.meaning)

      .map((c) => c.meaning);



    // Shuffle distractors

    const shuffledDistractors = [...distractors].sort(() => Math.random() - 0.5).slice(0, 3);

    const allOpts = [correctMeaning, ...shuffledDistractors];

    // Fill up to 4 if deck is small

    const genericDistractors = [

      'thông báo chính thức, biên bản',

      'người tham gia buổi hội thảo',

      'đáp ứng đầy đủ yêu cầu',

      'hoàn trả các chi phí công tác',

      'tiến hành điều chỉnh hợp đồng'

    ];

    while (allOpts.length < 4) {

      const fallback = genericDistractors.pop();

      if (fallback && !allOpts.includes(fallback)) {

        allOpts.push(fallback);

      } else {

        allOpts.push(`Lựa chọn bổ sung ${allOpts.length + 1}`);

      }

    }

    setQuizOptions(allOpts.sort(() => Math.random() - 0.5));

    setSelectedQuizAnswer(null);

    setIsQuizAnswerSubmitted(false);

    setSpellingInput('');

    setIsSpellingSubmitted(false);

    setIsSpellingCorrect(null);

  }, [currentIndex, currentCard, deck]);



  const handleSelectQuizOption = (option: string) => {

    if (isQuizAnswerSubmitted || !currentCard) return;

    setSelectedQuizAnswer(option);

    setIsQuizAnswerSubmitted(true);

    const isCorrect = option.trim().toLowerCase() === currentCard.meaning.trim().toLowerCase();

    if (isCorrect) {

      showToast(`✓ Chính xác! "${currentCard.word}" = ${currentCard.meaning}`);

      handleRating('good');

    } else {

      showToast(`✗ Chưa đúng! Đáp án đúng là: ${currentCard.meaning}`);

      handleRating('again');

    }

  };



  const handleCheckSpelling = () => {

    if (!currentCard || isSpellingSubmitted) return;

    const cleanInput = spellingInput.trim().toLowerCase();

    const cleanWord = currentCard.word.trim().toLowerCase();

    const isCorrect = cleanInput === cleanWord;

    setIsSpellingSubmitted(true);

    setIsSpellingCorrect(isCorrect);

    if (isCorrect) {

      showToast(`✓ Xuất sắc! Bạn đã gõ đúng từ "${currentCard.word}"`);

      handleRating('easy');

    } else {

      showToast(`✗ Sai rồi! Từ đúng là: "${currentCard.word}"`);

      handleRating('again');

    }

  };



  const getPartBadge = (partCode?: string, sourceContext?: string) => {

    const raw = `${partCode || ''} ${sourceContext || ''}`.toLowerCase();

    for (let i = 1; i <= 7; i++) {

      if (raw.includes(`part ${i}`) || raw.includes(`part${i}`)) {

        const item = PART_OPTIONS.find((p) => p.id === `part${i}`);

        return item || { id: `part${i}`, name: `Part ${i}`, shortLabel: `Part ${i}`, color: 'bg-blue-50 text-blue-700 border-blue-200' };

      }

    }

    if (raw.includes('dictation') || raw.includes('chép chính tả')) {

      return PART_OPTIONS.find((p) => p.id === 'dictation')!;

    }

    if (raw.includes('giỏ từ') || raw.includes('đã lưu') || partCode === 'saved' || sourceContext === 'Giỏ từ vựng Luyện tập') {

      return PART_OPTIONS.find((p) => p.id === 'saved')!;

    }

    return PART_OPTIONS.find((p) => p.id === 'core') || {

      id: 'core',

      name: 'Kho từ vựng TOEIC',

      shortLabel: 'Từ cốt lõi',

      color: 'bg-blue-50 text-blue-700 border-blue-200',

    };

  };



  const getPosBadge = (pos?: string) => {

    const clean = (pos || '').toLowerCase().trim();

    return POS_BADGES[clean] || { label: clean || 'Từ vựng', badgeClass: 'bg-slate-100 text-slate-700 border-slate-200' };

  };





  const stopCurrentAudio = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
  }, []);

  const speakFallback = useCallback((text?: string) => {
    if (!text || typeof window === 'undefined' || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const utt = new SpeechSynthesisUtterance(text);
    utt.lang = 'en-US';
    notifyStudyAudioPlay('flashcards-tts');
      window.speechSynthesis.speak(utt);
  }, []);

  const playAudio = useCallback((url?: string, text?: string) => {
    stopCurrentAudio();
    if (url) {
      const audio = new Audio(url);
      audioRef.current = audio;
      let fellBack = false;
      const fallbackOnce = () => {
        if (fellBack || audioRef.current !== audio) return;
        fellBack = true;
        audioRef.current = null;
        speakFallback(text);
      };
      audio.onended = () => {
        if (audioRef.current === audio) audioRef.current = null;
      };
      audio.onerror = fallbackOnce;
      audio.play().catch(fallbackOnce);
    } else {
      speakFallback(text);
    }
  }, [stopCurrentAudio, speakFallback]);



  const handleRating = async (rating: 'again' | 'hard' | 'good' | 'easy') => {

    if (!currentCard) return;



    if (reviewPending.current) return;
    reviewPending.current = true;
    try {
      const res = await api.reviewFlashcard({

        word_id: String(currentCard.word_id || currentCard.id),

        word: currentCard.word,

        rating,

        meaning: currentCard.meaning,

        ipa: currentCard.ipa,

        part_of_speech: currentCard.part_of_speech,

        example: currentCard.example,

        audio_url: currentCard.audio_url,

        topic: currentCard.topic,

        topic_name: currentCard.topic_name,

      });



      const dayText = res.next_review_days === 1 ? '1 ngày' : `${res.next_review_days} ngày`;

      showToast(

        rating === 'again'

          ? `✓ Sẽ ôn lại "${currentCard.word}" sớm nhất`

          : `✓ Đã ghi nhận "${currentCard.word}" — Ôn lại sau ${dayText}`

      );



      const nextStage = res.srs_stage ?? currentCard.srs_stage;
      const nextInterval = res.next_review_days ?? currentCard.interval_days;
      const isMastered = nextStage >= 4 || nextInterval >= 7;
      setDeck((cards) => cards.map((card) => card.id === currentCard.id ? {
        ...card,
        srs_stage: nextStage,
        interval_days: nextInterval,
        repetitions: res.repetitions ?? card.repetitions + 1,
        next_review_at: res.next_review_at,
        is_learning: !isMastered,
        is_mastered: isMastered,
        is_learned: true,
        is_new: false,
        is_due: false,
      } : card));

      setStats((prev) => ({

        ...prev,

        learned: prev.learned + Number(!currentCard.is_learned),
        due: Math.max(0, prev.due - (currentCard.is_due ? 1 : 0)),
        mastered: Math.max(0, prev.mastered + Number(isMastered) - Number(Boolean(currentCard.is_mastered))),

      }));



      if (rating === 'again') {
        soundEffects.playWrongThud();
      } else {
        soundEffects.playCorrectChime();
      }

      setIsFlipped(false);

      if (currentIndex < deck.length - 1) {

        setCurrentIndex((prev) => prev + 1);

      } else {

        // Finished deck
        soundEffects.playMilestoneArpeggio();
        loadDeck();

      }

    } catch (err) {

      console.error('Error rating flashcard:', err);
    } finally {
      reviewPending.current = false;
    }

  };



  const handleToggleFavorite = async (e: React.MouseEvent) => {

    e.stopPropagation();

    if (!currentCard) return;



    const newFav = !currentCard.is_favorite;

    try {

      if (newFav) {

        await api.addToFlashcards({

          word: currentCard.word,

          meaning: currentCard.meaning,

          ipa: currentCard.ipa,

          part_of_speech: currentCard.part_of_speech,

          example: currentCard.example,

          audio_url: currentCard.audio_url,

          source_context: currentCard.topic_name || 'Flashcard SRS',

        });

        showToast(`Đã lưu "${currentCard.word}" vào danh sách yêu thích!`);

      } else {

        await api.removeFromFlashcards({

          word: currentCard.word,

          card_id: currentCard.id,

        });

        showToast(`Đã bỏ lưu "${currentCard.word}"`);

      }



      setDeck((prev) =>

        prev.map((c, i) => (i === currentIndex ? { ...c, is_favorite: newFav } : c))

      );

    } catch (err) {

      console.error('Error toggling favorite:', err);

    }

  };



  const handleShuffle = () => {

    if (deck.length <= 1) return;

    const shuffled = [...deck].sort(() => Math.random() - 0.5);

    setDeck(shuffled);

    setCurrentIndex(0);

    setIsFlipped(false);

    showToast('Đã xáo trộn thứ tự các thẻ từ vựng!');

  };



  // Keyboard navigation shortcuts

  keyActionsRef.current = {
    handleRating,
    playAudio,
    currentCard,
    currentIndex,
    deckLength: deck.length,
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) return;
      const actions = keyActionsRef.current;

      if (e.code === 'Space') {
        e.preventDefault();
        setIsFlipped((prev) => !prev);
      } else if (e.key === '1') {
        e.preventDefault();
        actions.handleRating?.('again');
      } else if (e.key === '2') {
        e.preventDefault();
        actions.handleRating?.('hard');
      } else if (e.key === '3') {
        e.preventDefault();
        actions.handleRating?.('easy');
      } else if (e.key.toLowerCase() === 'r' || e.key.toLowerCase() === 'a') {
        e.preventDefault();
        if (actions.currentCard) actions.playAudio?.(actions.currentCard.audio_url, actions.currentCard.word);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (actions.currentIndex < actions.deckLength - 1) {
          setCurrentIndex((prev) => prev + 1);
          setIsFlipped(false);
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (actions.currentIndex > 0) {
          setCurrentIndex((prev) => prev - 1);
          setIsFlipped(false);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);



  



  return (

    <div className="min-h-screen bg-[#F8FAFC] py-8 px-4 sm:px-6 lg:px-8">

      {/* Toast popup */}

      {toastMessage && (

        <div className="fixed top-6 right-6 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-xl shadow-lg text-xs font-semibold flex items-center gap-2 animate-in fade-in slide-in-from-top-2 duration-200">

          <Sparkles className="w-4 h-4 text-amber-400" />

          {toastMessage}

        </div>

      )}



      <div className="max-w-5xl mx-auto space-y-6 pt-6 sm:pt-0">

        {/* Tier 1: Header, Study Mode & Review Filter Tabs */}

        <div className="bg-white p-4 sm:p-5 rounded-xl border border-slate-200 shadow-xs space-y-4">

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">

            <div>

              <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 flex items-center gap-2">

                <Layers className="w-5 h-5 sm:w-6 sm:h-6 text-amber-500" />

                Flashcards Lặp lại ngắt quãng (SRS)

              </h1>

              <p className="text-xs text-slate-500 mt-0.5">

                Luyện từ vựng TOEIC với thuật toán Spaced Repetition khoa học

              </p>

            </div>



            {/* Study Mode Selector & Exit Button */}

            <div className="flex items-center gap-2 flex-wrap">

              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">

                <button

                  type="button"

                  onClick={() => setStudyMode('srs')}

                  className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${

                    studyMode === 'srs'

                      ? 'bg-white text-amber-700 shadow-xs'

                      : 'text-slate-600 hover:text-slate-900'

                  }`}

                >

                  <RotateCw className="w-3.5 h-3.5" />

                  <span>Lật thẻ SRS</span>

                </button>

                <button

                  type="button"

                  onClick={() => setStudyMode('quiz')}

                  className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${

                    studyMode === 'quiz'

                      ? 'bg-white text-blue-700 shadow-xs'

                      : 'text-slate-600 hover:text-slate-900'

                  }`}

                >

                  <HelpCircle className="w-3.5 h-3.5" />

                  <span>Trắc nghiệm</span>

                </button>

                <button

                  type="button"

                  onClick={() => setStudyMode('spelling')}

                  className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${

                    studyMode === 'spelling'

                      ? 'bg-white text-purple-700 shadow-xs'

                      : 'text-slate-600 hover:text-slate-900'

                  }`}

                >

                  <Edit3 className="w-3.5 h-3.5" />

                  <span>Gõ từ</span>

                </button>

              </div>



              <button

                type="button"

                onClick={() => onNavigate('/practice')}

                className="px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs"

                title="Thoát khỏi Flashcards"

              >

                <LogOut className="w-3.5 h-3.5" />

                <span>Thoát</span>

              </button>

            </div>

          </div>



          {/* Review Filter Tabs (Tất cả, Ôn lại, Cần ôn, Đã thuộc) */}

          <div className="flex items-center gap-1 bg-slate-100/90 p-1 rounded-xl overflow-x-auto">

            {[

              { id: 'all', label: 'Tất cả thẻ' },

              {

                id: 'learned',

                label: 'Ôn lại từ đã học',

                count: stats.learned,

                highlight: true,

              },

              { id: 'due', label: 'Cần ôn hôm nay', count: stats.due },

              { id: 'mastered', label: 'Đã thuộc' },

            ].map((f) => (

              <button

                key={f.id}

                type="button"

                onClick={() => setFilterType(f.id as any)}

                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${

                  filterType === f.id

                    ? 'bg-white text-amber-700 shadow-xs font-bold'

                    : 'text-slate-600 hover:text-slate-900'

                }`}

              >

                <span>{f.label}</span>

                {f.count !== undefined && f.count > 0 && (

                  <span

                    className={`px-1.5 py-0.2 rounded-md text-[10px] font-bold ${

                      filterType === f.id

                        ? 'bg-amber-100 text-amber-800'

                        : 'bg-slate-300/80 text-slate-700'

                    }`}

                  >

                    {f.count}

                  </span>

                )}

              </button>

            ))}

          </div>

        </div>



        {/* Tier 2: Streamlined Filter Bar & Compact Stats Strip */}

        <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            {/* Mobile Single Filter Button */}
            <button
              type="button"
              data-testid="flashcards-filter-toggle"
              aria-expanded={showMobileFilters}
              onClick={() => setShowMobileFilters((prev) => !prev)}
              className={`sm:hidden px-3 py-2 min-h-[38px] rounded-lg border text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                showMobileFilters || selectedPart !== 'all' || selectedTopic !== 'all'
                  ? 'bg-amber-50 border-amber-300 text-amber-900'
                  : 'bg-slate-50 border-slate-200 text-slate-700'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-amber-600" />
              <span>Bộ lọc</span>
              {showMobileFilters ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>

            {/* Quick dropdown filters */}
            <div className={`${showMobileFilters ? 'flex order-last w-full sm:w-auto sm:order-none' : 'hidden sm:flex'} items-center gap-2 flex-wrap flex-1 min-w-0 sm:min-w-[280px]`}>

              {/* Part Source Select */}

              <div className="relative flex items-center min-w-[140px] flex-1 sm:flex-initial">

                <ListFilter className="w-3.5 h-3.5 text-[#1E3A8A] absolute left-2.5 pointer-events-none" />

                <select

                  value={selectedPart}

                  onChange={(e) => setSelectedPart(e.target.value)}

                  className="w-full pl-8 pr-7 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-blue-500 cursor-pointer appearance-none transition-all"

                  aria-label="Lọc nguồn bài"

                >

                  {PART_OPTIONS.map((p) => (

                    <option key={p.id} value={p.id}>

                      {p.shortLabel}

                    </option>

                  ))}

                </select>

                <ChevronDown className="w-3 h-3 text-slate-400 absolute right-2 pointer-events-none" />

              </div>



              {/* Topic Select */}

              <div className="relative flex items-center min-w-[140px] flex-1 sm:flex-initial">

                <GraduationCap className="w-3.5 h-3.5 text-amber-500 absolute left-2.5 pointer-events-none" />

                <select

                  value={selectedTopic}

                  onChange={(e) => setSelectedTopic(e.target.value)}

                  className="w-full pl-8 pr-7 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-amber-500 cursor-pointer appearance-none transition-all"

                  aria-label="Lọc chủ đề từ vựng"

                >

                  {topics.map((t) => (

                    <option key={t.id} value={t.id}>

                      {t.icon} {t.name} {t.count ? `(${t.count})` : ''}

                    </option>

                  ))}

                </select>

                <ChevronDown className="w-3 h-3 text-slate-400 absolute right-2 pointer-events-none" />

              </div>



              {/* Toggle Advanced Visual Filter Pills */}

              <button

                type="button"

                onClick={() => setShowAdvancedFilters(!showAdvancedFilters)}

                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-all flex items-center gap-1.5 cursor-pointer ${

                  showAdvancedFilters || selectedPart !== 'all' || selectedTopic !== 'all'

                    ? 'bg-amber-50 border-amber-300 text-amber-900 font-bold'

                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'

                }`}

                title="Mở rộng danh sách nguồn bài và chủ đề"

              >

                <SlidersHorizontal className="w-3 h-3 text-amber-600" />

                <span className="hidden sm:inline">Bộ lọc nâng cao</span>

                <span className="sm:hidden">Chi tiết</span>

                {showAdvancedFilters ? (

                  <ChevronUp className="w-3 h-3 text-slate-500" />

                ) : (

                  <ChevronDown className="w-3 h-3 text-slate-500" />

                )}

              </button>

            </div>



            {/* Compact Stats Badges */}

            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 flex-wrap">

              <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700">

                Tổng: <strong className="text-slate-900">{stats.total}</strong>

              </span>

              <span className="px-2 py-0.5 rounded-lg bg-amber-50 text-amber-800 border border-amber-200/60 hidden sm:inline-block">
                Đã học: <strong>{stats.learned}</strong>
              </span>

              <span className="px-2 py-0.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200/60">

                Cần ôn: <strong>{stats.due}</strong>

              </span>

              <span className="px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200/60 hidden sm:inline-block">

                Đã thuộc: <strong>{stats.mastered}</strong>

              </span>

            </div>

          </div>



          {/* Expandable Advanced Visual Filter Pills */}

          {showAdvancedFilters && (

            <div className="pt-2 border-t border-slate-100 space-y-3 animate-in fade-in duration-200">

              {/* Part Source Scroller */}

              <div className="space-y-1">

                <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 px-0.5">

                  <span>Nguồn bài (Part 1 - Part 7):</span>

                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 pt-0.5 scrollbar-thin">

                  {PART_OPTIONS.map((p) => {

                    const isSelected = selectedPart === p.id;

                    return (

                      <button

                        key={p.id}

                        type="button"

                        onClick={() => setSelectedPart(p.id)}

                        className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all whitespace-nowrap flex items-center gap-1 cursor-pointer shrink-0 border ${

                          isSelected

                            ? 'bg-[#1E3A8A] border-[#1E3A8A] text-white shadow-xs'

                            : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700'

                        }`}

                      >

                        <span>{p.shortLabel}</span>

                      </button>

                    );

                  })}

                </div>

              </div>



              {/* Topic Scroller */}

              <div className="space-y-1">

                <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 px-0.5">

                  <span>Chủ đề ôn luyện TOEIC:</span>

                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 pt-0.5 scrollbar-thin">

                  {topics.map((t) => {

                    const isSelected = selectedTopic === t.id;

                    return (

                      <button

                        key={t.id}

                        type="button"

                        onClick={() => setSelectedTopic(t.id)}

                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all whitespace-nowrap flex items-center gap-1.5 cursor-pointer shrink-0 border ${

                          isSelected

                            ? 'bg-amber-50 border-amber-300 text-amber-900 shadow-xs'

                            : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-600'

                        }`}

                      >

                        <span className="text-xs">{t.icon}</span>

                        <span>{t.name}</span>

                        {t.count !== undefined && t.count > 0 && (

                          <span

                            className={`text-[9px] px-1 rounded-md font-bold ${

                              isSelected

                                ? 'bg-amber-200 text-amber-900'

                                : 'bg-slate-200 text-slate-600'

                            }`}

                          >

                            {t.count}

                          </span>

                        )}

                      </button>

                    );

                  })}

                </div>

              </div>

            </div>

          )}

        </div>



        {/* Main 3D Flip Card */}

        {isLoading ? (
          <div
            data-testid="flashcard-skeleton"
            aria-label="Đang tải bộ thẻ từ vựng"
            className="min-h-[320px] sm:min-h-[360px] bg-white dark:bg-[#131C31] rounded-xl p-6 sm:p-8 border border-[#E7E5E4] dark:border-slate-800 shadow-sm flex flex-col justify-between animate-pulse"
          >
            <div className="flex items-center justify-between">
              <div className="h-6 w-24 rounded-md bg-stone-200/80 dark:bg-slate-800" />
              <div className="h-8 w-8 rounded-lg bg-stone-200/80 dark:bg-slate-800" />
            </div>
            <div className="space-y-3 my-auto flex flex-col items-center py-6">
              <div className="h-9 w-48 sm:w-64 rounded-lg bg-stone-200/90 dark:bg-slate-700" />
              <div className="h-4 w-32 rounded-md bg-stone-200/70 dark:bg-slate-800" />
              <div className="h-5 w-44 rounded-md bg-stone-100 dark:bg-slate-800/80 mt-2" />
            </div>
            <div className="flex items-center justify-between pt-4 border-t border-stone-100 dark:border-slate-800">
              <div className="h-4 w-28 rounded-md bg-stone-200/70 dark:bg-slate-800" />
              <div className="h-9 w-36 rounded-lg bg-stone-200/80 dark:bg-slate-800" />
            </div>
          </div>
        ) : currentCard ? (

          <div className="space-y-6">

            {/* Card Progress counter & Controls */}

            <div className="flex items-center justify-between text-xs font-bold text-slate-500">

              <div className="flex items-center gap-2">

                <span>

                  THẺ {currentIndex + 1} / {deck.length}

                </span>

                <div className="w-24 bg-slate-200 h-2 rounded-full overflow-hidden hidden sm:block">

                  <div

                    className="bg-amber-500 h-full transition-all duration-300"

                    style={{ width: `${((currentIndex + 1) / deck.length) * 100}%` }}

                  ></div>

                </div>

              </div>



              <div className="flex items-center gap-2">

                <button

                  type="button"

                  onClick={handleShuffle}

                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800 bg-white px-2 py-1 rounded-lg border border-slate-200 cursor-pointer shadow-xs"

                  title="Xáo trộn ngẫu nhiên"

                >

                  <Shuffle className="w-3.5 h-3.5" />

                  Xáo thẻ

                </button>

                {isTouchDevice ? (
                  <span className="text-amber-600">Chạm vào thẻ để lật</span>
                ) : (
                  <span className="text-amber-600 hidden md:inline">
                    Nhấn [Space] hoặc click để lật
                  </span>
                )}

              </div>

            </div>



            {/* Interactive Card Section based on Study Mode */}

            {studyMode === 'quiz' ? (

              /* ================= QUIZ MODE (Trắc nghiệm 4 đáp án) ================= */

              <div className="bg-white border-2 border-blue-200 rounded-xl p-6 sm:p-8 shadow-sm space-y-6">

                <div className="flex items-center justify-between">

                  <div className="flex items-center gap-1.5 flex-wrap">

                    {(() => {

                      const pBadge = getPartBadge(currentCard.part, currentCard.source_context);

                      return (

                        <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-md border ${pBadge.color} flex items-center gap-1`}>

                          <span>📍</span>

                          <span>{pBadge.name}</span>

                        </span>

                      );

                    })()}

                    {(() => {

                      const pos = getPosBadge(currentCard.part_of_speech);

                      return (

                        <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-md border uppercase ${pos.badgeClass}`}>

                          {pos.label}

                        </span>

                      );

                    })()}

                  </div>

                  <button

                    type="button"

                    onClick={(e) => {

                      e.stopPropagation();

                      playAudio(currentCard.audio_url, currentCard.word);

                    }}

                    className="p-2.5 rounded-xl bg-blue-50 text-blue-700 hover:bg-blue-100 transition-colors cursor-pointer"

                    title="Phát âm từ vựng"

                  >

                    <Volume2 className="w-5 h-5" />

                  </button>

                </div>



                <div className="text-center py-4 space-y-2">

                  <span className="text-xs font-bold text-slate-400 uppercase tracking-widest block">

                    Chọn nghĩa tiếng Việt chính xác của từ:

                  </span>

                  <h2 className="text-3xl sm:text-4xl font-black text-slate-900 tracking-wide uppercase">

                    {currentCard.word}

                  </h2>

                  <div className="text-sm font-mono text-slate-500 font-medium">

                    {currentCard.ipa || '/pronunciation/'}

                  </div>

                </div>



                {/* 4 Choices */}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">

                  {quizOptions.map((opt, idx) => {

                    const isSelected = selectedQuizAnswer === opt;

                    const isCorrect = opt.trim().toLowerCase() === currentCard.meaning.trim().toLowerCase();

                    let btnStyle = 'bg-slate-50 hover:bg-blue-50/70 border-slate-200 text-slate-800';



                    if (isQuizAnswerSubmitted) {

                      if (isCorrect) {

                        btnStyle = 'bg-emerald-50 border-emerald-500 text-emerald-900 ring-2 ring-emerald-400 font-bold';

                      } else if (isSelected) {

                        btnStyle = 'bg-rose-50 border-rose-500 text-rose-900 ring-2 ring-rose-400 font-bold';

                      } else {

                        btnStyle = 'bg-slate-50 border-slate-200 text-slate-400 opacity-60';

                      }

                    }



                    return (

                      <button

                        key={idx}

                        type="button"

                        disabled={isQuizAnswerSubmitted}

                        onClick={() => handleSelectQuizOption(opt)}

                        className={`p-4 rounded-lg border-2 text-left text-sm transition-all flex items-start gap-3 cursor-pointer ${btnStyle}`}

                      >

                        <span className="w-6 h-6 rounded-lg bg-white border border-slate-300 font-black text-xs flex items-center justify-center shrink-0">

                          {String.fromCharCode(65 + idx)}

                        </span>

                        <span className="flex-1 font-medium">{opt}</span>

                      </button>

                    );

                  })}

                </div>



                {/* Example sentence hint */}

                {currentCard.example && (

                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 text-xs text-slate-600">

                    <span className="font-bold text-slate-500 block mb-0.5">💡 Câu ví dụ ngữ cảnh:</span>

                    <span className="italic">"{currentCard.example}"</span>

                  </div>

                )}

              </div>

            ) : studyMode === 'spelling' ? (

              /* ================= SPELLING MODE (Luyện gõ từ vựng) ================= */

              <div className="bg-white border-2 border-purple-200 rounded-xl p-6 sm:p-8 shadow-sm space-y-6">

                <div className="flex items-center justify-between">

                  <div className="flex items-center gap-1.5 flex-wrap">

                    {(() => {

                      const pBadge = getPartBadge(currentCard.part, currentCard.source_context);

                      return (

                        <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-md border ${pBadge.color} flex items-center gap-1`}>

                          <span>📍</span>

                          <span>{pBadge.name}</span>

                        </span>

                      );

                    })()}

                    {(() => {

                      const pos = getPosBadge(currentCard.part_of_speech);

                      return (

                        <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-md border uppercase ${pos.badgeClass}`}>

                          {pos.label}

                        </span>

                      );

                    })()}

                  </div>

                  <button

                    type="button"

                    onClick={(e) => {

                      e.stopPropagation();

                      playAudio(currentCard.audio_url, currentCard.word);

                    }}

                    className="p-2.5 rounded-lg bg-[#EEF2FF] text-[#1E3A8A] hover:bg-indigo-100 transition-colors cursor-pointer"

                    title="Nghe phát âm gợi ý"

                  >

                    <Volume2 className="w-5 h-5" />

                  </button>

                </div>



                <div className="text-center py-4 space-y-2">

                  <span className="text-xs font-bold text-slate-400 uppercase tracking-widest block">

                    Nghĩa của từ cần gõ:

                  </span>

                  <h2 className="text-2xl sm:text-3xl font-black text-[#1E3A8A]">

                    {currentCard.meaning}

                  </h2>

                  <div className="text-xs text-slate-400 font-mono">

                    Gợi ý: từ gồm {currentCard.word.length} chữ cái • Bắt đầu bằng chữ "{currentCard.word[0]?.toUpperCase()}"

                  </div>

                </div>



                {/* Input box */}

                <div className="max-w-md mx-auto space-y-3">

                  <div className="relative">

                    <input

                      type="text"

                      disabled={isSpellingSubmitted}

                      value={spellingInput}

                      onChange={(e) => setSpellingInput(e.target.value)}

                      onKeyDown={(e) => {

                        if (e.key === 'Enter') {

                          e.preventDefault();

                          handleCheckSpelling();

                        }

                      }}

                      placeholder={`Gõ từ tiếng Anh tại đây...`}

                      className="w-full text-center text-xl font-bold tracking-wider py-3.5 px-4 rounded-xl border-2 border-indigo-200 focus:border-[#1E3A8A] focus:outline-hidden transition-all bg-[#EEF2FF]/30"

                      autoFocus

                    />

                  </div>



                  {!isSpellingSubmitted ? (

                    <button

                      type="button"

                      disabled={!spellingInput.trim()}

                      onClick={handleCheckSpelling}

                      className="w-full py-3 bg-[#1E3A8A] hover:bg-[#172554] disabled:opacity-50 text-white font-bold text-sm rounded-lg transition-all cursor-pointer shadow-sm"

                    >

                      Kiểm tra chính tả (Enter)

                    </button>

                  ) : (

                    <div className="p-4 rounded-xl text-center space-y-1.5 border animate-in fade-in">

                      {isSpellingCorrect ? (

                        <div className="text-emerald-700 bg-emerald-50 p-3 rounded-xl border border-emerald-200 font-bold text-sm flex items-center justify-center gap-1.5">

                          <Check className="w-5 h-5" />

                          <span>Chính xác tuyệt đối! Từ đúng là: {currentCard.word}</span>

                        </div>

                      ) : (

                        <div className="text-rose-700 bg-rose-50 p-3 rounded-xl border border-rose-200 font-bold text-sm space-y-1">

                          <div className="flex items-center justify-center gap-1.5">

                            <X className="w-5 h-5" />

                            <span>Chưa chính xác!</span>

                          </div>

                          <div className="text-xs font-semibold text-rose-600">

                            Đáp án chuẩn: <strong className="text-base text-slate-900 tracking-wider uppercase underline">{currentCard.word}</strong>

                          </div>

                        </div>

                      )}

                    </div>

                  )}

                </div>

              </div>

            ) : (

              /* ================= 3D FLIP SRS CARD MODE ================= */

              <div

                onClick={() => setIsFlipped(!isFlipped)}

                style={{

                  transform: isFlipped ? 'rotateY(180deg)' : 'rotateY(0deg)',

                  transformStyle: 'preserve-3d',

                  transition: 'transform 360ms cubic-bezier(0.16, 1, 0.3, 1)',

                }}

                className="relative min-h-[380px] bg-white border-2 border-slate-200 hover:border-amber-400 rounded-xl p-6 sm:p-8 shadow-sm hover:shadow-md cursor-pointer flex flex-col justify-between items-center text-center select-none perspective-1000"

              >

                {/* Top Card Controls */}

                <div className="w-full flex items-center justify-between gap-2">

                  <div className="flex items-center gap-1.5 flex-wrap">

                    {/* Part Source Badge */}

                    {(() => {

                      const pBadge = getPartBadge(currentCard.part, currentCard.source_context);

                      return (

                        <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-md border ${pBadge.color} flex items-center gap-1`}>

                          <span>📍</span>

                          <span>{pBadge.name}</span>

                        </span>

                      );

                    })()}



                    {/* Part of Speech Badge */}

                    {(() => {

                      const pos = getPosBadge(currentCard.part_of_speech);

                      return (

                        <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-md border uppercase ${pos.badgeClass}`}>

                          {pos.label}

                        </span>

                      );

                    })()}



                    {currentCard.topic_name && (

                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 hidden sm:inline-flex items-center gap-1">

                        <span>{currentCard.topic_icon || '🏷️'}</span>

                        <span>{currentCard.topic_name}</span>

                      </span>

                    )}

                  </div>



                  <div className="flex items-center gap-1.5">

                    {/* Star / Bookmark */}

                    <button

                      type="button"

                      onClick={handleToggleFavorite}

                      className={`p-2 rounded-xl transition-colors cursor-pointer ${

                        currentCard.is_favorite

                          ? 'bg-amber-100 text-amber-600 hover:bg-amber-200'

                          : 'bg-slate-100 text-slate-400 hover:text-amber-500 hover:bg-slate-200'

                      }`}

                      title={currentCard.is_favorite ? 'Đã lưu trong sổ từ' : 'Lưu vào sổ từ vựng'}

                    >

                      <Star className={`w-4 h-4 ${currentCard.is_favorite ? 'fill-amber-500' : ''}`} />

                    </button>



                    {/* Audio */}

                    <button

                      type="button"

                      onClick={(e) => {

                        e.stopPropagation();

                        playAudio(currentCard.audio_url, currentCard.word);

                      }}

                      className="p-2 rounded-xl bg-amber-50 text-amber-700 hover:bg-amber-100 transition-colors cursor-pointer"

                      title="Phát âm từ vựng (Phím A hoặc R)"

                    >

                      <Volume2 className="w-4 h-4" />

                    </button>

                  </div>

                </div>



                {/* Front Side vs Back Side Content */}

                {!isFlipped ? (

                  <div className="space-y-4 py-8 my-auto">

                    <h2 className="text-3xl sm:text-5xl font-black text-slate-900 tracking-wider uppercase">

                      {currentCard.word}

                    </h2>

                    <div className="text-lg text-slate-500 font-mono font-medium">

                      {currentCard.ipa || '/pronunciation/'}

                    </div>



                    {/* Cloze test / example hint on front side */}

                    {currentCard.example && (

                      <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 max-w-md mx-auto text-xs text-slate-600 italic">

                        "{currentCard.example.replace(new RegExp(`\\b${currentCard.word}\\b`, 'gi'), '_____')}"

                      </div>

                    )}



                    <span className="text-xs text-amber-600 font-semibold inline-flex items-center gap-1.5 pt-1">

                      <RotateCw className="w-3.5 h-3.5" />

                      <span>
                        Chạm vào thẻ để lật xem nghĩa & ví dụ
                        {!isTouchDevice && <span className="hidden md:inline"> (hoặc nhấn Space)</span>}
                      </span>

                    </span>

                  </div>

                ) : (

                  <div className="space-y-3 py-2 my-auto animate-in fade-in zoom-in-95 duration-150 w-full max-w-lg text-left">

                    <div className="text-2xl font-black text-amber-600 text-center">

                      {currentCard.meaning}

                    </div>



                    {currentCard.example && (

                      <div className="p-3 bg-slate-50 rounded-lg border border-slate-100 text-xs text-slate-700 italic">

                        <div className="font-semibold text-slate-800">"{currentCard.example}"</div>

                        {currentCard.example_vi && (

                          <div className="text-[11px] text-slate-500 font-sans not-italic mt-1.5 border-t border-slate-200/50 pt-1.5">

                            {currentCard.example_vi}

                          </div>

                        )}

                      </div>

                    )}



                    {/* Word Family */}

                    {currentCard.word_family && currentCard.word_family.length > 0 && (

                      <div className="p-2.5 bg-blue-50/70 border border-blue-100 rounded-xl space-y-1">

                        <span className="text-[10px] font-bold uppercase tracking-wider text-blue-700 block">

                          Gia đình từ (Word Family):

                        </span>

                        <div className="flex flex-wrap gap-1.5 text-xs text-blue-900 font-medium">

                          {currentCard.word_family.map((wf, idx) => (

                            <span key={idx} className="bg-white px-2 py-0.5 rounded border border-blue-200">

                              {wf}

                            </span>

                          ))}

                        </div>

                      </div>

                    )}



                    {/* Collocations */}

                    {currentCard.collocations && currentCard.collocations.length > 0 && (

                      <div className="p-2.5 bg-emerald-50/70 border border-emerald-100 rounded-xl space-y-1">

                        <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 block">

                          Cụm từ đi kèm (Collocations):

                        </span>

                        <div className="flex flex-wrap gap-1.5 text-xs text-emerald-900 font-medium">

                          {currentCard.collocations.map((col, idx) => (

                            <span key={idx} className="bg-white px-2 py-0.5 rounded border border-emerald-200">

                              {typeof col === 'string' ? col : (col as any)?.phrase || (col as any)?.meaning || ''}

                            </span>

                          ))}

                        </div>

                      </div>

                    )}



                    {/* TOEIC Tip */}

                    {currentCard.toeic_tip && (

                      <div className="p-2.5 bg-amber-50/60 border border-amber-200/80 rounded-xl text-xs text-amber-900">

                        <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700 block mb-0.5">

                          💡 Mẹo thi TOEIC ETS:

                        </span>

                        {currentCard.toeic_tip}

                      </div>

                    )}



                    {/* AI Confusable Word Nuance */}
                    <div className="pt-2 space-y-2" onClick={(e) => e.stopPropagation()}>
                      <div className="flex justify-center">
                        <button
                          type="button"
                          onClick={(e) => handleExplainNuance(e, currentCard)}
                          disabled={nuanceLoading}
                          className="px-3 py-1.5 rounded-lg bg-[#0F766E]/10 hover:bg-[#0F766E]/20 text-[#0F766E] dark:text-teal-300 border border-[#0F766E]/30 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <Sparkles className={`w-3.5 h-3.5 ${nuanceLoading ? 'animate-spin' : ''}`} />
                          <span>{nuanceLoading ? 'Đang phân tích...' : 'Phân biệt từ dễ nhầm'}</span>
                        </button>
                      </div>
                      {nuanceData && nuanceData.word?.toLowerCase() === currentCard.word?.toLowerCase() && (
                        <div className={`p-3 rounded-xl border text-left space-y-1.5 text-xs ${
                          nuanceData.ai_used === false
                            ? 'bg-amber-50/70 dark:bg-amber-950/20 border-amber-200 dark:border-amber-800'
                            : 'bg-teal-50/70 dark:bg-teal-950/30 border-teal-200 dark:border-teal-800'
                        }`}>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                              nuanceData.ai_used !== false
                                ? 'bg-teal-100/70 border-teal-200 text-teal-800'
                                : 'bg-amber-100/80 border-amber-200 text-amber-800'
                            }`}>
                              {nuanceData.ai_used !== false
                                ? `${nuanceData.provider || 'AI'} • ${nuanceData.model || 'AI'}`
                                : 'Chế độ dự phòng (AI Pool chưa khả dụng)'}
                            </span>
                            {nuanceData.ai_used === false && nuanceData.fallback_reason && (
                              <span className="text-[11px] text-amber-700 dark:text-amber-300">{nuanceData.fallback_reason}</span>
                            )}
                          </div>
                          {Array.isArray(nuanceData.confused_with) && nuanceData.confused_with.length > 0 && (
                            <div className="space-y-1">
                              {nuanceData.confused_with.map((c: any, ci: number) => (
                                <div key={ci} className="text-slate-700 dark:text-slate-200">
                                  <strong className="text-[#1E3A8A] dark:text-blue-300">{c.word}:</strong> {c.difference_vi}
                                </div>
                              ))}
                            </div>
                          )}
                          {nuanceData.part5_trap_vi && (
                            <div className="text-[11px] text-amber-800 dark:text-amber-300 font-semibold">
                              Bẫy Part 5: {nuanceData.part5_trap_vi}
                            </div>
                          )}
                          {nuanceData.toeic_example_en && (
                            <div className="text-[11px] text-slate-600 dark:text-slate-300 italic pt-1 border-t border-teal-200/50">
                              "{nuanceData.toeic_example_en}"
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="text-[11px] text-slate-400 font-medium text-center pt-1">

                      Khoảng cách ôn tập: <strong>{currentCard.interval_days} ngày</strong> • Đã ôn:{' '}

                      <strong>{currentCard.repetitions || 0} lần</strong>

                    </div>

                  </div>

                )}



                {/* Bottom Card Footer */}

                <div className="w-full flex items-center justify-between text-xs text-slate-400 border-t border-slate-100 pt-3">

                  <span>

                    SRS Stage: {currentCard.srs_stage || 1}/5

                    {currentCard.repetitions ? ` (${currentCard.repetitions} lượt)` : ' (Mới)'}

                  </span>

                  <span className="flex items-center gap-1 font-semibold text-slate-600">

                    <RotateCw className="w-3.5 h-3.5" />

                    Lật thẻ {!isTouchDevice && <span className="hidden md:inline">[Space]</span>}

                  </span>

                </div>

              </div>

            )}



            {/* Spaced Repetition Rating Buttons */}

            <div className="space-y-2">

              <span className="text-xs font-bold text-slate-400 uppercase tracking-wider block text-center">

                Đánh giá mức độ ghi nhớ (SRS)

              </span>

              <div className="grid grid-cols-3 gap-3">

                <button

                  type="button"

                  onClick={() => handleRating('again')}

                  className="py-3 px-3 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold transition-all hover:scale-[1.02] active:scale-[0.96] duration-150 cursor-pointer flex flex-col items-center shadow-xs focus:ring-2 focus:ring-offset-2"

                >

                  <span className="text-sm font-black">Quên <span className="hidden sm:inline">[1]</span></span>

                  <span className="text-[11px] font-medium text-rose-600/90 mt-0.5">

                    Học lại ngay (1 ngày)

                  </span>

                </button>

                <button

                  type="button"

                  onClick={() => handleRating('hard')}

                  className="py-3 px-3 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 text-xs font-bold transition-all hover:scale-[1.02] active:scale-[0.96] duration-150 cursor-pointer flex flex-col items-center shadow-xs focus:ring-2 focus:ring-offset-2"

                >

                  <span className="text-sm font-black">Nhớ mang máng <span className="hidden sm:inline">[2]</span></span>

                  <span className="text-[11px] font-medium text-amber-600/90 mt-0.5">

                    Ôn lại sau 3 ngày

                  </span>

                </button>

                <button

                  type="button"

                  onClick={() => handleRating('easy')}

                  className="py-3 px-3 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-bold transition-all hover:scale-[1.02] active:scale-[0.96] duration-150 cursor-pointer flex flex-col items-center shadow-xs focus:ring-2 focus:ring-offset-2"

                >

                  <span className="text-sm font-black">Đã thuộc <span className="hidden sm:inline">[3]</span></span>

                  <span className="text-[11px] font-medium text-emerald-600/90 mt-0.5">

                    Ôn lại sau 7 ngày

                  </span>

                </button>

              </div>

            </div>



            {/* Bottom Card Navigation */}

            <div className="flex items-center justify-between text-xs text-slate-500 pt-1">

              <button

                type="button"

                disabled={currentIndex === 0}

                onClick={() => {

                  if (currentIndex > 0) {

                    setCurrentIndex((prev) => prev - 1);

                    setIsFlipped(false);

                  }

                }}

                className="inline-flex items-center gap-1 font-semibold px-3 py-1.5 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shadow-xs"

              >

                <ChevronLeft className="w-4 h-4" />

                Thẻ trước {!isTouchDevice && <span className="hidden sm:inline">[←]</span>}

              </button>



              {!isTouchDevice && (
                <span className="text-[11px] text-slate-400 hidden md:inline">

                  Phím tắt: [Space] Lật • [1, 2, 3] Đánh giá • [A/R] Nghe

                </span>
              )}



              <button

                type="button"

                disabled={currentIndex >= deck.length - 1}

                onClick={() => {

                  if (currentIndex < deck.length - 1) {

                    setCurrentIndex((prev) => prev + 1);

                    setIsFlipped(false);

                  }

                }}

                className="inline-flex items-center gap-1 font-semibold px-3 py-1.5 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shadow-xs"

              >

                Thẻ sau {!isTouchDevice && <span className="hidden sm:inline">[→]</span>}

                <ChevronRight className="w-4 h-4" />

              </button>

            </div>

          </div>

        ) : filterType === 'learned' ? (

          /* Empty State for Learned Words */

          <div className="bg-white rounded-xl p-12 text-center border border-slate-200 space-y-4 shadow-sm">

            <div className="w-14 h-14 bg-amber-50 rounded-lg flex items-center justify-center mx-auto text-amber-600">

              <BookOpen className="w-7 h-7" />

            </div>

            <div className="max-w-md mx-auto space-y-1.5">

              <h3 className="text-base font-bold text-slate-800">

                Chưa có từ vựng nào trong danh sách Đã học

              </h3>

              <p className="text-xs text-slate-500">

                Khi bạn ôn tập từ vựng hoặc đánh dấu Đã thuộc / Nhớ mang máng, từ vựng sẽ tự động được

                lưu vào đây để ôn luyện ngắt quãng (Spaced Repetition)!

              </p>

            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">

              <button

                type="button"

                onClick={() => setFilterType('all')}

                className="px-3.5 sm:px-5 py-2.5 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs rounded-lg shadow-xs transition-colors cursor-pointer"

              >

                Học từ mới ngay

              </button>

              <button

                type="button"

                onClick={() => onNavigate('/practice/vocabulary')}

                className="px-3.5 sm:px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-lg transition-colors cursor-pointer"

              >

                Khám phá Kho từ vựng 5,000+

              </button>

            </div>

          </div>

        ) : (

          /* Empty State for Other Filters (Due / Mastered / All) */

          <div className="bg-white rounded-xl p-12 text-center border border-slate-200 space-y-4 shadow-sm">

            <div className="w-14 h-14 bg-emerald-50 rounded-lg flex items-center justify-center mx-auto text-emerald-600">

              <CheckCircle2 className="w-7 h-7" />

            </div>

            <div className="max-w-md mx-auto space-y-1.5">

              <h3 className="text-base font-bold text-slate-800">

                {filterType === 'due'

                  ? 'Tuyệt vời! Bạn không còn thẻ nào cần ôn hôm nay.'

                  : 'Không có thẻ từ vựng nào trong mục này.'}

              </h3>

              <p className="text-xs text-slate-500">

                {filterType === 'due'

                  ? 'Hãy quay lại vào ngày mai hoặc ôn lại các từ đã học để duy trì phản xạ tốt nhất.'

                  : 'Hãy đổi chủ đề hoặc chọn chế độ Tất cả thẻ để bắt đầu học bộ từ mới.'}

              </p>

            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">

              <button

                type="button"

                onClick={() => setFilterType('learned')}

                className="px-3.5 sm:px-5 py-2.5 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs rounded-lg shadow-xs transition-colors cursor-pointer"

              >

                Ôn lại từ đã học ({stats.learned})

              </button>

              <button

                type="button"

                onClick={() => {

                  setSelectedTopic('all');

                  setFilterType('all');

                }}

                className="px-3.5 sm:px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-lg transition-colors cursor-pointer"

              >

                Xem tất cả chủ đề

              </button>

            </div>

          </div>

        )}

      </div>

    </div>

  );

};

