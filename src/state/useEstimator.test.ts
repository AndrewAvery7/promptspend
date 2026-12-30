import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Catalog } from '@/lib/pricing/catalog';
import type { PricingCatalog } from '@/lib/pricing/types';
import pricing from '../../public/data/pricing.json';
import { useEstimator } from './useEstimator';

const catalog = new Catalog(pricing as unknown as PricingCatalog);

describe('the address bar', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/?utm_source=newsletter');
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    window.history.replaceState(null, '', '/');
  });

  it('is not written on every step of a drag, and ends on the last value', () => {
    const { result } = renderHook(() => useEstimator(catalog));
    act(() => vi.advanceTimersByTime(1000));
    const write = vi.spyOn(window.history, 'replaceState');

    // Ten seconds of dragging at 60 steps a second. Safari throws after 100
    // writes in 30 seconds, which took the page down with it.
    for (let step = 1; step <= 600; step += 1) {
      act(() => {
        result.current.update('conversationsPerDay', 1000 + step);
        vi.advanceTimersByTime(1000 / 60);
      });
    }
    act(() => vi.advanceTimersByTime(1000));

    expect(write.mock.calls.length).toBeLessThanOrEqual(33);
    expect(window.location.search).toContain('cpd=1600');
    expect(window.location.search).toContain('utm_source=newsletter');
  });

  it('takes a single change at once', () => {
    const { result } = renderHook(() => useEstimator(catalog));
    act(() => vi.advanceTimersByTime(1000));
    act(() => result.current.update('conversationsPerDay', 4321));
    expect(window.location.search).toContain('cpd=4321');
  });
});
