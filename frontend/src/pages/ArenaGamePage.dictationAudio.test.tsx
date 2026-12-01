// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameArenaPlayArea } from './ArenaGamePage';
import { GAME_DEFINITIONS } from '../components/games/gameConfig';
import { SettingsProvider } from '../context/SettingsContext';

const dictationDef = GAME_DEFINITIONS.find((g) => g.id === 'dictation')!;

describe('DictationGameEngine Audio & Web Speech API Fallback', () => {
  let spokenUtterances: any[] = [];
  let mockSpeak: any;
  let mockCancel: any;

  beforeEach(() => {
    spokenUtterances = [];
    mockSpeak = vi.fn((utt) => {
      spokenUtterances.push(utt);
      if (utt.onstart) utt.onstart();
    });
    mockCancel = vi.fn();

    class MockSpeechSynthesisUtterance {
      text: string;
      lang = 'en-US';
      rate = 1;
      voice: any = null;
      onstart: any = null;
      onend: any = null;
      onerror: any = null;

      constructor(text: string) {
        this.text = text;
      }
    }

    vi.stubGlobal('SpeechSynthesisUtterance', MockSpeechSynthesisUtterance);
    vi.stubGlobal('speechSynthesis', {
      speak: mockSpeak,
      cancel: mockCancel,
      getVoices: () => [
        { name: 'Google US English', lang: 'en-US', default: true },
        { name: 'Microsoft David', lang: 'en-US', default: false }
      ]
    });

    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function (this: HTMLMediaElement) {
      return Promise.reject(new Error('Media error simulated for remote test'));
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('plays audio via Web Speech API when audio button is clicked with opt=slow (0.8x)', () => {
    render(
      <SettingsProvider>
        <GameArenaPlayArea
          game={dictationDef}
          questionCount={10}
          optionId="slow"
          showHints={true}
          onExit={() => {}}
          onRecordScore={() => {}}
        />
      </SettingsProvider>
    );

    // Initial state check
    expect(screen.getByText('Nghe chép câu ngắn Part 1 & Part 2')).toBeTruthy();
    expect(screen.getByRole('button', { name: '0.80x' })).toBeTruthy();

    // Click play audio button
    const playBtn = screen.getByRole('button', { name: /Nghe câu thoại/i });
    expect(playBtn).toBeTruthy();

    act(() => {
      fireEvent.click(playBtn);
    });

    expect(mockCancel).toHaveBeenCalled();
    expect(mockSpeak).toHaveBeenCalledTimes(1);
    expect(spokenUtterances.length).toBe(1);
    expect(spokenUtterances[0].rate).toBe(0.8);
    expect(spokenUtterances[0].text).toBe('Put these on that shelf.');
  });

  it('uses 1.2x rate when opt=fast', () => {
    render(
      <SettingsProvider>
        <GameArenaPlayArea
          game={dictationDef}
          questionCount={10}
          optionId="fast"
          showHints={true}
          onExit={() => {}}
          onRecordScore={() => {}}
        />
      </SettingsProvider>
    );

    expect(screen.getByRole('button', { name: '1.2x' })).toBeTruthy();

    const playBtn = screen.getByRole('button', { name: /Nghe câu thoại/i });
    act(() => {
      fireEvent.click(playBtn);
    });

    expect(mockSpeak).toHaveBeenCalledTimes(1);
    expect(spokenUtterances[0].rate).toBe(1.2);
    expect(spokenUtterances[0].text).toBe('Put these on that shelf.');
  });

  it('supports keyboard shortcut Ctrl+Space to trigger speech playback', () => {
    render(
      <SettingsProvider>
        <GameArenaPlayArea
          game={dictationDef}
          questionCount={10}
          optionId="slow"
          showHints={true}
          onExit={() => {}}
          onRecordScore={() => {}}
        />
      </SettingsProvider>
    );

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { ctrlKey: true, code: 'Space' }));
    });

    expect(mockSpeak).toHaveBeenCalledTimes(1);
    expect(spokenUtterances[0].text).toBe('Put these on that shelf.');
  });

  it('allows user to type correct answer and submit successfully', async () => {
    vi.useFakeTimers();

    render(
      <SettingsProvider>
        <GameArenaPlayArea
          game={dictationDef}
          questionCount={10}
          optionId="slow"
          showHints={true}
          onExit={() => {}}
          onRecordScore={() => {}}
        />
      </SettingsProvider>
    );

    const input = screen.getByPlaceholderText('Gõ lại nguyên câu tiếng Anh bạn nghe được...');
    act(() => {
      fireEvent.change(input, { target: { value: 'Put these on that shelf.' } });
    });

    const form = input.closest('form')!;
    act(() => {
      fireEvent.submit(form);
    });

    expect(screen.getByText(/Xuất sắc! Chép hoàn toàn chính xác!/i)).toBeTruthy();

    vi.useRealTimers();
  });
});
