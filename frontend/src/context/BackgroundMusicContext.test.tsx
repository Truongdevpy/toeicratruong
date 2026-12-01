// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  BackgroundMusicProvider,
  parseYouTubeUrl,
  resetYouTubeIframeApiLoaderForTests,
} from './BackgroundMusicContext';
import { SettingsProvider } from './SettingsContext';
import { TopBar } from '../components/TopBar';
import { GeneralSettingsModal } from '../components/GeneralSettingsModal';
import { notifyStudyAudioPlay } from '../utils/studyAudioSignal';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 1, full_name: 'Study Tester', is_vip: false, role: 'student' },
    profile: { streak_days: 4, coins: 50 },
    unreadNotifications: 0,
  }),
}));

interface MockPlayerHooks {
  instance: any;
  events: {
    onReady?: (e: { target: any }) => void;
    onStateChange?: (e: { data: number; target: any }) => void;
    onError?: (e: { data: number; target: any }) => void;
  };
  options: any;
}

function setupMockYouTubeApi(videoTitle = 'Lofi Hip Hop Radio - Beats to Study') {
  const createdPlayers: MockPlayerHooks[] = [];

  class MockYTPlayer {
    constructor(_el: any, options: any) {
      let state = -1;
      const instance = {
        playVideo: vi.fn(() => {
          state = 1;
          options.events?.onStateChange?.({ data: 1, target: instance });
        }),
        pauseVideo: vi.fn(() => {
          state = 2;
          options.events?.onStateChange?.({ data: 2, target: instance });
        }),
        stopVideo: vi.fn(() => {
          state = 5;
        }),
        seekTo: vi.fn(),
        setVolume: vi.fn(),
        mute: vi.fn(),
        unMute: vi.fn(),
        loadVideoById: vi.fn(),
        cueVideoById: vi.fn(),
        loadPlaylist: vi.fn(),
        cuePlaylist: vi.fn(),
        getPlayerState: vi.fn(() => state),
        getVideoData: vi.fn(() => ({ title: videoTitle, video_id: options.videoId })),
        destroy: vi.fn(),
      };
      createdPlayers.push({ instance, events: options.events || {}, options });
      return instance;
    }
  }

  (window as any).YT = {
    Player: MockYTPlayer,
    PlayerState: { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 },
  };

  return createdPlayers;
}

