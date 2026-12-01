import { useAuth } from '../context/AuthContext';
import { useReportPageLoading } from '../context/PageLoadingContext';
import { AuthRequiredGate } from '../components/AuthRequiredGate';
import React, { useState } from 'react';
import {
  Layers,
  CheckCircle2,
  Lock,
  Play,
  ArrowRight,
  Sparkles,
  RefreshCw,
  TrendingUp,
  X
} from 'lucide-react';
import { api } from '../services/api';
import { LearningPath, LearningNode } from '../types';
import { PageErrorState } from '../components/PageRequestState';
import { useLearnerResource } from '../hooks/useLearnerResource';

interface LearningPathPageProps {
  onNavigate: (path: string) => void;
}

export const LearningPathPage: React.FC<LearningPathPageProps> = ({ onNavigate }) => {
  const { user, learnerDataVersion } = useAuth();
  const cacheKey = user?.id ? `learning-path:${user.id}` : '';
  const { data: pathData, isLoading, hasError: loadError, reload: loadPath } =
    useLearnerResource<LearningPath>(cacheKey, api.getLearningPath, learnerDataVersion);
  const [selectedNode, setSelectedNode] = useState<LearningNode | null>(null);
  useReportPageLoading('learning-path', Boolean(user) && isLoading && !pathData);
  const [isAdapting, setIsAdapting] = useState(false);
  const [aiCoach, setAiCoach] = useState<any>(null);
  const [aiCoachLoading, setAiCoachLoading] = useState(false);

  const handleLoadAiCoach = async (forceRefresh = false) => {
    if (aiCoachLoading) return;
    setAiCoachLoading(true);
    try {
      const res = await api.getLearningPathAICoach(forceRefresh);
      setAiCoach(res);
    } catch {
      // ignore
    } finally {
      setAiCoachLoading(false);
    }
  };

  const handleRecalculate = async () => {
    setIsAdapting(true);
    try {
      await api.recalculateLearningPath();
      await loadPath();
    } catch (err) {
      console.error(err);
    } finally {
      setIsAdapting(false);
    }
  };

  if (!user) {
    return (
      <AuthRequiredGate
        featureName="Lộ trình học thích ứng AI"
        featureDesc="Kế hoạch học tập cá nhân hóa dựa trên band điểm đầu vào và mục tiêu điểm ra trường."
        onNavigate={onNavigate}
      />
    );
  }

  if (loadError && !pathData && !isLoading) {
    return <PageErrorState title="Không tải được lộ trình" message="Lộ trình cá nhân hóa chưa sẵn sàng. Kiểm tra kết nối rồi thử tải lại." onRetry={() => void loadPath()} />;
  }

  const isSectionLoading = isLoading && !pathData;
  const weights = pathData?.adaptive_weights || {
    grammar: 35,
    listening: 30,
    reading: 20,
    vocabulary: 15,
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto space-y-8">
        {/* Header Summary Card */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 shadow-sm">
          {isSectionLoading ? (
            <div className="space-y-6 animate-pulse">
              <div data-testid="lp-summary-skeleton" className="flex flex-col md:flex-row md:items-center justify-between gap-6 pb-6 border-b border-slate-100">
                <div className="space-y-2.5">
                  <div className="h-5 w-40 rounded-md bg-slate-200" />
                  <div className="h-8 w-72 rounded-xl bg-slate-200" />
                  <div className="h-4 w-56 rounded bg-slate-100" />
                </div>
                <div className="h-16 w-48 rounded-lg bg-slate-100" />
              </div>
              <div data-testid="lp-weights-skeleton" className="space-y-4">
                <div className="h-4 w-52 rounded bg-slate-200" />
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {[1, 2, 3, 4].map((i) => (
                    <div key={i} className="h-20 rounded-xl bg-slate-100" />
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 pb-6 border-b border-slate-100">
                <div>
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-md bg-blue-50 text-blue-700 text-xs font-bold mb-2">
                    <Layers className="w-3.5 h-3.5" />
                    Lộ trình dành riêng cho bạn
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
                    {pathData?.title}
                  </h1>
                  <p className="text-xs text-slate-500 mt-1">
                    Ước tính thời gian: <strong>{pathData?.estimated_weeks} tuần</strong> (Khoảng 45 phút học/ngày)
                  </p>
                </div>

                {/* Current vs Target Score Badge */}
                <div className="flex items-center gap-4 bg-slate-50 p-4 rounded-lg border border-slate-200 shrink-0">
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Hiện tại</span>
                    <span className="text-2xl font-black text-slate-800 tabular-nums">{pathData?.current_score}</span>
                  </div>
                  <ArrowRight className="w-5 h-5 text-slate-300" />
                  <div>
                    <span className="text-[10px] font-bold text-[#1E3A8A] uppercase tracking-wider block">Mục tiêu</span>
                    <span className="text-2xl font-black text-[#1E3A8A] tabular-nums">{pathData?.target_score}</span>
                  </div>
                </div>
              </div>

              {/* Dynamic Personalization Indicator (PRD Section 17) */}
              <div className="pt-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold text-slate-800 flex items-center gap-1.5 uppercase tracking-wider">
                      <Sparkles className="w-4 h-4 text-[#1E3A8A]" />
                      Phân bổ trọng số thông minh
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">{pathData?.adaptation_reason}</p>
                  </div>

                  <button
                    type="button"
                    disabled={isAdapting}
                    onClick={handleRecalculate}
                    className="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isAdapting ? 'animate-spin' : ''}`} />
                    Tối ưu lại theo bài tập mới
                  </button>
                </div>

                {/* Weight Pill Bars */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {[
                    { label: 'Ngữ pháp & Word Form', weight: weights.grammar || 35, color: 'text-indigo-700 bg-indigo-50 border-indigo-200' },
                    { label: 'Listening Part 1-4', weight: weights.listening || 30, color: 'text-blue-700 bg-blue-50 border-blue-200' },
                    { label: 'Reading Part 5-7', weight: weights.reading || 20, color: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
                    { label: 'Từ vựng cốt lõi', weight: weights.vocabulary || 15, color: 'text-amber-700 bg-amber-50 border-amber-200' },
                  ].map((w, idx) => (
                    <div key={idx} className={`p-3 rounded-xl border ${w.color} flex flex-col justify-between`}>
                      <span className="text-[11px] font-semibold">{w.label}</span>
                      <span className="text-lg font-black mt-1">{w.weight}%</span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        {/* AI Sprint / Foundation Coach Card */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-5 sm:p-6 shadow-xs space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-xs font-bold uppercase tracking-wider text-[#0F766E] dark:text-teal-300 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4" />
                <span>Cố vấn AI chiến thuật hôm nay</span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Đọc mục tiêu điểm, lịch thi và độ chính xác gần đây để gợi ý chế độ Nước rút hoặc Xây nền.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleLoadAiCoach(Boolean(aiCoach))}
              disabled={aiCoachLoading}
              className="px-4 py-2 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 disabled:opacity-50"
            >
              <Sparkles className={`w-3.5 h-3.5 ${aiCoachLoading ? 'animate-spin' : ''}`} />
              <span>{aiCoachLoading ? 'Đang lập chiến thuật...' : aiCoach ? 'Cập nhật chiến thuật AI' : 'Xem chiến thuật AI hôm nay'}</span>
            </button>
          </div>

          {aiCoach && (
            <div className={`p-4 rounded-xl border space-y-2.5 text-xs ${
              aiCoach.ai_used === false
                ? 'bg-amber-50/60 dark:bg-amber-950/20 border-amber-200 dark:border-amber-800'
                : 'bg-teal-50/60 dark:bg-teal-950/30 border-teal-200 dark:border-teal-800'
            }`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-md bg-[#0F766E] text-white font-bold text-[11px]">
                    Chế độ: {aiCoach.mode_label}
                  </span>
                  <span className="font-bold text-slate-900 dark:text-white">{aiCoach.headline_vi}</span>
                </div>
                <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                  aiCoach.ai_used !== false
                    ? 'bg-teal-100/70 border-teal-200 text-teal-800'
                    : 'bg-amber-100/80 border-amber-200 text-amber-800'
                }`}>
                  {aiCoach.ai_used !== false
                    ? `${aiCoach.provider || 'AI'} • ${aiCoach.model || 'AI'}`
                    : 'Chế độ dự phòng (AI Pool chưa khả dụng)'}
                </span>
              </div>
              {aiCoach.ai_used === false && aiCoach.fallback_reason && (
                <p className="text-[11px] text-amber-700 dark:text-amber-300">{aiCoach.fallback_reason}</p>
              )}
              <p className="text-slate-700 dark:text-slate-200 leading-relaxed">{aiCoach.today_reason_vi}</p>
              {Array.isArray(aiCoach.priority_steps) && aiCoach.priority_steps.length > 0 && (
                <ul className="list-disc pl-4 space-y-1 text-slate-700 dark:text-slate-300">
                  {aiCoach.priority_steps.map((step: string, idx: number) => (
                    <li key={idx}>{step}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* Milestone Roadmap Nodes Timeline */}
        <div className="space-y-4">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-[#1E3A8A]" />
            Các chặng học tập theo trình tự
          </h2>

          <div className="space-y-4">
            {isSectionLoading ? (
              <div data-testid="lp-nodes-skeleton" className="space-y-4 animate-pulse">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="bg-white border border-slate-200 rounded-xl p-5 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-4 flex-1">
                      <div className="w-10 h-10 rounded-full bg-slate-200 shrink-0" />
                      <div className="space-y-2 flex-1">
                        <div className="h-4 w-56 bg-slate-200 rounded" />
                        <div className="h-3 w-80 max-w-full bg-slate-100 rounded" />
                      </div>
                    </div>
                    <div className="h-4 w-20 bg-slate-200 rounded shrink-0" />
                  </div>
                ))}
              </div>
            ) : (
              (Array.isArray(pathData?.nodes) ? pathData.nodes : []).map((node, idx) => {
              const isCompleted = node.status === 'completed';
              const isInProgress = node.status === 'in_progress';

              return (
                <div
                  key={node.id}
                  onClick={() => setSelectedNode(node)}
                  className={`p-5 rounded-xl border-2 transition-all cursor-pointer flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 ${
                    isInProgress
                      ? 'bg-white border-[#1E3A8A] shadow-md ring-2 ring-blue-500/10'
                      : isCompleted
                      ? 'bg-white border-emerald-200/90 hover:border-emerald-400'
                      : 'bg-slate-50/70 border-slate-200/70 opacity-80'
                  }`}
                >
                  <div className="flex items-start gap-3.5">
                    {/* Status Icon */}
                    <div
                      className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                        isCompleted
                          ? 'bg-emerald-100 text-emerald-700'
                          : isInProgress
                          ? 'bg-[#1E3A8A] text-white shadow-xs'
                          : 'bg-slate-200 text-slate-400'
                      }`}
                    >
                      {isCompleted ? (
                        <CheckCircle2 className="w-5 h-5" />
                      ) : isInProgress ? (
                        <Play className="w-5 h-5 ml-0.5 fill-current" />
                      ) : (
                        <Lock className="w-4 h-4" />
                      )}
                    </div>

                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-bold text-slate-400 uppercase">
                          Mốc {idx + 1} • {node.skill}
                        </span>
                        {node.target_score_checkpoint && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">
                            Checkpoint {node.target_score_checkpoint}đ
                          </span>
                        )}
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 mt-0.5">{node.title}</h3>
                      <p className="text-xs text-slate-500 mt-1 max-w-xl leading-relaxed">{node.description}</p>
                    </div>
                  </div>

                  {/* Progress & Estimated Hours */}
                  <div className="flex items-center gap-4 w-full sm:w-auto justify-between sm:justify-end shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                    <div className="text-right">
                      <span className="text-xs font-bold text-slate-800 tabular-nums">{node.progress_pct}%</span>
                      <span className="text-[11px] text-slate-400 block">{node.estimated_hours} giờ học</span>
                    </div>
                    <div className="w-20 h-2 bg-slate-100 rounded-full overflow-hidden shrink-0">
                      <div
                        className={`h-full rounded-full ${
                          isCompleted ? 'bg-[#0F766E]' : 'bg-[#0F766E]'
                        }`}
                        style={{ width: `${node.progress_pct}%` }}
                      ></div>
                    </div>
                    <button
                      type="button"
                      className="p-1 text-slate-400 hover:text-[#1E3A8A] transition-colors"
                    >
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })
            )}
          </div>
        </div>
      </div>

      {/* Node Detail Modal / Drawer */}
      {selectedNode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="bg-white rounded-xl p-6 sm:p-8 max-w-lg w-full border border-slate-200 shadow-2xl space-y-5 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-[11px] font-bold text-[#1E3A8A] uppercase tracking-wider">
                  Chi tiết chuyên đề • {selectedNode.skill}
                </span>
                <h3 className="text-lg font-bold text-slate-900 mt-0.5">{selectedNode.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedNode(null)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">{selectedNode.description}</p>

            <div className="grid grid-cols-2 gap-3 p-3.5 bg-slate-50 rounded-lg border border-slate-100 text-xs">
              <div>
                <span className="text-slate-400 font-medium block">Số bài học / bài tập:</span>
                <span className="font-bold text-slate-800">{selectedNode.completed_lessons} / {selectedNode.lessons_count} đã học</span>
              </div>
              <div>
                <span className="text-slate-400 font-medium block">Thời gian ước lượng:</span>
                <span className="font-bold text-slate-800">{selectedNode.estimated_hours} giờ</span>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-bold text-slate-800">Nội dung bài học tiêu biểu:</div>
              <ul className="text-xs text-slate-600 space-y-1.5 list-disc pl-4">
                <li>Quy tắc nhận diện nhanh từ loại và bẫy đuôi -al, -ive</li>
                <li>Luyện tập 30 câu trắc nghiệm thực chiến trích từ đề Crack TOEIC</li>
                <li>Giải thích chi tiết lỗi sai và lưu từ vựng vào Flashcards</li>
              </ul>
            </div>

            <div className="pt-2 flex items-center gap-3">
              <button
                type="button"
                onClick={() => setSelectedNode(null)}
                className="flex-1 py-2.5 rounded-lg border border-slate-200 text-slate-700 font-semibold text-xs hover:bg-slate-50 transition-colors"
              >
                Đóng
              </button>

              <button
                type="button"
                onClick={() => {
                  const s = selectedNode.skill.toLowerCase();
                  setSelectedNode(null);
                  if (s.includes('listening')) onNavigate('/practice/listening');
                  else if (s.includes('reading')) onNavigate('/practice/reading');
                  else if (s.includes('vocabulary')) onNavigate('/practice/vocabulary');
                  else if (s.includes('grammar')) onNavigate('/practice/grammar');
                  else onNavigate('/mock-tests');
                }}
                className="flex-1 py-2.5 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white font-bold text-xs shadow-md shadow-blue-500/20 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                Bắt đầu học ngay
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
