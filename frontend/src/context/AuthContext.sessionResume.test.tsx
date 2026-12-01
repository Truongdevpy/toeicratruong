// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from './AuthContext';
import { api } from '../services/api';
import { AUTH_SESSION_KEY } from '../services/apiRequest';

const cacheKey = 'toeic_auth_user_cache_v1';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

function ProfileLabel() {
  const { user, isInitializing } = useAuth();
  return <div>{user?.email ?? (isInitializing ? 'Checking session' : 'Guest')}</div>;
}

it('discards a previous account cache before rendering the current session', async () => {
  localStorage.setItem(AUTH_SESSION_KEY, 'new-account-session');
  sessionStorage.setItem(cacheKey, JSON.stringify({
    revision: 'old-account-session',
    user: { id: 1, email: 'old@example.test' },
    unreadNotifications: 8,
  }));
  const profile = { id: 2, email: 'new@example.test', role: 'student' };
  let finishProfile!: (value: typeof profile) => void;
  vi.spyOn(api, 'getMe').mockImplementation(() => new Promise(resolve => { finishProfile = resolve; }));

  render(<AuthProvider><ProfileLabel /></AuthProvider>);
  expect(screen.getByText('Checking session')).toBeTruthy();
  expect(screen.queryByText('old@example.test')).toBeNull();
  expect(sessionStorage.getItem(cacheKey)).toBeNull();
  await act(async () => finishProfile(profile));
  expect(screen.getByText('new@example.test')).toBeTruthy();
  expect(JSON.parse(sessionStorage.getItem(cacheKey)!).revision).toBe('new-account-session');
});

it('validates the session when a dormant tab resumes and clears a missed logout', async () => {
  let now = Date.now();
  vi.spyOn(Date, 'now').mockImplementation(() => now);
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
  localStorage.setItem(AUTH_SESSION_KEY, 'browser-session');
  const profile = vi.spyOn(api, 'getMe').mockResolvedValue({ id: 2, email: 'learner@example.test', role: 'student' });
  render(<AuthProvider><ProfileLabel /></AuthProvider>);
  await screen.findByText('learner@example.test');

  now += 60_000;
  await act(async () => {
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('pageshow'));
  });
  expect(profile).toHaveBeenCalledTimes(2);

  localStorage.removeItem(AUTH_SESSION_KEY);
  act(() => { window.dispatchEvent(new Event('pageshow')); });
  expect(screen.getByText('Guest')).toBeTruthy();
  expect(sessionStorage.getItem(cacheKey)).toBeNull();
  expect(profile).toHaveBeenCalledTimes(2);
});
