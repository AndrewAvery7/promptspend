import { describe, expect, it } from 'vitest';
import { conversationCost, yearAhead } from '../engine/cost';
import { optionRates, withScheduled } from './options';
import { validateCatalog, type Model, type Pricing } from './types';

const PEAK: Pricing = {
  input: 0.3,
  output: 1.2,
  cachedInput: 0.006,
  ratesApply: 'Peak-hour rates (01:00–04:00 UTC)',
  rateOptions: [{ label: 'Off-peak', when: 'Every other hour.', multiplier: 0.5, applies: 'all' }],
};

function model(pricing: Pricing): Model {
  return {
    id: 'm',
    providerId: 'acme',
    displayName: 'M',
    status: 'current',
    contextWindow: 1_000_000,
    tokenizer: { kind: 'approx', charsPerToken: 4 },
    pricing,
    capabilities: {},
    provenance: { source: 'vendor', lastVerified: '2026-12-29' },
  } as Model;
}

describe('optionRates', () => {
  it('works the option out from the standard rates, without float noise', () => {
    expect(optionRates(PEAK, PEAK.rateOptions![0]!)).toEqual({
      input: 0.15,
      output: 0.6,
      cachedInput: 0.003,
    });
  });

  it('multiplies only the cache write when that is all the option changes', () => {
    const pricing: Pricing = { input: 8, output: 40, cacheWrite: 10 };
    expect(
      optionRates(pricing, { label: '12-hour', when: 'x', multiplier: 2, applies: 'cacheWrite' }),
    ).toEqual({ cacheWrite: 20 });
  });
});

describe('a price change announced for a later day', () => {
  const pricing: Pricing = {
    input: 4,
    output: 20,
    cachedInput: 0.2,
    scheduled: { from: '2027-01-12', cacheWrite: 5 },
  };

  it('applies from midnight UTC on its day, and not a second before', () => {
    expect(withScheduled(pricing, new Date('2027-01-11T23:59:59Z')).cacheWrite).toBeUndefined();
    expect(withScheduled(pricing, new Date('2027-01-12T00:00:00Z'))).toEqual({
      input: 4,
      output: 20,
      cachedInput: 0.2,
      cacheWrite: 5,
    });
  });

  it('is in the next twelve months, for the days it covers', () => {
    const workload = { systemTokens: 1000, userTokens: 0, outputTokens: 0, turns: 1 };
    const scale = { conversationsPerDay: 1000, monthlyActiveUsers: 0, revenuePerUserPerMonth: 0 };
    const options = { asOf: new Date('2026-12-29T12:00:00Z'), cachedInputShare: 0.5 };
    // 1M tokens a day, half read at $0.20. The new half costs $4 until January
    // 12, 14 days from December 29, and the $5 write price after it: $2.10 a
    // day, then $2.60.
    const year = yearAhead(model(pricing), workload, scale, options);
    expect(year.total).toBeCloseTo(14 * 2.1 + 346 * 2.6, 6);
    expect(year.promo).toBeNull();
    // Nothing cached, nothing written: the change does not touch this bill.
    const uncached = yearAhead(model(pricing), workload, scale, { ...options, cachedInputShare: 0 });
    expect(uncached.total).toBeCloseTo(360 * 4, 6);
  });

  it('splits the year at both dates when a promotion ends as well', () => {
    const both: Pricing = {
      ...pricing,
      intro: { input: 2, output: 10, cachedInput: 0.1, until: '2026-12-31' },
    };
    const workload = { systemTokens: 1000, userTokens: 0, outputTokens: 0, turns: 1 };
    const scale = { conversationsPerDay: 1000, monthlyActiveUsers: 0, revenuePerUserPerMonth: 0 };
    const year = yearAhead(model(both), workload, scale, {
      asOf: new Date('2026-12-29T12:00:00Z'),
      cachedInputShare: 0.5,
    });
    // Three days promoted, eleven at the standard rate, the rest with paid writes.
    expect(year.total).toBeCloseTo(3 * 1.05 + 11 * 2.1 + 346 * 2.6, 6);
    expect(year.promo).toMatchObject({ until: '2026-12-31', daysLeft: 3 });
  });
});

describe('a vendor that bills by time of day', () => {
  it('says which hours the estimate is priced at', () => {
    const cost = conversationCost(model(PEAK), {
      systemTokens: 0,
      userTokens: 10,
      outputTokens: 10,
      turns: 1,
    });
    expect(cost.assumptions.join(' ')).toContain(
      'peak-hour rates (01:00–04:00 UTC). Off-peak costs 50% less',
    );
  });

  it('refuses an option that multiplies a rate the model does not have', () => {
    const catalog = {
      schemaVersion: 2,
      generatedAt: '2026-12-29T00:00:00Z',
      providers: [{ id: 'acme', name: 'Acme', country: 'US' }],
      models: [
        model({
          input: 1,
          output: 2,
          rateOptions: [{ label: '12-hour', when: 'x', multiplier: 2, applies: 'cacheWrite' }],
        }),
      ],
    };
    expect(JSON.stringify(validateCatalog(catalog))).toContain('cache-write rate that is not on file');
  });
});
