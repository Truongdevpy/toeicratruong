// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { AdminSettingsPanel } from '../components/AdminSettingsPanel';
import { HomePage } from '../pages/HomePage';

const mocks = vi.hoisted(() => ({
  getMe: vi.fn(),
  disconnect: vi.fn(),
  setHistoryScope: vi.fn(),
  setPracticeScope: vi.fn(),
}));

vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/api')>();
  return {
    ...actual,
    api: {
      ...actual.api,
      getMe: mocks.getMe,
      logout: vi.fn().mockResolvedValue({}),
    },
    getAuthToken: () => localStorage.getItem('toeic_token'),
    setAuthToken: (t: string) => localStorage.setItem('toeic_token', t),
    removeAuthToken: () => localStorage.removeItem('toeic_token'),
  };
});

vi.mock('../services/chatService', () => ({
  chatService: {
    disconnect: mocks.disconnect,
  },
}));

vi.mock('../services/historyStore', () => ({
  historyStore: {
    setUserScope: mocks.setHistoryScope,
  },
}));

vi.mock('../services/practiceProgressStore', () => ({
  practiceProgressStore: {
    setUserScope: mocks.setPracticeScope,
  },
}));

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.clearAllMocks();
});

describe('Fresh audit regressions', () => {
  it('HomePage includes dark mode text/surface classes for hero heading and practice CTA', () => {
    render(
      <AuthProvider>
        <HomePage onNavigate={vi.fn()} onOpenAuth={vi.fn()} />
      </AuthProvider>
    );
    const h1 = screen.getByRole('heading', { level: 1, name: /Chinh phục TOEIC/i });
    expect(h1.className).toContain('dark:text-slate-100');
    const btn = screen.getByRole('button', { name: /Luyện tập ngay/i });
    expect(btn.className).toContain('dark:text-slate-100');
    expect(btn.className).toContain('dark:bg-slate-800');
  });

  it('AdminSettingsPanel switches tabs via SPA callback without full reload while keeping href', () => {
    const onSwitchTab = vi.fn();
    render(<AdminSettingsPanel onSwitchTab={onSwitchTab} />);
    const bankingLink = screen.getByRole('link', { name: /Ngân hàng & thanh toán/ });
    expect(bankingLink.getAttribute('href')).toBe('/admin?tab=banking');
    fireEvent.click(bankingLink);
    expect(onSwitchTab).toHaveBeenCalledWith('banking');
  });

  it('AuthContext cleans up stores and chatService when token is removed in another tab', async () => {
    localStorage.setItem('toeic_token', 'tok-123');
    mocks.getMe.mockResolvedValue({
      id: 42,
      email: 'u@example.com',
      full_name: 'Student',
      role: 'student',
      profile: { onboarding_completed: true, placement_completed: true },
    });

    function Probe() {
      const { user } = useAuth();
      return <div data-testid="user-state">{user ? user.email : 'guest'}</div>;
    }

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>
    );

    await waitFor(() => expect(screen.getByTestId('user-state').textContent).toBe('u@example.com'));

    window.dispatchEvent(new StorageEvent('storage', { key: 'toeic_token', oldValue: 'tok-123', newValue: null }));

    await waitFor(() => expect(screen.getByTestId('user-state').textContent).toBe('guest'));
    expect(mocks.disconnect).toHaveBeenCalled();
    expect(mocks.setHistoryScope).toHaveBeenCalledWith(null);
    expect(mocks.setPracticeScope).toHaveBeenCalledWith(null);
  });

});
