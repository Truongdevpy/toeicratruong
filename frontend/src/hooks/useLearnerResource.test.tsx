// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { clearSwrCache } from '../utils/swrCache';
import { useLearnerResource } from './useLearnerResource';

afterEach(() => clearSwrCache());

it('revalidates learner data and ignores the response from an earlier request', async () => {
  let oldResponse!: (data: { target_score: number }) => void;
  const signals: AbortSignal[] = [];
  const load = vi.fn()
    .mockImplementationOnce((signal) => {
      signals.push(signal);
      return new Promise((resolve) => { oldResponse = resolve; });
    })
    .mockImplementationOnce((signal) => {
      signals.push(signal);
      return Promise.resolve({ target_score: 850 });
    });
  const { result, rerender, unmount } = renderHook(
    ({ revision }) => useLearnerResource('learning-path:1', load, revision),
    { initialProps: { revision: 0 } },
  );
  expect(result.current.isLoading).toBe(true);
  rerender({ revision: 1 });
  expect(signals[0].aborted).toBe(true);
  await waitFor(() => expect(result.current.data).toEqual({ target_score: 850 }));
  oldResponse({ target_score: 650 });
  await waitFor(() => expect(result.current.isLoading).toBe(false));
  expect(result.current.data).toEqual({ target_score: 850 });
  unmount();
  expect(signals[1].aborted).toBe(true);
});
