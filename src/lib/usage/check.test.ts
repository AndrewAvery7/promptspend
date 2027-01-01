import { describe, expect, it } from 'vitest';
import pricing from '../../../public/data/pricing.json';
import { Catalog } from '@/lib/pricing/catalog';
import type { Model, PricingCatalog } from '@/lib/pricing/types';
import { BILL_SAMPLE } from '@/lib/usage/sample';
import { checkUsage, modelNamed } from './check';
import { OPENAI_ACTIVITY } from './openai-activity.fixture';
import { parseUsage } from './parse';
import { billReport } from './report';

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
    ['anthropic.claude-opus-5-6-v1:0', 'claude-opus-5-6'],
    ['us.anthropic.claude-sonnet-5-6', 'claude-sonnet-5-6'],
    ['eu.anthropic.claude-sonnet-5-6-20260928-v1:0', 'claude-sonnet-5-6'],
    ['claude-opus-5-6@20260901', 'claude-opus-5-6'],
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

describe('what the page says about a bill', () => {
  // Gemini 3.8 Flash as it was on sale until December 31, 2026. Pinned here because the
  // live catalog drops a promotion the morning after it ends.
  const sale = { input: 1.5, output: 7.5, intro: { input: 0.75, output: 3.75, until: '2026-12-31' } };
  const real = new Catalog({
    ...live,
    models: live.models.map((model) =>
      model.id === 'gemini-gemini-3.8-flash' ? { ...model, pricing: sale } : model,
    ),
  });
  const report = (text: string, billed = '', days = '', now = asOf) =>
    billReport(real, parseUsage(text), { billed, days }, now);

  // Each worked by hand from the vendors' list prices.
  it.each([
    // 240M x $2 + 12M x $10, and Luna's 1M x $0.10 + 1M x $0.50: $600.60, shown without cents.
    [
      'numbers as Excel writes them',
      'model,input,cached,output\ngpt-6.2-sol,2.4E+08,0,1.2E+07\ngpt-6-luna,1000000,0,1000000',
      'about $601',
    ],
    // 1.5 billion x $0.75, the price until December 31.
    ['a billion written short', 'model,input,cached,output\ngemini-3.8-flash,1.5E+09,0,1000', '$1,125'],
    // 1M x $2 + 1M x $10, and Luna's $0.60.
    [
      'European thousands',
      'model;input;cached;output\ngpt-6.2-sol;1.000.000;0;1.000.000\ngpt-6-luna;1.000.000;0;1.000.000',
      '$12.60',
    ],
    // 3M x $4 + 2M x $5 + 40M x $0.20 + 1.5M x $20.
    [
      'Anthropic’s own column names',
      'model,input_tokens,cache_creation_input_tokens,cache_read_input_tokens,output_tokens\nclaude-opus-5-6,3000000,2000000,40000000,1500000',
      '$60.00',
    ],
  ])('prices %s', (_, text, total) => {
    const { heading } = report(text);
    expect(heading).toContain(total);
    expect(heading).not.toContain('Incomplete');
  });

  it('labels a total that leaves a row out, names the row, and compares nothing with it', () => {
    const said = report(
      'model,input,cached,output\ngpt-6.2-sol,-5000000,0,1000000\ngpt-6-luna,1000000,0,1000000',
      '12.60',
      '10',
    );
    expect(said.heading).toBe('Incomplete total: $0.600 for the part we could price');
    expect(said.facts[0]).toBe(
      'One row could not be read with certainty and is not in the total: row 2 (a negative number in “input”). Correct it and check again.',
    );
    expect(said.facts.join(' ')).toContain('30 days come to at least $1.80');
    expect(said.verdict).toContain('cannot compare');
  });

  it('names five unread rows and counts the rest', () => {
    const bad = Array.from({ length: 8 }, () => 'gpt-6-luna,??,0,1').join('\n');
    const [first] = report(`model,input,cached,output\ngpt-6-luna,1M,0,1M\n${bad}`).facts;
    expect(first).toContain('8 rows could not be read');
    expect(first).toContain('and 3 more');
  });

  it('is as careful about a model it does not list', () => {
    const said = report('model,input,output\ngpt-6-luna,1M,1M\nmystery-9,1M,1M', '5');
    expect(said.heading).toMatch(/^Incomplete total/);
    expect(said.verdict).toContain('cannot compare');
  });

  it('says about a rounded file that its total is approximate', () => {
    const said = report('model,input,output\ngpt-6-luna,1E+06,1E+06');
    expect(said.heading).toContain('comes to about $0.600');
    expect(said.facts.join(' ')).toContain('approximate');
  });

  it('says when a promotional price is used, and only while it runs', () => {
    const text = 'model,input,output\ngemini-3.8-flash,1M,1M';
    expect(report(text).notes.join(' ')).toContain('through Dec 31, 2026');
    expect(report(text, '', '', new Date('2027-01-01T00:00:00Z')).notes.join(' ')).not.toContain(
      'Promotional',
    );
  });

  it('says when a typed amount cannot be read', () => {
    expect(report('model,input,output\ngpt-6-luna,1M,1M', 'about ten').facts.join(' ')).toContain(
      'could not read “about ten”',
    );
  });
});

