import {
  IMAGE_CATALOG_MAX_AGE_MS,
  isImageCatalogFresh,
  loadMobileImageCatalog,
  parseImageCacheRecord,
  validatedImageCatalog,
  type MobileImageCatalogCache,
} from '@/data/imageCatalog';
import { imageCatalogFixture } from '@/lib/testing/imageCatalogFixture';

const NOW = new Date('2026-12-19T18:00:00.000Z');
const IMAGES = imageCatalogFixture();

function response(json: unknown, ok = true, status = 200): Response {
  return { json: async () => json, ok, status } as Response;
}

function network(body: unknown = IMAGES): jest.Mock {
  return jest.fn(async () => response(body));
}

function failedNetwork(): typeof fetch {
  return jest.fn(async () => {
    throw new Error('offline');
  }) as unknown as typeof fetch;
}

function emptyCache(): MobileImageCatalogCache {
  return { read: jest.fn(async () => null), write: jest.fn(async () => undefined) };
}

function cacheAt(cachedAt: string): MobileImageCatalogCache {
  return {
    read: jest.fn(async () => ({ envelope: { cachedAt, images: IMAGES }, catalog: IMAGES })),
    write: jest.fn(async () => undefined),
  };
}

describe('mobile image catalog', () => {
  test('downloads the image catalog from its own file, never pricing.json', async () => {
    const fetcher = network();
    const cache = emptyCache();
    const result = await loadMobileImageCatalog({
      cache,
      fetcher: fetcher as unknown as typeof fetch,
      now: NOW,
    });
    expect(result.source).toBe('network');
    expect(result.catalog.models).toHaveLength(4);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const url = String(fetcher.mock.calls[0]![0]);
    expect(url).toBe('https://promptspend.com/data/v2/images.json');
    expect(url).not.toContain('pricing');
    expect(cache.write).toHaveBeenCalledWith({ cachedAt: NOW.toISOString(), images: IMAGES });
  });

  test('rejects a text price catalog served in its place', async () => {
    const textCatalog = {
      schemaVersion: 2,
      generatedAt: NOW.toISOString(),
      providers: [{ id: 'test', name: 'Test', country: 'US' }],
      models: [{ id: 'text-model', providerId: 'test', pricing: { input: 1, output: 2 } }],
    };
    await expect(
      loadMobileImageCatalog({
        cache: emptyCache(),
        fetcher: network(textCatalog) as unknown as typeof fetch,
        now: NOW,
      }),
    ).rejects.toThrow('Image prices are unavailable');
    expect(() => validatedImageCatalog(textCatalog)).toThrow();
  });

  test('rejects an image catalog that fails the shared validator', () => {
    const broken = imageCatalogFixture();
    broken.models[0] = { ...broken.models[0]!, prices: [] };
    expect(() => validatedImageCatalog(broken)).toThrow('Invalid image catalog');
  });

  test('falls back to a validated copy under a day old', async () => {
    const result = await loadMobileImageCatalog({
      cache: cacheAt(new Date(NOW.getTime() - 60 * 60 * 1000).toISOString()),
      fetcher: failedNetwork(),
      now: NOW,
    });
    expect(result.source).toBe('cache');
    expect(result.warning).toMatch(/could not be refreshed/);
  });

  test('fails closed when the only copy is older than a day', async () => {
    await expect(
      loadMobileImageCatalog({
        cache: cacheAt(new Date(NOW.getTime() - IMAGE_CATALOG_MAX_AGE_MS - 1).toISOString()),
        fetcher: failedNetwork(),
        now: NOW,
      }),
    ).rejects.toThrow('Image prices are unavailable');
  });

  test('parses only valid cache records', () => {
    expect(
      parseImageCacheRecord({ cachedAt: NOW.toISOString(), images: IMAGES })?.catalog.models,
    ).toHaveLength(4);
    expect(parseImageCacheRecord({ cachedAt: 'nope', images: IMAGES })).toBeNull();
    expect(parseImageCacheRecord({ cachedAt: NOW.toISOString(), images: { section: 'text' } })).toBeNull();
    expect(parseImageCacheRecord(null)).toBeNull();
  });

  test('freshness is under a day and never in the future', () => {
    expect(isImageCatalogFresh(new Date(NOW.getTime() - 1000), NOW)).toBe(true);
    expect(isImageCatalogFresh(new Date(NOW.getTime() + 1000), NOW)).toBe(false);
    expect(isImageCatalogFresh(null, NOW)).toBe(false);
  });
});
