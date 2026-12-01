// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  getAdminAffiliateOverview: vi.fn(),
  getAdminPayouts: vi.fn(),
  getAdminFraudAlerts: vi.fn(),
  getAdminAffiliateTiers: vi.fn(),
  updateAdminPayoutStatus: vi.fn(),
}));

vi.mock('../services/api', () => ({ api: mocks }));

import { AdminAffiliatePanel } from './AdminAffiliatePanel';

describe('AdminAffiliatePanel', () => {
  beforeEach(() => {
    mocks.getAdminAffiliateOverview.mockResolvedValue({
      stats: {
        formatted_pending_commission: '0đ',
        pending_payouts: 0,
        active_affiliates: 0,
        flagged_orders: 0,
      },
    });
    mocks.getAdminPayouts.mockResolvedValue({ items: [] });
    mocks.getAdminFraudAlerts.mockResolvedValue({
      alerts: [{ id: 'dup_bank', title: 'Trùng phương thức nhận tiền', count: 0 }],
    });
    mocks.getAdminAffiliateTiers.mockResolvedValue({
      tiers: [{ tier_name: 'ĐỒNG', min_buyers: 1, max_buyers: 4, rate_percent: 10 }],
    });
  });

  afterEach(() => cleanup());

  it('loads payout requests, fraud counts, tiers, and metrics from admin APIs', async () => {
    render(<AdminAffiliatePanel />);

    expect(await screen.findByText('Chưa có yêu cầu rút tiền nào cần xử lý.')).toBeTruthy();
    expect(screen.getByText('Trùng phương thức nhận tiền')).toBeTruthy();
    expect(screen.getByText('0 cảnh báo')).toBeTruthy();
    expect(screen.getByText('ĐỒNG: 1–4 người mua')).toBeTruthy();
    expect(screen.queryByText('8,45 triệu')).toBeNull();
    expect(screen.queryByText('3 cảnh báo')).toBeNull();
    expect(mocks.getAdminAffiliateOverview).toHaveBeenCalledOnce();
    expect(mocks.getAdminPayouts).toHaveBeenCalledOnce();
    expect(mocks.getAdminFraudAlerts).toHaveBeenCalledOnce();
    expect(mocks.getAdminAffiliateTiers).toHaveBeenCalledOnce();
  });

  it('reports a failed data request instead of showing invented totals', async () => {
    mocks.getAdminPayouts.mockRejectedValueOnce(new Error('Unavailable'));
    render(<AdminAffiliatePanel />);

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByText('8,45 triệu')).toBeNull();
    expect(screen.queryByText('143')).toBeNull();
  });
});
