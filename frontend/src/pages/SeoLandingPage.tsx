import { guides, type GuidePath } from '../utils/seoPages.ts';

const CONTENT: Record<GuidePath, {
  title: string;
  intro: string;
  action?: { path: string; label: string };
  sections: Array<{ heading: string; body: string; bullets?: string[] }>;
  faqs: Array<{ question: string; answer: string }>;
}> = {
  '/chuan-dau-ra-toeic': {
    title: 'Chuẩn đầu ra TOEIC đại học: cách xác định điểm cần đạt',
    intro: 'Mỗi trường và chương trình đào tạo có thể áp dụng mức điểm, kỹ năng và thời hạn nộp chứng chỉ khác nhau. Trang này giúp bạn biết cần kiểm tra gì trước khi đăng ký thi và lập kế hoạch ôn tập thực tế.',
    sections: [
      {
        heading: 'Vì sao không nên đoán điểm chuẩn đầu ra?',
        body: 'Thông tin truyền miệng giữa các khóa có thể đã cũ hoặc chỉ đúng với một ngành. Hãy đối chiếu thông báo của phòng đào tạo, trung tâm ngoại ngữ và chương trình học của chính bạn. TOEIC Ra Trường AI có thể giúp theo dõi mục tiêu, nhưng không thay thế quy định chính thức của trường.',
        bullets: ['Xác nhận mức điểm tổng và kỹ năng bắt buộc.', 'Kiểm tra danh sách chứng chỉ được chấp nhận.', 'Ghi lại hạn nộp và yêu cầu về ngày cấp chứng chỉ.'],
      },
      {
        heading: 'Quy đổi chứng chỉ và thời hạn nộp',
        body: 'Một số trường công bố bảng quy đổi giữa TOEIC và chứng chỉ khác. Bảng quy đổi có thể thay đổi theo năm học, vì vậy hãy lưu đường dẫn thông báo mới nhất và hỏi lại cán bộ phụ trách nếu thông tin chưa rõ. Chứng chỉ cũng có thể có thời hạn sử dụng theo quy định của từng đơn vị.',
      },
      {
        heading: 'Lập kế hoạch điểm số theo thời gian còn lại',
        body: 'Sau khi biết mục tiêu, bạn nên làm bài kiểm tra đầu vào để xác định khoảng cách điểm số. Từ đó, chia thời gian cho Listening, Reading và các Part đang mất điểm nhiều nhất thay vì học dàn trải.',
      },
    ],
    faqs: [
      { question: 'Chuẩn đầu ra TOEIC có giống nhau ở mọi trường không?', answer: 'Không. Mức điểm, kỹ năng yêu cầu và chứng chỉ được chấp nhận phụ thuộc quy định từng trường và từng chương trình đào tạo.' },
      { question: 'Nên kiểm tra quy định ở đâu?', answer: 'Hãy xem thông báo mới nhất của phòng đào tạo hoặc trung tâm ngoại ngữ thuộc trường trước khi đăng ký thi.' },
    ],
  },
  '/thi-thu-toeic-online': {
    title: 'Thi thử TOEIC online để biết mình đang ở đâu',
    intro: 'Một bài thi thử TOEIC online giúp bạn làm quen thời gian, nhận ra Part yếu và ước lượng khoảng cách đến mục tiêu. Kết quả dùng để lập kế hoạch học, không phải chứng chỉ thi thật.',
    action: { path: '/mock-tests', label: 'Mở danh mục đề thi thử' },
    sections: [
      {
        heading: 'Nên thi thử như thế nào?',
        body: 'Hãy chọn một buổi yên tĩnh, dùng tai nghe ổn định và làm theo thời gian của bài thi. Sau khi nộp bài, ghi lại lỗi sai theo Part và lý do sai. Việc xem lại câu sai quan trọng hơn việc chỉ nhìn một con số tổng.',
        bullets: ['Làm một lượt đủ thời gian để đo sức bền.', 'Làm lại từng Part để tìm dạng câu hỏi gây mất điểm.', 'Lưu kết quả để so sánh sau mỗi tuần.'],
      },
      {
        heading: 'Đọc kết quả thi thử để ôn đúng chỗ',
        body: 'Nếu Listening mất điểm ở Part 2, hãy ưu tiên nghe câu hỏi và từ để hỏi. Nếu Reading chậm ở Part 7, hãy luyện đọc thông tin theo mục tiêu và kiểm soát thời gian. Lộ trình tốt bắt đầu từ lỗi lặp lại nhiều nhất.',
      },
      {
        heading: 'Luyện thi cùng TOEIC Ra Trường AI',
        body: 'Bạn có thể bắt đầu bằng bài test đầu vào, chọn mục tiêu điểm và luyện từng kỹ năng. Hệ thống lưu tiến độ để bạn biết tuần này đã cải thiện phần nào và còn thiếu bao nhiêu điểm.',
      },
    ],
    faqs: [
      { question: 'Thi thử online có thay thế điểm thi thật không?', answer: 'Không. Kết quả thi thử chỉ giúp ước lượng năng lực và lập kế hoạch ôn tập, không phải chứng chỉ TOEIC.' },
      { question: 'Có thể luyện riêng từng Part không?', answer: 'Có. Bạn có thể bắt đầu từ Listening, Reading hoặc từng Part phù hợp với mục tiêu hiện tại.' },
    ],
  },
  '/kiem-tra-trinh-do-toeic': {
    title: 'Kiểm tra trình độ TOEIC online trước khi lên kế hoạch học',
    intro: 'Không biết mình đang ở mức nào khiến việc ôn TOEIC dễ bị lan man. Bài test đầu vào nhanh giúp bạn có một ước lượng ban đầu, nhận diện kỹ năng cần ưu tiên và chọn cách học phù hợp với thời gian còn lại.',
    action: { path: '/onboarding/placement', label: 'Mở bài kiểm tra đầu vào' },
    sections: [
      {
        heading: 'Bài test đầu vào cho bạn biết điều gì?',
        body: 'Bài test nhanh gồm 12 câu chọn lọc để ước lượng năng lực hiện tại. Khi cần đánh giá sát hơn, hãy làm thêm một đề Listening và Reading đủ 200 câu trong điều kiện gần với phòng thi.',
        bullets: ['Ước lượng khoảng điểm hiện tại.', 'Nhận diện Listening hoặc Reading đang yếu hơn.', 'Biết nên bắt đầu từ từ vựng, ngữ pháp hay kỹ năng làm bài.'],
      },
      {
        heading: 'Từ kết quả đến lộ trình ôn thi',
        body: 'Đặt mục tiêu theo chuẩn đầu ra và thời hạn của bạn. Sau đó chia mục tiêu thành các buổi học nhỏ, theo dõi số câu đúng và xem lại lỗi sai. Mỗi tuần nên có một lần kiểm tra lại để điều chỉnh cường độ.',
      },
      {
        heading: 'Bắt đầu miễn phí trên TOEIC Ra Trường AI',
        body: 'Bạn có thể làm bài đánh giá trình độ và xem các bài luyện theo Part ngay trên nền tảng. Công cụ AI gợi ý nội dung cần ôn dựa trên kết quả của bạn, giúp thời gian học tập trung hơn.',
      },
    ],
    faqs: [
      { question: 'Bài test đầu vào mất bao lâu?', answer: 'Bài test nhanh dùng một nhóm câu hỏi chọn lọc để đưa ra ước lượng ban đầu. Bạn nên làm thêm đề đầy đủ để có kết quả chắc chắn hơn.' },
      { question: 'Sau khi test có lộ trình học không?', answer: 'Kết quả giúp bạn xác định kỹ năng ưu tiên và chọn các bài luyện phù hợp trên TOEIC Ra Trường AI.' },
    ],
  },
  '/toeic-ra-truong': {
    title: 'TOEIC ra trường: cách đặt mục tiêu và đạt điểm đúng hạn',
    intro: 'Nếu còn thiếu điểm TOEIC để đủ điều kiện tốt nghiệp, hãy bắt đầu bằng việc xác nhận quy định của trường, đo năng lực hiện tại và chia mục tiêu thành kế hoạch học theo tuần.',
    action: { path: '/kiem-tra-trinh-do-toeic', label: 'Kiểm tra trình độ miễn phí' },
    sections: [
      { heading: 'Ba việc cần làm khi chuẩn bị TOEIC ra trường', body: 'Xác nhận điểm chuẩn đầu ra với trường, kiểm tra hạn nộp chứng chỉ và làm bài đánh giá đầu vào. Ba mốc này giúp bạn tránh học sai mục tiêu hoặc đăng ký thi quá sát thời hạn.', bullets: ['Ghi rõ điểm tổng và kỹ năng phải đạt.', 'Tính số tuần còn lại trước hạn nộp.', 'Theo dõi điểm yếu theo từng Part.'] },
      { heading: 'Học theo số điểm còn thiếu', body: 'Người đang thiếu 100 điểm cần một kế hoạch khác với người chỉ thiếu 20 điểm. Hãy ưu tiên dạng câu hỏi lặp lại trong lỗi sai và đặt mốc kiểm tra lại mỗi tuần.' },
      { heading: 'Theo dõi tiến độ trên TOEIC Ra Trường AI', body: 'Nền tảng giúp bạn làm test, chọn mục tiêu và xem nội dung luyện phù hợp với kỹ năng còn yếu. Bạn có thể bắt đầu miễn phí từ trang chủ.' },
    ],
    faqs: [
      { question: 'TOEIC ra trường cần bao nhiêu điểm?', answer: 'Mức điểm phụ thuộc trường, ngành và chương trình đào tạo. Hãy kiểm tra thông báo chính thức của trường bạn.' },
      { question: 'Bao lâu nên thi thử một lần?', answer: 'Bạn có thể làm bài kiểm tra ngắn hằng tuần và một đề đầy đủ sau mỗi vài tuần để đo tiến bộ.' },
    ],
  },
  '/luyen-thi-toeic-cho-sinh-vien': {
    title: 'Luyện thi TOEIC cho sinh viên bận học',
    intro: 'Lịch học trên trường, bài tập và việc làm thêm khiến sinh viên khó duy trì kế hoạch TOEIC dài. Một lịch học nhỏ nhưng đều đặn sẽ dễ thực hiện hơn việc dồn toàn bộ thời gian vào cuối kỳ.',
    action: { path: '/luyen-toeic-online', label: 'Xem cách luyện online' },
    sections: [
      { heading: 'Lịch luyện TOEIC 30 đến 45 phút mỗi ngày', body: 'Chia thời gian thành một buổi Listening hoặc Reading, sau đó dành vài phút xem lại lỗi sai. Cuối tuần làm thêm một bài kiểm tra ngắn để điều chỉnh trọng tâm.', bullets: ['15 phút nghe và ghi lại từ khóa.', '15 phút Reading theo một dạng câu hỏi.', '5 đến 15 phút ôn lại lỗi sai và từ vựng.'] },
      { heading: 'Không học dàn trải khi sắp tốt nghiệp', body: 'Hãy chọn Part đang ảnh hưởng nhiều nhất đến điểm số. Khi Part đó ổn định, chuyển sang kỹ năng tiếp theo và vẫn duy trì ôn lại phần đã học.' },
      { heading: 'Lộ trình cá nhân hóa theo mục tiêu điểm', body: 'TOEIC Ra Trường AI giúp bạn bắt đầu bằng bài test và theo dõi tiến độ theo mục tiêu. Nội dung luyện được sắp xếp theo kỹ năng thay vì chỉ theo số lượng bài.' },
    ],
    faqs: [
      { question: 'Sinh viên nên học TOEIC bao nhiêu phút mỗi ngày?', answer: 'Thời lượng phù hợp tùy lịch cá nhân. Một lịch 30 đến 45 phút đều đặn thường dễ duy trì hơn các buổi học dồn.' },
      { question: 'Nên học Listening hay Reading trước?', answer: 'Hãy bắt đầu từ kỹ năng đang mất điểm nhiều hơn trong bài test đầu vào.' },
    ],
  },
  '/de-thi-thu-toeic-ets': {
    title: 'Đề thi thử TOEIC ETS online theo cấu trúc thật',
    intro: 'Đề thi thử TOEIC ETS online giúp bạn làm quen thời gian, dạng câu hỏi và áp lực làm bài đủ Listening và Reading. Hãy xem lại lỗi sai sau khi nộp bài để biến điểm số thành kế hoạch học.',
    action: { path: '/thi-thu-toeic-online', label: 'Thi thử TOEIC online' },
    sections: [
      { heading: 'Một đề thi thử TOEIC nên có gì?', body: 'Bài thi cần mô phỏng số lượng câu hỏi, thứ tự Part và giới hạn thời gian phù hợp. Kết quả nên đi kèm phân tích theo Part để bạn biết mình đang mất điểm ở đâu.', bullets: ['Listening Parts 1 đến 4.', 'Reading Parts 5 đến 7.', 'Kết quả theo kỹ năng và thời gian làm bài.'] },
      { heading: 'Cách xem lại đề sau khi nộp', body: 'Đánh dấu câu đoán, câu sai vì thiếu kiến thức và câu sai vì đọc hoặc nghe nhầm. Mỗi nhóm lỗi cần một cách luyện khác nhau.' },
      { heading: 'Luyện lại câu sai với AI', body: 'Sau khi làm đề, bạn có thể luyện từng Part, xem giải thích và theo dõi những dạng câu hỏi thường sai trên TOEIC Ra Trường AI.' },
    ],
    faqs: [
      { question: 'Đề thi thử TOEIC có phải chứng chỉ chính thức không?', answer: 'Không. Đề thi thử chỉ dùng để luyện tập và ước lượng năng lực.' },
      { question: 'Nên làm đề thi thử vào thời điểm nào?', answer: 'Hãy làm trong điều kiện yên tĩnh và dành đủ thời gian để kết quả phản ánh đúng sức bền của bạn.' },
    ],
  },
  '/luyen-toeic-online': {
    title: 'Luyện TOEIC online theo mục tiêu điểm',
    intro: 'Luyện TOEIC online giúp bạn học theo thời gian rảnh, chuyển nhanh giữa Listening, Reading, từ vựng và ngữ pháp. Điều quan trọng là phải có mục tiêu và cách theo dõi tiến độ rõ ràng.',
    action: { path: '/kiem-tra-trinh-do-toeic', label: 'Làm test đầu vào' },
    sections: [
      { heading: 'Chọn công cụ luyện TOEIC online', body: 'Ưu tiên nền tảng có bài test, luyện theo Part, giải thích lỗi sai và lịch sử tiến độ. Những dữ liệu này giúp bạn biết nội dung nào cần học tiếp.', bullets: ['Test trình độ và đặt mục tiêu.', 'Luyện Listening và Reading theo Part.', 'Ôn từ vựng và ngữ pháp theo lỗi sai.'] },
      { heading: 'Tạo thói quen học ngắn nhưng đều', body: 'Mỗi ngày hãy hoàn thành một mục tiêu nhỏ. Khi có nhiều thời gian hơn, dùng đề thi thử để kiểm tra sức bền và khả năng phân bổ thời gian.' },
      { heading: 'Bắt đầu với TOEIC Ra Trường AI', body: 'Bạn có thể làm bài test miễn phí, chọn điểm mục tiêu và luyện các nội dung được gợi ý theo kết quả của mình.' },
    ],
    faqs: [
      { question: 'Luyện TOEIC online có phù hợp với người mới bắt đầu không?', answer: 'Có. Hãy bắt đầu bằng bài test đầu vào và nội dung cơ bản phù hợp với điểm hiện tại.' },
      { question: 'Có thể luyện TOEIC trên điện thoại không?', answer: 'Các trang luyện tập có giao diện responsive để sử dụng trên điện thoại và màn hình nhỏ.' },
    ],
  },
};

