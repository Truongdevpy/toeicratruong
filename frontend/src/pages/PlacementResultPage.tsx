import React, { useEffect, useState } from 'react';
import { useReportPageLoading } from '../context/PageLoadingContext';
import {
  ArrowRight,
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  Layers,
  Headphones,
  BookOpen,
  BarChart3,
  Target,
  Video
} from 'lucide-react';
import { api } from '../services/api';

interface PlacementResultPageProps {
  onNavigate: (path: string) => void;
}

export const PlacementResultPage: React.FC<PlacementResultPageProps> = ({ onNavigate }) => {
  const [result, setResult] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  useReportPageLoading('placement-result', isLoading);

  useEffect(() => {
    const loadResult = async () => {
      try {
        const data = await api.getLatestPlacementResult();
        setResult(data);
      } catch (err) {
        console.error(err);
      } finally {
        setIsLoading(false);
      }
    };
    loadResult();
  }, []);

  if (isLoading) {
    return (
      <div data-testid="placement-result-skeleton" className="min-h-[calc(100vh-4rem)] bg-[#FAF9F5] dark:bg-[#0B1120] px-4 py-8 animate-pulse">
        <div className="max-w-5xl mx-auto space-y-6">
          <div className="h-44 rounded-xl bg-white dark:bg-[#131C31] border border-[#E7E5E4] dark:border-slate-800" />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-32 rounded-xl bg-white dark:bg-[#131C31] border border-[#E7E5E4] dark:border-slate-800" />
            ))}
          </div>
          <div className="h-56 rounded-xl bg-white dark:bg-[#131C31] border border-[#E7E5E4] dark:border-slate-800" />
        </div>
      </div>
    );
  }

  const estimatedScore = result?.estimated_score ?? 10;
  const listeningScore = result?.listening_score ?? 5;
  const readingScore = result?.reading_score ?? 5;
  const skills = result?.skills_pct || {
    listening: 0,
    reading: 0,
    grammar: 0,
    vocabulary: 0,
    speaking: 0,
    writing: 0,
  };
  const strengths = result?.strengths || [];
  const weakAreas = result?.weak_areas || [
    'Part 1 - Quan sát tranh và từ vựng mô tả hành động',
    'Part 2 - Phản xạ nghe câu hỏi ngắn và bẫy phát âm',
    'Part 5 - Nền tảng ngữ pháp cơ bản và từ loại Word Form'
  ];
  const errorPatterns = result?.error_patterns || [];
  const _partAnalysis = result?.part_analysis || {};

  return (
    <div className="min-h-screen bg-[#F8FAFC] py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto space-y-8">
        {/* Top Header & Congratulation */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Đã hoàn thành Đánh giá năng lực
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            HỒ SƠ NĂNG LỰC TIẾNG ANH (ENGLISH PROFILE)
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 max-w-xl mx-auto">
            Dưới đây là kết quả phân tích chuẩn xác từ hệ thống chẩn đoán và khuyến nghị của AI cho lộ trình cá nhân hóa của bạn.
          </p>
        </div>

        {/* Score Summary Card */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 shadow-sm">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-center divide-y md:divide-y-0 md:divide-x divide-slate-100">
            {/* Estimated Total Score */}
            <div className="text-center pb-4 md:pb-0">
              <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                Điểm TOEIC Dự đoán
              </span>
              <div className="text-5xl font-black text-[#1E3A8A] mt-2 tracking-tight">
                {estimatedScore}
              </div>
              <span className="text-xs font-medium text-slate-400 mt-1 block">Thang điểm chuẩn 10 - 990</span>
            </div>

            {/* Listening Breakdown */}
            <div className="text-center py-4 md:py-0">
              <div className="flex items-center justify-center gap-2 text-xs font-bold text-slate-700">
                <Headphones className="w-4 h-4 text-[#1E3A8A]" />
                Listening Score
              </div>
              <div className="text-3xl font-extrabold text-slate-900 mt-1">
                {listeningScore} <span className="text-xs font-normal text-slate-400">/ 495</span>
              </div>
              <span className="text-xs font-semibold text-amber-600 bg-amber-50 px-2 py-0.5 rounded mt-2 inline-block">
                Độ chính xác: {skills.listening}%
              </span>
            </div>

            {/* Reading Breakdown */}
            <div className="text-center pt-4 md:pt-0">
              <div className="flex items-center justify-center gap-2 text-xs font-bold text-slate-700">
                <BookOpen className="w-4 h-4 text-emerald-600" />
                Reading Score
              </div>
              <div className="text-3xl font-extrabold text-slate-900 mt-1">
                {readingScore} <span className="text-xs font-normal text-slate-400">/ 495</span>
              </div>
              <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded mt-2 inline-block">
                Độ chính xác: {skills.reading}%
              </span>
            </div>
          </div>
        </div>

        {/* Skill Percentages & Strengths/Weaknesses Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* 6 Skill Breakdown Bars */}
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#1E3A8A]" />
              Phân tích độ chính xác theo kỹ năng
            </h3>

            <div className="space-y-3.5 pt-1">
              {[
                { name: 'Listening', pct: skills.listening, color: 'bg-[#1E3A8A]' },
                { name: 'Reading', pct: skills.reading, color: 'bg-emerald-600' },
                { name: 'Grammar (Ngữ pháp)', pct: skills.grammar, color: 'bg-indigo-600' },
                { name: 'Vocabulary (Từ vựng)', pct: skills.vocabulary, color: 'bg-amber-500' },
                { name: 'Speaking Foundation', pct: skills.speaking, color: 'bg-slate-500' },
                { name: 'Writing Foundation', pct: skills.writing, color: 'bg-slate-400' },
              ].map((sk, idx) => (
                <div key={idx} className="space-y-1">
                  <div className="flex justify-between items-center text-xs">
                    <span className="font-semibold text-slate-700">{sk.name}</span>
                    <span className="font-bold text-slate-900">{sk.pct}%</span>
                  </div>
                  <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                    <div className={`h-full ${sk.color} rounded-full transition-all duration-500`} style={{ width: `${sk.pct}%` }}></div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Strengths and Weak Areas */}
          <div className="lg:col-span-6 space-y-6">
            {/* Strengths Card */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-3">
              <h3 className="text-sm font-bold text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                Điểm mạnh nổi bật (Strengths)
              </h3>
              <div className="space-y-2">
                {strengths && strengths.length > 0 ? (
                  strengths.map((st: string, idx: number) => (
                    <div key={idx} className="p-3 bg-emerald-50/70 border border-emerald-200/60 rounded-xl text-xs text-emerald-900 font-medium flex items-center gap-2">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 shrink-0"></span>
                      {st}
                    </div>
                  ))
                ) : (
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-500 italic">
                    Chưa ghi nhận điểm mạnh nổi bật (do chưa hoàn thành câu hỏi hoặc chưa có câu đúng). Hệ thống khuyến nghị bắt đầu củng cố kiến thức từ lộ trình cơ bản.
                  </div>
                )}
              </div>
            </div>

            {/* Weak Areas Card */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-3">
              <h3 className="text-sm font-bold text-amber-800 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                Điểm yếu cần ưu tiên cải thiện
              </h3>
              <div className="space-y-2">
                {weakAreas.map((wa: string, idx: number) => (
                  <div key={idx} className="p-3 bg-amber-50/70 border border-amber-200/60 rounded-xl text-xs text-amber-900 font-medium flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-600 shrink-0"></span>
                    {wa}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* AI Diagnostic Analysis & Error Patterns */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 shadow-sm space-y-6">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Sparkles className="w-4 h-4 text-[#1E3A8A]" />
            Chẩn đoán mô thức lỗi sai & Khuyến nghị điều chỉnh lộ trình
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {errorPatterns.map((ep: any, idx: number) => (
              <div key={idx} className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900">{ep.category}</span>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                    ep.severity === 'Cao' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800'
                  }`}>
                    Mức độ: {ep.severity}
                  </span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">{ep.description}</p>
                <div className="pt-2 border-t border-slate-200 text-[11px] text-blue-700 font-medium">
                  💡 {ep.recommendation}
                </div>
              </div>
            ))}
          </div>

          {/* AI Conclusion Box */}
          <div className="p-4 bg-blue-50/80 border border-blue-200/80 rounded-lg text-xs text-blue-900 leading-relaxed flex items-start gap-3">
            <Target className="w-5 h-5 text-[#1E3A8A] shrink-0 mt-0.5" />
            <div>
              <strong>Kết luận của Trợ lý AI:</strong> {result?.ai_summary || 'Hệ thống đã nhận diện được các phần điểm còn thiếu và đã thiết lập lộ trình thích ứng riêng cho bạn.'}
            </div>
          </div>


          {/* Recommended Video Lessons based on weak points */}
          <div className="p-6 bg-linear-to-br from-indigo-50/70 via-blue-50/50 to-white border border-blue-200/80 rounded-xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Video className="w-4 h-4 text-[#1E3A8A]" />
                Kho video bài giảng trọng tâm bổ trợ theo điểm yếu
              </div>
              <button
                type="button"
                onClick={() => onNavigate('/videos')}
                className="text-xs font-bold text-[#1E3A8A] hover:text-[#172554] flex items-center gap-1 cursor-pointer"
              >
                Xem tất cả video bài giảng
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {[
                {
                  title: 'Chiến thuật giải trọn cụm 3 câu Part 3 & Part 4',
                  part: 'Part 3-4',
                  tag: 'Listening Cluster',
                  duration: '27:30',
                },
                {
                  title: 'Part 6 Text Completion: Kỹ năng bắt mạch bài văn',
                  part: 'Part 6',
                  tag: 'Reading Điền từ',
                  duration: '29:45',
                },
                {
                  title: 'Bí kíp đọc hiểu Part 7 & kỹ năng Skimming / Scanning',
                  part: 'Part 7',
                  tag: 'Reading Passage',
                  duration: '31:20',
                },
              ].map((v, idx) => (
                <div
                  key={idx}
                  onClick={() => onNavigate('/videos')}
                  className="p-3.5 bg-white border border-slate-200/90 rounded-lg shadow-2xs hover:shadow-sm hover:border-blue-400 transition-all cursor-pointer group flex flex-col justify-between"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-100">
                        {v.part}
                      </span>
                      <span className="text-[10px] text-slate-400 font-medium">{v.duration}</span>
                    </div>
                    <h4 className="text-xs font-bold text-slate-900 group-hover:text-[#1E3A8A] transition-colors line-clamp-2">
                      {v.title}
                    </h4>
                  </div>
                  <div className="pt-2 mt-2 border-t border-slate-100 text-[11px] font-semibold text-[#1E3A8A] flex items-center gap-1">
                    <span>Xem bài giảng</span>
                    <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Action CTA */}
          <div className="pt-4 flex flex-col sm:flex-row items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => onNavigate('/placement-test')}
              className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Làm lại bài đánh giá
            </button>

            <button
              type="button"
              onClick={() => onNavigate('/learning-path')}
              className="w-full sm:w-auto px-7 py-3.5 bg-[#1E3A8A] hover:bg-[#172554] text-white font-bold text-xs rounded-lg shadow-md shadow-blue-500/20 transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <Layers className="w-4 h-4" />
              Khám phá Lộ trình dành riêng cho bạn
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
