import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import type { Model, PricingCatalog } from '../../src/lib/pricing/types';
import {
  buildHistory,
  COLUMNS,
  csvField,
  rowsForStep,
  toCsv,
  unitOf,
  type CatalogVersion,
} from './price-history';
import { HISTORY_RULINGS } from './price-history-rulings';

function model(id: string, pricing: Model['pricing'], provenance: Partial<Model['provenance']> = {}): Model {
  return {
    id,
    providerId: 'acme',
    displayName: `Model ${id}`,
    status: 'current',
    contextWindow: 100_000,
    pricing,
    provenance: { source: 'litellm', lastVerified: '2026-08-01', ...provenance },
  } as Model;
}

function version(commit: string, committedAt: string, models: Model[]): CatalogVersion {
  const catalog = {
    schemaVersion: 2,
    generatedAt: committedAt,
    providers: [{ id: 'acme', name: 'Acme, Inc.', country: 'US', pricingUrl: 'https://acme.test/pricing' }],
    models,
  } as unknown as PricingCatalog;
  return { commit, committedAt, catalog };
}

describe('price history', () => {
  it('lists every rate a model arrives with, and nothing it lacks', () => {
    const rows = rowsForStep(
      undefined,
      version('c1', '2026-08-01T11:00:00Z', [model('a', { input: 1, output: 2 })]),
    );
    expect(rows.map((r) => [r.change, r.field, r.old_value, r.new_value])).toEqual([
      ['listed', 'input', '', '1'],
      ['listed', 'output', '', '2'],
    ]);
    expect(rows[0]).toMatchObject({
      date: '2026-08-01',
      commit: 'c1',
      provider_name: 'Acme, Inc.',
      unit: 'USD per 1M tokens',
      source: 'litellm',
      source_url: '',
      provider_pricing_url: 'https://acme.test/pricing',
    });
  });

  it('separates a price move, a correction, coverage and a delisting', () => {
    const rows = buildHistory([
      version('c1', '2026-08-01T11:00:00Z', [
        model('moves', { input: 1, output: 2 }),
        model('corrected', { input: 1, output: 2 }),
        model('gone', { input: 5, output: 6, cachedInput: 0.5 }),
      ]),
      version('c2', '2026-08-02T11:00:00Z', [
        model('moves', { input: 1.5, output: 2, batchDiscount: 0.5 }),
        model(
          'corrected',
          { input: 0.8, output: 2 },
          { source: 'vendor', verifiedUrl: 'https://acme.test/pricing/real' },
        ),
      ]),
    ]).filter((r) => r.commit === 'c2');

    expect(rows.map((r) => [r.model_id, r.change, r.field, r.old_value, r.new_value])).toEqual([
      ['moves', 'price', 'input', '1', '1.5'],
      ['moves', 'coverage', 'batchDiscount', '', '0.5'],
      ['corrected', 'correction', 'input', '1', '0.8'],
      ['gone', 'delisted', 'input', '5', ''],
      ['gone', 'delisted', 'output', '6', ''],
      ['gone', 'delisted', 'cachedInput', '0.5', ''],
    ]);
    expect(rows.find((r) => r.change === 'correction')?.source_url).toBe('https://acme.test/pricing/real');
  });

  it('dates a commit by its UTC day, not the committer’s local one', () => {
    const [row] = rowsForStep(
      undefined,
      version('c1', '2026-08-01T22:02:02-05:00', [model('a', { input: 1, output: 2 })]),
    );
    expect(row?.date).toBe('2026-08-02');
  });

  it('names a unit for every kind of field', () => {
    expect(unitOf('longContext.input')).toBe('USD per 1M tokens');
    expect(unitOf('batchDiscount')).toBe('multiplier');
    expect(unitOf('intro.until')).toBe('date');
    expect(unitOf('longContext.thresholdTokens')).toBe('tokens');
    expect(unitOf('cacheStoragePerMillionTokenHour')).toBe('USD per 1M tokens per hour');
  });

  it('writes RFC 4180 CSV, quoting only what needs it', () => {
    expect(csvField('plain')).toBe('plain');
    expect(csvField('a, b')).toBe('"a, b"');
    expect(csvField('say "hi"')).toBe('"say ""hi"""');
    expect(csvField('two\nlines')).toBe('"two\nlines"');

    const csv = toCsv(
      rowsForStep(undefined, version('c1', '2026-08-01T11:00:00Z', [model('a', { input: 1, output: 2 })])),
    );
    const lines = csv.split('\r\n');
    expect(lines[0]).toBe(COLUMNS.join(','));
    expect(lines[1]).toContain(',"Acme, Inc.",');
    expect(lines).toHaveLength(4); // header, two rows, trailing empty after the final CRLF
  });
});

