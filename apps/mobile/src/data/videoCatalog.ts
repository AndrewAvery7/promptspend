/**
 * The video-model catalog, loaded the way `catalog.ts` loads the text one,
 * but from its own file and its own cache.
 *
 * Video prices live in https://promptspend.com/data/v2/video.json, never in
 * pricing.json or the image catalog, and this is the only app file that opens
 * it. The text loader (`catalog.ts`) never reads it, the text and image screens
 * never import this file, and this file never reads the other two catalogs:
 * `src/lib/__tests__/videoNoMixing-test.ts` and the website's
 * `src/lib/video/no-mixing.test.ts` hold both lines.
 */
import { readVideoCatalog, type VideoCatalog } from '@promptspend/core';
import { looksLikeVideoCatalog } from '@promptspend/core/video/estimate';

import { readPriceFile, skippedNotice, writePriceFile } from './priceFiles';

const VIDEO_URL = 'https://promptspend.com/data/v2/video.json';
const CACHE_FILE = 'promptspend-video-v1.json';
export const VIDEO_CATALOG_MAX_AGE_MS = 24 * 60 * 60 * 1000;
export const VIDEO_CATALOG_TIMEOUT_MS = 8_000;

export interface VideoCacheEnvelope {
  cachedAt: string;
  video: unknown;
}

interface CachedVideoCatalog {
  envelope: VideoCacheEnvelope;
  catalog: VideoCatalog;
  skipped?: string[];
}

export interface MobileVideoCatalogCache {
  read(): Promise<CachedVideoCatalog | null>;
  write(envelope: VideoCacheEnvelope): Promise<void>;
}

export interface MobileVideoCatalogResult {
  catalog: VideoCatalog;
  source: 'network' | 'cache';
  refreshedAt: Date;
  warning: string | null;
}

interface LoadVideoCatalogOptions {
  cache?: MobileVideoCatalogCache;
  fetcher?: typeof fetch;
  now?: Date | (() => Date);
  timeoutMs?: number;
}

/** The shared core's reader, after a cheap shape check. Unreadable models are left out and named. */
export function validatedVideoCatalog(value: unknown): { catalog: VideoCatalog; skipped: string[] } {
  if (!looksLikeVideoCatalog(value)) throw new Error('Not a video catalog');
  const read = readVideoCatalog(value);
  if (read.catalog.models.length === 0) throw new Error('Video catalog has no models');
  return read;
}

export function parseVideoCacheRecord(value: unknown): CachedVideoCatalog | null {
  if (typeof value !== 'object' || value === null) return null;
  const envelope = value as Partial<VideoCacheEnvelope>;
  if (typeof envelope.cachedAt !== 'string' || Number.isNaN(Date.parse(envelope.cachedAt))) return null;
  try {
    return {
      envelope: { cachedAt: envelope.cachedAt, video: envelope.video },
      ...validatedVideoCatalog(envelope.video),
    };
  } catch {
    return null;
  }
}

export function isVideoCatalogFresh(refreshedAt: Date | null | undefined, now = new Date()): boolean {
  if (!refreshedAt) return false;
  const age = now.getTime() - refreshedAt.getTime();
  return Number.isFinite(age) && age >= 0 && age < VIDEO_CATALOG_MAX_AGE_MS;
}

const DEVICE_CACHE: MobileVideoCatalogCache = {
  read: async () => parseVideoCacheRecord(await readPriceFile(CACHE_FILE)),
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

/** The video prices saved on this device, if still inside the 24-hour ceiling. */
export async function readSavedVideoCatalog(
  options: Pick<LoadVideoCatalogOptions, 'cache'> & { now?: Date } = {},
): Promise<MobileVideoCatalogResult | null> {
  const cached = await (options.cache ?? DEVICE_CACHE).read().catch(() => null);
  const refreshedAt = cached && new Date(cached.envelope.cachedAt);
  if (!cached || !isVideoCatalogFresh(refreshedAt, options.now)) return null;
  return {
    catalog: cached.catalog,
    source: 'cache',
    refreshedAt: refreshedAt!,
    warning: skippedNotice(cached.skipped ?? []),
  };
}

/**
 * Download and validate the video catalog. A good download is kept for up to
 * 24 hours; if a refresh fails, only a still-current validated copy is used.
 * Older prices fail closed, exactly like the text catalog.
 */
export async function loadMobileVideoCatalog(
  options: LoadVideoCatalogOptions = {},
): Promise<MobileVideoCatalogResult> {
  const configuredNow = options.now;
  const clock = typeof configuredNow === 'function' ? configuredNow : () => configuredNow ?? new Date();
  const cache = options.cache ?? DEVICE_CACHE;
  try {
    const video = await fetchJson(
      VIDEO_URL,
      options.fetcher ?? fetch,
      options.timeoutMs ?? VIDEO_CATALOG_TIMEOUT_MS,
    );
    const { catalog, skipped } = validatedVideoCatalog(video);
    const now = clock();
    await cache.write({ cachedAt: now.toISOString(), video }).catch(() => undefined);
    return { catalog, source: 'network', refreshedAt: now, warning: skippedNotice(skipped) };
  } catch {
    const saved = await readSavedVideoCatalog({ cache, now: clock() });
    if (!saved) {
      throw new Error(
        'Video prices are unavailable until PromptSpend can download a current validated catalog.',
      );
    }
    return {
      ...saved,
      warning: [
        'Live video prices could not be refreshed. Showing the last validated download.',
        saved.warning,
      ]
        .filter(Boolean)
        .join(' '),
    };
  }
}
