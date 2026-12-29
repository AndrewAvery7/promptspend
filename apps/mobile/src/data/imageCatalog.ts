/**
 * The image-model catalog, loaded the way `catalog.ts` loads the text one,
 * but from its own file and its own cache.
 *
 * Image prices live in https://promptspend.com/data/images.json, never in
 * pricing.json, and this is the only app file that opens it. The text loader
 * (`catalog.ts`) never reads it, and the text screens never import this file:
 * `src/lib/__tests__/imageNoMixing-test.ts` and the website's
 * `src/lib/images/no-mixing.test.ts` hold both lines.
 */
import { readImageCatalog, type ImageCatalog } from '@promptspend/core';
import { looksLikeImageCatalog } from '@promptspend/core/images/estimate';

import { readPriceFile, skippedNotice, writePriceFile } from './priceFiles';

const IMAGES_URL = 'https://promptspend.com/data/v2/images.json';
const CACHE_FILE = 'promptspend-images-v1.json';
export const IMAGE_CATALOG_MAX_AGE_MS = 24 * 60 * 60 * 1000;
export const IMAGE_CATALOG_TIMEOUT_MS = 8_000;

export interface ImageCacheEnvelope {
  cachedAt: string;
  images: unknown;
}

interface CachedImageCatalog {
  envelope: ImageCacheEnvelope;
  catalog: ImageCatalog;
  skipped?: string[];
}

export interface MobileImageCatalogCache {
  read(): Promise<CachedImageCatalog | null>;
  write(envelope: ImageCacheEnvelope): Promise<void>;
}

export interface MobileImageCatalogResult {
  catalog: ImageCatalog;
  source: 'network' | 'cache';
  refreshedAt: Date;
  warning: string | null;
}

interface LoadImageCatalogOptions {
  cache?: MobileImageCatalogCache;
  fetcher?: typeof fetch;
  now?: Date | (() => Date);
  timeoutMs?: number;
}

/** The shared core's reader, after a cheap shape check. Unreadable models are left out and named. */
export function validatedImageCatalog(value: unknown): { catalog: ImageCatalog; skipped: string[] } {
  if (!looksLikeImageCatalog(value)) throw new Error('Not an image catalog');
  const read = readImageCatalog(value);
  if (read.catalog.models.length === 0) throw new Error('Image catalog has no models');
  return read;
}

export function parseImageCacheRecord(value: unknown): CachedImageCatalog | null {
  if (typeof value !== 'object' || value === null) return null;
  const envelope = value as Partial<ImageCacheEnvelope>;
  if (typeof envelope.cachedAt !== 'string' || Number.isNaN(Date.parse(envelope.cachedAt))) return null;
  try {
    return {
      envelope: { cachedAt: envelope.cachedAt, images: envelope.images },
      ...validatedImageCatalog(envelope.images),
    };
  } catch {
    return null;
  }
}

export function isImageCatalogFresh(refreshedAt: Date | null | undefined, now = new Date()): boolean {
  if (!refreshedAt) return false;
  const age = now.getTime() - refreshedAt.getTime();
  return Number.isFinite(age) && age >= 0 && age < IMAGE_CATALOG_MAX_AGE_MS;
}

const DEVICE_CACHE: MobileImageCatalogCache = {
  read: async () => parseImageCacheRecord(await readPriceFile(CACHE_FILE)),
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

/** The image prices saved on this device, if still inside the 24-hour ceiling. */
export async function readSavedImageCatalog(
  options: Pick<LoadImageCatalogOptions, 'cache'> & { now?: Date } = {},
): Promise<MobileImageCatalogResult | null> {
  const cached = await (options.cache ?? DEVICE_CACHE).read().catch(() => null);
  const refreshedAt = cached && new Date(cached.envelope.cachedAt);
  if (!cached || !isImageCatalogFresh(refreshedAt, options.now)) return null;
  return {
    catalog: cached.catalog,
    source: 'cache',
    refreshedAt: refreshedAt!,
    warning: skippedNotice(cached.skipped ?? []),
  };
}

/**
 * Download and validate the image catalog. A good download is kept for up to
 * 24 hours; if a refresh fails, only a still-current validated copy is used.
 * Older prices fail closed, exactly like the text catalog.
 */
export async function loadMobileImageCatalog(
  options: LoadImageCatalogOptions = {},
): Promise<MobileImageCatalogResult> {
  const configuredNow = options.now;
  const clock = typeof configuredNow === 'function' ? configuredNow : () => configuredNow ?? new Date();
  const cache = options.cache ?? DEVICE_CACHE;
  try {
    const images = await fetchJson(
      IMAGES_URL,
      options.fetcher ?? fetch,
      options.timeoutMs ?? IMAGE_CATALOG_TIMEOUT_MS,
    );
    const { catalog, skipped } = validatedImageCatalog(images);
    const now = clock();
    await cache.write({ cachedAt: now.toISOString(), images }).catch(() => undefined);
    return { catalog, source: 'network', refreshedAt: now, warning: skippedNotice(skipped) };
  } catch {
    const saved = await readSavedImageCatalog({ cache, now: clock() });
    if (!saved) {
      throw new Error(
        'Image prices are unavailable until PromptSpend can download a current validated catalog.',
      );
    }
    return {
      ...saved,
      warning: [
        'Live image prices could not be refreshed. Showing the last validated download.',
        saved.warning,
      ]
        .filter(Boolean)
        .join(' '),
    };
  }
}
