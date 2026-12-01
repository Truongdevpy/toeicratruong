// -*- coding: utf-8 -*-
import { historyStore } from './historyStore';

const LEVEL_PROGRESS_STORAGE_KEY = 'toeic_practice_level_progress_v2';
const SAVED_VOCAB_KEY = 'toeic_saved_vocab';

function scopedPracticeKey(base: string, scope: string): string {
  return `${base}_${scope}`;
}

export interface LevelProgressRecord {
  totalQuestions: number;
  answeredQuestions: Record<string, { choice: string; isCorrect: boolean; timestamp: number }>;
  correctQuestionIds: string[];
  wrongQuestionIds: string[];
  lastStudiedAt?: string;
}

export interface SavedVocabItem {
  word: string;
  meaning: string;
  context?: string;
  part?: number | string;
  level?: string;
  savedAt: string;
}

// Real user progress map - No fake hardcoded counts
const DEFAULT_SEEDS: Record<string, LevelProgressRecord> = {};
const DEFAULT_VOCAB_SEEDS: SavedVocabItem[] = [];

class PracticeProgressStore {
  private progressMap: Record<string, LevelProgressRecord> = {};
  private savedVocabs: SavedVocabItem[] = [];
  private userScope: string = 'guest';
  private listeners: Set<() => void> = new Set();

  constructor() {
    this.subscribe = this.subscribe.bind(this);
    this.setUserScope = this.setUserScope.bind(this);
    this.getSavedVocabs = this.getSavedVocabs.bind(this);
    this.addSavedVocab = this.addSavedVocab.bind(this);
    this.removeSavedVocab = this.removeSavedVocab.bind(this);
    this.clearAllSavedVocabs = this.clearAllSavedVocabs.bind(this);
    this.getLevelData = this.getLevelData.bind(this);
    this.getLevelStats = this.getLevelStats.bind(this);
    this.recordAnswer = this.recordAnswer.bind(this);
    this.resetLevel = this.resetLevel.bind(this);
    this.updateTotalQuestions = this.updateTotalQuestions.bind(this);
    this.loadFromStorage();
  }

  public setUserScope(userId?: number | string | null) {
    const nextScope = userId ? String(userId) : 'guest';
    if (this.userScope === nextScope) return;
    this.userScope = nextScope;
    this.progressMap = {};
    this.savedVocabs = [];
    this.loadFromStorage();
    this.notifyListeners();
  }

  private loadFromStorage() {
    try {
      const raw = localStorage.getItem(scopedPracticeKey(LEVEL_PROGRESS_STORAGE_KEY, this.userScope));
      if (raw) {
        this.progressMap = JSON.parse(raw);
      } else {
        this.progressMap = { ...DEFAULT_SEEDS };
        this.saveProgressToStorage();
      }
    } catch {
      this.progressMap = { ...DEFAULT_SEEDS };
    }

    try {
      const rawVocab = localStorage.getItem(scopedPracticeKey(SAVED_VOCAB_KEY, this.userScope));
      if (rawVocab) {
        this.savedVocabs = JSON.parse(rawVocab);
      } else {
        this.savedVocabs = [...DEFAULT_VOCAB_SEEDS];
        this.saveVocabToStorage();
      }
    } catch {
      this.savedVocabs = [...DEFAULT_VOCAB_SEEDS];
    }
  }

  private saveProgressToStorage() {
    try {
      localStorage.setItem(scopedPracticeKey(LEVEL_PROGRESS_STORAGE_KEY, this.userScope), JSON.stringify(this.progressMap));
      this.notifyListeners();
    } catch {}
  }

  private saveVocabToStorage() {
    try {
      localStorage.setItem(scopedPracticeKey(SAVED_VOCAB_KEY, this.userScope), JSON.stringify(this.savedVocabs));
      this.notifyListeners();
    } catch {}
  }

  public subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notifyListeners() {
    this.listeners.forEach((fn) => {
      try {
        fn();
      } catch {}
    });
  }

  public updateTotalQuestions(levelKey: string, total: number) {
    if (typeof total === 'number' && total > 0) {
      const data = this.getLevelData(levelKey, total);
      data.totalQuestions = total;
      this.saveProgressToStorage();
      this.notifyListeners();
    }
  }

  public getLevelData(levelKey: string, initialTotal?: number): LevelProgressRecord {
    if (!this.progressMap[levelKey]) {
      this.progressMap[levelKey] = {
        totalQuestions: initialTotal && initialTotal > 0 ? initialTotal : 0,
        answeredQuestions: {},
        correctQuestionIds: [],
        wrongQuestionIds: []
      };
    } else if (initialTotal && initialTotal > 0) {
      this.progressMap[levelKey].totalQuestions = initialTotal;
    }
    return this.progressMap[levelKey];
  }

  public getLevelStats(levelKey: string, fallbackTotal?: number) {
    const data = this.getLevelData(levelKey, fallbackTotal);
    if (fallbackTotal && fallbackTotal > 0 && data.totalQuestions !== fallbackTotal) {
      data.totalQuestions = fallbackTotal;
      this.saveProgressToStorage();
    }
    const total = (fallbackTotal && fallbackTotal > 0) ? fallbackTotal : (data.totalQuestions || 0);
    const correctCount = data.correctQuestionIds.length;
    const wrongCount = data.wrongQuestionIds.length;
    const answered = correctCount + wrongCount;

    return {
      total,
      answered,
      correct: correctCount,
      wrong: wrongCount,
      correctIds: data.correctQuestionIds,
      wrongIds: data.wrongQuestionIds
    };
  }

