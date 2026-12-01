import React, { useState, useEffect, useRef } from 'react';
import {
  Sparkles,
  ArrowRight,
  Shield,
  Loader2,
  UsersRound,
  GraduationCap,
  Users,
  CircleEllipsis,
} from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { SocialShareLinks } from '../components/SocialShareLinks';
import { siFacebook, siGoogle, siTiktok, siYoutube } from 'simple-icons';

type OnboardingSurveyAnswers = {
  source: string;
  purpose: string;
  target_score: number;
  current_level?: string;
  exam_timeline: string;
  daily_minutes: number;
  weakest_skills: string[];
};

interface OnboardingSurveyPageProps {
  onNavigate: (path: string) => void;
}

const surveyOptionClass = (selected: boolean) =>
  `p-3 rounded-lg text-sm font-semibold text-left border transition-colors cursor-pointer ${
    selected
      ? 'border-[#1E3A8A] bg-blue-50 text-blue-800 dark:border-indigo-400 dark:bg-indigo-950 dark:text-indigo-200'
      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
  }`;

type SourceIcon = {
  path?: string;
  hex?: string;
  Icon?: React.ComponentType<React.SVGProps<SVGSVGElement>>;
  testId: string;
};

const SOURCE_ICONS: Record<string, SourceIcon> = {
  TikTok: { path: siTiktok.path, hex: siTiktok.hex, testId: 'survey-source-icon-tiktok' },
  Facebook: { path: siFacebook.path, hex: siFacebook.hex, testId: 'survey-source-icon-facebook' },
  YouTube: { path: siYoutube.path, hex: siYoutube.hex, testId: 'survey-source-icon-youtube' },
  'Google tìm kiếm': { path: siGoogle.path, hex: siGoogle.hex, testId: 'survey-source-icon-google' },
  'Bạn bè / Người quen': { Icon: UsersRound, testId: 'survey-source-icon-friends' },
  'Trường học / Giảng viên': { Icon: GraduationCap, testId: 'survey-source-icon-school' },
  'Nhóm học TOEIC': { Icon: Users, testId: 'survey-source-icon-study-group' },
  'Khác': { Icon: CircleEllipsis, testId: 'survey-source-icon-other' },
};

