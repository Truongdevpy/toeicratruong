// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { api } from './api';

afterEach(() => vi.unstubAllGlobals());
it('surfaces a readable registration validation error through the real request wrapper', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 422, json: async () => ({ detail: [{ loc: ['body', 'password'], msg: 'Too short', input: 'secret' }] }) }));
  await expect(api.register({ full_name: 'Fixture User', email: 'fixture@example.com', password: 'secret' })).rejects.toThrow('password: Too short');
});
