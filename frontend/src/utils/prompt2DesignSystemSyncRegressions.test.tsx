// @ts-nocheck
// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { LevelTheoryModal } from '../components/LevelTheoryModal';
import { DuolingoNodeModal } from '../components/grammar/DuolingoNodeModal';
import { CoinRewardModal } from '../components/CoinRewardModal';
import { PaymentPage } from '../pages/PaymentPage';
import { CommunityPage } from '../pages/CommunityPage';
import { DashboardPage } from '../pages/DashboardPage';
import { SettingsProvider } from '../context/SettingsContext';
import * as AuthContext from '../context/AuthContext';
import { api } from '../services/api';

const nodeProc = (globalThis as any).process;
const fs = nodeProc.getBuiltinModule('node:fs');
const path = nodeProc.getBuiltinModule('node:path');

function collectSourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectSourceFiles(full, out);
    } else if (/\.(tsx?|css)$/.test(entry.name) && !/\.test\./.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

describe('PROMPT 2/7: Warm Editorial Academic Design System & Repo-Wide Sync ([BUG-073])', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    Element.prototype.scrollIntoView = vi.fn();
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({
      user: { id: 10, email: 'sv@toeic.vn', full_name: 'Nguyễn Minh', role: 'student', is_vip: false, target_score: 750 },
      profile: { target_score: 750, streak_days: 5, coins: 2000 },
      unreadNotifications: 0,
      isLoading: false,
      logout: vi.fn(),
      refreshMe: vi.fn(),
    } as any);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('defines centralized Warm Editorial Academic tokens and Deep Indigo banner texture in index.css', () => {
    const css = fs.readFileSync(path.resolve(nodeProc.cwd(), 'src/index.css'), 'utf8');
    for (const token of [
      '#FAF8F4',
      '#E6E2D8',
      '#F3F0E8',
      '#18181B',
      '#646058',
      '#0C111D',
      '#131B2E',
      '#232E45',
      '#1A243B',
      '#F4F4F5',
      '#1E3A8A',
      '#5B7CFA',
      '#0F766E',
      '#B45309',
      '#FEF3C7',
      '#BE123C',
    ]) {
      expect(css).toContain(token);
    }
    expect(css).toContain('linear-gradient(135deg, #1E293B 0%, #1E3A8A 100%)');
    expect(css).toContain('rgba(255, 255, 255, 0.05)');
  });

  it('eliminates industrial primary colors (bg-blue-600, bg-purple-600, bg-violet-600, bg-cyan-500, #2563EB) across src/', () => {
    const srcDir = path.resolve(nodeProc.cwd(), 'src');
    const files = collectSourceFiles(srcDir);
    const violations: string[] = [];
    const forbidden = /\b(?:bg-blue-600|bg-purple-600|bg-violet-600|bg-cyan-500)\b|#2563EB/i;

    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      const lines = content.split(/\r?\n/);
      lines.forEach((line: string, idx: number) => {
        if (forbidden.test(line)) {
          violations.push(`${path.relative(srcDir, file)}:${idx + 1}: ${line.trim()}`);
        }
      });
    }
    expect(violations).toEqual([]);
  });

  it('uses Deep Indigo #1E3A8A for primary CTAs in LevelTheoryModal, DuolingoNodeModal, and CoinRewardModal', async () => {
    const { unmount: u1 } = render(
      <LevelTheoryModal isOpen={true} title="Part 5 Level 1" onClose={vi.fn()} onStartPractice={vi.fn()} />
    );
    const practiceBtn = screen.getByRole('button', { name: /Vào luyện ngay/i });
    expect(practiceBtn.className).toContain('bg-[#1E3A8A]');
    expect(practiceBtn.className).not.toContain('bg-emerald-600');
    u1();

    const { unmount: u2 } = render(
      <DuolingoNodeModal
        node={{ id: 'n1', topicId: 'noun', unitIndex: 0, nodeIndex: 0, type: 'theory', title: 'Lý thuyết trọng tâm', subtitle: 'Cơ bản', questionCount: 5, xpReward: 15 }}
        topic={{ id: 'noun', title_vi: 'Danh từ', title_en: 'Nouns' } as any}
        progress={{ userId: 10, hearts: 5, nodes: {}, skippedTopics: [], totalXp: 0 }}
        isVip={false}
        onClose={vi.fn()}
        onStartLesson={vi.fn()}
        onViewTheoryOnly={vi.fn()}
        isAccessible={true}
      />
    );
    const startBtn = screen.getByRole('button', { name: /Bắt đầu bài học/i });
    expect(startBtn.className).toContain('bg-[#1E3A8A]');
    expect(startBtn.className).not.toContain('bg-blue-600');
    u2();

    vi.spyOn(api, 'getMyRewards').mockResolvedValue({
      coins: 2000,
      packages: [
        { id: 'vip_7d', name: 'VIP 7 Ngày', coins_cost: 500, duration_days: 7, description: 'Thử nghiệm', features: ['Không quảng cáo'], popular: true, badge: 'Phổ biến' },
      ],
      earn_ways: [],
      history: [],
    } as any);
    render(<CoinRewardModal isOpen={true} onClose={vi.fn()} />);
    const redeemBtn = await screen.findByRole('button', { name: /Đổi ngay gói này/i });
    expect(redeemBtn.className).toContain('bg-[#1E3A8A]');
    expect(redeemBtn.className).not.toContain('bg-amber-500');
  });

  it('updates PaymentPage CTA & badge, CommunityPage quick tips card, DashboardPage banner CTA, and App Footer', async () => {
    vi.spyOn(api, 'getVipPlans').mockResolvedValue({
      plans: [
        { id: 'vip_6m', name: 'VIP 6 Tháng', price: 299000, original_price: 499000, duration_days: 180, badge: 'Phổ biến', features: ['Full'] },
        { id: 'vip_lifetime', name: 'VIP Trọn Đời', price: 499000, original_price: 999000, duration_days: 36500, badge: 'Tiết kiệm nhất', features: ['Full'] },
      ],
    } as any);
    vi.spyOn(api, 'getPublicBankInfo').mockResolvedValue({} as any);
    vi.spyOn(api, 'getUserPaymentHistory').mockResolvedValue({ orders: [] } as any);

    const { container: payContainer, unmount: u1 } = render(
      <SettingsProvider>
        <PaymentPage onNavigate={vi.fn()} />
      </SettingsProvider>
    );
    const payBtn = await screen.findByRole('button', { name: /Thanh toán gói này/i });
    expect(payBtn.className).toContain('bg-[#1E3A8A]');
    expect(payBtn.className).not.toContain('bg-amber-500');
    expect(payContainer.innerHTML).not.toContain('from-amber-400 via-amber-500 to-yellow-400');
    u1();

    vi.spyOn(api, 'getCommunityPosts').mockResolvedValue({ posts: [] } as any);
    vi.spyOn(api, 'getStudyGroups').mockResolvedValue({ groups: [] } as any);
    vi.spyOn(api, 'getLeaderboard').mockResolvedValue({ rankings: [] } as any);
    const { container: commContainer, unmount: u2 } = render(
      <SettingsProvider>
        <CommunityPage onNavigate={vi.fn()} />
      </SettingsProvider>
    );
    await screen.findByText(/Mẹo Luyện Thi Nhanh/i);
    expect(commContainer.innerHTML).toContain('bg-[#F3F0E8]');
    expect(commContainer.innerHTML).not.toContain('from-slate-900 to-indigo-950');
    u2();

    vi.spyOn(api, 'getDashboardOverview').mockResolvedValue({
      greeting: 'Chào Nguyễn Minh',
      subtitle: 'Học tốt',
      current_goal: { current_score: 450, target_score: 750, progress_pct: 60 },
      daily_goal: { completed_minutes: 20, target_minutes: 45, remaining_minutes: 25 },
      skill_overview: { listening: 60, reading: 65, grammar: 70, vocabulary: 75 },
      weak_areas: [],
      study_heatmap: [],
      streak_days: 5,
      longest_streak: 7,
    } as any);
    vi.spyOn(api, 'getPublicAdBanners').mockResolvedValue([] as any);
    render(
      <SettingsProvider>
        <DashboardPage onNavigate={vi.fn()} />
      </SettingsProvider>
    );
    const lbBtn = await screen.findByRole('button', { name: /Xem Bảng Xếp Hạng/i });
    expect(lbBtn.className).toContain('bg-white');
    expect(lbBtn.className).toContain('text-[#1E3A8A]');
    expect(lbBtn.className).not.toContain('bg-amber-400');

    const appSrc = fs.readFileSync(path.resolve(nodeProc.cwd(), 'src/App.tsx'), 'utf8');
    expect(appSrc).toContain('bg-[#F3F0E8] text-[#646058] py-10 border-t border-[#E6E2D8] dark:bg-[#090D16]');
    expect(appSrc).not.toContain('bg-slate-900 text-slate-400 py-10 border-t border-slate-800');
  });
});
