export const STUDY_AUDIO_PLAY_EVENT = 'toeic:study-audio-play';

export function notifyStudyAudioPlay(source?: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(STUDY_AUDIO_PLAY_EVENT, { detail: { source } }));
  } catch {
    // Ignore in restricted environments
  }
}