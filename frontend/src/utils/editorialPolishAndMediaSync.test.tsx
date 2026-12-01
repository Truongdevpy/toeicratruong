// @ts-nocheck
// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { CoinRewardModal } from '../components/CoinRewardModal';
import { PlaybackSpeedControl } from '../components/PlaybackSpeedControl';
import { QuestionImage } from '../components/QuestionImage';
import { AITutorPage } from '../pages/AITutorPage';
import { stripSpamHashtags } from '../pages/VideoLessonsPage';

const mockUser = {
  id: 1,
  email: 'student@toeicai.vn',
  name: 'H\u1ecdc Vi\u00ean Test',
  full_name: 'H\u1ecdc Vi\u00ean Test',
  role: 'student',
  is_vip: false,
  coins: 120,
};

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: mockUser,
    profile: { target_score: 750, current_score: 500, streak_days: 3, weak_areas: ['Part 3'] },
    isLoading: false,
    refreshMe: vi.fn(),
  }),
}));

vi.mock('../context/PageLoadingContext', () => ({
  useReportPageLoading: vi.fn(),
}));

vi.mock('../services/api', () => ({
  api: {
    getRewardsMe: vi.fn().mockResolvedValue({
      coins: 120,
      can_claim_daily: true,
      is_vip: false,
      packages: [],
    }),
    claimDailyCoins: vi.fn().mockResolvedValue({ coins: 140, added: 20 }),
    getTutorConversations: vi.fn().mockResolvedValue({
      conversations: [{ id: 101, title: 'H\u1ecfi Part 5 Word Form', date: '27/11/2026' }],
    }),
    getTutorMessages: vi.fn().mockResolvedValue({ messages: [] }),
  },
}));

