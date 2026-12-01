// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import dictationRaw from '../pages/DictationPracticePage.tsx?raw';
import speakingRaw from '../pages/SpeakingPracticePage.tsx?raw';
import mockTestsRaw from '../pages/MockTestsPage.tsx?raw';
import listeningRaw from '../pages/ListeningPracticePage.tsx?raw';
import duoModalRaw from '../components/grammar/DuolingoPracticeModal.tsx?raw';
import vocabPageRaw from '../pages/VocabularyPage.tsx?raw';

describe('Audit Batch 4 Frontend Regressions', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('VocabPracticeModal Space shortcut toggles SpeechRecognition start then stop without stale isRecording closure', async () => {
    const startSpy = vi.fn();
    const stopSpy = vi.fn();
    const abortSpy = vi.fn();

    class MockSpeechRecognition {
      lang = 'en-US';
      continuous = false;
      interimResults = false;
      onresult: any = null;
      onerror: any = null;
      onend: any = null;
      start = startSpy;
      stop = stopSpy;
      abort = abortSpy;
    }

    (window as any).SpeechRecognition = MockSpeechRecognition;
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockResolvedValue({
          getTracks: () => [{ stop: vi.fn() }],
        }),
      },
    });

    const { VocabPracticeModal } = await import('../components/vocabulary/VocabPracticeModal');
    const node = {
      id: 'unit1-lesson1',
      unitIndex: 0,
      nodeIndex: 0,
      title: 'Lesson 1',
      xpReward: 20,
      wordCount: 2,
    } as any;
    const words = [
      { id: 'w1', word: 'contract', meaning: 'hợp đồng', part_of_speech: 'n', ipa: 'ˈkɒntrækt', example: '' },
      { id: 'w2', word: 'deadline', meaning: 'hạn chót', part_of_speech: 'n', ipa: 'ˈdedlaɪn', example: '' },
    ] as any[];

    render(
      <VocabPracticeModal
        userId="u1"
        node={node}
        words={words}
        hearts={5}
        isVip={false}
        onClose={vi.fn()}
        onComplete={vi.fn()}
      />
    );

    // card -> mcq -> fill -> speak
    fireEvent.keyDown(window, { key: 'Enter' }); // card -> mcq
    fireEvent.keyDown(window, { key: '1' });     // select option 1
    fireEvent.keyDown(window, { key: 'Enter' }); // mcq -> fill
    const input = screen.getByRole('textbox');
    fireEvent.change(input, { target: { value: 'contract' } });
    fireEvent.keyDown(input, { key: 'Enter' }); // check typed
    fireEvent.keyDown(window, { key: 'Enter' }); // fill -> speak

    // Press Space to start recording
    await act(async () => { fireEvent.keyDown(window, { key: ' ' }); });
    await waitFor(() => expect(startSpy).toHaveBeenCalledTimes(1));

    // Press Space again while recording -> must call stop(), NOT start() a second time
    fireEvent.keyDown(window, { key: ' ' });
    await waitFor(() => expect(stopSpy).toHaveBeenCalledTimes(1));
    expect(startSpy).toHaveBeenCalledTimes(1);
  });

  it('DictationPracticePage challenge-switch effect does not depend on skipIntroSeconds/isSkipIntro so duration load never wipes typing', () => {
    const marker = '// Switch challenge in runner (must NOT wipe userInput/result when duration loads or skip-intro toggles)';
    const idx = dictationRaw.indexOf(marker);
    expect(idx).toBeGreaterThan(-1);
    const slice = dictationRaw.slice(idx, idx + 1200);
    expect(slice).toContain('[activeChallengeIndex, viewMode, clearSafeTimeout, setSafeTimeout]');
    expect(slice).not.toContain('skipIntroSeconds]');
  });

  it('SpeakingPracticePage uses stable timer boolean dependency and ref-backed shadowing keyboard shortcuts', () => {
    expect(speakingRaw).toContain('const isEtsTimerRunning = Boolean(activeTest && etsTimeLeft > 0);');
    expect(speakingRaw).toContain('}, [isEtsTimerRunning]);');
    expect(speakingRaw).toContain('const shadowingKeyActionsRef = useRef(');
    expect(speakingRaw).not.toContain('}, [activeTest, etsTimeLeft]);');
  });

  it('MockTestsPage persists resolvedTargetPart and does not show raw error messages', () => {
    expect(mockTestsRaw).toContain('targetPart: resolvedTargetPart,');
    expect(mockTestsRaw).not.toContain("alert('Không thể tải bài thi: ' + (e?.message");
    expect(mockTestsRaw).not.toContain("alert('Không thể tải bài luyện tập: ' + (err?.message");
  });

  it('ListeningPracticePage, DuolingoPracticeModal, and VocabularyPage avoid stale keyboard handlers and dead score ternary', () => {
    expect(listeningRaw).toContain('const listeningKeyActionsRef = useRef(');
    expect(duoModalRaw).toContain('const duoKeyActionsRef = useRef(');
    expect(vocabPageRaw).not.toContain('selectedQuizOption === currentW.meaning ? 0 : 0');
  });

  it('MockTestsPage keeps handleSelectAnswer pure, tracks recording elapsed seconds via ref, and AudioPlayer reads latest skipIntroRef', async () => {
    const audioPlayerRaw = (await import('../components/AudioPlayer.tsx?raw')).default;
    expect(mockTestsRaw).toContain('const answersRef = useRef<Record<string, string>>(answers);');
    expect(mockTestsRaw).toContain('const examKeyActionsRef = useRef({');
    expect(mockTestsRaw).toContain('recordingStartedAtRef.current = Date.now();');
    expect(mockTestsRaw).not.toContain('[Đã thu âm: ${recordingSeconds}s]');
    expect(audioPlayerRaw).toContain('const skipIntroRef = useRef({');
  });
});
