import { describe, expect, it } from 'vitest';
import type { Model } from '@/lib/pricing/types';
import { costRange } from './range';
import pricing from '../../../public/data/pricing.json';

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
    // The alert allows for February: a quarter above $6,444 is $8,055.
    expect(range.alertAt).toBe(8_500);
    expect(range.rise).toEqual({ from: '2027-02-01', likely: expect.closeTo(6_444, 6), alertUntil: 4_500 });
  });

  it('changes its advice at the moment a promotion ends, and not before', () => {
    const promoted = model({
      input: 4,
      output: 20,
      intro: { input: 2, output: 10, until: '2026-12-31' },
    } as Model['pricing']);
    const at = (moment: string) => costRange(promoted, chat, scale, { asOf: new Date(moment) });
    const before = at('2026-12-31T23:59:59Z');
    expect(before.likely).toBeCloseTo(3_222, 6);
    expect(before.rise).toMatchObject({ from: '2027-01-01', alertUntil: 4_500 });
    expect(before.alertAt).toBe(8_500);
    const after = at('2027-01-01T00:00:00Z');
    expect(after.likely).toBeCloseTo(6_444, 6);
    expect(after.rise).toBeNull();
    expect(after.alertAt).toBe(8_500);
  });

  it('allows for a rise the vendor has announced, and not for a cut', () => {
    const scheduled = (input: number, output: number) =>
      costRange(
        model({ input: 2, output: 10, scheduled: { from: '2027-03-01', input, output } } as Model['pricing']),
        chat,
        scale,
        { asOf: NOW },
      );
    expect(scheduled(4, 20)).toMatchObject({
      rise: { from: '2027-03-01', alertUntil: 4_500 },
      alertAt: 8_500,
    });
    expect(scheduled(1, 5)).toMatchObject({ rise: null, alertAt: 4_500 });
  });

  it('gives a longer run its share of paid tool calls', () => {
    // 6 calls a run become 9. At $10 per 1,000 and 30,000 runs, 3 more are $900.
    const range = costRange(model({ input: 2, output: 10 }), chat, scale, {
      asOf: NOW,
      paidToolCalls: 6,
      toolCallPrice: 10,
    });
    expect(range.likely).toBeCloseTo(3_222 + 1_800, 6);
    expect(range.high).toBeCloseTo(8_073 + 2_700, 6);
  });

  it('matches Gemini 3.8 Flash worked by hand on both sides of December 31, 2026', () => {
    const flash = (pricing as unknown as { models: Model[] }).models.find(
      ({ id }) => id === 'gemini-gemini-3.8-flash',
    )!;
    if (flash.pricing.intro?.until !== '2026-12-31') return; // The catalog has moved on.
    const job = { systemTokens: 6000, userTokens: 400, outputTokens: 900, turns: 1 };
    const daily = { ...scale, conversationsPerDay: 2500 };
    const at = (day: string) => costRange(flash, job, daily, { asOf: new Date(day) });
    // (6,400 x $0.75 + 900 x $3.75) / 1M x 75,000, then at $1.50 and $7.50.
    expect(at('2026-12-29T12:00:00Z').likely).toBeCloseTo(613.125, 6);
    expect(at('2026-12-29T12:00:00Z').rise).toMatchObject({ from: '2027-01-01', likely: 1226.25 });
    expect(at('2027-01-02T12:00:00Z').likely).toBeCloseTo(1226.25, 6);
    expect(at('2026-12-29T12:00:00Z').alertAt).toBe(at('2027-01-02T12:00:00Z').alertAt);
    expect(at('2026-12-29T12:00:00Z').alertAt).toBeGreaterThan(1226.25);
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
      rise: null,
    });
  });
});
