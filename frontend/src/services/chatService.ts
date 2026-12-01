// -*- coding: utf-8 -*-
import { getAuthToken } from './api';
import { ApiRequestError, requestApi } from './apiRequest';
import { backendUrl } from './backendUrl';

export interface CommunityMessage {
  id: number;
  sender_id: number;
  sender_name: string;
  sender_avatar?: string;
  is_admin?: boolean;
  sender_role?: string;
  reply_to?: { sender_name: string; content: string } | null;
  reactions?: { emoji: string; count: number; mine: boolean }[];
  reaction_update?: boolean;
  content: string;
  created_at: string;
  created_at_raw?: string;
  is_mine?: boolean;
}

export interface StudyGroupItem {
  id: number;
  name: string;
  description: string;
  target_score: string;
  members: string;
  members_count: number;
  active: string;
  active_online: number;
  schedule_info: string;
  creator_id?: number;
  is_joined?: boolean;
  created_at: string;
}

export interface GroupChatMessage {
  id: number;
  group_id: number;
  sender_id: number | null;
  sender_name: string;
  sender_avatar?: string;
  is_admin?: boolean;
  sender_role?: string;
  reply_to?: { sender_name: string; content: string } | null;
  content: string;
  created_at: string;
  created_at_raw?: string;
  is_mine?: boolean;
}

export interface ChatUser {
  id: number;
  full_name: string;
  avatar_url: string;
  target_score?: number;
  current_score?: number;
  role?: string;
  is_online: boolean;
  last_active?: string;
}

export interface ChatMessage {
  id: number;
  sender_id: number;
  sender_name?: string;
  sender_avatar?: string;
  recipient_id: number;
  content: string;
  is_mine: boolean;
  is_read: boolean;
  read_at?: string | null;
  created_at: string;
  created_at_raw?: string;
}

export interface ConversationThread {
  user_id: number;
  full_name: string;
  avatar_url: string;
  target_score: number;
  is_online: boolean;
  last_message: string;
  last_message_at: string;
  last_message_raw: string;
  is_mine: boolean;
  unread_count: number;
}

export interface FriendItem {
  id: number;
  full_name: string;
  avatar_url: string;
  target_score: number;
  current_score?: number;
  is_online: boolean;
  status: 'accepted' | 'pending';
  last_message?: string;
  last_message_at?: string;
  unread_count?: number;
}

export interface FriendRequestItem {
  request_id: number;
  user_id: number;
  full_name: string;
  avatar_url: string;
  target_score: number;
  created_at: string;
}

export interface FriendsResponse {
  friends: FriendItem[];
  incoming_requests: FriendRequestItem[];
  outgoing_requests: FriendRequestItem[];
}

type MessageCallback = (msg: ChatMessage) => void;
type TypingCallback = (data: { sender_id: number; sender_name?: string; is_typing: boolean }) => void;
type ReadCallback = (data: { reader_id: number }) => void;
type OnlineCountCallback = (count: number) => void;

class ChatService {
  private socket: WebSocket | null = null;
  private reconnectTimer: any = null;
  private pingInterval: any = null;
  private messageListeners: Set<MessageCallback> = new Set();
  private typingListeners: Set<TypingCallback> = new Set();
  private readListeners: Set<ReadCallback> = new Set();
  private onlineCountListeners: Set<OnlineCountCallback> = new Set();
  private communityListeners: Set<(msg: CommunityMessage) => void> = new Set();
  private groupMessageListeners: Map<number, Set<(msg: GroupChatMessage) => void>> = new Map();
  private token: string | null = null;

  init(token?: string | null) {
    this.token = token || getAuthToken();
    this.connectWebSocket();
  }

