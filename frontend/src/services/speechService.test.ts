import { describe, expect, it } from 'vitest';
import { collectSpeechResult, getDictionaryCdnAudioUrl, normalizeSpeechText, SPEECH_AUDIO_CONSTRAINTS } from './speechService';

describe('shared speech pipeline', () => {
  it('uses browser noise controls', () => {
    expect(SPEECH_AUDIO_CONSTRAINTS).toMatchObject({
      echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1
    });
  });

  it('separates final and interim recognition output', () => {
    expect(collectSpeechResult({ resultIndex: 0, results: [
      Object.assign([{ transcript: 'read the text' }], { isFinal: true }),
      Object.assign([{ transcript: ' aloud' }], { isFinal: false })
    ] })).toEqual({ finalTranscript: 'read the text', interimTranscript: 'aloud' });
  });

  it('normalizes punctuation and whitespace consistently', () => {
    expect(normalizeSpeechText('  Hello,   world! ')).toBe('hello world');
  });

  it('builds dictionary CDN fallback URL for vocabulary pronunciation', () => {
    expect(getDictionaryCdnAudioUrl('Accommodation')).toBe(
      'https://api.dictionaryapi.dev/media/pronunciations/en/accommodation-us.mp3'
    );
    expect(getDictionaryCdnAudioUrl('')).toBe('');
  });
});
