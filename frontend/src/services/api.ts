import { requestApi as request, setAuthToken } from './apiRequest';
import { expandPracticePayload } from './practicePayload';
import { publicStudyId } from '../utils/publicStudyId';
export { getAuthToken, setAuthToken, removeAuthToken } from './apiRequest';
import type { CommunityQuestionAttachment } from '../types';
export interface PracticeAttemptInput {
  question_id: string;
  test_id?: string;
  question_number?: number;
  part?: number;
  section?: string;
  topic?: string;
  question_text?: string;
  selected_option?: string;
  correct_option?: string;
  is_correct: boolean;
  time_spent_sec?: number;
  client_attempt_id?: string;
}

interface AuthSessionResponse {
  session?: 'cookie';
  access_token?: string;
  user?: any;
  message?: string;
}

export { createClientAttemptId } from '../utils/clientAttemptId';

export const api = {
  // Auth
  login: (data: { email: string; password: string }) =>
    request<AuthSessionResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  register: (data: { email: string; password: string; full_name: string; referral_code?: string }) =>
    request<AuthSessionResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  logout: () =>
    request<{ status: string; message: string }>('/auth/logout', {
      method: 'POST',
    }),
  getMe: (signal?: AbortSignal) => request<any>('/auth/me', { signal }),
  updateProfile: (data: any) =>
    request<any>('/auth/update-profile', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  uploadAvatar: (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return request<{ avatar_url: string }>('/auth/avatar', {
      method: 'POST',
      body: formData,
    });
  },
  forgotPassword: (email: string) =>
    request<{ message: string; email: string; dev_otp?: string }>('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),
  verifyOTP: (email: string, otp: string) =>
    request<{ message: string; email: string; reset_token: string }>('/auth/verify-otp', {
      method: 'POST',
      body: JSON.stringify({ email, otp }),
    }),
  resetPassword: (data: { email: string; otp?: string; reset_token?: string; new_password: string; confirm_password: string }) =>
    request<AuthSessionResponse>('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  changePassword: async (data: { current_password: string; new_password: string; confirm_password: string }) => {
    const res = await request<AuthSessionResponse>('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    if (res?.session === 'cookie' || res?.access_token) setAuthToken(res.access_token);
    return res;
  },
  logoutOtherDevices: async () => {
    const res = await request<AuthSessionResponse & { status: string; message: string }>('/auth/logout-other-devices', {
      method: 'POST',
    });
    if (res?.session === 'cookie' || res?.access_token) setAuthToken(res.access_token);
    return res;
  },

  // Onboarding
  submitOnboarding: (data: {
    study_purpose: string;
    target_score: number;
    daily_minutes: number;
    focus_skills: string[];
  }) =>
    request<any>('/onboarding/submit', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  // Placement Test
  getPlacementQuestions: (testType = 'full', skills?: string[]) => {
    const params = new URLSearchParams();
    params.append('test_type', testType);
    if (skills && skills.length > 0) {
      params.append('skills', skills.join(','));
    }
    return request<{ test_type: string; total_questions: number; duration_minutes: number; questions: any[] }>(
      `/placement-test/questions?${params.toString()}`
    );
  },
  submitPlacementTest: (data: { test_type: string; answers: Record<string, string>; time_spent_seconds?: number }) =>
    request<any>('/placement-test/submit', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getLatestPlacementResult: () => request<any>('/placement-test/latest'),

  // Learning Path
  getLearningPath: (signal?: AbortSignal) => request<any>('/learning-path', { signal }),
  updateLearningNode: (nodeId: number, data: { status?: string; progress_pct?: number; completed_lessons?: number }) =>
    request<any>(`/learning-path/node/${nodeId}/update`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  recalculateLearningPath: () =>
    request<any>('/learning-path/recalculate', {
      method: 'POST',
    }),

  // Dashboard
  getDashboardOverview: (signal?: AbortSignal) => request<any>('/dashboard/overview', { signal }),

  // Tests & Mock Tests (168 authentic tests)
  getTests: (params: { site?: string; test_type?: string; collection_id?: string; difficulty?: string; part?: number; search?: string; sort?: string; limit?: number; page?: number } = {}) => {
    const query = new URLSearchParams();
    if (params.site) query.set('site', params.site);
    if (params.test_type) query.set('test_type', params.test_type);
    if (params.collection_id) query.set('collection_id', params.collection_id);
    if (params.difficulty) query.set('difficulty', params.difficulty);
    if (params.part !== undefined) query.set('part', String(params.part));
    if (params.search) query.set('search', params.search);
    if (params.sort) query.set('sort', params.sort);
    if (params.limit) query.set('limit', String(params.limit));
    if (params.page) query.set('page', String(params.page));
    return request<any>(`/tests?${query.toString()}`);
  },
  getTestDetail: (testId: string) => request<any>(`/tests/${encodeURIComponent(publicStudyId(testId))}`),
  recordTestView: (testId: string) =>
    request<any>(`/tests/${encodeURIComponent(publicStudyId(testId))}/view`, { method: 'POST' }).catch(() => {}),
  submitTest: (testId: string, data: { user_answers: Record<string, string>; time_spent_seconds?: number; mode?: string; target_part?: number; question_ids?: string[]; client_attempt_id?: string }) =>
    request<any>(`/tests/${encodeURIComponent(publicStudyId(testId))}/submit`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  checkMockTestPractice: (testId: string, answers: Record<string, string>) =>
    request<any>(`/tests/${encodeURIComponent(publicStudyId(testId))}/practice-check`, {
      method: 'POST',
      body: JSON.stringify({ answers }),
    }),
  getMockTests: (params = {}) => api.getTests(params),
  getMockTestDetail: (testId: string) => api.getTestDetail(testId),

  // Practice by Part (Parts 1 to 7)
  getPracticeByPart: (part: number, params: { level?: string; category?: string; special_type?: string; section?: string; page?: number; limit?: number; metadataOnly?: boolean } = {}) => {
    const query = new URLSearchParams();
    if (params.level) query.set('level', params.level);
    if (params.category) query.set('category', params.category);
    if (params.special_type) query.set('special_type', params.special_type);
    if (params.section) query.set('section', params.section);
    if (params.page) query.set('page', String(params.page));
    if (params.limit) query.set('limit', String(params.limit));
    if (params.metadataOnly) query.set('metadata_only', 'true');
    else query.set('compact', 'true');
    return request<any>(`/practice/part/${part}?${query.toString()}`).then(expandPracticePayload);
  },
  getListeningPractice: (part = 1, difficulty = 'all') =>
    api.getPracticeByPart(part, { level: difficulty !== 'all' ? difficulty : undefined }),
  getReadingPractice: (part = 5, difficulty = 'all') =>
    api.getPracticeByPart(part, { level: difficulty !== 'all' ? difficulty : undefined }),
  checkPracticeAnswers: async (part: number, answers: Record<string, string>) => {
    const result = await request<{ results: Record<string, any> }>('/practice/check-answers', {
      method: 'POST', body: JSON.stringify({ part, answers }),
    });
    return result.results;
  },
  submitPracticeAnswer: (data: { question_id: string; selected_option: string; time_spent_sec?: number; client_attempt_id?: string }) =>
    request<any>('/practice/submit-answer', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  // Dictation
  getDictationSets: (params: { part?: string; collection?: string; limit?: number; page?: number } = {}) => {
    const query = new URLSearchParams();
    if (params.part) query.set('part', params.part);
    if (params.collection) query.set('collection', params.collection);
    if (params.limit) query.set('limit', String(params.limit));
    if (params.page) query.set('page', String(params.page));
    return request<any>(`/dictation/sets?${query.toString()}`);
  },
  getDictationSetItems: (setId: string) => request<any>(`/dictation/sets/${encodeURIComponent(publicStudyId(setId))}`),
  getDictationChallenges: (params: { part?: number; difficulty?: string; challenge_id?: string; limit?: number; page?: number } = {}) => {
    const query = new URLSearchParams();
    if (params.part !== undefined) query.set('part', String(params.part));
    if (params.difficulty) query.set('difficulty', params.difficulty);
    if (params.challenge_id) query.set('challenge_id', params.challenge_id);
    if (params.limit) query.set('limit', String(params.limit));
    if (params.page) query.set('page', String(params.page));
    return request<any>(`/dictation/challenges?${query.toString()}`);
  },
  getDictationChallengeDetail: (challengeId: string) => request<any>(`/dictation/challenges/${challengeId}`),
  checkDictation: (data: { challenge_id?: string; question_id?: string; user_text: string; target_text?: string; mode?: string }) =>
    request<any>('/dictation/check', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getDictationHistory: () =>
    request<{ status: string; history: Record<string, any> }>('/dictation/history'),
  submitDictationAttempt: (data: { challenge_id: string; set_id?: string; part?: number; accuracy_pct: number; is_correct: boolean; time_spent_sec?: number; client_attempt_id?: string }) =>
    request<any>('/dictation/submit-attempt', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  // Flashcards
    getFlashcards: (filterType = 'all', topic = 'all', part = 'all') => {
      const params = new URLSearchParams();
      if (filterType) params.set('filter_type', filterType);
      if (topic && topic !== 'all') params.set('topic', topic);
      if (part && part !== 'all') params.set('part', part);
      return request<any>(`/practice/flashcards?${params.toString()}`);
    },
    syncFlashcards: (items: any[]) =>
      request<any>('/practice/flashcards/sync', {
        method: 'POST',
        body: JSON.stringify({ items }),
      }),
  reviewFlashcard: (data: { word_id?: string; word?: string; rating: string; [key: string]: any }) =>
    request<any>('/practice/flashcards/review', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  addToFlashcards: (data: { word: string; meaning?: string; ipa?: string; part_of_speech?: string; example?: string; audio_url?: string; source_context?: string }) =>
    request<any>('/practice/flashcards/add', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  removeFromFlashcards: (data: { word?: string; card_id?: number }) =>
    request<any>('/practice/flashcards/remove', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  // Vocabulary (5,165 words bank)
  getVocabularyTopicStats: () => request<Record<string, number>>('/vocabulary/topic-stats'),
  getVocabulary: (params: { search?: string; part?: string; category?: string; level?: string; limit?: number; page?: number; offset?: number } = {}) => {
    const query = new URLSearchParams();
    if (params.search) query.set('search', params.search);
    if (params.part) query.set('part', params.part);
    if (params.category && params.category !== 'all') query.set('category', params.category);
    if (params.level && params.level !== 'all') query.set('level', params.level);
    if (params.limit) query.set('limit', String(params.limit));
    if (params.page !== undefined) query.set('page', String(params.page));
    else if (params.offset !== undefined && params.limit) query.set('page', String(Math.floor(params.offset / params.limit) + 1));
    return request<any>(`/vocabulary?${query.toString()}`);
  },

  // Grammar (38 topics, 174 subtopics)
  getGrammarTopics: () => request<any>('/grammar'),
  getGrammarTopicDetail: (topicId: string) => request<any>(`/grammar/${topicId}`),
  explainGrammarWithAI: (payload: { question: string; options: string[]; correct_answer: string; user_choice?: string; topic_title?: string; force_refresh?: boolean }) =>
    request<{ success: boolean; ai_used?: boolean; provider?: string; model?: string; error?: string; explanation: string; tip?: string; trap?: string; source?: string }>('/grammar/ai-explain', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  getRandomGrammarPractice: (params: { topic_id?: string; limit?: number } = {}) => {
    const q = new URLSearchParams();
    if (params.topic_id && params.topic_id !== 'all') q.set('topic_id', params.topic_id);
    if (params.limit) q.set('limit', String(params.limit));
    return request<any>(`/grammar/random-practice?${q.toString()}`);
  },

  // Speaking & Writing Tests
  getSWTests: (params: { test_type?: string; collection?: 'ets' | 'all' } = {}) => {
    const query = new URLSearchParams();
    if (params.test_type) query.set('test_type', params.test_type);
    if (params.collection) query.set('collection', params.collection);
    return request<any>(`/sw/tests?${query.toString()}`);
  },
  getSWTestDetail: (testId: string) => request<any>(`/sw/tests/${encodeURIComponent(publicStudyId(testId))}`),

  // Video Lessons
  getVideoLessons: (params?: { category?: string; part?: string; search?: string }) => {
    const query = new URLSearchParams();
    if (params?.category) query.append('category', params.category);
    if (params?.part) query.append('part', params.part);
    if (params?.search) query.append('search', params.search);
    const qs = query.toString();
    return request<any>(`/videos${qs ? `?${qs}` : ''}`);
  },

  // Shadowing Speaking Video Lessons
  getShadowingLessons: (params: {
    category?: string;
    accent?: string;
    level?: string;
    search?: string;
    page?: number;
    limit?: number;
  } = {}) => {
    const query = new URLSearchParams();
    if (params.category) query.set('category', params.category);
    if (params.accent) query.set('accent', params.accent);
    if (params.level) query.set('level', params.level);
    if (params.search) query.set('search', params.search);
    if (params.page) query.set('page', String(params.page));
    if (params.limit) query.set('limit', String(params.limit));
    return request<any>(`/sw/shadowing-lessons?${query.toString()}`);
  },
  getShadowingLessonDetail: (lessonId: string) =>
    request<any>(`/sw/shadowing-lessons/${encodeURIComponent(publicStudyId(lessonId))}`),
  assessPronunciation: async (audioBlob: Blob, text: string, targetIpa?: string): Promise<any> => {
    const formData = new FormData();
    formData.append("audio", audioBlob, "recording.webm");
    formData.append("text", text);
    if (targetIpa) {
      formData.append("target_ipa", targetIpa);
    }
    return request('/assess', { method: 'POST', body: formData });
  },
  evaluateShadowing: (data: {
    target_text: string;
    user_speech: string;
    lesson_id?: string;
    sentence_index?: number;
  }) =>
    request<any>('/sw/shadowing-evaluate', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  gradeSWQuestion: (data: {
    test_type: 'speaking' | 'writing';
    question_number: number;
    question_type?: string;
    prompt?: string;
    context?: string;
    user_answer: string;
    audio_url?: string;
    sample_sentences?: string[];
  }) =>
    request<any>('/sw/grade-question', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  gradeSWTest: (data: {
    test_type: 'speaking' | 'writing';
    test_name: string;
    test_id?: string;
    client_attempt_id?: string;
    time_spent_seconds?: number;
    answers: Array<{
      question_number: number;
      question_type?: string;
      prompt?: string;
      context?: string;
      user_answer: string;
    }>;
  }) =>
    request<any>('/sw/grade-test', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  // AI Tutor
  chatWithTutor: (data: { message: string; action?: string; conversation_id?: number }) =>
    request<any>('/ai-tutor/chat', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getTutorConversations: () => request<any>('/ai-tutor/conversations'),
  getTutorMessages: (convId: number) => request<any>(`/ai-tutor/conversations/${convId}/messages`),
  createTutorConversation: (title?: string) =>
    request<any>('/ai-tutor/conversations', {
      method: 'POST',
      body: JSON.stringify({ title }),
    }),
  deleteTutorConversation: (convId: number) =>
    request<any>(`/ai-tutor/conversations/${convId}`, {
      method: 'DELETE',
    }),
  getTutorMemory: () => request<any>('/ai-tutor/memory'),
  updateTutorMemory: (data: { target_score?: number; weak_areas?: string[] | string; ai_memory_notes?: string }) =>
    request<any>('/ai-tutor/memory', {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  resetTutorMemory: () => request<any>('/ai-tutor/memory/reset', { method: 'DELETE' }),

  // Study Groups (Group A)
  getStudyGroups: () => request<{ total: number; groups: any[] }>('/community/groups'),
  joinStudyGroup: (groupId: number) => request<any>(`/community/groups/${groupId}/join`, { method: 'POST' }),
  leaveStudyGroup: (groupId: number) => request<any>(`/community/groups/${groupId}/leave`, { method: 'POST' }),
  getAdminStudyGroups: (page = 1, limit = 12) => request<{ total: number; groups: any[] }>(`/admin/groups?page=${page}&limit=${limit}`),
  createAdminStudyGroup: (data: any) =>
    request<any>('/admin/groups', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateAdminStudyGroup: (groupId: number, data: any) =>
    request<any>(`/admin/groups/${groupId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  deleteAdminStudyGroup: (groupId: number) =>
    request<any>(`/admin/groups/${groupId}`, {
      method: 'DELETE',
    }),

  // Admin Mock Tests & Questions Management (Thêm / Xóa / Sửa / Tìm kiếm Đề thi & Câu hỏi)
  adminGetTests: (params: { search?: string; test_type?: string; collection_id?: string; status?: string; page?: number; limit?: number } = {}) => {
    const query = new URLSearchParams();
    if (params.search && params.search.trim()) query.set('search', params.search.trim());
    if (params.test_type && params.test_type !== 'all') query.set('test_type', params.test_type);
    if (params.collection_id && params.collection_id !== 'all') query.set('collection_id', params.collection_id);
    if (params.status && params.status !== 'all') query.set('status', params.status);
    if (params.page) query.set('page', params.page.toString());
    if (params.limit) query.set('limit', params.limit.toString());
    return request<{ total: number; page: number; limit: number; stats?: { total: number; active_mock: number; practice_only: number; audio_pending: number; missing_file: number }; tests: any[] }>(`/admin/tests?${query.toString()}`);
  },
  adminCreateTest: (data: any) =>
    request<any>('/admin/tests', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  adminUpdateTest: (testId: string, data: any) =>
    request<any>(`/admin/tests/${testId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  adminDeleteTest: (testId: string) =>
    request<any>(`/admin/tests/${testId}`, {
      method: 'DELETE',
    }),
  adminGetTestQuestions: (testId: string, params: { part?: number; search?: string; page?: number; limit?: number } = {}) => {
    const query = new URLSearchParams();
    if (params.part !== undefined && params.part !== null) query.set('part', params.part.toString());
    if (params.search && params.search.trim()) query.set('search', params.search.trim());
    if (params.page) query.set('page', params.page.toString());
    if (params.limit) query.set('limit', params.limit.toString());
    return request<{ test_meta: any; total_questions: number; filtered_total: number; page: number; limit: number; questions: any[] }>(`/admin/tests/${testId}/questions?${query.toString()}`);
  },
  adminAddTestQuestion: (testId: string, data: any) =>
    request<any>(`/admin/tests/${testId}/questions`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  adminUpdateTestQuestion: (testId: string, qIdx: string, data: any) =>
    request<any>(`/admin/tests/${testId}/questions/${qIdx}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  adminDeleteTestQuestion: (testId: string, qIdx: string) =>
    request<any>(`/admin/tests/${testId}/questions/${qIdx}`, {
      method: 'DELETE',
    }),

  // Study Time Breakdown (Group A)
  getStudyTimeBreakdown: (period: 'all' | 'day' | 'week' | 'month' = 'all', signal?: AbortSignal) =>
    request<any>(`/statistics/study-time?period=${period}`, { signal }),

  // Public User Profile (Group C)
  getPublicProfile: (userId: number, isUserId: boolean = true) => request<any>(`/leaderboard/user/${userId}/profile?is_user_id=${isUserId}`),

  // Google OAuth (Group E)
  googleAuth: (payloadOrCredential: string | { credential?: string; email?: string; full_name?: string; avatar_url?: string; referral_code?: string }, referralCode?: string) => {
    const base = typeof payloadOrCredential === 'string'
      ? { credential: payloadOrCredential }
      : payloadOrCredential;
    const finalRef = referralCode || (typeof payloadOrCredential === 'object' ? payloadOrCredential.referral_code : undefined);
    const payload = finalRef ? { ...base, referral_code: finalRef } : base;
    return request<AuthSessionResponse>('/auth/google', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // Vocabulary Spaced Repetition (Group D)
  getVocabularyReviewDue: () => request<any>('/vocabulary/review-due'),
  submitVocabularyReview: (data: { word_id: string; grade: number }) =>
    request<any>('/vocabulary/review', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getLearnedVocabulary: () => request<any>('/vocabulary/learned'),

  // Statistics
  getStatisticsSummary: (signal?: AbortSignal) => request<any>('/statistics/summary', { signal }),
  getLearningInsights: (days: 7 | 30 | 90) => request<any>(`/statistics/insights?days=${days}`),
  getWeeklyReport: (signal?: AbortSignal) => request<any>('/statistics/weekly-report', { signal }),

  // Community
  getCommunityPosts: () => request<any>('/community/posts'),
  createCommunityPost: (data: { title: string; content: string; category?: string; question?: CommunityQuestionAttachment }) =>
    request<any>('/community/posts', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  addPostComment: (postId: number, data: { content: string }) =>
    request<any>(`/community/posts/${postId}/comments`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  likePost: (postId: number) =>
    request<any>(`/community/posts/${postId}/like`, {
      method: 'POST',
    }),

  // Achievements & Notifications
  getAchievements: () => request<any>('/achievements'),
  getNotifications: () => request<any>('/notifications'),
  markAllNotificationsRead: () =>
    request<any>('/notifications/mark-all-read', {
      method: 'POST',
    }),

  // Admin
  getAdminMetrics: () => request<any>('/admin/metrics'),
  getAdminControl: (module: string, params: { page: number; limit: number; search: string; sort: string }) =>
    request<any>(`/admin/control/${encodeURIComponent(module)}?${new URLSearchParams({ page: String(params.page), limit: String(params.limit), search: params.search, sort: params.sort })}`),
  getSiteAnnouncement: () => request<any>('/site/announcement'),
  deleteAdminPost: (id: number) => request<any>(`/admin/control/community/posts/${id}`, { method: 'DELETE' }),
  getAdminMediaFiles: (page: number, limit: number, search: string, kind: string, sort: string) => request<any>(`/admin/control/media/files?${new URLSearchParams({ page: String(page), limit: String(limit), search, kind, sort })}`),
  getAdminRankings: (page: number, limit: number, search: string, category: string, excludeAdmins: boolean = true) => request<any>(`/admin/control/leaderboard/rankings?${new URLSearchParams({ page: String(page), limit: String(limit), search, category, exclude_admins: String(excludeAdmins) })}`),
  getAnnouncementConfig: () => request<any>('/admin/control/announcement/config'),
  saveAnnouncement: (data: { id?: string | number; title: string; message: string; image_url?: string | null; enabled: boolean; start_time?: string | null; end_time?: string | null }) => request<any>('/admin/control/announcement/config', { method: 'PUT', body: JSON.stringify(data) }),
  getAnnouncementsList: () => request<any>('/admin/control/announcements'),
  createAnnouncement: (data: { title: string; message: string; image_url?: string | null; enabled: boolean; start_time?: string | null; end_time?: string | null }) => request<any>('/admin/control/announcements', { method: 'POST', body: JSON.stringify(data) }),
  updateAnnouncement: (id: string | number, data: { title: string; message: string; image_url?: string | null; enabled: boolean; start_time?: string | null; end_time?: string | null }) => request<any>(`/admin/control/announcements/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteAnnouncement: (id: string | number) => request<any>(`/admin/control/announcements/${id}`, { method: 'DELETE' }),
  uploadAnnouncementImage: (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return request<{ image_url: string }>('/admin/control/announcement/upload-image', {
      method: 'POST',
      body: formData,
    });
  },
  getPublicAdBanners: (position?: string) => {
    const q = position ? `?position=${encodeURIComponent(position)}` : '';
    return request<{ banners: any[]; is_vip: boolean }>(`/site/ad-banners${q}`);
  },
  getAdminAdBanners: () => request<{ items: any[]; total: number }>('/admin/control/ad-banners'),
  createAdminAdBanner: (data: {
    title: string;
    description?: string;
    image_url: string;
    target_url: string;
    position?: string;
    badge_text?: string;
    cta_text?: string;
    enabled: boolean;
    start_time?: string | null;
    end_time?: string | null;
  }) => request<any>('/admin/control/ad-banners', { method: 'POST', body: JSON.stringify(data) }),
  updateAdminAdBanner: (id: string | number, data: {
    title: string;
    description?: string;
    image_url: string;
    target_url: string;
    position?: string;
    badge_text?: string;
    cta_text?: string;
    enabled: boolean;
    start_time?: string | null;
    end_time?: string | null;
  }) => request<any>(`/admin/control/ad-banners/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteAdminAdBanner: (id: string | number) => request<any>(`/admin/control/ad-banners/${id}`, { method: 'DELETE' }),
  uploadAdBannerImage: (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return request<{ image_url: string }>('/admin/control/ad-banner/upload-image', {
      method: 'POST',
      body: formData,
    });
  },
  getAdminMessages: (page: number, limit: number, search: string) => request<any>(`/admin/control/messages/inbox?${new URLSearchParams({ page: String(page), limit: String(limit), search })}`),
  getAdminConversations: (page: number, search: string) => request<any>(`/admin/control/messages/conversations?${new URLSearchParams({ page: String(page), limit: '12', search })}`),
  getAdminCommunityChat: (page: number) => request<any>(`/admin/control/messages/community?page=${page}&limit=30`),
  sendAdminCommunityChat: (content: string, replyToId?: number) => request<any>('/admin/control/messages/community', { method: 'POST', body: JSON.stringify({ content, reply_to_id: replyToId }) }),
  reactCommunityMessage: (id: number, emoji: string | null) => request<any>(`/chat/community/messages/${id}/reaction`, { method: 'PUT', body: JSON.stringify({ emoji }) }),
  deleteAdminCommunityChat: (id: number) => request<any>(`/admin/control/messages/community/${id}`, { method: 'DELETE' }),
  getAdminThread: (first: number, second: number, page: number) => request<any>(`/admin/control/messages/thread?first_id=${first}&second_id=${second}&page=${page}&limit=30`),
  replyAdminMessage: (recipient_id: number, content: string) => request<any>('/admin/control/messages/reply', { method: 'POST', body: JSON.stringify({ recipient_id, content }) }),
  deleteAdminMessage: (id: number) => request<any>(`/admin/control/messages/${id}`, { method: 'DELETE' }),
  getAdminEvents: (page: number, limit: number, search: string) => request<any>(`/admin/control/audit/events?${new URLSearchParams({ page: String(page), limit: String(limit), search })}`),
  getAdminRevenue: (page = 1, limit = 12, orderStatus = 'all') => {
    const query = new URLSearchParams({ page: String(page), limit: String(limit), order_status: orderStatus });
    return request<any>(`/admin/revenue?${query.toString()}`);
  },
  getAdminUsers: (params?: { page?: number; limit?: number; search?: string; role?: 'student' | 'vip' | 'admin'; active?: boolean; sort?: 'newest' | 'oldest' | 'name' | 'email' }) => {
    const query = new URLSearchParams();
    if (params?.page) query.set('page', String(params.page));
    if (params?.limit) query.set('limit', String(params.limit));
    if (params?.search && params.search.trim()) query.set('search', params.search.trim());
    if (params?.role) query.set('role', params.role);
    if (params?.active !== undefined) query.set('active', String(params.active));
    if (params?.sort) query.set('sort', params.sort);
    const qs = query.toString();
    return request<any>(`/admin/users${qs ? `?${qs}` : ''}`);
  },
  updateUserRole: (userId: number, role: string) =>
    request<any>(`/admin/users/${userId}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    }),
  loginDemo: (role: 'student' | 'vip' | 'admin' = 'student') =>
    request<AuthSessionResponse>('/auth/demo', {
      method: 'POST',
      body: JSON.stringify({ role }),
    }),
  toggleUserVip: (userId: number) =>
    request<any>(`/admin/users/${userId}/toggle-vip`, {
      method: 'POST',
    }),
  updateAdminUser: (userId: number, data: any) =>
    request<any>(`/admin/users/${userId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  createAdminUser: (data: any) =>
    request<any>('/admin/users', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  toggleUserStatus: (userId: number, is_active: boolean) =>
    request<any>(`/admin/users/${userId}/status`, {
      method: 'POST',
      body: JSON.stringify({ is_active }),
    }),
  getAIReviewQueue: (status = 'all', page = 1, limit = 6) => request<any>(`/admin/ai-review-queue?status=${encodeURIComponent(status)}&page=${page}&limit=${limit}`),
  updateAIQuestionStatus: (itemId: number, action: 'approve' | 'reject') =>
    request<any>(`/admin/ai-review-queue/${itemId}/action`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    }),
  generateAIQuestion: (data: { skill?: string; topic?: string; difficulty?: string; count?: number }) =>
    request<any>('/admin/generate-ai-question', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  addAIQuestionToPractice: (questionId: number) =>
    request<any>(`/admin/ai-review-queue/${questionId}/add-to-practice`, { method: 'POST' }),
  batchAddAIQuestionsToPractice: (questionIds: number[]) =>
    request<any>('/admin/ai-review-queue/batch-add-to-practice', {
      method: 'POST',
      body: JSON.stringify({ question_ids: questionIds }),
    }),

  // Leaderboard (Bảng Xếp Hạng)
  getLeaderboard: (params: { category?: string; period?: string; league?: string; search?: string; excludeAdmins?: boolean } = {}) => {
    const query = new URLSearchParams();
    if (params.category) query.set('category', params.category);
    if (params.period) query.set('period', params.period);
    if (params.league && params.league !== 'all') query.set('league', params.league);
    if (params.search && params.search.trim()) query.set('search', params.search.trim());
    if (params.excludeAdmins !== false) query.set('exclude_admins', 'true');
    return request<any>(`/leaderboard?${query.toString()}`);
  },
  cheerLeaderboardUser: (profileId: number) =>
    request<any>(`/leaderboard/cheer/${profileId}`, {
      method: 'POST',
    }),
  updateLeaderboardPrivacy: (is_anonymous: boolean) =>
    request<any>('/leaderboard/privacy', {
      method: 'POST',
      body: JSON.stringify({ is_anonymous }),
    }),
  syncLeaderboardExp: (data: { vocab_exp?: number; grammar_exp?: number }) =>
    request<any>('/leaderboard/sync-exp', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  getLeaderboardRules: () => request<any>('/leaderboard/rules'),

  // Translate & Dictionary Lookup (Phase 6)
  translateLookup: (data: { text: string; sentence?: string; source_lang?: string; target_lang?: string }) =>
    request<any>('/translate/lookup', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  // Learning & Practice History (Lịch sử làm đề, làm câu hỏi & đánh dấu câu đã làm đúng)
  getTestHistory: (params: { limit?: number; offset?: number } = {}) => {
    const query = new URLSearchParams();
    if (params.limit) query.set('limit', String(params.limit));
    if (params.offset) query.set('offset', String(params.offset));
    return request<any>(`/history/tests?${query.toString()}`);
  },
  getTestAttemptDetail: (attemptId: number | string) => request<any>(`/history/tests/${attemptId}`),
  deleteTestAttempt: (attemptId: number | string) =>
    request<any>(`/history/tests/${attemptId}`, {
      method: 'DELETE',
    }),
  getQuestionHistory: (params: { part?: number; is_correct?: boolean; limit?: number; offset?: number } = {}) => {
    const query = new URLSearchParams();
    if (params.part !== undefined) query.set('part', String(params.part));
    if (params.is_correct !== undefined) query.set('is_correct', String(params.is_correct));
    if (params.limit) query.set('limit', String(params.limit));
    if (params.offset) query.set('offset', String(params.offset));
    return request<any>(`/history/questions?${query.toString()}`);
  },
  recordQuestionAttempt: (data: PracticeAttemptInput) =>
    request<any>('/history/record-question', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  recordQuestionAttempts: (attempts: PracticeAttemptInput[]) =>
    request<{ attempts: { id?: number; is_correct: boolean }[] }>('/history/record-questions', {
      method: 'POST',
      body: JSON.stringify(attempts),
    }),
  // Gemini AI Admin Management & Key Pool
  getAdminGeminiKeys: () => request<any>('/admin/gemini-keys'),
  updateAdminGeminiKeys: (keys: string) =>
    request<any>('/admin/gemini-keys', {
      method: 'POST',
      body: JSON.stringify({ keys }),
    }),
  addAdminGeminiKey: (key: string) =>
    request<any>('/admin/gemini-keys/add', { method: 'POST', body: JSON.stringify({ key }) }),
  replaceAdminGeminiKey: (keyId: number, key: string) =>
    request<any>(`/admin/gemini-keys/${keyId}`, { method: 'PUT', body: JSON.stringify({ key }) }),
  testAdminGeminiKeys: (key?: string, keyId?: number) =>
    request<any>('/admin/gemini-keys/test', {
      method: 'POST',
      body: JSON.stringify({ key, key_id: keyId }),
    }),
  deleteAdminGeminiKey: (key: string | number) =>
    request<any>('/admin/gemini-keys', {
      method: 'DELETE',
      body: JSON.stringify(typeof key === 'number' ? { key_id: key } : { key }),
    }),
  updateAdminGeminiModels: (models: string[]) =>
    request<any>('/admin/gemini-models', {
      method: 'POST',
      body: JSON.stringify({ models }),
    }),

  // Multi-Provider AI (Gemini, Groq, OpenRouter, Cerebras)
  getAdminAIProviders: () => request<any>('/admin/ai-providers'),
  updateAdminAISettings: (payload: {
    primary_provider?: string;
    failover_order?: string[];
    active_models?: Record<string, string>;
  }) =>
    request<any>('/admin/ai-providers/settings', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  addAdminAIProviderKey: (provider: string, key: string) =>
    request<any>(`/admin/ai-providers/${provider}/keys`, {
      method: 'POST',
      body: JSON.stringify({ key }),
    }),
  deleteAdminAIProviderKey: (provider: string, keyOrId: string | number) =>
    request<any>(`/admin/ai-providers/${provider}/keys`, {
      method: 'DELETE',
      body: JSON.stringify(typeof keyOrId === 'number' ? { key_id: keyOrId } : { key: keyOrId }),
    }),
  testAdminAIProvider: (provider: string, key?: string, keyId?: number) =>
    request<any>(`/admin/ai-providers/${provider}/test`, {
      method: 'POST',
      body: JSON.stringify({ key, key_id: keyId }),
    }),

  // AI Practice Grading & Diagnostic (Gemini DeepTutor)
    explainQuestionWithAI: (data: {
    part: number;
    question_number: number;
    question_id?: string;
    question_text: string;
    options: Record<string, string>;
    correct_answer: string;
    selected_option?: string;
    passage_text?: string;
    transcript?: string;
    explanation?: any;
    user_question?: string;
    force_refresh?: boolean;
  }) => request<{
    success: boolean;
    ai_used?: boolean;
    fallback?: boolean;
    cached?: boolean;
    provider?: string;
    model?: string;
    error?: string;
    explanation: string;
  }>('/practice/explain-question', { method: 'POST', body: JSON.stringify(data) }),
  aiGradePractice: (data: {
    skill: string;
    part: number;
    title: string;
    answers: Array<{
      question_number: number;
      question_text?: string;
      selected_option?: string;
      correct_option?: string;
      is_correct: boolean;
      explanation?: string;
    }>;
  }) =>
    request<any>('/practice/ai-grade', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getCorrectQuestions: () => request<any>('/history/correct-questions'),
  getHistorySummary: () => request<any>('/history/summary'),

  // Payments & VIP Subscription
  getVipPlans: () => request<{ status: string; plans: any[] }>('/payments/plans'),
  getPublicBankInfo: () => request<any>('/payments/bank-info'),
  validateCoupon: (couponCode: string, planId?: string) =>
    request<any>('/payments/validate-coupon', {
      method: 'POST',
      body: JSON.stringify({ coupon_code: couponCode, plan_id: planId }),
    }),
  createVipOrder: (planId: string, couponCode?: string) =>
    request<any>('/payments/create-order', {
      method: 'POST',
      body: JSON.stringify({ plan_id: planId, coupon_code: couponCode }),
    }),
  getOrderDetails: (orderId: number) => request<any>(`/payments/order/${orderId}`),
  checkTransactionStatus: (transactionCode: string, signal?: AbortSignal) =>
    request<{ is_completed: boolean; payment_status: string }>(
      `/payments/status/${encodeURIComponent(transactionCode)}`, { signal, suppressFailureNotice: true },
    ),
  checkOrderNow: (orderId: number, signal?: AbortSignal) =>
    request<any>(`/payments/check-now/${orderId}`, {
      method: 'POST',
      signal,
      suppressFailureNotice: true,
    }),
  getUserPaymentHistory: () => request<{ status: string; payments: any[] }>('/payments/history'),

  // Schools & Education
  searchSchools: (query?: string, city?: string, limit: number = 50) => {
    const params = new URLSearchParams();
    if (query && query.trim()) params.set('query', query.trim());
    if (city && city.trim()) params.set('city', city.trim());
    params.set('limit', limit.toString());
    return request<{ status: string; total: number; count: number; items: any[] }>(`/schools?${params.toString()}`);
  },

  // Onboarding Survey & Placement Quick
  getOnboardingStatus: () => request<any>('/onboarding/status'),
  getSurvey: () => request<any>('/onboarding/survey'),
  submitSurvey: (payload: any) =>
    request<any>('/onboarding/survey', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  skipOnboarding: () =>
    request<any>('/onboarding/skip', {
      method: 'POST',
    }),
  getQuickPlacementQuestions: () => request<any>('/placement-test/questions?quick=true'),

  // Referral & Affiliate
  getReferralInfo: () => request<any>('/referrals/my-info'),
  validateReferralCode: (code: string) =>
    request<{ valid: boolean; referral_code?: string; referrer_name?: string; message: string }>(
      `/referrals/validate-code?code=${encodeURIComponent(code)}`
    ),
  trackReferralVisit: (code: string) =>
    request<any>(`/referrals/track-visit?code=${encodeURIComponent(code)}`, {
      method: 'POST',
    }),
  requestPayout: (payload: { amount: number; bank_name: string; account_number: string; account_name: string; note?: string }) =>
    request<any>('/referrals/payout-request', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Rewards & VIP Coin Exchange
  getMyRewards: () => request<any>('/rewards/my-rewards'),
  claimDailyCoins: () =>
    request<any>('/rewards/claim-daily', {
      method: 'POST',
    }),
  redeemVipWithCoins: (packageId: string) =>
    request<any>('/rewards/redeem-vip', {
      method: 'POST',
      body: JSON.stringify({ package_id: packageId }),
    }),
  earnStudyReward: (action: string) =>
    request<any>('/rewards/earn-reward', {
      method: 'POST',
      body: JSON.stringify({ action }),
    }),

  // Admin Coupons Management
  getAdminCoupons: (search?: string, status?: string) => {
    const params = new URLSearchParams();
    if (search && search.trim()) params.set('search', search.trim());
    if (status && status !== 'all') params.set('status', status);
    return request<any>(`/admin/coupons?${params.toString()}`);
  },
  createAdminCoupon: (payload: any) =>
    request<any>('/admin/coupons', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateAdminCoupon: (couponId: number, payload: any) =>
    request<any>(`/admin/coupons/${couponId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteAdminCoupon: (couponId: number) =>
    request<any>(`/admin/coupons/${couponId}`, {
      method: 'DELETE',
    }),

  // Admin Affiliate & Commissions Management
  getAdminAffiliateOverview: () => request<any>('/admin/affiliates/overview'),
  getAdminPayouts: (status?: string) => {
    const params = new URLSearchParams();
    if (status && status !== 'all') params.set('status', status);
    return request<any>(`/admin/affiliates/payouts?${params.toString()}`);
  },
  processAdminPayout: (payoutId: number, status: string, adminNote?: string) =>
    request<any>(`/admin/affiliates/payouts/${payoutId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, admin_note: adminNote }),
    }),
  updateAdminPayoutStatus: (payoutId: number, status: string, adminNote?: string) =>
    request<any>(`/admin/affiliates/payouts/${payoutId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, admin_note: adminNote }),
    }),
  submitPlacementAnswers: (data: { test_type?: string; answers: Record<string, string>; time_spent_seconds?: number }) =>
    request<any>('/placement-test/submit', {
      method: 'POST',
      body: JSON.stringify({ test_type: data.test_type || 'quick', ...data }),
    }),
  getAdminFraudAlerts: () => request<any>('/admin/affiliates/fraud-alerts'),
  getAdminAffiliateTiers: () => request<any>('/admin/affiliates/tiers'),

  // Admin Banking & Payments
  getAdminBankingConfig: () => request<any>('/admin/banking/config'),
  updateAdminBankingConfig: (data: any) =>
    request<any>('/admin/banking/config', {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  testAdminBankingFetch: (payload?: any) =>
    request<any>('/admin/banking/test-fetch', {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    }),
  syncAdminBanking: () =>
    request<any>('/admin/banking/sync', {
      method: 'POST',
    }),
  getAdminBankingTransactions: (limit: number = 12, page: number = 1, status: string = 'all') => {
    const query = new URLSearchParams({ limit: String(limit), page: String(page) });
    if (status !== 'all') query.set('status', status);
    return request<{ status: string; total: number; transactions: any[] }>(`/admin/banking/transactions?${query.toString()}`);
  },
  getAdminBankingStats: () => request<any>('/admin/banking/stats'),
  adminApprovePayment: (paymentId: number, bankTransactionId?: number) =>
    request<any>(`/admin/payments/${paymentId}/approve${bankTransactionId === undefined ? '' : `?bank_transaction_id=${bankTransactionId}`}`, {
      method: 'POST',
    }),
  // Admin Question Pool CRUD (Kho câu hỏi tổng)
  getAdminQuestionStats: () => request<any>('/admin/questions/stats'),
  getAdminPoolQuestions: (params: { part?: number; search?: string; topic?: string; difficulty?: number; page?: number; limit?: number } = {}) => {
    const query = new URLSearchParams();
    if (params.part !== undefined && params.part !== null) query.set('part', params.part.toString());
    if (params.search && params.search.trim()) query.set('search', params.search.trim());
    if (params.topic && params.topic.trim()) query.set('topic', params.topic.trim());
    if (params.difficulty !== undefined) query.set('difficulty', params.difficulty.toString());
    if (params.page) query.set('page', params.page.toString());
    if (params.limit) query.set('limit', params.limit.toString());
    return request<{ total: number; page: number; limit: number; questions: any[] }>(`/admin/questions/pool?${query.toString()}`);
  },
  createAdminPoolQuestion: (data: any) =>
    request<any>('/admin/questions/pool', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  createAdminPoolQuestionsBatch: (data: { questions: any[] }) =>
    request<any>('/admin/questions/pool/batch', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateAdminPoolQuestion: (questionId: string, data: any) =>
    request<any>(`/admin/questions/pool/${questionId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  deleteAdminPoolQuestion: (questionId: string) =>
    request<any>(`/admin/questions/pool/${questionId}`, {
      method: 'DELETE',
    }),

  // AI Assessment Endpoints
  analyzeAIAssessment: (data: { scope: string; time_range: string; force_refresh?: boolean; local_attempts?: any[] }) =>
    request<any>('/assessment/analyze', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getAIAssessmentHistory: (params: { scope?: string; limit?: number } = {}) => {
    const query = new URLSearchParams();
    if (params.scope) query.set('scope', params.scope);
    if (params.limit) query.set('limit', params.limit.toString());
    return request<any>(`/assessment/history?${query.toString()}`);
  },
  deleteAIAssessmentHistoryItem: (id: number) =>
    request<any>(`/assessment/history/${id}`, {
      method: 'DELETE',
    }),
  clearAllAIAssessmentHistory: () =>
    request<any>('/assessment/history', {
      method: 'DELETE',
    }),

  // Feedback
  submitFeedback: (data: {
    category: 'suggestion' | 'bug' | 'content' | 'ui' | 'other';
    rating?: number;
    title?: string;
    content: string;
    user_name?: string;
    user_email?: string;
  }) =>
    request<{ status: string; message: string; feedback_id: number }>('/feedbacks', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getMyFeedbacks: () => request<any[]>('/feedbacks/my'),
  getAdminFeedbacks: (params: {
    page?: number;
    size?: number;
    status?: string;
    category?: string;
    rating?: number;
    search?: string;
  } = {}) => {
    const query = new URLSearchParams();
    if (params.page) query.set('page', params.page.toString());
    if (params.size) query.set('size', params.size.toString());
    if (params.status && params.status !== 'all') query.set('status', params.status);
    if (params.category && params.category !== 'all') query.set('category', params.category);
    if (params.rating) query.set('rating', params.rating.toString());
    if (params.search) query.set('search', params.search);
    return request<{
      items: any[];
      total: number;
      page: number;
      size: number;
      stats: {
        total: number;
        pending: number;
        processing: number;
        resolved: number;
        average_rating: number;
      };
    }>(`/admin/feedbacks?${query.toString()}`);
  },
  updateAdminFeedback: (id: number, data: { status?: string; admin_note?: string }) =>
    request<{ status: string; message: string; feedback: any }>(`/admin/feedbacks/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  deleteAdminFeedback: (id: number) =>
    request<{ status: string; message: string }>(`/admin/feedbacks/${id}`, {
      method: 'DELETE',
    }),
  getAdminOnboardingSurveys: (params: {
    page?: number;
    size?: number;
    search?: string;
    source?: string;
    purpose?: string;
    target_score?: number;
    latest_only?: boolean;
    sort?: 'newest' | 'oldest' | 'target_desc' | 'target_asc';
  } = {}) => {
    const query = new URLSearchParams();
    if (params.page) query.set('page', params.page.toString());
    if (params.size) query.set('size', params.size.toString());
    if (params.search && params.search.trim()) query.set('search', params.search.trim());
    if (params.source && params.source !== 'all') query.set('source', params.source);
    if (params.purpose && params.purpose !== 'all') query.set('purpose', params.purpose);
    if (params.target_score) query.set('target_score', params.target_score.toString());
    if (params.latest_only) query.set('latest_only', 'true');
    if (params.sort) query.set('sort', params.sort);
    return request<{
      items: any[];
      total: number;
      page: number;
      size: number;
      stats: {
        total_surveys: number;
        unique_users: number;
        total_students: number;
        skipped_or_no_survey: number;
        avg_target_score: number;
        avg_daily_minutes: number;
        top_source: string | null;
        by_source: Array<{ label: string; count: number }>;
        by_purpose: Array<{ label: string; count: number }>;
        by_target_score: Array<{ label: string; score: number; count: number }>;
        by_exam_timeline: Array<{ label: string; count: number }>;
      };
      filters: {
        sources: string[];
        purposes: string[];
      };
    }>(`/admin/onboarding-surveys?${query.toString()}`);
  },
  deleteAdminOnboardingSurvey: (id: number) =>
    request<{ status: string; message: string }>(`/admin/onboarding-surveys/${id}`, {
      method: 'DELETE',
    }),

  // --- AI Enhancements (Using Admin-configured AI Provider Pool) ---
  getMockTestAttemptAIReview: (attemptId: number | string, forceRefresh = false) =>
    request<{
      attempt_id: number;
      ai_used: boolean;
      fallback_reason?: string;
      provider: string;
      model: string;
      summary_vi: string;
      time_strategy_vi: string;
      rushing_detected: boolean;
      top_weaknesses: Array<{ title: string; detail: string; action: string }>;
      next_7_days_plan: string[];
      weak_parts: number[];
      remedial_questions: any[];
    }>(`/tests/attempts/${attemptId}/ai-review`, {
      method: 'POST',
      body: JSON.stringify({ force_refresh: forceRefresh }),
    }),

  diagnoseDictationAI: (payload: {
    challenge_id: string;
    target_text: string;
    user_text: string;
    part?: number;
  }) =>
    request<{
      ai_used: boolean;
      fallback_reason?: string;
      provider: string;
      model: string;
      reason_summary: string;
      phonetic_phenomena: string[];
      word_comparisons: Array<{ expected: string; heard: string; ipa_note: string }>;
      quick_tip: string;
    }>('/dictation/ai-diagnose', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  generateVocabAIStory: (words?: Array<{ word: string; meaning?: string }>) =>
    request<{
      ai_used: boolean;
      fallback_reason?: string;
      provider?: string;
      model?: string;
      title: string;
      words_used?: string[];
      story_en: string;
      translation_vi: string;
      quiz: Array<{
        question: string;
        options: string[];
        answer_index: number;
        explanation_vi: string;
      }>;
    }>('/vocabulary/ai-story', {
      method: 'POST',
      body: JSON.stringify({ words: words || [] }),
    }),

  explainVocabNuanceAI: (payload: { word: string; meaning?: string; context?: string }) =>
    request<{
      ai_used: boolean;
      fallback_reason?: string;
      provider: string;
      model: string;
      word: string;
      confused_with: Array<{ word: string; difference_vi: string }>;
      part5_trap_vi: string;
      toeic_example_en: string;
      toeic_example_vi: string;
    }>('/vocabulary/ai-nuance', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getVideoAISummary: (videoId: string) =>
    request<{
      video_id: string;
      ai_used: boolean;
      fallback_reason?: string;
      provider: string;
      model: string;
      key_takeaways: string[];
      mini_quiz: Array<{
        question: string;
        options: string[];
        answer_index: number;
        explanation_vi: string;
      }>;
    }>(`/videos/${encodeURIComponent(videoId)}/ai-summary`, {
      method: 'POST',
    }),

  getLearningPathAICoach: (forceRefresh = false) =>
    request<{
      ai_used: boolean;
      fallback_reason?: string;
      provider: string;
      model: string;
      mode_label: string;
      headline_vi: string;
      today_reason_vi: string;
      priority_steps: string[];
    }>('/learning-path/ai-coach-plan', {
      method: 'POST',
      body: JSON.stringify({ force_refresh: forceRefresh }),
    }),

  evaluateShadowingAIAudio: (payload: {
    targetText: string;
    userSpeech?: string;
    audioBlob?: Blob | null;
  }) => {
    const fd = new FormData();
    fd.append('target_text', payload.targetText);
    fd.append('user_speech', payload.userSpeech || '');
    if (payload.audioBlob) {
      fd.append('audio', payload.audioBlob, 'shadowing.webm');
    }
    return request<{
      ai_used: boolean;
      fallback_reason?: string;
      analysis_mode: 'audio_multimodal' | 'transcript_ipa' | 'fallback';
      provider: string;
      model: string;
      score: number;
      ending_sounds_note: string;
      stress_intonation_note: string;
      words_to_fix: Array<{ word: string; issue_vi: string; ipa: string }>;
      coach_tip_vi: string;
    }>('/sw/shadowing-ai-audio', {
      method: 'POST',
      body: fd,
    });
  },

  suggestCommunityPostAI: (postId: number) =>
    request<{
      post_id: number;
      ai_used: boolean;
      label: string;
      provider: string;
      model: string;
      suggestion_vi: string;
      key_rule_vi: string;
    }>(`/community/posts/${postId}/ai-suggest`, {
      method: 'POST',
    }),

  aiTriageAdminFeedbacks: () =>
    request<{
      ai_used: boolean;
      fallback_reason?: string;
      provider?: string;
      model?: string;
      total_analyzed?: number;
      summary_vi: string;
      clusters: Array<{
        topic: string;
        priority: 'high' | 'medium' | 'low';
        count_estimate: number;
        feedback_ids: number[];
        action_vi: string;
        suggested_reply_vi: string;
      }>;
    }>('/admin/feedbacks/ai-triage', {
      method: 'POST',
    }),

  aiAuditReviewQueue: (payload?: { ids?: number[]; status?: string }) =>
    request<{
      ai_used: boolean;
      fallback_reason?: string;
      provider?: string;
      model?: string;
      summary_vi: string;
      results: Array<{
        id: number;
        verdict: 'pass' | 'warning' | 'reject';
        issues: string[];
        suggested_ets_type: string;
        suggested_difficulty: string;
      }>;
    }>('/admin/ai-review-queue/ai-quality-audit', {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    }),
};
