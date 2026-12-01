import { FieldError } from '../components/common/FieldError';
import React, { useState, useEffect, useRef } from 'react';
import { useSafeTimers } from '../hooks/useSafeTimers';
import { PageHeader } from '../components/common/PageHeader';

import {

  MessageSquare,

  Heart,

  Plus,

  Search,

  Sparkles,

  Send,

  X,

  CheckCircle2,

  Clock,

  Hash,

  Award,

  ChevronRight,

  Flame,

  Lightbulb,

  Trash2,

  AlertTriangle,

  Users

} from 'lucide-react';

import { api } from '../services/api';

import { useAuth } from '../context/AuthContext';
import { cleanDisplayName } from '../utils/displayName';
import { UserAvatar } from '../components/common/UserAvatar';
import { useReportPageLoading } from '../context/PageLoadingContext';

import { CommunityPost, CommunityQuestionAttachment } from '../types';

import DOMPurify from 'dompurify';

import { QuestionImage } from '../components/QuestionImage';
import { CustomAudioPlayer } from '../components/common/CustomAudioPlayer';

import { formatDisplayDate, formatDisplayDateTime } from '../utils/time';

import { usePagination } from '../hooks/usePagination';

import { Pagination } from '../components/common/Pagination';

import { checkProfanity } from '../utils/contentModeration';



interface CommunityPageProps {

  onNavigate: (path: string) => void;

  onOpenChat?: (userId?: number | null) => void;

  onViewProfile?: (userId: number) => void;

  onOpenAuth?: (tab?: 'login' | 'register') => void;

}



function QuestionAttachment({ question }: { question: CommunityQuestionAttachment }) {

  return (

    <section aria-label={`Câu hỏi đính kèm Part ${question.part}, câu ${question.number}`}

      className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-800">

      <h4 className="font-semibold">Part {question.part} · Câu {question.number}</h4>

      {question.passage && (

        <div className="max-h-64 overflow-auto whitespace-pre-wrap break-words"

          dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(question.passage, {

            ALLOWED_TAGS: ['p', 'br', 'strong', 'b', 'i', 'em', 'ul', 'ol', 'li', 'table', 'tbody', 'tr', 'th', 'td', 'div', 'span'],

            ALLOWED_ATTR: ['colspan', 'rowspan'],

          }) }} />

      )}

      {question.image_url && <QuestionImage src={question.image_url} part={question.part}

        questionNumber={question.number} alt="Hình ảnh câu hỏi đính kèm" maxHeight="max-h-64" loading="lazy" />}

      {question.audio_url && <CustomAudioPlayer src={question.audio_url} compact className="w-full max-w-md" />}

      {question.prompt && <p className="whitespace-pre-wrap font-medium">{question.prompt}</p>}

      {Object.keys(question.options).length > 0 && (

        <ul className="space-y-1">

          {Object.entries(question.options).map(([letter, option]) => (

            <li key={letter}>{letter}. {option ? option.replace(new RegExp(`^\\s*\\(${letter}\\)\\s*`), '') : 'Phương án nghe'}</li>

          ))}

        </ul>

      )}

    </section>

  );

}



const DEFAULT_TOP_LEARNERS: any[] = [];



const DEFAULT_STUDY_GROUPS: any[] = [];



