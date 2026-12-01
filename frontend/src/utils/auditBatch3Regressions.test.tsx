// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import arenaRaw from '../pages/ArenaGamePage.tsx?raw';

describe('Audit Batch 3 Frontend Regressions', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('AdminSettingsPanel renders inline Vietnamese alert without leaking raw error or calling window.alert', async () => {
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('ECONNREFUSED secret-internal-host:8000'));
    const { AdminSettingsPanel } = await import('../components/AdminSettingsPanel');

    render(<AdminSettingsPanel />);
    fireEvent.click(screen.getByRole('button', { name: /Sao l\u01b0u to\u00e0n b\u1ed9 h\u1ec7 th\u1ed1ng/ }));

    const alertEl = await screen.findByRole('alert');
    expect(alertEl.textContent).not.toContain('ECONNREFUSED');
    expect(alertEl.textContent).not.toContain('secret-internal-host');
    expect(alertSpy).not.toHaveBeenCalled();
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/admin/system/backup-archive',
      expect.objectContaining({ credentials: 'include' })
    );
  });

  it('chatService wraps network errors cleanly, passes credentials include, and swallows non-fatal markAsRead errors', async () => {
    vi.resetModules();
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const { chatService } = await import('../services/chatService');

    await expect(chatService.getFriends()).rejects.toThrow(/K\u1ebft n\u1ed1i|m\u00e1y ch\u1ee7/i);
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/chat/friends',
      expect.objectContaining({ credentials: 'include' })
    );

    await expect(chatService.markAsRead(42)).resolves.toBeUndefined();
  });

  it('SiteAnnouncement Escape handler invokes latest onClosePreview callback', async () => {
    const firstClose = vi.fn();
    const secondClose = vi.fn();
    const { SiteAnnouncement } = await import('../components/SiteAnnouncement');
    const notice = { id: 1, title: 'Test Notice', message: 'Hello' };

    const { rerender } = render(<SiteAnnouncement previewNotice={notice} onClosePreview={firstClose} />);
    rerender(<SiteAnnouncement previewNotice={notice} onClosePreview={secondClose} />);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(firstClose).not.toHaveBeenCalled();
    expect(secondClose).toHaveBeenCalledTimes(1);
  });

  it('BlastGame handles Space key shoot cleanly after target selection', async () => {
    const onCorrect = vi.fn();
    const onWrong = vi.fn();
    const { BlastGame } = await import('../components/games/BlastGame');

    render(
      <BlastGame
        currentIndex={0}
        optionId="all"
        showHints={false}
        onCorrect={onCorrect}
        onWrong={onWrong}
      />
    );

    fireEvent.keyDown(window, { key: '1' });
    fireEvent.keyDown(window, { code: 'Space' });

    await waitFor(() => {
      expect(onCorrect.mock.calls.length + onWrong.mock.calls.length).toBe(1);
    }, { timeout: 2000 });
  });

  it('ArenaGamePage does not invoke onWrong inside setDropY updater and memoizes currentWord', () => {
    const dropIdx = arenaRaw.indexOf('let currentDrop = 10;');
    expect(dropIdx).toBeGreaterThan(-1);
    expect(arenaRaw).not.toContain('setDropY((prev) =>');
    expect(arenaRaw).toContain('const currentWord = useMemo(');
  });
});
