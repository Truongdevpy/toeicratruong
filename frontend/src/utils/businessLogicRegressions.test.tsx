// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { UserProfileModal } from '../components/UserProfileModal';
import { api } from '../services/api';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 1, role: 'student', full_name: 'Student One' } }),
}));

vi.mock('../services/chatService', () => ({
  chatService: {
    getFriends: vi.fn().mockResolvedValue({ friends: [], pending_received: [], pending_sent: [] }),
    sendFriendRequest: vi.fn(),
    acceptFriendRequest: vi.fn(),
    rejectFriendRequest: vi.fn(),
    removeFriend: vi.fn(),
  },
}));

vi.mock('../services/api', () => ({
  api: {
    getPublicProfile: vi.fn(),
    cheerLeaderboardUser: vi.fn(),
  },
}));

describe('Business Logic Regressions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('UserProfileModal rolls back cheer state and count when cheerLeaderboardUser fails', async () => {
    vi.mocked(api.getPublicProfile).mockResolvedValueOnce({
      id: 42,
      user_id: 42,
      full_name: 'Học viên Mẫu',
      role: 'vip',
      cheer_count: 5,
      streak_days: 3,
      total_xp: 120,
      avg_score: 750,
    });
    vi.mocked(api.cheerLeaderboardUser).mockRejectedValueOnce(new Error('Rate limit'));
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});

    render(
      <UserProfileModal
        isOpen={true}
        onClose={vi.fn()}
        userId={42}
        isLeaderboardProfile={true}
      />
    );

    const cheerBtn = await screen.findByTitle('Cổ vũ học viên');
    expect(cheerBtn.textContent).toContain('5');
    fireEvent.click(cheerBtn);

    await waitFor(() => expect(alertSpy).toHaveBeenCalledWith('Rate limit'));
    expect((cheerBtn as HTMLButtonElement).disabled).toBe(false);
    expect(cheerBtn.textContent).toContain('5');
  });
});