const readSrc = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), 'src', rel), 'utf8');

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('Editorial Warm Academic Polish, Tab Layouts, Audio & Image Sync', () => {
  it('replaces industrial purple/cyan/#2563EB colors across User App pages and uses Deep Indigo #1E3A8A', () => {
    const vocabSrc = readSrc('pages/VocabularyPage.tsx');
    expect(vocabSrc).not.toContain('bg-purple-600');
    expect(vocabSrc).not.toContain('from-purple-600 to-indigo-600');
    expect(vocabSrc).toContain('bg-[#1E3A8A]');
    expect(vocabSrc).toContain('pb-24');
    expect(vocabSrc).toContain('justify-start');

    const arenaSrc = readSrc('pages/ArenaGamePage.tsx');
    expect(arenaSrc).not.toContain('bg-cyan-500');
    expect(arenaSrc).toContain('bg-[#1E3A8A]');

    for (const rel of [
      'pages/PaymentPage.tsx',
      'pages/LeaderboardPage.tsx',
      'pages/OnboardingSurveyPage.tsx',
      'pages/PlacementTestPage.tsx',
      'pages/QuickPlacementTestPage.tsx',
    ]) {
      const s = readSrc(rel);
      expect(s).not.toMatch(/#2563EB/i);
    }
    expect(readSrc('pages/PaymentPage.tsx')).not.toContain('hover:bg-blue-700');
    expect(readSrc('pages/LeaderboardPage.tsx')).not.toContain('hover:bg-blue-500');
    expect(readSrc('pages/PlacementTestPage.tsx')).not.toContain('bg-blue-700');
  });

  it('renders CoinRewardModal with warm academic header instead of bright orange gradient', () => {
    const { container } = render(<CoinRewardModal isOpen={true} onClose={vi.fn()} />);
    expect(container.innerHTML).not.toContain('from-amber-500 via-orange-500');
    expect(container.innerHTML).toContain('bg-amber-50/90');
    expect(container.innerHTML).toContain('text-[#B45309]');
    expect(container.innerHTML).toContain('bg-[#1E3A8A]');
  });

  it('aligns Speaking tabs left, organizes 2-tier filters, and makes ETS card CTA full-width on mobile', () => {
    const speakingSrc = readSrc('pages/SpeakingPracticePage.tsx');
    expect(speakingSrc).toContain('<div className="pt-4 flex items-center justify-start">');
    expect(speakingSrc).toContain('w-full sm:w-72 shrink-0');
    expect(speakingSrc).toContain('w-full sm:w-auto justify-center');
    expect(speakingSrc).toContain('<PlaybackSpeedControl value={playbackSpeed} onChange={setPlaybackSpeed} dark />');
  });

  it('separates Community search input from category filter pills cleanly', () => {
    const communitySrc = readSrc('pages/CommunityPage.tsx');
    expect(communitySrc).toContain('order-1 lg:order-2');
    expect(communitySrc).toContain('order-2 lg:order-1');
    expect(communitySrc).toContain('w-full lg:w-72 shrink-0');
  });

  it('provides Tablet/Mobile conversation history drawer and horizontally scrollable chip bars in AITutorPage', async () => {
    const { container } = render(<AITutorPage onNavigate={vi.fn()} />);
    const historyBtn = screen.getByRole('button', { name: /L\u1ecbch s\u1eed h\u1ed9i tho\u1ea1i/i });
    expect(historyBtn.className).toContain('lg:hidden');

    fireEvent.click(historyBtn);
    const dialog = await screen.findByRole('dialog', { name: /L\u1ecbch s\u1eed h\u1ed9i tho\u1ea1i Gia s\u01b0 AI/i });
    expect(dialog).toBeTruthy();

    expect(container.innerHTML).toContain('overflow-x-auto no-scrollbar');
  });

  it('replaces all native <audio controls> in QuickPlacement, Community, and MockTests with CustomAudioPlayer', () => {
    for (const rel of ['pages/QuickPlacementTestPage.tsx', 'pages/CommunityPage.tsx', 'pages/MockTestsPage.tsx']) {
      const s = readSrc(rel);
      expect(s).not.toMatch(/<audio[^>]*controls/);
      expect(s).toContain('CustomAudioPlayer');
    }
  });

  it('renders PlaybackSpeedControl with dark studio styling when dark=true', () => {
    const { container } = render(<PlaybackSpeedControl value={1} onChange={vi.fn()} dark />);
    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toContain('bg-slate-800/80');
    expect(root.className).toContain('border-slate-700');
    expect(root.className).toContain('text-slate-100');
  });

  it('fixes Writing Part 1 image box CSS & fallback and uses aspect-[4/3] skeleton in QuestionImage', () => {
    const writingSrc = readSrc('pages/WritingPracticePage.tsx');
    expect(writingSrc).not.toContain('bg-slate-900 flex items-center');
    expect(writingSrc).toContain('aspect-[4/3] max-h-[380px] w-full');
    expect(writingSrc).toContain('object-contain');
    expect(writingSrc).toContain('bg-stone-100 dark:bg-slate-800');
    expect(writingSrc).toContain('setWritingImageError(true)');

    const { container } = render(<QuestionImage src="/media/test-part1-loading.jpg" part={1} questionNumber={1} />);
    const frame = container.firstElementChild as HTMLElement;
    expect(frame.className).toContain('aspect-[4/3]');
    expect(frame.className).toContain('max-w-md');
    expect(screen.getByTestId('question-image-skeleton')).toBeTruthy();
    expect(screen.queryByText('?ang t?i h?nh ?nh...')).toBeNull();
  });

  it('uses Flashcard skeleton instead of amber spinner and cleans spammy Video titles', () => {
    const flashcardsSrc = readSrc('pages/FlashcardsPage.tsx');
    expect(flashcardsSrc).toContain('data-testid="flashcard-skeleton"');
    expect(flashcardsSrc).not.toContain('border-amber-500 border-t-transparent');

    expect(stripSpamHashtags('EP5. TOEIC PART 4 2026 | Ko ngh\u0129 ra vi\u1ebft gi tr\u00ean ti\u00eau \u0111\u1ec1 c\u1ea3 | H\u1ecdc t\u1ed1t, thi t\u1ed1t nha mn\U0001F63B'))
      .toBe('EP5. TOEIC PART 4 2026');
    expect(stripSpamHashtags('B\u00e0i 1-M\u1eb9o l\u00e0m Part 5 Toeic nhanh nh\u1ea5t!!! #toeic'))
      .toBe('B\u00e0i 1-M\u1eb9o l\u00e0m Part 5 Toeic nhanh nh\u1ea5t!');
  });
});
