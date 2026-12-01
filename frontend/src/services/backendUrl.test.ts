import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

it.each(['', 'https://api.example.test/'])('uses the configured origin %j for backend paths', async (origin) => {
  vi.stubEnv('VITE_API_BASE_URL', origin);
  const { backendAssetUrl, backendUrl } = await import('./backendUrl');
  const prefix = origin.replace(/\/$/, '');
  expect(backendUrl('/api/health')).toBe(`${prefix}/api/health`);
  for (const path of ['/media/audio.mp3', '/dautoeic_media/photo.jpg', '/data/lesson.wav', '/avatars/user.webp', '/api/media/proxy?url=x']) {
    expect(backendAssetUrl(path)).toBe(`${prefix}${path}`);
  }
  expect(backendAssetUrl('/assets/app.js')).toBe('/assets/app.js');
  expect(backendAssetUrl('https://cdn.example.test/image.jpg')).toBe('https://cdn.example.test/image.jpg');
});
