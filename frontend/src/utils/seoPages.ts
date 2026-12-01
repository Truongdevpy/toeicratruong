export const SITE_ORIGIN = 'https://toeicratruong.top';
export const SITE_NAME = 'TOEIC Ra Trường AI';
export const HOME_HEADING = 'Luyện thi TOEIC theo mục tiêu ra trường';
export const HOME_INTRO = 'Đánh giá trình độ, luyện từng Part TOEIC và theo dõi tiến độ với lộ trình học cá nhân hóa bằng AI.';

export const guides = [
  { path: '/chuan-dau-ra-toeic', title: 'Chuẩn đầu ra TOEIC đại học', description: 'Cách kiểm tra mức điểm, chứng chỉ được chấp nhận và thời hạn nộp TOEIC để xét tốt nghiệp.' },
  { path: '/thi-thu-toeic-online', title: 'Thi thử TOEIC online', description: 'Làm đề thi thử TOEIC Listening và Reading, luyện từng Part và dùng kết quả để lên kế hoạch ôn tập.' },
  { path: '/kiem-tra-trinh-do-toeic', title: 'Kiểm tra trình độ TOEIC online', description: 'Tìm hiểu bài kiểm tra đầu vào TOEIC, cách đọc điểm ước lượng và chọn bài luyện theo mục tiêu.' },
  { path: '/toeic-ra-truong', title: 'TOEIC ra trường', description: 'Xác định mục tiêu điểm TOEIC để đủ điều kiện tốt nghiệp và theo dõi lộ trình học theo thời gian còn lại.' },
  { path: '/luyen-thi-toeic-cho-sinh-vien', title: 'Luyện thi TOEIC cho sinh viên', description: 'Kế hoạch luyện TOEIC thực tế cho sinh viên bận học, đi làm thêm và cần đạt chuẩn đầu ra.' },
  { path: '/de-thi-thu-toeic-ets', title: 'Đề thi thử TOEIC ETS online', description: 'Làm đề thi thử TOEIC theo cấu trúc Listening và Reading, xem lỗi sai và luyện lại từng Part.' },
  { path: '/luyen-toeic-online', title: 'Luyện TOEIC online', description: 'Luyện TOEIC online theo mục tiêu điểm, từng kỹ năng và tiến độ cá nhân trên nền tảng AI.' },
] as const;

export type GuidePath = typeof guides[number]['path'];

