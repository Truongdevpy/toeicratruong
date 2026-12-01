// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SettingsProvider } from '../context/SettingsContext';
import { api } from '../services/api';
import { SpeakingPracticePage } from './SpeakingPracticePage';

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 42, role: 'student' } }) }));
vi.mock('../services/api', () => ({ api: {
  getShadowingLessons: vi.fn(), getShadowingLessonDetail: vi.fn(), getSWTests: vi.fn(), getSWTestDetail: vi.fn(),
} }));

const lesson = {
  id: 'shadow-lesson-1', title: 'Sample shadowing lesson', title_vi: 'Bài mẫu', category: 'pronunciation',
  channel_name: 'TOEIC', level: 'B1', accent: 'US', duration_seconds: 10, duration_formatted: '00:10', sentence_count: 2,
};
const detail = { ...lesson, sentences: [
  { s: 0, e: 2, t: 'First spoken sentence.', vi: 'Câu thứ nhất.' },
  { s: 2, e: 4, t: 'Second spoken sentence.', vi: 'Câu thứ hai.' },
] };

beforeEach(() => {
  window.history.replaceState({}, '', '/practice/speaking');
  vi.mocked(api.getShadowingLessons).mockResolvedValue({ lessons: [lesson], total: 1 });
  vi.mocked(api.getShadowingLessonDetail).mockResolvedValue(detail);
  vi.mocked(api.getSWTests).mockResolvedValue({ tests: [{ id: 'ets-speaking-1', name: 'ETS Speaking Test 1', total_questions: 2, duration_minutes: 20 }] });
  vi.mocked(api.getSWTestDetail).mockResolvedValue({ questions: [
    { question_number: 1, question_type: 'Read a text aloud', prompt: 'Read this.', context: 'Welcome.' },
    { question_number: 2, question_type: 'Describe a picture', prompt: 'Describe this.', context: 'A picture.' },
  ] });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const mount = () => render(<SettingsProvider><SpeakingPracticePage onNavigate={() => {}} /></SettingsProvider>);

it('adds a lesson and sentence deeplink when a Shadowing lesson is opened and navigated', async () => {
  mount();
  fireEvent.click(await screen.findByText('Sample shadowing lesson'));
  await waitFor(() => expect(window.location.search).toContain('lesson=shadow-lesson-1'));
  expect(window.location.search).toContain('tab=shadowing');
  expect(window.location.search).toContain('sentence=1');
  fireEvent.click(screen.getByRole('button', { name: /Câu tiếp theo/i }));
  await waitFor(() => expect(window.location.search).toContain('sentence=2'));
});

it('keeps the selected Shadowing category in the tab deeplink', async () => {
  mount();
  fireEvent.click(await screen.findByRole('button', { name: 'TOEIC' }));
  await waitFor(() => expect(window.location.search).toContain('category=toeic'));
  expect(window.location.search).toContain('tab=shadowing');
});

it('restores a linked Shadowing lesson and sentence on direct access', async () => {
  window.history.replaceState({}, '', '/practice/speaking?tab=shadowing&lesson=shadow-lesson-1&sentence=2');
  mount();
  await waitFor(() => expect(api.getShadowingLessonDetail).toHaveBeenCalledWith('shadow-lesson-1'));
  await waitFor(() => expect(window.location.search).toContain('sentence=2'));
  expect(document.body.textContent).toContain('Second spoken sentence.');
});

it('links the ETS test tab, selected test and current question', async () => {
  mount();
  fireEvent.click(screen.getByRole('button', { name: /ETS Speaking/ }));
  fireEvent.click(await screen.findByRole('button', { name: /Luyện ngay/ }));
  await waitFor(() => expect(window.location.search).toContain('test=ets-speaking-1'));
  expect(window.location.search).toContain('tab=ets');
  expect(window.location.search).toContain('q=1');
  fireEvent.click(screen.getByRole('button', { name: '2' }));
  await waitFor(() => expect(window.location.search).toContain('q=2'));
});

it('restores the ETS Speaking test and question from a direct deeplink', async () => {
  window.history.replaceState({}, '', '/practice/speaking?tab=ets&test=ets-speaking-1&q=2');
  mount();
  await waitFor(() => expect(api.getSWTestDetail).toHaveBeenCalledWith('ets-speaking-1'));
  expect(await screen.findByText('Describe this.')).toBeTruthy();
  expect(window.location.search).toContain('q=2');
});
