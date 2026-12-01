import React, { useState, useEffect, useRef } from 'react';
import { getSwrCache, setSwrCache } from '../utils/swrCache';

import {

  Play,

  Clock,

  Search,

  CheckCircle2,

  X,

  Maximize2,

  Minimize2,

  Edit3,

  Sparkles,

  Video as VideoIcon,

  Headphones,

  BookOpen,
  Bookmark,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';

import { useAuth } from '../context/AuthContext';

import { AuthRequiredGate } from '../components/AuthRequiredGate';

import { api } from '../services/api';
import { PageHeader } from '../components/common/PageHeader';
import { notifyStudyAudioPlay } from '../utils/studyAudioSignal';



const YoutubeIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (

  <svg className={className} viewBox="0 0 24 24" fill="currentColor">

    <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/>

  </svg>

);



export function stripSpamHashtags(text: string): string {
  if (!text) return '';
  return text
    .replace(/#[\p{L}\p{N}_-]+/gu, ' ')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, ' ')
    .replace(/\|\s*Ko nghĩ ra[^|]*/gi, '')
    .replace(/\|\s*Học tốt,?\s*thi tốt[^|]*/gi, '')
    .replace(/\s*\*\s*/g, ' • ')
    .replace(/!{2,}/g, '!')
    .replace(/\s*\|\|\s*/g, ' | ')
    .replace(/(\s*\|\s*)+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

const VIDEO_TITLE_ACRONYMS = new Map<string, string>([
  ['toeic', 'TOEIC'],
  ['ets', 'ETS'],
  ['ielts', 'IELTS'],
  ['ai', 'AI'],
  ['vip', 'VIP'],
  ['srs', 'SRS'],
  ['ipa', 'IPA'],
  ['pdf', 'PDF'],
  ['cv', 'CV'],
  ['mc', 'MC'],
  ['uk', 'UK'],
  ['us', 'US'],
  ['part', 'Part'],
  ['ms', 'Ms'],
  ['mr', 'Mr'],
  ['mrs', 'Mrs'],
]);

export function formatVideoLessonTitle(text: string): string {
  if (!text) return '';
  let cleaned = text
    .replace(/^(?:\s*\[[^\]]{1,40}\]\s*)+/g, '')
    .replace(/\s*\[(?:cấp tốc|góc toeic|hot|free|full|mới nhất)[^\]]*\]/gi, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (!cleaned) return text.trim();

  const letters = cleaned.match(/\p{L}/gu) || [];
  const upperLetters = letters.filter((ch) => ch === ch.toLocaleUpperCase('vi') && ch !== ch.toLocaleLowerCase('vi'));
  const upperRatio = letters.length > 0 ? upperLetters.length / letters.length : 0;

  if (upperRatio >= 0.65 && letters.length >= 8) {
    cleaned = cleaned.toLocaleLowerCase('vi');
    cleaned = cleaned.replace(/^(\s*\p{L})/u, (m) => m.toLocaleUpperCase('vi'));
    cleaned = cleaned.replace(/([:|.\-–]\s+)(\p{L})/gu, (_m, sep, ch) => `${sep}${ch.toLocaleUpperCase('vi')}`);
    cleaned = cleaned.replace(/\b([a-z0-9]+)\b/gi, (word) => {
      const lower = word.toLowerCase();
      if (VIDEO_TITLE_ACRONYMS.has(lower)) return VIDEO_TITLE_ACRONYMS.get(lower)!;
      if (/^(ep\d+|p\d+)$/i.test(lower)) return lower.toUpperCase();
      return word;
    });
  } else {
    cleaned = cleaned.replace(/\bPART\b/g, 'Part');
  }

  return cleaned.replace(/\s{2,}/g, ' ').trim();
}

interface VideoLesson {

  id: string;

  youtubeId: string;

  title: string;

  category: 'listening' | 'reading' | 'grammar' | 'vocab' | 'tips';

  part: string;

  duration: string;

  level: string;

  views: number;

  thumbnailUrl: string;

  videoUrl: string;

  instructor: string;

  summary: string;

  keyPoints: string[];

  tags: string[];

}

interface VideoWatchProgress {
  positionSeconds: number;
  durationSeconds: number;
  status: 'in_progress' | 'completed';
  updatedAt: number;
}

type VideoWatchHistory = Record<string, VideoWatchProgress>;

let youtubeApiPromise: Promise<any> | null = null;

function loadYoutubeIframeApi(): Promise<any> {
  if (typeof window === 'undefined') return Promise.reject(new Error('YouTube API requires a browser.'));
  if ((window as any).YT?.Player) return Promise.resolve((window as any).YT);
  if (youtubeApiPromise) return youtubeApiPromise;

  youtubeApiPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-toeic-youtube-api]');
    const previousReady = (window as any).onYouTubeIframeAPIReady;
    (window as any).onYouTubeIframeAPIReady = () => {
      previousReady?.();
      if ((window as any).YT?.Player) resolve((window as any).YT);
      else reject(new Error('YouTube IFrame API did not initialize.'));
    };
    if (existing) return;
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    script.dataset.toeicYoutubeApi = 'true';
    script.onerror = () => reject(new Error('Unable to load YouTube IFrame API.'));
    document.head.appendChild(script);
  });

  return youtubeApiPromise;
}

