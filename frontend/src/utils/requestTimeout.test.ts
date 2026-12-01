import { afterEach, expect, it, vi } from 'vitest';
import { withRequestTimeout } from './requestTimeout';

afterEach(() => vi.useRealTimers());

it('rejects a request that does not finish before its deadline', async () => {
  vi.useFakeTimers();
  const pendingRequest = new Promise<string>(() => undefined);
  const result = withRequestTimeout(pendingRequest, 1000);
  const rejection = expect(result).rejects.toThrow('Request timed out');

  await vi.advanceTimersByTimeAsync(1000);
  await rejection;
});
