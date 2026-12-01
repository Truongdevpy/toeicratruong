import { VocabPathView, VOCAB_UNITS } from '../components/vocabulary/VocabPathView';
import { VocabPracticeModal } from '../components/vocabulary/VocabPracticeModal';
import { VocabUserProgress, VocabLessonNode, VocabNodeProgress } from '../types/vocabDuo';
import { useAuth } from '../context/AuthContext';
import { AuthRequiredGate } from '../components/AuthRequiredGate';
import { Pagination } from '../components/common/Pagination';
import { RoadmapProgressStats } from '../components/RoadmapProgressStats';
import { getSwrCache, setSwrCache } from '../utils/swrCache';
import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useSafeTimers } from '../hooks/useSafeTimers';
import {
  Target,
  ArrowLeft,
  Search,
  Volume2,
  Bookmark,
  BookmarkCheck,
  Check,

  Sparkles,
  Trash2,
  Calendar,
  Layers,
  Tag,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  VolumeX,
  X,
} from 'lucide-react';
import { api } from '../services/api';
import { VocabWord } from '../types';
import { practiceProgressStore } from '../services/practiceProgressStore';
import { CustomAudioPlayer } from '../components/common/CustomAudioPlayer';
import { soundEffects } from '../utils/soundEffects';
import { useOptionalSettings } from '../context/SettingsContext';
import { useReportPageLoading } from '../context/PageLoadingContext';
import { notifyStudyAudioPlay } from '../utils/studyAudioSignal';

interface VocabularyPageProps {
  onNavigate: (path: string) => void;
  onFocusModeChange?: (active: boolean) => void;
}

const SAVED_VOCAB_STORAGE_KEY = 'toeic_saved_vocab_list_v2';

export const VocabularyPage: React.FC<VocabularyPageProps> = ({ onNavigate, onFocusModeChange }) => {
  const { user } = useAuth();
  const owner = String(user?.id ?? 'guest');
  return <VocabularyPageInner key={owner} owner={owner} onNavigate={onNavigate} onFocusModeChange={onFocusModeChange} />;
};

