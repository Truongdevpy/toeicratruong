import { describe, it, expect, vi, afterEach } from 'vitest';
import { getSupportedAudioMimeType, createAudioBlob } from './audioRecorderHelper';

describe('audioRecorderHelper cross-platform tests', () => {
  const originalMediaRecorder = globalThis.MediaRecorder;

  afterEach(() => {
    globalThis.MediaRecorder = originalMediaRecorder;
  });

  it('returns audio/webm when MediaRecorder is not available in environment', () => {
    // @ts-ignore
    delete globalThis.MediaRecorder;
    expect(getSupportedAudioMimeType()).toBe('audio/webm');
  });

  it('selects audio/mp4 on iOS Safari where webm is not supported', () => {
    const isTypeSupported = vi.fn((type: string) => {
      return type === 'audio/mp4' || type === 'audio/aac';
    });
    // @ts-ignore
    globalThis.MediaRecorder = class MockRecorder {
      static isTypeSupported = isTypeSupported;
    };

    expect(getSupportedAudioMimeType()).toBe('audio/mp4');
  });

  it('selects audio/webm;codecs=opus when supported (e.g. Chrome)', () => {
    const isTypeSupported = vi.fn((type: string) => {
      return type.includes('webm');
    });
    // @ts-ignore
    globalThis.MediaRecorder = class MockRecorder {
      static isTypeSupported = isTypeSupported;
    };

    expect(getSupportedAudioMimeType()).toBe('audio/webm;codecs=opus');
  });

  it('creates audio blob with correct mimeType', () => {
    const isTypeSupported = vi.fn((type: string) => type === 'audio/mp4');
    // @ts-ignore
    globalThis.MediaRecorder = class MockRecorder {
      static isTypeSupported = isTypeSupported;
    };

    const blob = createAudioBlob([new Uint8Array([1, 2, 3])]);
    expect(blob.type).toBe('audio/mp4');
  });
});
