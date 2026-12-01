// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CommunityPage } from './CommunityPage';
import { api } from '../services/api';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 1, full_name: 'QA Learner', role: 'student' } }),
}));

vi.mock('../services/api', () => ({
  api: {
    getCommunityPosts: vi.fn().mockResolvedValue({
      posts: [
        {
          id: 10,
          author_id: 2,
          author_name: 'Nguyễn Văn B',
          title: 'Hỏi kinh nghiệm học Part 7',
          content: 'Làm sao để đọc kịp giờ Part 7 ạ?',
          category: 'Hỏi đáp',
          likes_count: 5,
          comments_count: 0,
          created_at: '20/11/2026',
          comments: []
        }
      ]
    }),
    getStudyGroups: vi.fn().mockResolvedValue({ groups: [] }),
    getLeaderboard: vi.fn().mockResolvedValue({}),
    createCommunityPost: vi.fn(),
    addPostComment: vi.fn().mockResolvedValue({
      status: 'success',
      comment: { id: 99, author_id: 1, author_name: 'QA Learner', content: 'Luyện lướt scan skimming nhé', created_at: 'Vừa xong' }
    }),
  },
}));

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  window.history.replaceState({}, '', '/');
  vi.clearAllMocks();
});

it('blocks post creation when title or content contains vulgar/profane words', async () => {
  render(<CommunityPage onNavigate={() => {}} />);

  // Open create post modal
  const openBtn = screen.getByRole('button', { name: /Tạo bài/i });
  fireEvent.click(openBtn);

  const titleInput = screen.getByPlaceholderText(/VD: Kinh nghiệm đạt 800\+/i);
  const contentInput = screen.getByPlaceholderText(/Chia sẻ phương pháp, tài liệu/i);
  const submitBtn = screen.getByRole('button', { name: /Đăng bài ngay/i });

  // Type profanity in title
  fireEvent.change(titleInput, { target: { value: 'Địt mẹ bài này khó thế' } });
  fireEvent.change(contentInput, { target: { value: 'Nội dung bình thường' } });

  // Warning must appear and submit button disabled
  expect(await screen.findAllByText(/Nội dung chứa từ ngữ không phù hợp/i)).toBeTruthy();
  expect(submitBtn.hasAttribute('disabled')).toBe(true);

  // Try to submit
  fireEvent.click(submitBtn);
  expect(api.createCommunityPost).not.toHaveBeenCalled();

  // Fix title, but add profanity to content
  fireEvent.change(titleInput, { target: { value: 'Kinh nghiệm luyện đề 800' } });
  fireEvent.change(contentInput, { target: { value: 'Bài thi như cặc và vcl' } });

  expect(await screen.findAllByText(/Nội dung chứa từ ngữ không phù hợp/i)).toBeTruthy();
  expect(submitBtn.hasAttribute('disabled')).toBe(true);
  fireEvent.click(submitBtn);
  expect(api.createCommunityPost).not.toHaveBeenCalled();

  // Close modal to reset composer form
  const cancelBtn = screen.getByRole('button', { name: /Hủy/i });
  fireEvent.click(cancelBtn);
});

it('blocks comment submission when comment contains vulgar words', async () => {
  render(<CommunityPage onNavigate={() => {}} />);

  // Expand comments on existing post
  const commentToggle = await screen.findByRole('button', { name: /0 Bình luận/i });
  fireEvent.click(commentToggle);

  const commentInput = await screen.findByPlaceholderText(/Viết câu trả lời hoặc thảo luận/i);
  const sendBtn = commentInput.parentElement?.querySelector('button');
  expect(sendBtn).toBeTruthy();

  // Type profanity in comment
  fireEvent.change(commentInput, { target: { value: 'Trả lời như cc ngu vcl' } });

  // Inline warning must appear and send button disabled
  expect(await screen.findByText(/Nội dung chứa từ ngữ không phù hợp/i)).toBeTruthy();
  expect(sendBtn!.hasAttribute('disabled')).toBe(true);

  // Submit via Enter
  fireEvent.keyDown(commentInput, { key: 'Enter', code: 'Enter' });
  expect(api.addPostComment).not.toHaveBeenCalled();

  // Fix to clean comment
  const commentBox = commentInput.parentElement!.parentElement!;
  fireEvent.change(commentInput, { target: { value: 'Bạn nên luyện kỹ năng Skimming và Scanning nhé' } });
  await waitFor(() => {
    expect(within(commentBox).queryByText(/Nội dung chứa từ ngữ không phù hợp/i)).toBeNull();
  });
  expect(sendBtn!.hasAttribute('disabled')).toBe(false);

  // Now submit
  fireEvent.click(sendBtn!);
  expect(api.addPostComment).toHaveBeenCalledWith(10, {
    content: 'Bạn nên luyện kỹ năng Skimming và Scanning nhé'
  });
});
