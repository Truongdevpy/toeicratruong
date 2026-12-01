import { notifyStudyAudioPlay } from '../utils/studyAudioSignal';
export const SPEECH_AUDIO_CONSTRAINTS: MediaTrackConstraints = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  channelCount: 1,
};

export const getSpeechRecognition = () =>
  (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition || null;

export const normalizeSpeechText = (value: string) =>
  value.toLowerCase().replace(/[^a-z0-9'\s-]/g, ' ').replace(/\s+/g, ' ').trim();

export const collectSpeechResult = (event: any) => {
  let finalTranscript = '';
  let interimTranscript = '';
  const start = event.resultIndex ?? 0;
  for (let i = start; i < (event.results?.length ?? 0); i += 1) {
    const result = event.results[i];
    const text = result?.[0]?.transcript?.trim() || '';
    // Browser SpeechRecognitionResult exposes isFinal on the result object;
    // retain the item-level fallback for lightweight test doubles/polyfills.
    const isFinal = Boolean(result?.isFinal ?? result?.[0]?.isFinal);
    if (isFinal) finalTranscript += `${text} `;
    else interimTranscript += `${text} `;
  }
  return { finalTranscript: finalTranscript.trim(), interimTranscript: interimTranscript.trim() };
};

export const getDictionaryCdnAudioUrl = (word: string): string => {
  const clean = (word || '').trim().toLowerCase().replace(/[^a-z-]/g, '');
  if (!clean) return '';
  return `https://api.dictionaryapi.dev/media/pronunciations/en/${clean}-us.mp3`;
};

let activeFallbackAudio: HTMLAudioElement | null = null;

export const playWordPronunciation = async (word: string): Promise<boolean> => {
  const clean = (word || '').trim();
  if (!clean) return false;

  // 1. Try browser SpeechSynthesis
  if (typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis) {
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(clean);
      utter.lang = 'en-US';
      const voices = window.speechSynthesis.getVoices?.() || [];
      const enVoice = voices.find((v: any) => v.lang?.startsWith('en'));
      if (enVoice) utter.voice = enVoice;
      notifyStudyAudioPlay('speech-service');
      window.speechSynthesis.speak(utter);
      return true;
    } catch {
      // Fall through to CDN fallback
    }
  }

  // 2. Fallback to Free Dictionary API CDN
  if (typeof Audio !== 'undefined') {
    try {
      const cdnUrl = getDictionaryCdnAudioUrl(clean);
      if (cdnUrl) {
        if (activeFallbackAudio) {
          activeFallbackAudio.onended = null;
          activeFallbackAudio.onerror = null;
          activeFallbackAudio.pause();
          activeFallbackAudio = null;
        }
        const audio = new Audio(cdnUrl);
        activeFallbackAudio = audio;
        audio.onended = () => {
          if (activeFallbackAudio === audio) activeFallbackAudio = null;
        };
        audio.onerror = () => {
          if (activeFallbackAudio === audio) activeFallbackAudio = null;
        };
        notifyStudyAudioPlay('speech-service');
        await audio.play();
        return true;
      }
    } catch {
      return false;
    }
  }

  return false;
};

