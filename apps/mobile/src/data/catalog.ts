import { Catalog, isSyncStatus, readPricingCatalog, type SyncStatus } from '@promptspend/core';

import { readPriceFile, savedPricesNotice, skippedNotice, writePriceFile } from './priceFiles';

// The numbered address: a later format gets its own number, so an app that
// cannot read it is never handed it. See scripts/build-pages.ts.
const PRICING_URL = 'https://promptspend.com/data/v2/pricing.json';
const HEALTH_URL = 'https://promptspend.com/data/v2/sync-status.json';
const CACHE_FILE = 'promptspend-pricing-v2.json';
export const MOBILE_CATALOG_TIMEOUT_MS = 8_000;

type CatalogSource = 'network' | 'cache';

export interface CacheEnvelope {
  cachedAt: string;
  health: unknown;
  pricing: unknown;
}

export interface CachedCatalog {
  envelope: CacheEnvelope;
  catalog: Catalog;
  skipped?: string[];
}

export interface MobileCatalogCache {
  read(): Promise<CachedCatalog | null>;
  write(envelope: CacheEnvelope): Promise<void>;
}

export interface MobileCatalogResult {
  catalog: Catalog;
  source: CatalogSource;
  refreshedAt: Date;
  warning: string | null;
}

interface LoadCatalogOptions {
  cache?: MobileCatalogCache;
  fetcher?: typeof fetch;
  /** A clock, rather than a request-start snapshot, lets fallback recheck age. */
  now?: Date | (() => Date);
  timeoutMs?: number;
}

interface ReadCatalog {
  catalog: Catalog;
  /** Models this version of the app cannot read, left out. */
  skipped: string[];
}

function validatedCatalog(pricing: unknown, health: unknown): ReadCatalog {
  const { catalog: file, skipped } = readPricingCatalog(pricing);
  const catalog = new Catalog(file, isSyncStatus(health) ? health : null);
  if (catalog.primaryModels.length === 0) throw new Error('Catalog has no primary models');
  return { catalog, skipped };
}

export function parseCacheRecord(value: unknown): CachedCatalog | null {
  if (typeof value !== 'object' || value === null) return null;
  const envelope = value as Partial<CacheEnvelope>;
  if (typeof envelope.cachedAt !== 'string' || Number.isNaN(Date.parse(envelope.cachedAt))) return null;
  const completeEnvelope: CacheEnvelope = {
    cachedAt: envelope.cachedAt,
    health: envelope.health,
    pricing: envelope.pricing,
  };
  try {
    return {
      envelope: completeEnvelope,
      ...validatedCatalog(completeEnvelope.pricing, completeEnvelope.health),
    };
  } catch {
    return null;
  }
}

const DEVICE_CACHE: MobileCatalogCache = {
  read: async () => parseCacheRecord(await readPriceFile(CACHE_FILE)),
  write: (envelope) => writePriceFile(CACHE_FILE, envelope),
};

async function fetchJson(url: string, fetcher: typeof fetch, timeoutMs: number): Promise<unknown> {
  const controller = new AbortController();
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timeout = setTimeout(() => {
      controller.abort();
      reject(new Error('Request timed out'));
    }, timeoutMs);
  });

  try {
    // Keep the deadline alive until the body has also been downloaded and
    // decoded. Receiving headers does not mean a response has finished.
    return await Promise.race([
      (async () => {
        const response = await fetcher(url, { cache: 'no-cache', signal: controller.signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return (await response.json()) as unknown;
      })(),
      timeoutPromise,
    ]);
  } finally {
    if (timeout !== undefined) clearTimeout(timeout);
  }
}

/**
 * The prices saved on this device, however old: the screen says how old.
 * Shown at once on opening, while a new download is on its way.
 */
export async function readSavedCatalog(
  options: Pick<LoadCatalogOptions, 'cache'> = {},
): Promise<MobileCatalogResult | null> {
  // An unreadable copy is the same as no copy.
  const cached = await (options.cache ?? DEVICE_CACHE).read().catch(() => null);
  const refreshedAt = cached && new Date(cached.envelope.cachedAt);
  if (!cached || !refreshedAt) return null;
  return {
    catalog: cached.catalog,
    source: 'cache',
    refreshedAt,
    warning: skippedNotice(cached.skipped ?? []),
  };
}

/**
 * Load a validated catalog without making startup depend on the network.
 *
 * If the download fails, the last validated one is used, whatever its age
 * (owner decision 2026-12-30). From a day old, every screen that shows a price
 * says when it was last checked.
 */
export async function loadMobileCatalog(options: LoadCatalogOptions = {}): Promise<MobileCatalogResult> {
  const configuredNow = options.now;
  const clock = typeof configuredNow === 'function' ? configuredNow : () => configuredNow ?? new Date();
  const cache = options.cache ?? DEVICE_CACHE;

  try {
    const fetcher = options.fetcher ?? fetch;
    const timeoutMs = options.timeoutMs ?? MOBILE_CATALOG_TIMEOUT_MS;
    const [pricing, health] = await Promise.all([
      fetchJson(PRICING_URL, fetcher, timeoutMs),
      fetchJson(HEALTH_URL, fetcher, timeoutMs).catch(() => null),
    ]);
    const { catalog, skipped } = validatedCatalog(pricing, health);
    const now = clock();
    // Cache writes are best effort: usable, freshly validated network data
    // must not be replaced with old data just because the disk is full.
    await cache.write({ cachedAt: now.toISOString(), health, pricing }).catch(() => undefined);
    const freshness = catalog.freshness(now);
    const freshnessWarning =
      freshness.level === 'unknown'
        ? 'Current prices loaded, but source-check freshness evidence is unavailable.'
        : freshness.level === 'stale'
          ? 'The pricing sync reports stale or degraded source-check evidence. Review the date before relying on this estimate.'
          : null;
    const warning = [skippedNotice(skipped), freshnessWarning].filter(Boolean).join(' ') || null;
    return { catalog, source: 'network', refreshedAt: now, warning };
  } catch {
    const saved = await readSavedCatalog({ cache });
    if (!saved) {
      throw new Error('Pricing is unavailable until PromptSpend can download a current validated catalog.');
    }
    return {
      ...saved,
      warning:
        [savedPricesNotice('', saved.refreshedAt, clock()), saved.warning].filter(Boolean).join(' ') || null,
    };
  }
}

export type { CatalogSource, SyncStatus };