export const CommunityPage: React.FC<CommunityPageProps> = ({

  onNavigate,

  onOpenChat,

  onViewProfile,

  onOpenAuth

}) => {
  const { setSafeTimeout } = useSafeTimers();

  const { user } = useAuth();

  const [posts, setPosts] = useState<CommunityPost[]>([]);

  const [_totalLearners, setTotalLearners] = useState<number>(0);

  const [loading, setLoading] = useState(true);
  useReportPageLoading('community', loading);

  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  const [selectedTag, setSelectedTag] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');

  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [studyGroups, setStudyGroups] = useState<any[]>(DEFAULT_STUDY_GROUPS);

  const [loadingGroups, setLoadingGroups] = useState(false);

  const [joinedGroups, setJoinedGroups] = useState<Record<number, boolean>>({});

  const [showAllGroups, setShowAllGroups] = useState(false);

  const [topLearners, setTopLearners] = useState<any[]>(DEFAULT_TOP_LEARNERS);

  const [isCreateGroupOpen, setIsCreateGroupOpen] = useState(false);

  const [groupFormData, setGroupFormData] = useState({

    name: '',

    description: '',

    target_score: '700-850+',

    schedule_info: 'Thứ 2, 4, 6 lúc 19:30',

    members_count: 1,

    active_online: 1,

  });

  const [isSubmittingGroup, setIsSubmittingGroup] = useState(false);



  const showToast = (msg: string) => {

    setToastMessage(msg);

    setSafeTimeout(() => setToastMessage(null), 3000);

  };

  

  // Post creation modal

  const [isModalOpen, setIsModalOpen] = useState(false);



  const handleOpenCreatePost = () => {

    if (!user) {

      showToast('Vui lòng đăng nhập để chia sẻ bài viết!');

      onOpenAuth?.('login');

      return;

    }

    setIsModalOpen(true);

  };

  const [newTitle, setNewTitle] = useState('');

  const [newContent, setNewContent] = useState('');

  const [newCategory, setNewCategory] = useState('Kinh nghiệm thi');

  const [isSubmittingPost, setIsSubmittingPost] = useState(false);
  const submittingPost = useRef(false);
  const [postValidated, setPostValidated] = useState(false);
  const titleRequired = !newTitle.trim() ? 'Nhập tiêu đề bài viết.' : null;
  const contentRequired = !newContent.trim() ? 'Nhập nội dung bài viết.' : null;

  const [questionReturnUrl, setQuestionReturnUrl] = useState<string | null>(null);

  const [questionPosted, setQuestionPosted] = useState(false);

  const [attachedQuestion, setAttachedQuestion] = useState<CommunityQuestionAttachment>();

  const closePostComposer = () => {

    setIsModalOpen(false);

    if (new URLSearchParams(window.location.search).get('compose') !== 'question') return;

    setAttachedQuestion(undefined);

    setNewTitle('');

    setNewContent('');

    setNewCategory('Kinh nghiệm thi');

    setQuestionReturnUrl(null);

    sessionStorage.removeItem('toeic_community_question_draft');

    window.history.replaceState(window.history.state, '', window.location.pathname);

  };



  useEffect(() => {

    const params = new URLSearchParams(window.location.search);

    if (params.get('compose') !== 'question' || !user) return;

    const part = params.get('part') || '';

    const question = params.get('q') || '';

    const draftId = params.get('draft');

    if (draftId) {

      try {

        const draft = JSON.parse(sessionStorage.getItem('toeic_community_question_draft') || 'null');

        if (draft?.draftId !== draftId || !draft.attachment) return;

        setAttachedQuestion(draft.attachment);

      } catch {

        return;

      }

    }

    setNewCategory('Hỏi bài');

    setNewTitle(`Hỏi bài Part ${part} - Câu ${question}`);

    setNewContent('');

    const returnUrl = params.get('return');

    setQuestionReturnUrl(returnUrl && /^\/(?:practice|mock-tests)(?:[/?]|$)/.test(returnUrl) ? returnUrl : null);

    setQuestionPosted(false);

    setIsModalOpen(true);

  }, [user?.id]);



  // Active expanded comments

  const [expandedComments, setExpandedComments] = useState<Record<number, boolean>>({});

  const [commentInputs, setCommentInputs] = useState<Record<number, string>>({});

  const [likedPosts, setLikedPosts] = useState<Record<number, boolean>>({});

  const [aiSuggestions, setAiSuggestions] = useState<Record<number, {
    post_id: number;
    ai_used: boolean;
    label: string;
    provider: string;
    model: string;
    suggestion_vi: string;
    key_rule_vi: string;
    fallback_reason?: string;
  }>>({});
  const [aiSuggestOpen, setAiSuggestOpen] = useState<Record<number, boolean>>({});
  const [aiSuggestLoadingId, setAiSuggestLoadingId] = useState<number | null>(null);
  const [aiSuggestErrors, setAiSuggestErrors] = useState<Record<number, string>>({});

  const handleSuggestPostAI = async (postId: number) => {
    if (aiSuggestions[postId]) {
      setAiSuggestOpen((prev) => ({ ...prev, [postId]: !prev[postId] }));
      return;
    }
    if (aiSuggestLoadingId === postId) return;
    setAiSuggestLoadingId(postId);
    setAiSuggestErrors((prev) => ({ ...prev, [postId]: '' }));
    try {
      const res = await api.suggestCommunityPostAI(postId);
      setAiSuggestions((prev) => ({ ...prev, [postId]: res }));
      setAiSuggestOpen((prev) => ({ ...prev, [postId]: true }));
    } catch (err: any) {
      setAiSuggestErrors((prev) => ({
        ...prev,
        [postId]: err?.message || 'Không thể tạo gợi ý AI lúc này.',
      }));
    } finally {
      setAiSuggestLoadingId(null);
    }
  };







  const loadStudyGroups = async () => {

    try {

      setLoadingGroups(true);

      const res = await api.getStudyGroups();

      if (res && res.groups && res.groups.length > 0) {

        setStudyGroups(res.groups);

        const jm: Record<number, boolean> = {};

        res.groups.forEach((g: any) => {

          if (g.is_joined) jm[g.id] = true;

        });

        setJoinedGroups(jm);

      } else {

        setStudyGroups(DEFAULT_STUDY_GROUPS);

      }

    } catch {

      setStudyGroups(DEFAULT_STUDY_GROUPS);

    } finally {

      setLoadingGroups(false);

    }

  };



  const loadTopLearners = async () => {

    try {

      const res = await api.getLeaderboard({ category: 'score', period: 'weekly', excludeAdmins: true });

      if (res) {

        const all: any[] = [
          ...(Array.isArray(res.podium) ? res.podium : []),
          ...(Array.isArray(res.rankings) ? res.rankings : [])
        ].filter((entry) => {
          const roleL = String(entry?.role || '').trim().toLowerCase();
          const nameL = String(entry?.full_name || '').trim().toLowerCase();
          return roleL !== 'admin' && !['admin', 'quản trị viên', 'quản trị viên hệ thống', 'quản trị hệ thống'].includes(nameL);
        });

        if (all.length > 0) {

          all.sort((a, b) => (a.rank || 0) - (b.rank || 0));

          setTopLearners(all.slice(0, 5));

        } else {

          setTopLearners(DEFAULT_TOP_LEARNERS);

        }

      }

    } catch {

      setTopLearners(DEFAULT_TOP_LEARNERS);

    }

  };



  const handleJoinGroup = async (groupId: number, groupName: string) => {

    if (!user) {

      showToast('Vui lòng đăng nhập để tham gia nhóm học!');

      onOpenAuth?.('login');

      return;

    }

    const isCurrentlyJoined = !!joinedGroups[groupId];

    try {

      if (isCurrentlyJoined) {

        await api.leaveStudyGroup(groupId);

        setJoinedGroups((prev) => ({ ...prev, [groupId]: false }));

        showToast(`Bạn đã rời khỏi nhóm "${groupName}".`);

      } else {

        await api.joinStudyGroup(groupId);

        setJoinedGroups((prev) => ({ ...prev, [groupId]: true }));

        showToast(`Bạn đã tham gia nhóm "${groupName}" thành công!`);

      }

      await loadStudyGroups();

    } catch {

      showToast('Thao tác nhóm học không thành công. Vui lòng thử lại!');

    }

  };



  const submittingForm = useRef(false);
  const handleCreateGroupSubmit = async (e: React.FormEvent) => {
    if (submittingForm.current) return;

    e.preventDefault();

    if (!groupFormData.name.trim()) return;

    try {

      submittingForm.current = true;
      setIsSubmittingGroup(true);

      await api.createAdminStudyGroup(groupFormData);

      showToast(`Đã tạo nhóm học "${groupFormData.name}" thành công!`);

      setIsCreateGroupOpen(false);

      setGroupFormData({

        name: '',

        description: '',

        target_score: '700-850+',

        schedule_info: 'Thứ 2, 4, 6 lúc 19:30',

        members_count: 1,

        active_online: 1,

      });

      await loadStudyGroups();

    } catch {

      showToast('Không thể tạo nhóm học. Vui lòng thử lại!');

    } finally {

      submittingForm.current = false;
      setIsSubmittingGroup(false);

    }

  };



  const handleDeleteGroup = async (groupId: number, groupName: string) => {

    if (!window.confirm(`Bạn có chắc chắn muốn xóa nhóm "${groupName}" không?`)) return;

    try {

      await api.deleteAdminStudyGroup(groupId);

      showToast(`Đã xóa nhóm "${groupName}" thành công.`);

      await loadStudyGroups();

    } catch {

      showToast('Không thể xóa nhóm học. Vui lòng thử lại!');

    }

  };



  const getSavedLikes = (): Record<number, boolean> => {

    try {

      const key = user?.id ? ("toeic_liked_posts_" + user.id) : "toeic_liked_posts_guest";

      return JSON.parse(localStorage.getItem(key) || '{}');

    } catch {

      return {};

    }

  };



  const saveLikes = (updated: Record<number, boolean>) => {

    try {

      const key = user?.id ? ("toeic_liked_posts_" + user.id) : "toeic_liked_posts_guest";

      localStorage.setItem(key, JSON.stringify(updated));

    } catch {}

  };



  const loadPosts = async () => {

    try {

      setLoading(true);

      const res = await api.getCommunityPosts();

      if (res && res.posts) {

        setPosts(res.posts);

        const localLikes = getSavedLikes();

        const initialLikes: Record<number, boolean> = {};

        res.posts.forEach((p: any) => {

          if (p.user_has_liked !== undefined) {

            initialLikes[p.id] = Boolean(p.user_has_liked);

          } else {

            initialLikes[p.id] = Boolean(localLikes[p.id]);

          }

        });

        setLikedPosts((prev) => ({ ...localLikes, ...initialLikes, ...prev }));

      }

      if (res && typeof res.total_learners === 'number') {

        setTotalLearners(res.total_learners);

      }

    } catch {

      setPosts([]);

    } finally {

      setLoading(false);

    }

  };



  useEffect(() => {

    loadPosts();

    loadStudyGroups();

    loadTopLearners();

  }, []);

  const handleLike = async (postId: number) => {

    if (!user) {

      showToast('Vui lòng đăng nhập để thích bài viết!');

      onOpenAuth?.('login');

      return;

    }



    const currentLiked = Boolean(likedPosts[postId]);

    const nextLiked = !currentLiked;



    // Optimistic UI update

    setLikedPosts((prev) => {

      const updated = { ...prev, [postId]: nextLiked };

      saveLikes(updated);

      return updated;

    });



    setPosts((prev) =>

      prev.map((p) =>

        p.id === postId

          ? { ...p, likes_count: Math.max(0, (p.likes_count || 0) + (nextLiked ? 1 : -1)) }

          : p

      )

    );



    try {

      const res = await api.likePost(postId);

      if (res && typeof res.liked === 'boolean') {

        setLikedPosts((prev) => {

          const updated = { ...prev, [postId]: res.liked };

          saveLikes(updated);

          return updated;

        });

      }

      if (res && typeof res.likes_count === 'number') {

        setPosts((prev) =>

          prev.map((p) => (p.id === postId ? { ...p, likes_count: res.likes_count } : p))

        );

      }

    } catch {

      // Rollback on failure

      setLikedPosts((prev) => {

        const rollback = { ...prev, [postId]: currentLiked };

        saveLikes(rollback);

        return rollback;

      });

      setPosts((prev) =>

        prev.map((p) =>

          p.id === postId

            ? { ...p, likes_count: Math.max(0, (p.likes_count || 0) + (currentLiked ? 1 : -1)) }

            : p

        )

      );

      showToast('Không thể cập nhật lượt thích. Vui lòng thử lại!');

    }

  };



  const toggleComments = (postId: number) => {

    setExpandedComments((prev) => ({ ...prev, [postId]: !prev[postId] }));

  };



  const handleAddComment = async (postId: number) => {

    if (!user) {

      showToast('Vui lòng đăng nhập để bình luận!');

      onOpenAuth?.('login');

      return;

    }

    const text = commentInputs[postId]?.trim();

    if (!text) return;



    const moderation = checkProfanity(text);

    if (moderation.isProfane) {

      showToast(moderation.warning || 'Bình luận chứa từ ngữ không phù hợp. Vui lòng điều chỉnh lại.');

      return;

    }



    try {

      const res = await api.addPostComment(postId, { content: text });

      const newComment = res?.comment || {

        id: Date.now(),

        author_name: cleanDisplayName(user?.full_name) || 'Học viên',

        author_avatar: user?.avatar_url || '',

        content: text,

        created_at: 'Vừa xong'

      };



      setPosts((prev) =>

        prev.map((p) =>

          p.id === postId

            ? {

                ...p,

                comments_count: (p.comments_count || 0) + 1,

                comments: [...(p.comments || []), newComment]

              }

            : p

        )

      );

      setCommentInputs((prev) => ({ ...prev, [postId]: '' }));

      showToast('Đã gửi bình luận thành công!');

    } catch (err: any) {

      showToast(err.message || 'Không thể gửi bình luận. Vui lòng đăng nhập lại.');

    }

  };



  const handleCreatePost = async (e: React.FormEvent) => {

    e.preventDefault();
    if (submittingPost.current) return;
    setPostValidated(true);

    if (!user) {

      showToast('Vui lòng đăng nhập để đăng bài viết!');

      onOpenAuth?.('login');

      return;

    }

    if (titleRequired || contentRequired) return;



    const titleCheck = checkProfanity(newTitle);

    if (titleCheck.isProfane) {

      showToast(titleCheck.warning || 'Tiêu đề chứa từ ngữ không phù hợp. Vui lòng kiểm tra lại!');

      return;

    }



    const contentCheck = checkProfanity(newContent);

    if (contentCheck.isProfane) {

      showToast(contentCheck.warning || 'Nội dung chứa từ ngữ không phù hợp. Vui lòng kiểm tra lại!');

      return;

    }



    try {

      submittingPost.current = true;
      setIsSubmittingPost(true);

      const res = await api.createCommunityPost({

        title: newTitle.trim(),

        content: newContent.trim(),

        category: newCategory,

        question: attachedQuestion,

      });



      if (res?.post) {

        setPosts((prev) => [res.post, ...prev]);

      } else {

        await loadPosts();

      }

      setIsModalOpen(false);

      setNewTitle('');

      setNewContent('');
      setPostValidated(false);

      setAttachedQuestion(undefined);

      if (attachedQuestion) {

        sessionStorage.removeItem('toeic_community_question_draft');

        window.history.replaceState(window.history.state, '', window.location.pathname);

      }

      if (questionReturnUrl) {

        setQuestionPosted(true);

        showToast('Đã đăng câu hỏi lên Cộng đồng. Bạn có thể quay lại câu đang học.');

      }

      showToast('Đăng bài viết thành công!');

    } catch (err: any) {

      showToast(err.message || 'Không thể đăng bài viết. Vui lòng thử lại.');

    } finally {

      submittingPost.current = false;
      setIsSubmittingPost(false);

    }

  };



  const categories = ['all', 'Kinh nghiệm thi', 'Ngữ pháp & Từ vựng', 'Luyện nghe', 'Tìm bạn học', 'Hỏi bài'];



  const HOT_TAGS = React.useMemo(() => {

    const candidateTags = [

      'Mẹo giải Part 5',

      'Part 7 Reading',

      'Target 800+',

      'Dictation hàng ngày',

      'Đề ETS 2024-2026',

      'Collocations hay gặp',

      'Kinh nghiệm thi'

    ];

    return candidateTags

      .map((tag) => {

        const lower = tag.toLowerCase();

        const c = posts.filter(

          (p) =>

            (p.title && p.title.toLowerCase().includes(lower)) ||

            (p.content && p.content.toLowerCase().includes(lower)) ||

            (p.category && p.category.toLowerCase().includes(lower))

        ).length;

        return { tag, count: c };

      })

      .filter((item) => item.count > 0);

  }, [posts]);







  const filteredPosts = posts.filter((p) => {

    const matchCat = selectedCategory === 'all' || (selectedCategory === 'Hỏi bài' ? (p.category === 'Hỏi bài' || p.category === 'Hỏi đáp' || p.category === 'Hỏi đáp câu hỏi') : p.category === selectedCategory);

    const matchSearch =

      !searchQuery.trim() ||

      p.title.toLowerCase().includes(searchQuery.toLowerCase()) ||

      p.content.toLowerCase().includes(searchQuery.toLowerCase()) ||

      p.author_name.toLowerCase().includes(searchQuery.toLowerCase());

    const matchTag =

      !selectedTag ||

      p.title.toLowerCase().includes(selectedTag.toLowerCase()) ||

      p.content.toLowerCase().includes(selectedTag.toLowerCase()) ||

      p.category.toLowerCase().includes(selectedTag.toLowerCase());

    return matchCat && matchSearch && matchTag;

  });



  const postsPagination = usePagination<CommunityPost>({

    data: filteredPosts,

    initialPageSize: 10,

  });

  return (

    <div className="min-h-screen bg-[#F8FAFC] py-8 selection:bg-[#1E3A8A] selection:text-white">

      {/* Toast notification */}

      {toastMessage && (

        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-xl shadow-xl text-xs font-semibold flex items-center gap-2 animate-in fade-in slide-in-from-bottom-2 duration-200 border border-slate-700">

          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />

          <span>{toastMessage}</span>

        </div>

      )}



      {questionPosted && questionReturnUrl && !isModalOpen && (

        <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 flex items-center gap-3 rounded-xl border border-blue-200 bg-white px-4 py-3 text-xs font-bold text-slate-700 shadow-xl">

          <span>Câu hỏi đã đăng trên Cộng đồng</span>

          <button

            type="button"

            onClick={() => {

              onNavigate(questionReturnUrl);

              setQuestionReturnUrl(null);

            }}

            className="rounded-lg bg-[#1E3A8A] px-3 py-1.5 text-white hover:bg-[#172554]"

          >

            Quay lại câu hỏi

          </button>

        </div>

      )}



      {/* Main Wide Container (Matches max-w-[1600px]) */}

      <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 space-y-6">

        

        <PageHeader
          title="Cộng đồng học viên TOEIC"
          subtitle="Chia sẻ kinh nghiệm, hỏi bài và kết nối bạn học cùng mục tiêu."
          icon={<Users className="w-5 h-5" />}
        />

        {/* 2-Column Responsive Layout */}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">

          

          {/* Main Feed Column */}

          <div className="lg:col-span-8 space-y-5">

            

            {/* Quick Post Prompt Card */}

            <div className="bg-white rounded-xl border border-slate-200/80 p-4 shadow-xs flex items-center gap-3">

              <UserAvatar src={user?.avatar_url} name={user?.full_name} size="md" shape="rounded" />

              <button

                type="button"

                onClick={handleOpenCreatePost}

                className="flex-1 text-left px-4 py-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-500 text-xs font-medium border border-slate-200/60 transition-colors cursor-pointer truncate"

              >

                Bạn cần hỏi bài hoặc chia sẻ kinh nghiệm gì?

              </button>

              <button

                type="button"

                onClick={handleOpenCreatePost}

                className="px-4 py-2.5 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white text-xs font-bold shrink-0 transition-colors cursor-pointer shadow-xs flex items-center gap-1.5"

              >

                <Plus className="w-3.5 h-3.5" />

                <span className="hidden sm:inline">Tạo bài</span>

              </button>

            </div>



            {/* Category Filter Pills & Search Input */}
            <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="relative min-w-0 flex-1 order-2 lg:order-1">
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar lg:flex-wrap pr-8 lg:pr-0">
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        setSelectedCategory(cat);
                        setSelectedTag(null);
                        postsPagination.resetPage();
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        selectedCategory === cat && !selectedTag
                          ? 'bg-[#1E3A8A] text-white shadow-2xs'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {cat === 'all' ? 'Tất cả chuyên mục' : cat}
                    </button>
                  ))}
                </div>
                <div className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-white to-transparent lg:hidden" aria-hidden="true" />
              </div>

              <div className="relative w-full lg:w-72 shrink-0 order-1 lg:order-2">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Tìm kiếm bài viết, tác giả..."
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    postsPagination.resetPage();
                  }}
                  className="w-full pl-9 pr-8 py-1.5 text-xs rounded-lg bg-slate-50 border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/20 focus:border-[#1E3A8A] focus:bg-white transition-colors"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Active Tag Notice */}

            {selectedTag && (

              <div className="flex items-center justify-between px-4 py-2.5 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-900 font-semibold animate-in fade-in duration-150">

                <div className="flex items-center gap-2">

                  <Hash className="w-4 h-4 text-[#1E3A8A]" />

                  <span>Đang lọc theo chủ đề: <strong>#{selectedTag}</strong></span>

                </div>

                <button

                  type="button"

                  onClick={() => setSelectedTag(null)}

                  className="text-xs text-blue-700 hover:text-blue-900 underline font-bold cursor-pointer"

                >

                  Xóa bộ lọc tag

                </button>

              </div>

            )}



            {/* Posts List */}

            <div className="space-y-4">

              {loading ? (

            <div data-testid="community-posts-skeleton" className="space-y-4">
              {Array.from({ length: 3 }).map((_, idx) => (
                <div key={idx} className="bg-white dark:bg-[#131C31] p-5 rounded-xl border border-[#E7E5E4] dark:border-slate-800 space-y-3 animate-pulse">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-stone-200 dark:bg-slate-800" />
                    <div className="space-y-1.5 flex-1">
                      <div className="h-4 w-36 rounded bg-stone-200 dark:bg-slate-800" />
                      <div className="h-3 w-24 rounded bg-stone-100 dark:bg-slate-800/70" />
                    </div>
                  </div>
                  <div className="h-4 w-3/4 rounded bg-stone-200 dark:bg-slate-800" />
                  <div className="h-14 w-full rounded-lg bg-stone-100 dark:bg-slate-800/70" />
                </div>
              ))}
            </div>

          ) : filteredPosts.length === 0 ? (

            <div className="bg-white p-12 text-center text-xs text-slate-400 rounded-xl border border-slate-200">

              Chưa có bài viết nào trong chuyên mục này. Hãy là người đầu tiên chia sẻ!

            </div>

          ) : (

            postsPagination.paginatedData.map((post) => {

              const isLiked = likedPosts[post.id];

              const isExpanded = expandedComments[post.id];



              return (

                <div

                  key={post.id}

                  className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-xs space-y-4 transition-all"

                >

                  <div className="flex items-center justify-between">

                    <div className="flex items-center gap-3">

                      <div

                        onClick={() => post.author_id && onViewProfile?.(post.author_id)}

                        className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center font-bold text-slate-600 text-xs cursor-pointer hover:ring-2 hover:ring-blue-400 transition-all shrink-0"

                        title={post.author_id ? 'Xem hồ sơ tác giả' : undefined}

                      >

                        <UserAvatar src={post.author_avatar || (post.author_id === user?.id ? user?.avatar_url : '')} name={post.author_name} size="md" shape="rounded" loading="lazy" className="w-full h-full border-0" />

                      </div>

                      <div>

                        <div className="flex items-center gap-2">

                          <h4

                            onClick={() => post.author_id && onViewProfile?.(post.author_id)}

                            className="text-xs font-bold text-slate-900 hover:text-[#1E3A8A] cursor-pointer"

                          >

                            {cleanDisplayName(post.author_name)}

                          </h4>

                          {post.author_id && post.author_id !== user?.id && (

                            <button

                              type="button"

                              onClick={() => onOpenChat?.(post.author_id)}

                              className="text-[10px] text-[#1E3A8A] hover:text-blue-800 font-semibold px-1.5 py-0.5 rounded bg-blue-50 hover:bg-blue-100 transition-colors cursor-pointer"

                              title="Nhắn tin với tác giả"

                            >

                              Nhắn tin

                            </button>

                          )}

                        </div>

                        <span className="text-[11px] text-slate-400 flex items-center gap-1">

                          <Clock className="w-3 h-3" /> {formatDisplayDate(post.created_at, post.created_at_raw)}

                        </span>

                      </div>

                    </div>



                    <span className="px-2.5 py-0.5 rounded-md text-[11px] font-semibold bg-blue-50 text-blue-700 whitespace-nowrap shrink-0">
                      {(post.category === 'Hỏi đáp' || post.category === 'Hỏi đáp câu hỏi') ? 'Hỏi bài' : post.category}
                    </span>

                  </div>



                  <div>

                    <h3 className="text-sm sm:text-base font-bold text-slate-900 leading-snug">

                      {post.title}

                    </h3>

                    <p className="text-xs sm:text-sm text-slate-600 mt-1.5 leading-relaxed whitespace-pre-line">

                      {post.content ? post.content.replace(/Mã câu:\s*[0-9a-fA-F-]{20,}/g, '').replace(/\n{3,}/g, '\n\n').trim() : ''}

                    </p>

                  </div>



                  {post.question && <QuestionAttachment question={post.question} />}



                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">

                    <div className="flex items-center gap-4">

                      <button

                        onClick={() => handleLike(post.id)}

                        className={`flex items-center gap-1.5 transition-colors cursor-pointer ${

                          isLiked ? 'text-rose-600 font-bold' : 'hover:text-rose-600'

                        }`}

                      >

                        <Heart className={`w-4 h-4 ${isLiked ? 'fill-rose-600' : ''}`} />

                        <span>{post.likes_count} Thích</span>

                      </button>



                      <button

                        onClick={() => toggleComments(post.id)}

                        className="flex items-center gap-1.5 hover:text-[#1E3A8A] transition-colors cursor-pointer"

                      >

                        <MessageSquare className="w-4 h-4" />

                        <span>{post.comments_count} Bình luận</span>

                      </button>

                    </div>



                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => handleSuggestPostAI(post.id)}
                        disabled={aiSuggestLoadingId === post.id}
                        className="text-xs text-[#1E3A8A] font-semibold hover:underline flex items-center gap-1 cursor-pointer disabled:opacity-60"
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>{aiSuggestLoadingId === post.id ? 'Đang gợi ý...' : 'Gợi ý AI'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigate('/ai-tutor')}
                        className="text-xs text-slate-500 hover:text-[#1E3A8A] font-medium hover:underline cursor-pointer"
                      >
                        Hỏi gia sư AI
                      </button>
                    </div>

                  </div>

                  {aiSuggestErrors[post.id] && (
                    <div role="alert" className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                      {aiSuggestErrors[post.id]}
                    </div>
                  )}

                  {aiSuggestOpen[post.id] && aiSuggestions[post.id] && (
                    <div className={`p-4 rounded-xl border space-y-2 text-xs ${
                      aiSuggestions[post.id].ai_used === false
                        ? 'bg-amber-50/70 dark:bg-amber-950/20 border-amber-200 dark:border-amber-800/60'
                        : 'bg-indigo-50/70 dark:bg-indigo-950/30 border-indigo-200/80 dark:border-indigo-800/60'
                    }`}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md font-bold ${
                          aiSuggestions[post.id].ai_used === false
                            ? 'bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200'
                            : 'bg-indigo-100 dark:bg-indigo-900/60 text-indigo-800 dark:text-indigo-200'
                        }`}>
                          <Sparkles className="w-3 h-3" />
                          <span>
                            {aiSuggestions[post.id].ai_used === false
                              ? 'Chế độ dự phòng (AI Pool chưa khả dụng)'
                              : (aiSuggestions[post.id].label || 'Gợi ý nhanh từ AI')}
                          </span>
                        </span>
                        {aiSuggestions[post.id].ai_used !== false && aiSuggestions[post.id].provider ? (
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            {aiSuggestions[post.id].provider} • {aiSuggestions[post.id].model}
                          </span>
                        ) : aiSuggestions[post.id].fallback_reason ? (
                          <span className="text-[11px] text-amber-700 dark:text-amber-300">
                            {aiSuggestions[post.id].fallback_reason}
                          </span>
                        ) : null}
                      </div>
                      <p className="text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-line">
                        {aiSuggestions[post.id].suggestion_vi}
                      </p>
                      {aiSuggestions[post.id].key_rule_vi && (
                        <div className="p-2.5 rounded-lg bg-white/80 dark:bg-slate-900/60 border border-indigo-200/60 dark:border-indigo-800/50 text-indigo-900 dark:text-indigo-200">
                          <span className="font-bold">Mẹo / Quy tắc trọng tâm: </span>
                          {aiSuggestions[post.id].key_rule_vi}
                        </div>
                      )}
                    </div>
                  )}

                  {isExpanded && (

                    <div className="pt-4 border-t border-slate-100 space-y-3 bg-slate-50/50 -mx-5 -mb-5 p-5 rounded-b-xl">

                      <div className="space-y-2">

                        {(post.comments || []).map((c) => (

                          <div key={c.id} className="p-3 bg-white rounded-xl border border-slate-200/60 text-xs space-y-1">

                            <div className="flex items-center justify-between">

                              <div className="flex items-center gap-1.5">

                                <span

                                  onClick={() => c.author_id && onViewProfile?.(c.author_id)}

                                  className={`font-bold text-slate-800 ${c.author_id ? 'hover:text-[#1E3A8A] cursor-pointer' : ''}`}

                                >

                                  {cleanDisplayName(c.author_name)}

                                </span>

                                {c.author_id && c.author_id !== user?.id && (

                                  <button

                                    type="button"

                                    onClick={() => onOpenChat?.(c.author_id)}

                                    className="text-[9px] text-[#1E3A8A] hover:text-blue-800 font-semibold px-1 py-0.5 rounded bg-blue-50 hover:bg-blue-100 transition-colors cursor-pointer"

                                    title="Nhắn tin"

                                  >

                                    Nhắn tin

                                  </button>

                                )}

                              </div>

                              <span className="text-[10px] text-slate-400">{formatDisplayDateTime(c.created_at, c.created_at_raw)}</span>

                            </div>

                            <p className="text-slate-600">{c.content}</p>

                          </div>

                        ))}

                      </div>



                      {!user ? (

                        <div className="flex items-center justify-between p-2.5 bg-blue-50/70 border border-blue-100 rounded-xl text-xs text-blue-700">

                          <span>Đăng nhập để tham gia thảo luận cùng cộng đồng TOEIC</span>

                          <button

                            type="button"

                            onClick={() => onOpenAuth?.('login')}

                            className="px-3 py-1 bg-[#1E3A8A] hover:bg-[#172554] text-white rounded-lg font-bold text-xs shadow-2xs cursor-pointer"

                          >

                            Đăng nhập

                          </button>

                        </div>

                      ) : (

                        <div className="space-y-1 pt-1">

                          <div className="flex items-center gap-2">

                            <input

                              type="text"

                              placeholder="Viết câu trả lời hoặc thảo luận..."

                              value={commentInputs[post.id] || ''}

                              onChange={(e) =>

                                setCommentInputs((prev) => ({ ...prev, [post.id]: e.target.value }))

                              }

                              onKeyDown={(e) => {

                                if (e.key === 'Enter') handleAddComment(post.id);

                              }}

                              className={`flex-1 px-3 py-2 text-xs rounded-xl bg-white border focus:outline-none focus:ring-2 ${

                                checkProfanity(commentInputs[post.id]).isProfane

                                  ? 'border-rose-400 focus:ring-rose-400'

                                  : 'border-slate-200 focus:ring-blue-500'

                              }`}

                            />

                            <button

                              onClick={() => handleAddComment(post.id)}

                              disabled={checkProfanity(commentInputs[post.id]).isProfane}

                              className={`px-3.5 py-2 rounded-lg text-white text-xs font-semibold shadow-xs ${

                                checkProfanity(commentInputs[post.id]).isProfane

                                  ? 'bg-slate-300 cursor-not-allowed'

                                  : 'bg-[#1E3A8A] hover:bg-[#172554] cursor-pointer'

                              }`}

                            >

                              <Send className="w-3.5 h-3.5" />

                            </button>

                          </div>

                          {checkProfanity(commentInputs[post.id]).isProfane && (

                            <p className="text-[11px] text-rose-500 px-1 font-medium flex items-center gap-1">

                              <AlertTriangle className="w-3 h-3 shrink-0" />

                              <span>{checkProfanity(commentInputs[post.id]).warning}</span>

                            </p>

                          )}

                        </div>

                      )}

                    </div>

                  )}

                </div>

              );

            })

          )}



            {filteredPosts.length > 0 && (

              <div className="pt-2">

                <Pagination

                  currentPage={postsPagination.currentPage}

                  totalPages={postsPagination.totalPages}

                  totalItems={postsPagination.totalItems}

                  pageSize={postsPagination.pageSize}

                  onPageChange={postsPagination.setPage}

                  onPageSizeChange={postsPagination.setPageSize}

                  pageSizeOptions={[5, 10, 20, 50, "all"]}

                  showPageSizeSelector={true}

                  itemLabel="bài viết"

                />

              </div>

            )}

            </div>

          </div>



          {/* Right Sidebar Column (Sticky) */}

          <div className="lg:col-span-4 space-y-6 lg:sticky lg:top-20">

            

            {/* Widget 1: Hot Discussion Tags */}

            <div className="bg-white rounded-xl p-5 border border-slate-200/90 shadow-xs space-y-3.5">

              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">

                <div className="flex items-center gap-2">

                  <Flame className="w-4 h-4 text-rose-500" />

                  <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">

                    Chủ Đề Thảo Luận Sôi Nổi

                  </h3>

                </div>

                <span className="text-[11px] font-semibold text-slate-400">Hot Tags</span>

              </div>



              <div className="flex flex-wrap gap-2 pt-1">

                {HOT_TAGS.map((t) => {

                  const isActive = selectedTag === t.tag;

                  return (

                    <button

                      key={t.tag}

                      type="button"

                      onClick={() => setSelectedTag(isActive ? null : t.tag)}

                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${

                        isActive

                          ? 'bg-[#1E3A8A] text-white shadow-xs'

                          : 'bg-slate-50 hover:bg-blue-50 text-slate-700 hover:text-[#172554] border border-slate-200/70'

                      }`}

                    >

                      <Hash className={`w-3 h-3 ${isActive ? 'text-white' : 'text-blue-500'}`} />

                      <span>{t.tag}</span>

                      <span className={`text-[10px] px-1.5 py-0.2 rounded-md ${

                        isActive ? 'bg-blue-700 text-blue-100' : 'bg-slate-200/80 text-slate-500'

                      }`}>

                        {t.count}

                      </span>

                    </button>

                  );

                })}

              </div>

            </div>

{/* Widget 3: Mini Leaderboard (Real Data from DB) */}

            <div data-testid="community-top-learners" className="bg-white rounded-xl p-5 border border-slate-200/90 shadow-xs space-y-3.5">

              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">

                <div className="flex items-center gap-2">

                  <Award className="w-4 h-4 text-amber-500" />

                  <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">

                    Top Tích Cực Tuần Này

                  </h3>

                </div>

                <button

                  type="button"

                  onClick={() => onNavigate('/leaderboard')}

                  className="text-[11px] font-bold text-[#1E3A8A] hover:underline flex items-center gap-0.5 cursor-pointer"

                >

                  Toàn bộ <ChevronRight className="w-3 h-3" />

                </button>

              </div>



              <div className="space-y-2 pt-1">

                {topLearners.length > 0 ? (

                  topLearners.map((c: any) => (

                    <div

                      key={c.id}

                      onClick={c.user_id == null ? undefined : () => onViewProfile?.(c.user_id)}

                      className={`flex items-center justify-between p-2.5 rounded-xl ${c.user_id != null && onViewProfile ? 'hover:bg-slate-50 transition-colors cursor-pointer' : ''}`}

                      title={c.user_id != null && onViewProfile ? 'Nhấn để xem thông tin cá nhân' : undefined}

                    >

                      <div className="flex items-center gap-2.5 min-w-0">

                        <span className={`w-5 h-5 rounded-md flex items-center justify-center text-[10px] font-black shrink-0 ${

                          c.rank === 1 ? 'bg-amber-400 text-amber-950 shadow-2xs' :

                          c.rank === 2 ? 'bg-slate-300 text-slate-800' :

                          c.rank === 3 ? 'bg-amber-600 text-white' : 'bg-slate-100 text-slate-600'

                        }`}>

                          {c.rank}

                        </span>

                        <UserAvatar src={c.avatar_url} name={c.full_name} size="xs" shape="rounded" loading="lazy" className="w-7 h-7" />

                        <div className="min-w-0">

                          <div className="text-xs font-bold text-slate-900 truncate">{c.full_name}</div>

                          <div className="text-[10px] text-slate-400">

                            {c.questions_count ? `${c.questions_count} câu đã luyện` : `${c.streak_days || 0} ngày streak`}

                          </div>

                        </div>

                      </div>

                      <span className="text-[11px] font-bold text-[#1E3A8A] shrink-0 bg-blue-50 px-2 py-0.5 rounded-lg">

                        {c.current_score} TOEIC

                      </span>

                    </div>

                  ))

                ) : (

                  <div className="text-center py-4 text-xs text-slate-400 font-medium">Chưa có dữ liệu thi đua tuần này</div>

                )}

              </div>

            </div>



            {/* Widget: Study Groups (Nhóm Học Tập) */}

            <div data-testid="community-study-groups" className="bg-white dark:bg-[#131C31] rounded-xl p-5 border border-slate-200/90 dark:border-slate-800 shadow-xs space-y-3.5">

              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">

                <div className="flex items-center gap-2">

                  <Users className="w-4 h-4 text-[#1E3A8A] dark:text-indigo-400" />

                  <h3 className="text-xs font-bold text-zinc-900 dark:text-zinc-100 uppercase tracking-wider">

                    Nhóm Học Tập

                  </h3>

                </div>

                <div className="flex items-center gap-2">

                  {user?.role === 'admin' && (

                    <button

                      type="button"

                      onClick={() => setIsCreateGroupOpen(true)}

                      className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 flex items-center gap-0.5 cursor-pointer"

                    >

                      <Plus className="w-3 h-3" /> Tạo nhóm

                    </button>

                  )}

                  {onOpenChat && (

                    <button

                      type="button"

                      onClick={() => onOpenChat()}

                      className="text-[11px] font-bold text-indigo-600 hover:underline flex items-center gap-0.5 cursor-pointer"

                    >

                      Vào chat <ChevronRight className="w-3 h-3" />

                    </button>

                  )}

                </div>

              </div>



              <div className="space-y-2.5 pt-1">

                {loadingGroups ? (

                  <div data-testid="community-groups-skeleton" className="space-y-2 py-2 animate-pulse">
                    {[0, 1, 2].map((i) => (
                      <div key={i} className="h-12 rounded-lg bg-stone-100 dark:bg-slate-800/70" />
                    ))}
                  </div>

                ) : studyGroups.length > 0 ? (

                  <>

                    {(showAllGroups ? studyGroups : studyGroups.slice(0, 3)).map((group: any) => {

                      const isJoined = !!joinedGroups[group.id];

                      return (

                        <div

                          key={group.id}

                          className="p-3 rounded-lg border border-slate-200/80 dark:border-slate-800 hover:border-indigo-200 dark:hover:border-indigo-700 hover:bg-indigo-50/20 dark:hover:bg-indigo-950/20 transition-all space-y-2"

                        >

                          <div className="flex items-start justify-between gap-2">

                            <div className="min-w-0 flex-1">

                              <div className="flex items-center gap-1.5 flex-wrap">

                                <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100 line-clamp-1">

                                  {group.name}

                                </span>

                                {group.target_score && (

                                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-[#EEF2FF] dark:bg-indigo-950/70 text-[#1E3A8A] dark:text-indigo-200 border border-indigo-200/70 dark:border-indigo-800/60 shrink-0">

                                    {group.target_score}

                                  </span>

                                )}

                              </div>

                              <p className="text-[11px] text-zinc-600 dark:text-zinc-400 line-clamp-1 mt-0.5">

                                {group.description}

                              </p>

                            </div>

                            {user?.role === 'admin' && (

                              <button

                                type="button"

                                onClick={() => handleDeleteGroup(group.id, group.name)}

                                className="text-slate-400 hover:text-rose-600 p-1 rounded-lg hover:bg-rose-50 transition-colors"

                                title="Xóa nhóm học"

                              >

                                <Trash2 className="w-3.5 h-3.5" />

                              </button>

                            )}

                          </div>



                          <div className="flex items-center justify-between pt-1.5 border-t border-slate-100 dark:border-slate-800 text-[11px]">

                            <div className="flex items-center gap-2 text-zinc-600 dark:text-zinc-400 text-[11px] font-medium">

                              <span className="flex items-center gap-1">

                                <Users className="w-3 h-3 text-zinc-500 dark:text-zinc-400" />

                                <span>{group.members_count || 1} thành viên</span>

                              </span>

                              {group.schedule_info && (

                                <span className="hidden sm:inline">• {group.schedule_info}</span>

                              )}

                            </div>



                            <div className="flex items-center gap-1.5 shrink-0">

                              <button

                                type="button"

                                onClick={() => handleJoinGroup(group.id, group.name)}

                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${

                                  isJoined

                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'

                                    : 'bg-[#1E3A8A] text-white hover:bg-[#172554] shadow-2xs'

                                }`}

                              >

                                {isJoined ? 'Đã tham gia' : 'Tham gia'}

                              </button>

                              {onOpenChat && (

                                <button

                                  type="button"

                                  onClick={() => onOpenChat()}

                                  className="p-1 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors cursor-pointer"

                                  title="Mở phòng chat nhóm"

                                >

                                  <MessageSquare className="w-3.5 h-3.5" />

                                </button>

                              )}

                            </div>

                          </div>

                        </div>

                      );

                    })}



                    {studyGroups.length > 3 && (

                      <button

                        type="button"

                        onClick={() => setShowAllGroups((prev) => !prev)}

                        className="w-full py-2 text-center text-xs font-bold text-indigo-600 hover:text-indigo-800 hover:bg-indigo-50/50 rounded-lg transition-colors cursor-pointer"

                      >

                        {showAllGroups ? 'Thu gọn' : `Xem thêm (${studyGroups.length - 3} nhóm)`}

                      </button>

                    )}

                  </>

                ) : (

                  <div className="text-center py-4 text-xs text-slate-400 font-medium">Chưa có nhóm học tập nào</div>

                )}

              </div>

            </div>



            {/* Widget 4: Community Tips & Rules */}

            <div className="bg-[#F3F0E8] dark:bg-[#1A243B] rounded-xl p-5 text-[#18181B] dark:text-[#F4F4F5] shadow-xs space-y-3 border border-[#E6E2D8] dark:border-[#232E45]">
              <div className="flex items-center gap-2 text-[#B45309] dark:text-amber-300">
                <Lightbulb className="w-4 h-4" />
                <h4 className="text-xs font-bold uppercase tracking-wider">Mẹo Luyện Thi Nhanh</h4>
              </div>
              <ul className="text-xs text-[#646058] dark:text-slate-300 space-y-2 leading-relaxed">
                <li className="flex items-start gap-1.5">
                  <span className="text-[#1E3A8A] dark:text-[#5B7CFA] font-bold">•</span>
                  <span><strong className="text-[#18181B] dark:text-white">Bôi đen từ hoặc câu:</strong> Sử dụng chuột chọn văn bản tiếng Anh bất kỳ để dịch tức thì.</span>
                </li>
                <li className="flex items-start gap-1.5">
                  <span className="text-[#1E3A8A] dark:text-[#5B7CFA] font-bold">•</span>
                  <span><strong className="text-[#18181B] dark:text-white">Chat nhóm:</strong> Bấm nút trò chuyện nổi ở góc dưới bên trái màn hình để trao đổi trực tiếp.</span>
                </li>
                <li className="flex items-start gap-1.5">
                  <span className="text-[#1E3A8A] dark:text-[#5B7CFA] font-bold">•</span>
                  <span><strong className="text-[#18181B] dark:text-white">Hỏi bài:</strong> Ghi rõ số câu và mã đề thi để nhận lời giải từ AI và cộng đồng nhanh nhất.</span>
                </li>
              </ul>
            </div>



          </div>

        </div>



        {isModalOpen && (

          <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">

            <div className="bg-white rounded-xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-2xl">

              <div className="flex items-center justify-between border-b border-slate-100 pb-3">

                <h3 className="text-base font-bold text-slate-900">Tạo bài viết chia sẻ mới</h3>

                <button

                  onClick={closePostComposer}

                  className="p-1 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600"

                >

                  <X className="w-5 h-5" />

                </button>

              </div>



              <form noValidate onSubmit={handleCreatePost} className="space-y-4">

                <div>

                  <label htmlFor="community-post-title" className="block text-xs font-bold text-slate-700 mb-1">Tiêu đề bài viết</label>

                  <input

                    type="text"

                    required

                    placeholder="VD: Kinh nghiệm đạt 800+ TOEIC sau 2 tháng..."

                    id="community-post-title"
                    aria-describedby={postValidated && titleRequired ? 'community-post-title-error' : undefined}
                    value={newTitle}

                    onChange={(e) => setNewTitle(e.target.value)}

                    className={`w-full px-3 py-2 text-xs rounded-lg border focus:outline-none focus:ring-2 ${

                      checkProfanity(newTitle).isProfane

                        ? 'border-rose-400 focus:ring-rose-400'

                        : 'border-slate-200 focus:ring-blue-500'

                    }`}

                  />

                  <FieldError id="community-post-title-error" message={postValidated ? titleRequired : null} />
                  {checkProfanity(newTitle).isProfane && (

                    <p className="text-[11px] text-rose-500 pt-1 font-medium flex items-center gap-1">

                      <AlertTriangle className="w-3 h-3 shrink-0" />

                      <span>{checkProfanity(newTitle).warning}</span>

                    </p>

                  )}

                </div>



                <div>

                  <label className="block text-xs font-bold text-slate-700 mb-1">Chuyên mục</label>

                  <select

                    value={newCategory}

                    onChange={(e) => setNewCategory(e.target.value)}

                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"

                  >

                    <option value="Kinh nghiệm thi">Kinh nghiệm thi</option>

                    <option value="Ngữ pháp & Từ vựng">Ngữ pháp & Từ vựng</option>

                    <option value="Luyện nghe">Luyện nghe</option>

                    <option value="Tìm bạn học">Tìm bạn học</option>

                    <option value="Hỏi bài">Hỏi bài</option>

                    

                  </select>

                </div>



                <div>

                  <label htmlFor="community-post-content" className="block text-xs font-bold text-slate-700 mb-1">Nội dung chi tiết</label>

                  <textarea

                    id="community-post-content"
                    aria-describedby={postValidated && contentRequired ? 'community-post-content-error' : undefined}

                    rows={5}

                    required

                    placeholder={attachedQuestion ? 'Bạn muốn hỏi gì về câu này?' : 'Chia sẻ phương pháp, tài liệu hoặc câu hỏi cần giải đáp...'}

                    value={newContent}

                    onChange={(e) => setNewContent(e.target.value)}

                    className={`w-full p-3 text-xs rounded-xl border resize-none focus:outline-none focus:ring-2 ${

                      checkProfanity(newContent).isProfane

                        ? 'border-rose-400 focus:ring-rose-400'

                        : 'border-slate-200 focus:ring-blue-500'

                    }`}

                  />

                  <FieldError id="community-post-content-error" message={postValidated ? contentRequired : null} />
                  {checkProfanity(newContent).isProfane && (

                    <p className="text-[11px] text-rose-500 pt-1 font-medium flex items-center gap-1">

                      <AlertTriangle className="w-3 h-3 shrink-0" />

                      <span>{checkProfanity(newContent).warning}</span>

                    </p>

                  )}

                </div>



                {attachedQuestion && <QuestionAttachment question={attachedQuestion} />}



                {(checkProfanity(newTitle).isProfane || checkProfanity(newContent).isProfane) && (

                  <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs flex items-center gap-2">

                    <AlertTriangle className="w-4 h-4 shrink-0 text-rose-500" />

                    <span>

                      {checkProfanity(newTitle).isProfane

                        ? `Tiêu đề: ${checkProfanity(newTitle).warning}`

                        : `Nội dung: ${checkProfanity(newContent).warning}`}

                    </span>

                  </div>

                )}



                <div className="flex items-center justify-end gap-3 pt-2">

                  <button

                    type="button"

                    onClick={closePostComposer}

                    className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100"

                  >

                    Hủy

                  </button>

                  <button

                    type="submit"

                    disabled={isSubmittingPost || checkProfanity(newTitle).isProfane || checkProfanity(newContent).isProfane}

                    className={`px-3.5 sm:px-5 py-2 rounded-lg text-white text-xs font-bold shadow-xs ${

                      isSubmittingPost || checkProfanity(newTitle).isProfane || checkProfanity(newContent).isProfane

                        ? 'bg-slate-300 cursor-not-allowed'

                        : 'bg-[#1E3A8A] hover:bg-[#172554] cursor-pointer'

                    }`}

                  >

                    {isSubmittingPost ? 'Đang đăng...' : 'Đăng bài ngay'}

                  </button>

                </div>

              </form>

            </div>

          </div>

        )}



        {isCreateGroupOpen && (

          <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">

            <div className="bg-white rounded-xl max-w-md w-full p-6 space-y-4 shadow-2xl">

              <div className="flex items-center justify-between border-b border-slate-100 pb-3">

                <h3 className="text-base font-bold text-slate-900">Tạo nhóm học tập mới</h3>

                <button

                  type="button"

                  onClick={() => setIsCreateGroupOpen(false)}

                  className="p-1 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600"

                >

                  <X className="w-5 h-5" />

                </button>

              </div>



              <form onSubmit={handleCreateGroupSubmit} className="space-y-3.5">

                <div>

                  <label className="block text-xs font-bold text-slate-700 mb-1">Tên nhóm học</label>

                  <input

                    type="text"

                    required

                    placeholder="VD: Chiến binh TOEIC 850+"

                    value={groupFormData.name}

                    onChange={(e) => setGroupFormData({ ...groupFormData, name: e.target.value })}

                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"

                  />

                </div>



                <div>

                  <label className="block text-xs font-bold text-slate-700 mb-1">Mục tiêu điểm</label>

                  <input

                    type="text"

                    placeholder="VD: 700-850+, 900+, v.v."

                    value={groupFormData.target_score}

                    onChange={(e) => setGroupFormData({ ...groupFormData, target_score: e.target.value })}

                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"

                  />

                </div>



                <div>

                  <label className="block text-xs font-bold text-slate-700 mb-1">Lịch học / Hoạt động</label>

                  <input

                    type="text"

                    placeholder="VD: Tối thứ 2, 4, 6 lúc 20:00"

                    value={groupFormData.schedule_info}

                    onChange={(e) => setGroupFormData({ ...groupFormData, schedule_info: e.target.value })}

                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"

                  />

                </div>



                <div>

                  <label className="block text-xs font-bold text-slate-700 mb-1">Mô tả nhóm</label>

                  <textarea

                    rows={3}

                    placeholder="Giới thiệu nội dung ôn tập của nhóm..."

                    value={groupFormData.description}

                    onChange={(e) => setGroupFormData({ ...groupFormData, description: e.target.value })}

                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"

                  />

                </div>



                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">

                  <button

                    type="button"

                    onClick={() => setIsCreateGroupOpen(false)}

                    className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg"

                  >

                    Hủy

                  </button>

                  <button

                    type="submit"

                    disabled={isSubmittingGroup || !groupFormData.name.trim()}

                    className="px-4 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg shadow-xs disabled:opacity-50"

                  >

                    {isSubmittingGroup ? 'Đang tạo...' : 'Tạo nhóm'}

                  </button>

                </div>

              </form>

            </div>

          </div>

        )}

      </div>

    </div>

  );

};

