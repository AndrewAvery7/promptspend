import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readImageCatalog, readPricingCatalog, readVideoCatalog } from './tolerant';
import type { ModelEntry, PricingCatalog } from './types';

const load = (name: string) =>
  JSON.parse(readFileSync(`public/data/${name}`, 'utf8')) as {
    models: Record<string, unknown>[];
    providers: { id: string }[];
    schemaVersion: number;
  };

const model = (id: string, over: Record<string, unknown> = {}) =>
  ({
    id,
    providerId: 'acme',
    displayName: id,
    status: 'current',
    contextWindow: 128_000,
    pricing: { input: 1, output: 2 },
    tokenizer: { kind: 'approx', charsPerToken: 4, cjkCharsPerToken: 1.5 },
    capabilities: { reasoning: false, vision: false },
    provenance: { source: 'vendor', lastVerified: '2026-12-01', verifiedUrl: 'https://acme.example/prices' },
    ...over,
  }) as unknown as ModelEntry;

const file = (models: unknown[]) =>
  ({
    schemaVersion: 2,
    generatedAt: '2026-12-01T00:00:00.000Z',
    providers: [{ id: 'acme', name: 'Acme', country: 'US' }],
    models,
  }) as unknown as PricingCatalog;

const twenty = Array.from({ length: 20 }, (_, index) => model(`m-${index}`));

describe('reading a price file one model at a time', () => {
  it('hands back a good file untouched', () => {
    const good = file(twenty);
    expect(readPricingCatalog(good)).toEqual({ catalog: good, skipped: [] });
    expect(readPricingCatalog(good).catalog).toBe(good);
  });

  it('reads the three published files whole', () => {
    expect(readPricingCatalog(load('pricing.json')).skipped).toEqual([]);
    expect(readImageCatalog(load('images.json')).skipped).toEqual([]);
    expect(readVideoCatalog(load('video.json')).skipped).toEqual([]);
  });

  it('leaves out one unreadable model and names it', () => {
    const { catalog, skipped } = readPricingCatalog(
      file([...twenty, model('strange', { status: 'a-status-from-the-future' })]),
    );
    expect(skipped).toEqual(['strange']);
    expect(catalog.models.map((entry) => entry.id)).toEqual(twenty.map((entry) => entry.id));
  });

  it('does the same for the image and video files', () => {
    for (const [name, read] of [
      ['images.json', readImageCatalog],
      ['video.json', readVideoCatalog],
    ] as const) {
      const published = load(name);
      const count = published.models.length;
      published.models[0] = { ...published.models[0], status: 'a-status-from-the-future' };
      const { catalog, skipped } = read(published);
      expect(skipped).toEqual([published.models[0].id]);
      expect(catalog.models).toHaveLength(count - 1);
    }
  });

  it('drops an alias together with the unreadable model it points at', () => {
    const { skipped } = readPricingCatalog(
      file([...twenty, model('strange', { pricing: null }), model('alias', { aliasOf: 'strange' })]),
    );
    expect(skipped).toEqual(['strange', 'alias']);
  });

  it('drops aliases that only point at each other', () => {
    const { catalog, skipped } = readPricingCatalog(
      file([...twenty, model('a', { aliasOf: 'b' }), model('b', { aliasOf: 'a' })]),
    );
    expect(skipped).toEqual(['a', 'b']);
    expect(catalog.models).toHaveLength(20);
  });

  it('keeps the first of two models with one id', () => {
    const { catalog, skipped } = readPricingCatalog(
      file([...twenty, model('m-0', { displayName: 'Again' })]),
    );
    expect(skipped).toEqual(['m-0']);
    expect(catalog.models[0]!.displayName).toBe('m-0');
  });

  it('refuses the file when more than a tenth is unreadable', () => {
    const bad = [0, 1, 2].map((index) => model(`bad-${index}`, { pricing: null }));
    expect(readPricingCatalog(file([...twenty, ...bad.slice(0, 2)])).skipped).toHaveLength(2);
    expect(() => readPricingCatalog(file([...twenty, ...bad]))).toThrow(/^Invalid pricing catalog/);
  });

  it('refuses a new schema version, and anything that is not a price file', () => {
    expect(() => readPricingCatalog({ ...file(twenty), schemaVersion: 3 })).toThrow(/Invalid/);
    for (const value of [null, 'text', [], {}, { models: [], providers: [] }, file([null])]) {
      expect(() => readPricingCatalog(value)).toThrow();
    }
  });
});
