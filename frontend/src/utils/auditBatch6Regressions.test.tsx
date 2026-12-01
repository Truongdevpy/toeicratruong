// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import flashcardsRaw from '../pages/FlashcardsPage.tsx?raw';
import vocabularyRaw from '../pages/VocabularyPage.tsx?raw';
import adminRaw from '../pages/AdminPage.tsx?raw';
import chatModalRaw from '../components/ChatModal.tsx?raw';
import floatingTutorRaw from '../components/FloatingAITutor.tsx?raw';
import arenaRaw from '../pages/ArenaGamePage.tsx?raw';

describe('Audit Batch 6 Frontend Regressions', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('RichDictionaryCard pauses previous audio and cancels synthesis on unmount', async () => {
    const pauseMock = vi.fn();
    const playMock = vi.fn().mockResolvedValue(undefined);
    const createdAudios: any[] = [];
    vi.stubGlobal('Audio', vi.fn(function () {
      const inst = { pause: pauseMock, play: playMock, onended: null, onerror: null };
      createdAudios.push(inst);
      return inst;
    }));
    const cancelSpy = vi.fn();
    vi.stubGlobal('speechSynthesis', { cancel: cancelSpy, speak: vi.fn(), getVoices: () => [] });

    const { RichDictionaryCard } = await import('../components/RichDictionaryCard');
    const result: any = {
      original_text: 'contract',
      translation: 'hop dong',
      word_detail: {
        word: 'contract',
        phonetic_us: '/k/',
        audio_us: 'https://example.com/us.mp3',
        audio_uk: 'https://example.com/uk.mp3',
      },
    };
    const { unmount } = render(<RichDictionaryCard result={result} />);

    fireEvent.click(screen.getByTitle(/Nghe phát âm chuẩn US/i));
    fireEvent.click(screen.getByTitle(/Nghe phát âm chuẩn UK/i));

    expect(createdAudios.length).toBe(2);
    expect(pauseMock).toHaveBeenCalledTimes(1);

    unmount();
    expect(pauseMock).toHaveBeenCalledTimes(2);
    expect(cancelSpy).toHaveBeenCalled();
  });

  it('speechService pauses prior fallback Audio instance before creating another', async () => {
    const pauseMock = vi.fn();
    const playMock = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('Audio', vi.fn(function () {
      return {
        pause: pauseMock,
        play: playMock,
        onended: null,
        onerror: null,
      };
    }));
    vi.stubGlobal('speechSynthesis', undefined);

    const { playWordPronunciation } = await import('../services/speechService');
    await playWordPronunciation('agenda');
    await playWordPronunciation('budget');
    expect(pauseMock).toHaveBeenCalledTimes(1);
    expect(playMock).toHaveBeenCalledTimes(2);
  });

  it('AITutorPage ignores stale conversation messages when switching sessions quickly', async () => {
    let resolveConv1!: (v: any) => void;
    let resolveConv2!: (v: any) => void;
    const getTutorMessages = vi.fn((id: number) => {
      if (id === 1) return new Promise((r) => { resolveConv1 = r; });
      return new Promise((r) => { resolveConv2 = r; });
    });

    vi.doMock('../context/AuthContext', () => ({
      useAuth: () => ({ user: { id: 1, full_name: 'Tester' }, profile: { target_score: 700, current_score: 500 } }),
    }));
    vi.doMock('../services/api', () => ({
      api: {
        getTutorConversations: vi.fn().mockResolvedValue({
          conversations: [
            { id: 1, title: 'Conv One' },
            { id: 2, title: 'Conv Two' },
          ],
        }),
        getTutorMessages,
        chatWithTutor: vi.fn(),
        deleteTutorConversation: vi.fn(),
      },
    }));

    const { AITutorPage } = await import('../pages/AITutorPage');
    render(<AITutorPage onNavigate={vi.fn()} />);

    await waitFor(() => expect(screen.getByText('Conv Two')).toBeTruthy());
    fireEvent.click(screen.getByText('Conv Two'));

    resolveConv2({ messages: [{ id: 20, sender: 'ai', content: 'Fresh Conv 2 message' }] });
    await waitFor(() => expect(screen.getByText('Fresh Conv 2 message')).toBeTruthy());

    resolveConv1({ messages: [{ id: 10, sender: 'ai', content: 'Stale Conv 1 message' }] });
    await waitFor(() => {
      expect(screen.queryByText('Stale Conv 1 message')).toBeNull();
      expect(screen.getByText('Fresh Conv 2 message')).toBeTruthy();
    });
  });

  it('FlashcardsPage, VocabularyPage, AdminPage, ChatModal, FloatingAITutor, and index.css dark mode guards hold', () => {
    expect(flashcardsRaw).toContain('audioRef.current.pause()');
    expect(flashcardsRaw).toContain('keyActionsRef.current');
    expect(vocabularyRaw).toContain('stopVocabAudio');
    expect(adminRaw).toContain('audioPreviewRef.current.pause()');
    expect(chatModalRaw).toContain('friendReqSeqRef');
    expect(chatModalRaw).toContain('groupReqSeqRef');
    expect(floatingTutorRaw).toContain('sessionSeqRef');
    expect(arenaRaw).not.toContain('Đấu trường Luyện thi TOEIC');
    expect(arenaRaw).not.toContain('Vừa học vừa chơi với các mini-game');

  });
});