  setToken(token: string | null) {
    if (!token) {
      this.disconnect();
      return;
    }
    this.token = token;
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify({ type: 'authenticate', token: this.token }));
    }
  }

  reconnectForSession() {
    const hasSubscribers = this.messageListeners.size || this.typingListeners.size || this.readListeners.size
      || this.onlineCountListeners.size || this.communityListeners.size
      || [...this.groupMessageListeners.values()].some(listeners => listeners.size);
    this.disconnect();
    if (hasSubscribers) this.connectWebSocket();
  }

  disconnect() {
    this.token = null;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
    if (this.socket) {
      this.socket.onopen = null;
      this.socket.onmessage = null;
      this.socket.onclose = null;
      this.socket.onerror = null;
      const openState = typeof WebSocket !== 'undefined' && typeof WebSocket.OPEN === 'number' ? WebSocket.OPEN : 1;
      const connectingState = typeof WebSocket !== 'undefined' && typeof WebSocket.CONNECTING === 'number' ? WebSocket.CONNECTING : 0;
      if (this.socket.readyState === openState || this.socket.readyState === connectingState) {
        this.socket.close();
      }
      this.socket = null;
    }
  }

  private getToken(): string | null {
    return this.token || getAuthToken();
  }

  private getAuthHeaders(): Record<string, string> {
    const t = this.getToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json; charset=utf-8',
      Accept: 'application/json'
    };
    if (t) {
      headers['Authorization'] = `Bearer ${t}`;
    }
    return headers;
  }

  private async requestJson<T>(url: string, options: RequestInit, fallbackError: string): Promise<T> {
    try {
      return await requestApi<T>(url.replace(/^\/api/, ''), {
        ...options,
        credentials: 'include',
        headers: { ...this.getAuthHeaders(), ...(options.headers as Record<string, string> | undefined) },
      });
    } catch (error) {
      if (error instanceof ApiRequestError && error.status >= 400 && error.status < 500 && !error.data) {
        throw new ApiRequestError(fallbackError, error.status);
      }
      throw error;
    }
  }

  private connectWebSocket() {
    if (this.socket && (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING)) {
      return;
    }

    try {
      const wsUrl = new URL(backendUrl('/api/chat/ws'), window.location.origin);
      wsUrl.protocol = wsUrl.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(wsUrl.toString());
      this.socket = socket;

      socket.onopen = () => {
        const token = this.getToken();
        if (token) socket.send(JSON.stringify({ type: 'authenticate', token }));
        if (this.pingInterval) clearInterval(this.pingInterval);
        this.pingInterval = setInterval(() => {
          if (this.socket && this.socket.readyState === WebSocket.OPEN) {
            this.socket.send(JSON.stringify({ type: 'ping' }));
          }
        }, 25000);
      };

      this.socket.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.type === 'community_reaction') {
            this.communityListeners.forEach((cb) => cb({ id: data.message_id, sender_id: 0, sender_name: '', content: '', created_at: '', reaction_update: true }));
          } else if (data.type === 'community_message' && data.message) {
            this.communityListeners.forEach((cb) => cb(data.message));
          } else if (data.type === 'group_message' && data.message && typeof data.group_id === 'number') {
            const listeners = this.groupMessageListeners.get(data.group_id);
            if (listeners) {
              listeners.forEach((cb) => cb(data.message));
            }
          } else if (data.type === 'new_message' && data.message) {
            this.messageListeners.forEach((cb) => cb(data.message));
          } else if (data.type === 'typing') {
            this.typingListeners.forEach((cb) => cb(data));
          } else if (data.type === 'messages_read') {
            this.readListeners.forEach((cb) => cb(data));
          } else if (data.type === 'online_count' && typeof data.total_online === 'number') {
            this.onlineCountListeners.forEach((cb) => cb(data.total_online));
          }
        } catch {
          // ignore malformed frame
        }
      };

      this.socket.onclose = () => {
        if (this.pingInterval) clearInterval(this.pingInterval);
        if (!this.reconnectTimer) {
          this.reconnectTimer = setTimeout(() => {
            this.reconnectTimer = null;
            this.connectWebSocket();
          }, 4000);
        }
      };

      this.socket.onerror = () => {
        if (this.socket) this.socket.close();
      };
    } catch {
      // WS fallback
    }
  }

  onNewMessage(cb: MessageCallback) {
    this.connectWebSocket();
    this.messageListeners.add(cb);
    return () => this.messageListeners.delete(cb);
  }

  onTyping(cb: TypingCallback) {
    this.connectWebSocket();
    this.typingListeners.add(cb);
    return () => this.typingListeners.delete(cb);
  }

  onRead(cb: ReadCallback) {
    this.connectWebSocket();
    this.readListeners.add(cb);
    return () => this.readListeners.delete(cb);
  }

  onCommunityMessage(cb: (msg: CommunityMessage) => void) {
    this.connectWebSocket();
    this.communityListeners.add(cb);
    return () => this.communityListeners.delete(cb);
  }

  onOnlineCount(cb: OnlineCountCallback) {
    this.connectWebSocket();
    this.onlineCountListeners.add(cb);
    return () => this.onlineCountListeners.delete(cb);
  }

  onOnlineCountChange(cb: OnlineCountCallback) {
    return this.onOnlineCount(cb);
  }

  onGroupMessage(groupId: number, cb: (msg: GroupChatMessage) => void) {
    this.connectWebSocket();
    if (!this.groupMessageListeners.has(groupId)) {
      this.groupMessageListeners.set(groupId, new Set());
    }
    this.groupMessageListeners.get(groupId)!.add(cb);
    return () => {
      this.groupMessageListeners.get(groupId)?.delete(cb);
    };
  }

  // -----------------------------------------------------------------
  // Study Groups & Group Chat
  // -----------------------------------------------------------------
  async getStudyGroups(): Promise<{ total: number; groups: StudyGroupItem[] }> {
    return this.requestJson('/api/community/groups', {}, 'Không thể tải danh sách nhóm học');
  }

  async joinStudyGroup(groupId: number): Promise<{ status: string; message: string; new_members_count: number; is_joined: boolean }> {
    return this.requestJson(`/api/community/groups/${groupId}/join`, { method: 'POST' }, 'Không thể tham gia nhóm học');
  }

  async leaveStudyGroup(groupId: number): Promise<{ status: string; message: string; new_members_count: number; is_joined: boolean }> {
    return this.requestJson(`/api/community/groups/${groupId}/leave`, { method: 'POST' }, 'Không thể rời nhóm học');
  }

  async getGroupMessages(groupId: number): Promise<{ group: StudyGroupItem; total: number; messages: GroupChatMessage[] }> {
    return this.requestJson(`/api/chat/groups/${groupId}/messages`, {}, 'Không thể tải tin nhắn nhóm');
  }

  async sendGroupMessage(
    groupId: number,
    content: string,
    replyTo?: { sender_name: string; content: string } | null
  ): Promise<GroupChatMessage> {
    return this.requestJson(
      `/api/chat/groups/${groupId}/messages`,
      { method: 'POST', body: JSON.stringify({ content, reply_to: replyTo }) },
      'Không thể gửi tin nhắn vào nhóm'
    );
  }

  // -----------------------------------------------------------------
  // Community Public Chat
  // -----------------------------------------------------------------
  async getCommunityMessages(): Promise<{ total: number; messages: CommunityMessage[] }> {
    return this.requestJson('/api/chat/community/messages', {}, 'Không thể tải tin nhắn cộng đồng');
  }

  async sendCommunityMessage(
    content: string,
    replyTo?: { sender_name: string; content: string } | null,
    senderName?: string,
    senderAvatar?: string
  ): Promise<CommunityMessage> {
    return this.requestJson(
      '/api/chat/community/messages',
      {
        method: 'POST',
        body: JSON.stringify({
          content,
          reply_to: replyTo,
          sender_name: senderName,
          sender_avatar: senderAvatar
        })
      },
      'Không thể gửi tin nhắn'
    );
  }

  async reactCommunityMessage(
    messageId: number,
    emoji: string | null
  ): Promise<{ reactions: { emoji: string; count: number; mine: boolean }[] }> {
    return this.requestJson(
      `/api/chat/community/messages/${messageId}/reaction`,
      { method: 'PUT', body: JSON.stringify({ emoji }) },
      'Không thể thả cảm xúc'
    );
  }

  // -----------------------------------------------------------------
  // Friendship & Friend Requests
  // -----------------------------------------------------------------
  async getFriends(): Promise<FriendsResponse> {
    return this.requestJson('/api/chat/friends', {}, 'Không thể tải danh sách bạn bè');
  }

  async sendFriendRequest(friendId: number): Promise<{ status: string; message: string }> {
    return this.requestJson(
      '/api/chat/friends/request',
      { method: 'POST', body: JSON.stringify({ friend_id: friendId }) },
      'Không thể gửi lời mời kết bạn'
    );
  }

  async respondFriendRequest(requestId: number, action: 'accept' | 'reject'): Promise<{ status: string; message: string }> {
    return this.requestJson(
      '/api/chat/friends/respond',
      { method: 'POST', body: JSON.stringify({ request_id: requestId, action }) },
      'Không thể phản hồi lời mời kết bạn'
    );
  }

  async getFriendshipStatus(targetId: number): Promise<{ status: 'none' | 'pending_sent' | 'pending_received' | 'friends'; request_id?: number }> {
    try {
      return await this.requestJson(`/api/chat/friends/status/${targetId}`, {}, 'Không thể kiểm tra trạng thái kết bạn');
    } catch {
      return { status: 'none' };
    }
  }

  async removeFriend(friendId: number): Promise<{ status: string; message: string }> {
    return this.requestJson(
      '/api/chat/friends/remove',
      { method: 'POST', body: JSON.stringify({ friend_id: friendId }) },
      'Không thể hủy kết bạn'
    );
  }

  // -----------------------------------------------------------------
  // 1-on-1 Direct Conversations
  // -----------------------------------------------------------------
  async getOnlineUsers(): Promise<{ total_online: number; display_text: string; users: ChatUser[] }> {
    return this.requestJson('/api/chat/online-users', {}, 'Không thể tải danh sách người dùng online');
  }

  async getConversations(): Promise<{ conversations: ConversationThread[]; total_unread: number }> {
    return this.requestJson('/api/chat/conversations', {}, 'Không thể tải tin nhắn');
  }

  async getMessages(otherUserId: number): Promise<{ other_user: ChatUser; messages: ChatMessage[] }> {
    return this.requestJson(`/api/chat/conversations/${otherUserId}/messages`, {}, 'Không thể tải nội dung tin nhắn');
  }

  async sendMessage(otherUserId: number, content: string): Promise<ChatMessage> {
    return this.requestJson(
      `/api/chat/conversations/${otherUserId}/send`,
      { method: 'POST', body: JSON.stringify({ content }) },
      'Không thể gửi tin nhắn'
    );
  }

  async markAsRead(senderId: number): Promise<void> {
    try {
      await this.requestJson('/api/chat/read', { method: 'POST', body: JSON.stringify({ sender_id: senderId }) }, 'Không thể đánh dấu đã đọc');
    } catch {
      // non-fatal read receipt failure
    }
  }
  sendTyping(recipientId: number, isTyping: boolean) {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(
        JSON.stringify({
          type: 'typing',
          recipient_id: recipientId,
          is_typing: isTyping
        })
      );
    }
  }
}

export const chatService = new ChatService();
