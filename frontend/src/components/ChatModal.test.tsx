// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const { mockChatService, themeRef } = vi.hoisted(() => ({
  mockChatService: {
    getCommunityMessages: vi.fn(),
    sendCommunityMessage: vi.fn(),
    reactCommunityMessage: vi.fn(),
    getConversations: vi.fn(),
    getMessages: vi.fn(),
    sendMessage: vi.fn(),
    getFriends: vi.fn(),
    getFriendRequests: vi.fn(),
    respondFriendRequest: vi.fn(),
    sendFriendRequest: vi.fn(),
    removeFriend: vi.fn(),
    getOnlineUsers: vi.fn(),
    getStudyGroups: vi.fn(),
    joinStudyGroup: vi.fn(),
    leaveStudyGroup: vi.fn(),
    getGroupMessages: vi.fn(),
    sendGroupMessage: vi.fn(),
    onGroupMessage: vi.fn(() => () => {}),
    onCommunityMessage: vi.fn(() => () => {}),
    onNewMessage: vi.fn(() => () => {}),
    onTyping: vi.fn(() => () => {}),
    onPresenceUpdate: vi.fn(() => () => {}),
    onOnlineCount: vi.fn(() => () => {}),
    sendTyping: vi.fn(),
  },
  themeRef: { theme: 'light' },
}));

vi.mock('../services/chatService', () => ({
  chatService: mockChatService,
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 1, full_name: 'Trần Quang Trường', email: 'truong@example.com' },
  }),
}));

vi.mock('../context/SettingsContext', () => ({
  useSettings: () => ({
    settings: { theme: themeRef.theme },
  }),
}));