function readVideoWatchHistory(storageKey: string): VideoWatchHistory {
  try {
    const parsed = JSON.parse(localStorage.getItem(storageKey) || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}



const VIDEO_LESSONS: VideoLesson[] = [

  {

    "id": "vid-01",

    "youtubeId": "iKyQzEsil3E",

    "title": "Chiến thuật làm bài thi TOEIC Part 1| Anh ngữ Ms Hoa",

    "category": "listening",

    "part": "Part 1",

    "duration": "21:35",

    "level": "Mọi trình độ (0 - 990)",

    "views": 48200,

    "thumbnailUrl": "https://img.youtube.com/vi/iKyQzEsil3E/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/iKyQzEsil3E?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Ms Hoa TOEIC Official",

    "summary": "Phương pháp quan sát hành động chủ ngữ, bẫy thì hiện tại tiếp diễn với bị động (being + V3) và các bẫy đồ vật trong tranh không có người.",

    "keyPoints": [

      "Tranh 1 người: Tập trung vào động từ miêu tả hành động của tay, mắt và tư thế cơ thể",

      "Tranh đồ vật: Cảnh giác cao độ với bẫy 'being + V3' khi không có người thao tác",

      "Triệt tiêu ngay các đáp án nhắc đến danh từ không hề xuất hiện trong ảnh"

    ],

    "tags": [

      "Part 1",

      "Listening",

      "Tranh người",

      "Bẫy Being"

    ]

  },

  {

    "id": "vid-02",

    "youtubeId": "XsKJQtrUsJw",

    "title": "[Góc TOEIC] Part 1- Tranh Tả Vật: Tưởng dễ thật mà sai dập mật...!",

    "category": "listening",

    "part": "Part 1",

    "duration": "16:40",

    "level": "Căn bản (350 - 650)",

    "views": 29400,

    "thumbnailUrl": "https://img.youtube.com/vi/XsKJQtrUsJw/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/XsKJQtrUsJw?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Daily Toeic & Business English with Lucy",

    "summary": "Chiến thuật xử lý dạng tranh miêu tả đồ vật và phong cảnh tĩnh: nhận diện giới từ chỉ nơi chốn, cấu trúc đảo ngữ và trạng thái tĩnh.",

    "keyPoints": [

      "Tập trung nghe chủ ngữ và vị trí đồ vật trong không gian (on, under, between)",

      "Phân biệt giữa trạng thái (state) và hành động (action) đang diễn ra",

      "Các động từ hay gặp: be arranged, be displayed, be stacked"

    ],

    "tags": [

      "Part 1",

      "Listening",

      "Tranh vật",

      "Đồ đạc"

    ]

  },

  {

    "id": "vid-03",

    "youtubeId": "tYvgh5q0cfo",

    "title": "Từ vựng TOEIC Listening | Part 1",

    "category": "listening",

    "part": "Part 1",

    "duration": "24:15",

    "level": "Mọi trình độ (0 - 990)",

    "views": 53100,

    "thumbnailUrl": "https://img.youtube.com/vi/tYvgh5q0cfo/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/tYvgh5q0cfo?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Anh Le TOEIC",

    "summary": "Tổng hợp 150 động từ và cụm danh từ tần suất xuất hiện trên 90% trong 6 câu tranh ảnh mở đầu đề thi Listening.",

    "keyPoints": [

      "Nhóm từ hành động văn phòng: typing, reviewing documents, filing papers",

      "Nhóm từ hoạt động ngoài trời: walking along, crossing the street, boarding a vehicle",

      "Luyện nghe nhận diện âm đuôi và phát âm chuẩn để không bị nghe nhầm"

    ],

    "tags": [

      "Part 1",

      "Từ vựng",

      "Listening",

      "Hành động"

    ]

  },

  {

    "id": "vid-04",

    "youtubeId": "MsSIirAM4o0",

    "title": "Mẹo làm bài Part 2 TOEIC không phải ai cũng biết | Ms Hoa TOEIC",

    "category": "listening",

    "part": "Part 2",

    "duration": "28:50",

    "level": "400 - 750+",

    "views": 61200,

    "thumbnailUrl": "https://img.youtube.com/vi/MsSIirAM4o0/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/MsSIirAM4o0?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Ms Hoa TOEIC Official",

    "summary": "Mẹo bắt từ để hỏi đầu câu (Who, Where, When, Why, How, What): phương pháp loại trừ đáp án Yes/No và bẫy lặp từ.",

    "keyPoints": [

      "Câu hỏi Wh- tuyệt đối KHÔNG chọn câu trả lời bắt đầu bằng Yes/No/Sure",

      "Who -> Nghe tên người, chức vụ, bộ phận phòng ban đảm nhiệm",

      "When -> Nghe mốc thời gian; Where -> Nghe địa điểm, phòng ban"

    ],

    "tags": [

      "Part 2",

      "Wh-questions",

      "Listening",

      "Loại trừ"

    ]

  },

  {

    "id": "vid-05",

    "youtubeId": "hy3C6lv_Okw",

    "title": "Cách tránh bẫy trong TOEIC Part 2 (Phần 2) | Ms Hoa TOEIC",

    "category": "listening",

    "part": "Part 2",

    "duration": "22:30",

    "level": "500 - 850+",

    "views": 44800,

    "thumbnailUrl": "https://img.youtube.com/vi/hy3C6lv_Okw/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/hy3C6lv_Okw?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Ms Hoa TOEIC Official",

    "summary": "Bóc tách các bẫy tinh vi nhất trong Part 2: bẫy từ đồng âm khác nghĩa, bẫy lặp từ khóa và chiến thuật chọn câu trả lời gián tiếp.",

    "keyPoints": [

      "85% đáp án lặp lại nguyên văn từ xuất hiện trong câu hỏi là BẪY SAI",

      "Bẫy từ phát âm na ná (similar sound): coffee/copy, plan/plane",

      "Câu trả lời gián tiếp né tránh thường là đáp án đúng"

    ],

    "tags": [

      "Part 2",

      "Bẫy lặp từ",

      "Listening",

      "Đồng âm"

    ]

  },

  {

    "id": "vid-06",

    "youtubeId": "VMBqJ_gOrjU",

    "title": "Câu hỏi lựa chọn trong P2 TOEIC là những câu có từ or.  #toeiconline #ets2024 #ets2024 #toeiconline",

    "category": "listening",

    "part": "Part 2",

    "duration": "14:20",

    "level": "450 - 700",

    "views": 31500,

    "thumbnailUrl": "https://img.youtube.com/vi/VMBqJ_gOrjU/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/VMBqJ_gOrjU?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "TOEIC Thầy Quý",

    "summary": "Quy tắc xử lý câu hỏi lựa chọn có từ nối 'OR': nhận diện cách trả lời chọn 1 trong 2, chọn cả hai hoặc từ chối cả hai.",

    "keyPoints": [

      "Câu hỏi có 'OR' thường không trả lời bằng Yes/No",

      "Cách trả lời phổ biến: 'Either is fine', 'Neither', 'Whichever you prefer'",

      "Chú ý ngữ điệu lên ở vế đầu và xuống ở vế cuối"

    ],

    "tags": [

      "Part 2",

      "Câu hỏi Or",

      "Listening",

      "Lựa chọn"

    ]

  },

  {

    "id": "vid-07",

    "youtubeId": "laqVaGCAOYU",

    "title": "CHUỖI BÀI GIẢNG TOEIC 2 KỸ NĂNG - Dạng câu trần thuật Listening TOEIC Part 2 - Tập 8 | Ms Hoa TOEIC",

    "category": "listening",

    "part": "Part 2",

    "duration": "19:10",

    "level": "550 - 850+",

    "views": 37600,

    "thumbnailUrl": "https://img.youtube.com/vi/laqVaGCAOYU/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/laqVaGCAOYU?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Ms Hoa TOEIC Official",

    "summary": "Chiến thuật xử lý câu trần thuật (Statements): nhận diện dạng câu không dùng từ để hỏi mà đưa ra nhận xét, phàn nàn hoặc yêu cầu.",

    "keyPoints": [

      "Câu trần thuật yêu cầu phản hồi phù hợp với ngữ cảnh thực tế",

      "Thường phản hồi bằng câu đồng tình, giải thích nguyên nhân hoặc đưa ra giải pháp",

      "Cần hiểu trọn vẹn ý câu thay vì chỉ bắt từ khóa đơn lẻ"

    ],

    "tags": [

      "Part 2",

      "Câu trần thuật",

      "Listening",

      "Statements"

    ]

  },

  {

    "id": "vid-08",

    "youtubeId": "EBV1Z1JK3Sg",

    "title": "BÍ KÍP MAX ĐIỂM NGHE LISTENING TOEIC PART 3 || CẬP NHẬT ĐỀ TOEIC 2025 || MS THẮM TOEIC (VIDEO 1)",

    "category": "listening",

    "part": "Part 3",

    "duration": "32:45",

    "level": "500 - 850+",

    "views": 78900,

    "thumbnailUrl": "https://img.youtube.com/vi/EBV1Z1JK3Sg/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/EBV1Z1JK3Sg?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Ms Thắm Toeic",

    "summary": "Bí kíp đọc lướt trước câu hỏi trong 30 giây nghỉ giữa các đoạn hội thoại, xác định vai trò người nói (Man/Woman) để bắt trúng thông tin.",

    "keyPoints": [

      "Tận dụng tối đa thời gian hướng dẫn đọc trước 3 câu hỏi của đoạn kế tiếp",

      "Xác định câu hỏi hỏi về ai: 'According to the man' hay 'What does the woman suggest'",

      "Gạch chân từ khóa nội dung để chủ động lắng nghe thông tin cần tìm"

    ],

    "tags": [

      "Part 3",

      "Đọc trước câu hỏi",

      "Listening",

      "Hội thoại"

    ]

  },

  {

    "id": "vid-09",

    "youtubeId": "vJE95yGzlyM",

    "title": "Luyện nghe đoạn hội thoại tiếng Anh TOEIC Part 3 #luyenthitoeic #toeic2025 #tienganhgiaotiep",

    "category": "listening",

    "part": "Part 3",

    "duration": "27:15",

    "level": "450 - 750",

    "views": 41200,

    "thumbnailUrl": "https://img.youtube.com/vi/vJE95yGzlyM/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/vJE95yGzlyM?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Học tiếng Anh nhanh",

    "summary": "Luyện nghe các chủ đề phổ biến nhất trong Part 3: đặt lịch hẹn, giao hàng trễ, bảo trì thiết bị và thảo luận dự án văn phòng.",

    "keyPoints": [

      "Nắm vững các cụm diễn đạt công sở thường dùng trong hội thoại hàng ngày",

      "Câu hỏi đầu thường hỏi mục đích/chủ đề chính của cuộc trò chuyện",

      "Câu hỏi cuối thường hỏi hành động tiếp theo người nói sẽ thực hiện"

    ],

    "tags": [

      "Part 3",

      "Công sở",

      "Listening",

      "Giao tiếp"

    ]

  },

  {

    "id": "vid-10",

    "youtubeId": "TsagtYSlvGo",

    "title": "Bí kíp luyện nghe TOEIC Part 3 tăng điểm (p.1) | Barmunity English",

    "category": "listening",

    "part": "Part 3",

    "duration": "23:40",

    "level": "600 - 900+",

    "views": 56300,

    "thumbnailUrl": "https://img.youtube.com/vi/TsagtYSlvGo/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/TsagtYSlvGo?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Barmunity English",

    "summary": "Phương pháp giải quyết 2 dạng bài khó nhất Part 3: hội thoại có 3 người nói và dạng câu hỏi suy luận ngụ ý câu nói trong ngoặc kép.",

    "keyPoints": [

      "Hội thoại 3 người: Chú ý tên gọi khi các nhân vật xưng hô với nhau",

      "Câu hỏi hàm ý: Phải nghe hiểu ngữ cảnh trước và sau câu nói được trích dẫn",

      "Không dịch từng từ, tập trung vào thái độ và cảm xúc của người nói"

    ],

    "tags": [

      "Part 3",

      "3 người nói",

      "Listening",

      "Ngụ ý"

    ]

  },

  {

    "id": "vid-11",

    "youtubeId": "NKppJCIIXl4",

    "title": "SIÊU BÍ KÍP MAX ĐIỂM NGHE TOEIC LISTENING PART 4 || MS THẮM TOEIC (VIDEO1)",

    "category": "listening",

    "part": "Part 4",

    "duration": "30:20",

    "level": "550 - 850+",

    "views": 68400,

    "thumbnailUrl": "https://img.youtube.com/vi/NKppJCIIXl4/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/NKppJCIIXl4?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Ms Thắm Toeic",

    "summary": "Tổng hợp kỹ thuật nghe bài nói ngắn Part 4: bắt từ khóa, liên kết mạch thông tin của một người nói duy nhất và đối phó với tốc độ nói nhanh.",

    "keyPoints": [

      "Bố cục bài nói luôn đi từ: Mở đầu -> Nội dung chi tiết -> Kêu gọi hành động",

      "Đọc lướt cả 3 câu hỏi trước khi loa phát bài nói",

      "Nếu lỡ mất 1 câu, lập tức bỏ qua để tập trung cho 2 câu còn lại"

    ],

    "tags": [

      "Part 4",

      "Short Talks",

      "Listening",

      "Thông báo"

    ]

  },

  {

    "id": "vid-12",

    "youtubeId": "8BiDFdVbJOI",

    "title": "EP5. TOEIC PART 4 2026 | Ko nghĩ ra viết gi trên tiêu đề cả | Học tốt, thi tốt nha mn😻",

    "category": "listening",

    "part": "Part 4",

    "duration": "20:50",

    "level": "500 - 800",

    "views": 33900,

    "thumbnailUrl": "https://img.youtube.com/vi/8BiDFdVbJOI/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/8BiDFdVbJOI?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Mun English",

    "summary": "Phân tích cấu trúc bài nói thông báo giao thông, chuyến bay, bản tin thời tiết và tin nhắn hộp thư thoại văn phòng.",

    "keyPoints": [

      "Các từ khóa chuyển ý: 'Unfortunately', 'However', 'Please note that'",

      "Thông tin chi tiết (thời gian, cổng ra, chi phí) thường xuất hiện sau từ nối",

      "Nhận diện nhanh số hiệu chuyến bay, số phòng, số điện thoại"

    ],

    "tags": [

      "Part 4",

      "Tin nhắn thoại",

      "Listening",

      "Giao thông"

    ]

  },

  {

    "id": "vid-13",

    "youtubeId": "otUfx6qcY6M",

    "title": "Luyện Nghe TOEIC Part 4 | Dành Cho Người Mục Tiêu TOEIC 700+ | TẬP 1",

    "category": "listening",

    "part": "Part 4",

    "duration": "26:50",

    "level": "650 - 900+",

    "views": 45100,

    "thumbnailUrl": "https://img.youtube.com/vi/otUfx6qcY6M/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/otUfx6qcY6M?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "TOEIC Listening Mastery",

    "summary": "Rèn luyện kỹ năng nghe bắt Paraphrasing (từ đồng nghĩa biến đổi giữa audio và đáp án) dành cho mục tiêu TOEIC 700+ bứt phá.",

    "keyPoints": [

      "Đáp án đúng hầu như không dùng lại từ gốc trong bài nói mà dùng từ đồng nghĩa",

      "Ví dụ: 'renovate the office' -> 'perform building maintenance'",

      "Tập thói quen tích lũy các cặp từ Paraphrase sau mỗi bài luyện nghe"

    ],

    "tags": [

      "Part 4",

      "Paraphrasing",

      "Listening",

      "Nâng cao"

    ]

  },

  {

    "id": "vid-14",

    "youtubeId": "YZAWzL716aU",

    "title": "Đề thi TOEIC - Part 5 - Giải đề TOEIC - từ loại",

    "category": "reading",

    "part": "Part 5",

    "duration": "18:30",

    "level": "350 - 650",

    "views": 52100,

    "thumbnailUrl": "https://img.youtube.com/vi/YZAWzL716aU/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/YZAWzL716aU?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Anh Le TOEIC",

    "summary": "Chiến thuật 5 giây nhận diện vị trí Danh từ, Tính từ, Trạng từ và Động từ chỉ bằng cách nhìn trước nhìn sau chỗ trống trong Part 5.",

    "keyPoints": [

      "Mạo từ / Tính từ sở hữu + (Tính từ) + Danh từ",

      "Giới từ + Danh từ / V-ing; Động từ to be + Tính từ",

      "Trạng từ (-ly) có thể đứng đầu câu, trước động từ hoặc sau tân ngữ"

    ],

    "tags": [

      "Part 5",

      "Từ loại",

      "Reading",

      "Mẹo 5s"

    ]

  },

  {

    "id": "vid-15",

    "youtubeId": "4QnqpWLT5m4",

    "title": "Bài 1-Mẹo làm Part 5 Toeic nhanh nhất!!!",

    "category": "reading",

    "part": "Part 5",

    "duration": "19:45",

    "level": "450 - 750+",

    "views": 89300,

    "thumbnailUrl": "https://img.youtube.com/vi/4QnqpWLT5m4/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/4QnqpWLT5m4?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Toeic Hackers",

    "summary": "Tổng hợp các dạng câu hỏi từ loại hay lừa thí sinh nhất: phân biệt V-ing / V-ed làm tính từ và các đuôi danh từ chỉ người vs chỉ vật.",

    "keyPoints": [

      "Đuôi danh từ chỉ người (-er, -or, -ant, -ee) vs chỉ sự vật (-tion, -ment, -ance)",

      "Tính từ chủ động (-ing) chỉ bản chất vs tính từ bị động (-ed) chỉ cảm xúc/tác động",

      "Nắm chắc các trường hợp danh từ đếm được bắt buộc phải có mạo từ"

    ],

    "tags": [

      "Part 5",

      "Từ loại nâng cao",

      "Reading",

      "V-ing V-ed"

    ]

  },

  {

    "id": "vid-16",

    "youtubeId": "pB2wO-5HQHk",

    "title": "Bài 2- Câu hỏi từ loại (tiếp)",

    "category": "reading",

    "part": "Part 5",

    "duration": "21:10",

    "level": "400 - 700",

    "views": 41500,

    "thumbnailUrl": "https://img.youtube.com/vi/pB2wO-5HQHk/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/pB2wO-5HQHk?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Toeic Hackers",

    "summary": "Mẹo xử lý nhanh các câu hỏi chia thì động từ: nhận biết dấu hiệu thời gian, sự hòa hợp chủ vị và thể bị động.",

    "keyPoints": [

      "Bước 1: Xét chủ ngữ số ít hay số nhiều để loại trừ",

      "Bước 2: Xét câu chủ động hay bị động (có tân ngữ phía sau hay không)",

      "Bước 3: Nhìn từ chỉ thời gian (recently, since, by the time, next week) để chốt thì"

    ],

    "tags": [

      "Part 5",

      "Thì động từ",

      "Reading",

      "Bị động"

    ]

  },

  {

    "id": "vid-17",

    "youtubeId": "Mw_WCCnhDkI",

    "title": "Một câu sử dụng Đại từ rất hay - Part 5 TOEIC",

    "category": "reading",

    "part": "Part 5",

    "duration": "15:40",

    "level": "550 - 800+",

    "views": 28900,

    "thumbnailUrl": "https://img.youtube.com/vi/Mw_WCCnhDkI/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/Mw_WCCnhDkI?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "TOEIC Thầy Khuê",

    "summary": "Phân biệt cách dùng Đại từ quan hệ (Who, Whom, Which, That, Whose) và cách rút gọn mệnh đề quan hệ dạng V-ing / V-ed.",

    "keyPoints": [

      "Who + V; Whom + S + V; Whose + Noun",

      "That không đứng sau dấu phẩy và không đi sau giới từ",

      "Rút gọn chủ động dùng V-ing, rút gọn bị động dùng V3/ed"

    ],

    "tags": [

      "Part 5",

      "Đại từ quan hệ",

      "Reading",

      "Mệnh đề"

    ]

  },

  {

    "id": "vid-18",

    "youtubeId": "i2UbSghQY5M",

    "title": "TOEIC  PART 6 READING : Mẹo nhìn là biết chọn đáp án ngay loại câu điền nguyên câu | MS THẮM TOEIC",

    "category": "reading",

    "part": "Part 6",

    "duration": "22:15",

    "level": "500 - 800+",

    "views": 39400,

    "thumbnailUrl": "https://img.youtube.com/vi/i2UbSghQY5M/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/i2UbSghQY5M?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Ms Thắm Toeic",

    "summary": "Mẹo giải quyết 16 câu Part 6: cách chọn câu điền vào chỗ trống dựa vào câu liền trước và liền sau mà không cần dịch hết đoạn văn.",

    "keyPoints": [

      "Đọc câu liền trước và câu liền sau chỗ trống để nắm mạch ý",

      "Tìm từ khóa liên kết: Đại từ thay thế (it, they, this), liên từ (furthermore, however)",

      "Loại bỏ các phương án lạc đề hoặc đưa ra thông tin mâu thuẫn"

    ],

    "tags": [

      "Part 6",

      "Điền câu",

      "Reading",

      "Đoạn văn"

    ]

  },

  {

    "id": "vid-19",

    "youtubeId": "MFEj2ysOdIo",

    "title": "Part 6 TOEIC: Mẹo Chọn Đáp Án Không Cần Đọc Cả Đoạn | Barmunity English",

    "category": "reading",

    "part": "Part 6",

    "duration": "22:10",

    "level": "450 - 750",

    "views": 34100,

    "thumbnailUrl": "https://img.youtube.com/vi/MFEj2ysOdIo/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/MFEj2ysOdIo?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Barmunity English",

    "summary": "Tuyệt chiêu chọn liên từ chuyển đoạn (Therefore, However, In addition, In contrast) chuẩn xác dựa vào mối quan hệ nguyên nhân - kết quả.",

    "keyPoints": [

      "Nhóm tương phản: However, Nevertheless, On the other hand",

      "Nhóm kết quả: Therefore, As a result, Consequently",

      "Nhóm bổ sung: Furthermore, Moreover, In addition"

    ],

    "tags": [

      "Part 6",

      "Liên từ chuyển đoạn",

      "Reading",

      "Logic"

    ]

  },

  {

    "id": "vid-20",

    "youtubeId": "HGNBCPnyiUY",

    "title": "3 TIPS LÀM BÀI TOEIC PART 7",

    "category": "reading",

    "part": "Part 7",

    "duration": "25:30",

    "level": "500 - 850+",

    "views": 62300,

    "thumbnailUrl": "https://img.youtube.com/vi/HGNBCPnyiUY/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/HGNBCPnyiUY?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Anh Le TOEIC",

    "summary": "3 Tips cốt lõi xử lý 54 câu Part 7: kỹ thuật đọc lướt (Skimming) để nắm đại ý và đọc quét (Scanning) để định vị mốc thông tin chi tiết.",

    "keyPoints": [

      "Luôn đọc tiêu đề bài viết và câu hỏi trước khi đọc toàn văn",

      "Định vị từ khóa độc nhất (tên riêng, số liệu, ngày tháng) trong bài đọc",

      "Phân bổ thời gian: dành tối đa 55 phút cho toàn bộ Part 7"

    ],

    "tags": [

      "Part 7",

      "Skimming Scanning",

      "Reading",

      "Tips Part 7"

    ]

  },

  {

    "id": "vid-21",

    "youtubeId": "a3a_rwL4K9g",

    "title": "Các dạng bài TOEIC Part 7",

    "category": "reading",

    "part": "Part 7",

    "duration": "29:40",

    "level": "550 - 900+",

    "views": 51200,

    "thumbnailUrl": "https://img.youtube.com/vi/a3a_rwL4K9g/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/a3a_rwL4K9g?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Anh Le TOEIC",

    "summary": "Tổng hợp các dạng văn bản điển hình Part 7: Email công việc, Thông báo nội bộ, Bài báo kinh doanh, Tin nhắn trao đổi trực tuyến.",

    "keyPoints": [

      "Email: Chú ý dòng Subject, người gửi, người nhận và mục đích chính ở đoạn đầu",

      "Thông báo: Chú ý đối tượng áp dụng, ngày có hiệu lực và các ngoại lệ",

      "Tin nhắn chat: Chú ý ngữ cảnh đối thoại nhanh và câu hỏi suy luận ý người nói"

    ],

    "tags": [

      "Part 7",

      "Email",

      "Reading",

      "Các dạng bài"

    ]

  },

  {

    "id": "vid-22",

    "youtubeId": "LkE9nj1NK0Y",

    "title": "Part 7  Email, Letter, Fax   Khóa  TOEIC Cô Mai Phương",

    "category": "reading",

    "part": "Part 7",

    "duration": "34:20",

    "level": "600 - 950+",

    "views": 47800,

    "thumbnailUrl": "https://img.youtube.com/vi/LkE9nj1NK0Y/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/LkE9nj1NK0Y?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Tài Liệu English VIP",

    "summary": "Kỹ thuật giải quyết câu hỏi chéo ở Đoạn kép (Double Passages) và Đoạn ba (Triple Passages) mà không bị rối thông tin.",

    "keyPoints": [

      "Xác định mối liên hệ giữa các đoạn (ví dụ: Đoạn 1 đặt hàng -> Đoạn 2 khiếu nại -> Đoạn 3 bồi thường)",

      "Câu hỏi thứ 3 hoặc 4 thường là câu hỏi chéo yêu cầu kết hợp thông tin cả 2 đoạn",

      "Tìm các yếu tố đồng bộ: mã đơn hàng, ngày hẹn, tên dịch vụ"

    ],

    "tags": [

      "Part 7",

      "Đoạn kép",

      "Reading",

      "Đoạn ba"

    ]

  },

  {

    "id": "vid-23",

    "youtubeId": "InU21w0vAsk",

    "title": "600 TỪ VỰNG TOEIC * LESSON 1: Contracts * Toeic Vocabulary * Toeic cho người mới bắt đầu",

    "category": "vocab",

    "part": "Từ vựng",

    "duration": "27:40",

    "level": "Căn bản (0 - 650)",

    "views": 115000,

    "thumbnailUrl": "https://img.youtube.com/vi/InU21w0vAsk/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/InU21w0vAsk?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Mun English",

    "summary": "600 Từ vựng thiết yếu TOEIC - Bài 1: Chủ đề Hợp đồng (Contracts) kèm phát âm chuẩn IPA, ngữ cảnh thực tế và ví dụ câu chuẩn ETS.",

    "keyPoints": [

      "Các từ cốt lõi: contract, agreement, obligation, assure, party, determine",

      "Học theo cụm Collocations: enter into a contract, abide by the agreement",

      "Luyện tập phát âm chuẩn giúp cải thiện đồng thời cả kỹ năng nghe Listening"

    ],

    "tags": [

      "Từ vựng",

      "600 từ",

      "Contracts",

      "Căn bản"

    ]

  },

  {

    "id": "vid-24",

    "youtubeId": "Lgy0tRU7Zcc",

    "title": "(Cấp tốc) Thuộc ngay 100 mẫu câu giao tiếp nơi công sở để TỰ TIN nói chuyện với đồng nghiệp nhé",

    "category": "vocab",

    "part": "Từ vựng",

    "duration": "35:10",

    "level": "400 - 750",

    "views": 82400,

    "thumbnailUrl": "https://img.youtube.com/vi/Lgy0tRU7Zcc/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/Lgy0tRU7Zcc?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "KISS English Center",

    "summary": "100 Mẫu câu và cụm từ thông dụng nhất trong môi trường công sở: họp hành, trao đổi công việc, gửi báo cáo và giao tiếp với đồng nghiệp.",

    "keyPoints": [

      "Mẫu câu báo cáo tiến độ: 'The project is on schedule / behind schedule'",

      "Mẫu câu đề xuất giải pháp: 'I recommend that we postpone the launch'",

      "Cụm từ họp hành: hold a meeting, attend a conference, take minutes"

    ],

    "tags": [

      "Từ vựng",

      "Công sở",

      "Giao tiếp",

      "Mẫu câu"

    ]

  },

  {

    "id": "vid-25",

    "youtubeId": "c-1xO4zL2Gs",

    "title": "Từ vựng Tiếng Anh chuyên ngành kế toán, tài chính #tuvungtienganh #tienganhgiaotiep",

    "category": "vocab",

    "part": "Từ vựng",

    "duration": "22:45",

    "level": "500 - 850+",

    "views": 41800,

    "thumbnailUrl": "https://img.youtube.com/vi/c-1xO4zL2Gs/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/c-1xO4zL2Gs?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Cô Hà Tiếng Anh",

    "summary": "Từ vựng chuyên ngành Tài chính, Ngân hàng, Kế toán và Dự toán ngân sách thường xuất hiện trong Part 4 và Part 7.",

    "keyPoints": [

      "Các từ trọng điểm: budget, invoice, revenue, expense, quarterly report, financial audit",

      "Phân biệt giữa: profit (lợi nhuận), deficit (thâm hụt) và surplus (thặng dư)",

      "Cụm từ tài chính: cut down expenses, generate revenue, balance the budget"

    ],

    "tags": [

      "Từ vựng",

      "Tài chính",

      "Ngân hàng",

      "Kế toán"

    ]

  },

  {

    "id": "vid-26",

    "youtubeId": "EPYK-eW5Qgs",

    "title": "Từ vựng TOEIC 2024 Trọng tâm chủ đề Traveling #luyenthitoeic #tienganhgiaotiep",

    "category": "vocab",

    "part": "Từ vựng",

    "duration": "26:30",

    "level": "450 - 750",

    "views": 38900,

    "thumbnailUrl": "https://img.youtube.com/vi/EPYK-eW5Qgs/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/EPYK-eW5Qgs?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Học tiếng Anh nhanh",

    "summary": "Bộ từ vựng chủ đề Du lịch, Đặt phòng khách sạn, Chuyến bay và Hội thảo công tác quốc tế.",

    "keyPoints": [

      "Từ vựng sân bay: departure, destination, itinerary, baggage claim, boarding pass",

      "Từ vựng khách sạn: reservation, accommodation, front desk, complimentary",

      "Các cụm từ chuyến đi: make a travel arrangement, book a flight in advance"

    ],

    "tags": [

      "Từ vựng",

      "Du lịch",

      "Khách sạn",

      "Traveling"

    ]

  },

  {

    "id": "vid-27",

    "youtubeId": "AHDYSHxXWpE",

    "title": "Ngữ pháp TOEIC: In/On + phương tiện | Barmunity English",

    "category": "grammar",

    "part": "Ngữ pháp",

    "duration": "18:20",

    "level": "350 - 700",

    "views": 33400,

    "thumbnailUrl": "https://img.youtube.com/vi/AHDYSHxXWpE/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/AHDYSHxXWpE?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Barmunity English",

    "summary": "Quy tắc phân biệt Giới từ (In, On, At, By, With) và Liên từ (Because, Although, While) đi với Mệnh đề vs Cụm danh từ trong Part 5.",

    "keyPoints": [

      "Because / Although / While + Mệnh đề (S + V)",

      "Because of / Despite / In spite of / During + Cụm danh từ / V-ing",

      "Nhìn sau chỗ trống có động từ chia thì hay chỉ có cụm danh từ để chọn đáp án 3 giây"

    ],

    "tags": [

      "Ngữ pháp",

      "Giới từ",

      "Liên từ",

      "Part 5"

    ]

  },

  {

    "id": "vid-28",

    "youtubeId": "lG-K-EyWeKQ",

    "title": "Phá Đảo 4 LOẠI CÂU ĐIỀU KIỆN TRONG TIẾNG ANH / Chống Liệt Tiếng Anh Ep. 26",

    "category": "grammar",

    "part": "Ngữ pháp",

    "duration": "31:15",

    "level": "450 - 800",

    "views": 95600,

    "thumbnailUrl": "https://img.youtube.com/vi/lG-K-EyWeKQ/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/lG-K-EyWeKQ?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Elight Learning English",

    "summary": "Phá đảo toàn diện 4 loại câu điều kiện (Loại 0, 1, 2, 3), câu điều kiện hỗn hợp và hiện tượng đảo ngữ câu điều kiện trong đề thi TOEIC.",

    "keyPoints": [

      "Loại 1: If + HTĐ, S + will + V; Đảo ngữ: Should + S + V",

      "Loại 2: If + QKĐ, S + would + V; Đảo ngữ: Were + S + to V",

      "Loại 3: If + QKHT, S + would have V3; Đảo ngữ: Had + S + V3"

    ],

    "tags": [

      "Ngữ pháp",

      "Câu điều kiện",

      "Đảo ngữ",

      "If"

    ]

  },

  {

    "id": "vid-29",

    "youtubeId": "0vczML2EVH0",

    "title": "Ngữ pháp TOEIC - Bài 6: So Sánh | TOEIC Grammar - Lesson 6: Comparisons",

    "category": "grammar",

    "part": "Ngữ pháp",

    "duration": "25:40",

    "level": "400 - 750",

    "views": 47200,

    "thumbnailUrl": "https://img.youtube.com/vi/0vczML2EVH0/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/0vczML2EVH0?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Học Tiếng Anh Iris Academy",

    "summary": "Tổng hợp ngữ pháp so sánh: So sánh hơn, so sánh nhất, so sánh bằng (as...as) và cấu trúc so sánh kép (the more... the more).",

    "keyPoints": [

      "Tính từ ngắn thêm -er/-est; Tính từ dài dùng more/most",

      "Cấu trúc so sánh bằng: as + Adj/Adv + as; chú ý chọn tính từ hay trạng từ",

      "Dấu hiệu nhận biết: có 'than' -> chọn so sánh hơn; có 'the' -> chọn so sánh nhất"

    ],

    "tags": [

      "Ngữ pháp",

      "So sánh",

      "Degrees of Comparison"

    ]

  },

  {

    "id": "vid-30",

    "youtubeId": "uRZBAOXM-O8",

    "title": "Chia sẻ kinh nghiệm của học viên 990 TOEIC #thaylongtoeic",

    "category": "tips",

    "part": "Mẹo thi",

    "duration": "22:15",

    "level": "Mọi trình độ (0 - 990)",

    "views": 67800,

    "thumbnailUrl": "https://img.youtube.com/vi/uRZBAOXM-O8/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/uRZBAOXM-O8?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Lớp TOEIC thầy Long",

    "summary": "Kinh nghiệm thực chiến từ thủ khoa 990 TOEIC: bí quyết giữ vững tập trung trong 2 giờ thi, cách ghi nhớ từ vựng lâu và mẹo tâm lý phòng thi.",

    "keyPoints": [

      "Xây dựng phản xạ không dịch nhẩm trong đầu khi nghe Listening",

      "Cách tạo thói quen bấm giờ giải đề nghiêm túc 120 phút trước khi thi 2 tuần",

      "Cách ăn uống và nghỉ ngơi hợp lý để duy trì năng lượng suốt bài thi"

    ],

    "tags": [

      "Mẹo thi",

      "Kinh nghiệm 990",

      "Chiến thuật",

      "Tâm lý"

    ]

  },

  {

    "id": "vid-31",

    "youtubeId": "SDoeEk9l9DM",

    "title": "Giải chi tiết đề thi TOEIC 2026 | Anhle TOEIC",

    "category": "tips",

    "part": "Chữa đề",

    "duration": "38:40",

    "level": "Mọi trình độ (450 - 990)",

    "views": 104000,

    "thumbnailUrl": "https://img.youtube.com/vi/SDoeEk9l9DM/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/SDoeEk9l9DM?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Anh Le TOEIC",

    "summary": "Chữa chi tiết các câu khó nhất trong bộ đề thi ETS 2026: phân tích bẫy nghe Part 3-4 và các câu từ vựng lạ Part 5-7.",

    "keyPoints": [

      "Chữa 10 câu bẫy từ loại và cấu trúc câu hiếm gặp Part 5",

      "Phân tích cách paraphrase các câu hỏi đọc hiểu đoạn ba Part 7",

      "Rút ra các quy tắc tổng quát áp dụng cho mọi đề thi thật"

    ],

    "tags": [

      "Chữa đề",

      "ETS 2026",

      "Giải chi tiết",

      "Full Test"

    ]

  },

  {

    "id": "vid-32",

    "youtubeId": "_yy62bDi00s",

    "title": "Các mẹo \"vi diệu\" ẵm điểm TOEIC Listening | Ms Hoa TOEIC #tips #english",

    "category": "tips",

    "part": "Mẹo thi",

    "duration": "20:30",

    "level": "Mọi trình độ",

    "views": 59400,

    "thumbnailUrl": "https://img.youtube.com/vi/_yy62bDi00s/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/_yy62bDi00s?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Ms Hoa TOEIC Official",

    "summary": "Các mẹo ẵm trọn điểm Listening: cách xử lý khi bị mất dấu audio, mẹo đánh lụi có cơ sở khoa học và kỹ thuật tô đáp án nhanh.",

    "keyPoints": [

      "Nếu bị lỡ 1 câu, đánh lụi ngay lập tức và tập trung 100% cho câu tiếp theo",

      "Tô phiếu trả lời ngay sau khi chọn xong, không đợi hết giờ mới tô",

      "Giữ nhịp thở đều đặn và không hoang mang khi gặp đoạn audio nói nhanh"

    ],

    "tags": [

      "Mẹo thi",

      "Listening Tips",

      "Chiến lược",

      "Đoán mò"

    ]

  },

  {

    "id": "vid-33",

    "youtubeId": "KNkM42aqUA8",

    "title": "TOEIC Listening Part 1 & Reading Part 5 Toàn Diện",

    "category": "listening",

    "part": "Part 1",

    "duration": "45:20",

    "level": "Căn bản (350 - 650)",

    "views": 125000,

    "thumbnailUrl": "https://img.youtube.com/vi/KNkM42aqUA8/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/KNkM42aqUA8?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Ms Hoa TOEIC Official",

    "summary": "Chiến thuật phối hợp nghe bóc tách chi tiết hình ảnh Part 1 và nhận diện nhanh vị trí từ loại Part 5.",

    "keyPoints": [

      "Nhận diện tranh tả người: hành động đang diễn ra (be + V-ing)",

      "Loại trừ bẫy âm tương tự, danh từ không có trong hình",

      "Công thức giải câu từ loại Part 5 trong 5 giây"

    ],

    "tags": [

      "Part 1",

      "Part 5",

      "Nghe bóc tách"

    ]

  },

  {

    "id": "vid-34",

    "youtubeId": "WEDlyR5ZkLU",

    "title": "Phương Pháp Tối Ưu Part 1 & Reading Part 5 - 6",

    "category": "listening",

    "part": "Part 1",

    "duration": "42:15",

    "level": "Trung cấp (500 - 750)",

    "views": 98000,

    "thumbnailUrl": "https://img.youtube.com/vi/WEDlyR5ZkLU/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/WEDlyR5ZkLU?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Ms Hoa TOEIC Official",

    "summary": "Kỹ năng nghe phân biệt chủ động - bị động Part 1 và kết hợp kỹ năng điền từ ngữ cảnh Part 6.",

    "keyPoints": [

      "Phân biệt thì hiện tại tiếp diễn chủ động vs bị động (being + V3)",

      "Các chủ đề tranh vật phổ biến: văn phòng, đường phố, nhà ga",

      "Kỹ thuật đọc câu trước và sau chỗ trống trong Part 6"

    ],

    "tags": [

      "Part 1",

      "Part 6",

      "Bẫy ngữ âm"

    ]

  },

  {

    "id": "vid-35",

    "youtubeId": "E7qKtAWY9Ps",

    "title": "Kỹ Năng Giải Đề TOEIC Listening Part 1: Hình Tả Người",

    "category": "listening",

    "part": "Part 1",

    "duration": "25:40",

    "level": "Căn bản (350 - 650)",

    "views": 185000,

    "thumbnailUrl": "https://img.youtube.com/vi/E7qKtAWY9Ps/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/E7qKtAWY9Ps?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Anh Le TOEIC",

    "summary": "Bóc tách mọi cấu trúc miêu tả người: vị trí, hành động tay, hướng nhìn và trang phục.",

    "keyPoints": [

      "Tập trung vào động từ hành động của nhân vật chính",

      "Quy tắc loại trừ các câu có từ sai chi tiết nền",

      "Nhận biết bẫy đồng âm khác nghĩa phổ biến"

    ],

    "tags": [

      "Part 1",

      "Hình tả người",

      "Anh Le"

    ]

  },

  {

    "id": "vid-36",

    "youtubeId": "STtXFIea5Zo",

    "title": "Từ Vựng TOEIC Listening Part 1 Cơ Bản Bắt Buộc Phải Biết",

    "category": "listening",

    "part": "Part 1",

    "duration": "18:30",

    "level": "Mọi trình độ (0 - 990)",

    "views": 89000,

    "thumbnailUrl": "https://img.youtube.com/vi/STtXFIea5Zo/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/STtXFIea5Zo?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "IIG Vietnam",

    "summary": "Bộ từ vựng chuẩn IIG hay xuất hiện nhất trong các đề thi TOEIC Part 1 thực tế.",

    "keyPoints": [

      "Các cụm động từ miêu tả động tác văn phòng (filing, typing, holding)",

      "Từ vựng mô tả đồ vật và cảnh quan (arranged, displayed, parked)",

      "Luyện phát âm chuẩn IPA để bắt nhịp khi vào bài thi"

    ],

    "tags": [

      "Part 1",

      "Từ vựng",

      "IIG Vietnam"

    ]

  },

  {

    "id": "vid-37",

    "youtubeId": "mVjQee176F8",

    "title": "Tổng Hợp 196 Từ Vựng Trọng Tâm Part 1 Kèm Hình Ảnh",

    "category": "vocab",

    "part": "Part 1",

    "duration": "32:10",

    "level": "Căn bản (350 - 650)",

    "views": 74000,

    "thumbnailUrl": "https://img.youtube.com/vi/mVjQee176F8/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/mVjQee176F8?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "My Toeic",

    "summary": "Ghi nhớ từ vựng qua hình ảnh trực quan và audio giọng đọc chuẩn bản xứ cho Part 1.",

    "keyPoints": [

      "Học theo cụm danh từ - động từ thường đi kèm",

      "Ghi nhớ ngữ cảnh sử dụng thay vì dịch từng từ đơn lẻ",

      "Phản xạ nhanh với các hành động thường gặp"

    ],

    "tags": [

      "Từ vựng",

      "Part 1",

      "Ghi nhớ nhanh"

    ]

  },

  {

    "id": "vid-38",

    "youtubeId": "atD7px5SAQY",

    "title": "Tổng Hợp Từ Vựng & Cụm Trả Lời Trực Diện Part 2",

    "category": "listening",

    "part": "Part 2",

    "duration": "22:15",

    "level": "Trung cấp (500 - 750)",

    "views": 112000,

    "thumbnailUrl": "https://img.youtube.com/vi/atD7px5SAQY/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/atD7px5SAQY?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Anh Le TOEIC",

    "summary": "Chiến thuật xử lý câu hỏi Wh-questions và câu hỏi Yes/No trong TOEIC Part 2.",

    "keyPoints": [

      "Xác định từ để hỏi trong 3 từ đầu tiên của câu",

      "Loại trừ ngay đáp án lặp từ hoặc đồng âm gây nhiễu",

      "Nắm bắt các cách trả lời gián tiếp phổ biến hiện nay"

    ],

    "tags": [

      "Part 2",

      "Từ vựng",

      "Hỏi đáp"

    ]

  },

  {

    "id": "vid-39",

    "youtubeId": "E0xHvl237Do",

    "title": "Tip Luyện Nghe TOEIC Listening Cải Thiện Phản Xạ Part 2",

    "category": "listening",

    "part": "Part 2",

    "duration": "19:45",

    "level": "Căn bản (350 - 650)",

    "views": 145000,

    "thumbnailUrl": "https://img.youtube.com/vi/E0xHvl237Do/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/E0xHvl237Do?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Anh Le TOEIC",

    "summary": "Kỹ thuật ghi nhớ từ khóa và nhận diện cách trả lời né tránh trong đề thi mới.",

    "keyPoints": [

      "Cách lắng nghe ngữ điệu và trọng âm câu",

      "Chiến lược chọn đáp án an toàn khi không nghe rõ câu hỏi",

      "Phân tích dạng câu hỏi đề nghị và lời mời"

    ],

    "tags": [

      "Part 2",

      "Mẹo nghe",

      "Phản xạ"

    ]

  },

  {

    "id": "vid-40",

    "youtubeId": "PYbshE6d3Fo",

    "title": "Bí Kíp Nghe TOEIC Listening Part 3: Tư Duy Bảng Biểu & Biểu Đồ",

    "category": "listening",

    "part": "Part 3",

    "duration": "26:30",

    "level": "Trung cấp (550 - 850)",

    "views": 92000,

    "thumbnailUrl": "https://img.youtube.com/vi/PYbshE6d3Fo/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/PYbshE6d3Fo?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Ms Thắm Toeic",

    "summary": "Kỹ thuật kết hợp mắt nhìn biểu đồ và tai bắt thông tin chi tiết trong câu hỏi Graphic Part 3.",

    "keyPoints": [

      "Quy tắc nhìn thông tin đối chiếu trên biểu đồ trước khi nghe",

      "Bắt từ khóa gián tiếp và thời gian thực hiện kế hoạch",

      "Cách chọn đáp án đúng ngay khi nhân vật vừa dứt lời"

    ],

    "tags": [

      "Part 3",

      "Biểu đồ",

      "Ms Thắm"

    ]

  },

  {

    "id": "vid-41",

    "youtubeId": "ygVSNlzwmgI",

    "title": "Chiến Thuật Làm Bài TOEIC Listening Part 3 Các Câu Hỏi Bảng Biểu",

    "category": "listening",

    "part": "Part 3",

    "duration": "21:10",

    "level": "Mọi trình độ (0 - 990)",

    "views": 68000,

    "thumbnailUrl": "https://img.youtube.com/vi/ygVSNlzwmgI/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/ygVSNlzwmgI?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "IIG Vietnam",

    "summary": "Hướng dẫn chuẩn từ IIG cách phân tích câu hỏi có sơ đồ, lịch trình và hóa đơn trong Part 3.",

    "keyPoints": [

      "Đọc trước tiêu đề cột và hàng của bảng biểu",

      "Xác định người nói: người hỏi vs người cung cấp thông tin",

      "Xử lý các tình huống đổi lịch hoặc hết chỗ"

    ],

    "tags": [

      "Part 3",

      "Bảng biểu",

      "IIG Vietnam"

    ]

  },

  {

    "id": "vid-42",

    "youtubeId": "1GtF5ETpdLE",

    "title": "Mẹo Làm Bài Đạt Điểm Tối Đa TOEIC Part 3 & Part 4",

    "category": "listening",

    "part": "Part 3",

    "duration": "34:50",

    "level": "Trung cấp (500 - 800)",

    "views": 160000,

    "thumbnailUrl": "https://img.youtube.com/vi/1GtF5ETpdLE/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/1GtF5ETpdLE?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Ms Hoa TOEIC Official",

    "summary": "Quy luật 3 ngón tay và cách đọc trước 3 câu hỏi trong thời gian chuyển tiếp giữa các đoạn.",

    "keyPoints": [

      "Phương pháp dùng 3 ngón tay giữ 3 đáp án trên đề",

      "Không dịch từng từ trong đầu, nắm ý chính của câu chuyện",

      "Nhận diện câu hỏi ngụ ý (What does the speaker imply?)"

    ],

    "tags": [

      "Part 3",

      "Part 4",

      "Quy luật 3 ngón tay"

    ]

  },

  {

    "id": "vid-43",

    "youtubeId": "XZOcv67XY0k",

    "title": "Kỹ Năng Đạt Điểm Tối Đa TOEIC Part 3: Phân Loại Dạng Câu Hỏi",

    "category": "listening",

    "part": "Part 3",

    "duration": "28:15",

    "level": "Trung cấp (550 - 850)",

    "views": 135000,

    "thumbnailUrl": "https://img.youtube.com/vi/XZOcv67XY0k/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/XZOcv67XY0k?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Anh Le TOEIC",

    "summary": "Chi tiết các nhóm câu hỏi: mục đích cuộc gọi, nghề nghiệp người nói, vấn đề phát sinh và hành động tiếp theo.",

    "keyPoints": [

      "Câu hỏi chủ đề (main topic): nghe trong 2 lượt nói đầu tiên",

      "Câu hỏi chi tiết (detail): chú ý từ nối However, Unfortunately",

      "Câu hỏi hành động tương lai (next step): nghe ở lượt nói cuối cùng"

    ],

    "tags": [

      "Part 3",

      "Phân loại",

      "Chiến thuật"

    ]

  },

  {

    "id": "vid-44",

    "youtubeId": "IBflD8Q_jUs",

    "title": "Chiến Thuật Nghe Part 3 Cập Nhật Xu Hướng Đề Thi Mới",

    "category": "listening",

    "part": "Part 3",

    "duration": "24:40",

    "level": "Nâng cao (650 - 900)",

    "views": 88000,

    "thumbnailUrl": "https://img.youtube.com/vi/IBflD8Q_jUs/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/IBflD8Q_jUs?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Ms Thắm Toeic",

    "summary": "Phân tích các đoạn đối thoại 3 người nói và cách theo dõi lượt thoại mượt mà không bị rối.",

    "keyPoints": [

      "Nhận diện sự thay đổi giọng nói giữa các nhân vật",

      "Xác định ai là người đưa ra quyết định cuối cùng",

      "Mẹo xử lý câu hỏi giọng điệu thái độ"

    ],

    "tags": [

      "Part 3",

      "3 người nói",

      "Đề mới"

    ]

  },

  {

    "id": "vid-45",

    "youtubeId": "qYJMSum1F6U",

    "title": "Tổng Hợp Các Dạng Bài Khó Nhất Trong TOEIC Listening Part 3",

    "category": "listening",

    "part": "Part 3",

    "duration": "27:55",

    "level": "Nâng cao (700 - 950)",

    "views": 79000,

    "thumbnailUrl": "https://img.youtube.com/vi/qYJMSum1F6U/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/qYJMSum1F6U?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Ms Thắm Toeic",

    "summary": "Giải chi tiết các bẫy khó về ngữ cảnh và paraphrase nâng cao trong các chủ đề kinh doanh.",

    "keyPoints": [

      "Bẫy phủ định gián tiếp và từ đồng nghĩa cấp độ C1",

      "Cách dự đoán nội dung cuộc trò chuyện từ câu hỏi",

      "Rèn luyện phản xạ ghi nhớ ngắn hạn khi nghe"

    ],

    "tags": [

      "Part 3",

      "Bẫy nâng cao",

      "Paraphrase"

    ]

  },

  {

    "id": "vid-46",

    "youtubeId": "1DxwmWTvfQI",

    "title": "Luyện Nghe TOEIC Listening Part 4: Các Thể Loại Bài Nói Đơn",

    "category": "listening",

    "part": "Part 4",

    "duration": "30:20",

    "level": "Căn bản (450 - 750)",

    "views": 104000,

    "thumbnailUrl": "https://img.youtube.com/vi/1DxwmWTvfQI/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/1DxwmWTvfQI?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Ms Hoa TOEIC Official",

    "summary": "Bóc tách cấu trúc chuẩn của 6 thể loại bài nói Part 4: Thông báo, Tin nhắn thoại, Bản tin, Giới thiệu.",

    "keyPoints": [

      "Cấu trúc 3 phần chuẩn của bài độc thoại (Mở đầu - Nội dung - Kêu gọi hành động)",

      "Nắm bắt từ báo hiệu chuyển ý: Now, Please remember, If you're interested",

      "Chiến lược đọc trước câu hỏi nhanh gọn"

    ],

    "tags": [

      "Part 4",

      "Bài nói đơn",

      "Ms Hoa"

    ]

  },

  {

    "id": "vid-47",

    "youtubeId": "CHrLoq1wCM4",

    "title": "Chiến Thuật Làm Bài Thi TOEIC Part 4 Đạt Điểm Cao",

    "category": "listening",

    "part": "Part 4",

    "duration": "29:15",

    "level": "Trung cấp (550 - 850)",

    "views": 95000,

    "thumbnailUrl": "https://img.youtube.com/vi/CHrLoq1wCM4/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/CHrLoq1wCM4?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Ms Hoa TOEIC Official",

    "summary": "Phương pháp tư duy logic và kỹ thuật nghe bắt keyword cho các bài thông báo tại sân bay, siêu thị.",

    "keyPoints": [

      "Dạng bài thông báo công cộng (Public Announcement)",

      "Dạng bài tin nhắn thoại ghi âm (Recorded Message)",

      "Cách khoanh vùng vị trí câu trả lời theo thứ tự bài nói"

    ],

    "tags": [

      "Part 4",

      "Chiến thuật",

      "Keywords"

    ]

  },

  {

    "id": "vid-48",

    "youtubeId": "I_9AgWzIF9I",

    "title": "Chữa Chi Tiết Đề Thi TOEIC Listening Part 4 Thực Chiến",

    "category": "listening",

    "part": "Part 4",

    "duration": "33:40",

    "level": "Trung cấp (500 - 800)",

    "views": 82000,

    "thumbnailUrl": "https://img.youtube.com/vi/I_9AgWzIF9I/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/I_9AgWzIF9I?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Ms Hoa TOEIC Official",

    "summary": "Thực hành giải trọn bộ 30 câu hỏi Part 4 từ bộ đề ETS mới nhất kèm giải thích chi tiết.",

    "keyPoints": [

      "Chữa từng câu và chỉ rõ vị trí chứa đáp án trong audio transcript",

      "Rút ra danh sách từ vựng đồng nghĩa hay gặp",

      "Khắc phục thói quen dịch nghĩa chậm"

    ],

    "tags": [

      "Part 4",

      "Chữa đề",

      "ETS"

    ]

  },

  {

    "id": "vid-49",

    "youtubeId": "5vRtE6xpotY",

    "title": "Giải Đề TOEIC Reading Part 5: Dạng 1 - Vị Trí Từ Loại",

    "category": "reading",

    "part": "Part 5",

    "duration": "21:30",

    "level": "Căn bản (350 - 650)",

    "views": 210000,

    "thumbnailUrl": "https://img.youtube.com/vi/5vRtE6xpotY/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/5vRtE6xpotY?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Anh Le TOEIC",

    "summary": "Mẹo nhìn trước ngó sau nhận diện vị trí Danh từ, Động từ, Tính từ, Trạng từ trong 3 giây.",

    "keyPoints": [

      "Nhận diện đuôi từ loại đặc trưng (-ment, -tion, -ive, -ly, -ous)",

      "Quy tắc trật tự từ trong cụm danh từ: a/an/the + Adv + Adj + Noun",

      "Xử lý các trường hợp ngoại lệ từ loại đặc biệt"

    ],

    "tags": [

      "Part 5",

      "Từ loại",

      "Anh Le"

    ]

  },

  {

    "id": "vid-50",

    "youtubeId": "W0Vm6pzVHY4",

    "title": "Kỹ Năng Giải Đề TOEIC Part 5: Dạng Câu Liên Từ & Giới Từ",

    "category": "reading",

    "part": "Part 5",

    "duration": "23:45",

    "level": "Trung cấp (500 - 750)",

    "views": 130000,

    "thumbnailUrl": "https://img.youtube.com/vi/W0Vm6pzVHY4/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/W0Vm6pzVHY4?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Anh Le TOEIC",

    "summary": "Phân biệt rạch ròi giữa Liên từ (sau là mệnh đề) và Giới từ (sau là danh từ/cụm danh từ).",

    "keyPoints": [

      "Phân biệt Although / Despite / In spite of",

      "Phân biệt Because / Because of / Due to",

      "Các cụm giới từ kép chỉ thời gian và nơi chốn"

    ],

    "tags": [

      "Part 5",

      "Liên từ",

      "Giới từ"

    ]

  },

  {

    "id": "vid-51",

    "youtubeId": "AGHinY-1yBM",

    "title": "Chuỗi Bài Giảng Ngữ Pháp Reading Part 5: Các Thì Cơ Bản",

    "category": "grammar",

    "part": "Part 5",

    "duration": "38:10",

    "level": "Căn bản (300 - 600)",

    "views": 175000,

    "thumbnailUrl": "https://img.youtube.com/vi/AGHinY-1yBM/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/AGHinY-1yBM?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Ms Hoa TOEIC Official",

    "summary": "Hệ thống toàn bộ 6 thì trọng tâm xuất hiện với tần suất 90% trong đề thi TOEIC.",

    "keyPoints": [

      "Dấu hiệu nhận biết các thì qua trạng từ chỉ thời gian",

      "Sự phối hợp thì trong câu điều kiện và mệnh đề thời gian",

      "Mẹo loại suy đáp án sai thì không cần dịch nghĩa"

    ],

    "tags": [

      "Part 5",

      "Ngữ pháp",

      "Thì động từ"

    ]

  },

  {

    "id": "vid-52",

    "youtubeId": "52x_-neig7E",

    "title": "Chiến Thuật Quét Nhanh 30 Câu Part 5 Trong 12 Phút",

    "category": "reading",

    "part": "Part 5",

    "duration": "26:50",

    "level": "Trung cấp (500 - 850)",

    "views": 152000,

    "thumbnailUrl": "https://img.youtube.com/vi/52x_-neig7E/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/52x_-neig7E?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Ms Hoa TOEIC Official",

    "summary": "Phân bổ thời gian khoa học cho Part 5 để dành trọn vẹn 55 phút cho các đoạn văn dài Part 7.",

    "keyPoints": [

      "Nhóm câu ngữ pháp: giải quyết dưới 15 giây/câu",

      "Nhóm câu từ vựng: định vị cụm cố định (collocation) thay vì dịch cả câu",

      "Không sa đà vào 1-2 câu quá khó"

    ],

    "tags": [

      "Part 5",

      "Quản lý thời gian",

      "Tốc độ làm bài"

    ]

  },

  {

    "id": "vid-53",

    "youtubeId": "rSBAbDynxUc",

    "title": "Tổng Hợp Toàn Bộ Ngữ Pháp TOEIC Trọng Điểm Mới Nhất",

    "category": "grammar",

    "part": "Ngữ pháp",

    "duration": "45:00",

    "level": "Mọi trình độ (0 - 990)",

    "views": 290000,

    "thumbnailUrl": "https://img.youtube.com/vi/rSBAbDynxUc/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/rSBAbDynxUc?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Anh Le TOEIC",

    "summary": "Hệ thống hóa ngữ pháp TOEIC: Câu bị động, Mệnh đề quan hệ rút gọn, Câu điều kiện và So sánh.",

    "keyPoints": [

      "Rút gọn mệnh đề quan hệ chủ động (-ing) và bị động (-ed)",

      "Đảo ngữ câu điều kiện loại 1, 2, 3",

      "Các tính từ và phân từ dễ gây nhầm lẫn"

    ],

    "tags": [

      "Ngữ pháp",

      "Trọng điểm",

      "Anh Le"

    ]

  },

  {

    "id": "vid-54",

    "youtubeId": "3KwaqluGrbo",

    "title": "TOEIC Reading Part 6: Text Completion Full Practice Test",

    "category": "reading",

    "part": "Part 6",

    "duration": "28:30",

    "level": "Trung cấp (500 - 800)",

    "views": 84000,

    "thumbnailUrl": "https://img.youtube.com/vi/3KwaqluGrbo/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/3KwaqluGrbo?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "English Exam Essentials",

    "summary": "Luyện tập trọn vẹn 16 câu hỏi điền đoạn văn Part 6 với phần chữa và giải thích chi tiết bằng tiếng Anh.",

    "keyPoints": [

      "Xử lý dạng câu điền câu hoàn chỉnh vào văn bản",

      "Xác định tính liên kết mạch lạc và từ nối văn bản",

      "Các thể loại văn bản thường gặp: memo, email, notice, article"

    ],

    "tags": [

      "Part 6",

      "Text Completion",

      "Luyện đề"

    ]

  },

  {

    "id": "vid-55",

    "youtubeId": "tJfFUEiBT8w",

    "title": "TOEIC Reading Part 6: Kỹ Thuật Điền Câu Vào Chỗ Trống",

    "category": "reading",

    "part": "Part 6",

    "duration": "22:40",

    "level": "Mọi trình độ (0 - 990)",

    "views": 96000,

    "thumbnailUrl": "https://img.youtube.com/vi/tJfFUEiBT8w/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/tJfFUEiBT8w?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "IIG Vietnam",

    "summary": "Hướng dẫn chuẩn IIG cách giải quyết dạng câu hỏi điền câu khó nhất trong Part 6.",

    "keyPoints": [

      "Quy tắc đọc câu đứng trước và câu đứng sau chỗ trống",

      "Dấu hiệu đại từ chỉ định (this, that, these, such)",

      "Loại bỏ đáp án lạc đề hoặc mâu thuẫn về mốc thời gian"

    ],

    "tags": [

      "Part 6",

      "Điền câu",

      "IIG Vietnam"

    ]

  },

  {

    "id": "vid-56",

    "youtubeId": "i2UbSghQY5M",

    "title": "Mẹo Nhìn Là Biết Đáp Án Loại Câu Điền Nguyên Câu Part 6",

    "category": "reading",

    "part": "Part 6",

    "duration": "20:15",

    "level": "Trung cấp (550 - 850)",

    "views": 110000,

    "thumbnailUrl": "https://img.youtube.com/vi/i2UbSghQY5M/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/i2UbSghQY5M?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Ms Thắm Toeic",

    "summary": "Chiến thuật bóc tách logic mạch văn và loại trừ đáp án nhanh cho dạng câu hỏi điền câu.",

    "keyPoints": [

      "Tìm từ khóa liên kết ngữ nghĩa giữa các câu",

      "Xác định văn phong: trang trọng (formal) vs thân mật (informal)",

      "Kiểm tra tính nhất quán về chủ ngữ của đoạn văn"

    ],

    "tags": [

      "Part 6",

      "Mẹo làm bài",

      "Ms Thắm"

    ]

  },

  {

    "id": "vid-57",

    "youtubeId": "oEmzTPz4wfQ",

    "title": "Cấu Trúc Đề Thi & Phương Pháp Làm Bài Hiệu Quả Part 6",

    "category": "reading",

    "part": "Part 6",

    "duration": "24:50",

    "level": "Căn bản (350 - 650)",

    "views": 65000,

    "thumbnailUrl": "https://img.youtube.com/vi/oEmzTPz4wfQ/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/oEmzTPz4wfQ?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "IIG Vietnam",

    "summary": "Phân tích 4 dạng câu hỏi cốt lõi trong Part 6 và lộ trình làm bài tối ưu thời gian.",

    "keyPoints": [

      "Câu hỏi từ vựng ngữ cảnh (contextual vocabulary)",

      "Câu hỏi ngữ pháp thì và dạng động từ",

      "Chiến lược xử lý 4 bài đọc trong 8-10 phút"

    ],

    "tags": [

      "Part 6",

      "Cấu trúc đề",

      "IIG Vietnam"

    ]

  },

  {

    "id": "vid-58",

    "youtubeId": "cBcBnAr_ntw",

    "title": "Hướng Dẫn Bóc Tách Bài Đọc Part 6 Từng Bước Cho Người Mới",

    "category": "reading",

    "part": "Part 6",

    "duration": "19:20",

    "level": "Căn bản (300 - 600)",

    "views": 58000,

    "thumbnailUrl": "https://img.youtube.com/vi/cBcBnAr_ntw/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/cBcBnAr_ntw?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "XINH TƯƠI TOEIC",

    "summary": "Phương pháp dịch hiểu nhanh đoạn văn và nắm bắt ý đồ tác giả mà không bị vướng từ mới.",

    "keyPoints": [

      "Đọc tiêu đề và dòng người gửi - người nhận trước tiên",

      "Tập trung vào câu đầu tiên của mỗi đoạn văn",

      "Mẹo ghi nhớ từ nối phổ biến (Therefore, However, Furthermore)"

    ],

    "tags": [

      "Part 6",

      "Người mới bắt đầu",

      "Bóc tách"

    ]

  },

  {

    "id": "vid-59",

    "youtubeId": "-J6TjDq-ryE",

    "title": "3 Bước Để Xử Lý Đoạn Đọc Part 7 Siêu Nhanh & Chuẩn Xác",

    "category": "reading",

    "part": "Part 7",

    "duration": "27:10",

    "level": "Trung cấp (550 - 850)",

    "views": 240000,

    "thumbnailUrl": "https://img.youtube.com/vi/-J6TjDq-ryE/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/-J6TjDq-ryE?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Anh Le TOEIC",

    "summary": "Quy trình 3 bước xử lý đoạn đơn và đoạn kép: Đọc câu hỏi, Định vị đoạn chứa thông tin, Đối chiếu đáp án.",

    "keyPoints": [

      "Bước 1: Đọc câu hỏi xác định từ khóa và dạng câu (chi tiết vs suy luận)",

      "Bước 2: Dùng kỹ thuật Scanning tìm đúng vị trí từ khóa trong bài đọc",

      "Bước 3: Nhận diện cách diễn đạt tương đương (paraphrase) của đáp án đúng"

    ],

    "tags": [

      "Part 7",

      "3 bước",

      "Anh Le"

    ]

  },

  {

    "id": "vid-60",

    "youtubeId": "39Db8GPSpxQ",

    "title": "600 Từ Vựng TOEIC Chủ Đề Conferences (Hội Nghị & Sự Kiện)",

    "category": "vocab",

    "part": "Từ vựng",

    "duration": "17:40",

    "level": "Căn bản (350 - 650)",

    "views": 82000,

    "thumbnailUrl": "https://img.youtube.com/vi/39Db8GPSpxQ/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/39Db8GPSpxQ?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Mun English",

    "summary": "Học từ vựng chủ đề hội nghị, hội thảo kèm phát âm chuẩn, câu ví dụ và bài tập dịch nghĩa.",

    "keyPoints": [

      "Các từ khóa: accommodate, attend, register, session, keynote speaker",

      "Luyện nghe câu thoại thực tế chứa từ vựng trong bài thi",

      "Ghi nhớ từ gia đình (Word Family) của từng từ vựng"

    ],

    "tags": [

      "Từ vựng",

      "Conferences",

      "600 từ"

    ]

  },

  {

    "id": "vid-61",

    "youtubeId": "7DznJwNFxnE",

    "title": "600 Từ Vựng TOEIC Chủ Đề Computers & Công Nghệ Văn Phòng",

    "category": "vocab",

    "part": "Từ vựng",

    "duration": "16:50",

    "level": "Căn bản (350 - 650)",

    "views": 79000,

    "thumbnailUrl": "https://img.youtube.com/vi/7DznJwNFxnE/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/7DznJwNFxnE?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Mun English",

    "summary": "Bộ từ vựng máy tính, phần mềm và kỹ thuật công nghệ thông tin văn phòng thường xuất hiện trong TOEIC.",

    "keyPoints": [

      "Các từ khóa: access, allocate, compatible, delete, duplicate, failure",

      "Ngữ cảnh sử dụng trong email kỹ thuật và thông báo nội bộ",

      "Thực hành nghe và điền từ nhanh"

    ],

    "tags": [

      "Từ vựng",

      "Computers",

      "Công nghệ"

    ]

  },

  {

    "id": "vid-62",

    "youtubeId": "NgonMfeKsuA",

    "title": "600 Từ Vựng TOEIC Thường Gặp Nhất Trong Đề Thi Mới",

    "category": "vocab",

    "part": "Từ vựng",

    "duration": "35:10",

    "level": "Mọi trình độ (0 - 990)",

    "views": 195000,

    "thumbnailUrl": "https://img.youtube.com/vi/NgonMfeKsuA/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/NgonMfeKsuA?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "TOEIC Listening Mastery",

    "summary": "Tuyển tập những từ vựng có tần suất lặp lại cao nhất trong các bộ đề ETS TOEIC gần đây.",

    "keyPoints": [

      "Phân loại từ vựng theo chủ đề: Hợp đồng, Tiếp thị, Nhân sự, Tài chính",

      "Luyện phản xạ nghe từ vựng qua giọng đọc bản ngữ",

      "Các cặp từ dễ gây nhầm lẫn về ngữ nghĩa"

    ],

    "tags": [

      "Từ vựng",

      "Hay gặp",

      "ETS TOEIC"

    ]

  },

  {

    "id": "vid-63",

    "youtubeId": "ZgokJC8e43g",

    "title": "Từ Vựng TOEIC Siêu Tốc: Chủ Đề Quản Lý & Vận Hành Doanh Nghiệp",

    "category": "vocab",

    "part": "Từ vựng",

    "duration": "24:30",

    "level": "Trung cấp (500 - 750)",

    "views": 87000,

    "thumbnailUrl": "https://img.youtube.com/vi/ZgokJC8e43g/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/ZgokJC8e43g?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Ms Hoa TOEIC Official",

    "summary": "Khám phá các thuật ngữ quản trị nhân sự, giám sát dự án và điều hành doanh nghiệp trong TOEIC.",

    "keyPoints": [

      "Thuật ngữ: supervise, delegate, evaluate, promote, procedure",

      "Collocation đi kèm với danh từ quản trị",

      "Áp dụng trực tiếp vào câu hỏi Part 5 và đoạn văn Part 7"

    ],

    "tags": [

      "Từ vựng",

      "Quản lý",

      "Ms Hoa"

    ]

  },

  {

    "id": "vid-64",

    "youtubeId": "1_9gQ3Q49XQ",

    "title": "Lộ Trình Ôn Thi TOEIC Chi Tiết Từ Mất Gốc Lên 750+",

    "category": "tips",

    "part": "Chữa đề",

    "duration": "25:10",

    "level": "Mọi trình độ (0 - 990)",

    "views": 310000,

    "thumbnailUrl": "https://img.youtube.com/vi/1_9gQ3Q49XQ/hqdefault.jpg",

    "videoUrl": "https://www.youtube-nocookie.com/embed/1_9gQ3Q49XQ?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1",

    "instructor": "Anh Le TOEIC",

    "summary": "Kế hoạch tự học chi tiết theo từng giai đoạn: 0-350, 350-550 và 550-750+ với tài liệu chuẩn.",

    "keyPoints": [

      "Giai đoạn 1: Nắm chắc ngữ pháp nền và phát âm chuẩn",

      "Giai đoạn 2: Luyện kỹ năng từng Part và bóc tách bẫy",

      "Giai đoạn 3: Luyện đề bấm giờ thực tế và phân tích lỗi sai"

    ],

    "tags": [

      "Lộ trình",

      "Mất gốc",

      "750+"

    ]

  },


  {
    "youtubeId": "az0qiPzQhvg",
    "title": "TOEIC Listening Part 2: C?c d?ng c?u h?i b?t bu?c ph?i bi?t",
    "category": "listening",
    "part": "Part 2",
    "duration": "23:30",
    "level": "Trung c?p (450 - 650)",
    "views": 0,
    "instructor": "Ms Th?m TOEIC",
    "summary": "Nh?n di?n nhanh d?ng c?u h?i Part 2 v? ch?n ??p ?n ph? h?p trong th?i gian ng?n.",
    "keyPoints": [
      "Ph?n bi?t c?u h?i Wh-, Yes/No v? c?u h?i l?a ch?n",
      "Nh?n di?n t? kh?a v? lo?i ??p ?n nhi?u",
      "Luy?n ph?n x? nghe c?u h?i ng?n"
    ],
    "tags": [
      "Part 2",
      "Listening",
      "Chi?n thu?t",
      "C?u h?i - ??p"
    ],
    "id": "vid-65",
    "thumbnailUrl": "https://img.youtube.com/vi/az0qiPzQhvg/hqdefault.jpg",
    "videoUrl": "https://www.youtube-nocookie.com/embed/az0qiPzQhvg?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1"
  },

  {
    "youtubeId": "QLuxFf6sIOw",
    "title": "K? n?ng x? l? Part 2 TOEIC Listening",
    "category": "listening",
    "part": "Part 2",
    "duration": "17:48",
    "level": "Trung c?p (450 - 650)",
    "views": 0,
    "instructor": "Anh Le TOEIC",
    "summary": "H??ng d?n x? l? c?c c?u h?i v? ??p ?n th??ng g?p trong TOEIC Listening Part 2.",
    "keyPoints": [
      "Nghe tr?ng ?m t? ?? tr?nh b?y ?m thanh",
      "Lo?i ??p ?n sai lo?i c?u h?i",
      "T?ng t?c ?? ph?n h?i khi nghe"
    ],
    "tags": [
      "Part 2",
      "Listening",
      "B?y nghe"
    ],
    "id": "vid-66",
    "thumbnailUrl": "https://img.youtube.com/vi/QLuxFf6sIOw/hqdefault.jpg",
    "videoUrl": "https://www.youtube-nocookie.com/embed/QLuxFf6sIOw?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1"
  },

  {
    "youtubeId": "6Bg3towvXeE",
    "title": "B? k?p ??t ?i?m cao TOEIC Listening Part 3",
    "category": "listening",
    "part": "Part 3",
    "duration": "09:31",
    "level": "Trung c?p - N?ng cao (550 - 850)",
    "views": 0,
    "instructor": "Anh Le TOEIC",
    "summary": "Chi?n thu?t ??c tr??c c?u h?i v? b?t ? ch?nh trong c?c ?o?n h?i tho?i Part 3.",
    "keyPoints": [
      "??c c?u h?i tr??c khi audio b?t ??u",
      "Theo d?i ng??i n?i v? m?c ??ch h?i tho?i",
      "Ghi nh? t? ??ng ngh?a trong ??p ?n"
    ],
    "tags": [
      "Part 3",
      "Listening",
      "H?i tho?i"
    ],
    "id": "vid-67",
    "thumbnailUrl": "https://img.youtube.com/vi/6Bg3towvXeE/hqdefault.jpg",
    "videoUrl": "https://www.youtube-nocookie.com/embed/6Bg3towvXeE?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1"
  },

  {
    "youtubeId": "AiNFM1tb5b0",
    "title": "Gi?i ?? TOEIC Listening Part 3 chi ti?t",
    "category": "listening",
    "part": "Part 3",
    "duration": "20:45",
    "level": "Trung c?p - N?ng cao (550 - 850)",
    "views": 0,
    "instructor": "IIG Vi?t Nam",
    "summary": "Gi?i th?ch format v? c?ch ph?n t?ch ?o?n h?i tho?i TOEIC Listening Part 3.",
    "keyPoints": [
      "Ph?n t?ch c?u h?i theo th?ng tin c?n t?m",
      "Theo d?i paraphrase trong audio",
      "Ki?m tra ??p ?n b?ng b?ng ch?ng nghe ???c"
    ],
    "tags": [
      "Part 3",
      "Listening",
      "Gi?i ??",
      "IIG"
    ],
    "id": "vid-68",
    "thumbnailUrl": "https://img.youtube.com/vi/AiNFM1tb5b0/hqdefault.jpg",
    "videoUrl": "https://www.youtube-nocookie.com/embed/AiNFM1tb5b0?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1"
  },

  {
    "youtubeId": "C-A7ED0lkFU",
    "title": "C?ch ch?n ??ng t? ??ng trong TOEIC Part 5",
    "category": "grammar",
    "part": "Part 5",
    "duration": "35:25",
    "level": "Trung c?p (450 - 700)",
    "views": 0,
    "instructor": "XINH T??I TOEIC",
    "summary": "C?ng c? c?ch nh?n di?n v? tr? v? d?ng ??ng t? trong c?u h?i TOEIC Part 5.",
    "keyPoints": [
      "Nh?n di?n ch? ng? v? ??ng t? ch?nh",
      "Ph?n bi?t th?, th? b? ??ng v? d?ng nguy?n m?u",
      "Lo?i ??p ?n sai c?u tr?c tr??c khi x?t ngh?a"
    ],
    "tags": [
      "Part 5",
      "Ng? ph?p",
      "??ng t?",
      "Word form"
    ],
    "id": "vid-69",
    "thumbnailUrl": "https://img.youtube.com/vi/C-A7ED0lkFU/hqdefault.jpg",
    "videoUrl": "https://www.youtube-nocookie.com/embed/C-A7ED0lkFU?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1"
  },

  {
    "youtubeId": "_mMN3Wp-OnY",
    "title": "H??ng d?n l?m TOEIC Reading Part 7 ??t ?i?m cao",
    "category": "reading",
    "part": "Part 7",
    "duration": "03:44",
    "level": "Trung c?p - N?ng cao (550 - 850)",
    "views": 0,
    "instructor": "IIG Vi?t Nam",
    "summary": "T?ng quan c?ch ??c v? t?m b?ng ch?ng trong b?i ??c TOEIC Reading Part 7.",
    "keyPoints": [
      "X?c ??nh d?ng v?n b?n v? m?c ??ch ??c",
      "T?m th?ng tin theo t? kh?a v? paraphrase",
      "??c c?u h?i tr??c khi qu?t ?o?n v?n"
    ],
    "tags": [
      "Part 7",
      "Reading",
      "Chi?n thu?t ??c",
      "IIG"
    ],
    "id": "vid-70",
    "thumbnailUrl": "https://img.youtube.com/vi/_mMN3Wp-OnY/hqdefault.jpg",
    "videoUrl": "https://www.youtube-nocookie.com/embed/_mMN3Wp-OnY?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1"
  },

  {
    "youtubeId": "fEJUy8dTm6s",
    "title": "B? k?p ??c hi?u TOEIC Reading Part 7",
    "category": "reading",
    "part": "Part 7",
    "duration": "17:30",
    "level": "Trung c?p - N?ng cao (550 - 850)",
    "views": 0,
    "instructor": "Anh Le TOEIC",
    "summary": "Luy?n k? n?ng ??c hi?u v? x? l? c?u h?i ??n, ??i v? nhi?u ?o?n trong Part 7.",
    "keyPoints": [
      "??c nhanh nh?ng v?n gi? m?ch th?ng tin",
      "Ph?n bi?t c?u h?i chi ti?t v? suy lu?n",
      "??i chi?u ??p ?n v?i ??ng ?o?n ch?a b?ng ch?ng"
    ],
    "tags": [
      "Part 7",
      "Reading",
      "??c hi?u"
    ],
    "id": "vid-71",
    "thumbnailUrl": "https://img.youtube.com/vi/fEJUy8dTm6s/hqdefault.jpg",
    "videoUrl": "https://www.youtube-nocookie.com/embed/fEJUy8dTm6s?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1"
  },

  {
    "youtubeId": "NWAUdXdUxK8",
    "title": "600 t? v?ng TOEIC: Lesson 1 Contracts",
    "category": "vocab",
    "part": "T? v?ng",
    "duration": "29:40",
    "level": "C? b?n - Trung c?p (350 - 650)",
    "views": 0,
    "instructor": "Iris Academy",
    "summary": "H?c nh?m t? v?ng ch? ?? h?p ??ng th??ng g?p trong TOEIC.",
    "keyPoints": [
      "T? v?ng v? c?m t? v? h?p ??ng",
      "V? d? theo ng? c?nh c?ng s?",
      "?n l?i b?ng c?ch ??t c?u ng?n"
    ],
    "tags": [
      "T? v?ng",
      "Contracts",
      "Business English"
    ],
    "id": "vid-72",
    "thumbnailUrl": "https://img.youtube.com/vi/NWAUdXdUxK8/hqdefault.jpg",
    "videoUrl": "https://www.youtube-nocookie.com/embed/NWAUdXdUxK8?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1"
  },

  {
    "youtubeId": "O7_R_xjC2fI",
    "title": "T? h?c t? v?ng TOEIC Lesson 1: Contract",
    "category": "vocab",
    "part": "T? v?ng",
    "duration": "09:05",
    "level": "C? b?n (300 - 550)",
    "views": 0,
    "instructor": "I'm Mary",
    "summary": "B?i h?c t? v?ng Contract k?m b?i t?p ghi nh? v? ?p d?ng.",
    "keyPoints": [
      "Ghi nh? t? theo nh?m ngh?a",
      "Luy?n nghe ph?t ?m t?ng t?",
      "?p d?ng t? trong c?u TOEIC"
    ],
    "tags": [
      "T? v?ng",
      "Contract",
      "B?i t?p"
    ],
    "id": "vid-73",
    "thumbnailUrl": "https://img.youtube.com/vi/O7_R_xjC2fI/hqdefault.jpg",
    "videoUrl": "https://www.youtube-nocookie.com/embed/O7_R_xjC2fI?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1"
  },

  {
    "youtubeId": "YzNF-vA7d6E",
    "title": "100 c?m ??ng t? TOEIC th??ng d?ng",
    "category": "vocab",
    "part": "T? v?ng",
    "duration": "1:40:32",
    "level": "Trung c?p - N?ng cao (550 - 850)",
    "views": 0,
    "instructor": "LI?N TOEIC",
    "summary": "T?ng h?p c?m ??ng t? v? c?ch d?ng trong ng? c?nh TOEIC Listening v? Reading.",
    "keyPoints": [
      "Nh?n di?n phrasal verbs trong b?i ??c",
      "Nghe c?m t? trong t?c ?? t? nhi?n",
      "?n theo c?m thay v? h?c t?ng t? r?i"
    ],
    "tags": [
      "T? v?ng",
      "Phrasal verbs",
      "Listening",
      "Reading"
    ],
    "id": "vid-74",
    "thumbnailUrl": "https://img.youtube.com/vi/YzNF-vA7d6E/hqdefault.jpg",
    "videoUrl": "https://www.youtube-nocookie.com/embed/YzNF-vA7d6E?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1"
  },
];



interface VideoLessonsPageProps {

  onNavigate: (path: string) => void;

  onOpenAuth?: (tab?: 'login' | 'register') => void;

  onOpenRBAC?: () => void;

}



export const VideoLessonsPage: React.FC<VideoLessonsPageProps> = ({

  onNavigate,

  onOpenAuth,

  onOpenRBAC,

}) => {

  const { user } = useAuth();

  const [videos, setVideos] = useState<VideoLesson[]>(() => getSwrCache<VideoLesson[]>('videos:list') || VIDEO_LESSONS);

  useEffect(() => {
    api.getVideoLessons()
      .then((res) => {
        if (res && res.videos && res.videos.length > 0) {
          setSwrCache('videos:list', res.videos);
          setVideos(res.videos);
        }
      })

      .catch(() => {});

  }, []);



  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedPart, setSelectedPart] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'default' | 'views'>('default');
  const [showMobileFilters, setShowMobileFilters] = useState<boolean>(false);

  const [searchQuery, setSearchQuery] = useState('');

  const [activeVideo, setActiveVideo] = useState<VideoLesson | null>(null);
  const videoProgressStorageKey = user?.id ? `toeic_video_watch_history_u${user.id}` : 'toeic_video_watch_history_guest';
  const [videoProgress, setVideoProgress] = useState<VideoWatchHistory>(() => readVideoWatchHistory(videoProgressStorageKey));
  const videoProgressRef = useRef<VideoWatchHistory>(videoProgress);
  const videoIframeRef = useRef<HTMLIFrameElement | null>(null);
  const youtubePlayerRef = useRef<any>(null);
  const progressTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    const next = readVideoWatchHistory(videoProgressStorageKey);
    videoProgressRef.current = next;
    setVideoProgress(next);
  }, [videoProgressStorageKey]);

  const writeVideoProgress = (videoId: string, positionSeconds: number, durationSeconds: number, status?: VideoWatchProgress['status']) => {
    const safePosition = Math.max(0, Math.floor(positionSeconds || 0));
    const safeDuration = Math.max(0, Math.floor(durationSeconds || 0));
    const previous = videoProgressRef.current[videoId];
    const nextStatus = status || (safeDuration > 0 && safePosition / safeDuration >= 0.9 ? 'completed' : 'in_progress');
    const next: VideoWatchHistory = {
      ...videoProgressRef.current,
      [videoId]: {
        positionSeconds: nextStatus === 'completed' ? safeDuration : safePosition,
        durationSeconds: safeDuration || previous?.durationSeconds || 0,
        status: nextStatus,
        updatedAt: Date.now(),
      },
    };
    videoProgressRef.current = next;
    setVideoProgress(next);
    try {
      localStorage.setItem(videoProgressStorageKey, JSON.stringify(next));
    } catch {
      // Local history is best effort when browser storage is unavailable.
    }
  };

  useEffect(() => {
    let disposed = false;
    const saved = activeVideo ? videoProgressRef.current[activeVideo.id] : undefined;

    const captureProgress = () => {
      const player = youtubePlayerRef.current;
      if (!activeVideo || !player || typeof player.getCurrentTime !== 'function') return;
      const position = Number(player.getCurrentTime()) || 0;
      const duration = Number(player.getDuration?.()) || saved?.durationSeconds || 0;
      if (position > 0 || duration > 0) writeVideoProgress(activeVideo.id, position, duration);
    };

    const stopTracking = () => {
      if (progressTimerRef.current) clearInterval(progressTimerRef.current);
      progressTimerRef.current = null;
      captureProgress();
      youtubePlayerRef.current?.destroy?.();
      youtubePlayerRef.current = null;
    };

    if (!activeVideo) {
      stopTracking();
      return undefined;
    }

    loadYoutubeIframeApi()
      .then((YT) => {
        if (disposed || !videoIframeRef.current) return;
        youtubePlayerRef.current = new YT.Player(videoIframeRef.current, {
          events: {
            onReady: (event: any) => {
              if (saved?.status === 'in_progress' && saved.positionSeconds > 5) {
                event.target.seekTo(saved.positionSeconds, true);
              }
              event.target.playVideo?.();
              progressTimerRef.current = setInterval(captureProgress, 5000);
            },
            onStateChange: (event: any) => {
              if (event.data === 0) {
                const duration = Number(event.target.getDuration?.()) || saved?.durationSeconds || 0;
                writeVideoProgress(activeVideo.id, duration, duration, 'completed');
              }
            },
          },
        });
      })
      .catch(() => {
        // The card history still records the last known position if the API is unavailable.
      });

    return () => {
      disposed = true;
      stopTracking();
    };
  }, [activeVideo?.id, videoProgressStorageKey]);

  const [videoAiSummary, setVideoAiSummary] = useState<any>(null);
  const [videoAiLoading, setVideoAiLoading] = useState(false);
  const [videoQuizAns, setVideoQuizAns] = useState<Record<number, number>>({});

  useEffect(() => {
    setVideoAiSummary(null);
    setVideoQuizAns({});
  }, [activeVideo?.id]);

  const videoDeeplinkHandledRef = useRef(false);
  useEffect(() => {
    if (videoDeeplinkHandledRef.current || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const targetVideoId = params.get('video');
    const targetQ = params.get('q');
    if (targetQ) {
      setSearchQuery(targetQ);
      videoDeeplinkHandledRef.current = true;
    }
    if (targetVideoId && videos.length > 0) {
      const found = videos.find((v) => String(v.id) === targetVideoId);
      if (found) {
        setActiveVideo(found);
        videoDeeplinkHandledRef.current = true;
      }
    }
  }, [videos]);

  const handleLoadVideoAISummary = async () => {
    if (!activeVideo || videoAiLoading) return;
    setVideoAiLoading(true);
    try {
      const res = await api.getVideoAISummary(activeVideo.id);
      setVideoAiSummary(res);
    } finally {
      setVideoAiLoading(false);
    }
  };

  const [isTheaterMode, setIsTheaterMode] = useState<boolean>(false);

  const videoNotesStorageKey = user?.id ? `toeic_user_video_notes_u${user.id}` : 'toeic_user_video_notes_guest';

  const [savedUserNotes, setSavedUserNotes] = useState<Record<string, string>>(() => {

    try {

      return JSON.parse(localStorage.getItem(videoNotesStorageKey) || '{}');

    } catch {

      return {};

    }

  });

  const [currentNote, setCurrentNote] = useState<string>('');



  useEffect(() => {

    try {

      const nextNotes = JSON.parse(localStorage.getItem(videoNotesStorageKey) || '{}');

      setSavedUserNotes(nextNotes);

      setCurrentNote(activeVideo ? (nextNotes[activeVideo.id] || '') : '');

    } catch {

      setSavedUserNotes({});

      setCurrentNote('');

    }

  }, [videoNotesStorageKey]);



  useEffect(() => {

    setCurrentNote(activeVideo ? (savedUserNotes[activeVideo.id] || '') : '');
    if (activeVideo) {
      notifyStudyAudioPlay('video-lesson');
    }

  }, [activeVideo?.id, savedUserNotes]);



  const handleSaveNote = () => {

    if (!activeVideo) return;

    const updated = { ...savedUserNotes, [activeVideo.id]: currentNote };

    setSavedUserNotes(updated);

    try {

      localStorage.setItem(videoNotesStorageKey, JSON.stringify(updated));

    } catch (e) {

      console.error('Failed to save video note:', e);

    }

  };



  const CATEGORIES = [

    { id: 'all', label: 'Tất cả bài giảng', icon: VideoIcon },

    { id: 'listening', label: 'Luyện nghe (Part 1-4)', icon: Headphones },

    { id: 'reading', label: 'Luyện đọc (Part 5-7)', icon: BookOpen },

    { id: 'grammar', label: 'Ngữ pháp trọng điểm', icon: CheckCircle2 },

    { id: 'vocab', label: '600 Từ vựng TOEIC', icon: Bookmark },

    { id: 'tips', label: 'Chữa đề & Mẹo thi', icon: Sparkles },

  ];



  const categoryCounts = React.useMemo(() => {

    const counts: Record<string, number> = { all: videos.length };

    videos.forEach((v) => {

      counts[v.category] = (counts[v.category] || 0) + 1;

    });

    return counts;

  }, [videos]);



  const SUB_PARTS: Record<string, { id: string; label: string }[]> = {

    all: [

      { id: 'all', label: 'Tất cả phân loại' },

      { id: 'Part 1', label: 'Part 1 (Tranh ảnh)' },

      { id: 'Part 2', label: 'Part 2 (Hỏi - Đáp)' },

      { id: 'Part 3', label: 'Part 3 (Hội thoại)' },

      { id: 'Part 4', label: 'Part 4 (Độc thoại)' },

      { id: 'Part 5', label: 'Part 5 (Điền câu)' },

      { id: 'Part 6', label: 'Part 6 (Điền đoạn)' },

      { id: 'Part 7', label: 'Part 7 (Đoạn kép & ba)' },

      { id: 'Ngữ pháp', label: 'Ngữ pháp' },

      { id: 'Từ vựng', label: 'Từ vựng' },

      { id: 'Mẹo thi', label: 'Mẹo thi & Bẫy' },

      { id: 'Chữa đề', label: 'Chữa đề ETS' },

    ],

    listening: [

      { id: 'all', label: 'Tất cả Listening' },

      { id: 'Part 1', label: 'Part 1: Tranh ảnh' },

      { id: 'Part 2', label: 'Part 2: Hỏi - Đáp' },

      { id: 'Part 3', label: 'Part 3: Hội thoại ngắn' },

      { id: 'Part 4', label: 'Part 4: Độc thoại' },

      { id: 'Part 1-4', label: 'Chiến thuật toàn phần' },

    ],

    reading: [

      { id: 'all', label: 'Tất cả Reading' },

      { id: 'Part 5', label: 'Part 5: Hoàn thành câu' },

      { id: 'Part 6', label: 'Part 6: Điền đoạn văn' },

      { id: 'Part 7', label: 'Part 7: Đọc hiểu văn bản' },

    ],

    grammar: [

      { id: 'all', label: 'Tất cả Ngữ pháp' },

      { id: 'Part 5', label: 'Bẫy ngữ pháp Part 5' },

      { id: 'Ngữ pháp', label: 'Ngữ pháp cốt lõi' },

      { id: 'Thì', label: 'Các thì động từ' },

    ],

    vocab: [

      { id: 'all', label: 'Tất cả Từ vựng' },

      { id: 'Part 1', label: 'Từ vựng Part 1' },

      { id: 'Từ vựng', label: '600 từ vựng cốt lõi' },

      { id: 'Hành động', label: 'Từ vựng hành động' },

    ],

    tips: [

      { id: 'all', label: 'Tất cả Mẹo & Chữa đề' },

      { id: 'Chữa đề', label: 'Chữa đề ETS trọn bộ' },

      { id: 'Mẹo thi', label: 'Chiến thuật phòng thi' },

      { id: 'Shadowing', label: 'Luyện nghe Shadowing' },

    ],

  };



  const currentSubParts = SUB_PARTS[selectedCategory] || SUB_PARTS.all;



  const getSubPartCount = (subId: string) => {

    return videos.filter((vid) => {

      if (selectedCategory !== 'all' && vid.category !== selectedCategory) return false;

      if (subId === 'all') return true;

      const q = subId.toLowerCase();

      return (

        vid.part.toLowerCase().includes(q) ||

        vid.tags.some((t) => t.toLowerCase().includes(q)) ||

        vid.title.toLowerCase().includes(q)

      );

    }).length;

  };



  const filteredVideos = React.useMemo(() => {

    return videos.filter((vid) => {

      if (selectedCategory !== 'all' && vid.category !== selectedCategory) return false;

      if (selectedPart !== 'all') {

        const q = selectedPart.toLowerCase();

        const matchPart = vid.part.toLowerCase().includes(q);

        const matchTags = vid.tags.some((t) => t.toLowerCase().includes(q));

        const matchTitle = vid.title.toLowerCase().includes(q);

        if (!matchPart && !matchTags && !matchTitle) return false;

      }

      if (searchQuery.trim()) {

        const q = searchQuery.toLowerCase().trim();

        const matchTitle = vid.title.toLowerCase().includes(q);

        const matchSummary = vid.summary.toLowerCase().includes(q);

        const matchInstructor = vid.instructor.toLowerCase().includes(q);

        const matchPart = vid.part.toLowerCase().includes(q);

        const matchTags = vid.tags.some((t) => t.toLowerCase().includes(q));

        if (!matchTitle && !matchSummary && !matchInstructor && !matchPart && !matchTags) return false;

      }

      return true;

    }).sort((a, b) => {

      if (sortBy === 'views') return b.views - a.views;

      return 0;

    });

  }, [videos, selectedCategory, selectedPart, searchQuery, sortBy]);

  const inProgressVideos = React.useMemo(() => videos
    .filter((video) => videoProgress[video.id]?.status === 'in_progress')
    .sort((a, b) => (videoProgress[b.id]?.updatedAt || 0) - (videoProgress[a.id]?.updatedAt || 0)), [videos, videoProgress]);
  const completedVideos = React.useMemo(() => videos
    .filter((video) => videoProgress[video.id]?.status === 'completed')
    .sort((a, b) => (videoProgress[b.id]?.updatedAt || 0) - (videoProgress[a.id]?.updatedAt || 0)), [videos, videoProgress]);

  const formatWatchPosition = (video: VideoLesson) => {
    const progress = videoProgress[video.id];
    if (!progress || progress.status === 'completed') return 'Đã xem xong';
    const duration = progress.durationSeconds || 0;
    if (!duration) return 'Đang xem dở';
    const percent = Math.min(99, Math.max(1, Math.round((progress.positionSeconds / duration) * 100)));
    return `Đã xem ${percent}% · ${Math.floor(progress.positionSeconds / 60)} phút`;
  };



  if (!user) {

    return (

      <AuthRequiredGate

        featureName="Kho Video Bài giảng TOEIC"

        featureDesc="Video bài giảng thực chiến từ chuyên gia: bóc tách chiến thuật 7 Parts, mẹo ngữ pháp 5 giây và giải đề thi thật ETS."

        onNavigate={onNavigate}

        onOpenAuth={onOpenAuth}

        onOpenRBAC={onOpenRBAC}

      />

    );

  }



  return (

    <div className="min-h-screen bg-slate-50 py-8 pb-32 md:pb-24 px-4 sm:px-6 lg:px-8 font-sans">

      <div className="max-w-7xl mx-auto space-y-6">

        <PageHeader
          title="Video bài giảng TOEIC"
          subtitle="Tổng hợp video chiến thuật 7 Parts, ngữ pháp trọng tâm và chữa đề thi thật ETS."
          backLabel="Quay lại Luyện tập"
          onBack={() => onNavigate('/practice')}
        />

        <section data-testid="video-history" className="bg-white border border-[#E7E5E4]/90 rounded-xl p-4 sm:p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">Lịch sử xem</h2>
              <p className="text-xs text-slate-500 mt-0.5">Tiến độ được lưu riêng cho tài khoản này trên thiết bị hiện tại.</p>
            </div>
            <span className="text-[11px] font-semibold text-slate-400">{inProgressVideos.length + completedVideos.length} bài đã xem</span>
          </div>
          {inProgressVideos.length === 0 && completedVideos.length === 0 ? (
            <p className="text-xs text-slate-500 rounded-lg bg-slate-50 border border-slate-100 px-3 py-2.5">Bạn chưa xem video nào. Chọn một bài giảng để bắt đầu.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {inProgressVideos.slice(0, 4).map((video) => {
                const progress = videoProgress[video.id];
                const percent = progress?.durationSeconds ? Math.min(100, Math.round((progress.positionSeconds / progress.durationSeconds) * 100)) : 0;
                return (
                  <button key={video.id} type="button" onClick={() => setActiveVideo(video)} className="text-left flex items-center gap-3 rounded-lg border border-blue-100 bg-blue-50/50 hover:bg-blue-50 px-2.5 py-2 transition-colors cursor-pointer">
                    <img src={video.thumbnailUrl} alt="" className="w-20 aspect-video object-cover rounded-md" loading="lazy" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs font-bold text-slate-900 truncate">{formatVideoLessonTitle(stripSpamHashtags(video.title))}</span>
                      <span className="block text-[11px] text-[#1E3A8A] font-semibold mt-0.5">Đang xem dở · {formatWatchPosition(video)}</span>
                      <span className="block h-1 bg-blue-100 rounded-full mt-1.5 overflow-hidden"><span className="block h-full bg-[#1E3A8A] rounded-full" style={{ width: `${percent}%` }} /></span>
                    </span>
                  </button>
                );
              })}
              {completedVideos.slice(0, 4).map((video) => (
                <button key={video.id} type="button" onClick={() => setActiveVideo(video)} className="text-left flex items-center gap-3 rounded-lg border border-emerald-100 bg-emerald-50/40 hover:bg-emerald-50 px-2.5 py-2 transition-colors cursor-pointer">
                  <img src={video.thumbnailUrl} alt="" className="w-20 aspect-video object-cover rounded-md" loading="lazy" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-bold text-slate-900 truncate">{formatVideoLessonTitle(stripSpamHashtags(video.title))}</span>
                    <span className="block text-[11px] text-emerald-700 font-semibold mt-0.5">Đã xem · Xem lại bài giảng</span>
                  </span>
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Filters and Search Bar */}

        <div className="bg-white border border-[#E7E5E4]/90 rounded-xl p-3.5 sm:p-5 shadow-xs space-y-3 sm:space-y-3.5">
          {/* Search Bar Row (Dedicated row so category pills never clip) */}
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="relative flex-1 sm:max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm theo chủ đề, giáo viên, Part..."
                  className="w-full pl-9 pr-4 py-2.5 sm:py-2 bg-slate-50 border border-[#E7E5E4] rounded-lg text-xs text-slate-900 placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>
              <button
                type="button"
                data-testid="videos-filter-toggle"
                aria-expanded={showMobileFilters}
                onClick={() => setShowMobileFilters((prev) => !prev)}
                className={`sm:hidden px-3 py-2.5 min-h-[40px] rounded-lg border text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                  showMobileFilters || selectedCategory !== 'all' || selectedPart !== 'all'
                    ? 'bg-blue-50 border-blue-300 text-[#1E3A8A]'
                    : 'bg-slate-50 border-[#E7E5E4] text-slate-700'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Bộ lọc</span>
                {showMobileFilters ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            </div>

            {/* Main Categories Row */}
            <div className="relative">
              <div className={`${showMobileFilters ? 'flex' : 'hidden'} sm:flex items-center gap-1.5 sm:gap-2 w-full overflow-x-auto no-scrollbar sm:flex-wrap pr-8 sm:pr-0`}>

              {CATEGORIES.map((cat) => {

                const IconComponent = cat.icon;

                const count = categoryCounts[cat.id] || 0;

                return (

                  <button

                    key={cat.id}

                    type="button"

                    onClick={() => {

                      setSelectedCategory(cat.id);

                      setSelectedPart('all');

                    }}

                    className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-2 ${

                      selectedCategory === cat.id

                        ? 'bg-[#1E3A8A] text-white shadow-xs ring-2 ring-blue-600/20'

                        : 'bg-slate-100 hover:bg-slate-200/80 text-slate-700'

                    }`}

                  >

                    <IconComponent className="w-3.5 h-3.5" />

                    <span>{cat.label}</span>

                    <span

                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono font-bold ${

                        selectedCategory === cat.id

                          ? 'bg-white/20 text-white'

                          : 'bg-slate-200/80 text-slate-600'

                      }`}

                    >

                      {count}

                    </span>

                  </button>
                );
              })}
              </div>
              <div className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-white to-transparent sm:hidden" aria-hidden="true" />
            </div>
          </div>

          {/* Sub-Part Filters and Results Count */}
          <div className={`${showMobileFilters ? 'flex' : 'hidden'} sm:flex pt-2.5 border-t border-slate-100 flex-col sm:flex-row sm:items-center justify-between gap-2.5`}>

            <div className="flex items-center gap-1.5 flex-wrap">

              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mr-1">Phân loại chi tiết:</span>

              {currentSubParts.map((p) => {

                const subCount = getSubPartCount(p.id);

                return (

                  <button

                    key={p.id}

                    type="button"

                    onClick={() => setSelectedPart(p.id)}

                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${

                      selectedPart === p.id

                        ? 'bg-[#1E3A8A] text-white font-bold shadow-xs'

                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'

                    }`}

                  >

                    <span>{p.label}</span>

                    <span

                      className={`px-1 rounded-sm text-[10px] font-mono ${

                        selectedPart === p.id ? 'bg-white/20 text-white' : 'text-slate-400'

                      }`}

                    >

                      {subCount}

                    </span>

                  </button>

                );

              })}

            </div>



            <div className="flex items-center gap-3 shrink-0 text-xs text-slate-500">

              <span>Hiển thị <strong>{filteredVideos.length}</strong> bài giảng</span>

              <span className="text-slate-300">|</span>

              <button

                type="button"

                onClick={() => setSortBy(sortBy === 'views' ? 'default' : 'views')}

                className={`font-semibold cursor-pointer transition-colors ${

                  sortBy === 'views' ? 'text-[#1E3A8A] font-bold' : 'text-slate-500 hover:text-slate-800'

                }`}

              >

                {sortBy === 'views' ? '🔥 Xem nhiều nhất' : '⚡ Thứ tự đề xuất'}

              </button>

            </div>

          </div>

        </div>



        {/* Video Grid */}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">

          {filteredVideos.map((vid, index) => (

            <div

              key={vid.id}

              data-testid="video-card"

              onClick={() => setActiveVideo(vid)}

              className="bg-white rounded-xl border border-[#E7E5E4] overflow-hidden interactive-card flex flex-col group cursor-pointer"

            >

              {/* Thumbnail Container */}

              <div

                className="relative aspect-video bg-slate-900 overflow-hidden"

              >

                <img

                  src={vid.thumbnailUrl}
                  loading={index === 0 ? 'eager' : 'lazy'}
                  decoding="async"

                  alt={formatVideoLessonTitle(stripSpamHashtags(vid.title))}

                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"

                  onError={(e: any) => {

                    const fallback = `https://img.youtube.com/vi/${vid.youtubeId}/hqdefault.jpg`;
                    if (e.currentTarget.src !== fallback) e.currentTarget.src = fallback;

                  }}

                />

                {/* Top/Bottom Dark Scrim for Reduced Thumbnail Glare */}
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-black/15" />

                <div className="absolute inset-0 bg-slate-900/15 group-hover:bg-slate-900/5 transition-colors flex items-center justify-center">

                  <div className="w-12 h-12 rounded-md bg-[#1E3A8A]/90 hover:bg-[#1E3A8A] text-white flex items-center justify-center shadow-lg transform group-hover:scale-110 transition-all">

                    <Play className="w-5 h-5 fill-white ml-0.5" />

                  </div>

                </div>

                {/* Duration Badge */}
                <div className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-md bg-black/75 text-white text-[10px] font-mono font-bold tabular-nums flex items-center gap-1 backdrop-blur-xs">
                  <Clock className="w-3 h-3" />
                  <span>{vid.duration}</span>
                </div>
              </div>



              {/* Card Body */}
              <div className="p-3.5 sm:p-5 flex-1 flex flex-col justify-between space-y-2.5 sm:space-y-4">

                {videoProgress[vid.id] && (
                  <div className={`flex items-center gap-1.5 text-[11px] font-bold ${videoProgress[vid.id].status === 'completed' ? 'text-emerald-700' : 'text-[#1E3A8A]'}`}>
                    {videoProgress[vid.id].status === 'completed' ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
                    <span>{formatWatchPosition(vid)}</span>
                  </div>
                )}

                <div className="space-y-2">

                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 font-medium">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#EEF2FF] dark:bg-indigo-950/70 text-[#1E3A8A] dark:text-indigo-200 border border-[#E7E5E4] dark:border-indigo-800/60 text-[10px] font-bold shrink-0">
                      <YoutubeIcon className="w-3 h-3 text-rose-500" />
                      <span>{vid.part}</span>
                    </span>
                    <span className="text-[#1E3A8A] dark:text-indigo-300 font-bold truncate">{vid.instructor}</span>
                    <span className="shrink-0 text-[10px] text-slate-500">{vid.level}</span>
                  </div>

                  <h3

                    onClick={() => setActiveVideo(vid)}

                    className="font-bold text-sm text-slate-900 line-clamp-2 hover:text-[#1E3A8A] transition-colors cursor-pointer leading-snug"

                    title={formatVideoLessonTitle(stripSpamHashtags(vid.title))}

                  >

                    {formatVideoLessonTitle(stripSpamHashtags(vid.title))}

                  </h3>



                  <div className="hidden sm:block">
                    <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                      {stripSpamHashtags(vid.summary)}
                    </p>
                  </div>

                </div>



                {/* Hashtag footer removed for cleaner card density */}

              </div>

            </div>

          ))}

        </div>

      </div>



      {/* Video Modal Player with Ad-Blocking Embed */}

      {activeVideo && (

        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 md:p-6 animate-in fade-in duration-150">

          <div

            className={`bg-white rounded-xl shadow-2xl border border-[#E7E5E4] overflow-hidden flex flex-col transition-all duration-200 ${

              isTheaterMode

                ? 'w-full max-w-6xl max-h-[96vh]'

                : 'w-full max-w-4xl max-h-[92vh]'

            }`}

          >

            {/* Modal Top Bar */}

            <div className="p-3.5 sm:p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50 shrink-0">

              <div className="flex items-center gap-2 min-w-0 pr-4">

                <span className="px-2.5 py-0.5 rounded-lg bg-[#1E3A8A] text-white font-bold text-xs shrink-0">

                  {activeVideo.part}

                </span>

                <h3 className="font-bold text-xs sm:text-sm text-slate-900 truncate">

                  {formatVideoLessonTitle(stripSpamHashtags(activeVideo.title))}

                </h3>

              </div>



              <div className="flex items-center gap-2 shrink-0">

                {/* Theater Mode Toggle */}

                <button

                  type="button"

                  onClick={() => setIsTheaterMode((prev) => !prev)}

                  className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"

                  title={isTheaterMode ? 'Thu nhỏ cửa sổ' : 'Chế độ rạp phim (Mở rộng)'}

                >

                  {isTheaterMode ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}

                </button>



                {/* Close Button */}

                <button

                  type="button"

                  onClick={() => {

                    handleSaveNote();

                    setActiveVideo(null);

                  }}

                  className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"

                >

                  <X className="w-5 h-5" />

                </button>

              </div>

            </div>



            {/* Video Player Area with Privacy Enhanced YouTube Host */}

            <div className="relative aspect-video bg-black shrink-0 w-full">

              <iframe
                ref={videoIframeRef}
                id={`youtube-player-${activeVideo.id}`}
                src={`https://www.youtube-nocookie.com/embed/${activeVideo.youtubeId}?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&controls=1&disablekb=0&playsinline=1&enablejsapi=1`}

                title={formatVideoLessonTitle(stripSpamHashtags(activeVideo.title))}

                className="w-full h-full border-0"

                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"

                allowFullScreen

              />

            </div>



            {/* Video Notes & Key Points Tabbed / Scroll Area */}

            <div className="p-4 sm:p-6 overflow-y-auto space-y-5 bg-white flex-1">

              {/* Instructor Info */}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-lg bg-slate-50 border border-[#E7E5E4]/80 text-xs">

                <div className="flex items-center gap-2">

                  <span className="font-bold text-slate-900">Giảng viên / Kênh:</span>

                  <span className="text-[#1E3A8A] font-semibold">{activeVideo.instructor}</span>

                  <span className="text-slate-300">|</span>

                  <span className="text-slate-500">Thời lượng: {activeVideo.duration}</span>

                  <span className="text-slate-300">|</span>

                  <span className="text-slate-500">Trình độ: {activeVideo.level}</span>

                </div>

              </div>



              {/* Summary */}

              <div className="space-y-1">

                <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">

                  Tóm tắt bài học:

                </h4>

                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">

                  {stripSpamHashtags(activeVideo.summary)}

                </p>

              </div>



              {/* Key Points */}

              <div className="space-y-2">

                <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">

                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />

                  <span>Mẹo thực chiến & Trọng tâm kiến thức:</span>

                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">

                  {activeVideo.keyPoints.map((pt, pIdx) => (

                    <div

                      key={pIdx}

                      className="p-3 rounded-xl bg-blue-50/50 border border-blue-100 text-xs text-slate-800 flex items-start gap-2"

                    >

                      <span className="w-4 h-4 rounded-md bg-[#1E3A8A] text-white font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">

                        {pIdx + 1}

                      </span>

                      <span className="leading-relaxed">{pt}</span>

                    </div>

                  ))}

                </div>

              </div>



              {/* AI Video Companion: Summary, Mini-Quiz & Ask Tutor */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-[#0F766E]" />
                    <span>Trợ lý AI cho bài giảng này</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleLoadVideoAISummary}
                      disabled={videoAiLoading}
                      className="px-3 py-1.5 rounded-lg bg-[#0F766E] hover:bg-[#0D5F59] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Sparkles className={`w-3.5 h-3.5 ${videoAiLoading ? 'animate-spin' : ''}`} />
                      <span>{videoAiLoading ? 'Đang tóm tắt...' : 'Tóm tắt & Quiz AI'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const prompt = `Mình đang xem bài giảng "${activeVideo.title}" (${activeVideo.part}). Hãy giải thích thêm trọng tâm bài này và cho mình mẹo làm bài nhanh.`;
                        setActiveVideo(null);
                        onNavigate(`/ai-tutor?prompt=${encodeURIComponent(prompt)}`);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <span>Hỏi Gia sư AI về bài này</span>
                    </button>
                  </div>
                </div>

                {videoAiSummary && (
                  <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-700 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                        videoAiSummary.ai_used
                          ? 'bg-teal-50 dark:bg-teal-950/50 border-teal-200 dark:border-teal-800 text-teal-700 dark:text-teal-300'
                          : 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                      }`}>
                        {videoAiSummary.ai_used
                          ? `${videoAiSummary.provider || 'AI'} • ${videoAiSummary.model || 'AI'}`
                          : 'Chế độ dự phòng (AI Pool chưa khả dụng)'}
                      </span>
                      {!videoAiSummary.ai_used && videoAiSummary.fallback_reason && (
                        <span className="text-[11px] text-amber-700 dark:text-amber-300">{videoAiSummary.fallback_reason}</span>
                      )}
                    </div>
                    {Array.isArray(videoAiSummary.key_takeaways) && videoAiSummary.key_takeaways.length > 0 && (
                      <div className="space-y-1">
                        <div className="font-bold text-[#1E3A8A] dark:text-blue-300">Công thức & ý trọng tâm:</div>
                        <ul className="list-disc pl-4 space-y-1 text-slate-700 dark:text-slate-200">
                          {videoAiSummary.key_takeaways.map((t: string, i: number) => (
                            <li key={i}>{t}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {Array.isArray(videoAiSummary.mini_quiz) && videoAiSummary.mini_quiz.length > 0 && (
                      <div className="space-y-2 pt-1">
                        <div className="font-bold text-[#0F766E] dark:text-teal-300">Mini-Quiz kiểm tra hiểu bài:</div>
                        {videoAiSummary.mini_quiz.map((q: any, qIdx: number) => {
                          const picked = videoQuizAns[qIdx];
                          return (
                            <div key={qIdx} className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-1.5">
                              <div className="font-semibold text-slate-900 dark:text-white">{qIdx + 1}. {q.question}</div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                {(q.options || []).map((opt: string, oIdx: number) => {
                                  const isPicked = picked === oIdx;
                                  const isRight = q.answer_index === oIdx;
                                  const cls = picked === undefined
                                    ? 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:border-blue-400'
                                    : isRight
                                      ? 'bg-emerald-50 border-emerald-400 text-emerald-800 font-bold'
                                      : isPicked
                                        ? 'bg-rose-50 border-rose-400 text-rose-700'
                                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 opacity-60';
                                  return (
                                    <button
                                      key={oIdx}
                                      type="button"
                                      onClick={() => setVideoQuizAns((prev) => ({ ...prev, [qIdx]: oIdx }))}
                                      className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${cls}`}
                                    >
                                      {opt}
                                    </button>
                                  );
                                })}
                              </div>
                              {picked !== undefined && q.explanation_vi && (
                                <div className="text-[11px] text-[#0F766E] dark:text-teal-300">{q.explanation_vi}</div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Personal Study Notes */}

              <div className="space-y-2 pt-2 border-t border-slate-100">

                <div className="flex items-center justify-between text-xs">

                  <span className="font-bold text-slate-900 flex items-center gap-1.5">

                    <Edit3 className="w-3.5 h-3.5 text-[#1E3A8A]" />

                    Ghi chú nhanh khi học:

                  </span>

                  <button

                    type="button"

                    onClick={handleSaveNote}

                    className="text-[11px] font-bold text-[#1E3A8A] hover:text-blue-800 underline cursor-pointer"

                  >

                    Lưu ghi chú

                  </button>

                </div>

                <textarea

                  rows={3}

                  value={currentNote}

                  onChange={(e) => setCurrentNote(e.target.value)}

                  onBlur={handleSaveNote}

                  placeholder="Ghi lại mẹo thi, từ vựng mới hoặc lưu ý từ bài giảng này..."

                  className="w-full p-3 rounded-xl border border-[#E7E5E4] text-xs text-slate-800 placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 bg-slate-50/50"

                />

              </div>



              {/* Related Videos in Same Category */}

              <div className="space-y-2 pt-2 border-t border-slate-100">

                <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">

                  <Play className="w-3.5 h-3.5 text-[#1E3A8A] fill-blue-600" />

                  <span>Bài giảng cùng chủ đề ({activeVideo.part}):</span>

                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">

                  {videos.filter(

                    (v) => v.id !== activeVideo.id && (v.category === activeVideo.category || v.part === activeVideo.part)

                  )

                    .slice(0, 3)

                    .map((relVid) => (

                      <div

                        key={relVid.id}

                        onClick={() => {

                          handleSaveNote();

                          setActiveVideo(relVid);

                        }}

                        className="p-2.5 rounded-xl border border-[#E7E5E4] hover:border-blue-400 hover:bg-blue-50/40 transition-all cursor-pointer flex gap-2.5 items-center group"

                      >

                        <div className="relative w-16 aspect-video bg-slate-900 rounded-lg overflow-hidden shrink-0">

                          <img

                            src={relVid.thumbnailUrl}
                            loading="lazy"
                            decoding="async"

                            alt={formatVideoLessonTitle(stripSpamHashtags(relVid.title))}

                            className="w-full h-full object-cover group-hover:scale-105 transition-transform"

                            onError={(e: any) => {

                              const fallback = `https://img.youtube.com/vi/${relVid.youtubeId}/hqdefault.jpg`;
                              if (e.currentTarget.src !== fallback) e.currentTarget.src = fallback;

                            }}

                          />

                          <div className="absolute inset-0 bg-black/20 flex items-center justify-center">

                            <Play className="w-3 h-3 text-white fill-white" />

                          </div>

                        </div>

                        <div className="min-w-0 flex-1">

                          <p className="text-[11px] font-bold text-slate-900 line-clamp-1 group-hover:text-[#1E3A8A]">

                            {formatVideoLessonTitle(stripSpamHashtags(relVid.title))}

                          </p>

                          <div className="flex items-center gap-1 text-[10px] text-slate-500 mt-0.5">

                            <Clock className="w-2.5 h-2.5" />

                            <span>{relVid.duration}</span>

                            <span>•</span>

                            <span>{relVid.part}</span>

                          </div>

                        </div>

                      </div>

                    ))}

                </div>

              </div>

            </div>

          </div>

        </div>

      )}

    </div>

  );

};

