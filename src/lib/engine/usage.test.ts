import { describe, expect, it } from 'vitest';
import type { Model } from '@/lib/pricing/types';
import { usageCost } from './usage';

const asOf = new Date('2026-12-29T12:00:00Z');
const model = (pricing: Model['pricing']): Model => ({ id: 'test', pricing }) as unknown as Model;
const M = 1_000_000;

describe('what measured tokens cost', () => {
  it('bills each kind at its own rate', () => {
    // 3M x $2 + 1M x $10 + 10M x $0.20 + 2M x $2.50 + 1M x $4 = 6 + 10 + 2 + 5 + 4.
    const { cost, fallbacks } = usageCost(
      model({ input: 2, output: 10, cachedInput: 0.2, cacheWrite: 2.5, cacheWrite1h: 4 }),
      { input: 3 * M, output: M, cacheRead: 10 * M, cacheWrite: 2 * M, cacheWriteLong: M },
      { asOf },
    );
    expect(cost).toBeCloseTo(27, 9);
    expect(fallbacks).toEqual([]);
  });

  it('halves the rates in batch, except a cached price the vendor leaves alone', () => {
    // (3M x $2 + 1M x $10) x 0.5 + 10M x $0.20 = 8 + 2.
    const { cost } = usageCost(
      model({ input: 2, output: 10, cachedInput: 0.2, batchDiscount: 0.5, batchCachedInputDiscount: 1 }),
      { input: 3 * M, output: M, cacheRead: 10 * M, cacheWrite: 0 },
      { asOf, batch: true },
    );
    expect(cost).toBeCloseTo(10, 9);
  });

  it('never makes up a discount', () => {
    const { cost, fallbacks } = usageCost(
      model({ input: 2, output: 10 }),
      { input: 0, output: 0, cacheRead: M, cacheWrite: M, cacheWriteLong: M },
      { asOf, batch: true },
    );
    expect(cost).toBeCloseTo(6, 9);
    expect(fallbacks).toEqual([
      'cache reads billed at the input rate',
      'cache writes billed at the input rate',
      'no batch rate on file; full rates used',
    ]);
  });
});
