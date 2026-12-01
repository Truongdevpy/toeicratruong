// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
const mocks = vi.hoisted(() => ({ reactCommunityMessage: vi.fn(), getAdminConversations: vi.fn(), getAdminThread: vi.fn(), replyAdminMessage: vi.fn(), deleteAdminMessage: vi.fn(), getAdminCommunityChat: vi.fn(), sendAdminCommunityChat: vi.fn(), deleteAdminCommunityChat: vi.fn() }));
vi.mock('../services/api', () => ({ api: mocks }));
vi.mock('../services/chatService', () => ({ chatService: { onCommunityMessage: () => () => {}, onNewMessage: () => () => {} } }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 1, full_name: 'Admin' } }) }));
import { AdminChatPanel } from './AdminChatPanel';
beforeEach(() => {
  vi.clearAllMocks();
  mocks.getAdminCommunityChat.mockResolvedValue({ items: [{ id: 9, sender_id: 2, sender_name: 'Học viên', content: 'Chào cộng đồng', created_at: '2026-11-19T00:00:00Z' }], total: 1 });
  mocks.getAdminConversations.mockResolvedValue({ items: [{ id: '1-2', first_id: 1, second_id: 2, first_name: 'Admin', second_name: 'Học viên', last_message: 'Xin chào' }], total: 1 });
  mocks.getAdminThread.mockResolvedValue({ items: [{ id: 7, sender_id: 2, sender_name: 'Học viên', content: 'Xin chào', created_at: '2026-11-19T00:00:00Z' }], total: 1 });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
it('opens a conversation and replies directly from the chat composer', async () => {
  mocks.replyAdminMessage.mockResolvedValue({ id: 8 });
  render(<AdminChatPanel />);
  fireEvent.click(screen.getByRole('tab', { name: 'Tin nhắn riêng' }));
  fireEvent.click(await screen.findByRole('button', { name: /Học viên.*Xin chào/ }));
  expect(await screen.findByRole('log', { name: 'Nội dung hội thoại' })).toBeTruthy();
  fireEvent.change(screen.getByRole('textbox', { name: 'Nhập tin nhắn' }), { target: { value: 'Chào bạn' } });
  fireEvent.click(screen.getByRole('button', { name: 'Gửi tin nhắn' }));
  await waitFor(() => expect(mocks.replyAdminMessage).toHaveBeenCalledWith(2, 'Chào bạn'));
});
it('requires confirmation before deleting a message', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(false);
  render(<AdminChatPanel />);
  fireEvent.click(screen.getByRole('tab', { name: 'Tin nhắn riêng' }));
  fireEvent.click(await screen.findByRole('button', { name: /Học viên.*Xin chào/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'Xóa tin nhắn 7' }));
  expect(mocks.deleteAdminMessage).not.toHaveBeenCalled();
});
it('retains the draft after send failure', async () => {
  mocks.replyAdminMessage.mockRejectedValue(new Error('offline'));
  render(<AdminChatPanel />);
  fireEvent.click(screen.getByRole('tab', { name: 'Tin nhắn riêng' }));
  fireEvent.click(await screen.findByRole('button', { name: /Học viên.*Xin chào/ }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Nhập tin nhắn' }), { target: { value: 'Giữ nội dung' } });
  fireEvent.click(screen.getByRole('button', { name: 'Gửi tin nhắn' }));
  expect((await screen.findByRole('alert')).textContent).toContain('Không gửi được');
  expect((screen.getByRole('textbox', { name: 'Nhập tin nhắn' }) as HTMLTextAreaElement).value).toBe('Giữ nội dung');
});

it('opens community chat by default and sends to the shared community', async () => {
  mocks.sendAdminCommunityChat.mockResolvedValue({ id: 10 });
  render(<AdminChatPanel />);
  expect(await screen.findByText('Chào cộng đồng')).toBeTruthy();
  expect(screen.getByRole('tab', { name: 'Cộng đồng' }).getAttribute('aria-selected')).toBe('true');
  fireEvent.change(screen.getByRole('textbox', { name: 'Nhập tin nhắn' }), { target: { value: 'Chào mọi người' } });
  fireEvent.click(screen.getByRole('button', { name: 'Gửi tin nhắn' }));
  await waitFor(() => expect(mocks.sendAdminCommunityChat).toHaveBeenCalledWith('Chào mọi người'));
  expect(mocks.replyAdminMessage).not.toHaveBeenCalled();
});
it('quotes a community message and preserves the reply after a failed send', async () => {
  mocks.sendAdminCommunityChat.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ id: 10 });
  render(<AdminChatPanel />);
  fireEvent.click(await screen.findByRole('button', { name: 'Trả lời tin nhắn 9' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Nhập tin nhắn' }), { target: { value: 'Trả lời bạn' } });
  fireEvent.click(screen.getByRole('button', { name: 'Gửi tin nhắn' }));
  await screen.findByRole('alert');
  expect(screen.getByRole('button', { name: 'Hủy trả lời' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Gửi tin nhắn' }));
  await waitFor(() => expect(mocks.sendAdminCommunityChat).toHaveBeenLastCalledWith('Trả lời bạn', 9));
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Hủy trả lời' })).toBeNull());
});
it('sets and removes the current user reaction', async () => {
  mocks.reactCommunityMessage.mockResolvedValue({});
  mocks.getAdminCommunityChat.mockResolvedValue({ items: [{ id: 9, sender_id: 2, sender_name: 'A', content: 'Hello', created_at: '2026-11-19T00:00:00Z', reactions: [{ emoji: '👍', count: 2, mine: true }] }], total: 1 });
  render(<AdminChatPanel />);
  const button = await screen.findByRole('button', { name: 'Cảm xúc 👍 tin nhắn 9' });
  expect(button.getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(button);
  await waitFor(() => expect(mocks.reactCommunityMessage).toHaveBeenCalledWith(9, null));
  fireEvent.click(screen.getByRole('button', { name: 'Cảm xúc ❤️ tin nhắn 9' }));
  await waitFor(() => expect(mocks.reactCommunityMessage).toHaveBeenCalledWith(9, '❤️'));
});
