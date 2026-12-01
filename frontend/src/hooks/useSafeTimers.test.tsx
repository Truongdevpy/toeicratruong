// @vitest-environment jsdom
import React from 'react';
import { render, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useSafeTimers } from './useSafeTimers';

describe('useSafeTimers (TIMER-LEAK)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('cancels pending timeouts and intervals when component unmounts', () => {
    const timeoutSpy = vi.fn();
    const intervalSpy = vi.fn();

    const TestComp: React.FC = () => {
      const { setSafeTimeout, setSafeInterval } = useSafeTimers();
      React.useEffect(() => {
        setSafeTimeout(timeoutSpy, 1000);
        setSafeInterval(intervalSpy, 500);
      }, [setSafeTimeout, setSafeInterval]);
      return <div>timer-test</div>;
    };

    const { unmount } = render(<TestComp />);
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(intervalSpy).toHaveBeenCalledTimes(1);
    expect(timeoutSpy).not.toHaveBeenCalled();

    unmount();

    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(timeoutSpy).not.toHaveBeenCalled();
    expect(intervalSpy).toHaveBeenCalledTimes(1);
  });
});
