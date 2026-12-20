/**
 * The video-model catalog, loaded the way `catalog.ts` loads the text one,
 * but from its own file and its own cache.
 *
 * Video prices live in https://promptspend.com/data/video.json, never in
 * pricing.json or the image catalog, and this is the only app file that opens
 * it. The text loader (`catalog.ts`) never reads it, the text and image screens
 * never import this file, and this file never reads the other two catalogs:
 * `src/lib/__tests__/videoNoMixing-test.ts` and the website's
 * `src/lib/video/no-mixing.test.ts` hold both lines.
 */
import { assertVideoCatalog, type VideoCatalog } from '@promptspend/core';
import { looksLikeVideoCatalog } from '@promptspend/core/video/estimate';
import { Platform } from 'react-native';

const VIDEO_URL = 'https://promptspend.com/data/video.json';
const CACHE_FILE = 'promptspend-video-v1.json';
export const VIDEO_CATALOG_MAX_AGE_MS = 24 * 60 * 60 * 1000;
export const VIDEO_CATALOG_TIMEOUT_MS = 8_000;

export interface VideoCacheEnvelope {
  cachedAt: string;
  video: unknown;
}

export interface MobileVideoCatalogCache {
  read(): Promise<{ envelope: VideoCacheEnvelope; catalog: VideoCatalog } | null>;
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

/** The full validator from the shared core, after a cheap shape check. */
export function validatedVideoCatalog(value: unknown): VideoCatalog {
  if (!looksLikeVideoCatalog(value)) throw new Error('Not a video catalog');
  assertVideoCatalog(value);
  if (value.models.length === 0) throw new Error('Video catalog has no models');
  return value;
}

export function parseVideoCacheRecord(
  value: unknown,
): { envelope: VideoCacheEnvelope; catalog: VideoCatalog } | null {
  if (typeof value !== 'object' || value === null) return null;
  const envelope = value as Partial<VideoCacheEnvelope>;
  if (typeof envelope.cachedAt !== 'string' || Number.isNaN(Date.parse(envelope.cachedAt))) return null;
  try {
    return {
      envelope: { cachedAt: envelope.cachedAt, video: envelope.video },
      catalog: validatedVideoCatalog(envelope.video),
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

async function readDeviceCache(): Promise<{ envelope: VideoCacheEnvelope; catalog: VideoCatalog } | null> {
  if (Platform.OS === 'web') return null;
  try {
    const { File, Paths } = await import('expo-file-system');
    const cacheFile = new File(Paths.cache, CACHE_FILE);
    if (!cacheFile.exists) return null;
    return parseVideoCacheRecord(JSON.parse(await cacheFile.text()));
  } catch {
    return null;
  }
}

async function writeDeviceCache(envelope: VideoCacheEnvelope): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const { File, Paths } = await import('expo-file-system');
    new File(Paths.cache, CACHE_FILE).write(JSON.stringify(envelope));
  } catch {
    // A full or read-only device must not stop the Video section working.
  }
}

const DEVICE_CACHE: MobileVideoCatalogCache = { read: readDeviceCache, write: writeDeviceCache };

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

/**
 * Download and validate the video catalog. A good download is cached for up to
 * 24 hours; if a refresh fails, only a still-current validated copy is used.
 * Older prices fail closed, exactly like the text catalog.
 */
export async function loadMobileVideoCatalog(
  options: LoadVideoCatalogOptions = {},
): Promise<MobileVideoCatalogResult> {
  const configuredNow = options.now;
  const clock = typeof configuredNow === 'function' ? configuredNow : () => configuredNow ?? new Date();
  const cache = options.cache ?? DEVICE_CACHE;
  const cached = await cache.read().catch(() => null);
  try {
    const video = await fetchJson(
      VIDEO_URL,
      options.fetcher ?? fetch,
      options.timeoutMs ?? VIDEO_CATALOG_TIMEOUT_MS,
    );
    const catalog = validatedVideoCatalog(video);
    const now = clock();
    await cache.write({ cachedAt: now.toISOString(), video }).catch(() => undefined);
    return { catalog, source: 'network', refreshedAt: now, warning: null };
  } catch {
    if (cached && isVideoCatalogFresh(new Date(cached.envelope.cachedAt), clock())) {
      return {
        catalog: cached.catalog,
        source: 'cache',
        refreshedAt: new Date(cached.envelope.cachedAt),
        warning: 'Live video prices could not be refreshed. Showing the last validated download.',
      };
    }
    throw new Error(
      'Video prices are unavailable until PromptSpend can download a current validated catalog.',
    );
  }
}
