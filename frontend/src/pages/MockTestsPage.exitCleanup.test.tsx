// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { MockTestsPage } from './MockTestsPage';
import { SettingsProvider } from '../context/SettingsContext';
import { readStudyDraft, saveStudyDraft, studyDraftKey } from '../services/studyDraft';
import { api } from '../services/api';
import { publicStudyPath } from '../utils/publicStudyId';

const { authState, mockQuestions } = vi.hoisted(() => ({
  authState: {
    user: { id: 1, role: 'vip', name: 'Test User' } as any,
    profile: null,
  },
  mockQuestions: [
    {
      id: 'q101',
      part: 5,
      question_number: 101,
      question_text: 'The financial report will be released tomorrow morning.',
      options: { A: 'quick', B: 'quickly', C: 'quickness', D: 'quicker' },
      correct_answer: 'B',
    },
    {
      id: 'q102',
      part: 5,
      question_number: 102,
      question_text: 'Please submit your invoice before Friday.',
      options: { A: 'on', B: 'in', C: 'at', D: 'to' },
      correct_answer: 'A',
    },
  ],
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => authState,
}));

vi.mock('../utils/microCelebration', () => ({ triggerAcademicConfetti: vi.fn() }));

vi.mock('../services/api', () => ({
  api: {
    getTests: vi.fn().mockResolvedValue({
      tests: [
        {
          id: 'test-vol-3-04',
          test_id: 'test-vol-3-04',
          title: 'Crack TOEIC Vol 3 - Test 04',
          total_questions: 200,
          duration_minutes: 120,
          difficulty: 'Medium',
          test_type: 'lr_full',
          attempts: 0,
          sections: ['listening', 'reading'],
        },
      ],
      total: 1,
    }),
    getTestDetail: vi.fn().mockResolvedValue({
      id: 'test-vol-3-04',
      title: 'Crack TOEIC Vol 3 - Test 04',
      questions: mockQuestions,
      duration_seconds: 7200,
    }),
    submitTest: vi.fn().mockResolvedValue({ total_score: 900 }),
    recordTestView: vi.fn().mockResolvedValue({ status: 'ok' }),
  },
}));

