// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

const mockApi = vi.hoisted(() => ({
  getPublicAdBanners: vi.fn(),
}));

let mockUser: any = null;
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: mockUser }),
}));

vi.mock('../services/api', () => ({
  api: mockApi,
}));

import { AdBanner } from './AdBanner';

describe('AdBanner Component & VIP Zero-Ad Policy', () => {
  const sampleBanner = {
    id: 99,
    title: 'Khóa Học TOEIC 800+ Jaxtina',
    description: 'Giảm 40% học phí khi đăng ký hôm nay',
    image_url: 'https://example.com/banner.jpg',
    target_url: 'https://jaxtina.com/khoa-hoc',
    position: 'center_popup',
    badge_text: 'Đối tác tài trợ',
    cta_text: 'Nhận ưu đãi ngay',
    enabled: true,
  };

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    mockApi.getPublicAdBanners.mockReset();
    mockApi.getPublicAdBanners.mockResolvedValue({
      banners: [sampleBanner],
      is_vip: false,
    });
  });

  afterEach(cleanup);

  it('VIP user NEVER sees any ad banner (renders null)', async () => {
    mockUser = { id: 10, role: 'vip', email: 'vip@toeic.vn' };
    const { container } = render(<AdBanner position="center_popup" />);
    // Allow any microtasks
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(container.firstChild).toBeNull();
    expect(mockApi.getPublicAdBanners).not.toHaveBeenCalled();
  });

  it('Admin user NEVER sees any ad banner (renders null)', async () => {
    mockUser = { id: 1, role: 'admin', email: 'admin@toeic.vn' };
    const { container } = render(<AdBanner position="center_popup" />);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(container.firstChild).toBeNull();
    expect(mockApi.getPublicAdBanners).not.toHaveBeenCalled();
  });

  it('Regular student sees the center popup ad banner with details and VIP perk link', async () => {
    mockUser = { id: 2, role: 'student', email: 'student@toeic.vn' };
    render(<AdBanner position="center_popup" />);

    expect(await screen.findByText('Khóa Học TOEIC 800+ Jaxtina')).toBeTruthy();
    expect(screen.getByText('Đối tác tài trợ')).toBeTruthy();
    expect(screen.getByText('Nhận ưu đãi ngay')).toBeTruthy();
    expect(screen.getByText(/Tài khoản VIP không bao giờ có quảng cáo/i)).toBeTruthy();
  });

  it('Unauthenticated guest sees the ad banner and can dismiss it', async () => {
    mockUser = null;
    render(<AdBanner position="center_popup" />);

    expect(await screen.findByText('Khóa Học TOEIC 800+ Jaxtina')).toBeTruthy();
    const closeBtn = screen.getByLabelText('Đóng quảng cáo');
    fireEvent.click(closeBtn);

    expect(screen.queryByText('Khóa Học TOEIC 800+ Jaxtina')).toBeNull();
  });

  it('In-page dashboard ad banner renders properly and offers VIP upgrade button', async () => {
    mockUser = { id: 2, role: 'student' };
    const dashboardBanner = { ...sampleBanner, position: 'dashboard' };
    mockApi.getPublicAdBanners.mockResolvedValue({
      banners: [dashboardBanner],
      is_vip: false,
    });

    render(<AdBanner position="dashboard" />);
    expect(await screen.findByText('Khóa Học TOEIC 800+ Jaxtina')).toBeTruthy();
    expect(screen.getByText(/VIP không quảng cáo/i)).toBeTruthy();
  });

  it('blocks unsafe javascript: image_url and target_url', async () => {
    mockUser = { id: 2, role: 'student' };
    mockApi.getPublicAdBanners.mockResolvedValue({
      banners: [{
        ...sampleBanner,
        image_url: 'javascript:alert(1)',
        target_url: 'javascript:alert(2)',
      }],
      is_vip: false,
    });
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    render(<AdBanner position="center_popup" />);

    const cta = await screen.findByText('Nhận ưu đãi ngay');
    expect(screen.queryByRole('img')).toBeNull();
    fireEvent.click(cta);
    expect(openSpy).not.toHaveBeenCalled();
    openSpy.mockRestore();
  });
});
