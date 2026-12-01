import React, { lazy, Suspense } from 'react';
const ResumeLearningHub = lazy(() => import('../components/ResumeLearningHub'));
import { useAuth } from '../context/AuthContext';
import {
  Crown,
  Trophy,
  ArrowRight,
  CheckCircle2,
  Bot,
  Headphones,
  BookOpen,
  Clock,
  Layers,
  BarChart3,
  GraduationCap,
  Video
} from 'lucide-react';

interface HomePageProps {
  onNavigate: (path: string) => void;
  onOpenAuth: (tab?: 'login' | 'register') => void;
  onOpenRBAC?: () => void;
}

export const HomePage: React.FC<HomePageProps> = ({ onNavigate, onOpenAuth, onOpenRBAC }) => {
  const { user, isInitializing, isLoading } = useAuth();
  const isAuthPending = !user && (isInitializing || isLoading);

  return (
    <div className="bg-[#F8FAFC] dark:bg-slate-950 font-sans">
      {/* Hero Section */}
      <section className="relative overflow-hidden pt-12 pb-20 lg:pt-20 lg:pb-28 bg-academic-grid bg-[#FAF9F6] dark:bg-[#0B1120]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            {/* Hero Left Content */}
            <div className="lg:col-span-7 space-y-6 text-center lg:text-left">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-md bg-blue-50 border border-blue-200/80 text-blue-700 text-xs font-bold tracking-wide">
                <span className="w-2 h-2 rounded-full bg-[#1E3A8A] animate-pulse"></span>
                Hệ thống luyện TOEIC thích ứng thế hệ mới
              </div>

              <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-[#0F172A] dark:text-slate-100 tracking-tight leading-tight">
                {HOME_HEADING}
              </h1>

              <p className="text-base sm:text-lg text-[#64748B] dark:text-slate-400 leading-relaxed max-w-2xl mx-auto lg:mx-0">
                {HOME_INTRO}
              </p>

              {/* Call to Actions */}
              <div className="flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-3.5 pt-2">
                <button
                  type="button"
                  onClick={() => user ? onNavigate('/placement-test') : onOpenAuth('register')}
                  className="w-full sm:w-auto px-6 py-3.5 bg-[#1E3A8A] hover:bg-[#172554] text-white font-bold text-sm rounded-lg shadow-md shadow-blue-500/20 transition-all flex items-center justify-center gap-2 group cursor-pointer"
                >
                  <GraduationCap className="w-4 h-4" />
                  Bắt đầu đánh giá trình độ miễn phí
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                </button>

                <button
                  type="button"
                  onClick={() => user ? onNavigate('/practice/listening') : onOpenAuth('login')}
                  className="w-full sm:w-auto px-6 py-3.5 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-[#0F172A] dark:text-slate-100 border border-slate-200 dark:border-slate-700 font-bold text-sm rounded-lg shadow-xs transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Headphones className="w-4 h-4 text-[#1E3A8A]" />
                  Luyện tập ngay
                </button>

                {!(user?.is_vip || user?.role === 'vip' || user?.role === 'admin') && (
                <button
                  type="button"
                  onClick={onOpenRBAC}
                  className="w-full sm:w-auto px-5 py-3.5 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 font-bold text-sm rounded-lg shadow-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Crown className="w-4 h-4 text-amber-600 fill-amber-600/20" />
                  Quyền lợi gói học
                </button>
                )}
              </div>

              {/* Trust Badges */}
              <div className="pt-6 border-t border-slate-200/80 flex flex-wrap items-center justify-center lg:justify-start gap-6 text-xs text-slate-500 font-medium">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>Luyện theo từng Part TOEIC</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>Lưu từ và luyện phát âm</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>Không quảng cáo gây nhiễu</span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 w-full self-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 sm:p-7 space-y-4 text-slate-900 dark:text-slate-100 shadow-sm">
              <h2 className="text-xl font-bold tracking-tight leading-tight">Học từ kết quả của chính bạn</h2>
              <p>Làm bài, xem giải thích, lưu từ và luyện lại nội dung cần cải thiện. Báo cáo sẽ xuất hiện khi có lịch sử học tập.</p>
              <button className="rounded-lg px-4 py-3 bg-[#1E3A8A] text-white" onClick={() => user ? onNavigate('/statistics') : onOpenAuth('login')}>Xem thống kê học tập</button>
            </div>
          </div>
        </div>
      </section>

      {/* Resume Learning Hub (For authenticated learners) */}
      {user && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-10">
          <Suspense fallback={null}>
            <ResumeLearningHub key={user.id} owner={String(user.id)} onNavigate={onNavigate} />
          </Suspense>
        </section>
      )}

      {/* Platform Features Grid */}
      <section className="py-16 bg-slate-50 border-t border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-12">
            <span className="text-xs font-bold uppercase tracking-wider text-[#1E3A8A]">Hệ sinh thái học tập</span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-1">
              Đầy đủ mọi công cụ để chinh phục mục tiêu TOEIC
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[
              {
                title: 'Luyện Nghe Parts 1-4',
                desc: 'Audio tốc độ linh hoạt (0.25x–3x), transcript song ngữ và bóc tách từ vựng ăn điểm.',
                path: '/practice/listening',
                icon: Headphones,
                badge: '1000+ câu',
                guestAllowed: false,
              },
              {
                title: 'Luyện Đọc Parts 5-7',
                desc: 'Giao diện chia đôi màn hình chuẩn thi thật, phân tích ngữ pháp và tra từ ngữ cảnh.',
                path: '/practice/reading',
                icon: BookOpen,
                badge: '1500+ câu',
                guestAllowed: false,
              },
              {
                title: 'Chép chính tả Daily Dictation',
                desc: 'Tự động bóc tách âm thanh, nhận diện lỗi sai và luyện nghe bắt âm chuẩn ETS.',
                path: '/practice/dictation',
                icon: Clock,
                badge: 'Mới ra mắt',
                guestAllowed: true, // Guest can view catalog
              },
              {
                title: 'Kho Video Bài giảng TOEIC',
                desc: 'Video bài giảng thực chiến từ chuyên gia 990: bóc tách chiến thuật 7 Parts và mẹo 5 giây.',
                path: '/videos',
                icon: Video,
                badge: 'Video bài giảng',
                guestAllowed: false,
              },
              {
                title: 'Đề thi Crack TOEIC Vol 2',
                desc: 'Format chuẩn phòng thi, đồng hồ đếm ngược và chấm điểm tự động tức thì.',
                path: '/mock-tests',
                icon: BarChart3,
                badge: 'ETS Crack Vol 2',
                guestAllowed: false,
              },
              {
                title: 'Kho từ vựng',
                desc: 'Lặp lại ngắt quãng SRS, flashcards thông minh và phân loại theo chủ đề.',
                path: '/practice/vocabulary',
                icon: Layers,
                badge: 'Kho từ cốt lõi',
                guestAllowed: false,
              },
              {
                title: 'Bảng Xếp Hạng Thi Đua (BXH)',
                desc: 'Vinh danh Top học viên điểm cao ETS, thi đua chuỗi học tập Streak và tích lũy EXP cùng 12,000+ học viên.',
                path: '/leaderboard',
                icon: Trophy,
                badge: 'Thi đua BXH',
                guestAllowed: true,
              },
              {
                title: 'Trợ lý Gia sư AI TOEIC',
                desc: 'Hỏi đáp bài tập ngữ pháp, bóc tách lỗi sai chi tiết và gợi ý phương pháp giải nhanh chuẩn ETS 1-kèm-1.',
                path: '/ai-tutor',
                icon: Bot,
                badge: 'AI Tutor 24/7',
                guestAllowed: false,
              },
            ].map((f, idx) => {
              const Icon = f.icon;
              return (
                <div
                  key={idx}
                  onClick={() => {
                    if (!user && !f.guestAllowed) {
                      onOpenAuth('login');
                      return;
                    }
                    onNavigate(f.path);
                  }}
                  className="bg-white border border-slate-200/90 hover:border-blue-400 rounded-xl p-6 shadow-xs hover:shadow-md transition-all cursor-pointer flex flex-col justify-between group"
                >
                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <div className="w-12 h-12 rounded-lg bg-blue-50 text-[#1E3A8A] flex items-center justify-center group-hover:scale-105 transition-transform border border-blue-100">
                        <Icon className="w-6 h-6" />
                      </div>
                      <span className="text-[10px] font-bold px-2.5 py-1 rounded-md bg-slate-100 text-slate-700">
                        {f.badge}
                      </span>
                    </div>

                    <h3 className="text-base font-bold text-slate-900 group-hover:text-[#1E3A8A] transition-colors mb-2">
                      {f.title}
                    </h3>
                    <p className="text-xs text-slate-500 leading-relaxed mb-4">{f.desc}</p>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                    <span className="text-xs font-bold text-[#1E3A8A] group-hover:translate-x-0.5 transition-transform flex items-center gap-1">
                      <span>{!user && !f.guestAllowed ? 'Khóa 🔒' : 'Luyện tập'}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </span>
                    {!user && !isAuthPending && !f.guestAllowed && (
                      <span className="text-[10px] font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
                        Đăng nhập
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <ToeicGuideLinks />

      <section className="px-4 py-10 text-center text-slate-900 dark:text-slate-100">
        <h2 className="text-xl font-bold">Cùng học và trao đổi kinh nghiệm</h2>
        <p className="my-3">Xem hoạt động và kết quả được ghi nhận trong cộng đồng.</p>
        <button className="rounded-lg bg-[#1E3A8A] text-white px-4 py-3" onClick={() => onNavigate('/leaderboard')}>Xem bảng xếp hạng</button>
      </section>
    </div>
  );
};
import { ToeicGuideLinks } from '../components/ToeicGuideLinks';
import { HOME_HEADING, HOME_INTRO } from '../utils/seoPages';
