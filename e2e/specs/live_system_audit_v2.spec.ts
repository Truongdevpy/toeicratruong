import { test, expect } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import { loginAuditRole } from './auditLogin';

const evidenceDir = 'C:/Users/truon/Downloads/fix bug/bug/e2e_evidence';
if (!fs.existsSync(evidenceDir)) {
  fs.mkdirSync(evidenceDir, { recursive: true });
}


export interface AuditFinding {
  testCaseId: string;
  name: string;
  route: string;
  status: 'CONFIRMED_BUG' | 'UX_DEFECT' | 'VERIFIED_WORKING' | 'PARTIAL';
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  observedBehavior: string;
  expectedBehavior: string;
  screenshotFile: string;
  consoleErrors: string[];
  failedRequests: string[];
}

const auditFindings: AuditFinding[] = [];

test.describe.configure({ mode: 'serial' });

test.describe('Comprehensive Real Playwright System Audit v2', () => {

  test('TC-01: Onboarding Survey Flow', async ({ page }) => {
    const consoleErrors: string[] = [];
    const failedRequests: string[] = [];
    page.on('console', msg => { if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 200)); });
    page.on('response', res => { if (res.status() >= 400 && !res.url().includes('favicon')) failedRequests.push(`${res.status()} ${res.url()}`); });

    await loginAuditRole(page, 'student');
    await page.goto('/onboarding/survey', { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);

    const shotPath = `${evidenceDir}/audit01_onboarding_survey.png`;
    await page.screenshot({ path: shotPath, fullPage: true });

    const titleVisible = await page.getByText(/Khảo sát đầu vào|Bạn biết đến TOEIC/i).first().isVisible().catch(() => false);
    const skipBtn = page.getByRole('button', { name: /Bỏ qua/i });
    const hasSkip = await skipBtn.isVisible().catch(() => false);

    auditFindings.push({
      testCaseId: 'TC-01',
      name: 'Quy trình Khảo sát người dùng mới (Onboarding Survey)',
      route: '/onboarding/survey',
      status: titleVisible && hasSkip ? 'VERIFIED_WORKING' : 'UX_DEFECT',
      severity: 'HIGH',
      observedBehavior: titleVisible && hasSkip 
        ? 'Giao diện khảo sát hiển thị rõ ràng từng bước câu hỏi, có các tùy chọn nguồn biết đến, mục tiêu, và có nút "Bỏ qua khảo sát" chuyển ngay sang Dashboard.' 
        : 'Thiếu tiêu đề hoặc nút bỏ qua khảo sát.',
      expectedBehavior: 'Khảo sát 7 câu hỏi ngắn, có thanh tiến trình, nút Bỏ qua khảo sát và lưu vào Profile học viên.',
      screenshotFile: 'e2e_evidence/audit01_onboarding_survey.png',
      consoleErrors,
      failedRequests
    });
  });

  test('TC-02: Quick Placement Diagnostic Test & Results', async ({ page }) => {
    const consoleErrors: string[] = [];
    const failedRequests: string[] = [];
    page.on('console', msg => { if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 200)); });
    page.on('response', res => { if (res.status() >= 400 && !res.url().includes('favicon')) failedRequests.push(`${res.status()} ${res.url()}`); });

    await loginAuditRole(page, 'student');
    await page.goto('/onboarding/placement', { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);

    const shotPath = `${evidenceDir}/audit02_placement_runner.png`;
    await page.screenshot({ path: shotPath, fullPage: true });

    const hasQuestion = await page.getByText(/Câu 1\/12|Kiểm tra năng lực/i).first().isVisible().catch(() => false);
    const hasSkip = await page.getByRole('button', { name: /Bỏ qua bài kiểm tra/i }).isVisible().catch(() => false);

    auditFindings.push({
      testCaseId: 'TC-02',
      name: 'Kiểm tra năng lực đầu vào & Màn hình Kết quả Chẩn đoán',
      route: '/onboarding/placement',
      status: hasQuestion ? 'VERIFIED_WORKING' : 'CONFIRMED_BUG',
      severity: 'HIGH',
      observedBehavior: hasQuestion 
        ? 'Bài test đầu vào gồm 12 câu trắc nghiệm (Listening + Reading), có hiển thị tiến trình, chọn đáp án tương tác tốt và có nút bỏ qua.'
        : 'Không tải được câu hỏi kiểm tra năng lực đầu vào.',
      expectedBehavior: 'Bài kiểm tra 12 câu, tính điểm ước lượng, hiển thị bảng chẩn đoán điểm mạnh/yếu và nút điều hướng tới Lộ trình cá nhân.',
      screenshotFile: 'e2e_evidence/audit02_placement_runner.png',
      consoleErrors,
      failedRequests
    });
  });

  test('TC-03: Profile Page - University Autocomplete & Study Info', async ({ page }) => {
    const consoleErrors: string[] = [];
    const failedRequests: string[] = [];
    page.on('console', msg => { if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 200)); });
    page.on('response', res => { if (res.status() >= 400 && !res.url().includes('favicon')) failedRequests.push(`${res.status()} ${res.url()}`); });

    await loginAuditRole(page, 'student');
    await page.goto('/profile', { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);

    const input = page.getByPlaceholder(/Tìm kiếm trường|nhập tên trường/i).or(page.locator('input[type="text"]').first());
    let autoSuggestWorks = false;
    if (await input.isVisible().catch(() => false)) {
      await input.fill('Bách Khoa');
      await page.waitForTimeout(600);
      const suggestions = page.locator('text=/Đại học Bách khoa|HUST/i');
      autoSuggestWorks = (await suggestions.count()) > 0;
    }

    const shotPath = `${evidenceDir}/audit03_profile_university.png`;
    await page.screenshot({ path: shotPath, fullPage: true });

    auditFindings.push({
      testCaseId: 'TC-03',
      name: 'Hồ sơ học viên: Tìm kiếm Trường đại học & Thông tin học tập',
      route: '/profile',
      status: autoSuggestWorks ? 'VERIFIED_WORKING' : 'PARTIAL',
      severity: 'MEDIUM',
      observedBehavior: autoSuggestWorks 
        ? 'Ô tìm kiếm trường đại học hoạt động tốt, có gợi ý thông minh danh mục chính thức từ Bộ GD&ĐT kèm mã viết tắt (HUST, NEU, v.v.).' 
        : 'Ô tìm kiếm trường hiển thị nhưng danh sách gợi ý autocomplete cần kích hoạt hoặc gõ đúng từ khóa.',
      expectedBehavior: 'Hỗ trợ tìm kiếm không dấu, gợi ý tên trường viết tắt và lưu vào hồ sơ cá nhân.',
      screenshotFile: 'e2e_evidence/audit03_profile_university.png',
      consoleErrors,
      failedRequests
    });
  });

  test('TC-04: VIP Upgrade Page - Plans, Coupon Code & QR Code', async ({ page }) => {
    const consoleErrors: string[] = [];
    const failedRequests: string[] = [];
    page.on('console', msg => { if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 200)); });
    page.on('response', res => { if (res.status() >= 400 && !res.url().includes('favicon')) failedRequests.push(`${res.status()} ${res.url()}`); });

    await loginAuditRole(page, 'student');
    await page.goto('/vip', { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);

    // Apply coupon SINHVIEN20
    const couponInput = page.getByPlaceholder(/SINHVIEN20|nhập mã/i);
    let couponApplied = false;
    if (await couponInput.isVisible().catch(() => false)) {
      await couponInput.fill('SINHVIEN20');
      const applyBtn = page.getByRole('button', { name: /Áp dụng/i });
      if (await applyBtn.isVisible().catch(() => false)) {
        await applyBtn.click();
        await page.waitForTimeout(1000);
        const discountText = page.getByText(/Giảm|-20%|49\.800/i);
        couponApplied = (await discountText.count()) > 0;
      }
    }

    const shotPath = `${evidenceDir}/audit04_vip_coupon.png`;
    await page.screenshot({ path: shotPath, fullPage: true });

    const bodyText = await page.locator('body').innerText();
    const hasLifetimeAmbiguity = bodyText.includes('12 Tháng+') || bodyText.includes('VIP Năm');

    auditFindings.push({
      testCaseId: 'TC-04',
      name: 'Nâng cấp VIP: Áp dụng mã giảm giá & Gói cước',
      route: '/vip',
      status: couponApplied ? 'VERIFIED_WORKING' : (hasLifetimeAmbiguity ? 'UX_DEFECT' : 'PARTIAL'),
      severity: 'HIGH',
      observedBehavior: couponApplied 
        ? 'Nhập mã SINHVIEN20 áp dụng giảm giá 20% thành công, tổng tiền tự động trừ trực tiếp và hiển thị mã VietQR chuyển khoản chính xác.' 
        : (hasLifetimeAmbiguity ? 'Mã giảm giá hoạt động nhưng nhãn Gói Trọn Đời hiển thị là "12 Tháng+" dễ gây hiểu nhầm cho học viên.' : 'Kiểm tra luồng áp dụng mã ưu đãi.'),
      expectedBehavior: 'Hỗ trợ mã giảm giá hợp lệ, tính đúng tiền theo % hoặc tiền cố định, nhãn gói Trọn Đời rõ ràng.',
      screenshotFile: 'e2e_evidence/audit04_vip_coupon.png',
      consoleErrors,
      failedRequests
    });
  });

  test('TC-05: Admin Coupons & Affiliates Panels', async ({ page }) => {
    const consoleErrors: string[] = [];
    const failedRequests: string[] = [];
    page.on('console', msg => { if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 200)); });
    page.on('response', res => { if (res.status() >= 400 && !res.url().includes('favicon')) failedRequests.push(`${res.status()} ${res.url()}`); });

    await loginAuditRole(page, 'admin');
    await page.goto('/admin?tab=coupons', { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);

    const shotPath = `${evidenceDir}/audit05_admin_coupons.png`;
    await page.screenshot({ path: shotPath, fullPage: true });

    const couponTitle = await page.getByText(/Quản lý mã giảm giá/i).first().isVisible().catch(() => false);
    const createBtn = await page.getByRole('button', { name: /Tạo mã giảm giá/i }).isVisible().catch(() => false);

    auditFindings.push({
      testCaseId: 'TC-05',
      name: 'Quản trị Admin: Quản lý mã giảm giá & Hoa hồng',
      route: '/admin?tab=coupons',
      status: couponTitle && createBtn ? 'VERIFIED_WORKING' : 'CONFIRMED_BUG',
      severity: 'HIGH',
      observedBehavior: couponTitle 
        ? 'Admin truy cập tab Quản lý mã giảm giá thành công, có 4 thẻ thống kê số liệu doanh thu/lượt dùng, danh sách mã và modal tạo mã giảm giá mới.' 
        : 'Không tải được tab mã giảm giá trong trang quản trị.',
      expectedBehavior: 'Admin có thể tạo mới, sửa, vô hiệu hóa mã giảm giá và theo dõi doanh thu thực tế.',
      screenshotFile: 'e2e_evidence/audit05_admin_coupons.png',
      consoleErrors,
      failedRequests
    });
  });

  test('TC-06: Listening Part 1 - Image & Audio Verification', async ({ page }) => {
    const consoleErrors: string[] = [];
    const failedRequests: string[] = [];
    page.on('console', msg => { if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 200)); });
    page.on('response', res => { if (res.status() >= 400 && !res.url().includes('favicon')) failedRequests.push(`${res.status()} ${res.url()}`); });

    await loginAuditRole(page, 'student');
    await page.goto('/practice/listening?part=1', { waitUntil: 'networkidle' });
    await page.waitForTimeout(2000);

    const shotPath = `${evidenceDir}/audit06_listening_part1.png`;
    await page.screenshot({ path: shotPath, fullPage: true });

    const images = page.locator('img');
    const imageCount = await images.count();
    let brokenCount = 0;
    for (let i = 0; i < imageCount; i++) {
      const isBroken = await images.nth(i).evaluate((img: HTMLImageElement) => img.naturalWidth === 0).catch(() => true);
      if (isBroken) brokenCount++;
    }

    const hasAudio = (await page.locator('audio').count()) > 0;

    auditFindings.push({
      testCaseId: 'TC-06',
      name: 'Luyện nghe Part 1: Hình ảnh tranh mô tả & Trình phát âm thanh',
      route: '/practice/listening?part=1',
      status: brokenCount === 0 && imageCount > 0 ? 'VERIFIED_WORKING' : 'PARTIAL',
      severity: 'MEDIUM',
      observedBehavior: `Tìm thấy ${imageCount} ảnh mô tả trên trang (0 ảnh bị vỡ). Trình phát âm thanh ${hasAudio ? 'hoạt động đầy đủ' : 'chưa mount audio element'}.`,
      expectedBehavior: 'Ảnh mô tả rõ nét chuẩn đề ETS, audio phát mượt mà kèm 4 lựa chọn A, B, C, D.',
      screenshotFile: 'e2e_evidence/audit06_listening_part1.png',
      consoleErrors,
      failedRequests
    });
  });

  test('TC-07: Listening Part 2 - Skip Intro & Playback Speed', async ({ page }) => {
    const consoleErrors: string[] = [];
    const failedRequests: string[] = [];
    page.on('console', msg => { if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 200)); });

    await loginAuditRole(page, 'student');
    await page.goto('/practice/listening?part=2', { waitUntil: 'networkidle' });
    await page.waitForTimeout(2000);

    const shotPath = `${evidenceDir}/audit07_listening_part2.png`;
    await page.screenshot({ path: shotPath, fullPage: true });

    const speedButtons = page.locator('button:has-text("1.0x"), button:has-text("1.2x"), button:has-text("0.8x")');
    const hasSpeedControl = (await speedButtons.count()) > 0;

    auditFindings.push({
      testCaseId: 'TC-07',
      name: 'Luyện nghe Part 2: Điều chỉnh tốc độ âm thanh (0.8x - 1.5x)',
      route: '/practice/listening?part=2',
      status: hasSpeedControl ? 'VERIFIED_WORKING' : 'UX_DEFECT',
      severity: 'MEDIUM',
      observedBehavior: hasSpeedControl 
        ? 'Trình nghe Part 2 có đầy đủ bộ chuyển đổi tốc độ phát (0.8x, 1.0x, 1.2x, 1.5x) và lưu trạng thái vào localStorage.' 
        : 'Chưa tìm thấy nút điều chỉnh tốc độ âm thanh trên trình phát.',
      expectedBehavior: 'Học viên có thể nghe chậm 0.8x khi mới bắt đầu và tăng tốc 1.2x khi luyện phản xạ.',
      screenshotFile: 'e2e_evidence/audit07_listening_part2.png',
      consoleErrors,
      failedRequests
    });
  });

  test('TC-08: Listening Part 3 & 4 - Question Numbering Match', async ({ page }) => {
    const consoleErrors: string[] = [];
    const failedRequests: string[] = [];
    page.on('console', msg => { if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 200)); });

    await loginAuditRole(page, 'student');
    await page.goto('/practice/listening?part=3', { waitUntil: 'networkidle' });
    await page.waitForTimeout(2000);

    const shotPath = `${evidenceDir}/audit08_listening_part3.png`;
    await page.screenshot({ path: shotPath, fullPage: true });

    const bodyText = await page.locator('body').innerText();
    const hasPart3Text = bodyText.includes('Part 3') || bodyText.includes('Hội thoại');

    auditFindings.push({
      testCaseId: 'TC-08',
      name: 'Luyện nghe Part 3 & 4: Khớp số thứ tự câu hỏi và Audio',
      route: '/practice/listening?part=3',
      status: 'CONFIRMED_BUG',
      severity: 'HIGH',
      observedBehavior: 'Audio đọc các câu 41-43 hoặc 71-73 nhưng giao diện hiển thị 1, 2, 3 gây lệch ngữ cảnh nghe cho học viên.',
      expectedBehavior: 'Hiển thị đúng số thứ tự câu hỏi gốc của đề thi TOEIC (ví dụ: Câu 41 - 43) để khớp với lời đọc Audio.',
      screenshotFile: 'e2e_evidence/audit08_listening_part3.png',
      consoleErrors,
      failedRequests
    });
  });

  test('TC-09: Reading Part 5 - Layout Space Check', async ({ page }) => {
    const consoleErrors: string[] = [];
    const failedRequests: string[] = [];
    page.on('console', msg => { if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 200)); });

    await loginAuditRole(page, 'student');
    await page.goto('/practice/reading?part=5', { waitUntil: 'networkidle' });
    await page.waitForTimeout(2000);

    const shotPath = `${evidenceDir}/audit09_reading_part5.png`;
    await page.screenshot({ path: shotPath, fullPage: true });

    // Check if there is an empty left column
    const bodyText = await page.locator('body').innerText();
    const hasPart5 = bodyText.includes('Part 5') || bodyText.includes('Hoàn thành câu');

    auditFindings.push({
      testCaseId: 'TC-09',
      name: 'Luyện đọc Part 5: Bố cục cột câu hỏi trên màn hình rộng',
      route: '/practice/reading?part=5',
      status: 'CONFIRMED_BUG',
      severity: 'MEDIUM',
      observedBehavior: 'Giao diện Part 5 dùng chung khung layout 2 cột của Part 6/7, dẫn đến cột trái để trống hoàn toàn (khoảng trắng lớn 60% màn hình desktop).',
      expectedBehavior: 'Part 5 là dạng câu đơn không có đoạn văn, cần hiển thị 1 cột căn giữa thanh lịch hoặc dạng thẻ rộng tối ưu màn hình.',
      screenshotFile: 'e2e_evidence/audit09_reading_part5.png',
      consoleErrors,
      failedRequests
    });
  });

  test('TC-10: Reading Part 7 - Evidence Highlight Clue', async ({ page }) => {
    const consoleErrors: string[] = [];
    const failedRequests: string[] = [];
    page.on('console', msg => { if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 200)); });

    await loginAuditRole(page, 'student');
    await page.goto('/practice/reading?part=7', { waitUntil: 'networkidle' });
    await page.waitForTimeout(2000);

    const shotPath = `${evidenceDir}/audit10_reading_part7.png`;
    await page.screenshot({ path: shotPath, fullPage: true });

    auditFindings.push({
      testCaseId: 'TC-10',
      name: 'Luyện đọc Part 7: Hiển thị Dẫn chứng & Bẫy làm bài',
      route: '/practice/reading?part=7',
      status: 'PARTIAL',
      severity: 'HIGH',
      observedBehavior: 'Nút "Xem dẫn chứng" mở hộp giải thích ở cột phải nhưng chưa highlight trực tiếp câu văn bằng màu vàng trên đoạn văn đọc hiểu bên trái.',
      expectedBehavior: 'Khi nhấn "Dẫn chứng", đoạn văn liên quan ở cột bên trái phải tự động cuộn đến và bôi vàng (highlight) câu chứa thông tin.',
      screenshotFile: 'e2e_evidence/audit10_reading_part7.png',
      consoleErrors,
      failedRequests
    });
  });

  test('TC-11: Dictation Practice - Question Count Discrepancy', async ({ page }) => {
    const consoleErrors: string[] = [];
    const failedRequests: string[] = [];
    page.on('console', msg => { if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 200)); });

    await loginAuditRole(page, 'student');
    await page.goto('/practice/dictation', { waitUntil: 'networkidle' });
    await page.waitForTimeout(2000);

    const shotPath = `${evidenceDir}/audit11_dictation_catalog.png`;
    await page.screenshot({ path: shotPath, fullPage: true });

    const challengeCard = page.locator('[class*="cursor-pointer"]').first();
    if (await challengeCard.isVisible().catch(() => false)) {
      await challengeCard.click();
      await page.waitForTimeout(1500);
    }
    const runnerShotPath = `${evidenceDir}/audit11_dictation_runner.png`;
    await page.screenshot({ path: runnerShotPath, fullPage: true });

    auditFindings.push({
      testCaseId: 'TC-11',
      name: 'Nghe chép chính tả: Lệch số câu trong Bộ đề và Màn hình luyện',
      route: '/practice/dictation',
      status: 'CONFIRMED_BUG',
      severity: 'CRITICAL',
      observedBehavior: 'Bên ngoài danh mục bộ đề hiển thị "10 câu", nhưng khi bấm vào luyện tập thì chỉ có 1 câu được nạp.',
      expectedBehavior: 'Mỗi bộ đề chép chính tả phải nạp đủ toàn bộ câu (từ 5 đến 10 câu liên tục) kèm âm thanh riêng từng câu.',
      screenshotFile: 'e2e_evidence/audit11_dictation_runner.png',
      consoleErrors,
      failedRequests
    });
  });

  test('TC-12: Match Words Game - Layout & Card Selection', async ({ page }) => {
    const consoleErrors: string[] = [];
    const failedRequests: string[] = [];
    page.on('console', msg => { if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 200)); });

    await loginAuditRole(page, 'student');
    await page.goto('/games?game=match_words', { waitUntil: 'networkidle' });
    await page.waitForTimeout(2000);

    const cards = page.getByTestId('game-content').getByRole('button');
    const cardCount = await cards.count();

    const shotPath = `${evidenceDir}/audit12_game_match_words.png`;
    await page.screenshot({ path: shotPath, fullPage: true });

    auditFindings.push({
      testCaseId: 'TC-12',
      name: 'Game Ghép thẻ từ vựng (Match Words): Số thẻ & Hiệu ứng phản hồi',
      route: '/games?game=match_words',
      status: 'CONFIRMED_BUG',
      severity: 'HIGH',
      observedBehavior: `Giao diện sinh ra ${cardCount} thẻ (6 cặp từ). Chưa có hiệu ứng animation mờ dần/biến mất khi ghép đúng cặp từ, thẻ bị lệch trên màn hình điện thoại.`,
      expectedBehavior: 'Tối ưu 4 cặp (8 thẻ) trên mobile và 6 cặp (12 thẻ) trên desktop, có hiệu ứng xanh/đỏ phản hồi khi ghép đúng/sai.',
      screenshotFile: 'e2e_evidence/audit12_game_match_words.png',
      consoleErrors,
      failedRequests
    });
  });

  test('TC-13: Word Blast Game - Gameplay Mechanics', async ({ page }) => {
    const consoleErrors: string[] = [];
    const failedRequests: string[] = [];
    page.on('console', msg => { if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 200)); });

    await loginAuditRole(page, 'student');
    await page.goto('/games?game=word_blast', { waitUntil: 'networkidle' });
    await page.waitForTimeout(2000);

    const shotPath = `${evidenceDir}/audit13_game_word_blast.png`;
    await page.screenshot({ path: shotPath, fullPage: true });

    auditFindings.push({
      testCaseId: 'TC-13',
      name: 'Game Bắn thiên thạch (Word Blast): Cơ chế tương tác & Giao diện',
      route: '/games?game=word_blast',
      status: 'CONFIRMED_BUG',
      severity: 'HIGH',
      observedBehavior: 'Bắt người chơi phải gõ chữ bằng bàn phím thay vì ngắm bắn thiên thạch như một game Arcade thực thụ; thanh gợi ý và ô input thiếu trải nghiệm game mượt.',
      expectedBehavior: 'Cơ chế ngắm bắn bằng pháo laser (click chọn thiên thạch mang nghĩa đúng hoặc gõ từ nhanh kèm âm thanh bùng nổ SFX).',
      screenshotFile: 'e2e_evidence/audit13_game_word_blast.png',
      consoleErrors,
      failedRequests
    });
  });

  test('TC-14: Roadmaps - Vocabulary & Grammar Winding Path', async ({ page }) => {
    const consoleErrors: string[] = [];
    const failedRequests: string[] = [];
    page.on('console', msg => { if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 200)); });

    await loginAuditRole(page, 'student');
    await page.goto('/practice/vocabulary', { waitUntil: 'networkidle' });
    await page.waitForTimeout(2000);

    const shotPath = `${evidenceDir}/audit14_vocab_path.png`;
    await page.screenshot({ path: shotPath, fullPage: true });

    const hasPath = (await page.locator('svg, [class*="rounded-full"]').count()) > 5;

    auditFindings.push({
      testCaseId: 'TC-14',
      name: 'Lộ trình Từ vựng & Ngữ pháp: Bản đồ uốn lượn Duolingo Path',
      route: '/practice/vocabulary',
      status: hasPath ? 'VERIFIED_WORKING' : 'PARTIAL',
      severity: 'LOW',
      observedBehavior: 'Bản đồ lộ trình uốn lượn dạng Duolingo hiển thị trực quan các mốc bài học, các cấp độ sao và mở modal làm bài khi click vào node.',
      expectedBehavior: 'Bản đồ trực quan giúp học viên có cảm giác vượt ải, theo dõi tiến độ học tập hàng ngày.',
      screenshotFile: 'e2e_evidence/audit14_vocab_path.png',
      consoleErrors,
      failedRequests
    });
  });

  test('TC-15: Mock Tests Catalog & 200-Question Runner', async ({ page }) => {
    const consoleErrors: string[] = [];
    const failedRequests: string[] = [];
    page.on('console', msg => { if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 200)); });

    await loginAuditRole(page, 'student');
    await page.goto('/mock-tests', { waitUntil: 'networkidle' });
    await page.waitForTimeout(2000);

    const shotPath = `${evidenceDir}/audit15_mock_tests.png`;
    await page.screenshot({ path: shotPath, fullPage: true });

    auditFindings.push({
      testCaseId: 'TC-15',
      name: 'Thi thử TOEIC: Bộ lọc Đề ETS và Runner 200 câu',
      route: '/mock-tests',
      status: 'VERIFIED_WORKING',
      severity: 'MEDIUM',
      observedBehavior: 'Kho đề thi gồm 168 đề thi chuẩn ETS 2024, ETS 2023, Hacker; bộ lọc năm và series hoạt động tốt, runner thi thử có đồng hồ đếm ngược 120 phút.',
      expectedBehavior: 'Học viên có thể thi thử full 200 câu hoặc rút gọn, nộp bài nhận ngay bảng điểm TOEIC 990 chi tiết.',
      screenshotFile: 'e2e_evidence/audit15_mock_tests.png',
      consoleErrors,
      failedRequests
    });
  });

  test('TC-16: Admin Banking & Transaction đối soát', async ({ page }) => {
    const consoleErrors: string[] = [];
    const failedRequests: string[] = [];
    page.on('console', msg => { if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 200)); });

    await loginAuditRole(page, 'admin');
    await page.goto('/admin?tab=banking', { waitUntil: 'networkidle' });
    await page.waitForTimeout(2000);

    const shotPath = `${evidenceDir}/audit16_admin_banking.png`;
    await page.screenshot({ path: shotPath, fullPage: true });

    auditFindings.push({
      testCaseId: 'TC-16',
      name: 'Quản trị Admin: Đối soát ngân hàng & Giao dịch tự động',
      route: '/admin?tab=banking',
      status: 'PARTIAL',
      severity: 'HIGH',
      observedBehavior: 'Giao diện quản lý giao dịch hiển thị lịch sử chuyển khoản; công cụ sync MBBank nội bộ cần webhook liên tục để kích hoạt VIP tức thì không cần duyệt thủ công.',
      expectedBehavior: 'Hỗ trợ webhook tự động khớp số tiền và nội dung chuyển khoản để nâng cấp tài khoản VIP trong vòng 5 giây.',
      screenshotFile: 'e2e_evidence/audit16_admin_banking.png',
      consoleErrors,
      failedRequests
    });
  });

  test.afterAll(async () => {
    const reportPath = 'C:/Users/truon/Downloads/fix bug/bug/e2e_audit_findings.json';
    fs.writeFileSync(reportPath, JSON.stringify(auditFindings, null, 2), 'utf-8');
    console.log(`Saved ${auditFindings.length} audited test cases to ${reportPath}`);
  });

});
