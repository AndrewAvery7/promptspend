import { describe, expect, it } from 'vitest';
import type { Model, Pricing } from '@/lib/pricing/types';
import { cacheMinimumTokens } from '@/lib/pricing/caching';
import { conversationCost, reuseShare, yearAhead, type EngineOptions, type Workload } from './cost';

/**
 * What each vendor charges for caching, worked by hand from its own page (all
 * read on 2026-12-29). Prices are fixed here so a price change cannot move them.
 *
 * The chat is the calculator's own example: an 800-token system prompt, 400 in
 * and 900 out, six turns. Each request carries everything before it:
 *
 *   1,200   2,500   3,800   5,100   6,400   7,700    26,700 in all
 *
 * Turn by turn, a request reads the one before it from the cache and writes
 * what is new. Read: 1,200 + 2,500 + 3,800 + 5,100 + 6,400 = 19,000. Written:
 * 1,200 + 5 x 1,300 = 7,700. Output: 5,400.
 */
const CHAT: Workload = { systemTokens: 800, userTokens: 400, outputTokens: 900, turns: 6 };
const TODAY = new Date('2026-12-29T12:00:00Z');
const AFTER = new Date('2027-01-12T00:00:00Z');

function model(id: string, providerId: string, pricing: Pricing): Model {
  return {
    id,
    providerId,
    displayName: id,
    status: 'current',
    contextWindow: 1_000_000,
    tokenizer: { kind: 'approx', charsPerToken: 3.8, cjkCharsPerToken: 1.5 },
    capabilities: { reasoning: false, vision: false },
    provenance: { source: 'vendor', lastVerified: '2026-12-29' },
    pricing,
  };
}

const bill = (m: Model, options: Partial<EngineOptions> = {}, workload = CHAT) =>
  conversationCost(m, workload, { asOf: TODAY, cacheReuse: 'history', ...options });

const OPUS = model('claude-opus-5-6', 'anthropic', {
  input: 4,
  output: 20,
  cachedInput: 0.2,
  cacheWrite: 5,
  cacheWrite1h: 8,
});
const SOL = model('gpt-6.2-sol', 'openai', {
  input: 2,
  output: 10,
  cachedInput: 0.1,
  cacheWrite: 2.5,
  batchDiscount: 0.5,
  rateOptions: [
    { label: '12-hour cache write', when: 'x', multiplier: 2, applies: 'cacheWrite' },
    { label: 'Background, 2-hour window', when: 'x', multiplier: 0.7, applies: 'all' },
    { label: 'Background, 8-hour window', when: 'x', multiplier: 0.6, applies: 'all' },
  ],
});
const CARBON = model('gemini-gemini-4-carbon', 'google', {
  input: 4,
  output: 20,
  cachedInput: 0.2,
  batchDiscount: 0.5,
  scheduled: { from: '2027-01-12', cacheWrite: 5 },
});
const DEEPSEEK = model('deepseek-deepseek-v4-flash', 'deepseek', {
  input: 0.3,
  output: 1.2,
  cachedInput: 0.006,
  ratesApply: 'Peak-hour rates',
  rateOptions: [{ label: 'Off-peak', when: 'x', multiplier: 0.5, applies: 'all' }],
});

