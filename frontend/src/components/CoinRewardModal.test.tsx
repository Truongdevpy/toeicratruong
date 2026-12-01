// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const mockApi = vi.hoisted(() => ({
  getMyRewards: vi.fn(),
  claimDailyCoins: vi.fn(),
  redeemVipWithCoins: vi.fn(),
  earnStudyReward: vi.fn(),
}));

let mockUser: any = { id: 1, email: 'student@toeicai.vn', role: 'student', coins: 250 };
let mockProfile: any = { coins: 250, streak_days: 5 };
let mockRefreshMe = vi.fn();

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: mockUser,
    profile: mockProfile,
    refreshMe: mockRefreshMe,
  }),
}));

vi.mock('../services/api', () => ({
  api: mockApi,
}));

import { CoinRewardModal } from './CoinRewardModal';

describe('CoinRewardModal Component', () => {
  const sampleRewardsData = {
    status: 'success',
    coins: 250,
    is_vip: false,
    role: 'student',
    vip_expires_at: null,
    remaining_vip_days: null,
    can_claim_daily: true,
    daily_reward_amount: 20,
    streak_days: 5,
    packages: [
      {
        id: 'vip_1d',
        name: 'VIP Pro 1 Ngày',
        duration_days: 1,
        coins_cost: 100,
        badge: 'Trải nghiệm',
        description: '24 giờ mở khóa toàn bộ đề ETS & Không quảng cáo.',
        features: ['🚫 100% Không có bất kỳ quảng cáo nào', 'Mở 294 đề ETS']
      },
      {
        id: 'vip_3d',
        name: 'VIP Pro 3 Ngày',
        duration_days: 3,
        coins_cost: 250,
        badge: 'Cuối tuần bứt phá',
        description: '3 ngày ôn luyện tập trung cao độ.',
        features: ['🚫 100% Không có bất kỳ quảng cáo nào']
      },
      {
        id: 'vip_7d',
        name: 'VIP Pro 7 Ngày',
        duration_days: 7,
        coins_cost: 500,
        badge: 'Phổ biến nhất',
        popular: true,
        description: '1 tuần ôn luyện chuyên sâu.',
        features: ['🚫 100% Không có bất kỳ quảng cáo nào']
      },
      {
        id: 'vip_30d',
        name: 'VIP Pro 30 Ngày',
        duration_days: 30,
        coins_cost: 1800,
        badge: '1 Tháng Làm Chủ',
        description: '30 ngày làm chủ band điểm.',
        features: ['🚫 100% Không có bất kỳ quảng cáo nào']
      }
    ],
    earn_ways: [
      { action: 'daily_checkin', title: 'Điểm danh mỗi ngày', reward: '+20 Xu', desc: 'Mở web điểm danh hàng ngày.' },
      { action: 'complete_test', title: 'Làm bài thi thử Full Test', reward: '+20 Xu', desc: 'Hoàn thành 1 bài thi thử.' }
    ],
    history: [
      { id: 1, amount: 20, formatted_amount: '+20 Xu', balance_after: 250, action: 'DAILY_CHECKIN', description: 'Điểm danh', created_at: '23/11/2026 10:00' }
    ]
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockApi.getMyRewards.mockResolvedValue(sampleRewardsData);
    mockApi.claimDailyCoins.mockResolvedValue({
      status: 'success',
      coins_added: 20,
      new_balance: 270,
      message: 'Điểm danh thành công! Bạn nhận được +20 Xu.'
    });
    mockApi.redeemVipWithCoins.mockResolvedValue({
      status: 'success',
      package_name: 'VIP Pro 1 Ngày',
      coins_deducted: 100,
      new_balance: 150,
      vip_expires_at: '24/11/2026 10:00',
      remaining_vip_days: 1,
      is_vip: true,
      message: 'Chúc mừng! Bạn đã đổi thành công gói VIP Pro 1 Ngày!'
    });
  });

  afterEach(cleanup);

  it('renders nothing when isOpen is false', () => {
    const { container } = render(<CoinRewardModal isOpen={false} onClose={() => {}} />);
    expect(container.firstChild).toBeNull();
  });

  it('renders reward packages and 100% ad-free promise when opened', async () => {
    render(<CoinRewardModal isOpen={true} onClose={() => {}} />);

    expect(await screen.findByText('VIP Pro 1 Ngày')).toBeTruthy();
    expect(screen.getByText('VIP Pro 3 Ngày')).toBeTruthy();
    expect(screen.getByText('VIP Pro 7 Ngày')).toBeTruthy();
    expect(screen.getByText('VIP Pro 30 Ngày')).toBeTruthy();

    // Check Ad-free promise
    expect(screen.getByText(/CAM KẾT ĐẶC QUYỀN VIP: HOÀN TOÀN KHÔNG CÓ QUẢNG CÁO/i)).toBeTruthy();
  });

  it('allows daily check-in to claim bonus coins', async () => {
    render(<CoinRewardModal isOpen={true} onClose={() => {}} />);

    const claimBtn = await screen.findByRole('button', { name: /Điểm danh nhận \+20 Xu/i });
    fireEvent.click(claimBtn);

    await waitFor(() => {
      expect(mockApi.claimDailyCoins).toHaveBeenCalled();
    });
  });

  it('switches between tabs: Đổi VIP, Cách Tích Xu, and Lịch Sử', async () => {
    render(<CoinRewardModal isOpen={true} onClose={() => {}} />);

    await screen.findByText('VIP Pro 1 Ngày');

    // Click Cách Tích Xu tab
    const earnTab = screen.getByRole('button', { name: /Cách Tích Thêm Xu/i });
    fireEvent.click(earnTab);
    expect(screen.getByText('Làm bài thi thử Full Test')).toBeTruthy();

    // Click Lịch Sử tab
    const historyTab = screen.getByRole('button', { name: /Lịch Sử Tích & Đổi Xu/i });
    fireEvent.click(historyTab);
    expect(screen.getByText('Điểm danh')).toBeTruthy();
  });

  it('handles redeeming VIP package with coins', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);

    render(<CoinRewardModal isOpen={true} onClose={() => {}} />);

    await screen.findByText('VIP Pro 1 Ngày');

    const redeemButtons = screen.getAllByRole('button', { name: /Đổi ngay gói này/i });
    fireEvent.click(redeemButtons[0]);

    await waitFor(() => {
      expect(mockApi.redeemVipWithCoins).toHaveBeenCalledWith('vip_1d');
      expect(screen.getByText(/đổi thành công gói VIP Pro 1 Ngày/i)).toBeTruthy();
    });
  });
});
