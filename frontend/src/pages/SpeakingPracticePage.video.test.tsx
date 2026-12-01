// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SettingsProvider } from '../context/SettingsContext';
import { api } from '../services/api';
import { SpeakingPracticePage } from './SpeakingPracticePage';

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 42, role: 'student' } }) }));
vi.mock('../services/api', () => ({
  api: {
    getShadowingLessons: vi.fn(),
    getShadowingLessonDetail: vi.fn(),
    getSWTests: vi.fn(),
    getSWTestDetail: vi.fn(),
  },
}));

const lessonWithVideo = {
  id: 'shadow-video-lesson-1',
  title: 'Sample Video Shadowing Lesson',
  title_vi: 'Bài luyện phát âm có video',
  category: 'pronunciation',
  channel_name: 'BBC Learning English',
  level: 'B1',
  accent: 'UK',
  duration_seconds: 45,
  duration_formatted: '00:45',
  sentence_count: 3,
  youtube_id: 'abc123xyz89',
};

const lessonDetailWithVideo = {
  ...lessonWithVideo,
  sentences: [
    { s: 1.5, e: 4.2, t: 'This is the first sentence.', vi: 'Đây là câu thứ nhất.' },
    { s: 4.8, e: 8.9, t: 'Here is the second sentence.', vi: 'Đây là câu thứ hai.' },
    { s: 9.5, e: 13.0, t: 'And this is the third sentence.', vi: 'Và đây là câu thứ ba.' },
  ],
};

beforeEach(() => {
  window.history.replaceState({}, '', '/practice/speaking?tab=shadowing&lesson=shadow-video-lesson-1&sentence=1');
  vi.mocked(api.getShadowingLessons).mockResolvedValue({ lessons: [lessonWithVideo], total: 1 });
  vi.mocked(api.getShadowingLessonDetail).mockResolvedValue(lessonDetailWithVideo);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const mount = () =>
  render(
    <SettingsProvider>
      <SpeakingPracticePage onNavigate={() => {}} />
    </SettingsProvider>
  );

it('renders video player without end parameter and displays fallback thumbnail poster', async () => {
  mount();

  await waitFor(() => expect(api.getShadowingLessonDetail).toHaveBeenCalledWith('shadow-video-lesson-1'));

  const iframe = await screen.findByTitle('YouTube Video Lesson') as HTMLIFrameElement;
  expect(iframe).toBeTruthy();

  // Ensure iframe src does not specify &end= so YouTube will never enter black screen ENDED state
  expect(iframe.src).toContain('https://www.youtube.com/embed/abc123xyz89');
  expect(iframe.src).toContain('enablejsapi=1');
  expect(iframe.src).toContain('autoplay=1');
  expect(iframe.src).not.toContain('&end=');

  // Verify poster thumbnail is rendered to prevent black flash
  const poster = screen.getByAltText('Sample Video Shadowing Lesson') as HTMLImageElement;
  expect(poster).toBeTruthy();
  expect(poster.src).toContain('https://img.youtube.com/vi/abc123xyz89/hqdefault.jpg');
});

it('keeps the same iframe mounted across sentence transitions and replay', async () => {
  mount();

  const iframe = await screen.findByTitle('YouTube Video Lesson');
  expect(iframe).toBeTruthy();

  // Mock postMessage on the iframe's contentWindow
  const postMessageMock = vi.fn();
  Object.defineProperty(iframe, 'contentWindow', {
    value: { postMessage: postMessageMock },
    writable: true,
  });

  // Navigate to sentence 2
  const nextBtn = screen.getByRole('button', { name: /Câu tiếp theo/i });
  fireEvent.click(nextBtn);

  await waitFor(() => expect(window.location.search).toContain('sentence=2'));

  // Ensure the iframe DOM node was preserved (NOT destroyed and re-created)
  const iframeAfterNext = screen.getByTitle('YouTube Video Lesson');
  expect(iframeAfterNext).toBe(iframe);

  // Click replay button
  const replayBtn = screen.getByRole('button', { name: /Phát lại đoạn video/i });
  fireEvent.click(replayBtn);

  // Ensure the iframe is still the exact same node
  const iframeAfterReplay = screen.getByTitle('YouTube Video Lesson');
  expect(iframeAfterReplay).toBe(iframe);
});