describe('MockTestsPage Exit & Navigation Cleanup [MOCK-TEST-EXIT-CLEANUP-20261121]', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    window.HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined);
    window.HTMLMediaElement.prototype.pause = vi.fn();
    window.HTMLMediaElement.prototype.load = vi.fn();
    delete (window as any).location;
    (window as any).location = new URL('http://localhost:5173/mock-tests');
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('retains the bookmarked exam and part while details load', async () => {
    const query = '?test=test-vol-3-04&mode=parts&parts=5';
    window.location.search = query;
    let finishDetail!: (value: unknown) => void;
    vi.mocked(api.getTestDetail).mockImplementationOnce(() => new Promise(resolve => { finishDetail = resolve; }));
    const replace = vi.spyOn(window.history, 'replaceState');
    try {
      render(<SettingsProvider><MockTestsPage onNavigate={vi.fn()} currentPath={`/mock-tests${query}`} /></SettingsProvider>);
      await waitFor(() => expect(api.getTestDetail).toHaveBeenCalledWith('test-vol-3-04'));
      expect(replace).not.toHaveBeenCalledWith(expect.anything(), '', '/mock-tests');
      finishDetail({ test_id: 'test-vol-3-04', title: 'Bookmarked Exam', duration_seconds: 600, questions: mockQuestions });
      expect(await screen.findByTitle('Thoát phòng thi')).toBeTruthy();
    } finally {
      replace.mockRestore();
    }
  });

  it('opens the exact question from a public practice bookmark', async () => {
    const path = publicStudyPath('/practice/mock-tests/study4_bookmark/part/5/question/102');
    window.location.pathname = path;
    render(<SettingsProvider><MockTestsPage onNavigate={vi.fn()} currentPath={path} /></SettingsProvider>);
    expect(await screen.findByText('Please submit your invoice before Friday.')).toBeTruthy();
    expect(screen.queryByText('The financial report will be released tomorrow morning.')).toBeNull();
  });

  it('leaves a direct exam bookmark at the catalog so reload cannot reopen it', async () => {
    window.location.pathname = '/mock-tests/test-vol-3-04';
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const replace = vi.spyOn(window.history, 'replaceState');
    try {
      render(<SettingsProvider><MockTestsPage onNavigate={vi.fn()} currentPath="/mock-tests/test-vol-3-04" /></SettingsProvider>);
      fireEvent.click(await screen.findByTitle('Thoát phòng thi'));
      expect(replace).toHaveBeenLastCalledWith(expect.anything(), '', '/mock-tests');
      expect(screen.queryByTitle('Thoát phòng thi')).toBeNull();
    } finally {
      confirm.mockRestore();
      replace.mockRestore();
    }
  });

  it('does NOT auto-open exam questions when user visits clean /mock-tests tab even if active session exists in localStorage', async () => {
    // Seed an active exam session from an older test
    const activeSession = {
      testId: 'test-vol-3-04',
      testTitle: 'Crack TOEIC Vol 3 - Test 04',
      mode: 'full',
      questions: mockQuestions,
      currentIndex: 0,
      answers: {},
      flagged: {},
      timeLeft: 5400,
      lastSavedAt: Date.now(),
      viewMode: 'single',
    };
    localStorage.setItem('toeic_active_exam_session_v2_1', JSON.stringify(activeSession));

    // URL is clean /mock-tests without ?test=...
    window.location.search = '';

    render(
      <SettingsProvider>
        <MockTestsPage onNavigate={vi.fn()} currentPath="/mock-tests" />
      </SettingsProvider>
    );

    // It should NOT render the exam runner exit button
    expect(screen.queryByTitle('Thoát phòng thi')).toBeNull();

    // The catalog should be loaded and visible
    const catalogItem = await screen.findByText(/Crack TOEIC Vol 3 - Test 04/i);
    expect(catalogItem).toBeTruthy();
  });

  it('cleans up active exam session from localStorage when user clicks Thoát', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);

    // Open with deeplink into the test
    window.location.search = '?test=test-vol-3-04&mode=full';

    render(
      <SettingsProvider>
        <MockTestsPage onNavigate={vi.fn()} currentPath="/mock-tests?test=test-vol-3-04&mode=full" />
      </SettingsProvider>
    );

    // Wait for the exam room to render
    const exitBtn = await screen.findByTitle('Thoát phòng thi');
    expect(exitBtn).toBeTruthy();

    // Verify active session was stored
    expect(localStorage.getItem('toeic_active_exam_session_v2_1')).not.toBeNull();

    // Click the exit button ("Thoát phòng thi")
    fireEvent.click(exitBtn);

    // Confirm was requested
    expect(confirmSpy).toHaveBeenCalled();

    // After exit, active session MUST be removed from localStorage
    expect(localStorage.getItem('toeic_active_exam_session_v2_1')).toBeNull();
    expect(readStudyDraft(studyDraftKey('mock', 1, 'test-vol-3-04'))).not.toBeNull();

    // The exam runner should disappear
    await waitFor(() => {
      expect(screen.queryByTitle('Thoát phòng thi')).toBeNull();
    });

    confirmSpy.mockRestore();
  });

  it('recovers the same attempt and syncs a queued submission after reconnection', async () => {
    let connected = false;
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => connected);
    const key = studyDraftKey('mock', 1, 'test-vol-3-04');
    saveStudyDraft(key, {
      clientAttemptId: 'retained-attempt-id', testId: 'test-vol-3-04', testTitle: 'Crack TOEIC Vol 3 - Test 04',
      mode: 'full', questions: mockQuestions, currentIndex: 1, answers: { q101: 'B' }, flagged: { 1: true },
      timeLeft: 600, durationSeconds: 7200, viewMode: 'single', submitQueued: true,
    });
    window.location.search = '?test=test-vol-3-04&mode=full';
    try {
      render(<SettingsProvider><MockTestsPage onNavigate={vi.fn()} currentPath="/mock-tests?test=test-vol-3-04&mode=full" /></SettingsProvider>);
      expect(await screen.findByText('Đã làm 1/2 câu, còn 10:00.')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục làm bài' }));
      expect(await screen.findByText(/Mất kết nối mạng/)).toBeTruthy();
      expect(api.submitTest).not.toHaveBeenCalled();
      connected = true;
      fireEvent(window, new Event('online'));
      await waitFor(() => expect(api.submitTest).toHaveBeenCalledOnce());
      expect(api.submitTest).toHaveBeenCalledWith('test-vol-3-04', expect.objectContaining({
        user_answers: { q101: 'B' }, client_attempt_id: 'retained-attempt-id',
      }));
      await waitFor(() => expect(readStudyDraft(key)).toBeNull());
    } finally {
      onLine.mockRestore();
    }
  });

  it('exits exam runner when navigating to clean /mock-tests tab', async () => {
    // Open with deeplink into the test
    window.location.search = '?test=test-vol-3-04&mode=full';

    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { rerender } = render(
      <SettingsProvider>
        <MockTestsPage onNavigate={vi.fn()} currentPath="/mock-tests?test=test-vol-3-04&mode=full" />
      </SettingsProvider>
    );

    // Wait for exam room
    const exitBtn = await screen.findByTitle('Thoát phòng thi');
    expect(exitBtn).toBeTruthy();

    // Now user clicks the "Đề thi" tab in navbar, changing currentPath to /mock-tests and clearing URL search
    window.location.search = '';
    rerender(
      <SettingsProvider>
        <MockTestsPage onNavigate={vi.fn()} currentPath="/mock-tests" />
      </SettingsProvider>
    );

    // It should exit to the catalog and remove active session
    await waitFor(() => {
      expect(screen.queryByTitle('Thoát phòng thi')).toBeNull();
    });
    expect(localStorage.getItem('toeic_active_exam_session_v2_1')).toBeNull();
    expect(confirmSpy).toHaveBeenCalled();
    confirmSpy.mockRestore();
  });

  it('keeps the exam open when navigation exit is cancelled', async () => {
    window.location.search = '?test=test-vol-3-04&mode=full';
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const { rerender } = render(
      <SettingsProvider>
        <MockTestsPage onNavigate={vi.fn()} currentPath="/mock-tests?test=test-vol-3-04&mode=full" />
      </SettingsProvider>
    );

    expect(await screen.findByTitle('Thoát phòng thi')).toBeTruthy();
    window.location.search = '';
    rerender(
      <SettingsProvider>
        <MockTestsPage onNavigate={vi.fn()} currentPath="/mock-tests" />
      </SettingsProvider>
    );

    await waitFor(() => expect(confirmSpy).toHaveBeenCalled());
    expect(screen.getByTitle('Thoát phòng thi')).toBeTruthy();
    expect(localStorage.getItem('toeic_active_exam_session_v2_1')).not.toBeNull();
    confirmSpy.mockRestore();
  });
});
