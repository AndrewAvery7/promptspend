import { describe, expect, it } from 'vitest';
import type { Model } from '@/lib/pricing/types';
import { costRange } from './range';

const NOW = new Date('2026-12-29T12:00:00Z');
const model = (pricing: Model['pricing']): Model =>
  ({
    id: 'test',
    displayName: 'Test',
    provider: 'anthropic',
    status: 'current',
    contextWindow: 1_000_000,
    maxOutput: 64_000,
    pricing,
    tokenizer: { kind: 'approx', charsPerToken: 3.8, cjkCharsPerToken: 1.5 },
    provenance: { source: 'vendor', lastVerified: '2026-12-29' },
  }) as unknown as Model;
const chat = { systemTokens: 800, userTokens: 400, outputTokens: 900, turns: 6 };
const scale = { conversationsPerDay: 1000, monthlyActiveUsers: 1000, revenuePerUserPerMonth: 0 };

describe('a low, likely and high bill', () => {
  it('matches the bill worked by hand at $2 in and $10 out', () => {
    // Likely: 6 x 1,200 + 1,300 x 15 = 26,700 in; 5,400 out. $0.0534 + $0.054, x 30,000.
    // Low, replies of 675: 7,200 + 1,075 x 15 = 23,325 in; 4,050 out. $0.04665 + $0.0405.
    // High, 9 turns and replies of 1,350: 10,800 + 1,750 x 36 = 73,800 in; 12,150 out. $0.1476 + $0.1215.
    const range = costRange(model({ input: 2, output: 10 }), chat, scale, { asOf: NOW });
    expect(range.likely).toBeCloseTo(3_222, 6);
    expect(range.low).toBeCloseTo(2_614.5, 6);
    expect(range.high).toBeCloseTo(8_073, 6);
    // A quarter above $3,222 is $4,027.50, and the next round figure is $4,500.
    expect(range.alertAt).toBe(4_500);
  });

  it('counts no cache hits in the high figure', () => {
    const cached = costRange(model({ input: 2, output: 10, cachedInput: 0.2 }), chat, scale, {
      asOf: NOW,
      cacheReuse: 'history',
    });
    expect(cached.likely).toBeLessThan(3_222);
    expect(cached.high).toBeCloseTo(8_073, 6);
  });

  it('takes the high figure at the price after a promotion ends', () => {
    const promoted = model({
      input: 4,
      output: 20,
      intro: { input: 2, output: 10, until: '2027-01-31' },
    } as Model['pricing']);
    const range = costRange(promoted, chat, scale, { asOf: NOW });
    expect(range.likely).toBeCloseTo(3_222, 6);
    expect(range.low).toBeCloseTo(2_614.5, 6);
    expect(range.high).toBeCloseTo(16_146, 6);
  });

  it('never puts the likely bill outside the range, on any workload', () => {
    const caching = model({ input: 2, output: 10, cachedInput: 0.2, cacheWrite: 2.5 });
    for (const turns of [1, 2, 7, 60])
      for (const outputTokens of [0, 1, 5_000]) {
        const range = costRange(caching, { ...chat, turns, outputTokens }, scale, {
          asOf: NOW,
          cacheReuse: 'both',
        });
        expect(range.low).toBeLessThanOrEqual(range.likely);
        expect(range.high).toBeGreaterThanOrEqual(range.likely);
      }
  });

  it('has nothing to warn about when the model is free', () => {
    expect(costRange(model({ input: 0, output: 0 }), chat, scale, { asOf: NOW })).toEqual({
      low: 0,
      likely: 0,
      high: 0,
      alertAt: 0,
    });
  });
});
