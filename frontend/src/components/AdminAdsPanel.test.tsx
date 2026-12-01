// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

const mockApi = vi.hoisted(() => ({
  getAdminAdBanners: vi.fn(),
  createAdminAdBanner: vi.fn(),
  updateAdminAdBanner: vi.fn(),
  deleteAdminAdBanner: vi.fn(),
  uploadAdBannerImage: vi.fn(),
  getPublicAdBanners: vi.fn(),
}));

vi.mock('../services/api', () => ({
  api: mockApi,
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 1, role: 'admin' } }),
}));

import { AdminAdsPanel } from './AdminAdsPanel';

describe('AdminAdsPanel Component', () => {
  const sampleBanners = [
    {
      id: 101,
      title: 'Học Bổng TOEIC 50% Anh Ngữ Jaxtina',
      description: 'Dành riêng cho học viên TOEIC Master',
      image_url: 'https://example.com/ad.png',
      target_url: 'https://example.com/register',
      position: 'center_popup',
      badge_text: 'Tài trợ vàng',
      cta_text: 'Đăng ký ngay',
      enabled: true,
      start_time: null,
      end_time: null,
    },
  ];

  beforeEach(() => {
    mockApi.getAdminAdBanners.mockReset();
    mockApi.createAdminAdBanner.mockReset();
    mockApi.updateAdminAdBanner.mockReset();
    mockApi.deleteAdminAdBanner.mockReset();

    mockApi.getAdminAdBanners.mockResolvedValue({
      items: sampleBanners,
      total: 1,
    });
  });

  afterEach(cleanup);

  it('renders ad banners list with status and title', async () => {
    render(<AdminAdsPanel />);
    expect(await screen.findByText('Học Bổng TOEIC 50% Anh Ngữ Jaxtina')).toBeTruthy();
    expect(screen.getByText('Tài trợ vàng')).toBeTruthy();
    expect(screen.getByText('Popup trung tâm trang')).toBeTruthy();
    expect(screen.getByText('Đang hiển thị')).toBeTruthy();
  });

  it('allows admin to toggle ad active status', async () => {
    mockApi.updateAdminAdBanner.mockResolvedValue({ status: 'success' });
    render(<AdminAdsPanel />);

    const toggleBtn = await screen.findByRole('button', { name: 'Tắt' });
    fireEvent.click(toggleBtn);

    expect(mockApi.updateAdminAdBanner).toHaveBeenCalledWith(
      101,
      expect.objectContaining({ enabled: false })
    );
  });
});