describe('caching a conversation, by vendor', () => {
  it('Anthropic: what is new on every turn is written, at the write price instead of the input price', () => {
    const cost = bill(OPUS);
    // 19,000 x $0.20 + 7,700 x $5 + 5,400 x $20 = 3,800 + 38,500 + 108,000
    expect(cost.total).toBeCloseTo(0.1503, 10);
    expect([cost.cachedTokens, cost.cacheWriteCost]).toEqual([19_000, 0.0385]);
    // The hour-long cache writes at $8: 3,800 + 61,600 + 108,000.
    expect(bill(OPUS, { longCache: true }).total).toBeCloseTo(0.1734, 10);
  });

  it('OpenAI from GPT-5.6: the same sum at its own rates, and 2.5x for a 12-hour cache', () => {
    // 19,000 x $0.10 + 7,700 x $2.50 + 5,400 x $10 = 1,900 + 19,250 + 54,000
    expect(bill(SOL).total).toBeCloseTo(0.07515, 10);
    expect(bill(SOL, { longCache: true }).total).toBeCloseTo(0.0944, 10);
  });

  it('OpenAI before GPT-5.6: no charge to write, so what is new costs the input price', () => {
    const older = model('gpt-5.5', 'openai', { input: 5, output: 30, cachedInput: 0.5 });
    // 19,000 x $0.50 + 7,700 x $5 + 5,400 x $30 = 9,500 + 38,500 + 162,000
    expect(bill(older).total).toBeCloseTo(0.21, 10);
    expect(bill(older).cacheWriteCost).toBe(0);
  });

  it('Google: nothing under 4,096 tokens is cached, and writing is free until January 12, 2027', () => {
    // Turns 1 to 3 (7,500 tokens) are too short. Turn 4 saves all 5,100; turns 5
    // and 6 read 5,100 + 6,400 = 11,500 and save 1,300 each.
    // 11,500 x $0.20 + (7,500 + 7,700) x $4 + 5,400 x $20 = 2,300 + 60,800 + 108,000
    const now = bill(CARBON);
    expect(now.total).toBeCloseTo(0.1711, 10);
    expect(now.cachedTokens).toBe(11_500);
    expect(now.assumptions.join(' ')).toContain('caches nothing shorter than 4,096 tokens');
    // Then the 7,700 saved cost $5: 2,300 + 30,000 + 38,500 + 108,000.
    expect(bill(CARBON, { asOf: AFTER }).total).toBeCloseTo(0.1788, 10);
    // Google leaves batch work out of the change: half of the first figure.
    expect(bill(CARBON, { asOf: AFTER, useBatchApi: true }).total).toBeCloseTo(0.08555, 10);
  });

  it('DeepSeek: no charge to write', () => {
    // 19,000 x $0.006 + 7,700 x $0.30 + 5,400 x $1.20 = 114 + 2,310 + 6,480
    expect(bill(DEEPSEEK).total).toBeCloseTo(0.008904, 10);
  });

  it('Alibaba (Qwen4): writes at 1.25 times the input price', () => {
    const qwen = model('dashscope-qwen4-max', 'alibaba', {
      input: 2,
      output: 8,
      cachedInput: 0.2,
      cacheWrite: 2.5,
    });
    // 19,000 x $0.20 + 7,700 x $2.50 + 5,400 x $8 = 3,800 + 19,250 + 43,200
    expect(bill(qwen).total).toBeCloseTo(0.06625, 10);
  });

  it('changes nothing where no cached price is published', () => {
    const plain = model('acme', 'acme', { input: 1, output: 2, cacheWrite: 1.25 });
    expect(bill(plain).total).toBe(bill(plain, { cacheReuse: 'none' }).total);
  });
});

describe('a system prompt other conversations have cached', () => {
  // A support chat: 1,200-token prompt, 150 in, 300 out, six turns. Requests of
  // 1,350, 1,800, 2,250, 2,700, 3,150 and 3,600: 14,850 tokens; output 1,800.
  const SUPPORT: Workload = { systemTokens: 1200, userTokens: 150, outputTokens: 300, turns: 6 };

  it('is read on every turn, and the rest is sent at the input price', () => {
    // 6 x 1,200 x $0.20 + 7,650 x $4 + 1,800 x $20 = 1,440 + 30,600 + 36,000
    expect(bill(OPUS, { cacheReuse: 'prompt' }, SUPPORT).total).toBeCloseTo(0.06804, 10);
  });

  it('adds to the conversation’s own reuse: only the first message is new on turn one', () => {
    // Read 1,200 + 11,250 = 12,450; written 150 + 5 x 450 = 2,400.
    // 2,490 + 12,000 + 36,000
    expect(bill(OPUS, { cacheReuse: 'both' }, SUPPORT).total).toBeCloseTo(0.05049, 10);
  });

  it('is not cached when it is shorter than the vendor allows', () => {
    const cost = bill(CARBON, { cacheReuse: 'prompt' }, SUPPORT);
    expect(cost.total).toBe(bill(CARBON, { cacheReuse: 'none' }, SUPPORT).total);
    expect(cost.assumptions.join(' ')).toContain('shorter than 4,096');
  });
});

describe('one turn', () => {
  const ONE: Workload = { systemTokens: 300, userTokens: 12_000, outputTokens: 800, turns: 1 };

  it('has no conversation so far, so nothing is written or saved', () => {
    expect(bill(OPUS, {}, ONE).total).toBe(bill(OPUS, { cacheReuse: 'none' }, ONE).total);
  });

  it('says when the vendor writes to its cache unless told not to', () => {
    const text = (m: Model, asOf = TODAY) => bill(m, { asOf }, ONE).assumptions.join(' ');
    expect(text(SOL)).toContain('unless told not to, at $2.5/1M in place of $2');
    expect(text(CARBON)).not.toContain('unless told not to');
    expect(text(CARBON, AFTER)).toContain('unless told not to, at $5/1M in place of $4');
    // Anthropic caches only what a developer marks.
    expect(text(OPUS)).not.toContain('unless told not to');
  });
});

