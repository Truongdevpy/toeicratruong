export const MIN_PLAYBACK_SPEED = 0.25;
export const MIN_SETTINGS_SPEED = 0.2;
export const MAX_PLAYBACK_SPEED = 3;
export const PLAYBACK_SPEED_STEP = 0.05;

export function normalizePlaybackSpeed(value: number, min = MIN_SETTINGS_SPEED): number {
  return Number.isFinite(value)
    ? Math.max(min, Math.min(MAX_PLAYBACK_SPEED, Math.round(value * 100) / 100))
    : 1;
}
