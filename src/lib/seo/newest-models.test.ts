import { describe, expect, it } from 'vitest';
import { SCHEMA_VERSION, type Model, type PricingCatalog } from '@/lib/pricing/types';
import type { PageLedger } from './ledger';
import { newestModels } from './newest-models';
import { buildPages } from './pages';

const ASOF = new Date('2026-08-20T00:00:00Z');

function model(id: string, providerId: string, overrides: Partial<Model> = {}): Model {
  return {
    id,
    providerId,
    displayName: id,
    status: 'current',
    contextWindow: 400_000,
    maxOutput: 100_000,
    capabilityIndex: 70,
    pricing: { input: 1, output: 4 },
    tokenizer: { kind: 'tiktoken', encoding: 'o200k_base' },
    capabilities: { reasoning: false, vision: false },
    provenance: { source: 'vendor', lastVerified: '2026-08-01', lastChanged: '2026-07-20' },
    ...overrides,
  };
}

function catalog(models: Model[]): PricingCatalog {
  return {
    schemaVersion: SCHEMA_VERSION,
    generatedAt: '2026-08-20T02:00:00.000Z',
    providers: ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id.toUpperCase(), country: 'US' })),
    models,
  };
}

/** A ledger in which each model's page was first published on the day given. */
function published(days: Record<string, string>): PageLedger {
  return Object.fromEntries(
    Object.entries(days).map(([id, day]) => [
      `/models/${id}/`,
      { published: day, lastmod: day, fingerprint: 'x' },
    ]),
  );
}

function newest(models: Model[], days: Record<string, string>, limit?: number, featured?: string[]) {
  const ledger = published(days);
  const set = buildPages(catalog(models), { asOf: ASOF, ledger, featured: new Set(featured ?? []) });
  return newestModels(set, ledger, ASOF, limit);
}

describe('newestModels', () => {
  it('lists a model the day it is added, before the ledger knows it', () => {
    const list = newest([model('old', 'a'), model('brand-new', 'b')], { old: '2026-08-02' });
    expect(list.map((m) => [m.name, m.added])).toEqual([
      ['brand-new', '2026-08-20'],
      ['old', '2026-08-02'],
    ]);
  });

  it('puts a new flagship ahead of smaller models added after it', () => {
    const list = newest([model('small', 'a'), model('flagship', 'b', { capabilityIndex: 95 })], {
      small: '2026-08-19',
      flagship: '2026-08-10',
    });
    expect(list.map((m) => m.name)).toEqual(['flagship', 'small']);
  });

  it('gives a flagship no head start once its launch window has passed', () => {
    const list = newest([model('small', 'a'), model('flagship', 'b', { capabilityIndex: 95 })], {
      small: '2026-08-19',
      flagship: '2026-06-01',
    });
    expect(list.map((m) => m.name)).toEqual(['small', 'flagship']);
  });

  it('takes two models from one provider at most, and stops at the limit', () => {
    const models = ['a1', 'a2', 'a3'].map((id) => model(id, 'a')).concat(model('b1', 'b'), model('c1', 'c'));
    const days = {
      a1: '2026-08-19',
      a2: '2026-08-19',
      a3: '2026-08-19',
      b1: '2026-08-10',
      c1: '2026-08-05',
    };
    expect(newest(models, days).map((m) => m.name)).toEqual(['a1', 'a2', 'b1', 'c1']);
    expect(newest(models, days, 3).map((m) => m.name)).toEqual(['a1', 'a2', 'b1']);
  });

  it('leaves out models that are no longer current', () => {
    const list = newest([model('kept', 'a'), model('gone', 'b', { status: 'legacy' })], {});
    expect(list.map((m) => m.name)).toEqual(['kept']);
  });

  it('shows the featured comparison when there is one', () => {
    const models = [model('m', 'a'), model('n', 'b'), model('o', 'c')];
    expect(newest(models, {}, 6, ['m-vs-o']).find((m) => m.name === 'm')?.comparison?.path).toBe(
      '/compare/m-vs-o/',
    );
    expect(newest([model('alone', 'a')], {})[0]?.comparison).toBeUndefined();
  });
});
