import { FieldError } from '../components/common/FieldError';
import { isMediaUrl } from '../utils/formValidation';
import { ApiRequestError, requestApi } from '../services/apiRequest';
import React, { useState, useEffect, useRef } from 'react';

import { useSafeTimers } from '../hooks/useSafeTimers';

import {

  Crown,

  DollarSign,

  CreditCard,

  ChevronLeft,

  Key,

  Zap,

  AlertCircle,

  Shield,

  Users,

  Database,

  Sparkles,

  CheckCircle2,

  XCircle,

  Plus,

  RefreshCw,

  Search,

  Check,

  X,

  BookOpen,

  ArrowRight,

  Server,

  Edit2,

  Trash2,

  Clock,

  Compass,

  Eye,

  FileText,

  Save,

  Image as ImageIcon,

  Play,

  Pause,

  LogOut,

  Tag,

  FileUp,

  Download,

  Edit3,

  Cpu,

  Globe,

  ExternalLink,

  Layers,

  MessageSquareHeart,

  LayoutDashboard,

  Bell,

  Menu,

  Sun,

  Moon} from 'lucide-react';

import { api } from '../services/api';
import { clearSwrCache, getSwrCache, setSwrCache } from '../utils/swrCache';

import { AIReviewItem } from '../types';

import { AdminBankingCard } from '../components/AdminBankingCard';

import { AdminCouponsPanel } from '../components/AdminCouponsPanel';

import { AdminAffiliatePanel } from '../components/AdminAffiliatePanel';

import { AdminAdsPanel } from '../components/AdminAdsPanel';

import { AdminFeedbackPanel } from '../components/AdminFeedbackPanel';

import { AdminOnboardingSurveysPanel } from '../components/AdminOnboardingSurveysPanel';

import { useAuth } from '../context/AuthContext';

import { useOptionalSettings } from '../context/SettingsContext';

import { cleanDisplayName } from '../utils/displayName';

import { usePagination } from '../hooks/usePagination';

import { Pagination } from '../components/common/Pagination';

import { useAdminServerPagination } from '../hooks/useAdminServerPagination';

import { AdminControlPanel, controlLabels, ControlModule } from '../components/AdminControlPanel';



interface AdminPageProps {

  onNavigate: (path: string) => void;

}



type AdminTab = 'queue' | 'generator' | 'groups' | 'users' | 'revenue' | 'transactions' | 'banking' | 'gemini' | 'overview' | 'tests' | 'coupons' | 'affiliate' | 'ads' | 'feedbacks' | 'surveys' | 'backup' | Exclude<ControlModule, 'settings'>;

const adminTitles: Record<AdminTab, string> = {
  ...controlLabels,
  dashboard: 'Trung tâm điều hành',
  queue: 'Hàng đợi duyệt AI',
  generator: 'Tạo câu hỏi AI',
  groups: 'Nhóm học',
  users: 'Người dùng & VIP',
  revenue: 'Doanh thu & Duyệt tay',
  transactions: 'Lịch sử giao dịch',
  banking: 'Cấu hình Ngân hàng & VietQR',
  gemini: 'Cấu hình AI & Gemini',
  overview: 'Kho câu hỏi ETS',
  tests: 'Đề thi & Part',
  coupons: 'Mã giảm giá',
  affiliate: 'Đối soát hoa hồng',
  ads: 'Banner & Quảng cáo',
  feedbacks: 'Góp ý & Báo lỗi',
  surveys: 'Khảo sát đầu vào',
  backup: 'Sao lưu (.zip)',
};

const AdminNavigation = React.forwardRef<HTMLElement, React.HTMLAttributes<HTMLElement>>(({ children, ...props }, ref) => {
  return <nav {...props} ref={ref}>{children}</nav>;
});

const SAMPLE_TEST_JSON = {

  meta: {

    name: 'ETS TOEIC 2026 - Test 01 (Mẫu chuẩn ETS)',

    slug: 'ets-2026-test-01',

    test_type: 'lr_full',

    total_questions: 200,

    duration_minutes: 120,

    year: 2026,

    collection_id: 'dautoeic_ets_full',

    overall_audio: 'https://example.com/audio/ets2026_test1_full.mp3',

    is_vip: false,

  },

  passages: [

    {

      id: 'passage_p7_01',

      part: 7,

      passage_type: 'single',

      text: 'Notice: The annual staff development seminar will be held on Friday, October 15, in Conference Room B from 9:00 AM to 3:00 PM. All team members are expected to attend.',

    },

  ],

  questions: [

    {

      part: 1,

      question_number: 1,

      question_text: 'Look at the picture and choose the statement that best describes what you see.',

      options: {

        A: 'A woman is typing on a laptop computer.',

        B: 'A woman is writing in a notebook.',

        C: 'A woman is standing next to a printer.',

        D: 'A woman is looking through the window.',

      },

      correct_answer: 'A',

      explanation: 'Người phụ nữ đang thao tác gõ phím trên máy tính xách tay.',

      image_url: 'https://example.com/images/p1_01.jpg',

      audio_url: 'https://example.com/audio/p1_01.mp3',

    },

    {

      part: 2,

      question_number: 7,

      question_text: 'Where did you leave the project proposal?',

      options: {

        A: "On the manager's desk.",

        B: 'Yes, I submitted it yesterday.',

        C: 'About fifteen pages.',

      },

      correct_answer: 'A',

      explanation: "Câu hỏi bắt đầu bằng 'Where' (ở đâu) cần một câu trả lời chỉ vị trí nơi chốn.",

      audio_url: 'https://example.com/audio/p2_07.mp3',

    },

    {

      part: 5,

      question_number: 101,

      question_text: 'The sales director requested that everyone submit their weekly reports ___ 5:00 PM on Friday.',

      options: {

        A: 'before',

        B: 'during',

        C: 'between',

        D: 'while',

      },

      correct_answer: 'A',

      explanation: "Giới từ chỉ thời hạn trước một mốc giờ cụ thể là 'before' (trước 5:00 PM).",

    },

    {

      part: 7,

      question_number: 147,

      passage_id: 'passage_p7_01',

      question_text: 'Where will the seminar take place?',

      options: {

        A: 'In Conference Room B',

        B: 'In the main cafeteria',

        C: 'At an off-site retreat center',

        D: 'In the reception lobby',

      },

      correct_answer: 'A',

      explanation: "Thông báo chỉ rõ địa điểm: 'in Conference Room B'.",

      passage_text: 'Notice: The annual staff development seminar will be held on Friday, October 15, in Conference Room B from 9:00 AM to 3:00 PM. All team members are expected to attend.',

    },

  ],

};



