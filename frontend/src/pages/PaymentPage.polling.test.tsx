// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PaymentPage } from './PaymentPage';

const { checkTransactionStatus, checkOrderNow, createVipOrder, getPublicBankInfo, refreshMe, validateCoupon } = vi.hoisted(() => ({
  checkTransactionStatus: vi.fn(),
  checkOrderNow: vi.fn(),
  createVipOrder: vi.fn(),
  getPublicBankInfo: vi.fn(),
  refreshMe: vi.fn(),
  validateCoupon: vi.fn(),
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 7, role: 'student' }, refreshMe }),
}));
vi.mock('../services/api', () => ({
  api: {
    getVipPlans: async () => ({ plans: [
      { id: 'vip_6m', name: 'VIP 6 tháng', price: 399000 },
      { id: 'vip_1m', name: 'VIP 1 tháng', price: 99000 },
    ] }),
    getPublicBankInfo,
    createVipOrder,
    checkTransactionStatus,
    checkOrderNow,
    validateCoupon,
  },
}));

async function renderPendingOrder() {
  await act(async () => { render(<PaymentPage onNavigate={vi.fn()} />); });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Tạo mã QR thanh toán ngay' })); });
  expect(screen.getByAltText('Mã QR Chuyển khoản VietQR')).toBeTruthy();
}

const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