export const OnboardingSurveyPage: React.FC<OnboardingSurveyPageProps> = ({ onNavigate }) => {
  const { user, isInitializing, refreshMe } = useAuth();
  const [source, setSource] = useState('');
  const [purpose, setPurpose] = useState('');
  const [targetScore, setTargetScore] = useState<number | null>(null);
  const [examTimeline, setExamTimeline] = useState('');
  const [dailyMinutes, setDailyMinutes] = useState<number | null>(null);
  const [weakestSkills, setWeakestSkills] = useState<string[]>([]);
  const [savedSurvey, setSavedSurvey] = useState<OnboardingSurveyAnswers | null>(null);

  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const submitting = useRef(false);
  const [submitError, setSubmitError] = useState('');
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'failed'>('loading');

  useEffect(() => {
    if (loadState !== 'loading') return;
    if (isInitializing) return;
    if (!user) {
      setLoadState('ready');
      return;
    }
    let cancelled = false;
    api.getSurvey()
      .then((res) => {
        if (cancelled) return;
        const s = res?.survey;
        if (s) {
          setSavedSurvey(s);
          setSource(s.source);
          setPurpose(s.purpose);
          if (s.target_score > 0) setTargetScore(s.target_score);
          setExamTimeline(s.exam_timeline);
          if (s.daily_minutes > 0) setDailyMinutes(s.daily_minutes);
          setWeakestSkills(s.weakest_skills);
        }
        setLoadState('ready');
      })
      .catch(() => {
        if (!cancelled) setLoadState('failed');
      });
    return () => {
      cancelled = true;
    };
  }, [isInitializing, loadState, user]);

  const sourcesList = [
    'TikTok',
    'Facebook',
    'YouTube',
    'Google tìm kiếm',
    'Bạn bè / Người quen',
    'Trường học / Giảng viên',
    'Nhóm học TOEIC',
    'Khác',
  ];

  const purposesList = [
    'Đủ điều kiện tốt nghiệp',
    'Xin việc làm & Doanh nghiệp',
    'Nâng cao trình độ tiếng Anh',
    'Mục tiêu phát triển cá nhân',
  ];
  const targetScores = [450, 550, 650, 750, 850, 900];
  const timelineOptions = ['1 tháng', '3 tháng', '6 tháng', 'Chưa rõ'];
  const skillOptions = ['Nghe (Listening)', 'Đọc (Reading)', 'Ngữ pháp', 'Từ vựng'];
  const minuteOptions = [15, 30, 45, 60];
  if (savedSurvey?.source && !sourcesList.includes(savedSurvey.source)) sourcesList.push(savedSurvey.source);
  if (savedSurvey?.purpose && !purposesList.includes(savedSurvey.purpose)) purposesList.push(savedSurvey.purpose);
  if (savedSurvey?.target_score && !targetScores.includes(savedSurvey.target_score)) {
    targetScores.push(savedSurvey.target_score);
    targetScores.sort((a, b) => a - b);
  }
  if (savedSurvey?.exam_timeline && !timelineOptions.includes(savedSurvey.exam_timeline)) {
    timelineOptions.push(savedSurvey.exam_timeline);
  }
  if (savedSurvey?.daily_minutes && !minuteOptions.includes(savedSurvey.daily_minutes)) {
    minuteOptions.push(savedSurvey.daily_minutes);
    minuteOptions.sort((a, b) => a - b);
  }
  const availableSkills = [...new Set([...skillOptions, ...(savedSurvey?.weakest_skills ?? [])])];

  const handleSkip = async () => {
    if (submitting.current) return;
    submitting.current = true;
    setIsSubmitting(true);
    setSubmitError('');
    try {
      await api.skipOnboarding();
      await refreshMe();
      onNavigate('/dashboard');
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'Chưa thể bỏ qua khảo sát. Vui lòng thử lại.');
    } finally {
      submitting.current = false;
      setIsSubmitting(false);
    }
  };

  const handleContinue = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting.current || loadState !== 'ready') return;
    if (!purpose || targetScore === null || !examTimeline || !weakestSkills.length || dailyMinutes === null) {
      setSubmitError('Bạn hãy trả lời đủ 5 câu về mục tiêu học. Câu hỏi về nguồn biết đến có thể bỏ trống.');
      return;
    }
    submitting.current = true;
    setIsSubmitting(true);
    setSubmitError('');
    try {
      await api.submitSurvey({
        source,
        purpose,
        target_score: targetScore,
        current_level: savedSurvey?.current_level,
        exam_timeline: examTimeline,
        daily_minutes: dailyMinutes,
        weakest_skills: weakestSkills,
      });
      await refreshMe();
      onNavigate('/onboarding/placement');
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'Chưa lưu được khảo sát. Vui lòng thử lại.');
    } finally {
      submitting.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF9F6] dark:bg-[#0B1120] px-4 sm:px-6 lg:px-8 font-sans overflow-x-clip">
      <div className="max-w-3xl mx-auto py-8 space-y-6">
        {/* Breadcrumb & Title */}
        <div>
          <div className="text-[11px] font-bold text-slate-400 tracking-wider uppercase mb-1">
            TRANG CHỦ / KHẢO SÁT ĐẦU VÀO
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-slate-100 tracking-tight flex items-center gap-2.5">
            <span className="text-[#1E3A8A] dark:text-indigo-400">✦</span> Khảo sát đầu vào
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            Chỉ 1–2 phút để cá nhân hóa trải nghiệm học TOEIC của bạn.
          </p>
        </div>

        {/* Stepper Header (1 - 2 - 3) */}
        <div className="bg-white dark:bg-[#131C31] rounded-xl border border-slate-200/90 dark:border-slate-800 px-4 py-5 sm:px-6 sm:py-5 shadow-xs overflow-visible">
          <div className="flex items-center justify-between max-w-xl mx-auto min-h-[36px] overflow-visible">
            {/* Step 1 */}
            <div className="flex items-center gap-2 shrink-0">
              <span className="w-7 h-7 rounded-md bg-[#1E3A8A] text-white font-bold text-xs leading-none flex items-center justify-center shadow-xs shrink-0">
                1
              </span>
              <span className="text-xs font-bold text-[#1E3A8A] dark:text-indigo-300 hidden sm:inline">Khảo sát nhu cầu</span>
            </div>

            <div className="flex-1 h-0.5 bg-slate-200 dark:bg-slate-700 mx-3" />

            {/* Step 2 */}
            <div className="flex items-center gap-2 shrink-0">
              <span className="w-7 h-7 rounded-md border border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400 font-bold text-xs leading-none flex items-center justify-center bg-slate-50 dark:bg-slate-800 shrink-0">
                2
              </span>
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 hidden sm:inline">Kiểm tra năng lực</span>
            </div>

            <div className="flex-1 h-0.5 bg-slate-200 dark:bg-slate-700 mx-3" />

            {/* Step 3 */}
            <div className="flex items-center gap-2 shrink-0">
              <span className="w-7 h-7 rounded-md border border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400 font-bold text-xs leading-none flex items-center justify-center bg-slate-50 dark:bg-slate-800 shrink-0">
                3
              </span>
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 hidden sm:inline">Hoàn tất</span>
            </div>
          </div>
        </div>

        {/* Main Centered Stack */}
        <div className="space-y-6">
          {/* Interactive Questionnaire */}
          <form onSubmit={handleContinue} className="bg-white dark:bg-[#131C31] rounded-xl border border-slate-200/90 dark:border-slate-800 p-6 sm:p-7 shadow-xs space-y-6">
            <fieldset disabled={isSubmitting || loadState !== 'ready'} className="space-y-6 min-w-0">
              <legend className="sr-only">Câu hỏi khảo sát đầu vào</legend>
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <h2 id="survey-source" className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#1E3A8A] dark:text-indigo-400" />
                  Bạn biết đến TOEIC Ra Trường từ đâu?
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Bạn có thể bỏ trống câu này.</p>
              </div>
            </div>

            {/* Question 1: Sources */}
            <div role="group" aria-labelledby="survey-source" className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {sourcesList.map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={source === s}
                  onClick={() => setSource(source === s ? '' : s)}
                  className={`flex items-center gap-3 p-3.5 rounded-lg border transition-all cursor-pointer ${
                    source === s
                      ? 'border-[#1E3A8A] bg-blue-50/60 shadow-xs'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  {SOURCE_ICONS[s] ? (
                    SOURCE_ICONS[s].path ? (
                      <svg
                        data-testid={SOURCE_ICONS[s].testId}
                        aria-hidden="true"
                        viewBox="0 0 24 24"
                        className="h-4 w-4 shrink-0"
                        fill={`#${SOURCE_ICONS[s].hex}`}
                      >
                        <path d={SOURCE_ICONS[s].path} />
                      </svg>
                    ) : SOURCE_ICONS[s].Icon ? (
                      <span data-testid={SOURCE_ICONS[s].testId} aria-hidden="true" className="h-4 w-4 shrink-0">
                        {React.createElement(SOURCE_ICONS[s].Icon, { className: 'h-4 w-4' })}
                      </span>
                    ) : null
                  ) : null}
                  <div
                    className={`w-4 h-4 rounded-md border-2 flex items-center justify-center shrink-0 ${
                      source === s ? 'border-[#1E3A8A]' : 'border-slate-300'
                    }`}
                  >
                    {source === s && <div className="w-2 h-2 rounded-full bg-[#1E3A8A]" />}
                  </div>
                  <span className="text-xs sm:text-sm font-semibold text-slate-800">{s}</span>
                </button>
              ))}
            </div>

            {/* Question 2: Purpose */}
            <div role="group" aria-labelledby="survey-purpose" className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <h2 id="survey-purpose" className="text-sm font-bold text-slate-800 dark:text-slate-100">
                Mục đích học TOEIC chính của bạn?
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {purposesList.map((p) => (
                  <button
                    key={p}
                    type="button"
                    aria-pressed={purpose === p}
                    onClick={() => setPurpose(p)}
                    className={surveyOptionClass(purpose === p)}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>

            {/* Question 3: Target Score */}
            <div role="group" aria-labelledby="survey-target" className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <h2 id="survey-target" className="text-sm font-bold text-slate-800 dark:text-slate-100">
                Mục tiêu điểm TOEIC mong muốn?
              </h2>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {targetScores.map((sc) => (
                  <button
                    key={sc}
                    type="button"
                    aria-pressed={targetScore === sc}
                    onClick={() => setTargetScore(sc)}
                    className={`py-2 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                      targetScore === sc
                        ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white shadow-xs'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {sc}+
                  </button>
                ))}
              </div>
            </div>

            <div role="group" aria-labelledby="survey-timeline" className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <h2 id="survey-timeline" className="text-sm font-bold text-slate-800 dark:text-slate-100">
                Khi nào bạn dự kiến thi TOEIC?
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {timelineOptions.map((timeline) => (
                  <button key={timeline} type="button" aria-pressed={examTimeline === timeline}
                    className={surveyOptionClass(examTimeline === timeline)} onClick={() => setExamTimeline(timeline)}>
                    {timeline}
                  </button>
                ))}
              </div>
            </div>

            <div role="group" aria-labelledby="survey-skills" className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <div>
                <h2 id="survey-skills" className="text-sm font-bold text-slate-800 dark:text-slate-100">
                  Bạn cần cải thiện những kỹ năng nào?
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Có thể chọn nhiều kỹ năng.</p>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {availableSkills.map((skill) => (
                  <button key={skill} type="button" aria-pressed={weakestSkills.includes(skill)}
                    className={surveyOptionClass(weakestSkills.includes(skill))}
                    onClick={() => setWeakestSkills((selected) => selected.includes(skill)
                      ? selected.filter((item) => item !== skill)
                      : [...selected, skill])}>
                    {skill}
                  </button>
                ))}
              </div>
            </div>

            <div role="group" aria-labelledby="survey-minutes" className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <h2 id="survey-minutes" className="text-sm font-bold text-slate-800 dark:text-slate-100">
                Bạn có thể học bao lâu mỗi ngày?
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {minuteOptions.map((minutes) => (
                  <button key={minutes} type="button" aria-pressed={dailyMinutes === minutes}
                    className={surveyOptionClass(dailyMinutes === minutes)} onClick={() => setDailyMinutes(minutes)}>
                    {minutes} phút
                  </button>
                ))}
              </div>
            </div>
            </fieldset>

            {loadState === 'loading' && <p role="status" className="text-sm text-slate-500">Đang tải khảo sát…</p>}
            {loadState === 'failed' && (
              <div role="alert" className="flex items-center gap-3 text-sm text-rose-700 dark:text-rose-300">
                Chưa tải được khảo sát.
                <button type="button" onClick={() => setLoadState('loading')} className="font-bold underline">Thử lại</button>
              </div>
            )}
            {/* Actions: Bỏ qua & Tiếp tục */}
            {submitError && <p role="alert" className="text-sm text-rose-700">{submitError}</p>}
            <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleSkip}
                disabled={isSubmitting}
                className="px-3.5 sm:px-5 py-2.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 font-bold text-xs transition-colors cursor-pointer"
              >
                Bỏ qua khảo sát
              </button>

              <button
                type="submit"
                disabled={isSubmitting || loadState !== 'ready'}
                className="px-4 sm:px-6 py-2.5 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white font-bold text-xs sm:text-sm shadow-md transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isSubmitting ? (
                  <Loader2 className="w-4 h-4 text-white animate-spin" />
                ) : (
                  <>
                    <span>Tiếp tục</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </form>
        </div>

        {/* Footer Callout */}
        <div className="p-4 rounded-lg bg-[#EEF2FF]/70 border border-indigo-200 text-xs text-[#1E3A8A] flex items-center gap-2.5">
          <Shield className="w-4 h-4 text-[#1E3A8A] shrink-0" />
          <span>
            Câu trả lời được lưu vào tài khoản của bạn. Bạn có thể cập nhật bất kỳ lúc nào trong <strong>Hồ sơ học viên</strong>.
          </span>
        </div>

        <div className="flex justify-center rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#131C31]">
          <SocialShareLinks />
        </div>
      </div>
    </div>
  );
};
