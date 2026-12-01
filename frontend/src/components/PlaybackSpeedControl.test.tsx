// @vitest-environment jsdom
import React, { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PlaybackSpeedControl } from './PlaybackSpeedControl';
import { AudioPlayer } from './AudioPlayer';
import { SettingsProvider, useSettings } from '../context/SettingsContext';
import { normalizePlaybackSpeed } from '../utils/playbackSpeed';
import { FocusedPracticeRoom } from './FocusedPracticeRoom';

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 99999, role: 'student' } }) }));

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function Control() {
  const [value, setValue] = useState(1);
  return <PlaybackSpeedControl value={value} onChange={setValue} />;
}

function SettingsControl() {
  const { settings, setPlaybackSpeed } = useSettings();
  return <PlaybackSpeedControl value={settings.playbackSpeed} onChange={setPlaybackSpeed} min={0.2} />;
}

describe('playback speed', () => {
  it('supports drag values, fine steps and disabled endpoints', () => {
    render(<Control />);
    const slider = screen.getByRole('slider');
    expect(slider.getAttribute('min')).toBe('0.25');
    expect(slider.getAttribute('max')).toBe('3');
    fireEvent.change(slider, { target: { value: '2.35' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tăng tốc độ phát' }));
    expect((slider as HTMLInputElement).value).toBe('2.4');
    fireEvent.change(slider, { target: { value: '3' } });
    expect((screen.getByRole('button', { name: 'Tăng tốc độ phát' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(slider, { target: { value: '0.25' } });
    expect((screen.getByRole('button', { name: 'Giảm tốc độ phát' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it.each([0.2, 3])('persists settings speed %s across remounts', (speed) => {
    const view = render(<SettingsProvider><SettingsControl /></SettingsProvider>);
    fireEvent.change(screen.getByRole('slider'), { target: { value: String(speed) } });
    expect(localStorage.getItem('toeic_playback_speed')).toBe(String(speed));
    view.unmount();
    render(<SettingsProvider><SettingsControl /></SettingsProvider>);
    expect((screen.getByRole('slider') as HTMLInputElement).value).toBe(String(speed));
  });

  it.each([true, false])('updates real media rate without seeking (compact=%s)', (compact) => {
    const { container } = render(<SettingsProvider><AudioPlayer src="/test.wav" compact={compact} /></SettingsProvider>);
    const audio = container.querySelector('audio')!;
    audio.currentTime = 12;
    const slider = screen.getByRole('slider', { name: 'Tốc độ phát' });
    fireEvent.change(slider, { target: { value: '3' } });
    expect(audio.playbackRate).toBe(3);
    expect(audio.currentTime).toBe(12);
    fireEvent.change(slider, { target: { value: '0.25' } });
    expect(audio.playbackRate).toBe(0.25);
    expect(audio.currentTime).toBe(12);
  });

  it('recovers invalid speeds and clamps out-of-range settings', () => {
    expect(normalizePlaybackSpeed(NaN)).toBe(1);
    expect(normalizePlaybackSpeed(Infinity)).toBe(1);
    expect(normalizePlaybackSpeed(-1)).toBe(0.2);
    expect(normalizePlaybackSpeed(10)).toBe(3);
  });

  it('does not replay or seek when changing speed in the shared practice room', async () => {
    const { container } = render(<SettingsProvider><FocusedPracticeRoom title="Audio test" partNumber={2}
      levelKey="speed-regression" questions={[{ id: 'speed-test', part: 2, audio_url: '/test.wav',
        question_text: 'Listen', options: ['A', 'B', 'C'], correct_answer: 'A' } as never]} onExit={() => {}} /></SettingsProvider>);
    const audio = container.querySelector('audio')!;
    await waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalled());
    audio.currentTime = 12;
    const playCalls = vi.mocked(HTMLMediaElement.prototype.play).mock.calls.length;
    fireEvent.change(screen.getAllByRole('slider', { name: 'Tốc độ phát' })[0], { target: { value: '2.5' } });
    expect(audio.playbackRate).toBe(2.5);
    expect(audio.currentTime).toBe(12);
    expect(vi.mocked(HTMLMediaElement.prototype.play).mock.calls.length).toBe(playCalls);
  });
});
