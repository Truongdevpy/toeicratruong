import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Heart,
  CheckCircle2,
  XCircle,
  ArrowRight,
  Volume2,
  Mic,
  MicOff,
  Share2,
  Check
} from 'lucide-react';
import { FloatingXpBurst } from '../ui/FloatingXpBurst';
import { triggerAcademicConfetti } from '../../utils/microCelebration';
import { soundEffects } from '../../utils/soundEffects';
import { useSafeTimers } from '../../hooks/useSafeTimers';
import { VocabLessonNode } from '../../types/vocabDuo';
import { VocabWord } from '../../types';
import { SPEECH_AUDIO_CONSTRAINTS, getSpeechRecognition, collectSpeechResult } from '../../services/speechService';
import { VOCAB_UNITS } from './VocabPathView';
import { copyTextToClipboard, buildVocabDeeplink } from '../../utils/deeplink';
import { notifyStudyAudioPlay } from '../../utils/studyAudioSignal';

export interface VocabPracticeModalProps {
  userId?: string | number;
  node: VocabLessonNode;
  words: VocabWord[];
  hearts: number;
  isVip?: boolean;
  onClose: () => void;
  onComplete: (earnedXp: number, stars: number) => void;
}

export const normalizeSpeechTranscript = (value: string) =>
  value.toLowerCase().replace(/[^a-z0-9'\s-]/g, ' ').replace(/\s+/g, ' ').trim();

export const scoreSpokenWord = (targetWord: string, spoken: string) => {
  const target = normalizeSpeechTranscript(targetWord);
  const cleanSpoken = normalizeSpeechTranscript(spoken);
  if (!target || !cleanSpoken) return 0;
  if (cleanSpoken === target || cleanSpoken.includes(target)) return 95;
  let matchCount = 0;
  for (let i = 0; i < Math.min(target.length, cleanSpoken.length); i += 1) {
    if (target[i] === cleanSpoken[i]) matchCount += 1;
  }
  return Math.round((matchCount / target.length) * 100);
};

export const VocabPracticeModal: React.FC<VocabPracticeModalProps> = ({
  userId = 'guest',
  node,
  words,
  hearts: initialHearts,
  isVip = false,
  onClose,
  onComplete
}) => {
  const [hearts, setHearts] = useState(initialHearts);
  const [stepIndex, setStepIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [isAnswerChecked, setIsAnswerChecked] = useState(false);
  const [isCorrect, setIsCorrect] = useState(false);
  const [xpBurstKey, setXpBurstKey] = useState(0);
  const [typedInput, setTypedInput] = useState('');
  const [scoreCount, setScoreCount] = useState(0);
  type ExerciseMode = 'card' | 'mcq' | 'fill' | 'speak';
  const [exerciseMode, setExerciseMode] = useState<ExerciseMode>('card');

  // Micro & Speech Recognition state for VOC-02
  const [isRecording, setIsRecording] = useState(false);
  const [speechTranscript, setSpeechTranscript] = useState('');
  const [speechScore, setSpeechScore] = useState<number | null>(null);
  const [speechAttempts, setSpeechAttempts] = useState(0);
  const [speechError, setSpeechError] = useState<string | null>(null);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const recordingStartedAtRef = useRef<number | null>(null);
  const speechBufferRef = useRef('');
  const recognitionRef = useRef<any>(null);
  const attemptsRef = useRef(0);
  const evaluatedRef = useRef(false);

  const [copiedLink, setCopiedLink] = useState(false);
  const { setSafeTimeout } = useSafeTimers();
  const [showExitConfirm, setShowExitConfirm] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [resumeWarning, setResumeWarning] = useState('');
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const checkpointKey = `toeic_vocab_checkpoint_v1:${userId}:${node.id}`;
  const knownWordsKey = `toeic_vocab_known_words:${userId}`;
  const [knownWordIds, setKnownWordIds] = useState<string[]>(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(knownWordsKey) || '[]');
      return Array.isArray(stored) ? stored.map(String) : [];
    } catch { return []; }
  });

  const handleCopyDeeplink = () => {
    if (typeof window === 'undefined') return;
    const unit = VOCAB_UNITS.find((u) => u.unitIndex === node.unitIndex);
    const url = buildVocabDeeplink(
      window.location.origin,
      node.id,
      unit?.id,
      node.nodeIndex
    );
    copyTextToClipboard(url);
    setCopiedLink(true);
    setSafeTimeout(() => setCopiedLink(false), 2500);
  };

  // Take words for this node (6 to 10 words per lesson)
  const lessonWords = React.useMemo(() => {
    if (!words || words.length === 0) {
      return [
        {
          id: 'fb1',
          word: 'contract',
          ipa: 'kɒntrækt',
          part_of_speech: 'noun',
          meaning: 'hợp đồng, giao kèo',
          example: 'They signed a contract for the new project.',
          example_vi: 'Họ đã ký hợp đồng cho dự án mới.'
        },
        {
          id: 'fb2',
          word: 'negotiate',
          ipa: 'nɪˈɡoʊʃieɪt',
          part_of_speech: 'verb',
          meaning: 'đàm phán, thương lượng',
          example: 'We negotiated the price down.',
          example_vi: 'Chúng tôi đã thương lượng để giảm giá.'
        },
        {
          id: 'fb3',
          word: 'agreement',
          ipa: 'əˈɡriːmənt',
          part_of_speech: 'noun',
          meaning: 'thỏa thuận, sự đồng thuận',
          example: 'Both sides reached an agreement.',
          example_vi: 'Cả hai bên đã đạt được sự thỏa thuận.'
        },
        {
          id: 'fb4',
          word: 'obligate',
          ipa: 'ˈɑːblɪɡeɪt',
          part_of_speech: 'verb',
          meaning: 'bắt buộc, có nghĩa vụ',
          example: 'The client is obligated to pay.',
          example_vi: 'Khách hàng có nghĩa vụ thanh toán.'
        },
        {
          id: 'fb5',
          word: 'provision',
          ipa: 'prəˈvɪʒn',
          part_of_speech: 'noun',
          meaning: 'điều khoản trong hợp đồng',
          example: 'The contract includes a cancel provision.',
          example_vi: 'Hợp đồng gồm điều khoản hủy bỏ.'
        },
        {
          id: 'fb6',
          word: 'specify',
          ipa: 'ˈspesɪfaɪ',
          part_of_speech: 'verb',
          meaning: 'chỉ rõ, ghi rõ',
          example: 'The terms specify the delivery date.',
          example_vi: 'Các điều khoản chỉ rõ ngày giao hàng.'
        }
      ];
    }
    // Pick 6-10 words
    const count = Math.min(Math.max(node.wordCount || 6, 6), 10);
    const start = (node.nodeIndex * count) % Math.max(words.length - count, 1);
    const selected = words.slice(start, start + count);
    const unseen = selected.filter((word) => !knownWordIds.includes(String(word.id)));
    return unseen.length > 0 ? unseen : selected;
  }, [words, node.wordCount, node.nodeIndex, knownWordIds]);

  const currentWord = lessonWords[stepIndex] || lessonWords[0];
  const isLastStep = stepIndex >= lessonWords.length - 1;

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(checkpointKey) || 'null');
      if (saved && saved.wordIds !== lessonWords.map(w => w.id).join('|')) {
        setResumeWarning('Nội dung bài đã thay đổi nên chưa khôi phục được vị trí cũ. Bản lưu vẫn được giữ; bài đang mở từ đầu.');
        return;
      }
      if (!saved || saved.wordIds !== lessonWords.map(w => w.id).join('|') ||
        !Number.isInteger(saved.stepIndex) || saved.stepIndex < 0 || saved.stepIndex >= lessonWords.length ||
        !['card', 'mcq', 'fill', 'speak'].includes(saved.exerciseMode)) return;
      setStepIndex(saved.stepIndex);
      setExerciseMode(saved.exerciseMode);
      setTypedInput(typeof saved.typedInput === 'string' ? saved.typedInput : '');
      setSelectedOption(typeof saved.selectedOption === 'string' ? saved.selectedOption : null);
      setIsAnswerChecked(saved.isAnswerChecked === true);
      setIsCorrect(saved.isCorrect === true);
      setScoreCount(Number.isFinite(saved.scoreCount) ? Math.max(0, saved.scoreCount) : 0);
      setHearts(Number.isFinite(saved.hearts) ? Math.max(0, Math.min(initialHearts, saved.hearts)) : initialHearts);
      setSpeechTranscript(typeof saved.speechTranscript === 'string' ? saved.speechTranscript : '');
      setSpeechScore(Number.isFinite(saved.speechScore) ? saved.speechScore : null);
      const attempts = Number.isInteger(saved.speechAttempts) ? Math.min(3, Math.max(0, saved.speechAttempts)) : 0;
      setSpeechAttempts(attempts);
      attemptsRef.current = attempts;
    } catch { /* Invalid or unavailable storage must not prevent opening a lesson. */ }
  }, [checkpointKey, lessonWords]);

  const requestClose = () => {
    try { recognitionRef.current?.abort(); } catch {}
    setIsRecording(false);
    window.speechSynthesis?.cancel();
    setSaveError('');
    setShowExitConfirm(true);
  };

  const closeWithCheckpoint = (save: boolean) => {
    try {
      if (save) {
        localStorage.setItem(checkpointKey, JSON.stringify({
          wordIds: lessonWords.map(w => w.id).join('|'), stepIndex, exerciseMode,
          typedInput, selectedOption, isAnswerChecked, isCorrect, scoreCount, hearts,
          speechTranscript, speechScore, speechAttempts,
          updatedAt: new Date().toISOString(),
        }));
      } else {
        localStorage.removeItem(checkpointKey);
      }
      onClose();
    } catch {
      setSaveError('Không thể cập nhật tiến độ trên trình duyệt. Vui lòng thử lại hoặc ở lại học tiếp.');
    }
  };

  const stayInLesson = () => {
    setShowExitConfirm(false);
    setSafeTimeout(() => closeButtonRef.current?.focus(), 0);
  };

  // Options for MCQ step (pure deterministic ordering derived from word key)
  const options = React.useMemo(() => {
    if (!currentWord) return [];
    const hashSeed = (val: string) => {
      let h = 2166136261;
      for (let i = 0; i < val.length; i++) {
        h ^= val.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      return h >>> 0;
    };
    const others = lessonWords
      .filter((w) => w.id !== currentWord.id)
      .map((w) => w.meaning)
      .sort((a, b) => hashSeed(`${currentWord.id}:${a}`) - hashSeed(`${currentWord.id}:${b}`))
      .slice(0, 3);
    return [currentWord.meaning, ...others].sort(
      (a, b) => hashSeed(`${a}:${currentWord.id}`) - hashSeed(`${b}:${currentWord.id}`)
    );
  }, [currentWord, lessonWords]);

  // Speech evaluation
  const evaluateSpeech = React.useCallback((spoken: string) => {
    if (!currentWord) return;
    const score = scoreSpokenWord(currentWord.word, spoken);

    setSpeechScore(score);
    const attempts = ++attemptsRef.current;
    setSpeechAttempts(attempts);

    const passed = score >= 70;
    if (passed) {
      setIsCorrect(true);
      setIsAnswerChecked(true);
      setScoreCount((c) => c + 1);
    } else if (attempts >= 3) {
      setIsCorrect(false);
      setIsAnswerChecked(true);
      if (!isVip) setHearts((h) => Math.max(0, h - 1));
    }
  }, [currentWord, isVip]);

  // Voice Speech Recognition init
  useEffect(() => {
    const SpeechRecognition = getSpeechRecognition();

    if (SpeechRecognition) {
      const recognition = new SpeechRecognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = 'en-US';

      recognition.onresult = (event: any) => {
        if (recognitionRef.current !== recognition) return;
        const { finalTranscript, interimTranscript } = collectSpeechResult(event);
        const transcript = finalTranscript || interimTranscript;
        if (transcript) setSpeechTranscript(transcript);
        if (finalTranscript.trim()) speechBufferRef.current = `${speechBufferRef.current} ${finalTranscript}`.trim();
      };

      recognition.onerror = (event: any) => {
        if (recognitionRef.current !== recognition) return;
        setIsRecording(false);
        const message = event.error === 'not-allowed' || event.error === 'service-not-allowed'
          ? 'Vui lòng cấp quyền sử dụng micro cho trình duyệt.'
          : event.error === 'no-speech'
            ? 'Không nghe thấy giọng nói. Hãy nói rõ và thử lại.'
            : `Lỗi mic: ${event.error}. Bạn có thể bấm Thử lại hoặc Bỏ qua.`;
        setSpeechError(message);
      };

      recognition.onend = () => {
        if (recognitionRef.current === recognition) {
          setIsRecording(false);
          if (speechBufferRef.current.trim() && !evaluatedRef.current) {
            evaluatedRef.current = true;
            evaluateSpeech(speechBufferRef.current.trim());
          }
        }
      };

      recognitionRef.current = recognition;
    }

    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {}
        recognitionRef.current = null;
      }
    };
  }, [currentWord, evaluateSpeech]);


  const playWordAudio = () => {
    try {
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(currentWord.word);
        utterance.lang = 'en-US';
        utterance.rate = 0.9;
        notifyStudyAudioPlay('vocab-practice-tts');
      window.speechSynthesis.speak(utterance);
      }
    } catch {}
  };

  const handleSelectOption = (opt: string) => {
    if (isAnswerChecked) return;
    setSelectedOption(opt);
    const correct = opt === currentWord.meaning;
    setIsCorrect(correct);
    setIsAnswerChecked(true);

    if (correct) {
      soundEffects.playCorrectChime();
      setScoreCount((c) => c + 1);
      setXpBurstKey((k) => k + 1);
      setXpBurstKey((k) => k + 1);
    } else {
      soundEffects.playWrongThud();
      if (!isVip) {
        setHearts((h) => Math.max(0, h - 1));
      }
    }
  };

  const handleCheckTyped = () => {
    if (isAnswerChecked || !typedInput.trim()) return;
    const cleanUser = typedInput.trim().toLowerCase();
    const cleanTarget = currentWord.word.trim().toLowerCase();
    const correct = cleanUser === cleanTarget;
    setIsCorrect(correct);
    setIsAnswerChecked(true);

    if (correct) {
      soundEffects.playCorrectChime();
      setScoreCount((c) => c + 1);
    } else {
      soundEffects.playWrongThud();
      if (!isVip) {
        setHearts((h) => Math.max(0, h - 1));
      }
    }
  };

  const handleSkipSpeech = () => {
    setIsCorrect(true);
    setIsAnswerChecked(true);
  };

  const handleNextStep = () => {
    if (exerciseMode === 'card') {
      setExerciseMode('mcq');
      setIsAnswerChecked(false);
      setIsCorrect(false);
      return;
    }
    if (exerciseMode === 'mcq') {
      setExerciseMode('fill');
      setIsAnswerChecked(false);
      setIsCorrect(false);
      setTypedInput('');
      return;
    }
    if (exerciseMode === 'fill') {
      setExerciseMode('speak');
      setIsAnswerChecked(false);
      setIsCorrect(false);
      setSpeechTranscript('');
      setSpeechScore(null);
      setSpeechAttempts(0);
      attemptsRef.current = 0;
      setSpeechError(null);
      return;
    }
    if (isLastStep) {
      try { localStorage.removeItem(checkpointKey); } catch {}
      soundEffects.playMilestoneArpeggio();
      triggerAcademicConfetti({ particleCount: 45, spread: 65, origin: { y: 0.6 } });
      const stars = scoreCount >= lessonWords.length * 2.5 ? 3 : scoreCount >= lessonWords.length * 1.5 ? 2 : 1;
      onComplete(node.xpReward, stars);
    } else {
      setStepIndex((i) => i + 1);
      setExerciseMode('card');
      setSelectedOption(null);
      setIsAnswerChecked(false);
      setIsCorrect(false);
      setTypedInput('');
      setSpeechTranscript('');
      setSpeechScore(null);
      setSpeechAttempts(0);
      attemptsRef.current = 0;
      setSpeechError(null);
    }
  };

  const toggleRecording = async () => {
    if (isAnswerChecked || attemptsRef.current >= 3) return;
    if (isRecording) {
      try {
        recognitionRef.current?.stop();
      } catch {}
      setIsRecording(false);
      setRecordingSeconds(0);
      recordingStartedAtRef.current = null;
    } else {
      setSpeechError(null);
      setSpeechScore(null);
      setSpeechTranscript('');
      speechBufferRef.current = '';
      evaluatedRef.current = false;
      if (!recognitionRef.current) {
        setSpeechError('Trình duyệt không hỗ trợ nhận diện giọng nói.');
        return;
      }
      try {
        if (navigator.mediaDevices?.getUserMedia) {
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: SPEECH_AUDIO_CONSTRAINTS
          });
          stream.getTracks().forEach((track) => track.stop());
        }
        recognitionRef.current.start();
        setIsRecording(true);
        recordingStartedAtRef.current = Date.now();
        setRecordingSeconds(0);
      } catch {
        setIsRecording(false);
        setSpeechError('Không thể khởi động micro. Vui lòng cấp quyền micro cho trình duyệt!');
      }
    }
  };

  useEffect(() => {
    if (!isRecording) return;
    const timer = window.setInterval(() => {
      if (recordingStartedAtRef.current) {
        setRecordingSeconds(Math.floor((Date.now() - recordingStartedAtRef.current) / 1000));
      }
    }, 250);
    return () => window.clearInterval(timer);
  }, [isRecording]);

  const formatRecordingTime = (seconds: number) => `00:${String(seconds).padStart(2, '0')}`;

  const handleKnownWord = () => {
    try {
      const next = Array.from(new Set([...knownWordIds, String(currentWord.id)]));
      localStorage.setItem(knownWordsKey, JSON.stringify(next));
      setKnownWordIds(next);
    } catch {}
    setIsCorrect(true);
    setIsAnswerChecked(true);
    setSpeechError(null);
  };

  const keyboardActionsRef = useRef({
    requestClose,
    handleNextStep,
    handleCheckTyped,
    toggleRecording,
    handleSelectOption,
    handleSkipSpeech,
    playWordAudio,
  });
  useEffect(() => {
    keyboardActionsRef.current = {
      requestClose,
      handleNextStep,
      handleCheckTyped,
      toggleRecording,
      handleSelectOption,
      handleSkipSpeech,
      playWordAudio,
    };
  });

  // Keyboard Shortcuts for seamless practice (Enter, Space, 1-4/A-D, Escape)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (showExitConfirm) return;

      const isInput = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;

      // Escape key to prompt exit
      if (e.key === 'Escape') {
        e.preventDefault();
        keyboardActionsRef.current.requestClose();
        return;
      }

      // Enter key: handles continue (when checked or on card) OR checking typed input in fill mode
      if (e.key === 'Enter') {
        if (isAnswerChecked || exerciseMode === 'card') {
          e.preventDefault();
          keyboardActionsRef.current.handleNextStep();
          return;
        }
        if (exerciseMode === 'fill' && !isAnswerChecked && typedInput.trim()) {
          e.preventDefault();
          keyboardActionsRef.current.handleCheckTyped();
          return;
        }
      }

      // Do not intercept letter / number / space shortcuts when typing inside an input
      if (isInput) return;

      // Space key: continue if checked/card, or toggle voice recording if in speak mode
      if (e.key === ' ') {
        if (isAnswerChecked || exerciseMode === 'card') {
          e.preventDefault();
          keyboardActionsRef.current.handleNextStep();
          return;
        }
        if (exerciseMode === 'speak' && !isAnswerChecked) {
          e.preventDefault();
          keyboardActionsRef.current.toggleRecording();
          return;
        }
      }

      // MCQ shortcuts: keys 1-4 or A-D
      if (exerciseMode === 'mcq' && !isAnswerChecked) {
        let optIndex = -1;
        if (e.key >= '1' && e.key <= '4') {
          optIndex = parseInt(e.key, 10) - 1;
        } else if (['a', 'b', 'c', 'd'].includes(e.key.toLowerCase())) {
          optIndex = e.key.toLowerCase().charCodeAt(0) - 97;
        }

        if (optIndex >= 0 && optIndex < options.length) {
          e.preventDefault();
          keyboardActionsRef.current.handleSelectOption(options[optIndex]);
          return;
        }
      }

      // Speak skip shortcut: S or ArrowRight
      if (exerciseMode === 'speak' && !isAnswerChecked && (e.key.toLowerCase() === 's' || e.key === 'ArrowRight')) {
        e.preventDefault();
        keyboardActionsRef.current.handleSkipSpeech();
        return;
      }

      // Audio replay shortcut in Card mode: R or P
      if (exerciseMode === 'card' && (e.key.toLowerCase() === 'r' || e.key.toLowerCase() === 'p')) {
        e.preventDefault();
        keyboardActionsRef.current.playWordAudio();
        return;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    showExitConfirm,
    exerciseMode,
    isAnswerChecked,
    typedInput,
    options,
  ]);

  return (
    <div
      data-testid="vocab-practice-modal"
      className="fixed inset-0 z-[100] flex flex-col bg-slate-50 dark:bg-[#0f172a] select-none overflow-hidden animate-in fade-in duration-200"
    >
      {showExitConfirm && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div role="dialog" aria-modal="true" aria-labelledby="vocab-exit-title"
            className="bg-white rounded-xl p-6 max-w-md w-full space-y-4 shadow-2xl border border-slate-200 text-center"
            onKeyDown={event => {
              if (event.key === 'Escape') { event.preventDefault(); stayInLesson(); }
              if (event.key === 'Tab') {
                const buttons = event.currentTarget.querySelectorAll('button');
                const first = buttons[0]; const last = buttons[buttons.length - 1];
                if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
                else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
              }
            }}>
            <h4 id="vocab-exit-title" className="text-base font-bold text-slate-900">Bạn có muốn lưu tiến độ không?</h4>
            <p className="text-xs text-slate-600 leading-relaxed">Nếu lưu, lần sau mở bài học bạn sẽ tiếp tục ngay tại vị trí này.</p>
            <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 text-xs text-slate-700">
              Tiến độ đang học: <strong className="text-[#1E3A8A]">Từ {stepIndex + 1}/{lessonWords.length} — {currentWord.word}</strong>
              <p className="mt-1">{{ card: 'Thẻ từ vựng', mcq: 'Chọn nghĩa', fill: 'Gõ từ', speak: 'Luyện phát âm' }[exerciseMode]}</p>
            </div>
            {saveError && <p role="alert" className="text-sm text-red-600">{saveError}</p>}
            <button type="button" onClick={() => closeWithCheckpoint(true)}
              className="w-full py-3 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white font-bold text-xs uppercase">Có, lưu tiến độ và thoát</button>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => closeWithCheckpoint(false)}
                className="py-2.5 rounded-lg bg-slate-100 text-slate-700 font-bold text-xs">Không, thoát bỏ qua</button>
              <button type="button" autoFocus onClick={stayInLesson}
                className="py-2.5 rounded-lg border border-slate-200 text-slate-700 font-bold text-xs">Ở lại học tiếp</button>
            </div>
          </div>
        </div>
      )}
      <div inert={showExitConfirm} className="w-full max-w-4xl mx-auto h-full flex flex-col bg-white dark:bg-[#131F24] sm:border-x sm:border-slate-200/80 dark:sm:border-slate-800 shadow-2xl">
        {resumeWarning && <p role="alert" className="p-3 text-sm bg-amber-50 text-amber-900">{resumeWarning}</p>}
        {/* Top Header */}
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-4 bg-white dark:bg-[#131F24] shrink-0">
          <button
            type="button"
            ref={closeButtonRef}
            aria-label="Đóng bài học"
            onClick={requestClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>

          {/* Progress bar */}
          <div className="flex-1 max-w-md">
            <div className="w-full bg-slate-100 dark:bg-slate-800 h-3 rounded-full overflow-hidden p-0.5 border border-slate-200/50 dark:border-slate-700">
              <div
                className="bg-[#58CC02] h-full rounded-full transition-all duration-300 shadow-xs"
                style={{ width: `${((stepIndex + 1) / lessonWords.length) * 100}%` }}
              />
            </div>
          </div>

          {/* Deeplink Share Button */}
          <button
            type="button"
            onClick={handleCopyDeeplink}
            title="Sao chép liên kết bài học (Deeplink)"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-[#1E3A8A] hover:border-blue-300 transition-colors cursor-pointer text-xs font-bold"
          >
            {copiedLink ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                <span className="text-emerald-700 dark:text-emerald-400 font-bold hidden sm:inline">Đã chép link</span>
              </>
            ) : (
              <>
                <Share2 className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                <span className="hidden sm:inline">Chia sẻ</span>
              </>
            )}
          </button>

          <FloatingXpBurst triggerKey={xpBurstKey} label="+10 XP" />
          {/* Hearts counter */}
          <div className="flex items-center gap-1.5 px-3 py-1 rounded-md bg-rose-50 dark:bg-rose-950/40 border border-rose-100 dark:border-rose-900/50">
            <Heart className="w-4 h-4 fill-current text-rose-500 animate-pulse" />
            <span className="text-xs font-black text-rose-600 dark:text-rose-400">
              {isVip ? '∞' : hearts}
            </span>
          </div>
        </div>

        {/* Main Fullscreen Body */}
        <div className="w-full max-w-xl mx-auto flex-1 flex flex-col justify-center px-4 py-6 overflow-y-auto">
          <div className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-center mb-4">
            {node.title} • Từ {stepIndex + 1}/{lessonWords.length}
          </div>

          {/* 1. THEORY FLASHCARD */}
          {exerciseMode === 'card' && (
            <div className="space-y-6 text-center">
              <div className="p-8 rounded-xl bg-white dark:bg-slate-800/80 border-2 border-slate-200 dark:border-slate-700 shadow-xl space-y-4">
                <span className="px-3 py-1 rounded-md bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 text-xs font-black uppercase tracking-wider border border-emerald-200 dark:border-emerald-500/30">
                  {currentWord.part_of_speech || 'noun'}
                </span>
                <h3 className="text-4xl font-black text-slate-900 dark:text-white tracking-tight flex items-center justify-center gap-3">
                  <span>{currentWord.word}</span>
                  <button
                    type="button"
                    onClick={playWordAudio}
                    className="p-2 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-emerald-600 dark:text-emerald-400 hover:scale-105 transition-all cursor-pointer"
                  >
                    <Volume2 className="w-6 h-6" />
                  </button>
                </h3>
                {currentWord.ipa && (
                  <div className="text-sm font-mono text-emerald-600 dark:text-emerald-300 font-semibold">
                    /{currentWord.ipa}/
                  </div>
                )}
                <div className="pt-3 text-xl font-bold text-slate-900 dark:text-white border-t border-slate-100 dark:border-slate-700">
                  {currentWord.meaning}
                </div>
              </div>

              {currentWord.example && (
                <div className="bg-slate-50 dark:bg-slate-800/60 p-4 rounded-lg border border-slate-200 dark:border-slate-700/80 text-left text-xs space-y-1 text-slate-600 dark:text-slate-300">
                  <div className="font-semibold text-slate-900 dark:text-white">Ví dụ: "{currentWord.example}"</div>
                  {currentWord.example_vi && (
                    <div className="text-slate-500 dark:text-slate-400 italic">Dịch: "{currentWord.example_vi}"</div>
                  )}
                </div>
              )}

              <div className="text-[11px] text-slate-400 dark:text-slate-500 font-medium pt-1">
                Nhấn <kbd className="px-1.5 py-0.5 text-[10px] bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 rounded font-mono font-bold">↵ Enter</kbd> hoặc <kbd className="px-1.5 py-0.5 text-[10px] bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 rounded font-mono font-bold">Space</kbd> để tiếp tục
              </div>
            </div>
          )}

          {/* 2. PRACTICE MCQ */}
          {exerciseMode === 'mcq' && (
            <div className="space-y-6">
              <div className="text-center space-y-2">
                <h3 className="text-3xl font-black text-slate-900 dark:text-white">{currentWord.word}</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">Chọn nghĩa tiếng Việt chính xác (hoặc phím 1-4 / A-D):</p>
              </div>

              <div className="grid grid-cols-1 gap-3">
                {options.map((opt, i) => {
                  const isOptSelected = selectedOption === opt;
                  let style = 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/80 shadow-xs';

                  if (isAnswerChecked) {
                    if (opt === currentWord.meaning) {
                      style = 'border-[#58CC02] bg-emerald-50 dark:bg-[#58CC02]/20 text-emerald-900 dark:text-white font-bold ring-2 ring-[#58CC02]';
                    } else if (isOptSelected && !isCorrect) {
                      style = 'border-rose-400 dark:border-rose-500 bg-rose-50 dark:bg-rose-500/20 text-rose-900 dark:text-rose-200';
                    }
                  }

                  return (
                    <button
                      key={i}
                      type="button"
                      disabled={isAnswerChecked}
                      onClick={() => handleSelectOption(opt)}
                      className={`p-4 rounded-lg border-2 text-sm text-left transition-all cursor-pointer flex items-center justify-between ${style}`}
                    >
                      <div>
                        <span className="font-bold mr-2 text-slate-400 dark:text-slate-500">{String.fromCharCode(65 + i)}.</span>
                        {opt}
                      </div>
                      <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-400 rounded font-mono font-normal">Phím {i + 1}</kbd>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 3. PRONUNCIATION / MICRO CHECK (VOC-02) */}
          {exerciseMode === 'speak' && (
            <div className="space-y-6 text-center">
              <div className="space-y-2">
                <span className="text-[11px] font-black text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/20 px-3 py-1 rounded-md border border-emerald-200 dark:border-emerald-500/30 uppercase tracking-wider">
                  Luyện đọc từ bằng Micro
                </span>
                <h3 className="text-4xl font-black text-slate-900 dark:text-white mt-2">{currentWord.word}</h3>
                {currentWord.ipa && (
                  <p className="text-sm font-mono text-emerald-600 dark:text-emerald-300 font-semibold">/{currentWord.ipa}/</p>
                )}
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Nghĩa: {currentWord.meaning}</p>
              </div>

              <div className="flex flex-col items-center justify-center space-y-4 py-4">
                <button
                  type="button"
                  onClick={toggleRecording}
                  data-testid="vocab-mic-btn"
                  className={`w-24 h-24 rounded-lg flex items-center justify-center transition-all cursor-pointer shadow-xl ${
                    isRecording
                      ? 'bg-rose-500 text-white animate-pulse ring-8 ring-rose-500/30'
                      : 'bg-[#58CC02] text-white hover:bg-[#46A302] hover:scale-105 shadow-[#58CC02]/30'
                  }`}
                >
                  {isRecording ? <MicOff className="w-10 h-10" /> : <Mic className="w-10 h-10" />}
                </button>

                <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {isRecording ? (
                    <span className="text-rose-600 dark:text-rose-400 font-bold animate-pulse">Đang ghi âm {formatRecordingTime(recordingSeconds)} · Nói xong bấm mic lần nữa để chấm</span>
                  ) : (
                    <span>Bấm mic để bắt đầu, bấm lại để kết thúc (Thử lại: {speechAttempts}/3)</span>
                  )}
                </div>

                <div className="max-w-md text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  Micro đã bật lọc tiếng ồn, khử vọng và tự cân bằng âm lượng. Hãy giữ khoảng cách ổn định và nói một lần rõ ràng.
                </div>

                {speechTranscript && (
                  <div className="px-4 py-2 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 shadow-xs">
                    Bạn đã đọc: <b className="text-slate-900 dark:text-white font-mono">"{speechTranscript}"</b>
                  </div>
                )}

                {speechScore !== null && (
                  <div
                    className={`px-4 py-2 rounded-xl text-xs font-black border ${
                      speechScore >= 70
                        ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/40'
                        : 'bg-rose-50 dark:bg-rose-500/20 text-rose-800 dark:text-rose-400 border-rose-200 dark:border-rose-500/40'
                    }`}
                  >
                    Điểm phát âm: {speechScore}/100 {speechScore >= 70 ? '🎉 ĐẠT' : '⚠️ CHƯA ĐẠT (yêu cầu ≥70)'}
                  </div>
                )}

                {speechError && (
                  <div className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/20 p-3 rounded-lg border border-amber-200 dark:border-amber-500/30">
                    {speechError}
                  </div>
                )}

                {/* Nút Bỏ qua nói */}
                <button
                  type="button"
                  onClick={handleSkipSpeech}
                  className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white underline font-semibold cursor-pointer pt-2"
                >
                  Bỏ qua phần đọc từ này →
                </button>
                <button
                  type="button"
                  onClick={handleKnownWord}
                  className="text-xs text-emerald-700 dark:text-emerald-400 hover:text-emerald-900 dark:hover:text-emerald-300 underline font-semibold cursor-pointer"
                >
                  Đã biết từ này · Bỏ qua và không luyện lại
                </button>
              </div>
            </div>
          )}

          {/* 4. CHECKPOINT / TYPING */}
          {exerciseMode === 'fill' && (
            <div className="space-y-6">
              <div className="text-center space-y-2">
                <span className="text-[11px] font-black text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/20 px-3 py-1 rounded-md border border-amber-200 dark:border-amber-500/30 uppercase">
                  Thử thách gõ từ vựng
                </span>
                <p className="text-sm font-semibold text-slate-600 dark:text-slate-300 mt-2">Nghĩa tiếng Việt:</p>
                <h4 className="text-2xl font-black text-[#58CC02]">{currentWord.meaning}</h4>
              </div>

              <div className="space-y-4">
                <input
                  type="text"
                  value={typedInput}
                  disabled={isAnswerChecked}
                  onChange={(e) => setTypedInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (isAnswerChecked) {
                        handleNextStep();
                      } else if (typedInput.trim()) {
                        handleCheckTyped();
                      }
                    }
                  }}
                  placeholder="Gõ từ tiếng Anh... (nhấn Enter để kiểm tra)"
                  className="w-full px-4 py-3.5 text-center text-lg font-bold rounded-xl border-2 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:border-[#58CC02] focus:outline-hidden shadow-xs"
                />

                {!isAnswerChecked && (
                  <button
                    type="button"
                    onClick={handleCheckTyped}
                    disabled={!typedInput.trim()}
                    className="w-full py-3.5 bg-[#58CC02] hover:bg-[#46A302] text-white font-black text-xs uppercase tracking-wider rounded-lg cursor-pointer disabled:opacity-40 shadow-md flex items-center justify-center gap-1.5"
                  >
                    <span>KIỂM TRA</span>
                    <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] bg-black/20 rounded font-mono font-normal">↵ Enter</kbd>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Fullscreen Footer Feedback Bar */}
        <div
          className={`w-full py-4 px-6 border-t transition-all flex items-center justify-between shrink-0 ${
            isAnswerChecked
              ? isCorrect
                ? 'bg-emerald-50 dark:bg-[#58CC02]/20 border-emerald-200 dark:border-[#58CC02]/40 text-emerald-950 dark:text-white'
                : 'bg-rose-50 dark:bg-rose-500/20 border-rose-200 dark:border-rose-500/40 text-rose-950 dark:text-white'
              : 'bg-white dark:bg-[#131F24] border-slate-100 dark:border-slate-800'
          }`}
        >
          <div className="w-full max-w-3xl mx-auto flex items-center justify-between">
            {isAnswerChecked ? (
              <div className="flex items-center gap-3">
                {isCorrect ? (
                  <>
                    <CheckCircle2 className="w-8 h-8 text-[#58CC02] shrink-0" />
                    <div>
                      <div className="text-sm font-black text-[#58CC02]">Chính xác! Xuất sắc lắm!</div>
                      <div className="text-xs text-slate-600 dark:text-slate-300">Từ: {currentWord.word}</div>
                    </div>
                  </>
                ) : (
                  <>
                    <XCircle className="w-8 h-8 text-rose-500 shrink-0" />
                    <div>
                      <div className="text-sm font-black text-rose-600 dark:text-rose-400">Chưa chính xác</div>
                      <div className="text-xs text-slate-600 dark:text-slate-300">Đáp án đúng: <b className="text-slate-900 dark:text-white">{currentWord.word}</b> ({currentWord.meaning})</div>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <div />
            )}

            {(isAnswerChecked || exerciseMode === 'card') && (
              <button
                type="button"
                onClick={handleNextStep}
                className={`px-8 py-3 font-black text-xs uppercase tracking-wider rounded-lg shadow-lg transition-transform active:scale-95 cursor-pointer flex items-center gap-2 ${
                  isCorrect || exerciseMode === 'card'
                    ? 'bg-[#58CC02] hover:bg-[#46A302] text-white'
                    : 'bg-rose-500 hover:bg-rose-600 text-white'
                }`}
              >
                <span>{isLastStep ? 'HOÀN THÀNH' : 'TIẾP TỤC'}</span>
                <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] bg-black/20 rounded font-mono font-normal">↵ Enter</kbd>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
