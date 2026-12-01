import { LearningInsights } from '../components/LearningInsights';
import { StudyHeatmap } from '../components/charts/StudyHeatmap';
import { SkillBalanceRadar } from '../components/charts/SkillBalanceRadar';
import { useReportPageLoading } from '../context/PageLoadingContext';
import { AuthRequiredGate } from '../components/AuthRequiredGate';
import { PageHeader } from '../components/common/PageHeader';
import { EmptyState } from '../components/common/EmptyState';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  BarChart3,
  TrendingUp,
  Clock,
  Target,
  ArrowRight,
  Flame,
  CheckCircle2,
  Calendar,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';

interface StatisticsPageProps {
  onNavigate: (path: string) => void;
}

export const StatisticsPage: React.FC<StatisticsPageProps> = (props) => {
  const { user } = useAuth();
  return <StatisticsContent key={user?.id ?? 'guest'} {...props} />;
};

const StatisticsContent: React.FC<StatisticsPageProps> = ({ onNavigate }) => {
  const { user, profile, learnerDataVersion } = useAuth();


  const [loading, setLoading] = useState(true);
  useReportPageLoading('statistics', loading);
  const [stats, setStats] = useState<any | null>(null);
  const [weeklyReport, setWeeklyReport] = useState<any | null>(null);
  const [timePeriod, setTimePeriod] = useState<'day' | 'week' | 'month'>('day');
  const [timeBreakdown, setTimeBreakdown] = useState<any>({ by_day: [], by_week: [], by_month: [] });

  const [error, setError] = useState(false);
  const [partialError, setPartialError] = useState(false);
  const requestVersion = useRef(0);
  const currentRequest = useRef<AbortController | null>(null);
  const loadStatistics = useCallback(async () => {
    const version = ++requestVersion.current;
    currentRequest.current?.abort();
    const controller = new AbortController();
    currentRequest.current = controller;
    setLoading(true);
    setError(false);
    const [summary, breakdown, report] = await Promise.allSettled([
      api.getStatisticsSummary(controller.signal),
      api.getStudyTimeBreakdown('all', controller.signal),
      api.getWeeklyReport(controller.signal),
    ]);
    if (version !== requestVersion.current) return;
    if (summary.status === 'fulfilled' && summary.value) setStats(summary.value);
    else { setStats(null); setError(true); }
    setTimeBreakdown(breakdown.status === 'fulfilled' ? breakdown.value : { by_day: [], by_week: [], by_month: [] });
    setWeeklyReport(report.status === 'fulfilled' ? report.value : null);
    setPartialError(breakdown.status === 'rejected' || report.status === 'rejected');
    setLoading(false);
  }, []);
  const userId = user?.id;
  useEffect(() => {
    if (userId) void loadStatistics();
    return () => {
      requestVersion.current += 1;
      currentRequest.current?.abort();
    };
  }, [userId, learnerDataVersion, loadStatistics]);
  const scores = stats?.score_history || [];
  const currentScore = scores.length ? scores[scores.length - 1].score : null;
  const targetScore = profile?.target_score ?? null;
  const gainedPoints = scores.length >= 2 ? currentScore - scores[0].score : null;
  if (!user) {
    return (
      <AuthRequiredGate
        featureName="Thống kê & Phân tích điểm số"
        featureDesc="Biểu đồ tiến độ tăng điểm, tỷ lệ chính xác 7 Parts và gợi ý tối ưu thời gian học."
        onNavigate={onNavigate}
      />
    );
  }
  if (loading && !stats) {
    return (
      <div className="min-h-[500px] bg-slate-50 dark:bg-slate-950 px-4 py-8">
        <div className="max-w-7xl mx-auto space-y-5 animate-pulse">
          <div className="h-8 w-64 rounded-lg bg-slate-200 dark:bg-slate-800" />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((item) => <div key={item} className="h-32 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800" />)}
          </div>
          <div className="h-72 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800" />
        </div>
      </div>
    );
  }


  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 py-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        {error && (
          <div role="alert" className="flex items-start gap-3 rounded-lg border border-rose-200 bg-rose-50 p-4 text-rose-900 shadow-xs">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold">Không tải được thống kê</p>
              <p className="mt-0.5 text-xs text-rose-700">Kiểm tra kết nối rồi thử tải lại báo cáo.</p>
            </div>
            <button type="button" onClick={loadStatistics} className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-2 text-xs font-bold text-white hover:bg-rose-700">
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Thử lại
            </button>
          </div>
        )}
        {partialError && !error && (
          <div role="alert" className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-amber-950 shadow-xs">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold">Một phần báo cáo chưa tải được</p>
              <p className="mt-0.5 text-xs text-amber-800">Các số liệu chính vẫn hiển thị. Bạn có thể thử lại phần báo cáo.</p>
            </div>
            <button type="button" onClick={loadStatistics} className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100">
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Thử lại
            </button>
          </div>
        )}
        <PageHeader
          title="Báo Cáo Tiến Độ & Thống Kê Năng Lực"
          subtitle="Cập nhật theo thời gian thực"
          icon={<BarChart3 className="w-5 h-5" />}
          rightContent={
            <button
              type="button"
              onClick={() => onNavigate('/mock-tests')}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#1E3A8A] hover:bg-[#172554] text-white text-xs font-bold rounded-lg shadow-xs transition-colors cursor-pointer whitespace-nowrap"
            >
              Làm bài thi thử mới <ArrowRight className="w-4 h-4" />
            </button>
          }
        />

        {!loading && !error && stats && <>
        {/* 4 Metric Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200/80 shadow-xs space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span className="font-semibold">Điểm số ước tính</span>
              <Target className="w-4 h-4 text-[#1E3A8A]" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-black text-slate-900 dark:text-slate-100 tabular-nums">{currentScore ?? "Chưa có bài full L/R"}</span>
              <span className="text-xs font-bold text-emerald-600 flex items-center">
                <TrendingUp className="w-3.5 h-3.5 mr-0.5" /> {gainedPoints === null ? 'Chưa đủ bài so sánh' : `${gainedPoints > 0 ? '+' : ''}${gainedPoints}đ`}
              </span>
            </div>
            <div className="text-[11px] text-slate-400">
              Mục tiêu: <strong className="text-slate-700 dark:text-slate-300">{targetScore ?? 'Chưa đặt'}</strong>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200/80 shadow-xs space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span className="font-semibold">Thời gian học tập</span>
              <Clock className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-black text-slate-900 dark:text-slate-100 tabular-nums">{stats.total_study_hours ?? '—'}</span>
              <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">giờ</span>
            </div>
            <div className="text-[11px] text-slate-400">
              <strong className="text-slate-700 dark:text-slate-300">Theo thời lượng bài làm đã ghi nhận</strong>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200/80 shadow-xs space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span className="font-semibold">Câu hỏi hoàn thành</span>
              <CheckCircle2 className="w-4 h-4 text-purple-600" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-black text-slate-900 dark:text-slate-100 tabular-nums">{stats.total_questions_completed}</span>
              <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">câu</span>
            </div>
            <div className="text-[11px] text-slate-400">
              Tỷ lệ chính xác trung bình: <strong className="text-slate-700 dark:text-slate-300">{stats.total_questions_completed ? `${stats.overall_accuracy_pct}%` : 'Chưa luyện'}</strong>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200/80 shadow-xs space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span className="font-semibold">Chuỗi liên tục (Streak)</span>
              <Flame className="w-4 h-4 text-amber-500" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-black text-amber-500 tabular-nums">{stats?.streak_days ?? profile?.streak_days ?? 0}</span>
              <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">ngày</span>
            </div>
            <div className="text-[11px] text-slate-400">
              Nguồn: <strong className="text-slate-700 dark:text-slate-300">Hồ sơ học tập</strong>
            </div>
          </div>
        </div>
        {/* Study Consistency Heatmap (12 Weeks) */}
        <StudyHeatmap
          days={stats?.study_heatmap}
          currentStreak={stats?.streak_days ?? profile?.streak_days ?? 0}
          longestStreak={stats?.longest_streak ?? stats?.streak_days ?? profile?.streak_days ?? 0}
        />

        {/* Charts Grid: Score Progression & Skill Balance Radar */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          
          {/* Left: Score Progression History */}
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 p-6 rounded-xl border border-slate-200/80 shadow-xs flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-[#1E3A8A]" />
                  Tiến độ tăng điểm theo thời gian
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">Chỉ so sánh bài full Listening/Reading 200 câu</p>
              </div>
              <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2.5 py-1 rounded-lg">
                {gainedPoints === null ? 'Chưa đủ dữ liệu so sánh' : `${gainedPoints > 0 ? '+' : ''}${gainedPoints} điểm`}
              </span>
            </div>

            {/* Visual Score Bars */}
            {(stats?.score_history || []).length > 0 ? (
              <div className="flex-1 min-h-64 flex items-end justify-between gap-3 pt-6 pb-2 px-2 border-b border-slate-100 dark:border-slate-800">
                {(stats?.score_history || []).map((h: any, idx: number) => {
                  const heightPct = Math.round((h.score / 990) * 100);
                  const isCurrent = idx === stats.score_history.length - 1;
                  return (
                    <div key={`${new Date(h.date).toLocaleDateString("vi-VN")}-${idx}`} className="flex-1 flex flex-col items-center gap-2 h-full justify-end group">
                      <span className={`text-xs font-bold transition-transform group-hover:-translate-y-1 ${
                        isCurrent ? 'text-[#1E3A8A]' : 'text-slate-600 dark:text-slate-300'
                      }`}>
                        {h.score}
                      </span>
                      <div className="w-full bg-slate-100 rounded-xl overflow-hidden flex flex-col justify-end" style={{ height: '78%' }}>
                        <div
                          className={`w-full rounded-t-xl transition-all duration-500 ${
                            isCurrent
                              ? 'bg-gradient-to-t from-blue-600 to-indigo-500 shadow-md shadow-blue-500/20'
                              : 'bg-blue-300 hover:bg-blue-400'
                          }`}
                          style={{ height: `${heightPct}%` }}
                        />
                      </div>
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 text-center">
                        {new Date(h.date).toLocaleDateString("vi-VN")}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <EmptyState
                testId="score-history-empty-state"
                icon="chart"
                compact
                className="flex-1 min-h-64 border border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40 rounded-xl"
                title="Chưa có lịch sử làm đề Full Test"
                description={`Hoàn thành bài thi thử 200 câu đầu tiên để hệ thống vẽ biểu đồ tăng trưởng điểm số hướng tới mục tiêu TOEIC ${targetScore || 750}.`}
                actionLabel="Làm đề Full Test ngay"
                onAction={() => onNavigate('/mock-tests')}
              />
            )}

            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 pt-1">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-300" /> Các lần thi trước
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#1E3A8A]" /> Bài gần nhất ({currentScore ?? '—'})
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Mục tiêu ({targetScore ?? 'Chưa đặt'})
              </span>
            </div>
          </div>

          <div className="lg:col-span-5">
            <SkillBalanceRadar values={stats?.skill_radar} onNavigate={onNavigate} />
          </div>
        </div>
        {/* Bottom Grid: Study Habits & Weak Areas & AI Weekly Report */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          
          {/* Left: Study Time Histogram & Weak Areas */}
          <div className="lg:col-span-7 space-y-6">
            
            {/* Study Time Histogram (Day / Week / Month) - Group A */}
            <div className="bg-white dark:bg-slate-900 p-6 rounded-xl border border-slate-200/80 shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-emerald-600" />
                    Thống kê giờ học thực tế
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Theo dõi tiến độ tích lũy thời gian học tập</p>
                </div>

                {/* Period Selector Tabs */}
                <div className="flex items-center bg-slate-100 p-1 rounded-xl text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => setTimePeriod('day')}
                    className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                      timePeriod === 'day' ? 'bg-white dark:bg-slate-900 text-[#1E3A8A] shadow-2xs' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    7 Ngày qua
                  </button>
                  <button
                    type="button"
                    onClick={() => setTimePeriod('week')}
                    className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                      timePeriod === 'week' ? 'bg-white dark:bg-slate-900 text-[#1E3A8A] shadow-2xs' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    4 Tuần qua
                  </button>
                  <button
                    type="button"
                    onClick={() => setTimePeriod('month')}
                    className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                      timePeriod === 'month' ? 'bg-white dark:bg-slate-900 text-[#1E3A8A] shadow-2xs' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    6 Tháng qua
                  </button>
                </div>
              </div>

              {/* Day View */}
              {timePeriod === 'day' && (
                <div>
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-2">
                    <span>Thời lượng bài làm đã ghi nhận từng ngày</span>
                    <span className="font-bold text-slate-700 dark:text-slate-300">
                      Tổng 7 ngày: {(timeBreakdown.by_day || []).reduce((acc: number, d: any) => acc + (d.minutes || 0), 0)} phút
                    </span>
                  </div>
                  <div className="h-44 flex items-end justify-between gap-2 pt-2 px-2 border-b border-slate-100">
                    {((timeBreakdown.by_day && timeBreakdown.by_day.length > 0) ? timeBreakdown.by_day : (stats?.study_time_week || [])).map((d: any, idx: number) => {
                      const maxMin = 90;
                      const heightPct = Math.min(100, Math.round(((d.minutes || 0) / maxMin) * 100));
                      const reachedGoal = (d.minutes || 0) >= 45;
                      return (
                        <div key={idx} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                          <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 tabular-nums">{d.minutes || 0}p</span>
                          <div className="w-full bg-slate-100 rounded-t-lg overflow-hidden flex flex-col justify-end" style={{ height: '70%' }}>
                            <div
                              className={`w-full rounded-t-lg transition-all duration-500 ${
                                reachedGoal ? 'bg-emerald-500' : 'bg-blue-500'
                              }`}
                              style={{ height: `${heightPct}%` }}
                            />
                          </div>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-full">{d.day || d.date}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Week View */}
              {timePeriod === 'week' && (
                <div>
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-2">
                    <span>Tổng thời gian học theo tuần</span>
                    <span className="font-bold text-slate-700 dark:text-slate-300">
                      Tổng 4 tuần: {Math.round(((timeBreakdown.by_week || []).reduce((acc: number, w: any) => acc + (w.minutes || 0), 0) / 60) * 10) / 10} giờ
                    </span>
                  </div>
                  <div className="h-44 flex items-end justify-between gap-4 pt-2 px-4 border-b border-slate-100">
                    {(timeBreakdown.by_week || []).map((w: any, idx: number) => {
                      const maxMin = 300;
                      const heightPct = Math.min(100, Math.round(((w.minutes || 0) / maxMin) * 100));
                      return (
                        <div key={idx} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                          <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 tabular-nums">{w.hours || 0}h ({w.questions_count || 0} câu)</span>
                          <div className="w-full bg-slate-100 rounded-t-lg overflow-hidden flex flex-col justify-end" style={{ height: '70%' }}>
                            <div
                              className="w-full rounded-t-lg bg-indigo-500 transition-all duration-500"
                              style={{ height: `${heightPct}%` }}
                            />
                          </div>
                          <span className="text-[11px] text-slate-700 dark:text-slate-300 font-semibold">{w.week_label}</span>
                          <span className="text-[10px] text-slate-400">{w.period}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Month View */}
              {timePeriod === 'month' && (
                <div>
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-2">
                    <span>Tổng giờ học và số câu hỏi tích lũy theo tháng</span>
                    <span className="font-bold text-slate-700 dark:text-slate-300">
                      Tổng 6 tháng: {Math.round((timeBreakdown.by_month || []).reduce((acc: number, m: any) => acc + (m.hours || 0), 0) * 10) / 10} giờ
                    </span>
                  </div>
                  <div className="h-44 flex items-end justify-between gap-3 pt-2 px-2 border-b border-slate-100">
                    {(timeBreakdown.by_month || []).map((m: any, idx: number) => {
                      const maxHours = 30;
                      const heightPct = Math.min(100, Math.round(((m.hours || 0) / maxHours) * 100));
                      return (
                        <div key={idx} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                          <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 tabular-nums">{m.hours || 0}h</span>
                          <div className="w-full bg-slate-100 rounded-t-lg overflow-hidden flex flex-col justify-end" style={{ height: '70%' }}>
                            <div
                              className="w-full rounded-t-lg bg-emerald-600 transition-all duration-500"
                              style={{ height: `${heightPct}%` }}
                            />
                          </div>
                          <span className="text-[11px] text-slate-700 dark:text-slate-300 font-medium">{m.month_label}</span>
                          <span className="text-[10px] text-slate-400">{m.questions_count || 0} câu</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <section className="rounded-xl p-6 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 dark:text-slate-100 space-y-4">
              <h2 className="font-bold">Báo cáo hoạt động 7 ngày</h2>
              {weeklyReport ? <>
                <p>{weeklyReport.period}</p><p>{weeklyReport.ai_summary}</p>
                <ul>{(weeklyReport.actionable_recommendations || []).map((line: string) => <li key={line}>{line}</li>)}</ul>
              </> : <p>Chưa tải được báo cáo tuần.</p>}
            </section>
          </div>

          <div className="lg:col-span-5">
            <LearningInsights onNavigate={onNavigate} />
          </div>
        </div>
        </>}
      </div>
    </div>
  );
};