describe('VietQR order polling', () => {
  const scrollIntoView = Element.prototype.scrollIntoView;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    checkTransactionStatus.mockReset();
    checkOrderNow.mockReset();
    validateCoupon.mockReset();
    getPublicBankInfo.mockResolvedValue(null);
    Element.prototype.scrollIntoView = vi.fn();
    createVipOrder.mockResolvedValue({ order: {
      order_id: 12, user_id: 7, plan_id: 'vip_6m', plan_name: 'VIP 6 tháng', status: 'PENDING',
      transaction_code: 'TOEIC 7 A0B1C2', amount: 399000, formatted_amount: '399.000 đ',
      account_number: '0000', qr_url: '/test-qr.png',
    } });
  });

  afterEach(() => {
    cleanup();
    Element.prototype.scrollIntoView = scrollIntoView;
    vi.useRealTimers();
  });

  it('checks after five seconds and refreshes VIP as soon as the order completes', async () => {
    checkTransactionStatus.mockResolvedValueOnce({ is_completed: false }).mockResolvedValueOnce({ is_completed: true });
    await renderPendingOrder();
    await advance(4999);
    expect(checkTransactionStatus).not.toHaveBeenCalled();
    await advance(1);
    expect(checkTransactionStatus).toHaveBeenCalledWith('TOEIC 7 A0B1C2', expect.any(AbortSignal));
    await advance(5000);
    expect(screen.getByText('Chúc mừng bạn đã là VIP Pro!')).toBeTruthy();
    expect(screen.queryByAltText('Mã QR Chuyển khoản VietQR')).toBeNull();
    expect(refreshMe).toHaveBeenCalledTimes(1);
    await advance(15_000);
    expect(checkTransactionStatus).toHaveBeenCalledTimes(2);
  });

  it('shows why paid checkout is unavailable before creating an order', async () => {
    getPublicBankInfo.mockResolvedValue({ checkout_available: false });
    await act(async () => { render(<PaymentPage onNavigate={vi.fn()} />); });
    expect(screen.getByText(/VietQR chưa được cấu hình/)).toBeTruthy();
    const checkout = screen.getByRole('button', { name: 'Tạo mã QR thanh toán ngay' }) as HTMLButtonElement;
    expect(checkout.disabled).toBe(true);
    fireEvent.click(checkout);
    expect(createVipOrder).not.toHaveBeenCalled();
  });

  it('waits for a quote for the active plan and ignores a late quote from the previous plan', async () => {
    const quote = { valid: true, code: 'AUTOMATED-QA', formatted_discount: '10.000 đ', final_amount: 89000 };
    let finishOldQuote!: (value: typeof quote) => void;
    let finishNewQuote!: (value: typeof quote) => void;
    validateCoupon.mockImplementationOnce(() => new Promise(resolve => { finishOldQuote = resolve; }))
      .mockImplementationOnce(() => new Promise(resolve => { finishNewQuote = resolve; }));
    await act(async () => { render(<PaymentPage onNavigate={vi.fn()} />); });
    fireEvent.change(screen.getByPlaceholderText(/SINHVIEN20/), { target: { value: quote.code } });
    fireEvent.click(screen.getByRole('button', { name: 'Áp dụng' }));
    fireEvent.click(screen.getByRole('button', { name: 'Chọn gói này' }));
    expect(validateCoupon.mock.calls).toEqual([[quote.code, 'vip_6m'], [quote.code, 'vip_1m']]);
    const checkout = screen.getByRole('button', { name: 'Tạo mã QR thanh toán ngay' });
    expect(checkout).toHaveProperty('disabled', true);
    await act(async () => finishOldQuote({ ...quote, final_amount: 389000 }));
    expect(screen.queryByText(/Đã áp dụng mã/)).toBeNull();
    fireEvent.click(checkout);
    expect(createVipOrder).not.toHaveBeenCalled();
    await act(async () => finishNewQuote(quote));
    await act(async () => { fireEvent.click(checkout); });
    expect(createVipOrder).toHaveBeenCalledExactlyOnceWith('vip_1m', quote.code);
  });

  it('discards an unfinished quote when the coupon text changes', async () => {
    let finish!: (value: { valid: boolean; code: string }) => void;
    validateCoupon.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    await act(async () => { render(<PaymentPage onNavigate={vi.fn()} />); });
    const input = screen.getByPlaceholderText(/SINHVIEN20/);
    fireEvent.change(input, { target: { value: 'FIRST-CODE' } });
    fireEvent.click(screen.getByRole('button', { name: 'Áp dụng' }));
    fireEvent.change(input, { target: { value: 'SECOND-CODE' } });
    await act(async () => finish({ valid: true, code: 'FIRST-CODE' }));
    expect(screen.queryByText(/Đã áp dụng mã/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Áp dụng' })).toHaveProperty('disabled', false);
  });

  it('limits polling to 15 minutes and ignores a late confirmation', async () => {
    let complete: (status: { is_completed: boolean }) => void = () => {};
    checkTransactionStatus.mockReturnValue(new Promise(resolve => { complete = resolve; }));
    await renderPendingOrder();
    await advance(15 * 60_000);
    expect(checkTransactionStatus).toHaveBeenCalledTimes(1);
    expect(checkTransactionStatus.mock.calls[0][1].aborted).toBe(true);
    expect(screen.getByText('Đã dừng tự kiểm tra. Bạn vẫn có thể kiểm tra ngay.')).toBeTruthy();
    await act(async () => complete({ is_completed: true }));
    expect(screen.queryByText('Chúc mừng bạn đã là VIP Pro!')).toBeNull();
    expect(refreshMe).not.toHaveBeenCalled();
  });

  it('ignores manual confirmation for an order replaced while the request is pending', async () => {
    let complete: (status: { is_completed: boolean }) => void = () => {};
    checkOrderNow.mockReturnValue(new Promise(resolve => { complete = resolve; }));
    checkTransactionStatus.mockResolvedValue({ is_completed: false });
    await renderPendingOrder();
    fireEvent.click(screen.getByRole('button', { name: /Kiểm tra ngay/ }));
    const [, signal] = checkOrderNow.mock.calls[0];
    fireEvent.click(screen.getByRole('button', { name: 'Hủy / Đổi gói khác' }));
    const firstOrder = (await createVipOrder.mock.results[0].value).order;
    createVipOrder.mockResolvedValueOnce({ order: { ...firstOrder, order_id: 13, transaction_code: 'TOEIC 7 B0D1E2' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Tạo mã QR thanh toán ngay' })); });
    expect(signal.aborted).toBe(true);
    await act(async () => complete({ is_completed: true }));
    expect(screen.queryByText('Chúc mừng bạn đã là VIP Pro!')).toBeNull();
    expect(refreshMe).not.toHaveBeenCalled();
    await advance(5000);
    expect(checkTransactionStatus).toHaveBeenCalledWith('TOEIC 7 B0D1E2', expect.any(AbortSignal));
  });

  it('keeps checking after a slow bank refresh and shows VIP on confirmation', async () => {
    checkOrderNow.mockImplementation(() => new Promise((_, reject) => {
      setTimeout(() => reject(new Error('Bank request timed out')), 12_000);
    }));
    checkTransactionStatus.mockResolvedValue({ is_completed: false });
    await renderPendingOrder();
    fireEvent.click(screen.getByRole('button', { name: /Kiểm tra ngay/ }));
    await advance(12_000);
    expect(screen.getByRole('button', { name: /tối đa 30 giây/ })).toHaveProperty('disabled', true);
    expect(checkOrderNow).toHaveBeenCalledTimes(1);
    expect(checkTransactionStatus).toHaveBeenCalledTimes(2);
    checkTransactionStatus.mockResolvedValue({ is_completed: true });
    await advance(3_000);
    expect(screen.getByText('Chúc mừng bạn đã là VIP Pro!')).toBeTruthy();
    expect(refreshMe).toHaveBeenCalledTimes(1);
    expect(checkOrderNow.mock.calls[0][1].aborted).toBe(true);
  });

  it('ends the manual wait after thirty seconds and keeps the order available', async () => {
    let complete: (status: { is_completed: boolean }) => void = () => {};
    checkOrderNow.mockReturnValue(new Promise(resolve => { complete = resolve; }));
    checkTransactionStatus.mockResolvedValue({ is_completed: false });
    await renderPendingOrder();
    fireEvent.click(screen.getByRole('button', { name: /Kiểm tra ngay/ }));
    await advance(29_999);
    expect(screen.getByRole('button', { name: /tối đa 30 giây/ })).toHaveProperty('disabled', true);
    await advance(1);
    expect(screen.getByRole('button', { name: /Kiểm tra ngay/ })).toHaveProperty('disabled', false);
    expect(screen.getByRole('status').textContent).toContain('không chuyển lại');
    expect(checkOrderNow.mock.calls[0][1].aborted).toBe(true);
    await act(async () => complete({ is_completed: true }));
    expect(refreshMe).not.toHaveBeenCalled();
    expect(screen.getByAltText('Mã QR Chuyển khoản VietQR')).toBeTruthy();
    const previousChecks = checkTransactionStatus.mock.calls.length;
    await advance(5000);
    expect(checkTransactionStatus.mock.calls.length).toBeGreaterThan(previousChecks);
  });
});
