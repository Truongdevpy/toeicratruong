import React from 'react';
import { useAuth } from '../context/AuthContext';
import { AdBanner } from '../components/AdBanner';
import { Lock, Crown } from 'lucide-react';
import {
  Headphones,
  BookOpen,
  Mic,
  PenTool,
  Clock,
  Layers,
  Target,
  Sparkles,
  ArrowRight,
  Trophy,
  Video
} from 'lucide-react';

interface PracticeHubPageProps {
  onNavigate: (path: string) => void;
  onOpenAuth?: (tab?: 'login' | 'register') => void;
  onOpenRBAC?: () => void;
}

export const PracticeHubPage: React.FC<PracticeHubPageProps> = ({ onNavigate, onOpenAuth, onOpenRBAC }) => {
  const { user } = useAuth();
  const modules = [
    {
      title: 'Luyện Nghe (Listening Parts 1-4)',
      desc: 'Kho đề nghe đa dạng tốc độ (0.25x–3x), transcript song ngữ, phân tích bẫy âm thanh và từ vựng.',
      path: '/practice/listening',
      icon: Headphones,
      color: 'text-[#1E3A8A] bg-blue-50 border-blue-200',
      stats: '5.492 câu • Đầy đủ 4 Parts (8 Levels)',
      badge: 'Listening',
      guestAllowed: false,
    },
    {
      title: 'Luyện Đọc (Reading Parts 5-7)',
      desc: 'Giao diện chia đôi màn hình chuẩn thi thật, tích hợp từ điển ngữ cảnh và phân tích bẫy từ vựng & ngữ pháp.',
      path: '/practice/reading',
      icon: BookOpen,
      color: 'text-emerald-600 bg-emerald-50 border-emerald-200',
      stats: '23.770 câu • Parts 5, 6, 7 (8 Levels)',
      badge: 'Reading',
      guestAllowed: false,
    },
    {
      title: 'Nghe chép chính tả',
      desc: 'Phương pháp nghe chép hiện đại theo từng câu, tự động so sánh transcript và chỉ ra lỗi thừa, thiếu, sai.',
      path: '/practice/dictation',
      icon: Clock,
      color: 'text-purple-600 bg-purple-50 border-purple-200',
      stats: '16.920 câu • 4 Parts chuyên sâu',
      badge: 'Dictation',
      guestAllowed: true, // Guest can browse catalog
    },
    {
      title: 'Kho Video Bài giảng TOEIC',
      desc: 'Video bài giảng thực chiến từ chuyên gia 990: bóc tách chiến thuật 7 Parts, mẹo làm bài và xem trực tiếp trên web.',
      path: '/videos',
      icon: Video,
      color: 'text-violet-600 bg-violet-50 border-violet-200',
      stats: '64 bài giảng • Xem trực tiếp YouTube',
      badge: 'Video bài giảng',
      guestAllowed: false,
    },
    {
      title: 'Luyện Nói (TOEIC Speaking)',
      desc: '45 bài thi chuẩn ETS: Đọc to văn bản, Miêu tả tranh, Trả lời câu hỏi & Thể hiện quan điểm kèm phòng thu âm trực tiếp.',
      path: '/practice/speaking',
      icon: Mic,
      color: 'text-rose-600 bg-rose-50 border-rose-200',
      stats: '45 đề • Thu âm trực tiếp',
      badge: 'Speaking',
      guestAllowed: false,
    },
    {
      title: 'Luyện Viết (TOEIC Writing)',
      desc: '45 đề thi viết câu theo tranh, phản hồi email và viết bài luận 300+ từ với bộ đếm từ và bài mẫu điểm cao.',
      path: '/practice/writing',
      icon: PenTool,
      color: 'text-indigo-600 bg-indigo-50 border-indigo-200',
      stats: '45 đề • Đếm từ & bài mẫu',
      badge: 'Writing',
      guestAllowed: false,
    },
    {
      title: 'Kho Từ vựng 5,000+ từ',
      desc: 'Bộ từ vựng chuẩn hóa phân chia theo thang điểm TOEIC và các chủ đề thương mại, tài chính, văn phòng.',
      path: '/practice/vocabulary',
      icon: Target,
      color: 'text-[#1E3A8A] bg-blue-50 border-blue-200',
      stats: '5,000+ từ • Collocations',
      badge: 'Vocabulary',
      guestAllowed: false,
    },
    {
      title: 'Flashcards Lặp lại ngắt quãng (SRS)',
      desc: 'Ghi nhớ từ vựng vĩnh viễn với thuật toán SuperMemo SM-2, phiên âm IPA chuẩn và luyện phản xạ từ.',
      path: '/practice/flashcards',
      icon: Layers,
      color: 'text-amber-600 bg-amber-50 border-amber-200',
      stats: 'Thuật toán SRS • Phát âm',
      badge: 'Flashcards',
      guestAllowed: false,
    },
    {
      title: 'Ngữ pháp TOEIC 38 chuyên đề',
      desc: 'Hệ thống hóa lý thuyết từ loại, thì, mệnh đề quan hệ rút gọn kèm công thức và bài tập phân tích bẫy ETS.',
      path: '/practice/grammar',
      icon: Sparkles,
      color: 'text-teal-600 bg-teal-50 border-teal-200',
      stats: '38 chuyên đề • Phân tích bẫy',
      badge: 'Grammar',
      guestAllowed: false,
    },
    {
      title: 'Đấu trường Mini-Games (TOEIC Arena)',
      desc: 'Luyện từ vựng & phản xạ qua các mini-game hấp dẫn (ghép thẻ, trắc nghiệm, mưa từ...)',
      path: '/games',
      icon: Trophy,
      color: 'text-yellow-600 bg-yellow-50 border-yellow-200',
      stats: '9 chế độ chơi • Kho tranh thài',
      badge: 'Games',
      guestAllowed: false,
    },
    {
      title: 'Bảng Xếp Hạng Thi Đua (BXH)',
      desc: 'Theo dõi thứ hạng tuần này, vinh danh Top học viên điểm số ETS cao nhất và chuỗi Streak học tập bền bỉ.',
      path: '/leaderboard',
      icon: Trophy,
      color: 'text-amber-600 bg-amber-50 border-amber-200',
      stats: 'Top 100 • Toàn hệ thống',
      badge: 'BXH Thi đua',
      guestAllowed: true,
    },
  ];
  const visibleModules = modules.filter((module) =>
    module.path !== '/practice/dictation' && module.path !== '/practice/grammar'
  );

  return (
    <div className="min-h-screen bg-slate-50 py-10 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-7xl mx-auto space-y-8">
        {/* Guest Notification Banner */}
        {!user && (
          <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-amber-900 shadow-xs">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                <strong>Chế độ Khách:</strong> Bạn đang xem danh mục kỹ năng. Vui lòng đăng nhập để mở khóa luyện Nghe (Parts 1-4), Đọc (Parts 5-7), Viết, Nói và Từ vựng.
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onOpenRBAC}
                className="px-3 py-1.5 rounded-lg border border-amber-300 text-amber-900 font-bold hover:bg-amber-100 transition-colors cursor-pointer"
              >
                Xem quyền lợi gói học
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth?.('login')}
                className="px-4 py-2 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white font-bold btn-primary-elevated btn-tactile active:scale-[0.98] transition-all duration-100 cursor-pointer"
              >
                Đăng nhập ngay
              </button>
            </div>
          </div>
        )}

        {/* Page Title */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
              Không gian Luyện tập Kỹ năng
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              Lựa chọn kỹ năng cần bứt phá điểm số với công cụ học tập thông minh và nguồn dữ liệu thi thật chuẩn ETS.
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenRBAC}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 font-bold text-xs shadow-xs transition-all cursor-pointer"
          >
            <Crown className="w-4 h-4 text-amber-600 fill-amber-600/20" />
            <span>Xem Quyền Lợi Các Gói Học</span>
          </button>
        </div>

        {/* Modules Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-3 gap-6">
          {visibleModules.map((m, idx) => {
            const Icon = m.icon;
            return (
              <div
                key={idx}
                onClick={() => {
                  if (!user && !m.guestAllowed) {
                    onOpenAuth?.('login');
                    return;
                  }
                  onNavigate(m.path);
                }}
                className="bg-white border border-slate-200/90 rounded-xl p-5 sm:p-6 interactive-card cursor-pointer flex flex-col justify-between group"
              >
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <div className={`w-11 h-11 rounded-lg flex items-center justify-center ${m.color} group-hover:scale-105 transition-transform`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className="text-[10px] font-bold px-2.5 py-1 rounded-md bg-slate-100 text-slate-700">
                      {m.badge}
                    </span>
                  </div>

                  <h3 className="text-sm sm:text-base font-bold text-slate-900 group-hover:text-[#1E3A8A] transition-colors mb-2">
                    {m.title}
                  </h3>
                  <p className="text-xs text-slate-500 leading-relaxed mb-4 line-clamp-3">{m.desc}</p>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-slate-400">{m.stats}</span>
                  <div className="flex items-center gap-1 text-xs font-bold text-[#1E3A8A] group-hover:translate-x-0.5 transition-transform">
                    <span>{!user && !m.guestAllowed ? 'Khóa 🔒' : 'Bắt đầu'}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Ad Banner for Practice (Free users only, ad-free for VIP) */}
        <AdBanner position="practice" className="mt-8" onNavigateToVip={onOpenRBAC} />
      </div>
    </div>
  );
};
