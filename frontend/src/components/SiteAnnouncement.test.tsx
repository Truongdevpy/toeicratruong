// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
const mocks = vi.hoisted(() => ({ getSiteAnnouncement: vi.fn() }));
vi.mock('../services/api', () => ({ api: mocks }));
import { SiteAnnouncement } from './SiteAnnouncement';
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); mocks.getSiteAnnouncement.mockResolvedValue({ notice: { id: 7, title: 'Thông báo thử', message: '<script>text</script>' } }); });
afterEach(cleanup);
it('renders text safely and suppresses a notice for 24 hours', async () => {
  const view = render(<SiteAnnouncement />);
  expect(await screen.findByText('<script>text</script>')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Không hiện lại trong 24 giờ' }));
  expect(screen.queryByRole('region')).toBeNull();
  expect(Number(localStorage.getItem('site-notice-until-7'))).toBeGreaterThan(Date.now() + 86300000);
  view.unmount();
  render(<SiteAnnouncement />);
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(screen.queryByRole('region')).toBeNull();
});
it('close button hides for the current session without setting a 24-hour expiry', async () => {
  render(<SiteAnnouncement />);
  fireEvent.click(await screen.findByRole('button', { name: 'Đóng thông báo' }));
  expect(sessionStorage.getItem('site-notice-closed-7')).toBe('1');
  expect(localStorage.getItem('site-notice-until-7')).toBeNull();
});
it('blocks unsafe javascript: image_url in site announcement', async () => {
  mocks.getSiteAnnouncement.mockResolvedValueOnce({
    notice: { id: 8, title: 'Cảnh báo', message: 'Nội dung', image_url: 'javascript:alert(1)' },
  });
  render(<SiteAnnouncement />);
  expect(await screen.findByText('Cảnh báo')).toBeTruthy();
  expect(screen.queryByRole('img')).toBeNull();
});
