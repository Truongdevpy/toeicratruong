// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CommunityPage } from './CommunityPage';
import { api } from '../services/api';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 1, full_name: 'Nguyen Van A', role: 'student' } }),
}));

vi.mock('../services/api', () => ({
  api: {
    getCommunityPosts: vi.fn().mockResolvedValue({ posts: [] }),
    getStudyGroups: vi.fn().mockResolvedValue({
      total: 4,
      groups: [
        {
          id: 1,
          name: 'Target 500–650+ (Cơ bản - Xây gốc)',
          description: 'Nhóm ngữ pháp Part 5',
          target_score: '500-650+',
          members_count: 12,
          schedule_info: 'Thứ 2, 4, 6 lúc 19:30',
          is_joined: false,
        },
        {
          id: 2,
          name: 'Target 700–850+ (Bứt phá điểm cao)',
          description: 'Chiến thuật bẫy Part 3, 4',
          target_score: '700-850+',
          members_count: 25,
          schedule_info: 'Mỗi tối 20:00',
          is_joined: true,
        },
        {
          id: 3,
          name: 'Target 900+ (Master TOEIC)',
          description: 'Bộ đề thi khó',
          target_score: '900+',
          members_count: 8,
          schedule_info: 'Thứ 3, 5, 7 lúc 21:00',
          is_joined: false,
        },
        {
          id: 4,
          name: 'Luyện giải đề ETS mỗi tối 20h',
          description: 'Luyện đề thực tế',
          target_score: 'All levels',
          members_count: 45,
          schedule_info: 'Mỗi ngày 20:00',
          is_joined: false,
        },
      ],
    }),
    getLeaderboard: vi.fn().mockResolvedValue({ podium: [], rankings: [] }),
    joinStudyGroup: vi.fn().mockResolvedValue({ status: 'success', message: 'Tham gia thành công!' }),
    leaveStudyGroup: vi.fn().mockResolvedValue({ status: 'success', message: 'Rời nhóm thành công!' }),
  },
}));

afterEach(() => {
  cleanup();
});

it('renders the Study Groups widget above quick tips and allows joining a group', async () => {
  const onOpenChat = vi.fn();
  render(<CommunityPage onNavigate={() => {}} onOpenChat={onOpenChat} />);

  // Verify the widget is rendered
  const widget = await screen.findByTestId('community-study-groups');
  expect(widget).toBeTruthy();
  expect(screen.getByText('Nhóm Học Tập')).toBeTruthy();

  // Verify position: widget comes before "Mẹo Luyện Thi Nhanh"
  const quickTips = screen.getByText('Mẹo Luyện Thi Nhanh');
  expect(widget.compareDocumentPosition(quickTips) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

  // Verify group names
  expect(await screen.findByText('Target 500–650+ (Cơ bản - Xây gốc)')).toBeTruthy();
  expect(screen.getByText('Target 700–850+ (Bứt phá điểm cao)')).toBeTruthy();
  expect(screen.getByText('Target 900+ (Master TOEIC)')).toBeTruthy();

  // Verify initial joined state
  const joinedBadge = screen.getByRole('button', { name: 'Đã tham gia' });
  expect(joinedBadge).toBeTruthy();

  // Test joining group 1
  const joinBtns = screen.getAllByRole('button', { name: 'Tham gia' });
  expect(joinBtns.length).toBeGreaterThan(0);
  fireEvent.click(joinBtns[0]);

  await waitFor(() => {
    expect(api.joinStudyGroup).toHaveBeenCalledWith(1);
  });

  // Test "Vào chat" button
  const chatNavBtn = screen.getByRole('button', { name: /Vào chat/i });
  fireEvent.click(chatNavBtn);
  expect(onOpenChat).toHaveBeenCalled();

  // Test "Xem thêm" expands to 4 groups
  const expandBtn = screen.getByRole('button', { name: /Xem thêm/i });
  fireEvent.click(expandBtn);
  expect(screen.getByText('Luyện giải đề ETS mỗi tối 20h')).toBeTruthy();
});
