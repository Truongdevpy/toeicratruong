import { ArrowLeft, BookOpenText, CreditCard, ShieldCheck, Wrench } from 'lucide-react';

export const legalPages = {
  '/terms': {
    title: 'Điều khoản sử dụng', icon: BookOpenText,
    intro: 'Các điều khoản này áp dụng khi bạn sử dụng nền tảng luyện thi TOEIC Ra Trường AI.',
    sections: [
      ['Tài khoản và sử dụng dịch vụ', 'Hãy cung cấp thông tin chính xác khi đăng ký và giữ riêng mật khẩu, mã xác thực. Sử dụng tài khoản và nội dung học tập cho mục đích cá nhân.'],
      ['Nội dung học tập và phản hồi AI', 'Đề luyện tập, kết quả ước tính và phản hồi AI giúp bạn tự học. Kết quả trên nền tảng không thay thế điểm thi TOEIC chính thức. Hãy đối chiếu nội dung quan trọng với tài liệu và hướng dẫn của đơn vị tổ chức kỳ thi.'],
      ['Cộng đồng học viên', 'Hãy tôn trọng người khác, đăng nội dung có quyền chia sẻ và tránh công khai thông tin cá nhân hoặc thông tin thanh toán. Nội dung vi phạm có thể bị ẩn để bảo vệ cộng đồng.'],
      ['Gói VIP Pro', 'Tên gói, giá và thời hạn áp dụng được hiển thị trước khi bạn tạo đơn thanh toán. Xem chính sách thanh toán để biết cách yêu cầu hỗ trợ.'],
    ],
  },
  '/privacy': {
    title: 'Chính sách bảo mật', icon: ShieldCheck,
    intro: 'Tìm hiểu thông tin được xử lý khi bạn học, đăng nhập, mua VIP hoặc liên hệ hỗ trợ.',
    sections: [
      ['Thông tin tài khoản và tiến độ', 'Nền tảng xử lý email, thông tin hồ sơ, câu trả lời, thời gian học và kết quả để vận hành tài khoản, phục hồi quyền truy cập và hiển thị tiến độ.'],
      ['Bản nháp trên thiết bị', 'Trình duyệt lưu bản nháp bài làm trên thiết bị để hỗ trợ khi tải lại trang hoặc mất mạng. Nếu dùng chung máy, hãy đăng xuất sau khi học. Xóa dữ liệu trang trong trình duyệt sẽ xóa các bản nháp trên thiết bị đó.'],
      ['Tính năng AI, thanh toán và email', 'Khi bạn dùng các tính năng tương ứng, nội dung cần phân tích có thể được gửi đến nhà cung cấp AI, thông tin giao dịch được dùng để đối soát thanh toán, và địa chỉ email được dùng để gửi mã xác thực hoặc xác nhận gói VIP.'],
      ['Yêu cầu về dữ liệu', 'Bạn có thể sửa thông tin trong Hồ sơ và gửi yêu cầu liên quan đến dữ liệu tài khoản qua mục Góp ý & Báo lỗi. Đội ngũ hỗ trợ có thể xác minh quyền sở hữu tài khoản trước khi xử lý.'],
    ],
  },
  '/refund-policy': {
    title: 'Chính sách thanh toán & hỗ trợ gói VIP', icon: CreditCard,
    intro: 'Kiểm tra thông tin đơn hàng, quyền lợi và cách liên hệ khi cần đối soát giao dịch VIP Pro.',
    sections: [
      ['Trước khi thanh toán', 'Kiểm tra gói, thời hạn và số tiền cuối cùng trên trang Nâng cấp VIP. Khi chuyển khoản, hãy dùng đúng thông tin VietQR và nội dung theo đơn hàng.'],
      ['Xác nhận và gia hạn', 'VIP Pro được kích hoạt hoặc gia hạn sau khi giao dịch đối soát thành công. Bạn có thể kiểm tra trạng thái tại Lịch sử giao dịch và thời hạn trong Hồ sơ.'],
      ['Đối soát và yêu cầu hoàn tiền', 'Nếu bị trừ tiền hai lần, chuyển nhầm số tiền hoặc gói chưa được kích hoạt, hãy gửi mã đơn, thời điểm, số tiền và chứng từ đã che thông tin nhạy cảm qua mục Góp ý & Báo lỗi. Đội ngũ hỗ trợ sẽ xác minh giao dịch và xử lý theo trường hợp cụ thể và quy định áp dụng.'],
    ],
  },
} as const;

export type LegalPath = keyof typeof legalPages;

export function LegalLinks() {
  return <nav aria-label="Chính sách và điều khoản" className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
    {Object.entries(legalPages).map(([url, policy]) => (
      <a key={url} href={url} className="font-semibold text-[#1E3A8A] hover:underline dark:text-indigo-300">{policy.title}</a>
    ))}
  </nav>;
}

export function LegalPage({ path }: { path: LegalPath }) {
  const { title, icon: Icon, intro, sections } = legalPages[path];
  return <article className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6 sm:py-12">
    <a href="/" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[#1E3A8A] hover:underline dark:text-indigo-300"><ArrowLeft className="size-4" /> Trang chủ</a>
    <header className="rounded-xl border border-stone-200 bg-[#FAF9F6] p-5 dark:border-slate-700 dark:bg-[#131C31] sm:p-8">
      <Icon className="mb-4 size-6 text-[#1E3A8A] dark:text-indigo-300" aria-hidden="true" />
      <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 sm:text-3xl">{title}</h1>
      <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{intro}</p>
    </header>
    <div className="space-y-6 rounded-xl border border-stone-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900 sm:p-8">
      {sections.map(([heading, body]) => <section key={heading}>
        <h2 className="font-bold text-slate-900 dark:text-slate-100">{heading}</h2>
        <p className="mt-2 text-sm leading-7 text-slate-600 dark:text-slate-300">{body}</p>
      </section>)}
    </div>
    <LegalLinks />
  </article>;
}

export function MaintenancePage() {
  return <section className="mx-auto my-12 max-w-lg rounded-xl border border-stone-200 bg-[#FAF9F6] p-6 dark:border-slate-700 dark:bg-[#131C31] sm:p-8">
    <Wrench aria-hidden="true" className="mb-4 size-6 text-amber-700 dark:text-amber-300" />
    <h1 className="text-xl font-bold text-slate-900 dark:text-white">Hệ thống đang bảo trì</h1>
    <p className="mb-5 mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">Một số tính năng học tập có thể tạm gián đoạn. Vui lòng thử lại sau.</p>
    <a href="/" className="inline-flex min-h-11 items-center rounded-lg bg-[#1E3A8A] px-4 text-sm font-semibold text-white">Về Trang chủ</a>
  </section>;
}