export const AdminPage: React.FC<AdminPageProps> = ({ onNavigate }) => {

  const { setSafeTimeout } = useSafeTimers();

  const { logout } = useAuth();

  const settingsCtx = useOptionalSettings();

  const [fallbackDark, setFallbackDark] = useState<boolean>(() => {

    if (typeof document === 'undefined') return false;

    return document.documentElement.classList.contains('dark');

  });

  const isDark = settingsCtx ? settingsCtx.settings.theme === 'dark' : fallbackDark;

  const toggleAdminTheme = () => {

    const nextDark = !isDark;

    if (settingsCtx) {

      settingsCtx.updateSettings({ theme: nextDark ? 'dark' : 'light' });

    } else {

      setFallbackDark(nextDark);

      if (typeof document !== 'undefined') {

        document.documentElement.classList.toggle('dark', nextDark);

        document.documentElement.style.colorScheme = nextDark ? 'dark' : 'light';

        document.documentElement.style.backgroundColor = nextDark ? '#090D16' : '#F8FAFC';

      }

      try {

        const raw = localStorage.getItem('toeic_global_app_settings_v1');

        const parsed = raw ? JSON.parse(raw) : {};

        localStorage.setItem('toeic_global_app_settings_v1', JSON.stringify({ ...parsed, theme: nextDark ? 'dark' : 'light' }));

      } catch {}

    }

  };

  const [metrics, setMetrics] = useState<any | null>(() => getSwrCache<any>('admin:metrics'));
  const [pendingFeedbackCount, setPendingFeedbackCount] = useState<number>();

  const [reviewItems, setReviewItems] = useState<AIReviewItem[]>([]);

  const [reviewQueueError, setReviewQueueError] = useState<string | null>(null);

  const [reviewActionError, setReviewActionError] = useState<string | null>(null);

  const [reviewNotice, setReviewNotice] = useState<string | null>(null);

  const [queueAuditLoading, setQueueAuditLoading] = useState(false);

  const [queueAuditError, setQueueAuditError] = useState<string | null>(null);

  const [queueAuditSummary, setQueueAuditSummary] = useState<{
    ai_used?: boolean;
    summary_vi: string;
    provider?: string;
    model?: string;
  } | null>(null);

  const [queueAuditMap, setQueueAuditMap] = useState<Record<number, {
    id: number;
    verdict: 'pass' | 'warning' | 'reject';
    issues: string[];
    suggested_ets_type: string;
    suggested_difficulty: string;
  }>>({});

  const handleRunQueueAudit = async () => {
    if (queueAuditLoading) return;
    const ids = (reviewPagination.paginatedData.length > 0 ? reviewPagination.paginatedData : reviewItems)
      .map((i) => i.id)
      .slice(0, 12);
    if (ids.length === 0) return;
    setQueueAuditLoading(true);
    setQueueAuditError(null);
    try {
      const res = await api.aiAuditReviewQueue({ ids, status: statusFilter });
      const nextMap: Record<number, any> = {};
      (res.results || []).forEach((r) => {
        if (r && r.id) nextMap[r.id] = r;
      });
      setQueueAuditMap((prev) => ({ ...prev, ...nextMap }));
      setQueueAuditSummary({
        ai_used: res.ai_used,
        summary_vi: res.summary_vi,
        provider: res.provider,
        model: res.model,
      });
    } catch (err: any) {
      setQueueAuditError(err?.message || 'Không thể rà soát chất lượng câu hỏi lúc này.');
    } finally {
      setQueueAuditLoading(false);
    }
  };

  const [reviewRefresh, setReviewRefresh] = useState(0);

  const [pendingReviewActions, setPendingReviewActions] = useState<Record<number, boolean>>({});

  const [loading, setLoading] = useState(true);

  const queueRequestId = useRef(0);

  const [statusFilter, setStatusFilter] = useState<string>('all');

  const [activeTab, setActiveTab] = useState<AdminTab>(() => {
    const rawTab = new URLSearchParams(window.location.search).get('tab');
    const tab = rawTab === 'settings' ? 'gemini' : rawTab;
    const allowed = ['queue', 'generator', 'groups', 'users', 'revenue', 'transactions', 'banking', 'gemini', 'overview', 'tests', 'coupons', 'affiliate', 'ads', 'feedbacks', 'surveys', 'backup', ...Object.keys(controlLabels).filter(k => k !== 'settings')];
    return (tab && allowed.includes(tab) ? tab : 'dashboard') as AdminTab;
  });
  const [adminMenuOpen, setAdminMenuOpen] = useState(false);

  const menuRef = useRef<HTMLElement>(null);

  const menuTrigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {

    const url = new URL(window.location.href);

    if (activeTab === 'dashboard') url.searchParams.delete('tab');

    else url.searchParams.set('tab', activeTab);

    window.history.replaceState({}, '', url);

    if (adminMenuOpen) menuTrigger.current?.focus();

    setAdminMenuOpen(false);

  }, [activeTab]);

  useEffect(() => {

    if (!adminMenuOpen) return;

    const focusable = () => Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('button') ?? []);

    focusable()[0]?.focus();

    const keydown = (event: KeyboardEvent) => {

      if (event.key === 'Escape') { setAdminMenuOpen(false); menuTrigger.current?.focus(); }

      if (event.key === 'Tab') {

        const controls = focusable();

        const first = controls[0], last = controls[controls.length - 1];

        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }

        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }

      }

    };

    document.addEventListener('keydown', keydown);

    return () => document.removeEventListener('keydown', keydown);

  }, [adminMenuOpen]);



  const reviewPagination = useAdminServerPagination(reviewItems, 6);





  // Generator form state - bulk supported

  const [genSkill, setGenSkill] = useState('reading');

  const [genTopic, setGenTopic] = useState('Business Contract & Negotiations');

  const [genDifficulty, setGenDifficulty] = useState('650');

  const [genCount, setGenCount] = useState<number>(3);

  const [generatorTab, setGeneratorTab] = useState<'ai' | 'batch_import'>('ai');

  const [batchImportJson, setBatchImportJson] = useState<string>('');

  const [isImportingBatch, setIsImportingBatch] = useState(false);

  const [isGenerating, setIsGenerating] = useState(false);

  const [generatedResult, setGeneratedResult] = useState<any | null>(null);

  const [generatedQuestions, setGeneratedQuestions] = useState<any[]>([]);

  const [selectedGenQuestionIds, setSelectedGenQuestionIds] = useState<number[]>([]);

  const [generatorError, setGeneratorError] = useState<string | null>(null);

  const [generatorNotice, setGeneratorNotice] = useState<string | null>(null);

  const [addingGeneratedQuestion, setAddingGeneratedQuestion] = useState(false);



  // Study Groups Management State

  const [adminGroups, setAdminGroups] = useState<any[]>(() => getSwrCache<any[]>('admin:groups:1:9') || []);

  const groupsPagination = useAdminServerPagination(adminGroups, 9);

  const [loadingGroups, setLoadingGroups] = useState(() => !getSwrCache<any[]>('admin:groups:1:9'));

  const [isGroupModalOpen, setIsGroupModalOpen] = useState(false);

  const [editingGroupId, setEditingGroupId] = useState<number | null>(null);

  const [groupFormData, setGroupFormData] = useState({

    name: '',

    description: '',

    target_score: '500-650+',

    schedule_info: '',

    members_count: 10,

    active_online: 2

  });





  // User & VIP Management State

  const [adminUsers, setAdminUsers] = useState<any[]>([]);

  const [loadingUsers, setLoadingUsers] = useState<boolean>(() => new URLSearchParams(window.location.search).get('tab') === 'users');

  const [hasLoadedUsers, setHasLoadedUsers] = useState<boolean>(false);

  const usersRequestId = useRef(0);

  const groupsRequestId = useRef(0);

  const revenueRequestId = useRef(0);

  const [usersError, setUsersError] = useState('');

  const [userSearch, setUserSearch] = useState('');

  const [userRoleFilter, setUserRoleFilter] = useState<'all' | 'student' | 'vip' | 'admin'>('all');

  const [userActiveFilter, setUserActiveFilter] = useState<'all' | 'active' | 'inactive'>('all');

  const [userSort, setUserSort] = useState<'newest' | 'oldest' | 'name' | 'email'>('newest');

  const [userPage, setUserPage] = useState(1);

  const [totalUsersCount, setTotalUsersCount] = useState(0);

  const [userRoleCounts, setUserRoleCounts] = useState<Record<string, number>>({});

  const USER_PAGE_SIZE = 12;

  const totalUserPages = Math.max(1, Math.ceil(totalUsersCount / USER_PAGE_SIZE));

  const [userActionToast, setUserActionToast] = useState<string | null>(null);

  // User Edit & Create Modal State

  const [editingUser, setEditingUser] = useState<any | null>(null);

  const [isEditUserModalOpen, setIsEditUserModalOpen] = useState(false);

  const [isCreateUserModalOpen, setIsCreateUserModalOpen] = useState(false);

  const [userEditForm, setUserEditForm] = useState({

    full_name: '',

    role: 'student',

    target_score: 650,

    is_active: true,

    password: ''

  });

  const [newUserForm, setNewUserForm] = useState({

    email: '',

    full_name: '',

    role: 'student',

    target_score: 650,

    password: ''

  });

  const [isSavingUser, setIsSavingUser] = useState(false);
  const userMutation = useRef(false);



  const handleOpenEditUser = (u: any) => {

    setEditingUser(u);

    setUserEditForm({

      full_name: u.full_name || '',

      role: u.role || 'student',

      target_score: u.target_score || 650,

      is_active: u.is_active !== false,

      password: ''

    });

    setIsEditUserModalOpen(true);

  };



  const handleSaveUserEdit = async (e: React.FormEvent) => {

    e.preventDefault();
    if (userMutation.current) return;

    if (!editingUser) return;

    try {

      userMutation.current = true;
      setIsSavingUser(true);

      const res = await api.updateAdminUser(editingUser.id, userEditForm);

      setUserActionToast(res?.message || 'Đã cập nhật thông tin người dùng thành công!');

      setIsEditUserModalOpen(false);

      loadAdminUsers(userPage, userSearch);

      setSafeTimeout(() => setUserActionToast(null), 3500);

    } catch (err: any) {

      alert(err?.message || 'Lỗi khi cập nhật người dùng');

    } finally {

      userMutation.current = false;
      setIsSavingUser(false);

    }

  };



  const handleCreateUserSubmit = async (e: React.FormEvent) => {

    e.preventDefault();
    if (userMutation.current) return;

    try {

      userMutation.current = true;
      setIsSavingUser(true);

      const res = await api.createAdminUser(newUserForm);

      setUserActionToast(res?.message || 'Đã tạo tài khoản học viên mới thành công!');

      setIsCreateUserModalOpen(false);

      setNewUserForm({

        email: '',

        full_name: '',

        role: 'student',

        target_score: 650,

        password: ''

      });

      loadAdminUsers(1, userSearch);

      setSafeTimeout(() => setUserActionToast(null), 3500);

    } catch (err: any) {

      alert(err?.message || 'Lỗi khi tạo người dùng');

    } finally {

      userMutation.current = false;
      setIsSavingUser(false);

    }

  };



  const handleToggleUserStatus = async (userId: number, currentActive: boolean) => {

    if (!window.confirm(currentActive

      ? `Vô hiệu hóa tài khoản #${userId}? Người dùng sẽ bị chặn truy cập và các phiên hiện tại bị thu hồi.`

      : `Kích hoạt lại tài khoản #${userId}? Người dùng sẽ có thể đăng nhập trở lại.`)) return;

    try {

      await api.toggleUserStatus(userId, !currentActive);

      setUserActionToast(`Đã ${!currentActive ? 'mở khóa' : 'tạm khóa'} tài khoản người dùng!`);

      loadAdminUsers(userPage, userSearch);

      setSafeTimeout(() => setUserActionToast(null), 3000);

    } catch (err: any) {

      alert(err?.message || 'Lỗi khi đổi trạng thái');

    }

  };



  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string | null>(null);

  const audioPreviewRef = React.useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    return () => {
      if (audioPreviewRef.current) {
        audioPreviewRef.current.onended = null;
        audioPreviewRef.current.pause();
        audioPreviewRef.current = null;
      }
    };
  }, []);



  const handleToggleAudioPreview = (url: string) => {

    if (!url) return;

    if (audioPreviewUrl === url && audioPreviewRef.current && !audioPreviewRef.current.paused) {

      audioPreviewRef.current.pause();

      setAudioPreviewUrl(null);

    } else {

      if (audioPreviewRef.current) {

        audioPreviewRef.current.pause();

      }

      try {

        const audio = new Audio(url);

        audioPreviewRef.current = audio;

        setAudioPreviewUrl(url);

        audio.play().catch(() => setAudioPreviewUrl(null));

        audio.onended = () => setAudioPreviewUrl(null);

      } catch {

        setAudioPreviewUrl(null);

      }

    }

  };









  // ========== CRUD Test & Question State ==========

  const [adminTests, setAdminTests] = useState<any[]>([]);

  const TEST_PAGE_SIZE = 15;

  const QUESTION_PAGE_SIZE = 20;

  const POOL_PAGE_SIZE = 20;

  const [loadingTests, setLoadingTests] = useState<boolean>(() => new URLSearchParams(window.location.search).get('tab') === 'tests');

  const [hasLoadedTests, setHasLoadedTests] = useState<boolean>(false);

  const [testsPage, setTestsPage] = useState(1);

  const [testsTotalCount, setTestsTotalCount] = useState(0);

  const [testsSearch, setTestsSearch] = useState('');

  const [testsTypeFilter, setTestsTypeFilter] = useState('all');

  const [testsStatusFilter, setTestsStatusFilter] = useState('all');

  const [testsStats, setTestsStats] = useState<{ total: number; active_mock: number; practice_only: number; audio_pending: number; missing_file: number } | null>(null);

  const [testActionToast, setTestActionToast] = useState<string | null>(null);

  const [isTestModalOpen, setIsTestModalOpen] = useState(false);

  const [editingTestId, setEditingTestId] = useState<string | null>(null);

  const [testForm, setTestForm] = useState({ name: '', slug: '', collection_id: 'dautoeic_ets_full', test_type: 'lr_full', total_questions: 200, duration_minutes: 120, year: 2026, overall_audio: '', is_vip: false });

  const [isSavingTest, setIsSavingTest] = useState(false);
  const savingTest = useRef(false);
  const [testValidated, setTestValidated] = useState(false);

  const [testImport, setTestImport] = useState<{ fileName: string; content: { questions: unknown[] } } | null>(null);

  const [testImportInvalid, setTestImportInvalid] = useState(false);

  const [testFormError, setTestFormError] = useState('');

  const [viewingTestId, setViewingTestId] = useState<string | null>(null);

  const [viewingTestMeta, setViewingTestMeta] = useState<any>(null);

  const [testQuestions, setTestQuestions] = useState<any[]>([]);

  const [loadingQuestions, setLoadingQuestions] = useState(false);

  const [questionsPage, setQuestionsPage] = useState(1);

  const [questionsTotal, setQuestionsTotal] = useState(0);

  const [questionsSearch, setQuestionsSearch] = useState('');

  const [questionsPartFilter, setQuestionsPartFilter] = useState<number | undefined>(undefined);

  const [isQuestionModalOpen, setIsQuestionModalOpen] = useState(false);

  const [editingQuestionIdx, setEditingQuestionIdx] = useState<string | null>(null);

  const [questionForm, setQuestionForm] = useState({ question_number: 1, part: 1, question_text: '', option_a: '', option_b: '', option_c: '', option_d: '', correct_answer: 'A', explanation: '', audio_url: '', image_url: '', passage_text: '', transcript: '' });

  const [isSavingQuestion, setIsSavingQuestion] = useState(false);



  const loadAdminTestsList = async (p = 1, search = testsSearch, statusFilter = testsStatusFilter, typeFilter = testsTypeFilter) => {

    try {

      setLoadingTests(true);

      const res = await api.adminGetTests({

        search,

        test_type: typeFilter !== 'all' ? typeFilter : undefined,

        status: statusFilter !== 'all' ? statusFilter : undefined,

        page: p,

        limit: TEST_PAGE_SIZE

      });

      setAdminTests(res.tests || []);

      setTestsTotalCount(res.total || 0);

      setTestsPage(p);

      if (res.stats) {

        setTestsStats(res.stats);

      }

    } catch (err: any) {

      console.error('Load tests error:', err);

    } finally {

      setLoadingTests(false);

      setHasLoadedTests(true);

    }

  };

  const testsSearchMountedRef = useRef(false);

  useEffect(() => {

    if (!testsSearchMountedRef.current) {

      testsSearchMountedRef.current = true;

      return;

    }

    if (activeTab !== 'tests') return;

    const timer = window.setTimeout(() => {

      void loadAdminTestsList(1, testsSearch);

    }, 300);

    return () => window.clearTimeout(timer);

  }, [testsSearch]);

  const handleOpenCreateTest = () => { setEditingTestId(null); setTestImport(null); setTestImportInvalid(false); setTestFormError(''); setTestValidated(false); setTestForm({ name: '', slug: '', collection_id: 'dautoeic_ets_full', test_type: 'lr_full', total_questions: 200, duration_minutes: 120, year: 2026, overall_audio: '', is_vip: false }); setIsTestModalOpen(true); };

  const handleOpenEditTest = (test: any) => { setTestFormError(''); setEditingTestId(test.id || test.test_id); setTestForm({ name: test.name || '', slug: test.slug || '', collection_id: test.collection_id || 'dautoeic_ets_full', test_type: test.test_type || 'lr_full', total_questions: test.total_questions || 200, duration_minutes: test.duration_minutes || 120, year: test.year || 2026, overall_audio: test.overall_audio || '', is_vip: test.is_vip || false }); setIsTestModalOpen(true); };

  const handleTestImport = async (file?: File) => {

    setTestImport(null);

    setTestImportInvalid(false);

    setTestFormError('');

    if (!file) return;

    setIsSavingTest(true);

    try {

      if (file.size > 5 * 1024 * 1024) throw new Error('Tệp đề vượt quá 5 MB.');

      let content;

      try {

        content = JSON.parse(await file.text());

      } catch {

        throw new Error('Tệp đề phải có định dạng JSON hợp lệ.');

      }

      if (!Array.isArray(content?.questions) || content.questions.length < 1 || content.questions.length > 200) {

        throw new Error('Tệp đề cần có từ 1 đến 200 câu trong mảng questions.');

      }

      setTestImport({ fileName: file.name, content });

      const metaName = typeof content.meta?.name === 'string' && content.meta.name.trim()

        ? content.meta.name.trim()

        : file.name.replace(/\.json$/i, '');

      const metaSlug = typeof content.meta?.slug === 'string' && content.meta.slug.trim()

        ? content.meta.slug.trim()

        : metaName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

      const metaType = typeof content.meta?.test_type === 'string' ? content.meta.test_type : undefined;

      const metaYear = typeof content.meta?.year === 'number' ? content.meta.year : undefined;

      const metaDuration = typeof content.meta?.duration_minutes === 'number' ? content.meta.duration_minutes : undefined;

      const metaAudio = typeof content.meta?.overall_audio === 'string' ? content.meta.overall_audio : undefined;

      const metaVip = typeof content.meta?.is_vip === 'boolean' ? content.meta.is_vip : undefined;

      const metaCollection = typeof content.meta?.collection_id === 'string' ? content.meta.collection_id : undefined;



      setTestForm((current) => ({

        ...current,

        name: current.name.trim() ? current.name : metaName,

        slug: current.slug.trim() ? current.slug : metaSlug,

        test_type: metaType || (content.questions.length === 100 ? 'listening' : current.test_type),

        total_questions: content.questions.length,

        duration_minutes: metaDuration || (content.questions.length === 100 ? 45 : current.duration_minutes),

        year: metaYear || current.year,

        overall_audio: metaAudio !== undefined ? metaAudio : current.overall_audio,

        is_vip: metaVip !== undefined ? metaVip : current.is_vip,

        collection_id: metaCollection || current.collection_id,

      }));

    } catch (error) {

      setTestImportInvalid(true);

      setTestFormError(error instanceof Error ? error.message : 'Không đọc được tệp đề.');

    } finally {

      setIsSavingTest(false);

    }

  };

  const testFieldErrors = {
    name: !testForm.name.trim() ? 'Nhập tên đề thi.' : null,
    slug: testForm.slug.trim() && !/^[a-z0-9_-]+$/i.test(testForm.slug.trim()) ? 'Slug chỉ gồm chữ, số, dấu gạch ngang hoặc gạch dưới.' : null,
    total: !testImport && !(Number.isInteger(testForm.total_questions) && testForm.total_questions > 0) ? 'Nhập số câu lớn hơn 0.' : null,
    duration: !(Number.isInteger(testForm.duration_minutes) && testForm.duration_minutes > 0) ? 'Nhập số phút lớn hơn 0.' : null,
    audio: testForm.overall_audio.trim() && !isMediaUrl(testForm.overall_audio.trim()) ? 'Nhập link HTTP(S) hoặc đường dẫn media.' : null,
  };
  const handleSaveTest = async (e: React.FormEvent) => {

    e.preventDefault();

    if (savingTest.current || isSavingTest || (!editingTestId && testImportInvalid)) return;

    setTestFormError('');

    setTestValidated(true);
    if (Object.values(testFieldErrors).some(Boolean)) return;
    savingTest.current = true;

    try {

      setIsSavingTest(true);

      if (editingTestId) {

        await api.adminUpdateTest(editingTestId, testForm);

        setTestActionToast('Đã cập nhật đề thi.');

      } else {

        const { test } = await api.adminCreateTest(testImport ? { ...testForm, content: testImport.content } : testForm);

        setActiveTab('tests');

        setTestActionToast(testImport ? `Đã tạo đề với ${test.total_questions} câu.` : 'Đã tạo đề. Bạn có thể thêm câu hỏi ngay.');

        void handleViewTestQuestions(test.id);

      }

      setIsTestModalOpen(false);

      void loadAdminTestsList(testsPage, testsSearch);

      setSafeTimeout(() => setTestActionToast(null), 3500);

    } catch (error) {

      setTestFormError(error instanceof Error ? error.message : 'Không lưu được đề thi.');

    } finally {

      savingTest.current = false;
      setIsSavingTest(false);

    }

  };

  const handleDeleteTest = async (testId: string, testName: string) => { if (!confirm('Ban co chac muon XOA de thi "' + testName + '"?')) return; try { await api.adminDeleteTest(testId); setTestActionToast('Da xoa de thi thanh cong!'); loadAdminTestsList(testsPage, testsSearch); setSafeTimeout(() => setTestActionToast(null), 3500); } catch (err: any) { alert(err?.message || 'Loi khi xoa de thi'); } };

  const handleViewTestQuestions = async (testId: string) => { setViewingTestId(testId); setViewingTestMeta(null); setTestQuestions([]); setQuestionsTotal(0); setQuestionsPage(1); setQuestionsSearch(''); setQuestionsPartFilter(undefined); await loadTestQuestions(testId, 1, ''); };

  const loadTestQuestions = async (testId: string, p = 1, search = questionsSearch, part?: number) => { try { setLoadingQuestions(true); const res = await api.adminGetTestQuestions(testId, { search, part, page: p, limit: QUESTION_PAGE_SIZE }); setTestQuestions(res.questions || []); setQuestionsTotal(res.filtered_total ?? res.total_questions ?? 0); setViewingTestMeta(res.test_meta || null); setQuestionsPage(p); } catch (err: any) { console.error('Load questions error:', err); } finally { setLoadingQuestions(false); } };

  const handleOpenAddQuestion = () => { setEditingQuestionIdx(null); setQuestionForm({ question_number: (testQuestions.length > 0 ? Math.max(...testQuestions.map((q: any) => q.question_number || 0)) + 1 : 1), part: 1, question_text: '', option_a: '', option_b: '', option_c: '', option_d: '', correct_answer: 'A', explanation: '', audio_url: '', image_url: '', passage_text: '', transcript: '' }); setIsQuestionModalOpen(true); };

  const handleOpenEditQuestion = (q: any) => { setEditingQuestionIdx(String(q.id || q.question_number)); setQuestionForm({ question_number: q.question_number || 1, part: q.part || 1, question_text: q.question_text || '', option_a: q.option_a || q.options?.A || '', option_b: q.option_b || q.options?.B || '', option_c: q.option_c || q.options?.C || '', option_d: q.option_d || q.options?.D || '', correct_answer: q.correct_answer || 'A', explanation: q.explanation || '', audio_url: q.audio_url || '', image_url: q.image_url || '', passage_text: q.passage_text || '', transcript: q.transcript || '' }); setIsQuestionModalOpen(true); };

  const handleSaveQuestion = async (e: React.FormEvent) => { e.preventDefault(); if (!viewingTestId) return; try { setIsSavingQuestion(true); if (editingQuestionIdx) { await api.adminUpdateTestQuestion(viewingTestId, editingQuestionIdx, questionForm); setTestActionToast('Cap nhat cau hoi thanh cong!'); } else { await api.adminAddTestQuestion(viewingTestId, questionForm); setTestActionToast('Them cau hoi moi thanh cong!'); } setIsQuestionModalOpen(false); loadTestQuestions(viewingTestId, questionsPage, questionsSearch, questionsPartFilter); setSafeTimeout(() => setTestActionToast(null), 3500); } catch (err: any) { alert(err?.message || 'Loi khi luu cau hoi'); } finally { setIsSavingQuestion(false); } };

  const handleDeleteQuestion = async (qIdx: string) => { if (!viewingTestId) return; if (!confirm('Ban co chac muon xoa cau hoi nay?')) return; try { await api.adminDeleteTestQuestion(viewingTestId, qIdx); setTestActionToast('Da xoa cau hoi thanh cong!'); loadTestQuestions(viewingTestId, questionsPage, questionsSearch, questionsPartFilter); setSafeTimeout(() => setTestActionToast(null), 3500); } catch (err: any) { alert(err?.message || 'Loi khi xoa cau hoi'); } };





  // ========== CRUD Kho cau hoi tong (Pool) ==========

  const [poolStats, setPoolStats] = useState<any>(() => getSwrCache<any>('admin:pool:stats'));

  const [poolQuestions, setPoolQuestions] = useState<any[]>([]);

  const [loadingPool, setLoadingPool] = useState(false);

  const [poolPage, setPoolPage] = useState(1);

  const [poolTotal, setPoolTotal] = useState(0);

  const [poolPartFilter, setPoolPartFilter] = useState<number | undefined>(undefined);

  const [poolSearch, setPoolSearch] = useState('');

  const [poolToast, setPoolToast] = useState<string | null>(null);

  const [isPoolModalOpen, setIsPoolModalOpen] = useState(false);

  const [editingPoolQId, setEditingPoolQId] = useState<string | null>(null);

  const [poolForm, setPoolForm] = useState({ part: 5, question_number: 0, question_text: '', option_a: '', option_b: '', option_c: '', option_d: '', correct_answer: 'A', explanation_vi: '', audio_url: '', image_url: '', passage_text: '', transcript: '', difficulty_level: 2, topic: '', test_id: 'pool' });

  const [isSavingPool, setIsSavingPool] = useState(false);

  const [poolViewMode, setPoolViewMode] = useState<'stats' | 'list'>('stats');
  const [loadingPoolStats, setLoadingPoolStats] = useState<boolean>(() => !getSwrCache<any>('admin:pool:stats'));
  const [backupDownloading, setBackupDownloading] = useState<boolean>(false);
  const [backupError, setBackupError] = useState<string | null>(null);
  const handleDownloadBackup = async () => {
    if (backupDownloading) return;
    try {
      setBackupDownloading(true);
      setBackupError(null);
      const blob = await requestApi<Blob>('/admin/system/backup-archive', { credentials: 'include' }, 'blob');
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `toeic_platform_backup_${new Date().toISOString().slice(0, 10)}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        setBackupError(error instanceof ApiRequestError ? error.message : 'Không thể tải bản sao lưu. Vui lòng thử lại.');
      }
    } finally {
      setBackupDownloading(false);
    }
  };



  const loadPoolStats = async () => {
    const cached = getSwrCache<any>('admin:pool:stats');
    try {
      if (!cached) setLoadingPoolStats(true);
      const res = await api.getAdminQuestionStats();
      if (res) {
        setPoolStats(res);
        setSwrCache('admin:pool:stats', res);
      }
    } catch (err) {
      console.error('Pool stats error:', err);
    } finally {
      setLoadingPoolStats(false);
    }
  };
  const loadPoolQuestions = async (p = 1, part?: number, search = poolSearch) => {

    try {

      setLoadingPool(true);

      const res = await api.getAdminPoolQuestions({ part, search, page: p, limit: 20 });

      setPoolQuestions(res.questions || []);

      setPoolTotal(res.total || 0);

      setPoolPage(p);

    } catch (err: any) { console.error('Pool load error:', err); }

    finally { setLoadingPool(false); }

  };



  const handlePoolPartClick = (partNum: number) => {

    setPoolPartFilter(partNum);

    setPoolViewMode('list');

    loadPoolQuestions(1, partNum, '');

  };



  const handlePoolBackToStats = () => {

    setPoolViewMode('stats');

    setPoolPartFilter(undefined);

    setPoolSearch('');

    loadPoolStats();

  };



  const handleOpenCreatePoolQ = () => {

    setEditingPoolQId(null);

    setPoolForm({

      part: poolPartFilter || 5,

      question_number: 0,

      question_text: '',

      option_a: '',

      option_b: '',

      option_c: '',

      option_d: '',

      correct_answer: 'A',

      explanation_vi: '',

      audio_url: '',

      image_url: '',

      passage_text: '',

      transcript: '',

      difficulty_level: 2,

      topic: '',

      test_id: viewingTestId || (activeTab === 'tests' && adminTests.length > 0 ? (adminTests[0].id || adminTests[0].test_id || 'pool') : 'pool'),

    });

    setIsPoolModalOpen(true);

  };



  const handleOpenEditPoolQ = (q: any) => {

    setEditingPoolQId(q.id);

    setPoolForm({

      part: q.part || 5, question_number: q.question_number || 1,

      question_text: q.question_text || '', option_a: q.option_a || '', option_b: q.option_b || '',

      option_c: q.option_c || '', option_d: q.option_d || '', correct_answer: q.correct_answer || 'A',

      explanation_vi: q.explanation_vi || '', audio_url: q.audio_url || '', image_url: q.image_url || '',

      passage_text: q.passage_text || '', transcript: q.transcript || '',

      difficulty_level: q.difficulty_level || 2, topic: q.topic || '', test_id: q.test_id || 'pool'

    });

    setIsPoolModalOpen(true);

  };



  const handleSavePoolQ = async (e: React.FormEvent) => {

    e.preventDefault();

    try {

      setIsSavingPool(true);

      if (poolForm.test_id && poolForm.test_id !== 'pool') {

        if (editingPoolQId) {

          await api.adminUpdateTestQuestion(poolForm.test_id, editingPoolQId, {

            part: poolForm.part,

            question_number: poolForm.question_number || 1,

            question_text: poolForm.question_text,

            option_a: poolForm.option_a,

            option_b: poolForm.option_b,

            option_c: poolForm.option_c,

            option_d: poolForm.option_d,

            correct_answer: poolForm.correct_answer,

            explanation: poolForm.explanation_vi,

            audio_url: poolForm.audio_url,

            image_url: poolForm.image_url,

            passage_text: poolForm.passage_text,

            transcript: poolForm.transcript

          });

          setTestActionToast('Cập nhật câu hỏi vào đề thi thành công!');

        } else {

          await api.adminAddTestQuestion(poolForm.test_id, {

            part: poolForm.part,

            question_number: poolForm.question_number || undefined,

            question_text: poolForm.question_text,

            option_a: poolForm.option_a,

            option_b: poolForm.option_b,

            option_c: poolForm.option_c,

            option_d: poolForm.option_d,

            correct_answer: poolForm.correct_answer,

            explanation: poolForm.explanation_vi,

            audio_url: poolForm.audio_url,

            image_url: poolForm.image_url,

            passage_text: poolForm.passage_text,

            transcript: poolForm.transcript

          });

          setTestActionToast('Đã thêm câu hỏi vào đề thi thành công!');

        }

      } else {

        if (editingPoolQId) {

          await api.updateAdminPoolQuestion(editingPoolQId, poolForm);

          setPoolToast('Cập nhật câu hỏi thành công!');

          setTestActionToast('Cập nhật câu hỏi thành công!');

        } else {

          await api.createAdminPoolQuestion(poolForm);

          setPoolToast('Thêm câu hỏi mới thành công!');

          setTestActionToast('Thêm câu hỏi mới thành công!');

        }

      }

      setIsPoolModalOpen(false);

      loadPoolQuestions(poolPage, poolPartFilter, poolSearch);

      loadPoolStats();

      if (activeTab === 'tests') {

        loadAdminTestsList(testsPage, testsSearch);

        if (viewingTestId) {

          loadTestQuestions(viewingTestId, questionsPage, questionsSearch, questionsPartFilter);

        }

      }

      setSafeTimeout(() => {

        setPoolToast(null);

        setTestActionToast(null);

      }, 3500);

    } catch (err: any) { alert(err?.message || 'Lỗi khi lưu câu hỏi'); }

    finally { setIsSavingPool(false); }

  };



  const handleDeletePoolQ = async (qId: string) => {

    if (!confirm('Xóa câu hỏi này khỏi kho?')) return;

    try {

      await api.deleteAdminPoolQuestion(qId);

      setPoolToast('Đã xóa câu hỏi thành công!');

      loadPoolQuestions(poolPage, poolPartFilter, poolSearch);

      loadPoolStats();

      setSafeTimeout(() => setPoolToast(null), 3500);

    } catch (err: any) { alert(err?.message || 'Lỗi khi xóa'); }

  };



  // VIP Revenue State

  const [revenueStats, setRevenueStats] = useState<any | null>(() => getSwrCache<any>('admin:revenue:1:12'));

  const [loadingRevenue, setLoadingRevenue] = useState(() => !getSwrCache<any>('admin:revenue:1:12'));

  const [revenueError, setRevenueError] = useState('');

  const ordersPagination = useAdminServerPagination<any>(revenueStats?.recent_orders ?? [], 12);



  const loadAdminUsers = async (p = 1, search = userSearch, role = userRoleFilter, active = userActiveFilter, sort = userSort) => {

    const requestId = ++usersRequestId.current;

    try {

      setLoadingUsers(true);

      setUsersError('');

      const res = await api.getAdminUsers({ page: p, limit: USER_PAGE_SIZE, role: role === 'all' ? undefined : role, search: search.trim() || undefined, active: active === 'all' ? undefined : active === 'active', sort });

      if (requestId !== usersRequestId.current) return;

      if (res && res.users) {

        setAdminUsers(res.users);

        setTotalUsersCount(res.total ?? res.users.length);

        setUserRoleCounts(res.role_counts ?? {});

        setUserPage(p);

      }

    } catch {

      if (requestId === usersRequestId.current) setUsersError('Không tải được danh sách người dùng. Vui lòng thử lại.');

    } finally {

      if (requestId === usersRequestId.current) {

        setLoadingUsers(false);

        setHasLoadedUsers(true);

      }

    }

  };



  const handleToggleVip = async (userId: number) => {

    if (!window.confirm(`Xác nhận thay đổi quyền VIP của tài khoản #${userId}? Thao tác này ảnh hưởng quyền sử dụng tính năng của học viên.`)) return;

    try {

      const res = await api.toggleUserVip(userId);

      setUserActionToast(res?.message || 'Đã cập nhật trạng thái VIP');

      loadAdminUsers(userPage, userSearch);

      setSafeTimeout(() => setUserActionToast(null), 3000);

    } catch (err: any) {

      alert(err.message || 'Lỗi khi cập nhật gói VIP');

    }

  };



  const _handleRoleChange = async (userId: number, newRole: string) => {

    try {

      await api.updateUserRole(userId, newRole);

      setUserActionToast(`Đã chuyển vai trò người dùng thành ${newRole}`);

      loadAdminUsers(userPage, userSearch);

      setSafeTimeout(() => setUserActionToast(null), 3000);

    } catch (err: any) {

      alert(err.message || 'Lỗi khi cập nhật vai trò');

    }

  };



  const loadAdminRevenue = async () => {
    const requestId = ++revenueRequestId.current;
    const cacheKey = `admin:revenue:${ordersPagination.currentPage}:${ordersPagination.pageSize}`;
    const cached = getSwrCache<any>(cacheKey);
    if (cached) {
      setRevenueStats(cached);
      ordersPagination.setTotal(cached.total_orders ?? cached.recent_orders?.length ?? 0);
      setRevenueError('');
      setLoadingRevenue(false);
    } else {
      setLoadingRevenue(true);
      setRevenueError('');
    }
    try {
      const res = await api.getAdminRevenue(ordersPagination.currentPage, ordersPagination.pageSize);
      if (requestId !== revenueRequestId.current) return;
      setRevenueStats(res);
      setSwrCache(cacheKey, res);
      ordersPagination.setTotal(res.total_orders ?? res.recent_orders?.length ?? 0);
    } catch (err) {
      console.warn('Failed to load revenue metrics:', err);
      if (requestId === revenueRequestId.current && !cached && !revenueStats) {
        setRevenueError('Không tải được số liệu doanh thu. Vui lòng thử lại.');
      }
    } finally {
      if (requestId === revenueRequestId.current) setLoadingRevenue(false);
    }
  };



  const approvingOrders = useRef(new Set<number>());
  const [pendingOrders, setPendingOrders] = useState<number[]>([]);
  const [approvalError, setApprovalError] = useState<{ orderId: number; message: string; alreadySettled: boolean } | null>(null);
  const handleApprovePayment = async (orderId: number) => {
    if (approvingOrders.current.has(orderId)) return;

    if (!window.confirm(`Xác nhận duyệt thanh toán thủ công cho đơn hàng #${orderId}? Tài khoản học viên sẽ được kích hoạt VIP Pro ngay.`)) {

      return;

    }

    try {

      approvingOrders.current.add(orderId);
      setApprovalError(null);
      setPendingOrders((orders) => [...orders, orderId]);
      await api.adminApprovePayment(orderId);
      clearSwrCache('admin:revenue:');
      clearSwrCache('admin:control:dashboard:');
      clearSwrCache('admin:banking:stats');

      await loadAdminRevenue();

    } catch (err: any) {

      setApprovalError({
        orderId,
        message: err?.message || 'Không thể duyệt đơn hàng. Vui lòng thử lại.',
        alreadySettled: err?.status === 409,
      });
      if (err?.status === 409) await loadAdminRevenue();

    } finally {
      approvingOrders.current.delete(orderId);
      setPendingOrders((orders) => orders.filter((id) => id !== orderId));
    }

  };



  // Gemini AI Key Management State

  const [geminiKeys, setGeminiKeys] = useState<any[]>([]);

  const _keysPagination = usePagination({ data: geminiKeys, initialPageSize: 12 });

  const [geminiInput, setGeminiInput] = useState('');

  const [editingGeminiKeyId, setEditingGeminiKeyId] = useState<number | null>(null);

  const [_loadingGeminiKeys, setLoadingGeminiKeys] = useState(false);

  const [savingGeminiKey, setSavingGeminiKey] = useState(false);

  const [testingGeminiKey, setTestingGeminiKey] = useState(false);

  const [geminiTestResult, setGeminiTestResult] = useState<any | null>(null);

  const [activeModels, setActiveModels] = useState<string[]>(['gemini-3.1-flash-lite', 'gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-3.8-flash', 'gemini-flash-latest']);

  const [geminiSaveMessage, setGeminiSaveMessage] = useState<string | null>(null);

  const [selectedPrimaryModel, setSelectedPrimaryModel] = useState<string>('gemini-3.1-flash-lite');

  const [_savingModels, setSavingModels] = useState<boolean>(false);



  // Multi-Provider AI State (Gemini, Groq, OpenRouter, Cerebras)

  const [selectedAIProvider, setSelectedAIProvider] = useState<string>('gemini');

  const [aiProvidersData, setAiProvidersData] = useState<any>(null);

  const [_loadingAIProviders, setLoadingAIProviders] = useState<boolean>(false);

  const [providerKeyInputs, setProviderKeyInputs] = useState<Record<string, string>>({

    gemini: '',

    groq: '',

    openrouter: '',

    cerebras: '',

  });

  const [testingProvider, setTestingProvider] = useState<Record<string, boolean>>({});

  const [providerTestResults, setProviderTestResults] = useState<Record<string, any>>({});

  const [savingAISettings, setSavingAISettings] = useState<boolean>(false);



  const loadAIProviders = async () => {

    try {

      setLoadingAIProviders(true);

      const res = await api.getAdminAIProviders();

      if (res && res.providers) {

        setAiProvidersData(res);

        if (res.providers.gemini && res.providers.gemini.keys) {

          setGeminiKeys(res.providers.gemini.keys);

        }

        if (res.primary_provider && res.providers[res.primary_provider]) {

          setSelectedPrimaryModel(res.providers[res.primary_provider].active_model || 'gemini-2.0-flash');

        }

      }

    } catch (err) {

      console.warn('Could not load AI providers data', err);

    } finally {

      setLoadingAIProviders(false);

    }

  };



  const handleAddProviderKey = async (provider: string) => {

    const key = (providerKeyInputs[provider] || '').trim();

    if (!key) return;

    try {

      setSavingGeminiKey(true);

      const res = await api.addAdminAIProviderKey(provider, key);

      setProviderKeyInputs((prev) => ({ ...prev, [provider]: '' }));

      setGeminiSaveMessage(res?.message || `Đã thêm API key cho ${provider.toUpperCase()} thành công!`);

      await loadAIProviders();

      setSafeTimeout(() => setGeminiSaveMessage(null), 4000);

    } catch (err: any) {

      alert(err?.message || `Lỗi khi lưu key cho ${provider}`);

    } finally {

      setSavingGeminiKey(false);

    }

  };



  const handleDeleteProviderKey = async (provider: string, keyId: string | number) => {

    if (!window.confirm(`Bạn có chắc chắn muốn xóa API key này khỏi pool ${provider.toUpperCase()}?`)) return;

    try {

      setLoadingAIProviders(true);

      await api.deleteAdminAIProviderKey(provider, keyId);

      await loadAIProviders();

    } catch (err: any) {

      alert(err?.message || 'Không thể xóa key');

    } finally {

      setLoadingAIProviders(false);

    }

  };



  const handleTestProvider = async (provider: string, keyId?: number) => {

    try {

      setTestingProvider((prev) => ({ ...prev, [provider]: true }));

      setProviderTestResults((prev) => ({ ...prev, [provider]: null }));

      const res = await api.testAdminAIProvider(provider, undefined, keyId);

      setProviderTestResults((prev) => ({ ...prev, [provider]: res }));

      await loadAIProviders();

    } catch (err: any) {

      setProviderTestResults((prev) => ({

        ...prev,

        [provider]: { success: false, error: err?.message || `Lỗi kiểm tra ${provider}` },

      }));

    } finally {

      setTestingProvider((prev) => ({ ...prev, [provider]: false }));

    }

  };



  const handleSetPrimaryProvider = async (provider: string) => {

    try {

      setSavingAISettings(true);

      const res = await api.updateAdminAISettings({ primary_provider: provider });

      setAiProvidersData(res);

      setGeminiSaveMessage(`Đã đặt ${provider.toUpperCase()} làm Nhà cung cấp AI chính (Ưu tiên số 1)!`);

      setSafeTimeout(() => setGeminiSaveMessage(null), 4000);

    } catch (err: any) {

      alert(err?.message || 'Không thể cập nhật cấu hình AI');

    } finally {

      setSavingAISettings(false);

    }

  };



  const handleSelectProviderModel = async (provider: string, model: string) => {

    try {

      setSavingAISettings(true);

      const res = await api.updateAdminAISettings({

        active_models: { [provider]: model },

      });

      setAiProvidersData(res);

      if (provider === 'gemini') {

        setSelectedPrimaryModel(model);

      }

      setGeminiSaveMessage(`Đã kích hoạt mô hình ${model} cho ${provider.toUpperCase()}!`);

      setSafeTimeout(() => setGeminiSaveMessage(null), 4000);

    } catch (err: any) {

      alert(err?.message || 'Không thể lưu mô hình');

    } finally {

      setSavingAISettings(false);

    }

  };



  const _handleSaveModelsConfig = async () => {

    try {

      setSavingModels(true);

      const ordered = [

        selectedPrimaryModel,

        ...activeModels.filter((m) => m !== selectedPrimaryModel)

      ];

      const res = await api.updateAdminGeminiModels(ordered);

      setActiveModels(ordered);

      setGeminiSaveMessage(res?.message || 'Đã cập nhật danh sách mô hình thành công!');

      setSafeTimeout(() => setGeminiSaveMessage(null), 4000);

    } catch (err: any) {

      alert(err?.message || 'Không thể lưu cấu hình mô hình');

    } finally {

      setSavingModels(false);

    }

  };



  const loadGeminiKeys = async () => {

    try {

      setLoadingGeminiKeys(true);

      const res = await api.getAdminGeminiKeys();

      if (res && res.keys) {

        setGeminiKeys(res.keys);

        if (res.active_models && res.active_models.length > 0) {

          setActiveModels(res.active_models);

          setSelectedPrimaryModel(res.active_models[0]);

        }

      }

    } catch (err) {

      console.warn('Could not load Gemini keys', err);

    } finally {

      setLoadingGeminiKeys(false);

    }

  };



  const _handleSaveGeminiKeys = async (e: React.FormEvent) => {

    e.preventDefault();

    const key = geminiInput.trim();

    if (!key || savingGeminiKey) return;

    try {

      setSavingGeminiKey(true);

      const res = editingGeminiKeyId === null

        ? await api.addAdminGeminiKey(key)

        : await api.replaceAdminGeminiKey(editingGeminiKeyId, key);

      setGeminiInput('');

      setEditingGeminiKeyId(null);

      setGeminiSaveMessage(res.message || 'Đã cập nhật Gemini API keys thành công!');

      if (res.keys) setGeminiKeys(res.keys);

      setSafeTimeout(() => setGeminiSaveMessage(null), 4000);

    } catch (err: any) {

      alert(err?.message || 'Lỗi khi lưu Gemini API keys');

    } finally {

      setSavingGeminiKey(false);

    }

  };



  const _handleTestGemini = async (keyId?: number) => {

    try {

      setTestingGeminiKey(true);

      setGeminiTestResult(null);

      const res = await api.testAdminGeminiKeys(undefined, keyId);

      setGeminiTestResult(res);

      await loadGeminiKeys();

    } catch (err: any) {

      setGeminiTestResult({

        success: false,

        error: err?.message || 'Lỗi kết nối Gemini API'

      });

    } finally {

      setTestingGeminiKey(false);

    }

  };



  const _handleDeleteGeminiKey = async (target: string) => {

    if (!window.confirm('Bạn có chắc chắn muốn xóa API key này khỏi pool?')) return;

    try {

      setLoadingGeminiKeys(true);

      const res = await api.deleteAdminGeminiKey(Number(target));

      if (res.keys) setGeminiKeys(res.keys);

    } catch (err: any) {

      alert(err?.message || 'Không thể xóa key');

    } finally {

      setLoadingGeminiKeys(false);

    }

  };



  const loadAdminGroups = async () => {
    const requestId = ++groupsRequestId.current;
    const cacheKey = `admin:groups:${groupsPagination.currentPage}:${groupsPagination.pageSize}`;
    const cached = getSwrCache<{ groups: any[]; total: number }>(cacheKey);
    if (cached && cached.groups) {
      setAdminGroups(cached.groups);
      groupsPagination.setTotal(cached.total ?? cached.groups.length ?? 0);
      setLoadingGroups(false);
    } else {
      setLoadingGroups(true);
    }
    try {
      const res = await api.getAdminStudyGroups(groupsPagination.currentPage, groupsPagination.pageSize);
      if (requestId !== groupsRequestId.current) return;
      if (res && res.groups) {
        const total = res.total ?? res.groups.length ?? 0;
        setAdminGroups(res.groups);
        groupsPagination.setTotal(total);
        setSwrCache(cacheKey, { groups: res.groups, total });
        if (groupsPagination.currentPage === 1 && groupsPagination.pageSize === 9) {
          setSwrCache('admin:groups:1:9', res.groups);
        }
      }

    } catch {

      // Fallback

    } finally {

      if (requestId === groupsRequestId.current) setLoadingGroups(false);

    }

  };



  useEffect(() => {

    if (activeTab === 'users') {

      loadAdminUsers(1, userSearch);

    } else if (activeTab === 'gemini') {

      loadGeminiKeys();

      loadAIProviders();

    } else if (activeTab === 'tests') {

      loadAdminTestsList(1, testsSearch);

    } else if (activeTab === 'overview') {

      loadPoolStats();

    }

  }, [activeTab]);



  const handleOpenCreateGroup = () => {

    setEditingGroupId(null);

    setGroupFormData({

      name: '',

      description: '',

      target_score: '500-650+',

      schedule_info: '',

      members_count: 10,

      active_online: 2

    });

    setIsGroupModalOpen(true);

  };



  const handleOpenEditGroup = (g: any) => {

    setEditingGroupId(g.id);

    setGroupFormData({

      name: g.name,

      description: g.description || '',

      target_score: g.target_score || '500-650+',

      schedule_info: g.schedule_info || '',

      members_count: g.members_count || 1,

      active_online: g.active_online || 1

    });

    setIsGroupModalOpen(true);

  };



  const handleSaveGroup = async (e: React.FormEvent) => {

    e.preventDefault();

    if (!groupFormData.name.trim()) return;

    try {

      if (editingGroupId) {

        await api.updateAdminStudyGroup(editingGroupId, groupFormData);

      } else {

        await api.createAdminStudyGroup(groupFormData);

      }

      setIsGroupModalOpen(false);

      loadAdminGroups();

    } catch {

      alert('Không thể lưu thông tin nhóm học. Vui lòng thử lại!');

    }

  };



  const handleDeleteGroup = async (id: number) => {

    if (!window.confirm('Bạn có chắc chắn muốn xóa nhóm học này?')) return;

    try {

      await api.deleteAdminStudyGroup(id);

      loadAdminGroups();

    } catch {

      alert('Không thể xóa nhóm học. Vui lòng thử lại!');

    }

  };



  const loadData = async () => {

    const requestId = ++queueRequestId.current;

    try {

      if (!metrics) setLoading(true);
      const [metricsSettled, queueSettled] = await Promise.allSettled([
        api.getAdminMetrics(),
        api.getAIReviewQueue(statusFilter, reviewPagination.currentPage, reviewPagination.pageSize)
      ]);
      if (requestId !== queueRequestId.current) return;
      const metricsRes = metricsSettled.status === 'fulfilled' ? metricsSettled.value : null;
      const queueRes = queueSettled.status === 'fulfilled' ? queueSettled.value : null;
      if (metricsRes) {
        setMetrics(metricsRes);
        setSwrCache('admin:metrics', metricsRes);
      }
      if (queueRes && queueRes.items) {

        setReviewItems(queueRes.items);

        reviewPagination.setTotal(queueRes.total ?? queueRes.items.length);

        setReviewQueueError(null);

      } else {

        setReviewQueueError('Không tải được hàng đợi kiểm duyệt. Vui lòng thử lại.');

      }

      loadAdminGroups();

    } catch {

      // Fallback

    } finally {

      if (requestId === queueRequestId.current) setLoading(false);

    }

  };



  useEffect(() => {

    loadData();

  }, [statusFilter, reviewPagination.currentPage, reviewPagination.pageSize, reviewRefresh]);



  useEffect(() => { if (activeTab === 'groups') loadAdminGroups(); }, [activeTab, groupsPagination.currentPage, groupsPagination.pageSize]);

  useEffect(() => { if (activeTab === 'revenue') loadAdminRevenue(); }, [activeTab, ordersPagination.currentPage, ordersPagination.pageSize]);



  const handleAction = async (itemId: number, action: 'approve' | 'reject') => {

    if (pendingReviewActions[itemId]) return;

    const requestId = queueRequestId.current;

    setReviewActionError(null);

    setReviewNotice(null);

    setPendingReviewActions((current) => ({ ...current, [itemId]: true }));

    try {

      await api.updateAIQuestionStatus(itemId, action);

      const newStatus = action === 'approve' ? 'approved' : 'rejected';

      setReviewItems((prev) =>

        prev.map((item) => (item.id === itemId ? { ...item, status: newStatus } : item))

      );

      setReviewNotice(action === 'approve' ? 'Đã lưu kết quả duyệt nội dung.' : 'Đã đánh dấu câu hỏi là Từ chối.');

      if (requestId !== queueRequestId.current) {

        setReviewRefresh((current) => current + 1);

      } else if (statusFilter !== 'all' && reviewItems.length === 1 && reviewPagination.currentPage > 1) {

        reviewPagination.setPage(reviewPagination.currentPage - 1);

      } else if (statusFilter === 'all') {

        const metricsRes = await api.getAdminMetrics().catch(() => null);
        if (metricsRes && requestId === queueRequestId.current) {
          setMetrics(metricsRes);
          setSwrCache('admin:metrics', metricsRes);
        }

      } else {

        void loadData();

      }

    } catch (err: any) {

      setReviewActionError(err?.message || 'Không thể cập nhật trạng thái câu hỏi. Vui lòng thử lại.');

    } finally {

      setPendingReviewActions((current) => ({ ...current, [itemId]: false }));

    }

  };



  const generatingQuestion = useRef(false);
  const handleGenerateQuestion = async (e: React.FormEvent) => {

    e.preventDefault();
    if (generatingQuestion.current) return;

    try {

      generatingQuestion.current = true;
      setIsGenerating(true);

      setGeneratedResult(null);

      setGeneratedQuestions([]);

      setSelectedGenQuestionIds([]);

      setGeneratorError(null);

      setGeneratorNotice(null);

      const res = await api.generateAIQuestion({

        skill: genSkill,

        topic: genTopic,

        difficulty: genDifficulty,

        count: genCount,

      });



      const list = Array.isArray(res?.questions) && res.questions.length > 0

        ? res.questions

        : res?.question ? [res.question] : [];



      if (list.length > 0) {

        setGeneratedQuestions(list);

        setGeneratedResult(list[0]);

        setSelectedGenQuestionIds(list.map((q: any) => q.id));

        setGeneratorNotice(

          list.length > 1

            ? `Đã tạo thành công ${list.length} câu hỏi theo chủ đề "${genTopic}". Bạn có thể xem lại và thêm hàng loạt vào ngân hàng luyện tập.`

            : 'Đã tạo thành công 1 câu hỏi mới.'

        );

        loadData();

      } else {

        setGeneratorError('AI không trả về câu hỏi hợp lệ. Vui lòng thử lại.');

      }

    } catch (err: any) {

      setGeneratorError(err?.message || 'Không thể tạo câu hỏi. Vui lòng thử lại.');

    } finally {

      generatingQuestion.current = false;
      setIsGenerating(false);

    }

  };



  const handleAddGeneratedQuestionToPractice = async (singleQuestionId?: number) => {

    const targetIds = singleQuestionId ? [singleQuestionId] : selectedGenQuestionIds;

    if (targetIds.length === 0) return;

    try {

      setAddingGeneratedQuestion(true);

      setGeneratorError(null);

      const result = await api.batchAddAIQuestionsToPractice(targetIds);



      setGeneratedQuestions((prev) =>

        prev.map((q) => (targetIds.includes(q.id) ? { ...q, status: 'approved' } : q))

      );

      if (generatedResult && targetIds.includes(generatedResult.id)) {

        setGeneratedResult((prev: any) => (prev ? { ...prev, status: 'approved' } : null));

      }



      const added = result?.added_count ?? (result?.already_added ? 0 : targetIds.length);

      const already = result?.already_added_count ?? (result?.already_added ? 1 : 0);

      setGeneratorNotice(

        `Đã thêm thành công ${added} câu hỏi vào Luyện đọc Part 5${already > 0 ? ` (${already} câu đã có trong kho)` : ''}.`

      );

      await loadData();

    } catch (err: any) {

      setGeneratorError(err?.message || 'Không thể đưa câu hỏi vào luyện tập.');

    } finally {

      setAddingGeneratedQuestion(false);

    }

  };



  const handleBatchImportQuestions = async () => {

    if (!batchImportJson.trim()) {

      setGeneratorError('Vui lòng dán nội dung JSON danh sách câu hỏi cần thêm.');

      return;

    }

    try {

      setIsImportingBatch(true);

      setGeneratorError(null);

      setGeneratorNotice(null);

      let parsed = JSON.parse(batchImportJson);

      if (!Array.isArray(parsed)) {

        if (Array.isArray(parsed.questions)) {

          parsed = parsed.questions;

        } else {

          parsed = [parsed];

        }

      }

      if (parsed.length === 0) {

        throw new Error('Danh sách câu hỏi trong JSON rỗng.');

      }

      const res = await api.createAdminPoolQuestionsBatch({ questions: parsed });

      setGeneratorNotice(`Đã thêm thành công ${res.count || parsed.length} câu hỏi vào kho luyện tập!`);

      setBatchImportJson('');

      await loadData();

    } catch (err: any) {

      setGeneratorError(err?.message || 'Lỗi định dạng JSON hoặc dữ liệu câu hỏi không hợp lệ.');

    } finally {

      setIsImportingBatch(false);

    }

  };



  const totalAllKeys = aiProvidersData?.providers
    ? Object.values(aiProvidersData.providers).reduce((sum: number, p: any) => sum + (p.keys_count || 0), 0)
    : geminiKeys.length;

  const pendingAiCount = Number(
    metrics?.pending_ai_reviews ?? 0
  );
  const totalGroupsCount = Math.max(groupsPagination.totalItems, adminGroups.length);

  type NavItemDef = {
    id: string;
    label: string;
    defaultTab: AdminTab;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
    subTabs?: Array<{ tab: AdminTab; label: string; badge?: number }>;
  };

  const navSections: Array<{ section: string; items: NavItemDef[] }> = [
    {
      section: 'VẬN HÀNH',
      items: [
        { id: 'dashboard_nav', label: 'Trung tâm điều hành', defaultTab: 'dashboard', icon: LayoutDashboard },
        { id: 'feedbacks_nav', label: 'Góp ý & Báo lỗi', defaultTab: 'feedbacks', icon: MessageSquareHeart, badge: pendingFeedbackCount ?? metrics?.pending_feedbacks },
      ],
    },
    {
      section: 'HỌC LIỆU & AI',
      items: [
        {
          id: 'content_hub',
          label: 'Kho Đề thi & Câu hỏi',
          defaultTab: 'tests',
          icon: FileText,
          badge: pendingAiCount,
          subTabs: [
            { tab: 'tests', label: 'Đề thi & Part' },
            { tab: 'overview', label: 'Kho câu hỏi ETS' },
            { tab: 'generator', label: 'Tạo câu hỏi AI' },
            { tab: 'queue', label: 'Hàng đợi duyệt AI', badge: pendingAiCount },
          ],
        },
        { id: 'media_nav', label: 'Thư viện Media', defaultTab: 'media', icon: ImageIcon },
      ],
    },
    {
      section: 'NGƯỜI DÙNG & DOANH THU',
      items: [
        {
          id: 'users_hub',
          label: 'Người dùng & VIP',
          defaultTab: 'users',
          icon: Crown,
          subTabs: [
            { tab: 'users', label: 'Học viên & Gói VIP' },
            { tab: 'surveys', label: 'Khảo sát đầu vào' },
          ],
        },
        {
          id: 'orders_hub',
          label: 'Đơn hàng & VietQR',
          defaultTab: 'revenue',
          icon: DollarSign,
          subTabs: [
            { tab: 'revenue', label: 'Doanh thu & Duyệt tay' },
            { tab: 'transactions', label: 'Lịch sử giao dịch' },
            { tab: 'banking', label: 'Cấu hình Ngân hàng' },
          ],
        },
        {
          id: 'promo_hub',
          label: 'Khuyến mãi & Hoa hồng',
          defaultTab: 'coupons',
          icon: Tag,
          subTabs: [
            { tab: 'coupons', label: 'Mã giảm giá' },
            { tab: 'affiliate', label: 'Đối soát hoa hồng' },
          ],
        },
      ],
    },
    {
      section: 'CỘNG ĐỒNG & HỆ THỐNG',
      items: [
        {
          id: 'community_hub',
          label: 'Cộng đồng & Tương tác',
          defaultTab: 'community',
          icon: Globe,
          subTabs: [
            { tab: 'community', label: 'Bài viết' },
            { tab: 'groups', label: 'Nhóm học' },
            { tab: 'leaderboard', label: 'Bảng xếp hạng' },
            { tab: 'messages', label: 'Tin nhắn' },
          ],
        },
        {
          id: 'comms_hub',
          label: 'Truyền thông',
          defaultTab: 'notifications',
          icon: Bell,
          subTabs: [
            { tab: 'notifications', label: 'Thông báo Popup' },
            { tab: 'ads', label: 'Banner & Quảng cáo' },
          ],
        },
        {
          id: 'system_hub',
          label: 'Hệ thống & AI',
          defaultTab: 'gemini',
          icon: Cpu,
          subTabs: [
            { tab: 'gemini', label: `Cấu hình AI & Gemini (${totalAllKeys})` },
            { tab: 'audit', label: 'Nhật ký hệ thống' },
            { tab: 'backup', label: 'Sao lưu (.zip)' },
          ],
        },
      ],
    },
  ];

  const activeNavItem = navSections
    .flatMap((s) => s.items)
    .find((item) => item.defaultTab === activeTab || item.subTabs?.some((st) => st.tab === activeTab));
  const activeSubTabs = activeNavItem?.subTabs ?? [];

  return (
    <div className="min-h-screen w-full bg-[#FAF9F6] dark:bg-[#0B1120] lg:pl-64 flex flex-col min-w-0 transition-colors">
      {/* Mobile & Tablet Sticky Top Bar (< 1024px) */}
      <header
        data-testid="admin-mobile-topbar"
        className="lg:hidden sticky top-0 z-30 h-14 px-4 flex items-center justify-between gap-3 border-b border-[#E7E5E4] dark:border-slate-800 bg-[#FAF9F5]/80 dark:bg-[#0B1120]/80 backdrop-blur-md shrink-0"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            ref={menuTrigger}
            type="button"
            aria-expanded={adminMenuOpen}
            aria-controls="admin-navigation"
            aria-label="Mở menu quản trị"
            onClick={() => setAdminMenuOpen(true)}
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[#E7E5E4] dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-[#FAF9F6] dark:hover:bg-slate-700 shrink-0 cursor-pointer"
          >
            <Menu className="w-4 h-4" />
          </button>
          <span className="text-base font-black text-slate-900 dark:text-white truncate">
            {adminTitles[activeTab]}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleAdminTheme}
            aria-label={isDark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[#E7E5E4] dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-[#FAF9F6] dark:hover:bg-slate-700 cursor-pointer"
          >
            {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => logout(() => onNavigate('/'))}
            aria-label="Đăng xuất"
            title="Đăng xuất"
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[#E7E5E4] dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-[#FAF9F6] dark:hover:bg-slate-700 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>
      <div className="w-full min-w-0 px-4 py-5 sm:px-6 lg:px-8 space-y-5">
        {/* Desktop Header (>= 1024px) */}
        <div data-testid="admin-desktop-header" className="hidden lg:flex lg:items-center lg:justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                <Shield className="w-3.5 h-3.5" /> Quản trị viên hệ thống
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">Vận hành nền tảng</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white">
              {adminTitles[activeTab]}
            </h1>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleAdminTheme}
              aria-label={isDark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
              className="inline-flex items-center justify-center w-9 h-9 rounded-md border border-[#E7E5E4] dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-[#FAF9F6] dark:hover:bg-slate-700 transition-colors cursor-pointer"
            >
              {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => logout(() => onNavigate('/'))}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#E7E5E4] dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-[#FAF9F6] dark:hover:bg-slate-700 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" /> Đăng xuất
            </button>
          </div>
        </div>

        {/* Consolidated 4-Group Sidebar + Main Workspace */}
        <div className="grid grid-cols-1 gap-5 items-start min-w-0">
          {adminMenuOpen && (
            <button
              aria-label="Đóng lớp phủ menu"
              onClick={() => { setAdminMenuOpen(false); menuTrigger.current?.focus(); }}
              className="fixed inset-0 z-40 bg-slate-900/50 backdrop-blur-[1px] lg:hidden"
            />
          )}
          <AdminNavigation
            id="admin-navigation"
            ref={menuRef}
            aria-label="Công cụ điều hành"
            className={`${adminMenuOpen ? 'flex' : 'hidden'} fixed inset-y-0 left-0 z-50 w-64 max-w-[85vw] flex-col gap-1 overflow-y-auto border-r border-[#E7E5E4] dark:border-slate-800 bg-white dark:bg-slate-900 p-3 lg:z-30 lg:flex lg:w-64 lg:shrink-0`}
          >
            <button
              type="button"
              aria-label="Đóng menu quản trị"
              onClick={() => { setAdminMenuOpen(false); menuTrigger.current?.focus(); }}
              className="inline-flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-[#FAF9F6] dark:hover:bg-slate-800 lg:hidden"
            >
              <span>Đóng menu</span>
              <X className="w-4 h-4" />
            </button>
            <div className="px-3 pt-3 pb-4 border-b border-[#E7E5E4] dark:border-slate-800 mb-2">
              <div className="flex items-center gap-2 text-base font-extrabold text-slate-900 dark:text-white">
                <Shield className="w-5 h-5 text-[#1E3A8A] dark:text-indigo-400" />
                <span>TOEIC Admin</span>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Hệ thống quản trị</p>
            </div>
            {navSections.map((group) => (
              <div key={group.section} className="space-y-1">
                <p className="mt-3 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  {group.section}
                </p>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = item.defaultTab === activeTab || Boolean(item.subTabs?.some((st) => st.tab === activeTab));
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-current={isActive ? 'page' : undefined}
                      onClick={() => {
                        if (!isActive) {
                          setActiveTab(item.defaultTab);
                        }
                        setAdminMenuOpen(false);
                      }}
                      className={`min-h-11 w-full px-3 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center justify-between gap-2 text-left leading-relaxed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] ${
                        isActive
                          ? 'bg-[#1E3A8A] text-white shadow-xs dark:bg-indigo-600'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-[#FAF9F6] dark:hover:bg-slate-800'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {(item.badge ?? 0) > 0 && (
                        <span
                          className="px-2 py-0.5 rounded-md text-[10px] font-extrabold tabular-nums shrink-0 bg-amber-100 text-amber-900 dark:bg-amber-900/80 dark:text-amber-100"
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </AdminNavigation>

          <div className="min-w-0 space-y-5">
            {/* Horizontal Sub-tabs Bar when active group has multiple sub-tabs */}
            {activeSubTabs.length > 1 && (
              <div className="relative">
                <div
                  role="tablist"
                  aria-label="Phân mục quản trị"
                  data-testid="admin-subtabs"
                  className="flex items-center gap-2 overflow-x-auto pb-1 pr-6 scrollbar-thin"
                >
                {activeSubTabs.map((sub) => {
                  const selected = activeTab === sub.tab;
                  return (
                    <button
                      key={sub.tab}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => setActiveTab(sub.tab)}
                      className={`min-h-10 px-3.5 py-2 rounded-lg text-xs font-bold whitespace-nowrap inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 border ${
                        selected
                          ? 'bg-[#1E3A8A] text-white border-[#1E3A8A] shadow-xs dark:bg-indigo-600 dark:border-indigo-600'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-[#E7E5E4] dark:border-slate-800 hover:bg-[#EEF2FF]/60 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span>{sub.label}</span>
                      {(sub.badge ?? 0) > 0 && (
                        <span
                          data-testid={`subtab-badge-${sub.tab}`}
                          className="px-1.5 py-0.5 rounded-md text-[10px] font-extrabold tabular-nums bg-amber-100 text-amber-900 dark:bg-amber-900/80 dark:text-amber-100"
                        >
                          {sub.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
                </div>
                <div
                  aria-hidden="true"
                  data-testid="admin-subtabs-fade"
                  className="pointer-events-none absolute inset-y-0 right-0 w-6 bg-gradient-to-l from-[#FAF9F6] dark:from-[#0B1120] to-transparent"
                />
              </div>
            )}

            {Object.prototype.hasOwnProperty.call(controlLabels, activeTab) && (activeTab as string) !== 'settings' && (
              <AdminControlPanel
                module={activeTab as ControlModule}
                overviewMetrics={metrics ? { ...metrics, pending_ai_reviews: pendingAiCount } : { pending_ai_reviews: pendingAiCount }}
                onSwitchTab={(tab) => setActiveTab(tab as AdminTab)}
              />
            )}

            {/* Tab 1: AI Review Queue */}

        {activeTab === 'queue' && (

          <div className="space-y-4">

            <section aria-labelledby="review-guide" className="rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-slate-800">

              <h2 id="review-guide" className="font-bold">Cách kiểm duyệt câu hỏi AI</h2>

              <p className="mt-1">Đọc câu hỏi, kiểm tra đáp án AI đề xuất và lời giải. Chọn <strong>Duyệt nội dung</strong> nếu câu đạt yêu cầu hoặc <strong>Từ chối</strong> nếu câu cần loại.</p>

              <p className="mt-2 text-slate-700">Kết quả duyệt được lưu tại đây. Để học viên thấy câu hỏi, cần thêm câu vào đề thi hoặc ngân hàng luyện tập bằng thao tác riêng.</p>

              <div className="mt-3 flex flex-wrap gap-3">

                <button type="button" onClick={() => setActiveTab('tests')} className="font-semibold text-blue-800 underline underline-offset-2">Mở quản lý đề thi</button>

                <button type="button" onClick={() => setActiveTab('generator')} className="font-semibold text-blue-800 underline underline-offset-2">Mở công cụ tạo câu hỏi AI</button>

              </div>

            </section>

            <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200/80 shadow-xs">

              <div className="flex flex-wrap items-center gap-2">

                <span className="text-xs font-semibold text-slate-500">Trạng thái:</span>

                {Object.entries({ all: 'Tất cả', ai_generated: 'AI vừa tạo', pending_review: 'Chờ duyệt', approved: 'Đã duyệt', rejected: 'Đã từ chối' }).map(([status, label]) => (

                  <button

                    key={status}

                    aria-pressed={statusFilter === status}

                    onClick={() => { reviewPagination.resetPage(); setStatusFilter(status); setReviewNotice(null); }}

                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${

                      statusFilter === status

                        ? 'bg-[#1E3A8A] text-white'

                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'

                    }`}

                  >

                    {label}

                  </button>

                ))}

              </div>



              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleRunQueueAudit}
                  disabled={queueAuditLoading || reviewItems.length === 0}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#1E3A8A] text-white hover:bg-blue-800 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <Sparkles className={`w-3.5 h-3.5 ${queueAuditLoading ? 'animate-spin' : ''}`} />
                  <span>{queueAuditLoading ? 'AI đang rà soát...' : 'AI Rà soát chất lượng'}</span>
                </button>
                <button

                  onClick={loadData}

                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors"

                >

                  <RefreshCw className="w-3.5 h-3.5" /> Làm mới

                </button>
              </div>

            </div>

            {queueAuditError && (
              <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                {queueAuditError}
              </div>
            )}

            {queueAuditSummary && (
              <div className={`rounded-xl border p-3.5 text-xs flex flex-wrap items-center justify-between gap-2 ${
                queueAuditSummary.ai_used === false
                  ? 'border-amber-200 bg-amber-50/70 text-amber-950'
                  : 'border-indigo-200 bg-indigo-50/70 text-indigo-950'
              }`}>
                <div className="flex items-center gap-2">
                  <Sparkles className={`w-4 h-4 shrink-0 ${queueAuditSummary.ai_used === false ? 'text-amber-600' : 'text-indigo-600'}`} />
                  <span className="font-semibold">{queueAuditSummary.summary_vi}</span>
                </div>
                <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                  queueAuditSummary.ai_used !== false
                    ? 'bg-indigo-100/70 border-indigo-200 text-indigo-700'
                    : 'bg-amber-100/80 border-amber-200 text-amber-800'
                }`}>
                  {queueAuditSummary.ai_used !== false && queueAuditSummary.provider
                    ? `${queueAuditSummary.provider} • ${queueAuditSummary.model}`
                    : 'Chế độ dự phòng (AI Pool chưa khả dụng)'}
                </span>
              </div>
            )}



            {reviewNotice && <p role="status" className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">{reviewNotice}</p>}

            {loading ? (
              <div data-testid="admin-queue-skeleton" className="bg-white dark:bg-[#131C31] p-4 rounded-xl border border-[#E7E5E4] dark:border-slate-800 space-y-3 animate-pulse">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="h-24 rounded-lg bg-stone-100 dark:bg-slate-800/70" />
                ))}
              </div>

            ) : reviewQueueError ? (

              <div role="alert" className="bg-rose-50 p-4 text-xs text-rose-800 rounded-md border border-rose-200">{reviewQueueError}</div>

            ) : reviewItems.length === 0 ? (

              <div className="bg-white p-12 text-center text-xs text-slate-400 rounded-xl border border-slate-200">

                Không có câu hỏi nào cần kiểm duyệt trong mục này.

              </div>

            ) : (

              <div className="grid grid-cols-1 gap-4">

                {reviewActionError && <div role="alert" className="bg-rose-50 p-3 text-xs text-rose-800 rounded-md border border-rose-200">{reviewActionError}</div>}

                {reviewPagination.paginatedData.map((item) => (

                  <div

                    key={item.id}

                    className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-xs space-y-4"

                  >

                    <div className="flex flex-wrap items-center justify-between gap-2">

                      <div className="flex items-center gap-2">

                        <span className="px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-blue-100 text-blue-700">

                          {item.skill.toUpperCase()}

                        </span>

                        <span className="text-xs font-bold text-slate-700">{item.topic}</span>

                        <span className="text-[10px] px-2 py-0.2 rounded bg-slate-100 text-slate-600 font-medium">

                          {item.difficulty}

                        </span>

                      </div>



                      <span

                        className={`px-2.5 py-0.5 rounded-md text-[10px] font-bold ${

                          item.status === 'approved'

                            ? 'bg-emerald-100 text-emerald-800'

                            : item.status === 'rejected'

                            ? 'bg-rose-100 text-rose-800'

                            : 'bg-amber-100 text-amber-800'

                        }`}

                      >

                        {{ ai_generated: 'AI vừa tạo', pending: 'Chờ duyệt nội dung', pending_review: 'Chờ duyệt nội dung', approved: 'Đã duyệt nội dung', rejected: 'Đã từ chối' }[item.status] || item.status}

                      </span>

                    </div>



                    <p className="text-sm font-bold text-slate-900 leading-snug">

                      {item.question_text}

                    </p>



                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">

                      {[

                        { key: 'A', text: item.option_a },

                        { key: 'B', text: item.option_b },

                        { key: 'C', text: item.option_c },

                        { key: 'D', text: item.option_d },

                      ].map((opt) => (

                        <div

                          key={opt.key}

                          className={`p-2.5 rounded-lg border flex items-center justify-between ${

                            opt.key === item.correct_answer

                              ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-bold'

                              : 'bg-slate-50 border-slate-200 text-slate-700'

                          }`}

                        >

                          <span>{opt.key}. {opt.text}</span>

                          {opt.key === item.correct_answer && (

                            <span className="text-[10px] px-1.5 py-0.2 rounded bg-emerald-200 text-emerald-800">

                              AI chọn

                            </span>

                          )}

                        </div>

                      ))}

                    </div>



                    <div className="p-3 bg-blue-50/70 rounded-xl border border-blue-100 text-xs text-blue-900 space-y-0.5">

                      <div className="font-bold flex items-center gap-1">

                        <Sparkles className="w-3.5 h-3.5 text-blue-600" /> Lời giải AI đề xuất

                      </div>

                      <p className="text-slate-700">{item.explanation}</p>

                    </div>

                    {queueAuditMap[item.id] && (() => {
                      const audit = queueAuditMap[item.id];
                      const badgeCls =
                        audit.verdict === 'pass'
                          ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                          : audit.verdict === 'warning'
                          ? 'bg-amber-100 text-amber-800 border-amber-200'
                          : 'bg-rose-100 text-rose-800 border-rose-200';
                      const verdictLabel =
                        audit.verdict === 'pass'
                          ? 'Đạt chuẩn ETS'
                          : audit.verdict === 'warning'
                          ? 'Cần lưu ý'
                          : 'Nên sửa / Loại';
                      return (
                        <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/80 text-xs space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className={`px-2 py-0.5 rounded-md border text-[11px] font-bold ${badgeCls}`}>
                              AI Audit: {verdictLabel}
                            </span>
                            <span className="text-[11px] text-slate-500 font-medium">
                              Gợi ý: {audit.suggested_ets_type} • Level {audit.suggested_difficulty}
                            </span>
                          </div>
                          {audit.issues?.length > 0 && (
                            <ul className="list-disc pl-4 space-y-0.5 text-slate-700">
                              {audit.issues.map((iss, idx) => (
                                <li key={idx}>{iss}</li>
                              ))}
                            </ul>
                          )}
                        </div>
                      );
                    })()}



                    <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">

                      <button

                        disabled={pendingReviewActions[item.id] || item.status === 'rejected'}

                        onClick={() => handleAction(item.id, 'reject')}

                        className="px-3.5 py-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-wait"

                      >

                        <X className="w-3.5 h-3.5" /> Từ chối

                      </button>

                      <button

                        disabled={pendingReviewActions[item.id] || item.status === 'approved'}

                        onClick={() => handleAction(item.id, 'approve')}

                        className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 shadow-xs cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-wait"

                      >

                        <Check className="w-3.5 h-3.5" /> Duyệt nội dung

                      </button>

                    </div>

                  </div>

                ))}

              </div>

            )}

            <Pagination currentPage={reviewPagination.currentPage} totalPages={reviewPagination.totalPages} totalItems={reviewPagination.totalItems} pageSize={reviewPagination.pageSize} onPageChange={reviewPagination.setPage} pageSizeOptions={[6, 9, 12, 18, 30]} onPageSizeChange={reviewPagination.setPageSize} itemLabel="câu hỏi" />

          </div>

        )}



        {/* Tab 2: AI Question Generator */}

        {activeTab === 'generator' && (

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">

            <div className="lg:col-span-5 bg-white p-6 rounded-xl border border-slate-200/80 shadow-xs space-y-4">

              <div className="flex items-center justify-between pb-3 border-b border-slate-100">

                <div>

                  <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">

                    <Sparkles className="w-4 h-4 text-blue-600" /> Tạo câu hỏi hàng loạt

                  </h3>

                  <p className="text-xs text-slate-500 mt-0.5">

                    Hỗ trợ AI sinh tự động nhiều câu hoặc nhập JSON hàng loạt.

                  </p>

                </div>

              </div>



              {/* Mode switch */}

              <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl text-xs font-semibold">

                <button

                  type="button"

                  onClick={() => setGeneratorTab('ai')}

                  className={`py-2 px-3 rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${

                    generatorTab === 'ai' ? 'bg-white text-blue-600 shadow-xs font-bold' : 'text-slate-600 hover:text-slate-900'

                  }`}

                >

                  <Sparkles className="w-3.5 h-3.5" /> AI sinh tự động

                </button>

                <button

                  type="button"

                  onClick={() => setGeneratorTab('batch_import')}

                  className={`py-2 px-3 rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${

                    generatorTab === 'batch_import' ? 'bg-white text-blue-600 shadow-xs font-bold' : 'text-slate-600 hover:text-slate-900'

                  }`}

                >

                  <FileText className="w-3.5 h-3.5" /> Nhập JSON hàng loạt

                </button>

              </div>



              {generatorTab === 'ai' ? (

                <form onSubmit={handleGenerateQuestion} className="space-y-4">

                  <div>

                    <label className="block text-xs font-bold text-slate-700 mb-1">Kỹ năng mục tiêu</label>

                    <select

                      value={genSkill}

                      onChange={(e) => setGenSkill(e.target.value)}

                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white focus:ring-2 focus:ring-blue-500"

                    >

                      <option value="reading">Reading (Part 5 - Incomplete Sentences)</option>

                      <option value="listening">Listening (Part 2 - Question & Response)</option>

                    </select>

                  </div>



                  <div>

                    <label className="block text-xs font-bold text-slate-700 mb-1">Chủ đề bài thi</label>

                    <select

                      value={genTopic}

                      onChange={(e) => setGenTopic(e.target.value)}

                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white focus:ring-2 focus:ring-blue-500"

                    >

                      <option value="Business Contract & Negotiations">Hợp đồng & Đàm phán thương mại</option>

                      <option value="Financial Budget & Invoices">Tài chính, Ngân sách & Hóa đơn</option>

                      <option value="Human Resources & Recruitment">Nhân sự & Tuyển dụng</option>

                      <option value="Office Facilities & Operations">Vận hành văn phòng & Thiết bị</option>

                      <option value="Marketing & Product Launch">Tiếp thị & Ra mắt sản phẩm</option>

                    </select>

                  </div>



                  <div>

                    <label className="block text-xs font-bold text-slate-700 mb-1">Độ khó mục tiêu</label>

                    <select

                      value={genDifficulty}

                      onChange={(e) => setGenDifficulty(e.target.value)}

                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white focus:ring-2 focus:ring-blue-500"

                    >

                      <option value="500">TOEIC 500 (Cơ bản, nhận biết)</option>

                      <option value="650">TOEIC 650 (Trung cấp, từ loại & thì)</option>

                      <option value="800">TOEIC 800+ (Nâng cao, ngữ cảnh & từ vựng khó)</option>

                    </select>

                  </div>



                  <div>

                    <div className="flex items-center justify-between mb-1.5">

                      <label className="block text-xs font-bold text-slate-700">Số lượng câu hỏi sinh hàng loạt</label>

                      <span className="text-[10px] font-semibold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-md">

                        {genCount} câu

                      </span>

                    </div>

                    <div className="grid grid-cols-4 gap-2">

                      {[1, 3, 5, 10].map((num) => (

                        <button

                          key={num}

                          type="button"

                          onClick={() => setGenCount(num)}

                          className={`py-2 text-xs font-bold rounded-lg border transition-all cursor-pointer ${

                            genCount === num

                              ? 'bg-[#1E3A8A] text-white border-[#1E3A8A] shadow-xs ring-2 ring-blue-200'

                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'

                          }`}

                        >

                          {num} câu

                        </button>

                      ))}

                    </div>

                    <p className="text-[10px] text-slate-400 mt-1">

                      Chọn số lượng để AI tạo đồng thời nhiều câu hỏi theo chủ đề đã chọn.

                    </p>

                  </div>



                  <button

                    type="submit"

                    disabled={isGenerating}

                    className="w-full py-2.5 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-bold text-xs shadow-xs hover:from-blue-700 hover:to-indigo-700 transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"

                  >

                    <Sparkles className="w-4 h-4" />

                    {isGenerating ? `AI đang tạo ${genCount} câu hỏi hàng loạt...` : genCount > 1 ? `Tạo ${genCount} câu hỏi hàng loạt ngay` : 'Tạo câu hỏi ngay'}

                  </button>

                </form>

              ) : (

                <div className="space-y-4">

                  <div className="flex items-center justify-between">

                    <span className="text-xs font-bold text-slate-700">Dán JSON danh sách câu hỏi</span>

                    <button

                      type="button"

                      onClick={() => setBatchImportJson(JSON.stringify([

                        {

                          part: 5,

                          topic: 'Hợp đồng & Đàm phán',

                          question_text: 'The marketing director requested that all department managers ------- their quarterly reports by Friday.',

                          option_a: 'submit',

                          option_b: 'submits',

                          option_c: 'submitted',

                          option_d: 'submitting',

                          correct_answer: 'A',

                          explanation_vi: 'Cấu trúc giả định thức: request that + S + V(nguyên thể).'

                        },

                        {

                          part: 5,

                          topic: 'Nhân sự & Tuyển dụng',

                          question_text: 'Candidates must have at least five years of ------- in corporate financial planning.',

                          option_a: 'experienced',

                          option_b: 'experience',

                          option_c: 'experiencing',

                          option_d: 'experiential',

                          correct_answer: 'B',

                          explanation_vi: 'Sau giới từ of cần danh từ experience.'

                        },

                        {

                          part: 5,

                          topic: 'Vận hành văn phòng',

                          question_text: 'The newly installed air conditioning system operates much more ------- than the previous model.',

                          option_a: 'efficient',

                          option_b: 'efficiency',

                          option_c: 'efficiently',

                          option_d: 'efficiencies',

                          correct_answer: 'C',

                          explanation_vi: 'Cần trạng từ efficiently bổ nghĩa cho động từ operates.'

                        }

                      ], null, 2))}

                      className="text-[11px] font-bold text-blue-600 hover:text-blue-700 underline cursor-pointer"

                    >

                      Điền mẫu thử (3 câu)

                    </button>

                  </div>



                  <textarea

                    rows={8}

                    value={batchImportJson}

                    onChange={(e) => setBatchImportJson(e.target.value)}

                    placeholder='[&#10;  {&#10;    "part": 5,&#10;    "question_text": "...",&#10;    "option_a": "...",&#10;    "option_b": "...",&#10;    "option_c": "...",&#10;    "option_d": "...",&#10;    "correct_answer": "A",&#10;    "explanation_vi": "..."&#10;  }&#10;]'

                    className="w-full p-3 font-mono text-[11px] rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-blue-500"

                  />



                  <button

                    type="button"

                    onClick={handleBatchImportQuestions}

                    disabled={isImportingBatch || !batchImportJson.trim()}

                    className="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-xs transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"

                  >

                    <Plus className="w-4 h-4" />

                    {isImportingBatch ? 'Đang nhập câu hỏi...' : 'Thêm hàng loạt vào kho luyện tập'}

                  </button>

                </div>

              )}

            </div>



            <div className="lg:col-span-7 bg-white p-6 rounded-xl border border-slate-200/80 shadow-xs flex flex-col justify-between">

              <div>

                <div className="flex items-center justify-between mb-3 pb-2 border-b border-slate-100">

                  <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">

                    Kết quả câu hỏi vừa tạo

                    {generatedQuestions.length > 0 && (

                      <span className="px-2 py-0.5 rounded-md text-xs font-bold bg-blue-100 text-blue-700 normal-case">

                        {generatedQuestions.length} câu

                      </span>

                    )}

                  </h3>

                  {generatedQuestions.length > 1 && (

                    <div className="flex items-center gap-2">

                      <label className="text-xs font-semibold text-slate-600 flex items-center gap-1.5 cursor-pointer select-none">

                        <input

                          type="checkbox"

                          checked={selectedGenQuestionIds.length === generatedQuestions.length && generatedQuestions.length > 0}

                          onChange={(e) => {

                            if (e.target.checked) {

                              setSelectedGenQuestionIds(generatedQuestions.map((q) => q.id));

                            } else {

                              setSelectedGenQuestionIds([]);

                            }

                          }}

                          className="rounded text-blue-600 focus:ring-blue-500"

                        />

                        Chọn tất cả ({selectedGenQuestionIds.length}/{generatedQuestions.length})

                      </label>

                    </div>

                  )}

                </div>



                {generatorError && (

                  <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 mb-3">{generatorError}</div>

                )}

                {generatorNotice && (

                  <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800 mb-3">{generatorNotice}</div>

                )}



                {generatedQuestions.length > 0 ? (

                  <div className="max-h-[min(65vh,720px)] space-y-4 overflow-y-auto pr-1">

                    {generatedQuestions.map((q: any, idx: number) => {

                      const isSelected = selectedGenQuestionIds.includes(q.id);

                      return (

                        <div

                          key={q.id || idx}

                          className={`p-4 rounded-xl border transition-all ${

                            isSelected

                              ? 'bg-slate-50/80 border-blue-200 shadow-xs'

                              : 'bg-white border-slate-200 opacity-80'

                          }`}

                        >

                          <div className="flex flex-wrap items-center justify-between gap-2 mb-2 pb-2 border-b border-slate-200/60">

                            <div className="flex items-center gap-2">

                              {generatedQuestions.length > 1 && (

                                <input

                                  type="checkbox"

                                  checked={isSelected}

                                  onChange={(e) => {

                                    if (e.target.checked) {

                                      setSelectedGenQuestionIds((prev) => [...prev, q.id]);

                                    } else {

                                      setSelectedGenQuestionIds((prev) => prev.filter((id) => id !== q.id));

                                    }

                                  }}

                                  className="rounded text-blue-600 focus:ring-blue-500"

                                />

                              )}

                              <span className="font-extrabold text-xs text-slate-800">Câu {idx + 1}</span>

                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-blue-700">

                                {q.skill?.toUpperCase()}

                              </span>

                              <span className="text-xs font-semibold text-slate-700">{q.topic}</span>

                            </div>



                            <div className="flex items-center gap-2">

                              <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded">

                                TOEIC {q.difficulty}

                              </span>

                              <span

                                className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${

                                  q.status === 'approved'

                                    ? 'bg-emerald-100 text-emerald-800'

                                    : 'bg-amber-100 text-amber-800'

                                }`}

                              >

                                {q.status === 'approved' ? 'Đã thêm vào luyện tập' : 'Chờ duyệt'}

                              </span>

                            </div>

                          </div>



                          <p className="text-sm font-bold text-slate-900 mb-3">{q.question_text}</p>



                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs mb-3">

                            {[

                              { k: 'A', t: q.option_a },

                              { k: 'B', t: q.option_b },

                              { k: 'C', t: q.option_c },

                              { k: 'D', t: q.option_d },

                            ].map((o) => (

                              <div

                                key={o.k}

                                className={`p-2 rounded-lg border ${

                                  o.k === q.correct_answer

                                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-bold'

                                    : 'bg-white border-slate-200'

                                }`}

                              >

                                {o.k}. {o.t}

                              </div>

                            ))}

                          </div>



                          <div className="p-3 bg-white rounded-lg border border-slate-200 text-xs text-slate-700 mb-2">

                            <strong>Giải thích:</strong> {q.explanation}

                          </div>



                          {q.skill === 'reading' && q.status !== 'approved' && (

                            <div className="flex justify-end pt-1">

                              <button

                                type="button"

                                onClick={() => handleAddGeneratedQuestionToPractice(q.id)}

                                disabled={addingGeneratedQuestion}

                                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs cursor-pointer transition-colors disabled:opacity-50"

                              >

                                Thêm câu này vào Luyện tập

                              </button>

                            </div>

                          )}

                        </div>

                      );

                    })}

                  </div>

                ) : (

                  <div className="h-64 flex flex-col items-center justify-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">

                    <Sparkles className="w-8 h-8 text-slate-300 mb-2" />

                    Chưa có kết quả tạo câu hỏi. Chọn số lượng và thông số bên trái rồi bấm 'Tạo câu hỏi ngay' hoặc 'Tạo hàng loạt'.

                  </div>

                )}

              </div>



              {generatedQuestions.length > 0 && (

                <div className="pt-4 border-t border-slate-100 space-y-3 mt-4">

                  {genSkill === 'reading' ? (

                    <button

                      type="button"

                      onClick={() => handleAddGeneratedQuestionToPractice()}

                      disabled={addingGeneratedQuestion || selectedGenQuestionIds.length === 0}

                      className="w-full px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer transition-all"

                    >

                      {addingGeneratedQuestion

                        ? 'Đang thêm vào ngân hàng luyện tập…'

                        : selectedGenQuestionIds.length > 1

                        ? `Thêm ${selectedGenQuestionIds.length} câu đã chọn vào Luyện đọc Part 5`

                        : 'Thêm câu hỏi đã chọn vào Luyện đọc Part 5'}

                    </button>

                  ) : (

                    <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">

                      Câu Listening Part 2 cần audio theo câu đã xác minh. Kết quả này chưa có audio nên chưa thể đưa vào luyện nghe.

                    </p>

                  )}

                  <div className="flex justify-end">

                    <button

                      type="button"

                      onClick={() => setActiveTab('queue')}

                      className="px-4 py-2 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white text-xs font-bold shadow-xs cursor-pointer"

                    >

                      Xem trong hàng đợi kiểm duyệt

                    </button>

                  </div>

                </div>

              )}

            </div>

          </div>

        )}



        {/* Tab 3: Study Groups Management */}

        {activeTab === 'groups' && (

          <div className="space-y-4">

            <div className="bg-white p-6 rounded-xl border border-slate-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">

              <div>

                <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">

                  <Compass className="w-4 h-4 text-blue-600" />

                  Quản lý nhóm học cộng đồng ({totalGroupsCount})

                </h3>

                <p className="text-xs text-slate-500 mt-1">

                  Tạo mới, chỉnh sửa thông tin hoặc xóa các nhóm học tập mục tiêu hiển thị trên trang Cộng đồng.

                </p>

              </div>

              <button

                type="button"

                onClick={handleOpenCreateGroup}

                className="inline-flex items-center gap-2 px-4 py-2 bg-[#1E3A8A] hover:bg-[#172554] text-white text-xs font-bold rounded-lg shadow-xs transition-colors shrink-0 cursor-pointer"

              >

                <Plus className="w-4 h-4" />

                <span>+ Tạo nhóm học mới</span>

              </button>

            </div>



            {loadingGroups ? (
              <div data-testid="admin-groups-skeleton" className="bg-white dark:bg-[#131C31] p-4 rounded-xl border border-[#E7E5E4] dark:border-slate-800 space-y-3 animate-pulse">
                {[0, 1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-12 rounded-lg bg-stone-100 dark:bg-slate-800/70" />
                ))}
              </div>

            ) : adminGroups.length === 0 ? (

              <div className="bg-white p-12 rounded-xl border border-slate-200/80 text-center space-y-3">

                <Compass className="w-10 h-10 text-slate-300 mx-auto" />

                <p className="text-xs font-semibold text-slate-500">Chưa có nhóm học nào được khởi tạo trong hệ thống.</p>

                <button

                  type="button"

                  onClick={handleOpenCreateGroup}

                  className="px-4 py-2 bg-[#1E3A8A] text-white text-xs font-bold rounded-lg shadow-xs cursor-pointer"

                >

                  Tạo nhóm đầu tiên ngay

                </button>

              </div>

            ) : (

              <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs overflow-hidden min-w-0">

                {/* Mobile Card List (< 768px) */}

                <div data-testid="admin-groups-mobile-list" className="block md:hidden divide-y divide-slate-100">

                  {groupsPagination.paginatedData.map((g) => (

                    <div key={g.id} className="p-4 space-y-2.5">

                      <div className="flex items-start justify-between gap-2">

                        <div className="min-w-0 space-y-1">

                          <div className="flex flex-wrap items-center gap-2">

                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-blue-800 shrink-0">

                              {g.target_score || 'All'}

                            </span>

                            <span className="text-sm font-bold text-slate-900 break-words">{g.name}</span>

                          </div>

                          <p className="text-xs text-slate-600 leading-relaxed break-words">

                            {g.description || '—'}

                          </p>

                        </div>

                        <div className="inline-flex items-center gap-1 shrink-0">

                          <button

                            type="button"

                            onClick={() => handleOpenEditGroup(g)}

                            className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"

                            title="Sửa thông tin"

                          >

                            <Edit2 className="w-4 h-4" />

                          </button>

                          <button

                            type="button"

                            onClick={() => handleDeleteGroup(g.id)}

                            className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"

                            title="Xóa nhóm"

                          >

                            <Trash2 className="w-4 h-4" />

                          </button>

                        </div>

                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-[11px] text-slate-600">

                        <div className="flex flex-wrap items-center gap-3">

                          <span className="font-semibold text-slate-800">{Number(g.members_count || 0).toLocaleString()} thành viên</span>

                          <span className="text-emerald-600 font-semibold inline-flex items-center gap-1">

                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />

                            {g.active_online || 0} online

                          </span>

                        </div>

                        <div className="flex items-center gap-2 text-slate-500">

                          {g.schedule_info && (

                            <span className="inline-flex items-center gap-1">

                              <Clock className="w-3 h-3 text-slate-400" />

                              {g.schedule_info}

                            </span>

                          )}

                          <span>{g.created_at || '—'}</span>

                        </div>

                      </div>

                    </div>

                  ))}

                </div>

                {/* Desktop Table (>= 768px) */}

                <div className="hidden md:block w-full overflow-x-auto">

                  <table className="w-full min-w-[760px] text-left text-xs border-collapse">

                    <thead>

                      <tr className="bg-stone-50/90 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-slate-400">

                        <th className="py-3 px-4 whitespace-nowrap">Tên nhóm & Mục tiêu</th>

                        <th className="py-3 px-4 whitespace-nowrap">Mô tả</th>

                        <th className="py-3 px-4 whitespace-nowrap">Lịch sinh hoạt</th>

                        <th className="py-3 px-4 whitespace-nowrap">Thành viên</th>

                        <th className="py-3 px-4 whitespace-nowrap">Online</th>

                        <th className="py-3 px-4 whitespace-nowrap">Ngày tạo</th>

                        <th className="py-3 px-4 pr-4 text-right whitespace-nowrap">Thao tác</th>

                      </tr>

                    </thead>

                    <tbody className="divide-y divide-slate-100">

                      {groupsPagination.paginatedData.map((g) => (

                        <tr key={g.id} className="hover:bg-slate-50/60 transition-colors">

                          <td className="py-3.5 px-4 font-semibold text-slate-900 whitespace-nowrap">

                            <div className="flex items-center gap-2">

                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-blue-800">

                                {g.target_score || 'All'}

                              </span>

                              <span className="font-bold">{g.name}</span>

                            </div>

                          </td>

                          <td className="py-3.5 px-4 text-slate-600 min-w-[200px] whitespace-normal leading-relaxed" title={g.description}>

                            {g.description || '—'}

                          </td>

                          <td className="py-3.5 px-4 text-slate-600 whitespace-nowrap">

                            {g.schedule_info ? (

                              <div className="flex items-center gap-1.5 text-[11px]">

                                <Clock className="w-3.5 h-3.5 text-slate-400" />

                                <span>{g.schedule_info}</span>

                              </div>

                            ) : (

                              '—'

                            )}

                          </td>

                          <td className="py-3.5 px-4 font-semibold text-slate-800 whitespace-nowrap">

                            {Number(g.members_count || 0).toLocaleString()}

                          </td>

                          <td className="py-3.5 px-4 whitespace-nowrap">

                            <span className="text-emerald-600 font-semibold flex items-center gap-1">

                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />

                              {g.active_online || 0}

                            </span>

                          </td>

                          <td className="py-3.5 px-4 text-slate-500 text-[11px] whitespace-nowrap">

                            {g.created_at || '—'}

                          </td>

                          <td className="py-3.5 px-4 text-right whitespace-nowrap">

                            <div className="inline-flex items-center gap-2">

                              <button

                                type="button"

                                onClick={() => handleOpenEditGroup(g)}

                                className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"

                                title="Sửa thông tin"

                              >

                                <Edit2 className="w-3.5 h-3.5" />

                              </button>

                              <button

                                type="button"

                                onClick={() => handleDeleteGroup(g.id)}

                                className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"

                                title="Xóa nhóm"

                              >

                                <Trash2 className="w-3.5 h-3.5" />

                              </button>

                            </div>

                          </td>

                        </tr>

                      ))}

                    </tbody>

                  </table>

                </div>

                <Pagination currentPage={groupsPagination.currentPage} totalPages={groupsPagination.totalPages} totalItems={groupsPagination.totalItems} pageSize={groupsPagination.pageSize} onPageChange={groupsPagination.setPage} pageSizeOptions={[6, 9, 12, 18, 30]} onPageSizeChange={groupsPagination.setPageSize} itemLabel="nhóm học" />

              </div>

            )}

          </div>

        )}



        {/* Tab: Users & VIP Management */}

        {activeTab === 'users' && (

          <div className="space-y-5">

            {usersError && <p role="alert" className="text-sm text-red-700">{usersError}</p>}

            {userActionToast && (

              <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold rounded-lg flex items-center gap-2.5 shadow-xs">

                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />

                <span>{userActionToast}</span>

              </div>

            )}



            {/* User Overview Stats Cards */}

            {loadingUsers && !hasLoadedUsers ? (

              <div data-testid="admin-users-kpis-skeleton" className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4 animate-pulse">

                {[1, 2, 3, 4].map((i) => (

                  <div key={i} className="p-4 rounded-xl bg-white border border-slate-200/80 shadow-xs space-y-2 min-w-0">

                    <div className="h-3 w-28 max-w-full rounded bg-slate-200" />

                    <div className="h-7 w-14 rounded bg-slate-200" />

                    <div className="h-3 w-24 max-w-full rounded bg-slate-100" />

                  </div>

                ))}

              </div>

            ) : (

              <div data-testid="admin-users-kpis" className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">

                <div className="p-4 rounded-xl bg-white border border-slate-200/80 shadow-xs space-y-1 min-w-0">

                  <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">

                    <Users className="w-3.5 h-3.5 text-[#1E3A8A]" /> Tổng học viên

                  </div>

                  <div className="text-2xl font-black text-slate-900 tabular-nums">{totalUsersCount}</div>

                  <div className="text-[10px] text-slate-400 font-medium">Theo bộ lọc hiện tại</div>

                </div>



                <div className="p-4 rounded-xl bg-white border border-slate-200/80 shadow-xs space-y-1 min-w-0">

                  <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">

                    <Crown className="w-3.5 h-3.5 text-amber-500" /> Học viên VIP Pro

                  </div>

                  <div className="text-2xl font-black text-amber-600 tabular-nums">

                    {userRoleCounts.vip ?? '—'}

                  </div>

                  <div className="text-[10px] text-amber-600 font-semibold">Toàn quyền tính năng AI</div>

                </div>



                <div className="p-4 rounded-xl bg-white border border-slate-200/80 shadow-xs space-y-1 min-w-0">

                  <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">

                    <BookOpen className="w-3.5 h-3.5 text-slate-500" /> Học viên Thường

                  </div>

                  <div className="text-2xl font-black text-slate-700 tabular-nums">

                    {userRoleCounts.student ?? '—'}

                  </div>

                  <div className="text-[10px] text-slate-400 font-medium">Gói chuẩn miễn phí</div>

                </div>



                <div className="p-4 rounded-xl bg-white border border-slate-200/80 shadow-xs space-y-1 min-w-0">

                  <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">

                    <Shield className="w-3.5 h-3.5 text-rose-500" /> Quản trị viên

                  </div>

                  <div className="text-2xl font-black text-rose-600 tabular-nums">

                    {userRoleCounts.admin ?? '—'}

                  </div>

                  <div className="text-[10px] text-slate-400 font-medium">Quản lý hệ thống</div>

                </div>

              </div>

            )}



            {/* Toolbar: Search, Filters & Actions */}

            <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200/80 shadow-xs">

              <div className="flex items-center gap-2 flex-1 max-w-md">

                <div className="relative w-full">

                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />

                  <input

                    type="text"

                    placeholder="Tìm theo tên hoặc email người dùng..."

                    aria-label="Tìm người dùng theo tên, email hoặc ID"

                    value={userSearch}

                    onChange={(e) => {

                      setUserSearch(e.target.value);

                      loadAdminUsers(1, e.target.value);

                    }}

                    className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A] bg-slate-50/50"

                  />

                </div>

              </div>



              <div className="flex flex-wrap items-center gap-2">

                {(['all', 'vip', 'student', 'admin'] as const).map((r) => (

                  <button

                    key={r}

                    type="button"

                    onClick={() => { setUserRoleFilter(r); loadAdminUsers(1, userSearch, r); }}

                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${

                      userRoleFilter === r

                        ? 'bg-[#1E3A8A] text-white shadow-xs'

                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'

                    }`}

                  >

                    {r === 'all' ? 'Tất cả' : r === 'vip' ? 'VIP Pro' : r === 'student' ? 'Học viên' : 'Admin'}

                  </button>

                ))}



                <select aria-label="Trạng thái người dùng" value={userActiveFilter} onChange={e => {

                  const value = e.target.value as typeof userActiveFilter;

                  setUserActiveFilter(value); loadAdminUsers(1, userSearch, userRoleFilter, value);

                }} className="min-h-11 rounded-lg border border-slate-200 bg-white px-3 text-xs">

                  <option value="all">Mọi trạng thái</option><option value="active">Đang hoạt động</option><option value="inactive">Đã vô hiệu hóa</option>

                </select>

                <select aria-label="Sắp xếp người dùng" value={userSort} onChange={e => {

                  const value = e.target.value as typeof userSort;

                  setUserSort(value); loadAdminUsers(1, userSearch, userRoleFilter, userActiveFilter, value);

                }} className="min-h-11 rounded-lg border border-slate-200 bg-white px-3 text-xs">

                  <option value="newest">Mới nhất</option><option value="oldest">Cũ nhất</option><option value="name">Theo tên</option><option value="email">Theo email</option>

                </select>



                <button

                  type="button"

                  onClick={() => setIsCreateUserModalOpen(true)}

                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold bg-[#1E3A8A] hover:bg-[#172554] text-white shadow-xs transition-all cursor-pointer"

                >

                  <Plus className="w-3.5 h-3.5" />

                  <span>Thêm học viên</span>

                </button>



                <button

                  type="button"

                  onClick={() => loadAdminUsers(userPage, userSearch)}

                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors cursor-pointer"

                  title="Tải lại danh sách"

                >

                  <RefreshCw className="w-3.5 h-3.5" />

                </button>

              </div>

            </div>



            {/* User List Table */}

            {loadingUsers ? (

              <div data-testid="admin-users-skeleton" className="bg-white rounded-xl border border-slate-200/80 shadow-xs overflow-hidden animate-pulse">

                <div className="block md:hidden divide-y divide-slate-100">

                  {[1, 2, 3, 4].map((i) => (

                    <div key={i} className="p-4 space-y-3">

                      <div className="flex items-center justify-between gap-2">

                        <div className="flex items-center gap-2.5">

                          <div className="w-10 h-10 rounded-full bg-slate-200 shrink-0" />

                          <div className="space-y-1.5">

                            <div className="h-3.5 w-32 rounded bg-slate-200" />

                            <div className="h-3 w-44 rounded bg-slate-100" />

                          </div>

                        </div>

                        <div className="h-5 w-16 rounded-md bg-slate-200" />

                      </div>

                      <div className="flex gap-2">

                        <div className="h-8 flex-1 rounded-xl bg-slate-100" />

                        <div className="h-8 flex-1 rounded-xl bg-slate-100" />

                      </div>

                    </div>

                  ))}

                </div>

                <div className="hidden md:block p-4 space-y-3">

                  <div className="h-9 rounded-xl bg-slate-100" />

                  {[1, 2, 3, 4, 5].map((i) => (

                    <div key={i} className="grid grid-cols-5 gap-4 py-2.5 border-b border-slate-100 items-center">

                      <div className="flex items-center gap-2.5">

                        <div className="w-8 h-8 rounded-full bg-slate-200 shrink-0" />

                        <div className="space-y-1.5 flex-1">

                          <div className="h-3.5 w-28 rounded bg-slate-200" />

                          <div className="h-2.5 w-36 rounded bg-slate-100" />

                        </div>

                      </div>

                      <div className="h-5 w-20 rounded-md bg-slate-200" />

                      <div className="h-5 w-20 rounded-md bg-slate-100" />

                      <div className="h-3.5 w-24 rounded bg-slate-100" />

                      <div className="h-8 w-28 rounded-xl bg-slate-200 ml-auto" />

                    </div>

                  ))}

                </div>

              </div>

            ) : adminUsers.length === 0 ? (

              <div className="bg-white p-12 text-center text-xs text-slate-400 rounded-xl border border-slate-200 space-y-2">

                <Users className="w-8 h-8 text-slate-300 mx-auto" />

                <p>Không tìm thấy người dùng nào phù hợp với bộ lọc.</p>

              </div>

            ) : (

              <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs overflow-hidden">

                {/* Mobile User Card Stack (sm:hidden) */}

                <div className="block md:hidden divide-y divide-slate-100">

                  {adminUsers.map((u) => (

                    <div key={u.id} className="p-4 space-y-3">

                      <div className="flex items-center justify-between">

                        <div className="flex items-center gap-2.5">

                          <div className="w-10 h-10 rounded-full bg-slate-200 overflow-hidden flex items-center justify-center font-bold text-slate-600 text-xs shrink-0">

                            {u.avatar_url ? (

                              <img src={u.avatar_url} alt="" className="w-full h-full object-cover" />

                            ) : (

                              (cleanDisplayName(u.full_name) || u.full_name || 'U').charAt(0)

                            )}

                          </div>

                          <div className="min-w-0">

                            <div className="font-bold text-slate-900 flex items-center gap-1.5 text-sm">

                              <span className="truncate">#{u.id} · {cleanDisplayName(u.full_name) || 'Chưa đặt tên'}</span>

                            </div>

                            <div className="text-[10px] text-slate-400">ID: #{u.id} • {u.created_at || 'Mới'}</div>

                          </div>

                        </div>

                        {u.is_active !== false ? (

                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap shrink-0">

                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> Hoạt động

                          </span>

                        ) : (

                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-bold bg-slate-100 text-slate-500 border border-slate-200 whitespace-nowrap shrink-0">

                            <XCircle className="w-3 h-3 text-slate-400" /> Tạm khóa

                          </span>

                        )}

                      </div>



                      <div className="flex items-center justify-between text-xs pt-1">

                        <div className="font-mono text-slate-600 truncate max-w-[200px]">{u.email}</div>

                        <span className="px-2.5 py-1 rounded-md text-[10px] font-bold bg-[#EEF2FF] text-[#1E3A8A] border border-[#C7D2FE]">

                          Target {u.target_score || 650}+

                        </span>

                      </div>



                      <div className="flex items-center justify-between pt-2 border-t border-slate-100 gap-2">

                        <div>

                          {u.role === 'admin' ? (

                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 whitespace-nowrap shrink-0">

                              <Shield className="w-3 h-3 text-rose-600" /> Quản trị viên

                            </span>

                          ) : u.role === 'vip' ? (

                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 shadow-2xs whitespace-nowrap shrink-0">

                              <Crown className="w-3 h-3 text-amber-500" /> VIP Pro

                            </span>

                          ) : (

                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-600 whitespace-nowrap shrink-0">

                              Học viên Thường

                            </span>

                          )}

                        </div>



                        <div className="flex items-center gap-1.5">

                          <button

                            type="button"

                            onClick={() => handleToggleVip(u.id)}

                            className={`px-3 py-1.5 min-h-[38px] rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${

                              u.role === 'vip'

                                ? 'bg-amber-100 text-amber-800 hover:bg-amber-200 border border-amber-300'

                                : 'bg-slate-100 hover:bg-amber-50 text-slate-700 hover:text-amber-700 border border-slate-200'

                            }`}

                          >

                            <Crown className="w-3.5 h-3.5 text-amber-500" />

                            <span>{u.role === 'vip' ? 'Hạ VIP' : 'Cấp VIP'}</span>

                          </button>

                          <button

                            type="button"

                            onClick={() => handleOpenEditUser(u)}

                            className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[38px] text-xs font-semibold bg-[#EEF2FF] text-[#1E3A8A] hover:bg-indigo-100 rounded-md border border-[#C7D2FE] transition-colors cursor-pointer"

                          >

                            <Edit2 className="w-3.5 h-3.5" />

                            <span>Sửa</span>

                          </button>

                          <button

                            type="button"

                            onClick={() => handleToggleUserStatus(u.id, u.is_active !== false)}

                            className={`p-2 min-h-[38px] min-w-[38px] rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${

                              u.is_active !== false

                                ? 'text-slate-400 hover:text-red-600 hover:bg-red-50 border-slate-200'

                                : 'text-emerald-600 hover:bg-emerald-50 border-emerald-200'

                            }`}

                          >

                            {u.is_active !== false ? (

                              <XCircle className="w-4 h-4" />

                            ) : (

                              <CheckCircle2 className="w-4 h-4" />

                            )}

                          </button>

                        </div>

                      </div>

                    </div>

                  ))}

                </div>



                {/* Desktop Table View (hidden sm:block) */}

                <div className="hidden md:block w-full overflow-x-auto">

                  <table className="w-full min-w-[820px] text-left text-xs text-slate-600">

                    <thead className="bg-stone-50/90 dark:bg-slate-800/70 border-b border-slate-200/80 dark:border-slate-700 text-[11px] font-semibold text-stone-500 dark:text-slate-400 uppercase tracking-wider">

                      <tr>

                        <th className="py-3 px-4 whitespace-nowrap">Học viên</th>

                        <th className="py-3 px-4 whitespace-nowrap">Email</th>

                        <th className="py-3 px-4 whitespace-nowrap">Gói học / Vai trò</th>

                        <th className="py-3 px-4 whitespace-nowrap">Target Điểm</th>

                        <th className="py-3 px-4 whitespace-nowrap">Trạng thái</th>

                        <th className="py-3 px-4 pr-4 text-right whitespace-nowrap">Chỉnh sửa & Cấu hình</th>

                      </tr>

                    </thead>

                    <tbody className="divide-y divide-slate-100">

                      {adminUsers

                        .map((u) => (

                          <tr key={u.id} className="hover:bg-slate-50/70 transition-colors">

                            <td className="py-3.5 px-4">

                              <div className="flex items-center gap-2.5">

                                <div className="w-9 h-9 rounded-full bg-slate-200 overflow-hidden flex items-center justify-center font-bold text-slate-600 text-xs shrink-0">

                                  {u.avatar_url ? (

                                    <img src={u.avatar_url} alt="" className="w-full h-full object-cover" />

                                  ) : (

                                    (cleanDisplayName(u.full_name) || u.full_name || 'U').charAt(0)

                                  )}

                                </div>

                                <div className="min-w-0">

                                  <div className="font-bold text-slate-900 flex items-center gap-1.5">

                                    <span className="whitespace-nowrap">{cleanDisplayName(u.full_name) || 'Chưa đặt tên'}</span>

                                  </div>

                                  <div className="text-[10px] text-slate-400">ID: #{u.id} • Ngày tạo: {u.created_at || 'Mới'}</div>

                                </div>

                              </div>

                            </td>

                            <td className="py-3.5 px-4 font-mono text-[11px] text-slate-700">{u.email}</td>

                            <td className="py-3.5 px-4">

                              {u.role === 'admin' ? (

                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 whitespace-nowrap shrink-0">

                                  <Shield className="w-3 h-3 text-rose-600" /> Quản trị viên

                                </span>

                              ) : u.role === 'vip' ? (

                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 shadow-2xs whitespace-nowrap shrink-0">

                                  <Crown className="w-3 h-3 text-amber-500" /> VIP Pro

                                </span>

                              ) : (

                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-600 whitespace-nowrap shrink-0">

                                  Học viên Thường

                                </span>

                              )}

                            </td>

                            <td className="py-3.5 px-4">

                              <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-[#EEF2FF] text-[#1E3A8A] border border-[#C7D2FE]">

                                {u.target_score || 650}+

                              </span>

                            </td>

                            <td className="py-3.5 px-4">

                              {u.is_active !== false ? (

                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap shrink-0">

                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> Hoạt động

                                </span>

                              ) : (

                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-500 border border-slate-200 whitespace-nowrap shrink-0">

                                  <XCircle className="w-3 h-3 text-slate-400" /> Tạm khóa

                                </span>

                              )}

                            </td>

                            <td className="py-3.5 px-4 text-right">

                              <div className="inline-flex items-center gap-1.5">

                                {/* Toggle VIP Fast Button */}

                                <button

                                  type="button"

                                  onClick={() => handleToggleVip(u.id)}

                                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${

                                    u.role === 'vip'

                                      ? 'bg-amber-100 text-amber-800 hover:bg-amber-200 border border-amber-300'

                                      : 'bg-slate-100 hover:bg-amber-50 text-slate-700 hover:text-amber-700 border border-slate-200'

                                  }`}

                                  title={u.role === 'vip' ? 'Hạ về gói thường' : 'Cấp quyền VIP Pro'}

                                >

                                  <Crown className="w-3 h-3 text-amber-500" />

                                  <span>{u.role === 'vip' ? 'Hạ VIP' : 'Cấp VIP'}</span>

                                </button>



                                {/* Full Edit Button */}

                                <button

                                  type="button"

                                  onClick={() => handleOpenEditUser(u)}

                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-[#EEF2FF] text-[#1E3A8A] hover:bg-indigo-100 rounded-md border border-[#C7D2FE] transition-colors cursor-pointer whitespace-nowrap shrink-0"

                                  title="Chỉnh sửa thông tin học viên & gói học"

                                >

                                  <Edit2 className="w-3 h-3" />

                                  <span>Sửa</span>

                                </button>



                                {/* Toggle Active / Lock Button */}

                                <button

                                  type="button"

                                  onClick={() => handleToggleUserStatus(u.id, u.is_active !== false)}

                                  className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${

                                    u.is_active !== false

                                      ? 'text-slate-400 hover:text-red-600 hover:bg-red-50 border-slate-200'

                                      : 'text-emerald-600 hover:bg-emerald-50 border-emerald-200'

                                  }`}

                                  title={u.is_active !== false ? 'Khóa tài khoản' : 'Mở khóa tài khoản'}

                                >

                                  {u.is_active !== false ? (

                                    <XCircle className="w-3.5 h-3.5" />

                                  ) : (

                                    <CheckCircle2 className="w-3.5 h-3.5" />

                                  )}

                                </button>

                              </div>

                            </td>

                          </tr>

                        ))}

                    </tbody>

                  </table>

                </div>



                <Pagination currentPage={userPage} totalPages={totalUserPages} totalItems={totalUsersCount} pageSize={USER_PAGE_SIZE} onPageChange={(page) => loadAdminUsers(page, userSearch)} itemLabel="người dùng" />

              </div>

            )}

          </div>

        )}



        {/* Tab: Revenue & VIP Orders */}

        {activeTab === 'revenue' && (

          <div className="space-y-5">

            <div className="flex items-center justify-between">

              <div>

                <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider">

                  Báo cáo doanh thu & Đơn hàng VIP

                </h3>

                <p className="text-xs text-slate-500 mt-0.5">

                  Thống kê doanh thu từ các gói học viên VIP Pro và giao dịch kích hoạt

                </p>

              </div>

              <button

                onClick={loadAdminRevenue}

                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 shadow-xs cursor-pointer"

              >

                <RefreshCw className="w-3.5 h-3.5" /> Làm mới

              </button>

            </div>



            {approvalError && (
              <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-rose-200 p-3 text-sm text-rose-700">
                <span>{approvalError.message}</span>
                {!approvalError.alreadySettled && (
                  <button type="button" className="font-semibold underline" disabled={pendingOrders.includes(approvalError.orderId)}
                    onClick={() => void handleApprovePayment(approvalError.orderId)}>Thử lại</button>
                )}
              </div>
            )}
            {loadingRevenue && !revenueStats ? (
              <div data-testid="admin-revenue-skeleton" className="space-y-4 animate-pulse">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="p-4 rounded-xl bg-white dark:bg-[#131C31] border border-[#E7E5E4] dark:border-slate-800 space-y-2.5">
                      <div className="h-3.5 w-28 max-w-full rounded bg-stone-200 dark:bg-slate-800" />
                      <div className="h-7 w-32 max-w-full rounded bg-stone-200 dark:bg-slate-800" />
                      <div className="h-3 w-24 max-w-full rounded bg-stone-100 dark:bg-slate-800/70" />
                    </div>
                  ))}
                </div>
                <div className="p-4 rounded-xl bg-white dark:bg-[#131C31] border border-[#E7E5E4] dark:border-slate-800 space-y-3">
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="h-12 rounded-lg bg-stone-100 dark:bg-slate-800/70" />
                  ))}
                </div>
              </div>
            ) : revenueError && !revenueStats ? (
              <div role="alert" className="bg-white dark:bg-[#131C31] rounded-xl border border-rose-200 dark:border-rose-900 p-8 text-center space-y-3">
                <p className="text-sm font-semibold text-rose-700 dark:text-rose-300">{revenueError}</p>
                <button type="button" onClick={loadAdminRevenue} className="px-4 py-2 rounded-lg bg-[#1E3A8A] text-white text-xs font-bold cursor-pointer">Thử lại</button>
              </div>
            ) : (

              <>

                <div data-testid="admin-revenue-kpis" className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">

                  <div className="p-4 rounded-xl bg-white border border-slate-200/80 shadow-xs space-y-1">

                    <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">

                      <DollarSign className="w-3.5 h-3.5 text-emerald-500" /> Tổng doanh thu

                    </div>

                    <div className="break-words text-lg sm:text-2xl font-black text-slate-900 tabular-nums">

                      {Number(revenueStats?.total_revenue || 0).toLocaleString('vi-VN')} <span className="text-xs font-bold text-slate-400">VND</span>

                    </div>

                    <div className="text-[10px] text-emerald-600 font-semibold">Tất cả giao dịch thành công</div>

                  </div>



                  <div className="p-4 rounded-xl bg-white border border-slate-200/80 shadow-xs space-y-1">

                    <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">

                      <Clock className="w-3.5 h-3.5 text-blue-500" /> Doanh thu tháng (30 ngày)

                    </div>

                    <div className="break-words text-lg sm:text-2xl font-black text-blue-600 tabular-nums">

                      {Number(revenueStats?.monthly_revenue || 0).toLocaleString('vi-VN')} <span className="text-xs font-bold text-slate-400">VND</span>

                    </div>

                    <div className="text-[10px] text-slate-400 font-medium">Tháng hiện tại</div>

                  </div>



                  <div className="p-4 rounded-xl bg-white border border-slate-200/80 shadow-xs space-y-1">

                    <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">

                      <Crown className="w-3.5 h-3.5 text-amber-500" /> Học viên VIP

                    </div>

                    <div className="text-2xl font-black text-amber-600">

                      {revenueStats?.total_vip_users || 0} <span className="text-xs font-bold text-slate-400">học viên</span>

                    </div>

                    <div className="text-[10px] text-slate-400 font-medium">Đang sử dụng gói VIP Pro</div>

                  </div>



                  <div className="p-4 rounded-xl bg-white border border-slate-200/80 shadow-xs space-y-1">

                    <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">

                      <CreditCard className="w-3.5 h-3.5 text-purple-500" /> Tỷ lệ chuyển đổi

                    </div>

                    <div className="text-2xl font-black text-purple-600">

                      {revenueStats?.conversion_rate || '0%'}

                    </div>

                    <div className="text-[10px] text-slate-400 font-medium">Học viên thường sang VIP</div>

                  </div>

                </div>



                <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-5 space-y-3">

                  <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">

                    Đơn hàng kích hoạt gói học gần đây

                  </h4>

                  {revenueStats?.recent_orders && revenueStats.recent_orders.length > 0 ? (

                    <>

                      {/* Mobile Orders Card Stack (sm:hidden) */}

                      <div className="block md:hidden divide-y divide-slate-100 rounded-xl border border-slate-100 overflow-hidden mb-3">

                        {ordersPagination.paginatedData.map((ord: any) => (

                          <div key={ord.id || ord.raw_id} className="p-3.5 space-y-2 bg-white">

                            <div className="flex items-center justify-between">

                              <span className="font-mono font-bold text-xs text-slate-800">#{ord.id}</span>

                              {ord.raw_status === 'COMPLETED' || ord.status === 'Thành công' ? (

                                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">

                                  Thành công

                                </span>

                              ) : (

                                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">

                                  Chờ duyệt

                                </span>

                              )}

                            </div>

                            <div>

                              <div className="font-bold text-xs text-slate-900">{ord.user_name}</div>

                              <div className="text-[10px] text-slate-400 font-mono truncate">{ord.email}</div>

                            </div>

                            <div className="flex items-center justify-between text-xs pt-1.5 border-t border-slate-50">

                              <span className="font-semibold text-blue-600">{ord.plan_name || ord.package_name}</span>

                              <span className="font-bold text-slate-900">{ord.formatted_amount || `${Number(ord.amount).toLocaleString()} đ`}</span>

                            </div>

                            <div className="text-[10px] text-slate-400 pt-0.5">
                              {ord.completed_at ? `Thanh toán ${ord.completed_at}` : `Tạo đơn ${ord.created_at}`}
                            </div>

                            {!(ord.raw_status === 'COMPLETED' || ord.status === 'Thành công') && ord.raw_id && (

                              <button

                                type="button"

                                onClick={() => handleApprovePayment(ord.raw_id)}
                                disabled={pendingOrders.includes(ord.raw_id)}

                                className="w-full mt-2 py-2 min-h-[38px] rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-2xs transition-colors cursor-pointer flex items-center justify-center gap-1.5"

                              >

                                <CheckCircle2 className="w-3.5 h-3.5" />

                                <span>{pendingOrders.includes(ord.raw_id) ? 'Đang duyệt…' : 'Duyệt tay đơn hàng'}</span>

                              </button>

                            )}

                          </div>

                        ))}

                      </div>



                      {/* Desktop Table View (hidden sm:block) */}

                      <div className="hidden md:block w-full overflow-x-auto">

                      <table className="w-full min-w-[760px] text-left text-xs text-slate-600">

                        <thead className="bg-stone-50/90 dark:bg-slate-800/70 border-b border-slate-200/80 dark:border-slate-700 text-[11px] font-semibold text-stone-500 dark:text-slate-400 uppercase tracking-wider">

                          <tr>

                            <th className="py-2.5 px-3 whitespace-nowrap">Mã đơn</th>

                            <th className="py-2.5 px-3 whitespace-nowrap">Học viên</th>

                            <th className="py-2.5 px-3 whitespace-nowrap">Gói học</th>

                            <th className="py-2.5 px-3 whitespace-nowrap">Số tiền</th>

                            <th className="py-2.5 px-3 whitespace-nowrap">Thời gian</th>

                            <th className="py-2.5 px-3 whitespace-nowrap">Trạng thái</th>

                          </tr>

                        </thead>

                        <tbody className="divide-y divide-slate-100">

                          {ordersPagination.paginatedData.map((ord: any) => (

                            <tr key={ord.id || ord.raw_id} className="hover:bg-slate-50/70">

                              <td className="py-2.5 px-3 font-mono font-bold text-slate-800">#{ord.id}</td>

                              <td className="py-2.5 px-3">

                                <div className="font-bold text-slate-900">{ord.user_name}</div>

                                <div className="text-[10px] text-slate-400">{ord.email}</div>

                              </td>

                              <td className="py-2.5 px-3 font-semibold text-blue-600">{ord.plan_name || ord.package_name}</td>

                              <td className="py-2.5 px-3 font-bold text-slate-900 whitespace-nowrap tabular-nums">{ord.formatted_amount || `${Number(ord.amount).toLocaleString()} đ`}</td>

                              <td className="py-2.5 px-3 text-slate-400 whitespace-nowrap">
                                <div>{ord.completed_at || ord.created_at}</div>
                                <div className="text-[10px]">{ord.completed_at ? 'Thanh toán' : 'Tạo đơn'}</div>
                              </td>

                              <td className="py-2.5 px-3">

                                {ord.raw_status === 'COMPLETED' || ord.status === 'Thành công' ? (

                                  <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">

                                    Thành công

                                  </span>

                                ) : (

                                  <div className="flex items-center gap-2">

                                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">

                                      Chờ duyệt

                                    </span>

                                    {ord.raw_id && (

                                      <button

                                        type="button"

                                        onClick={() => handleApprovePayment(ord.raw_id)}
                                disabled={pendingOrders.includes(ord.raw_id)}

                                        className="px-2 py-0.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold shadow-2xs transition-colors cursor-pointer"

                                      >

                                        {pendingOrders.includes(ord.raw_id) ? 'Đang duyệt…' : 'Duyệt tay'}

                                      </button>

                                    )}

                                  </div>

                                )}

                              </td>

                            </tr>

                          ))}

                        </tbody>

                      </table>

                    </div>

                  <Pagination currentPage={ordersPagination.currentPage} totalPages={ordersPagination.totalPages} totalItems={ordersPagination.totalItems} pageSize={ordersPagination.pageSize} onPageChange={ordersPagination.setPage} pageSizeOptions={[6, 12, 30]} onPageSizeChange={ordersPagination.setPageSize} itemLabel="đơn hàng" />

                </>

                  ) : (

                    <div className="py-6 text-center text-xs text-slate-400">

                      Chưa có phát sinh đơn hàng mới trong kỳ.

                    </div>

                  )}

                </div>

              </>

            )}

          </div>

        )}





        {/* Tab: Banking Configuration & VietQR Auto-Deposit */}

        {activeTab === 'banking' && (
          <AdminBankingCard section="config" />
        )}
        {activeTab === 'transactions' && (
          <AdminBankingCard section="transactions" />
        )}
        {activeTab === 'backup' && (
          <section aria-label="Sao lưu dữ liệu hệ thống" className="rounded-xl border border-[#E7E5E4] dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
            <div className="space-y-1">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">Sao lưu cơ sở dữ liệu (.zip)</h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Tạo và tải về bản chụp nhất quán của cơ sở dữ liệu <code>platform.db</code> cùng danh mục đề thi <code>tests_catalog.json</code>.
              </p>
            </div>
            {backupError && (
              <div role="alert" className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-sm font-medium text-rose-700 dark:text-rose-300">
                {backupError}
              </div>
            )}
            <div>
              <button
                type="button"
                disabled={backupDownloading}
                onClick={handleDownloadBackup}
                className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] dark:bg-indigo-600 dark:hover:bg-indigo-700 px-3.5 sm:px-5 py-2.5 text-sm font-bold text-white shadow-xs transition-colors disabled:opacity-60 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>{backupDownloading ? 'Đang đóng gói bản sao lưu...' : 'Tải bản sao lưu (.zip)'}</span>
              </button>
            </div>
          </section>
        )}



        {/* Tab: Quản lý mã giảm giá (Mockup 07) */}

        {activeTab === 'coupons' && (

          <AdminCouponsPanel />

        )}



        {/* Tab: Đối soát hoa hồng giới thiệu (Mockup 08) */}

        {activeTab === 'affiliate' && (

          <AdminAffiliatePanel />

        )}



        {/* Tab: Banner & Quảng cáo đối tác */}

        {activeTab === 'ads' && (

          <AdminAdsPanel />

        )}



        {/* Tab: Quản lý Góp ý & Báo lỗi học viên */}

        {activeTab === 'feedbacks' && (

          <AdminFeedbackPanel onPendingCountChange={setPendingFeedbackCount} />

        )}



        {/* Tab: Khảo sát đầu vào sau khi đăng ký */}

        {activeTab === 'surveys' && (

          <AdminOnboardingSurveysPanel />

        )}



        {/* Tab: Multi-Provider AI Configuration (Gemini, Groq, OpenRouter, Cerebras) */}

        {activeTab === 'gemini' && (() => {

          const providersList = [

            {

              id: 'gemini',

              name: 'Google Gemini',

              badge: '1.000.000 Tokens • Khuyên dùng',

              desc: 'Context 1 triệu token, 1.500 lượt/ngày miễn phí, tốc độ ~200ms, hỗ trợ chấm bài và đề thi.',

              icon: Sparkles,

              color: 'purple',

              placeholder: 'Dán Gemini API key (bắt đầu bằng AIzaSy...)'

            },

            {

              id: 'groq',

              name: 'Groq Cloud',

              badge: 'Siêu tốc LPU 500 tok/s • Llama 3.3 70B',

              desc: 'Tốc độ phản hồi nhanh nhất thế giới trên chip LPU, context 128.000 tokens, 100% miễn phí không cần thẻ.',

              icon: Zap,

              color: 'amber',

              placeholder: 'Dán Groq API key (bắt đầu bằng gsk_...)'

            },

            {

              id: 'openrouter',

              name: 'OpenRouter Free',

              badge: 'DeepSeek R1 Free • Llama 3.3 Free',

              desc: 'Tổng hợp các mô hình mã nguồn mở miễn phí hàng đầu: DeepSeek R1, Llama 3.3 70B, Qwen 2.5.',

              icon: Layers,

              color: 'blue',

              placeholder: 'Dán OpenRouter API key (bắt đầu bằng sk-or-v1-...)'

            },

            {

              id: 'cerebras',

              name: 'Cerebras Cloud',

              badge: 'Wafer-Scale 1.800 tok/s • 1M token/ngày',

              desc: 'Siêu máy tính wafer-scale, 1.000.000 tokens/ngày miễn phí, mô hình Llama 3.3 70B cực kỳ thông minh.',

              icon: Cpu,

              color: 'emerald',

              placeholder: 'Dán Cerebras API key (bắt đầu bằng csk-...)'

            }

          ];



          const currentProviderConf = providersList.find((p) => p.id === selectedAIProvider) || providersList[0];

          const providerInfo = aiProvidersData?.providers?.[selectedAIProvider] || {

            name: currentProviderConf.name,

            description: currentProviderConf.desc,

            signup_url: selectedAIProvider === 'groq'

              ? 'https://console.groq.com/keys'

              : selectedAIProvider === 'openrouter'

              ? 'https://openrouter.ai/keys'

              : selectedAIProvider === 'cerebras'

              ? 'https://cloud.cerebras.ai/'

              : 'https://aistudio.google.com/app/apikey',

            models: selectedAIProvider === 'groq'

              ? ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'mixtral-8x7b-32768']

              : selectedAIProvider === 'openrouter'

              ? ['deepseek/deepseek-r1:free', 'meta-llama/llama-3.3-70b-instruct:free', 'google/gemini-2.0-flash-exp:free', 'qwen/qwen-2.5-72b-instruct:free']

              : selectedAIProvider === 'cerebras'

              ? ['llama3.3-70b', 'llama3.1-8b']

              : ['gemini-3.1-flash-lite', 'gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-3.8-flash', 'gemini-flash-latest'],

            active_model: selectedAIProvider === 'gemini' ? (selectedPrimaryModel || 'gemini-3.1-flash-lite') : '',

            keys: selectedAIProvider === 'gemini' ? geminiKeys : [],

            keys_count: selectedAIProvider === 'gemini' ? geminiKeys.length : 0

          };



          const providerKeys = providerInfo.keys || [];

          const isCurrentPrimary = (aiProvidersData?.primary_provider || 'gemini') === selectedAIProvider;

          const _activeKeysCount = providerKeys.filter((k: any) => k.is_available).length;

          const currentTestResult = providerTestResults[selectedAIProvider] || (selectedAIProvider === 'gemini' ? geminiTestResult : null);

          const isTesting = testingProvider[selectedAIProvider] || (selectedAIProvider === 'gemini' && testingGeminiKey);



          return (

            <div className="space-y-6">

              {/* Top Notifications */}

              {geminiSaveMessage && (

                <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold rounded-lg flex items-center gap-2.5 shadow-xs">

                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />

                  <span>{geminiSaveMessage}</span>

                </div>

              )}



              {/* Status Summary Banner */}

              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">

                <div className="bg-white p-5 rounded-xl border border-slate-200/80 shadow-xs flex items-center gap-4 min-w-0">

                  <div className="w-12 h-12 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">

                    <Key className="w-6 h-6" />

                  </div>

                  <div className="min-w-0 flex-1">

                    <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Tổng số Key Pool</div>

                    <div className="text-xl font-black text-slate-900 mt-0.5">

                      {totalAllKeys} API Keys

                    </div>

                    <div className="text-[11px] text-emerald-600 font-semibold flex items-center gap-1 mt-0.5">

                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />

                      4 Nhà cung cấp AI Miễn phí tích hợp

                    </div>

                  </div>

                </div>



                <div className="bg-white p-5 rounded-xl border border-slate-200/80 shadow-xs flex items-center gap-4 min-w-0">

                  <div className="w-12 h-12 rounded-lg bg-teal-50 text-teal-700 border border-teal-200 flex items-center justify-center shrink-0">

                    <Sparkles className="w-6 h-6" />

                  </div>

                  <div className="min-w-0 flex-1">

                    <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Mô hình chính (Ưu tiên số 1)</div>

                    <div className="text-base font-black text-teal-700 mt-0.5 font-mono truncate">

                      {(aiProvidersData?.primary_provider || 'gemini').toUpperCase()} • {providerInfo.active_model || 'gemini-3.1-flash-lite'}

                    </div>

                    <div className="text-[11px] text-slate-500 font-medium">Được gọi đầu tiên cho mọi câu hỏi & chấm bài</div>

                  </div>

                </div>



                <div className="bg-white p-5 rounded-xl border border-slate-200/80 shadow-xs flex items-center gap-4 min-w-0">

                  <div className="w-12 h-12 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">

                    <Zap className="w-6 h-6" />

                  </div>

                  <div className="min-w-0 flex-1">

                    <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Tự động Failover 24/7</div>

                    <div className="text-xs font-bold text-slate-800 mt-0.5 truncate">

                      Gemini → Groq → OpenRouter → Cerebras

                    </div>

                    <div className="text-[11px] text-slate-400 font-medium">Tự chuyển nền tảng khi hết quota hoặc lỗi 429</div>

                  </div>

                </div>

              </div>



              {/* Provider Selector Tabs */}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">

                {providersList.map((p) => {

                  const isSelected = selectedAIProvider === p.id;

                  const isPrimary = (aiProvidersData?.primary_provider || 'gemini') === p.id;

                  const pCount = aiProvidersData?.providers?.[p.id]?.keys_count ?? (p.id === 'gemini' ? geminiKeys.length : 0);

                  const IconComp = p.icon;



                  return (

                    <button

                      key={p.id}

                      type="button"

                      onClick={() => setSelectedAIProvider(p.id)}

                      className={`p-3.5 rounded-lg border-2 text-left transition-all cursor-pointer flex flex-col justify-between relative min-w-0 ${

                        isSelected

                          ? 'border-[#1E3A8A] bg-[#EEF2FF]/60 shadow-xs'

                          : 'border-slate-200 hover:border-slate-300 bg-white'

                      }`}

                    >

                      <div className="flex items-start justify-between gap-2">

                        <div className="flex items-center gap-2">

                          <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${

                            isSelected ? 'bg-[#1E3A8A] text-white' : 'bg-slate-100 text-slate-700'

                          }`}>

                            <IconComp className="w-4 h-4" />

                          </div>

                          <div>

                            <div className="font-bold text-xs text-slate-900">{p.name}</div>

                            <div className="text-[10px] text-slate-500">{pCount} key trong pool</div>

                          </div>

                        </div>



                        {isPrimary && (

                          <span className="px-1.5 py-0.5 rounded-md text-[9px] font-extrabold bg-teal-50 text-teal-700 border border-teal-200 whitespace-nowrap">

                            CHÍNH

                          </span>

                        )}

                      </div>



                      <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between text-[10px] font-medium text-slate-500">

                        <span className="truncate">{p.badge.split('•')[0]}</span>

                        <span className={`w-2 h-2 rounded-full ${pCount > 0 ? 'bg-emerald-500' : 'bg-slate-300'}`} />

                      </div>

                    </button>

                  );

                })}



                {/* 5th Tab: Guide on how to get free keys */}

                <button

                  type="button"

                  onClick={() => setSelectedAIProvider('guide')}

                  className={`p-3.5 rounded-lg border-2 text-left transition-all cursor-pointer flex flex-col justify-between relative min-w-0 ${

                    selectedAIProvider === 'guide'

                      ? 'border-[#1E3A8A] bg-[#EEF2FF]/60 shadow-xs'

                      : 'border-slate-200 hover:border-slate-300 bg-white'

                  }`}

                >

                  <div className="flex items-start justify-between gap-2">

                    <div className="flex items-center gap-2">

                      <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${

                        selectedAIProvider === 'guide' ? 'bg-[#1E3A8A] text-white' : 'bg-[#EEF2FF] text-[#1E3A8A]'

                      }`}>

                        <BookOpen className="w-4 h-4" />

                      </div>

                      <div>

                        <div className="font-bold text-xs text-slate-900">Hướng dẫn lấy Key</div>

                        <div className="text-[10px] text-slate-500">Miễn phí 100% không thẻ</div>

                      </div>

                    </div>

                  </div>



                  <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between text-[10px] font-medium text-indigo-600">

                    <span className="font-bold">Xem cách lấy chi tiết</span>

                    <ArrowRight className="w-3 h-3" />

                  </div>

                </button>

              </div>



              {selectedAIProvider === 'guide' ? (

                /* Dedicated Guide Workspace */

                <div className="bg-white p-6 sm:p-8 rounded-xl border border-slate-200/80 shadow-xs space-y-6 animate-in fade-in duration-200">

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-5">

                    <div>

                      <div className="flex items-center gap-2 text-indigo-600 font-bold text-xs uppercase tracking-wider mb-1">

                        <BookOpen className="w-4 h-4" />

                        <span>Tài liệu quản trị viên</span>

                      </div>

                      <h3 className="text-xl font-black text-slate-900">

                        Hướng dẫn cách lấy API Key miễn phí 100% (Không cần thẻ tín dụng)

                      </h3>

                      <p className="text-xs text-slate-500 mt-1">

                        Hệ thống TOEIC Master hỗ trợ 4 nền tảng AI tốt nhất thế giới. Chỉ mất 1 - 2 phút để lấy API key và kích hoạt cho website.

                      </p>

                    </div>



                    <div className="flex items-center gap-2 shrink-0">

                      <span className="px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-bold border border-emerald-200 flex items-center gap-1.5">

                        <CheckCircle2 className="w-3.5 h-3.5" />

                        Hoàn toàn miễn phí 0đ

                      </span>

                    </div>

                  </div>



                  {/* Pro Tip Box: Multi-Key Pool */}

                  <div className="p-4 rounded-xl bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200 text-xs text-blue-900 space-y-1.5">

                    <div className="font-bold flex items-center gap-2 text-blue-700">

                      <Sparkles className="w-4 h-4 text-blue-600 shrink-0" />

                      <span>💡 Mẹo Pro: Cách có hàng chục nghìn Token & Lượt gọi miễn phí mỗi ngày</span>

                    </div>

                    <p className="text-slate-600 leading-relaxed text-[11px]">

                      Hệ thống của bạn có tính năng <strong>Key Pool (Round-Robin)</strong>. Với mỗi nhà cung cấp (đặc biệt là Google Gemini & Groq), bạn có thể tạo 3 đến 5 tài khoản phụ (Gmail hoặc GitHub khác nhau), lấy 3 đến 5 API key rồi dán cùng lúc vào hệ thống. Web sẽ tự động phân phối tải luân phiên giữa các key, giúp bạn có từ <strong>4.500 đến 15.000 lượt chấm bài/ngày</strong> mà không tốn một đồng chi phí nào!

                    </p>

                  </div>



                  {/* 4 Providers Detailed Instructions */}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">

                    {/* 1. Google Gemini */}

                    <div className="p-5 rounded-xl border-2 border-purple-200 bg-purple-50/20 space-y-4 flex flex-col justify-between">

                      <div className="space-y-3">

                        <div className="flex items-center justify-between">

                          <div className="flex items-center gap-2">

                            <div className="w-8 h-8 rounded-xl bg-[#1E3A8A] text-white flex items-center justify-center font-bold">

                              1

                            </div>

                            <div>

                              <h4 className="font-bold text-sm text-slate-900">Google Gemini API</h4>

                              <span className="text-[10px] text-purple-700 font-bold">1.000.000 Tokens • Khuyên dùng số 1</span>

                            </div>

                          </div>

                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-purple-100 text-purple-800">

                            1.500 lượt/ngày

                          </span>

                        </div>



                        <div className="space-y-2 text-xs text-slate-700">

                          <div className="flex items-start gap-2">

                            <span className="w-5 h-5 rounded-md bg-purple-100 text-purple-700 flex items-center justify-center shrink-0 font-bold text-[10px]">1</span>

                            <span>Truy cập Google AI Studio: <strong className="text-purple-700 font-mono">aistudio.google.com/app/apikey</strong> bằng bất kỳ tài khoản Gmail nào.</span>

                          </div>

                          <div className="flex items-start gap-2">

                            <span className="w-5 h-5 rounded-md bg-purple-100 text-purple-700 flex items-center justify-center shrink-0 font-bold text-[10px]">2</span>

                            <span>Bấm nút màu xanh <strong>"Create API Key"</strong> (hoặc "Get API key").</span>

                          </div>

                          <div className="flex items-start gap-2">

                            <span className="w-5 h-5 rounded-md bg-purple-100 text-purple-700 flex items-center justify-center shrink-0 font-bold text-[10px]">3</span>

                            <span>Chọn <em>"Create API key in new project"</em> (hoặc project có sẵn) rồi bấm <strong>Create</strong>.</span>

                          </div>

                          <div className="flex items-start gap-2">

                            <span className="w-5 h-5 rounded-md bg-purple-100 text-purple-700 flex items-center justify-center shrink-0 font-bold text-[10px]">4</span>

                            <span>Sao chép chuỗi mã bắt đầu bằng <code className="bg-purple-100 text-purple-800 px-1 py-0.5 rounded font-mono">AIzaSy...</code>.</span>

                          </div>

                        </div>

                      </div>



                      <div className="pt-3 border-t border-purple-100 flex items-center gap-2">

                        <a

                          href="https://aistudio.google.com/app/apikey"

                          target="_blank"

                          rel="noopener noreferrer"

                          className="flex-1 py-2 px-3 rounded-xl bg-[#1E3A8A] hover:bg-[#172554] text-white text-xs font-bold text-center transition-colors flex items-center justify-center gap-1.5"

                        >

                          <span>Mở Google AI Studio</span>

                          <ExternalLink className="w-3.5 h-3.5" />

                        </a>

                        <button

                          type="button"

                          onClick={() => setSelectedAIProvider('gemini')}

                          className="py-2 px-3 rounded-lg bg-purple-100 hover:bg-purple-200 text-purple-800 text-xs font-bold transition-colors cursor-pointer"

                        >

                          Dán Key Gemini

                        </button>

                      </div>

                    </div>



                    {/* 2. Groq Cloud */}

                    <div className="p-5 rounded-xl border-2 border-amber-200 bg-amber-50/20 space-y-4 flex flex-col justify-between">

                      <div className="space-y-3">

                        <div className="flex items-center justify-between">

                          <div className="flex items-center gap-2">

                            <div className="w-8 h-8 rounded-xl bg-amber-500 text-white flex items-center justify-center font-bold">

                              2

                            </div>

                            <div>

                              <h4 className="font-bold text-sm text-slate-900">Groq Cloud (LPU Siêu Tốc)</h4>

                              <span className="text-[10px] text-amber-700 font-bold">500 tokens/s • Llama 3.3 70B</span>

                            </div>

                          </div>

                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-100 text-amber-800">

                            1.000 lượt/ngày

                          </span>

                        </div>



                        <div className="space-y-2 text-xs text-slate-700">

                          <div className="flex items-start gap-2">

                            <span className="w-5 h-5 rounded-md bg-amber-100 text-amber-700 flex items-center justify-center shrink-0 font-bold text-[10px]">1</span>

                            <span>Truy cập Groq Console: <strong className="text-amber-700 font-mono">console.groq.com/keys</strong>.</span>

                          </div>

                          <div className="flex items-start gap-2">

                            <span className="w-5 h-5 rounded-md bg-amber-100 text-amber-700 flex items-center justify-center shrink-0 font-bold text-[10px]">2</span>

                            <span>Đăng nhập bằng tài khoản <strong>Google</strong> hoặc <strong>GitHub</strong> (Không cần thẻ).</span>

                          </div>

                          <div className="flex items-start gap-2">

                            <span className="w-5 h-5 rounded-md bg-amber-100 text-amber-700 flex items-center justify-center shrink-0 font-bold text-[10px]">3</span>

                            <span>Bấm nút <strong>"Create API Key"</strong>, nhập tên gợi nhớ (ví dụ: <code className="bg-amber-100 text-amber-800 px-1 rounded">toeic-master</code>).</span>

                          </div>

                          <div className="flex items-start gap-2">

                            <span className="w-5 h-5 rounded-md bg-amber-100 text-amber-700 flex items-center justify-center shrink-0 font-bold text-[10px]">4</span>

                            <span>Sao chép mã bắt đầu bằng <code className="bg-amber-100 text-amber-800 px-1 py-0.5 rounded font-mono">gsk_...</code> <em>(Lưu ý: copy ngay vì key chỉ hiện 1 lần)</em>.</span>

                          </div>

                        </div>

                      </div>



                      <div className="pt-3 border-t border-amber-100 flex items-center gap-2">

                        <a

                          href="https://console.groq.com/keys"

                          target="_blank"

                          rel="noopener noreferrer"

                          className="flex-1 py-2 px-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold text-center transition-colors flex items-center justify-center gap-1.5"

                        >

                          <span>Mở Groq Console</span>

                          <ExternalLink className="w-3.5 h-3.5" />

                        </a>

                        <button

                          type="button"

                          onClick={() => setSelectedAIProvider('groq')}

                          className="py-2 px-3 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-800 text-xs font-bold transition-colors cursor-pointer"

                        >

                          Dán Key Groq

                        </button>

                      </div>

                    </div>



                    {/* 3. OpenRouter Free */}

                    <div className="p-5 rounded-xl border-2 border-blue-200 bg-blue-50/20 space-y-4 flex flex-col justify-between">

                      <div className="space-y-3">

                        <div className="flex items-center justify-between">

                          <div className="flex items-center gap-2">

                            <div className="w-8 h-8 rounded-xl bg-[#1E3A8A] text-white flex items-center justify-center font-bold">

                              3

                            </div>

                            <div>

                              <h4 className="font-bold text-sm text-slate-900">OpenRouter Free Models</h4>

                              <span className="text-[10px] text-blue-700 font-bold">DeepSeek R1 • Llama 3.3 Free</span>

                            </div>

                          </div>

                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-100 text-blue-800">

                            Miễn phí mã nguồn mở

                          </span>

                        </div>



                        <div className="space-y-2 text-xs text-slate-700">

                          <div className="flex items-start gap-2">

                            <span className="w-5 h-5 rounded-md bg-blue-100 text-blue-700 flex items-center justify-center shrink-0 font-bold text-[10px]">1</span>

                            <span>Truy cập trang quản lý key: <strong className="text-blue-700 font-mono">openrouter.ai/keys</strong>.</span>

                          </div>

                          <div className="flex items-start gap-2">

                            <span className="w-5 h-5 rounded-md bg-blue-100 text-blue-700 flex items-center justify-center shrink-0 font-bold text-[10px]">2</span>

                            <span>Đăng nhập bằng <strong>Google</strong> hoặc <strong>GitHub</strong>.</span>

                          </div>

                          <div className="flex items-start gap-2">

                            <span className="w-5 h-5 rounded-md bg-blue-100 text-blue-700 flex items-center justify-center shrink-0 font-bold text-[10px]">3</span>

                            <span>Bấm <strong>"Create Key"</strong>, đặt tên bất kỳ, ô <em>Credit Limit</em> để trống và bấm <strong>Create</strong>.</span>

                          </div>

                          <div className="flex items-start gap-2">

                            <span className="w-5 h-5 rounded-md bg-blue-100 text-blue-700 flex items-center justify-center shrink-0 font-bold text-[10px]">4</span>

                            <span>Sao chép key bắt đầu bằng <code className="bg-blue-100 text-blue-800 px-1 py-0.5 rounded font-mono">sk-or-v1-...</code>.</span>

                          </div>

                        </div>

                      </div>



                      <div className="pt-3 border-t border-blue-100 flex items-center gap-2">

                        <a

                          href="https://openrouter.ai/keys"

                          target="_blank"

                          rel="noopener noreferrer"

                          className="flex-1 py-2 px-3 rounded-xl bg-[#1E3A8A] hover:bg-[#172554] text-white text-xs font-bold text-center transition-colors flex items-center justify-center gap-1.5"

                        >

                          <span>Mở OpenRouter Keys</span>

                          <ExternalLink className="w-3.5 h-3.5" />

                        </a>

                        <button

                          type="button"

                          onClick={() => setSelectedAIProvider('openrouter')}

                          className="py-2 px-3 rounded-lg bg-blue-100 hover:bg-blue-200 text-blue-800 text-xs font-bold transition-colors cursor-pointer"

                        >

                          Dán Key OpenRouter

                        </button>

                      </div>

                    </div>



                    {/* 4. Cerebras Cloud */}

                    <div className="p-5 rounded-xl border-2 border-emerald-200 bg-emerald-50/20 space-y-4 flex flex-col justify-between">

                      <div className="space-y-3">

                        <div className="flex items-center justify-between">

                          <div className="flex items-center gap-2">

                            <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-bold">

                              4

                            </div>

                            <div>

                              <h4 className="font-bold text-sm text-slate-900">Cerebras Inference</h4>

                              <span className="text-[10px] text-emerald-700 font-bold">1.800 tokens/s • Wafer-Scale</span>

                            </div>

                          </div>

                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 text-emerald-800">

                            1M tokens/ngày

                          </span>

                        </div>



                        <div className="space-y-2 text-xs text-slate-700">

                          <div className="flex items-start gap-2">

                            <span className="w-5 h-5 rounded-md bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0 font-bold text-[10px]">1</span>

                            <span>Truy cập Cerebras Cloud: <strong className="text-emerald-700 font-mono">cloud.cerebras.ai</strong>.</span>

                          </div>

                          <div className="flex items-start gap-2">

                            <span className="w-5 h-5 rounded-md bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0 font-bold text-[10px]">2</span>

                            <span>Bấm <strong>Sign In</strong> / <strong>Sign Up</strong> với tài khoản Google hoặc Email.</span>

                          </div>

                          <div className="flex items-start gap-2">

                            <span className="w-5 h-5 rounded-md bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0 font-bold text-[10px]">3</span>

                            <span>Ở thanh menu bên trái, chọn mục <strong>API Keys</strong> và bấm <strong>+ Create New Key</strong>.</span>

                          </div>

                          <div className="flex items-start gap-2">

                            <span className="w-5 h-5 rounded-md bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0 font-bold text-[10px]">4</span>

                            <span>Sao chép chuỗi mã key bắt đầu bằng <code className="bg-emerald-100 text-emerald-800 px-1 py-0.5 rounded font-mono">csk-...</code>.</span>

                          </div>

                        </div>

                      </div>



                      <div className="pt-3 border-t border-emerald-100 flex items-center gap-2">

                        <a

                          href="https://cloud.cerebras.ai/"

                          target="_blank"

                          rel="noopener noreferrer"

                          className="flex-1 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold text-center transition-colors flex items-center justify-center gap-1.5"

                        >

                          <span>Mở Cerebras Cloud</span>

                          <ExternalLink className="w-3.5 h-3.5" />

                        </a>

                        <button

                          type="button"

                          onClick={() => setSelectedAIProvider('cerebras')}

                          className="py-2 px-3 rounded-lg bg-emerald-100 hover:bg-emerald-200 text-emerald-800 text-xs font-bold transition-colors cursor-pointer"

                        >

                          Dán Key Cerebras

                        </button>

                      </div>

                    </div>

                  </div>

                </div>

              ) : (

                /* Selected Provider Workspace Card */

                <div className="bg-white p-6 rounded-xl border border-slate-200/80 shadow-xs space-y-6">

                {/* Header of selected provider */}

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">

                  <div className="space-y-1">

                    <div className="flex items-center gap-2.5">

                      <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">

                        {currentProviderConf.name}

                      </h3>

                      <span className="px-2.5 py-0.5 text-[11px] font-bold rounded-md bg-slate-100 text-slate-700 border border-slate-200">

                        {currentProviderConf.badge}

                      </span>

                      {isCurrentPrimary && (

                        <span className="px-2.5 py-0.5 text-[11px] font-bold rounded-md bg-teal-50 text-teal-700 border border-teal-200 whitespace-nowrap">

                          Đang là Nhà cung cấp chính (Ưu tiên số 1)

                        </span>

                      )}

                    </div>

                    <p className="text-xs text-slate-500">{providerInfo.description || currentProviderConf.desc}</p>

                  </div>



                  <div className="flex flex-wrap items-center gap-2 shrink-0">

                    {!isCurrentPrimary && (

                      <button

                        type="button"

                        disabled={savingAISettings}

                        onClick={() => handleSetPrimaryProvider(selectedAIProvider)}

                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#EEF2FF] hover:bg-indigo-100 text-[#1E3A8A] border border-[#C7D2FE] text-xs font-bold rounded-lg transition-all cursor-pointer disabled:opacity-50"

                      >

                        <Crown className="w-3.5 h-3.5" />

                        <span>Đặt làm Mô hình Chính</span>

                      </button>

                    )}



                    <a

                      href={providerInfo.signup_url}

                      target="_blank"

                      rel="noopener noreferrer"

                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#EEF2FF] hover:bg-indigo-100 text-[#1E3A8A] text-xs font-bold rounded-lg transition-colors cursor-pointer"

                    >

                      <span>Lấy key miễn phí (Không cần thẻ)</span>

                      <ExternalLink className="w-3.5 h-3.5" />

                    </a>

                  </div>

                </div>



                {/* Section 1: Input & Add API Key */}

                <div className="space-y-3">

                  <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">

                    <Key className="w-4 h-4 text-[#1E3A8A]" />

                    Thêm API Key cho {currentProviderConf.name}

                  </h4>

                  <p className="text-xs text-slate-500">

                    Bạn có thể dán một hoặc nhiều API key (phân cách bằng dấu phẩy hoặc xuống dòng). Hệ thống sẽ tự động luân phiên Round-Robin để nhân gấp nhiều lần hạn mức token!

                  </p>



                  <div className="space-y-2">

                    <textarea

                      rows={2}

                      placeholder={currentProviderConf.placeholder}

                      value={providerKeyInputs[selectedAIProvider] || ''}

                      onChange={(e) => setProviderKeyInputs({ ...providerKeyInputs, [selectedAIProvider]: e.target.value })}

                      className="w-full px-3.5 py-2.5 text-xs font-mono rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A] bg-slate-50/50"

                    />



                    <div className="flex items-center gap-2">

                      <button

                        type="button"

                        disabled={savingGeminiKey || !providerKeyInputs[selectedAIProvider]?.trim()}

                        onClick={() => handleAddProviderKey(selectedAIProvider)}

                        className="inline-flex items-center gap-2 px-4 py-2 bg-[#1E3A8A] hover:bg-[#172554] text-white text-xs font-bold rounded-lg transition-all shadow-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"

                      >

                        {savingGeminiKey ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}

                        <span>Thêm Key vào Pool {currentProviderConf.name}</span>

                      </button>



                      <button

                        type="button"

                        onClick={() => setProviderKeyInputs({ ...providerKeyInputs, [selectedAIProvider]: '' })}

                        className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg transition-colors cursor-pointer"

                      >

                        Xóa trắng

                      </button>

                    </div>

                  </div>

                </div>



                {/* Section 2: Model Selection */}

                <div className="space-y-3 pt-3 border-t border-slate-100">

                  <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">

                    <Sparkles className="w-4 h-4 text-[#1E3A8A]" />

                    Mô hình hoạt động (Active Model)

                  </h4>

                  <p className="text-xs text-slate-500">

                    Chọn mô hình AI mặc định cho nhà cung cấp này khi xử lý tạo câu hỏi, chấm điểm Writing/Speaking và giải thích bài:

                  </p>



                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">

                    {(providerInfo.models || []).map((modelName: string) => {

                      const isActive = (providerInfo.active_model || providerInfo.models[0]) === modelName;

                      const modelMetaMap: Record<string, { desc: string; tier: string }> = {

                        'gemini-3.1-flash-lite': { desc: 'Nhẹ, phản hồi ~180ms • Tối ưu quota & sinh câu hỏi nhanh', tier: '1.500 req/ngày' },

                        'gemini-3.5-flash-lite': { desc: 'Tiết kiệm token • Phù hợp tra từ vựng & giải thích ngắn', tier: 'Quota cao' },

                        'gemini-3.5-flash': { desc: 'Cân bằng tốc độ & độ chính xác • Chấm Writing/Speaking', tier: '1M context' },

                        'gemini-3.8-flash': { desc: 'Thế hệ mới nhất • Phân tích ngữ cảnh dài & đa đoạn văn', tier: 'Độ chính xác cao' },

                        'gemini-flash-latest': { desc: 'Tự động trỏ bản Flash ổn định mới nhất từ Google', tier: 'Tự cập nhật' },

                        'llama-3.3-70b-versatile': { desc: 'Llama 3.3 70B đa năng • Chấm bài & sửa ngữ pháp sâu', tier: '128K context' },

                        'llama-3.1-8b-instant': { desc: 'Siêu tốc LPU ~100ms • Phản hồi tức thì cho gợi ý nhanh', tier: 'Tốc độ tối đa' },

                        'mixtral-8x7b-32768': { desc: 'Mixtral MoE • Đọc hiểu & phân tích đoạn văn dài', tier: '32K context' },

                        'deepseek/deepseek-r1:free': { desc: 'DeepSeek R1 suy luận chuỗi tư duy • Giải thích logic chi tiết', tier: 'Reasoning Free' },

                        'meta-llama/llama-3.3-70b-instruct:free': { desc: 'Llama 3.3 70B Instruct • Viết lại câu & sửa lỗi Writing', tier: 'OpenRouter Free' },

                        'google/gemini-2.0-flash-exp:free': { desc: 'Gemini 2.0 Flash Exp • Ngữ cảnh lớn, phản hồi đa năng', tier: 'Thử nghiệm Free' },

                        'qwen/qwen-2.5-72b-instruct:free': { desc: 'Qwen 2.5 72B • Mạnh về ngữ nghĩa & phân tích câu hỏi', tier: '72B Free' },

                        'llama3.3-70b': { desc: 'Llama 3.3 70B Wafer-Scale • ~1.800 tokens/s cực nhanh', tier: '1M tokens/ngày' },

                        'llama3.1-8b': { desc: 'Llama 3.1 8B nhẹ • Tiết kiệm hạn mức & trả lời tức thì', tier: 'Siêu nhẹ' },

                      };

                      const meta = modelMetaMap[modelName] || {

                        desc: modelName.includes('70b')

                          ? 'Mô hình 70B suy luận & chấm bài chuyên sâu'

                          : modelName.includes('r1')

                          ? 'Suy luận chuỗi tư duy (Chain-of-Thought)'

                          : 'Mô hình chuẩn tối ưu hiệu năng & độ ổn định',

                        tier: 'Miễn phí API',

                      };

                      return (

                        <div

                          key={modelName}

                          onClick={() => handleSelectProviderModel(selectedAIProvider, modelName)}

                          className={`p-3.5 rounded-xl border-2 cursor-pointer transition-all flex flex-col justify-between ${

                            isActive

                              ? 'border-teal-600 bg-teal-50/40 shadow-xs'

                              : 'border-slate-200 hover:border-slate-300 bg-white'

                          }`}

                        >

                          <div>

                            <div className="flex items-center justify-between gap-1 mb-1">

                              <span className="font-mono font-bold text-xs text-slate-900 truncate">{modelName}</span>

                              {isActive && (

                                <span className="px-2 py-0.5 text-[10px] font-bold rounded-md bg-teal-50 text-teal-700 border border-teal-200 whitespace-nowrap shrink-0">

                                  Đang chạy

                                </span>

                              )}

                            </div>

                            <div className="text-[11px] text-slate-600 leading-relaxed">

                              {meta.desc}

                            </div>

                          </div>

                          <div className="pt-2 mt-2 border-t border-slate-100 text-[10px] text-slate-500 font-semibold flex items-center justify-between gap-2">

                            <span className="whitespace-nowrap">{meta.tier}</span>

                            <span className={`${isActive ? 'text-teal-700' : 'text-[#1E3A8A]'} font-bold whitespace-nowrap`}>

                              {isActive ? '✓ Đang kích hoạt' : 'Bấm để kích hoạt'}

                            </span>

                          </div>

                        </div>

                      );

                    })}

                  </div>

                </div>



                {/* Section 3: Diagnostic & Test Connection */}

                <div className="space-y-3 pt-3 border-t border-slate-100">

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">

                    <div>

                      <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">

                        <Zap className="w-4 h-4 text-[#B45309]" />

                        Kiểm tra kết nối thực tế ({currentProviderConf.name})

                      </h4>

                      <p className="text-xs text-slate-500 mt-0.5">

                        Gửi yêu cầu thử nghiệm thực tế đến máy chủ {currentProviderConf.name} để đo độ trễ mạng (latency) và kiểm tra tính hợp lệ của key.

                      </p>

                    </div>



                    <button

                      type="button"

                      disabled={isTesting}

                      onClick={() => handleTestProvider(selectedAIProvider)}

                      className="inline-flex items-center gap-2 px-4 py-2 bg-amber-50 hover:bg-amber-100 text-[#B45309] border border-amber-300/80 text-xs font-bold rounded-lg transition-all cursor-pointer disabled:opacity-50 shrink-0"

                    >

                      {isTesting ? <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#B45309]" /> : <Zap className="w-3.5 h-3.5 text-[#B45309]" />}

                      <span>{isTesting ? 'Đang kiểm tra...' : `Kiểm tra kết nối ${currentProviderConf.name}`}</span>

                    </button>

                  </div>



                  {currentTestResult && (

                    <div

                      className={`p-4 rounded-xl border text-xs leading-relaxed space-y-2 animate-in fade-in duration-200 ${

                        currentTestResult.success

                          ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'

                          : 'bg-rose-50/70 border-rose-200 text-rose-900'

                      }`}

                    >

                      <div className="flex items-center gap-2 font-bold text-sm">

                        {currentTestResult.success ? (

                          <>

                            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />

                            <span>Kết nối {currentProviderConf.name} thành công! (HTTP 200 OK)</span>

                          </>

                        ) : (

                          <>

                            <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />

                            <span>Kết nối thất bại / Lỗi xác thực API</span>

                          </>

                        )}

                      </div>



                      {currentTestResult.success ? (

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1 font-mono text-[11px]">

                          <div className="p-2 bg-white/80 rounded-xl border border-emerald-100">

                            <span className="text-slate-400 block text-[10px]">Model phản hồi:</span>

                            <span className="font-bold text-emerald-700">{currentTestResult.model}</span>

                          </div>

                          <div className="p-2 bg-white/80 rounded-xl border border-emerald-100">

                            <span className="text-slate-400 block text-[10px]">Độ trễ (Latency):</span>

                            <span className="font-bold text-emerald-700">{currentTestResult.latency_ms} ms</span>

                          </div>

                          <div className="p-2 bg-white/80 rounded-xl border border-emerald-100">

                            <span className="text-slate-400 block text-[10px]">Key sử dụng:</span>

                            <span className="font-bold text-slate-700">{currentTestResult.masked_key}</span>

                          </div>

                          <div className="p-2 bg-white/80 rounded-xl border border-emerald-100">

                            <span className="text-slate-400 block text-[10px]">Phản hồi mẫu:</span>

                            <span className="font-bold text-slate-700">"{currentTestResult.reply || 'OK'}"</span>

                          </div>

                        </div>

                      ) : (

                        <div className="p-3 bg-white/80 rounded-xl border border-rose-100 text-rose-700 text-xs">

                          <strong>Chi tiết lỗi:</strong> {currentTestResult.error}

                          <p className="mt-1 text-[11px] text-slate-500">

                            Gợi ý: Kiểm tra xem API key đã kích hoạt chưa, hoặc hạn mức gọi API (Quota/Rate limit) của bạn.

                          </p>

                        </div>

                      )}

                    </div>

                  )}

                </div>



                {/* Section 4: Key Pool Table for Selected Provider */}

                <div className="space-y-3 pt-3 border-t border-slate-100">

                  <div className="flex items-center justify-between">

                    <div>

                      <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">

                        <Server className="w-4 h-4 text-[#1E3A8A]" />

                        Danh sách Key trong Pool {currentProviderConf.name} ({providerKeys.length})

                      </h4>

                      <p className="text-xs text-slate-500 mt-0.5">

                        Tự động luân phiên phân bổ tải. Khi một key đạt ngưỡng 429, key tiếp theo sẽ tự động nhận tải.

                      </p>

                    </div>



                    <button

                      type="button"

                      onClick={loadAIProviders}

                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"

                    >

                      <RefreshCw className="w-3.5 h-3.5" /> Làm mới

                    </button>

                  </div>



                  {providerKeys.length === 0 ? (

                    <div className="py-10 text-center text-xs text-slate-400 space-y-2 border border-dashed border-slate-200 rounded-xl">

                      <Key className="w-8 h-8 text-slate-300 mx-auto" />

                      <p>Chưa có API key nào cho {currentProviderConf.name}.</p>

                      <p className="text-[11px]">Dán API key ở khung trên để kích hoạt mô hình dự phòng này.</p>

                    </div>

                  ) : (

                    <>

                    {/* Mobile Key Pool Card List (< 768px) */}

                    <div data-testid="gemini-key-pool-mobile-list" className="block md:hidden divide-y divide-slate-100">

                      {providerKeys.map((k: any, idx: number) => (

                        <div key={`m-key-${k.id || idx}`} className="p-4 space-y-2.5 bg-white">

                          <div className="flex items-center justify-between gap-2">

                            <div className="min-w-0">

                              <span className="text-[10px] font-bold text-slate-400 uppercase">Key #{k.id || idx + 1}</span>

                              <div className="font-mono font-bold text-xs text-slate-900 break-all">{k.masked_key}</div>

                            </div>

                            {k.is_available ? (

                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap shrink-0">

                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" /> Sẵn sàng

                              </span>

                            ) : k.cooling_seconds > 0 ? (

                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 whitespace-nowrap shrink-0">

                                <Clock className="w-3 h-3 text-amber-500" /> Làm mát ({k.cooling_seconds}s)

                              </span>

                            ) : (

                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 whitespace-nowrap shrink-0">

                                <XCircle className="w-3 h-3 text-rose-500" /> Lỗi

                              </span>

                            )}

                          </div>

                          <div className="grid grid-cols-2 gap-2 text-xs">

                            <div className="rounded-xl bg-slate-50 p-2">

                              <span className="text-[10px] text-slate-400 block">Thành công</span>

                              <span className="font-bold text-slate-800 tabular-nums">{k.request_count || 0} lượt</span>

                            </div>

                            <div className="rounded-xl bg-slate-50 p-2">

                              <span className="text-[10px] text-slate-400 block">Số lỗi</span>

                              <span className={`font-bold tabular-nums ${k.error_count > 0 ? 'text-rose-600' : 'text-slate-800'}`}>

                                {k.error_count || 0}

                              </span>

                            </div>

                          </div>

                          <div className="flex items-center justify-end gap-2 pt-1">

                            <button

                              type="button"

                              onClick={() => handleTestProvider(selectedAIProvider, k.id)}

                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-amber-50 text-amber-700 hover:bg-amber-100 rounded-lg border border-amber-200 transition-colors cursor-pointer"

                            >

                              <Zap className="w-3 h-3" /> Test

                            </button>

                            <button

                              type="button"

                              onClick={() => handleDeleteProviderKey(selectedAIProvider, String(k.id || idx + 1))}

                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-rose-600 bg-rose-50 hover:bg-rose-100 rounded-lg border border-rose-200 transition-colors cursor-pointer"

                            >

                              <Trash2 className="w-3 h-3" /> Xóa

                            </button>

                          </div>

                        </div>

                      ))}

                    </div>

                    <div className="hidden md:block w-full overflow-x-auto">

                      <table className="w-full min-w-[680px] text-left text-xs text-slate-600">

                        <thead className="bg-stone-50/90 dark:bg-slate-800/70 border-b border-slate-200/80 dark:border-slate-700 text-[11px] font-semibold text-stone-500 dark:text-slate-400 uppercase tracking-wider whitespace-nowrap">

                          <tr>

                            <th className="py-3 px-4">Key ID</th>

                            <th className="py-3 px-4">Masked API Key</th>

                            <th className="py-3 px-4">Trạng thái</th>

                            <th className="py-3 px-4">Đã gọi thành công</th>

                            <th className="py-3 px-4">Số lỗi</th>

                            <th className="py-3 px-4 text-right">Thao tác</th>

                          </tr>

                        </thead>

                        <tbody className="divide-y divide-slate-100 font-mono">

                          {providerKeys.map((k: any, idx: number) => (

                            <tr key={k.id || idx} className="hover:bg-slate-50/70 transition-colors whitespace-nowrap">

                              <td className="py-3.5 px-4 font-bold text-slate-800">#{k.id || idx + 1}</td>

                              <td className="py-3.5 px-4 font-bold text-slate-900">{k.masked_key}</td>

                              <td className="py-3.5 px-4 font-sans">

                                {k.is_available ? (

                                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">

                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" /> Sẵn sàng

                                  </span>

                                ) : k.cooling_seconds > 0 ? (

                                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">

                                    <Clock className="w-3 h-3 text-amber-500" /> Làm mát ({k.cooling_seconds}s)

                                  </span>

                                ) : (

                                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 whitespace-nowrap shrink-0">

                                    <XCircle className="w-3 h-3 text-rose-500" /> Lỗi

                                  </span>

                                )}

                              </td>

                              <td className="py-3.5 px-4 text-slate-700">{k.request_count || 0} lượt</td>

                              <td className="py-3.5 px-4 text-slate-700">

                                <span className={k.error_count > 0 ? 'text-rose-600 font-bold' : ''}>

                                  {k.error_count || 0}

                                </span>

                              </td>

                              <td className="py-3.5 px-4 text-right font-sans">

                                <div className="inline-flex items-center gap-2">

                                  <button

                                    type="button"

                                    onClick={() => handleTestProvider(selectedAIProvider, k.id)}

                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-amber-50 text-amber-700 hover:bg-amber-100 rounded-lg border border-amber-200 transition-colors cursor-pointer"

                                    title="Kiểm tra key này"

                                  >

                                    <Zap className="w-3 h-3" /> Test

                                  </button>

                                  <button

                                    type="button"

                                    onClick={() => handleDeleteProviderKey(selectedAIProvider, String(k.id || idx + 1))}

                                    className="p-1 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"

                                    title="Xóa key khỏi pool"

                                  >

                                    <Trash2 className="w-3.5 h-3.5" />

                                  </button>

                                </div>

                              </td>

                            </tr>

                          ))}

                        </tbody>

                      </table>

                    </div>

                    </>

                  )}

                </div>

              </div>

            )}

            </div>

          );

        })()}





        {/* Tab: CRUD Tests & Questions */}

        {activeTab === 'tests' && (

          <div className="space-y-4">

            {testActionToast && (

              <div className="fixed top-6 right-6 z-50 bg-emerald-600 text-white px-5 py-3 rounded-xl text-xs font-bold shadow-lg flex items-center gap-2 animate-in slide-in-from-right">

                <CheckCircle2 className="w-4 h-4" /> {testActionToast}

              </div>

            )}

            {!viewingTestId ? (

              <>

                {/* 4 Status Summary Cards */}

                {(loadingTests || !hasLoadedTests) && !testsStats ? (

                  <div data-testid="admin-tests-stats-skeleton" className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 animate-pulse">

                    {[1, 2, 3, 4].map((i) => (

                      <div key={i} className="p-3 rounded-lg border border-slate-200/80 bg-white space-y-2">

                        <div className="h-3 w-24 rounded bg-slate-200" />

                        <div className="h-6 w-14 rounded bg-slate-200" />

                      </div>

                    ))}

                  </div>

                ) : (

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">

                  <div

                    onClick={() => {

                      setTestsStatusFilter('all');

                      loadAdminTestsList(1, testsSearch, 'all', testsTypeFilter);

                    }}

                    className={`p-3 rounded-lg border transition-all cursor-pointer ${

                      testsStatusFilter === 'all'

                        ? 'bg-[#EEF2FF]/80 border-[#C7D2FE] ring-2 ring-[#1E3A8A]/20 shadow-xs'

                        : 'bg-white hover:bg-slate-50 border-slate-200/80 shadow-2xs'

                    }`}

                  >

                    <div className="text-[11px] font-bold text-slate-500">Tất cả trong kho</div>

                    <div className="text-xl font-extrabold text-slate-900 mt-1">

                      {testsStats?.total ?? testsTotalCount} <span className="text-xs font-normal text-slate-400">đề</span>

                    </div>

                  </div>



                  <div

                    onClick={() => {

                      setTestsStatusFilter('active_mock');

                      loadAdminTestsList(1, testsSearch, 'active_mock', testsTypeFilter);

                    }}

                    className={`p-3 rounded-lg border transition-all cursor-pointer ${

                      testsStatusFilter === 'active_mock'

                        ? 'bg-emerald-50/80 border-emerald-300 ring-2 ring-emerald-500/20 shadow-xs'

                        : 'bg-white hover:bg-slate-50 border-slate-200/80 shadow-2xs'

                    }`}

                  >

                    <div className="text-[11px] font-bold text-emerald-700 flex items-center gap-1.5">

                      <span className="w-2 h-2 rounded-full bg-emerald-500" />

                      Mở thi thử học viên

                    </div>

                    <div className="text-xl font-extrabold text-emerald-700 mt-1">

                      {testsStats?.active_mock ?? 0} <span className="text-xs font-normal text-emerald-600/70">đề chuẩn</span>

                    </div>

                  </div>



                  <div

                    onClick={() => {

                      setTestsStatusFilter('practice_only');

                      loadAdminTestsList(1, testsSearch, 'practice_only', testsTypeFilter);

                    }}

                    className={`p-3 rounded-lg border transition-all cursor-pointer ${

                      testsStatusFilter === 'practice_only'

                        ? 'bg-amber-50/80 border-amber-300 ring-2 ring-amber-500/20 shadow-xs'

                        : 'bg-white hover:bg-slate-50 border-slate-200/80 shadow-2xs'

                    }`}

                  >

                    <div className="text-[11px] font-bold text-amber-700 flex items-center gap-1.5">

                      <span className="w-2 h-2 rounded-full bg-amber-500" />

                      Kho luyện tập

                    </div>

                    <div className="text-xl font-extrabold text-amber-700 mt-1">

                      {testsStats?.practice_only ?? 0} <span className="text-xs font-normal text-amber-600/70">đề theo Part</span>

                    </div>

                  </div>



                  <div

                    onClick={() => {

                      setTestsStatusFilter('audio_pending');

                      loadAdminTestsList(1, testsSearch, 'audio_pending', testsTypeFilter);

                    }}

                    className={`p-3 rounded-lg border transition-all cursor-pointer ${

                      testsStatusFilter === 'audio_pending'

                        ? 'bg-rose-50/80 border-rose-300 ring-2 ring-rose-500/20 shadow-xs'

                        : 'bg-white hover:bg-slate-50 border-slate-200/80 shadow-2xs'

                    }`}

                  >

                    <div className="text-[11px] font-bold text-rose-700 flex items-center gap-1.5">

                      <span className="w-2 h-2 rounded-full bg-rose-500" />

                      Chờ audio chuẩn

                    </div>

                    <div className="text-xl font-extrabold text-rose-700 mt-1">

                      {(testsStats?.audio_pending ?? 0) + (testsStats?.missing_file ?? 0)} <span className="text-xs font-normal text-rose-600/70">đề</span>

                    </div>

                  </div>

                </div>

                )}



                <div data-testid="admin-tests-toolbar" className="bg-white p-3.5 sm:p-4 rounded-lg border border-slate-200/80 shadow-xs space-y-3">

                  {/* Row 1: Header + Action Hierarchy */}

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2.5 border-b border-slate-100">

                    <div className="text-xs font-bold text-slate-700">

                      Danh sách đề thi <span className="text-slate-400 font-semibold tabular-nums">({(loadingTests || !hasLoadedTests) ? '...' : testsTotalCount})</span>

                    </div>

                    <div className="flex flex-col sm:flex-row w-full sm:w-auto gap-2">

                      <button onClick={handleOpenCreateTest} className="w-full sm:w-auto justify-center px-4 py-2 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white text-xs font-bold shadow-xs cursor-pointer flex items-center gap-1.5 whitespace-nowrap transition-colors">

                        <Plus className="w-3.5 h-3.5" /> Tạo đề thi mới

                      </button>

                      <button onClick={handleOpenCreatePoolQ} className="w-full sm:w-auto justify-center px-4 py-2 rounded-lg border border-[#1E3A8A] bg-white hover:bg-[#EEF2FF] text-[#1E3A8A] text-xs font-bold cursor-pointer flex items-center gap-1.5 whitespace-nowrap transition-colors">

                        <Plus className="w-3.5 h-3.5" /> Thêm câu hỏi

                      </button>

                    </div>

                  </div>

                  {/* Row 2: Search & Filter Controls (never squished on Tablet) */}

                  <div className="flex flex-wrap items-center gap-2.5">

                    <div className="relative flex-1 min-w-[220px]">

                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />

                      <input

                        type="search"

                        aria-label="Tìm đề thi"

                        placeholder="Tìm đề thi theo tên, ID..."

                        value={testsSearch}

                        onChange={(e) => setTestsSearch(e.target.value)}

                        onKeyDown={(e) => { if (e.key === 'Enter') loadAdminTestsList(1, testsSearch); }}

                        className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"

                      />

                    </div>



                    <select

                      aria-label="Lọc trạng thái đề thi"

                      value={testsStatusFilter}

                      onChange={(e) => {

                        const val = e.target.value;

                        setTestsStatusFilter(val);

                        loadAdminTestsList(1, testsSearch, val, testsTypeFilter);

                      }}

                      className="w-full sm:w-auto px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A] bg-white font-medium"

                    >

                      <option value="all">Tất cả trạng thái ({(loadingTests || !hasLoadedTests) && !testsStats ? '...' : (testsStats?.total ?? testsTotalCount)})</option>

                      <option value="active_mock">🟢 Đang mở thi thử ({testsStats?.active_mock ?? 0})</option>

                      <option value="practice_only">🟡 Kho luyện tập ({testsStats?.practice_only ?? 0})</option>

                      <option value="audio_pending">🔴 Chờ audio chuẩn ({testsStats?.audio_pending ?? 0})</option>

                      <option value="missing_file">⚪ Thiếu file ({testsStats?.missing_file ?? 0})</option>

                    </select>



                    <select

                      aria-label="Lọc loại đề thi"

                      value={testsTypeFilter}

                      onChange={(e) => {

                        const val = e.target.value;

                        setTestsTypeFilter(val);

                        loadAdminTestsList(1, testsSearch, testsStatusFilter, val);

                      }}

                      className="w-full sm:w-auto px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A] bg-white"

                    >

                      <option value="all">Tất cả loại</option>

                      <option value="lr_full">Full Test (LR)</option>

                      <option value="listening">Listening Only</option>

                      <option value="reading">Reading Only</option>

                      <option value="mini_test">Mini Test</option>

                    </select>

                  </div>

                </div>

                <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs overflow-hidden">

                  {(loadingTests || !hasLoadedTests) ? (

                    <div data-testid="admin-tests-skeleton" className="animate-pulse">

                      <div className="block md:hidden divide-y divide-slate-100">

                        {[1, 2, 3, 4].map((i) => (

                          <div key={i} className="p-3.5 space-y-2.5">

                            <div className="flex justify-between gap-2">

                              <div className="space-y-1.5 flex-1">

                                <div className="h-3.5 w-44 rounded bg-slate-200" />

                                <div className="h-2.5 w-24 rounded bg-slate-100" />

                              </div>

                              <div className="h-5 w-20 rounded-md bg-slate-200" />

                            </div>

                            <div className="h-3 w-36 rounded bg-slate-100" />

                            <div className="flex gap-2 pt-1">

                              <div className="h-7 flex-1 rounded-xl bg-slate-100" />

                              <div className="h-7 w-14 rounded-xl bg-slate-100" />

                            </div>

                          </div>

                        ))}

                      </div>

                      <div className="hidden md:block p-4 space-y-3">

                        <div className="h-9 rounded-xl bg-slate-100" />

                        {[1, 2, 3, 4, 5].map((i) => (

                          <div key={i} className="grid grid-cols-6 gap-4 py-2.5 border-b border-slate-100 items-center">

                            <div className="col-span-2 space-y-1.5">

                              <div className="h-3.5 w-48 rounded bg-slate-200" />

                              <div className="h-2.5 w-28 rounded bg-slate-100" />

                            </div>

                            <div className="h-5 w-24 rounded-lg bg-slate-200 mx-auto" />

                            <div className="h-4 w-14 rounded bg-slate-100 mx-auto" />

                            <div className="h-4 w-12 rounded bg-slate-100 mx-auto" />

                            <div className="h-7 w-24 rounded-xl bg-slate-200 ml-auto" />

                          </div>

                        ))}

                      </div>

                    </div>

                  ) : adminTests.length === 0 ? (

                    <div className="p-8 text-center text-xs text-slate-400">Không tìm thấy đề thi nào.</div>

                  ) : (

                    <>

                      {/* Mobile Stacked Card View (block sm:hidden) */}

                      <div className="block md:hidden divide-y divide-slate-100">

                        {adminTests.map((test: any, idx: number) => (

                          <div key={test.id || idx} className="p-3.5 space-y-2.5 bg-white">

                            <div className="flex items-start justify-between gap-2">

                              <div className="min-w-0 flex-1">

                                <div className="font-bold text-xs text-slate-900 leading-snug break-words">

                                  {test.name || test.slug || test.id}

                                </div>

                                <div className="text-[10px] text-slate-400 font-mono mt-0.5">ID: {test.id}</div>

                              </div>

                              <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">

                                <span className={`px-2 py-0.5 rounded-md font-semibold text-[10px] ${

                                  test.status === 'active_mock'

                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'

                                    : test.status === 'practice_only'

                                    ? 'bg-amber-50 text-amber-700 border border-amber-200'

                                    : test.status === 'missing_file'

                                    ? 'bg-slate-100 text-slate-500 border border-slate-200'

                                    : 'bg-rose-50 text-rose-700 border border-rose-200'

                                }`}>

                                  {test.status_label || (test.status === 'active_mock' ? 'Mở thi thử' : test.status === 'practice_only' ? 'Kho luyện tập' : 'Chờ audio')}

                                </span>

                                {test.is_vip && (

                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold">

                                    <Crown className="w-3 h-3 text-amber-500" /> VIP

                                  </span>

                                )}

                                <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 font-semibold text-[10px]">

                                  {test.test_type || 'lr_full'}

                                </span>

                              </div>

                            </div>



                            <div className="flex items-center gap-3 text-[11px] text-slate-500 font-medium">

                              <span>Số câu: <strong className="text-slate-800">{test.total_questions || 0}</strong></span>

                              <span>&bull;</span>

                              <span>{test.duration_minutes || 120} phút</span>

                              {test.year && test.year !== '-' && (

                                <>

                                  <span>&bull;</span>

                                  <span>Năm {test.year}</span>

                                </>

                              )}

                            </div>



                            <div className="flex items-center gap-2 pt-2 border-t border-slate-50">

                              <button

                                onClick={() => handleViewTestQuestions(test.id || test.test_id)}

                                className="flex-1 py-1.5 px-3 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"

                              >

                                <Eye className="w-3.5 h-3.5" />

                                <span>Xem câu hỏi</span>

                              </button>

                              <button

                                onClick={() => handleOpenEditTest(test)}

                                className="p-1.5 px-2.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 font-bold text-xs flex items-center gap-1 transition-colors cursor-pointer"

                                title="Sửa đề thi"

                              >

                                <Edit2 className="w-3.5 h-3.5" />

                                <span className="text-[10px]">Sửa</span>

                              </button>

                              <button

                                onClick={() => handleDeleteTest(test.id || test.test_id, test.name)}

                                className="p-1.5 px-2.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 font-bold text-xs flex items-center gap-1 transition-colors cursor-pointer"

                                title="Xóa đề thi"

                              >

                                <Trash2 className="w-3.5 h-3.5" />

                                <span className="text-[10px]">Xóa</span>

                              </button>

                            </div>

                          </div>

                        ))}

                      </div>



                      {/* Desktop Table View (hidden sm:block) */}

                      <div className="hidden md:block w-full overflow-x-auto">

                        <table className="w-full min-w-[860px] text-xs">

                          <thead>

                            <tr className="bg-slate-50 border-b border-slate-200">

                              <th className="text-left px-3 py-3 font-bold text-slate-600 uppercase tracking-wider whitespace-nowrap">Tên đề thi</th>

                              <th className="text-center px-3 py-3 font-bold text-slate-600 uppercase tracking-wider whitespace-nowrap">Trạng thái</th>

                              <th className="text-center px-3 py-3 font-bold text-slate-600 uppercase tracking-wider whitespace-nowrap">Loại</th>

                              <th className="text-center px-3 py-3 font-bold text-slate-600 uppercase tracking-wider whitespace-nowrap">Số câu</th>

                              <th className="text-center px-3 py-3 font-bold text-slate-600 uppercase tracking-wider whitespace-nowrap">Thời gian</th>

                              <th className="text-center px-3 py-3 font-bold text-slate-600 uppercase tracking-wider whitespace-nowrap">Năm</th>

                              <th className="text-center px-3 py-3 font-bold text-slate-600 uppercase tracking-wider whitespace-nowrap">VIP</th>

                              <th className="text-right px-3 pr-4 py-3 font-bold text-slate-600 uppercase tracking-wider whitespace-nowrap sticky right-0 z-10 bg-slate-50 dark:bg-slate-900 shadow-[-6px_0_12px_-6px_rgba(0,0,0,0.08)]">Thao tác</th>

                            </tr>

                          </thead>

                          <tbody className="divide-y divide-slate-100">

                            {adminTests.map((test: any, idx: number) => (

                              <tr key={test.id || idx} className="group hover:bg-[#EEF2FF]/30 transition-colors">

                                <td className="px-3 py-3">

                                  <div className="font-bold text-slate-800 truncate max-w-xs">{test.name || test.slug || test.id}</div>

                                  <div className="text-[10px] text-slate-400 mt-0.5">ID: {test.id}</div>

                                </td>

                                <td className="text-center px-3 py-3">

                                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold border whitespace-nowrap ${

                                    test.status === 'active_mock'

                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'

                                      : test.status === 'practice_only'

                                      ? 'bg-amber-50 text-amber-700 border-amber-200'

                                      : test.status === 'missing_file'

                                      ? 'bg-slate-100 text-slate-500 border-slate-200'

                                      : 'bg-rose-50 text-rose-700 border-rose-200'

                                  }`}>

                                    {test.status === 'active_mock' && <CheckCircle2 className="w-3 h-3 text-emerald-500" />}

                                    {test.status_label || (test.status === 'active_mock' ? 'Mở thi thử' : test.status === 'practice_only' ? 'Kho luyện tập' : 'Chờ audio')}

                                  </span>

                                </td>

                                <td className="text-center px-3 py-3"><span className="px-2 py-0.5 rounded-lg bg-blue-50 text-blue-700 font-semibold text-[10px]">{test.test_type || 'lr_full'}</span></td>

                                <td className="text-center px-3 py-3 font-semibold text-slate-700">{test.total_questions || 0}</td>

                                <td className="text-center px-3 py-3 text-slate-500">{test.duration_minutes || 120} phút</td>

                                <td className="text-center px-3 py-3 text-slate-500">{test.year || '-'}</td>

                                <td className="text-center px-3 py-3">{test.is_vip ? <Crown className="w-3.5 h-3.5 text-amber-500 mx-auto" /> : <span className="text-slate-300">-</span>}</td>

                                <td className="text-right px-3 pr-4 py-3 whitespace-nowrap sticky right-0 z-10 bg-white dark:bg-slate-900 group-hover:bg-[#EEF2FF]/30 shadow-[-6px_0_12px_-6px_rgba(0,0,0,0.08)]">

                                  <div className="flex items-center justify-end gap-1.5">

                                    <button onClick={() => handleViewTestQuestions(test.id || test.test_id)} className="p-1.5 rounded-lg hover:bg-blue-100 text-blue-600 cursor-pointer" title="Xem câu hỏi"><Eye className="w-3.5 h-3.5" /></button>

                                    <button onClick={() => handleOpenEditTest(test)} className="p-1.5 rounded-lg hover:bg-amber-100 text-amber-600 cursor-pointer" title="Sửa đề thi"><Edit2 className="w-3.5 h-3.5" /></button>

                                    <button onClick={() => handleDeleteTest(test.id || test.test_id, test.name)} className="p-1.5 rounded-lg hover:bg-red-100 text-red-500 cursor-pointer" title="Xóa đề thi"><Trash2 className="w-3.5 h-3.5" /></button>

                                  </div>

                                </td>

                              </tr>

                            ))}

                          </tbody>

                        </table>

                      </div>

                    </>

                  )}

                  <Pagination currentPage={testsPage} totalPages={Math.max(1, Math.ceil(testsTotalCount / TEST_PAGE_SIZE))} totalItems={testsTotalCount} pageSize={TEST_PAGE_SIZE} onPageChange={(page) => { loadAdminTestsList(page, testsSearch); }} itemLabel="đề thi" />

                </div>

              </>

            ) : (

              <div className="space-y-4">

                <div className="flex items-center gap-3 bg-white p-4 rounded-xl border border-slate-200/80 shadow-xs">

                  <button onClick={() => { setViewingTestId(null); setTestQuestions([]); }} className="p-2 rounded-lg hover:bg-slate-100 cursor-pointer"><ChevronLeft className="w-4 h-4 text-slate-600" /></button>

                  <div className="flex-1 min-w-0">

                    <h3 className="text-sm font-bold text-slate-900 truncate">{viewingTestMeta?.name || viewingTestId}</h3>

                    <div className="text-[10px] text-slate-400">ID: {viewingTestId} &bull; Tổng: {questionsTotal} câu hỏi</div>

                    <div className="mt-1 text-[11px] text-amber-700">Câu được thêm ở đây chỉ thuộc đề thi. Để đưa câu vào luyện tập theo Part, thêm riêng trong Kho câu hỏi.</div>

                  </div>

                  <button onClick={handleOpenAddQuestion} className="px-4 py-2 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white text-xs font-bold shadow-xs cursor-pointer flex items-center gap-1.5"><Plus className="w-3.5 h-3.5" /> Thêm câu hỏi</button>

                </div>

                <div className="flex flex-wrap items-center gap-3 bg-white p-3 rounded-lg border border-slate-200/80 shadow-xs">

                  <div className="relative flex-1 max-w-xs">

                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />

                    <input type="text" placeholder="Tìm câu hỏi..." value={questionsSearch} onChange={(e) => setQuestionsSearch(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && viewingTestId) loadTestQuestions(viewingTestId, 1, questionsSearch, questionsPartFilter); }} className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500" />

                  </div>

                  <select value={questionsPartFilter ?? ''} onChange={(e) => { const v = e.target.value ? Number(e.target.value) : undefined; setQuestionsPartFilter(v); if (viewingTestId) loadTestQuestions(viewingTestId, 1, questionsSearch, v); }} className="px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white">

                    <option value="">Tất cả Part</option>

                    {[1,2,3,4,5,6,7].map(p => <option key={p} value={p}>Part {p}</option>)}

                  </select>

                  <button onClick={() => { if (viewingTestId) loadTestQuestions(viewingTestId, 1, questionsSearch, questionsPartFilter); }} className="px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-600 cursor-pointer flex items-center gap-1"><RefreshCw className="w-3 h-3" /> Lọc</button>

                </div>

                <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs overflow-hidden">

                  {loadingQuestions ? (
                    <div data-testid="admin-test-questions-skeleton" className="p-4 space-y-3 animate-pulse">
                      {[0, 1, 2, 3].map((i) => (
                        <div key={i} className="h-16 rounded-lg bg-stone-100 dark:bg-slate-800/70" />
                      ))}
                    </div>

                  ) : testQuestions.length === 0 ? (

                    <div className="p-8 text-center text-xs text-slate-400">Chưa có câu hỏi nào.</div>

                  ) : (

                    <div className="divide-y divide-slate-100">

                      {testQuestions.map((q: any, idx: number) => (

                        <div key={q.id || idx} className="p-4 hover:bg-blue-50/30 transition-colors">

                          <div className="flex items-start justify-between gap-3">

                            <div className="flex-1 min-w-0">

                              <div className="flex items-center gap-2 mb-1">

                                <span className="px-2 py-0.5 rounded-lg bg-blue-100 text-blue-700 font-bold text-[10px]">Câu {q.question_number || idx + 1}</span>

                                <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-600 font-semibold text-[10px]">Part {q.part || '?'}</span>

                                {q.audio_url && (

                                  <button

                                    type="button"

                                    onClick={() => handleToggleAudioPreview(q.audio_url)}

                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${

                                      audioPreviewUrl === q.audio_url

                                        ? 'bg-[#1E3A8A] text-white animate-pulse'

                                        : 'bg-purple-100 text-purple-700 hover:bg-purple-200'

                                    }`}

                                    title="Nghe thử audio"

                                  >

                                    {audioPreviewUrl === q.audio_url ? <Pause className="w-2.5 h-2.5" /> : <Play className="w-2.5 h-2.5" />}

                                    <span>Audio</span>

                                  </button>

                                )}

                                {q.image_url && (

                                  <a

                                    href={q.image_url}

                                    target="_blank"

                                    rel="noopener noreferrer"

                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-emerald-100 text-emerald-700 hover:bg-emerald-200 transition-colors"

                                    title="Xem ảnh câu hỏi"

                                  >

                                    <ImageIcon className="w-2.5 h-2.5" />

                                    <span>Ảnh</span>

                                  </a>

                                )}

                              </div>

                              <div className="text-xs text-slate-800 line-clamp-2">{q.question_text || '(Kh\u00f4ng c\u00f3 n\u1ed9i dung)'}</div>

                              <div className="flex flex-wrap gap-3 mt-1.5 text-[10px] text-slate-500">

                                <span><b className="text-slate-700">A:</b> {q.option_a || q.options?.A || '-'}</span>

                                <span><b className="text-slate-700">B:</b> {q.option_b || q.options?.B || '-'}</span>

                                <span><b className="text-slate-700">C:</b> {q.option_c || q.options?.C || '-'}</span>

                                <span><b className="text-slate-700">D:</b> {q.option_d || q.options?.D || '-'}</span>

                              </div>

                              <div className="mt-1 text-[10px]"><span className="text-emerald-600 font-bold">Đáp án: {q.correct_answer || '-'}</span></div>

                            </div>

                            <div className="flex items-center gap-1 shrink-0">

                              <button onClick={() => handleOpenEditQuestion(q)} className="p-1.5 rounded-lg hover:bg-amber-100 text-amber-600 cursor-pointer" title="Sửa"><Edit2 className="w-3.5 h-3.5" /></button>

                              <button onClick={() => handleDeleteQuestion(String(q.id || q.question_number))} className="p-1.5 rounded-lg hover:bg-red-100 text-red-500 cursor-pointer" title="Xóa"><Trash2 className="w-3.5 h-3.5" /></button>

                            </div>

                          </div>

                        </div>

                      ))}

                    </div>

                  )}

                  <Pagination currentPage={questionsPage} totalPages={Math.max(1, Math.ceil(questionsTotal / QUESTION_PAGE_SIZE))} totalItems={questionsTotal} pageSize={QUESTION_PAGE_SIZE} onPageChange={(page) => { if (viewingTestId) { loadTestQuestions(viewingTestId, page, questionsSearch, questionsPartFilter); } }} itemLabel="câu hỏi" />

                </div>

              </div>

            )}

            {isTestModalOpen && (

              <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">

                <div className="bg-white rounded-xl max-w-3xl w-full p-5 sm:p-7 space-y-5 shadow-2xl animate-in fade-in zoom-in-95 duration-200 max-h-[92vh] overflow-y-auto">

                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">

                    <div className="flex items-center gap-3">

                      <div className="w-10 h-10 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">

                        <FileText className="w-5 h-5" />

                      </div>

                      <div>

                        <h3 className="text-base font-bold text-slate-900">

                          {editingTestId ? 'Chỉnh sửa thông tin đề thi' : 'Tạo đề thi mới'}

                        </h3>

                        <p className="text-xs text-slate-400">

                          {editingTestId

                            ? 'Cập nhật cấu hình và nội dung của đề thi hiện tại.'

                            : 'Hỗ trợ 2 cách: Nhập đề trọn gói bằng tệp JSON hoặc tạo khung đề rồi nhập từng câu hỏi.'}

                        </p>

                      </div>

                    </div>

                    <button

                      type="button"

                      aria-label="Đóng form đề thi"

                      disabled={isSavingTest}

                      onClick={() => setIsTestModalOpen(false)}

                      className="p-1.5 rounded-xl hover:bg-slate-100 cursor-pointer text-slate-400 hover:text-slate-600 transition-colors"

                    >

                      <X className="w-5 h-5" />

                    </button>

                  </div>



                  <form noValidate onSubmit={handleSaveTest} className="space-y-4">

                    {!editingTestId && (

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 p-4 bg-gradient-to-br from-blue-50/80 via-slate-50 to-indigo-50/60 rounded-xl border border-blue-100 text-xs text-slate-700">

                        {/* Cách 1 */}

                        <div className="p-3.5 bg-white/95 rounded-xl border border-blue-200/80 shadow-xs flex flex-col justify-between space-y-3">

                          <div>

                            <div className="flex items-center gap-2 font-bold text-blue-900 text-xs">

                              <span className="w-5 h-5 rounded-md bg-[#1E3A8A] text-white flex items-center justify-center text-[11px] font-bold shrink-0">1</span>

                              <FileUp className="w-4 h-4 text-blue-600 shrink-0" />

                              <span>Cách 1: Nhập bằng tệp JSON (Khuyên dùng)</span>

                            </div>

                            <p className="text-[11px] text-slate-600 mt-2 leading-relaxed">

                              Dành cho đề thi chuẩn bị sẵn (Full 200 câu hoặc Mini Test). Hệ thống tự tạo đề và bóc tách toàn bộ câu hỏi, đáp án, audio, ảnh và đoạn văn Part 6-7.

                            </p>

                          </div>

                          <div className="space-y-2 pt-2 border-t border-slate-100">

                            <label htmlFor="test-import-file" className="block text-[11px] font-bold text-slate-700">

                              Chọn tệp JSON đề thi:

                            </label>

                            <input

                              id="test-import-file"

                              type="file"

                              accept=".json,application/json"

                              disabled={isSavingTest}

                              className="block w-full text-[11px] file:mr-2 file:rounded-lg file:border-0 file:bg-[#1E3A8A] file:text-white file:text-xs file:font-semibold file:px-2.5 file:py-1.5 hover:file:bg-[#172554] cursor-pointer"

                              onChange={(event) => void handleTestImport(event.target.files?.[0])}

                            />

                            {testImport ? (

                              <div className="flex items-center justify-between text-[11px] font-semibold text-emerald-800 bg-emerald-50 px-2.5 py-1.5 rounded-lg border border-emerald-200">

                                <span>✓ {testImport.fileName} ({testImport.content.questions.length} câu)</span>

                                <button

                                  type="button"

                                  disabled={isSavingTest}

                                  className="text-rose-600 hover:underline font-bold text-[10px]"

                                  onClick={() => {

                                    const input = document.getElementById('test-import-file') as HTMLInputElement;

                                    if (input) input.value = '';

                                    void handleTestImport();

                                  }}

                                >

                                  Xóa tệp

                                </button>

                              </div>

                            ) : (

                              <div className="flex items-center justify-between pt-0.5">

                                <span className="text-[10px] text-slate-400">Chưa chọn tệp JSON</span>

                                <a

                                  className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 hover:text-blue-800 underline"

                                  download="de-toeic-mau-chuan-ets.json"

                                  href={`data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(SAMPLE_TEST_JSON, null, 2))}`}

                                >

                                  <Download className="w-3 h-3" /> Tải file JSON mẫu chuẩn

                                </a>

                              </div>

                            )}

                          </div>

                        </div>



                        {/* Cách 2 */}

                        <div className="p-3.5 bg-white/95 rounded-xl border border-indigo-200/80 shadow-xs flex flex-col justify-between space-y-2.5">

                          <div>

                            <div className="flex items-center gap-2 font-bold text-indigo-900 text-xs">

                              <span className="w-5 h-5 rounded-md bg-indigo-600 text-white flex items-center justify-center text-[11px] font-bold shrink-0">2</span>

                              <Edit3 className="w-4 h-4 text-indigo-600 shrink-0" />

                              <span>Cách 2: Tạo đề trống rồi thêm từng câu</span>

                            </div>

                            <p className="text-[11px] text-slate-600 mt-2 leading-relaxed">

                              Dành cho việc tự biên soạn hoặc nhập liệu trực tiếp trên giao diện:

                            </p>

                            <ol className="list-decimal list-inside text-[11px] text-slate-600 space-y-1 mt-1 leading-normal">

                              <li><strong>Bỏ trống ô chọn tệp JSON</strong> ở Cách 1.</li>

                              <li>Điền các thông tin đề thi bên dưới (Tên đề, Loại đề, Số câu...).</li>

                              <li>Bấm nút <strong>"Tạo đề và mở danh sách câu"</strong>.</li>

                              <li>Hệ thống chuyển đến trang đề thi để bạn bấm <strong>"+ Thêm câu hỏi"</strong> từng câu một.</li>

                            </ol>

                          </div>

                          <div className="p-2 rounded-lg bg-indigo-50/70 border border-indigo-100 text-[10px] text-indigo-700 font-medium">

                            💡 Sau khi tạo, bạn có thể chỉnh sửa nội dung, gán audio hoặc thêm câu hỏi bất kỳ lúc nào.

                          </div>

                        </div>

                      </div>

                    )}



                    {/* Tên đề thi */}

                    <div>

                      <label htmlFor="admin-test-name" className="block text-xs font-bold text-slate-700 mb-1">

                        Tên đề thi * <span className="font-normal text-slate-400">(Tên hiển thị công khai cho học viên)</span>

                      </label>

                      <input

                        id="admin-test-name"

                        type="text"

                        required

                        value={testForm.name}

                        onChange={(e) => {

                          const val = e.target.value;

                          setTestForm((prev) => {

                            const prevAutoSlug = prev.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

                            const shouldAutoSlug = !prev.slug || prev.slug === prevAutoSlug;

                            const newSlug = shouldAutoSlug

                              ? val.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')

                              : prev.slug;

                            return { ...prev, name: val, slug: newSlug };

                          });

                        }}

                        className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"

                        placeholder="VD: ETS TOEIC 2026 - Test 01"

                      />
                        <FieldError message={testValidated ? testFieldErrors.name : null} />

                      <p className="text-[10px] text-slate-400 mt-1">Ví dụ: ETS TOEIC 2026 - Test 01, Crack TOEIC Vol 1 - Test 01, Hackers Actual Test 05.</p>

                    </div>



                    {/* Slug & Loại đề */}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">

                      <div>

                        <label className="block text-xs font-bold text-slate-700 mb-1">

                          Slug (Định danh URL) <span className="font-normal text-slate-400">(Dùng trong link bài thi)</span>

                        </label>

                        <input

                          type="text"

                          value={testForm.slug}

                          onChange={(e) => setTestForm({ ...testForm, slug: e.target.value })}

                          className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"

                          placeholder="ets-2026-test-01"

                        />
                        <FieldError message={testValidated ? testFieldErrors.slug : null} />

                        <p className="text-[10px] text-slate-400 mt-1">Định danh không dấu, nối bằng gạch nối: vd <code>ets-2026-test-01</code>.</p>

                      </div>

                      <div>

                        <label className="block text-xs font-bold text-slate-700 mb-1">

                          Loại đề thi <span className="font-normal text-slate-400">(Định dạng bài thi)</span>

                        </label>

                        <select

                          value={testForm.test_type}

                          onChange={(e) => {

                            const tType = e.target.value;

                            let defQs = 200;

                            let defDur = 120;

                            if (tType === 'listening') { defQs = 100; defDur = 45; }

                            else if (tType === 'reading') { defQs = 100; defDur = 75; }

                            else if (tType === 'mini_test') { defQs = 30; defDur = 30; }

                            setTestForm({

                              ...testForm,

                              test_type: tType,

                              total_questions: testImport ? testImport.content.questions.length : defQs,

                              duration_minutes: defDur

                            });

                          }}

                          className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"

                        >

                          <option value="lr_full">Full Test (Listening & Reading) - 200 câu (120 phút)</option>

                          <option value="listening">Listening Only - 100 câu (45 phút)</option>

                          <option value="reading">Reading Only - 100 câu (75 phút)</option>

                          <option value="mini_test">Mini Test - Rút gọn 30-50 câu (30 phút)</option>

                        </select>

                        <p className="text-[10px] text-slate-400 mt-1">Hệ thống sẽ tự điền số câu và thời gian chuẩn tương ứng.</p>

                      </div>

                    </div>



                    {/* Số câu, Thời gian, Năm */}

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">

                      <div>

                        <label className="block text-xs font-bold text-slate-700 mb-1">

                          Số câu hỏi <span className="font-normal text-slate-400">(Tổng số câu)</span>

                        </label>

                        <input

                          type="number"

                          min={1}

                          readOnly={Boolean(!editingTestId && testImport)}

                          value={!editingTestId && testImport ? testImport.content.questions.length : testForm.total_questions}

                          onChange={(e) => setTestForm({ ...testForm, total_questions: Number(e.target.value) })}

                          className={`w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 ${!editingTestId && testImport ? 'bg-slate-50 font-bold text-blue-700' : ''}`}

                        />
                        <FieldError message={testValidated ? testFieldErrors.total : null} />

                        <p className="text-[10px] text-slate-400 mt-1">Đề Full: 200 câu. Nghe/Đọc: 100 câu.</p>

                      </div>

                      <div>

                        <label className="block text-xs font-bold text-slate-700 mb-1">

                          Thời gian (phút) <span className="font-normal text-slate-400">(Đếm ngược)</span>

                        </label>

                        <input

                          type="number"

                          min={1}

                          value={testForm.duration_minutes}

                          onChange={(e) => setTestForm({ ...testForm, duration_minutes: Number(e.target.value) })}

                          className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"

                        />
                        <FieldError message={testValidated ? testFieldErrors.duration : null} />

                        <p className="text-[10px] text-slate-400 mt-1">Chuẩn Full Test là 120 phút.</p>

                      </div>

                      <div>

                        <label className="block text-xs font-bold text-slate-700 mb-1">

                          Năm xuất bản

                        </label>

                        <input

                          type="number"

                          value={testForm.year}

                          onChange={(e) => setTestForm({ ...testForm, year: parseInt(e.target.value) || 2026 })}

                          className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"

                        />

                        <p className="text-[10px] text-slate-400 mt-1">Năm của bộ đề thi (vd: 2024, 2026).</p>

                      </div>

                    </div>



                    {/* Bộ sưu tập & Audio tổng */}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">

                      <div>

                        <label className="block text-xs font-bold text-slate-700 mb-1">

                          Bộ sưu tập (Collection ID)

                        </label>

                        <input

                          type="text"

                          value={testForm.collection_id}

                          onChange={(e) => setTestForm({ ...testForm, collection_id: e.target.value })}

                          className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"

                          placeholder="dautoeic_ets_full"

                        />

                        <p className="text-[10px] text-slate-400 mt-1">Dùng gom nhóm hiển thị trên trang Đề thi (vd: <code>dautoeic_ets_full</code>).</p>

                      </div>

                      <div>

                        <label className="block text-xs font-bold text-slate-700 mb-1">

                          Audio tổng toàn bài thi (Listening)

                        </label>

                        <input

                          type="text"

                          value={testForm.overall_audio}

                          onChange={(e) => setTestForm({ ...testForm, overall_audio: e.target.value })}

                          placeholder="https://... hoặc /media/audio/ets_test01_full.mp3"

                          className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"

                        />
                        <FieldError message={testValidated ? testFieldErrors.audio : null} />

                        <p className="text-[10px] text-slate-400 mt-1">URL âm thanh bài thi Listening liên tục 45 phút nếu có.</p>

                      </div>

                    </div>



                    {/* Đề thi VIP */}

                    <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-lg flex items-start gap-2.5">

                      <input

                        type="checkbox"

                        id="is_vip_test"

                        checked={testForm.is_vip}

                        onChange={(e) => setTestForm({ ...testForm, is_vip: e.target.checked })}

                        className="mt-0.5 rounded text-amber-600 focus:ring-amber-500 cursor-pointer"

                      />

                      <label htmlFor="is_vip_test" className="text-xs text-slate-800 cursor-pointer">

                        <span className="font-bold text-amber-900 flex items-center gap-1">

                          <Crown className="w-3.5 h-3.5 text-amber-500" /> Đề thi độc quyền VIP

                        </span>

                        <span className="block text-[11px] text-slate-600 mt-0.5">

                          Nếu bật, chỉ thành viên sở hữu gói VIP mới có thể vào làm đề thi này. Người dùng miễn phí sẽ thấy huy hiệu VIP và thông báo nâng cấp.

                        </span>

                      </label>

                    </div>



                    {testFormError && <p role="alert" className="text-xs font-medium text-rose-700">{testFormError}</p>}



                    <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">

                      <button

                        type="button"

                        disabled={isSavingTest}

                        onClick={() => setIsTestModalOpen(false)}

                        className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer transition-colors"

                      >

                        Hủy

                      </button>

                      <button

                        type="submit"

                        disabled={isSavingTest || (!editingTestId && testImportInvalid)}

                        className="px-3.5 sm:px-5 py-2.5 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50 flex items-center gap-1.5 transition-colors"

                      >

                        <Save className="w-3.5 h-3.5" />

                        {isSavingTest ? 'Đang xử lý…' : editingTestId ? 'Cập nhật đề thi' : testImport ? 'Tạo đề và nhập toàn bộ câu hỏi' : 'Tạo đề và mở danh sách câu'}

                      </button>

                    </div>

                  </form>

                </div>

              </div>

            )}

            {isQuestionModalOpen && (

              <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">

                <div className="bg-white rounded-xl max-w-2xl w-full p-6 space-y-4 shadow-2xl animate-in fade-in zoom-in-95 duration-200 max-h-[90vh] overflow-y-auto">

                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">

                    <div className="flex items-center gap-2.5">

                      <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0"><BookOpen className="w-4 h-4" /></div>

                      <h3 className="text-sm font-bold text-slate-900">{editingQuestionIdx ? 'Ch\u1EC9nh s\u1EEDa c\u00E2u h\u1ECFi' : 'Th\u00EAm c\u00E2u h\u1ECFi m\u1EDBi'}</h3>

                    </div>

                    <button onClick={() => setIsQuestionModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"><X className="w-4 h-4 text-slate-400" /></button>

                  </div>

                  <form onSubmit={handleSaveQuestion} className="space-y-3">

                    <div className="grid grid-cols-3 gap-3">

                      <div>

                        <label className="block text-xs font-bold text-slate-700 mb-1">Câu số</label>

                        <input type="number" min={1} value={questionForm.question_number} onChange={(e) => setQuestionForm({...questionForm, question_number: parseInt(e.target.value) || 1})} className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500" />

                      </div>

                      <div>

                        <label className="block text-xs font-bold text-slate-700 mb-1">Part</label>

                        <select value={questionForm.part} onChange={(e) => setQuestionForm({...questionForm, part: parseInt(e.target.value)})} className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white">

                          {[1,2,3,4,5,6,7].map(p => <option key={p} value={p}>Part {p}</option>)}

                        </select>

                      </div>

                      <div>

                        <label className="block text-xs font-bold text-slate-700 mb-1">Đáp án đúng</label>

                        <select value={questionForm.correct_answer} onChange={(e) => setQuestionForm({...questionForm, correct_answer: e.target.value})} className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white">

                          {['A','B','C','D'].map(opt => <option key={opt} value={opt}>{opt}</option>)}

                        </select>

                      </div>

                    </div>

                    <div>

                      <label className="block text-xs font-bold text-slate-700 mb-1">Nội dung câu hỏi</label>

                      <textarea rows={2} value={questionForm.question_text} onChange={(e) => setQuestionForm({...questionForm, question_text: e.target.value})} className="w-full p-2.5 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none" placeholder="Nội dung câu hỏi..." />

                    </div>

                    <div className="grid grid-cols-2 gap-3">

                      <div>

                        <label className="block text-xs font-bold text-slate-700 mb-1">Đáp án A</label>

                        <input type="text" value={questionForm.option_a} onChange={(e) => setQuestionForm({...questionForm, option_a: e.target.value})} className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500" />

                      </div>

                      <div>

                        <label className="block text-xs font-bold text-slate-700 mb-1">Đáp án B</label>

                        <input type="text" value={questionForm.option_b} onChange={(e) => setQuestionForm({...questionForm, option_b: e.target.value})} className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500" />

                      </div>

                      <div>

                        <label className="block text-xs font-bold text-slate-700 mb-1">Đáp án C</label>

                        <input type="text" value={questionForm.option_c} onChange={(e) => setQuestionForm({...questionForm, option_c: e.target.value})} className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500" />

                      </div>

                      <div>

                        <label className="block text-xs font-bold text-slate-700 mb-1">Đáp án D</label>

                        <input type="text" value={questionForm.option_d} onChange={(e) => setQuestionForm({...questionForm, option_d: e.target.value})} className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500" />

                      </div>

                    </div>

                    <div>

                      <label className="block text-xs font-bold text-slate-700 mb-1">Giải thích</label>

                      <textarea rows={2} value={questionForm.explanation} onChange={(e) => setQuestionForm({...questionForm, explanation: e.target.value})} className="w-full p-2.5 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none" placeholder="Giải thích đáp án..." />

                    </div>

                    <div className="grid grid-cols-2 gap-3">

                      <div>

                        <div className="flex items-center justify-between mb-1">

                          <label className="text-xs font-bold text-slate-700">Audio URL</label>

                          {questionForm.audio_url && (

                            <button

                              type="button"

                              onClick={() => handleToggleAudioPreview(questionForm.audio_url)}

                              className={`text-[10px] font-bold px-2 py-0.5 rounded-lg transition-colors cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${

                                audioPreviewUrl === questionForm.audio_url

                                  ? 'bg-[#1E3A8A] text-white animate-pulse'

                                  : 'bg-purple-50 text-purple-600 hover:bg-purple-100'

                              }`}

                            >

                              {audioPreviewUrl === questionForm.audio_url ? <Pause className="w-2.5 h-2.5" /> : <Play className="w-2.5 h-2.5" />}

                              <span>{audioPreviewUrl === questionForm.audio_url ? 'Đang phát' : 'Nghe thử'}</span>

                            </button>

                          )}

                        </div>

                        <input type="text" value={questionForm.audio_url} onChange={(e) => setQuestionForm({...questionForm, audio_url: e.target.value})} placeholder="/media/... hoặc https://..." className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono" />

                      </div>

                      <div>

                        <label className="block text-xs font-bold text-slate-700 mb-1">Image URL</label>

                        <input type="text" value={questionForm.image_url} onChange={(e) => setQuestionForm({...questionForm, image_url: e.target.value})} placeholder="/media/... hoặc https://..." className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono" />

                        {questionForm.image_url && (

                          <div className="mt-2 p-2 bg-slate-50 rounded-xl border border-slate-200 flex items-center gap-3">

                            <img src={questionForm.image_url} alt="Preview" className="w-12 h-12 object-cover rounded-lg border border-slate-200 shrink-0" onError={(e) => { (e.target as HTMLElement).style.display = 'none'; }} />

                            <div className="text-[10px] text-slate-500 truncate">Ảnh xem trước hợp lệ</div>

                          </div>

                        )}

                      </div>

                    </div>

                    <div>

                      <label className="block text-xs font-bold text-slate-700 mb-1">Đoạn văn / Passage</label>

                      <textarea rows={2} value={questionForm.passage_text} onChange={(e) => setQuestionForm({...questionForm, passage_text: e.target.value})} className="w-full p-2.5 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none" placeholder="Đoạn văn (nếu có)..." />

                    </div>

                    <div>

                      <label className="block text-xs font-bold text-slate-700 mb-1">Transcript</label>

                      <textarea rows={2} value={questionForm.transcript} onChange={(e) => setQuestionForm({...questionForm, transcript: e.target.value})} className="w-full p-2.5 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none" placeholder="Bản ghi lời..." />

                    </div>

                    <div className="flex items-center justify-end gap-3 pt-2">

                      <button type="button" onClick={() => setIsQuestionModalOpen(false)} className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer">Hủy</button>

                      <button type="submit" disabled={isSavingQuestion} className="px-3.5 sm:px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50 flex items-center gap-1.5">

                        <Save className="w-3.5 h-3.5" /> {isSavingQuestion ? '\u0110ang l\u01B0u...' : (editingQuestionIdx ? 'C\u1EADp nh\u1EADt' : 'Th\u00EAm c\u00E2u h\u1ECFi')}

                      </button>

                    </div>

                  </form>

                </div>

              </div>

            )}

          </div>

        )}

        {/* Tab 4: Tong kho cau hoi - CRUD */}

        {activeTab === 'overview' && (

          <div className="space-y-4">

            {poolToast && (

              <div className="fixed top-6 right-6 z-50 bg-emerald-600 text-white px-5 py-3 rounded-xl text-xs font-bold shadow-lg flex items-center gap-2 animate-in slide-in-from-right">

                <CheckCircle2 className="w-4 h-4" /> {poolToast}

              </div>

            )}



            {/* Header Action Banner */}

            <div className="flex flex-wrap items-center justify-between gap-4 bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 text-white p-5 rounded-xl shadow-sm">

              <div className="space-y-1">

                <div className="flex items-center gap-2">

                  <span className="px-2.5 py-0.5 rounded-md bg-blue-500/20 text-blue-300 font-bold text-[11px] border border-blue-400/30">

                    Kho Đề thi & Ngân hàng Câu hỏi

                  </span>

                  <span className="text-slate-400 text-xs">• 100% Authentic Format</span>

                </div>

                <h3 className="text-base sm:text-lg font-black tracking-tight text-white">

                  Quản lý Ngân hàng Đề thi & Kho câu hỏi ETS

                </h3>

                <p className="text-xs text-slate-300 max-w-xl leading-relaxed">

                  Thêm mới đề thi chuẩn ETS, cập nhật và quản lý kho câu hỏi Part 1–7 với đầy đủ Audio, hình ảnh, bài đọc và đáp án giải thích chi tiết.

                </p>

              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">

                <button

                  type="button"

                  onClick={() => handleOpenCreatePoolQ()}

                  className="px-4 py-2.5 rounded-lg bg-[#0F766E] hover:bg-[#0D9488] text-white text-xs font-bold shadow-md cursor-pointer transition-all flex items-center gap-2"

                >

                  <Plus className="w-4 h-4" />

                  <span>Thêm câu hỏi mới</span>

                </button>

                <button

                  type="button"

                  onClick={() => handleOpenCreateTest()}

                  className="px-4 py-2.5 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white text-xs font-bold shadow-md cursor-pointer transition-all flex items-center gap-2"

                >

                  <Plus className="w-4 h-4" />

                  <span>Tạo đề thi mới</span>

                </button>

                <button

                  type="button"

                  onClick={() => {

                    setActiveTab('tests');

                    setLoadingTests(true); loadAdminTestsList(1);

                  }}

                  className="px-4 py-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-bold border border-white/15 cursor-pointer transition-all flex items-center gap-2"

                >

                  <FileText className="w-4 h-4" />

                  <span>Xem 168 đề thi →</span>

                </button>

              </div>

            </div>



            {poolViewMode === 'stats' ? (
              loadingPoolStats && !poolStats ? (
                <div data-testid="ets-pool-stats-skeleton" className="bg-white dark:bg-slate-900 p-6 rounded-xl border border-[#E7E5E4] dark:border-slate-800 shadow-xs space-y-4 animate-pulse">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div className="h-5 w-72 rounded bg-stone-200 dark:bg-slate-700" />
                    <div className="h-4 w-36 rounded bg-stone-200 dark:bg-slate-700" />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
                    {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                      <div key={n} className="p-4 rounded-xl bg-[#FAF9F6] dark:bg-slate-800/60 border border-[#E7E5E4] dark:border-slate-700 h-28 space-y-2">
                        <div className="h-4 w-24 rounded bg-stone-200 dark:bg-slate-700" />
                        <div className="h-3 w-32 rounded bg-stone-200 dark:bg-slate-700" />
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
              <div className="bg-white dark:bg-slate-900 p-6 rounded-xl border border-[#E7E5E4] dark:border-slate-800 shadow-xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                    Phân bố câu hỏi theo từng Part trong hệ thống
                  </h3>
                  <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    Tổng: <b className="text-[#1E3A8A] dark:text-indigo-300">{poolStats?.total_questions || 0}</b> câu hỏi &bull; <b className="text-[#1E3A8A] dark:text-indigo-300">{poolStats?.total_tests || 0}</b> đề thi
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2">

                  {(poolStats?.distribution || [

                    { part: 'Part 1', part_number: 1, name: 'Photographs', count: 0, media: 'Audio + Ảnh' },

                    { part: 'Part 2', part_number: 2, name: 'Question-Response', count: 0, media: 'Audio' },

                    { part: 'Part 3', part_number: 3, name: 'Conversations', count: 0, media: 'Audio + Biểu đồ' },

                    { part: 'Part 4', part_number: 4, name: 'Short Talks', count: 0, media: 'Audio' },

                    { part: 'Part 5', part_number: 5, name: 'Incomplete Sentences', count: 0, media: 'Văn bản' },

                    { part: 'Part 6', part_number: 6, name: 'Text Completion', count: 0, media: 'Đoạn văn' },

                    { part: 'Part 7', part_number: 7, name: 'Reading Comprehension', count: 0, media: 'Đơn & Đa đoạn' },

                  ]).map((item: any) => (

                    <div

                      key={item.part}

                      className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 hover:border-blue-400 hover:bg-blue-50/50 transition-all flex flex-col justify-between"

                    >

                      <div className="space-y-1 cursor-pointer" onClick={() => handlePoolPartClick(item.part_number)}>

                        <div className="flex items-center justify-between text-xs font-bold text-slate-800">

                          <span>{item.part}</span>

                          <span className="text-blue-600 font-extrabold">{item.count} câu</span>

                        </div>

                        <div className="text-[11px] text-slate-500 font-medium">{item.name}</div>

                        <div className="text-[10px] text-slate-400">Định dạng: {item.media}</div>

                      </div>

                      <div className="pt-2 border-t border-slate-200/60 flex items-center justify-between gap-1.5">

                        <button

                          type="button"

                          onClick={(e) => {

                            e.stopPropagation();

                            setPoolPartFilter(item.part_number);

                            setPoolForm({

                              ...poolForm,

                              part: item.part_number,

                              question_number: 0,

                              question_text: '',

                              option_a: '',

                              option_b: '',

                              option_c: '',

                              option_d: '',

                              correct_answer: 'A',

                              explanation_vi: '',

                              audio_url: '',

                              image_url: '',

                              passage_text: '',

                              transcript: '',

                              difficulty_level: 2,

                              topic: '',

                              test_id: 'pool'

                            });

                            setEditingPoolQId(null);

                            setIsPoolModalOpen(true);

                          }}

                          className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[10px] font-bold transition-colors cursor-pointer flex items-center gap-1"

                        >

                          <Plus className="w-3 h-3" />

                          <span>Thêm</span>

                        </button>

                        <button

                          type="button"

                          onClick={() => handlePoolPartClick(item.part_number)}

                          className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-[10px] font-bold transition-colors cursor-pointer flex items-center gap-1"

                        >

                          <span>Quản lý</span>

                          <ArrowRight className="w-3 h-3" />

                        </button>

                      </div>

                    </div>

                  ))}

                </div>

              </div>

            )
            ) : (

              <div className="space-y-4">

                <div className="flex items-center gap-3 bg-white p-4 rounded-xl border border-slate-200/80 shadow-xs">

                  <button onClick={handlePoolBackToStats} className="p-2 rounded-lg hover:bg-slate-100 cursor-pointer">

                    <ChevronLeft className="w-4 h-4 text-slate-600" />

                  </button>

                  <div className="flex-1 min-w-0">

                    <h3 className="text-sm font-bold text-slate-900">Kho câu hỏi {poolPartFilter ? `Part ${poolPartFilter}` : 'Tất cả'}</h3>

                    <div className="text-[10px] text-slate-400">Tổng: {poolTotal} câu hỏi trong kho</div>

                  </div>

                  <button onClick={handleOpenCreatePoolQ} className="px-4 py-2 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white text-xs font-bold shadow-xs cursor-pointer flex items-center gap-1.5">

                    <Plus className="w-3.5 h-3.5" /> Thêm câu hỏi

                  </button>

                </div>



                <div className="flex flex-wrap items-center gap-3 bg-white p-3 rounded-lg border border-slate-200/80 shadow-xs">

                  <div className="relative flex-1 max-w-xs">

                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />

                    <input type="text" placeholder="Tìm câu hỏi..." value={poolSearch} onChange={(e) => setPoolSearch(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') loadPoolQuestions(1, poolPartFilter, poolSearch); }} className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500" />

                  </div>

                  <select value={poolPartFilter ?? ''} onChange={(e) => { const v = e.target.value ? Number(e.target.value) : undefined; setPoolPartFilter(v); loadPoolQuestions(1, v, poolSearch); }} className="px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white">

                    <option value="">Tất cả Part</option>

                    {[1,2,3,4,5,6,7].map(p => <option key={p} value={p}>Part {p}</option>)}

                  </select>

                  <button onClick={() => loadPoolQuestions(1, poolPartFilter, poolSearch)} className="px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-600 cursor-pointer flex items-center gap-1">

                    <RefreshCw className="w-3 h-3" /> Lọc

                  </button>

                </div>



                <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs overflow-hidden">

                  {loadingPool ? (
                    <div data-testid="admin-pool-questions-skeleton" className="p-4 space-y-3 animate-pulse">
                      {[0, 1, 2, 3].map((i) => (
                        <div key={i} className="h-16 rounded-lg bg-stone-100 dark:bg-slate-800/70" />
                      ))}
                    </div>

                  ) : poolQuestions.length === 0 ? (

                    <div className="p-8 text-center text-xs text-slate-400">Chưa có câu hỏi nào trong kho.</div>

                  ) : (

                    <div className="divide-y divide-slate-100">

                      {poolQuestions.map((q: any, idx: number) => (

                        <div key={q.id || idx} className="p-4 hover:bg-blue-50/30 transition-colors">

                          <div className="flex items-start justify-between gap-3">

                            <div className="flex-1 min-w-0">

                              <div className="flex items-center gap-2 mb-1 flex-wrap">

                                <span className="px-2 py-0.5 rounded-lg bg-blue-100 text-blue-700 font-bold text-[10px]">#{q.question_number || idx + 1}</span>

                                <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-600 font-semibold text-[10px]">Part {q.part || '?'}</span>

                                {q.topic && <span className="px-2 py-0.5 rounded-lg bg-purple-50 text-purple-600 font-semibold text-[10px]">{q.topic}</span>}

                                {q.difficulty_level && <span className="px-2 py-0.5 rounded-lg bg-amber-50 text-amber-700 font-semibold text-[10px]">Lv.{q.difficulty_level}</span>}

                                {q.audio_url && (

                                  <button

                                    type="button"

                                    onClick={() => handleToggleAudioPreview(q.audio_url)}

                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${

                                      audioPreviewUrl === q.audio_url

                                        ? 'bg-[#1E3A8A] text-white animate-pulse'

                                        : 'bg-purple-100 text-purple-700 hover:bg-purple-200'

                                    }`}

                                    title="Nghe thử audio"

                                  >

                                    {audioPreviewUrl === q.audio_url ? <Pause className="w-2.5 h-2.5" /> : <Play className="w-2.5 h-2.5" />}

                                    <span>Audio</span>

                                  </button>

                                )}

                                {q.image_url && (

                                  <a

                                    href={q.image_url}

                                    target="_blank"

                                    rel="noopener noreferrer"

                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-emerald-100 text-emerald-700 hover:bg-emerald-200 transition-colors"

                                    title="Xem ảnh câu hỏi"

                                  >

                                    <ImageIcon className="w-2.5 h-2.5" />

                                    <span>Ảnh</span>

                                  </a>

                                )}

                              </div>

                              <div className="text-xs text-slate-800 line-clamp-2">{q.question_text || '(Không có nội dung)'}</div>

                              <div className="flex flex-wrap gap-3 mt-1.5 text-[10px] text-slate-500">

                                <span><b className="text-slate-700">A:</b> {q.option_a || '-'}</span>

                                <span><b className="text-slate-700">B:</b> {q.option_b || '-'}</span>

                                <span><b className="text-slate-700">C:</b> {q.option_c || '-'}</span>

                                <span><b className="text-slate-700">D:</b> {q.option_d || '-'}</span>

                              </div>

                              <div className="mt-1 text-[10px] flex items-center gap-3">

                                <span className="text-emerald-600 font-bold">Đáp án: {q.correct_answer || '-'}</span>

                                <span className="text-slate-400">ID: {q.id}</span>

                              </div>

                            </div>

                            <div className="flex items-center gap-1 shrink-0">

                              <button onClick={() => handleOpenEditPoolQ(q)} className="p-1.5 rounded-lg hover:bg-amber-100 text-amber-600 cursor-pointer" title="Sửa">

                                <Edit2 className="w-3.5 h-3.5" />

                              </button>

                              <button onClick={() => handleDeletePoolQ(q.id)} className="p-1.5 rounded-lg hover:bg-red-100 text-red-500 cursor-pointer" title="Xóa">

                                <Trash2 className="w-3.5 h-3.5" />

                              </button>

                            </div>

                          </div>

                        </div>

                      ))}

                    </div>

                  )}

                  <Pagination currentPage={poolPage} totalPages={Math.max(1, Math.ceil(poolTotal / POOL_PAGE_SIZE))} totalItems={poolTotal} pageSize={POOL_PAGE_SIZE} onPageChange={(page) => { loadPoolQuestions(page, poolPartFilter, poolSearch); }} itemLabel="câu hỏi" />

                </div>

              </div>

            )}

          </div>

        )}



        {/* Modal thêm / sửa câu hỏi (Toàn cục: dùng được cho cả tab Đề thi & Part và tab Kho câu hỏi ETS) */}

        {isPoolModalOpen && (

          <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">

            <div className="bg-white rounded-xl max-w-2xl w-full p-5 sm:p-6 space-y-4 shadow-2xl animate-in fade-in zoom-in-95 duration-200 max-h-[90vh] overflow-y-auto">

              <div className="flex items-center justify-between border-b border-slate-100 pb-3">

                <div className="flex items-center gap-2.5">

                  <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">

                    <Database className="w-4 h-4" />

                  </div>

                  <div>

                    <h3 className="text-sm font-bold text-slate-900">

                      {editingPoolQId ? 'Chỉnh sửa câu hỏi' : 'Thêm câu hỏi mới'}

                    </h3>

                    <p className="text-[11px] text-slate-400">

                      {poolForm.test_id && poolForm.test_id !== 'pool'

                        ? `Gán vào đề thi: ${adminTests.find(t => (t.id || t.test_id) === poolForm.test_id)?.name || poolForm.test_id}`

                        : 'Thêm vào kho câu hỏi ETS chung (luyện tập theo Part)'}

                    </p>

                  </div>

                </div>

                <button

                  type="button"

                  aria-label="Đóng form câu hỏi"

                  onClick={() => setIsPoolModalOpen(false)}

                  className="p-1.5 rounded-xl hover:bg-slate-100 cursor-pointer text-slate-400 hover:text-slate-600 transition-colors"

                >

                  <X className="w-4 h-4" />

                </button>

              </div>



              <form onSubmit={handleSavePoolQ} className="space-y-3.5">

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">

                  <div>

                    <label className="block text-xs font-bold text-slate-700 mb-1">Part</label>

                    <select

                      value={poolForm.part}

                      onChange={(e) => setPoolForm({ ...poolForm, part: parseInt(e.target.value) })}

                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"

                    >

                      {[1, 2, 3, 4, 5, 6, 7].map((p) => (

                        <option key={p} value={p}>Part {p}</option>

                      ))}

                    </select>

                  </div>

                  <div>

                    <label className="block text-xs font-bold text-slate-700 mb-1">Câu số</label>

                    <input

                      type="number"

                      min={0}

                      value={poolForm.question_number}

                      onChange={(e) => setPoolForm({ ...poolForm, question_number: parseInt(e.target.value) || 0 })}

                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"

                      placeholder="Tự động"

                    />

                  </div>

                  <div>

                    <label className="block text-xs font-bold text-slate-700 mb-1">Đáp án đúng</label>

                    <select

                      value={poolForm.correct_answer}

                      onChange={(e) => setPoolForm({ ...poolForm, correct_answer: e.target.value })}

                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"

                    >

                      {(poolForm.part === 2 ? ['A', 'B', 'C'] : ['A', 'B', 'C', 'D']).map((opt) => (

                        <option key={opt} value={opt}>{opt}</option>

                      ))}

                    </select>

                  </div>

                  <div>

                    <label className="block text-xs font-bold text-slate-700 mb-1">Độ khó</label>

                    <select

                      value={poolForm.difficulty_level}

                      onChange={(e) => setPoolForm({ ...poolForm, difficulty_level: parseInt(e.target.value) })}

                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"

                    >

                      <option value={1}>1 - Dễ</option>

                      <option value={2}>2 - Trung bình</option>

                      <option value={3}>3 - Khó</option>

                      <option value={4}>4 - Rất khó</option>

                    </select>

                  </div>

                </div>



                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">

                  <div>

                    <label className="block text-xs font-bold text-slate-700 mb-1">Chủ đề</label>

                    <input

                      type="text"

                      value={poolForm.topic}

                      onChange={(e) => setPoolForm({ ...poolForm, topic: e.target.value })}

                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"

                      placeholder="VD: Word Form, Tense, Vocabulary..."

                    />

                  </div>

                  <div>

                    <label className="block text-xs font-bold text-slate-700 mb-1">Gán vào Đề thi / Kho câu hỏi</label>

                    <div className="flex gap-2">

                      <select

                        value={['pool', ...adminTests.map((t: any) => t.id || t.test_id)].includes(poolForm.test_id) ? poolForm.test_id : 'custom'}

                        onChange={(e) => {

                          if (e.target.value !== 'custom') {

                            setPoolForm({ ...poolForm, test_id: e.target.value });

                          }

                        }}

                        className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"

                      >

                        <option value="pool">Kho câu hỏi ETS chung (pool)</option>

                        {adminTests.map((t: any) => (

                          <option key={t.id || t.test_id} value={t.id || t.test_id}>

                            [Đề] {t.name || t.slug || t.id}

                          </option>

                        ))}

                        <option value="custom">Mã đề khác (nhập tùy chỉnh)...</option>

                      </select>

                      {(!['pool', ...adminTests.map((t: any) => t.id || t.test_id)].includes(poolForm.test_id) || poolForm.test_id === 'custom') && (

                        <input

                          type="text"

                          value={poolForm.test_id === 'custom' ? '' : poolForm.test_id}

                          onChange={(e) => setPoolForm({ ...poolForm, test_id: e.target.value })}

                          className="w-1/3 px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"

                          placeholder="Mã đề test_id..."

                        />

                      )}

                    </div>

                  </div>

                </div>



                <div>

                  <label className="block text-xs font-bold text-slate-700 mb-1">Nội dung câu hỏi</label>

                  <textarea

                    rows={2}

                    value={poolForm.question_text}

                    onChange={(e) => setPoolForm({ ...poolForm, question_text: e.target.value })}

                    className="w-full p-2.5 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"

                    placeholder="Nội dung câu hỏi..."

                  />

                </div>



                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">

                  <div>

                    <label className="block text-xs font-bold text-slate-700 mb-1">Đáp án A *</label>

                    <input

                      type="text"

                      required

                      value={poolForm.option_a}

                      onChange={(e) => setPoolForm({ ...poolForm, option_a: e.target.value })}

                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"

                    />

                  </div>

                  <div>

                    <label className="block text-xs font-bold text-slate-700 mb-1">Đáp án B *</label>

                    <input

                      type="text"

                      required

                      value={poolForm.option_b}

                      onChange={(e) => setPoolForm({ ...poolForm, option_b: e.target.value })}

                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"

                    />

                  </div>

                  <div>

                    <label className="block text-xs font-bold text-slate-700 mb-1">Đáp án C *</label>

                    <input

                      type="text"

                      required

                      value={poolForm.option_c}

                      onChange={(e) => setPoolForm({ ...poolForm, option_c: e.target.value })}

                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"

                    />

                  </div>

                  <div>

                    <label className="block text-xs font-bold text-slate-700 mb-1">

                      Đáp án D {poolForm.part === 2 && <span className="font-normal text-slate-400">(Part 2 không có)</span>}

                    </label>

                    <input

                      type="text"

                      disabled={poolForm.part === 2}

                      value={poolForm.part === 2 ? '' : poolForm.option_d}

                      onChange={(e) => setPoolForm({ ...poolForm, option_d: e.target.value })}

                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-100 disabled:text-slate-400"

                      placeholder={poolForm.part === 2 ? 'Không áp dụng cho Part 2' : ''}

                    />

                  </div>

                </div>



                <div>

                  <label className="block text-xs font-bold text-slate-700 mb-1">Giải thích chi tiết (tiếng Việt)</label>

                  <textarea

                    rows={2}

                    value={poolForm.explanation_vi}

                    onChange={(e) => setPoolForm({ ...poolForm, explanation_vi: e.target.value })}

                    className="w-full p-2.5 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"

                    placeholder="Giải thích ngữ pháp, từ vựng và lý do chọn đáp án đúng..."

                  />

                </div>



                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">

                  <div>

                    <div className="flex items-center justify-between mb-1">

                      <label className="text-xs font-bold text-slate-700">Audio URL</label>

                      {poolForm.audio_url && (

                        <button

                          type="button"

                          onClick={() => handleToggleAudioPreview(poolForm.audio_url)}

                          className={`text-[10px] font-bold px-2 py-0.5 rounded-lg transition-colors cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${

                            audioPreviewUrl === poolForm.audio_url

                              ? 'bg-[#1E3A8A] text-white animate-pulse'

                              : 'bg-purple-50 text-purple-600 hover:bg-purple-100'

                          }`}

                        >

                          {audioPreviewUrl === poolForm.audio_url ? <Pause className="w-2.5 h-2.5" /> : <Play className="w-2.5 h-2.5" />}

                          <span>{audioPreviewUrl === poolForm.audio_url ? 'Đang phát' : 'Nghe thử'}</span>

                        </button>

                      )}

                    </div>

                    <input

                      type="text"

                      value={poolForm.audio_url}

                      onChange={(e) => setPoolForm({ ...poolForm, audio_url: e.target.value })}

                      placeholder="/media/... hoặc https://..."

                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"

                    />

                  </div>

                  <div>

                    <label className="block text-xs font-bold text-slate-700 mb-1">Image URL</label>

                    <input

                      type="text"

                      value={poolForm.image_url}

                      onChange={(e) => setPoolForm({ ...poolForm, image_url: e.target.value })}

                      placeholder="/media/... hoặc https://..."

                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"

                    />

                    {poolForm.image_url && (

                      <div className="mt-2 p-2 bg-slate-50 rounded-xl border border-slate-200 flex items-center gap-3">

                        <img

                          src={poolForm.image_url}

                          alt="Preview"

                          className="w-12 h-12 object-cover rounded-lg border border-slate-200 shrink-0"

                          onError={(e) => { (e.target as HTMLElement).style.display = 'none'; }}

                        />

                        <div className="text-[10px] text-slate-500 truncate">Ảnh xem trước hợp lệ</div>

                      </div>

                    )}

                  </div>

                </div>



                <div>

                  <label className="block text-xs font-bold text-slate-700 mb-1">Đoạn văn / Bài đọc (Passage cho Part 6, 7)</label>

                  <textarea

                    rows={2}

                    value={poolForm.passage_text}

                    onChange={(e) => setPoolForm({ ...poolForm, passage_text: e.target.value })}

                    className="w-full p-2.5 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"

                    placeholder="Nội dung đoạn văn hoặc bài đọc đính kèm câu hỏi..."

                  />

                </div>



                <div>

                  <label className="block text-xs font-bold text-slate-700 mb-1">Transcript (Bản ghi lời Part 1-4)</label>

                  <textarea

                    rows={2}

                    value={poolForm.transcript}

                    onChange={(e) => setPoolForm({ ...poolForm, transcript: e.target.value })}

                    className="w-full p-2.5 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"

                    placeholder="Bản ghi lời thoại cho bài nghe..."

                  />

                </div>



                <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">

                  <button

                    type="button"

                    onClick={() => setIsPoolModalOpen(false)}

                    className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer transition-colors"

                  >

                    Hủy

                  </button>

                  <button

                    type="submit"

                    disabled={isSavingPool}

                    className="px-3.5 sm:px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50 flex items-center gap-1.5 transition-colors"

                  >

                    <Save className="w-3.5 h-3.5" />

                    {isSavingPool ? 'Đang lưu...' : (editingPoolQId ? 'Cập nhật câu hỏi' : (poolForm.test_id && poolForm.test_id !== 'pool' ? 'Thêm câu hỏi vào đề' : 'Thêm câu hỏi vào kho'))}

                  </button>

                </div>

              </form>

            </div>

          </div>

        )}



        {/* User Edit Modal */}

        {isEditUserModalOpen && editingUser && (

          <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">

            <div className="bg-white rounded-xl max-w-md w-full p-6 space-y-4 shadow-2xl animate-in fade-in zoom-in-95 duration-200">

              <div className="flex items-center justify-between border-b border-slate-100 pb-3">

                <div className="flex items-center gap-2.5">

                  <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">

                    <Edit2 className="w-4 h-4" />

                  </div>

                  <div>

                    <h3 className="text-sm font-bold text-slate-900">

                      Chỉnh sửa tài khoản #{editingUser.id}

                    </h3>

                    <p className="text-[11px] text-slate-400 font-mono">{editingUser.email}</p>

                  </div>

                </div>

                <button

                  type="button"

                  onClick={() => setIsEditUserModalOpen(false)}

                  className="p-1 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 cursor-pointer"

                >

                  <X className="w-5 h-5" />

                </button>

              </div>



              <form onSubmit={handleSaveUserEdit} className="space-y-3.5">

                <div>

                  <label className="block text-xs font-bold text-slate-700 mb-1">

                    Họ và tên học viên <span className="text-red-500">*</span>

                  </label>

                  <input

                    type="text"

                    required

                    value={userEditForm.full_name}

                    onChange={(e) => setUserEditForm({ ...userEditForm, full_name: e.target.value })}

                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"

                  />

                </div>



                <div className="grid grid-cols-2 gap-3">

                  <div>

                    <label className="block text-xs font-bold text-slate-700 mb-1">

                      Gói học / Vai trò

                    </label>

                    <select

                      value={userEditForm.role}

                      onChange={(e) => setUserEditForm({ ...userEditForm, role: e.target.value })}

                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer bg-white"

                    >

                      <option value="student">Học viên Thường</option>

                      <option value="vip">VIP Pro</option>

                      <option value="admin">Quản trị viên 🛡️</option>

                    </select>

                  </div>



                  <div>

                    <label className="block text-xs font-bold text-slate-700 mb-1">

                      Mục tiêu điểm TOEIC

                    </label>

                    <select

                      value={userEditForm.target_score}

                      onChange={(e) => setUserEditForm({ ...userEditForm, target_score: parseInt(e.target.value) || 650 })}

                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer bg-white"

                    >

                      <option value="500">Target 500+</option>

                      <option value="650">Target 650+</option>

                      <option value="750">Target 750+</option>

                      <option value="850">Target 850+</option>

                      <option value="950">Target 950+</option>

                      <option value="990">Target 990 Max</option>

                    </select>

                  </div>

                </div>



                <div>

                  <label className="block text-xs font-bold text-slate-700 mb-1">

                    Trạng thái hoạt động

                  </label>

                  <select

                    value={userEditForm.is_active ? 'active' : 'inactive'}

                    onChange={(e) => setUserEditForm({ ...userEditForm, is_active: e.target.value === 'active' })}

                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer bg-white"

                  >

                    <option value="active">🟢 Đang hoạt động bình thường</option>

                    <option value="inactive">🔴 Tạm khóa tài khoản</option>

                  </select>

                </div>



                <p className="text-xs text-slate-500">Đặt lại mật khẩu: chưa kết nối luồng reset link có thời hạn.</p>



                <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">

                  <button

                    type="button"

                    onClick={() => setIsEditUserModalOpen(false)}

                    className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"

                  >

                    Hủy bỏ

                  </button>

                  <button

                    type="submit"

                    disabled={isSavingUser}

                    className="inline-flex items-center gap-1.5 px-3.5 sm:px-5 py-2 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50"

                  >

                    {isSavingUser ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}

                    <span>{isSavingUser ? 'Đang lưu...' : 'Lưu thay đổi'}</span>

                  </button>

                </div>

              </form>

            </div>

          </div>

        )}



        {/* User Create Modal */}

        {isCreateUserModalOpen && (

          <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">

            <div className="bg-white rounded-xl max-w-md w-full p-6 space-y-4 shadow-2xl animate-in fade-in zoom-in-95 duration-200">

              <div className="flex items-center justify-between border-b border-slate-100 pb-3">

                <div className="flex items-center gap-2.5">

                  <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">

                    <Plus className="w-4 h-4" />

                  </div>

                  <div>

                    <h3 className="text-sm font-bold text-slate-900">

                      Tạo tài khoản học viên mới

                    </h3>

                    <p className="text-[11px] text-slate-400">Admin Portal cấp quyền học viên</p>

                  </div>

                </div>

                <button

                  type="button"

                  onClick={() => setIsCreateUserModalOpen(false)}

                  className="p-1 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 cursor-pointer"

                >

                  <X className="w-5 h-5" />

                </button>

              </div>



              <form onSubmit={handleCreateUserSubmit} className="space-y-3.5">

                <div>

                  <label className="block text-xs font-bold text-slate-700 mb-1">

                    Họ và tên học viên <span className="text-red-500">*</span>

                  </label>

                  <input

                    type="text"

                    required

                    placeholder="VD: Nguyễn Văn An"

                    value={newUserForm.full_name}

                    onChange={(e) => setNewUserForm({ ...newUserForm, full_name: e.target.value })}

                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"

                  />

                </div>



                <div>

                  <label className="block text-xs font-bold text-slate-700 mb-1">

                    Địa chỉ Email <span className="text-red-500">*</span>

                  </label>

                  <input

                    type="email"

                    required

                    placeholder="VD: hocvien.an@gmail.com"

                    value={newUserForm.email}

                    onChange={(e) => setNewUserForm({ ...newUserForm, email: e.target.value })}

                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"

                  />

                </div>



                <div>

                  <label className="block text-xs font-bold text-slate-700 mb-1">

                    Mật khẩu ban đầu <span className="text-red-500">*</span>

                  </label>

                  <input

                    type="password"

                    required

                    placeholder="Mật khẩu tối thiểu 6 ký tự"

                    value={newUserForm.password}

                    onChange={(e) => setNewUserForm({ ...newUserForm, password: e.target.value })}

                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"

                  />

                </div>



                <div className="grid grid-cols-2 gap-3">

                  <div>

                    <label className="block text-xs font-bold text-slate-700 mb-1">

                      Gói học khởi tạo

                    </label>

                    <select

                      value={newUserForm.role}

                      onChange={(e) => setNewUserForm({ ...newUserForm, role: e.target.value })}

                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer bg-white"

                    >

                      <option value="student">Học viên Thường</option>

                      <option value="vip">VIP Pro</option>

                      <option value="admin">Quản trị viên 🛡️</option>

                    </select>

                  </div>



                  <div>

                    <label className="block text-xs font-bold text-slate-700 mb-1">

                      Mục tiêu ban đầu

                    </label>

                    <select

                      value={newUserForm.target_score}

                      onChange={(e) => setNewUserForm({ ...newUserForm, target_score: parseInt(e.target.value) || 650 })}

                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer bg-white"

                    >

                      <option value="500">Target 500+</option>

                      <option value="650">Target 650+</option>

                      <option value="750">Target 750+</option>

                      <option value="850">Target 850+</option>

                      <option value="950">Target 950+</option>

                    </select>

                  </div>

                </div>



                <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">

                  <button

                    type="button"

                    onClick={() => setIsCreateUserModalOpen(false)}

                    className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"

                  >

                    Hủy bỏ

                  </button>

                  <button

                    type="submit"

                    disabled={isSavingUser}

                    className="inline-flex items-center gap-1.5 px-3.5 sm:px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50"

                  >

                    {isSavingUser ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}

                    <span>{isSavingUser ? 'Đang tạo...' : 'Tạo tài khoản'}</span>

                  </button>

                </div>

              </form>

            </div>

          </div>

        )}



        {/* Group Creation / Edit Modal */}

        {isGroupModalOpen && (

          <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">

            <div className="bg-white rounded-xl max-w-lg w-full p-6 space-y-4 shadow-2xl animate-in fade-in zoom-in-95 duration-200">

              <div className="flex items-center justify-between border-b border-slate-100 pb-3">

                <div className="flex items-center gap-2">

                  <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">

                    <Compass className="w-4 h-4" />

                  </div>

                  <div>

                    <h3 className="text-sm font-bold text-slate-900">

                      {editingGroupId ? 'Chỉnh sửa thông tin nhóm học' : 'Tạo nhóm học tập mục tiêu mới'}

                    </h3>

                    <p className="text-[11px] text-slate-500">Quản trị viên Hệ thống (Admin Portal)</p>

                  </div>

                </div>

                <button

                  type="button"

                  onClick={() => setIsGroupModalOpen(false)}

                  className="p-1 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 cursor-pointer"

                >

                  <X className="w-5 h-5" />

                </button>

              </div>



              <form onSubmit={handleSaveGroup} className="space-y-3.5">

                <div>

                  <label className="block text-xs font-bold text-slate-700 mb-1">

                    Tên nhóm học <span className="text-red-500">*</span>

                  </label>

                  <input

                    type="text"

                    required

                    placeholder="VD: Target 750+ Bứt phá tốc độ Part 7"

                    value={groupFormData.name}

                    onChange={(e) => setGroupFormData({ ...groupFormData, name: e.target.value })}

                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"

                  />

                </div>



                <div className="grid grid-cols-2 gap-3">

                  <div>

                    <label className="block text-xs font-bold text-slate-700 mb-1">Điểm mục tiêu</label>

                    <select

                      value={groupFormData.target_score}

                      onChange={(e) => setGroupFormData({ ...groupFormData, target_score: e.target.value })}

                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"

                    >

                      <option value="500-650+">500-650+ (Cơ bản - Xây gốc)</option>

                      <option value="700-850+">700-850+ (Bứt phá điểm cao)</option>

                      <option value="900+">900+ (Master TOEIC)</option>

                      <option value="All levels">All levels (Tất cả trình độ)</option>

                    </select>

                  </div>



                  <div>

                    <label className="block text-xs font-bold text-slate-700 mb-1">Lịch sinh hoạt / học tập</label>

                    <input

                      type="text"

                      placeholder="VD: Thứ 2, 4, 6 lúc 19:30"

                      value={groupFormData.schedule_info}

                      onChange={(e) => setGroupFormData({ ...groupFormData, schedule_info: e.target.value })}

                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"

                    />

                  </div>

                </div>



                <div>

                  <label className="block text-xs font-bold text-slate-700 mb-1">Mô tả định hướng nhóm</label>

                  <textarea

                    rows={3}

                    placeholder="Mục tiêu ôn luyện, giáo trình tham khảo, dạng bài tập trung..."

                    value={groupFormData.description}

                    onChange={(e) => setGroupFormData({ ...groupFormData, description: e.target.value })}

                    className="w-full p-2.5 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"

                  />

                </div>



                <div className="grid grid-cols-2 gap-3">

                  <div>

                    <label className="block text-xs font-bold text-slate-700 mb-1">Số thành viên hiển thị</label>

                    <input

                      type="number"

                      min={1}

                      value={groupFormData.members_count}

                      onChange={(e) => setGroupFormData({ ...groupFormData, members_count: parseInt(e.target.value) || 1 })}

                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"

                    />

                  </div>



                  <div>

                    <label className="block text-xs font-bold text-slate-700 mb-1">Số thành viên online</label>

                    <input

                      type="number"

                      min={0}

                      value={groupFormData.active_online}

                      onChange={(e) => setGroupFormData({ ...groupFormData, active_online: parseInt(e.target.value) || 0 })}

                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"

                    />

                  </div>

                </div>



                <div className="flex items-center justify-end gap-3 pt-2">

                  <button

                    type="button"

                    onClick={() => setIsGroupModalOpen(false)}

                    className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"

                  >

                    Hủy

                  </button>

                  <button

                    type="submit"

                    className="px-3.5 sm:px-5 py-2 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white text-xs font-bold shadow-xs cursor-pointer"

                  >

                    {editingGroupId ? 'Lưu thay đổi' : 'Tạo nhóm ngay'}

                  </button>

                </div>

              </form>

            </div>

          </div>

        )}

        </div>

        </div>

      </div>

    </div>

  );

};

