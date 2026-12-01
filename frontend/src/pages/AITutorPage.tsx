import { AuthRequiredGate } from '../components/AuthRequiredGate';
import { useReportPageLoading } from '../context/PageLoadingContext';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Bot,
  Send,
  Sparkles,
  Lightbulb,
  CheckCircle2,
  AlertTriangle,
  Target,
  Flame,
  BookOpen,
  MessageSquare,
  Plus,
  HelpCircle,
  Clock,
  ArrowRight,
  Trash2,
  History,
  X
} from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';

interface AITutorPageProps {
  onNavigate: (path: string) => void;
}

interface ChatMessage {
  id: string;
  sender: 'ai' | 'user';
  text: string;
  action?: string;
  ai_used?: boolean;
  provider?: string;
  model?: string;
  quiz?: {
    question: string;
    options: any;
    correct: string;
    explanation: string;
  };
  timestamp: string;
}

const renderFormattedText = (text: string) => {
  const lines = text.split('\n');
  return lines.map((line, lIdx) => {
    // Check if line is bullet point
    const isBullet = line.trim().startsWith('- ') || line.trim().startsWith('* ');
    const cleanLine = isBullet ? line.trim().slice(2) : line;

    // Split by bold (**text**) and code (`code`)
    const parts = cleanLine.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    const formattedParts = parts.map((part, pIdx) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return <strong key={pIdx} className="font-bold text-slate-900">{part.slice(2, -2)}</strong>;
      }
      if (part.startsWith('`') && part.endsWith('`')) {
        return <code key={pIdx} className="px-1 py-0.5 rounded bg-slate-200/70 font-mono text-xs">{part.slice(1, -1)}</code>;
      }
      return part;
    });

    if (isBullet) {
      return (
        <li key={lIdx} className="ml-4 list-disc my-0.5">
          {formattedParts}
        </li>
      );
    }

    return (
      <span key={lIdx} className="block leading-relaxed min-h-[1.25rem]">
        {formattedParts}
      </span>
    );
  });
};

