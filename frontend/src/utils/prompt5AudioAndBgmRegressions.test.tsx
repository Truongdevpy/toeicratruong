// @vitest-environment jsdom
// @ts-nocheck
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { SettingsProvider } from '../context/SettingsContext';
import {
  BackgroundMusicProvider,
  resetYouTubeIframeApiLoaderForTests,
} from '../context/BackgroundMusicContext';
import * as AuthContext from '../context/AuthContext';
import { GeneralSettingsModal } from '../components/GeneralSettingsModal';
import { HeaderMusicControl } from '../components/HeaderMusicControl';
import { CustomAudioPlayer } from '../components/common/CustomAudioPlayer';
import { VocabularyPage } from '../pages/VocabularyPage';
import { api } from '../services/api';
import { soundEffects } from '../utils/soundEffects';

function walkSrcFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkSrcFiles(full));
    } else if (/\.(tsx?|jsx?)$/.test(entry.name) && !entry.name.includes('.test.')) {
      out.push(full);
    }
  }
  return out;
}

function setupMockYouTubeApi() {
  const created: any[] = [];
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
        getVideoData: vi.fn(() => ({ title: 'Lofi Study Preset', video_id: options.videoId })),
        destroy: vi.fn(),
      };
      created.push({ instance, options });
      return instance;
    }
  }
  (window as any).YT = {
    Player: MockYTPlayer,
    PlayerState: { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 },
  };
  return created;
}