describe('the reuse as one hit rate, for software that takes only that', () => {
  it('is the share of input tokens the answers read', () => {
    expect(reuseShare(CHAT, 'history')).toBeCloseTo(19_000 / 26_700, 12);
    expect(reuseShare(CHAT, 'prompt')).toBeCloseTo(4_800 / 26_700, 12);
    expect(reuseShare(CHAT, 'both')).toBeCloseTo(19_800 / 26_700, 12);
    expect(reuseShare(CHAT, 'none')).toBe(0);
  });

  it('gives the same bill as the answers, to a fraction of a cent', () => {
    const share = reuseShare(CHAT, 'history');
    expect(bill(OPUS, { cacheReuse: 'none', cachedInputShare: share }).total).toBeCloseTo(0.1503, 5);
  });
});

describe('work that can wait', () => {
  const off = { cacheReuse: 'none' } as const;
  // 26,700 x $2 + 5,400 x $10 = $0.1074 at the full rates.

  it('takes the cheapest background price that fits the wait', () => {
    expect(bill(SOL, off).total).toBeCloseTo(0.1074, 10);
    expect(bill(SOL, { ...off, backgroundHours: 2 }).total).toBeCloseTo(0.1074 * 0.7, 10);
    expect(bill(SOL, { ...off, backgroundHours: 8 }).total).toBeCloseTo(0.1074 * 0.6, 10);
    // A day's wait is batch, which is cheaper still.
    expect(bill(SOL, { ...off, backgroundHours: 8, useBatchApi: true }).total).toBeCloseTo(0.0537, 10);
  });

  it('keeps full rates, and says so, where there is no such price', () => {
    const cost = bill(OPUS, { ...off, backgroundHours: 8 });
    expect(cost.total).toBe(bill(OPUS, off).total);
    expect(cost.assumptions.join(' ')).toContain('No price for waiting 8 hours on file');
  });

  it('blends DeepSeek’s off-peak half price for the share of work done then', () => {
    // 26,700 x $0.30 + 5,400 x $1.20 = $0.01449. With 80% off-peak: x 0.6.
    expect(bill(DEEPSEEK, off).total).toBeCloseTo(0.01449, 10);
    const cost = bill(DEEPSEEK, { ...off, offPeakShare: 0.8 });
    expect(cost.total).toBeCloseTo(0.008694, 10);
    expect(cost.assumptions.join(' ')).toContain('used for 80% of the work');
    // Nobody else bills by the clock.
    expect(bill(OPUS, { ...off, offPeakShare: 0.8 }).total).toBe(bill(OPUS, off).total);
  });
});

describe('retries and working days', () => {
  it('bills a failed request twice', () => {
    const cost = bill(OPUS, { retryRate: 0.1 });
    expect(cost.total).toBeCloseTo(0.16533, 10);
    expect(cost.inputCost + cost.cacheWriteCost + cost.outputCost).toBeCloseTo(cost.total, 12);
  });

  it('counts only the working days before a price change', () => {
    // 1,000 one-turn requests of 1,000 tokens a day, half read from the cache:
    // $2.10 a day, then $2.60 from January 12, 14 days on. At 21 days a month
    // that is 9.8 working days, then 242.2.
    const work: Workload = { systemTokens: 1000, userTokens: 0, outputTokens: 0, turns: 1 };
    const scale = {
      conversationsPerDay: 1000,
      monthlyActiveUsers: 1,
      revenuePerUserPerMonth: 0,
      daysPerMonth: 21,
    };
    const year = yearAhead(CARBON, work, scale, { asOf: TODAY, cachedInputShare: 0.5 });
    expect(year.total).toBeCloseTo(9.8 * 2.1 + 242.2 * 2.6, 6);
  });
});

describe('the shortest request each vendor caches', () => {
  it('follows the vendor pages', () => {
    const at = (id: string, providerId: string, pricing: Partial<Pricing> = {}) =>
      cacheMinimumTokens(model(id, providerId, { input: 1, output: 1, ...pricing }));
    expect(at('claude-opus-5-6', 'anthropic')).toBe(512);
    expect(at('claude-sonnet-5-6', 'anthropic')).toBe(512);
    expect(at('claude-sonnet-5', 'anthropic')).toBe(1024);
    expect(at('claude-opus-4-8', 'anthropic')).toBe(1024);
    expect(at('claude-opus-4-7', 'anthropic')).toBe(2048);
    expect(at('claude-haiku-4-5', 'anthropic')).toBe(4096);
    expect(at('gpt-6-luna', 'openai', { cacheWrite: 1 })).toBe(1024);
    expect(at('gpt-5.4', 'openai')).toBe(0);
    expect(at('gemini-gemini-2.5-pro', 'google')).toBe(2048);
    expect(at('gemini-gemini-3.6-flash', 'google')).toBe(4096);
    expect(at('deepseek-deepseek-v4-flash', 'deepseek')).toBe(0);
  });
});
