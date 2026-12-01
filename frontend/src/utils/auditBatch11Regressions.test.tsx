// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { api } from '../services/api';
import * as AuthContext from '../context/AuthContext';
import { LearningInsights } from '../components/LearningInsights';
import { LearningPathPage } from '../pages/LearningPathPage';

describe('Audit Batch 11 Frontend Defensive Rendering Regressions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('LearningInsights does not crash when API returns empty object without parts array', async () => {
    vi.spyOn(api, 'getLearningInsights').mockResolvedValue({} as any);
    render(<LearningInsights onNavigate={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText(/Chưa có Part đủ bằng chứng/i)).toBeTruthy();
    });
  });

  it('LearningPathPage does not crash when API returns empty object without nodes array', async () => {
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({
      user: { id: 1, email: 'test@example.com', full_name: 'Test', role: 'student' } as any,
      profile: { target_score: 750, current_score: 500 } as any,
      isLoading: false,
      refreshUser: vi.fn(),
      logout: vi.fn(),
      setUser: vi.fn(),
    } as any);
    vi.spyOn(api, 'getLearningPath').mockResolvedValue({} as any);

    render(<LearningPathPage onNavigate={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText(/Các chặng học tập theo trình tự/i)).toBeTruthy();
    });
  });
});
