// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from './AuthContext';
import { ArenaGamePage } from '../pages/ArenaGamePage';
import { SettingsProvider } from './SettingsContext';
import { LEARNER_DATA_CHANGED } from '../services/apiRequest';
import { NotificationsDrawer } from '../components/NotificationsDrawer';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

const ConsumerComponent = () => {
  const { user } = useAuth();
  return <div>{user ? `Logged in: ${user.email}` : 'Guest State'}</div>;
};

describe('AuthContext Cross-tab Logout Synchronization', () => {
  it('clears the shared unread badge and cache even when an earlier profile fetch finishes later', async () => {
    const { api } = await import('../services/api');
    localStorage.setItem('toeic_token', 'notification-test-token');
    const profile = { id: 9, role: 'student', unread_notifications: 1 };
    let resolveProfile!: (value: typeof profile) => void;
    const me = vi.spyOn(api, 'getMe').mockResolvedValueOnce(profile).mockImplementationOnce(
      () => new Promise(resolve => { resolveProfile = resolve; }),
    );
    vi.spyOn(api, 'getNotifications').mockResolvedValue({ notifications: [], unread_count: 1 });
    const markRead = vi.spyOn(api, 'markAllNotificationsRead').mockResolvedValue({});
    const Header = () => {
      const { user, unreadNotifications, updateUnreadNotifications } = useAuth();
      return <>
        <span>Unread: {unreadNotifications}</span>
        <NotificationsDrawer isOpen={Boolean(user)} onClose={() => {}} onNavigate={() => {}}
          onUnreadCountChange={updateUnreadNotifications} />
      </>;
    };
    render(<AuthProvider><Header /></AuthProvider>);
    await screen.findByText('Unread: 1');
    act(() => { window.dispatchEvent(new Event(LEARNER_DATA_CHANGED)); });
    await waitFor(() => expect(me).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByRole('button', { name: 'Đọc hết' }));
    await screen.findByText('Unread: 0');
    expect(markRead).toHaveBeenCalledOnce();
    await act(async () => { resolveProfile(profile); });
    expect(screen.getByText('Unread: 0')).toBeTruthy();
    expect(JSON.parse(sessionStorage.getItem('toeic_auth_user_cache_v1') || '{}').unreadNotifications).toBe(0);
  });

  it('refreshes the header profile and increments the learner revision after a successful mutation', async () => {
    const { api } = await import('../services/api');
    localStorage.setItem('toeic_token', 'valid-token');
    const me = vi.spyOn(api, 'getMe').mockResolvedValueOnce({
      id: 9, role: 'student', profile: { coins: 100, streak_days: 0 },
    }).mockResolvedValue({
      id: 9, role: 'vip', is_vip: true, profile: { coins: 110, streak_days: 1 },
    });
    const Header = () => {
      const { user, profile, learnerDataVersion } = useAuth();
      return <div>{user?.role}/{profile?.coins}/{profile?.streak_days}/{learnerDataVersion}</div>;
    };
    render(<AuthProvider><Header /></AuthProvider>);
    await screen.findByText('student/100/0/0');
    act(() => {
      window.dispatchEvent(new Event(LEARNER_DATA_CHANGED));
      window.dispatchEvent(new Event(LEARNER_DATA_CHANGED));
    });
    await screen.findByText('vip/110/1/1');
    await waitFor(() => expect(me).toHaveBeenCalledTimes(2));
  });

  it('updates state to guest when toeic_token is removed in another tab', () => {
    localStorage.setItem('toeic_token', 'fake-token-123');

    render(
      <AuthProvider>
        <ConsumerComponent />
      </AuthProvider>
    );

    // Simulate another tab clearing the toeic_token in localStorage
    act(() => {
      localStorage.removeItem('toeic_token');
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: 'toeic_token',
          oldValue: 'fake-token-123',
          newValue: null
        })
      );
    });

    expect(screen.getByText('Guest State')).toBeTruthy();
  });

  it('preserves token on network error or server 500 glitch (BUG-REAL-007)', async () => {
    localStorage.setItem('toeic_token', 'valid-persisted-token');
    const { api } = await import('../services/api');
    vi.spyOn(api, 'getMe').mockRejectedValueOnce(new Error('NetworkError: Failed to fetch'));

    await act(async () => {
      render(
        <AuthProvider>
          <ConsumerComponent />
        </AuthProvider>
      );
    });

    // Token must remain in localStorage during network drop
    expect(localStorage.getItem('toeic_token')).toBe('valid-persisted-token');
  });

  it('clears token only on genuine 401 unauthorized response (BUG-REAL-007)', async () => {
    localStorage.setItem('toeic_token', 'expired-token');
    const { api } = await import('../services/api');
    const err: any = new Error('Token expired');
    err.status = 401;
    vi.spyOn(api, 'getMe').mockRejectedValueOnce(err);

    await act(async () => {
      render(
        <AuthProvider>
          <ConsumerComponent />
        </AuthProvider>
      );
    });

    // Token must be wiped on 401
    expect(localStorage.getItem('toeic_token')).toBeNull();
  });
});

describe('ArenaGamePage Auth Guard', () => {
  it('renders AuthRequiredGate when user is unauthenticated', () => {
    localStorage.clear();

    render(
      <SettingsProvider>
        <AuthProvider>
          <ArenaGamePage onNavigate={() => {}} />
        </AuthProvider>
      </SettingsProvider>
    );

    expect(screen.getByText(/Yêu cầu đăng nhập để học/i)).toBeTruthy();
    expect(screen.getByText(/Vui lòng đăng nhập để tham gia đấu trường/i)).toBeTruthy();
  });
});