import { ChatModal } from './ChatModal';

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  themeRef.theme = 'light';
  mockChatService.getCommunityMessages.mockResolvedValue({
    total: 1,
    messages: [
      {
        id: 101,
        sender_id: 2,
        sender_name: 'Dương Dương',
        content: 'Chào cả nhà, đề số 3 hay quá!',
        created_at: 'khoảng 10 giờ trước',
        reactions: [{ emoji: '👍', count: 2, mine: false }],
      },
    ],
  });
  mockChatService.getConversations.mockResolvedValue([]);
  mockChatService.getFriends.mockResolvedValue([]);
  mockChatService.getFriendRequests.mockResolvedValue({ incoming: [], outgoing: [] });
  mockChatService.getOnlineUsers.mockResolvedValue([
    { id: 3, full_name: 'Học viên Online', is_online: true },
  ]);
  mockChatService.getStudyGroups.mockResolvedValue({
    total: 2,
    groups: [
      {
        id: 1,
        name: 'Chiến binh TOEIC 850+ Đột Phá',
        description: 'Nhóm luyện đề chuyên sâu ETS và bẫy Part 3, 4',
        target_score: '700-850+',
        members_count: 66,
        active_online: 12,
        schedule_info: 'Hàng ngày 20:00',
        is_joined: false,
      },
      {
        id: 2,
        name: 'Target 500-650+ (Cơ bản - Xây gốc)',
        description: 'Nhóm ôn luyện ngữ pháp nền tảng Part 5',
        target_score: '500-650+',
        members_count: 2,
        active_online: 1,
        schedule_info: 'Thứ 2, 4, 6 lúc 19:30',
        is_joined: true,
      },
    ],
  });
  mockChatService.getGroupMessages.mockResolvedValue({
    group: {
      id: 2,
      name: 'Target 500-650+ (Cơ bản - Xây gốc)',
      description: 'Nhóm ôn luyện ngữ pháp nền tảng Part 5',
      target_score: '500-650+',
      members_count: 2,
      active_online: 1,
      schedule_info: 'Thứ 2, 4, 6 lúc 19:30',
      is_joined: true,
    },
    total: 1,
    messages: [
      {
        id: 501,
        group_id: 2,
        sender_id: 9,
        sender_name: 'Nguyễn Hoàng Nam',
        content: 'Chào các bạn nhóm 500-650+ nhé!',
        created_at: '10 phút trước',
        is_mine: false,
      },
    ],
  });
  mockChatService.joinStudyGroup.mockResolvedValue({
    status: 'success',
    message: 'Đã tham gia nhóm thành công',
    new_members_count: 67,
    is_joined: true,
  });
  mockChatService.sendGroupMessage.mockResolvedValue({
    id: 502,
    group_id: 2,
    sender_id: 1,
    sender_name: 'Trần Quang Trường',
    content: 'Chào Nam nhé!',
    created_at: 'Vừa xong',
    is_mine: true,
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('renders Cộng đồng, Nhóm học, and Bạn bè tabs, strictly omitting "Đậu AI Mentor" and online count', async () => {
  render(<ChatModal isOpen={true} onClose={vi.fn()} />);

  expect(screen.getByRole('button', { name: /Cộng đồng/i })).toBeTruthy();
  expect(screen.getByRole('button', { name: /Nhóm học/i })).toBeTruthy();
  expect(screen.getByRole('button', { name: /Bạn bè/i })).toBeTruthy();
  expect(screen.queryByText(/Đậu AI Mentor/i)).toBeNull();
  expect(screen.queryByText(/đang online/i)).toBeNull();
});

it('switches to Nhóm học tab, displays study groups list, and allows joining a group', async () => {
  render(<ChatModal isOpen={true} onClose={vi.fn()} />);

  const groupsTabBtn = screen.getByTestId('chat-tab-groups');
  fireEvent.click(groupsTabBtn);

  // Verify group names are displayed
  expect(await screen.findByText('Chiến binh TOEIC 850+ Đột Phá')).toBeTruthy();
  expect(screen.getByText('Target 500-650+ (Cơ bản - Xây gốc)')).toBeTruthy();

  // Verify no online count is displayed on group cards
  expect(screen.queryByText(/12 online/i)).toBeNull();
  expect(screen.queryByText(/1 online/i)).toBeNull();

  // Group 1 has "Tham gia nhóm" button
  const joinBtn = screen.getByTestId('join-group-btn-1');
  expect(joinBtn).toBeTruthy();
  fireEvent.click(joinBtn);

  expect(mockChatService.joinStudyGroup).toHaveBeenCalledWith(1);
});

it('enters group chat room, displays messages, and sends a new message', async () => {
  render(<ChatModal isOpen={true} onClose={vi.fn()} />);

  const groupsTabBtn = screen.getByTestId('chat-tab-groups');
  fireEvent.click(groupsTabBtn);

  // Group 2 is already joined, enter chat
  const enterBtn = await screen.findByTestId('enter-group-chat-2');
  fireEvent.click(enterBtn);

  // Verify message from backend is displayed
  expect(await screen.findByText('Chào các bạn nhóm 500-650+ nhé!')).toBeTruthy();

  // Verify group room header shows member count without online count
  expect(screen.getByText('2 thành viên')).toBeTruthy();
  expect(screen.queryByText(/online/i)).toBeNull();

  // Send a message
  const input = screen.getByPlaceholderText(/Nhắn tin trong nhóm Target 500-650+/i);
  fireEvent.change(input, { target: { value: 'Chào Nam nhé!' } });
  fireEvent.submit(input.closest('form')!);

  expect(mockChatService.sendGroupMessage).toHaveBeenCalledWith(2, 'Chào Nam nhé!', null);
});

it('adapts theme styling to light and dark settings correctly', async () => {
  themeRef.theme = 'light';
  const { rerender } = render(<ChatModal isOpen={true} onClose={vi.fn()} />);

  const modal = screen.getByRole('complementary', { name: 'Cửa sổ Chat cộng đồng' });
  expect(modal.className).toContain('bg-white');

  themeRef.theme = 'dark';
  rerender(<ChatModal isOpen={true} onClose={vi.fn()} />);
  expect(modal.className).toContain('bg-[#0b1120]');
});

it('triggers mention autocomplete when typing @ in the message box', async () => {
  render(<ChatModal isOpen={true} onClose={vi.fn()} />);

  await waitFor(() => expect(screen.getByText('Chào cả nhà, đề số 3 hay quá!')).toBeTruthy());

  const input = screen.getByPlaceholderText(/Nhập tin nhắn, gõ @ để nhắc bạn hoặc bài học/i);
  fireEvent.change(input, { target: { value: '@Dương' } });

  expect(await screen.findByText(/Nhắc tới người dùng hoặc bài học/i)).toBeTruthy();
  const mentionItems = screen.getAllByText('Dương Dương');
  expect(mentionItems.length).toBeGreaterThanOrEqual(2);

  // Select mention from autocomplete list
  fireEvent.click(mentionItems[1]);
  expect((input as HTMLInputElement).value).toContain('@Dương Dương ');
});

it('triggers swipe to reply on touch horizontal gesture', async () => {
  render(<ChatModal isOpen={true} onClose={vi.fn()} />);

  await waitFor(() => expect(screen.getByText('Chào cả nhà, đề số 3 hay quá!')).toBeTruthy());

  const messageElem = screen.getByText('Chào cả nhà, đề số 3 hay quá!').closest('.group')!;

  // Simulate touch horizontal swipe
  fireEvent.touchStart(messageElem, {
    touches: [{ clientX: 50, clientY: 100 }],
  });
  fireEvent.touchMove(messageElem, {
    touches: [{ clientX: 130, clientY: 102 }], // dx = 80 > 35 threshold
  });
  fireEvent.touchEnd(messageElem);

  // Should set reply target
  expect(await screen.findByText(/Đang trả lời/i)).toBeTruthy();
  expect(screen.getByText(/@Dương Dương/i)).toBeTruthy();
});
