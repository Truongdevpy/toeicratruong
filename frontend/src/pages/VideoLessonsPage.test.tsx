// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import React from 'react';
import { VideoLessonsPage } from './VideoLessonsPage';

let mockUser: any = {
  id: 'user-test-01',
  email: 'student@toeicai.vn',
  name: 'Học Viên Test',
  role: 'student',
  is_vip: false,
};

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: mockUser,
    profile: null,
    isLoading: false,
    login: vi.fn(),
    logout: vi.fn(),
    loginDemo: vi.fn(),
  }),
}));

describe('VideoLessonsPage', () => {
  beforeEach(() => {
    mockUser = {
      id: 'user-test-01',
      email: 'student@toeicai.vn',
      name: 'Học Viên Test',
      role: 'student',
      is_vip: false,
    };
    if (typeof localStorage !== 'undefined') {
      localStorage.clear();
    }
  });

  afterEach(() => {
    cleanup();
  });

  it('renders video catalog without hero banner and shows all 74 videos by default', () => {
    render(<VideoLessonsPage onNavigate={vi.fn()} onOpenAuth={vi.fn()} />);

    expect(screen.queryByText(/Học Trực Tuyến Qua Video & Bóc Tách 7 Parts TOEIC/i)).toBeNull();
    expect(screen.queryByText(/Kho Bài Giảng Video TOEIC Tuyển Chọn/i)).toBeNull();
    expect(screen.getByText(/Tất cả bài giảng/i)).toBeTruthy();

    const videoCards = screen.getAllByTestId('video-card');
    expect(videoCards.length).toBe(74);
    expect(videoCards[0].querySelector('img')?.getAttribute('loading')).toBe('eager');
    expect(videoCards.slice(1).every(card => card.querySelector('img')?.getAttribute('loading') === 'lazy')).toBe(true);
    expect(videoCards.every(card => card.querySelector('img')?.getAttribute('decoding') === 'async')).toBe(true);
  });

  it('filters videos by category correctly', () => {
    render(<VideoLessonsPage onNavigate={vi.fn()} onOpenAuth={vi.fn()} />);

    // Click Listening category
    const listeningBtn = screen.getByRole('button', { name: /Luyện nghe \(Part 1-4\)/i });
    fireEvent.click(listeningBtn);

    const listeningCards = screen.getAllByTestId('video-card');
    expect(listeningCards.length).toBe(32);

    // Click Reading category
    const readingBtn = screen.getByRole('button', { name: /Luyện đọc \(Part 5-7\)/i });
    fireEvent.click(readingBtn);

    const readingCards = screen.getAllByTestId('video-card');
    expect(readingCards.length).toBe(20);

    // Click Grammar category
    const grammarBtn = screen.getByRole('button', { name: /Ngữ pháp trọng điểm/i });
    fireEvent.click(grammarBtn);

    const grammarCards = screen.getAllByTestId('video-card');
    expect(grammarCards.length).toBe(6);
  });

  it('filters videos by sub-part and search query', () => {
    render(<VideoLessonsPage onNavigate={vi.fn()} onOpenAuth={vi.fn()} />);

    // Search for a keyword
    const searchInput = screen.getByPlaceholderText(/Tìm theo chủ đề, giáo viên, Part.../i);
    fireEvent.change(searchInput, { target: { value: 'Lộ trình' } });

    const searchCards = screen.getAllByTestId('video-card');
    expect(searchCards.length).toBeGreaterThan(0);
    expect(screen.getByText(/Lộ Trình Ôn Thi TOEIC Chi Tiết Từ Mất Gốc Lên 750+/i)).toBeTruthy();
  });

  it('shows saved in-progress and completed video history for the current account', () => {
    localStorage.setItem('toeic_video_watch_history_uuser-test-01', JSON.stringify({
      'vid-01': { positionSeconds: 120, durationSeconds: 1295, status: 'in_progress', updatedAt: 2 },
      'vid-02': { positionSeconds: 1000, durationSeconds: 1000, status: 'completed', updatedAt: 1 },
    }));

    render(<VideoLessonsPage onNavigate={vi.fn()} onOpenAuth={vi.fn()} />);

    expect(screen.getByTestId('video-history')).toBeTruthy();
    expect(screen.getByText(/Đang xem dở/i)).toBeTruthy();
    expect(screen.getAllByText(/Đã xem 9%/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Đã xem · Xem lại bài giảng/i).length).toBeGreaterThan(0);
  });

  it('opens YouTube iframe modal player when clicking video card', async () => {
    render(<VideoLessonsPage onNavigate={vi.fn()} onOpenAuth={vi.fn()} />);

    // Click the first video card
    const firstCard = screen.getAllByTestId('video-card')[0];
    fireEvent.click(firstCard);

    // Verify modal player elements
    expect(screen.getByText(/Giảng viên \/ Kênh:/i)).toBeTruthy();
    expect(screen.getByText(/Mẹo thực chiến & Trọng tâm kiến thức:/i)).toBeTruthy();

    // Verify YouTube iframe is rendered with youtube-nocookie
    const iframe = document.querySelector('iframe');
    expect(iframe).toBeTruthy();
    expect(iframe?.getAttribute('src')).toContain('youtube-nocookie.com/embed');

    // Verify personal study note area
    const noteArea = screen.getByPlaceholderText(/Ghi lại mẹo thi, từ vựng mới hoặc lưu ý từ bài giảng này.../i);
    expect(noteArea).toBeTruthy();
    fireEvent.change(noteArea, { target: { value: 'Ghi chú học kỹ bẫy Part 3' } });

    const saveBtn = screen.getByText(/Lưu ghi chú/i);
    fireEvent.click(saveBtn);

    // Verify note saved in localStorage
    const saved = JSON.parse(localStorage.getItem(`toeic_user_video_notes_u${mockUser.id}`) || '{}');
    expect(Object.values(saved)).toContain('Ghi chú học kỹ bẫy Part 3');
  });

  it('renders AuthRequiredGate if user is not authenticated', () => {
    mockUser = null;
    render(<VideoLessonsPage onNavigate={vi.fn()} onOpenAuth={vi.fn()} />);

    expect(screen.getByText(/Yêu cầu đăng nhập để học Kho Video Bài giảng TOEIC/i)).toBeTruthy();
    expect(screen.getByText(/Khách \(Chưa đăng nhập\): 🔒 Tính năng bị khóa/i)).toBeTruthy();
  });
});