describe('whose change it was', () => {
  const promo = { input: 2, output: 10, until: '2026-08-31' };
  const list = { input: 3, output: 15 };
  const kinds = (steps: [string, Model['pricing']][]) =>
    buildHistory(steps.map(([at, pricing], i) => version(`c${i}`, at, [model('m', pricing)])))
      .filter((r) => r.change === 'price' || r.change === 'correction')
      .map((r) => `${r.date} ${r.change} ${r.field} ${r.old_value} -> ${r.new_value}`);

  it('calls a promotion written over the list price, and its undoing, our own', () => {
    expect(
      kinds([
        ['2026-08-02T11:00:00Z', { ...list, intro: promo }],
        ['2026-08-16T18:26:00Z', { input: 2, output: 10 }],
        ['2026-08-22T18:40:00Z', { ...list, intro: promo }],
      ]),
    ).toEqual([
      '2026-08-16 correction input 3 -> 2',
      '2026-08-16 correction output 15 -> 10',
      '2026-08-22 correction input 2 -> 3',
      '2026-08-22 correction output 10 -> 15',
    ]);
  });

  it('still counts a price the vendor changed while a promotion came or went', () => {
    // The promotion had run out, so the list price was in force and it fell.
    expect(
      kinds([
        ['2026-08-22T11:00:00Z', { ...list, intro: promo }],
        ['2026-09-01T16:45:00Z', { input: 2, output: 10 }],
      ]),
    ).toEqual(['2026-09-01 price input 3 -> 2', '2026-09-01 price output 15 -> 10']);
    // The list price moved under a promotion that stayed: announced, and real.
    expect(
      kinds([
        ['2026-08-02T11:00:00Z', { ...list, intro: promo }],
        ['2026-08-10T11:00:00Z', { input: 4, output: 15, intro: promo }],
      ]),
    ).toEqual(['2026-08-10 price input 3 -> 4']);
  });

  it('lets a ruling settle what the rules cannot, in both directions', () => {
    const why = { why: 'x', evidence: 'https://acme.test/pricing', readOn: '2026-12-29' };
    const first = version('c1', '2026-08-01T11:00:00Z', [model('m', { input: 1, output: 2 })]);
    const feed = version('c2', '2026-08-02T11:00:00Z', [model('m', { input: 3, output: 2 })]);
    const sourced = version('c2', '2026-08-02T11:00:00Z', [
      model('m', { input: 3, output: 2 }, { source: 'vendor', verifiedUrl: 'https://acme.test/pricing' }),
    ]);
    const change = (next: CatalogVersion, ruled: 'price' | 'correction') =>
      rowsForStep(first.catalog, next, [{ commit: 'c2', modelId: 'm', change: ruled, ...why }]).map(
        (r) => r.change,
      );
    expect(change(feed, 'correction')).toEqual(['correction']);
    expect(change(sourced, 'price')).toEqual(['price']);
    expect(() =>
      rowsForStep(first.catalog, feed, [{ commit: 'c2', modelId: 'typo', change: 'price', ...why }]),
    ).toThrow('typo');
  });
});

describe('the changes this project has ruled on', () => {
  const git = (...args: string[]) =>
    execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const shallow = git('rev-parse', '--is-shallow-repository').trim() === 'true';
  const step = (commit: string) => {
    const read = (ref: string) =>
      JSON.parse(git('show', `${ref}:public/data/pricing.json`)) as PricingCatalog;
    const committedAt = git('show', '-s', '--format=%cI', commit).trim();
    return rowsForStep(read(`${commit}^1`), { commit, committedAt, catalog: read(commit) });
  };
  const moves = (commit: string, id: string) =>
    step(commit)
      .filter((r) => r.model_id === id && r.change !== 'coverage')
      .map((r) => r.change);

  it.skipIf(shallow)('puts every ruling on a real change', () => {
    for (const ruling of HISTORY_RULINGS) {
      const kinds = moves(ruling.commit, ruling.modelId);
      expect(kinds.length, ruling.modelId).toBeGreaterThan(0);
      expect(new Set(kinds), ruling.modelId).toEqual(new Set([ruling.change]));
    }
  });

  it.skipIf(shallow)(
    'knows Anthropic did not reprice Sonnet 5 in August 2026, and did on September 1',
    () => {
      const ours = Array(4).fill('correction');
      expect(moves('ee9939c09e9277e80cdefb9b6d5410216b57e0a8', 'claude-sonnet-5')).toEqual(ours);
      expect(moves('1d3cd6874f365750e7f4765a1083c7348efaba03', 'claude-sonnet-5')).toEqual(ours);
      expect(moves('b2b8619', 'claude-sonnet-5')).toEqual(Array(4).fill('price'));
    },
  );
});
