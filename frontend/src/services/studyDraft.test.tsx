// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { clearStudyDraft, readStudyDraft, saveStudyDraft, studyDraftKey, useStudyConnectivity } from './studyDraft';
import { StudyDraftRecovery } from '../components/StudyDraftNotice';

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

it('preserves answers, flags and time across a new read and scopes drafts by test and account', () => {
  const key = studyDraftKey('mock', 17, 'ets-01');
  const session = { answers: { q1: 'B' }, flaggedQuestions: { q1: true }, remainingSeconds: 456, currentQuestionIndex: 4 };
  expect(saveStudyDraft(key, session)).toBe(true);
  expect(readStudyDraft(key)).toEqual(session);
  expect(readStudyDraft(studyDraftKey('mock', 18, 'ets-01'))).toBeNull();
  expect(readStudyDraft(studyDraftKey('mock', 17, 'ets-02'))).toBeNull();
  clearStudyDraft(key);
  expect(readStudyDraft(key)).toBeNull();
});

it('discards malformed draft data without affecting other keys', () => {
  const corrupt = studyDraftKey('mock', 17, 'ets-01');
  const valid = studyDraftKey('mock', 18, 'ets-01');
  localStorage.setItem(corrupt, '{');
  saveStudyDraft(valid, { answers: { q1: 'A' } });
  expect(readStudyDraft(corrupt)).toBeNull();
  expect(localStorage.getItem(corrupt)).toBeNull();
  expect(readStudyDraft(valid)).toEqual({ answers: { q1: 'A' } });
});

it('discards malformed JSON without touching other drafts', () => {
  const broken = studyDraftKey('mock', 17, 'ets-01');
  const valid = studyDraftKey('mock', 17, 'ets-02');
  localStorage.setItem(broken, '{');
  saveStudyDraft(valid, { answers: { q2: 'B' } });
  expect(readStudyDraft(broken)).toBeNull();
  expect(localStorage.getItem(broken)).toBeNull();
  expect(readStudyDraft(valid)).toEqual({ answers: { q2: 'B' } });
});

it('reflects connection changes and removes beforeunload protection when no longer active', () => {
  let connected = true;
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => connected);
  const { result, rerender } = renderHook(active => useStudyConnectivity(active), { initialProps: true });
  const unload = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(unload);
  expect(unload.defaultPrevented).toBe(true);
  act(() => { connected = false; window.dispatchEvent(new Event('offline')); });
  expect(result.current).toBe(true);
  act(() => { connected = true; window.dispatchEvent(new Event('online')); });
  expect(result.current).toBe(false);
  rerender(false);
  const after = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(after);
  expect(after.defaultPrevented).toBe(false);
});

it('shows real progress and exposes both recovery actions', () => {
  const resume = vi.fn();
  const restart = vi.fn();
  render(<StudyDraftRecovery answered={18} total={200} remainingSeconds={456} onResume={resume} onRestart={restart} />);
  expect(screen.getByText('Đã làm 18/200 câu, còn 07:36.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục làm bài' }));
  fireEvent.click(screen.getByRole('button', { name: 'Làm lại từ đầu' }));
  expect(resume).toHaveBeenCalledOnce();
  expect(restart).toHaveBeenCalledOnce();
});
