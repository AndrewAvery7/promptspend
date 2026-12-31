/// <reference types="node" />
/**
 * "No mixing" in the phone app, mirroring the website's
 * src/lib/video/no-mixing.test.ts: a video price (per second) can never reach
 * a text screen (per token) or an image screen (per image), and the Video
 * section never reads either of their catalogs.
 *
 *   1. Files. Only the Video section's own files open the video catalog or
 *      import video code; every text and image file stays clear, and the video
 *      files never open the text or image catalog.
 *   2. Data. No video model is in the text catalog, the text loader rejects
 *      the video file if it is ever served in pricing.json's place, and the
 *      video loader rejects the text file served in its place.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

import { Catalog, type PricingCatalog, type VideoCatalog } from '@promptspend/core';

import { loadMobileCatalog, type MobileCatalogCache } from '@/data/catalog';
import { loadMobileVideoCatalog, type MobileVideoCatalogCache } from '@/data/videoCatalog';

const APP = resolve(__dirname, '../../..');
const REPO = resolve(APP, '../..');

/** The Video section's shipped files. */
const SHIPPED_VIDEO_FILES = [
  'src/app/video.tsx',
  'src/components/VideoSection.tsx',
  'src/data/videoCatalog.ts',
  'src/lib/videoModels.ts',
];

/** Every file allowed to touch video prices: the section and its tests. */
const VIDEO_FILES = new Set([
  ...SHIPPED_VIDEO_FILES,
  'src/lib/testing/videoCatalogFixture.ts',
  'src/data/__tests__/videoCatalog-test.ts',
  'src/lib/__tests__/videoModels-test.ts',
  'src/lib/__tests__/videoNoMixing-test.ts',
  'src/app/__tests__/videoScreen-test.tsx',
  // The alert list's names: ids, names, vendors and countries, never a price.
  'src/data/alertMediaModels.ts',
  'src/data/__tests__/alertMediaModels-test.ts',
]);

/** Anything that reaches video prices: the file, the loader, the helpers, the shared math. */
const VIDEO_REFERENCE =
  /video\.json|@\/data\/videoCatalog|@\/lib\/videoModels|@\/components\/VideoSection|core\/video\/|videoCatalogFixture|\bVideoCatalog\b|\bVideoModel\b/;

/** Anything that reaches text or image prices. */
const OTHER_PRICES =
  /pricing\.json|images\.json|@\/data\/catalog\b|imageCatalog|imageModels|ImagesSection|core\/images\/|core\/pricing\/|core\/engine\/|\bPricingCatalog\b|\bImageCatalog\b|\bImageModel\b/;

/** The files that load or show text or image prices. None may reach video prices. */
const OTHER_FILES = [
  'src/data/catalog.ts',
  'src/app/home.tsx',
  'src/app/estimate.tsx',
  'src/app/compare.tsx',
  'src/app/receipt.tsx',
  'src/app/data.tsx',
  'src/components/ModelSheet.tsx',
  'src/components/ModelDetails.tsx',
  'src/components/ComparisonResult.tsx',
  'src/components/PriceList.tsx',
  'src/components/EstimateResult.tsx',
  'src/lib/comparison.ts',
  'src/state/useLaunchState.tsx',
  'src/app/images.tsx',
  'src/components/ImagesSection.tsx',
  'src/data/imageCatalog.ts',
  'src/lib/imageModels.ts',
];

/** Per-token wording: a video screen prices by the second, never by the token. */
const PER_TOKEN = /per\s+(1m|million)\s+tokens?|per[\s-]token|\/\s*1M\b/i;

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(full);
  }
  return out;
}

const relativeToApp = (file: string) => relative(APP, file).replace(/\\/g, '/');
const read = (file: string) => readFileSync(resolve(APP, file), 'utf8');

describe('no video mixing in the app: files', () => {
  test('only the Video section reaches video prices', () => {
    const offenders = walk(resolve(APP, 'src'))
      .map(relativeToApp)
      .filter((file) => !VIDEO_FILES.has(file))
      .filter((file) => VIDEO_REFERENCE.test(read(file)));
    expect(offenders).toEqual([]);
  });

  test.each(OTHER_FILES)('%s never reaches video prices', (file) => {
    expect(read(file)).not.toMatch(VIDEO_REFERENCE);
  });

  test.each(SHIPPED_VIDEO_FILES.filter((f) => f !== 'src/data/videoCatalog.ts'))(
    '%s never reaches text or image prices',
    (file) => {
      expect(read(file)).not.toMatch(OTHER_PRICES);
    },
  );

  test('the video loader reads only its own file', () => {
    const video = read('src/data/videoCatalog.ts');
    expect(video).toMatch(/data\/v2\/video\.json'/);
    // Its comment names the other files to say it never reads them; no string or import may.
    expect(video).not.toMatch(/(pricing|images)\.json'/);
    expect(video).not.toMatch(/from '@\/data\/(catalog|imageCatalog)'|core\/(images|pricing|engine)\//);
  });

  test.each(SHIPPED_VIDEO_FILES)('%s has no per-token wording', (file) => {
    expect(read(file)).not.toMatch(PER_TOKEN);
  });
});

describe('no video mixing in the app: data', () => {
  const TEXT = JSON.parse(readFileSync(resolve(REPO, 'public/data/pricing.json'), 'utf8')) as PricingCatalog;
  const VIDEO = JSON.parse(readFileSync(resolve(REPO, 'public/data/video.json'), 'utf8')) as VideoCatalog;

  test('the text catalog the app builds finds no video model, by id or vendor id', () => {
    const catalog = new Catalog(TEXT);
    const ids = VIDEO.models.flatMap((m) => [m.id, m.vendorModelId]);
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) expect(catalog.get(id)).toBeUndefined();
    const selectable = new Set(catalog.selectableModels.map((m) => m.id));
    expect(ids.filter((id) => selectable.has(id))).toEqual([]);
  });

  test('the text loader refuses the video file served as pricing.json', async () => {
    const fetcher = jest.fn(async (input: RequestInfo | URL) => ({
      ok: true,
      status: 200,
      json: async () => (String(input).includes('pricing.json') ? VIDEO : null),
    })) as unknown as typeof fetch;
    const cache: MobileCatalogCache = { read: async () => null, write: async () => undefined };
    await expect(loadMobileCatalog({ cache, fetcher })).rejects.toThrow('Pricing is unavailable');
  });

  test('the video loader refuses the text file served as video.json', async () => {
    const fetcher = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => TEXT,
    })) as unknown as typeof fetch;
    const cache: MobileVideoCatalogCache = { read: async () => null, write: async () => undefined };
    await expect(loadMobileVideoCatalog({ cache, fetcher })).rejects.toThrow('Video prices are unavailable');
  });

  test('the real video file passes the loader the app uses', async () => {
    const fetcher = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => VIDEO,
    })) as unknown as typeof fetch;
    const cache: MobileVideoCatalogCache = { read: async () => null, write: async () => undefined };
    const result = await loadMobileVideoCatalog({ cache, fetcher, now: new Date(VIDEO.generatedAt) });
    expect(result.catalog.models.length).toBe(VIDEO.models.length);
  });
});
