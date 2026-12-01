// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { WritingPracticePage } from './WritingPracticePage';
import { readStudyDraft, saveStudyDraft, studyDraftKey } from '../services/studyDraft';
import { api } from '../services/api';

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 72, role: 'vip', is_vip: true } }) }));
vi.mock('../services/api', () => ({ api: { getSWTests: vi.fn(async () => ({ tests: [] })), getSWTestDetail: vi.fn() } }));

afterEach(() => {
  cleanup();
  localStorage.clear();
  window.history.replaceState({}, '', '/');
});

it('restores Writing without loading the exam again and saves the edited answer under the same attempt', async () => {
  const id = 'writing-recovery';
  const key = studyDraftKey('writing', 72, id);
  window.history.replaceState({}, '', `/practice/writing?test=${id}&q=1`);
  saveStudyDraft(key, {
    test: { id, test_type: 'sw_writing', name: 'Writing Recovery', total_questions: 2, duration_minutes: 60 },
    questions: [1, 2].map(question_number => ({ question_number, question_type: 'photo', prompt: `Question ${question_number}`, context: '' })),
    answers: { 1: 'My saved answer.' }, flaggedQuestions: { 1: true }, remainingSeconds: 600,
    currentQuestionIndex: 1, attempt: { id: 'original-writing-attempt', openedAt: Date.now() }, submitQueued: false,
  });
  render(<WritingPracticePage onNavigate={vi.fn()} />);
  expect(await screen.findByText('Đã làm 1/2 câu, còn 10:00.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục làm bài' }));
  const input = await screen.findByDisplayValue('My saved answer.');
  expect(screen.getByRole('button', { name: 'Đánh dấu câu Writing' }).getAttribute('aria-pressed')).toBe('true');
  fireEvent.change(input, { target: { value: 'My updated answer.' } });
  await waitFor(() => expect(readStudyDraft(key)).toMatchObject({
    answers: { 1: 'My updated answer.' }, currentQuestionIndex: 1, attempt: { id: 'original-writing-attempt' },
  }));
  expect(api.getSWTestDetail).not.toHaveBeenCalled();
});