describe('PROMPT 5/7 YouTube BGM Presets, Stray Vocab Audio Fix, Zero Native Audio Controls & Web Audio SFX', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    resetYouTubeIframeApiLoaderForTests();
    delete (window as any).YT;
    delete (window as any).onYouTubeIframeAPIReady;
    Element.prototype.scrollIntoView = vi.fn();

    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ title: 'Lofi Focus Track' }),
    } as Response);

    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({
      user: { id: 1, full_name: 'Study Tester', role: 'student', is_vip: false },
      profile: { streak_days: 3, coins: 100 },
      isLoading: false,
      unreadNotifications: 0,
      refreshMe: vi.fn(),
      login: vi.fn(),
      logout: vi.fn(),
    } as any);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('renders 3 one-tap Lofi/Piano presets in GeneralSettingsModal and syncs with HeaderMusicControl', async () => {
    const players = setupMockYouTubeApi();
    const onOpenBgmSettings = vi.fn();

    render(
      <SettingsProvider>
        <BackgroundMusicProvider>
          <HeaderMusicControl onOpenBgmSettings={onOpenBgmSettings} />
          <GeneralSettingsModal isOpen={true} onClose={vi.fn()} initialSection="bgm" />
        </BackgroundMusicProvider>
      </SettingsProvider>
    );

    const presetsWrap = screen.getByTestId('settings-bgm-presets');
    expect(presetsWrap).toBeTruthy();
    const presetLofi = screen.getByTestId('settings-bgm-preset-lofi-chill');
    const presetPiano = screen.getByTestId('settings-bgm-preset-piano-focus');
    const preset1Am = screen.getByTestId('settings-bgm-preset-study-1am');
    expect(presetLofi).toBeTruthy();
    expect(presetPiano).toBeTruthy();
    expect(preset1Am).toBeTruthy();

    fireEvent.click(presetPiano);

    const input = screen.getByTestId('settings-bgm-url-input') as HTMLInputElement;
    expect(input.value).toContain('4oStw0r33so');

    await waitFor(() => {
      expect(players.length).toBeGreaterThan(0);
    });
    players[0].options.events?.onReady?.({ target: players[0].instance });

    await waitFor(() => {
      expect(screen.getByTestId('topbar-music-equalizer')).toBeTruthy();
    });

    // Open HeaderMusicControl popover and verify 2-way sync
    fireEvent.click(screen.getByTestId('topbar-music-btn'));
    expect(screen.getByTestId('topbar-music-popover')).toBeTruthy();
    expect(screen.getByTestId('popover-music-title')).toBeTruthy();
    fireEvent.click(screen.getByTestId('popover-open-bgm-settings'));
    expect(onOpenBgmSettings).toHaveBeenCalledTimes(1);
  });

  it('never renders stray empty CustomAudioPlayer above Ban do lo trinh on VocabularyPage or for empty src', async () => {
    const { container } = render(
      <SettingsProvider>
        <CustomAudioPlayer src="" />
        <CustomAudioPlayer src="   " />
      </SettingsProvider>
    );
    expect(container.querySelector('[data-testid="custom-audio-player"]')).toBeNull();
    expect(container.querySelector('[data-testid="custom-audio-player-compact"]')).toBeNull();

    vi.spyOn(api, 'getVocabulary').mockResolvedValue({
      words: [
        {
          id: 101,
          word: 'contract',
          meaning: 'hop dong',
          ipa: '/?k?ntr?kt/',
          part_of_speech: 'n',
          topic: 'contracts',
          audio_url: '/media/audio/contract.mp3',
        },
      ],
      total: 1,
      topics: [{ id: 'contracts', name: 'Contracts', count: 1 }],
    } as any);
    vi.spyOn(api, 'getVocabularyReviewDue').mockResolvedValue({ due_cards: [], due_count: 0 } as any);
    vi.spyOn(api, 'getFlashcards').mockResolvedValue({ cards: [], total: 0 } as any);

    render(
      <SettingsProvider>
        <VocabularyPage onNavigate={vi.fn()} />
      </SettingsProvider>
    );

    const pathBtn = await screen.findByTestId('vocab-path-view-btn');
    expect(pathBtn).toBeTruthy();
    expect(screen.queryByTestId('vocab-preview-audio-bar')).toBeNull();
    expect(screen.queryByTestId('custom-audio-player-compact')).toBeNull();
  });

  it('has zero native <audio controls> in frontend/src, uses 1-button mobile speed cycle, and connects Web Audio SFX to settings toggle', () => {
    const srcRoot = path.resolve(process.cwd(), 'src');
    const files = walkSrcFiles(srcRoot);
    const nativeAudioControlsHits: string[] = [];
    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      if (/<audio\b[^>]*\bcontrols\b/i.test(content)) {
        nativeAudioControlsHits.push(path.relative(srcRoot, file));
      }
    }
    expect(nativeAudioControlsHits).toEqual([]);

    // CustomAudioPlayer compact / mobile uses single cycle button (1.0x)
    const onSpeedChange = vi.fn();
    render(
      <SettingsProvider>
        <CustomAudioPlayer
          src="/media/audio/sample.mp3"
          compact
          playbackSpeed={1.0}
          onSpeedChange={onSpeedChange}
        />
      </SettingsProvider>
    );
    const cycleBtn = screen.getByTestId('audio-speed-cycle-btn');
    expect(cycleBtn.textContent?.trim()).toBe('1.0x');
    fireEvent.click(cycleBtn);
    expect(onSpeedChange).toHaveBeenCalledWith(1.25);
    cleanup();

    // Web Audio API SFX obeys settings-sound-effects-toggle
    const mockOsc = {
      type: 'sine',
      frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
      connect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    };
    const mockGain = {
      gain: { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
      connect: vi.fn(),
    };
    const createOscillator = vi.fn(() => mockOsc);
    (window as any).AudioContext = function MockAudioContext() {
      return {
        currentTime: 0,
        state: 'running',
        destination: {},
        resume: vi.fn().mockResolvedValue(undefined),
        createOscillator,
        createGain: vi.fn(() => mockGain),
      };
    };

    render(
      <SettingsProvider>
        <GeneralSettingsModal isOpen={true} onClose={vi.fn()} />
      </SettingsProvider>
    );

    // Enabled by default -> chime plays
    soundEffects.playCorrectChime();
    expect(createOscillator).toHaveBeenCalledTimes(2);

    // Disable via Settings toggle -> chime does not fire
    createOscillator.mockClear();
    fireEvent.click(screen.getByTestId('settings-sound-effects-toggle'));
    soundEffects.playCorrectChime();
    soundEffects.playWrongThud();
    soundEffects.playMilestoneArpeggio();
    expect(createOscillator).not.toHaveBeenCalled();

    // Re-enable -> milestone arpeggio plays 4 notes
    fireEvent.click(screen.getByTestId('settings-sound-effects-toggle'));
    soundEffects.playMilestoneArpeggio();
    expect(createOscillator).toHaveBeenCalledTimes(4);
  });
});