describe('YouTube Study Music Mode', () => {
  beforeEach(() => {
    localStorage.clear();
    resetYouTubeIframeApiLoaderForTests();
    delete (window as any).YT;
    delete (window as any).onYouTubeIframeAPIReady;
    document.head.querySelectorAll('script[src*="youtube.com/iframe_api"]').forEach((n) => n.remove());
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ title: 'OEmbed Study Lofi' }),
    } as Response);
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('parses all supported YouTube URL formats and rejects non-YouTube URLs', () => {
    expect(parseYouTubeUrl('https://www.youtube.com/watch?v=jfKfPfyJRdk')).toMatchObject({
      isValid: true,
      videoId: 'jfKfPfyJRdk',
      playlistId: null,
    });
    expect(parseYouTubeUrl('https://youtu.be/jfKfPfyJRdk?t=30')).toMatchObject({
      isValid: true,
      videoId: 'jfKfPfyJRdk',
    });
    expect(parseYouTubeUrl('https://music.youtube.com/watch?v=jfKfPfyJRdk')).toMatchObject({
      isValid: true,
      videoId: 'jfKfPfyJRdk',
    });
    expect(parseYouTubeUrl('https://www.youtube.com/live/jfKfPfyJRdk')).toMatchObject({
      isValid: true,
      videoId: 'jfKfPfyJRdk',
    });
    expect(parseYouTubeUrl('https://www.youtube.com/shorts/jfKfPfyJRdk')).toMatchObject({
      isValid: true,
      videoId: 'jfKfPfyJRdk',
    });
    expect(parseYouTubeUrl('https://www.youtube.com/watch?v=jfKfPfyJRdk&list=PLstudy12345')).toMatchObject({
      isValid: true,
      videoId: 'jfKfPfyJRdk',
      playlistId: 'PLstudy12345',
    });
    expect(parseYouTubeUrl('https://www.youtube.com/playlist?list=PLstudy12345')).toMatchObject({
      isValid: true,
      videoId: null,
      playlistId: 'PLstudy12345',
    });

    expect(parseYouTubeUrl('').isValid).toBe(false);
    expect(parseYouTubeUrl('not a url').isValid).toBe(false);
    expect(parseYouTubeUrl('https://example.com/watch?v=jfKfPfyJRdk').isValid).toBe(false);
    expect(parseYouTubeUrl('https://www.youtube.com/watch').isValid).toBe(false);
  });

  it('lazy-loads YouTube IFrame API only once when enabled and renders safe off-screen host', async () => {
    render(
      <SettingsProvider>
        <BackgroundMusicProvider>
          <TopBar onNavigate={vi.fn()} onOpenAuth={vi.fn()} />
        </BackgroundMusicProvider>
      </SettingsProvider>
    );

    // Disabled by default -> no YouTube script injected
    expect(document.head.querySelectorAll('script[src*="youtube.com/iframe_api"]')).toHaveLength(0);

    const hostWrapper = screen.getByTestId('bgm-youtube-host-wrapper');
    expect(hostWrapper.className).toContain('fixed');
    expect(hostWrapper.className).toContain('-left-[9999px]');
    expect(hostWrapper.className).not.toContain('hidden');

    cleanup();
    localStorage.setItem(
      'toeic_global_app_settings_v1',
      JSON.stringify({
        bgmEnabled: true,
        bgmYoutubeUrl: 'https://youtu.be/jfKfPfyJRdk',
        bgmVolume: 30,
      })
    );

    render(
      <SettingsProvider>
        <BackgroundMusicProvider>
          <TopBar onNavigate={vi.fn()} onOpenAuth={vi.fn()} />
        </BackgroundMusicProvider>
      </SettingsProvider>
    );

    await waitFor(() => {
      expect(document.head.querySelectorAll('script[src*="youtube.com/iframe_api"]')).toHaveLength(1);
    });
  });

  it('saves valid YouTube link in GeneralSettingsModal, updates TopBar popover, and rejects invalid/101/150 errors', async () => {
    const players = setupMockYouTubeApi('Chill TOEIC Lofi');
    const onOpenBgmSettings = vi.fn();

    render(
      <SettingsProvider>
        <BackgroundMusicProvider>
          <TopBar onNavigate={vi.fn()} onOpenAuth={vi.fn()} onOpenBgmSettings={onOpenBgmSettings} />
          <GeneralSettingsModal isOpen={true} onClose={vi.fn()} />
        </BackgroundMusicProvider>
      </SettingsProvider>
    );

    // TopBar popover with no saved URL prompts user to open Settings BGM section
    fireEvent.click(screen.getByTestId('topbar-music-btn'));
    expect(screen.getByTestId('topbar-music-popover')).toBeTruthy();
    fireEvent.click(screen.getByTestId('popover-open-bgm-settings'));
    expect(onOpenBgmSettings).toHaveBeenCalledTimes(1);

    // Enter invalid link -> inline error
    const input = screen.getByTestId('settings-bgm-url-input') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'https://invalid-site.com/music' } });
    fireEvent.click(screen.getByTestId('settings-bgm-save-btn'));
    expect(screen.getByTestId('settings-bgm-error')).toBeTruthy();

    // Enter valid link -> saves to toeic_global_app_settings_v1 & instantiates YT player
    fireEvent.change(input, { target: { value: 'https://youtu.be/jfKfPfyJRdk' } });
    fireEvent.click(screen.getByTestId('settings-bgm-save-btn'));

    await waitFor(() => expect(players).toHaveLength(1));
    act(() => {
      players[0].events.onReady?.({ target: players[0].instance });
    });

    await waitFor(() => {
      expect(screen.getByTestId('settings-bgm-preview')).toBeTruthy();
      expect(screen.getByText('Chill TOEIC Lofi')).toBeTruthy();
      expect(screen.getByTestId('topbar-music-equalizer')).toBeTruthy();
    });

    const saved = JSON.parse(localStorage.getItem('toeic_global_app_settings_v1') || '{}');
    expect(saved.bgmEnabled).toBe(true);
    expect(saved.bgmYoutubeUrl).toBe('https://www.youtube.com/watch?v=jfKfPfyJRdk');
    expect(saved.bgmVolume).toBe(25);

    // Adjust volume in TopBar popover
    fireEvent.click(screen.getByTestId('topbar-music-btn'));
    const popSlider = screen.getByTestId('popover-music-volume-slider') as HTMLInputElement;
    fireEvent.change(popSlider, { target: { value: '45' } });
    expect(players[0].instance.setVolume).toHaveBeenCalledWith(45);

    // Simulate YouTube embed error 150 -> friendly Vietnamese message
    act(() => {
      players[0].events.onError?.({ data: 150, target: players[0].instance });
    });
    expect(screen.getByTestId('settings-bgm-error').textContent).toContain(
      'Video này bị chủ kênh chặn phát nhúng, hãy thử link YouTube khác'
    );
  });

  it('auto-pauses BGM when study audio element or toeic:study-audio-play event fires, and loops when track ends', async () => {
    const players = setupMockYouTubeApi('Focus Piano');
    localStorage.setItem(
      'toeic_global_app_settings_v1',
      JSON.stringify({
        bgmEnabled: true,
        bgmYoutubeUrl: 'https://www.youtube.com/watch?v=jfKfPfyJRdk',
        bgmVolume: 25,
        bgmLoop: true,
        bgmAutoPauseOnStudyAudio: true,
      })
    );

    render(
      <SettingsProvider>
        <BackgroundMusicProvider>
          <audio data-testid="study-audio-el" src="/audio/part1.mp3" />
          <TopBar onNavigate={vi.fn()} onOpenAuth={vi.fn()} />
        </BackgroundMusicProvider>
      </SettingsProvider>
    );

    await waitFor(() => expect(players).toHaveLength(1));
    act(() => {
      players[0].events.onReady?.({ target: players[0].instance });
    });
    expect(players[0].instance.playVideo).toHaveBeenCalledTimes(1);

    // Ended event triggers loop replay
    act(() => {
      players[0].events.onStateChange?.({ data: 0, target: players[0].instance });
    });
    expect(players[0].instance.seekTo).toHaveBeenCalledWith(0, true);
    expect(players[0].instance.playVideo).toHaveBeenCalledTimes(2);

    // Capture-phase DOM <audio> play auto-pauses YouTube BGM
    const studyAudio = screen.getByTestId('study-audio-el');
    act(() => {
      studyAudio.dispatchEvent(new Event('play', { bubbles: false }));
    });
    expect(players[0].instance.pauseVideo).toHaveBeenCalledTimes(1);

    // Resume via TopBar popover button, then trigger custom toeic:study-audio-play (Web Speech / CustomAudioPlayer)
    fireEvent.click(screen.getByTestId('topbar-music-btn'));
    fireEvent.click(screen.getByTestId('popover-music-toggle-play'));
    expect(players[0].instance.playVideo).toHaveBeenCalledTimes(3);

    act(() => {
      notifyStudyAudioPlay('speech-service');
    });
    expect(players[0].instance.pauseVideo).toHaveBeenCalledTimes(2);
  });

  it('shows autoplay-blocked dot indicator silently when browser blocks auto-play on reload', async () => {
    const createdPlayers: MockPlayerHooks[] = [];
    class BlockedAutoplayPlayer {
      constructor(_el: any, options: any) {
        const instance = {
          playVideo: vi.fn(), // Browser blocks -> stays UNSTARTED (-1)
          pauseVideo: vi.fn(),
          stopVideo: vi.fn(),
          seekTo: vi.fn(),
          setVolume: vi.fn(),
          mute: vi.fn(),
          unMute: vi.fn(),
          getPlayerState: vi.fn(() => -1),
          getVideoData: vi.fn(() => ({ title: 'Blocked Autoplay Track' })),
          destroy: vi.fn(),
        };
        createdPlayers.push({ instance, events: options.events || {}, options });
        return instance;
      }
    }
    (window as any).YT = { Player: BlockedAutoplayPlayer };
    localStorage.setItem(
      'toeic_global_app_settings_v1',
      JSON.stringify({
        bgmEnabled: true,
        bgmYoutubeUrl: 'https://youtu.be/jfKfPfyJRdk',
      })
    );

    vi.useFakeTimers();
    render(
      <SettingsProvider>
        <BackgroundMusicProvider>
          <TopBar onNavigate={vi.fn()} onOpenAuth={vi.fn()} />
        </BackgroundMusicProvider>
      </SettingsProvider>
    );

    await vi.waitFor(() => expect(createdPlayers).toHaveLength(1));
    act(() => {
      createdPlayers[0].events.onReady?.({ target: createdPlayers[0].instance });
    });

    act(() => {
      vi.advanceTimersByTime(1300);
    });

    expect(screen.getByTestId('topbar-music-autoplay-dot')).toBeTruthy();
  });
});