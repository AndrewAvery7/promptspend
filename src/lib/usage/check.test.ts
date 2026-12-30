import { describe, expect, it } from 'vitest';
import pricing from '../../../public/data/pricing.json';
import { Catalog } from '@/lib/pricing/catalog';
import type { Model, PricingCatalog } from '@/lib/pricing/types';
import { BILL_SAMPLE } from '@/lib/seo/bill-check-page';
import { checkUsage, modelNamed } from './check';
import { parseUsage } from './parse';

const live = pricing as PricingCatalog;
const asOf = new Date('2026-12-29T12:00:00Z');

const entry = (id: string, score: number | undefined, input: number, output: number, more = {}): Model =>
  ({
    ...live.models.find((m) => m.status === 'current' && !m.specialty && !m.aliasOf)!,
    id,
    displayName: id.toUpperCase(),
    providerId: id.split('-')[0]!,
    capabilityIndex: score,
    pricing: { input, output, ...more },
  }) as Model;
const catalog = new Catalog({
  ...live,
  models: [
    entry('a-big', 60, 4, 20, { cachedInput: 0.4 }),
    entry('a-small', 40, 1, 5),
    entry('b-big', 61, 3, 15),
    entry('b-other', 62, 3.5, 15),
    entry('c-small', 41, 0.5, 2),
    entry('d-unscored', undefined, 0.01, 0.01),
  ],
});
const check = (text: string) => checkUsage(catalog, parseUsage(text), asOf);

describe('checking a bill', () => {
  it('prices each line and finds the cheapest model at least as capable', () => {
    // A-BIG: 1M new x $4 + 1M cached x $0.40 + 1M written x $20 = $24.40.
    // B-BIG has no cached price: 2M x $3 + 1M x $15 = $21.
    // A-SMALL: 2M x $1 + 1M x $5 = $7. C-SMALL: 2M x $0.50 + 1M x $2 = $3.
    const bill = check('model,input,cached,output\na-big,2M,1M,1M\na-small,2M,0,1M');
    expect(
      bill.lines.map(({ model, expected, cheapest }) => [
        model.id,
        Number(expected.toFixed(6)),
        cheapest?.model.id,
        cheapest?.cost,
      ]),
    ).toEqual([
      ['a-big', 24.4, 'b-big', 21],
      ['a-small', 7, 'c-small', 3],
    ]);
    expect(bill.expected).toBeCloseTo(31.4, 9);
    // Everything on B-BIG: 4M x $3 + 2M x $15 = $42, which is no saving.
    expect(bill.alternatives).toEqual([]);
  });

  it('offers one model for everything only when that costs less, one from each vendor', () => {
    // A-BIG: 2M x $4 + 1M x $20 = $28. B-BIG: $21. B-OTHER, at $22, is the same vendor.
    const { alternatives } = check('model,input,output\na-big,2M,1M');
    expect(alternatives.map(({ model, cost }) => [model.id, cost])).toEqual([['b-big', 21]]);
  });

  it('never suggests a model it has no score for, and says when none is cheaper', () => {
    expect(check('model,input,output\nc-small,1M,0').lines[0]!.cheapest).toBeNull();
    expect(check('model,input,output\nd-unscored,1M,0').lines[0]!.cheapest).toBeNull();
  });

  it('names what it could not price instead of guessing', () => {
    const bill = check('model,input,output\na-big,1M,0\na-bigger,9M,0');
    expect(bill.unknown).toEqual(['a-bigger']);
    expect(bill.expected).toBe(4);
  });
});

describe('finding the model a bill names', () => {
  const real = new Catalog(live);

  it.each([
    ['claude-sonnet-5-6', 'claude-sonnet-5-6'],
    ['claude-sonnet-5-6-20260928', 'claude-sonnet-5-6'],
    ['anthropic/claude-sonnet-5-6', 'claude-sonnet-5-6'],
    ['Claude Sonnet 5.6', 'claude-sonnet-5-6'],
    ['gpt-5.4-mini-2026-03-17', 'gpt-5.4-mini'],
    ['models/gemini-3.6-flash', 'gemini-gemini-3.6-flash'],
  ])('reads %s', (name, id) => {
    expect(modelNamed(real, name)?.id).toBe(id);
  });

  it('does not take a near match', () => {
    expect(modelNamed(real, 'claude-sonnet-5-66')).toBeUndefined();
    expect(modelNamed(real, 'sonnet')).toBeUndefined();
  });

  it('knows every model in the page’s example', () => {
    const bill = checkUsage(real, parseUsage(BILL_SAMPLE), asOf);
    expect(bill.unknown).toEqual([]);
    expect(bill.lines).toHaveLength(3);
  });
});