export const AITutorPage: React.FC<AITutorPageProps> = ({ onNavigate }) => {
  const { user, profile } = useAuth();

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState(() => {
    if (typeof window !== 'undefined') {
      const p = new URLSearchParams(window.location.search).get('prompt');
      if (p && p.trim()) return p.trim();
      const draft = sessionStorage.getItem('toeic_ai_tutor_draft');
      if (draft && draft.trim()) {
        sessionStorage.removeItem('toeic_ai_tutor_draft');
        return draft.trim();
      }
    }
    return '';
  });
  const [loading, setLoading] = useState(false);
  const pendingMessage = useRef(false);
  const [failedMessage, setFailedMessage] = useState<{ text: string; action?: string } | null>(null);
  useReportPageLoading('ai-tutor', loading);
  const [conversationId, setConversationId] = useState<number | undefined>(undefined);
  const [conversations, setConversations] = useState<{ id: number; title: string; date?: string; created_at?: string }[]>([]);
  const [showMobileHistory, setShowMobileHistory] = useState(false);
  const [selectedQuizAnswers, setSelectedQuizAnswers] = useState<Record<string, string>>({});
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const sessionSeqRef = useRef(0);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      sessionSeqRef.current += 1;
    };
  }, []);

  const initGreeting = useCallback(() => {
    setMessages([]);
  }, []);

  const handleSelectConversation = useCallback(async (convId: number) => {
    setFailedMessage(null);
    const reqSeq = ++sessionSeqRef.current;
    setConversationId(convId);
    setLoading(true);
    try {
      const res = await api.getTutorMessages(convId);
      if (!isMountedRef.current || reqSeq !== sessionSeqRef.current) return;
      if (res && res.messages && res.messages.length > 0) {
        const loaded: ChatMessage[] = res.messages.map((m: any) => ({
          id: `msg-${m.id}`,
          sender: m.sender,
          text: m.content,
          action: m.prompt_action,
          quiz: m.quiz || (m.quiz_data && m.quiz_data[0]),
          timestamp: m.created_at
            ? new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            : 'Vừa xong'
        }));
        setMessages(loaded);
      } else {
        initGreeting();
      }
    } catch (err) {
      if (!isMountedRef.current || reqSeq !== sessionSeqRef.current) return;
      console.error('Error loading tutor messages:', err);
      initGreeting();
    } finally {
      if (isMountedRef.current && reqSeq === sessionSeqRef.current) {
        setLoading(false);
      }
    }
  }, [initGreeting]);

  const loadConversations = useCallback(async () => {
    try {
      const res = await api.getTutorConversations();
      if (!isMountedRef.current) return;
      const list = res?.conversations || [];
      setConversations(list);
      const targetId = list[0]?.id;

      if (targetId !== undefined) {
        setConversationId(targetId);
        const msgRes = await api.getTutorMessages(targetId);
        if (msgRes && msgRes.messages && msgRes.messages.length > 0) {
          const loaded: ChatMessage[] = msgRes.messages.map((m: any) => ({
            id: `msg-${m.id}`,
            sender: m.sender,
            text: m.content,
            action: m.prompt_action,
            quiz: m.quiz || (m.quiz_data && m.quiz_data[0]),
            timestamp: m.created_at
              ? new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
              : 'Vừa xong'
          }));
          setMessages(loaded);
          return;
        }
      }
      initGreeting();
    } catch {
      initGreeting();
    }
  }, [initGreeting]);

  const handleDeleteConversation = async (e: React.MouseEvent, convId: number) => {
    e.stopPropagation();
    try {
      await api.deleteTutorConversation(convId);
      const remaining = conversations.filter((c) => c.id !== convId);
      setConversations(remaining);
      if (conversationId === convId) {
        if (remaining.length > 0) {
          handleSelectConversation(remaining[0].id);
        } else {
          setConversationId(undefined);
          initGreeting();
        }
      }
    } catch (err) {
      console.error('Error deleting conversation:', err);
    }
  };

  const userId = user?.id;
  useEffect(() => {
    if (userId) void loadConversations();
  }, [userId, loadConversations]);

  useEffect(() => {
    if (typeof messagesEndRef.current?.scrollIntoView === 'function') messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);


  const handleSendMessage = useCallback(async (textToSend?: string, actionType?: string) => {
    const text = textToSend || inputText;
    if (!text.trim() || loading || pendingMessage.current) return;
    pendingMessage.current = true;
    setFailedMessage(null);
    const reqSeq = sessionSeqRef.current;

    const userMsg: ChatMessage = {
      id: `usr-${Date.now()}`,
      sender: 'user',
      text: text.trim(),
      action: actionType,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    setMessages((prev) => [...prev, userMsg]);
    if (!textToSend) setInputText('');
    setLoading(true);

    try {
      const res = await api.chatWithTutor({
        message: text.trim(),
        action: actionType,
        conversation_id: conversationId
      });
      if (!isMountedRef.current || reqSeq !== sessionSeqRef.current) return;

      if (res && res.conversation_id) {
        if (!conversationId) {
          setConversationId(res.conversation_id);
        }
        api.getTutorConversations().then((cRes) => {
          if (isMountedRef.current && cRes?.conversations) setConversations(cRes.conversations);
        }).catch(() => {});
      }

      const aiMsg: ChatMessage = {
        id: `ai-${Date.now()}`,
        sender: 'ai',
        text: res?.reply || 'Không nhận được phản hồi từ Gia sư AI.',
        action: res?.action,
        ai_used: res?.ai_used,
        provider: res?.provider,
        model: res?.model,
        quiz: res?.quiz || (res?.quiz_data && res.quiz_data[0]),
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      };

      setMessages((prev) => [...prev, aiMsg]);
    } catch (err: any) {
      if (!isMountedRef.current || reqSeq !== sessionSeqRef.current) return;
      const errMsg = err?.message || '';
      const errorReply = err?.status === 429 && errMsg
        ? `⚠️ ${errMsg}`
        : `⚠️ Không thể kết nối Gia sư AI lúc này (${errMsg || 'Lỗi kết nối máy chủ'}). Vui lòng thử lại.`;

      if (err?.isNetworkError || err?.status >= 500) setFailedMessage({ text, action: actionType });
      setMessages((prev) => [
        ...prev,
        {
          id: `ai-${Date.now()}`,
          sender: 'ai',
          text: errorReply,
          ai_used: false,
          provider: 'error',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        }
      ]);
    } finally {
      pendingMessage.current = false;
      if (isMountedRef.current && reqSeq === sessionSeqRef.current) {
        setLoading(false);
      }
    }
  }, [inputText, loading, conversationId]);

  const quickActionChips = [
    { label: 'Giải thích đơn giản', action: 'explain_simpler', icon: Lightbulb },
    { label: 'Cho ví dụ thực tế ETS', action: 'give_examples', icon: BookOpen },
    { label: 'Tạo bài tập kiểm tra', action: 'quiz', icon: HelpCircle },
    { label: 'Phân tích bẫy lỗi sai', action: 'mistake_analysis', icon: AlertTriangle },
  ];

  const suggestedQuestions = [
    'Phân biệt During, While và For trong Part 5',
    'Làm thế nào để tránh bẫy từ đồng âm trong Part 2?',
    'Cách làm dạng câu hỏi ngụ ý (Inference) Part 7',
    'Phân biệt thể Chủ động và Bị động rút gọn'
  ];

  const welcomeStarterCards = [
    {
      title: 'Giải thích ngữ pháp Part 5',
      desc: 'Phân biệt từ loại, thì động từ & bẫy câu hỏi nhanh',
      prompt: 'Giải thích trọng tâm ngữ pháp hay ra trong TOEIC Part 5 và cho ví dụ minh họa',
      action: 'explain_simpler',
      icon: BookOpen,
    },
    {
      title: 'Mẹo nghe tránh bẫy Part 2',
      desc: 'Nhận diện từ đồng âm, câu hỏi gián tiếp & Wh-question',
      prompt: 'Chia sẻ mẹo nghe tránh bẫy từ đồng âm và câu hỏi gián tiếp trong TOEIC Part 2',
      action: 'give_examples',
      icon: Lightbulb,
    },
    {
      title: 'Chữa bài viết Email TOEIC',
      desc: 'Cấu trúc câu phản hồi chuẩn văn phong công sở',
      prompt: 'Hướng dẫn cách viết và kiểm tra lỗi sai thường gặp trong bài viết Email TOEIC',
      action: 'mistake_analysis',
      icon: MessageSquare,
    },
    {
      title: 'Lập kế hoạch ôn 15 phút',
      desc: 'Lộ trình mini tối ưu điểm yếu trong hôm nay',
      prompt: 'Lập kế hoạch ôn luyện TOEIC 15 phút hôm nay phù hợp với mục tiêu của tôi',
      action: undefined,
      icon: Target,
    },
  ];

  const rawTutorUserName = ((user as any)?.full_name || (user as any)?.name || '').replace(/\s*\(VIP[^)]*\)\s*/gi, '').trim();
  const tutorFirstName = rawTutorUserName.split(/\s+/).filter(Boolean).slice(-1)[0] || 'bạn';
  const tutorTargetScore = profile?.target_score || 750;
  const rawWeakAreas = (profile as any)?.weak_areas;
  const tutorWeakList = Array.isArray(rawWeakAreas) && rawWeakAreas.length > 0
    ? rawWeakAreas.join(', ')
    : (typeof rawWeakAreas === 'string' && rawWeakAreas.trim() ? rawWeakAreas : 'Part 3 và Part 5');

  const handleStartNewChat = () => {
    setFailedMessage(null);
    sessionSeqRef.current += 1;
    setLoading(false);
    setConversationId(undefined);
    initGreeting();
    setSelectedQuizAnswers({});
  };

  const handleQuizAnswer = (msgId: string, choiceLetter: string) => {
    setSelectedQuizAnswers((prev) => ({ ...prev, [msgId]: choiceLetter }));
  };

  if (!user) {
    return (
      <AuthRequiredGate
        featureName="Gia sư AI"
        featureDesc="Hỏi đáp thắc mắc ngữ pháp, phân tích bẫy câu hỏi và làm mini-quiz củng cố 1-kèm-1."
        onNavigate={onNavigate}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 py-6">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 h-[calc(100vh-120px)] min-h-[640px]">
          
          {/* Left Column: Profile Awareness & Conversation History */}
          <div className="hidden lg:flex lg:col-span-3 flex-col gap-4">
            
            {/* Student Persona / Diagnostics Card */}
            <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-xs space-y-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-blue-100 text-[#1E3A8A] flex items-center justify-center font-bold">
                  <Bot className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-xs font-bold text-slate-900">Trợ Lý Nhận Diện Hồ Sơ</h3>
                  <p className="text-[11px] text-slate-500">AI thích ứng trình độ người học</p>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/60 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-600 flex items-center gap-1.5">
                    <Target className="w-3.5 h-3.5 text-[#1E3A8A]" /> Mục tiêu:
                  </span>
                  <span className="font-bold text-blue-700">{profile?.target_score || 650} TOEIC</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-600 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-emerald-600" /> Hiện tại:
                  </span>
                  <span className="font-bold text-slate-800">{profile?.current_score || 450} TOEIC</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-600 flex items-center gap-1.5">
                    <Flame className="w-3.5 h-3.5 text-amber-500" /> Chuỗi học:
                  </span>
                  <span className="font-bold text-amber-600">{profile?.streak_days ?? 0} ngày</span>
                </div>
              </div>

              <div>
                <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">
                  Vùng yếu cần cải thiện
                </div>
                <div className="flex flex-wrap gap-1">
                  {(Array.isArray(profile?.weak_areas) && profile.weak_areas.length > 0
                    ? profile.weak_areas
                    : ['Part 3 Graphic', 'Part 5 Word Form', 'Part 7 Double Passages']
                  ).map((area, idx) => (
                    <span
                      key={idx}
                      className="px-2 py-0.5 rounded text-[10px] font-medium bg-rose-50 text-rose-700 border border-rose-100"
                    >
                      {area}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* Past Conversations List */}
            <div className="bg-white flex-1 rounded-xl border border-slate-200/80 shadow-xs p-4 flex flex-col min-h-0">
              <div className="flex items-center justify-between mb-3">
                <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5 text-slate-400" /> Hội thoại gần đây
                </h4>
                <button
                  onClick={handleStartNewChat}
                  className="p-1 rounded-lg hover:bg-slate-100 text-slate-600 transition-colors"
                  title="Tạo hội thoại mới"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
                {conversations.map((c) => (
                  <div
                    key={c.id}
                    onClick={() => handleSelectConversation(c.id)}
                    className={`group relative w-full text-left p-2.5 rounded-xl text-xs transition-colors flex items-center justify-between cursor-pointer ${
                      conversationId === c.id
                        ? 'bg-blue-50 text-blue-700 font-semibold border border-blue-200/80 shadow-2xs'
                        : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex flex-col gap-0.5 truncate pr-2 flex-1">
                      <span className="truncate font-medium">{c.title}</span>
                      <span className="text-[10px] text-slate-400 font-normal">
                        {c.date || (c.created_at ? new Date(c.created_at).toLocaleDateString('vi-VN') : '')}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => handleDeleteConversation(e, c.id)}
                      className="opacity-0 group-hover:opacity-100 p-1 hover:bg-red-50 text-slate-400 hover:text-red-600 rounded-lg transition-all"
                      title="Xóa cuộc trò chuyện này"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <button
                onClick={handleStartNewChat}
                className="mt-3 w-full py-2 px-3 rounded-lg border border-dashed border-slate-300 text-slate-600 text-xs font-semibold hover:border-blue-500 hover:text-[#1E3A8A] hover:bg-blue-50/50 transition-colors flex items-center justify-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" /> Hội thoại mới
              </button>
            </div>
          </div>

          {/* Right Column: Chat Window */}
          <div className="lg:col-span-9 bg-white rounded-xl border border-slate-200/80 shadow-xs flex flex-col h-full overflow-hidden">
            
            {/* Chat Header */}
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-white shrink-0">
              <div className="flex items-center gap-3">
                <div className="relative">
                  <div className="w-10 h-10 rounded-xl bg-[#1E3A8A] text-white flex items-center justify-center shadow-xs">
                    <Bot className="w-5 h-5" />
                  </div>
                  <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 border-2 border-white" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-bold text-slate-900">Gia sư AI</h2>
                    <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800">
                      Đang trực tuyến
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">
                    Phản hồi theo ngữ cảnh & mục tiêu {profile?.target_score || 650} điểm của bạn
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowMobileHistory(true)}
                  className="lg:hidden text-xs font-semibold text-[#1E3A8A] dark:text-indigo-300 bg-[#EEF2FF] dark:bg-indigo-950/60 hover:bg-indigo-100 border border-indigo-200/80 dark:border-indigo-800/60 px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <History className="w-3.5 h-3.5" />
                  <span>Lịch sử hội thoại</span>
                </button>
                <button
                  onClick={() => onNavigate('/learning-path')}
                  className="text-xs font-semibold text-[#1E3A8A] hover:text-[#172554] px-3 py-1.5 rounded-lg hover:bg-blue-50 flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <span className="hidden sm:inline">Xem lộ trình</span>
                  <span className="sm:hidden">Lộ trình</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Quick Action Prompt Chips */}
            <div className="bg-slate-50/70 dark:bg-slate-900/60 border-b border-slate-100 dark:border-slate-800 shrink-0">
              <div className="px-4 sm:px-6 py-2.5 flex items-center gap-2 overflow-x-auto no-scrollbar scroll-px-4 sm:scroll-px-6">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider shrink-0 flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-[#B45309] dark:text-amber-400" /> Tác vụ nhanh:
                </span>
                {quickActionChips.map((chip) => {
                  const Icon = chip.icon;
                  return (
                    <button
                      key={chip.action}
                      onClick={() => handleSendMessage(`Yêu cầu AI: ${chip.label}`, chip.action)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#1E3A8A] hover:text-[#1E3A8A] hover:bg-[#EEF2FF]/60 transition-colors shrink-0 whitespace-nowrap shadow-2xs cursor-pointer"
                    >
                      <Icon className="w-3.5 h-3.5 text-[#1E3A8A] dark:text-indigo-400" />
                      {chip.label}
                    </button>
                  );
                })}
                <span className="w-2 shrink-0" aria-hidden="true" />
              </div>
            </div>

            {/* Messages Body */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 flex flex-col">
              {messages.length === 0 && !loading && (
                <div
                  data-testid="ai-tutor-empty-welcome"
                  className="my-auto flex flex-col items-center justify-center text-center py-6 px-2 sm:px-4 space-y-5"
                >
                  <div className="w-14 h-14 rounded-xl bg-[#EEF2FF] dark:bg-indigo-950/70 border border-indigo-200/80 dark:border-indigo-800/60 text-[#1E3A8A] dark:text-indigo-300 flex items-center justify-center shadow-xs">
                    <Bot className="w-7 h-7" />
                  </div>
                  <div className="space-y-2 max-w-lg">
                    <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 tracking-tight">
                      Chào {tutorFirstName}, hôm nay bạn cần giải đáp phần nào của mục tiêu TOEIC {tutorTargetScore}?
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                      Ưu tiên gợi ý: <span className="font-semibold text-[#1E3A8A] dark:text-indigo-300">{tutorWeakList}</span>. Chọn nhanh một chủ đề bên dưới hoặc nhập câu hỏi của bạn.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full max-w-xl text-left">
                    {welcomeStarterCards.map((card) => {
                      const CardIcon = card.icon;
                      return (
                        <button
                          key={card.title}
                          type="button"
                          onClick={() => handleSendMessage(card.prompt, card.action)}
                          className="group p-3.5 rounded-xl bg-white dark:bg-[#131C31] border border-[#E7E5E4] dark:border-slate-800 hover:border-[#1E3A8A] dark:hover:border-indigo-500 hover:bg-[#EEF2FF]/40 dark:hover:bg-indigo-950/30 transition-all text-left flex items-start gap-3 shadow-2xs cursor-pointer"
                        >
                          <div className="w-8 h-8 rounded-lg bg-[#EEF2FF] dark:bg-indigo-950/70 text-[#1E3A8A] dark:text-indigo-300 flex items-center justify-center shrink-0 mt-0.5">
                            <CardIcon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 group-hover:text-[#1E3A8A] dark:group-hover:text-indigo-300 transition-colors">
                              {card.title}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                              {card.desc}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {messages.map((msg) => {
                const isUser = msg.sender === 'user';
                return (
                  <div
                    key={msg.id}
                    className={`flex items-start gap-3 ${isUser ? 'flex-row-reverse' : 'flex-row'}`}
                  >
                    {/* Avatar */}
                    <div
                      className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 text-xs font-bold ${
                        isUser
                          ? 'bg-[#1E3A8A] text-white'
                          : 'bg-[#1E3A8A] text-white shadow-2xs'
                      }`}
                    >
                      {isUser ? user?.full_name?.charAt(0) || 'U' : <Bot className="w-4 h-4" />}
                    </div>

                    {/* Message Bubble */}
                    <div
                      className={`max-w-[82%] rounded-xl p-4 text-xs sm:text-sm space-y-3 leading-relaxed ${
                        isUser
                          ? 'bg-[#1E3A8A] text-white rounded-tr-none'
                          : 'bg-slate-50 border border-slate-200/70 text-slate-800 rounded-tl-none'
                      }`}
                    >
                      {!isUser && msg.ai_used !== undefined && (
                        <div className="flex items-center gap-1.5">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            msg.ai_used
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-amber-50 text-amber-800 border border-amber-200'
                          }`}>
                            {msg.ai_used
                              ? `${msg.provider || 'AI'}${msg.model ? ` • ${msg.model}` : ''}`
                              : 'Chưa kết nối được AI Pool'}
                          </span>
                        </div>
                      )}
                      <div className="space-y-2 font-normal">
                        {isUser ? (
                          <div className="whitespace-pre-line">{msg.text}</div>
                        ) : (
                          msg.text.split('\n\n').map((para, pIdx) => (
                            <div key={pIdx} className="leading-relaxed">
                              {renderFormattedText(para)}
                            </div>
                          ))
                        )}
                      </div>

                      {/* Interactive Quiz embedded in AI message */}
                      {msg.quiz && (
                        <div className="mt-3 p-4 rounded-xl bg-white border border-blue-200/80 shadow-2xs space-y-3 text-slate-900">
                          <div className="flex items-center gap-1.5 text-xs font-bold text-blue-700 uppercase tracking-wider">
                            <HelpCircle className="w-4 h-4" /> Câu hỏi kiểm tra tức thì
                          </div>
                          <p className="font-bold text-xs sm:text-sm text-slate-900">{msg.quiz.question}</p>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {(() => {
                              const rawOpts = msg.quiz.options;
                              const optList: string[] = Array.isArray(rawOpts)
                                ? rawOpts
                                : typeof rawOpts === 'object' && rawOpts !== null
                                ? Object.entries(rawOpts).map(([k, v]) => `${k}. ${v}`)
                                : [];

                              return optList.map((opt) => {
                                const letter = opt.substring(0, 1).toUpperCase();
                                const answered = selectedQuizAnswers[msg.id];
                                const isChoice = answered === letter;
                                let btnClass = 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100';

                                if (answered) {
                                  if (letter === msg.quiz!.correct?.toUpperCase()) {
                                    btnClass = 'bg-emerald-50 border-emerald-400 text-emerald-900 font-bold';
                                  } else if (isChoice) {
                                    btnClass = 'bg-rose-50 border-rose-400 text-rose-900';
                                  }
                                }

                                return (
                                  <button
                                    key={opt}
                                    onClick={() => handleQuizAnswer(msg.id, letter)}
                                    className={`p-2.5 rounded-lg border text-left text-xs transition-all cursor-pointer ${btnClass}`}
                                  >
                                    {opt}
                                  </button>
                                );
                              });
                            })()}
                          </div>

                          {selectedQuizAnswers[msg.id] && (
                            <div className="p-3 rounded-lg bg-blue-50 border border-blue-100 text-xs text-blue-900 space-y-1">
                              <div className="font-bold flex items-center gap-1">
                                {selectedQuizAnswers[msg.id] === msg.quiz.correct ? (
                                  <span className="text-emerald-700 flex items-center gap-1">
                                    <CheckCircle2 className="w-3.5 h-3.5" /> Chính xác!
                                  </span>
                                ) : (
                                  <span className="text-rose-700 flex items-center gap-1">
                                    <AlertTriangle className="w-3.5 h-3.5" /> Chưa chính xác!
                                  </span>
                                )}
                              </div>
                              <p className="text-slate-700">{msg.quiz.explanation}</p>
                            </div>
                          )}
                        </div>
                      )}

                      <div
                        className={`text-[10px] text-right ${
                          isUser ? 'text-blue-100' : 'text-slate-400'
                        }`}
                      >
                        {msg.timestamp}
                      </div>
                    </div>
                  </div>
                );
              })}

              {failedMessage && !loading && (
                <button type="button" className="text-sm font-semibold text-[#1E3A8A] dark:text-blue-300" onClick={() => {
                  void handleSendMessage(failedMessage.text, failedMessage.action);
                }}>Thử lại</button>
              )}
              {loading && (
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-xl bg-[#1E3A8A] text-white flex items-center justify-center shrink-0">
                    <Bot className="w-4 h-4 animate-pulse" />
                  </div>
                  <div className="bg-slate-100 rounded-lg rounded-tl-none p-3.5 text-xs text-slate-600 flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-[#1E3A8A] animate-ping" />
                    Gia sư AI đang phân tích dữ liệu và soạn câu trả lời...
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Suggested Starter Questions */}
            {messages.length <= 2 && (
              <div className="bg-slate-50/50 dark:bg-slate-900/50 border-t border-slate-100 dark:border-slate-800 shrink-0">
                <div className="px-4 sm:px-6 py-2.5 flex items-center gap-2 overflow-x-auto no-scrollbar scroll-px-4 sm:scroll-px-6">
                  <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider shrink-0 whitespace-nowrap">
                    Gợi ý hỏi:
                  </span>
                  {suggestedQuestions.map((q, idx) => (
                    <button
                      key={idx}
                      onClick={() => handleSendMessage(q)}
                      className="text-xs text-slate-600 dark:text-slate-300 hover:text-[#1E3A8A] bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2.5 py-1 rounded-lg hover:border-[#1E3A8A] transition-colors shrink-0 whitespace-nowrap cursor-pointer"
                    >
                      {q}
                    </button>
                  ))}
                  <span className="w-2 shrink-0" aria-hidden="true" />
                </div>
              </div>
            )}

            {/* Input Box */}
            <div className="p-4 border-t border-slate-100 bg-white shrink-0">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendMessage();
                }}
                className="flex items-end gap-2"
              >
                <div className="flex-1 relative">
                  <textarea
                    rows={2}
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSendMessage();
                      }
                    }}
                    placeholder="Hỏi AI bất kỳ thắc mắc ngữ pháp, câu hỏi TOEIC hoặc gõ 'tạo bài tập'..."
                    className="w-full p-3 text-xs sm:text-sm rounded-xl bg-slate-50 border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white resize-none transition-colors"
                  />
                </div>

                <button
                  type="submit"
                  disabled={!inputText.trim() || loading}
                  className={`p-3 rounded-xl font-semibold transition-all flex items-center justify-center shrink-0 cursor-pointer ${
                    !inputText.trim() || loading
                      ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                      : 'bg-[#1E3A8A] hover:bg-[#172554] text-white shadow-xs'
                  }`}
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          </div>
        </div>
      </div>

      {/* Tablet/Mobile History Drawer (< 1024px) */}
      {showMobileHistory && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Lịch sử hội thoại Gia sư AI"
          className="fixed inset-0 z-50 lg:hidden bg-slate-950/50 backdrop-blur-xs flex justify-end animate-in fade-in duration-150"
          onClick={() => setShowMobileHistory(false)}
        >
          <div
            className="w-full max-w-sm bg-white dark:bg-[#131C31] h-full shadow-2xl border-l border-[#E7E5E4] dark:border-slate-800 p-4 flex flex-col gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <History className="w-4 h-4 text-[#1E3A8A] dark:text-indigo-400" />
                <span>Lịch sử hội thoại</span>
              </h4>
              <button
                type="button"
                onClick={() => setShowMobileHistory(false)}
                aria-label="Đóng lịch sử hội thoại"
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                handleStartNewChat();
                setShowMobileHistory(false);
              }}
              className="w-full py-2 px-3 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Hội thoại mới
            </button>

            <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
              {conversations.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-8">Chưa có cuộc hội thoại nào trước đó.</p>
              ) : (
                conversations.map((c) => (
                  <div
                    key={c.id}
                    onClick={() => {
                      handleSelectConversation(c.id);
                      setShowMobileHistory(false);
                    }}
                    className={`w-full text-left p-2.5 rounded-lg text-xs transition-colors flex items-center justify-between cursor-pointer ${
                      conversationId === c.id
                        ? 'bg-[#EEF2FF] text-[#1E3A8A] font-semibold border border-indigo-200/80'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex flex-col gap-0.5 truncate pr-2 flex-1">
                      <span className="truncate font-medium">{c.title}</span>
                      <span className="text-[10px] text-slate-400 font-normal">
                        {c.date || (c.created_at ? new Date(c.created_at).toLocaleDateString('vi-VN') : '')}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => handleDeleteConversation(e, c.id)}
                      className="p-1 hover:bg-red-50 text-slate-400 hover:text-red-600 rounded-lg transition-all"
                      title="Xóa cuộc trò chuyện này"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
