import { describe, expect, it } from 'vitest';
import { claudeRequestCost, type ClaudeUsage } from './claude-cost';
import type { Pricing } from './pricing/types';

const FULL: Pricing = {
  input: 4,
  output: 20,
  cachedInput: 0.2,
  cacheWrite: 5,
  cacheWrite1h: 8,
  batchDiscount: 0.5,
};
const TIERED: Pricing = {
  ...FULL,
  longContext: { thresholdTokens: 100_000, input: 8, output: 40, cachedInput: 0.4, cacheWrite: 10 },
};
const usage = (over: Partial<ClaudeUsage>): ClaudeUsage => ({
  input: 0,
  cacheWrite: 0,
  cacheRead: 0,
  output: 0,
  ttl: '5m',
  batch: false,
  ...over,
});

describe('claudeRequestCost', () => {
  it('prices each kind of token at its own rate', () => {
    // 1,000 x $4 + 2,000 x $5 + 50,000 x $0.20 + 500 x $20, per million.
    const cost = claudeRequestCost(
      FULL,
      usage({ input: 1_000, cacheWrite: 2_000, cacheRead: 50_000, output: 500 }),
    );
    expect(cost.input).toBeCloseTo(0.004, 12);
    expect(cost.cacheWrite).toBeCloseTo(0.01, 12);
    expect(cost.cacheRead).toBeCloseTo(0.01, 12);
    expect(cost.output).toBeCloseTo(0.01, 12);
    expect(cost.total).toBeCloseTo(0.034, 12);
  });

  it('charges the one-hour cache its higher write rate', () => {
    expect(claudeRequestCost(FULL, usage({ cacheWrite: 2_000, ttl: '1h' })).total).toBeCloseTo(0.016, 12);
  });

  it('applies the batch discount to all four kinds of token', () => {
    const all = { input: 1_000, cacheWrite: 2_000, cacheRead: 50_000, output: 500 };
    expect(claudeRequestCost(FULL, usage({ ...all, batch: true })).total).toBeCloseTo(0.017, 12);
  });

  it('costs nothing for nothing', () => {
    expect(claudeRequestCost(FULL, usage({})).total).toBe(0);
  });

  it('counts cached tokens toward the long-context threshold, and reprices the whole request', () => {
    const at = claudeRequestCost(TIERED, usage({ input: 50_000, cacheRead: 50_000 }));
    expect(at.longContext).toBe(false);
    expect(at.total).toBeCloseTo(0.21, 12);
    const over = claudeRequestCost(TIERED, usage({ input: 50_001, cacheRead: 50_000 }));
    expect(over.longContext).toBe(true);
    expect(over.total).toBeCloseTo(0.420008, 12);
  });

  it('gives no total, and names the rate, when the catalog lacks one it needs', () => {
    const bare: Pricing = { input: 8, output: 40, cachedInput: 0.2 };
    const write = claudeRequestCost(bare, usage({ input: 1_000, cacheWrite: 10 }));
    expect(write.total).toBeNull();
    expect(write.missing).toEqual(['5-minute cache write rate']);
    expect(claudeRequestCost(bare, usage({ input: 1_000, batch: true })).missing).toEqual(['batch discount']);
    expect(claudeRequestCost(bare, usage({ input: 1_000 })).total).toBeCloseTo(0.008, 12);
    const long = claudeRequestCost(TIERED, usage({ input: 200_000, cacheWrite: 10, ttl: '1h' }));
    expect(long.missing).toEqual(['1-hour cache write rate for long prompts']);
  });
});
