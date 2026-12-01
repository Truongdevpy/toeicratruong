// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import * as AuthContext from '../context/AuthContext';
import { api } from '../services/api';
import App from '../App';

describe('Audit Batch 13 Auth Loading Gate Regressions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(api, 'getSiteAnnouncement').mockResolvedValue(null as any);
    vi.spyOn(api, 'getPublicAdBanners').mockResolvedValue([] as any);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    window.history.pushState({}, '', '/');
  });

  it('does not flash AuthRequiredGate on /games while auth session is loading', () => {
    window.history.pushState({}, '', '/games');
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({
      user: null,
      profile: null,
      unreadNotifications: 0,
      isLoading: true,
      login: vi.fn(),
      register: vi.fn(),
      loginDemo: vi.fn(),
      loginWithGoogle: vi.fn(),
      resetPasswordAuth: vi.fn(),
      logout: vi.fn(),
      refreshMe: vi.fn(),
    } as any);

    render(<App />);

    expect(screen.getByTestId('page-skeleton')).toBeTruthy();
    expect(screen.queryByText(/\u0110ang x\u00e1c th\u1ef1c phi\u00ean \u0111\u0103ng nh\u1eadp/i)).toBeNull();
    expect(screen.queryByText(/Kh\u00e1ch \(Ch\u01b0a \u0111\u0103ng nh\u1eadp\):/i)).toBeNull();
  });

  it('does not flash 403 on /admin while auth session is loading', () => {
    window.history.pushState({}, '', '/admin');
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({
      user: null,
      profile: null,
      unreadNotifications: 0,
      isLoading: true,
      login: vi.fn(),
      register: vi.fn(),
      loginDemo: vi.fn(),
      loginWithGoogle: vi.fn(),
      resetPasswordAuth: vi.fn(),
      logout: vi.fn(),
      refreshMe: vi.fn(),
    } as any);

    render(<App />);

    expect(screen.getByTestId('page-skeleton')).toBeTruthy();
    expect(screen.queryByText(/\u0110ang x\u00e1c th\u1ef1c phi\u00ean \u0111\u0103ng nh\u1eadp/i)).toBeNull();
    expect(screen.queryByText(/Khu v\u1ef1c d\u00e0nh ri\u00eang cho Qu\u1ea3n tr\u1ecb vi\u00ean/i)).toBeNull();
  });
});
