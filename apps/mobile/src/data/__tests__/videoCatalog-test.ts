import {
  VIDEO_CATALOG_MAX_AGE_MS,
  isVideoCatalogFresh,
  loadMobileVideoCatalog,
  parseVideoCacheRecord,
  validatedVideoCatalog,
  type MobileVideoCatalogCache,
} from '@/data/videoCatalog';
import { videoCatalogFixture } from '@/lib/testing/videoCatalogFixture';

const NOW = new Date('2026-12-19T18:00:00.000Z');
const VIDEO = videoCatalogFixture();

function response(json: unknown, ok = true, status = 200): Response {
  return { json: async () => json, ok, status } as Response;
}

function network(body: unknown = VIDEO): jest.Mock {
  return jest.fn(async () => response(body));
}

function failedNetwork(): typeof fetch {
  return jest.fn(async () => {
    throw new Error('offline');
  }) as unknown as typeof fetch;
}

function emptyCache(): MobileVideoCatalogCache {
  return { read: jest.fn(async () => null), write: jest.fn(async () => undefined) };
}

function cacheAt(cachedAt: string): MobileVideoCatalogCache {
  return {
    read: jest.fn(async () => ({ envelope: { cachedAt, video: VIDEO }, catalog: VIDEO })),
    write: jest.fn(async () => undefined),
  };
}

describe('mobile video catalog', () => {
  test('downloads the video catalog from its own file, never pricing.json', async () => {
    const fetcher = network();
    const cache = emptyCache();
    const result = await loadMobileVideoCatalog({
      cache,
      fetcher: fetcher as unknown as typeof fetch,
      now: NOW,
    });
    expect(result.source).toBe('network');
    expect(result.catalog.models).toHaveLength(6);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const url = String(fetcher.mock.calls[0]![0]);
    expect(url).toBe('https://promptspend.com/data/v2/video.json');
    expect(url).not.toContain('pricing');
    expect(cache.write).toHaveBeenCalledWith({ cachedAt: NOW.toISOString(), video: VIDEO });
  });

  test('rejects a text price catalog served in its place', async () => {
    const textCatalog = {
      schemaVersion: 2,
      generatedAt: NOW.toISOString(),
      providers: [{ id: 'test', name: 'Test', country: 'US' }],
      models: [{ id: 'text-model', providerId: 'test', pricing: { input: 1, output: 2 } }],
    };
    await expect(
      loadMobileVideoCatalog({
        cache: emptyCache(),
        fetcher: network(textCatalog) as unknown as typeof fetch,
        now: NOW,
      }),
    ).rejects.toThrow('Video prices are unavailable');
    expect(() => validatedVideoCatalog(textCatalog)).toThrow();
  });

  test('rejects an image price catalog served in its place, and an image row inside a video file', async () => {
    const imageCatalog = {
      schemaVersion: 1,
      section: 'images',
      generatedAt: NOW.toISOString(),
      catalogHash: '0123456789abcdef',
      providers: VIDEO.providers,
      models: [
        {
          id: 'xai-test-image',
          vendorModelId: 'test-image',
          providerId: 'xai',
          displayName: 'Test Image',
          status: 'current',
          billing: 'per-image',
          prices: [{ size: '1K', quality: 'standard', usd: 0.04, basis: 'list' }],
          provenance: { source: 'vendor', lastVerified: '2026-12-19', verifiedUrl: 'https://docs.x.ai/' },
        },
      ],
    };
    await expect(
      loadMobileVideoCatalog({
        cache: emptyCache(),
        fetcher: network(imageCatalog) as unknown as typeof fetch,
        now: NOW,
      }),
    ).rejects.toThrow('Video prices are unavailable');
    // Even labeled as video, an image-priced row fails the shared validator.
    expect(() => validatedVideoCatalog({ ...imageCatalog, section: 'video' })).toThrow(
      'Invalid video catalog',
    );
  });

  test('rejects a video catalog that fails the shared validator', () => {
    const broken = videoCatalogFixture();
    broken.models[0] = { ...broken.models[0]!, prices: [] };
    expect(() => validatedVideoCatalog(broken)).toThrow();
    const unpriced = videoCatalogFixture();
    unpriced.models[1] = {
      ...unpriced.models[1]!,
      prices: [{ resolution: '720p', audio: 'any', usdPerSecond: 0, basis: 'list' }],
    };
    expect(() => validatedVideoCatalog(unpriced)).toThrow('Invalid video catalog');
  });

  test('falls back to a validated copy under a day old', async () => {
    const result = await loadMobileVideoCatalog({
      cache: cacheAt(new Date(NOW.getTime() - 60 * 60 * 1000).toISOString()),
      fetcher: failedNetwork(),
      now: NOW,
    });
    expect(result.source).toBe('cache');
    expect(result.warning).toMatch(/could not be refreshed/);
  });

  test('fails closed when the only copy is older than a day', async () => {
    await expect(
      loadMobileVideoCatalog({
        cache: cacheAt(new Date(NOW.getTime() - VIDEO_CATALOG_MAX_AGE_MS - 1).toISOString()),
        fetcher: failedNetwork(),
        now: NOW,
      }),
    ).rejects.toThrow('Video prices are unavailable');
  });

  test('fails closed on an HTTP error with no cached copy', async () => {
    await expect(
      loadMobileVideoCatalog({
        cache: emptyCache(),
        fetcher: jest.fn(async () => response(null, false, 503)) as unknown as typeof fetch,
        now: NOW,
      }),
    ).rejects.toThrow('Video prices are unavailable');
  });

  test('parses only valid cache records', () => {
    expect(parseVideoCacheRecord({ cachedAt: NOW.toISOString(), video: VIDEO })?.catalog.models).toHaveLength(
      6,
    );
    expect(parseVideoCacheRecord({ cachedAt: 'nope', video: VIDEO })).toBeNull();
    expect(parseVideoCacheRecord({ cachedAt: NOW.toISOString(), video: { section: 'text' } })).toBeNull();
    expect(parseVideoCacheRecord(null)).toBeNull();
  });

  test('freshness is under a day and never in the future', () => {
    expect(isVideoCatalogFresh(new Date(NOW.getTime() - 1000), NOW)).toBe(true);
    expect(isVideoCatalogFresh(new Date(NOW.getTime() + 1000), NOW)).toBe(false);
    expect(isVideoCatalogFresh(null, NOW)).toBe(false);
  });
});
