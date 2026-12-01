import { PlaybackSpeedControl } from './PlaybackSpeedControl';
import { CustomAudioPlayer } from './common/CustomAudioPlayer';
import { useSafeTimers } from '../hooks/useSafeTimers';
import { normalizePlaybackSpeed, MIN_PLAYBACK_SPEED } from '../utils/playbackSpeed';
import { sfx } from '../lib/sfx';
import { AuthRequiredGate } from './AuthRequiredGate';
import { StudyDraftRecovery, StudyOfflineNotice } from './StudyDraftNotice';
import { clearStudyDraft, readStudyDraft, saveStudyDraft, savedPosition, studyDraftKey, useStudyConnectivity } from '../services/studyDraft';
import DOMPurify from 'dompurify';
import commonVocabDictionary from '../data/commonVocabDictionary.json';
import React, { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from 'react';
import {
  ArrowLeft,
  RotateCcw,
  FastForward,
  Volume2,

  Check,
  X,
  Star,
  MessageSquare,
  Flag,
  ShoppingBag,
  BookOpen,
  Search,
  Crown,
  PenTool,
  FileText,
  Zap,
  ChevronLeft,
  ChevronRight,
  Headphones,
  Plus,
  Trash2,
  CheckCircle2,
  XCircle,
  LayoutGrid,
  Bell,
  Sparkles,
  Lightbulb,
  Settings,
  Bot,
  Link2,
  Layers,
  Loader2,
  RefreshCw,
  Send
} from 'lucide-react';
import { copyTextToClipboard } from '../utils/deeplink';
import { FloatingXpBurst } from './ui/FloatingXpBurst';
import { triggerAcademicConfetti } from '../utils/microCelebration';
import { CommunityQuestionAttachment, Question } from '../types';
import { api } from '../services/api';
import { createClientAttemptId } from '../utils/clientAttemptId';
import { useAuth } from '../context/AuthContext';
import { QuestionImage, preloadQuestionImage } from './QuestionImage';
import { ExamAnswerOption } from './ExamAnswerOption';
import { historyStore } from '../services/historyStore';
import { useSettings } from '../context/SettingsContext';
import { practiceProgressStore } from '../services/practiceProgressStore';
import { VocabBasketModal } from './VocabBasketModal';
import { RichDictionaryCard, TranslateResult } from './RichDictionaryCard';
import { extractEvidenceFromQuestion, highlightPassageWithEvidence, EvidenceItem } from '../utils/evidenceExtractor';
import { splitMultiPassage, inferDocumentMeta } from '../utils/passageSplitter';
import { calculateSkipIntroSeconds } from '../utils/audioSkipIntro';
import { AnnotationToolbar } from './annotation/AnnotationToolbar';
import { notifyStudyAudioPlay } from '../utils/studyAudioSignal';
import { AnnotationCanvasOverlay } from './annotation/AnnotationCanvasOverlay';
import { useQuestionAnnotation } from '../hooks/useQuestionAnnotation';
import { AnnotationTool, ShapeType } from '../services/annotationStorage';
import { questionBookmarkService, QuestionBookmark } from '../services/questionBookmarkService';


// Helper to clean options and questions so they never duplicate or show raw letter prefixes
function cleanDisplayQuestionText(text?: string, part?: number, qNum?: number | string): string {
  if (!text) return '';
  let clean = text.trim();
  if (part === 1) {
    return `Câu ${qNum || ''}: Nghe 4 phương án và chọn câu miêu tả đúng nhất cho bức tranh.`;
  }
  if (part === 2) {
    return `Câu ${qNum || ''}: Nghe câu hỏi và 3 câu phản hồi trong audio để chọn đáp án đúng.`;
  }
  if (part === 6) {
    if (/^[A-D][.)]/i.test(clean) || !clean || /^[A-D.\s]+$/.test(clean)) {
      return `Chọn từ hoặc câu thích hợp nhất để điền vào vị trí [${qNum || ''}].`;
    }
  }
  // Strip trailing embedded options like " A. of B. from C. in D. for"
  clean = clean.replace(/\s+[A-D][.)]\s+.*$/i, '').trim();
  return clean;
}

function cleanOptionText(text?: string, letter?: string): string {
  if (!text) return '';
  let clean = text.trim();
  if (letter) {
    clean = clean.replace(new RegExp(`^(?:\\(${letter}\\)|${letter}[\\.\\)\\:\\-])\\s*`, 'i'), '').trim();
  }
  return clean;
}

interface WordDiffItem {
  status: 'correct' | 'wrong' | 'missing' | 'extra';
  word: string;
  expected?: string;
}

interface DictationResult {
  accuracy: number;
  isMatch: boolean;
  correctCount: number;
  wrongCount: number;
  missingCount: number;
  extraCount: number;
  diff: WordDiffItem[];
  targetText: string;
  userText: string;
}

export function buildDictationTarget(question: any, part: number): string {
  const transcript = String(question?.transcript || '').trim();
  const options = question?.options || {};
  const letters = part === 2 ? ['A', 'B', 'C'] : ['A', 'B', 'C', 'D'];
  const optionLines = letters
    .map((letter) => {
      const value = options[letter] ?? question?.[`option_${letter.toLowerCase()}`];
      return value ? String(value).trim() : '';
    })
    .filter(Boolean);
  if (part <= 2 && optionLines.length > 0) {
    if (part === 2 && question?.question_text) {
      return [String(question.question_text).trim(), ...optionLines].join('\n');
    }
    return optionLines.join('\n');
  }
  if (part <= 4 && transcript) return transcript;
  if (part > 2) {
    const correctLetter = String(question?.correct_answer || '').trim().toUpperCase();
    if (correctLetter) {
      const correctOption = options[correctLetter] ?? question?.[`option_${correctLetter.toLowerCase()}`];
      if (correctOption) return String(correctOption).trim();
    }
  }
  return String(question?.question_text || question?.passage_text || transcript).trim();
}

export function splitDictationSegments(text: string): string[] {
  const clean = String(text || '').trim();
  if (!clean) return [];
  const lines = clean.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length > 1) return lines;
  const chunks = clean.split(/(?<=[.!?])\s+(?=[A-Z0-9(])/).map((chunk) => chunk.trim()).filter(Boolean);
  return chunks.length > 1 ? chunks : [clean];
}

function cleanWordForDiff(w: string): string {
  return w.toLowerCase().replace(/^[^\w]+|[^\w]+$/g, '');
}

function computeWordDiff(targetText: string, userText: string): DictationResult {
  const cleanTarget = targetText.replace(/^\([A-D]\)\s*|^[A-D][.:]\s*/i, '').trim();
  const cleanUser = userText.replace(/^\([A-D]\)\s*|^[A-D][.:]\s*/i, '').trim();

  const targetWords = cleanTarget.split(/\s+/).filter(Boolean);
  const userWords = cleanUser.split(/\s+/).filter(Boolean);

  const tClean = targetWords.map(cleanWordForDiff);
  const uClean = userWords.map(cleanWordForDiff);

  const m = tClean.length;
  const n = uClean.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));

  for (let i = 0; i < m; i++) {
    for (let j = 0; j < n; j++) {
      if (tClean[i] === uClean[j]) {
        dp[i + 1][j + 1] = dp[i][j] + 1;
      } else {
        dp[i + 1][j + 1] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  let i = m;
  let j = n;
  const diffRev: WordDiffItem[] = [];
  let correctCount = 0;
  let wrongCount = 0;
  let missingCount = 0;
  let extraCount = 0;

  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && tClean[i - 1] === uClean[j - 1]) {
      diffRev.push({
        status: 'correct',
        word: userWords[j - 1],
        expected: targetWords[i - 1]
      });
      correctCount++;
      i--;
      j--;
    } else if (i > 0 && j > 0 && dp[i - 1][j - 1] >= dp[i - 1][j] && dp[i - 1][j - 1] >= dp[i][j - 1]) {
      diffRev.push({
        status: 'wrong',
        word: userWords[j - 1],
        expected: targetWords[i - 1]
      });
      wrongCount++;
      i--;
      j--;
    } else if (j > 0 && (i === 0 || dp[i][j - 1] >= dp[i - 1][j])) {
      diffRev.push({
        status: 'extra',
        word: userWords[j - 1],
        expected: ''
      });
      extraCount++;
      j--;
    } else if (i > 0) {
      diffRev.push({
        status: 'missing',
        word: targetWords[i - 1],
        expected: targetWords[i - 1]
      });
      missingCount++;
      i--;
    }
  }

  const diff = diffRev.reverse();
  const total = Math.max(1, targetWords.length);
  const accuracy = Math.round((correctCount / total) * 100);
  const isMatch = accuracy >= 80;

  return {
    accuracy,
    isMatch,
    correctCount,
    wrongCount,
    missingCount,
    extraCount,
    diff,
    targetText: cleanTarget,
    userText: cleanUser
  };
}

const PART_TITLES: Record<number, string> = {
  1: 'Photographs',
  2: 'Question - Response',
  3: 'Conversations',
  4: 'Short Talks',
  5: 'Incomplete Sentences',
  6: 'Text Completion',
  7: 'Reading Comprehension',
};

export interface FocusedPracticeRoomProps {
  title: string;
  levelBadge?: string;
  levelKey?: string;
  partNumber: number;
  questions: Question[];
  overallAudio?: string | null;
  passages?: any[];
  initialIndex?: number;
  onIndexChange?: (index: number) => void;
  onExit: () => void;
  onNavigate?: (path: string) => void;
  shareUrl?: string;
  onShare?: () => void;
  onGradeAnswers?: (answers: Record<string, string>, targetQuestions: Question[]) => Promise<Record<string, any>>;
}

interface PracticeDraft {
  answers: Record<string, string>;
  flaggedQuestions: Record<string, boolean>;
  currentQuestionIndex: number;
  submissionIds: Record<string, string>;
  pendingSingles: Record<string, string>;
  pendingGroup: number | null;
  submittedGroups: Record<string, boolean>;
}

interface SavedVocabItem {
  word: string;
  meaning: string;
  context: string;
  savedAt: string;
}

function _playAudioChime(isCorrect: boolean) {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    if (isCorrect) {
      const freqs = [523.25, 659.25, 783.99];
      freqs.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.08);
        gain.gain.setValueAtTime(0.12, now + idx * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.25);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.08);
        osc.stop(now + idx * 0.08 + 0.25);
      });
    } else {
      const freqs = [174.61, 146.83];
      freqs.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + idx * 0.12);
        gain.gain.setValueAtTime(0.15, now + idx * 0.12);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.12 + 0.22);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.12);
        osc.stop(now + idx * 0.12 + 0.22);
      });
    }
  } catch {}
}

export const getRefinedQuestionType = (q: any, partNum?: number): string | null => {
  const rawType = q?.question_type || q?.topic;
  const p = Number(q?.part) || Number(partNum) || 0;
  const qText = (q?.question_text || '').toLowerCase().trim();

  // Part 1: photo classification
  if (p === 1) {
    return q?.photo_type || rawType || 'Tranh mô tả';
  }

  // Part 2: authentic Wh- / Yes-No / Choice questions
  if (p === 2) {
    if (qText.startsWith('where')) return 'Câu hỏi Where';
    if (qText.startsWith('when')) return 'Câu hỏi When';
    if (qText.startsWith('who') || qText.startsWith('whose') || qText.startsWith('whom')) return 'Câu hỏi Who';
    if (qText.startsWith('why')) return 'Câu hỏi Why';
    if (qText.startsWith('how')) return 'Câu hỏi How';
    if (qText.startsWith('what') || qText.startsWith('which')) return 'Câu hỏi What';
    if (
      qText.startsWith('is') || qText.startsWith('are') || qText.startsWith('do') ||
      qText.startsWith('does') || qText.startsWith('did') || qText.startsWith('can') ||
      qText.startsWith('could') || qText.startsWith('will') || qText.startsWith('would') ||
      qText.startsWith('have') || qText.startsWith('has') || qText.startsWith('should')
    ) {
      if (qText.includes(' or ')) return 'Câu hỏi lựa chọn (Or)';
      return 'Câu hỏi Yes/No';
    }
    if (rawType && rawType !== 'Câu hỏi chi tiết' && rawType !== 'Tiêu chuẩn' && rawType !== 'General') {
      return rawType;
    }
    return 'Câu hỏi trần thuật / Phát biểu';
  }

  // Part 5 & 6: Grammar & Vocabulary gap-fills
  if (p === 5 || p === 6) {
    if (rawType && rawType !== 'Câu hỏi chi tiết' && rawType !== 'Tiêu chuẩn' && rawType !== 'General') {
      return rawType;
    }
    if (qText.includes('sentence') || (q?.options && Object.values(q.options).some((v: any) => typeof v === 'string' && v.split(' ').length >= 6))) {
      return 'Điền câu vào đoạn';
    }
    return 'Từ vựng theo ngữ cảnh';
  }

  // Part 3 & 4: Listening Conversations & Short Talks
  if (p === 3 || p === 4) {
    if (qText.includes('look at the graphic') || qText.includes('look at the chart') || qText.includes('look at the table') || qText.includes('look at the image') || qText.includes('look at the menu') || qText.includes('look at the map') || qText.includes('look at the schedule') || qText.includes('look at the sign')) {
      return 'Câu hỏi biểu đồ / hình ảnh';
    }
    if (qText.includes('mean when') || qText.includes('imply when') || qText.includes('mean by') || qText.includes('why does the speaker say') || qText.includes('why does the man say') || qText.includes('why does the woman say')) {
      return 'Ý định người nói (Hàm ý)';
    }
    if (qText.includes('topic') || qText.includes('mainly about') || qText.includes('purpose') || qText.includes('main topic') || qText.includes('why is the speaker calling') || qText.includes('why are they meeting') || qText.includes('what are the speakers discussing') || qText.includes('what is being announced') || qText.includes('what is the announcement about') || qText.includes('what is the report about') || qText.includes('what is the message about') || qText.includes('what is the talk about')) {
      return 'Chủ đề & Mục đích chính';
    }
    if (qText.includes('who most likely is') || qText.includes('who is the speaker') || qText.includes('who are the speakers') || qText.includes('who is the listener') || qText.includes('who is the audience') || qText.includes('who is speaking') || qText.includes('where does the speaker work') || qText.includes('where most likely are the speakers') || qText.includes('where does the conversation take place') || qText.includes('where is the talk taking place') || qText.includes('where is the announcement being made')) {
      return 'Danh tính & Nơi chốn';
    }
    if (qText.includes('will the speaker do next') || qText.includes('will the man do next') || qText.includes('will the woman do next') || qText.includes('will happen next') || qText.includes('do next') || qText.includes('will do later') || qText.includes('going to do next') || qText.includes('what is planned')) {
      return 'Hành động tiếp theo';
    }
    if (qText.includes('what does the speaker ask') || qText.includes('what does the speaker suggest') || qText.includes('what does the speaker request') || qText.includes('what does the man suggest') || qText.includes('what does the woman suggest') || qText.includes('what is the listener asked to do') || qText.includes('what does the speaker offer') || qText.includes('what does the speaker want the listener to') || qText.includes('what is recommended')) {
      return 'Yêu cầu & Đề xuất';
    }
    if (qText.includes('problem') || qText.includes('concern') || qText.includes('trouble') || qText.includes('complain') || qText.includes('what went wrong') || qText.includes('difficulty')) {
      return 'Vấn đề & Khó khăn';
    }
    if (rawType && rawType !== 'Câu hỏi chi tiết' && rawType !== 'Tiêu chuẩn' && rawType !== 'General') {
      return rawType;
    }
    return 'Câu hỏi chi tiết';
  }

  // Part 7: Reading Comprehension
  if (p === 7) {
    if (qText.includes('look at the graphic') || qText.includes('look at the chart') || qText.includes('look at the table') || qText.includes('look at the image') || qText.includes('look at the form')) {
      return 'Câu hỏi biểu đồ / hình ảnh';
    }
    if (qText.includes('not') || qText.includes('true') || qText.includes('except')) {
      return 'Câu hỏi NOT/TRUE (Phủ định)';
    }
    if (qText.includes('closest in meaning') || qText.includes('meaning of the word') || (qText.includes('in line') && qText.includes('closest to'))) {
      return 'Từ vựng trong ngữ cảnh';
    }
    if (qText.includes('purpose') || qText.includes('main idea') || qText.includes('mainly about') || qText.includes('why was') || qText.includes('why did')) {
      return 'Mục đích & Ý chính';
    }
    if (qText.includes('infer') || qText.includes('imply') || qText.includes('suggest') || qText.includes('indicated') || qText.includes('likely')) {
      return 'Câu hỏi suy luận';
    }
    if (rawType && rawType !== 'Câu hỏi chi tiết' && rawType !== 'Tiêu chuẩn' && rawType !== 'General') {
      return rawType;
    }
    return 'Câu hỏi đọc hiểu chi tiết';
  }

  if (rawType && rawType !== 'Câu hỏi chi tiết' && rawType !== 'Tiêu chuẩn' && rawType !== 'General') {
    return rawType;
  }
  return null;
};

export const getPassageGroupType = (
  group: any,
  questions: any[],
  partNumber: number,
  title?: string
): string => {
  const passageRaw = group?.passage_text || group?.passage?.passage_text || group?.transcript || questions[0]?.passage_text || '';
  const t = passageRaw.toLowerCase();

  // Part 6 (Text Completion)
  if (partNumber === 6) {
    if (t.includes('memorandum') || t.includes('memo:') || t.includes('memo ') || (t.includes('to: all') && t.includes('from:'))) {
      return 'Thông báo nội bộ (Memo)';
    }
    if (
      passageRaw.includes('class="email"') ||
      passageRaw.includes("class='email'") ||
      t.includes('subject:') ||
      t.includes('@') ||
      (t.includes('from:') && t.includes('to:')) ||
      t.includes('dear mr') ||
      t.includes('dear ms') ||
      t.includes('dear dr') ||
      t.includes('dear ') ||
      t.includes('sincerely') ||
      t.includes('best regards') ||
      t.includes('warm regards') ||
      t.includes('cordially') ||
      t.includes('thank you for your letter')
    ) {
      return 'Email / Thư tín';
    }
    if (t.includes('review of') || t.includes('stars') || t.includes('rating') || t.includes('star review') || t.includes('5-star')) {
      return 'Đánh giá / Phản hồi (Review)';
    }
    if (t.includes('job opening') || t.includes('job vacancy') || t.includes('volunteers sought') || t.includes('position available') || t.includes('now hiring') || t.includes('seeking candidates') || t.includes('qualifications:')) {
      return 'Tuyển dụng (Job Posting)';
    }
    if (t.includes('press release') || t.includes('article') || t.includes('reporter') || t.includes('gazette') || t.includes('reported that') || t.includes('daily news') || /\([0-9]{1,2}\s+[a-z]+|[a-z]+\s+[0-9]{1,2}\)\s*(&mdash;|—|--|-)/.test(t)) {
      return 'Bài báo / Bản tin (Article)';
    }
    if (t.includes('advertis') || t.includes('special offer') || t.includes('discount') || t.includes('sale') || t.includes('promot') || t.includes("don't miss") || t.includes('stop by ') || t.includes('switch to ') || t.includes('now available') || t.includes('sign up today')) {
      return 'Quảng cáo (Advertisement)';
    }
    if (t.includes('notice') || t.includes('announcement') || t.includes('attention') || t.includes('update for') || t.includes('effective ') || t.includes('community center') || t.includes('forum') || t.includes('conference') || t.includes('reminder')) {
      return 'Thông báo (Notice)';
    }
    if (t.includes('invoice') || t.includes('receipt') || t.includes('order number') || t.includes('billing') || t.includes('order confirmation')) {
      return 'Hóa đơn / Đơn hàng (Invoice)';
    }
    if (t.includes('instruction') || t.includes('guideline') || t.includes('policy') || t.includes('manual') || t.includes('rules') || t.includes('steps')) {
      return 'Hướng dẫn / Quy định (Instructions)';
    }
    if (title && !/^part\s*\d+/i.test(title.trim()) && !title.toLowerCase().includes('luyện tập') && !title.toLowerCase().includes('test')) {
      return title;
    }
    const qTopics = questions.map((q) => q.topic || q.question_type).filter(Boolean);
    if (qTopics.length > 0 && qTopics.every((tp) => tp === qTopics[0] && !tp.startsWith('Part') && tp !== 'Câu hỏi chi tiết')) {
      return qTopics[0];
    }
    return 'Điền từ vào đoạn văn';
  }

  // Part 7 (Reading Comprehension)
  if (partNumber === 7) {
    const rawSection = String(group?.section || questions[0]?.section || '').toLowerCase();
    let sectionPrefix = '';
    if (rawSection.includes('triple') || rawSection.includes('đoạn ba')) sectionPrefix = 'Đoạn ba';
    else if (rawSection.includes('double') || rawSection.includes('đoạn kép')) sectionPrefix = 'Đoạn kép';
    else if (rawSection.includes('single') || rawSection.includes('đoạn đơn')) sectionPrefix = 'Đoạn đơn';

    let docType = '';
    if (t.includes('memorandum') || t.includes('memo:') || t.includes('memo ') || (t.includes('to: all') && t.includes('from:'))) {
      docType = 'Thông báo nội bộ (Memo)';
    } else if (
      passageRaw.includes('class="email"') ||
      passageRaw.includes("class='email'") ||
      t.includes('subject:') ||
      t.includes('@') ||
      (t.includes('from:') && t.includes('to:')) ||
      t.includes('dear mr') ||
      t.includes('dear ms') ||
      t.includes('dear dr') ||
      t.includes('dear ') ||
      t.includes('sincerely') ||
      t.includes('best regards')
    ) {
      docType = 'Email / Thư tín';
    } else if (t.includes('review of') || t.includes('stars') || t.includes('rating') || t.includes('star review') || t.includes('5-star')) {
      docType = 'Đánh giá / Phản hồi (Review)';
    } else if (t.includes('job opening') || t.includes('job vacancy') || t.includes('volunteers sought') || t.includes('position available') || t.includes('now hiring') || t.includes('seeking candidates') || t.includes('qualifications:')) {
      docType = 'Tuyển dụng (Job Posting)';
    } else if (t.includes('press release') || t.includes('article') || t.includes('reporter') || t.includes('gazette') || t.includes('reported that') || t.includes('daily news') || /\([0-9]{1,2}\s+[a-z]+|[a-z]+\s+[0-9]{1,2}\)\s*(&mdash;|—|--|-)/.test(t)) {
      docType = 'Bài báo / Bản tin (Article)';
    } else if (t.includes('advertis') || t.includes('special offer') || t.includes('discount') || t.includes('sale') || t.includes('promot') || t.includes("don't miss") || t.includes('stop by ') || t.includes('switch to ') || t.includes('now available') || t.includes('sign up today')) {
      docType = 'Quảng cáo (Advertisement)';
    } else if (t.includes('notice') || t.includes('announcement') || t.includes('attention') || t.includes('update for') || t.includes('effective ') || t.includes('community center') || t.includes('forum') || t.includes('conference') || t.includes('reminder')) {
      docType = 'Thông báo (Notice)';
    } else if (t.includes('invoice') || t.includes('receipt') || t.includes('order number') || t.includes('billing') || t.includes('order confirmation')) {
      docType = 'Hóa đơn / Đơn hàng (Invoice)';
    } else if (t.includes('instruction') || t.includes('guideline') || t.includes('policy') || t.includes('manual') || t.includes('rules') || t.includes('steps')) {
      docType = 'Hướng dẫn / Quy định (Instructions)';
    } else if (t.includes('schedule') || t.includes('agenda') || t.includes('calendar') || t.includes('itinerary')) {
      docType = 'Lịch trình / Kế hoạch (Schedule)';
    } else if (t.includes('chat') || t.includes('instant message') || (t.includes('p.m.') && t.includes('a.m.') && t.includes(':'))) {
      docType = 'Tin nhắn trao đổi (Online Chat)';
    } else {
      docType = 'Đoạn văn đọc hiểu';
    }

    if (sectionPrefix && docType && !docType.includes(sectionPrefix)) {
      return `${sectionPrefix} · ${docType}`;
    }
    return docType;
  }

  // Part 3 (Short Conversations)
  if (partNumber === 3) {
    const hasGraphic = Boolean(
      group?.image_url ||
      questions.some((q) => {
        const txt = (q.question_text || '').toLowerCase();
        return txt.includes('graphic') || txt.includes('chart') || txt.includes('table') || txt.includes('map');
      })
    );
    if (hasGraphic) return 'Hội thoại có hình / bảng biểu';

    const transcript = (group?.transcript || questions[0]?.transcript || '').toLowerCase();
    if (transcript.includes('man 1') || transcript.includes('man 2') || transcript.includes('speaker 3') || transcript.includes('woman 2')) {
      return 'Hội thoại 3 người nói';
    }
    const qTopic = questions.find((q) => q.topic && !q.topic.startsWith('Part') && q.topic !== 'Câu hỏi chi tiết')?.topic;
    if (qTopic) return qTopic;
    return 'Đoạn hội thoại';
  }

  // Part 4 (Short Talks)
  if (partNumber === 4) {
    const hasGraphic = Boolean(
      group?.image_url ||
      questions.some((q) => {
        const txt = (q.question_text || '').toLowerCase();
        return txt.includes('graphic') || txt.includes('chart') || txt.includes('table') || txt.includes('map');
      })
    );
    if (hasGraphic) return 'Bài nói có hình / bảng biểu';

    const transcript = (group?.transcript || questions[0]?.transcript || '').toLowerCase();
    if (transcript.includes('recorded message') || transcript.includes('telephone message') || transcript.includes('leave a message') || transcript.includes('voicemail')) {
      return 'Tin nhắn thoại (Telephone Message)';
    }
    if (transcript.includes('attention all passengers') || transcript.includes('flight') || transcript.includes('train') || transcript.includes('announcement')) {
      return 'Thông báo công cộng (Announcement)';
    }
    if (transcript.includes('tour') || transcript.includes('guide') || transcript.includes('museum') || transcript.includes('welcome to our facility')) {
      return 'Chuyến tham quan (Guided Tour)';
    }
    if (transcript.includes('discount') || transcript.includes('special offer') || transcript.includes('sale') || transcript.includes('store hours')) {
      return 'Quảng cáo (Advertisement)';
    }
    if (transcript.includes('weather') || transcript.includes('traffic report') || transcript.includes('forecast')) {
      return 'Bản tin dự báo / Tin tức (Report)';
    }
    if (transcript.includes('speech') || transcript.includes('welcome everyone') || transcript.includes('introduce our guest')) {
      return 'Bài phát biểu / Giới thiệu (Speech)';
    }

    const qTopic = questions.find((q) => q.topic && !q.topic.startsWith('Part') && q.topic !== 'Câu hỏi chi tiết')?.topic;
    if (qTopic) return qTopic;
    return 'Bài nói ngắn';
  }

  return group?.passage_type || 'Đoạn văn đọc hiểu';
};

export const getQuestionVocabList = (qItem: any): Array<{ word: string; meaning?: string }> => {
  if (!qItem) return [];
  // 1. Direct vocabulary array from API/backend
  if (Array.isArray(qItem?.vocabulary) && qItem.vocabulary.length > 0) {
    const directList = qItem.vocabulary.map((v: any) =>
      typeof v === 'string'
        ? { word: v, meaning: '' }
        : { word: v.surface || v.word || v.lemma || v.text || '', meaning: v.meaning || v.meaning_vi || v.vi || '' }
    ).filter((item: any) => Boolean(item.word));
    if (directList.length > 0) return directList;
  }
  // 2. tu_vung property (JSON string or object)
  const rawTuVung = qItem?.tu_vung || qItem?.key_vocab;
  if (rawTuVung) {
    try {
      const parsed = typeof rawTuVung === 'string' ? JSON.parse(rawTuVung) : rawTuVung;
      const list = Array.isArray(parsed) ? parsed : (parsed?.vocabulary || parsed?.words || []);
      if (Array.isArray(list) && list.length > 0) {
        const parsedList = list.map((v: any) =>
          typeof v === 'string'
            ? { word: v, meaning: '' }
            : { word: v.surface || v.word || v.lemma || v.text || '', meaning: v.meaning_vi || v.meaning || v.vi || '' }
        ).filter((item: any) => Boolean(item.word));
        if (parsedList.length > 0) return parsedList;
      }
    } catch {}
  }
  // 3. Smart Extraction from transcript, options, question_text with authentic meaning lookup
  const candidateTexts: string[] = [];
  if (qItem?.transcript) candidateTexts.push(qItem.transcript);
  if (qItem?.options) {
    Object.values(qItem.options).forEach((optVal: any) => {
      if (typeof optVal === 'string') candidateTexts.push(optVal);
    });
  }
  ['option_a', 'option_b', 'option_c', 'option_d'].forEach((prop) => {
    const val = qItem?.[prop];
    if (typeof val === 'string') candidateTexts.push(val);
  });
  if (qItem?.question_text) {
    const cleanedPrompt = qItem.question_text
      .replace(/^câu\s*(hỏi)?\s*\d+[:.]?\s*/i, '')
      .replace(/nghe\s*\d*\s*phương\s*án.*$/i, '')
      .replace(/chọn\s*câu\s*miêu\s*tả.*$/i, '')
      .replace(/bức\s*tranh.*$/i, '');
    if (cleanedPrompt.trim()) candidateTexts.push(cleanedPrompt);
  }
  if (qItem?.passage_text) candidateTexts.push(String(qItem.passage_text).replace(/<[^>]+>/g, ' '));

  const combinedText = candidateTexts.join(' ');
  const rawWords = combinedText.match(/[a-zA-Z]{3,}/g) || [];
  const stopwords = new Set([
    'the', 'and', 'for', 'with', 'that', 'this', 'from', 'what', 'when',
    'where', 'which', 'who', 'will', 'would', 'could', 'should', 'have',
    'has', 'had', 'does', 'did', 'are', 'was', 'were', 'about', 'their',
    'there', 'they', 'them', 'she', 'his', 'her', 'hers', 'him', 'its',
    'into', 'some', 'than', 'then', 'very', 'just', 'more', 'also', 'been',
    'being', 'each', 'most', 'other', 'both', 'such', 'like', 'same'
  ]);

  const extractedMap = new Map<string, string>();
  const vocabDict = commonVocabDictionary as Record<string, string>;

  for (const rawW of rawWords) {
    const w = rawW.toLowerCase();
    if (stopwords.has(w) || w.length < 3) continue;

    const baseCandidates = [
      w,
      w.endsWith('ing') ? w.slice(0, -3) : '',
      w.endsWith('ing') && w.length > 5 ? w.slice(0, -4) : '',
      w.endsWith('ed') ? w.slice(0, -2) : '',
      w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : '',
      w.endsWith('es') ? w.slice(0, -2) : ''
    ].filter(Boolean);

    for (const cand of baseCandidates) {
      if (vocabDict[cand] && !extractedMap.has(cand)) {
        extractedMap.set(cand, vocabDict[cand]);
        break;
      }
    }
    if (extractedMap.size >= 5) break;
  }

  if (extractedMap.size > 0) {
    return Array.from(extractedMap.entries()).map(([word, meaning]) => ({
      word,
      meaning
    }));
  }

  const fallbackWords: string[] = [];
  for (const rawW of rawWords) {
    const word = rawW.toLowerCase();
    if (stopwords.has(word) || word.length < 4 || fallbackWords.includes(word)) continue;
    fallbackWords.push(word);
    if (fallbackWords.length >= 5) break;
  }
  return fallbackWords.map((word) => ({ word, meaning: '' }));
};

