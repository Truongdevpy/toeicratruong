// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SeoLandingPage } from './SeoLandingPage';

describe('SeoLandingPage', () => {
  it('renders crawlable heading, explanatory content and internal CTA links', () => {
    render(<SeoLandingPage path="/kiem-tra-trinh-do-toeic" />);

    expect(screen.getByRole('heading', { level: 1, name: /Kiểm tra trình độ TOEIC online/i })).toBeTruthy();
    expect(screen.getByRole('link', { name: /Dùng thử TOEIC Ra Trường AI/i }).getAttribute('href')).toBe('/');
    expect(screen.getByRole('link', { name: /Mở bài kiểm tra đầu vào/i }).getAttribute('href')).toBe('/onboarding/placement');
    expect(screen.getByRole('link', { name: 'Thi thử TOEIC online' }).getAttribute('href')).toBe('/thi-thu-toeic-online');
    expect(screen.getByText(/12 câu chọn lọc/i)).toBeTruthy();
    expect(screen.getByText(/Câu hỏi thường gặp/i)).toBeTruthy();
  });
});
