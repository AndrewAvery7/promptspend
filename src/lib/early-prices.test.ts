import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadCatalog } from '@/lib/pricing/catalog';
import pricing from '../../public/data/pricing.json';
import { earlyPricesScript, takeEarlyPrices } from './early-prices';

const run = (): void => {
  new Function(earlyPricesScript('/data/pricing.json', '/data/sync-status.json'))();
};

afterEach(() => {
  vi.unstubAllGlobals();
  delete window.psEarlyPrices;
});

describe('asking for the prices as the page opens', () => {
  it('is the only time they are asked for', async () => {
    const fetch = vi.fn((url: string) =>
      Promise.resolve(new Response(url.includes('pricing') ? JSON.stringify(pricing) : 'null')),
    );
    vi.stubGlobal('fetch', fetch);
    run();
    const catalog = await loadCatalog('/data/pricing.json', '/data/sync-status.json', takeEarlyPrices());
    expect(catalog.models.length).toBeGreaterThan(100);
    expect(fetch.mock.calls).toEqual([
      ['/data/pricing.json', { cache: 'no-cache' }],
      ['/data/sync-status.json', { cache: 'no-cache' }],
    ]);
  });

  it('is used once, so a second try asks again', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new Error('offline'))),
    );
    run();
    expect(takeEarlyPrices()).toBeDefined();
    expect(takeEarlyPrices()).toBeUndefined();
  });
});
