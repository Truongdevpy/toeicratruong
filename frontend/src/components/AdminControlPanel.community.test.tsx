// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
const mocks = vi.hoisted(() => ({ getAdminControl: vi.fn(), deleteAdminPost: vi.fn() }));
vi.mock('../services/api', () => ({ api: mocks }));
import { AdminControlPanel } from './AdminControlPanel';
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
it('requires confirmation and deletes the selected post by ID', async () => {
  mocks.getAdminControl.mockResolvedValue({ items: [{ id: 7, title: 'Bài thử' }], total: 1 });
  mocks.deleteAdminPost.mockResolvedValue({ status: 'success' });
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  render(<AdminControlPanel module="community" />);
  fireEvent.click((await screen.findAllByRole('button', { name: 'Xóa bài' }))[0]);
  expect(mocks.deleteAdminPost).not.toHaveBeenCalled();
  confirm.mockReturnValue(true);
  fireEvent.click(screen.getAllByRole('button', { name: 'Xóa bài' })[0]);
  await waitFor(() => expect(mocks.deleteAdminPost).toHaveBeenCalledWith(7));
});