  /** Return question IDs answered in any practice filter for a Part.
   * Level and topic filters have separate progress keys, so resuming a
   * different filter must still recognize questions already completed.
   */
  public getAnsweredQuestionIds(partNumber?: number): string[] {
    const ids = new Set<string>();
    Object.entries(this.progressMap).forEach(([levelKey, record]) => {
      if (partNumber != null && !levelKey.startsWith(`part${partNumber}_`)) return;
      Object.keys(record.answeredQuestions || {}).forEach((questionId) => ids.add(String(questionId)));
    });
    return Array.from(ids);
  }

  public recordAnswer(
    levelKey: string,
    questionId: string,
    choice: string,
    isCorrect: boolean,
    totalQuestionsCount?: number,
    updateHistory = true,
  ) {
    const qStr = String(questionId);
    const data = this.getLevelData(levelKey);
    if (totalQuestionsCount) {
      data.totalQuestions = totalQuestionsCount;
    }

    data.answeredQuestions[qStr] = {
      choice,
      isCorrect,
      timestamp: Date.now()
    };

    if (isCorrect) {
      if (!data.correctQuestionIds.includes(qStr)) {
        data.correctQuestionIds.push(qStr);
      }
      data.wrongQuestionIds = data.wrongQuestionIds.filter((id) => id !== qStr);
      if (updateHistory) historyStore.markQuestionCorrect(qStr);
    } else {
      if (!data.wrongQuestionIds.includes(qStr)) {
        data.wrongQuestionIds.push(qStr);
      }
      data.correctQuestionIds = data.correctQuestionIds.filter((id) => id !== qStr);
      if (updateHistory) historyStore.markQuestionIncorrect(qStr);
    }

    data.lastStudiedAt = new Date().toISOString();
    this.progressMap[levelKey] = data;
    this.saveProgressToStorage();
  }

  public resetLevel(levelKey: string) {
    const data = this.getLevelData(levelKey);
    // Unmark questions from correctQuestions in historyStore if desired, or simply reset level progress
    data.answeredQuestions = {};
    data.correctQuestionIds = [];
    data.wrongQuestionIds = [];
    data.lastStudiedAt = undefined;
    this.progressMap[levelKey] = data;
    this.saveProgressToStorage();
  }

  // Vocabulary Basket methods
  public getSavedVocabs(levelKey?: string): SavedVocabItem[] {
    if (!levelKey) return this.savedVocabs;
    const norm = levelKey.toLowerCase();
    return this.savedVocabs.filter((v) => {
      const ctx = (v.context || '').toLowerCase();
      return ctx.includes(norm) || (!ctx && norm.includes('level 1'));
    });
  }

  public addSavedVocab(item: { word: string; meaning: string; context?: string; part?: number | string; level?: string }): boolean {
    const cleanWord = item.word.trim();
    if (!cleanWord) return false;
    const exists = this.savedVocabs.some((v) => v.word.toLowerCase() === cleanWord.toLowerCase());
    if (exists) {
      // Update part or context if not previously set
      this.savedVocabs = this.savedVocabs.map((v) => {
        if (v.word.toLowerCase() === cleanWord.toLowerCase()) {
          return {
            ...v,
            part: v.part || item.part,
            level: v.level || item.level,
            meaning: v.meaning || item.meaning || '',
            context: v.context || item.context || ''
          };
        }
        return v;
      });
      this.saveVocabToStorage();
      return false;
    }

    this.savedVocabs = [
      {
        word: cleanWord,
        meaning: item.meaning || '',
        context: item.context || '',
        part: item.part,
        level: item.level,
        savedAt: new Date().toISOString()
      },
      ...this.savedVocabs
    ];
    this.saveVocabToStorage();
    return true;
  }

  public removeSavedVocab(word: string) {
    const cleanWord = word.trim().toLowerCase();
    this.savedVocabs = this.savedVocabs.filter((v) => v.word.toLowerCase() !== cleanWord);
    this.saveVocabToStorage();
  }

  public clearAllSavedVocabs() {
    this.savedVocabs = [];
    this.saveVocabToStorage();
  }

  public getAllLevelAttempts(): Array<{
    questionId: string;
    part: number;
    topic?: string;
    questionText?: string;
    selectedOption: string;
    correctOption: string;
    isCorrect: boolean;
    timeSpentSec?: number;
    createdAt?: string;
  }> {
    const list: any[] = [];
    Object.entries(this.progressMap).forEach(([lvlKey, rec]) => {
      let pNum = 5;
      if (lvlKey.startsWith('part')) {
        const m = lvlKey.match(/part(\d+)/);
        if (m) pNum = parseInt(m[1], 10);
      }
      Object.entries(rec.answeredQuestions || {}).forEach(([qid, ans]) => {
        list.push({
          questionId: qid,
          part: pNum,
          topic: `Part ${pNum}`,
          questionText: `Câu hỏi Part ${pNum}`,
          selectedOption: ans.choice || 'A',
          correctOption: ans.isCorrect ? (ans.choice || 'A') : 'B',
          isCorrect: ans.isCorrect,
          timeSpentSec: 25,
          createdAt: new Date(ans.timestamp || Date.now()).toISOString()
        });
      });
    });
    return list;
  }
}

export const practiceProgressStore = new PracticeProgressStore();
