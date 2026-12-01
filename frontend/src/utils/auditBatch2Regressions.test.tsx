// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import appRaw from '../App.tsx?raw';
import arenaRaw from '../pages/ArenaGamePage.tsx?raw';

describe('Audit Batch 2 Frontend Regressions', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('keeps the session after logout fails, then clears it when the retry succeeds', async () => {
    vi.resetModules();
    const logoutSpy = vi.fn().mockRejectedValueOnce({ status: 503 }).mockResolvedValue({ status: 'success' });
    const disconnectSpy = vi.fn();
    const navigate = vi.fn();

    vi.doMock('../services/api', () => ({
      api: {
        getMe: vi.fn().mockResolvedValue({
          id: 99,
          email: 'u@test.vn',
          full_name: 'U Test',
          role: 'student',
          avatar_url: '',
          profile: { onboarding_completed: true, placement_completed: true },
          unread_notifications: 0,
        }),
        login: vi.fn(),
        register: vi.fn(),
        loginDemo: vi.fn(),
        googleAuth: vi.fn(),
        resetPassword: vi.fn(),
        logout: logoutSpy,
      },
      getAuthToken: () => localStorage.getItem('toeic_token'),
      setAuthToken: (t: string) => localStorage.setItem('toeic_token', t),
      removeAuthToken: () => localStorage.removeItem('toeic_token'),
    }));

    vi.doMock('../services/chatService', () => ({
      chatService: {
        disconnect: disconnectSpy,
        reconnectForSession: vi.fn(),
        setToken: vi.fn(),
      },
    }));

    localStorage.setItem('toeic_token', 'fake-jwt-token');
    const { AuthProvider, useAuth } = await import('../context/AuthContext');

    const Consumer = () => {
      const ctx = useAuth();
      return (
        <>
          <div data-testid="user-email">{ctx.user?.email || 'anon'}</div>
          <button type="button" data-testid="logout-btn" onClick={() => ctx.logout(navigate)}>Logout</button>
        </>
      );
    };

    render(
      <AuthProvider>
        <Consumer />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(document.querySelector('[data-testid="user-email"]')?.textContent).toBe('u@test.vn');
    });

    await act(async () => fireEvent.click(screen.getByTestId('logout-btn')));
    expect(logoutSpy).toHaveBeenCalledTimes(1);
    expect(disconnectSpy).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
    expect(localStorage.getItem('toeic_token')).toBe('fake-jwt-token');
    expect(screen.getByTestId('user-email').textContent).toBe('u@test.vn');

    await act(async () => fireEvent.click(screen.getByTestId('logout-btn')));
    expect(logoutSpy).toHaveBeenCalledTimes(2);
    expect(disconnectSpy).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledOnce();
    expect(localStorage.getItem('toeic_token')).toBeNull();
  });

  it('chatService.disconnect clears timers and closes socket cleanly', async () => {
    vi.doUnmock('../services/chatService');
    vi.doUnmock('../services/api');
    vi.resetModules();
    const { chatService } = await import('../services/chatService');
    const closeSpy = vi.fn();
    (chatService as any).socket = {
      readyState: 1,
      close: closeSpy,
      send: vi.fn(),
      onopen: vi.fn(),
      onmessage: vi.fn(),
      onclose: vi.fn(),
      onerror: vi.fn(),
    };
    (chatService as any).reconnectTimer = setTimeout(() => {}, 10000);
    (chatService as any).pingInterval = setInterval(() => {}, 10000);

    chatService.setToken(null);

    expect(closeSpy).toHaveBeenCalledTimes(1);
    expect((chatService as any).socket).toBeNull();
    expect((chatService as any).reconnectTimer).toBeNull();
    expect((chatService as any).pingInterval).toBeNull();
  });

  it('useQuestionAnnotation clears savedIndicatorTimeout on unmount', async () => {
    vi.resetModules();
    vi.useFakeTimers();
    try {
      const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');
      const { useQuestionAnnotation } = await import('../hooks/useQuestionAnnotation');
      const { result, unmount } = renderHook(() =>
        useQuestionAnnotation({ questionKey: 'q-ann-1', enabled: true })
      );

      act(() => {
        result.current.addPath({
          id: 'p1',
          type: 'pen',
          color: '#000',
          width: 2,
          points: [{ x: 1, y: 1 }, { x: 2, y: 2 }],
        });
      });

      act(() => {
        vi.advanceTimersByTime(350);
      });

      unmount();
      expect(clearTimeoutSpy).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('App moves /ref/:code tracking into useEffect and ArenaGamePage avoids setIsFinished inside setGameTimeLeft', () => {
    const refRenderIdx = appRaw.indexOf("if (cleanPath.startsWith('/ref/'))");
    expect(refRenderIdx).toBeGreaterThan(-1);
    const refRenderBlock = appRaw.slice(refRenderIdx, refRenderIdx + 220);
    expect(refRenderBlock).not.toContain('trackReferralVisit');

    const timerIdx = arenaRaw.indexOf('setGameTimeLeft((prev) =>');
    expect(timerIdx).toBeGreaterThan(-1);
    const updaterBlock = arenaRaw.slice(timerIdx, timerIdx + 240);
    expect(updaterBlock).not.toContain('setIsFinished(true)');
  });
});
