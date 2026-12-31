import { describe, expect, it } from 'vitest';
import type { Env } from './env';
import { readCatalogStatus, readEndingPromotions } from './catalog-status';

const env = { CATALOG_URL: 'https://example.test/data/pricing.json' } as Env;
const NOW = new Date('2026-12-28T14:00:00Z');

const model = (id: string, until?: string) => ({
  id,
  displayName: id.toUpperCase(),
  pricing: { input: 2, output: 4, ...(until ? { intro: { input: 1, output: 2, until } } : {}) },
});
const answering = (body: unknown, status = 200) =>
  (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe('promotions ending soon', () => {
  it('lists those ending within two weeks, soonest first, and no others', async () => {
    const models = [
      model('later', '2027-01-20'),
      model('over', '2026-12-27'),
      model('plain'),
      model('second', '2027-01-11'),
      model('today', '2026-12-28'),
    ];
    const ending = await readEndingPromotions(env, NOW, answering({ models }));
    expect(ending.map(({ modelId }) => modelId)).toEqual(['today', 'second']);
    expect(ending[0]).toMatchObject({ now: { input: 1, output: 2 }, standard: { input: 2, output: 4 } });
  });

  it('includes image and video offers, and survives one file being unreadable', async () => {
    const offer = (id: string, until: string, status = 'current') => ({
      id,
      displayName: id,
      status,
      intro: { factor: 0.75, until },
    });
    const files: Record<string, unknown> = {
      'pricing.json': { models: [model('text', '2027-01-04')] },
      'images.json': { models: [offer('pic', '2027-01-02'), offer('gone', '2027-01-02', 'deprecated')] },
    };
    const byFile = (async (url: URL) => {
      const body = files[url.pathname.split('/').at(-1)!];
      return new Response(JSON.stringify(body ?? {}), { status: body ? 200 : 503 });
    }) as unknown as typeof fetch;
    const ending = await readEndingPromotions(env, NOW, byFile);
    expect(ending.map(({ modelId, off }) => [modelId, off])).toEqual([
      ['pic', 25],
      ['text', undefined],
    ]);
  });

  it('is empty, not an error, when the catalog cannot be read', async () => {
    expect(await readEndingPromotions(env, NOW, answering({}, 503))).toEqual([]);
    expect(await readEndingPromotions(env, NOW, answering({ nothing: true }))).toEqual([]);
  });
});

describe('what the last check found', () => {
  it('claims nothing when the published check cannot be read', async () => {
    expect(await readCatalogStatus(env, answering({}, 404))).toBeNull();
    expect(await readCatalogStatus(env, answering({ confirmed: 175 }))).toBeNull();
  });
});
