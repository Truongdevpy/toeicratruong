// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
const mocks = vi.hoisted(() => ({ getAnnouncementConfig: vi.fn(), saveAnnouncement: vi.fn() }));
vi.mock('../services/api', () => ({ api: mocks }));
import { AdminSettingsPanel } from './AdminSettingsPanel';
import { REQUEST_FAILED } from '../services/apiRequest';
afterEach(cleanup);
it('shows settings groups linked to real configuration screens', () => {
  render(<AdminSettingsPanel />);
  expect(screen.getByRole('link', { name: /Ngân hàng & thanh toán/ }).getAttribute('href')).toBe('/admin?tab=banking');
  expect(screen.getByRole('link', { name: /Trí tuệ nhân tạo Gemini/ }).getAttribute('href')).toBe('/admin?tab=gemini');
  expect(screen.queryByRole('table')).toBeNull();
  expect(screen.queryByText('banking_config')).toBeNull();
});
it('opens and saves the website announcement in settings', async () => {
  mocks.getAnnouncementConfig.mockResolvedValue({ notice: { title: 'Thông báo', message: 'Nội dung', enabled: true } });
  mocks.saveAnnouncement.mockResolvedValue({});
  render(<AdminSettingsPanel />);
  fireEvent.click(screen.getByRole('button', { name: /Thông báo trên website/ }));
  await screen.findByDisplayValue('Thông báo');
  fireEvent.click(screen.getByRole('button', { name: 'Lưu thông báo' }));
  await waitFor(() => expect(mocks.saveAnnouncement).toHaveBeenCalledWith({ title: 'Thông báo', message: 'Nội dung', enabled: true }));
  fireEvent.click(screen.getByRole('button', { name: 'Trở về cấu hình hệ thống' }));
  expect(screen.getByRole('heading', { name: 'Cài đặt website' })).toBeTruthy();
});
it('shows field errors and accepts a locally uploaded image URL without duplicate writes', async () => {
  mocks.saveAnnouncement.mockReset();
  mocks.getAnnouncementConfig.mockResolvedValue({ notices: [] });
  let save!: () => void;
  mocks.saveAnnouncement.mockImplementation(() => new Promise<void>((resolve) => { save = resolve; }));
  render(<AdminSettingsPanel />);
  fireEvent.click(screen.getByRole('button', { name: /Thông báo trên website/ }));
  const submit = await screen.findByRole('button', { name: 'Lưu thông báo' });
  await waitFor(() => expect(submit).not.toHaveProperty('disabled', true));
  const form = submit.closest('form')!;
  fireEvent.submit(form);
  expect(screen.getByText('Nhập tiêu đề thông báo.')).toBeTruthy();
  expect(screen.getByText('Nhập nội dung thông báo.')).toBeTruthy();
  expect(mocks.saveAnnouncement).not.toHaveBeenCalled();

  fireEvent.change(screen.getByPlaceholderText(/Ưu đãi Lễ hội TOEIC/), { target: { value: 'Thông báo mới' } });
  fireEvent.change(screen.getByPlaceholderText(/Nhập nội dung chi tiết của thông báo/), { target: { value: 'Nội dung mới' } });
  fireEvent.change(screen.getByLabelText('URL ảnh thông báo'), { target: { value: '/avatars/notice.jpg' } });
  fireEvent.submit(form);
  fireEvent.submit(form);
  expect(mocks.saveAnnouncement).toHaveBeenCalledTimes(1);
  expect(mocks.saveAnnouncement).toHaveBeenCalledWith(expect.objectContaining({ image_url: '/avatars/notice.jpg' }));
  save();
  await screen.findByText('Đã lưu thay đổi.');
});
it('downloads system backup using toeic_token for authorization', async () => {
  localStorage.setItem('toeic_token', 'test_admin_jwt_token');
  const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
    ok: true,
    blob: async () => new Blob(['mock-zip-content'], { type: 'application/zip' }),
  } as Response);
  window.URL.createObjectURL = vi.fn().mockReturnValue('blob:http://localhost/mock-blob-url');
  window.URL.revokeObjectURL = vi.fn();

  render(<AdminSettingsPanel />);
  const backupBtn = screen.getByRole('button', { name: /Sao lưu toàn bộ hệ thống/ });
  fireEvent.click(backupBtn);

  await waitFor(() => {
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/admin/system/backup-archive',
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer test_admin_jwt_token' }),
      })
    );
  });
  localStorage.removeItem('toeic_token');
  fetchSpy.mockRestore();
});

it('shows backup progress locally and re-enables the download button for retry', async () => {
  const detail = 'Hệ thống đang tạo bản sao lưu. Vui lòng thử lại sau vài giây.';
  const notice = vi.fn();
  window.addEventListener(REQUEST_FAILED, notice);
  const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(Response.json({
    code: 'BACKUP_IN_PROGRESS', detail,
  }, { status: 503, headers: { 'Retry-After': '5' } }));

  try {
    render(<AdminSettingsPanel />);
    const backup = screen.getByRole('button', { name: /Sao lưu toàn bộ hệ thống/ });
    fireEvent.click(backup);
    expect((await screen.findByRole('alert')).textContent).toBe(detail);
    expect(backup).not.toHaveProperty('disabled', true);
    expect(notice).not.toHaveBeenCalled();
  } finally {
    window.removeEventListener(REQUEST_FAILED, notice);
    fetchSpy.mockRestore();
  }
});
