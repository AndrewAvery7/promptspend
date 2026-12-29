import { describe, expect, it } from 'vitest';
import type { Model, Pricing } from '@/lib/pricing/types';
import { batchOffer } from '@/lib/pricing/batch';
import {
  compareModels,
  conversationCost,
  priceModel,
  yearAhead,
  yearVerdict,
  type Scale,
  type Workload,
} from './cost';

const PROMO: Pricing = { input: 2, output: 10, intro: { input: 1, output: 5, until: '2026-12-31' } };
const WORKLOAD: Workload = { systemTokens: 0, userTokens: 1_000_000, outputTokens: 0, turns: 1 };
/** One conversation of a million input tokens a day: the daily bill is the input rate. */
const SCALE: Scale = { conversationsPerDay: 1, monthlyActiveUsers: 0, revenuePerUserPerMonth: 0 };
const on = (date: string) => ({ asOf: new Date(date) });

function model(id: string, pricing: Pricing): Model {
  return {
    id,
    providerId: 'openai',
    displayName: id,
    status: 'current',
    contextWindow: 4_000_000,
    pricing,
    tokenizer: { kind: 'tiktoken', encoding: 'o200k_base' },
    capabilities: { reasoning: false, vision: false },
    provenance: { source: 'vendor', lastVerified: '2026-12-29' },
  };
}

describe('the yearly figure', () => {
  it('counts a promotion through its last day and the standard price after it', () => {
    const year = yearAhead(model('promo', PROMO), WORKLOAD, SCALE, on('2026-12-29T12:00:00Z'));
    // 29, 30 and 31 December at $1 a day, then 357 forecast days at $2.
    expect(year.total).toBeCloseTo(3 * 1 + 357 * 2, 8);
    expect(year.promo).toEqual({ until: '2026-12-31', daysLeft: 3, perMonthAfter: 60 });
  });

  it('is never this month times twelve while a promotion that ends within the year is running', () => {
    const { scaled } = priceModel(model('promo', PROMO), WORKLOAD, SCALE, on('2026-12-29T12:00:00Z'));
    expect(scaled.perMonth).toBeCloseTo(30, 8);
    expect(scaled.perYear).toBeGreaterThan(scaled.perMonth * 12 * 1.9);
  });

  it('switches to the standard price by itself at midnight UTC after the last day', () => {
    const at = (date: string) => priceModel(model('promo', PROMO), WORKLOAD, SCALE, on(date));
    const last = at('2026-12-31T23:59:59Z');
    expect(last.scaled.perMonth).toBeCloseTo(30, 8);
    expect(last.yearAhead.promo?.daysLeft).toBe(1);

    const after = at('2027-01-01T00:00:00Z');
    expect(after.scaled.perMonth).toBeCloseTo(60, 8);
    expect(after.scaled.perYear).toBeCloseTo(720, 8);
    expect(after.yearAhead.promo).toBeNull();
    expect(after.breakdown.assumptions.join(' ')).not.toMatch(/Promotional/);
  });

  it('uses the promotional price all year when the promotion outlasts the year', () => {
    const long = model('long', { ...PROMO, intro: { ...PROMO.intro!, until: '2028-12-31' } });
    expect(yearAhead(long, WORKLOAD, SCALE, on('2026-12-29T12:00:00Z')).total).toBeCloseTo(360, 8);
  });

  it('is twelve forecast months when no promotion is running', () => {
    const plain = priceModel(model('plain', { input: 2, output: 10 }), WORKLOAD, SCALE);
    expect(plain.scaled.perYear).toBeCloseTo(plain.scaled.perMonth * 12, 8);
  });

  it('names when a promotion ends in the assumptions', () => {
    const { assumptions } = conversationCost(model('promo', PROMO), WORKLOAD, on('2026-12-29T12:00:00Z'));
    expect(assumptions).toContain(
      'Promotional pricing applied to promo through Dec 31, 2026; its standard price applies after that.',
    );
  });
});

describe('cheapest today and cheapest over the year', () => {
  const steady = model('steady', { input: 1.5, output: 7 });

  it('separates the two when the promotion ends first', () => {
    const rows = compareModels([steady, model('promo', PROMO)], WORKLOAD, SCALE, on('2026-12-29T12:00:00Z'));
    expect(rows.map((row) => [row.model.id, row.isCheapest, row.isCheapestOverYear])).toEqual([
      ['promo', true, false],
      ['steady', false, true],
    ]);
    const verdict = yearVerdict(rows)!;
    expect(verdict.winner.model.id).toBe('steady');
    expect(verdict.cheapestOnlyToday?.model.id).toBe('promo');
  });

  it('gives one answer when the cheapest today also wins the year', () => {
    const rows = compareModels([steady, model('low', { input: 1, output: 5 })], WORKLOAD, SCALE);
    const verdict = yearVerdict(rows)!;
    expect(verdict.winner.model.id).toBe('low');
    expect(verdict.cheapestOnlyToday).toBeNull();
  });
});

describe('batch discounts', () => {
  const batch = { asOf: new Date('2026-12-29T12:00:00Z'), useBatchApi: true, cachedInputShare: 0 };
  const said = (pricing: Pricing) =>
    conversationCost(model('X', pricing), WORKLOAD, batch).assumptions.join(' ');

  it('says a missing rate is missing, never that the vendor offers none', () => {
    expect(batchOffer({ input: 1, output: 2 })).toEqual({ state: 'unknown' });
    expect(said({ input: 1, output: 2 })).toMatch(/No batch rate on file for X/);
    expect(said({ input: 1, output: 2 })).not.toMatch(/no batch discount/i);
  });

  it("says there is none only on the vendor's own word", () => {
    expect(said({ input: 1, output: 2, noBatchDiscount: true })).toMatch(
      /X has no batch discount, according to its vendor/,
    );
  });

  it('leaves cached input at its own multiplier', () => {
    const cost = (batchCachedInputDiscount?: number) =>
      conversationCost(
        model('X', {
          input: 1,
          output: 0,
          cachedInput: 0.5,
          batchDiscount: 0.5,
          ...(batchCachedInputDiscount === undefined ? {} : { batchCachedInputDiscount }),
        }),
        { ...WORKLOAD, turns: 2 },
        { ...batch, cachedInputShare: 1 },
      ).inputCost;
    const [halved, full] = [cost(), cost(1)];
    expect(full).toBeGreaterThan(halved);
  });
});

describe('the long-prompt tier', () => {
  const tier = { thresholdTokens: 200_000, input: 4, output: 12 };
  const bill = (userTokens: number, longContext: NonNullable<Pricing['longContext']>) =>
    conversationCost(
      model('X', { input: 2, output: 6, longContext }),
      { systemTokens: 0, userTokens, outputTokens: 0, turns: 1 },
      { cachedInputShare: 0 },
    ).total;

  it('starts above the threshold by default, and at it where the vendor says so', () => {
    expect(bill(200_000, tier)).toBeCloseTo(0.4, 10);
    expect(bill(200_000, { ...tier, thresholdInclusive: true })).toBeCloseTo(0.8, 10);
    expect(bill(199_999, { ...tier, thresholdInclusive: true })).toBeCloseTo(0.399998, 10);
    expect(bill(200_001, tier)).toBeCloseTo(0.800004, 10);
  });
});