describe('usage on another OpenAI service tier', () => {
  const real = new Catalog(live);
  const report = (billed = '') => billReport(real, parseUsage(OPENAI_ACTIVITY), { billed, days: '' }, asOf);

  // GPT-6.2 Sol: 6M x $2 + 2M x $0.10 + 750K x $2.50 + 250K x $5 + 1M x $10 = $25.325.
  // Its batch row: half of 1M x $2 + 200K x $10 = $2.
  // GPT-6 Luna: 5M x $0.10 + 2M x $0.50 = $1.50, of which the free tier's
  // rows are 4M x $0.10 + 1.5M x $0.50 = $1.15. In all $28.825.
  it('keeps every row in the total at list price, and shows the split', () => {
    const { heading, tables, facts, notes } = report();
    expect(heading).toContain('comes to $28.82');
    // GPT-6.2 Sol has a line per tier and its notes once.
    expect(new Set(notes).size).toBe(notes.length);
    expect(tables.find(({ caption }) => caption.includes('service tier'))!.rows).toEqual([
      // $25.675. As $25.68 the three came to $28.83, a cent more than the total.
      ['default', '$25.67'],
      ['batch', '$2.00'],
      ['incentivized-tier', '$1.15'],
    ]);
    expect(facts[0]).toContain('$1.15 of the $28.82 is on rows OpenAI marks “incentivized-tier”');
  });

  it('gives it as the likely reason when less was charged', () => {
    const { verdict, facts } = report('27.68');
    expect(verdict).toContain('$1.14 less than that. $1.15 of the $28.82 is on rows OpenAI marks');
    expect(verdict).toContain('Without those rows the total is $27.67');
    expect(facts.join()).not.toContain('incentivized');
    // Within two percent, so nothing to explain, but still worth saying.
    expect(report('28.70').verdict).toContain('The two agree.');
    expect(report('28.70').facts[0]).toContain('incentivized-tier');
  });

  it('claims nothing about a tier it has no price for, and is silent with only the default', () => {
    const text = (tier: string): string =>
      `num_model_requests,model,service_tier,input_tokens,output_tokens\n1,gpt-6-luna,${tier},1000000,1000000`;
    const said = (tier: string) => billReport(real, parseUsage(text(tier)), { billed: '', days: '' }, asOf);
    expect(said('priority').facts[0]).toContain('We priced them at standard rates');
    expect(said('default').facts.join()).not.toContain('OpenAI marks');
    expect(
      said('default')
        .tables.map(({ caption }) => caption)
        .join(),
    ).not.toContain('tier');
  });
});

describe('recommending a model on a promotional price', () => {
  // The bill: 1M x $4 + 1M x $20 = $24.
  const text = 'model,input,output\nx-used,1M,1M';
  const said = (until: string, standard: [number, number], intro: [number, number]) =>
    billReport(
      new Catalog({
        ...live,
        models: [
          entry('x-used', 60, 4, 20),
          entry('p-promo', 70, standard[0], standard[1], {
            intro: { input: intro[0], output: intro[1], until },
          }),
          entry('s-steady', 70, 3, 12),
        ],
      }),
      parseUsage(text),
      { billed: '', days: '' },
      asOf,
    );
  const alternative = (result: ReturnType<typeof said>): string => result.tables[0]!.rows[0]![3]!;

  it('says when the price ends and what it goes to', () => {
    // On promotion 1 + 5 = $6, then 2 + 10 = $12, still the least of the two.
    const result = said('2027-01-15', [2, 10], [1, 5]);
    expect(alternative(result)).toBe('P-PROMO, $6.00 (promotional price until Jan 15, 2027; then $12.00)');
    expect(result.tables.at(-1)!.rows[0]).toEqual([
      'P-PROMO',
      '$6.00 (promotional price until Jan 15, 2027; then $12.00)',
      '$18.00 less, then $12.00 less',
    ]);
    expect(result.facts.join()).toContain('come to $6.00 today, and $12.00 once the promotional prices');
  });

  it('does not recommend one whose saving ends with the promotion', () => {
    // SubQ Savant 1.5 against GPT-6 Luna on December 30: half the price until January 3, then the same.
    const result = said('2027-01-03', [4, 20], [2, 10]);
    expect(alternative(result)).toBe('S-STEADY, $15.00');
    expect(result.tables.at(-1)!.rows.map(([name]) => name)).toEqual(['S-STEADY']);
  });

  it('treats a promotion that has ended as the standard price', () => {
    const result = said('2026-12-20', [2, 10], [1, 5]);
    expect(alternative(result)).toBe('P-PROMO, $12.00');
    expect(result.facts).toEqual([
      'With each model swapped for its cheapest alternative below, the same tokens come to $12.00.',
    ]);
  });

  it('prints a difference that is the difference of the two printed figures', () => {
    // $1,000.60 prints as $1,001 and $500.40 as $500: the gap printed is $501, not $500.
    const result = billReport(
      new Catalog({ ...live, models: [entry('x-used', 60, 1000.6, 1), entry('s-steady', 70, 500.4, 1)] }),
      parseUsage('model,input,output\nx-used,1M,0'),
      { billed: '', days: '' },
      asOf,
    );
    expect(result.heading).toContain('$1,001');
    expect(result.tables[1]!.rows[0]).toEqual(['S-STEADY', '$500', '$501 less']);
  });
});