const FocusedPracticeRoomInner: React.FC<FocusedPracticeRoomProps> = ({
  title,
  levelBadge = 'Lv.1',
  levelKey,
  partNumber: rawPartNumber,
  questions = [],
  passages = [],
  initialIndex = 0,
  onIndexChange,
  onExit,
  onNavigate,
  shareUrl,
  onShare,
  onGradeAnswers,
}) => {
    const { user } = useAuth();
  const { setSafeTimeout } = useSafeTimers();
  const isVipUser = Boolean(user?.role === 'vip' || user?.role === 'admin' || user?.is_vip);
  const [isCopiedShare, setIsCopiedShare] = useState(false);
  const notesStorageKey = user?.id ? `toeic_practice_notes_u${user.id}` : 'toeic_practice_notes_guest';
  const savedVocabStorageKey = user?.id ? `toeic_saved_vocab_u${user.id}` : 'toeic_saved_vocab_guest';

  const [gradedQuestionMap, setGradedQuestionMap] = useState<Record<string, Partial<Question>>>({});
  const gradingInFlightRef = useRef<Set<string>>(new Set());
  const submissionIds = useRef(new Map<string, string>());
  const passageSavingRef = useRef(false);

  useEffect(() => {
    setGradedQuestionMap({});
    gradingInFlightRef.current.clear();
    submissionIds.current.clear();
  }, [questions]);

  const mergedQuestions = useMemo(() => {
    if (Object.keys(gradedQuestionMap).length === 0) return questions;
    return questions.map((q, idx) => {
      const qKey = String(q.id || q.question_number || idx + 1);
      const numKey = q.question_number !== undefined ? String(q.question_number) : '';
      const extra = gradedQuestionMap[qKey] || (numKey ? gradedQuestionMap[numKey] : undefined);
      return extra ? { ...q, ...extra } : q;
    });
  }, [questions, gradedQuestionMap]);

  const getEffectiveCorrectAnswer = useCallback((qItem: any, idxFallback?: number): string => {
    if (!qItem) return '';
    const direct = String(qItem.correct_answer || '').trim().toUpperCase();
    if (direct) return direct;
    const qKey = String(qItem.id || qItem.question_number || (idxFallback !== undefined ? idxFallback + 1 : ''));
    const numKey = qItem.question_number !== undefined ? String(qItem.question_number) : '';
    const extra = gradedQuestionMap[qKey] || (numKey ? gradedQuestionMap[numKey] : undefined);
    return String(extra?.correct_answer || '').trim().toUpperCase();
  }, [gradedQuestionMap]);

  // Group all questions into unified units:
  // - Part 1, 2, 5: Single question units
  // - Part 3, 4: 3 questions per audio group/passage
  // - Part 6: 4 questions per passage
  // - Part 7: 2 to 5 questions per passage
  const effectiveGroups = useMemo(() => {
    if (!mergedQuestions || mergedQuestions.length === 0) return [];
    const groups: any[] = [];
    const rawPassages = Array.isArray(passages) ? passages : [];

    const consumed = new Set<number>();

    for (let i = 0; i < mergedQuestions.length; i++) {
      if (consumed.has(i)) continue;
      consumed.add(i);
      const q = mergedQuestions[i];
      const qPart = Number(q.part) || Number(rawPartNumber) || 1;
      const isPassage = [3, 4, 6, 7].includes(qPart);

      if (!isPassage) {
        // Single question group (Part 1, 2, 5)
        const qAudio = q.audio_url || (q as any).local_audio || (q as any).audio || null;
        const qImage = q.image_url || (q as any).local_image || (q as any).image || null;
        groups.push({
          id: String(q.id || q.question_number || groups.length + 1),
          type: 'single',
          part: qPart,
          passage: null,
          audio_url: qAudio,
          image_url: qImage,
          passage_text: q.passage_text || '',
          transcript: q.transcript || '',
          questions: [q],
          question_number: q.question_number || (i + 1),
        });
      } else {
        // Passage group (Part 3, 4, 6, 7)
        const passageId = String((q as any).passage_id || '');
        let passageObj = rawPassages.find((p: any) => Number(p.part) === qPart && passageId && String(p.passage_id || p.id || '') === passageId);
        passageObj ||= rawPassages.find((p: any) => {
          if (Number(p.part) !== qPart) return false;
          const candidateId = String(p.passage_id || p.id || '');
          if (passageId && candidateId && candidateId !== passageId) return false;
          if (p.order_index && p.order_index === q.question_number) return true;
          if (q.audio_url && p.audio_url && p.audio_url === q.audio_url) return true;
          if (q.passage_text && p.passage_text && p.passage_text === q.passage_text) return true;
          return false;
        });

        const groupQs = [q];
        const maxGroupSize = qPart === 6 ? 4 : (qPart === 7 ? 5 : 3);
        const qPid = passageId.trim();
        const normPassage = (t: string) => (t || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();

        if (qPid) {
          for (let j = i + 1; j < mergedQuestions.length && groupQs.length < maxGroupSize; j++) {
            if (consumed.has(j)) continue;
            const nextQ = mergedQuestions[j];
            const nextPart = Number(nextQ.part) || qPart;
            if (nextPart !== qPart) continue;
            const nextPid = String((nextQ as any).passage_id || '').trim();
            if (nextPid && nextPid === qPid) {
              groupQs.push(nextQ);
              consumed.add(j);
            }
          }
        } else {
          for (let j = i + 1; j < mergedQuestions.length && groupQs.length < maxGroupSize; j++) {
            if (consumed.has(j)) continue;
            const nextQ = mergedQuestions[j];
            const nextPart = Number(nextQ.part) || qPart;
            if (nextPart !== qPart) break;

            let belongs = false;
            if (nextQ.passage_text && q.passage_text) {
              belongs = normPassage(nextQ.passage_text) === normPassage(q.passage_text);
            } else if (nextQ.audio_url && q.audio_url && nextQ.audio_url === q.audio_url) {
              belongs = true;
            } else if (qPart === 6) {
              const sameSource = Boolean((q as any).source_test_id && (nextQ as any).source_test_id && (q as any).source_test_id === (nextQ as any).source_test_id);
              belongs = sameSource && groupQs.length < 4;
            } else if (!nextQ.passage_text && !nextQ.audio_url && !q.passage_text && !q.audio_url) {
              belongs = groupQs.length < (qPart === 6 ? 4 : 3);
            }

            if (belongs) {
              groupQs.push(nextQ);
              consumed.add(j);
            } else {
              break;
            }
          }
        }

        const gAudio = passageObj?.audio_url || q.audio_url || (q as any).local_audio || null;
        const gImage = passageObj?.image_url || groupQs.find((g: any) => Boolean(g.image_url))?.image_url || null;
        const gText = passageObj?.passage_text || groupQs.find((g: any) => Boolean(g.passage_text))?.passage_text || q.passage_text || '';
        const gTranscript = passageObj?.transcript || groupQs.find((g: any) => Boolean(g.transcript))?.transcript || q.transcript || gText || '';

        groups.push({
          id: passageObj?.id || (q as any).passage_id || ('group_' + (groups.length + 1)),
          type: 'passage',
          part: qPart,
          passage: passageObj || null,
          audio_url: gAudio,
          image_url: gImage,
          passage_text: gText,
          transcript: gTranscript,
          questions: groupQs,
          question_number: q.question_number || (i + 1),
        });
      }
    }
    return groups;
  }, [mergedQuestions, passages, rawPartNumber]);

  // Compute initial group index from initialIndex (which may be a question index)
  const computeInitialGroupIndex = () => {
    if (!initialIndex || initialIndex <= 0 || !effectiveGroups.length) return 0;
    let accumulated = 0;
    for (let idx = 0; idx < effectiveGroups.length; idx++) {
      accumulated += effectiveGroups[idx].questions.length;
      if (initialIndex < accumulated) {
        return idx;
      }
    }
    return Math.min(initialIndex, effectiveGroups.length - 1);
  };

  const [currentIndex, setCurrentIndex] = useState(computeInitialGroupIndex);

  const currentGroup = effectiveGroups[currentIndex] || effectiveGroups[0] || null;
  const isPassageMode = currentGroup ? currentGroup.type === 'passage' : false;
  const partNumber = currentGroup ? currentGroup.part : (Number(rawPartNumber) || 1);
  const pNum = partNumber;

  const currentPassageIndex = currentIndex;
  const _setCurrentPassageIndex = setCurrentIndex;
  const effectivePassages = effectiveGroups;
  const currentPassage = currentGroup;

  const activeLevelKey = levelKey || (levelBadge?.match(/Level \d+/i) ? ('part' + partNumber + '_' + levelBadge.match(/Level \d+/i)?.[0]) : ('part' + partNumber + '_Level 1'));

  const cleanHeaderTitle = useMemo(() => {
    if (!title) return `Part ${partNumber} · Luyện tập`;
    const trimmed = title.trim();
    if (/^Part\s*\d+/i.test(trimmed)) {
      return trimmed;
    }
    const stripped = trimmed.replace(/^(?:PART\s*\d+\s*[-·•–]\s*)+/i, '').trim();
    if (/^(?:Luyện (?:nghe|đọc) TOEIC )?Part\s*\d+/i.test(stripped)) {
      return stripped;
    }
    if (/^(?:Crack|ETS|Test|TOEIC|Full|Economy|Hacker)/i.test(stripped) || stripped.toLowerCase().includes('test')) {
      return stripped;
    }
    return `Part ${partNumber} · ${stripped}`;
  }, [title, partNumber]);

  const cleanLevelBadge = useMemo(() => {
    if (!levelBadge) return `Level 1`;
    const lvlMatch = levelBadge.match(/Level\s*\d+/i);
    if (lvlMatch) return lvlMatch[0];
    const stripped = levelBadge.replace(/^(?:PART\s*\d+\s*[-·•–]\s*)+/i, '').trim();
    return stripped || `Part ${partNumber}`;
  }, [levelBadge, partNumber]);

  useEffect(() => {
    onIndexChange?.(currentIndex);
  }, [currentIndex, onIndexChange]);

  // 2. Gemini AI Practice Grading State
  const [isAiGradingModalOpen, setIsAiGradingModalOpen] = useState(false);
  const [isAiGradingLoading, setIsAiGradingLoading] = useState(false);
  const [aiGradingReport, setAiGradingReport] = useState<any | null>(null);
  const [isMobileSettingsOpen, setIsMobileSettingsOpen] = useState(false);
  const [isDesktopOptionsOpen, setIsDesktopOptionsOpen] = useState(false);
  const desktopOptionsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isDesktopOptionsOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (desktopOptionsRef.current && !desktopOptionsRef.current.contains(e.target as Node)) {
        setIsDesktopOptionsOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsDesktopOptionsOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [isDesktopOptionsOpen]);
  const [isAudioSettingsOpen, setIsAudioSettingsOpen] = useState(false);
  const [mobileReadingTab, setMobileReadingTab] = useState<'passage' | 'questions'>('passage');
  const [selectedDocIndex, setSelectedDocIndex] = useState<number | 'all'>('all');

  useEffect(() => {
    setMobileReadingTab('passage');
    setSelectedDocIndex('all');
    if (!questions || questions.length === 0) return;
    for (let i = currentIndex; i <= Math.min(currentIndex + 4, questions.length - 1); i++) {
      const q = questions[i];
      if (q?.image_url) {
        preloadQuestionImage(q.image_url);
      }
    }
  }, [currentIndex, questions]);

  const _handleRunAiGrading = async () => {
    setIsAiGradingLoading(true);
    setIsAiGradingModalOpen(true);
    try {
      let allQuestionsToGrade = questions;
      if (isPassageMode && effectivePassages.length > 0) {
        allQuestionsToGrade = effectivePassages.flatMap((p: any) => p.questions || []);
      }
      const answersPayload = allQuestionsToGrade.map((q: any, idx: number) => {
        const qKey = String(q.id || q.question_number || (idx + 1));
        const userSel = userAnswers[qKey] || userAnswers[String(q.id)] || userAnswers[String(q.question_number)] || '';
        const corr = q.correct_option || getEffectiveCorrectAnswer(q, idx) || '';
        const isCorr = userSel ? String(userSel).trim().toUpperCase() === String(corr).trim().toUpperCase() : false;
        return {
          question_number: q.question_number || idx + 1,
          question_text: q.question_text || '',
          selected_option: userSel || '',
          correct_option: corr,
          is_correct: isCorr,
          explanation: q.explanation || ''
        };
      });
      const skillType = (Number(partNumber) <= 4) ? 'listening' : 'reading';
      const report = await api.aiGradePractice({
        skill: skillType,
        part: Number(partNumber),
        title: title || `Part ${partNumber} Practice`,
        answers: answersPayload
      });
      setAiGradingReport(report);
    } catch (err) {
      console.warn('AI Grading fallback', err);
    } finally {
      setIsAiGradingLoading(false);
    }
  };

  // In passage mode (Part 3/4/6/7), render all questions for current group!
  // In single-question mode (Part 1, 2, 5), render the single question!
  const activeQuestions = useMemo(() => {
    if (currentGroup?.questions?.length) {
      return currentGroup.questions;
    }
    const singleQ = questions[currentIndex];
    return singleQ ? [singleQ] : [];
  }, [currentGroup, questions, currentIndex]);

  const totalItems = effectiveGroups.length;
  const currentQ: Question | undefined = activeQuestions[0] || questions[currentIndex];

  const currentGroupLabel = useMemo(() => {
    if (!currentGroup) return String(currentIndex + 1);
    const pQs = currentGroup.questions || [];
    if (pQs.length > 1) {
      const firstNum = pQs[0]?.question_number;
      const lastNum = pQs[pQs.length - 1]?.question_number;
      if (firstNum != null && lastNum != null && firstNum !== lastNum) {
        return `${firstNum}–${lastNum}`;
      }
      if (firstNum != null) return String(firstNum);
    } else if (pQs.length === 1) {
      const qNum = pQs[0]?.question_number ?? currentGroup.question_number;
      if (qNum != null) return String(qNum);
    }
    return currentQ?.question_number != null ? String(currentQ.question_number) : String(currentIndex + 1);
  }, [currentGroup, currentQ, currentIndex]);

  const displayImageUrl = useMemo(() => {
    return currentGroup?.image_url || activeQuestions.find((q: any) => !!q.image_url)?.image_url || currentQ?.image_url || null;
  }, [currentGroup, activeQuestions, currentQ]);

  const groupBadgeType = useMemo(() => {
    if (!isPassageMode || activeQuestions.length === 0) return null;
    return getPassageGroupType(currentPassage, activeQuestions, partNumber, cleanHeaderTitle);
  }, [isPassageMode, currentPassage, activeQuestions, partNumber, cleanHeaderTitle]);

  // Hydrate user answers and submitted groups from saved progress so returning to the room restores answers & status
  const [userAnswers, setUserAnswers] = useState<Record<string, string>>(() => {
    try {
      const saved = practiceProgressStore.getLevelData(activeLevelKey)?.answeredQuestions || {};
      const answers: Record<string, string> = {};
      Object.entries(saved).forEach(([qId, val]) => {
        if (val && val.choice) {
          answers[String(qId)] = val.choice;
        }
      });
      return answers;
    } catch {
      return {};
    }
  });

  const [submittedGroups, setSubmittedGroups] = useState<Record<string, boolean>>(() => {
    try {
      const saved = practiceProgressStore.getLevelData(activeLevelKey)?.answeredQuestions || {};
      const groups: Record<string, boolean> = {};
      if (isPassageMode && effectivePassages.length > 0) {
        effectivePassages.forEach((p: any, pIdx: number) => {
          const pQs = p.questions || [];
          if (pQs.length > 0 && pQs.every((q: any) => Boolean(saved[String(q.id || q.question_number)]))) {
            groups[`passage_${pIdx}`] = true;
          }
        });
      }
      return groups;
    } catch {
      return {};
    }
  });
  const [savedBookmarks, setSavedBookmarks] = useState<QuestionBookmark[]>(() =>
    questionBookmarkService.getAll(user?.id)
  );
  const [flaggedItems, setFlaggedItems] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(questionBookmarkService.getAll(user?.id).map((item) => [item.questionId, true]))
  );
  const draftKey = studyDraftKey('practice', user?.id, `${activeLevelKey}:${questions[0]?.id ?? ''}:${questions.length}`);
  const [recovery, setRecovery] = useState<PracticeDraft | null>(() => readStudyDraft<PracticeDraft>(draftKey));
  const [pendingSingles, setPendingSingles] = useState<Record<string, string>>({});
  const [pendingGroup, setPendingGroup] = useState<number | null>(null);
  const [draftChanged, setDraftChanged] = useState(false);
  const [draftSaved, setDraftSaved] = useState(true);
  const offline = useStudyConnectivity(draftChanged && !recovery);
  const [resumeSync, setResumeSync] = useState(0);

  useLayoutEffect(() => {
    if (recovery || !draftChanged || !questions.length) return;
    const allRecorded = questions.every(question => Boolean(userAnswers[String(question.id || question.question_number)]))
      && (!isPassageMode || effectivePassages.every((_, index) => submittedGroups[`passage_${index}`]));
    if (allRecorded && !Object.keys(pendingSingles).length && pendingGroup === null) {
      clearStudyDraft(draftKey);
      return;
    }
    const draft: PracticeDraft = {
      answers: userAnswers, flaggedQuestions: flaggedItems, currentQuestionIndex: currentIndex,
      submissionIds: Object.fromEntries(submissionIds.current), pendingSingles, pendingGroup, submittedGroups,
    };
    setDraftSaved(saveStudyDraft(draftKey, draft));
  }, [draftKey, recovery, draftChanged, questions, userAnswers, flaggedItems, currentIndex, pendingSingles, pendingGroup, submittedGroups, isPassageMode, effectivePassages]);

  const finishPractice = () => {
    if (!Object.keys(pendingSingles).length && pendingGroup === null) clearStudyDraft(draftKey);
    onExit();
  };

  const recoverPractice = (draft: PracticeDraft, restart: boolean) => {
    if (restart) clearStudyDraft(draftKey);
    submissionIds.current = new Map(Object.entries(restart ? {} : draft.submissionIds ?? {}));
    setUserAnswers(restart ? {} : draft.answers ?? {});
    setFlaggedItems(restart ? {} : draft.flaggedQuestions ?? {});
    setSubmittedGroups(restart ? {} : draft.submittedGroups ?? {});
    setPendingSingles(restart ? {} : draft.pendingSingles ?? {});
    setPendingGroup(restart ? null : draft.pendingGroup ?? null);
    setCurrentIndex(restart ? 0 : savedPosition(draft.pendingGroup ?? draft.currentQuestionIndex, effectiveGroups.length));
    setDraftChanged(!restart);
    setRecovery(null);
    if (!restart) setResumeSync(value => value + 1);
  };
  const [isBookmarkDrawerOpen, setIsBookmarkDrawerOpen] = useState(false);
  const [editingNoteTarget, setEditingNoteTarget] = useState<{ key: string; num: number | string } | null>(null);
  const [savedNotes, setSavedNotes] = useState<Record<string, string>>(() => {
    try {
      const data = localStorage.getItem(notesStorageKey);
      return data ? JSON.parse(data) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    const bookmarks = questionBookmarkService.getAll(user?.id);
    setSavedBookmarks(bookmarks);
    setFlaggedItems(Object.fromEntries(bookmarks.map((item) => [item.questionId, true])));
    try {
      const notesRaw = localStorage.getItem(notesStorageKey);
      setSavedNotes(notesRaw ? JSON.parse(notesRaw) : {});
    } catch {
      setSavedNotes({});
    }
  }, [user?.id, notesStorageKey]);

  const {
    settings: globalSettings,
    updateSettings: _updateSettings,
    toggleSongNgu,
    toggleDienTu,
    toggleLatTu,
    toggleAutoAdvance,
    toggleSkipIntro: _toggleSkipIntro,
    toggleSfx,
    toggleAnnotator,
    toggleMeoLamBai,
    toggleTuVung,
    toggleDanChung,
    toggleFloatingAITutor,
    toggleFloatingChat,
    toggleShowExplanation,
    setPlaybackSpeed: setGlobalPlaybackSpeed
  } = useSettings();

  const isSongNgu = globalSettings.songNgu;
  const isDictationMode = globalSettings.dienTu;
  const supportsFlipChoices = partNumber >= 5 && partNumber <= 7 && (!isDictationMode || isPassageMode);
  const isLatTu = supportsFlipChoices && globalSettings.latTu;
  const isAutoAdvance = globalSettings.autoAdvance;
  const isSkipIntro = Boolean(globalSettings.skipIntro);
  const isSfxEnabled = globalSettings.sfx;
  const isAnnotatorActive = globalSettings.annotator;
  const isMeoLamBai = Boolean(globalSettings.meoLamBai);
  const isTuVung = Boolean(globalSettings.tuVung);
  const isDanChung = Boolean(globalSettings.danChung);
  const isShowExplanation = Boolean(globalSettings.showExplanation);
  const [showClueByQuestion, setShowClueByQuestion] = useState<Record<string, boolean>>({});
  const playbackSpeed = normalizePlaybackSpeed(globalSettings.playbackSpeed, MIN_PLAYBACK_SPEED);
  const [flippedChoices, setFlippedChoices] = useState<Record<string, string[]>>({});

  useEffect(() => {
    setFlippedChoices({});
  }, [currentIndex, currentPassageIndex, isLatTu]);
  const [dictationInputs, setDictationInputs] = useState<Record<string, string>>({});
  const [activeDictationSegment, setActiveDictationSegment] = useState<number | null>(null);
  const [aiExplainLoadingMap, setAiExplainLoadingMap] = useState<Record<string, boolean>>({});
  const [aiExplainResultMap, setAiExplainResultMap] = useState<Record<string, string>>({});
  const [aiExplainMetaMap, setAiExplainMetaMap] = useState<Record<string, { ai_used?: boolean; fallback?: boolean; provider?: string; model?: string; error?: string }>>({});
  const [aiExplainErrorMap, setAiExplainErrorMap] = useState<Record<string, string>>({});
  const [aiTutorFollowupInput, setAiTutorFollowupInput] = useState<string>('');
  const [aiTutorFollowupAnswerMap, setAiTutorFollowupAnswerMap] = useState<Record<string, string>>({});
  const [aiTutorFollowupLoading, setAiTutorFollowupLoading] = useState<boolean>(false);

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
      const boldText = lineText.slice(start + 2, end);
      nodes.push(
        <strong key={keyIdx++} className="font-bold text-slate-900 dark:text-white">
          {boldText}
        </strong>
      );
      pos = end + 2;
    }
    return nodes;
  };

  const renderSafeAiExplanation = (rawText: string) => {
    const lines = String(rawText || '').split(/\r?\n/);
    return (
      <div className="space-y-2 text-xs sm:text-[13px] leading-relaxed text-slate-700 dark:text-slate-200">
        {lines.map((rawLine, idx) => {
          const line = rawLine.trim();
          if (!line) return <div key={idx} className="h-1" />;
          if (/^#{1,4}\s+/.test(line)) {
            const heading = line.replace(/^#{1,4}\s+/, '').replace(/\*\*/g, '');
            return (
              <div key={idx} className="font-bold text-[#1E3A8A] dark:text-indigo-300 pt-1.5 border-b border-slate-200/70 dark:border-slate-700/70 pb-1">
                {heading}
              </div>
            );
          }
          if (/^[-•*]\s+/.test(line)) {
            return (
              <div key={idx} className="flex items-start gap-2 pl-1">
                <span className="text-violet-600 dark:text-violet-400 font-bold mt-0.5">•</span>
                <span className="flex-1">{renderInlineBold(line.replace(/^[-•*]\s+/, ''))}</span>
              </div>
            );
          }
          if (/^\d+\.\s+/.test(line)) {
            return (
              <div key={idx} className="font-semibold text-slate-900 dark:text-slate-100 pt-1">
                {renderInlineBold(line)}
              </div>
            );
          }
          return <p key={idx}>{renderInlineBold(line)}</p>;
        })}
      </div>
    );
  };

  const handleExplainWithAi = async (
    qTarget: Question,
    options?: { forceRefresh?: boolean; userQuestion?: string }
  ) => {
    const qKey = String(qTarget.id || qTarget.question_number);
    const isFollowup = Boolean(options?.userQuestion?.trim());
    if (isFollowup) {
      setAiTutorFollowupLoading(true);
    } else {
      setAiExplainLoadingMap((prev) => ({ ...prev, [qKey]: true }));
      setAiExplainErrorMap((prev) => ({ ...prev, [qKey]: '' }));
    }
    try {
      const userSel = userAnswers[qKey] || '';
      const optsObj: Record<string, string> = {
        A: qTarget.option_a || (qTarget.options as any)?.A || '',
        B: qTarget.option_b || (qTarget.options as any)?.B || '',
        C: qTarget.option_c || (qTarget.options as any)?.C || '',
        D: partNumber === 2 ? '' : (qTarget.option_d || (qTarget.options as any)?.D || '')
      };
      const combinedPassage =
        ((currentPassage as any)?.passages || []).filter(Boolean).join('\n\n') ||
        (currentPassage as any)?.passage_text ||
        (qTarget as any)?.passage_text ||
        '';
      const res = await api.explainQuestionWithAI({
        part: Number(partNumber) || 5,
        question_number: Number(qTarget.question_number) || 1,
        question_id: String(qTarget.id || (qTarget as any).source_question_id || qKey),
        question_text: qTarget.question_text || '',
        options: optsObj,
        correct_answer: getEffectiveCorrectAnswer(qTarget),
        selected_option: userSel,
        passage_text: combinedPassage,
        transcript: qTarget.transcript || currentFullText || '',
        explanation: qTarget.explanation || '',
        user_question: options?.userQuestion?.trim() || undefined,
        force_refresh: options?.forceRefresh || false
      });
      if (res && res.ai_used === false) {
        const failMsg = res.error || res.explanation || 'AI Pool chưa phản hồi. Vui lòng kiểm tra API key trong Admin → Cấu hình AI rồi thử lại.';
        if (isFollowup) {
          showNotification(failMsg);
        } else {
          setAiExplainMetaMap((prev) => ({
            ...prev,
            [qKey]: {
              ai_used: false,
              fallback: res.fallback,
              provider: res.provider,
              model: res.model,
              error: res.error
            }
          }));
          setAiExplainResultMap((prev) => {
            if (!prev[qKey]) return prev;
            const next = { ...prev };
            delete next[qKey];
            return next;
          });
          setAiExplainErrorMap((prev) => ({ ...prev, [qKey]: failMsg }));
        }
      } else if (res && res.explanation) {
        if (isFollowup) {
          setAiTutorFollowupAnswerMap((prev) => ({ ...prev, [qKey]: res.explanation }));
          setAiTutorFollowupInput('');
        } else {
          setAiExplainResultMap((prev) => ({ ...prev, [qKey]: res.explanation }));
          setAiExplainMetaMap((prev) => ({
            ...prev,
            [qKey]: {
              ai_used: res.ai_used,
              fallback: res.fallback,
              provider: res.provider,
              model: res.model,
              error: res.error
            }
          }));
        }
      } else {
        const emptyMsg = 'AI chưa trả về nội dung giải thích. Vui lòng thử lại!';
        if (isFollowup) {
          showNotification(emptyMsg);
        } else {
          setAiExplainErrorMap((prev) => ({ ...prev, [qKey]: emptyMsg }));
        }
      }
    } catch (err: any) {
      console.warn('AI Explain Error', err);
      const errMsg = err?.message || 'Không thể tải giải thích AI lúc này. Vui lòng thử lại!';
      if (isFollowup) {
        showNotification(errMsg);
      } else {
        setAiExplainErrorMap((prev) => ({ ...prev, [qKey]: errMsg }));
        showNotification(errMsg);
      }
    } finally {
      if (isFollowup) {
        setAiTutorFollowupLoading(false);
      } else {
        setAiExplainLoadingMap((prev) => ({ ...prev, [qKey]: false }));
      }
    }
  };
  const [dictationResults, setDictationResults] = useState<Record<string, DictationResult>>({});

  const handleCheckDictation = (qTarget: Question) => {
    const qKey = String(qTarget.id || qTarget.question_number || (currentIndex + 1));
    const userText = (dictationInputs[qKey] || '').trim();
    if (!userText) {
      showNotification('Vui lòng gõ ít nhất 1 từ bạn nghe được trước khi kiểm tra!');
      return;
    }

    const targetSentence = buildDictationTarget(qTarget, partNumber);
    if (!targetSentence) {
      showNotification('Chưa có nội dung transcript để chấm câu này.');
      return;
    }
    // Dictation must compare against the audio transcript when available. For Part 1/2
    // the canonical spoken answer is stored as the correct option when no transcript exists.
    // The target includes every spoken option for Part 1/2, matching the full
    // dictation workflow instead of checking only the correct multiple-choice option.

    const result = computeWordDiff(targetSentence, userText);
    setDictationResults((prev) => ({ ...prev, [qKey]: result }));

    if (isSfxEnabled) {
      sfx.play(result.isMatch ? 'correct' : 'incorrect');
    }

    if (result.isMatch) {
      setXpBurstKey((k) => k + 1);
      triggerAcademicConfetti({ particleCount: 36, spread: 55, origin: { y: 0.6 } });
      showNotification(`🎉 Chính xác ${result.accuracy}%! Bạn chép chính tả rất tốt!`);
    } else {
      showNotification(`Độ chính xác: ${result.accuracy}%. Xem so sánh từ đúng/sai bên dưới!`);
    }
  };
  // Annotator State (Công cụ chú thích)
  const [annoTool, setAnnoTool] = useState<AnnotationTool>('cursor');
  const [annoColor, setAnnoColor] = useState<string>('#ef4444');
  const [annoWidth, setAnnoWidth] = useState<number>(3);
  const [annoShape, setAnnoShape] = useState<ShapeType>('rect');
  const [isAnnoVisible, setIsAnnoVisible] = useState<boolean>(true);

  // Derive unique context and question keys for per-question annotation persistence
  const annoContextId = useMemo(() => {
    if (shareUrl) {
      const match = shareUrl.match(/[?&]test(?:Id)?=([^&#]+)/);
      if (match) return match[1];
    }
    if (levelKey) return levelKey;
    if (title) return title.replace(/[^a-zA-Z0-9_-]/g, '_');
    return `part_${partNumber}`;
  }, [shareUrl, levelKey, title, partNumber]);

  const currentAnnoQuestionKey = useMemo(() => {
    return `part${partNumber}_q${currentQ?.id || currentQ?.question_number || currentIndex + 1}`;
  }, [partNumber, currentQ, currentIndex]);

  const {
    paths: annoPaths,
    shapes: annoShapes,
    notes: annoNotes,
    hasAnnotations,
    showSavedIndicator,
    canUndo: canUndoAnno,
    canRedo: canRedoAnno,
    addPath: addAnnoPath,
    addShape: addAnnoShape,
    addNote: addAnnoNote,
    updateNote: updateAnnoNote,
    deleteNote: deleteAnnoNote,
    deletePath: deleteAnnoPath,
    deleteShape: deleteAnnoShape,
    clearAll: clearCurrentAnno,
    undo: undoAnno,
    redo: redoAnno,
  } = useQuestionAnnotation({
    userId: user?.id,
    contextId: annoContextId,
    questionKey: currentAnnoQuestionKey,
    enabled: isAnnotatorActive,
  });

  // Translations cache for Song ngữ
  const [translationsMap, setTranslationsMap] = useState<Record<string, string>>({});
  const translationsMapRef = useRef(translationsMap);
  useEffect(() => {
    translationsMapRef.current = translationsMap;
  }, [translationsMap]);

  // Pre-fetch dynamic translation if Song ngữ is enabled and option translation missing
  useEffect(() => {
    if (!isSongNgu) return;
    activeQuestions.forEach((q: Question) => {
      const questionText = String(q.question_text || '').trim();
      if (questionText && !q.vietnamese_translation && !translationsMapRef.current[questionText]) {
        api.translateLookup({ text: questionText, sentence: questionText })
          .then((res) => {
            if (res?.translation) {
              setTranslationsMap((prev) => ({ ...prev, [questionText]: res.translation }));
            }
          })
          .catch(() => {});
      }
      ['A', 'B', 'C', 'D'].forEach((letter) => {
        if (q.option_translations?.[letter]) return;
        const optProp = 'option_' + letter.toLowerCase();
        const optText = q.options?.[letter] || (q as any)?.[optProp];
        if (optText && optText.length > 3 && !translationsMapRef.current[optText]) {
          api.translateLookup({ text: optText })
            .then((res) => {
              if (res && res.translation) {
                setTranslationsMap((prev) => ({ ...prev, [optText]: res.translation }));
              }
            })
            .catch(() => {});
        }
      });
    });
  }, [isSongNgu, activeQuestions]);

  const [streak, setStreak] = useState<number>(0);
  const [xpBurstKey, setXpBurstKey] = useState<number>(0);
  const [isQuestionDrawerOpen, setIsQuestionDrawerOpen] = useState<boolean>(false);
  const [drawerFilterMode, setDrawerFilterMode] = useState<'all' | 'flagged'>('all');

  useEffect(() => {
    if (!isQuestionDrawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setIsQuestionDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isQuestionDrawerOpen]);
  const [isNotesModalOpen, setIsNotesModalOpen] = useState<boolean>(false);
  const [isVocabBasketOpen, setIsVocabBasketOpen] = useState<boolean>(false);
  const [isDictionaryOpen, setIsDictionaryOpen] = useState<boolean>(false);
  const [isAiTutorOpen, setIsAiTutorOpen] = useState<boolean>(false);
  const handleAskCommunity = (question = currentQ) => {
    if (!onNavigate || !question) return;
    const questionNumber = question.question_number || currentIndex + 1;
    const returnUrl = `${window.location.pathname}${window.location.search}`;
    const draftId = crypto.randomUUID();
    const mediaUrl = (value?: string | null) => {
      const path = value?.trim().replaceAll('\\', '/');
      if (!path || path.startsWith('//')) return undefined;
      return /^[a-z][a-z\d+.-]*:/i.test(path) || path.startsWith('/') ? path : `/${path}`;
    };
    const options: CommunityQuestionAttachment['options'] = {};
    const letters = partNumber === 2 ? ['A', 'B', 'C'] : ['A', 'B', 'C', 'D'];
    for (const [index, letter] of letters.entries()) {
      const text = question.options?.[letter] ?? (Array.isArray(question.options) ? question.options[index] : undefined)
        ?? question[`option_${letter.toLowerCase() as 'a' | 'b' | 'c' | 'd'}`];
      options[letter] = partNumber <= 2 ? '' : text || '';
    }
    const attachment: CommunityQuestionAttachment = {
      part: partNumber,
      number: questionNumber,
      prompt: partNumber <= 2 ? '' : question.question_text || '',
      passage: partNumber >= 6
        ? (currentPassage?.passages || []).join('\n\n') || currentPassage?.passage_text || question.passage_text || ''
        : '',
      options,
      audio_url: partNumber <= 4 ? mediaUrl(currentAudioUrl || currentGroup?.audio_url) : undefined,
      image_url: mediaUrl(question.image_url || displayImageUrl),
    };
    try {
      sessionStorage.setItem('toeic_community_question_draft', JSON.stringify({ draftId, attachment }));
    } catch {
      showNotification('Không lưu được câu hỏi đính kèm. Vui lòng thử lại.');
      return;
    }
    const params = new URLSearchParams({
      compose: 'question',
      part: String(partNumber),
      q: String(questionNumber),
      draft: draftId,
      return: returnUrl,
    });
    onNavigate(`/community?${params.toString()}`);
  };
  const handleOpenAiTutor = () => {
    if (!currentQ) return;
    const qKey = String(currentQ.id || currentQ.question_number);
    const prevMeta = aiExplainMetaMap[qKey];
    const alreadyLoaded = Boolean(aiExplainResultMap[qKey]) && prevMeta?.ai_used !== false;
    setIsAiTutorOpen(true);
    if (!alreadyLoaded && !aiExplainLoadingMap[qKey]) {
      void handleExplainWithAi(currentQ, {
        forceRefresh: prevMeta?.ai_used === false,
      });
    }
  };

  const [isReportModalOpen, setIsReportModalOpen] = useState<boolean>(false);
  const [reportText, setReportText] = useState<string>('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [dictSearchWord, setDictSearchWord] = useState<string>('');
  const [dictResult, setDictResult] = useState<TranslateResult | null>(null);
  const [isDictLoading, setIsDictLoading] = useState<boolean>(false);

  const currentQText = currentQ?.question_text;
  const questionKeywords = useMemo(() => {
    if (!currentQText) return [];
    const qText = currentQText.replace(/^câu\s*(hỏi)?\s*\d+[:.]?\s*/i, '');
    const tokens = qText.match(/[a-zA-Z]{3,}/g) || [];
    const stopwords = new Set([
      'the', 'and', 'for', 'with', 'that', 'this', 'from', 'what', 'when',
      'where', 'which', 'who', 'will', 'would', 'could', 'should', 'have',
      'has', 'had', 'does', 'did', 'are', 'was', 'were', 'about'
    ]);
    const words: string[] = [];
    for (const t of tokens) {
      const w = t.toLowerCase();
      if (!stopwords.has(w) && !words.includes(w)) {
        words.push(w);
      }
      if (words.length >= 6) break;
    }
    return words;
  }, [currentQText]);

  const [savedVocabs, setSavedVocabs] = useState<SavedVocabItem[]>(() => {
    try {
      const data = localStorage.getItem(savedVocabStorageKey);
      return data ? JSON.parse(data) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      const data = localStorage.getItem(savedVocabStorageKey);
      setSavedVocabs(data ? JSON.parse(data) : []);
    } catch {
      setSavedVocabs([]);
    }
  }, [savedVocabStorageKey]);

  const showNotification = (msg: string) => {
    setToastMessage(msg);
    setSafeTimeout(() => setToastMessage(null), 2500);
  };

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const passageContainerRef = useRef<HTMLDivElement>(null);
  const transcriptContainerRef = useRef<HTMLDivElement>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [audioCurrentTime, setAudioCurrentTime] = useState<number>(0);
  const [audioDuration, setAudioDuration] = useState<number>(0);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [isAudioLooping, setIsAudioLooping] = useState<boolean>(false);

  const currentFullText = useMemo(() => {
    if (partNumber === 3 || partNumber === 4) {
      return (
        (currentPassage as any)?.transcript ||
        currentPassage?.passage_text ||
        currentQ?.transcript ||
        currentQ?.passage_text ||
        ''
      );
    }
    return currentPassage?.passage_text || currentQ?.passage_text || '';
  }, [partNumber, currentPassage, currentQ]);

  const passageBlanks = useMemo(() => {
    if (partNumber !== 6) return [];
    const text = currentPassage?.passage_text || currentQ?.passage_text || '';
    if (!text) return [];
    const matches = Array.from(text.matchAll(/(?:[-–—_]{2,}\s*)?[([{]?(\b1[34][0-9]\b)[)\]}]?/g));
    const extracted = matches.map((m: any) => m[1]);
    return Array.from(new Set(extracted));
  }, [partNumber, currentPassage, currentQ]);

  const evidenceList: EvidenceItem[] = useMemo(() => {
    if (![3, 4, 6, 7].includes(partNumber) || !activeQuestions?.length) {
      return [];
    }
    return activeQuestions
      .map((q: Question, idx: number) => {
        const qNum = q.question_number || idx + 1;
        const res = extractEvidenceFromQuestion(q, currentFullText);
        return {
          qNum,
          text: res.text,
          translation: res.translation,
          paraphrase: res.paraphrase
        };
      })
      .filter((item: EvidenceItem) => Boolean(item.text && item.text.trim().length > 0));
  }, [partNumber, activeQuestions, currentFullText]);

  const evidenceByQNum = useMemo(() => {
    const map = new Map<string | number, EvidenceItem>();
    evidenceList.forEach((ev) => {
      map.set(String(ev.qNum), ev);
      map.set(Number(ev.qNum), ev);
    });
    return map;
  }, [evidenceList]);

  const scrollToEvidence = (qNum: number | string) => {
    const el = document.getElementById(`evidence-clue-${qNum}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.add('ring-4', 'ring-amber-400', 'bg-amber-200', 'scale-[1.02]');
      setSafeTimeout(() => {
        el.classList.remove('ring-4', 'ring-amber-400', 'bg-amber-200', 'scale-[1.02]');
      }, 2500);
    } else {
      showNotification(`Đoạn dẫn chứng cho Câu ${qNum} đã được hiển thị trong bài.`);
    }
  };

  const scrollToQuestion = (qNum: number | string) => {
    const el = document.getElementById(`question-card-${qNum}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      el.classList.add('ring-2', 'ring-amber-400', 'bg-amber-50/50');
      setSafeTimeout(() => {
        el.classList.remove('ring-2', 'ring-amber-400', 'bg-amber-50/50');
      }, 2500);
    }
  };

  const handleLocateEvidence = (qNum: number | string) => {
    if (!isDanChung) {
      if (!isVipUser) {
        showNotification('👑 Tính năng Dẫn chứng chỉ dành riêng cho Gói VIP Pro. Nâng cấp VIP để sử dụng!');
        return;
      }
      toggleDanChung();
      setSafeTimeout(() => {
        scrollToEvidence(qNum);
      }, 100);
    } else {
      scrollToEvidence(qNum);
    }
  };

  const handlePassageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = (e.target as HTMLElement).closest('[data-evidence-q]');
    if (target) {
      const qNum = target.getAttribute('data-evidence-q');
      if (qNum) {
        scrollToQuestion(qNum);
      }
    }
  };

  const currentAudioUrl = useMemo(() => {
    if (isPassageMode) {
      return currentPassage?.audio_url || activeQuestions[0]?.audio_url || null;
    }
    return currentPassage?.audio_url || currentQ?.audio_url || null;
  }, [isPassageMode, currentPassage, activeQuestions, currentQ]);

  const handleTogglePlay = useCallback(() => {
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
    } else {
      audioRef.current.play().then(() => setIsPlaying(true)).catch(() => {});
    }
  }, [isPlaying]);

  // Skip intro duration calculation based on Part (calibrated against authentic ETS TOEIC audio)
  const skipIntroSeconds = useMemo(() => {
    return calculateSkipIntroSeconds({
      part: partNumber,
      audioUrl: currentAudioUrl || undefined,
      duration: audioDuration,
      questionNumber: currentQ?.question_number,
      skipIntroSecondsPart2: globalSettings?.skipIntroSecondsPart2,
    });
  }, [partNumber, currentAudioUrl, audioDuration, currentQ?.question_number, globalSettings?.skipIntroSecondsPart2]);

  const currentDictationSegments = useMemo(
    () => splitDictationSegments(buildDictationTarget(currentQ, partNumber)),
    [currentQ, partNumber]
  );

  useEffect(() => {
    setActiveDictationSegment(null);
  }, [currentIndex, currentPassageIndex]);

  const handleReplayDictationSegment = (segmentIndex: number, segmentCount: number) => {
    const audio = audioRef.current;
    if (!audio || !currentAudioUrl || segmentCount < 2) return;
    const totalDuration = audioDuration || audio.duration;
    if (!Number.isFinite(totalDuration) || totalDuration <= 0) return;
    const segmentStart = isSkipIntro ? Math.min(skipIntroSeconds, totalDuration) : 0;
    const segmentDuration = Math.max(0, totalDuration - segmentStart) / segmentCount;
    audio.currentTime = segmentStart + segmentDuration * segmentIndex;
    audio.playbackRate = playbackSpeed;
    setActiveDictationSegment(segmentIndex);
    audio.play().then(() => setIsPlaying(true)).catch(() => setActiveDictationSegment(null));
  };

  const handleSkipIntro = useCallback(() => {
    if (!audioRef.current || skipIntroSeconds <= 0) return;
    const target = skipIntroSeconds;
    audioRef.current.currentTime = target;
    setAudioCurrentTime(target);
    showNotification(`Đã bỏ qua ${skipIntroSeconds}s mở đầu`);
  }, [skipIntroSeconds]);

  const handleRewind = useCallback((seconds: number) => {
    if (!audioRef.current) return;
    audioRef.current.currentTime = Math.max(0, audioRef.current.currentTime - seconds);
    setAudioCurrentTime(audioRef.current.currentTime);
  }, []);

  const handleSpeedChange = useCallback((speed: number) => {
    setGlobalPlaybackSpeed(speed);
    if (audioRef.current) {
      audioRef.current.playbackRate = speed;
    }
  }, [setGlobalPlaybackSpeed]);

  const handleSeek = useCallback((percent: number) => {
    if (!audioRef.current || !audioDuration) return;
    const target = percent * audioDuration;
    audioRef.current.currentTime = target;
    setAudioCurrentTime(target);
  }, [audioDuration]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackSpeed;
      audioRef.current.loop = isAudioLooping;
    }
  }, [playbackSpeed, currentAudioUrl]);

  useEffect(() => {
    const startSeek = (isSkipIntro && skipIntroSeconds > 0) ? skipIntroSeconds : 0;
    setAudioCurrentTime(startSeek);
    if (audioRef.current) {
      audioRef.current.currentTime = startSeek;
      if (currentAudioUrl) {
        audioRef.current.play().then(() => setIsPlaying(true)).catch(() => {
          setIsPlaying(false);
        });
      } else {
        setIsPlaying(false);
      }
    }
  }, [currentIndex, currentPassageIndex, currentAudioUrl, isSkipIntro, skipIntroSeconds]);

  const stats = useMemo(() => {
    let correct = 0;
    let incorrect = 0;
    let totalQs = 0;

    if (isPassageMode) {
      effectivePassages.forEach((p) => {
        (p.questions || []).forEach((q: Question) => {
          totalQs++;
          const qKey = String(q.id || q.question_number);
          const ans = userAnswers[qKey];
          const effCorr = getEffectiveCorrectAnswer(q);
          if (ans && effCorr) {
            if (ans.toUpperCase() === effCorr) {
              correct++;
            } else {
              incorrect++;
            }
          }
        });
      });
    } else {
      totalQs = mergedQuestions.length;
      mergedQuestions.forEach((q, idx) => {
        const qKey = String(q.id || q.question_number || idx + 1);
        const ans = userAnswers[qKey];
        const effCorr = getEffectiveCorrectAnswer(q, idx);
        if (ans && effCorr) {
          if (ans.toUpperCase() === effCorr) {
            correct++;
          } else {
            incorrect++;
          }
        }
      });
    }

    const unanswered = Math.max(0, totalQs - (correct + incorrect));
    return { correct, incorrect, unanswered, totalQs };
  }, [isPassageMode, effectivePassages, mergedQuestions, userAnswers, getEffectiveCorrectAnswer]);

  const buildAttempt = useCallback((question: Question, key: string, selected: string, correct: string) => {
    if (!submissionIds.current.has(key)) submissionIds.current.set(key, createClientAttemptId());
    const part = Number(question.part || partNumber);
    return {
      question_id: String(question.id || key),
      question_number: question.question_number,
      part,
      section: part <= 4 ? 'listening' : 'reading',
      topic: question.topic || question.question_type || question.photo_type || '',
      question_text: question.question_text,
      selected_option: selected,
      correct_option: correct,
      is_correct: selected.toUpperCase() === correct,
      time_spent_sec: 25,
      client_attempt_id: submissionIds.current.get(key),
    };
  }, [partNumber]);

  const handleSelectOption = useCallback(async (qTarget: Question, chosenLetter: string, retry = false) => {
    const qKey = String(qTarget.id || qTarget.question_number || (currentIndex + 1));
    if (isPassageMode && Boolean(submittedGroups["passage_" + currentPassageIndex])) return;
    if (isPassageMode && pendingGroup === currentPassageIndex) return;
    if (!isPassageMode && ((!retry && userAnswers[qKey]) || gradingInFlightRef.current.has(qKey))) return;

    if (!retry && isLatTu && userAnswers[qKey] !== chosenLetter && !flippedChoices[qKey]?.includes(chosenLetter)) {
      setFlippedChoices((prev) => ({ ...prev, [qKey]: [...(prev[qKey] ?? []), chosenLetter] }));
      return;
    }

    // In passage mode, allow freely selecting/changing options before submitting!
    setUserAnswers((prev) => ({ ...prev, [qKey]: chosenLetter }));
    setDraftChanged(true);

    // Only immediately grade & chime in single-question mode (Part 1, 2, 5)
    if (!isPassageMode) {
      if (!submissionIds.current.has(qKey)) submissionIds.current.set(qKey, createClientAttemptId());
      setPendingSingles(previous => ({ ...previous, [qKey]: chosenLetter }));
      if (!navigator.onLine) return;
      let correctLetter = getEffectiveCorrectAnswer(qTarget);
      if (!correctLetter && onGradeAnswers) {
        gradingInFlightRef.current.add(qKey);
        try {
          const results = await onGradeAnswers({ [qKey]: chosenLetter }, [qTarget]);
          const graded = results?.[qKey] || results?.[String(qTarget.id || '')] || results?.[String(qTarget.question_number || '')];
          if (graded && graded.correct_answer) {
            correctLetter = String(graded.correct_answer).trim().toUpperCase();
            setGradedQuestionMap((prev) => ({ ...prev, [qKey]: graded }));
          }
        } catch {
          correctLetter = '';
        } finally {
          gradingInFlightRef.current.delete(qKey);
        }
      }

      if (!correctLetter) {
        showNotification('Không thể kiểm tra đáp án từ máy chủ. Vui lòng thử lại!');
        return;
      }

      const isCorrect = chosenLetter.toUpperCase() === correctLetter;
      if (user?.id) {
        gradingInFlightRef.current.add(qKey);
        try {
          const result = await api.recordQuestionAttempt(buildAttempt(qTarget, qKey, chosenLetter, correctLetter));
          if (result.status !== 'success') throw new Error('Lượt làm bài chưa được lưu.');
        } catch {
          showNotification('Không thể lưu đáp án. Vui lòng thử lại!');
          return;
        } finally {
          gradingInFlightRef.current.delete(qKey);
        }
      }

      setPendingSingles(previous => {
        const next = { ...previous };
        delete next[qKey];
        return next;
      });

      if (isSfxEnabled) {
        sfx.play(isCorrect ? 'correct' : 'incorrect');
      }

      const activeLevelKey = levelKey || (levelBadge?.match(/Level \d+/i) ? `part${partNumber}_${levelBadge.match(/Level \d+/i)?.[0]}` : `part${partNumber}_Level 1`);
      practiceProgressStore.recordAnswer(
        activeLevelKey,
        String(qTarget.id || qKey),
        chosenLetter,
        isCorrect,
        questions.length,
        false
      );

      if (isCorrect) {
        setXpBurstKey((k) => k + 1);
        historyStore.markQuestionCorrect(qTarget.id || qKey, {
          questionNumber: qTarget.question_number,
          part: partNumber,
          section: partNumber <= 4 ? 'listening' : 'reading',
          topic: qTarget.topic || qTarget.question_type || qTarget.photo_type || '',
          questionText: qTarget.question_text,
          selectedOption: chosenLetter,
          correctOption: correctLetter,
          timeSpentSec: 25
        }, false);
        setStreak((prev) => {
          const nextStreak = prev + 1;
          if (nextStreak > 0 && nextStreak % 5 === 0) {
            triggerAcademicConfetti({ particleCount: 40, spread: 60, origin: { y: 0.6 } });
            showNotification(`🔥 Chuỗi ${nextStreak} câu trả lời đúng liên tiếp!`);
          }
          return nextStreak;
        });
      } else {
        historyStore.markQuestionIncorrect(qTarget.id || qKey, {
          questionNumber: qTarget.question_number,
          part: partNumber,
          section: partNumber <= 4 ? 'listening' : 'reading',
          topic: qTarget.topic || qTarget.question_type || qTarget.photo_type || '',
          questionText: qTarget.question_text,
          selectedOption: chosenLetter,
          correctOption: correctLetter,
          timeSpentSec: 25
        }, false);
        setStreak(0);
      }

      if (isAutoAdvance) {
        setSafeTimeout(() => {
          const answeredIds = new Set(practiceProgressStore.getAnsweredQuestionIds(partNumber));
          const isDone = (q: any) => [q?.id, q?.question_number, q?.source_question_id]
            .filter((value) => value != null && String(value).trim() !== '')
            .map(String)
            .some((key) => Boolean(userAnswers[key]) || answeredIds.has(key));
          const nextIndex = effectiveGroups.findIndex((group: any, index: number) =>
            index > currentIndex && !(group.questions || []).every((q: any) => isDone(q))
          );
          if (nextIndex >= 0) setCurrentIndex(nextIndex);
        }, 1400);
      }
    }
  }, [user, userAnswers, isLatTu, flippedChoices, isSfxEnabled, isAutoAdvance, isPassageMode, submittedGroups, currentPassageIndex, currentIndex, questions.length, totalItems, levelKey, partNumber, levelBadge, effectiveGroups, getEffectiveCorrectAnswer, onGradeAnswers, buildAttempt, pendingGroup]);

  const handlePrevQuestion = useCallback(() => {
    setDraftChanged(true);
    if (currentIndex > 0) setCurrentIndex((prev) => prev - 1);
  }, [currentIndex]);

  const handleNextQuestion = useCallback(() => {
    setDraftChanged(true);
    const answeredIds = new Set(practiceProgressStore.getAnsweredQuestionIds(partNumber));
    const isDone = (q: any) => [q?.id, q?.question_number, q?.source_question_id]
      .filter((value) => value != null && String(value).trim() !== '')
      .map(String)
      .some((key) => Boolean(userAnswers[key]) || answeredIds.has(key));
    const nextIndex = effectiveGroups.findIndex((group: any, index: number) =>
      index > currentIndex && !(group.questions || []).every((q: any) => isDone(q))
    );
    if (nextIndex >= 0) setCurrentIndex(nextIndex);
  }, [currentIndex, effectiveGroups, partNumber, userAnswers]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || (e.target as HTMLElement)?.isContentEditable) {
        return;
      }
      if (tag === 'button' && (e.key === 'Enter' || e.code === 'Space')) return;

      if (e.code === 'Space' || (e.ctrlKey && e.code === 'KeyP')) {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.code === 'KeyR' || (e.shiftKey && (e.code === 'ArrowLeft' || e.key === 'ArrowLeft'))) {
        e.preventDefault();
        handleRewind(3);
      } else if (
        e.code === 'ArrowLeft' ||
        e.key === 'ArrowLeft' ||
        e.key === 'PageUp' ||
        (e.key === 'Backspace' && !isNotesModalOpen && !isDictionaryOpen && !isReportModalOpen && !isAiTutorOpen && !isAiGradingModalOpen) ||
        (e.shiftKey && e.key === 'Enter') ||
        (!e.ctrlKey && !e.altKey && !e.metaKey && (e.key === 'p' || e.key === 'P' || e.code === 'KeyP'))
      ) {
        e.preventDefault();
        handlePrevQuestion();
      } else if (
        e.code === 'ArrowRight' ||
        e.key === 'ArrowRight' ||
        e.key === 'PageDown' ||
        (!e.shiftKey && (e.key === 'Enter' || e.code === 'Enter' || e.code === 'NumpadEnter')) ||
        (!e.ctrlKey && !e.altKey && !e.metaKey && (e.key === 'n' || e.key === 'N' || e.code === 'KeyN'))
      ) {
        e.preventDefault();
        handleNextQuestion();
      } else if (['Digit1', 'KeyA'].includes(e.code) || (!e.ctrlKey && !e.altKey && !e.metaKey && ['1', 'a', 'A'].includes(e.key))) {
        if (currentQ) handleSelectOption(currentQ, 'A');
      } else if (['Digit2', 'KeyB'].includes(e.code) || (!e.ctrlKey && !e.altKey && !e.metaKey && ['2', 'b', 'B'].includes(e.key))) {
        if (currentQ) handleSelectOption(currentQ, 'B');
      } else if (['Digit3', 'KeyC'].includes(e.code) || (!e.ctrlKey && !e.altKey && !e.metaKey && ['3', 'c', 'C'].includes(e.key))) {
        if (currentQ) handleSelectOption(currentQ, 'C');
      } else if (['Digit4', 'KeyD'].includes(e.code) || (!e.ctrlKey && !e.altKey && !e.metaKey && ['4', 'd', 'D'].includes(e.key))) {
        if (currentQ && partNumber !== 2) handleSelectOption(currentQ, 'D');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleTogglePlay, handleRewind, handlePrevQuestion, handleNextQuestion, isNotesModalOpen, isDictionaryOpen, isReportModalOpen, isAiTutorOpen, isAiGradingModalOpen, currentQ, partNumber, handleSelectOption]);


  const renderAudioPlayer = (compact = false) => {
    if (partNumber > 4) return null;

    const settingsToggleBtn = (
      <button
        type="button"
        onClick={() => setIsAudioSettingsOpen((prev) => !prev)}
        aria-expanded={isAudioSettingsOpen}
        aria-label="Cài đặt âm thanh"
        data-testid="audio-settings-toggle"
        className={`min-h-9 px-2 rounded-lg border text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
          isAudioSettingsOpen || Math.abs(playbackSpeed - 1) > 0.01 || isSkipIntro
            ? 'bg-[#EEF2FF] text-[#1E3A8A] border-[#1E3A8A]/30 dark:bg-indigo-950/60 dark:text-indigo-200 dark:border-indigo-700'
            : 'bg-[#FAF9F6] hover:bg-slate-100 text-slate-600 border-[#E7E5E4] dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
        }`}
        title="Cài đặt tốc độ phát & bỏ qua intro"
      >
        <Settings className="w-3.5 h-3.5 shrink-0" />
        {Math.abs(playbackSpeed - 1) > 0.01 && (
          <span className="font-mono tabular-nums">{playbackSpeed.toFixed(1)}x</span>
        )}
      </button>
    );

    return (
      <div
        data-testid={compact ? 'custom-audio-player-compact' : 'custom-audio-player'}
        className={`${compact ? '' : 'pt-2.5 border-t border-slate-100 dark:border-slate-800'} shrink-0 space-y-2`}
      >
        <CustomAudioPlayer
          testId=""
          compact={compact}
          enableKeyboardShortcuts={false}
          isPlaying={isPlaying}
          currentTime={audioCurrentTime}
          duration={audioDuration || 20}
          playbackSpeed={playbackSpeed}
          isLooping={isAudioLooping}
          isMuted={isMuted}
          onTogglePlay={handleTogglePlay}
          onSeek={(val, isRatio) => handleSeek(isRatio ? val : val / (audioDuration || 20))}
          onRewind={handleRewind}
          onForward={(sec) => {
            if (!audioRef.current) return;
            const dur =
              Number.isFinite(audioRef.current.duration) && audioRef.current.duration > 0
                ? audioRef.current.duration
                : audioDuration || 9999;
            const next = Math.min(dur, audioRef.current.currentTime + sec);
            audioRef.current.currentTime = next;
            setAudioCurrentTime(next);
          }}
          onSpeedChange={handleSpeedChange}
          onToggleLoop={() => {
            setIsAudioLooping((prev) => {
              const next = !prev;
              if (audioRef.current) audioRef.current.loop = next;
              return next;
            });
          }}
          onToggleMute={() => {
            if (audioRef.current) {
              audioRef.current.muted = !isMuted;
              setIsMuted(!isMuted);
            }
          }}
          extraRightControls={settingsToggleBtn}
        />

        {/* Collapsible Audio Settings Panel: Speed & Skip Intro (hidden in browser until toggled) */}
        <div
          data-testid="audio-settings-panel"
          className={
            isAudioSettingsOpen
              ? 'mt-2 p-2.5 sm:p-3 rounded-xl bg-white dark:bg-[#131C31] border border-[#E7E5E4] dark:border-slate-700 shadow-xs space-y-2.5'
              : 'hidden'
          }
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
              Bỏ qua mở đầu (Intro)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleSkipIntro}
                className="px-2.5 py-1 rounded-lg font-bold text-[11px] flex items-center gap-1 transition-colors cursor-pointer border bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700 whitespace-nowrap"
                title={`Bỏ qua đoạn đọc intro (${skipIntroSeconds}s)`}
              >
                <FastForward className="w-3 h-3 shrink-0" />
                <span>Bỏ intro ({skipIntroSeconds}s)</span>
              </button>
              <button
                type="button"
                onClick={_toggleSkipIntro}
                aria-pressed={isSkipIntro}
                className={`px-2.5 py-1 rounded-lg font-bold text-[11px] transition-colors cursor-pointer border whitespace-nowrap ${
                  isSkipIntro
                    ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                }`}
                title="Tự động bỏ qua intro khi chuyển câu"
              >
                {isSkipIntro ? 'Tự động: Bật' : 'Tự động: Tắt'}
              </button>
            </div>
          </div>

          <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800">
            <PlaybackSpeedControl value={playbackSpeed} onChange={handleSpeedChange} className="sm:w-full" />
          </div>
        </div>

        {/* Keyboard Shortcuts Hint Row: Desktop only */}
        {!compact && (
          <div className="hidden md:flex flex-wrap items-center justify-between text-[11px] text-slate-400 pt-1.5 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-3 flex-wrap">
              <span><kbd className="px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 font-mono text-[10px] border border-slate-200 font-bold">Space</kbd> Phát/Dừng</span>
              <span><kbd className="px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 font-mono text-[10px] border border-slate-200 font-bold">Shift</kbd> Tua lại 3s</span>
              <span><kbd className="px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 font-mono text-[10px] border border-slate-200 font-bold">{partNumber === 2 ? '1-3 / A-C' : '1-4 / A-D'}</kbd> Chọn đáp án</span>
              <span><kbd className="px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 font-mono text-[10px] border border-slate-200 font-bold">Enter</kbd> Tiếp theo</span>
            </div>
          </div>
        )}
      </div>
    );
  };

  const handlePronounceVocab = (word: string) => {
    if (!window.speechSynthesis || typeof SpeechSynthesisUtterance === 'undefined') {
      showNotification('Trình duyệt chưa hỗ trợ phát âm từ vựng.');
      return;
    }
    try {
      audioRef.current?.pause();
      setIsPlaying(false);
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(word.trim());
      utterance.lang = 'en-US';
      utterance.rate = 0.9;
      const voices = window.speechSynthesis.getVoices();
      const voice = voices.find(v => v.lang === 'en-US') || voices.find(v => v.lang.startsWith('en'));
      if (voice) utterance.voice = voice;
      utterance.onerror = event => {
        if (event.error !== 'canceled' && event.error !== 'interrupted') {
          showNotification('Không phát âm được từ này. Vui lòng thử lại.');
        }
      };
      notifyStudyAudioPlay('focused-practice-tts');
      window.speechSynthesis.speak(utterance);
    } catch {
      showNotification('Không phát âm được từ này. Vui lòng thử lại.');
    }
  };

  const handleSaveVocab = async (word: string, meaning: string = '', detail?: any) => {
    const clean = word.trim();
    if (!clean) return;

    const isAlreadySaved = savedVocabs.some((v) => v.word.toLowerCase() === clean.toLowerCase());
    if (!isVipUser && savedVocabs.length >= 30 && !isAlreadySaved) {
      showNotification('👑 Gói Thường giới hạn lưu tối đa 30 từ vào Giỏ từ. Nâng cấp VIP Pro để lưu không giới hạn!');
      return;
    }
    if (!clean) return;
    const exists = savedVocabs.some((v) => v.word.toLowerCase() === clean.toLowerCase());
    if (exists) {
      showNotification(`"${clean}" đã có trong Giỏ từ!`);
      return;
    }
    const meaningText = meaning || detail?.context_meaning || detail?.meaning || 'Đang cập nhật nghĩa...';
    if (user) {
      try {
        await api.addToFlashcards({
          word: clean,
          meaning: meaningText,
          ipa: detail?.ipa_us || detail?.ipa || '',
          part_of_speech: detail?.context_pos || detail?.part_of_speech || 'n',
          example: detail?.example || '',
          audio_url: detail?.audio_us || '',
          source_context: currentQ?.question_text || ''
        });
      } catch (err: any) {
        showNotification(err?.message || 'Không thể thêm từ vào Giỏ từ. Vui lòng thử lại.');
        return;
      }
    }

    const updated = [
      ...savedVocabs,
      {
        word: clean,
        meaning: meaningText,
        context: currentQ?.question_text || '',
        savedAt: new Date().toLocaleDateString('vi-VN')
      }
    ];
    setSavedVocabs(updated);
    try {
      localStorage.setItem(savedVocabStorageKey, JSON.stringify(updated));
    } catch {}

    showNotification(`Đã thêm "${clean}" vào Giỏ từ!`);
  };

  const handleRemoveVocab = (word: string) => {
    const updated = savedVocabs.filter((v) => v.word !== word);
    setSavedVocabs(updated);
    try {
      localStorage.setItem(savedVocabStorageKey, JSON.stringify(updated));
    } catch {}
  };

  const renderVocabBlock = (qItem: any, extraClassName = '') => {
    const vocabList = getQuestionVocabList(qItem);
    const isItemAnswered = Boolean(userAnswers[String(qItem?.id || qItem?.question_number)]);
    if (vocabList.length === 0 || (partNumber === 2 && !isItemAnswered)) return null;

    return isTuVung ? (
      <div className={`p-3.5 sm:p-4 bg-slate-50 rounded-lg border border-slate-200 space-y-2.5 transition-all ${extraClassName}`}>
        <div className="flex items-center justify-between">
          <h5 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
            <span>📚 Từ vựng quan trọng trong câu</span>
            <span className="text-[10px] text-slate-500 font-normal">({vocabList.length} từ)</span>
          </h5>
          <button
            type="button"
            onClick={() => {
              toggleTuVung();
              showNotification('Đã tắt hiển thị Từ vựng');
            }}
            className="text-[11px] text-slate-500 hover:text-slate-700 underline font-medium cursor-pointer"
            title="Tắt từ vựng"
          >
            Ẩn từ vựng
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          {vocabList.map((vocabItem, vIdx) => (
            <div
              key={vIdx}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white border border-slate-200 text-xs text-slate-700 shadow-2xs hover:border-blue-300 transition-colors"
            >
              <span className="font-bold text-[#1E3A8A]">{vocabItem.word}</span>
              {vocabItem.meaning && <span className="text-slate-500 text-[11px]">: {vocabItem.meaning}</span>}
              <button
                type="button"
                onClick={() => handlePronounceVocab(vocabItem.word)}
                aria-label={`Nghe phát âm ${vocabItem.word}`}
                title={`Nghe phát âm ${vocabItem.word}`}
                className="p-1 rounded-md text-blue-500 hover:text-blue-700 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-500 cursor-pointer"
              >
                <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => handleSaveVocab(vocabItem.word, vocabItem.meaning || '')}
                className="ml-1 text-slate-400 hover:text-amber-500 cursor-pointer font-bold"
                title="Lưu vào giỏ từ"
              >
                +
              </button>
            </div>
          ))}
        </div>
      </div>
    ) : (
      <div className={`flex items-center justify-between p-3 bg-slate-50 hover:bg-slate-100 rounded-lg border border-slate-200/80 transition-all text-xs ${extraClassName}`}>
        <span className="font-semibold text-slate-600 flex items-center gap-1.5">
          <span>📚</span> Từ vựng quan trọng ({vocabList.length} từ)
        </span>
        <button
          type="button"
          onClick={() => {
            toggleTuVung();
            showNotification('Đã bật hiển thị Từ vựng quan trọng');
          }}
          className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-blue-400 text-slate-700 hover:text-blue-700 font-bold text-[11px] transition-all cursor-pointer shadow-2xs flex items-center gap-1"
        >
          <BookOpen className="w-3 h-3 text-[#1E3A8A]" />
          <span>Bật từ vựng</span>
        </button>
      </div>
    );
  };

  const handleSearchDictionary = async (term?: string) => {
    const query = term || dictSearchWord;
    if (!query.trim()) return;
    setIsDictLoading(true);
    setDictResult(null);
    try {
      const res: TranslateResult = await api.translateLookup({
        text: query.trim(),
        sentence: currentQ?.question_text || ''
      });
      setDictResult(res);
    } catch {
      setDictResult({
        original_text: query.trim(),
        translation: '',
        type: 'word',
        error: 'Không thể kết nối đến máy chủ từ điển. Vui lòng thử lại.'
      });
    } finally {
      setIsDictLoading(false);
    }
  };

  const activeQKey = currentQ ? String(currentQ.id || currentQ.question_number || currentIndex + 1) : '';
  const currentAnswer = userAnswers[activeQKey];
  const isCurrentAnswered = Boolean(currentAnswer);
  const currentPassageKey = `passage_${currentPassageIndex}`;
  const isCurrentPassageSubmitted = Boolean(submittedGroups[currentPassageKey]);
  const activeQuestionsAnsweredCount = activeQuestions.filter((q: any) => {
    const qKey = String(q.id || q.question_number);
    return Boolean(userAnswers[qKey]);
  }).length;
  const _isAllActiveQuestionsAnswered = activeQuestions.length > 0 && activeQuestionsAnsweredCount === activeQuestions.length;
  const effectiveCurrentCorrect = getEffectiveCorrectAnswer(currentQ);
  const isCurrentCorrect = isCurrentAnswered && Boolean(effectiveCurrentCorrect) && currentAnswer.toUpperCase() === effectiveCurrentCorrect;
  const isCurrentWrong = isCurrentAnswered && Boolean(effectiveCurrentCorrect) && !isCurrentCorrect;

  const handleSubmitPassage = async () => {
    if (passageSavingRef.current || !activeQuestionsAnsweredCount || (pendingGroup !== null && pendingGroup !== currentPassageIndex)) return;
    activeQuestions.forEach((q: Question) => {
      const key = String(q.id || q.question_number);
      if (userAnswers[key] && !submissionIds.current.has(key)) submissionIds.current.set(key, createClientAttemptId());
    });
    setPendingGroup(currentPassageIndex);
    setDraftChanged(true);
    if (!navigator.onLine) return;
    passageSavingRef.current = true;
    try {
      const missingAnswers: Record<string, string> = {};
      activeQuestions.forEach((q: any) => {
        const qKey = String(q.id || q.question_number);
        const userChoice = userAnswers[qKey];
        if (userChoice && !getEffectiveCorrectAnswer(q)) {
          missingAnswers[qKey] = userChoice;
        }
      });

      let serverResults: Record<string, any> = {};
      if (Object.keys(missingAnswers).length > 0) {
        if (!onGradeAnswers) {
          showNotification('Không tìm thấy đáp án chuẩn để chấm nhóm câu hỏi này.');
          return;
        }
        try {
          serverResults = await onGradeAnswers(missingAnswers, activeQuestions);
          if (!serverResults || Object.keys(serverResults).length === 0) {
            showNotification('Không thể chấm đáp án từ máy chủ. Vui lòng thử lại!');
            return;
          }
          setGradedQuestionMap((prev) => ({ ...prev, ...serverResults }));
        } catch {
          showNotification('Không thể chấm đáp án từ máy chủ. Vui lòng thử lại!');
          return;
        }
      }

      const attempts = (activeQuestions as Question[]).flatMap((q) => {
        const key = String(q.id || q.question_number);
        const selected = userAnswers[key];
        if (!selected) return [];
        const graded = serverResults[key] || serverResults[String(q.id || '')] || serverResults[String(q.question_number || '')];
        const correct = String(graded?.correct_answer || getEffectiveCorrectAnswer(q) || '').trim().toUpperCase();
        return correct ? [buildAttempt(q, key, selected, correct)] : [];
      });
      if (attempts.length !== activeQuestionsAnsweredCount) {
        showNotification('Không tìm thấy đầy đủ đáp án để chấm nhóm câu hỏi này.');
        return;
      }
      if (user?.id) {
        try {
          const result = await api.recordQuestionAttempts(attempts);
          if (result.attempts.length !== attempts.length || result.attempts.some((attempt) => !attempt.id)) {
            throw new Error('Lượt làm bài chưa được lưu.');
          }
        } catch {
          showNotification('Không thể lưu bài làm. Vui lòng thử lại!');
          return;
        }
      }
      setPendingGroup(null);
      setSubmittedGroups((prev) => ({ ...prev, [currentPassageKey]: true }));
      const correctCount = attempts.filter((attempt) => attempt.is_correct).length;
      const allCorrect = correctCount === activeQuestions.length;
      const activeLevelKey = levelKey || (levelBadge?.match(/Level \d+/i) ? `part${partNumber}_${levelBadge.match(/Level \d+/i)?.[0]}` : `part${partNumber}_Level 1`);

      attempts.forEach((attempt) => {
        const meta = {
          questionNumber: attempt.question_number,
          part: attempt.part,
          section: attempt.section,
          topic: attempt.topic,
          questionText: attempt.question_text,
          selectedOption: attempt.selected_option,
          correctOption: attempt.correct_option,
        };
        if (attempt.is_correct) historyStore.markQuestionCorrect(attempt.question_id, meta, false);
        else historyStore.markQuestionIncorrect(attempt.question_id, meta, false);
        practiceProgressStore.recordAnswer(
          activeLevelKey, attempt.question_id, attempt.selected_option, attempt.is_correct, questions.length, false
        );
      });

      if (isSfxEnabled) {
        sfx.play(allCorrect ? 'correct' : 'incorrect');
      }
      if (allCorrect) {
        setXpBurstKey((k) => k + 1);
        triggerAcademicConfetti({ particleCount: 42, spread: 60, origin: { y: 0.6 } });
        showNotification(`🎉 Xuất sắc! Đúng cả ${correctCount}/${activeQuestions.length} câu!`);
      } else {
        showNotification(`Đã nộp bài! Bạn làm đúng ${correctCount}/${activeQuestions.length} câu. Hãy xem giải thích chi tiết!`);
      }
    } finally {
      passageSavingRef.current = false;
    }
  };

  const syncPractice = useRef(async () => {});
  useEffect(() => {
    syncPractice.current = async () => {
      if (recovery || !navigator.onLine) return;
      if (pendingGroup !== null) {
        if (pendingGroup !== currentPassageIndex) {
          setCurrentIndex(pendingGroup);
          return;
        }
        await handleSubmitPassage();
      }
      for (const [key, choice] of Object.entries(pendingSingles)) {
        const question = questions.find(q => String(q.id || q.question_number) === key);
        if (question) await handleSelectOption(question, choice, true);
      }
    };
  });
  useEffect(() => {
    if (!offline) void syncPractice.current();
  }, [offline, resumeSync, currentPassageIndex]);

  const renderSentenceWithBlank = (text: string) => {
    if (!text) return '';
    const parts = text.split(/(-------+|_______+|_{3,}|\.{3,})/g);
    return parts.map((part, idx) => {
      if (/^-------+|^_______+|^_{3,}|^\.{3,}/.test(part)) {
        return (
          <span
            key={idx}
            className="inline-block px-3 py-0.5 mx-1.5 rounded-lg bg-blue-100 text-blue-800 font-bold border border-blue-300 shadow-2xs"
          >
            _______
          </span>
        );
      }
      return <span key={idx}>{part}</span>;
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#F4F6F8] flex flex-col h-dvh-safe overflow-hidden">
      {recovery && <StudyDraftRecovery answered={Object.values(recovery.answers ?? {}).filter(Boolean).length} total={questions.length}
        onResume={() => recoverPractice(recovery, false)} onRestart={() => recoverPractice(recovery, true)} />}
      {offline && <StudyOfflineNotice saved={draftSaved} />}
      {!offline && (pendingGroup !== null || Object.keys(pendingSingles).length > 0) && (
        <div role="status" className="flex items-center justify-between gap-3 bg-amber-50 px-4 py-2 text-xs text-amber-950 dark:bg-amber-950 dark:text-amber-100">
          Bài làm còn đáp án chờ đồng bộ.
          <button type="button" onClick={() => void syncPractice.current()} className="font-semibold underline">Thử gửi lại</button>
        </div>
      )}
      {/* 1. TOP NAV BAR (#1E3A8A Authentic Design) */}
      <header className="bg-[#1E3A8A] text-white min-h-11 sm:min-h-13 px-2 sm:px-6 py-1 sm:py-1.5 flex flex-nowrap items-center justify-between gap-1.5 sm:gap-2 shadow-md shrink-0 z-20 select-none">
        {/* Left: Exit + Mascot */}
        <div className="flex flex-1 min-w-0 items-center gap-1.5 sm:gap-3 md:w-auto">
          <button
            type="button"
            onClick={() => {
              if (isPlaying && audioRef.current) audioRef.current.pause();
              onExit();
            }}
            className="flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1 sm:py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold text-white transition-all cursor-pointer shrink-0"
            title="Thoát khỏi phòng luyện tập"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Thoát</span>
          </button>

          <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2 pl-1.5 sm:pl-2 border-l border-white/20">
            <div className="w-5 h-5 sm:w-7 sm:h-7 rounded-md bg-amber-400 text-slate-900 flex items-center justify-center font-black text-[11px] sm:text-xs shadow-xs shrink-0">
              🦉
            </div>
            <div className="min-w-0 flex-1 font-bold text-[11px] sm:text-xs tracking-wide text-white/90 truncate sm:max-w-[280px] md:max-w-[360px]" title={cleanHeaderTitle}>
              {cleanHeaderTitle}
            </div>
            {(shareUrl || onShare) && (
              <button
                type="button"
                onClick={async () => {
                  if (onShare) {
                    onShare();
                  } else if (shareUrl) {
                    await copyTextToClipboard(shareUrl);
                  }
                  setIsCopiedShare(true);
                  setSafeTimeout(() => setIsCopiedShare(false), 2000);
                  showNotification('Đã sao chép liên kết bài luyện tập!');
                }}
                className="flex items-center gap-1 px-1.5 sm:px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white/90 border border-white/15 text-[11px] font-semibold transition-colors cursor-pointer shrink-0"
                title="Sao chép liên kết bài luyện tập"
              >
                {isCopiedShare ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Link2 className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">{isCopiedShare ? 'Đã sao chép' : 'Sao chép link'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Mobile Toolbar (Screens < md) - Single compact row */}
        <div className="flex md:hidden items-center justify-end gap-1 shrink-0">
          {/* Streak Counter */}
          <div
            className="flex items-center gap-0.5 bg-amber-500/20 text-amber-300 border border-amber-400/30 px-1.5 py-1 rounded-lg text-[11px] font-bold shrink-0"
            title="Số câu đúng liên tiếp"
          >
            <Zap className="w-3 h-3 text-amber-400 fill-amber-400 shrink-0" />
            <span>{streak}</span>
          </div>

          {/* Cài đặt Quick Settings button */}
          <button
            type="button"
            onClick={() => setIsMobileSettingsOpen(true)}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white border border-white/15 flex items-center justify-center cursor-pointer transition-colors"
            title="Cài đặt phòng luyện"
          >
            <Settings className="w-3.5 h-3.5 text-white" />
          </button>

          {/* Question Index Pill (Opens Drawer) */}
          <button
            type="button"
            onClick={() => setIsQuestionDrawerOpen(true)}
            className="px-2 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-[11px] font-bold flex items-center gap-0.5 shadow-xs transition-colors cursor-pointer shrink-0"
            title={`Mục lục câu hỏi (Câu ${currentGroupLabel} / ${questions.length} câu)`}
          >
            <span className="sm:hidden">{`${currentGroupLabel}/${questions.length}`}</span>
            <span className="hidden sm:inline">{`Câu ${currentGroupLabel}/${questions.length}`}</span>
            <ChevronRight className="w-3 h-3 opacity-70" />
          </button>
        </div>

        {/* Center: Desktop Question Progress Pill */}
        <div className="hidden md:flex items-center justify-center shrink-0">
          <button
            type="button"
            onClick={() => setIsQuestionDrawerOpen(true)}
            className="px-3.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white border border-white/20 text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer whitespace-nowrap tabular-nums"
            title={`Mục lục câu hỏi (Câu ${currentGroupLabel}/${questions.length})`}
          >
            <LayoutGrid className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span>{`Câu ${currentGroupLabel}/${questions.length}`}</span>
            <ChevronRight className="w-3.5 h-3.5 opacity-80 shrink-0" />
          </button>
        </div>

        {/* Right: Desktop Compact Action Group (Đánh dấu + Hỏi AI + ⚙ Tùy chọn) */}
        <div ref={desktopOptionsRef} className="hidden md:flex items-center gap-2 shrink-0 relative">
          {/* Đánh dấu */}
          <div className="flex items-center">
            <button
              type="button"
              onClick={() => {
                const next = !flaggedItems[activeQKey];
                const bookmarkId = `${partNumber}:${activeQKey}`;
                const sourceUrl = new URL(window.location.href);
                sourceUrl.searchParams.set('qid', activeQKey);
                const updatedBookmarks = next
                  ? questionBookmarkService.save({
                    id: bookmarkId,
                    questionId: activeQKey,
                    partNumber: Number(partNumber),
                    questionNumber: Number(currentQ?.question_number || currentIndex + 1),
                    questionText: String(currentQ?.question_text || ''),
                    sourceUrl: `${sourceUrl.pathname}${sourceUrl.search}`,
                    savedAt: new Date().toISOString(),
                  }, user?.id)
                  : questionBookmarkService.remove(bookmarkId, user?.id);
                setSavedBookmarks(updatedBookmarks);
                setFlaggedItems((prev) => ({ ...prev, [activeQKey]: next }));
                setDraftChanged(true);
                showNotification(next ? 'Đã đánh dấu câu hỏi' : 'Đã bỏ đánh dấu');
              }}
              aria-label="Đánh dấu câu hiện tại"
              aria-pressed={Boolean(flaggedItems[activeQKey])}
              className={`px-2.5 py-1.5 rounded-l-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer border ${
                flaggedItems[activeQKey]
                  ? 'bg-amber-400 text-slate-900 border-amber-300 font-bold'
                  : 'bg-white/10 text-white border-white/15 hover:bg-white/20'
              }`}
              title="Đánh dấu câu hỏi hiện tại"
            >
              <Star className={`w-3.5 h-3.5 shrink-0 ${flaggedItems[activeQKey] ? 'fill-slate-900 text-slate-900' : 'text-amber-300'}`} />
              <span>Đánh dấu</span>
            </button>
            <button
              type="button"
              onClick={() => setIsBookmarkDrawerOpen(true)}
              aria-label="Mở danh sách câu đã đánh dấu"
              className="px-2 py-1.5 rounded-r-xl bg-white/15 hover:bg-white/25 text-white border border-l-0 border-white/15 text-xs font-bold tabular-nums transition-colors cursor-pointer"
              title="Xem tất cả câu đã đánh dấu"
            >
              {savedBookmarks.length}
            </button>
          </div>

          {/* Hỏi AI */}
          <button
            type="button"
            onClick={handleOpenAiTutor}
            aria-label="Hỏi Gia sư AI"
            className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white border border-white/15 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
            title="Hỏi Gia sư AI về câu này"
          >
            <Bot className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span>Hỏi AI</span>
          </button>

          {/* ⚙ Tùy chọn Popover Trigger */}
          <button
            type="button"
            onClick={() => setIsDesktopOptionsOpen((prev) => !prev)}
            aria-label="Tùy chọn phòng luyện"
            aria-expanded={isDesktopOptionsOpen}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer border shrink-0 ${
              isDesktopOptionsOpen
                ? 'bg-white text-[#1E3A8A] border-white shadow-sm'
                : 'bg-white/15 hover:bg-white/25 text-white border-white/20'
            }`}
            title="Mở bảng tùy chọn phòng luyện"
          >
            <Settings className="w-3.5 h-3.5 shrink-0" />
            <span>Tùy chọn</span>
          </button>

          {/* Desktop Options Popover (z-50) */}
          {isDesktopOptionsOpen && (
            <div
              role="dialog"
              aria-label="Bảng tùy chọn phòng luyện"
              className="absolute right-0 top-full mt-2 w-80 rounded-xl bg-white dark:bg-[#131C31] text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 shadow-2xl p-4 z-50 space-y-3"
            >
              {/* Streak & Score Counters */}
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/60 text-xs font-bold">
                  <Zap className="w-3.5 h-3.5 text-amber-500 fill-amber-500 shrink-0" />
                  <span>Streak: {streak}</span>
                </div>
                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60 text-xs font-bold tabular-nums">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Đúng: {stats.correct}/{stats.totalQs}</span>
                </div>
              </div>

              {/* Option Toggles Grid */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    if (!isVipUser) {
                      showNotification('👑 Tính năng Song ngữ chỉ dành riêng cho Gói VIP Pro. Nâng cấp VIP để sử dụng!');
                      return;
                    }
                    toggleSongNgu();
                    showNotification(!isSongNgu ? 'Đã bật hiển thị Song ngữ (Anh - Việt)' : 'Đã tắt Song ngữ (Chỉ tiếng Anh)');
                  }}
                  aria-pressed={isSongNgu}
                  className={`px-2.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors cursor-pointer ${
                    isSongNgu
                      ? 'bg-[#EEF2FF] text-[#1E3A8A] border-[#1E3A8A]/40 font-bold'
                      : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Crown className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  <span>Song ngữ</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (!isVipUser) {
                      showNotification('👑 Tính năng Chú thích chỉ dành riêng cho Gói VIP Pro. Nâng cấp VIP để sử dụng!');
                      return;
                    }
                    toggleAnnotator();
                    showNotification(!isAnnotatorActive ? 'Đã bật Công cụ chú thích (vẽ & highlight)' : 'Đã tắt Công cụ chú thích');
                  }}
                  aria-pressed={isAnnotatorActive}
                  className={`px-2.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors cursor-pointer ${
                    isAnnotatorActive
                      ? 'bg-[#EEF2FF] text-[#1E3A8A] border-[#1E3A8A]/40 font-bold'
                      : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <PenTool className="w-3.5 h-3.5 shrink-0" />
                  <span>Chú thích</span>
                </button>

                {[3, 4, 6, 7].includes(partNumber) && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!isVipUser) {
                        showNotification('👑 Tính năng Dẫn chứng chỉ dành riêng cho Gói VIP Pro. Nâng cấp VIP để sử dụng!');
                        return;
                      }
                      toggleDanChung();
                      showNotification(!isDanChung ? 'Đã bật hiển thị Dẫn chứng câu hỏi' : 'Đã tắt Dẫn chứng');
                    }}
                    aria-pressed={isDanChung}
                    className={`px-2.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors cursor-pointer ${
                      isDanChung
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-300 font-bold'
                        : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Crown className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    <span>Dẫn chứng</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    toggleShowExplanation();
                    showNotification(!isShowExplanation ? 'Đã bật hiển thị giải thích' : 'Đã tắt hiển thị giải thích');
                  }}
                  aria-pressed={isShowExplanation}
                  className={`px-2.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors cursor-pointer ${
                    isShowExplanation
                      ? 'bg-[#EEF2FF] text-[#1E3A8A] border-[#1E3A8A]/40 font-bold'
                      : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <BookOpen className="w-3.5 h-3.5 shrink-0" />
                  <span>Giải thích</span>
                </button>

                {partNumber === 5 && (
                  <button
                    type="button"
                    onClick={() => {
                      toggleMeoLamBai();
                      showNotification(!isMeoLamBai ? 'Đã bật hiển thị Mẹo làm bài' : 'Đã tắt Mẹo làm bài');
                    }}
                    aria-pressed={isMeoLamBai}
                    className={`px-2.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors cursor-pointer ${
                      isMeoLamBai
                        ? 'bg-amber-50 text-amber-800 border-amber-300 font-bold'
                        : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Lightbulb className="w-3.5 h-3.5 shrink-0" />
                    <span>Mẹo (Part 5)</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    toggleTuVung();
                    showNotification(!isTuVung ? 'Đã bật hiển thị Từ vựng quan trọng' : 'Đã tắt Từ vựng quan trọng');
                  }}
                  aria-pressed={isTuVung}
                  className={`px-2.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors cursor-pointer ${
                    isTuVung
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-300 font-bold'
                      : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <BookOpen className="w-3.5 h-3.5 shrink-0" />
                  <span>Từ vựng</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setEditingNoteTarget({ key: activeQKey, num: currentQ?.question_number || currentGroupLabel });
                    setIsNotesModalOpen(true);
                    setIsDesktopOptionsOpen(false);
                  }}
                  className={`px-2.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors cursor-pointer ${
                    savedNotes[activeQKey]
                      ? 'bg-amber-50 text-amber-800 border-amber-300 font-bold'
                      : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5 shrink-0" />
                  <span>Ghi chú</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    toggleDienTu();
                    showNotification(!isDictationMode ? 'Đã bật chế độ Điền từ (gõ những gì nghe được)' : 'Chế độ Trắc nghiệm chuẩn');
                  }}
                  aria-pressed={isDictationMode}
                  className={`px-2.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors cursor-pointer ${
                    isDictationMode
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-300 font-bold'
                      : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <PenTool className="w-3.5 h-3.5 shrink-0" />
                  <span>Điền Từ</span>
                </button>

                {supportsFlipChoices && (
                  <button
                    type="button"
                    onClick={() => {
                      toggleLatTu();
                    }}
                    aria-label="Lật từ"
                    aria-pressed={isLatTu}
                    className={`px-2.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors cursor-pointer ${
                      isLatTu
                        ? 'bg-amber-50 text-amber-800 border-amber-300 font-bold'
                        : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    <span>Lật Từ</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    toggleAutoAdvance();
                    showNotification(!isAutoAdvance ? 'Tự động chuyển câu khi trả lời' : 'Tắt tự động chuyển câu');
                  }}
                  aria-pressed={isAutoAdvance}
                  className={`px-2.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors cursor-pointer ${
                    isAutoAdvance
                      ? 'bg-[#EEF2FF] text-[#1E3A8A] border-[#1E3A8A]/40 font-bold'
                      : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Volume2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Auto</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    toggleSfx();
                    showNotification(!isSfxEnabled ? 'Bật âm thanh Chime khi làm bài' : 'Tắt âm thanh thông báo');
                  }}
                  aria-pressed={isSfxEnabled}
                  className={`px-2.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors cursor-pointer ${
                    isSfxEnabled
                      ? 'bg-[#EEF2FF] text-[#1E3A8A] border-[#1E3A8A]/40 font-bold'
                      : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Bell className="w-3.5 h-3.5 shrink-0" />
                  <span>Âm hiệu (SFX)</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsDesktopOptionsOpen(false);
                    setIsReportModalOpen(true);
                  }}
                  className="px-2.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 border bg-rose-50/70 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/60 hover:bg-rose-100 transition-colors cursor-pointer"
                >
                  <Flag className="w-3.5 h-3.5 shrink-0" />
                  <span>Báo lỗi</span>
                </button>
              </div>

              {/* Phím tắt hint */}
              <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 space-y-1">
                <div className="font-bold text-slate-700 dark:text-slate-200">Phím tắt:</div>
                <div className="flex flex-wrap gap-x-2.5 gap-y-1">
                  <span><kbd className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[10px]">Space</kbd> Phát/Dừng</span>
                  <span><kbd className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[10px]">Shift</kbd> Tua 3s</span>
                  <span><kbd className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[10px]">1-4/A-D</kbd> Đáp án</span>
                  <span><kbd className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[10px]">Enter</kbd> Tiếp</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Công cụ chú thích (Annotation Toolbar) */}
      {isAnnotatorActive && (
        <AnnotationToolbar
          currentTool={annoTool}
          onSelectTool={setAnnoTool}
          currentColor={annoColor}
          onSelectColor={setAnnoColor}
          currentWidth={annoWidth}
          onChangeWidth={setAnnoWidth}
          canUndo={canUndoAnno}
          canRedo={canRedoAnno}
          onUndo={undoAnno}
          onRedo={redoAnno}
          isVisible={isAnnoVisible}
          onToggleVisibility={() => {
            const next = !isAnnoVisible;
            setIsAnnoVisible(next);
            showNotification(next ? 'Đã hiện các chú thích' : 'Đã ẩn các chú thích');
          }}
          onClearAll={() => {
            if (window.confirm('Bạn có chắc chắn muốn xóa toàn bộ chú thích của câu hỏi hiện tại?')) {
              clearCurrentAnno();
              showNotification('Đã xóa tất cả chú thích của câu hỏi này');
            }
          }}
          selectedShapeType={annoShape}
          onSelectShapeType={setAnnoShape}
        />
      )}

      {/* Hidden native audio tag */}
      {currentAudioUrl && (
        <audio
          ref={audioRef}
          src={currentAudioUrl}
          onTimeUpdate={() => {
            if (audioRef.current) {
              const currentTime = audioRef.current.currentTime;
              setAudioCurrentTime(currentTime);
              if (activeDictationSegment !== null && currentDictationSegments.length > 1) {
                const duration = audioDuration || audioRef.current.duration;
                const base = isSkipIntro ? Math.min(skipIntroSeconds, duration) : 0;
                const slice = Math.max(0, duration - base) / currentDictationSegments.length;
                const segmentEnd = base + slice * (activeDictationSegment + 1);
                if (currentTime >= segmentEnd - 0.05) {
                  audioRef.current.pause();
                  setIsPlaying(false);
                  setActiveDictationSegment(null);
                }
              }
            }
          }}
          onLoadedMetadata={() => {
            if (audioRef.current) {
              setAudioDuration(audioRef.current.duration);
              audioRef.current.playbackRate = playbackSpeed;
            }
          }}
          onEnded={() => {
            setIsPlaying(false);
            setActiveDictationSegment(null);
          }}
        />
      )}

      {/* 2. MAIN WORKSPACE (2-COLUMN SPLIT DESKTOP) */}
      <main className="flex-1 min-h-0 overflow-y-auto lg:overflow-hidden p-1 sm:p-5 flex flex-col lg:flex-row gap-1.5 sm:gap-6 items-stretch">
        {/* Mobile Segmented Toggle for Reading Passages (Part 6 & Part 7) */}
        {(partNumber === 6 || partNumber === 7) && (
          <div className="lg:hidden flex items-center p-1 bg-slate-200/90 rounded-xl border border-slate-300/80 shrink-0 select-none shadow-2xs">
            <button
              type="button"
              onClick={() => setMobileReadingTab('passage')}
              className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                mobileReadingTab === 'passage'
                  ? 'bg-white text-[#1E3A8A] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Đoạn văn đọc hiểu</span>
            </button>
            <button
              type="button"
              onClick={() => setMobileReadingTab('questions')}
              className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                mobileReadingTab === 'questions'
                  ? 'bg-white text-[#1E3A8A] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              <span>
                {activeQuestions.length > 1
                  ? `Câu hỏi (${activeQuestions[0]?.question_number || ''}–${activeQuestions[activeQuestions.length - 1]?.question_number || ''})`
                  : `Câu hỏi (${activeQuestions.length})`}
              </span>
            </button>
          </div>
        )}

        {/* LEFT COLUMN: Prompt / Visual / Reading Passage / Waveform Player / Sentence Analysis */}
        <section className={`w-full ${(partNumber === 6 || partNumber === 7) ? (mobileReadingTab === 'passage' ? 'flex' : 'hidden lg:flex') : (partNumber === 5 ? 'hidden' : ([1, 2, 3, 4].includes(partNumber) ? 'hidden lg:flex' : 'flex'))} lg:w-1/2 lg:h-full flex-col justify-between bg-white rounded-xl sm:rounded-xl p-3.5 sm:p-6 border border-slate-200/90 shadow-xs lg:min-h-0 lg:overflow-hidden space-y-3 sm:space-y-4 relative`}>
          <div className="flex-1 lg:min-h-0 lg:overflow-y-auto overflow-x-hidden space-y-4 pr-1 relative">
            {isAnnotatorActive && (
              <AnnotationCanvasOverlay
                pane="left"
                currentTool={annoTool}
                currentColor={annoColor}
                currentWidth={annoWidth}
                isVisible={isAnnoVisible}
                paths={annoPaths}
                shapes={annoShapes}
                notes={annoNotes}
                onAddPath={addAnnoPath}
                onAddShape={addAnnoShape}
                onAddNote={addAnnoNote}
                onUpdateNote={updateAnnoNote}
                onDeleteNote={deleteAnnoNote}
                onDeletePath={deleteAnnoPath}
                onDeleteShape={deleteAnnoShape}
                onSelectTool={setAnnoTool}
              />
            )}
            {/* Top Prompt Text */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                {partNumber <= 4 ? (
                  <Headphones className="w-4 h-4 text-[#1E3A8A]" />
                ) : (
                  <BookOpen className="w-4 h-4 text-[#1E3A8A]" />
                )}
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  {partNumber === 1
                    ? 'Part 1 · Photographs'
                    : partNumber === 2
                    ? 'Part 2 · Question - Response'
                    : partNumber === 3
                    ? 'Part 3 · Conversations'
                    : partNumber === 4
                    ? 'Part 4 · Short Talks'
                    : partNumber === 5
                    ? 'Part 5 · Incomplete Sentences'
                    : partNumber === 6
                    ? 'Part 6 · Text Completion'
                    : 'Part 7 · Reading Comprehension'}
                </span>
              </div>
              <span className="text-[11px] font-semibold text-slate-400">
                {`Câu ${currentGroupLabel}/${questions.length}`}
              </span>
            </div>

            {/* Part 1: Photo Preview & Graphics (Part 1, 3, 4, 7 image) */}
            {(() => {
              const displayImageUrl = currentPassage?.image_url || activeQuestions.find((q: any) => !!q.image_url)?.image_url || currentQ?.image_url;
              if (partNumber !== 1 && !displayImageUrl) return null;
              return (
                <div className="w-full flex justify-center bg-slate-50 rounded-lg p-3 border border-slate-100 relative">
                  <div className={partNumber === 1 ? 'relative w-full max-w-md mx-auto' : 'relative inline-block max-w-full'}>
                    <QuestionImage
                      src={displayImageUrl}
                    alt={`Hình ảnh câu ${currentQ?.question_number || currentIndex + 1}`}
                    part={partNumber}
                    questionNumber={currentQ?.question_number || currentIndex + 1}
                    maxHeight={partNumber === 3 || partNumber === 4 || partNumber === 7 ? 'max-h-[170px] sm:max-h-[220px] lg:max-h-[520px]' : 'max-h-[420px]'}
                    className={`w-auto select-none my-0 border-0 bg-transparent p-0 ${isAnnotatorActive ? 'pointer-events-none' : ''}`}
                    allowZoom={!isAnnotatorActive}
                  />
                </div>
              </div>
              );
            })()}

            {/* Part 2: Clean Audio Listening Focus */}
            {partNumber === 2 && (
              <div className="flex-1 flex flex-col justify-center items-center text-center p-6 space-y-3 my-auto">
                <div className="w-16 h-16 rounded-lg bg-blue-50 text-[#1E3A8A] flex items-center justify-center border border-blue-100 shadow-xs">
                  <Headphones className="w-8 h-8" />
                </div>
                <div className="space-y-1 max-w-sm">
                  <h4 className="font-bold text-slate-800 text-sm sm:text-base">
                    Part 2 · Question - Response
                  </h4>
                  <p className="text-xs text-slate-500 font-medium">
                    {isPlaying ? 'Đang phát âm thanh câu hỏi...' : 'Nghe câu hỏi và chọn câu phản hồi đúng nhất (A, B hoặc C)'}
                  </p>
                </div>
              </div>
            )}

            {/* Part 3 / 4 (Listening): Direction Prompt & Revealed Transcript */}
            {(partNumber === 3 || partNumber === 4) && (
              <div className="space-y-3">
                <div className="p-4 bg-blue-50/60 rounded-lg border border-blue-100/80 text-xs sm:text-sm text-blue-900 leading-relaxed font-medium">
                  Questions refer to the following {partNumber === 3 ? 'conversation between two or three speakers' : 'talk given by a single speaker'}.
                  {isSongNgu && (
                    <div className="text-[11px] text-blue-700/80 mt-1">
                      (Các câu hỏi sau liên quan đến đoạn {partNumber === 3 ? 'hội thoại' : 'bài nói'} bạn sắp nghe)
                    </div>
                  )}
                </div>

                {isCurrentPassageSubmitted && currentFullText && (
                  <div
                    ref={transcriptContainerRef}
                    data-testid="part34-transcript"
                    onClick={handlePassageClick}
                    className="p-4 bg-slate-50/95 rounded-lg border border-slate-200 text-xs text-slate-800 font-serif leading-relaxed max-h-[280px] overflow-y-auto select-text shadow-2xs"
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-bold text-slate-700 flex items-center gap-1.5 text-xs">
                        <span>📝</span> Audio Transcript:
                      </span>
                      {isDanChung && (
                        <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-md flex items-center gap-1">
                          <span>✍️</span> Đã bật dẫn chứng
                        </span>
                      )}
                    </div>
                    {(() => {
                      const processed = isDanChung
                        ? highlightPassageWithEvidence(currentFullText, evidenceList)
                        : currentFullText;
                      const hasHtml = /<[a-z][\s\S]*>/i.test(processed);
                      if (hasHtml || isDanChung) {
                        return (
                          <div
                            className="whitespace-pre-line leading-relaxed [&_p]:mb-2 [&_strong]:font-bold [&_b]:font-bold"
                            dangerouslySetInnerHTML={{
                              __html: DOMPurify.sanitize(processed, {
                                ADD_ATTR: ['id', 'data-evidence-q', 'target', 'class']
                              })
                            }}
                          />
                        );
                      }
                      return <p className="whitespace-pre-line leading-relaxed">{currentFullText}</p>;
                    })()}
                  </div>
                )}

              </div>
            )}

            {/* Part 5: Incomplete Sentences Reading & Context Analysis */}
            {partNumber === 5 && (
              <div className="space-y-4 flex-1 flex flex-col min-h-0 overflow-y-auto pr-1">
                {/* 💡 Mẹo làm bài Part 5 */}
                {isMeoLamBai ? (
                  <div className="p-4 bg-amber-50/80 rounded-lg border border-amber-200/90 space-y-2">
                    <div className="flex items-center justify-between">
                      <h5 className="text-xs font-bold text-amber-900 uppercase tracking-wider flex items-center gap-1.5">
                        <span>💡</span> Mẹo làm bài Part 5
                      </h5>
                      <button
                        type="button"
                        onClick={() => {
                          toggleMeoLamBai();
                          showNotification('Đã tắt Mẹo làm bài');
                        }}
                        className="text-[11px] text-slate-500 hover:text-slate-700 underline font-medium cursor-pointer"
                        title="Tắt mẹo làm bài"
                      >
                        Ẩn mẹo
                      </button>
                    </div>
                    <p className="text-xs text-amber-950 leading-relaxed font-medium">
                      {(currentQ as any)?.grammar_tip || 'Quan sát từ đứng trước và sau chỗ trống để xác định loại từ (danh từ, động từ, tính từ hay trạng từ) hoặc cấu trúc ngữ pháp cần điền.'}
                    </p>
                  </div>
                ) : (
                  <div className="flex items-center justify-between p-3 bg-slate-50 hover:bg-slate-100 rounded-lg border border-slate-200/80 transition-all text-xs">
                    <span className="font-semibold text-slate-600 flex items-center gap-1.5">
                      <span>💡</span> Mẹo làm bài Part 5
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        toggleMeoLamBai();
                        showNotification('Đã bật hiển thị Mẹo làm bài Part 5');
                      }}
                      className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-amber-400 text-slate-700 hover:text-amber-700 font-bold text-[11px] transition-all cursor-pointer shadow-2xs flex items-center gap-1"
                    >
                      <Lightbulb className="w-3 h-3 text-amber-500" />
                      <span>Bật mẹo</span>
                    </button>
                  </div>
                )}

                {/* 📚 Từ vựng quan trọng trong câu (Key Vocabulary) */}
                {renderVocabBlock(currentQ)}

                <div className="text-[11px] text-slate-400 italic flex items-center gap-1 px-1">
                  <span>💡 Tip:</span> Bôi đen từ hoặc cụm từ trong câu để tra từ điển, nghe phát âm và dịch tức thì.
                </div>
              </div>
            )}

            {/* Part 6 & Part 7: Reading - Passages (Text Completion & Reading Comprehension) */}
            {(partNumber === 6 || partNumber === 7) && (() => {
              const rawPassage = currentPassage?.passage_text || currentQ?.passage_text || '';
              const rawPassagesList: string[] = (currentPassage as any)?.passages || (currentQ as any)?.passages || [];
              const passageDocuments: string[] = (rawPassagesList && rawPassagesList.length > 1)
                ? rawPassagesList
                : (partNumber === 7 && rawPassage ? splitMultiPassage(rawPassage) : (rawPassage ? [rawPassage] : []));
              const isMultiDoc = partNumber === 7 && passageDocuments.length > 1;

              return (
                <div className="space-y-3 flex-1 flex flex-col min-h-0">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-xs font-bold text-[#1E3A8A] uppercase tracking-wider flex items-center gap-1.5">
                      <BookOpen className="w-3.5 h-3.5" />
                      {partNumber === 6
                        ? 'Đoạn văn đọc hiểu (Text Completion)'
                        : isMultiDoc
                        ? (passageDocuments.length === 2
                            ? 'Đoạn văn kép (Double Passage · 2 văn bản)'
                            : `Đoạn văn ba (Triple Passage · ${passageDocuments.length} văn bản)`)
                        : 'Đoạn văn đọc hiểu (Reading Comprehension)'}
                    </span>
                    <span className="text-[11px] font-semibold text-slate-500">
                      {activeQuestions.length} câu hỏi liên quan
                    </span>
                  </div>

                  {/* Multi-document Switcher Tabs */}
                  {isMultiDoc && (
                    <div className="flex items-center gap-1.5 bg-slate-100/90 p-1 rounded-xl border border-slate-200/80 overflow-x-auto shrink-0 shadow-2xs">
                      <button
                        type="button"
                        onClick={() => setSelectedDocIndex('all')}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 shrink-0 ${
                          selectedDocIndex === 'all'
                            ? 'bg-white text-[#1E3A8A] shadow-2xs font-bold'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <Layers className="w-3.5 h-3.5 text-[#1E3A8A]" />
                        <span>Tất cả ({passageDocuments.length} văn bản)</span>
                      </button>
                      {passageDocuments.map((doc, idx) => {
                        const meta = inferDocumentMeta(doc, idx + 1);
                        const isSelected = selectedDocIndex === idx;
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => setSelectedDocIndex(idx)}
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

                  <div
                    ref={passageContainerRef}
                    onClick={handlePassageClick}
                    className="p-3.5 sm:p-5 bg-slate-50/90 rounded-xl border border-slate-200 text-slate-800 text-sm sm:text-base leading-relaxed select-text shadow-2xs overflow-y-auto max-h-[65dvh] lg:max-h-none lg:flex-1 space-y-4"
                  >
                    {(() => {
                      if (passageDocuments.length === 0) {
                        return (
                          <div className="py-8 text-center text-xs text-slate-400 italic">
                            (Đoạn văn đọc hiểu đang được cập nhật...)
                          </div>
                        );
                      }

                      if (!isMultiDoc) {
                        const processedPassage = isDanChung
                          ? highlightPassageWithEvidence(rawPassage, evidenceList)
                          : rawPassage;
                        const hasHtml = /<[a-z][\s\S]*>/i.test(processedPassage);
                        if (hasHtml || isDanChung) {
                          const cleanHtml = DOMPurify.sanitize(processedPassage, {
                            ADD_ATTR: ['id', 'data-evidence-q', 'target', 'class']
                          });
                          return (
                            <div
                              className="prose prose-sm toeic-reading-prose max-w-[68ch] leading-relaxed text-slate-800 space-y-2 [&_p]:mb-3 [&_table]:block [&_table]:max-w-full [&_table]:overflow-x-auto [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-slate-300 [&_td]:p-2 [&_th]:border [&_th]:border-slate-300 [&_th]:p-2 [&_th]:bg-slate-100 [&_th]:font-bold font-serif"
                              dangerouslySetInnerHTML={{ __html: cleanHtml }}
                            />
                          );
                        }
                        return (
                          <div className="whitespace-pre-line font-serif toeic-reading-prose max-w-[68ch] leading-relaxed text-slate-800">
                            {rawPassage}
                          </div>
                        );
                      }

                      // Render Multi-passages as distinct cards
                      const docsToRender = selectedDocIndex === 'all'
                        ? passageDocuments.map((doc, i) => ({ doc, index: i + 1 }))
                        : [{ doc: passageDocuments[selectedDocIndex], index: (selectedDocIndex as number) + 1 }];

                      return (
                        <div className="space-y-4">
                          {docsToRender.map(({ doc, index }) => {
                            const meta = inferDocumentMeta(doc, index);
                            const processedDoc = isDanChung
                              ? highlightPassageWithEvidence(doc, evidenceList)
                              : doc;
                            const hasHtml = /<[a-z][\s\S]*>/i.test(processedDoc);

                            return (
                              <div
                                key={index}
                                data-testid={`multi-passage-doc-${index}`}
                                className="bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-hidden transition-all hover:border-blue-200"
                              >
                                <div className="bg-slate-100/70 px-3.5 py-2 border-b border-slate-200/80 flex items-center justify-between">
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
                                <div className="p-4 sm:p-5 text-slate-800 text-sm sm:text-base leading-relaxed select-text font-serif">
                                  {hasHtml || isDanChung ? (
                                    <div
                                      className="prose prose-sm toeic-reading-prose max-w-[68ch] leading-relaxed text-slate-800 space-y-2 [&_p]:mb-3 [&_table]:block [&_table]:max-w-full [&_table]:overflow-x-auto [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-slate-300 [&_td]:p-2 [&_th]:border [&_th]:border-slate-300 [&_th]:p-2 [&_th]:bg-slate-100 [&_th]:font-bold font-serif"
                                      dangerouslySetInnerHTML={{
                                        __html: DOMPurify.sanitize(processedDoc, {
                                          ADD_ATTR: ['id', 'data-evidence-q', 'target', 'class']
                                        })
                                      }}
                                    />
                                  ) : (
                                    <div className="whitespace-pre-line font-serif toeic-reading-prose max-w-[68ch] leading-relaxed text-slate-800">
                                      {doc}
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })()}
                  </div>

                  <div className="text-[11px] text-slate-400 italic flex items-center gap-1 px-1">
                    <span>💡 Tip:</span>
                    <span>
                      {isDanChung
                        ? 'Nhấn vào huy hiệu [🎯 Câu X] trên đoạn văn để cuộn nhanh đến câu hỏi tương ứng.'
                        : 'Bật Dẫn chứng 👑 trên thanh công cụ để đánh dấu trực tiếp câu chứa đáp án trong đoạn văn.'}
                    </span>
                  </div>

                  <div className="text-[11px] text-slate-400 italic flex items-center gap-1 px-1">
                    <span>💡</span> Bôi đen từ hoặc cụm từ trong bài đọc để tra từ điển & dịch tức thì.
                  </div>

                  {/* Mobile Quick Action: Jump to questions */}
                  <div className="lg:hidden pt-2 flex justify-end">
                    <button
                      type="button"
                      onClick={() => setMobileReadingTab('questions')}
                      className="w-full py-2.5 px-4 bg-[#1E3A8A] hover:bg-[#172554] text-white rounded-lg text-xs font-bold flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
                    >
                      <span>Trả lời câu hỏi ({activeQuestions.length} câu)</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>

          {/* AUDIO WAVEFORM PLAYER SECTION (Listening Parts 1-4 only) */}
          {partNumber <= 4 ? (
            renderAudioPlayer(false)
          ) : (
            /* Reading Toolbar (Parts 5, 6, 7) - NO AUDIO PLAYER */
            <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500 shrink-0">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-slate-700 flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5 text-[#1E3A8A]" />
                  Chế độ Đọc hiểu:
                </span>
                <span className="text-[11px] text-slate-500 hidden sm:inline">
                  {partNumber === 5 ? 'Mẹo làm bài & từ vựng trọng tâm' : 'Đọc kỹ bài đọc và chọn đáp án đúng bên phải'}
                </span>
              </div>
              <div className="hidden md:flex items-center gap-2 text-[11px] text-slate-400">
                <span><kbd className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-mono font-bold hidden sm:inline">1-4 / A-D</kbd> <span className="hidden sm:inline">Chọn đáp án</span></span>
              </div>
            </div>
          )}
        </section>

        {/* RIGHT COLUMN: Question & Multiple Choice / Dictation Options */}
        <section className={`w-full ${(partNumber === 6 || partNumber === 7) ? (mobileReadingTab === 'questions' ? 'flex' : 'hidden lg:flex') : (partNumber === 5 ? 'flex max-w-5xl lg:max-w-5xl mx-auto lg:mx-auto lg:w-full' : ([1, 2, 3, 4].includes(partNumber) ? 'flex max-w-3xl lg:max-w-none mx-auto lg:mx-0 lg:w-1/2 lg:h-full' : 'flex lg:w-1/2 lg:h-full'))} flex-col justify-between bg-white rounded-xl sm:rounded-xl ${partNumber === 1 ? 'p-2 sm:p-6 space-y-1.5 sm:space-y-4' : 'p-2.5 sm:p-6 space-y-2.5 sm:space-y-4'} border border-slate-200/90 shadow-xs min-h-0 overflow-y-auto lg:overflow-hidden relative`}>
          <div className={`flex-1 lg:min-h-0 lg:overflow-y-auto overflow-x-hidden flex flex-col ${partNumber === 1 ? 'gap-1.5 sm:gap-4' : 'gap-2.5 sm:gap-5'} pr-0.5 sm:pr-1 relative`}>
            {isAnnotatorActive && (
              <AnnotationCanvasOverlay
                pane="right"
                currentTool={annoTool}
                currentColor={annoColor}
                currentWidth={annoWidth}
                isVisible={isAnnoVisible}
                paths={annoPaths}
                shapes={annoShapes}
                notes={annoNotes}
                onAddPath={addAnnoPath}
                onAddShape={addAnnoShape}
                onAddNote={addAnnoNote}
                onUpdateNote={updateAnnoNote}
                onDeleteNote={deleteAnnoNote}
                onDeletePath={deleteAnnoPath}
                onDeleteShape={deleteAnnoShape}
                onSelectTool={setAnnoTool}
              />
            )}
            {/* Part 6 & 7: Mobile Button to return to reading passage */}
            {(partNumber === 6 || partNumber === 7) && (
              <div className="lg:hidden flex items-center justify-between pb-2 border-b border-slate-100">
                <button
                  type="button"
                  onClick={() => setMobileReadingTab('passage')}
                  className="text-xs font-bold text-[#1E3A8A] hover:text-blue-800 flex items-center gap-1 cursor-pointer py-1.5 px-3 rounded-lg bg-blue-50/80 border border-blue-100 shadow-2xs"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>← Quay lại đọc bài</span>
                </button>
                <span className="text-[11px] font-semibold text-slate-500">
                  {activeQuestions.length} câu hỏi
                </span>
              </div>
            )}

            {/* Part 3 & 4: Mobile-Only Audio Player & Graphic */}
            {(partNumber === 3 || partNumber === 4) && (
              <div className="lg:hidden space-y-3 pb-3 border-b border-slate-100">
                <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                  <span className="text-[#1E3A8A] font-bold flex items-center gap-1.5">
                    <Headphones className="w-3.5 h-3.5" />
                    {partNumber === 3 ? 'Part 3 · Conversations' : 'Part 4 · Short Talks'}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Câu {currentGroupLabel}/{questions.length}
                  </span>
                </div>
                {displayImageUrl && (
                  <div className="w-full flex justify-center bg-slate-50 rounded-xl p-2 border border-slate-100 relative">
                    <QuestionImage
                      src={displayImageUrl}
                      alt={`Hình ảnh đoạn ${currentGroupLabel}`}
                      part={partNumber}
                      questionNumber={currentQ?.question_number || currentIndex + 1}
                      maxHeight="max-h-[170px] sm:max-h-[220px]"
                      className={`w-auto select-none my-0 border-0 bg-transparent p-0 ${isAnnotatorActive ? 'pointer-events-none' : ''}`}
                      allowZoom={!isAnnotatorActive}
                    />
                  </div>
                )}
                {renderAudioPlayer(true)}
              </div>
            )}

            {/* Top Row: Part 5 Header Banner */}
            {partNumber === 5 && (
              <div className="flex items-center justify-between px-1 text-slate-500 text-xs font-medium border-b border-slate-100 pb-2">
                <span className="text-[#1E3A8A] font-bold">📖 Part 5 · Incomplete Sentences</span>
                <span className="text-[11px] text-slate-400">Chọn 1 đáp án chính xác nhất</span>
              </div>
            )}

            {/* Part 2: Mobile-Only Compact Audio Player (Desktop uses Left Column) */}
            {partNumber === 2 && (
              <div className="lg:hidden space-y-3 pb-3 border-b border-slate-100">
                <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                  <span className="text-[#1E3A8A] font-bold flex items-center gap-1.5">
                    <Headphones className="w-3.5 h-3.5" />
                    Part 2 · Question - Response
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Câu {currentGroupLabel}/{questions.length}
                  </span>
                </div>
                {renderAudioPlayer(true)}
              </div>
            )}

            {/* Part 1: Mobile-Only Photo & Compact Audio Player (Desktop uses Left Column) */}
            {partNumber === 1 && (
              <div className="lg:hidden order-1 space-y-1.5 pb-1.5 border-b border-slate-100">
                <div className="w-full flex justify-center relative">
                  <QuestionImage
                    src={displayImageUrl}
                    alt={`Hình ảnh câu ${currentQ?.question_number || currentIndex + 1}`}
                    part={1}
                    questionNumber={currentQ?.question_number || currentIndex + 1}
                    maxHeight="max-h-[205px] min-[375px]:max-h-[260px] sm:max-h-[320px]"
                    flush={true}
                    className={`w-full select-none my-0 border-0 bg-transparent p-0 ${isAnnotatorActive ? 'pointer-events-none' : ''}`}
                    imageClassName="w-full sm:w-auto object-contain"
                    allowZoom={!isAnnotatorActive}
                  />
                </div>
                {renderAudioPlayer(true)}
              </div>
            )}
            <div className={`flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 ${partNumber === 1 ? 'order-3 lg:order-2 pt-1.5 border-t border-slate-100 lg:pt-0 lg:border-t-0' : ''}`}>
              <div className="flex min-w-0 flex-wrap items-center gap-1.5 sm:gap-2">
                <span className="hidden sm:inline-flex px-3 py-1 rounded-md bg-blue-50 text-[#1E3A8A] border border-blue-200/70 text-xs font-bold">
                  {cleanLevelBadge}
                </span>
                <span className="hidden sm:inline text-xs font-semibold text-slate-400">
                  Câu {currentGroupLabel}
                </span>
                {isPassageMode && groupBadgeType && (
                  <span className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-0.5 rounded-md bg-blue-50 text-[#1E3A8A] border border-blue-200 text-[10px] sm:text-[11px] font-bold shadow-2xs">
                    <span>🏷️ Dạng bài:</span>
                    <span>{groupBadgeType}</span>
                  </span>
                )}
                {!isPassageMode && currentQ && (() => {
                  const qk = String(currentQ.id || currentQ.question_number || (currentIndex + 1));
                  if (partNumber === 2 && !userAnswers[qk]) return null;
                  const badgeType = getRefinedQuestionType(currentQ, partNumber);
                  if (!badgeType) return null;
                  return (
                    <span className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-0.5 rounded-md bg-blue-50 text-[#1E3A8A] border border-blue-200 text-[10px] sm:text-[11px] font-bold shadow-2xs">
                      <span>🏷️ Dạng bài:</span>
                      <span>{badgeType}</span>
                    </span>
                  );
                })()}
              </div>

              <div className="flex flex-wrap items-center gap-1 sm:gap-2 ml-auto">
                {/* Auto-saved badge matching mockup media_1795223314135_0dffdb05.jpg */}
                {isAnnotatorActive && (showSavedIndicator || hasAnnotations) && (
                  <div className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold animate-in fade-in duration-200 shadow-2xs">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Chú thích của câu này đã được tự động lưu</span>
                  </div>
                )}

                {/* Hỏi bài trên Cộng đồng */}
                {activeQuestions.length <= 1 && <button
                  type="button"
                  onClick={() => handleAskCommunity()}
                  className="h-8 sm:min-h-10 flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1 sm:py-1.5 rounded-lg sm:rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-[11px] sm:text-xs font-bold border border-blue-200/80 transition-colors cursor-pointer shadow-2xs"
                  title="Đăng câu hỏi này lên Cộng đồng"
                >
                  <MessageSquare className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                  <span>Hỏi bài</span>
                </button>}

                {/* Hỏi bài AI Tutor */}
                <button
                  type="button"
                  onClick={handleOpenAiTutor}
                  className="h-8 sm:min-h-10 flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1 sm:py-1.5 rounded-lg sm:rounded-lg bg-violet-50 hover:bg-violet-100 text-violet-700 text-[11px] sm:text-xs font-bold border border-violet-200/80 transition-colors cursor-pointer shadow-2xs"
                  title="Hỏi Gia sư AI về câu này"
                >
                  <MessageSquare className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                  <span>Hỏi AI</span>
                </button>

                {/* Bookmark Star */}
                <button
                  type="button"
                  onClick={() => {
                    const next = !flaggedItems[activeQKey];
                    const bookmarkId = `${partNumber}:${activeQKey}`;
                    const sourceUrl = new URL(window.location.href);
                    sourceUrl.searchParams.set('qid', activeQKey);
                    const updatedBookmarks = next
                      ? questionBookmarkService.save({
                        id: bookmarkId,
                        questionId: activeQKey,
                        partNumber: Number(partNumber),
                        questionNumber: Number(currentQ?.question_number || currentIndex + 1),
                        questionText: String(currentQ?.question_text || ''),
                        sourceUrl: `${sourceUrl.pathname}${sourceUrl.search}`,
                        savedAt: new Date().toISOString(),
                      }, user?.id)
                      : questionBookmarkService.remove(bookmarkId, user?.id);
                    setSavedBookmarks(updatedBookmarks);
                    setFlaggedItems((prev) => ({ ...prev, [activeQKey]: next }));
                    setDraftChanged(true);
                    showNotification(next ? 'Đã đánh dấu câu hỏi' : 'Đã bỏ đánh dấu');
                  }}
                  className={`h-8 w-8 sm:min-h-10 sm:min-w-10 flex items-center justify-center p-1 sm:p-1.5 rounded-lg sm:rounded-xl border transition-colors cursor-pointer ${
                    flaggedItems[activeQKey]
                      ? 'bg-amber-50 text-amber-500 border-amber-300'
                      : 'bg-slate-50 text-slate-400 border-slate-200 hover:text-amber-500 hover:bg-amber-50'
                  }`}
                  title="Đánh dấu xem lại"
                >
                  <Star className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${flaggedItems[activeQKey] ? 'fill-amber-400 text-amber-400' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => setIsBookmarkDrawerOpen(true)}
                  className="h-8 sm:min-h-10 flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-lg sm:rounded-lg bg-slate-50 hover:bg-amber-50 text-slate-600 hover:text-amber-700 text-[11px] sm:text-xs font-bold border border-slate-200 transition-colors cursor-pointer"
                  aria-label={`Xem câu đã đánh dấu (${savedBookmarks.length})`}
                >
                  <Star className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                  <span>{savedBookmarks.length}</span>
                </button>
                <FloatingXpBurst triggerKey={xpBurstKey} label="+10 XP" className="ml-0.5" />
              </div>
            </div>

            {/* In Passage Mode: Question Tabs if multiple questions */}
            {isPassageMode && activeQuestions.length > 1 && (
              <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                <span className="text-xs font-bold text-slate-500">Đoạn này gồm {activeQuestions.length} câu:</span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {activeQuestions.map((q: Question, qIdx: number) => {
                    const qk = String(q.id || q.question_number);
                    const isDone = !!userAnswers[qk];
                    const isPrevCorr = historyStore.isQuestionMarkedCorrect(qk) || (q.id && historyStore.isQuestionMarkedCorrect(q.id));
                    const targetCardId = `question-card-${q.question_number || qIdx + 1}`;
                    return (
                      <button
                        key={qIdx}
                        type="button"
                        onClick={() => {
                          document.getElementById(targetCardId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }}
                        className={'px-2.5 py-1 min-h-[32px] rounded-lg text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-colors hover:ring-1 hover:ring-blue-400 ' + (isDone ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' : 'bg-slate-100 text-slate-600 hover:bg-slate-200')}
                        title={`Đi tới câu ${q.question_number || qIdx + 1}`}
                      >
                        Câu {q.question_number || qIdx + 1}
                        {isPrevCorr && <span className="text-[10px] text-emerald-600 font-black" title="Đã từng làm đúng">✓</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Render Questions (Supports single question for Part 1/2 or all 2-4 questions for Part 3/4) */}
            <div className={partNumber === 1 ? 'order-2 lg:order-3 space-y-2 sm:space-y-4' : 'space-y-6'}>
              {activeQuestions.map((qItem: Question, qIdx: number) => {
                const qKey = String(qItem.id || qItem.question_number || (currentIndex + 1));
                const dictationSegments = splitDictationSegments(buildDictationTarget(qItem, partNumber));
                const qAnswer = userAnswers[qKey];
                const isQAnswered = Boolean(qAnswer);
                const isGroupSubmitted = isPassageMode ? isCurrentPassageSubmitted : isQAnswered;
                const revealedChoices = flippedChoices[qKey] ?? [];
                const qCorrect = getEffectiveCorrectAnswer(qItem);
                const cardId = `question-card-${qItem.question_number || qIdx + 1}`;

                return (
                  <div
                    key={qItem.id || qItem.question_number || qIdx}
                    id={cardId}
                    className={`${partNumber === 1 ? 'space-y-1.5 sm:space-y-3 pb-1 sm:pb-4 p-0 sm:p-2' : 'space-y-2 sm:space-y-3.5 pb-3 sm:pb-5 p-0.5 sm:p-2'} border-b border-slate-100 last:border-b-0 last:pb-0 scroll-mt-6 rounded-lg transition-all duration-300`}
                  >
                    {activeQuestions.length > 1 && (
                      <button type="button" onClick={() => handleAskCommunity(qItem)}
                        className="rounded-lg bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700">
                        Hỏi bài câu {qItem.question_number || qIdx + 1}
                      </button>
                    )}
                    {/* Sticky Note for this question */}
                    {savedNotes[qKey] && (
                      <div className="p-3 bg-amber-50/90 border border-amber-200/90 rounded-lg flex items-start justify-between gap-3 text-xs text-amber-950 shadow-2xs mb-2">
                        <div className="flex items-start gap-2">
                          <span className="text-sm">📌</span>
                          <div>
                            <span className="font-bold text-amber-900 block mb-0.5">Ghi chú của bạn:</span>
                            <p className="whitespace-pre-line text-slate-800 font-medium">{savedNotes[qKey]}</p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
              setEditingNoteTarget({ key: activeQKey, num: currentQ?.question_number || currentGroupLabel });
              setIsNotesModalOpen(true);
            }}
                          className="text-amber-800 hover:text-amber-950 underline font-semibold text-[11px] shrink-0 cursor-pointer"
                        >
                          Sửa
                        </button>
                      </div>
                    )}

                    {/* Question Number & Text */}
                    <div className="space-y-1 sm:space-y-1.5">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <h3 className="text-sm sm:text-lg font-bold text-slate-900 leading-snug min-w-0 break-words">
                        <span className="text-[#1E3A8A] font-black text-base sm:text-lg mr-1.5">
                          {qItem.question_number != null ? qItem.question_number : (isPassageMode ? (qIdx + 1) : (currentIndex + 1))}.
                        </span>
                        <span className="select-text">
                          {(() => {
                            if (partNumber === 2 && !isQAnswered) {
                              return 'Nghe và chọn câu trả lời đúng nhất:';
                            }
                            if (partNumber === 6) {
                              if (qItem.question_text && !qItem.question_text.match(/^câu\s*(hỏi)?\s*\d+$/i) && !qItem.question_text.match(/^questions?\s+\d+/i)) {
                                return qItem.question_text;
                              }
                              const blankLabel = passageBlanks[qIdx] || (qItem as any).source_question_number || qItem.question_number || (currentIndex + 1);
                              const isSentenceOption = Object.values(qItem.options || {}).some(
                                (opt: any) => typeof opt === 'string' && opt.length > 25 && /[.?!]$/.test(opt.trim())
                              );
                              return `Chọn ${isSentenceOption ? 'câu' : 'từ/cụm từ'} thích hợp nhất để điền vào vị trí (${blankLabel}):`;
                            }
                            if (partNumber === 5) {
                              return renderSentenceWithBlank(cleanDisplayQuestionText(qItem.question_text, 5, qItem.question_number || (currentIndex + 1)));
                            }
                            if (qItem.question_text && !qItem.question_text.match(/^(câu|questions?)\s*(hỏi)?\s*\d+[:.]?\s*$/i)) {
                              return qItem.question_text;
                            }
                            if (partNumber === 1) return 'Mô tả hình ảnh:';
                            if (partNumber === 2) return 'Nghe và chọn câu trả lời đúng nhất:';
                            return 'Đọc đoạn văn và chọn phương án trả lời đúng:';
                          })()}
                        </span>
                        </h3>
                        {(historyStore.isQuestionMarkedCorrect(qKey) || (qItem.id && historyStore.isQuestionMarkedCorrect(qItem.id))) && (
                          <span className="px-2.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold inline-flex items-center gap-1 shadow-2xs">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" /> Đã từng làm đúng
                          </span>
                        )}
                      </div>
                      {isSongNgu && (isQAnswered || partNumber !== 2) && (qItem.vietnamese_translation || translationsMap[qItem.question_text]) && (
                        <p className="text-xs text-slate-500 italic pl-6">
                          {qItem.vietnamese_translation || translationsMap[qItem.question_text]}
                        </p>
                      )}
                    </div>

                    {/* DICTATION MODE (Only in single-question mode) */}
                    {isDictationMode && !isPassageMode ? (
                      <div className="space-y-4 pt-2">
                        <div className="flex items-center justify-between">
                          <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                            <Headphones className="w-3.5 h-3.5 text-emerald-600" />
                            Nhập câu bạn nghe được:
                          </label>
                          {dictationResults[qKey] && (
                            <span className={`text-xs font-bold px-2.5 py-0.5 rounded-md border ${
                              dictationResults[qKey].isMatch
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                                : 'bg-amber-50 text-amber-700 border-amber-300'
                            }`}>
                              Độ chính xác: {dictationResults[qKey].accuracy}%
                            </span>
                          )}
                        </div>

                        <textarea
                          value={dictationInputs[qKey] || ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            setDictationInputs((prev) => ({ ...prev, [qKey]: val }));
                          }}
                          placeholder="Gõ câu nghe được vào đây và nhấn 'Kiểm tra câu gõ'..."
                          rows={Math.min(8, Math.max(3, dictationSegments.length))}
                          disabled={Boolean(dictationResults[qKey]?.isMatch)}
                          className="w-full p-3.5 rounded-lg border border-slate-300 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100 text-sm font-medium text-slate-800 transition-all outline-none resize-none shadow-2xs"
                        />

                        {currentAudioUrl && dictationSegments.length > 1 && (
                          <div className="space-y-2">
                            <span className="block text-[11px] font-bold text-slate-500 uppercase tracking-wide">Nghe lại từng câu / phương án</span>
                            <div className="flex flex-wrap gap-2">
                              {dictationSegments.map((segment, segmentIndex) => (
                                <button
                                  key={`${qKey}-segment-${segmentIndex}`}
                                  type="button"
                                  onClick={() => handleReplayDictationSegment(segmentIndex, dictationSegments.length)}
                                  aria-label={`Nghe lại đoạn ${segmentIndex + 1}`}
                                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${activeDictationSegment === segmentIndex ? 'bg-[#1E3A8A] text-white border-blue-600' : 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100'}`}
                                  title={segment}
                                >
                                  ▶ Đoạn {segmentIndex + 1}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleCheckDictation(qItem)}
                              className="px-3.5 sm:px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                            >
                              <Check className="w-4 h-4" />
                              <span>Kiểm tra câu gõ</span>
                            </button>

                            <button
                              type="button"
                              onClick={handleTogglePlay}
                              className="px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-2xs transition-colors"
                              title="Nghe lại câu này"
                            >
                              <RotateCcw className="w-3.5 h-3.5 text-[#1E3A8A]" />
                              <span>Nghe lại</span>
                            </button>
                          </div>

                          {dictationResults[qKey] && (
                            <button
                              type="button"
                              onClick={() => {
                                setDictationResults((prev) => {
                                  const copy = { ...prev };
                                  delete copy[qKey];
                                  return copy;
                                });
                              }}
                              className="text-xs text-slate-500 hover:text-slate-800 underline font-semibold cursor-pointer"
                            >
                              Gõ lại câu này
                            </button>
                          )}
                        </div>

                        {/* DICTATION COMPARISON RESULT & WORD DIFF */}
                        {dictationResults[qKey] && (
                          <div className="p-4 bg-slate-50 rounded-lg border border-slate-200/90 space-y-3.5 animate-in fade-in duration-150">
                            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                              <span className="font-bold text-xs text-slate-800 uppercase tracking-wide flex items-center gap-1.5">
                                {dictationResults[qKey].isMatch ? (
                                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                                ) : (
                                  <XCircle className="w-4 h-4 text-amber-500" />
                                )}
                                Kết quả phân tích chi tiết:
                              </span>
                              <div className="flex items-center gap-2 text-[11px] font-bold">
                                <span className="text-emerald-700">Đúng: {dictationResults[qKey].correctCount}</span>
                                <span className="text-slate-300">|</span>
                                <span className="text-rose-600">Sai: {dictationResults[qKey].wrongCount}</span>
                                <span className="text-slate-300">|</span>
                                <span className="text-amber-600">Thiếu: {dictationResults[qKey].missingCount}</span>
                              </div>
                            </div>

                            {/* Word Diff Chips */}
                            <div className="space-y-1.5">
                              <span className="text-[11px] font-bold text-slate-500 block">So sánh từ bạn gõ với transcript chuẩn:</span>
                              <div className="flex flex-wrap gap-2 text-sm leading-relaxed items-center p-3 bg-white rounded-xl border border-slate-200 shadow-2xs">
                                {dictationResults[qKey].diff.map((d, dIdx) => {
                                  if (d.status === 'correct') {
                                    return (
                                      <span
                                        key={dIdx}
                                        className="px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-300 font-bold inline-flex items-center gap-1 text-xs shadow-2xs"
                                      >
                                        <span>{d.word}</span>
                                        <Check className="w-3 h-3 text-emerald-600" />
                                      </span>
                                    );
                                  }
                                  if (d.status === 'wrong') {
                                    return (
                                      <span
                                        key={dIdx}
                                        className="px-2 py-0.5 rounded-lg bg-rose-50 text-rose-800 border border-rose-300 text-xs inline-flex items-center gap-1 font-medium shadow-2xs"
                                      >
                                        <span className="line-through text-rose-500">{d.word}</span>
                                        <span className="text-emerald-700 font-bold">({d.expected})</span>
                                      </span>
                                    );
                                  }
                                  if (d.status === 'missing') {
                                    return (
                                      <span
                                        key={dIdx}
                                        className="px-2 py-0.5 rounded-lg bg-amber-50 text-amber-900 border border-amber-300 font-bold text-xs inline-flex items-center gap-1 shadow-2xs"
                                      >
                                        <span className="italic">[{d.word}]</span>
                                        <span className="text-[10px] text-amber-600 font-normal">thiếu</span>
                                      </span>
                                    );
                                  }
                                  return (
                                    <span
                                      key={dIdx}
                                      className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-500 border border-slate-300 text-xs line-through"
                                    >
                                      {d.word}
                                    </span>
                                  );
                                })}
                              </div>
                            </div>

                            {/* Standard Transcript & Translation */}
                            <div className="space-y-2 pt-1 border-t border-slate-200/80">
                              <div>
                                <span className="font-bold text-slate-700 block text-xs">Câu chuẩn:</span>
                                <p className="font-mono text-slate-900 font-semibold text-xs mt-0.5 whitespace-pre-line">{dictationResults[qKey].targetText}</p>
                              </div>
                              {(qItem.vietnamese_translation || translationsMap[dictationResults[qKey].targetText]) && (
                                <div className="text-xs text-blue-800 italic">
                                  <span className="font-semibold text-slate-600 not-italic block text-[11px]">Dịch nghĩa:</span>
                                  <p>{qItem.vietnamese_translation || translationsMap[dictationResults[qKey].targetText]}</p>
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      /* MULTIPLE CHOICE OPTIONS LIST */
                      <div className={partNumber === 1 ? 'space-y-1.5 pt-0.5' : 'space-y-2 pt-1'}>
                        {isLatTu && !isGroupSubmitted && revealedChoices.length < 4 && (
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-1 px-1">
                            <span className="text-[11px] font-semibold text-amber-700 flex items-center gap-1">
                              <Sparkles className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                              {partNumber === 5
                                ? 'Đoán từ hoặc cấu trúc cần điền, rồi lật phương án để kiểm tra.'
                                : 'Dựa vào đoạn văn để tự trả lời, rồi lật phương án để đối chiếu.'}
                            </span>
                            <button
                              type="button"
                              aria-label={`Lật tất cả phương án câu ${qItem.question_number || qIdx + 1}`}
                              onClick={() => setFlippedChoices((prev) => ({ ...prev, [qKey]: ['A', 'B', 'C', 'D'] }))}
                              className="text-[10px] font-bold text-amber-800 bg-amber-100 hover:bg-amber-200 px-2.5 py-1 rounded-lg cursor-pointer transition-colors shadow-2xs"
                            >
                              Lật tất cả
                            </button>
                          </div>
                        )}
                        <div
                          role="radiogroup"
                          aria-label={`Các phương án trả lời câu ${qItem.question_number || qIdx + 1}`}
                          className={
                            partNumber === 1 && !isQAnswered && !isGroupSubmitted && !isLatTu
                              ? 'grid grid-cols-2 sm:grid-cols-1 gap-2 sm:gap-2.5'
                              : 'grid grid-cols-1 gap-2'
                          }
                        >
                        {['A', 'B', 'C', ...(partNumber === 2 ? [] : ['D'])].map((letter) => {
                          const opts = qItem?.options || {};
                          const optProp = 'option_' + letter.toLowerCase();
                          const optText = opts[letter] || (qItem as any)?.[optProp] || '';
                          const isSelected = qAnswer === letter;
                          const isCorrect = qCorrect === letter;

                          const isCardFlipped = isGroupSubmitted || isSelected || !isLatTu || revealedChoices.includes(letter);
                          const isCompactPart1 = partNumber === 1 && !isQAnswered && !isGroupSubmitted && !isLatTu;
                          const showFullText = isQAnswered || (partNumber !== 1 && partNumber !== 2 && (optText && !optText.match(/^[A-D].?$/i)));
                          const translationNode = isSongNgu && (isGroupSubmitted || showFullText) && (qItem.option_translations?.[letter] || translationsMap[optText])
                            ? (
                              <p className="text-[11px] sm:text-xs text-blue-700 font-medium italic mt-0.5">
                                ↳ {qItem.option_translations?.[letter] || translationsMap[optText]}
                              </p>
                            )
                            : undefined;

                          const labelNode = !isCardFlipped ? (
                            <div className="flex items-center gap-2 text-xs font-semibold text-amber-900/80 italic py-0.5">
                              <Sparkles className="w-3.5 h-3.5 text-amber-600 animate-pulse shrink-0" />
                              <span>✨ Bấm để lật thẻ ({letter})</span>
                            </div>
                          ) : showFullText ? (
                            <span className="text-slate-800 dark:text-slate-100">
                              {cleanOptionText(optText, letter) || (partNumber === 2 ? 'Lựa chọn ' + letter : (optText ? optText : 'Lựa chọn (' + letter + ')'))}
                            </span>
                          ) : (
                            <span className="text-slate-700 dark:text-slate-200 font-medium">
                              {partNumber === 2 ? `Phương án (${letter})` : `(${letter})`}
                            </span>
                          );

                          return (
                            <ExamAnswerOption
                              key={letter}
                              letter={letter}
                              variant="practice"
                              compact={isCompactPart1}
                              label={labelNode}
                              subLabel={isCardFlipped ? translationNode : undefined}
                              isSelected={isSelected}
                              isSubmitted={isGroupSubmitted}
                              isCorrect={isCorrect}
                              isWrong={isSelected && !isCorrect}
                              isUnflipped={isLatTu && !isCardFlipped}
                              unflippedBadge={
                                !isCardFlipped ? (
                                  <span className="text-[10px] font-bold text-amber-700 bg-amber-200/60 px-2 py-0.5 rounded-md shrink-0">
                                    Lật xem
                                  </span>
                                ) : undefined
                              }
                              ariaLabel={!isCardFlipped ? `Lật phương án ${letter} câu ${qItem.question_number || qIdx + 1}` : undefined}
                              onSelect={() => handleSelectOption(qItem, letter)}
                            />
                          );
                        })}
                        </div>
                      </div>
                    )}

                    {/* 💡 Mẹo làm bài Part 5 (Directly beneath answers on mobile; shown in Left Column on desktop) */}
                    {partNumber === 5 && (
                      <div className="lg:hidden">
                        {isMeoLamBai ? (
                          <div className="p-3.5 sm:p-4 bg-amber-50/80 rounded-lg border border-amber-200/90 space-y-2 transition-all">
                            <div className="flex items-center justify-between">
                              <h5 className="text-xs font-bold text-amber-900 uppercase tracking-wider flex items-center gap-1.5">
                                <span>💡</span> Mẹo làm bài Part 5
                              </h5>
                              <button
                                type="button"
                                onClick={() => {
                                  toggleMeoLamBai();
                                  showNotification('Đã tắt Mẹo làm bài');
                                }}
                                className="text-[11px] text-slate-500 hover:text-slate-700 underline font-medium cursor-pointer"
                                title="Tắt mẹo làm bài"
                              >
                                Ẩn mẹo
                              </button>
                            </div>
                            <p className="text-xs text-amber-950 leading-relaxed font-medium">
                              Quan sát từ đứng trước và sau chỗ trống để xác định loại từ (danh từ, động từ, tính từ hay trạng từ) hoặc cấu trúc ngữ pháp cần điền.
                            </p>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between p-3 bg-slate-50 hover:bg-slate-100 rounded-lg border border-slate-200/80 transition-all text-xs">
                            <span className="font-semibold text-slate-600 flex items-center gap-1.5">
                              <span>💡</span> Mẹo làm bài Part 5
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                toggleMeoLamBai();
                                showNotification('Đã bật hiển thị Mẹo làm bài Part 5');
                              }}
                              className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-amber-400 text-slate-700 hover:text-amber-700 font-bold text-[11px] transition-all cursor-pointer shadow-2xs flex items-center gap-1"
                            >
                              <Lightbulb className="w-3 h-3 text-amber-500" />
                              <span>Bật mẹo</span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* 🇻🇳 Dịch nghĩa câu (Part 2: Only show after answering) */}
                    {(qItem?.vietnamese_translation || translationsMap[qItem?.question_text]) && (partNumber !== 2 || isQAnswered) && (
                      <div>
                        {isSongNgu ? (
                          <div className="p-3.5 sm:p-4 bg-emerald-50/80 rounded-lg border border-emerald-200/90 text-xs text-emerald-950 space-y-1 transition-all">
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-emerald-900 flex items-center gap-1.5">
                                <span>🇻🇳</span> Dịch nghĩa câu:
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  toggleSongNgu();
                                  showNotification('Đã tắt Song ngữ (Chỉ tiếng Anh)');
                                }}
                                className="text-[11px] text-slate-500 hover:text-slate-700 underline font-medium cursor-pointer"
                                title="Tắt dịch nghĩa"
                              >
                                Ẩn dịch
                              </button>
                            </div>
                            <p className="leading-relaxed font-medium mt-1 select-text">{qItem.vietnamese_translation || translationsMap[qItem.question_text]}</p>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between p-3 bg-slate-50 hover:bg-slate-100 rounded-lg border border-slate-200/80 transition-all text-xs">
                            <span className="font-semibold text-slate-600 flex items-center gap-1.5">
                              <span>🇻🇳</span> Dịch nghĩa câu
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                if (!isVipUser) {
                                  showNotification('👑 Tính năng Song ngữ chỉ dành riêng cho Gói VIP Pro. Nâng cấp VIP để sử dụng!');
                                  return;
                                }
                                toggleSongNgu();
                                showNotification('Đã bật hiển thị Song ngữ (Anh - Việt)');
                              }}
                              className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-emerald-400 text-slate-700 hover:text-emerald-700 font-bold text-[11px] transition-all cursor-pointer shadow-2xs flex items-center gap-1"
                            >
                              <Crown className="w-3 h-3 text-amber-500" />
                              <span>Bật dịch</span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* 📚 Từ vựng quan trọng trong câu (Directly beneath answers; shown in Left Column on desktop for Part 5) */}
                    {renderVocabBlock(qItem, partNumber === 5 ? 'lg:hidden' : '')}

                    {/* ✍️ Dẫn chứng đáp án (Part 3, 4, 6, 7) */}
                    {!isDanChung && [3, 4, 6, 7].includes(partNumber) && (() => {
                      const qNum = qItem.question_number || (currentIndex + 1);
                      const ev = evidenceByQNum.get(String(qNum)) || evidenceByQNum.get(Number(qNum)) || extractEvidenceFromQuestion(qItem, currentFullText);
                      const hasClue = Boolean(ev && ev.text && ev.text.trim().length > 0);
                      const isRevealed = Boolean(showClueByQuestion[qKey]);

                      if (isRevealed) {
                        return (
                          <div className="p-3.5 sm:p-4 bg-emerald-50/80 rounded-lg border border-emerald-200/90 space-y-2.5 transition-all shadow-2xs">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <h5 className="text-xs font-bold text-emerald-950 flex items-center gap-1.5">
                                <span className="text-sm">🎯</span>
                                <span>Dẫn chứng đáp án (Câu {qNum})</span>
                                <span className="px-1.5 py-0.2 rounded-md bg-emerald-200/80 text-emerald-900 text-[10px] font-black">VIP</span>
                              </h5>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleLocateEvidence(qNum)}
                                  className="px-2.5 py-1 rounded-lg bg-white border border-emerald-300 hover:bg-emerald-100/60 text-emerald-800 font-bold text-[11px] transition-all cursor-pointer shadow-2xs flex items-center gap-1"
                                  title="Cuộn tới vị trí dẫn chứng trong bài"
                                >
                                  <span>🔍</span>
                                  <span>Định vị trong bài</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isDanChung) {
                                      toggleDanChung();
                                      showNotification('Đã tắt Dẫn chứng');
                                    } else {
                                      setShowClueByQuestion((prev) => ({ ...prev, [qKey]: false }));
                                    }
                                  }}
                                  className="text-[11px] text-emerald-700/80 hover:text-emerald-900 underline font-medium cursor-pointer"
                                  title="Ẩn dẫn chứng câu này"
                                >
                                  Ẩn dẫn chứng
                                </button>
                              </div>
                            </div>

                            {hasClue ? (
                              <div className="space-y-1.5">
                                <div className="p-2.5 bg-white/90 rounded-xl border border-emerald-100 text-xs sm:text-sm font-serif text-slate-800 italic leading-relaxed select-text border-l-4 border-l-emerald-500">
                                  "{ev.text}"
                                </div>
                                {ev.translation && (
                                  <div className="text-[11px] text-emerald-900/90 flex items-start gap-1 font-sans pl-1">
                                    <span className="font-semibold text-emerald-700 shrink-0">🇻🇳 Dịch nghĩa:</span>
                                    <span>{ev.translation}</span>
                                  </div>
                                )}
                                {ev.paraphrase && (
                                  <div className="text-[11px] text-blue-900/90 flex items-start gap-1 font-sans pl-1 bg-blue-50/70 p-2 rounded-xl border border-blue-200/70">
                                    <span className="font-semibold text-blue-700 shrink-0">🔄 Paraphrase đối ứng:</span>
                                    <span>{ev.paraphrase}</span>
                                  </div>
                                )}
                              </div>
                            ) : (
                              <p className="text-[11px] text-slate-500 italic">
                                Dẫn chứng đang được định vị từ nội dung câu hỏi và ngữ cảnh đoạn văn...
                              </p>
                            )}
                          </div>
                        );
                      }

                      return (
                        <div className="flex items-center justify-between p-3 bg-slate-50 hover:bg-emerald-50/50 rounded-lg border border-slate-200/80 hover:border-emerald-200 transition-all text-xs">
                          <span className="font-semibold text-slate-700 flex items-center gap-1.5">
                            <span>🎯</span> Dẫn chứng đáp án (Câu {qNum})
                            <span className="px-1.5 py-0.2 rounded-md bg-amber-100 text-amber-800 text-[10px] font-black">VIP</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              if (!isVipUser) {
                                showNotification('👑 Tính năng Dẫn chứng chỉ dành riêng cho Gói VIP Pro. Nâng cấp VIP để sử dụng!');
                                return;
                              }
                              setShowClueByQuestion((prev) => ({ ...prev, [qKey]: true }));
                              showNotification("Đã mở dẫn chứng cho câu " + qNum);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-emerald-400 text-slate-700 hover:text-emerald-700 font-bold text-[11px] transition-all cursor-pointer shadow-2xs flex items-center gap-1"
                          >
                            <span>✍️</span>
                            <span>Bật dẫn chứng câu này</span>
                          </button>
                        </div>
                      );
                    })()}

                    {/* Question Transcript & Explanation when submitted */}
                    {partNumber >= 3 && (isPassageMode ? isCurrentPassageSubmitted : isQAnswered) && (
                      <div className="space-y-2 pt-1">
                        {partNumber >= 5 && qItem.transcript && (
                          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-800 leading-relaxed">
                            <span className="font-bold text-slate-700 block mb-0.5">Lời thoại câu {qItem.question_number}:</span>
                            {/<[a-z][\s\S]*>/i.test(qItem.transcript) ? (
                              <div
                                className="font-mono whitespace-pre-line [&_p]:mb-1 [&_strong]:font-bold [&_b]:font-bold"
                                dangerouslySetInnerHTML={{
                                  __html: DOMPurify.sanitize(qItem.transcript)
                                }}
                              />
                            ) : (
                              <p className="font-mono whitespace-pre-line">{qItem.transcript}</p>
                            )}
                          </div>
                        )}
                        {isShowExplanation && (
                          <div className="p-3 bg-blue-50/50 rounded-xl border border-blue-100 text-xs text-slate-700 leading-relaxed space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-[#1E3A8A] block mb-0.5">
                                {qItem.explanation ? 'Giải thích:' : 'Phân tích đáp án:'}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleExplainWithAi(qItem, { forceRefresh: aiExplainMetaMap[qKey]?.ai_used === false })}
                                disabled={Boolean(aiExplainLoadingMap[qKey])}
                                className="px-2.5 py-1 rounded-lg bg-purple-50 hover:bg-purple-100 border border-purple-200 text-purple-700 font-bold text-[11px] transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs disabled:opacity-60"
                              >
                                <Sparkles className="w-3.5 h-3.5 text-purple-600" />
                                <span>{aiExplainLoadingMap[qKey] ? 'AI đang phân tích...' : aiExplainMetaMap[qKey]?.ai_used === false ? 'Phân tích lại bằng AI' : '✨ Giải thích chi tiết bằng AI'}</span>
                              </button>
                            </div>
                            {qItem.explanation && (
                              /<[a-z][\s\S]*>/i.test(qItem.explanation) ? (
                                <div
                                  className="whitespace-pre-line [&_p]:mb-1 [&_strong]:font-bold [&_b]:font-bold"
                                  dangerouslySetInnerHTML={{
                                    __html: DOMPurify.sanitize(qItem.explanation)
                                  }}
                                />
                              ) : (
                                <p className="whitespace-pre-line toeic-reading-prose max-w-[68ch] leading-relaxed">{qItem.explanation}</p>
                              )
                            )}
                            {aiExplainErrorMap[qKey] && !aiExplainLoadingMap[qKey] && (
                              <div role="alert" className="mt-2 p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-800 dark:text-rose-200">
                                <span>{aiExplainErrorMap[qKey]}</span>
                                <button
                                  type="button"
                                  onClick={() => void handleExplainWithAi(qItem, { forceRefresh: true })}
                                  className="px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] cursor-pointer"
                                >
                                  Thử lại
                                </button>
                              </div>
                            )}
                            {aiExplainResultMap[qKey] && (
                              <div className="mt-3 p-3.5 rounded-lg bg-white dark:bg-slate-900 border border-purple-200 dark:border-purple-800/70 shadow-2xs space-y-2 text-xs">
                                <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-purple-900 dark:text-purple-200 border-b border-purple-100 dark:border-purple-800/50 pb-1.5">
                                  <div className="flex items-center gap-1.5">
                                    <Sparkles className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                                    <span>Phân tích Giảng viên AI (Tại sao đúng / Vì sao từng phương án sai):</span>
                                  </div>
                                  {aiExplainMetaMap[qKey]?.provider && (
                                    <span className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold ${
                                      aiExplainMetaMap[qKey].ai_used
                                        ? 'bg-purple-50 dark:bg-purple-950/60 border-purple-200/80 dark:border-purple-800/60 text-purple-700 dark:text-purple-300'
                                        : 'bg-amber-50 dark:bg-amber-950/60 border-amber-200/80 dark:border-amber-800/60 text-amber-800 dark:text-amber-300'
                                    }`}>
                                      {aiExplainMetaMap[qKey].ai_used
                                        ? `${aiExplainMetaMap[qKey].provider} • ${aiExplainMetaMap[qKey].model || 'AI'}`
                                        : 'Chế độ dự phòng (AI Pool chưa khả dụng)'}
                                    </span>
                                  )}
                                </div>
                                {renderSafeAiExplanation(aiExplainResultMap[qKey])}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Bottom Next / Finish Actions */}
          <div className="pt-1.5 sm:pt-3 border-t border-slate-100 flex items-center justify-between shrink-0 gap-2 sm:gap-3 flex-wrap sm:flex-nowrap">
            <div className="text-xs text-slate-500 font-medium flex items-center gap-2 flex-wrap">
              {isPassageMode ? (
                isCurrentPassageSubmitted ? (
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-xl border border-emerald-200/60">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>Đoạn đã hoàn thành ({activeQuestionsAnsweredCount}/{activeQuestions.length} câu)</span>
                  </div>
                ) : (
                  <span>Đã chọn ({activeQuestionsAnsweredCount}/{activeQuestions.length} câu) • Nhấn Nộp bài để xem giải thích</span>
                )
              ) : (
                isCurrentAnswered ? (
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl ${
                      isCurrentCorrect
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/60'
                        : 'bg-rose-50 text-rose-700 border border-rose-200/60'
                    }`}>
                      {isCurrentCorrect ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" /> : <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />}
                      <span>Đã chọn: ({currentAnswer}) • {isCurrentCorrect ? 'Chính xác ✓' : (effectiveCurrentCorrect ? `Đáp án đúng: ${effectiveCurrentCorrect}` : 'Đang kiểm tra đáp án...')}</span>
                    </span>
                  </div>
                ) : (
                  <span className="hidden sm:inline text-slate-400">
                    {partNumber <= 2 ? 'Nghe và chọn phương án đúng nhất' : 'Chọn đáp án để xem giải thích'}
                  </span>
                )
              )}
            </div>

            {isPassageMode ? (
              !isCurrentPassageSubmitted ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handlePrevQuestion}
                    disabled={currentPassageIndex === 0}
                    className="px-3.5 py-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none font-bold text-xs shadow-2xs transition-colors flex items-center gap-1 cursor-pointer"
                    title="Đoạn trước [← / P]"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span className="hidden sm:inline">Đoạn trước</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSubmitPassage}
                    disabled={activeQuestionsAnsweredCount === 0}
                    className="px-5 py-2 rounded-xl bg-[#1E3A8A] hover:bg-[#172554] disabled:opacity-50 disabled:pointer-events-none text-white font-bold text-xs shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Nộp bài & Xem kết quả ({activeQuestionsAnsweredCount}/{activeQuestions.length})</span>
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handlePrevQuestion}
                    disabled={currentPassageIndex === 0}
                    className="px-3.5 py-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none font-bold text-xs shadow-2xs transition-colors flex items-center gap-1 cursor-pointer"
                    title="Đoạn trước [← / P]"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span className="hidden sm:inline">Đoạn trước</span>
                  </button>
                  {currentPassageIndex < effectivePassages.length - 1 ? (
                    <button
                      type="button"
                      onClick={handleNextQuestion}
                      className="px-3.5 sm:px-5 py-2 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white font-bold text-xs shadow-xs transition-colors flex items-center gap-1 cursor-pointer"
                      title="Đoạn tiếp theo [→ / Enter / N]"
                    >
                      <span>Đoạn tiếp theo</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        if (isSfxEnabled) sfx.play('levelup');
                        triggerAcademicConfetti({ particleCount: 45, spread: 65, origin: { y: 0.6 } });
                        finishPractice();
                      }}
                      className="px-3.5 sm:px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-xs transition-colors cursor-pointer"
                    >
                      Hoàn thành buổi luyện tập 🎉
                    </button>
                  )}
                </div>
              )
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handlePrevQuestion}
                  disabled={currentIndex === 0}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none font-bold text-xs shadow-2xs transition-colors flex items-center gap-1 cursor-pointer"
                  title="Câu trước [← / P]"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span className="hidden sm:inline">Câu trước</span>
                </button>
                {currentIndex < effectiveGroups.length - 1 ? (
                  <button
                    type="button"
                    onClick={handleNextQuestion}
                    className="px-3.5 sm:px-5 py-2 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white font-bold text-xs shadow-xs transition-colors flex items-center gap-1 cursor-pointer"
                    title="Câu tiếp theo [→ / Enter / N]"
                  >
                    <span>Câu tiếp theo</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      if (isSfxEnabled) sfx.play('levelup');
                      triggerAcademicConfetti({ particleCount: 45, spread: 65, origin: { y: 0.6 } });
                      finishPractice();
                    }}
                    className="px-3.5 sm:px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-xs transition-colors cursor-pointer"
                  >
                    Hoàn thành buổi luyện tập 🎉
                  </button>
                )}
              </div>
            )}
          </div>
        </section>
      </main>

      {/* 3. BOTTOM UTILITY BAR */}
      <footer className="bg-white border-t border-slate-200/90 px-3 sm:px-6 py-1.5 sm:py-3 pb-[calc(0.375rem+env(safe-area-inset-bottom,0px))] flex items-center justify-between gap-2 shadow-xs shrink-0 select-none z-20">
        {/* Left: Tools */}
        <div className="flex items-center gap-1.5 sm:gap-3">
          {/* Báo lỗi */}
          <button
            type="button"
            onClick={() => setIsReportModalOpen(true)}
            className="flex items-center gap-1.5 p-2 sm:px-3 sm:py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:text-rose-600 hover:bg-rose-50 hover:border-rose-200 transition-colors cursor-pointer"
            title="Báo cáo lỗi âm thanh hoặc nội dung"
          >
            <Flag className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Báo lỗi</span>
          </button>

          {/* Giỏ từ (Saved Vocabs) */}
          <button
            type="button"
            onClick={() => setIsVocabBasketOpen(true)}
            className="flex items-center gap-1 sm:gap-1.5 px-2 py-1.5 sm:px-3 sm:py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
            title="Xem danh sách từ vựng đã lưu"
          >
            <ShoppingBag className="w-3.5 h-3.5 text-amber-500" />
            <span className="sm:hidden text-[10px] font-bold text-amber-600">{savedVocabs.length}</span>
            <span className="hidden sm:inline">Giỏ từ ({savedVocabs.length})</span>
          </button>

          {/* Chấm bài & Chẩn đoán AI (Gemini) */}
          {/* Tra từ (Dictionary) */}
          <button
            type="button"
            onClick={() => {
              const sel = window.getSelection()?.toString().trim();
              if (sel && sel.length >= 2) {
                setDictSearchWord(sel);
                handleSearchDictionary(sel);
              } else if (!dictResult && questionKeywords.length > 0 && !dictSearchWord) {
                setDictSearchWord(questionKeywords[0]);
                handleSearchDictionary(questionKeywords[0]);
              }
              setIsDictionaryOpen(true);
            }}
            className="flex items-center gap-1.5 p-2 sm:px-3 sm:py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
            title="Tra cứu từ điển nhanh"
          >
            <BookOpen className="w-3.5 h-3.5 text-[#1E3A8A]" />
            <span className="hidden sm:inline">Tra từ</span>
          </button>
        </div>

        {/* Right: Question Drawer Trigger */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Drawer Toggle Pill Button */}
          <button
            type="button"
            onClick={() => setIsQuestionDrawerOpen(true)}
            className={`px-3.5 sm:px-4 py-1.5 sm:py-2 rounded-lg text-white text-xs font-bold shadow-xs transition-colors flex items-center gap-2 cursor-pointer ${
              isCurrentWrong
                ? 'bg-rose-600 hover:bg-rose-700 ring-2 ring-rose-300'
                : isCurrentCorrect
                ? 'bg-emerald-600 hover:bg-emerald-700 ring-2 ring-emerald-300'
                : 'bg-[#1E3A8A] hover:bg-[#172554]'
            }`}
            title="Danh sách câu hỏi"
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>{`Câu ${currentGroupLabel}/${questions.length}`}</span>
            <ChevronRight className="w-3.5 h-3.5 opacity-70 hidden sm:inline" />
          </button>
        </div>
      </footer>

      {/* 4. SLIDE-OVER DRAWER: QUESTION LIST (Matching Screenshot 2) */}
      {isQuestionDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Danh sách câu hỏi">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs transition-opacity"
            onClick={() => setIsQuestionDrawerOpen(false)}
          />

          {/* Drawer Panel */}
          <div className="relative w-full max-w-sm sm:max-w-md bg-white h-full shadow-2xl flex flex-col z-10 animate-slideLeft safe-bottom">
            {/* Drawer Header */}
            <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
              <h3 className="font-bold text-base text-slate-900">Danh sách câu hỏi</h3>
              <button
                type="button"
                onClick={() => setIsQuestionDrawerOpen(false)}
                aria-label="Đóng danh sách câu hỏi"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Summary Statistics */}
            <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 text-xs font-bold">
              <div className="flex items-center gap-1.5 text-emerald-700 bg-emerald-100/80 px-2.5 py-1 rounded-lg">
                <Check className="w-3.5 h-3.5" />
                <span>{stats.correct} Đúng</span>
              </div>
              <div className="flex items-center gap-1.5 text-rose-700 bg-rose-100/80 px-2.5 py-1 rounded-lg">
                <X className="w-3.5 h-3.5" />
                <span>{stats.incorrect} Sai</span>
              </div>
              <div className="flex items-center gap-1.5 text-slate-700 bg-slate-200 px-2.5 py-1 rounded-lg">
                <span className="w-3 h-3 border-2 border-slate-400 rounded-xs inline-block" />
                <span>{stats.unanswered} Chưa làm</span>
              </div>
            </div>

            {/* Status Legend */}
            <div className="px-6 py-2.5 border-b border-slate-100 flex flex-wrap items-center gap-3 text-[11px] text-slate-500 font-medium">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#1E3A8A]" />
                <span>Đang xem</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                <span>Đúng</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                <span>Sai</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-slate-200 border border-slate-300" />
                <span>Chưa làm</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                <span>Đánh dấu</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 text-[7px] text-white font-bold flex items-center justify-center">✓</span>
                <span>Đã từng làm đúng</span>
              </div>
            </div>

            {/* Part Subtitle & Flagged Filter */}
            <div className="px-4 sm:px-6 pt-3 pb-1 text-xs font-bold text-slate-800 flex flex-wrap items-center justify-between gap-2">
              <span>{`Part ${pNum} – ${PART_TITLES[pNum] || 'Luyện tập'}`}</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setDrawerFilterMode('all')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    drawerFilterMode === 'all' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  Tất cả ({questions.length})
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerFilterMode('flagged')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    drawerFilterMode === 'flagged' ? 'bg-amber-500 text-white' : 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100'
                  }`}
                >
                  Đánh dấu
                </button>
              </div>
            </div>

            {/* 5-Column Grid of Question Numbers */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6">
              <div className="grid grid-cols-5 gap-2">
                {effectiveGroups.map((item, idx) => {
                  const isCurrent = currentIndex === idx;
                  const itemKey = String(item.id || item.question_number || idx + 1);
                  const pQs = item.questions || [];
                  const isFlagged = pQs.some((q: any) => flaggedItems[String(q.id || q.question_number)]) || flaggedItems[itemKey];
                  if (drawerFilterMode === 'flagged' && !isFlagged) return null;
                  const isPreviouslyCorrect = pQs.length > 0 && pQs.every((q: any) => {
                    const qk = String(q.id || q.question_number);
                    return historyStore.isQuestionMarkedCorrect(qk) || (q.id && historyStore.isQuestionMarkedCorrect(q.id));
                  });

                  const answeredCount = pQs.filter((q: any) => !!userAnswers[String(q.id || q.question_number)]).length;
                  const isDone = answeredCount > 0;
                  const isAnsCorrect = answeredCount === pQs.length && pQs.length > 0 && pQs.every((q: any) => {
                    const ans = userAnswers[String(q.id || q.question_number)];
                    const corr = getEffectiveCorrectAnswer(q);
                    return Boolean(ans && corr && ans.toUpperCase() === corr);
                  });

                  let btnStyle = 'bg-slate-100 text-slate-700 hover:bg-slate-200';
                  if (isCurrent) {
                    if (isDone && !isAnsCorrect) {
                      btnStyle = 'bg-rose-600 text-white font-bold ring-2 ring-rose-400 ring-offset-1 shadow-xs';
                    } else if (isDone && isAnsCorrect) {
                      btnStyle = 'bg-emerald-600 text-white font-bold ring-2 ring-emerald-400 ring-offset-1 shadow-xs';
                    } else {
                      btnStyle = 'bg-[#1E3A8A] text-white font-bold ring-2 ring-blue-300 ring-offset-1 shadow-xs';
                    }
                  } else if (isDone && isAnsCorrect) {
                    btnStyle = 'bg-emerald-500 text-white font-bold shadow-xs';
                  } else if (isDone && !isAnsCorrect) {
                    btnStyle = 'bg-rose-500 text-white font-bold shadow-xs border border-rose-600';
                  }

                  const label = (() => {
                    if (pQs.length > 1) {
                      const firstNum = pQs[0]?.question_number;
                      const lastNum = pQs[pQs.length - 1]?.question_number;
                      if (firstNum != null && lastNum != null) {
                        return firstNum === lastNum ? `${firstNum}` : `${firstNum}-${lastNum}`;
                      }
                      return `${idx + 1}`;
                    } else if (pQs.length === 1) {
                      const qNum = pQs[0]?.question_number ?? item.question_number;
                      return qNum != null ? `${qNum}` : `${idx + 1}`;
                    } else if (item.question_number != null) {
                      return `${item.question_number}`;
                    }
                    return `${idx + 1}`;
                  })();

                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setCurrentIndex(idx);
                        setDraftChanged(true);
                        setIsQuestionDrawerOpen(false);
                      }}
                      title={`Câu ${label} (Part ${item.part || pNum})`}
                      className={`relative min-h-[44px] h-11 rounded-lg text-xs font-bold transition-all flex items-center justify-center cursor-pointer shadow-2xs ${btnStyle}`}
                    >
                      <span className="truncate px-0.5 text-[10px] sm:text-[11px] font-bold tracking-tight">
                        {label}
                      </span>
                      {isFlagged && (
                        <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-400 border border-white" />
                      )}
                      {isPreviouslyCorrect && (
                        <span className="absolute -top-1 -left-1 w-3 h-3 rounded-full bg-emerald-500 text-white text-[8px] font-black flex items-center justify-center ring-1 ring-white shadow-2xs" title="Đã từng làm đúng">✓</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 5. NOTES MODAL */}
      {isNotesModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
          <div className="bg-white rounded-xl p-6 w-full max-w-lg shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-[#1E3A8A]" />
                <h3 className="font-bold text-slate-900 text-base">Ghi chú Câu {editingNoteTarget?.num || currentGroupLabel}</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsNotesModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <textarea
              rows={4}
              value={savedNotes[editingNoteTarget?.key || activeQKey] || ''}
              onChange={(e) => {
                const text = e.target.value;
                const k = editingNoteTarget?.key || activeQKey;
                const nextNotes = { ...savedNotes, [k]: text };
                setSavedNotes(nextNotes);
                try {
                  localStorage.setItem(notesStorageKey, JSON.stringify(nextNotes));
                } catch {}
              }}
              placeholder="Viết ghi chú cá nhân, từ vựng hoặc bẫy cần nhớ cho câu hỏi này..."
              className="w-full p-3.5 rounded-lg border border-slate-300 focus:border-blue-600 text-sm outline-none resize-none"
            />
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setIsNotesModalOpen(false);
                  showNotification('Đã lưu ghi chú!');
                }}
                className="px-3.5 sm:px-5 py-2 rounded-lg bg-[#1E3A8A] text-white font-bold text-xs cursor-pointer"
              >
                Đóng & Lưu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 6. VOCABULARY BASKET MODAL */}
      {isVocabBasketOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
          <div className="bg-white rounded-xl p-6 w-full max-w-lg shadow-2xl border border-slate-200 flex flex-col max-h-[80vh]">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <ShoppingBag className="w-5 h-5 text-amber-500" />
                <h3 className="font-bold text-slate-900 text-base">Giỏ từ vựng ({savedVocabs.length})</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsVocabBasketOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto py-4 space-y-2">
              {savedVocabs.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-8 font-medium">
                  Chưa có từ vựng nào trong giỏ. Hãy bôi đen từ trên bài hoặc bấm Tra từ để lưu!
                </p>
              ) : (
                savedVocabs.map((item, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-lg bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="font-bold text-sm text-slate-900">{item.word}</div>
                      <div className="text-xs text-slate-500">{item.meaning}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveVocab(item.word)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
                      title="Xóa khỏi giỏ từ"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))
              )}
            </div>

            <div className="pt-3 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => setIsVocabBasketOpen(false)}
                className="px-3.5 sm:px-5 py-2 rounded-lg bg-slate-900 text-white font-bold text-xs cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 7. DICTIONARY QUICK LOOKUP MODAL */}
      {isDictionaryOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-xl p-5 sm:p-6 w-full max-w-lg shadow-2xl border border-slate-200 space-y-4 max-h-[92vh] flex flex-col">
            <div className="flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-blue-50 text-[#1E3A8A] flex items-center justify-center shadow-xs">
                  <BookOpen className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-base">Tra từ điển TOEIC</h3>
                  <p className="text-[11px] text-slate-400 font-medium">Hỗ trợ phát âm, ngữ cảnh & flashcards</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsDictionaryOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSearchDictionary();
              }}
              className="flex gap-2 shrink-0"
            >
              <input
                type="text"
                value={dictSearchWord}
                onChange={(e) => setDictSearchWord(e.target.value)}
                placeholder="Nhập từ tiếng Anh cần tra (vd: glitch, budget, attendee)..."
                className="flex-1 px-4 py-2.5 rounded-lg border border-slate-300 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 text-sm outline-none transition-all"
              />
              <button
                type="submit"
                disabled={isDictLoading}
                className="px-4 py-2.5 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] disabled:opacity-50 text-white font-bold text-xs transition-colors cursor-pointer flex items-center gap-1.5 shrink-0 shadow-xs"
              >
                <Search className="w-3.5 h-3.5" />
                <span>Tra cứu</span>
              </button>
            </form>

            {/* Keyword Suggestion Chips */}
            {questionKeywords.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto py-1 scrollbar-none shrink-0 text-xs">
                <span className="text-[11px] font-bold text-slate-400 shrink-0">Gợi ý:</span>
                {questionKeywords.map((kw, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => {
                      setDictSearchWord(kw);
                      handleSearchDictionary(kw);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-blue-50 hover:text-blue-700 text-slate-700 font-semibold text-[11px] transition-colors cursor-pointer shrink-0"
                  >
                    {kw}
                  </button>
                ))}
              </div>
            )}

            {/* Rich Card Body */}
            <div className="flex-1 overflow-y-auto min-h-0">
              {isDictLoading ? (
                <div data-testid="dict-loading-skeleton" className="py-6 space-y-3 animate-pulse">
                  <div className="h-6 w-40 rounded bg-stone-200 dark:bg-slate-800" />
                  <div className="h-4 w-full rounded bg-stone-100 dark:bg-slate-800/70" />
                  <div className="h-4 w-5/6 rounded bg-stone-100 dark:bg-slate-800/70" />
                  <div className="h-16 w-full rounded-lg bg-stone-100 dark:bg-slate-800/70" />
                </div>
              ) : dictResult ? (
                <RichDictionaryCard
                  result={dictResult}
                  loading={false}
                  error={dictResult.error || null}
                  onClose={() => setIsDictionaryOpen(false)}
                  onSaveToBasket={(word, meaning, detail) => handleSaveVocab(word, meaning, detail)}
                  onAddToDifficulty={(levelLabel, detail) => {
                    const w = detail?.word || dictResult.original_text || dictSearchWord;
                    const m = detail?.meaning || dictResult.translation || '';
                    handleSaveVocab(w, m, detail);
                    showNotification(`Đã lưu "${w}" vào nhóm ${levelLabel}`);
                  }}
                  onLookupWord={(w) => {
                    setDictSearchWord(w);
                    handleSearchDictionary(w);
                  }}
                  isSaved={Boolean(dictResult.original_text && savedVocabs.some(v => v.word.toLowerCase() === dictResult.original_text.toLowerCase()))}
                  maxHeight="max-h-[55vh]"
                  showHeaderClose={false}
                />
              ) : (
                <div className="text-center py-10 text-xs text-slate-400 space-y-2">
                  <BookOpen className="w-8 h-8 text-slate-300 mx-auto" />
                  <p>Nhập từ tiếng Anh hoặc chọn từ gợi ý ở trên để xem phát âm, nghĩa ngữ cảnh và flashcard.</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 8. AI TUTOR MODAL */}
      {isAiTutorOpen && (() => {
        const modalQ = currentQ;
        const modalQKey = modalQ ? String(modalQ.id || modalQ.question_number) : '';
        const modalLoading = modalQKey ? Boolean(aiExplainLoadingMap[modalQKey]) : false;
        const modalError = modalQKey ? aiExplainErrorMap[modalQKey] : '';
        const modalText = modalQKey ? aiExplainResultMap[modalQKey] : '';
        const modalMeta = modalQKey ? aiExplainMetaMap[modalQKey] : undefined;
        const modalFollowup = modalQKey ? aiTutorFollowupAnswerMap[modalQKey] : '';

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
            <div className="bg-white dark:bg-slate-900 rounded-xl p-5 sm:p-6 w-full max-w-2xl shadow-2xl border border-slate-200 dark:border-slate-700 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-[#1E3A8A] text-white flex items-center justify-center text-xs font-bold shrink-0">
                    AI
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-bold text-slate-900 dark:text-white text-sm sm:text-base truncate">
                      Gia sư AI giải thích Câu {currentGroupLabel} (Part {partNumber})
                    </h3>
                    {modalMeta && (
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                          modalMeta.ai_used
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                        }`}>
                          {modalMeta.ai_used
                            ? `AI Pool: ${modalMeta.provider || 'AI'} • ${modalMeta.model || ''}`
                            : 'Chế độ dự phòng (Chưa có phản hồi từ AI Pool)'}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {modalQ && (
                    <button
                      type="button"
                      onClick={() => void handleExplainWithAi(modalQ, { forceRefresh: true })}
                      disabled={modalLoading}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      title="Phân tích lại bằng AI"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${modalLoading ? 'animate-spin' : ''}`} />
                      <span className="hidden sm:inline">Phân tích lại</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsAiTutorOpen(false)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                    aria-label="Đóng cửa sổ Gia sư AI"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              <div className="space-y-3 text-xs text-slate-700 dark:text-slate-200 max-h-[55vh] overflow-y-auto pr-1 leading-relaxed">
                {modalLoading ? (
                  <div className="p-8 rounded-xl bg-violet-50/60 dark:bg-violet-950/20 border border-violet-200/70 dark:border-violet-800/50 flex flex-col items-center justify-center gap-2.5 text-center">
                    <Loader2 className="w-6 h-6 text-violet-600 dark:text-violet-400 animate-spin" />
                    <p className="font-bold text-violet-900 dark:text-violet-200 text-xs sm:text-sm">
                      Gia sư AI đang phân tích câu hỏi Part {partNumber}...
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Đang xử lý ngữ cảnh, đáp án đúng và các bẫy ETS qua hệ thống AI đã cấu hình trong Admin.
                    </p>
                  </div>
                ) : modalError ? (
                  <div role="alert" className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 space-y-2">
                    <p className="text-rose-800 dark:text-rose-200 font-semibold">{modalError}</p>
                    {modalQ && (
                      <button
                        type="button"
                        onClick={() => void handleExplainWithAi(modalQ, { forceRefresh: true })}
                        className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-bold text-xs cursor-pointer"
                      >
                        Thử lại
                      </button>
                    )}
                  </div>
                ) : modalText ? (
                  <div className="p-4 bg-slate-50/80 dark:bg-slate-800/60 rounded-xl border border-slate-200/80 dark:border-slate-700">
                    {renderSafeAiExplanation(modalText)}
                  </div>
                ) : null}

                {modalFollowup && (
                  <div className="p-4 bg-violet-50/70 dark:bg-violet-950/30 rounded-xl border border-violet-200 dark:border-violet-800/60 space-y-1.5">
                    <div className="font-bold text-violet-900 dark:text-violet-200 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                      <span>Trả lời câu hỏi thêm của bạn:</span>
                    </div>
                    {renderSafeAiExplanation(modalFollowup)}
                  </div>
                )}

                {modalQ?.explanation && (
                  <details className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/50 p-3">
                    <summary className="cursor-pointer font-semibold text-slate-600 dark:text-slate-300 select-none">
                      Xem giải thích gốc từ ngân hàng đề
                    </summary>
                    {/<[a-z][\s\S]*>/i.test(modalQ.explanation) ? (
                      <div
                        className="mt-2 whitespace-pre-line text-slate-600 dark:text-slate-300 leading-relaxed [&_p]:mb-1 [&_strong]:font-bold [&_b]:font-bold"
                        dangerouslySetInnerHTML={{
                          __html: DOMPurify.sanitize(modalQ.explanation)
                        }}
                      />
                    ) : (
                      <p className="mt-2 whitespace-pre-line text-slate-600 dark:text-slate-300 leading-relaxed">
                        {modalQ.explanation}
                      </p>
                    )}
                  </details>
                )}
              </div>

              {modalQ && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!aiTutorFollowupInput.trim() || aiTutorFollowupLoading) return;
                    void handleExplainWithAi(modalQ, { userQuestion: aiTutorFollowupInput });
                  }}
                  className="flex items-center gap-2 pt-2 border-t border-slate-200 dark:border-slate-800"
                >
                  <input
                    type="text"
                    value={aiTutorFollowupInput}
                    onChange={(e) => setAiTutorFollowupInput(e.target.value)}
                    placeholder="Hỏi thêm AI về câu này (VD: Tại sao không chọn B?)"
                    className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-hidden focus:border-violet-500"
                  />
                  <button
                    type="submit"
                    disabled={!aiTutorFollowupInput.trim() || aiTutorFollowupLoading}
                    className="px-3.5 py-2 rounded-lg bg-[#1E3A8A] hover:bg-blue-800 disabled:opacity-50 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    {aiTutorFollowupLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                    <span>Hỏi thêm</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsAiTutorOpen(false)}
                    className="px-3.5 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs cursor-pointer shrink-0"
                  >
                    Đóng
                  </button>
                </form>
              )}
            </div>
          </div>
        );
      })()}

      {/* 9. REPORT MODAL */}
      {isReportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
          <div className="bg-white rounded-xl p-6 w-full max-w-md shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-rose-600">
                <Flag className="w-5 h-5" />
                <h3 className="font-bold text-slate-900 text-base">Báo lỗi Câu {currentGroupLabel}</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsReportModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <textarea
              rows={3}
              value={reportText}
              onChange={(e) => setReportText(e.target.value)}
              placeholder="Mô tả lỗi: file âm thanh không nghe được, đáp án bị sai, hoặc hình ảnh không khớp..."
              className="w-full p-3.5 rounded-lg border border-slate-300 focus:border-rose-500 text-sm outline-none resize-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsReportModalOpen(false)}
                className="px-4 py-2 rounded-lg bg-slate-100 text-slate-700 font-bold text-xs cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsReportModalOpen(false);
                  setReportText('');
                  showNotification('Đã ghi nhận báo cáo. Cảm ơn bạn đã đóng góp!');
                }}
                className="px-3.5 sm:px-5 py-2 rounded-lg bg-rose-600 text-white font-bold text-xs cursor-pointer"
              >
                Gửi báo cáo
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 10. AI GRADING & DIAGNOSTICS MODAL (Gemini DeepTutor) */}
      {isAiGradingModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-xl w-full max-w-2xl shadow-2xl border border-slate-200 overflow-hidden max-h-[90vh] flex flex-col">
            {/* Modal Header */}
            <div className="bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 text-white p-5 sm:p-6 relative shrink-0">
              <button
                type="button"
                onClick={() => setIsAiGradingModalOpen(false)}
                className="absolute top-4 right-4 p-2 text-white/70 hover:text-white rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
              <div className="flex items-center gap-2 mb-1.5">
                <span className="px-2.5 py-0.5 rounded-md bg-amber-400/20 text-amber-300 text-[11px] font-bold border border-amber-400/30 flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-amber-400" />
                  <span>
                    {aiGradingReport?.ai_powered === false
                      ? 'Chế độ dự phòng (AI Pool chưa khả dụng)'
                      : 'DeepTutor AI Grader'}
                  </span>
                </span>
                {aiGradingReport?.model_used && (
                  <span className="text-[10px] text-slate-300 font-mono">
                    Model: {aiGradingReport.model_used}
                  </span>
                )}
              </div>
              <h3 className="text-lg sm:text-xl font-black text-white">
                Báo cáo Chẩn đoán & Chấm bài AI TOEIC
              </h3>
              <p className="text-xs text-slate-300 mt-1">
                Phân tích bẫy đề thi ETS, điểm mạnh và mẹo 5 giây bứt phá điểm số.
              </p>
            </div>

            {/* Modal Body */}
            <div className="p-5 sm:p-6 overflow-y-auto space-y-5 text-slate-800 flex-1">
              {isAiGradingLoading ? (
                <div data-testid="ai-grading-skeleton" className="py-6 space-y-4 animate-pulse">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {[0, 1, 2].map((i) => (
                      <div key={i} className="h-20 rounded-lg bg-stone-100 dark:bg-slate-800/70" />
                    ))}
                  </div>
                  <div className="h-28 rounded-lg bg-stone-100 dark:bg-slate-800/70" />
                  <div className="h-20 rounded-lg bg-stone-100 dark:bg-slate-800/70" />
                </div>
              ) : aiGradingReport ? (
                <>
                  {/* Score & Verdict Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="p-3.5 rounded-lg bg-blue-50/80 border border-blue-100 space-y-1">
                      <span className="text-[10px] font-bold text-blue-700 uppercase tracking-wider">Dự đoán Điểm TOEIC</span>
                      <div className="text-lg font-black text-blue-900">{aiGradingReport.band_score_estimate || '600 - 750'}</div>
                      <span className="text-[10px] text-[#1E3A8A] font-medium">Thang điểm 10 - 990</span>
                    </div>

                    <div className="p-3.5 rounded-lg bg-emerald-50/80 border border-emerald-100 space-y-1">
                      <span className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider">Độ chính xác</span>
                      <div className="text-lg font-black text-emerald-900">{aiGradingReport.accuracy_rate || '80%'}</div>
                      <span className="text-[10px] text-emerald-600 font-medium">Tỷ lệ trả lời chuẩn</span>
                    </div>

                    <div className="p-3.5 rounded-lg bg-amber-50/80 border border-amber-100 space-y-1 sm:col-span-1">
                      <span className="text-[10px] font-bold text-amber-800 uppercase tracking-wider">Đánh giá chung</span>
                      <div className="text-xs font-bold text-amber-950 line-clamp-2">{aiGradingReport.level_verdict || 'Khá'}</div>
                    </div>
                  </div>

                  {/* Overall Comment */}
                  <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 text-xs sm:text-sm text-slate-700 leading-relaxed font-medium">
                    {aiGradingReport.overall_comment}
                  </div>

                  {/* Strengths */}
                  {aiGradingReport.strengths && aiGradingReport.strengths.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Điểm mạnh đã phát huy</span>
                      </h4>
                      <div className="space-y-1.5">
                        {aiGradingReport.strengths.map((s: string, idx: number) => (
                          <div key={idx} className="p-2.5 rounded-xl bg-emerald-50/60 border border-emerald-100 text-xs text-emerald-950 flex items-start gap-2">
                            <span className="text-emerald-600 font-bold shrink-0">✓</span>
                            <span>{s}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* ETS Traps Identified */}
                  {aiGradingReport.traps_identified && aiGradingReport.traps_identified.length > 0 && (
                    <div className="space-y-2.5">
                      <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                        <Zap className="w-3.5 h-3.5 text-amber-500" />
                        <span>Phân tích Bẫy Đề Thi ETS bạn cần tránh</span>
                      </h4>
                      <div className="space-y-2.5">
                        {aiGradingReport.traps_identified.map((t: any, idx: number) => (
                          <div key={idx} className="p-3.5 rounded-lg bg-amber-50/40 border border-amber-200/80 space-y-1.5 text-xs">
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-amber-950">Câu {t.question_number}: {t.trap_type}</span>
                            </div>
                            <p className="text-slate-600 leading-relaxed">{t.explanation}</p>
                            {t.five_second_rule && (
                              <div className="p-2.5 rounded-xl bg-white border border-amber-200 text-amber-900 font-semibold text-[11px] flex items-start gap-1.5">
                                <span>💡</span>
                                <span><b>Mẹo 5 giây DeepTutor:</b> {t.five_second_rule}</span>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Vocabulary to Learn */}
                  {aiGradingReport.vocabulary_to_learn && aiGradingReport.vocabulary_to_learn.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                        <BookOpen className="w-3.5 h-3.5 text-[#1E3A8A]" />
                        <span>Từ vựng trọng tâm cần lưu nhớ</span>
                      </h4>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {aiGradingReport.vocabulary_to_learn.map((v: any, idx: number) => (
                          <div key={idx} className="p-3 rounded-xl border border-slate-200 bg-white hover:border-blue-300 transition-colors space-y-1 text-xs">
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-blue-700">{v.word}</span>
                              <span className="text-[10px] text-slate-400 font-mono">{v.ipa}</span>
                            </div>
                            <div className="text-slate-700 font-medium">{v.meaning}</div>
                            {v.context_note && (
                              <div className="text-[10px] text-slate-400">{v.context_note}</div>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                handleSaveVocab(v.word, v.meaning);
                                showNotification(`Đã lưu "${v.word}" vào giỏ từ!`);
                              }}
                              className="mt-1 w-full py-1 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 font-semibold text-[10px] transition-colors cursor-pointer flex items-center justify-center gap-1"
                            >
                              <Plus className="w-3 h-3" />
                              <span>Lưu vào giỏ từ</span>
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Action Plan */}
                  {aiGradingReport.action_plan && aiGradingReport.action_plan.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                        <Check className="w-3.5 h-3.5 text-indigo-600" />
                        <span>Kế hoạch hành động bứt phá điểm số</span>
                      </h4>
                      <div className="space-y-1">
                        {aiGradingReport.action_plan.map((step: string, idx: number) => (
                          <div key={idx} className="p-2 rounded-xl bg-indigo-50/50 border border-indigo-100 text-xs text-indigo-950 flex items-center gap-2 font-medium">
                            <span className="w-4 h-4 rounded-md bg-indigo-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                              {idx + 1}
                            </span>
                            <span>{step}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              ) : null}
            </div>

            {/* Modal Footer */}
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between shrink-0">
              <span className="text-[11px] text-slate-500">
                Powered by Google Gemini 2.0 & DeepTutor Framework
              </span>
              <button
                type="button"
                onClick={() => setIsAiGradingModalOpen(false)}
                className="px-3.5 sm:px-5 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs shadow-xs transition-colors cursor-pointer"
              >
                Đóng báo cáo
              </button>
            </div>
          </div>
        </div>
      )}


      {/* Mobile Quick Settings Drawer */}
      {isMobileSettingsOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs">
          <div
            className="fixed inset-0"
            onClick={() => setIsMobileSettingsOpen(false)}
          />
          <div className="relative w-full sm:max-w-md bg-white rounded-t-xl sm:rounded-xl shadow-2xl p-5 z-10 max-h-[85vh] overflow-y-auto space-y-4 animate-in slide-in-from-bottom duration-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-blue-50 text-[#1E3A8A] flex items-center justify-center">
                  <Settings className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Cài đặt phòng luyện</h3>
                  <p className="text-[11px] text-slate-400">Tùy chỉnh hiển thị và công cụ học</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsMobileSettingsOpen(false)}
                className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              {partNumber <= 4 && (
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-100 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <FastForward className="w-4 h-4 text-[#1E3A8A]" />
                      <div>
                        <div className="text-xs font-bold text-slate-800">Bỏ qua đoạn mở đầu (Intro)</div>
                        <p className="text-[10px] text-slate-500">Tự động tua qua {skipIntroSeconds}s giới thiệu</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={_toggleSkipIntro}
                      className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer ${isSkipIntro ? 'bg-[#1E3A8A]' : 'bg-slate-200'}`}
                    >
                      <span className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform transform ${isSkipIntro ? 'translate-x-5' : 'translate-x-0.5'}`} />
                    </button>
                  </div>
                  <div className="pt-2 border-t border-slate-200/70">
                    <PlaybackSpeedControl value={playbackSpeed} onChange={handleSpeedChange} className="sm:w-full" />
                  </div>
                </div>
              )}

              {/* Song ngữ */}
              <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-100">
                <div className="flex items-center gap-2.5">
                  <Crown className="w-4 h-4 text-amber-500" />
                  <div>
                    <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      Song ngữ (Anh - Việt)
                      <span className="px-1.5 py-0.2 rounded-md bg-amber-100 text-amber-800 text-[10px] font-black">VIP</span>
                    </div>
                    <p className="text-[10px] text-slate-500">Hiện bản dịch câu hỏi và đáp án</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (!isVipUser) {
                      showNotification('👑 Tính năng Song ngữ chỉ dành riêng cho Gói VIP Pro.');
                      return;
                    }
                    toggleSongNgu();
                  }}
                  className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer ${isSongNgu ? 'bg-amber-400' : 'bg-slate-200'}`}
                >
                  <span className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform transform ${isSongNgu ? 'translate-x-5' : 'translate-x-0.5'}`} />
                </button>
              </div>

              {/* Dẫn chứng (Part 3, 4, 6, 7) */}
              {[3, 4, 6, 7].includes(partNumber) && (
                <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-100">
                  <div className="flex items-center gap-2.5">
                    <span className="text-sm">✍️</span>
                    <div>
                      <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                        Dẫn chứng đáp án
                        <span className="px-1.5 py-0.2 rounded-md bg-amber-100 text-amber-800 text-[10px] font-black">VIP</span>
                      </div>
                      <p className="text-[10px] text-slate-500">Đánh dấu đoạn văn/audio chứa đáp án</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (!isVipUser) {
                        showNotification('👑 Tính năng Dẫn chứng chỉ dành riêng cho Gói VIP Pro.');
                        return;
                      }
                      toggleDanChung();
                    }}
                    className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer ${isDanChung ? 'bg-emerald-500' : 'bg-slate-200'}`}
                  >
                    <span className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform transform ${isDanChung ? 'translate-x-5' : 'translate-x-0.5'}`} />
                  </button>
                </div>
              )}

              {/* Mẹo làm bài Part 5 */}
              {partNumber === 5 && (
                <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-100">
                  <div className="flex items-center gap-2.5">
                    <Lightbulb className="w-4 h-4 text-amber-500" />
                    <div>
                      <div className="text-xs font-bold text-slate-800">Mẹo làm bài Part 5</div>
                      <p className="text-[10px] text-slate-500">Hiển thị mẹo phân tích câu</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={toggleMeoLamBai}
                    className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer ${isMeoLamBai ? 'bg-[#1E3A8A]' : 'bg-slate-200'}`}
                  >
                    <span className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform transform ${isMeoLamBai ? 'translate-x-5' : 'translate-x-0.5'}`} />
                  </button>
                </div>
              )}

              {/* Từ vựng quan trọng */}
              <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-100">
                <div className="flex items-center gap-2.5">
                  <BookOpen className="w-4 h-4 text-[#1E3A8A]" />
                  <div>
                    <div className="text-xs font-bold text-slate-800">Từ vựng quan trọng</div>
                    <p className="text-[10px] text-slate-500">Gợi ý từ vựng cốt lõi trong câu</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={toggleTuVung}
                  className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer ${isTuVung ? 'bg-emerald-600' : 'bg-slate-200'}`}
                >
                  <span className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform transform ${isTuVung ? 'translate-x-5' : 'translate-x-0.5'}`} />
                </button>
              </div>

              {/* Chế độ Điền từ */}
              <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-100">
                <div className="flex items-center gap-2.5">
                  <Headphones className="w-4 h-4 text-emerald-600" />
                  <div>
                    <div className="text-xs font-bold text-slate-800">Chép chính tả / Điền từ</div>
                    <p className="text-[10px] text-slate-500">Luyện nghe gõ từ thay vì trắc nghiệm</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={toggleDienTu}
                  className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer ${isDictationMode ? 'bg-emerald-600' : 'bg-slate-200'}`}
                >
                  <span className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform transform ${isDictationMode ? 'translate-x-5' : 'translate-x-0.5'}`} />
                </button>
              </div>

              {supportsFlipChoices && (
              <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-100">
                <div className="flex items-center gap-2.5">
                  <Sparkles className="w-4 h-4 text-purple-600" />
                  <div>
                    <div className="text-xs font-bold text-slate-800">Lật từ</div>
                    <p className="text-[10px] text-slate-500">Ẩn phương án để tự trả lời trước</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={toggleLatTu}
                  aria-label="Lật từ trong cài đặt"
                  aria-pressed={isLatTu}
                  className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer ${isLatTu ? 'bg-[#1E3A8A]' : 'bg-slate-200'}`}
                >
                  <span className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform transform ${isLatTu ? 'translate-x-5' : 'translate-x-0.5'}`} />
                </button>
              </div>
              )}

              {/* Tự động chuyển câu */}
              <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-100">
                <div className="flex items-center gap-2.5">
                  <Zap className="w-4 h-4 text-amber-500" />
                  <div>
                    <div className="text-xs font-bold text-slate-800">Tự động chuyển câu</div>
                    <p className="text-[10px] text-slate-500">Chuyển sang câu kế sau khi chọn đáp án</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={toggleAutoAdvance}
                  className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer ${isAutoAdvance ? 'bg-[#1E3A8A]' : 'bg-slate-200'}`}
                >
                  <span className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform transform ${isAutoAdvance ? 'translate-x-5' : 'translate-x-0.5'}`} />
                </button>
              </div>

              {/* Hiển thị giải thích */}
              <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-100">
                <div className="flex items-center gap-2.5">
                  <BookOpen className="w-4 h-4 text-[#1E3A8A]" />
                  <div>
                    <div className="text-xs font-bold text-slate-800">Hiển thị giải thích</div>
                    <p className="text-[10px] text-slate-500">Ẩn hoặc hiện lời giải sau khi nộp câu</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={toggleShowExplanation}
                  className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer ${isShowExplanation ? 'bg-[#1E3A8A]' : 'bg-slate-200'}`}
                  aria-label={isShowExplanation ? 'Tắt hiển thị giải thích' : 'Bật hiển thị giải thích'}
                >
                  <span className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform transform ${isShowExplanation ? 'translate-x-5' : 'translate-x-0.5'}`} />
                </button>
              </div>

              {/* SFX Âm thanh */}
              <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-100">
                <div className="flex items-center gap-2.5">
                  <Volume2 className="w-4 h-4 text-slate-600" />
                  <div>
                    <div className="text-xs font-bold text-slate-800">Hiệu ứng âm thanh (SFX)</div>
                    <p className="text-[10px] text-slate-500">Âm thanh vui tai khi làm đúng/sai</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={toggleSfx}
                  className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer ${isSfxEnabled ? 'bg-[#1E3A8A]' : 'bg-slate-200'}`}
                >
                  <span className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform transform ${isSfxEnabled ? 'translate-x-5' : 'translate-x-0.5'}`} />
                </button>
              </div>

              {/* Annotator (Công cụ chú thích) */}
              <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-100">
                <div className="flex items-center gap-2.5">
                  <PenTool className="w-4 h-4 text-rose-500" />
                  <div>
                    <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      Công cụ chú thích
                      <span className="px-1.5 py-0.2 rounded-md bg-amber-100 text-amber-800 text-[10px] font-black">VIP</span>
                    </div>
                    <p className="text-[10px] text-slate-500">Vẽ, highlight, hình khối & ghi chú lên bài thi</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (!isVipUser) {
                      showNotification('👑 Tính năng Chú thích chỉ dành riêng cho Gói VIP Pro.');
                      return;
                    }
                    toggleAnnotator();
                  }}
                  className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer ${isAnnotatorActive ? 'bg-rose-500' : 'bg-slate-200'}`}
                >
                  <span className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform transform ${isAnnotatorActive ? 'translate-x-5' : 'translate-x-0.5'}`} />
                </button>
              </div>

              {/* Nút nổi Gia sư AI cá nhân hóa */}
              <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-100">
                <div className="flex items-center gap-2.5">
                  <Bot className="w-4 h-4 text-violet-600" />
                  <div>
                    <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      Nút nổi Gia sư AI
                      <span className="px-1.5 py-0.2 rounded-md bg-violet-100 text-violet-800 text-[10px] font-bold">Mặc định bật</span>
                    </div>
                    <p className="text-[10px] text-slate-500">Bật/tắt nút màu tím ở góc phải màn hình</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={toggleFloatingAITutor}
                  className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer ${globalSettings.showFloatingAITutor ? 'bg-gradient-to-r from-violet-600 to-indigo-600' : 'bg-slate-200'}`}
                  title={globalSettings.showFloatingAITutor ? 'Đang bật - Nhấn để ẩn' : 'Đang tắt - Nhấn để hiện'}
                >
                  <span className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform transform ${globalSettings.showFloatingAITutor ? 'translate-x-5' : 'translate-x-0.5'}`} />
                </button>
              </div>

              {/* Nút nổi Tin nhắn */}
              <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-100">
                <div className="flex items-center gap-2.5">
                  <MessageSquare className="w-4 h-4 text-[#1E3A8A]" />
                  <div>
                    <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      Nút nổi Tin nhắn
                      <span className="px-1.5 py-0.2 rounded-md bg-blue-100 text-blue-800 text-[10px] font-bold">Mặc định bật</span>
                    </div>
                    <p className="text-[10px] text-slate-500">Bật/tắt nút màu xanh ở góc phải màn hình</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={toggleFloatingChat}
                  className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer ${globalSettings.showFloatingChat ? 'bg-[#1E3A8A]' : 'bg-slate-200'}`}
                  title={globalSettings.showFloatingChat ? 'Đang bật - Nhấn để ẩn' : 'Đang tắt - Nhấn để hiện'}
                >
                  <span className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform transform ${globalSettings.showFloatingChat ? 'translate-x-5' : 'translate-x-0.5'}`} />
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setIsMobileSettingsOpen(false)}
              className="w-full py-2.5 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white font-bold text-xs shadow-xs transition-colors cursor-pointer"
            >
              Đóng cài đặt
            </button>
          </div>
        </div>
      )}

            {/* Vocab Basket Modal */}
      <VocabBasketModal
        isOpen={isVocabBasketOpen}
        onClose={() => setIsVocabBasketOpen(false)}
        onNavigate={onNavigate}
      />

      {isBookmarkDrawerOpen && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/55 p-4" role="presentation">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="question-bookmarks-title"
            className="w-full max-w-2xl max-h-[85vh] overflow-hidden rounded-xl bg-white shadow-2xl"
          >
            <header className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h2 id="question-bookmarks-title" className="text-lg font-black text-slate-900">Câu đã đánh dấu</h2>
                <p className="text-xs text-slate-500">Được lưu riêng cho tài khoản của bạn.</p>
              </div>
              <button
                type="button"
                onClick={() => setIsBookmarkDrawerOpen(false)}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
              >
                Đóng
              </button>
            </header>
            <div className="max-h-[calc(85vh-76px)] overflow-y-auto p-4">
              {savedBookmarks.length === 0 ? (
                <p className="rounded-lg bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
                  Chưa có câu nào được đánh dấu.
                </p>
              ) : (
                <ul className="space-y-2">
                  {savedBookmarks.map((bookmark) => (
                    <li key={bookmark.id} className="flex items-start gap-3 rounded-lg border border-slate-200 p-3">
                      <Star className="mt-0.5 h-4 w-4 shrink-0 fill-amber-400 text-amber-400" />
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                          Part {bookmark.partNumber} · Câu {bookmark.questionNumber}
                        </p>
                        <p className="mt-1 line-clamp-2 text-sm text-slate-800">
                          {bookmark.questionText || 'Câu hỏi đã đánh dấu'}
                        </p>
                        <div className="mt-2 flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => {
                              const target = new URL(bookmark.sourceUrl, window.location.origin);
                              setIsBookmarkDrawerOpen(false);
                              if (onNavigate) onNavigate(`${target.pathname}${target.search}`);
                              else window.location.assign(target.href);
                            }}
                            className="text-xs font-bold text-blue-700 hover:underline"
                          >
                            Mở lại câu
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const updated = questionBookmarkService.remove(bookmark.id, user?.id);
                              setSavedBookmarks(updated);
                              setFlaggedItems((previous) => ({ ...previous, [bookmark.questionId]: false }));
                            }}
                            className="text-xs font-semibold text-slate-500 hover:text-rose-600"
                          >
                            Bỏ đánh dấu
                          </button>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>
      )}

      {/* Global Toast Notification */}
      {toastMessage && (
        <div className="fixed top-18 left-1/2 -translate-x-1/2 z-50 bg-slate-900/90 backdrop-blur-md text-white px-5 py-2.5 rounded-xl text-xs font-bold shadow-xl border border-white/10 animate-bounce">
          {toastMessage}
        </div>
      )}
    </div>
  );
};

export const FocusedPracticeRoom: React.FC<FocusedPracticeRoomProps> = (props) => {
  const { user } = useAuth();

  if (!user) {
    return (
      <AuthRequiredGate
        featureName="Phòng luyện tập chuyên sâu"
        featureDesc="Luyện tập câu hỏi chuẩn ETS với audio phòng thi, phân tích ngữ cảnh và chấm điểm AI."
        onNavigate={props.onNavigate || (() => {})}
      />
    );
  }

  return <FocusedPracticeRoomInner {...props} />;
};
