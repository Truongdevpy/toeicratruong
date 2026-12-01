// -*- coding: utf-8 -*-
import { GameId, UserGamePreference, UserGameStat } from './gameTypes';

const getStorageKey = (key: string, userId?: string | number) => `${key}_${userId ?? 'guest'}`;

const DEFAULT_PREF: UserGamePreference = {
  questionCount: 10,
  selectedOptionId: 'all',
  showHints: true
};

export const gameStorageService = {
  getPreferences(gameId: GameId, defaultOptionId = 'all', userId?: string | number): UserGamePreference {
    try {
      const raw = localStorage.getItem(getStorageKey('toeic_game_user_preferences_v1', userId));
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed[gameId]) {
          return {
            questionCount: parsed[gameId].questionCount || 10,
            selectedOptionId: parsed[gameId].selectedOptionId || defaultOptionId,
            showHints: parsed[gameId].showHints !== undefined ? parsed[gameId].showHints : true,
            lastPlayedAt: parsed[gameId].lastPlayedAt
          };
        }
      }
    } catch {}
    return { ...DEFAULT_PREF, selectedOptionId: defaultOptionId };
  },

  savePreferences(gameId: GameId, pref: Partial<UserGamePreference>, userId?: string | number) {
    try {
      const prefsKey = getStorageKey('toeic_game_user_preferences_v1', userId);
      const raw = localStorage.getItem(prefsKey);
      const parsed = raw ? JSON.parse(raw) : {};
      parsed[gameId] = {
        ...(parsed[gameId] || DEFAULT_PREF),
        ...pref,
        lastPlayedAt: new Date().toISOString()
      };
      localStorage.setItem(prefsKey, JSON.stringify(parsed));
      localStorage.setItem(getStorageKey('toeic_last_played_game_id', userId), gameId);
    } catch {}
  },

  getStats(gameId: GameId, userId?: string | number): UserGameStat {
    try {
      const raw = localStorage.getItem(getStorageKey('toeic_game_user_stats_v1', userId));
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed[gameId]) {
          return parsed[gameId];
        }
      }
    } catch {}
    return {
      highScore: 0,
      playCount: 0
    };
  },

  recordGameResult(gameId: GameId, score: number, userId?: string | number) {
    try {
      const statsKey = getStorageKey('toeic_game_user_stats_v1', userId);
      const raw = localStorage.getItem(statsKey);
      const parsed = raw ? JSON.parse(raw) : {};
      const current = parsed[gameId] || { highScore: 0, playCount: 0 };
      const nextStat: UserGameStat = {
        highScore: Math.max(current.highScore, score),
        playCount: current.playCount + 1,
        lastScore: score,
        lastPlayedAt: new Date().toISOString()
      };
      parsed[gameId] = nextStat;
      localStorage.setItem(statsKey, JSON.stringify(parsed));
      localStorage.setItem(getStorageKey('toeic_last_played_game_id', userId), gameId);
    } catch {}
  },

  getLastPlayedGameId(userId?: string | number): GameId | null {
    try {
      const id = localStorage.getItem(getStorageKey('toeic_last_played_game_id', userId));
      if (id) return id as GameId;
    } catch {}
    return null;
  },

  getPlayedWords(category: 'vocab' | 'grammar' | 'listening' | 'photo', userId?: string | number): string[] {
    try {
      const raw = localStorage.getItem(getStorageKey(`toeic_game_played_${category}_v1`, userId));
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  },

  recordPlayedWord(category: 'vocab' | 'grammar' | 'listening' | 'photo', key: string, userId?: string | number) {
    if (!key) return;
    this.recordPlayedWords(category, [key], userId);
  },

  recordPlayedWords(category: 'vocab' | 'grammar' | 'listening' | 'photo', keys: string[], userId?: string | number, maxHistory = 500) {
    if (!keys || !keys.length) return;
    try {
      const storageKey = getStorageKey(`toeic_game_played_${category}_v1`, userId);
      const existing = this.getPlayedWords(category, userId);
      const existingSet = new Set(existing);
      const next = [...existing];
      for (const k of keys) {
        const norm = (k || '').trim().toLowerCase();
        if (norm && !existingSet.has(norm)) {
          next.push(norm);
          existingSet.add(norm);
        }
      }
      const trimmed = next.length > maxHistory ? next.slice(next.length - maxHistory) : next;
      localStorage.setItem(storageKey, JSON.stringify(trimmed));
    } catch {}
  },

  clearPlayedWords(category?: 'vocab' | 'grammar' | 'listening' | 'photo', userId?: string | number) {
    try {
      if (category) {
        localStorage.removeItem(getStorageKey(`toeic_game_played_${category}_v1`, userId));
      } else {
        ['vocab', 'grammar', 'listening', 'photo'].forEach((c) => {
          localStorage.removeItem(getStorageKey(`toeic_game_played_${c}_v1`, userId));
        });
      }
    } catch {}
  }
};
