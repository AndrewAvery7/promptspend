import { describe, expect, it } from 'vitest';
import type { HistoryRow } from '../pricing/history';
import type { Model, PricingCatalog } from '../pricing/types';
import { buildPriceIndex, median, priceIndexCsv, type DatedCatalog } from './price-index';
import {
  indexChartSvg,
  indexFacts,
  publishedPriceIndex,
  renderPriceIndexPage,
  type IndexExtras,
} from './price-index-page';
import type { RenderContext } from './render';

const model = (id: string, lab: string, price: number, score?: number, extra: Partial<Model> = {}): Model =>
  ({
    id,
    providerId: lab,
    displayName: id.toUpperCase(),
    status: 'current',
    ...(score === undefined ? {} : { capabilityIndex: score }),
    pricing: { input: price, output: price },
    ...extra,
  }) as unknown as Model;

const day = (date: string, ...models: Model[]): DatedCatalog => ({
  date,
  catalog: {
    providers: ['a', 'b', 'c', 'new'].map((id) => ({ id, name: `Lab ${id}` })),
    models,
  } as unknown as PricingCatalog,
});

const row = (id: string, date: string, change: string, from: number, to: number): HistoryRow[] =>
  ['input', 'output'].map(
    (field) =>
      ({ model_id: id, date, change, field, old_value: String(from), new_value: String(to) }) as HistoryRow,
  );

const AUG = day(
  '2026-08-31',
  model('a1', 'a', 10, 95),
  model('a2', 'a', 1, 60),
  model('b1', 'b', 4, 80),
  model('c1', 'c', 2, 70),
);

describe('the price index', () => {
  it('takes the median of each lab’s best-scored model and of its cheapest', () => {
    const [point] = buildPriceIndex([AUG], []).points;
    expect(point).toMatchObject({ month: '2026-08', flagship: 4, budget: 2 });
    expect(point!.flagships.map((m) => m.modelId)).toEqual(['a1', 'b1', 'c1']);
  });

  it('does not move when a lab is added, or when an unscored cheap model is', () => {
    const more = day(
      '2026-09-30',
      ...AUG.catalog.models,
      model('n1', 'new', 0.01, 99),
      model('b0', 'b', 0.01),
    );
    const index = buildPriceIndex([AUG, more], []);
    expect(index.panel.map((lab) => lab.id)).toEqual(['a', 'b', 'c']);
    expect(index.points[1]).toMatchObject({ flagship: 4, budget: 2 });
  });

  it('keeps the last catalog of each month', () => {
    const early = day('2026-08-02', model('a1', 'a', 99, 95));
    const index = buildPriceIndex([early, AUG], []);
    expect(index.points).toHaveLength(1);
    expect(index.points[0]!.asOf).toBe('2026-08-31');
  });

  it('applies a correction to the past, so it never reads as a price move', () => {
    const fixed = day(
      '2026-09-30',
      model('a1', 'a', 10, 95),
      model('b1', 'b', 3, 80),
      model('c1', 'c', 2, 70),
    );
    const index = buildPriceIndex([AUG, fixed], row('b1', '2026-09-10', 'correction', 4, 3));
    expect(index.points[0]!.flagship).toBe(3);
    expect(index.moves.cuts).toEqual([]);
  });

  it('leaves a figure alone when the vendor moved the price before the correction', () => {
    const rows = [...row('b1', '2026-09-05', 'price', 4, 5), ...row('b1', '2026-09-10', 'correction', 5, 3)];
    expect(buildPriceIndex([AUG], rows).points[0]!.flagship).toBe(4);
  });

  it('falls back to the newest month that had a change', () => {
    const cut = day(
      '2026-09-30',
      ...AUG.catalog.models.map((m) => (m.id === 'b1' ? model('b1', 'b', 2, 80) : m)),
    );
    const quiet = day('2026-10-31', ...cut.catalog.models);
    const { moves, sinceStart } = buildPriceIndex([AUG, cut, quiet], row('b1', '2026-09-10', 'price', 4, 2));
    expect(moves).toMatchObject({ month: '2026-09', increases: [] });
    expect(moves.cuts).toMatchObject([{ modelId: 'b1', from: 4, to: 2, change: -0.5 }]);
    expect(sinceStart).toMatchObject({ cuts: 1, increases: 0 });
  });

  it('writes one row a month', () => {
    expect(priceIndexCsv(buildPriceIndex([AUG], []))).toBe(
      'month,as_of,flagship_median_usd_per_million,budget_median_usd_per_million,labs\n2026-08,2026-08-31,4,2,3\n',
    );
  });

  it('finds the middle of an even count', () => {
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });
});

describe('the price index page', () => {
  const extras: IndexExtras = {
    cheapestScored: { model: 'A1', provider: 'Lab a', path: '/models/a1/', blended: 10 },
    outputRatio: 5,
    models: 4,
    modelPaths: { a1: '/models/a1/' },
  };
  const ctx: RenderContext = {
    siteUrl: 'https://promptspend.com',
    basePath: '/',
    cssPath: '/assets/pages.css',
    generatedAt: '2026-09-30T00:00:00Z',
    apiUrl: 'https://promptspend.dev',
    hashInline: () => 'hash',
  };
  const later = day(
    '2026-09-30',
    ...AUG.catalog.models.map((m) => (m.id === 'b1' ? model('b1', 'b', 3, 80) : m)),
  );
  const index = buildPriceIndex([AUG, later], row('b1', '2026-09-10', 'price', 4, 3));
  const html = renderPriceIndexPage(index, extras, '2026-09-30', '/assets/copy.js', ctx);

  it('leads with the figure and its change', () => {
    expect(html).toContain('<p class="big index-figure">$3.00</p>');
    expect(html).toContain('down 25% from $4.00 at the end of August 2026');
  });

  it('gives every fact an address, and the data file the same words', () => {
    const facts = indexFacts(index, extras);
    expect(new Set(facts.map((fact) => fact.id)).size).toBe(facts.length);
    for (const fact of facts) expect(html).toContain(`id="${fact.id}"`);
    expect(publishedPriceIndex(index, extras, ctx.siteUrl)).toMatchObject({
      facts: facts.map((fact) => ({
        text: fact.text,
        url: `https://promptspend.com/price-index/#${fact.id}`,
      })),
    });
  });

  // Other pages link to these. Renaming one breaks their links.
  it('keeps the fact addresses it has published', () => {
    expect(indexFacts(index, extras).map((fact) => fact.id)).toEqual([
      'fact-flagship',
      'fact-budget',
      'fact-since-start',
      'fact-same-model',
      'fact-output-ratio',
      'fact-cheapest-90',
    ]);
  });

  it('offers a citation and a link that passes no ranking credit', () => {
    expect(html).toContain('data-copy="cite-text"');
    expect(html).toContain('CC BY 4.0');
    expect(html).toContain('rel=&quot;nofollow&quot;');
  });

  it('draws the shared chart with its own colors and the site’s without', () => {
    expect(indexChartSvg(index.points, 'file')).toContain('<style>');
    expect(indexChartSvg(index.points, 'page')).not.toContain('<style>');
    expect(indexChartSvg(index.points.slice(0, 1), 'page')).not.toContain('NaN');
  });
});
