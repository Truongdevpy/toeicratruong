// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  saveSpeakingAudioBlob,
  getSpeakingAudioBlob,
  removeSpeakingAudioBlob,
  clearAllSpeakingAudioBlobs,
} from './speakingAudioCache';

describe('speakingAudioCache', () => {
  let fakeStore: Map<string, any>;

  beforeEach(() => {
    fakeStore = new Map();

    const mockIDB = {
      open: vi.fn().mockImplementation(() => {
        const req: any = {};
        setTimeout(() => {
          const fakeDB = {
            objectStoreNames: { contains: () => true },
            transaction: () => {
              const tx: any = {
                objectStore: () => ({
                  put: (record: any) => {
                    fakeStore.set(record.key, record);
                  },
                  get: (key: string) => {
                    const getReq: any = { result: fakeStore.get(key) };
                    setTimeout(() => getReq.onsuccess?.(), 0);
                    return getReq;
                  },
                  delete: (key: string) => {
                    fakeStore.delete(key);
                  },
                  clear: () => {
                    fakeStore.clear();
                  },
                }),
                oncomplete: null as any,
                onerror: null as any,
              };
              setTimeout(() => tx.oncomplete?.(), 0);
              return tx;
            },
          };
          req.result = fakeDB;
          req.onsuccess?.();
        }, 0);
        return req;
      }),
    };

    (globalThis as any).indexedDB = mockIDB;
    if (typeof window !== 'undefined') {
      (window as any).indexedDB = mockIDB;
    }
  });

  it('saves and retrieves audio blob from cache', async () => {
    const testBlob = new Blob(['sample-audio-data'], { type: 'audio/webm' });
    const key = 'test_q1';

    const saveResult = await saveSpeakingAudioBlob(key, testBlob);
    expect(saveResult).toBe(true);

    const retrieved = await getSpeakingAudioBlob(key);
    expect(retrieved).toBeDefined();
    expect(retrieved?.type).toBe('audio/webm');
  });

  it('removes audio blob from cache', async () => {
    const testBlob = new Blob(['test-audio'], { type: 'audio/webm' });
    const key = 'test_q2';

    await saveSpeakingAudioBlob(key, testBlob);
    await removeSpeakingAudioBlob(key);

    const retrieved = await getSpeakingAudioBlob(key);
    expect(retrieved).toBeNull();
  });

  it('clears all audio blobs from cache', async () => {
    await saveSpeakingAudioBlob('k1', new Blob(['1']));
    await saveSpeakingAudioBlob('k2', new Blob(['2']));

    await clearAllSpeakingAudioBlobs();

    const r1 = await getSpeakingAudioBlob('k1');
    const r2 = await getSpeakingAudioBlob('k2');
    expect(r1).toBeNull();
    expect(r2).toBeNull();
  });
});
