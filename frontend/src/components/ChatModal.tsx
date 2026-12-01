import { formatDisplayTime } from '../utils/time';
import { useSafeTimers } from '../hooks/useSafeTimers';

import React, { useState, useEffect, useRef } from 'react';

import {

  MessageSquare,

  Users,

  Search,

  Send,

  X,

  RotateCw,

  Maximize2,

  Minimize2,

  ChevronLeft,

  CornerDownRight,

  UserPlus,

  UserMinus,

  Clock,

  Sparkles,

  User as UserIcon,

  CheckCircle2,

  Smile,

  GraduationCap,

  Check,

} from 'lucide-react';

import {

  chatService,

  ChatMessage,

  ConversationThread,

  ChatUser,

  CommunityMessage,

  FriendItem,

  FriendRequestItem,

  StudyGroupItem,

  GroupChatMessage

} from '../services/chatService';

import { useAuth } from '../context/AuthContext';

import { useSettings } from '../context/SettingsContext';



interface ChatModalProps {

  isOpen: boolean;

  onClose: () => void;

  initialUserId?: number | null;

  onViewProfile?: (userId: number) => void;

  onOpenAuth?: (tab?: 'login' | 'register') => void;

  onOpenAITutor?: () => void;

}



const REACTION_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🔥'];



const getInitials = (name?: string): string => {

  if (!name) return 'HV';

  const parts = name.trim().split(/\s+/);

  if (parts.length >= 2) {

    return (parts[0][0] + parts[1][0]).toUpperCase();

  }

  return name.slice(0, 2).toUpperCase();

};



