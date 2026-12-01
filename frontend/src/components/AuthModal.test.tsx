// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
const mocks = vi.hoisted(() => ({ login: vi.fn(), register: vi.fn(), loginDemo: vi.fn(), loginWithGoogle: vi.fn(), resetPasswordAuth: vi.fn() }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => mocks }));
vi.mock('./BrandLogo', () => ({ BrandLogo: () => <div>TOEIC</div> }));
import { AuthModal } from './AuthModal';
import { api } from '../services/api';
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
it('submits email registration with the entered name and password', async () => {
  mocks.register.mockResolvedValue(undefined);
  render(<AuthModal isOpen onClose={vi.fn()} initialTab="register" />);
  fireEvent.change(screen.getByPlaceholderText('Nguyễn Văn A'), { target: { value: 'Nguyễn Văn A' } });
  fireEvent.change(screen.getByPlaceholderText('ban@example.com'), { target: { value: 'student@example.com' } });
  fireEvent.change(screen.getByLabelText('Mật khẩu'), { target: { value: 'Password123!' } });
  fireEvent.change(screen.getByLabelText('Nhập lại mật khẩu'), { target: { value: 'Password123!' } });
  fireEvent.click(screen.getByRole('button', { name: /Tạo tài khoản & Bắt đầu/ }));
  await vi.waitFor(() => expect(mocks.register).toHaveBeenCalledWith('Nguyễn Văn A', 'student@example.com', 'Password123!'));
}, 10000);
it('never invokes Google auth without GIS configuration', async () => {
  render(<AuthModal isOpen onClose={vi.fn()} initialTab="register" />);
  expect(screen.getByText('Google chưa được cấu hình.')).toBeTruthy();
  expect(screen.getByRole('button', { name: /Đăng ký bằng Google/ }).hasAttribute('disabled')).toBe(true);
  expect(mocks.loginWithGoogle).not.toHaveBeenCalled();
});
it('renders social share icons in the account form', () => {
  render(<AuthModal isOpen onClose={vi.fn()} initialTab="login" />);
  const links = screen.getByTestId('social-share-links').querySelectorAll('a');
  expect(links).toHaveLength(4);
  expect(screen.getByRole('link', { name: 'Chia sẻ lên Facebook' }).getAttribute('target')).toBe('_blank');
});
it('applies new password limits only to registration', () => {
  render(<AuthModal isOpen onClose={vi.fn()} initialTab="login" />);
  expect(screen.getByLabelText('Mật khẩu').getAttribute('minlength')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Đăng ký mới' }));
  expect(screen.getByLabelText('Mật khẩu').getAttribute('minlength')).toBe('8');
  expect(screen.getByLabelText('Mật khẩu').getAttribute('maxlength')).toBe('128');
});
it('toggles password visibility with eye icon', () => {
  render(<AuthModal isOpen onClose={vi.fn()} initialTab="login" />);
  const passwordInput = screen.getByLabelText('Mật khẩu');
  expect(passwordInput.getAttribute('type')).toBe('password');
  const toggleBtn = screen.getByRole('button', { name: /Hiện mật khẩu/i });
  fireEvent.click(toggleBtn);
  expect(passwordInput.getAttribute('type')).toBe('text');
  fireEvent.click(screen.getByRole('button', { name: /Ẩn mật khẩu/i }));
  expect(passwordInput.getAttribute('type')).toBe('password');
});
it('switches to forgot password view when clicking Quên mật khẩu', () => {
  render(<AuthModal isOpen onClose={vi.fn()} initialTab="login" />);
  expect(screen.getByText('Quên mật khẩu?')).toBeTruthy();
  fireEvent.click(screen.getByText('Quên mật khẩu?'));
  expect(screen.getByText('Bước 1: Nhập Email')).toBeTruthy();
  expect(screen.getByRole('button', { name: /Gửi mã OTP về Email/i })).toBeTruthy();
});

it('renders referral code input and submits custom referral code when registering', async () => {
  mocks.register.mockResolvedValue(undefined);
  vi.spyOn(api, 'validateReferralCode').mockResolvedValue({
    valid: true,
    referral_code: 'RT100001',
    referrer_name: 'Trần Văn B',
    message: 'Mã hợp lệ!'
  });
  render(<AuthModal isOpen onClose={vi.fn()} initialTab="register" />);

  expect(screen.getByPlaceholderText(/để người giới thiệu nhận hoa hồng/i)).toBeTruthy();

  fireEvent.change(screen.getByPlaceholderText('Nguyễn Văn A'), { target: { value: 'Học viên Mới' } });
  fireEvent.change(screen.getByPlaceholderText('ban@example.com'), { target: { value: 'newstudent@example.com' } });
  fireEvent.change(screen.getByLabelText('Mật khẩu'), { target: { value: 'Password123!' } });
  fireEvent.change(screen.getByLabelText('Nhập lại mật khẩu'), { target: { value: 'Password123!' } });
  fireEvent.change(screen.getByPlaceholderText(/để người giới thiệu nhận hoa hồng/i), { target: { value: 'RT100001' } });

  fireEvent.click(screen.getByRole('button', { name: /Tạo tài khoản & Bắt đầu/ }));
  await vi.waitFor(() => expect(mocks.register).toHaveBeenCalledWith('Học viên Mới', 'newstudent@example.com', 'Password123!', 'RT100001'));
});

it('pre-populates referral code from localStorage when visiting via referral link', async () => {
  localStorage.setItem('referral_code', 'RT999999');
  vi.spyOn(api, 'validateReferralCode').mockResolvedValue({
    valid: true,
    referral_code: 'RT999999',
    referrer_name: 'VIP Member',
    message: 'Mã giới thiệu hợp lệ!'
  });
  render(<AuthModal isOpen onClose={vi.fn()} initialTab="register" />);

  const refInput = screen.getByPlaceholderText(/để người giới thiệu nhận hoa hồng/i) as HTMLInputElement;
  expect(refInput.value).toBe('RT999999');
  localStorage.removeItem('referral_code');
});

it('rejects weak passwords lacking uppercase, lowercase, or digits during registration', async () => {
  mocks.register.mockResolvedValue(undefined);
  render(<AuthModal isOpen onClose={vi.fn()} initialTab="register" />);
  fireEvent.change(screen.getByPlaceholderText('Nguyễn Văn A'), { target: { value: 'Nguyễn Văn A' } });
  fireEvent.change(screen.getByPlaceholderText('ban@example.com'), { target: { value: 'student@example.com' } });
  fireEvent.change(screen.getByLabelText('Mật khẩu'), { target: { value: 'password123' } });
  fireEvent.change(screen.getByLabelText('Nhập lại mật khẩu'), { target: { value: 'password123' } });
  fireEvent.click(screen.getByRole('button', { name: /Tạo tài khoản & Bắt đầu/ }));
  await vi.waitFor(() => expect(screen.getByText('Mật khẩu cần có chữ hoa, chữ thường và chữ số.')).toBeTruthy());
  expect(mocks.register).not.toHaveBeenCalled();
});
it('keeps invalid credentials in the form and prevents concurrent login submissions', async () => {
  mocks.login.mockReset();
  let complete!: () => void;
  mocks.login.mockImplementation(() => new Promise<void>((resolve) => { complete = resolve; }));
  const onClose = vi.fn();
  render(<AuthModal isOpen onClose={onClose} initialTab="login" />);
  const email = screen.getByLabelText('Email');
  const form = email.closest('form')!;
  fireEvent.submit(form);
  expect(screen.getByText('Nhập địa chỉ email hợp lệ.')).toBeTruthy();
  expect(screen.getByText('Nhập mật khẩu.')).toBeTruthy();
  expect(mocks.login).not.toHaveBeenCalled();
  fireEvent.change(email, { target: { value: 'student@example.com' } });
  fireEvent.change(screen.getByLabelText('Mật khẩu'), { target: { value: 'Password123' } });
  fireEvent.submit(form);
  fireEvent.submit(form);
  expect(mocks.login).toHaveBeenCalledTimes(1);
  complete();
  await vi.waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
});

