// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { SettingsProvider } from '../context/SettingsContext';
import { Sidebar } from './Sidebar';

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: null }) }));

afterEach(() => {
  cleanup();
  localStorage.removeItem('toeic_sidebar_groups');
});

it.each([
  { device: 'desktop', isMobileDrawer: false },
  { device: 'mobile', isMobileDrawer: true },
])('toggles the active Study group and saves its state on $device', ({ isMobileDrawer }) => {
  const onNavigate = vi.fn();
  const onCloseMobileDrawer = vi.fn();
  const sidebar = (
    <SettingsProvider>
      <Sidebar
        currentPath="/dashboard"
        isCollapsed={false}
        isMobileDrawer={isMobileDrawer}
        onCloseMobileDrawer={onCloseMobileDrawer}
        onToggleCollapse={vi.fn()}
        onNavigate={onNavigate}
        onOpenAuth={vi.fn()}
      />
    </SettingsProvider>
  );
  const { unmount } = render(sidebar);
  const studyGroup = within(screen.getByRole('group', { name: 'Học tập' }));
  const toggle = studyGroup.getByRole('button', { name: 'Học tập' });
  expect(toggle.getAttribute('aria-expanded')).toBe('true');

  fireEvent.click(toggle);
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  expect(studyGroup.queryByRole('button', { name: 'Bảng điều khiển' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Bảng xếp hạng' })).toBeTruthy();
  expect(onNavigate).not.toHaveBeenCalled();
  expect(onCloseMobileDrawer).not.toHaveBeenCalled();

  unmount();
  render(sidebar);
  const restoredToggle = screen.getByRole('button', { name: 'Học tập' });
  expect(restoredToggle.getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(restoredToggle);
  expect(restoredToggle.getAttribute('aria-expanded')).toBe('true');
  expect(screen.getByRole('button', { name: 'Bảng điều khiển' }).getAttribute('aria-current')).toBe('page');
});