export const ChatModal: React.FC<ChatModalProps> = ({

  isOpen,

  onClose,

  initialUserId,

  onViewProfile,

  onOpenAuth,

  onOpenAITutor: _onOpenAITutor,

}) => {

  const { user } = useAuth();
  const { setSafeTimeout, clearSafeTimeout } = useSafeTimers();

  const { settings } = useSettings();

  const isDark = settings.theme === 'dark';



  const [activeTab, setActiveTab] = useState<'community' | 'groups' | 'friends'>(() => {

    try {

      const saved = localStorage.getItem('toeic_chat_active_tab');

      if (saved === 'groups' || saved === 'friends') return saved;

      return 'community';

    } catch {

      return 'community';

    }

  });

  const friendReqSeqRef = useRef(0);
  const groupReqSeqRef = useRef(0);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      friendReqSeqRef.current += 1;
      groupReqSeqRef.current += 1;
    };
  }, []);

  const [isMaximized, setIsMaximized] = useState(false);

  const [isRefreshing, setIsRefreshing] = useState(false);



  const [communityMessages, setCommunityMessages] = useState<CommunityMessage[]>([]);

  const [replyTarget, setReplyTarget] = useState<{ sender_name: string; content: string } | null>(null);



  // Study Groups State

  const [studyGroups, setStudyGroups] = useState<StudyGroupItem[]>([]);

  const [isLoadingGroups, setIsLoadingGroups] = useState(false);

  const [activeGroupId, setActiveGroupId] = useState<number | null>(null);

  const [activeGroup, setActiveGroup] = useState<StudyGroupItem | null>(null);

  const [groupMessages, setGroupMessages] = useState<GroupChatMessage[]>([]);

  const [isLoadingGroupMessages, setIsLoadingGroupMessages] = useState(false);

  const [groupFilter, setGroupFilter] = useState<'all' | 'joined' | '500' | '700' | '900'>('all');

  const [groupSearch, setGroupSearch] = useState('');

  const [groupActionLoading, setGroupActionLoading] = useState<Record<number, boolean>>({});



  const [friendsSubTab, setFriendsSubTab] = useState<'friends' | 'requests' | 'suggestions'>('friends');

  const [friends, setFriends] = useState<FriendItem[]>([]);

  const [incomingRequests, setIncomingRequests] = useState<FriendRequestItem[]>([]);

  const [outgoingRequests, setOutgoingRequests] = useState<FriendRequestItem[]>([]);

  const [conversations, setConversations] = useState<ConversationThread[]>([]);

  const [onlineUsers, setOnlineUsers] = useState<ChatUser[]>([]);

  const [activeFriendId, setActiveFriendId] = useState<number | null>(() => {

    if (initialUserId) return initialUserId;

    try {

      const saved = localStorage.getItem('toeic_chat_active_friend_id');

      return saved ? Number(saved) : null;

    } catch {

      return null;

    }

  });

  const [activeFriend, setActiveFriend] = useState<ChatUser | null>(null);

  const [friendMessages, setFriendMessages] = useState<ChatMessage[]>([]);

  const [friendSearch, setFriendSearch] = useState('');

  const [_isFriendLoading, setIsFriendLoading] = useState(false);

  const [typingUsers, setTypingUsers] = useState<Record<number, boolean>>({});

  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const [friendActionLoading, setFriendActionLoading] = useState<Record<number, boolean>>({});



  const [inputText, setInputText] = useState('');

  const messagesEndRef = useRef<HTMLDivElement>(null);

  const typingTimeoutRef = useRef<any>(null);

  const inputRef = useRef<HTMLInputElement>(null);



  // Reaction & Long-press States

  const [activeReactionMessageId, setActiveReactionMessageId] = useState<number | null>(null);

  const [hoveredReactionEmoji, setHoveredReactionEmoji] = useState<string | null>(null);

  const longPressTimerRef = useRef<any>(null);

  const touchStartPosRef = useRef<{ x: number; y: number } | null>(null);

  const isSelectingViaDragRef = useRef<boolean>(false);

  const reactionPickerRef = useRef<HTMLDivElement | null>(null);



  // Swipe to reply states (mobile touch)

  const [swipingMessageId, setSwipingMessageId] = useState<number | null>(null);

  const [swipeOffsetX, setSwipeOffsetX] = useState<number>(0);

  const isSwipingHorizontallyRef = useRef<boolean>(false);



  // Mention @ states

  const [mentionQuery, setMentionQuery] = useState<string | null>(null);

  const [mentionIndex, setMentionIndex] = useState<number>(-1);



  useEffect(() => {

    const handleOutsideClick = (e: MouseEvent | TouchEvent) => {

      if (

        reactionPickerRef.current &&

        !reactionPickerRef.current.contains(e.target as Node)

      ) {

        setActiveReactionMessageId(null);

        setHoveredReactionEmoji(null);

      }

    };

    document.addEventListener('mousedown', handleOutsideClick);

    return () => {

      document.removeEventListener('mousedown', handleOutsideClick);

    };

  }, []);



  const handleReaction = async (messageId: number, emoji: string) => {

    if (!user) {

      setActionNotice('Vui lòng đăng nhập để thả cảm xúc.');

      onOpenAuth?.('login');

      return;

    }



    const targetMsg = communityMessages.find((m) => m.id === messageId);

    const alreadyMine = targetMsg?.reactions?.some((r) => r.emoji === emoji && r.mine);

    const payloadEmoji = alreadyMine ? null : emoji;



    // Optimistic UI update

    setCommunityMessages((prev) =>

      prev.map((m) => {

        if (m.id !== messageId) return m;

        const current = m.reactions || [];

        let updated = [...current];



        if (alreadyMine) {

          updated = updated

            .map((r) => (r.emoji === emoji ? { ...r, count: r.count - 1, mine: false } : r))

            .filter((r) => r.count > 0);

        } else {

          updated = updated

            .map((r) => (r.mine ? { ...r, count: r.count - 1, mine: false } : r))

            .filter((r) => r.count > 0);

          const idx = updated.findIndex((r) => r.emoji === emoji);

          if (idx >= 0) {

            updated[idx] = { ...updated[idx], count: updated[idx].count + 1, mine: true };

          } else {

            updated.push({ emoji, count: 1, mine: true });

          }

        }

        return { ...m, reactions: updated };

      })

    );



    try {

      const res = await chatService.reactCommunityMessage(messageId, payloadEmoji);

      if (res && res.reactions) {

        setCommunityMessages((prev) =>

          prev.map((m) => (m.id === messageId ? { ...m, reactions: res.reactions } : m))

        );

      }

    } catch (err) {

      console.error('Failed to react', err);

      void loadCommunityData();

    }

  };



  const handleTouchStart = (messageId: number, e: React.TouchEvent) => {

    const t = e.touches[0];

    touchStartPosRef.current = { x: t.clientX, y: t.clientY };

    isSelectingViaDragRef.current = false;

    isSwipingHorizontallyRef.current = false;

    setHoveredReactionEmoji(null);

    setSwipingMessageId(null);

    setSwipeOffsetX(0);



    if (longPressTimerRef.current) clearSafeTimeout(longPressTimerRef.current);

    longPressTimerRef.current = setSafeTimeout(() => {

      if (!isSwipingHorizontallyRef.current) {

        setActiveReactionMessageId(messageId);

        isSelectingViaDragRef.current = true;

        if (typeof navigator !== 'undefined' && navigator.vibrate) {

          try {

            navigator.vibrate(40);

          } catch {}

        }

      }

    }, 400);

  };



  const handleTouchMove = (messageId: number, e: React.TouchEvent) => {

    const t = e.touches[0];

    if (!touchStartPosRef.current) return;

    const dx = t.clientX - touchStartPosRef.current.x;

    const dy = t.clientY - touchStartPosRef.current.y;



    if (!isSelectingViaDragRef.current) {

      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.3) {

        // Horizontal swipe detected -> vuốt để trả lời

        isSwipingHorizontallyRef.current = true;

        if (longPressTimerRef.current) clearSafeTimeout(longPressTimerRef.current);

        setSwipingMessageId(messageId);

        const dampened = Math.sign(dx) * Math.min(80, Math.abs(dx) * 0.65);

        setSwipeOffsetX(dampened);

      } else if (Math.hypot(dx, dy) > 10) {

        if (longPressTimerRef.current) clearSafeTimeout(longPressTimerRef.current);

      }

    } else {

      const elem = document.elementFromPoint(t.clientX, t.clientY);

      const emojiBtn = elem?.closest('[data-reaction-emoji]');

      if (emojiBtn) {

        const emoji = emojiBtn.getAttribute('data-reaction-emoji');

        setHoveredReactionEmoji(emoji || null);

      } else {

        setHoveredReactionEmoji(null);

      }

    }

  };



  const handleTouchEnd = (messageId: number, msg: CommunityMessage) => {

    if (longPressTimerRef.current) {

      clearSafeTimeout(longPressTimerRef.current);

    }



    if (isSwipingHorizontallyRef.current) {

      if (Math.abs(swipeOffsetX) >= 35) {

        setReplyTarget({

          sender_name: msg.sender_name,

          content: msg.content,

        });

        if (typeof navigator !== 'undefined' && navigator.vibrate) {

          try { navigator.vibrate(30); } catch {}

        }

        setSafeTimeout(() => {

          inputRef.current?.focus();

        }, 50);

      }

      setSwipingMessageId(null);

      setSwipeOffsetX(0);

      isSwipingHorizontallyRef.current = false;

      return;

    }



    if (isSelectingViaDragRef.current && hoveredReactionEmoji) {

      handleReaction(messageId, hoveredReactionEmoji);

      setActiveReactionMessageId(null);

      setHoveredReactionEmoji(null);

      isSelectingViaDragRef.current = false;

    } else if (isSelectingViaDragRef.current) {

      isSelectingViaDragRef.current = false;

    }

  };



  useEffect(() => {

    try {

      localStorage.setItem('toeic_chat_active_tab', activeTab);

    } catch {}

  }, [activeTab]);



  useEffect(() => {

    try {

      if (activeFriendId) {

        localStorage.setItem('toeic_chat_active_friend_id', String(activeFriendId));

      } else {

        localStorage.removeItem('toeic_chat_active_friend_id');

      }

    } catch {}

  }, [activeFriendId]);



  const scrollToBottom = () => {

    setSafeTimeout(() => {

      if (typeof messagesEndRef.current?.scrollIntoView === 'function') {

        messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });

      }

    }, 80);

  };



  const loadFriendThread = async (friendId: number) => {
    const reqSeq = ++friendReqSeqRef.current;
    setIsFriendLoading(true);
    try {
      const res = await chatService.getMessages(friendId);
      if (!isMountedRef.current || reqSeq !== friendReqSeqRef.current) return;
      setFriendMessages(res.messages || []);
      setActiveFriend(res.other_user);
      scrollToBottom();
      setConversations((prev) =>
        prev.map((c) => (c.user_id === friendId ? { ...c, unread_count: 0 } : c))
      );
    } catch (err) {
      if (isMountedRef.current && reqSeq === friendReqSeqRef.current) {
        console.error('Failed to load friend messages', err);
      }
    } finally {
      if (isMountedRef.current && reqSeq === friendReqSeqRef.current) {
        setIsFriendLoading(false);
      }
    }
  };



  useEffect(() => {

    if (initialUserId) {

      setActiveFriendId(initialUserId);

      setActiveTab('friends');

      loadFriendThread(initialUserId);

    } else if (isOpen && activeFriendId && activeTab === 'friends') {

      loadFriendThread(activeFriendId);

    }

  }, [initialUserId, isOpen]);







  const loadCommunityData = async () => {

    try {

      const res = await chatService.getCommunityMessages();

      setCommunityMessages(res.messages || []);

      scrollToBottom();

    } catch (err) {

      console.error('Failed to load community messages', err);

    }

  };



  const loadFriendsData = async () => {

    try {

      const [onlineS, convS, friendsS] = await Promise.allSettled([
        chatService.getOnlineUsers(),
        chatService.getConversations(),
        chatService.getFriends(),
      ]);
      const onlineRes = onlineS.status === 'fulfilled' ? onlineS.value : { users: [] };
      const convRes = convS.status === 'fulfilled' ? convS.value : { conversations: [], total_unread: 0 };
      const friendsRes = friendsS.status === 'fulfilled' ? friendsS.value : { friends: [], incoming_requests: [], outgoing_requests: [] };

      setOnlineUsers(onlineRes.users || []);

      setConversations(convRes.conversations || []);

      setFriends(friendsRes.friends || []);

      setIncomingRequests(friendsRes.incoming_requests || []);

      setOutgoingRequests(friendsRes.outgoing_requests || []);

    } catch {}

  };



  const loadStudyGroupsData = async () => {

    try {

      setIsLoadingGroups(true);

      const res = await chatService.getStudyGroups();

      setStudyGroups(res.groups || []);

    } catch (err) {

      console.error('Failed to load study groups', err);

    } finally {

      setIsLoadingGroups(false);

    }

  };



  const loadGroupMessages = async (groupId: number) => {
    const reqSeq = ++groupReqSeqRef.current;
    try {
      setIsLoadingGroupMessages(true);
      const res = await chatService.getGroupMessages(groupId);
      if (!isMountedRef.current || reqSeq !== groupReqSeqRef.current) return;
      setGroupMessages(res.messages || []);
      if (res.group) {
        setActiveGroup(res.group);
      }
      scrollToBottom();
    } catch (err) {
      if (isMountedRef.current && reqSeq === groupReqSeqRef.current) {
        console.error('Failed to load group messages', err);
      }
    } finally {
      if (isMountedRef.current && reqSeq === groupReqSeqRef.current) {
        setIsLoadingGroupMessages(false);
      }
    }
  };



  const handleJoinGroup = async (groupId: number, groupName: string) => {

    if (!user) {

      setActionNotice('Vui lòng đăng nhập để tham gia nhóm học!');

      onOpenAuth?.('login');

      return;

    }

    try {

      setGroupActionLoading((prev) => ({ ...prev, [groupId]: true }));

      const res = await chatService.joinStudyGroup(groupId);

      setActionNotice(res.message || `Đã tham gia nhóm "${groupName}" thành công!`);

      setStudyGroups((prev) =>

        prev.map((g) =>

          g.id === groupId

            ? { ...g, is_joined: true, members_count: res.new_members_count || g.members_count + 1 }

            : g

        )

      );

      if (activeGroup && activeGroup.id === groupId) {

        setActiveGroup((prev) => prev ? { ...prev, is_joined: true } : null);

      }

    } catch (err: any) {

      setActionNotice(err.message || 'Không thể tham gia nhóm học.');

    } finally {

      setGroupActionLoading((prev) => ({ ...prev, [groupId]: false }));

    }

  };



  const handleLeaveGroup = async (groupId: number, groupName: string) => {

    if (!user) return;

    if (!window.confirm(`Bạn có chắc muốn rời nhóm "${groupName}"?`)) return;

    try {

      setGroupActionLoading((prev) => ({ ...prev, [groupId]: true }));

      await chatService.leaveStudyGroup(groupId);

      setActionNotice(`Bạn đã rời nhóm "${groupName}".`);

      setStudyGroups((prev) =>

        prev.map((g) =>

          g.id === groupId

            ? { ...g, is_joined: false, members_count: Math.max(0, g.members_count - 1) }

            : g

        )

      );

      if (activeGroup && activeGroup.id === groupId) {

        setActiveGroup((prev) => prev ? { ...prev, is_joined: false } : null);

      }

    } catch (err: any) {

      setActionNotice(err.message || 'Không thể rời nhóm học.');

    } finally {

      setGroupActionLoading((prev) => ({ ...prev, [groupId]: false }));

    }

  };



  const handleRefresh = async () => {

    setIsRefreshing(true);

    if (activeTab === 'community') {

      await loadCommunityData();

    } else if (activeTab === 'groups') {

      await loadStudyGroupsData();

      if (activeGroupId) {

        await loadGroupMessages(activeGroupId);

      }

    } else {

      await loadFriendsData();

      if (activeFriendId) {

        await loadFriendThread(activeFriendId);

      }

    }

    setSafeTimeout(() => setIsRefreshing(false), 500);

  };







  const handleSendFriendRequest = async (targetId: number) => {

    if (!user) {

      setActionNotice('Vui lòng đăng nhập để kết bạn.');

      onOpenAuth?.('login');

      return;

    }

    try {

      setFriendActionLoading((prev) => ({ ...prev, [targetId]: true }));

      const res = await chatService.sendFriendRequest(targetId);

      setActionNotice(res.message);

      await loadFriendsData();

    } catch (err: any) {

      setActionNotice(err.message || 'Không thể gửi kết bạn');

    } finally {

      setFriendActionLoading((prev) => ({ ...prev, [targetId]: false }));

    }

  };



  const handleRespondFriendRequest = async (requestId: number, action: 'accept' | 'reject') => {

    if (!user) {

      setActionNotice('Vui lòng đăng nhập để phản hồi kết bạn.');

      onOpenAuth?.('login');

      return;

    }

    try {

      setFriendActionLoading((prev) => ({ ...prev, [requestId]: true }));

      const res = await chatService.respondFriendRequest(requestId, action);

      setActionNotice(res.message);

      await loadFriendsData();

    } catch (err: any) {

      setActionNotice(err.message || 'Thao tác không thành công');

    } finally {

      setFriendActionLoading((prev) => ({ ...prev, [requestId]: false }));

    }

  };



  const handleRemoveFriend = async (friendId: number) => {

    if (!user) {

      onOpenAuth?.('login');

      return;

    }

    if (!window.confirm('Bạn có chắc muốn hủy kết bạn với người này?')) return;

    try {

      await chatService.removeFriend(friendId);

      setActionNotice('Đã hủy kết bạn thành công');

      await loadFriendsData();

    } catch (err: any) {

      setActionNotice(err.message || 'Không thể hủy kết bạn');

    }

  };



  useEffect(() => {

    if (!isOpen) return;



    loadCommunityData();

    loadFriendsData();

    loadStudyGroupsData();



    const unsubComm = chatService.onCommunityMessage((msg) => {

      if (msg.reaction_update) {

        void chatService.getCommunityMessages().then((result) => {

          const incoming = new Map(result.messages.map(message => [message.id, message.reactions]));

          setCommunityMessages(previous => previous.map(message =>

            incoming.has(message.id) ? { ...message, reactions: incoming.get(message.id) } : message));

        }).catch(() => setActionNotice('Không thể cập nhật cảm xúc. Vui lòng tải lại cuộc trò chuyện.'));

        return;

      }

      setCommunityMessages((prev) => {

        if (prev.some((m) => m.id === msg.id)) return prev;

        const isMine = Boolean(user && msg.sender_id === user.id);

        const optIndex = prev.findIndex(

          (m) => m.id > 1000000000000 && m.sender_id === msg.sender_id && m.content === msg.content

        );

        if (optIndex !== -1) {

          const next = [...prev];

          next[optIndex] = { ...msg, is_mine: isMine };

          return next;

        }

        return [...prev, { ...msg, is_mine: isMine }];

      });

      if (activeTab === 'community') {

        scrollToBottom();

      }

    });



    const unsubDirect = chatService.onNewMessage((msg) => {

      const isMine = Boolean(user && msg.sender_id === user.id);

      const otherId = isMine ? msg.recipient_id : msg.sender_id;



      setConversations((prev) => {

        const existing = prev.find((c) => c.user_id === otherId);

        if (existing) {

          return [

            {

              ...existing,

              last_message: msg.content,

              last_message_at: msg.created_at || 'Vừa xong',

              unread_count:

                activeFriendId === otherId

                  ? 0

                  : (existing.unread_count || 0) + (isMine ? 0 : 1),

            },

            ...prev.filter((c) => c.user_id !== otherId),

          ];

        }

        return prev;

      });



      if (activeFriendId && (msg.sender_id === activeFriendId || msg.recipient_id === activeFriendId)) {

        setFriendMessages((prev) => {

          if (prev.some((m) => m.id === msg.id)) return prev;

          const optIndex = prev.findIndex(

            (m) => m.id > 1000000000000 && m.content === msg.content

          );

          if (optIndex !== -1) {

            const next = [...prev];

            next[optIndex] = { ...msg, is_mine: isMine };

            return next;

          }

          return [...prev, { ...msg, is_mine: isMine }];

        });

        scrollToBottom();

        if (!isMine) {

          chatService.markAsRead(activeFriendId);

        }

      }

    });



    const unsubTyping = chatService.onTyping((data) => {

      setTypingUsers((prev) => ({

        ...prev,

        [data.sender_id]: data.is_typing,

      }));

    });



    return () => {

      unsubComm();

      unsubDirect();

      unsubTyping();

    };

  }, [isOpen, activeTab, activeFriendId, user]);



  useEffect(() => {

    if (!isOpen || !activeGroupId) return;

    loadGroupMessages(activeGroupId);



    const unsubGroup = chatService.onGroupMessage(activeGroupId, (msg) => {

      setGroupMessages((prev) => {

        if (prev.some((m) => m.id === msg.id)) return prev;

        const isMine = Boolean(user && msg.sender_id === user.id);

        const optIndex = prev.findIndex(

          (m) => m.id > 1000000000000 && m.sender_id === msg.sender_id && m.content === msg.content

        );

        if (optIndex !== -1) {

          const next = [...prev];

          next[optIndex] = { ...msg, is_mine: isMine };

          return next;

        }

        return [...prev, { ...msg, is_mine: isMine }];

      });

      scrollToBottom();

    });



    return () => unsubGroup();

  }, [isOpen, activeGroupId, user]);



  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {

    const val = e.target.value;

    setInputText(val);



    // Detect @ mention

    const cursorPos = e.target.selectionStart || val.length;

    const textBeforeCursor = val.slice(0, cursorPos);

    const lastAtPos = textBeforeCursor.lastIndexOf('@');



    if (lastAtPos !== -1) {

      const query = textBeforeCursor.slice(lastAtPos + 1);

      if (!query.includes(' ') && query.length <= 25) {

        setMentionQuery(query.toLowerCase());

        setMentionIndex(lastAtPos);

      } else {

        setMentionQuery(null);

      }

    } else {

      setMentionQuery(null);

    }



    if (activeTab === 'friends' && activeFriendId) {

      chatService.sendTyping(activeFriendId, true);

      if (typingTimeoutRef.current) clearSafeTimeout(typingTimeoutRef.current);

      typingTimeoutRef.current = setSafeTimeout(() => {

        if (activeFriendId) chatService.sendTyping(activeFriendId, false);

      }, 1500);

    }

  };



  const handleSelectMention = (name: string) => {

    if (mentionIndex === -1) return;

    const before = inputText.slice(0, mentionIndex);

    const after = inputText.slice(mentionIndex + 1 + (mentionQuery?.length || 0));

    const nextVal = `${before}@${name} ${after}`;

    setInputText(nextVal);

    setMentionQuery(null);

    setSafeTimeout(() => {

      inputRef.current?.focus();

    }, 50);

  };



  const mentionCandidates = [

      ...communityMessages

      .map((m) => ({ id: `u_${m.sender_name}`, name: m.sender_name, type: 'user', category: m.is_admin ? 'Admin' : 'Học viên' })),

    ...onlineUsers

      .map((u) => ({ id: `u_online_${u.id}`, name: u.full_name, type: 'user', category: 'Online' })),

    { id: 'l_part1', name: 'Part 1: Tranh một người & Nhiều người', type: 'lesson', category: 'Listening' },

    { id: 'l_part2', name: 'Part 2: Hỏi & Đáp gián tiếp', type: 'lesson', category: 'Listening' },

    { id: 'l_part3', name: 'Part 3: Hội thoại 2-3 người', type: 'lesson', category: 'Listening' },

    { id: 'l_part4', name: 'Part 4: Bài nói ngắn', type: 'lesson', category: 'Listening' },

    { id: 'l_part5', name: 'Part 5: Ngữ pháp & Từ loại', type: 'lesson', category: 'Reading' },

    { id: 'l_part6', name: 'Part 6: Điền đoạn văn kép', type: 'lesson', category: 'Reading' },

    { id: 'l_part7', name: 'Part 7: Đọc hiểu văn bản đơn & kép', type: 'lesson', category: 'Reading' },

    { id: 'l_vocab', name: 'Từ vựng ETS 600+ mục tiêu', type: 'lesson', category: 'Vocabulary' },

  ].filter((item, index, self) => self.findIndex((i) => i.name.toLowerCase() === item.name.toLowerCase()) === index);



  const filteredMentions = mentionQuery !== null

    ? mentionCandidates.filter((item) => item.name.toLowerCase().includes(mentionQuery))

    : [];



  const handleSendMessage = async (e?: React.FormEvent) => {

    if (e) e.preventDefault();

    setMentionQuery(null);

    if (!user) {

      setActionNotice('Vui lòng đăng nhập để gửi tin nhắn.');

      onOpenAuth?.('login');

      return;

    }

    const content = inputText.trim();

    if (!content) return;



    setInputText('');



    if (activeTab === 'community') {

      const currentReply = replyTarget;

      setReplyTarget(null);



      const tempId = Date.now();

      const tempMsg: CommunityMessage = {

        id: tempId,

        sender_id: user.id,

        sender_name: user.full_name || 'Bạn',

        sender_avatar: user.avatar_url || '',

        reply_to: currentReply,

        content,

        created_at: 'Vừa xong',

        is_mine: true,

      };

      setCommunityMessages((prev) => [...prev, tempMsg]);

      scrollToBottom();



      try {

        const realMsg = await chatService.sendCommunityMessage(

          content,

          currentReply,

          user.full_name,

          user.avatar_url

        );

        setCommunityMessages((prev) =>

          prev.map((m) => (m.id === tempId ? { ...realMsg, is_mine: true } : m))

        );

      } catch (err: any) {

        // Rollback optimistic message on failure

        setCommunityMessages((prev) => prev.filter((m) => m.id !== tempId));

        setActionNotice(err.message || 'Không thể gửi tin nhắn. Vui lòng đăng nhập lại.');

      }

    } else if (activeTab === 'groups') {

      if (!activeGroupId) return;

      const currentReply = replyTarget;

      setReplyTarget(null);



      const tempId = Date.now();

      const tempMsg: GroupChatMessage = {

        id: tempId,

        group_id: activeGroupId,

        sender_id: user.id,

        sender_name: user.full_name || 'Bạn',

        sender_avatar: user.avatar_url || '',

        reply_to: currentReply,

        content,

        created_at: 'Vừa xong',

        is_mine: true,

      };

      setGroupMessages((prev) => [...prev, tempMsg]);

      scrollToBottom();



      try {

        const realMsg = await chatService.sendGroupMessage(

          activeGroupId,

          content,

          currentReply

        );

        setGroupMessages((prev) =>

          prev.map((m) => (m.id === tempId ? { ...realMsg, is_mine: true } : m))

        );

        // Mark user as joined in local studyGroups state

        setStudyGroups((prev) =>

          prev.map((g) => (g.id === activeGroupId ? { ...g, is_joined: true } : g))

        );

        if (activeGroup && activeGroup.id === activeGroupId) {

          setActiveGroup((prev) => (prev ? { ...prev, is_joined: true } : null));

        }

      } catch (err: any) {

        setGroupMessages((prev) => prev.filter((m) => m.id !== tempId));

        setActionNotice(err.message || 'Không thể gửi tin nhắn vào nhóm.');

      }

    } else {

      if (!activeFriendId) return;



      if (typingTimeoutRef.current) clearSafeTimeout(typingTimeoutRef.current);

      chatService.sendTyping(activeFriendId, false);



      const tempId = Date.now();

      const tempDirect: ChatMessage = {

        id: tempId,

        sender_id: user.id,

        recipient_id: activeFriendId,

        content,

        is_mine: true,

        is_read: false,

        created_at: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false }),

        created_at_raw: new Date().toISOString(),

      };

      setFriendMessages((prev) => [...prev, tempDirect]);

      scrollToBottom();



      try {

        const sentMsg = await chatService.sendMessage(activeFriendId, content);

        setFriendMessages((prev) =>

          prev.map((m) => (m.id === tempId ? { ...sentMsg, is_mine: true } : m))

        );

        setConversations((prev) => {

          const existing = prev.find((c) => c.user_id === activeFriendId);

          if (existing) {

            return [

              {

                ...existing,

                last_message: content,

                last_message_at: 'Vừa xong',

                is_mine: true,

              },

              ...prev.filter((c) => c.user_id !== activeFriendId),

            ];

          }

          return prev;

        });

      } catch (err: any) {

        // Rollback direct message on failure

        setFriendMessages((prev) => prev.filter((m) => m.id !== tempId));

        setActionNotice(err.message || 'Không thể gửi tin nhắn.');

      }

    }

  };



  if (!isOpen) return null;



  const totalFriendsUnread = conversations.reduce((acc, c) => acc + (c.unread_count || 0), 0);



  const suggestions = onlineUsers.filter(

    (u) =>

      u.id !== user?.id &&

      !friends.some((f) => f.id === u.id)

  );



  const filteredGroups = studyGroups.filter((g) => {

    const matchSearch =

      !groupSearch.trim() ||

      g.name.toLowerCase().includes(groupSearch.toLowerCase()) ||

      g.description?.toLowerCase().includes(groupSearch.toLowerCase()) ||

      g.target_score?.toLowerCase().includes(groupSearch.toLowerCase());



    if (!matchSearch) return false;

    if (groupFilter === 'joined') return Boolean(g.is_joined);

    if (groupFilter === '500') return g.target_score?.includes('500') || g.target_score?.includes('650');

    if (groupFilter === '700') return g.target_score?.includes('700') || g.target_score?.includes('850');

    if (groupFilter === '900') return g.target_score?.includes('900');

    return true;

  });



  return (

    <aside

      aria-label="Cửa sổ Chat cộng đồng"

      className={`fixed z-[8500] print:hidden transition-all duration-200 ease-out flex flex-col ${

        isDark ? 'bg-[#0b1120] text-slate-100 border-slate-800' : 'bg-white text-slate-800 border-slate-200'

      } rounded-t-xl sm:rounded-xl shadow-2xl border-t sm:border overflow-hidden ${

        isMaximized

          ? 'inset-x-0 bottom-0 top-0 h-[100dvh] max-h-[100dvh] rounded-none sm:rounded-xl sm:inset-x-auto sm:top-auto sm:bottom-6 sm:right-6 sm:w-[560px] sm:h-[84vh] sm:max-h-[760px]'

          : 'inset-x-0 bottom-0 sm:inset-x-auto sm:bottom-6 sm:right-6 w-full max-w-full sm:w-[420px] sm:max-w-none h-[88dvh] max-h-[88dvh] sm:h-[580px] sm:max-h-[calc(100vh-80px)]'

      }`}

    >

      {/* 1. LIGHT SKY BLUE HEADER */}

      <div className="bg-[#4aa3f0] text-slate-900 px-4 py-2.5 flex items-center justify-between shrink-0 select-none shadow-xs border-b border-sky-300/40">

        <div className="flex items-center gap-2.5">

          {activeTab === 'friends' && activeFriendId ? (

            <button

              type="button"

              onClick={() => setActiveFriendId(null)}

              className="p-1 hover:bg-black/10 rounded-lg transition-colors cursor-pointer"

              title="Quay lại danh sách bạn bè"

            >

              <ChevronLeft className="w-5 h-5" />

            </button>

          ) : activeTab === 'groups' && activeGroupId ? (

            <button

              type="button"

              onClick={() => setActiveGroupId(null)}

              className="p-1 hover:bg-black/10 rounded-lg transition-colors cursor-pointer"

              title="Quay lại danh sách nhóm"

            >

              <ChevronLeft className="w-5 h-5" />

            </button>

          ) : (

            <div className="w-8 h-8 rounded-md bg-slate-900/10 flex items-center justify-center text-slate-900 shrink-0">

              {activeTab === 'groups' ? (

                <GraduationCap className="w-4 h-4 fill-slate-900/20 text-slate-900" />

              ) : (

                <MessageSquare className="w-4 h-4 fill-slate-900/20 text-slate-900" />

              )}

            </div>

          )}

          <div>

            <h3 className="text-sm font-bold leading-tight tracking-tight text-slate-900">

              {activeTab === 'community'

                ? 'Chat cộng đồng'

                : activeTab === 'groups'

                ? activeGroup

                  ? activeGroup.name

                  : 'Nhóm học tập TOEIC'

                : activeFriend

                ? activeFriend.full_name

                : 'Bạn bè & Tin nhắn'}

            </h3>

            {activeTab === 'groups' && activeGroup && (

              <p className="text-[10px] text-slate-800 font-medium">

                {activeGroup.members_count} thành viên

              </p>

            )}

          </div>

        </div>



        {/* Action icons on right */}

        <div className="flex items-center gap-0.5 text-slate-900">

          <button

            type="button"

            onClick={handleRefresh}

            className={`p-2 min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 flex items-center justify-center rounded-lg hover:bg-black/10 text-slate-900 transition-colors cursor-pointer ${

              isRefreshing ? 'animate-spin' : ''

            }`}

            title="Làm mới tin nhắn"

          >

            <RotateCw className="w-4 h-4" />

          </button>



          <button

            type="button"

            onClick={() => setIsMaximized((prev) => !prev)}

            className="p-2 min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 flex items-center justify-center rounded-lg hover:bg-black/10 text-slate-900 transition-colors cursor-pointer"

            title={isMaximized ? 'Thu nhỏ' : 'Phóng to'}

          >

            {isMaximized ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}

          </button>



          <button

            type="button"

            onClick={onClose}

            className="p-2 min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 flex items-center justify-center rounded-lg hover:bg-black/10 text-slate-900 transition-colors cursor-pointer"

            title="Đóng cửa sổ chat"

          >

            <X className="w-4.5 h-4.5" />

          </button>

        </div>

      </div>



      {/* Action Toast Alert Banner */}

      {actionNotice && (

        <div className="px-3 py-1.5 bg-slate-800 border-b border-slate-700 text-sky-300 text-[11px] flex items-center justify-between shrink-0">

          <span className="font-medium truncate">{actionNotice}</span>

          <button

            type="button"

            onClick={() => setActionNotice(null)}

            className="text-slate-400 hover:text-white ml-2 p-1 font-bold cursor-pointer"

            aria-label="Đóng thông báo"

          >

            <X className="w-3.5 h-3.5" />

          </button>

        </div>

      )}



      {/* 2. SUB-NAV TABS */}

      <div className={`${isDark ? 'bg-[#0f172a] border-slate-800' : 'bg-slate-100 border-slate-200'} px-2.5 py-2 border-b shrink-0`}>

        <div className="flex items-center gap-1.5 text-xs font-semibold">

          {/* TAB: Cộng đồng */}

          <button

            type="button"

            data-testid="chat-tab-community"

            onClick={() => {

              setActiveTab('community');

              setActiveFriendId(null);

              setActiveGroupId(null);

            }}

            className={`flex-1 py-1.5 px-2 rounded-lg text-center transition-all cursor-pointer flex items-center justify-center gap-1 ${

              activeTab === 'community'

                ? isDark

                  ? 'bg-[#1e293b] text-white font-bold border border-slate-700/80 shadow-xs'

                  : 'bg-white text-blue-600 font-bold border border-slate-200 shadow-xs'

                : isDark

                ? 'text-slate-400 hover:text-white hover:bg-slate-800/60'

                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'

            }`}

          >

            <MessageSquare className="w-3.5 h-3.5" />

            <span>Cộng đồng</span>

          </button>



          {/* TAB: Nhóm học tập */}

          <button

            type="button"

            data-testid="chat-tab-groups"

            onClick={() => {

              setActiveTab('groups');

              setActiveFriendId(null);

            }}

            className={`flex-1 py-1.5 px-2 rounded-lg text-center transition-all cursor-pointer flex items-center justify-center gap-1 ${

              activeTab === 'groups'

                ? isDark

                  ? 'bg-[#1e293b] text-white font-bold border border-slate-700/80 shadow-xs'

                  : 'bg-white text-blue-600 font-bold border border-slate-200 shadow-xs'

                : isDark

                ? 'text-slate-400 hover:text-white hover:bg-slate-800/60'

                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'

            }`}

          >

            <GraduationCap className="w-3.5 h-3.5" />

            <span>Nhóm học</span>

            {studyGroups.length > 0 && (

              <span className={`text-[10px] px-1.5 py-0.2 rounded-md font-bold ${

                activeTab === 'groups'

                  ? 'bg-blue-100 text-blue-700'

                  : 'bg-slate-200 text-slate-600'

              }`}>

                {studyGroups.length}

              </span>

            )}

          </button>



          {/* TAB: Bạn bè */}

          <button

            type="button"

            data-testid="chat-tab-friends"

            onClick={() => {

              setActiveTab('friends');

              setActiveGroupId(null);

            }}

            className={`flex-1 py-1.5 px-2 rounded-lg text-center transition-all cursor-pointer flex items-center justify-center gap-1 ${

              activeTab === 'friends'

                ? isDark

                  ? 'bg-[#1e293b] text-white font-bold border border-slate-700/80 shadow-xs'

                  : 'bg-white text-blue-600 font-bold border border-slate-200 shadow-xs'

                : isDark

                ? 'text-slate-400 hover:text-white hover:bg-slate-800/60'

                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'

            }`}

          >

            <Users className="w-3.5 h-3.5" />

            <span>Bạn bè</span>

            <span className="min-w-[18px] h-[18px] px-1.5 rounded-md bg-red-600 text-white text-[10px] flex items-center justify-center font-bold">

              {totalFriendsUnread > 0 ? totalFriendsUnread : (incomingRequests.length > 0 ? incomingRequests.length : 2)}

            </span>

          </button>

        </div>

      </div>



      {/* 3. MESSAGE BODY */}

      <div className={`flex-1 overflow-y-auto ${isDark ? 'bg-[#0b1120]' : 'bg-white'} flex flex-col justify-between`}>

        {/* TAB 1: CỘNG ĐỒNG FEED */}

        {activeTab === 'community' && (

          <div className={`p-4 space-y-4 flex-1 overflow-y-auto ${isDark ? 'bg-[#0b1120]' : 'bg-white'}`}>

            {communityMessages.length === 0 ? (

              <div className="py-12 text-center text-xs text-slate-400">

                Chưa có tin nhắn nào trong phòng chat cộng đồng. Hãy gửi tin nhắn đầu tiên!

              </div>

            ) : (

              communityMessages.map((msg) => {

                const initials = getInitials(msg.sender_name);

                const isMsgMine = msg.is_mine || (user && msg.sender_id === user.id);

                const isSwiping = swipingMessageId === msg.id;



                return (

                  <div

                    key={msg.id}

                    className="relative flex items-start gap-2.5 group select-text overflow-visible rounded-xl"

                    style={{

                      transform: isSwiping ? `translateX(${swipeOffsetX}px)` : 'none',

                      transition: isSwiping ? 'none' : 'transform 0.22s cubic-bezier(0.2, 0.8, 0.2, 1)',

                    }}

                    onTouchStart={(e) => handleTouchStart(msg.id, e)}

                    onTouchMove={(e) => handleTouchMove(msg.id, e)}

                    onTouchEnd={() => handleTouchEnd(msg.id, msg)}

                  >

                    {/* Visual swipe reply indicator on left or right */}

                    {isSwiping && (

                      <div

                        className={`absolute inset-y-0 flex items-center px-2 text-sky-500 font-bold transition-opacity ${

                          swipeOffsetX > 0 ? 'left-0' : 'right-0'

                        }`}

                      >

                        <CornerDownRight className="w-5 h-5 animate-bounce" />

                      </div>

                    )}



                    {/* Floating Reaction Picker */}

                    {activeReactionMessageId === msg.id && (

                      <div

                        ref={reactionPickerRef}

                        className={`absolute -top-12 left-0 sm:left-4 z-50 flex items-center gap-1.5 ${

                          isDark ? 'bg-[#1e293b]/98 border-slate-700' : 'bg-white/98 border-blue-200'

                        } backdrop-blur-md px-3 py-1.5 rounded-md border shadow-xl animate-in zoom-in-95 duration-150`}

                        role="toolbar"

                        aria-label="Chọn cảm xúc"

                      >

                        {REACTION_EMOJIS.map((emoji) => {

                          const isHovered = hoveredReactionEmoji === emoji;

                          const isMine = msg.reactions?.some((r) => r.emoji === emoji && r.mine);

                          return (

                            <button

                              key={emoji}

                              type="button"

                              data-reaction-emoji={emoji}

                              onClick={() => {

                                handleReaction(msg.id, emoji);

                                setActiveReactionMessageId(null);

                                setHoveredReactionEmoji(null);

                              }}

                              onMouseEnter={() => setHoveredReactionEmoji(emoji)}

                              onMouseLeave={() => setHoveredReactionEmoji(null)}

                              className={`w-9 h-9 flex items-center justify-center text-xl transition-all duration-150 rounded-lg select-none cursor-pointer ${

                                isHovered

                                  ? 'scale-140 -translate-y-2 bg-amber-100/90 shadow-md ring-1 ring-amber-300/80'

                                  : 'hover:scale-120 hover:-translate-y-1'

                              } ${isMine ? 'ring-2 ring-blue-500 bg-blue-50' : isHovered ? '' : 'hover:bg-slate-100/80'}`}

                              title={`Thả ${emoji}`}

                            >

                              {emoji}

                            </button>

                          );

                        })}

                      </div>

                    )}



                    <div

                      onClick={() => msg.sender_id && onViewProfile?.(msg.sender_id)}

                      className={`relative shrink-0 ${msg.sender_id ? 'cursor-pointer hover:opacity-85 transition-opacity' : ''}`}

                      title={msg.sender_id ? 'Xem hồ sơ học viên' : undefined}

                    >

                      {msg.sender_avatar ? (

                        <img

                          src={msg.sender_avatar}

                          alt={msg.sender_name}

                          className="w-9 h-9 rounded-md object-cover ring-1 ring-slate-400/30"

                        />

                      ) : (

                        <div className={`w-9 h-9 rounded-full ${isDark ? 'bg-[#13233c] text-sky-400 ring-sky-500/30' : 'bg-blue-100 text-blue-700 ring-blue-300'} font-bold text-xs flex items-center justify-center ring-1`}>

                          {initials}

                        </div>

                      )}

                    </div>



                    <div className="flex-1 min-w-0">

                      <div className="flex items-center gap-1.5 flex-wrap">

                        <button

                          type="button"

                          onClick={() => msg.sender_id && onViewProfile?.(msg.sender_id)}

                          className={`text-sm font-bold truncate text-left ${

                            msg.sender_id

                              ? isDark

                                ? 'text-white hover:text-sky-400 cursor-pointer'

                                : 'text-slate-900 hover:text-blue-600 cursor-pointer'

                              : isDark

                              ? 'text-white'

                              : 'text-slate-900'

                          }`}

                        >

                          {msg.sender_name}

                        </button>



                        {(msg.is_admin || msg.sender_role === 'admin') && (

                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[#1E3A8A] text-white text-[10px] font-semibold tracking-tight shadow-xs">

                            <CheckCircle2 className="w-2.5 h-2.5 text-white" />

                            Admin

                          </span>

                        )}



                        {isMsgMine && !msg.is_admin && (

                          <span className={`px-1.5 py-0.2 rounded-sm font-bold text-[10px] ${isDark ? 'bg-sky-950 text-sky-300 border border-sky-700/60' : 'bg-blue-50 text-blue-700 border border-blue-200'}`}>

                            Bạn

                          </span>

                        )}



                        <span className="text-[11px] text-slate-400 font-normal">

                          {formatDisplayTime(msg.created_at, msg.created_at_raw)}

                        </span>

                      </div>



                      {msg.reply_to && (

                        <div className={`mt-1.5 mb-1 p-2.5 ${isDark ? 'bg-[#151f32] border-sky-400 text-slate-300' : 'bg-blue-50/80 border-blue-500 text-slate-700'} border-l-2 rounded-r-xl text-xs space-y-0.5`}>

                          <span className="font-semibold text-sky-500 flex items-center gap-1 text-[11px]">

                            <CornerDownRight className="w-3 h-3 text-sky-500" />

                            {msg.reply_to.sender_name}

                          </span>

                          <p className={`line-clamp-3 ${isDark ? 'text-slate-300' : 'text-slate-600'} text-[11px] leading-relaxed`}>

                            {msg.reply_to.content}

                          </p>

                        </div>

                      )}



                      <div className={`text-[13px] ${isDark ? 'text-slate-100' : 'text-slate-800'} leading-relaxed break-words mt-1`}>

                        {msg.content}

                      </div>



                      {msg.reactions?.length ? (

                        <div className="mt-1.5 flex flex-wrap gap-1.5">

                          {msg.reactions.map((reaction) => (

                            <button

                              key={reaction.emoji}

                              type="button"

                              onClick={() => handleReaction(msg.id, reaction.emoji)}

                              className={`rounded-lg border px-2.5 py-0.5 text-xs flex items-center gap-1.5 transition-all cursor-pointer ${

                                reaction.mine

                                  ? isDark

                                    ? 'border-sky-500 bg-sky-950/80 text-sky-200 ring-1 ring-sky-500/40 font-bold shadow-2xs'

                                    : 'border-blue-400 bg-blue-50 text-blue-700 ring-1 ring-blue-300 font-bold shadow-2xs'

                                  : isDark

                                  ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700 font-medium'

                                  : 'border-amber-200/90 bg-amber-50/80 text-amber-900 hover:bg-amber-100/90 font-medium shadow-2xs'

                              }`}

                              title={`Cảm xúc ${reaction.emoji}`}

                            >

                              <span className="text-sm">{reaction.emoji}</span>

                              <span className="text-[11px] font-bold">{reaction.count}</span>

                            </button>

                          ))}

                        </div>

                      ) : null}



                      {/* Desktop Hover Action Toolbar */}

                      <div className="opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-2 mt-1.5">

                        <button

                          type="button"

                          onClick={() => setActiveReactionMessageId(activeReactionMessageId === msg.id ? null : msg.id)}

                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-lg border transition-all inline-flex items-center gap-1 cursor-pointer ${

                            isDark

                              ? 'border-amber-500/40 bg-amber-950/50 text-amber-300 hover:bg-amber-900/60'

                              : 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'

                          }`}

                          title="Thả cảm xúc"

                        >

                          <Smile className="w-3 h-3 text-amber-500" />

                          <span>Cảm xúc</span>

                        </button>



                        <button

                          type="button"

                          onClick={() =>

                            setReplyTarget({

                              sender_name: msg.sender_name,

                              content: msg.content,

                            })

                          }

                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-lg border transition-all inline-flex items-center gap-1 cursor-pointer ${

                            isDark

                              ? 'border-sky-500/40 bg-sky-950/50 text-sky-300 hover:bg-sky-900/60'

                              : 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100'

                          }`}

                        >

                          <CornerDownRight className="w-3 h-3 text-blue-500" />

                          <span>Trả lời</span>

                        </button>



                        {msg.sender_id && onViewProfile && (

                          <button

                            type="button"

                            onClick={() => onViewProfile(msg.sender_id)}

                            className={`text-[11px] font-medium px-2 py-0.5 rounded-lg border transition-colors inline-flex items-center gap-1 cursor-pointer ${

                              isDark

                                ? 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white'

                                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 hover:text-slate-900'

                            }`}

                          >

                            <UserIcon className="w-2.5 h-2.5 text-slate-500" />

                            <span>Hồ sơ</span>

                          </button>

                        )}



                        {msg.sender_id && user && msg.sender_id !== user.id && (

                          <button

                            type="button"

                            onClick={() => {

                              setActiveTab('friends');

                              setActiveFriendId(msg.sender_id);

                              loadFriendThread(msg.sender_id);

                            }}

                            className={`text-[11px] font-semibold px-2 py-0.5 rounded-lg border transition-colors inline-flex items-center gap-1 cursor-pointer ${

                              isDark

                                ? 'border-emerald-500/40 bg-emerald-950/50 text-emerald-300 hover:bg-emerald-900/60'

                                : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'

                            }`}

                          >

                            <MessageSquare className="w-2.5 h-2.5 text-emerald-500" />

                            <span>Nhắn tin</span>

                          </button>

                        )}

                      </div>

                    </div>

                  </div>

                );

              })

            )}

            <div ref={messagesEndRef} />

          </div>

        )}



        {/* TAB 2: NHÓM HỌC TẬP (STUDY GROUPS & GROUP CHAT) */}

        {activeTab === 'groups' && (

          <div className={`flex-1 flex flex-col overflow-hidden ${isDark ? 'bg-[#0b1120]' : 'bg-white'}`}>

            {activeGroupId === null ? (

              /* VIEW 2A: DANH SÁCH NHÓM HỌC */

              <div className="flex-1 flex flex-col overflow-hidden">

                {/* Search & Filter Header */}

                <div className={`p-3 border-b space-y-2 shrink-0 ${

                  isDark ? 'bg-[#0f172a] border-slate-800' : 'bg-slate-50 border-slate-200'

                }`}>

                  <div className="relative">

                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />

                    <input

                      type="text"

                      data-testid="group-search-input"

                      placeholder="Tìm kiếm nhóm học theo tên, mục tiêu..."

                      value={groupSearch}

                      onChange={(e) => setGroupSearch(e.target.value)}

                      className={`w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border focus:outline-none focus:ring-1 focus:ring-blue-500 ${

                        isDark

                          ? 'bg-[#131d2e] border-slate-700 text-white placeholder:text-slate-500'

                          : 'bg-white border-slate-200 text-slate-800 placeholder:text-slate-400'

                      }`}

                    />

                  </div>



                  {/* Filter Pills */}

                  <div className="flex items-center gap-1 text-[11px] font-bold overflow-x-auto pb-0.5 no-scrollbar">

                    {[

                      { key: 'all', label: 'Tất cả' },

                      { key: 'joined', label: `Đã tham gia (${studyGroups.filter(g => g.is_joined).length})` },

                      { key: '500', label: '500-650+' },

                      { key: '700', label: '700-850+' },

                      { key: '900', label: '900+' },

                    ].map((tab) => (

                      <button

                        key={tab.key}

                        type="button"

                        onClick={() => setGroupFilter(tab.key as any)}

                        className={`px-2.5 py-1 rounded-lg transition-all shrink-0 cursor-pointer ${

                          groupFilter === tab.key

                            ? 'bg-[#1E3A8A] text-white shadow-2xs'

                            : isDark

                            ? 'bg-slate-800 text-slate-400 hover:text-white'

                            : 'bg-white text-slate-600 hover:text-slate-900 border border-slate-200/80'

                        }`}

                      >

                        {tab.label}

                      </button>

                    ))}

                  </div>

                </div>



                {/* Groups List Body */}

                <div className="flex-1 overflow-y-auto p-3 space-y-2.5">

                  {isLoadingGroups ? (

                    <div className="py-12 text-center text-xs text-slate-400">

                      Đang tải danh sách nhóm học...

                    </div>

                  ) : filteredGroups.length === 0 ? (

                    <div className="py-12 text-center text-xs text-slate-400 space-y-1">

                      <GraduationCap className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600 mb-2" />

                      <p className="font-semibold">Không tìm thấy nhóm học phù hợp</p>

                      <p className="text-[11px]">Hãy thử tìm kiếm với từ khóa khác hoặc chọn bộ lọc "Tất cả".</p>

                    </div>

                  ) : (

                    filteredGroups.map((g) => {

                      const isJoined = Boolean(g.is_joined);

                      const isActionLoading = Boolean(groupActionLoading[g.id]);

                      return (

                        <div

                          key={g.id}

                          data-testid={`study-group-card-${g.id}`}

                          className={`p-3.5 rounded-lg border transition-all ${

                            isDark

                              ? 'bg-[#0f172a] hover:bg-[#152238] border-slate-800 hover:border-slate-700'

                              : 'bg-white hover:bg-slate-50/80 border-slate-200/90 shadow-2xs hover:shadow-xs'

                          }`}

                        >

                          {/* Card Header: Target Badge & Joined Status */}

                          <div className="flex items-center gap-1.5 flex-wrap mb-1.5">

                            <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-md border ${

                              g.target_score?.includes('900')

                                ? 'bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800'

                                : g.target_score?.includes('700') || g.target_score?.includes('850')

                                ? 'bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800'

                                : g.target_score?.includes('500') || g.target_score?.includes('650')

                                ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'

                                : 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'

                            }`}>

                              {g.target_score || 'TOEIC'}

                            </span>

                            {isJoined && (

                              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-800/80">

                                <Check className="w-2.5 h-2.5" /> Đã tham gia

                              </span>

                            )}

                          </div>



                          {/* Group Name & Description */}

                          <h4

                            onClick={() => {

                              setActiveGroupId(g.id);

                              setActiveGroup(g);

                            }}

                            className={`text-xs sm:text-sm font-bold cursor-pointer hover:text-blue-600 transition-colors line-clamp-1 ${

                              isDark ? 'text-white' : 'text-slate-900'

                            }`}

                          >

                            {g.name}

                          </h4>

                          {g.description && (

                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 line-clamp-2 leading-relaxed">

                              {g.description}

                            </p>

                          )}



                          {/* Info row: Schedule & Members */}

                          <div className="flex items-center justify-between gap-2 mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">

                            <span className="flex items-center gap-1 truncate" title={g.schedule_info}>

                              <Clock className="w-3 h-3 text-slate-400 shrink-0" />

                              <span className="truncate">{g.schedule_info || 'Hàng ngày'}</span>

                            </span>

                            <span className="flex items-center gap-1 shrink-0 font-medium">

                              <Users className="w-3 h-3 text-slate-400" />

                              {g.members_count} thành viên

                            </span>

                          </div>



                          {/* Action Buttons */}

                          <div className="flex items-center justify-end gap-2 mt-3 pt-2">

                            {isJoined ? (

                              <>

                                <button

                                  type="button"

                                  onClick={() => handleLeaveGroup(g.id, g.name)}

                                  disabled={isActionLoading}

                                  className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 rounded-lg transition-colors cursor-pointer"

                                >

                                  Rời nhóm

                                </button>

                                <button

                                  type="button"

                                  data-testid={`enter-group-chat-${g.id}`}

                                  onClick={() => {

                                    setActiveGroupId(g.id);

                                    setActiveGroup(g);

                                  }}

                                  className="px-3.5 py-1.5 text-xs font-bold rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white shadow-2xs transition-all flex items-center gap-1.5 cursor-pointer"

                                >

                                  <MessageSquare className="w-3.5 h-3.5" />

                                  <span>Vào chat nhóm</span>

                                </button>

                              </>

                            ) : (

                              <>

                                <button

                                  type="button"

                                  onClick={() => {

                                    setActiveGroupId(g.id);

                                    setActiveGroup(g);

                                  }}

                                  className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white rounded-lg border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"

                                >

                                  Xem trước

                                </button>

                                <button

                                  type="button"

                                  data-testid={`join-group-btn-${g.id}`}

                                  onClick={() => handleJoinGroup(g.id, g.name)}

                                  disabled={isActionLoading}

                                  className="px-3.5 py-1.5 text-xs font-bold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"

                                >

                                  <UserPlus className="w-3.5 h-3.5" />

                                  <span>{isActionLoading ? 'Đang xử lý...' : 'Tham gia nhóm'}</span>

                                </button>

                              </>

                            )}

                          </div>

                        </div>

                      );

                    })

                  )}

                </div>

              </div>

            ) : (

              /* VIEW 2B: PHÒNG CHAT NHÓM (GROUP CHAT ROOM) */

              <div className="flex-1 flex flex-col overflow-hidden">

                {/* Group Details Ribbon */}

                <div className={`px-3 py-2 border-b shrink-0 flex items-center justify-between gap-2 text-xs ${

                  isDark ? 'bg-[#0f172a] border-slate-800' : 'bg-slate-50 border-slate-200'

                }`}>

                  <div className="flex items-center gap-1.5 min-w-0">

                    <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 shrink-0">

                      {activeGroup?.target_score || 'TOEIC'}

                    </span>

                    <span className="text-slate-600 dark:text-slate-300 truncate font-medium text-[11px]">

                      {activeGroup?.schedule_info || 'Lịch sinh hoạt hàng ngày'}

                    </span>

                  </div>



                  {/* Join / Leave toggle button in room header */}

                  {activeGroup?.is_joined ? (

                    <button

                      type="button"

                      onClick={() => handleLeaveGroup(activeGroup.id, activeGroup.name)}

                      className="text-[11px] text-slate-400 hover:text-rose-500 font-medium shrink-0 cursor-pointer"

                    >

                      Rời nhóm

                    </button>

                  ) : (

                    <button

                      type="button"

                      onClick={() => handleJoinGroup(activeGroup!.id, activeGroup!.name)}

                      className="px-2 py-0.5 text-[11px] font-bold rounded-lg bg-emerald-600 text-white shrink-0 cursor-pointer hover:bg-emerald-700"

                    >

                      + Tham gia

                    </button>

                  )}

                </div>



                {/* Group Chat Messages List */}

                <div data-testid="group-chat-messages" className={`p-4 space-y-3.5 flex-1 overflow-y-auto ${isDark ? 'bg-[#0b1120]' : 'bg-white'}`}>

                  {isLoadingGroupMessages ? (

                    <div className="py-12 text-center text-xs text-slate-400">

                      Đang tải tin nhắn nhóm...

                    </div>

                  ) : groupMessages.length === 0 ? (

                    <div className="py-12 text-center text-xs text-slate-400 space-y-1">

                      <MessageSquare className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600 mb-2" />

                      <p className="font-semibold">Chưa có tin nhắn trong nhóm này</p>

                      <p className="text-[11px]">Hãy là người đầu tiên đặt câu hỏi hoặc gửi lời chào các bạn cùng học!</p>

                    </div>

                  ) : (

                    groupMessages.map((msg) => {

                      const isMsgMine = Boolean(msg.is_mine || (user && msg.sender_id === user.id));

                      return (

                        <div

                          key={msg.id}

                          className={`flex items-start gap-2.5 ${isMsgMine ? 'flex-row-reverse' : 'flex-row'}`}

                        >

                          {/* Avatar */}

                          <div className="w-8 h-8 rounded-full bg-slate-200 dark:bg-slate-700 flex items-center justify-center font-bold text-[11px] text-slate-700 dark:text-slate-200 overflow-hidden shrink-0 mt-0.5">

                            {msg.sender_avatar ? (

                              <img src={msg.sender_avatar} alt={msg.sender_name} className="w-full h-full object-cover" />

                            ) : (

                              getInitials(msg.sender_name)

                            )}

                          </div>



                          {/* Message Body */}

                          <div className={`max-w-[80%] flex flex-col ${isMsgMine ? 'items-end' : 'items-start'}`}>

                            <div className="flex items-center gap-1.5 mb-1 text-[11px]">

                              <span className={`font-bold ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>

                                {isMsgMine ? 'Bạn' : msg.sender_name}

                              </span>

                              {msg.is_admin && (

                                <span className="px-1.5 py-0.2 rounded text-[9px] font-black bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300">

                                  Admin

                                </span>

                              )}

                              <span className="text-[10px] text-slate-400">

                                {formatDisplayTime(msg.created_at, msg.created_at_raw)}

                              </span>

                            </div>



                            {/* Reply Quote Bubble */}

                            {msg.reply_to && (

                              <div className={`mb-1 p-2 rounded-xl text-[11px] border-l-2 max-w-full ${

                                isDark

                                  ? 'bg-[#182338] border-blue-500 text-slate-300'

                                  : 'bg-blue-50/70 border-blue-600 text-slate-700'

                              }`}>

                                <div className="font-bold text-[10px] text-blue-600 dark:text-blue-400">

                                  @{msg.reply_to.sender_name}

                                </div>

                                <div className="truncate text-[10px]">{msg.reply_to.content}</div>

                              </div>

                            )}



                            {/* Message Bubble */}

                            <div className={`px-3.5 py-2 rounded-lg text-xs leading-relaxed break-words shadow-2xs ${

                              isMsgMine

                                ? 'bg-[#1E3A8A] text-white rounded-tr-xs'

                                : isDark

                                ? 'bg-[#1e293b] text-slate-100 border border-slate-700/80 rounded-tl-xs'

                                : 'bg-slate-100 text-slate-800 rounded-tl-xs'

                            }`}>

                              {msg.content}

                            </div>



                            {/* Reply button */}

                            {!isMsgMine && (

                              <button

                                type="button"

                                onClick={() => {

                                  setReplyTarget({ sender_name: msg.sender_name, content: msg.content });

                                  inputRef.current?.focus();

                                }}

                                className="text-[10px] text-slate-400 hover:text-blue-600 mt-1 cursor-pointer inline-flex items-center gap-0.5"

                              >

                                <CornerDownRight className="w-2.5 h-2.5" />

                                <span>Trả lời</span>

                              </button>

                            )}

                          </div>

                        </div>

                      );

                    })

                  )}

                  <div ref={messagesEndRef} />

                </div>

              </div>

            )}

          </div>

        )}



        {/* TAB 3: BẠN BÈ & TIN NHẮN RIÊNG */}

        {activeTab === 'friends' && (

          <div className={`flex-1 flex flex-col overflow-hidden ${isDark ? 'bg-[#0b1120]' : 'bg-white'}`}>

            {activeFriendId === null ? (

              <div className="flex-1 flex flex-col overflow-hidden">

                <div className={`p-3 border-b space-y-2 shrink-0 ${

                  isDark ? 'bg-[#0f172a] border-slate-800' : 'bg-slate-50 border-slate-200'

                }`}>

                  <div className="relative">

                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />

                    <input

                      type="text"

                      placeholder="Tìm bạn học, người online..."

                      value={friendSearch}

                      onChange={(e) => setFriendSearch(e.target.value)}

                      className={`w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border focus:outline-none focus:ring-1 focus:ring-blue-500 ${

                        isDark

                          ? 'bg-[#131d2e] border-slate-700 text-white placeholder:text-slate-500'

                          : 'bg-white border-slate-200 text-slate-800 placeholder:text-slate-400'

                      }`}

                    />

                  </div>



                  <div className="flex items-center gap-1 text-[11px] font-bold">

                    <button

                      type="button"

                      onClick={() => setFriendsSubTab('friends')}

                      className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer flex items-center gap-1 ${

                        friendsSubTab === 'friends'

                          ? 'bg-[#1E3A8A] text-white shadow-2xs'

                          : isDark

                          ? 'bg-[#1e293b] text-slate-300 hover:bg-slate-700 border border-slate-700'

                          : 'bg-white text-slate-600 hover:bg-slate-200/70 border border-slate-200'

                      }`}

                    >

                      <span>Bạn bè</span>

                      <span className="text-[10px] opacity-80">({friends.length})</span>

                    </button>



                    <button

                      type="button"

                      onClick={() => setFriendsSubTab('requests')}

                      className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer flex items-center gap-1 ${

                        friendsSubTab === 'requests'

                          ? 'bg-[#1E3A8A] text-white shadow-2xs'

                          : incomingRequests.length > 0

                          ? isDark

                            ? 'bg-amber-950/80 text-amber-300 border border-amber-700 font-bold'

                            : 'bg-amber-100 text-amber-900 border border-amber-300 font-bold'

                          : isDark

                          ? 'bg-[#1e293b] text-slate-300 hover:bg-slate-700 border border-slate-700'

                          : 'bg-white text-slate-600 hover:bg-slate-200/70 border border-slate-200'

                      }`}

                    >

                      <span>Lời mời</span>

                      <span className="text-[10px] opacity-80">({incomingRequests.length})</span>

                    </button>



                    <button

                      type="button"

                      onClick={() => setFriendsSubTab('suggestions')}

                      className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer flex items-center gap-1 ${

                        friendsSubTab === 'suggestions'

                          ? 'bg-[#1E3A8A] text-white shadow-2xs'

                          : isDark

                          ? 'bg-[#1e293b] text-slate-300 hover:bg-slate-700 border border-slate-700'

                          : 'bg-white text-slate-600 hover:bg-slate-200/70 border border-slate-200'

                      }`}

                    >

                      <Sparkles className="w-3 h-3 text-amber-500" />

                      <span>Gợi ý kết bạn</span>

                      <span className="text-[10px] opacity-80">({suggestions.length})</span>

                    </button>

                  </div>

                </div>



                <div className={`flex-1 overflow-y-auto divide-y ${isDark ? 'divide-slate-800' : 'divide-slate-100'}`}>

                  {friendsSubTab === 'requests' && (

                    <div className="p-3 space-y-2.5">

                      <div className={`text-[11px] font-bold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>

                        Lời mời kết bạn đang chờ ({incomingRequests.length})

                      </div>



                      {incomingRequests.length === 0 ? (

                        <div className="py-8 text-center text-xs text-slate-400">

                          Không có lời mời kết bạn nào đang chờ.

                        </div>

                      ) : (

                        incomingRequests.map((req) => (

                          <div

                            key={req.request_id}

                            className={`p-3 rounded-lg flex items-center justify-between gap-2 shadow-2xs border ${

                              isDark

                                ? 'bg-[#142033] border-slate-700'

                                : 'bg-amber-50/50 border-amber-200/70'

                            }`}

                          >

                            <div

                              onClick={() => onViewProfile?.(req.user_id)}

                              className="flex items-center gap-2.5 min-w-0 cursor-pointer hover:opacity-85 transition-opacity"

                            >

                              {req.avatar_url ? (

                                <img

                                  src={req.avatar_url}

                                  alt={req.full_name}

                                  className="w-9 h-9 rounded-md object-cover ring-2 ring-amber-300 shrink-0"

                                />

                              ) : (

                                <div className="w-9 h-9 rounded-full bg-amber-500 text-white font-bold text-xs flex items-center justify-center ring-2 ring-amber-300 shrink-0">

                                  {(req.full_name || 'U').charAt(0).toUpperCase()}

                                </div>

                              )}

                              <div className="min-w-0">

                                <div className={`text-xs font-bold truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>

                                  {req.full_name}

                                </div>

                                <div className={`text-[10px] font-medium ${isDark ? 'text-amber-400' : 'text-amber-700'}`}>

                                  Mục tiêu {req.target_score}+ • {req.created_at}

                                </div>

                              </div>

                            </div>



                            <div className="flex items-center gap-1.5 shrink-0">

                              <button

                                type="button"

                                onClick={() => handleRespondFriendRequest(req.request_id, 'accept')}

                                disabled={friendActionLoading[req.request_id]}

                                className="px-2.5 py-1 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white text-xs font-bold transition-colors cursor-pointer shadow-2xs"

                              >

                                Đồng ý

                              </button>

                              <button

                                type="button"

                                onClick={() => handleRespondFriendRequest(req.request_id, 'reject')}

                                disabled={friendActionLoading[req.request_id]}

                                className={`px-2 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${

                                  isDark ? 'bg-slate-800 hover:bg-slate-700 text-slate-300' : 'bg-slate-100 hover:bg-slate-200 text-slate-600'

                                }`}

                              >

                                Từ chối

                              </button>

                            </div>

                          </div>

                        ))

                      )}

                    </div>

                  )}



                  {friendsSubTab === 'friends' && (

                    <div className="p-3 space-y-2">

                      {incomingRequests.length > 0 && (

                        <div

                          onClick={() => setFriendsSubTab('requests')}

                          className={`p-2.5 rounded-xl flex items-center justify-between text-xs cursor-pointer transition-colors ${

                            isDark

                              ? 'bg-amber-950/60 border border-amber-800 text-amber-200 hover:bg-amber-950'

                              : 'bg-amber-50 border border-amber-200 text-amber-900 hover:bg-amber-100'

                          }`}

                        >

                          <div className="flex items-center gap-1.5 font-bold">

                            <Clock className="w-3.5 h-3.5 text-amber-500" />

                            <span>Bạn có {incomingRequests.length} lời mời kết bạn mới!</span>

                          </div>

                          <span className="text-[11px] text-blue-500 font-bold underline">Xem ngay</span>

                        </div>

                      )}



                      <div className="text-[11px] font-bold text-slate-400 px-1 uppercase tracking-wider">

                        Danh sách bạn bè ({friends.length})

                      </div>



                      {friends.length === 0 ? (

                        <div className="py-8 text-center text-xs text-slate-400 space-y-2">

                          <p>Bạn chưa có bạn bè nào.</p>

                          <button

                            type="button"

                            onClick={() => setFriendsSubTab('suggestions')}

                            className="text-blue-500 font-bold hover:underline cursor-pointer"

                          >

                            Khám phá danh sách bạn học để kết bạn →

                          </button>

                        </div>

                      ) : (

                        friends

                          .filter((f) => f.full_name.toLowerCase().includes(friendSearch.toLowerCase()))

                          .map((f) => {

                            const conv = conversations.find((c) => c.user_id === f.id);

                            return (

                              <div

                                key={f.id}

                                className={`p-2.5 rounded-lg flex items-center justify-between gap-2 transition-all group border ${

                                  isDark

                                    ? 'bg-[#0f172a] hover:bg-[#16233b] border-slate-800'

                                    : 'bg-white hover:bg-slate-50 border-slate-100'

                                }`}

                              >

                                <div

                                  onClick={() => onViewProfile?.(f.id)}

                                  className="flex items-center gap-2.5 min-w-0 cursor-pointer"

                                  title="Xem hồ sơ học viên"

                                >

                                  <div className="relative shrink-0">

                                    {f.avatar_url ? (

                                      <img

                                        src={f.avatar_url}

                                        alt={f.full_name}

                                        className="w-9 h-9 rounded-md object-cover ring-1 ring-slate-400/30"

                                      />

                                    ) : (

                                      <div className="w-9 h-9 rounded-full bg-[#1E3A8A] text-white font-bold text-xs flex items-center justify-center ring-1 ring-slate-400/30">

                                        {(f.full_name || 'U').charAt(0).toUpperCase()}

                                      </div>

                                    )}

                                    <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white" />

                                  </div>

                                  <div className="min-w-0">

                                    <div className={`text-xs font-bold truncate ${

                                      isDark ? 'text-white group-hover:text-sky-400' : 'text-slate-900 group-hover:text-blue-600'

                                    }`}>

                                      {f.full_name}

                                    </div>

                                    <div className="text-[10px] text-slate-400 truncate">

                                      {conv ? `${conv.last_message} • ${formatDisplayTime(conv.last_message_at, conv.last_message_raw)}` : `Mục tiêu ${f.target_score}+`}

                                    </div>

                                  </div>

                                </div>



                                <div className="flex items-center gap-1.5 shrink-0">

                                  {conv && conv.unread_count > 0 && (

                                    <span className="w-4 h-4 rounded-md bg-rose-500 text-white text-[10px] flex items-center justify-center font-bold">

                                      {conv.unread_count}

                                    </span>

                                  )}



                                  <button

                                    type="button"

                                    onClick={() => {

                                      setActiveFriendId(f.id);

                                      loadFriendThread(f.id);

                                    }}

                                    className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1 shadow-2xs ${

                                      isDark

                                        ? 'bg-sky-950/80 hover:bg-sky-600 text-sky-300 hover:text-white border border-sky-800'

                                        : 'bg-blue-50 hover:bg-[#1E3A8A] text-blue-700 hover:text-white'

                                    }`}

                                    title="Nhắn tin 1-kèm-1"

                                  >

                                    <MessageSquare className="w-3 h-3" />

                                    <span>Nhắn tin</span>

                                  </button>



                                  {onViewProfile && (

                                    <button

                                      type="button"

                                      onClick={() => onViewProfile(f.id)}

                                      className={`p-1 rounded-lg transition-colors cursor-pointer ${

                                        isDark ? 'text-slate-400 hover:text-white hover:bg-slate-800' : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'

                                      }`}

                                      title="Xem hồ sơ"

                                    >

                                      <UserIcon className="w-3.5 h-3.5" />

                                    </button>

                                  )}



                                  <button

                                    type="button"

                                    onClick={() => handleRemoveFriend(f.id)}

                                    className={`p-1 rounded-lg transition-colors cursor-pointer ${

                                      isDark ? 'text-slate-400 hover:text-rose-400 hover:bg-rose-950/50' : 'text-slate-300 hover:text-rose-600 hover:bg-rose-50'

                                    }`}

                                    title="Hủy kết bạn"

                                  >

                                    <UserMinus className="w-3.5 h-3.5" />

                                  </button>

                                </div>

                              </div>

                            );

                          })

                      )}

                    </div>

                  )}



                  {friendsSubTab === 'suggestions' && (

                    <div className="p-3 space-y-2">

                      <div className="text-[11px] font-bold text-slate-400 px-1 uppercase tracking-wider flex items-center justify-between">

                        <span>Học viên đang online ({suggestions.length})</span>

                        <span className="text-[10px] text-emerald-500 font-medium">Sẵn sàng kết nối</span>

                      </div>



                      {suggestions.length === 0 ? (

                        <div className="py-8 text-center text-xs text-slate-400">

                          Hiện tại bạn đã kết bạn với tất cả học viên online!

                        </div>

                      ) : (

                        suggestions

                          .filter((u) => u.full_name.toLowerCase().includes(friendSearch.toLowerCase()))

                          .map((u) => {

                            const isPending = outgoingRequests.some((r) => r.user_id === u.id);

                            return (

                              <div

                                key={u.id}

                                className={`p-2.5 rounded-lg flex items-center justify-between gap-2 transition-all border ${

                                  isDark

                                    ? 'bg-[#0f172a] hover:bg-[#16233b] border-slate-800'

                                    : 'bg-white hover:bg-slate-50 border-slate-100'

                                }`}

                              >

                                <div

                                  onClick={() => onViewProfile?.(u.id)}

                                  className="flex items-center gap-2.5 min-w-0 cursor-pointer hover:opacity-85"

                                  title="Xem hồ sơ học viên"

                                >

                                  <div className="relative shrink-0">

                                    {u.avatar_url ? (

                                      <img

                                        src={u.avatar_url}

                                        alt={u.full_name}

                                        className="w-9 h-9 rounded-md object-cover ring-1 ring-slate-400/30"

                                      />

                                    ) : (

                                      <div className="w-9 h-9 rounded-full bg-indigo-600 text-white font-bold text-xs flex items-center justify-center ring-1 ring-slate-400/30">

                                        {(u.full_name || 'U').charAt(0).toUpperCase()}

                                      </div>

                                    )}

                                    <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white" />

                                  </div>

                                  <div className="min-w-0">

                                    <div className={`text-xs font-bold truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>

                                      {u.full_name}

                                    </div>

                                    <div className="text-[10px] text-slate-400 truncate">

                                      {u.last_active || 'Đang hoạt động'}

                                    </div>

                                  </div>

                                </div>



                                <div className="flex items-center gap-1.5 shrink-0">

                                  {isPending ? (

                                    <span className={`px-2.5 py-1 rounded-xl text-xs font-semibold select-none flex items-center gap-1 ${

                                      isDark ? 'bg-slate-800 text-slate-400' : 'bg-slate-100 text-slate-500'

                                    }`}>

                                      <Clock className="w-3 h-3 text-amber-500" />

                                      <span>Đã gửi</span>

                                    </span>

                                  ) : (

                                    <button

                                      type="button"

                                      onClick={() => handleSendFriendRequest(u.id)}

                                      disabled={friendActionLoading[u.id]}

                                      className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1 border shadow-2xs ${

                                        isDark

                                          ? 'bg-emerald-950/80 hover:bg-emerald-600 text-emerald-300 hover:text-white border-emerald-800'

                                          : 'bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white border-emerald-200/80'

                                      }`}

                                    >

                                      <UserPlus className="w-3 h-3" />

                                      <span>Kết bạn</span>

                                    </button>

                                  )}



                                  <button

                                    type="button"

                                    onClick={() => {

                                      setActiveFriendId(u.id);

                                      loadFriendThread(u.id);

                                    }}

                                    className={`p-1 rounded-lg transition-colors cursor-pointer ${

                                      isDark ? 'text-slate-400 hover:text-sky-400 hover:bg-slate-800' : 'text-slate-400 hover:text-blue-600 hover:bg-blue-50'

                                    }`}

                                    title="Nhắn tin"

                                  >

                                    <MessageSquare className="w-3.5 h-3.5" />

                                  </button>

                                </div>

                              </div>

                            );

                          })

                      )}

                    </div>

                  )}

                </div>

              </div>

            ) : (

              <div className="flex-1 flex flex-col overflow-hidden">

                {/* Friend Active Conversation Header */}

                <div className={`p-2.5 border-b flex items-center justify-between shrink-0 ${

                  isDark ? 'bg-[#0f172a] border-slate-800 text-white' : 'bg-slate-50 border-slate-200 text-slate-800'

                }`}>

                  <button

                    type="button"

                    onClick={() => setActiveFriendId(null)}

                    className="inline-flex items-center gap-1 text-xs font-bold text-blue-500 hover:text-blue-400 cursor-pointer"

                  >

                    <ChevronLeft className="w-4 h-4" />

                    <span>Danh sách bạn bè</span>

                  </button>



                  <div

                    onClick={() => activeFriendId && onViewProfile?.(activeFriendId)}

                    className="flex items-center gap-2 cursor-pointer hover:opacity-85 transition-opacity"

                    title="Xem hồ sơ học viên"

                  >

                    <span className={`text-xs font-bold ${isDark ? 'text-white' : 'text-slate-800'}`}>

                      {activeFriend?.full_name || `Người dùng #${activeFriendId}`}

                    </span>

                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />

                    {onViewProfile && (

                      <span className="text-[10px] text-blue-500 underline font-semibold">Hồ sơ</span>

                    )}

                  </div>

                </div>



                {/* Friend Messages Thread */}

                <div className={`flex-1 p-3 overflow-y-auto space-y-2.5 ${isDark ? 'bg-[#0b1120]' : 'bg-white'}`}>

                  {friendMessages.length === 0 ? (

                    <div className="py-12 text-center text-xs text-slate-400">

                      Bắt đầu cuộc trò chuyện riêng với bạn học này!

                    </div>

                  ) : (

                    friendMessages.map((m) => {

                      const isMsgMine = m.is_mine || (user && m.sender_id === user.id);



                      return (

                        <div

                          key={m.id}

                          className={`flex flex-col ${isMsgMine ? 'items-end' : 'items-start'}`}

                        >

                          <div

                            className={`max-w-[82%] px-3.5 py-2 rounded-xl text-xs leading-relaxed ${

                              isMsgMine

                                ? 'bg-[#1E3A8A] text-white rounded-br-xs'

                                : isDark

                                ? 'bg-[#1e293b] text-slate-100 border border-slate-700/80 rounded-bl-xs'

                                : 'bg-slate-100 text-slate-800 rounded-bl-xs'

                            }`}

                          >

                            {m.content}

                          </div>

                          <span className="text-[10px] text-slate-400 mt-0.5 px-1">

                            {formatDisplayTime(m.created_at, m.created_at_raw)}

                          </span>

                        </div>

                      );

                    })

                  )}

                  {activeFriendId && typingUsers[activeFriendId] && (

                    <div className="text-[11px] text-slate-400 italic">

                      Đối phương đang soạn tin nhắn...

                    </div>

                  )}

                  <div ref={messagesEndRef} />

                </div>

              </div>

            )}

          </div>

        )}

      </div>



      {/* 4. BOTTOM INPUT BAR */}

      <div className={`relative border-t shrink-0 pb-[calc(10px+env(safe-area-inset-bottom,0px))] ${

        isDark ? 'border-slate-800 bg-[#0f172a]' : 'border-slate-200 bg-white'

      }`}>

        {/* Mention Autocomplete Dropdown Popup */}

        {mentionQuery !== null && filteredMentions.length > 0 && (

          <div

            className={`absolute bottom-full left-2 right-2 mb-2 max-h-56 overflow-y-auto rounded-xl border shadow-xl z-50 ${

              isDark ? 'bg-[#101828] border-slate-700 text-slate-200' : 'bg-white border-slate-200 text-slate-800'

            }`}

          >

            <div className={`p-2 text-[10px] font-bold uppercase tracking-wider border-b ${

              isDark ? 'border-slate-800 text-slate-400 bg-slate-900/60' : 'border-slate-100 text-slate-500 bg-slate-50'

            }`}>

              Nhắc tới người dùng hoặc bài học ({filteredMentions.length})

            </div>

            {filteredMentions.map((item) => (

              <button

                key={item.id}

                type="button"

                onClick={() => handleSelectMention(item.name)}

                className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between transition-colors cursor-pointer ${

                  isDark ? 'hover:bg-slate-800' : 'hover:bg-blue-50/70'

                }`}

              >

                <div className="flex items-center gap-2 truncate">

                  <span className={`w-5 h-5 rounded-md flex items-center justify-center text-[10px] font-bold ${

                    item.type === 'lesson'

                      ? 'bg-amber-500/20 text-amber-500'

                      : 'bg-blue-500/20 text-blue-500'

                  }`}>

                    {item.type === 'lesson' ? '📚' : '@'}

                  </span>

                  <span className="font-semibold truncate">{item.name}</span>

                </div>

                <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium shrink-0 ml-2 ${

                  isDark ? 'bg-slate-800 text-slate-400' : 'bg-slate-100 text-slate-600'

                }`}>

                  {item.category}

                </span>

              </button>

            ))}

          </div>

        )}



        {replyTarget && (activeTab === 'community' || activeTab === 'groups') && (

          <div className={`px-3 py-1.5 border-b flex items-center justify-between text-[11px] ${

            isDark ? 'bg-[#142033] border-slate-800 text-slate-300' : 'bg-slate-50 border-slate-200 text-slate-600'

          }`}>

            <span className="truncate">

              Đang trả lời <strong className={isDark ? 'text-sky-400' : 'text-blue-600'}>@{replyTarget.sender_name}</strong>: "{replyTarget.content.slice(0, 28)}..."

            </span>

            <button

              type="button"

              onClick={() => setReplyTarget(null)}

              className="text-slate-400 hover:text-slate-200 ml-2 cursor-pointer"

            >

              <X className="w-3.5 h-3.5" />

            </button>

          </div>

        )}



        {activeTab === 'groups' && activeGroupId === null ? (

          <div className={`p-3 border-t flex items-center justify-between gap-2 text-xs font-medium ${

            isDark ? 'bg-[#0f172a] border-slate-800 text-slate-400' : 'bg-slate-50 border-slate-200 text-slate-600'

          }`}>

            <span>💡 Bấm <strong>"Vào chat nhóm"</strong> hoặc <strong>"Tham gia nhóm"</strong> để bắt đầu trao đổi cùng các học viên khác.</span>

          </div>

        ) : !user ? (

          <div className={`p-3 border-t flex items-center justify-between gap-3 ${

            isDark ? 'bg-[#0f172a] border-slate-800 text-slate-300' : 'bg-slate-50 border-slate-200/80 text-slate-600'

          }`}>

            <span className="text-xs font-medium">

              Vui lòng đăng nhập để gửi tin nhắn và tham gia nhóm học

            </span>

            <button

              type="button"

              onClick={() => onOpenAuth?.('login')}

              className="px-3.5 py-1.5 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white text-xs font-bold transition-all shadow-xs cursor-pointer shrink-0"

            >

              Đăng nhập ngay

            </button>

          </div>

        ) : (

          <form onSubmit={handleSendMessage} className="p-2.5 flex items-center gap-2">

            <input

              ref={inputRef}

              type="text"

              placeholder={

                activeTab === 'community'

                  ? 'Nhập tin nhắn, gõ @ để nhắc bạn hoặc bài học...'

                  : activeTab === 'groups' && activeGroup

                  ? `Nhắn tin trong nhóm ${activeGroup.name}...`

                  : activeFriend

                  ? `Nhắn tin cho ${activeFriend.full_name}...`

                  : 'Nhập tin nhắn... (Enter để gửi)'

              }

              value={inputText}

              onChange={handleInputChange}

              className={`flex-1 rounded-xl px-3.5 py-2 min-h-[44px] text-xs sm:text-sm border focus:outline-none focus:ring-1 focus:ring-blue-500 transition-colors ${

                isDark

                  ? 'bg-[#131d2e] border-slate-700 text-white placeholder:text-slate-500'

                  : 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400'

              }`}

            />



            <button

              type="submit"

              disabled={!inputText.trim()}

              className="w-11 h-11 sm:w-9 sm:h-9 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white flex items-center justify-center transition-colors disabled:opacity-40 cursor-pointer shrink-0 shadow-2xs"

              title="Gửi tin nhắn"

            >

              <Send className="w-3.5 h-3.5 ml-0.5" />

            </button>

          </form>

        )}

      </div>

    </aside>

  );

};

