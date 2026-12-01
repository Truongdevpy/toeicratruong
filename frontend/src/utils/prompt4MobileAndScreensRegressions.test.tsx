// @vitest-environment jsdom
// @ts-nocheck
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { SettingsProvider } from '../context/SettingsContext';
import * as AuthContext from '../context/AuthContext';
import { api } from '../services/api';
import { useIsTouchDevice } from '../hooks/useIsTouchDevice';
import { FlashcardsPage } from '../pages/FlashcardsPage';
import { SpeakingPracticePage } from '../pages/SpeakingPracticePage';
import { BlastGame } from '../components/games/BlastGame';
import { formatVideoLessonTitle, stripSpamHashtags, VideoLessonsPage } from '../pages/VideoLessonsPage';
import { CommunityPage } from '../pages/CommunityPage';
import { AITutorPage } from '../pages/AITutorPage';
import { ProfilePage } from '../pages/ProfilePage';
import { OnboardingSurveyPage } from '../pages/OnboardingSurveyPage';

const readSrc = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), 'src', rel), 'utf8');

function setCoarsePointer(isCoarse: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: isCoarse && query.includes('pointer: coarse'),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

const TouchProbe: React.FC = () => {
  const isTouch = useIsTouchDevice();
  return <div data-testid="touch-probe">{isTouch ? 'touch' : 'desktop'}</div>;
};

describe('PROMPT 4/7 Mobile UX, Dark Studio Audio Waveform, Video Titles, AI Tutor, Profile & Onboarding', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    Element.prototype.scrollIntoView = vi.fn();
    setCoarsePointer(false);

    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({
      user: {
        id: 42,
        email: 'nam@toeicai.vn',
        full_name: 'Nguyễn Hoàng Nam',
        role: 'student',
        is_vip: false,
        avatar_url: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e',
      },
      profile: {
        target_score: 750,
        current_score: 520,
        streak_days: 4,
        weak_areas: ['Part 3', 'Part 5'],
      },
      isLoading: false,
      unreadNotifications: 0,
      refreshMe: vi.fn(),
      logout: vi.fn(),
    } as any);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    window.history.pushState({}, '', '/');
  });

  it('Section 1: useIsTouchDevice adapts FlashcardsPage, SpeakingPracticePage & BlastGame copy and touch shooting', async () => {
    setCoarsePointer(true);
    const probe = render(<TouchProbe />);
    expect(screen.getByTestId('touch-probe').textContent).toBe('touch');
    probe.unmount();

    // BlastGame on touch device hides Space/keyboard hints and shoots directly on tap
    const onCorrect = vi.fn();
    const blastView = render(
      <BlastGame currentIndex={0} optionId="all" showHints={false} onCorrect={onCorrect} onWrong={vi.fn()} />
    );
    expect(blastView.container.textContent).toContain('Chạm trực tiếp vào thiên thạch để bắn mục tiêu');
    expect(blastView.container.textContent).not.toContain('phím 1-3 chọn');
    expect(blastView.container.querySelector('kbd')).toBeNull();
    fireEvent.click(screen.getAllByTestId('blast-target')[0]);
    expect(screen.getByRole('status').textContent).toContain('Bắn trúng');
    blastView.unmount();

    // FlashcardsPage on touch device shows tap instruction without Space hint
    vi.spyOn(api, 'getFlashcards').mockResolvedValue({
      deck: [
        { id: 1, word: 'contract', meaning: 'hợp đồng', part_of_speech: 'noun', phonetic: '/ˈkɒntrækt/', srs_stage: 1 },
      ],
      total: 1,
      stats: { total: 1, learned: 0, review: 1, mastered: 0 },
      topics: [],
    } as any);
    vi.spyOn(api, 'getVocabularyReviewDue').mockResolvedValue({ cards: [] } as any);

    const flashView = render(
      <SettingsProvider>
        <FlashcardsPage onNavigate={vi.fn()} />
      </SettingsProvider>
    );
    expect(await screen.findByText(/Chạm vào thẻ để lật xem nghĩa & ví dụ/i)).toBeTruthy();
    expect(flashView.container.textContent).not.toContain('(hoặc nhấn Space)');
    flashView.unmount();

    // Desktop mode shows Space hints
    setCoarsePointer(false);
    const blastDesktop = render(
      <BlastGame currentIndex={0} optionId="all" showHints={false} onCorrect={vi.fn()} onWrong={vi.fn()} />
    );
    expect(blastDesktop.container.textContent).toContain('phím 1-3 chọn');
    expect(blastDesktop.container.querySelector('kbd')?.textContent).toBe('Space');
  });

  it('Section 2: Speaking Dark Studio shows Audio Waveform Visualizer + IPA instead of blank video when no video exists', async () => {
    window.history.replaceState({}, '', '/practice/speaking?tab=shadowing&lesson=audio-tts-1&sentence=1');
    vi.spyOn(api, 'getShadowingLessons').mockResolvedValue({
      lessons: [
        {
          id: 'audio-tts-1',
          title: 'Nguyên âm dài /i:/',
          title_vi: 'Luyện phát âm chuẩn /i:/',
          category: 'pronunciation',
          channel_name: 'TOEIC Audio Studio',
          level: 'A2',
          accent: 'UK',
          youtube_id: '',
          duration_seconds: 60,
          duration_formatted: '01:00',
          sentence_count: 1,
        },
      ],
      total: 1,
    } as any);
    vi.spyOn(api, 'getShadowingLessonDetail').mockResolvedValue({
      id: 'audio-tts-1',
      title: 'Nguyên âm dài /i:/',
      title_vi: 'Luyện phát âm chuẩn /i:/',
      category: 'pronunciation',
      channel_name: 'TOEIC Audio Studio',
      level: 'A2',
      accent: 'UK',
      youtube_id: '',
      duration_seconds: 60,
      duration_formatted: '01:00',
      sentence_count: 1,
      sentences: [{ s: 0, e: 4, t: 'Please meet me at three.', vi: 'Vui lòng gặp tôi lúc ba giờ.' }],
    } as any);
    vi.spyOn(api, 'getSWTests').mockResolvedValue({ tests: [] } as any);

    render(
      <SettingsProvider>
        <SpeakingPracticePage onNavigate={vi.fn()} />
      </SettingsProvider>
    );

    expect(await screen.findByTestId('shadowing-audio-waveform')).toBeTruthy();
    expect(screen.queryByTestId('shadowing-video-player')).toBeNull();
    expect(screen.getByTestId('shadowing-ipa-display').textContent).toContain('/i:/');
    expect(screen.getByText('Chạm vào Micro để bắt đầu nói')).toBeTruthy();

    const speakingSrc = readSrc('pages/SpeakingPracticePage.tsx');
    expect(speakingSrc).toContain('h-32 sm:h-auto sm:aspect-video');
  });

  it('Section 2: VideoLessonsPage cleans prefixes/ALL-CAPS titles and removes bottom hashtag rows; Community Study Groups have crisp contrast', async () => {
    expect(formatVideoLessonTitle('[Cấp tốc] CHIẾN THUẬT LÀM BÀI THI TOEIC PART 5 SIÊU NHANH'))
      .toBe('Chiến thuật làm bài thi TOEIC Part 5 siêu nhanh');
    expect(formatVideoLessonTitle(stripSpamHashtags('[Góc TOEIC] Part 1- Tranh Tả Vật #Part1 #Listening')))
      .toBe('Part 1- Tranh Tả Vật');

    vi.spyOn(api, 'getVideoLessons').mockResolvedValue({
      videos: [
        {
          id: 'v1',
          youtubeId: 'abc123',
          title: '[Cấp tốc] CHIẾN THUẬT LÀM PART 1',
          category: 'listening',
          part: 'Part 1',
          duration: '12:00',
          level: 'Basic',
          views: 1000,
          thumbnailUrl: '/thumb.jpg',
          videoUrl: '',
          instructor: 'Ms Hoa',
          tags: ['Part1', 'Listening', 'TranhNguoi'],
          summary: 'Mẹo nghe Part 1.',
          keyPoints: [],
        },
      ],
    } as any);

    const vidView = render(
      <SettingsProvider>
        <VideoLessonsPage onNavigate={vi.fn()} />
      </SettingsProvider>
    );
    expect(await screen.findByText('Chiến thuật làm Part 1')).toBeTruthy();
    expect(screen.queryByText('#Part1')).toBeNull();
    expect(screen.queryByText('#TranhNguoi')).toBeNull();
    vidView.unmount();

    vi.spyOn(api, 'getCommunityPosts').mockResolvedValue({ posts: [] } as any);
    vi.spyOn(api, 'getStudyGroups').mockResolvedValue({
      groups: [
        { id: 1, name: 'Nhóm Bứt Phá 750+', target_score: '700-850+', description: 'Luyện đề ETS mỗi tối', members_count: 128 },
      ],
    } as any);
    const commView = render(
      <SettingsProvider>
        <CommunityPage onNavigate={vi.fn()} />
      </SettingsProvider>
    );
    const groupsWidget = await screen.findByTestId('community-study-groups');
    expect(groupsWidget.innerHTML).toContain('text-zinc-900 dark:text-zinc-100');
    expect(groupsWidget.innerHTML).toContain('text-zinc-600 dark:text-zinc-400');
    commView.unmount();
  });

  it('Section 3: AITutorPage shows personalized Empty Welcome Screen with 2x2 starter grid and clicking a card sends prompt', async () => {
    vi.spyOn(api, 'getTutorConversations').mockResolvedValue({ conversations: [] } as any);
    const chatSpy = vi.spyOn(api, 'chatWithTutor').mockResolvedValue({
      conversation_id: 99,
      reply: 'Đây là phần giải thích Part 5.',
      ai_used: true,
      provider: 'gemini',
      model: 'gemini-2.5-flash',
    } as any);

    render(<AITutorPage onNavigate={vi.fn()} />);

    const welcome = await screen.findByTestId('ai-tutor-empty-welcome');
    expect(welcome.textContent).toContain('Chào Nam, hôm nay bạn cần giải đáp phần nào của mục tiêu TOEIC 750?');
    expect(screen.getByText('Giải thích ngữ pháp Part 5')).toBeTruthy();
    expect(screen.getByText('Mẹo nghe tránh bẫy Part 2')).toBeTruthy();
    expect(screen.getByText('Chữa bài viết Email TOEIC')).toBeTruthy();
    expect(screen.getByText('Lập kế hoạch ôn 15 phút')).toBeTruthy();

    fireEvent.click(screen.getByText('Giải thích ngữ pháp Part 5'));
    await waitFor(() => expect(chatSpy).toHaveBeenCalledTimes(1));
  });

  it('Section 3: ProfilePage hides avatar URL input behind toggle and provides Change Password & Logout Other Devices in Security tab', async () => {
    const changePwdSpy = vi.spyOn(api, 'changePassword').mockResolvedValue({ access_token: 'new-tok', user: {} } as any);
    const logoutOthersSpy = vi.spyOn(api, 'logoutOtherDevices').mockResolvedValue({ status: 'success', message: 'Đã đăng xuất khỏi tất cả thiết bị khác.' } as any);

    render(
      <SettingsProvider>
        <ProfilePage onNavigate={vi.fn()} />
      </SettingsProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: /Thông tin cá nhân/i }));
    expect(screen.getByText('Tải ảnh từ máy')).toBeTruthy();
    expect(screen.queryByPlaceholderText(/Dán link ảnh/i)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Hoặc dùng link ảnh ngoài/i }));
    expect(screen.getByPlaceholderText(/Dán link ảnh/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Bảo mật & Tài khoản/i }));
    expect(screen.getByRole('heading', { name: 'Đổi mật khẩu' })).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText('Nhập mật khẩu hiện tại'), { target: { value: 'OldSecret123!' } });
    fireEvent.change(screen.getByPlaceholderText('Tối thiểu 8 ký tự'), { target: { value: 'NewSecret456!' } });
    fireEvent.change(screen.getByPlaceholderText('Nhập lại mật khẩu mới'), { target: { value: 'NewSecret456!' } });
    fireEvent.click(screen.getByRole('button', { name: /Cập nhật mật khẩu/i }));
    await waitFor(() => expect(changePwdSpy).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('button', { name: /Đăng xuất khỏi các thiết bị khác/i }));
    await waitFor(() => expect(logoutOthersSpy).toHaveBeenCalledTimes(1));
  });

  it('Section 3: OnboardingSurveyPage centers max-w-3xl mx-auto py-8 with overflow-visible 1-2-3 stepper', () => {
    vi.spyOn(api, 'getSurvey').mockResolvedValue({ survey: null } as any);
    const { container } = render(<OnboardingSurveyPage onNavigate={vi.fn()} />);
    expect(container.innerHTML).toContain('max-w-3xl mx-auto py-8');
    expect(container.innerHTML).toContain('overflow-visible');
  });
});