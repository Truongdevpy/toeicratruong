import { useAuth } from '../context/AuthContext';
import { AuthRequiredGate } from '../components/AuthRequiredGate';
import { useReportPageLoading } from '../context/PageLoadingContext';
import { AdBanner } from '../components/AdBanner';
import React from 'react';
import {
  Clock,
  Target,
  ArrowRight,
  Headphones,
  BookOpen,
  Play,
  Bot,
  FileText,
  Layers,
  AlertTriangle,
  Sparkles,
  TrendingUp,
  Trophy
} from 'lucide-react';
import { api } from '../services/api';
import { PageErrorState } from '../components/PageRequestState';
import { useLearnerResource } from '../hooks/useLearnerResource';
import { TargetScoreArc } from '../components/charts/TargetScoreArc';
import { StudyHeatmap } from '../components/charts/StudyHeatmap';

interface DashboardPageProps {
  onNavigate: (path: string) => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({ onNavigate }) => {
  const { user, learnerDataVersion } = useAuth();
  const cacheKey = user?.id ? `dashboard:overview:${user.id}` : '';
  const { data: overview, isLoading, hasError: loadError, reload: fetchDashboard } =
    useLearnerResource(cacheKey, api.getDashboardOverview, learnerDataVersion);
  useReportPageLoading('dashboard', Boolean(user) && isLoading && !overview);

  if (!user) {
    return (
      <AuthRequiredGate
        featureName="Bảng điều khiển học viên"
        featureDesc="Theo dõi mục tiêu điểm số, thời gian học tập hôm nay, chuỗi streak và lộ trình bài học."
        onNavigate={onNavigate}
      />
    );
  }

  if (loadError && !overview && !isLoading) {
    return <PageErrorState title="Không tải được bảng điều khiển" message="Dữ liệu tổng quan chưa sẵn sàng. Kiểm tra kết nối rồi thử lại." onRetry={() => void fetchDashboard()} />;
  }

  const isWidgetLoading = isLoading && !overview;
  const currentGoal = overview?.current_goal || null;
  const continueLearning = overview?.continue_learning || null;
  const dailyGoal = overview?.daily_goal || null;
  const skills = overview?.skill_overview || null;
  const weakAreas = Array.isArray(overview?.weak_areas) ? overview.weak_areas : [];

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-slate-950 py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-7xl mx-auto space-y-8">
        {/* Greeting Section */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            {isWidgetLoading ? (
              <div className="space-y-2" data-testid="dashboard-greeting-skeleton">
                <div className="h-8 w-64 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
                <div className="h-4 w-48 rounded-lg bg-slate-100 dark:bg-slate-800/70 animate-pulse" />
              </div>
            ) : (
              <>
                <h1 className="text-2xl sm:text-3xl font-extrabold text-[#0F172A] dark:text-slate-100 tracking-tight leading-tight">
                  {overview?.greeting || `Xin chào, ${user.full_name || 'Học viên'}`}
                </h1>
                <p className="text-sm text-[#64748B] dark:text-slate-400 mt-0.5">{overview?.subtitle || 'Chúc bạn có buổi luyện tập TOEIC hiệu quả'}</p>
              </>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => onNavigate('/placement-test')}
              className="px-4 py-2.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 font-semibold text-xs rounded-lg shadow-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer min-h-[44px]"
            >
              Đánh giá lại năng lực
            </button>

            <button
              type="button"
              onClick={() => onNavigate('/mock-tests')}
              className="px-4 py-2.5 bg-[#1E3A8A] hover:bg-[#172554] text-white font-bold text-xs rounded-lg shadow-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer min-h-[44px]"
            >
              <FileText className="w-4 h-4" />
              Làm bài thi thử Full 200 câu
            </button>
          </div>
        </div>

        {/* Top 3 Core Metrics Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {isWidgetLoading ? (
            <>
              <div data-testid="dashboard-widget-skeleton-goal" className="bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-xs space-y-4 animate-pulse">
                <div className="h-3.5 w-28 bg-slate-200 dark:bg-slate-800 rounded" />
                <div className="h-8 w-36 bg-slate-200 dark:bg-slate-800 rounded-lg" />
                <div className="h-2 w-full bg-slate-100 dark:bg-slate-800 rounded-full" />
              </div>
              <div data-testid="dashboard-widget-skeleton-continue" className="bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-xs space-y-4 animate-pulse">
                <div className="h-3.5 w-32 bg-slate-200 dark:bg-slate-800 rounded" />
                <div className="h-5 w-44 bg-slate-200 dark:bg-slate-800 rounded" />
                <div className="h-9 w-full bg-slate-200 dark:bg-slate-800 rounded-xl" />
              </div>
              <div data-testid="dashboard-widget-skeleton-daily" className="bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-xs space-y-4 animate-pulse">
                <div className="h-3.5 w-28 bg-slate-200 dark:bg-slate-800 rounded" />
                <div className="h-8 w-32 bg-slate-200 dark:bg-slate-800 rounded-lg" />
                <div className="h-2 w-full bg-slate-100 dark:bg-slate-800 rounded-full" />
              </div>
            </>
          ) : (
            <>
          {/* 1. Current Goal - Interactive Target Score Gauge */}
          <div className="bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 rounded-xl p-6 surface-elevated space-y-3 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Mục tiêu hiện tại</span>
              <Target className="w-4 h-4 text-[#1E3A8A] dark:text-indigo-400" />
            </div>
            <TargetScoreArc
              currentScore={currentGoal?.current_score}
              targetScore={currentGoal?.target_score}
              progressPct={currentGoal?.progress_pct}
            />
          </div>

          {/* 2. Continue Learning Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs space-y-3 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Học tiếp tục</span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-50 text-blue-700">
                  {continueLearning?.progress_pct ?? 0}% Hoàn thành
                </span>
              </div>
              <h3 className="text-base font-bold text-slate-900 line-clamp-2 min-h-[2.5rem] leading-snug">{continueLearning?.title || 'Chưa có bài học đang tiếp tục'}</h3>
              <p className="text-xs text-slate-500 line-clamp-1 mt-0.5">Tiếp tục bài tập theo lộ trình gợi ý</p>
            </div>

            <button
              type="button"
              onClick={() => onNavigate(continueLearning?.link || '/practice')}
              className="w-full py-2.5 bg-[#1E3A8A] hover:bg-[#172554] text-white font-bold text-xs rounded-lg shadow-xs transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Tiếp tục học
            </button>
          </div>

          {/* 3. Daily Goal */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Mục tiêu hôm nay</span>
              <Clock className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="flex items-baseline justify-between">
              <div className="text-3xl font-black text-slate-900 tabular-nums">
                {dailyGoal?.completed_minutes ?? 0} <span className="text-xs font-normal text-slate-400">/ {dailyGoal?.target_minutes ?? '—'} phút</span>
              </div>
              <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                Còn {dailyGoal?.remaining_minutes ?? '—'} phút
              </span>
            </div>
            <div className="space-y-1 pt-1">
              <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-600 rounded-full"
                  style={{ width: `${Math.min(100, dailyGoal?.target_minutes ? (dailyGoal.completed_minutes / dailyGoal.target_minutes) * 100 : 0)}%` }}
                ></div>
              </div>
              <span className="text-[11px] text-slate-400 block pt-0.5">
                Duy trì chuỗi học 7 ngày liên tiếp để nhận huy hiệu
              </span>
            </div>
          </div>
            </>
          )}
        </div>

        {/* Study Consistency Heatmap (12 Weeks) */}
        {isWidgetLoading ? (
          <div
            data-testid="dashboard-widget-skeleton-heatmap"
            className="bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-4 animate-pulse"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1.5">
                <div className="h-4 w-52 bg-slate-200 dark:bg-slate-800 rounded" />
                <div className="h-3 w-64 bg-slate-100 dark:bg-slate-800/70 rounded" />
              </div>
              <div className="flex items-center gap-2">
                <div className="h-7 w-28 bg-slate-100 dark:bg-slate-800 rounded-lg" />
                <div className="h-7 w-24 bg-slate-100 dark:bg-slate-800 rounded-lg" />
              </div>
            </div>
            <div className="h-28 w-full bg-slate-100 dark:bg-slate-800/60 rounded-lg" />
          </div>
        ) : (
          <StudyHeatmap
            days={overview?.study_heatmap}
            currentStreak={overview?.streak?.days ?? 0}
            longestStreak={overview?.streak?.longest_streak ?? 0}
          />
        )}

        {/* Skill Overview & Weak Areas Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {isWidgetLoading ? (
            <>
              <div data-testid="dashboard-widget-skeleton-skills" className="lg:col-span-7 bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-xs space-y-4 animate-pulse">
                <div className="h-4 w-40 bg-slate-200 dark:bg-slate-800 rounded" />
                <div className="space-y-3 pt-1">
                  {[1, 2, 3, 4].map((i) => (
                    <div key={i} className="space-y-1.5">
                      <div className="h-3 w-28 bg-slate-200 dark:bg-slate-800 rounded" />
                      <div className="h-2 w-full bg-slate-100 dark:bg-slate-800 rounded-full" />
                    </div>
                  ))}
                </div>
              </div>
              <div data-testid="dashboard-widget-skeleton-weak" className="lg:col-span-5 bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-xs space-y-4 animate-pulse">
                <div className="h-4 w-44 bg-slate-200 dark:bg-slate-800 rounded" />
                <div className="space-y-2.5">
                  <div className="h-11 w-full bg-slate-100 dark:bg-slate-800 rounded-lg" />
                  <div className="h-11 w-full bg-slate-100 dark:bg-slate-800 rounded-lg" />
                </div>
                <div className="h-9 w-full bg-slate-200 dark:bg-slate-800 rounded-xl" />
              </div>
            </>
          ) : (
            <>
          {/* Skill Overview Bars */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-[#1E3A8A]" />
                Tổng quan kỹ năng
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('/statistics')}
                className="text-xs font-semibold text-[#1E3A8A] hover:text-[#172554]"
              >
                Xem chi tiết
              </button>
            </div>

            <div className="space-y-3.5 pt-1">
              {[
                { label: 'Listening', pct: skills?.listening, icon: Headphones, color: 'bg-[#1E3A8A]' },
                { label: 'Reading', pct: skills?.reading, icon: BookOpen, color: 'bg-emerald-600' },
                { label: 'Grammar', pct: skills?.grammar, icon: Layers, color: 'bg-indigo-600' },
                { label: 'Vocabulary', pct: skills?.vocabulary, icon: Target, color: 'bg-amber-500' },
              ].map((sk, idx) => {
                const Icon = sk.icon;
                return (
                  <div key={idx} className="space-y-1">
                    <div className="flex justify-between items-center text-xs">
                      <span className="font-semibold text-slate-700 flex items-center gap-1.5">
                        <Icon className="w-3.5 h-3.5 text-slate-400" />
                        {sk.label}
                      </span>
                      <span className="font-bold text-slate-800 tabular-nums">{sk.pct ?? '—'}{sk.pct != null ? '%' : ''}</span>
                    </div>
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div className={`h-full ${sk.color} rounded-full`} style={{ width: `${Math.max(0, Math.min(100, sk.pct ?? 0))}%` }}></div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Weak Areas Quick Practice */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 shadow-xs space-y-4 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-500" />
                  Điểm yếu cần cải thiện
                </h3>
                <span className="text-[11px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded">
                  AI Đề xuất
                </span>
              </div>

              <div className="space-y-2.5">
                {weakAreas.length === 0 && <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-500">Chưa có đủ dữ liệu luyện tập để xác định điểm cần cải thiện.</p>}
                {weakAreas.map((wa: string, idx: number) => (
                  <div
                    key={idx}
                    onClick={() => {
                      if (wa.includes('Part 3')) onNavigate('/practice/listening');
                      else if (wa.includes('Word Form')) onNavigate('/practice/grammar');
                      else onNavigate('/practice/reading');
                    }}
                    className="p-3 bg-slate-50 hover:bg-blue-50 border border-slate-200/80 hover:border-indigo-200 rounded-lg transition-all duration-200 ease-out hover:-translate-y-0.5 active:scale-[0.98] cursor-pointer flex items-center justify-between group"
                  >
                    <span className="text-xs font-semibold text-slate-800 group-hover:text-[#172554]">{wa}</span>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#1E3A8A] group-hover:translate-x-0.5 transition-transform" />
                  </div>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('/ai-tutor')}
              className="w-full py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold text-xs rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer mt-3"
            >
              <Bot className="w-4 h-4 text-[#1E3A8A]" />
              Nhờ Trợ lý AI giải thích điểm yếu
            </button>
          </div>
            </>
          )}
        </div>

        {/* Leaderboard Teaser Banner */}
        <div className="bg-academic-banner text-white rounded-xl p-6 shadow-md border border-indigo-800/40 flex flex-col md:flex-row md:items-center justify-between gap-6 relative overflow-hidden">
          <div className="absolute -right-6 -bottom-6 w-40 h-40 bg-amber-500/10 rounded-md blur-2xl pointer-events-none" />
          <div className="space-y-2 relative z-10 max-w-xl">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-amber-500/20 text-amber-300 text-xs font-bold border border-amber-400/30">
              <Trophy className="w-3.5 h-3.5 text-amber-400" /> BẢNG XẾP HẠNG THI ĐUA TOEIC
            </div>
            <h3 className="text-lg sm:text-xl font-black text-white tracking-tight">
              Theo dõi thứ hạng thực tế & bứt phá mỗi ngày
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              Thi đua cùng các học viên từ FTU, NEU, HUST, ĐHQG. Làm bài tập và giải đề ETS để tích lũy EXP thăng hạng ngay hôm nay!
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-3 relative z-10 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('/leaderboard')}
              className="w-full sm:w-auto px-3.5 sm:px-5 py-2.5 bg-white hover:bg-[#EEF2FF] text-[#1E3A8A] font-bold text-xs rounded-lg shadow-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <Trophy className="w-4 h-4 text-[#B45309]" />
              Xem Bảng Xếp Hạng
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/mock-tests')}
              className="w-full sm:w-auto px-4 py-2.5 bg-white/10 hover:bg-white/20 text-white font-bold text-xs rounded-lg border border-white/20 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              Luyện đề cày EXP
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Ad Banner for Free Students & Guests (Ad-free for VIP) */}
        <AdBanner position="dashboard" className="my-2" onNavigateToVip={() => onNavigate('/vip')} />

        {/* Practice Hub Quick Grid */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">Không gian Luyện tập</h2>
            <button
              type="button"
              onClick={() => onNavigate('/practice')}
              className="text-xs font-bold text-[#1E3A8A] hover:text-[#172554]"
            >
              Xem tất cả
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
            {[
              { title: 'Luyện Nghe', path: '/practice/listening', icon: Headphones, color: 'text-[#1E3A8A] bg-blue-50' },
              { title: 'Luyện Đọc', path: '/practice/reading', icon: BookOpen, color: 'text-emerald-600 bg-emerald-50' },
              { title: 'Chép chính tả', path: '/practice/dictation', icon: Clock, color: 'text-purple-600 bg-purple-50' },
              { title: 'Flashcards SRS', path: '/practice/flashcards', icon: Layers, color: 'text-amber-600 bg-amber-50' },
              { title: 'Từ vựng 5000+', path: '/practice/vocabulary', icon: Target, color: 'text-[#1E3A8A] bg-blue-50' },
              { title: 'Ngữ pháp 38', path: '/practice/grammar', icon: Sparkles, color: 'text-indigo-600 bg-indigo-50' },
            ].map((p, idx) => {
              const Icon = p.icon;
              return (
                <div
                  key={idx}
                  onClick={() => onNavigate(p.path)}
                  className="p-4 bg-white border border-slate-200/90 hover:border-blue-400 rounded-xl shadow-2xs hover:shadow-xs transition-all cursor-pointer flex flex-col items-center text-center gap-2.5 group"
                >
                  <div className={`w-10 h-10 rounded-xl ${p.color} flex items-center justify-center group-hover:scale-105 transition-transform`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <span className="text-xs font-bold text-slate-800 group-hover:text-[#1E3A8A] transition-colors">
                    {p.title}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
