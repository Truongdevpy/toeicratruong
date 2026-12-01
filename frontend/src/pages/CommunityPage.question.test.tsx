// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CommunityPage } from './CommunityPage';
import { api } from '../services/api';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 1, full_name: 'QA', role: 'student' } }),
}));
vi.mock('../services/api', () => ({
  api: {
    getCommunityPosts: vi.fn().mockResolvedValue({ posts: [] }),
    getStudyGroups: vi.fn().mockResolvedValue({ groups: [] }),
    getLeaderboard: vi.fn().mockResolvedValue({}),
    createCommunityPost: vi.fn(),
  },
}));

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  window.history.replaceState({}, '', '/');
});

it('previews the Part 1 question and publishes the text the learner writes', async () => {
  const question = {
    part: 1, number: 3, prompt: '', passage: '', options: { A: '', B: '', C: '', D: '' },
    image_url: '/media/photo.jpg', audio_url: '/media/clip.mp3',
  };
  sessionStorage.setItem('toeic_community_question_draft', JSON.stringify({ draftId: 'test', attachment: question }));
  window.history.replaceState({}, '', '/community?compose=question&draft=test&part=1&q=3');
  vi.mocked(api.createCommunityPost).mockImplementation(async (data) => ({
    post: { ...data, id: 11, author_name: 'QA', likes_count: 0, comments_count: 0, comments: [] },
  }));
  render(<CommunityPage onNavigate={() => {}} />);
  const content = screen.getByLabelText<HTMLTextAreaElement>('Nội dung chi tiết');
  expect(content.value).toBe('');
  expect(screen.getByRole('region', { name: 'Câu hỏi đính kèm Part 1, câu 3' })).toBeTruthy();
  fireEvent.change(content, { target: { value: 'Vì sao câu B sai?' } });
  fireEvent.click(screen.getByRole('button', { name: 'Đăng bài ngay' }));

  expect(await screen.findByText('Vì sao câu B sai?')).toBeTruthy();
  const attachment = screen.getByRole('region', { name: 'Câu hỏi đính kèm Part 1, câu 3' });
  expect(within(attachment).getByAltText('Hình ảnh câu hỏi đính kèm').getAttribute('src')).toBe('/media/photo.jpg');
  expect(attachment.querySelector('audio')?.getAttribute('src')).toBe('/media/clip.mp3');
  expect(api.createCommunityPost).toHaveBeenCalledWith(expect.objectContaining({ content: 'Vì sao câu B sai?', question }));
});
