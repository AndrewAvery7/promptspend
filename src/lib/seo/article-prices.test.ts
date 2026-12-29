import { describe, expect, it } from 'vitest';
import type { Model } from '../pricing/types';
import { articleWarnings, fillPriceTables, type PricedModel } from './article-prices';

function priced(
  id: string,
  providerId: string,
  input: number,
  output: number,
  extra: Partial<Model> = {},
): PricedModel {
  return {
    model: {
      id,
      providerId,
      displayName: id.toUpperCase(),
      status: 'current',
      pricing: { input, output },
      provenance: { source: 'vendor', lastVerified: '2026-12-29' },
      ...extra,
    } as Model,
    provider: providerId.toUpperCase(),
    path: `/models/${id}/`,
    blended: (3 * input + output) / 4,
  };
}
const MODELS = [
  priced('luna', 'openai', 0.1, 0.5),
  priced('micro', 'amazon', 0.035, 0.14),
  priced('astra', 'openai', 8, 40),
  priced('gone', 'amazon', 0.01, 0.01, { status: 'deprecated' }),
  priced('chem', 'openai', 0.01, 0.01, { specialty: 'health' } as Partial<Model>),
];
const fill = (body: string, models = MODELS): string => fillPriceTables(body, models, 'a.md', '2026-12-29');

describe('live price tables in articles', () => {
  it('lists the cheapest current general models, linked and dated', () => {
    const out = fill('Before.\n\n[[cheapest: 2]]\n\nAfter.');
    expect(out).toContain('**Live prices, checked December 29, 2026.**');
    expect(out).toContain('| [MICRO](/models/micro/) | AMAZON | $0.035 | $0.14 | $0.061 |');
    expect(out.indexOf('MICRO')).toBeLessThan(out.indexOf('LUNA'));
    expect(out).not.toMatch(/GONE|CHEM|ASTRA/);
    expect(out.startsWith('Before.\n\n')).toBe(true);
    expect(out.endsWith('\n\nAfter.')).toBe(true);
  });

  it('prices 10,000 typical requests for each lab’s cheapest model', () => {
    const out = fill('[[cheapest-by-lab: openai, amazon]]');
    // 20M tokens in and 5M out: 20 x $0.10 + 5 x $0.50.
    expect(out).toContain('| [LUNA](/models/luna/) | OPENAI | $0.10 | $0.50 | $4.50 |');
    expect(out).toContain('$1.40');
    expect(out.indexOf('MICRO')).toBeLessThan(out.indexOf('LUNA'));
  });

  it('keeps the order an article asks for', () => {
    const out = fill('[[prices: astra, luna]]');
    expect(out.indexOf('ASTRA')).toBeLessThan(out.indexOf('LUNA'));
    expect(out).toContain('$8.00');
  });

  it('dates each row when they were not all checked the same day', () => {
    const older = priced('nova', 'amazon', 1, 2, {
      provenance: { source: 'vendor', lastVerified: '2026-12-20' },
    } as Partial<Model>);
    const out = fill('[[prices: luna, nova]]', [...MODELS, older]);
    expect(out).not.toContain('checked December');
    expect(out).toContain('| 2026-12-20 |');
    expect(out).toContain('| 2026-12-29 |');
  });

  it('fails on a name that is not in the catalog, and leaves other text alone', () => {
    expect(() => fill('[[prices: lunna]]')).toThrow('names "lunna"');
    expect(() => fill('[[cheapest: ten]]')).toThrow('whole number');
    expect(fill('An array[[0]] and [a link](/x/).')).toBe('An array[[0]] and [a link](/x/).');
  });

  it('lists only the introductory prices still in force, with what comes after', () => {
    const promo = (id: string, until: string): PricedModel =>
      priced(id, 'lab', 0.1, 0.4, {
        pricing: { input: 0.1, output: 0.4, intro: { input: 0.03, output: 0.12, until } },
      } as Partial<Model>);
    const out = fill('[[promotions]]', [
      ...MODELS,
      promo('solar', '2026-12-29'),
      promo('over', '2026-12-28'),
    ]);
    expect(out).toContain(
      '| [SOLAR](/models/solar/) | LAB | $0.03 / $0.12 | $0.10 / $0.40 | December 29, 2026 |',
    );
    expect(out).not.toContain('OVER');
    expect(fill('[[promotions]]')).toBe('No introductory prices are in force as of December 29, 2026.');
  });

  it('drops a lab with no current model left instead of stopping the day', () => {
    const out = fill('[[cheapest-by-lab: openai, amazon]]', [MODELS[0]!, MODELS[3]!]);
    expect(out).toContain('LUNA');
    expect(out).not.toContain('GONE');
  });
});

describe('words in an article that have gone out of date', () => {
  const named = (displayName: string, status: Model['status']) => ({ displayName, status });
  const warn = (body: string): string[] =>
    articleWarnings(body, [named('GPT-5', 'deprecated'), named('GPT-5 Pro', 'current')], '2027-01-08');

  it('names a retired model, and not a live one that contains its name', () => {
    expect(warn('We tried GPT-5 on it.')).toEqual(['names GPT-5, which has been retired']);
    expect(warn('We tried GPT-5 Pro and GPT-5.5 on it.')).toEqual([]);
    expect(warn('GPT-5, since\nretired, took 272,000 tokens.')).toEqual([]);
  });

  it('notices an offer whose end date has passed, in prose and in a table', () => {
    expect(warn('Until January 6, 2027 the introductory price is lower.')).toHaveLength(1);
    expect(warn('It is sold at half price until January\n6, 2027.')).toHaveLength(1);
    expect(warn('| Solar | $0.03 promo | January 6, 2027 |')).toHaveLength(1);
    expect(warn('| Model | Promo ends |\n| --- | --- |\n| Solar | January 6, 2027 |')).toHaveLength(1);
    expect(warn('| Model | Released |\n| --- | --- |\n| Solar | January 6, 2027 |')).toEqual([]);
    expect(warn('Until January 9, 2027 the introductory price is lower.')).toEqual([]);
  });

  it('leaves a date that only says when something was checked', () => {
    expect(warn('Every price was confirmed on December 21, 2026.')).toEqual([]);
  });
});
