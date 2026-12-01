import React, { useState, useEffect, useRef } from 'react';
import { useReportPageLoading } from '../context/PageLoadingContext';
import {
  BookOpen,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  Trophy,
  Target,
  RotateCcw,
  Sparkles,
  Loader2
} from 'lucide-react';
import { api } from '../services/api';
import { CustomAudioPlayer } from '../components/common/CustomAudioPlayer';
import { QuestionImage } from '../components/QuestionImage';
import { useAuth } from '../context/AuthContext';

interface QuickPlacementTestPageProps {
  onNavigate: (path: string) => void;
  onFocusModeChange?: (active: boolean) => void;
}

export const QuickPlacementTestPage: React.FC<QuickPlacementTestPageProps> = ({ onNavigate, onFocusModeChange }) => {
  const { refreshMe } = useAuth();

  const [questions, setQuestions] = useState<any[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState<boolean>(true);
  useReportPageLoading('quick-placement', isLoading);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [testResult, setTestResult] = useState<any | null>(null);

  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const fetchQuickQuestions = async () => {
    setLoadError(null);
    setIsLoading(true);
    try {
      const res = await api.getQuickPlacementQuestions();
      if (res && res.questions && res.questions.length > 0) {
        setQuestions(res.questions);
      } else {
        setLoadError('Chưa tải được bộ câu hỏi đánh giá. Vui lòng thử lại.');
      }
    } catch (err) {
      console.error('Failed to load placement questions:', err);
      setLoadError('Không thể kết nối máy chủ để tải bài kiểm tra. Vui lòng kiểm tra mạng và thử lại.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void fetchQuickQuestions();
  }, []);

  useEffect(() => {
    onFocusModeChange?.(!testResult);
    return () => {
      onFocusModeChange?.(false);
    };
  }, [testResult, onFocusModeChange]);

  const currentQ = questions[currentIndex] || null;
  const currentKey = currentQ?.id || String(currentQ?.question_number || currentIndex + 1);
  const totalQuestions = questions.length || 12;
  const progressPct = Math.round(((currentIndex + 1) / totalQuestions) * 100);
  const answeredCount = Object.keys(answers).length;

  const currentOptions = React.useMemo<Record<string, string>>(() => {
    if (!currentQ) return {};
    if (currentQ.part === 1) {
      return { A: '(A)', B: '(B)', C: '(C)', D: '(D)' };
    }
    if (currentQ.part === 2) {
      return { A: '(A)', B: '(B)', C: '(C)' };
    }
    if (currentQ.options && typeof currentQ.options === 'object' && Object.keys(currentQ.options).length > 0) {
      return currentQ.options;
    }
    const opts: Record<string, string> = {};
    if (currentQ.option_a) opts.A = currentQ.option_a;
    if (currentQ.option_b) opts.B = currentQ.option_b;
    if (currentQ.option_c) opts.C = currentQ.option_c;
    if (currentQ.option_d) opts.D = currentQ.option_d;
    if (Object.keys(opts).length === 0) {
      if (currentQ.part === 2) {
        return { A: '(A)', B: '(B)', C: '(C)' };
      }
      return { A: '(A)', B: '(B)', C: '(C)', D: '(D)' };
    }
    return opts;
  }, [currentQ]);

  const handleSelectOption = (optKey: string) => {
    if (!currentQ) return;
    setAnswers((prev) => ({
      ...prev,
      [currentKey]: optKey,
    }));
  };

  const submittingForm = useRef(false);
  const handleNextOrSubmit = async () => {
    if (submittingForm.current) return;
    if (currentIndex < questions.length - 1) {
      setCurrentIndex((prev) => prev + 1);
    } else {
      // Last question: submit diagnosis cleanly without silently discarding answers on failure
      submittingForm.current = true;
      setIsSubmitting(true);
      setSubmitError(null);
      try {
        const res = await api.submitPlacementAnswers({
          answers: answers,
          test_type: 'quick',
        });
        await refreshMe();
        if (res && res.result) {
          setTestResult(res.result);
        } else {
          setSubmitError('Máy chủ không trả về kết quả phân tích. Đáp án của bạn vẫn được giữ nguyên, vui lòng bấm nộp lại.');
        }
      } catch (err: any) {
        console.warn('Placement submit error:', err);
        setSubmitError(err?.message || 'Lỗi kết nối khi nộp bài. Đáp án của bạn vẫn được giữ nguyên — hãy bấm Thử nộp lại.');
      } finally {
        submittingForm.current = false;
        setIsSubmitting(false);
      }
    }
  };

  const handleRetake = () => {
    setTestResult(null);
    setCurrentIndex(0);
    setAnswers({});
  };

  if (isLoading) {
    return (
      <div data-testid="quick-placement-skeleton" className="min-h-[70vh] bg-[#FAF9F5] dark:bg-[#0B1120] px-4 py-8 animate-pulse">
        <div className="max-w-3xl mx-auto space-y-5">
          <div className="h-8 w-56 rounded-lg bg-stone-200 dark:bg-slate-800" />
          <div className="h-2.5 w-full rounded-full bg-stone-200 dark:bg-slate-800" />
          <div className="h-72 rounded-xl bg-white dark:bg-[#131C31] border border-[#E7E5E4] dark:border-slate-800" />
        </div>
      </div>
    );
  }

  if (loadError || !questions.length) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center bg-[#F8FAFD] px-4">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 text-center space-y-4 shadow-sm">
          <p className="text-sm font-bold text-slate-800">Không thể tải đề kiểm tra năng lực</p>
          <p className="text-xs text-slate-500" role="alert">
            {loadError || 'Hiện chưa có câu hỏi kiểm tra khả dụng. Vui lòng thử lại.'}
          </p>
          <div className="flex items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => void fetchQuickQuestions()}
              className="px-4 py-2 rounded-lg bg-[#1E3A8A] text-white hover:bg-[#172554] font-bold text-xs transition-colors cursor-pointer"
            >
              Thử tải lại
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/dashboard')}
              className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 font-bold text-xs transition-colors cursor-pointer"
            >
              Quay lại tổng quan
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Diagnostic Result Screen (Step 3: Lộ trình cá nhân)
  if (testResult) {
    const estScore = testResult.estimated_score || 500;
    const listeningScore = testResult.listening_score || Math.round(estScore * 0.52);
    const readingScore = testResult.reading_score || (estScore - listeningScore);
    const weakAreas = Array.isArray(testResult.weak_areas) ? testResult.weak_areas : [];
    const strengths = Array.isArray(testResult.strengths) ? testResult.strengths : [];

    return (
      <div className="min-h-screen bg-[#F8FAFD] py-8 px-4 sm:px-6 lg:px-8 font-sans">
        <div className="max-w-4xl mx-auto space-y-6">
          {/* Header */}
          <div>
            <div className="text-[11px] font-bold text-slate-400 tracking-wider uppercase mb-1">
              TRANG CHỦ / ĐÁNH GIÁ NĂNG LỰC TOEIC / KẾT QUẢ
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight flex items-center gap-2.5">
              <span className="text-emerald-600">🎉</span> Kết quả đánh giá năng lực khởi đầu
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              Dựa trên 12 câu kiểm tra nhanh, hệ thống AI đã thiết lập hồ sơ năng lực và lộ trình cá nhân hóa cho bạn.
            </p>
          </div>

          {/* Stepper (Finished) */}
          <div className="flex items-center gap-2 sm:gap-3 text-xs font-semibold text-slate-400">
            <span className="flex items-center gap-1.5 text-emerald-600 font-bold">
              <span className="w-5 h-5 rounded-md bg-emerald-100 flex items-center justify-center text-[10px]">✓</span>
              Khảo sát
            </span>
            <span className="w-8 h-px bg-emerald-300" />
            <span className="flex items-center gap-1.5 text-emerald-600 font-bold">
              <span className="w-5 h-5 rounded-md bg-emerald-100 flex items-center justify-center text-[10px]">✓</span>
              Kiểm tra nhanh
            </span>
            <span className="w-8 h-px bg-[#1E3A8A]" />
            <span className="flex items-center gap-1.5 text-[#1E3A8A] font-bold">
              <span className="w-5 h-5 rounded-md bg-[#1E3A8A] text-white flex items-center justify-center text-[10px]">3</span>
              Lộ trình cá nhân
            </span>
          </div>

          {/* Score Card Banner */}
          <div className="bg-white rounded-xl border border-slate-200/90 p-6 sm:p-8 shadow-xs">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
              <div className="md:col-span-5 text-center md:text-left space-y-2">
                <span className="text-xs font-bold text-slate-400 uppercase tracking-wider block">
                  Điểm TOEIC ước tính sơ bộ
                </span>
                <div className="text-4xl sm:text-5xl font-black text-[#1E3A8A] flex items-baseline justify-center md:justify-start gap-2">
                  <span>~{estScore}</span>
                  <span className="text-base sm:text-lg font-bold text-slate-400">/ 990</span>
                </div>
                <div className="flex items-center justify-center md:justify-start gap-3 pt-1 text-xs">
                  <span className="px-2.5 py-1 rounded-md bg-[#EEF2FF] text-[#1E3A8A] font-bold">
                    🎧 Listening: ~{listeningScore}
                  </span>
                  <span className="px-2.5 py-1 rounded-md bg-teal-50 text-[#0F766E] font-bold">
                    📖 Reading: ~{readingScore}
                  </span>
                </div>
              </div>

              <div className="md:col-span-7 p-4 rounded-lg bg-amber-50/90 border border-amber-200 text-xs text-amber-900 space-y-1.5">
                <div className="flex items-center gap-1.5 font-bold text-amber-800">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>Lưu ý quan trọng về điểm ước tính:</span>
                </div>
                <p className="leading-relaxed">
                  Kết quả từ bài kiểm tra ngắn (12 câu) chỉ có giá trị <strong>ước lượng sơ bộ</strong> và giúp AI gợi ý bài học ban đầu. Đây không phải điểm thi TOEIC chính thức từ IIG/ETS. Để có dự đoán chuẩn xác 99%, bạn nên làm bài <strong>Thi thử Full Test 200 câu</strong> trên hệ thống.
                </p>
              </div>
            </div>
          </div>

          {/* Breakdown & Recommendations Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Điểm mạnh */}
            <div className="bg-white rounded-xl border border-slate-200/90 p-6 shadow-xs space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-emerald-800">
                <Trophy className="w-4 h-4 text-emerald-600" />
                <span>Điểm mạnh ghi nhận</span>
              </div>
              <ul className="space-y-2 text-xs text-slate-600">
                {strengths.length > 0 ? (
                  strengths.map((s: string, idx: number) => (
                    <li key={idx} className="flex items-start gap-2 p-2.5 rounded-xl bg-emerald-50/60 border border-emerald-100">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{s}</span>
                    </li>
                  ))
                ) : (
                  <li className="flex items-start gap-2 p-2.5 rounded-xl bg-emerald-50/60 border border-emerald-100">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                    <span>Nắm được cấu trúc câu cơ bản và nghe nhận diện từ khóa chính.</span>
                  </li>
                )}
              </ul>
            </div>

            {/* Điểm cần khắc phục */}
            <div className="bg-white rounded-xl border border-slate-200/90 p-6 shadow-xs space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-rose-800">
                <Target className="w-4 h-4 text-rose-600" />
                <span>Điểm cần cải thiện</span>
              </div>
              <ul className="space-y-2 text-xs text-slate-600">
                {weakAreas.length > 0 ? (
                  weakAreas.map((w: string, idx: number) => (
                    <li key={idx} className="flex items-start gap-2 p-2.5 rounded-xl bg-rose-50/60 border border-rose-100">
                      <AlertCircle className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
                      <span>{w}</span>
                    </li>
                  ))
                ) : (
                  <li className="flex items-start gap-2 p-2.5 rounded-xl bg-rose-50/60 border border-rose-100">
                    <AlertCircle className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
                    <span>Part 5: Từ loại và giới từ kết hợp; Part 3-4: Nghe hội thoại chi tiết.</span>
                  </li>
                )}
              </ul>
            </div>
          </div>

          {/* AI Roadmap Proposal Card */}
          <div className="bg-gradient-to-br from-blue-900 to-indigo-900 text-white rounded-xl p-6 sm:p-7 shadow-lg space-y-4">
            <div className="flex items-center gap-2 text-blue-200 font-bold text-xs uppercase tracking-wider">
              <Sparkles className="w-4 h-4 text-amber-300" />
              <span>Đề xuất lộ trình AI cá nhân hóa</span>
            </div>
            <div className="space-y-1">
              <h3 className="text-lg sm:text-xl font-black">
                {testResult.ai_summary || `Lộ trình tăng tốc từ ${estScore} lên mục tiêu mong muốn`}
              </h3>
              <p className="text-xs text-blue-100/90 leading-relaxed">
                Hệ thống đã phân phối trọng số các bài tập luyện nghe Part 1-4, ngữ pháp Part 5 và từ vựng thông dụng vào Bảng điều khiển của bạn.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => onNavigate('/dashboard')}
                className="w-full sm:w-auto px-7 py-3 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs sm:text-sm shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>Vào Bảng điều khiển học ngay</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('/learning-path')}
                className="w-full sm:w-auto px-5 py-3 rounded-lg bg-white/10 hover:bg-white/20 text-white font-bold text-xs transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>Xem lộ trình chi tiết</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={handleRetake}
                className="w-full sm:w-auto px-5 py-3 rounded-lg bg-white/10 hover:bg-white/20 text-white font-bold text-xs transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Làm lại bài kiểm tra</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFD] py-8 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Breadcrumb & Title */}
        <div>
          <div className="text-[11px] font-bold text-slate-400 tracking-wider uppercase mb-1">
            TRANG CHỦ / KIỂM TRA NĂNG LỰC TOEIC
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight flex items-center gap-2.5">
            <span className="text-[#1E3A8A]">◎</span> Kiểm tra năng lực TOEIC
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Bài đánh giá ngắn giúp xác định điểm khởi đầu, không phải điểm TOEIC chính thức.
          </p>
        </div>

        {/* Stepper Header (Mockup 03) */}
        <div className="bg-white rounded-xl border border-slate-200/90 p-4 sm:p-5 shadow-xs">
          <div className="flex items-center justify-between max-w-xl mx-auto">
            {/* Step 1: Done */}
            <div className="flex items-center gap-2">
              <span className="w-7 h-7 rounded-md bg-blue-50 text-[#1E3A8A] font-bold text-xs flex items-center justify-center border border-blue-200">
                ✓
              </span>
              <span className="text-xs font-semibold text-slate-500 hidden sm:inline">Khảo sát nhu cầu</span>
            </div>

            <div className="flex-1 h-0.5 bg-[#1E3A8A] mx-3" />

            {/* Step 2: Curr */}
            <div className="flex items-center gap-2">
              <span className="w-7 h-7 rounded-md bg-[#1E3A8A] text-white font-bold text-xs flex items-center justify-center shadow-xs">
                2
              </span>
              <span className="text-xs font-bold text-[#1E3A8A] hidden sm:inline">Kiểm tra năng lực</span>
            </div>

            <div className="flex-1 h-0.5 bg-slate-200 mx-3" />

            {/* Step 3: Next */}
            <div className="flex items-center gap-2">
              <span className="w-7 h-7 rounded-md border border-slate-300 text-slate-400 font-bold text-xs flex items-center justify-center bg-slate-50">
                3
              </span>
              <span className="text-xs font-semibold text-slate-400 hidden sm:inline">Lộ trình cá nhân</span>
            </div>
          </div>
        </div>

        {/* 2-Column Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Question Area */}
          <div className="lg:col-span-8 bg-white rounded-xl border border-slate-200/90 p-6 sm:p-7 shadow-xs space-y-6">
            <div className="flex items-center justify-between">
              <span className="px-3 py-1 rounded-md bg-blue-50 text-blue-700 text-xs font-bold">
                {currentQ?.part ? `Part ${currentQ.part}` : 'Reading · Part 5'}
              </span>
              <span className="text-xs font-bold text-slate-500">
                Câu {currentIndex + 1}/{totalQuestions}
              </span>
            </div>

            {/* Progress Bar */}
            <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#0F766E] rounded-full transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            {/* Question Image if Part 1 */}
            {currentQ?.image_url && (
              <QuestionImage
                src={currentQ.image_url}
                alt="Part 1 Photograph"
                part={currentQ.part || 1}
                questionNumber={currentQ.question_number || currentIndex + 1}
                maxHeight="max-h-72"
              />
            )}

            {/* Audio player if listening */}
            {currentQ?.audio_url && (
              <div className="p-2 bg-slate-50 rounded-lg border border-slate-200">
                <CustomAudioPlayer src={currentQ.audio_url} compact className="w-full" />
              </div>
            )}

            {/* Passage text if reading part 6/7 */}
            {currentQ?.passage_text && (
              <div className="p-4 bg-slate-50/80 rounded-lg border border-slate-200 text-xs text-slate-800 leading-relaxed max-h-60 overflow-y-auto whitespace-pre-line">
                {currentQ.passage_text}
              </div>
            )}

            {/* Question Text */}
            <h2 className="text-base sm:text-lg font-bold text-slate-900 leading-relaxed pt-2">
              {currentQ?.part === 1
                ? 'Nghe 4 phương án và chọn câu miêu tả đúng nhất cho bức tranh.'
                : currentQ?.part === 2
                ? 'Nghe câu hỏi và chọn câu trả lời phù hợp nhất.'
                : currentQ?.question_text || "The company's new policy will ______ all employees starting next Monday."}
            </h2>

            {/* Options */}
            <div className="space-y-3">
              {Object.entries(currentOptions).map(([key, text]: any) => {
                const currentSelected = answers[currentKey] === key;
                return (
                  <div
                    key={key}
                    onClick={() => handleSelectOption(key)}
                    className={`flex items-center gap-3 p-3.5 rounded-lg border transition-all cursor-pointer ${
                      currentSelected
                        ? 'border-[#1E3A8A] bg-blue-50/70 shadow-xs ring-2 ring-blue-500/10'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div
                      className={`w-4 h-4 rounded-md border-2 flex items-center justify-center shrink-0 ${
                        currentSelected ? 'border-[#1E3A8A]' : 'border-slate-300'
                      }`}
                    >
                      {currentSelected && <div className="w-2 h-2 rounded-full bg-[#1E3A8A]" />}
                    </div>
                    <span className="text-xs sm:text-sm font-bold text-slate-800 shrink-0">
                      {key}.
                    </span>
                    <span className="text-xs sm:text-sm font-semibold text-slate-800">
                      {text}
                    </span>
                  </div>
                );
              })}
            </div>

            {submitError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700"
              >
                {submitError}
              </div>
            )}

            {/* Foot Actions */}
            <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => onNavigate('/dashboard')}
                className="px-3.5 sm:px-5 py-2.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 font-bold text-xs transition-colors cursor-pointer"
              >
                Bỏ qua bài kiểm tra
              </button>

              <button
                type="button"
                onClick={handleNextOrSubmit}
                disabled={isSubmitting}
                className="px-4 sm:px-6 py-2.5 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white font-bold text-xs sm:text-sm shadow-md transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isSubmitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <>
                    <span>
                      {submitError
                        ? 'Thử nộp lại'
                        : currentIndex === questions.length - 1
                        ? 'Nộp bài đánh giá'
                        : 'Tiếp tục'}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Right Column: Breakdown & Info */}
          <div className="lg:col-span-4 bg-white rounded-xl border border-slate-200/90 p-6 shadow-xs space-y-4">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-[#1E3A8A]" />
              Bài đánh giá gồm
            </h3>
            <p className="text-xs text-slate-500">
              12 câu chọn lọc từ Listening và Reading chuẩn đề ETS.
            </p>

            <div className="space-y-2.5 pt-1">
              <div className="p-3 rounded-lg border border-slate-100 bg-slate-50/70 flex items-center justify-between text-xs font-semibold text-slate-800">
                <span>🎧 Listening</span>
                <span className="font-bold text-[#1E3A8A] px-2 py-0.5 rounded bg-blue-50">5 câu</span>
              </div>
              <div className="p-3 rounded-lg border border-slate-100 bg-slate-50/70 flex items-center justify-between text-xs font-semibold text-slate-800">
                <span>📖 Reading</span>
                <span className="font-bold text-[#1E3A8A] px-2 py-0.5 rounded bg-blue-50">7 câu</span>
              </div>
            </div>

            <div className="p-3.5 rounded-lg bg-amber-50/80 border border-amber-200 text-[11px] text-amber-900 leading-relaxed font-medium">
              Điểm hiển thị sau bài là ước lượng sơ bộ. Để dự đoán chính xác nhất, bạn có thể làm đề thi thử đầy đủ 200 câu bất cứ lúc nào.
            </div>

            <div className="pt-3 border-t border-slate-100 text-xs text-slate-500">
              <span>Đã hoàn thành: </span>
              <strong className="text-[#1E3A8A] font-bold">{answeredCount}/{totalQuestions} câu</strong>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