const VocabularyPageInner: React.FC<VocabularyPageProps & { owner: string }> = ({ owner, onNavigate, onFocusModeChange }) => {
  const { setSafeTimeout } = useSafeTimers();
  const { user } = useAuth();
  const isVip = Boolean(user?.is_vip || user?.role === 'vip' || user?.role === 'admin');
  const progressKey = `toeic_vocab_user_progress_${owner}`;
  const savedVocabStorageKey = `${SAVED_VOCAB_STORAGE_KEY}_u${owner}`;

  const [viewMode, setViewMode] = useState<'path' | 'list'>(() => {
    if (typeof window !== 'undefined' && window.location.search.includes('tab=list')) return 'list';
    return 'path';
  });
  const [selectedTopic, setSelectedTopic] = useState('all');
  const [category, setCategory] = useState('all');
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const [isSrsBannerCollapsed, setIsSrsBannerCollapsed] = useState(false);
  const [selectedNode, setSelectedNode] = useState<VocabLessonNode | null>(null);

  // Deeplink synchronization
  const deeplinkInitializedRef = useRef(false);

  useEffect(() => {
    const handleDeeplink = () => {
      if (typeof window === 'undefined') return;
      const p = new URLSearchParams(window.location.search);
      const urlNode = p.get('node');
      const urlUnit = p.get('unit');
      const urlLesson = p.get('lesson');
      const urlTab = p.get('tab') || p.get('view');
      const urlTopic = p.get('topic');

      if (urlTab === 'list') {
        setViewMode('list');
        if (urlTopic) {
          setSelectedTopic(urlTopic);
          setCategory(urlTopic);
        }
      }

      if (urlNode || (urlUnit && urlLesson)) {
        let foundNode: VocabLessonNode | null = null;
        for (const unit of VOCAB_UNITS) {
          if (urlNode) {
            const n = unit.nodes.find((item) => item.id.toLowerCase() === urlNode.toLowerCase());
            if (n) {
              foundNode = n;
              break;
            }
          }
          if (!foundNode && urlUnit && urlLesson) {
            const isMatchUnit =
              unit.id.toLowerCase() === urlUnit.toLowerCase() ||
              String(unit.unitIndex) === urlUnit;
            if (isMatchUnit) {
              const lIdx = parseInt(urlLesson, 10) - 1;
              if (unit.nodes[lIdx]) {
                foundNode = unit.nodes[lIdx];
                break;
              }
            }
          }
        }

        if (foundNode) {
          setSelectedNode(foundNode);
        }
      } else if (deeplinkInitializedRef.current) {
        setSelectedNode(null);
      }
    };

    if (!deeplinkInitializedRef.current) {
      deeplinkInitializedRef.current = true;
      handleDeeplink();
    }

    window.addEventListener('popstate', handleDeeplink);
    return () => window.removeEventListener('popstate', handleDeeplink);
  }, []);

  // Sync selectedNode and viewMode into URL
  useEffect(() => {
    if (typeof window === 'undefined' || !deeplinkInitializedRef.current) return;
    try {
      const url = new URL(window.location.href);

      if (selectedNode) {
        const parentUnit = VOCAB_UNITS.find((u) => u.unitIndex === selectedNode.unitIndex);
        if (parentUnit) url.searchParams.set('unit', parentUnit.id);
        url.searchParams.set('node', selectedNode.id);
        url.searchParams.set('lesson', String(selectedNode.nodeIndex + 1));
        if (url.search !== window.location.search) {
          window.history.replaceState({ unit: parentUnit?.id, node: selectedNode.id }, '', url.pathname + url.search);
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
          if (url.searchParams.get('tab') !== 'list') {
            url.searchParams.set('tab', 'list');
            changed = true;
          }
          if (selectedTopic && selectedTopic !== 'all' && url.searchParams.get('topic') !== selectedTopic) {
            url.searchParams.set('topic', selectedTopic);
            changed = true;
          }
        } else {
          if (url.searchParams.has('tab')) {
            url.searchParams.delete('tab');
            changed = true;
          }
          if (url.searchParams.has('unit')) {
            url.searchParams.delete('unit');
            changed = true;
          }
          if (url.searchParams.has('topic')) {
            url.searchParams.delete('topic');
            changed = true;
          }
        }
        if (changed && window.location.pathname.includes('/vocabulary')) {
          window.history.replaceState({}, '', url.pathname + url.search);
        }
      }
    } catch {}
  }, [selectedNode, viewMode, selectedTopic]);
    const handleFastPass = (unitId: string, unitIndex: number) => {
    setVocabProgress((prev) => {
      const updatedNodes = { ...prev.nodes };
      const unit = VOCAB_UNITS.find((u) => u.id === unitId);
      if (unit) {
        unit.nodes.forEach((n) => {
          updatedNodes[n.id] = {
            status: 'completed',
            stars: 3,
            scorePercent: 100,
            completedAt: new Date().toISOString(),
            attemptsCount: 1,
          };
        });
      }
      const nextUnit = VOCAB_UNITS.find((u) => u.unitIndex === unitIndex + 1);
      if (nextUnit && nextUnit.nodes[0]) {
        updatedNodes[nextUnit.nodes[0].id] = {
          status: 'unlocked',
          stars: 0,
          scorePercent: 0,
          attemptsCount: 0,
        };
      }
      const newProg = { ...prev, nodes: updatedNodes, totalXp: prev.totalXp + 150 };
      try { localStorage.setItem(progressKey, JSON.stringify(newProg)); } catch {}
      return newProg;
    });
    showToast(`Chúc mừng! Bạn đã thi vượt cấp thành công Phần ${unitIndex}!`);
  };

  const handleFastPassNode = (node: any) => {
    setVocabProgress((prev) => {
      const updatedNodes: Record<string, VocabNodeProgress> = { ...prev.nodes, [node.id]: {
        status: 'completed' as const, stars: 3, scorePercent: 100,
        completedAt: new Date().toISOString(), attemptsCount: 1,
      }};
      const orderedNodes = VOCAB_UNITS.flatMap((unit) => unit.nodes);
      const nodeIndex = orderedNodes.findIndex((candidate) => candidate.id === node.id);
      const nextNode = nodeIndex >= 0 ? orderedNodes[nodeIndex + 1] : undefined;
      if (nextNode) updatedNodes[nextNode.id] = { status: 'unlocked', stars: 0, scorePercent: 0, attemptsCount: 0 };
      const updated = { ...prev, nodes: updatedNodes, totalXp: prev.totalXp + (node.xpReward || 0) };
      try { localStorage.setItem(progressKey, JSON.stringify(updated)); } catch {}
      return updated;
    });
    showToast(`Đã học vượt ô ${node.title}. Ô tiếp theo đã được mở khóa.`);
  };

  const handleCompleteNode = (earnedXp: number, stars: number) => {
    if (!selectedNode) return;
    setVocabProgress((prev) => {
      const updatedNodes = {
        ...prev.nodes,
        [selectedNode.id]: {
          status: 'completed' as const,
          stars: Math.max(stars, prev.nodes[selectedNode.id]?.stars || 0),
          scorePercent: 100,
          completedAt: new Date().toISOString(),
          attemptsCount: (prev.nodes[selectedNode.id]?.attemptsCount || 0) + 1,
        }
      };
      const nextNodeId = 'v_u' + selectedNode.unitIndex + '_n' + (selectedNode.nodeIndex + 1);
      if (!updatedNodes[nextNodeId]) {
        updatedNodes[nextNodeId] = {
          status: 'unlocked' as const,
          stars: 0,
          scorePercent: 0,
          attemptsCount: 0,
        };
      }
      const updated = {
        ...prev,
        nodes: updatedNodes,
        totalXp: (prev.totalXp || 0) + earnedXp,
        lastActiveNodeId: selectedNode.id,
      };
      try {
        localStorage.setItem(progressKey, JSON.stringify(updated));
      } catch {}
      return updated;
    });
    setSelectedNode(null);
    showToast('🎉 Xuất sắc! Bạn đã hoàn thành bài học và mở khóa trạm tiếp theo!');
  };
  const [vocabProgress, setVocabProgress] = useState<VocabUserProgress>(() => {
    try {
      const stored = localStorage.getItem(progressKey);
      if (stored) {
        const progress = JSON.parse(stored);
        if (progress?.userId === owner && progress.nodes && typeof progress.nodes === 'object') return progress;
      }
    } catch {
      // Invalid local progress starts a fresh roadmap for this account.
    }
    return { userId: owner, hearts: 10, nodes: {}, skippedTopics: [], totalXp: 0 };
  });
  const completedUnits = VOCAB_UNITS.filter((unit) =>
    unit.nodes.every((node) => vocabProgress.nodes[node.id]?.status === 'completed')
  ).length;
  const [activeTab, setActiveTab] = useState<'all' | 'saved' | 'review'>('all');
  const [level, setLevel] = useState('all');
  const [search, setSearch] = useState('');
  const [words, setWords] = useState<VocabWord[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [savedStatus, setSavedStatus] = useState<Record<string, boolean>>({});
  const [savedList, setSavedList] = useState<any[]>([]);
  const [savedSearch, setSavedSearch] = useState('');
  const settingsCtx = useOptionalSettings();
  const isSoundEnabled = settingsCtx?.settings?.soundEffectsEnabled ?? settingsCtx?.settings?.sfx ?? true;
  const [previewAudioUrl, setPreviewAudioUrl] = useState<string | null>(null);
  const isValidAudioSource = (url?: string | null): url is string => {
    if (!url) return false;
    const clean = url.trim();
    return Boolean(clean && clean !== 'null' && clean !== 'undefined' && (clean.startsWith('/') || clean.startsWith('http://') || clean.startsWith('https://') || clean.startsWith('blob:') || clean.startsWith('data:')));
  };
  const [isLoading, setIsLoading] = useState(true);
  useReportPageLoading('vocabulary', isLoading);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isPracticeMode, setIsPracticeMode] = useState(false);
  const [quizIndex, setQuizIndex] = useState(0);
  const [quizScore, setQuizScore] = useState(0);
  const [selectedQuizOption, setSelectedQuizOption] = useState<string | null>(null);
  const [isQuizAnswered, setIsQuizAnswered] = useState(false);

  const quizOptions = useMemo(() => {
    const currentW = words[quizIndex];
    if (!currentW) return [];
    const seen = new Set<string>([currentW.meaning]);
    const distractors: string[] = [];
    for (const w of words) {
      if (w.word !== currentW.word && w.meaning && !seen.has(w.meaning)) {
        seen.add(w.meaning);
        distractors.push(w.meaning);
        if (distractors.length >= 3) break;
      }
    }
    const opts = [currentW.meaning, ...distractors];
    for (let i = opts.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [opts[i], opts[j]] = [opts[j], opts[i]];
    }
    return opts;
  }, [words, quizIndex]);

  // Spaced Repetition (SRS) Review State (Group D)
  const [srsDueCards, setSrsDueCards] = useState<any[]>([]);
  const [srsIndex, setSrsIndex] = useState(0);
  const [isMeaningRevealed, setIsMeaningRevealed] = useState(false);
  const [srsStory, setSrsStory] = useState<any>(null);
  const [srsStoryLoading, setSrsStoryLoading] = useState(false);
  const [srsStoryError, setSrsStoryError] = useState<string | null>(null);
  const [showStoryTrans, setShowStoryTrans] = useState(false);
  const [storyQuizAns, setStoryQuizAns] = useState<Record<number, number>>({});

  const handleGenerateSrsStory = async () => {
    if (srsStoryLoading) return;
    setSrsStoryLoading(true);
    setSrsStoryError(null);
    setStoryQuizAns({});
    try {
      const wordsPayload = srsDueCards.slice(0, 8).map((c: any) => ({ word: c.word, meaning: c.meaning || '' }));
      const res = await api.generateVocabAIStory(wordsPayload);
      setSrsStory(res);
    } catch (err: any) {
      setSrsStoryError(err?.message || 'Không thể tạo bài đọc AI lúc này.');
    } finally {
      setSrsStoryLoading(false);
    }
  };
  const [srsLoading, setSrsLoading] = useState(false);
  const [srsError, setSrsError] = useState('');

  const VOCAB_TOPICS = [
    { id: 'all', label: 'Tất cả chủ đề' },
    { id: 'contract', label: 'Hợp đồng & Đàm phán' },
    { id: 'office', label: 'Văn phòng & Công sở' },
    { id: 'finance', label: 'Kinh doanh & Tài chính' },
    { id: 'personnel', label: 'Nhân sự & Tuyển dụng' },
    { id: 'travel', label: 'Du lịch & Khách sạn' },
    { id: 'dining', label: 'Nhà hàng & Sự kiện' },
    { id: 'marketing', label: 'Marketing & Tiếp thị' },
    { id: 'technology', label: 'Kỹ thuật & Thiết bị' },
    { id: 'shopping', label: 'Mua sắm & Tiêu dùng' },
    { id: 'entertainment', label: 'Giải trí & Nghệ thuật' },
    { id: 'health', label: 'Y tế & Sức khỏe' },
    { id: 'housing', label: 'Bất động sản & Nhà ở' },
  ];

  const loadSrsDueCards = async (forceError = false) => {
    const cached = getSwrCache<any[]>('vocab:srs_due');
    if (cached) {
      setSrsDueCards(cached);
      setSrsLoading(false);
    } else {
      setSrsLoading(true);
    }
    setSrsError('');
    try {
      const res = await api.getVocabularyReviewDue();
      if (res && res.cards) {
        setSrsDueCards(res.cards);
        setSwrCache('vocab:srs_due', res.cards);
      }
    } catch {
      if (forceError || !cached) {
        setSrsError('Không tải được danh sách từ cần ôn. Vui lòng thử lại.');
      }
    } finally {
      setSrsLoading(false);
    }
  };

  const startSrsReview = () => {
    setViewMode('list');
    setActiveTab('review');
    setSrsIndex(0);
    setIsMeaningRevealed(false);
    void loadSrsDueCards(true);
  };

  const handleSrsReview = async (grade: number) => {
    if (srsIndex >= srsDueCards.length) return;
    const currentCard = srsDueCards[srsIndex];
    try {
      await api.submitVocabularyReview({
        word_id: currentCard.word_id || currentCard.id,
        grade
      });
      showToast(grade >= 3 ? '✓ Đã ghi nhớ! Lên lịch ôn tiếp theo.' : '↺ Đã lưu vào lịch ôn sớm nhất.');
    } catch (err: any) {
      showToast(err?.message || 'Không thể lưu tiến độ ôn tập. Vui lòng thử lại.');
      return;
    }

    if (srsIndex < srsDueCards.length - 1) {
      setSrsIndex((prev) => prev + 1);
      setIsMeaningRevealed(false);
    } else {
      setSrsDueCards([]);
      showToast('🎉 Chúc mừng! Bạn đã hoàn thành tất cả từ vựng cần ôn hôm nay.');
    }
  };

  useEffect(() => {
    onFocusModeChange?.(isPracticeMode || Boolean(selectedNode));
    return () => {
      onFocusModeChange?.(false);
    };
  }, [isPracticeMode, selectedNode, onFocusModeChange]);

  const [pageSize, setPageSize] = useState<number | 'all'>(24);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setSafeTimeout(() => setToastMessage(null), 3000);
  };

  // Load saved vocabulary from localStorage & backend
  const loadSavedVocab = async () => {
    try {
      let localWords: any[] = [];
      try {
        const raw = localStorage.getItem(savedVocabStorageKey);
        if (raw) localWords = JSON.parse(raw);
      } catch {}

      // Fetch from backend (only user's saved/learned cards, NOT the whole bank)
      let backendWords: any[] = [];
      try {
        const res = await api.getFlashcards('saved');
        if (res && res.deck) {
          backendWords = res.deck;
        }
      } catch {}

      // Fetch from practice basket (listening / reading practice)
      let basketWords: any[] = [];
      try {
        const basket = practiceProgressStore.getSavedVocabs();
        if (basket && basket.length > 0) {
          basketWords = basket.map((item) => ({
            id: `basket_${item.word.toLowerCase()}`,
            word: item.word,
            meaning: item.meaning,
            ipa: '',
            part_of_speech: 'n',
            example: item.context || '',
            example_vi: '',
            audio_url: '',
            source_context: item.part ? `Part ${item.part}` : 'Giỏ từ vựng Luyện tập',
            created_at: item.savedAt || new Date().toISOString()
          }));
        }
      } catch {}

      // Merge and deduplicate by lowercased word
      const map = new Map<string, any>();
      for (const w of [...backendWords, ...localWords, ...basketWords]) {
        const key = (w.word || '').trim().toLowerCase();
        if (key && !map.has(key)) {
          map.set(key, {
            id: w.id || `local_${key}`,
            word: w.word,
            meaning: w.meaning || '',
            ipa: w.ipa || '',
            part_of_speech: w.part_of_speech || 'n',
            example: w.example || '',
            example_vi: w.example_vi || '',
            audio_url: w.audio_url || w.audio_us || w.audio_uk || '',
            source_context: w.source_context || w.category || 'Kho từ vựng TOEIC',
            created_at: w.created_at || new Date().toISOString()
          });
        }
      }

      const merged = Array.from(map.values());
      setSavedList(merged);

      const statusMap: Record<string, boolean> = {};
      merged.forEach((item) => {
        statusMap[item.word.toLowerCase()] = true;
      });
      setSavedStatus(statusMap);
    } catch (err) {
      console.error('Error loading saved vocab:', err);
    }
  };

  const loadVocab = useCallback(async () => {
    const cacheKey = `vocab:list:${level}:${category}:${search}:${page}:${pageSize}`;
    const cached = getSwrCache<{ words: any[]; total: number }>(cacheKey);
    if (cached) {
      setWords(cached.words || []);
      setTotal(cached.total || 0);
      setIsLoading(false);
    } else {
      setIsLoading(true);
    }
    try {
      const data = await api.getVocabulary({
        level,
        category,
        search,
        limit: pageSize === 'all' ? 1000 : pageSize,
        offset: pageSize === 'all' ? 0 : page * pageSize,
      });
      const wordsList = data.words || [];
      const totalCount = data.total || 0;
      setWords(wordsList);
      setTotal(totalCount);
      setSwrCache(cacheKey, { words: wordsList, total: totalCount });
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  }, [level, category, search, page, pageSize]);

  useEffect(() => {
    loadSavedVocab();
    loadSrsDueCards();
  }, []);

  useEffect(() => {
    if (activeTab === 'all') {
      loadVocab();
    }
  }, [activeTab, loadVocab]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(0);
    loadVocab();
  };

  const audioRef = useRef<HTMLAudioElement | null>(null);

  const stopVocabAudio = useCallback(() => {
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

  useEffect(() => {
    return () => {
      stopVocabAudio();
    };
  }, [stopVocabAudio]);

  const speakFallback = (text?: string) => {
    if (!text || typeof window === 'undefined' || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const utt = new SpeechSynthesisUtterance(text);
    utt.lang = 'en-US';
    notifyStudyAudioPlay('vocabulary-tts');
      window.speechSynthesis.speak(utt);
  };

  useEffect(() => {
    if (viewMode === 'path') {
      setPreviewAudioUrl(null);
    }
  }, [viewMode]);

  const playAudio = (url?: string, text?: string) => {
    stopVocabAudio();
    if (isValidAudioSource(url)) {
      const cleanUrl = url.trim();
      if (viewMode !== 'path') {
        setPreviewAudioUrl(cleanUrl);
      }
      const audio = new Audio(cleanUrl);
      audioRef.current = audio;
      let fellBack = false;
      const fallbackOnce = () => {
        if (fellBack || audioRef.current !== audio) return;
        fellBack = true;
        audioRef.current = null;
        setPreviewAudioUrl(null);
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
  };

  // Toggle Save / Unsave vocabulary
  const handleToggleSave = async (wordItem: any) => {
    const wordKey = (wordItem.word || '').trim().toLowerCase();
    const isCurrentlySaved = Boolean(savedStatus[wordKey]);

    if (isCurrentlySaved) {
      // Unsave
      try {
        await api.removeFromFlashcards({ word: wordItem.word });
      } catch (err: any) {
        showToast(err?.message || 'Không thể bỏ lưu từ khỏi sổ từ vựng.');
        return;
      }

      // Update state and localStorage
      setSavedStatus((prev) => {
        const next = { ...prev };
        delete next[wordKey];
        return next;
      });

      const updatedList = savedList.filter((item) => item.word.toLowerCase() !== wordKey);
      setSavedList(updatedList);
      try {
        localStorage.setItem(savedVocabStorageKey, JSON.stringify(updatedList));
      } catch {}
      try {
        practiceProgressStore.removeSavedVocab(wordItem.word);
      } catch {}

      showToast(`Đã bỏ lưu từ "${wordItem.word}" khỏi danh sách.`);
    } else {
      // Save (Prevent duplicate)
      const newItem = {
        id: `local_${Date.now()}`,
        word: wordItem.word,
        meaning: wordItem.meaning,
        ipa: wordItem.ipa || '',
        part_of_speech: wordItem.part_of_speech || 'n',
        example: wordItem.example || '',
        example_vi: wordItem.example_vi || '',
        audio_url: wordItem.audio_us || wordItem.audio_uk || wordItem.audio_url || '',
        source_context: wordItem.category || wordItem.source_context || 'Kho từ vựng TOEIC',
        created_at: new Date().toISOString()
      };

      try {
        await api.addToFlashcards({
          word: wordItem.word,
          meaning: wordItem.meaning,
          ipa: wordItem.ipa,
          part_of_speech: wordItem.part_of_speech,
          example: wordItem.example,
          audio_url: wordItem.audio_us || wordItem.audio_uk || wordItem.audio_url,
          source_context: newItem.source_context
        });
      } catch (err: any) {
        showToast(err?.message || 'Không thể lưu từ vào sổ từ vựng. Vui lòng thử lại.');
        return;
      }

      setSavedStatus((prev) => ({ ...prev, [wordKey]: true }));
      const updatedList = [newItem, ...savedList.filter((item) => item.word.toLowerCase() !== wordKey)];
      setSavedList(updatedList);
      try {
        localStorage.setItem(savedVocabStorageKey, JSON.stringify(updatedList));
      } catch {}
      try {
        practiceProgressStore.addSavedVocab({
          word: wordItem.word,
          meaning: wordItem.meaning,
          context: wordItem.example,
        });
      } catch {}

      showToast(`Đã lưu từ "${wordItem.word}" vào sổ từ vựng Flashcard!`);
    }
  };

  // Filtered saved list for search
  const filteredSavedList = useMemo(() => {
    if (!savedSearch.trim()) return savedList;
    const q = savedSearch.toLowerCase().trim();
    return savedList.filter((w) =>
      w.word.toLowerCase().includes(q) ||
      (w.meaning && w.meaning.toLowerCase().includes(q)) ||
      (w.example && w.example.toLowerCase().includes(q)) ||
      (w.source_context && w.source_context.toLowerCase().includes(q))
    );
  }, [savedList, savedSearch]);

  if (!user) {
    return (
      <AuthRequiredGate
        featureName="Kho Từ vựng theo lộ trình"
        featureDesc="5,000+ từ vựng cốt lõi phân theo band điểm, chủ đề thương mại và collocations thi thật."
        onNavigate={onNavigate}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF9F5] dark:bg-[#0B1120] py-8 pb-24 px-4 sm:px-6 lg:px-8">
      <div className="max-w-7xl mx-auto space-y-6">
        {isPracticeMode ? (
          <div className="max-w-3xl mx-auto space-y-6 py-4 animate-in fade-in duration-200">
            {/* Focus Top Bar */}
            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex items-center justify-between">
              <button
                type="button"
                onClick={() => setIsPracticeMode(false)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Quay lại kho từ vựng</span>
              </button>

              <div className="flex items-center gap-3">
                <span className="text-xs font-bold text-slate-500">
                  Câu {quizIndex + 1} / {Math.min(words.length || 10, 10)}
                </span>
                <span className="px-2.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-xs font-bold border border-emerald-200">
                  Đúng {quizScore} câu
                </span>
              </div>
            </div>

            {/* Quiz Question Card */}
            {words.length > 0 && words[quizIndex] && (() => {
              const currentW = words[quizIndex];
              const allOptions = quizOptions;

              return (
                <div className="bg-white rounded-xl p-8 border border-slate-200 shadow-sm space-y-6 text-center">
                  <div className="space-y-2">
                    <span className="px-3 py-1 rounded-md bg-blue-50 text-blue-700 border border-blue-200 text-xs font-bold uppercase">
                      {currentW.part_of_speech || 'noun'} • {currentW.category || 'TOEIC'}
                    </span>
                    <h2 className="text-3xl font-black text-slate-900 tracking-tight">
                      {currentW.word}
                    </h2>
                    {currentW.ipa && (
                      <div className="text-sm font-mono text-slate-500 font-medium">
                        /{currentW.ipa}/
                      </div>
                    )}
                  </div>

                  <p className="text-xs text-slate-500">Chọn nghĩa tiếng Việt chính xác nhất cho từ trên:</p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 text-left">
                    {allOptions.map((opt, idx) => {
                      const isCorrect = opt === currentW.meaning;
                      const isSelected = selectedQuizOption === opt;
                      let btnStyle = 'border-slate-200 hover:border-slate-300 bg-slate-50/60 text-slate-800';

                      if (isQuizAnswered) {
                        if (isCorrect) {
                          btnStyle = 'border-emerald-500 bg-emerald-50 text-emerald-950 font-bold';
                        } else if (isSelected && !isCorrect) {
                          btnStyle = 'border-red-500 bg-red-50 text-red-950 font-medium';
                        }
                      }

                      return (
                        <button
                          key={idx}
                          type="button"
                          disabled={isQuizAnswered}
                          onClick={() => {
                            setSelectedQuizOption(opt);
                            setIsQuizAnswered(true);
                            if (opt === currentW.meaning) {
                              soundEffects.playCorrectChime();
                              setQuizScore((prev) => prev + 1);
                            } else {
                              soundEffects.playWrongThud();
                            }
                          }}
                          className={`p-4 rounded-lg border-2 text-sm transition-all cursor-pointer ${btnStyle}`}
                        >
                          <span className="font-semibold">{String.fromCharCode(65 + idx)}.</span> {opt}
                        </button>
                      );
                    })}
                  </div>

                  {isQuizAnswered && (
                    <div className="pt-4 border-t border-slate-100 flex items-center justify-between animate-in fade-in duration-150">
                      <div className="text-left text-xs text-slate-600">
                        {currentW.example && (
                          <div><b>Ví dụ:</b> <i>"{currentW.example}"</i></div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          if (quizIndex < Math.min(words.length || 10, 10) - 1) {
                            setQuizIndex((prev) => prev + 1);
                            setSelectedQuizOption(null);
                            setIsQuizAnswered(false);
                          } else {
                            soundEffects.playMilestoneArpeggio();
                            alert(`Chúc mừng! Bạn đã hoàn thành bài luyện tập với ${quizScore} điểm!`);
                            setIsPracticeMode(false);
                          }
                        }}
                        className="px-3.5 sm:px-5 py-2.5 bg-[#1E3A8A] hover:bg-[#172554] text-white font-bold text-xs rounded-lg shadow-xs transition-colors cursor-pointer shrink-0"
                      >
                        {quizIndex < Math.min(words.length || 10, 10) - 1 ? 'Câu tiếp theo →' : 'Hoàn thành 🎉'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        ) : (<>
        {/* Toast Notification */}
        {toastMessage && (
          <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-2xl border border-slate-700 text-xs font-semibold flex items-center gap-2 animate-in fade-in slide-in-from-bottom-2 duration-200">
            <Check className="w-4 h-4 text-emerald-400" />
            <span>{toastMessage}</span>
          </div>
        )}

        {/* Top Header */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onNavigate('/practice')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer bg-white px-3 py-1.5 rounded-lg border border-slate-200 shadow-2xs hover:bg-slate-50 transition-colors shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-slate-400" />
            <span>Luyện tập</span>
          </button>
          <div className="flex items-center gap-2 flex-wrap">
            {settingsCtx?.toggleSfx && (
              <button
                type="button"
                data-testid="vocab-sound-toggle"
                onClick={() => settingsCtx.toggleSfx()}
                aria-pressed={isSoundEnabled}
                title={isSoundEnabled ? 'Tắt âm hiệu đúng/sai' : 'Bật âm hiệu đúng/sai'}
                className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  isSoundEnabled
                    ? 'bg-[#EEF2FF] text-[#1E3A8A] border-[#1E3A8A]/25'
                    : 'bg-white text-slate-500 border-[#E7E5E4]'
                }`}
              >
                {isSoundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                <span>Âm hiệu</span>
              </button>
            )}
          {viewMode === 'path' && (
            <RoadmapProgressStats
              xp={vocabProgress.totalXp || 0}
              hearts={vocabProgress.hearts}
              unlimitedHearts={isVip}
              completedUnits={completedUnits}
              totalUnits={VOCAB_UNITS.length}
            />
          )}
          </div>
        </div>

        {viewMode !== 'path' && isValidAudioSource(previewAudioUrl) && (
          <div className="flex items-center gap-2" data-testid="vocab-preview-audio-bar">
            <div className="flex-1 min-w-0">
              <CustomAudioPlayer src={previewAudioUrl} compact enableKeyboardShortcuts={false} onError={() => setPreviewAudioUrl(null)} />
            </div>
            <button
              type="button"
              onClick={() => setPreviewAudioUrl(null)}
              aria-label="Đóng trình phát từ vựng"
              className="p-2 rounded-xl border border-[#E7E5E4] bg-white text-slate-500 hover:text-slate-800 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Unified Single Navigation Bar */}
        <div className="relative">
          <div className="flex items-center justify-start gap-1 bg-slate-100 p-1 pl-1 rounded-lg border border-slate-200/80 shadow-2xs overflow-x-auto no-scrollbar pr-8 sm:pr-1">
            <button
              type="button"
              data-testid="vocab-path-view-btn"
              aria-label="Bản đồ Lộ trình"
              onClick={() => setViewMode('path')}
              className={`px-3 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                viewMode === 'path' ? 'bg-[#1E3A8A] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Target className={`w-3.5 h-3.5 shrink-0 ${viewMode === 'path' ? 'text-white' : 'text-[#1E3A8A]'}`} />
              <span className="sm:hidden">Lộ trình</span>
              <span className="hidden sm:inline">Bản đồ Lộ trình</span>
            </button>

            <button
              type="button"
              data-testid="vocab-list-view-btn"
              aria-label="Tra cứu chi tiết"
              onClick={() => {
                setViewMode('list');
                setActiveTab('all');
              }}
              className={`px-3 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                viewMode === 'list' && activeTab === 'all' ? 'bg-[#1E3A8A] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Search className={`w-3.5 h-3.5 shrink-0 ${viewMode === 'list' && activeTab === 'all' ? 'text-white' : 'text-slate-500'}`} />
              <span className="sm:hidden">Từ điển</span>
              <span className="hidden sm:inline">Tra cứu chi tiết</span>
            </button>

            <button
              type="button"
              aria-label="Luyện tập trắc nghiệm"
              onClick={() => {
                setIsPracticeMode(true);
                setQuizIndex(0);
                setQuizScore(0);
                setSelectedQuizOption(null);
                setIsQuizAnswered(false);
              }}
              className="px-3 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 bg-blue-50 text-[#1E3A8A] border border-blue-200 hover:bg-blue-100 shadow-2xs whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#1E3A8A] shrink-0" />
              <span className="sm:hidden">Trắc nghiệm</span>
              <span className="hidden sm:inline">Luyện tập trắc nghiệm</span>
            </button>

            <button
              type="button"
              aria-label="Ôn tập SRS"
              onClick={startSrsReview}
              className={`px-3 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                viewMode === 'list' && activeTab === 'review'
                  ? 'bg-[#1E3A8A] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Calendar className={`w-3.5 h-3.5 shrink-0 ${viewMode === 'list' && activeTab === 'review' ? 'text-white' : 'text-[#1E3A8A]'}`} />
              <span>Ôn tập SRS</span>
              {srsDueCards.length > 0 && (
                <span className={`px-1.5 py-0.2 rounded-md text-[10px] font-black ${
                  viewMode === 'list' && activeTab === 'review' ? 'bg-white/20 text-white' : 'bg-[#EEF2FF] text-[#1E3A8A]'
                }`}>
                  {srsDueCards.length}
                </span>
              )}
            </button>

            <button
              type="button"
              aria-label="Từ vựng đã lưu"
              onClick={() => {
                setViewMode('list');
                setActiveTab('saved');
              }}
              className={`px-3 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                viewMode === 'list' && activeTab === 'saved'
                  ? 'bg-[#1E3A8A] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Bookmark className={`w-3.5 h-3.5 shrink-0 ${viewMode === 'list' && activeTab === 'saved' ? 'text-white' : 'text-slate-500'}`} />
              <span className="sm:hidden">Đã lưu</span>
              <span className="hidden sm:inline">Từ vựng đã lưu</span>
              {savedList.length > 0 && (
                <span className={`px-1.5 py-0.2 rounded-md text-[10px] font-black ${
                  viewMode === 'list' && activeTab === 'saved' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'
                }`}>
                  {savedList.length}
                </span>
              )}
            </button>
          </div>
          <div className="pointer-events-none absolute inset-y-0 right-0 w-8 rounded-r-xl bg-gradient-to-l from-slate-100 to-transparent sm:hidden" aria-hidden="true" />
        </div>

        {viewMode === 'path' && (
          <div data-testid="vocab-path-container" className="animate-in fade-in duration-150">
            {isSrsBannerCollapsed ? (
              <div className="mx-auto mb-4 flex max-w-xl items-center justify-between gap-2 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3 py-1.5 text-xs shadow-2xs">
                <span className="flex items-center gap-1.5 font-semibold text-amber-900 truncate">
                  <Calendar className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                  <span className="truncate">Ôn tập ngắt quãng (SRS)</span>
                </span>
                <button
                  type="button"
                  onClick={() => setIsSrsBannerCollapsed(false)}
                  aria-label="Mở rộng banner SRS"
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-amber-800 hover:bg-amber-100 shrink-0 cursor-pointer"
                >
                  <span>Mở</span>
                  <ChevronDown className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <div className="mx-auto mb-4 flex max-w-xl items-center justify-between gap-2 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-2 shadow-2xs">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <Calendar className="h-4 w-4 text-amber-600 shrink-0" />
                  <span className="text-xs font-bold text-slate-900 truncate">Ôn tập ngắt quãng (SRS) hằng ngày</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={startSrsReview}
                    className="flex shrink-0 items-center justify-center gap-1 rounded-lg bg-[#1E3A8A] px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-[#172554] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Sparkles className="h-3.5 w-3.5" /> Bắt đầu ôn
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsSrsBannerCollapsed(true)}
                    aria-label="Thu gọn banner SRS"
                    className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-amber-100/80 transition-colors cursor-pointer shrink-0"
                  >
                    <ChevronUp className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
            <VocabPathView
              progress={vocabProgress}
              onSelectNode={(node) => setSelectedNode(node)}
              onFastPass={handleFastPass}
              onFastPassNode={handleFastPassNode}
            />
          </div>
        )}

        {viewMode === 'list' && (
          <>
        {/* --- VIEW 1: ALL VOCABULARY --- */}
        {activeTab === 'all' && (
          <div className="space-y-6 animate-in fade-in duration-150">
            {/* Search Bar & Filters */}
            <div className="bg-white p-3.5 sm:p-4 rounded-lg border border-slate-200/80 shadow-2xs space-y-3 sm:space-y-4">
              {/* Topic Pills Filter (Group D - Desktop always visible; Mobile inside Bộ lọc) */}
              <div className="relative">
<div className={`${showMobileFilters ? 'flex' : 'hidden'} sm:flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 pt-0.5 pr-8`}>
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider shrink-0 mr-1">
                  Chủ đề:
                </span>
                {VOCAB_TOPICS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setSelectedTopic(t.id);
                      setCategory(t.id);
                      setPage(0);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 whitespace-nowrap transition-colors cursor-pointer ${
                      selectedTopic === t.id
                        ? 'bg-[#1E3A8A] text-white shadow-2xs font-bold'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
                <div className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-white to-transparent sm:hidden" aria-hidden="true" />
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-3">
                <form onSubmit={handleSearchSubmit} className="relative flex-1 w-full">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Tìm từ vựng, nghĩa, ví dụ..."
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:outline-hidden focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all"
                  />
                </form>

                <div className="flex items-center gap-2 self-stretch sm:self-auto justify-between sm:justify-end shrink-0">
                  <button
                    type="button"
                    data-testid="vocab-filter-toggle"
                    aria-expanded={showMobileFilters}
                    onClick={() => setShowMobileFilters((prev) => !prev)}
                    className={`sm:hidden px-3 py-2 rounded-lg border text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                      showMobileFilters || selectedTopic !== 'all' || level !== 'all'
                        ? 'bg-blue-50 border-blue-300 text-blue-700'
                        : 'bg-slate-50 border-slate-200 text-slate-700'
                    }`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>Bộ lọc</span>
                    {showMobileFilters ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSearch('');
                        setLevel('all');
                        setCategory('all');
                        setSelectedTopic('all');
                        setPage(0);
                      }}
                      className="px-3 py-2 text-xs font-semibold text-slate-500 hover:text-slate-800 transition-colors"
                    >
                      Đặt lại
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPage(0);
                        loadVocab();
                      }}
                      className="px-4 py-2 bg-[#1E3A8A] hover:bg-[#172554] text-white text-xs font-bold rounded-lg shadow-xs transition-colors cursor-pointer"
                    >
                      Tìm kiếm
                    </button>
                  </div>
                </div>
              </div>

              {/* Filters */}
              <div className={`${showMobileFilters ? 'flex' : 'hidden'} sm:flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100`}>
                <span className="text-xs font-bold text-slate-400 uppercase tracking-wider mr-1">Cấp độ:</span>
                {['all', 'TOEIC 500', 'TOEIC 650', 'TOEIC 750+'].map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => {
                      setLevel(lvl);
                      setPage(0);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      level === lvl
                        ? 'bg-[#1E3A8A] text-white shadow-xs'
                        : 'bg-slate-50 border border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {lvl === 'all' ? 'Tất cả cấp độ' : lvl}
                  </button>
                ))}

                <div className="text-xs text-slate-500 font-medium ml-auto hidden sm:block">
                  Hiển thị <strong className="text-[#1E3A8A] font-bold">{total.toLocaleString()}</strong> từ vựng phù hợp
                </div>
              </div>
            </div>

            {/* Words Grid */}
            {isLoading ? (
              <div data-testid="vocab-grid-skeleton" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div key={idx} className="bg-white dark:bg-[#131C31] rounded-xl border border-[#E7E5E4] dark:border-slate-800 p-4 space-y-3 animate-pulse">
                    <div className="flex items-center justify-between">
                      <div className="h-5 w-28 rounded bg-stone-200 dark:bg-slate-800" />
                      <div className="h-5 w-14 rounded-md bg-stone-200 dark:bg-slate-800" />
                    </div>
                    <div className="h-4 w-3/4 rounded bg-stone-100 dark:bg-slate-800/70" />
                    <div className="h-3.5 w-1/2 rounded bg-stone-100 dark:bg-slate-800/70" />
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {words.map((w) => {
                  const isSaved = Boolean(savedStatus[w.word.toLowerCase()]);
                  return (
                    <div
                      key={w.id}
                      data-testid="vocab-card"
                      className="bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5 shadow-2xs hover:shadow-xs transition-all space-y-2.5 sm:space-y-3 flex flex-col justify-between group"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <h3 className="text-base font-extrabold text-slate-900 tracking-wide uppercase">
                                {w.word}
                              </h3>
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 uppercase">
                                {w.part_of_speech}
                              </span>
                            </div>
                            <span className="text-xs font-mono text-slate-400 mt-0.5 block">{w.ipa}</span>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => playAudio(w.audio_url || w.audio_us || w.audio_uk, w.word)}
                              className="p-1.5 rounded-lg bg-blue-50 text-[#1E3A8A] hover:bg-blue-100 transition-colors cursor-pointer"
                              title="Phát âm tiếng Anh"
                            >
                              <Volume2 className="w-4 h-4" />
                            </button>

                            <button
                              type="button"
                              onClick={() => handleToggleSave(w)}
                              className={`p-1.5 rounded-lg border transition-colors cursor-pointer flex items-center gap-1 text-xs font-bold ${
                                isSaved
                                  ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                                  : 'border-slate-200 text-slate-400 hover:text-[#1E3A8A] hover:border-blue-200 bg-white'
                              }`}
                              title={isSaved ? 'Nhấn để bỏ lưu (Unsave)' : 'Lưu từ vựng'}
                            >
                              {isSaved ? (
                                <BookmarkCheck className="w-4 h-4 text-emerald-600" />
                              ) : (
                                <Bookmark className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        </div>

                        <div className="mt-3 text-sm font-bold text-blue-700">{w.meaning}</div>

                        {w.example && (
                          <p className="hidden sm:block mt-2 text-xs text-slate-600 italic bg-slate-50 p-2.5 rounded-xl border border-slate-100 leading-relaxed">
                            "{w.example}"
                          </p>
                        )}

                        {w.collocations && w.collocations.length > 0 && (
                          <div className="hidden sm:flex mt-2.5 flex-wrap gap-1">
                            {w.collocations.slice(0, 2).map((c, i) => (
                              <span key={i} className="text-[10px] px-2 py-0.5 bg-slate-100 text-slate-600 rounded-md font-medium">
                                {typeof c === 'string' ? c : (c?.phrase || '')}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
                        <span>{w.category || 'TOEIC Core'}</span>
                        <span className="font-semibold text-slate-600">{w.level || 'TOEIC 650+'}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Pagination Controls */}
            {total > 0 && (
              <div className="pt-4">
                  <Pagination
                    currentPage={page + 1}
                    totalPages={pageSize === "all" ? 1 : Math.max(1, Math.ceil(total / pageSize))}
                    totalItems={total}
                    pageSize={pageSize}
                    onPageChange={(p) => setPage(p - 1)}
                    onPageSizeChange={(s) => { setPageSize(s); setPage(0); }}
                    pageSizeOptions={[12, 24, 48, 96, "all"]}
                    showPageSizeSelector={true}
                    itemLabel="từ vựng"
                  />
              </div>
            )}
          </div>
        )}

        {/* --- VIEW 2: SAVED VOCABULARY PAGE ("Từ vựng đã lưu") --- */}
        {activeTab === 'saved' && (
          <div className="space-y-6 animate-in fade-in duration-150">
            {/* Top Toolbar for Saved Words */}
            <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-2xs flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="relative w-full sm:w-80">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="text"
                  value={savedSearch}
                  onChange={(e) => setSavedSearch(e.target.value)}
                  placeholder="Tìm trong danh sách từ đã lưu..."
                  className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:outline-hidden focus:ring-2 focus:ring-amber-500 focus:bg-white"
                />
              </div>

              <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end">
                <span className="text-xs text-slate-500">
                  Tổng cộng: <strong className="text-slate-900 font-bold">{filteredSavedList.length}</strong> từ đã lưu
                </span>

                <button
                  type="button"
                  onClick={() => onNavigate('/practice/flashcards?part=saved')}
                  className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold rounded-lg shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <Layers className="w-4 h-4" /> Ôn thẻ SRS
                </button>
              </div>
            </div>

            {/* Saved Words Empty State */}
            {filteredSavedList.length === 0 ? (
              <div className="bg-white rounded-xl p-16 text-center border border-slate-200 space-y-3">
                <Bookmark className="w-12 h-12 text-slate-300 mx-auto" />
                <h3 className="text-base font-bold text-slate-800">Chưa có từ vựng nào trong danh sách đã lưu</h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Bạn có thể nhấn vào biểu tượng Bookmark trên các thẻ từ vựng hoặc khi bôi đen tra từ trên đề thi để lưu lại ôn tập.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab('all')}
                  className="mt-2 px-3.5 sm:px-5 py-2.5 bg-[#1E3A8A] hover:bg-[#172554] text-white font-bold text-xs rounded-lg shadow-xs cursor-pointer"
                >
                  Khám phá kho từ vựng TOEIC
                </button>
              </div>
            ) : (
              /* Saved Words Cards Grid */
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredSavedList.map((item) => (
                  <div
                    key={item.id || item.word}
                    className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs hover:shadow-xs transition-all space-y-3 flex flex-col justify-between"
                  >
                    <div>
                      {/* Header with Word, Part of Speech, Audio, and Unsave Button */}
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="text-base font-extrabold text-slate-900 tracking-wide uppercase">
                              {item.word}
                            </h3>
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 uppercase">
                              {item.part_of_speech || 'n'}
                            </span>
                          </div>
                          {item.ipa && (
                            <span className="text-xs font-mono text-slate-400 mt-0.5 block">{item.ipa}</span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => playAudio(item.audio_url, item.word)}
                            className="p-1.5 rounded-lg bg-blue-50 text-[#1E3A8A] hover:bg-blue-100 transition-colors cursor-pointer"
                            title="Phát âm từ vựng"
                          >
                            <Volume2 className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleToggleSave(item)}
                            className="p-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 transition-colors cursor-pointer"
                            title="Bỏ lưu từ này (Unsave)"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {/* Meaning */}
                      <div className="mt-3 text-sm font-bold text-amber-900 bg-amber-50/60 p-2.5 rounded-xl border border-amber-100">
                        {item.meaning || 'Nghĩa từ vựng TOEIC'}
                      </div>

                      {/* Example sentence */}
                      {item.example && (
                        <div className="mt-2 text-xs text-slate-600 italic bg-slate-50 p-2.5 rounded-xl border border-slate-100 leading-relaxed">
                          "{item.example}"
                        </div>
                      )}
                    </div>

                    {/* Metadata Footer: Source Context & Created At */}
                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
                      <span className="flex items-center gap-1 truncate max-w-[150px]">
                        <Tag className="w-3 h-3 text-slate-400 shrink-0" />
                        {item.source_context || 'Kho từ vựng'}
                      </span>
                      <span className="flex items-center gap-1 font-mono text-[10px]">
                        <Calendar className="w-3 h-3 text-slate-400 shrink-0" />
                        {item.created_at ? item.created_at.slice(0, 10) : 'Gần đây'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* --- VIEW 3: SRS REVIEW PAGE ("Ôn tập SRS") --- */}
        {activeTab === 'review' && (
          <div className="space-y-6 animate-in fade-in duration-150">
            {/* Header Toolbar */}
            <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-2xs flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-[#1E3A8A] dark:text-indigo-400" />
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Ôn tập Spaced Repetition (SRS)</h2>
                  <p className="text-xs text-slate-500">Lặp lại ngắt quãng củng cố trí nhớ các từ đến hạn ôn tập hôm nay</p>
                </div>
              </div>
              <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end">
                {srsDueCards.length > 0 && (
                  <span className="text-xs text-[#1E3A8A] bg-[#EEF2FF] font-bold px-3 py-1 rounded-md border border-indigo-200/80 dark:text-indigo-300 dark:bg-indigo-950/40 dark:border-indigo-800">
                    Thẻ {srsIndex + 1} / {srsDueCards.length}
                  </span>
                )}
                <button
                  type="button"
                  onClick={handleGenerateSrsStory}
                  disabled={srsStoryLoading}
                  className="px-3.5 py-2 bg-[#0F766E] hover:bg-[#0D5F59] text-white text-xs font-bold rounded-lg shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Sparkles className={`w-3.5 h-3.5 ${srsStoryLoading ? 'animate-spin' : ''}`} />
                  <span>{srsStoryLoading ? 'Đang viết Email AI...' : 'Ôn nhóm từ khó bằng Email TOEIC'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/practice/flashcards')}
                  className="px-4 py-2 bg-[#1E3A8A] hover:bg-[#172554] dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white text-xs font-bold rounded-lg shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <Layers className="w-4 h-4" /> Mở toàn bộ Flashcards
                </button>
              </div>
            </div>

            {/* AI Contextual Email Story Card */}
            {srsStoryError && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">{srsStoryError}</div>
            )}
            {srsStory && (
              <div className="bg-white dark:bg-slate-900 border border-teal-200 dark:border-teal-800 rounded-xl p-5 shadow-xs space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#0F766E] dark:text-teal-300 flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5" /> Ôn từ vựng qua ngữ cảnh Email TOEIC
                      </span>
                      <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                        srsStory.ai_used !== false
                          ? 'bg-teal-50 border-teal-200 text-teal-700'
                          : 'bg-amber-50 border-amber-200 text-amber-800'
                      }`}>
                        {srsStory.ai_used !== false
                          ? `${srsStory.provider || 'AI'} • ${srsStory.model || 'AI'}`
                          : 'Chế độ dự phòng (AI Pool chưa khả dụng)'}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">{srsStory.title}</h3>
                    {srsStory.ai_used === false && srsStory.fallback_reason && (
                      <p className="text-[11px] text-amber-700 dark:text-amber-300 mt-0.5">{srsStory.fallback_reason}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSrsStory(null)}
                    className="text-xs font-semibold text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    Đóng
                  </button>
                </div>

                {srsStory.story_en && (
                <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-800 dark:text-slate-100 leading-relaxed whitespace-pre-wrap">
                  {String(srsStory.story_en || '').split(new RegExp('(\\*\\*[^*]+\\*\\*)', 'g')).map((part: string, idx: number) =>
                    part.startsWith('**') && part.endsWith('**') ? (
                      <strong key={idx} className="text-[#1E3A8A] dark:text-amber-300 bg-blue-50 dark:bg-blue-950/50 px-1 rounded">
                        {part.slice(2, -2)}
                      </strong>
                    ) : (
                      <React.Fragment key={idx}>{part}</React.Fragment>
                    )
                  )}
                </div>
                )}

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setShowStoryTrans((p) => !p)}
                    className="text-xs font-bold text-[#1E3A8A] dark:text-blue-300 underline cursor-pointer"
                  >
                    {showStoryTrans ? 'Ẩn bản dịch tiếng Việt' : 'Xem bản dịch tiếng Việt'}
                  </button>
                </div>

                {showStoryTrans && srsStory.translation_vi && (
                  <div className="p-3 rounded-lg bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                    {srsStory.translation_vi}
                  </div>
                )}

                {Array.isArray(srsStory.quiz) && srsStory.quiz.length > 0 && (
                  <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div className="text-xs font-bold text-slate-700 dark:text-slate-200">Kiểm tra đọc hiểu nhanh:</div>
                    {srsStory.quiz.map((q: any, qIdx: number) => {
                      const picked = storyQuizAns[qIdx];
                      return (
                        <div key={qIdx} className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-2 text-xs">
                          <div className="font-semibold text-slate-900 dark:text-white">{qIdx + 1}. {q.question}</div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            {(q.options || []).map((opt: string, oIdx: number) => {
                              const isPicked = picked === oIdx;
                              const isRight = q.answer_index === oIdx;
                              const cls = picked === undefined
                                ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:border-blue-400'
                                : isRight
                                  ? 'bg-emerald-50 border-emerald-400 text-emerald-800 font-bold'
                                  : isPicked
                                    ? 'bg-rose-50 border-rose-400 text-rose-700'
                                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 opacity-60';
                              return (
                                <button
                                  key={oIdx}
                                  type="button"
                                  onClick={() => setStoryQuizAns((prev) => ({ ...prev, [qIdx]: oIdx }))}
                                  className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${cls}`}
                                >
                                  {opt}
                                </button>
                              );
                            })}
                          </div>
                          {picked !== undefined && q.explanation_vi && (
                            <div className="text-[11px] text-[#0F766E] dark:text-teal-300 font-medium">{q.explanation_vi}</div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* SRS Review Card Body */}
            {srsLoading ? (
              <div data-testid="vocab-srs-skeleton" className="bg-white dark:bg-[#131C31] rounded-xl border border-[#E7E5E4] dark:border-slate-800 p-8 space-y-4 animate-pulse">
                <div className="h-6 w-40 rounded bg-stone-200 dark:bg-slate-800 mx-auto" />
                <div className="h-10 w-56 rounded-lg bg-stone-200 dark:bg-slate-800 mx-auto" />
                <div className="h-24 w-full rounded-xl bg-stone-100 dark:bg-slate-800/70" />
              </div>
            ) : srsError ? (
              <div role="alert" className="p-8 text-center space-y-3">
                <p>{srsError}</p>
                <button type="button" onClick={() => void loadSrsDueCards(true)} className="rounded-lg bg-[#1E3A8A] hover:bg-[#172554] px-4 py-2 text-white font-bold text-xs cursor-pointer">Thử lại</button>
              </div>
            ) : srsDueCards.length === 0 ? (
              <div className="bg-white rounded-xl p-16 text-center border border-slate-200 space-y-3">
                <Sparkles className="w-12 h-12 text-purple-300 mx-auto" />
                <h3 className="text-base font-bold text-slate-800">Tuyệt vời! Không có từ vựng nào cần ôn hôm nay</h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Bạn đã hoàn thành toàn bộ mục tiêu Spaced Repetition hôm nay. Tiếp tục học thêm từ mới trong Lộ trình hoặc khám phá kho từ vựng nhé!
                </p>
                <div className="flex items-center justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setViewMode('path')}
                    className="px-3.5 sm:px-5 py-2.5 bg-[#1E3A8A] hover:bg-[#172554] dark:bg-[#5B7CFA] dark:hover:bg-[#4A6CF7] text-white font-bold text-xs rounded-lg shadow-xs cursor-pointer flex items-center gap-1.5"
                  >
                    <Target className="w-4 h-4" /> Bản đồ Lộ trình
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setViewMode('list');
                      setActiveTab('all');
                    }}
                    className="px-3.5 sm:px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-lg transition-colors cursor-pointer"
                  >
                    Khám phá kho 5,000+ từ
                  </button>
                </div>
              </div>
            ) : (
              (() => {
                const currentCard = srsDueCards[srsIndex] || srsDueCards[0];
                return (
                  <div className="max-w-2xl mx-auto bg-white border border-slate-200 rounded-xl p-8 shadow-sm space-y-6">
                    {/* Card Front */}
                    <div className="text-center space-y-3 pb-6 border-b border-slate-100">
                      <div className="inline-flex items-center gap-2">
                        <span className="text-2xl font-black text-slate-900 tracking-wide uppercase">
                          {currentCard.word}
                        </span>
                        <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-[#EEF2FF] text-[#1E3A8A] border border-indigo-200/80 uppercase">
                          {currentCard.part_of_speech || 'n'}
                        </span>
                        <button
                          type="button"
                          onClick={() => playAudio(currentCard.audio_url, currentCard.word)}
                          className="p-2 rounded-lg bg-[#EEF2FF] text-[#1E3A8A] hover:bg-indigo-100 transition-colors cursor-pointer"
                          title="Phát âm từ vựng"
                        >
                          <Volume2 className="w-4 h-4" />
                        </button>
                      </div>
                      {currentCard.ipa && (
                        <p className="text-sm font-mono text-slate-400">{currentCard.ipa}</p>
                      )}
                    </div>

                    {/* Reveal Button or Revealed Content */}
                    {!isMeaningRevealed ? (
                      <div className="text-center py-8">
                        <button
                          type="button"
                          onClick={() => setIsMeaningRevealed(true)}
                          className="px-6 py-3 bg-[#1E3A8A] hover:bg-[#172554] text-white font-bold text-sm rounded-lg shadow-md cursor-pointer transition-all"
                        >
                          Hiện nghĩa & Ví dụ (Lật thẻ)
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-4 animate-in fade-in duration-150">
                        <div className="bg-[#EEF2FF]/70 p-4 rounded-lg border border-indigo-200/70 text-center">
                          <p className="text-base font-bold text-[#1E3A8A]">
                            {currentCard.meaning || 'Nghĩa từ vựng'}
                          </p>
                        </div>
                        {currentCard.example && (
                          <div className="bg-slate-50 p-4 rounded-lg border border-slate-100 text-center text-xs text-slate-600 italic">
                            "{currentCard.example}"
                          </div>
                        )}

                        {/* SRS Rating Actions */}
                        <div className="pt-4 space-y-2">
                          <p className="text-xs text-center font-bold text-slate-400 uppercase tracking-wider">
                            Bạn nhớ từ này như thế nào?
                          </p>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            <button
                              type="button"
                              onClick={() => handleSrsReview(1)}
                              className="p-3 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs font-bold transition-colors cursor-pointer text-center"
                            >
                              <div className="font-extrabold text-sm">Quên</div>
                              <div className="text-[10px] text-rose-500 font-normal">Ôn lại ngay</div>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSrsReview(2)}
                              className="p-3 rounded-lg border border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100 text-xs font-bold transition-colors cursor-pointer text-center"
                            >
                              <div className="font-extrabold text-sm">Khó</div>
                              <div className="text-[10px] text-amber-500 font-normal">Sau 1 ngày</div>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSrsReview(3)}
                              className="p-3 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-bold transition-colors cursor-pointer text-center"
                            >
                              <div className="font-extrabold text-sm">Nhớ tốt</div>
                              <div className="text-[10px] text-emerald-500 font-normal">Sau 3 ngày</div>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSrsReview(4)}
                              className="p-3 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-bold transition-colors cursor-pointer text-center"
                            >
                              <div className="font-extrabold text-sm">Dễ</div>
                              <div className="text-[10px] text-blue-500 font-normal">Sau 7 ngày</div>
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()
            )}
          </div>
        )}
          </>
        )}
              </>
      )}

      {/* Vocab Duo Interactive Practice Modal (VOC-01, VOC-02) */}
      {selectedNode && (
        <VocabPracticeModal
          key={`${user?.id ?? 'guest'}:${selectedNode.id}`}
          userId={user?.id ?? 'guest'}
          node={selectedNode}
          words={words}
          hearts={vocabProgress.hearts}
          isVip={isVip}
          onClose={() => setSelectedNode(null)}
          onComplete={handleCompleteNode}
        />
      )}

      </div>
    </div>
  );
};