export const GUIDE_FAQS: Record<GuidePath, Array<{ question: string; answer: string }>> = {
  '/chuan-dau-ra-toeic': [
    { question: 'Chuẩn đầu ra TOEIC có giống nhau ở mọi trường không?', answer: 'Không. Mức điểm, kỹ năng yêu cầu và chứng chỉ được chấp nhận phụ thuộc quy định từng trường và từng chương trình đào tạo.' },
    { question: 'Nên kiểm tra quy định ở đâu?', answer: 'Hãy xem thông báo mới nhất của phòng đào tạo hoặc trung tâm ngoại ngữ thuộc trường trước khi đăng ký thi.' },
  ],
  '/thi-thu-toeic-online': [
    { question: 'Thi thử online có thay thế điểm thi thật không?', answer: 'Không. Kết quả thi thử chỉ giúp ước lượng năng lực và lập kế hoạch ôn tập, không phải chứng chỉ TOEIC.' },
    { question: 'Có thể luyện riêng từng Part không?', answer: 'Có. Bạn có thể bắt đầu từ Listening, Reading hoặc từng Part phù hợp với mục tiêu hiện tại.' },
  ],
  '/kiem-tra-trinh-do-toeic': [
    { question: 'Bài test đầu vào mất bao lâu?', answer: 'Bài test nhanh dùng một nhóm câu hỏi chọn lọc để đưa ra ước lượng ban đầu. Bạn nên làm thêm đề đầy đủ để có kết quả chắc chắn hơn.' },
    { question: 'Sau khi test có lộ trình học không?', answer: 'Kết quả giúp bạn xác định kỹ năng ưu tiên và chọn các bài luyện phù hợp trên TOEIC Ra Trường AI.' },
  ],
  '/toeic-ra-truong': [
    { question: 'TOEIC ra trường cần bao nhiêu điểm?', answer: 'Mức điểm phụ thuộc trường, ngành và chương trình đào tạo. Hãy kiểm tra thông báo chính thức của trường bạn.' },
    { question: 'Bao lâu nên thi thử một lần?', answer: 'Bạn có thể làm bài kiểm tra ngắn hằng tuần và một đề đầy đủ sau mỗi vài tuần để đo tiến bộ.' },
  ],
  '/luyen-thi-toeic-cho-sinh-vien': [
    { question: 'Sinh viên nên học TOEIC bao nhiêu phút mỗi ngày?', answer: 'Thời lượng phù hợp tùy lịch cá nhân. Một lịch 30 đến 45 phút đều đặn thường dễ duy trì hơn các buổi học dồn.' },
    { question: 'Nên học Listening hay Reading trước?', answer: 'Hãy bắt đầu từ kỹ năng đang mất điểm nhiều hơn trong bài test đầu vào.' },
  ],
  '/de-thi-thu-toeic-ets': [
    { question: 'Đề thi thử TOEIC có phải chứng chỉ chính thức không?', answer: 'Không. Đề thi thử chỉ dùng để luyện tập và ước lượng năng lực.' },
    { question: 'Nên làm đề thi thử vào thời điểm nào?', answer: 'Hãy làm trong điều kiện yên tĩnh và dành đủ thời gian để kết quả phản ánh đúng sức bền của bạn.' },
  ],
  '/luyen-toeic-online': [
    { question: 'Luyện TOEIC online có phù hợp với người mới bắt đầu không?', answer: 'Có. Hãy bắt đầu bằng bài test đầu vào và nội dung cơ bản phù hợp với điểm hiện tại.' },
    { question: 'Có thể luyện TOEIC trên điện thoại không?', answer: 'Các trang luyện tập có giao diện responsive để sử dụng trên điện thoại và màn hình nhỏ.' },
  ],
};

export const publicPages = [
  { path: '/', title: `${SITE_NAME} – Luyện thi TOEIC theo mục tiêu`, description: HOME_INTRO },
  ...guides.map(guide => ({ ...guide, title: `${guide.title} | ${SITE_NAME}` })),
  { path: '/practice/dictation', title: `Nghe chép chính tả TOEIC | ${SITE_NAME}`, description: 'Luyện nghe chép chính tả TOEIC theo câu để cải thiện khả năng bắt âm và nhận diện từ trong Listening.' },
  { path: '/community', title: `Cộng đồng học TOEIC | ${SITE_NAME}`, description: 'Trao đổi kinh nghiệm học TOEIC và chia sẻ câu hỏi với cộng đồng học viên.' },
  { path: '/leaderboard', title: `Bảng xếp hạng TOEIC | ${SITE_NAME}`, description: 'Xem bảng xếp hạng thành tích học tập của cộng đồng TOEIC Ra Trường AI.' },
  { path: '/terms', title: `Điều khoản sử dụng | ${SITE_NAME}`, description: 'Điều khoản sử dụng nền tảng TOEIC Ra Trường AI.' },
  { path: '/privacy', title: `Chính sách bảo mật | ${SITE_NAME}`, description: 'Chính sách bảo mật và cách TOEIC Ra Trường AI xử lý dữ liệu người dùng.' },
  { path: '/refund-policy', title: `Chính sách hoàn tiền | ${SITE_NAME}`, description: 'Điều kiện và quy trình yêu cầu hoàn tiền trên TOEIC Ra Trường AI.' },
];

export function getSiteSchema(origin: string) {
  const url = `${origin}/`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'EducationalOrganization', '@id': `${url}#organization`, name: SITE_NAME, url },
      { '@type': 'WebSite', '@id': `${url}#website`, name: SITE_NAME, url, inLanguage: 'vi', potentialAction: { '@type': 'SearchAction', target: `${url}search?q={search_term_string}`, 'query-input': 'required name=search_term_string' } },
      {
        '@type': 'WebApplication', '@id': `${url}#application`, name: SITE_NAME, url,
        description: HOME_INTRO, applicationCategory: 'EducationalApplication', operatingSystem: 'Web',
        inLanguage: 'vi', publisher: { '@id': `${url}#organization` },
      },
    ],
  };
}
