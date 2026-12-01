// Lightweight Web Audio API sound feedback utility (no external audio assets required)
const SETTINGS_STORAGE_KEY = 'toeic_global_app_settings_v1';

export function isSoundEffectsEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return true;
    const parsed = JSON.parse(raw);
    if (typeof parsed?.soundEffectsEnabled === 'boolean') {
      return parsed.soundEffectsEnabled;
    }
    if (typeof parsed?.sfx === 'boolean') {
      return parsed.sfx;
    }
  } catch {
    // Ignore malformed storage
  }
  return true;
}

class SoundEffectsManager {
  private ctx: AudioContext | null = null;

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    startOffset: number,
    duration: number,
    type: OscillatorType = 'sine',
    peakGain = 0.08,
    endFreq?: number
  ) {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peakGain, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  /** Soft warm ascending chime for correct answers */
  playCorrectChime(force = false) {
    if (!force && !isSoundEffectsEnabled()) return;
    try {
      this.playTone(587.33, 0, 0.16, 'sine', 0.075); // D5
      this.playTone(880.0, 0.08, 0.24, 'triangle', 0.07); // A5
    } catch {
      // Fail silently if Web Audio is blocked
    }
  }

  /** Gentle low muted thud for incorrect answers */
  playWrongThud(force = false) {
    if (!force && !isSoundEffectsEnabled()) return;
    try {
      this.playTone(196, 0, 0.2, 'triangle', 0.08, 128);
    } catch {
      // Fail silently
    }
  }

  /** Warm academic arpeggio for lesson/test completion or milestones */
  playMilestoneArpeggio(force = false) {
    if (!force && !isSoundEffectsEnabled()) return;
    try {
      const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 - E5 - G5 - C6
      notes.forEach((freq, idx) => {
        this.playTone(freq, idx * 0.075, 0.24, 'triangle', 0.065);
      });
    } catch {
      // Fail silently
    }
  }

  /** Subtle UI tap */
  playClick(force = false) {
    if (!force && !isSoundEffectsEnabled()) return;
    try {
      this.playTone(440, 0, 0.06, 'sine', 0.03);
    } catch {
      // Fail silently
    }
  }
}

export const soundEffects = new SoundEffectsManager();
export const playCorrectChime = (force = false) => soundEffects.playCorrectChime(force);
export const playWrongThud = (force = false) => soundEffects.playWrongThud(force);
export const playMilestoneArpeggio = (force = false) => soundEffects.playMilestoneArpeggio(force);