export function SeoLandingPage({ path }: { path: GuidePath }) {
  const content = CONTENT[path];
  return (
    <article className="bg-[#FAF9F6] text-slate-900 dark:bg-[#0B1120] dark:text-slate-100">
      <header className="border-b border-slate-200 bg-white px-4 py-14 dark:border-slate-800 dark:bg-slate-900 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-4xl">
          <h1 className="max-w-3xl text-3xl font-extrabold leading-tight tracking-tight sm:text-5xl">{content.title}</h1>
          <p className="mt-6 max-w-3xl text-lg leading-8 text-slate-600 dark:text-slate-300">{content.intro}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a className="rounded-lg bg-[#1E3A8A] px-5 py-3 font-bold text-white hover:bg-[#172554]" href="/">Dùng thử TOEIC Ra Trường AI</a>
            {content.action && <a className="rounded-lg border border-slate-300 bg-white px-5 py-3 font-bold text-[#1E3A8A] hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-blue-300" href={content.action.path}>{content.action.label}</a>}
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-4xl gap-10 px-4 py-12 sm:px-6 lg:px-8">
        {content.sections.map((section) => (
          <section key={section.heading}>
            <h2 className="text-2xl font-bold tracking-tight">{section.heading}</h2>
            <p className="mt-3 text-base leading-8 text-slate-700 dark:text-slate-300">{section.body}</p>
            {section.bullets && (
              <ul className="mt-4 list-disc space-y-2 pl-6 text-slate-700 dark:text-slate-300">
                {section.bullets.map((bullet) => <li key={bullet}>{bullet}</li>)}
              </ul>
            )}
          </section>
        ))}

        <section className="rounded-2xl border border-blue-100 bg-blue-50 p-6 dark:border-blue-900/50 dark:bg-blue-950/30">
          <h2 className="text-2xl font-bold">Bắt đầu từ mục tiêu của bạn</h2>
          <p className="mt-3 leading-7 text-slate-700 dark:text-slate-300">Làm bài đánh giá trình độ, chọn mốc điểm cần đạt và luyện đúng phần còn thiếu trên trang chủ.</p>
          <a className="mt-5 inline-flex rounded-lg bg-[#1E3A8A] px-5 py-3 font-bold text-white hover:bg-[#172554]" href="/">Đánh giá trình độ miễn phí</a>
        </section>

        <section>
          <h2 className="text-2xl font-bold">Câu hỏi thường gặp</h2>
          <div className="mt-5 space-y-5">
            {content.faqs.map((faq) => (
              <div key={faq.question}>
                <h3 className="text-lg font-bold">{faq.question}</h3>
                <p className="mt-2 leading-7 text-slate-700 dark:text-slate-300">{faq.answer}</p>
              </div>
            ))}
          </div>
        </section>

        <nav aria-label="Nội dung TOEIC liên quan" className="border-t border-slate-200 pt-6 dark:border-slate-800">
          <p className="mb-3 font-bold">Đọc thêm</p>
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-[#1E3A8A] dark:text-blue-300">
            {guides.filter(guide => guide.path !== path).map(guide => <a className="underline" key={guide.path} href={guide.path}>{guide.title}</a>)}
          </div>
        </nav>
      </div>
    </article>
  );
}
