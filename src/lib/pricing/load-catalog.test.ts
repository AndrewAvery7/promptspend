import { afterEach, describe, expect, it, vi } from 'vitest';
import { CATALOG_TIMEOUT_MS, loadCatalog, usableCatalog } from './catalog';
import type { PricingCatalog } from './types';
import pricing from '../../../public/data/pricing.json';

const REAL = pricing as unknown as PricingCatalog;
const json = (body: unknown): Response => new Response(JSON.stringify(body), { status: 200 });
const never = new Promise<Response>(() => {});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('loadCatalog', () => {
  it('does not keep prices waiting for a status file that never comes', async () => {
    vi.stubGlobal('fetch', (url: string) => (url === 'status' ? never : Promise.resolve(json(REAL))));
    const catalog = await loadCatalog('prices', 'status');
    expect(catalog.models.length).toBe(REAL.models.length);
  });

  it('stops waiting for a price list that never comes', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', () => never);
    const outcome = expect(loadCatalog('prices', 'status')).rejects.toThrow('took too long');
    await vi.advanceTimersByTimeAsync(CATALOG_TIMEOUT_MS);
    await outcome;
  });

  it('uses the requests the page already made, and makes none of its own', async () => {
    const fetched = vi.fn();
    vi.stubGlobal('fetch', fetched);
    await loadCatalog('prices', 'status', {
      pricing: Promise.resolve(json(REAL)),
      health: Promise.reject(new Error('offline')),
    });
    expect(fetched).not.toHaveBeenCalled();
  });
});

describe('usableCatalog', () => {
  const damaged = (count: number): PricingCatalog => ({
    ...REAL,
    models: REAL.models.map((model, i) =>
      i < count ? { ...model, pricing: { ...model.pricing, input: -1 } } : model,
    ),
  });

  it('leaves out one damaged row and keeps the rest', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const usable = usableCatalog(damaged(1));
    const bad = REAL.models[0]!.id;
    const lost = REAL.models.filter((m) => m.id === bad || m.aliasOf === bad).length;
    expect(usable.models).toHaveLength(REAL.models.length - lost);
    expect(usable.models.some((m) => m.id === bad)).toBe(false);
  });

  it('refuses a file with more than one row in twenty damaged', () => {
    expect(() => usableCatalog(damaged(Math.ceil(REAL.models.length * 0.06)))).toThrow();
  });

  it('refuses something that is not a price list at all', () => {
    expect(() => usableCatalog({ hello: 'world' })).toThrow();
    expect(() => usableCatalog(null)).toThrow();
  });
});
