// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import placementRaw from '../pages/PlacementTestPage.tsx?raw';
import mockTestsRaw from '../pages/MockTestsPage.tsx?raw';
import speakingRaw from '../pages/SpeakingPracticePage.tsx?raw';
import writingRaw from '../pages/WritingPracticePage.tsx?raw';
import vocabRaw from '../pages/VocabularyPage.tsx?raw';

describe('Audit Batch 5 Frontend Regressions', () => {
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

  it('PlacementTestPage computes time_spent_seconds from API duration_minutes instead of hardcoded 25*60', async () => {
    const submitPlacementTest = vi.fn().mockResolvedValue({ status: 'ok' });
    const getPlacementQuestions = vi.fn().mockResolvedValue({
      test_type: 'custom',
      total_questions: 1,
      duration_minutes: 45,
      questions: [
        {
          id: 'q-p5-1',
          part: 5,
          question_number: 1,
          question_text: 'Choose the best answer.',
          option_a: 'A',
          option_b: 'B',
          option_c: 'C',
          option_d: 'D',
        },
      ],
    });

    vi.doMock('../context/AuthContext', () => ({
      useAuth: () => ({ user: { id: 1, email: 'a@b.com', full_name: 'Tester', role: 'student' } }),
    }));
    vi.doMock('../services/api', () => ({
      api: {
        getPlacementQuestions,
        submitPlacementTest,
      },
    }));

    const { PlacementTestPage } = await import('../pages/PlacementTestPage');
    const onNavigate = vi.fn();
    render(<PlacementTestPage onNavigate={onNavigate} />);

    fireEvent.click(screen.getByRole('button', { name: /Bắt đầu làm bài thi/i }));
    await waitFor(() => expect(getPlacementQuestions).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByText('Choose the best answer.')).toBeTruthy());

    fireEvent.click(screen.getAllByRole('button', { name: /Nộp bài/i })[0]);
    await waitFor(() => expect(screen.getByRole('button', { name: /Đồng ý nộp/i })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /Đồng ý nộp/i }));

    await waitFor(() => expect(submitPlacementTest).toHaveBeenCalledTimes(1));
    const submittedPayload = submitPlacementTest.mock.calls[0][0];
    expect(submittedPayload.time_spent_seconds).toBeGreaterThanOrEqual(0);
    expect(submittedPayload.time_spent_seconds).toBeLessThan(10);
  });

  it('PlacementTestPage and MockTestsPage keep setTimeLeft updaters pure without calling handleSubmitTestRef inside setTimeLeft', () => {
    const placementUpdater = placementRaw.match(/setTimeLeft\(\(prev\) =>[\s\S]*?\);/)?.[0] || '';
    expect(placementUpdater).not.toContain('handleSubmitTestRef.current');
    expect(placementRaw).toContain('autoSubmittedRef');

    const mockUpdater = mockTestsRaw.match(/setTimeLeft\(\(prev\) =>[\s\S]*?\);/)?.[0] || '';
    expect(mockUpdater).not.toContain('handleSubmitTestRef.current');
    expect(mockTestsRaw).toContain('autoSubmittedExamRef');
  });

  it('SpeakingPracticePage revokes blob URLs, tracks liveTranscriptRef, and guards in-flight ETS responses', () => {
    expect(speakingRaw).toContain('URL.revokeObjectURL(recordedAudioUrlRef.current)');
    expect(speakingRaw).toContain('liveTranscriptRef.current');
    expect(speakingRaw).toContain('evaluateCurrentSentenceRef.current()');
    expect(speakingRaw).toContain('activeTestIdRef.current !== requestTestId');
  });

  it('WritingPracticePage guards in-flight getSWTestDetail and grading responses with activeTestIdRef', () => {
    expect(writingRaw).toContain('activeTestIdRef.current !== test.id');
    expect(writingRaw).toContain('activeTestIdRef.current !== requestTestId');
  });

  it('VocabularyPage removes flashcards by word without sending non-DB wordItem.id as card_id', () => {
    expect(vocabRaw).toContain('await api.removeFromFlashcards({ word: wordItem.word });');
    expect(vocabRaw).not.toContain('removeFromFlashcards({ word: wordItem.word, card_id: wordItem.id })');
  });
});
