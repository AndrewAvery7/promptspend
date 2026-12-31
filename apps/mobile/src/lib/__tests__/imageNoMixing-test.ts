/// <reference types="node" />
/**
 * "No mixing" in the phone app, mirroring the website's
 * src/lib/images/no-mixing.test.ts: image prices can never reach a text
 * screen, picker or comparison.
 *
 *   1. Files. Only the Images section's own files open the image catalog or
 *      import image code; every text screen and the text loader stay clear.
 *   2. Data. No image model is in the text catalog, and the text loader
 *      rejects the image file if it is ever served in pricing.json's place.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

import { Catalog, type ImageCatalog, type PricingCatalog } from '@promptspend/core';

import { loadMobileCatalog, type MobileCatalogCache } from '@/data/catalog';

const APP = resolve(__dirname, '../../..');
const REPO = resolve(APP, '../..');

/** The Images section's own files: the only ones allowed to touch image prices. */
const IMAGE_FILES = new Set([
  'src/app/images.tsx',
  'src/components/ImagesSection.tsx',
  'src/data/imageCatalog.ts',
  'src/lib/imageModels.ts',
  'src/lib/testing/imageCatalogFixture.ts',
  'src/data/__tests__/imageCatalog-test.ts',
  'src/lib/__tests__/imageModels-test.ts',
  'src/lib/__tests__/imageNoMixing-test.ts',
  'src/app/__tests__/imagesScreen-test.tsx',
  // The alert list's names: ids, names, vendors and countries, never a price.
  'src/data/alertMediaModels.ts',
  'src/data/__tests__/alertMediaModels-test.ts',
]);

/** Anything that reaches image prices: the file, the loader, the helpers, the shared math. */
const IMAGE_REFERENCE =
  /images\.json|@\/data\/imageCatalog|@\/lib\/imageModels|@\/components\/ImagesSection|core\/images\/|imageCatalogFixture|\bImageCatalog\b|\bImageModel\b/;

/** The files that load or show text prices. None may reach image prices. */
const TEXT_FILES = [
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
];

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(full);
  }
  return out;
}

const relativeToApp = (file: string) => relative(APP, file).replace(/\\/g, '/');

describe('no mixing in the app: files', () => {
  test('only the Images section reaches image prices', () => {
    const offenders = walk(resolve(APP, 'src'))
      .map(relativeToApp)
      .filter((file) => !IMAGE_FILES.has(file))
      .filter((file) => IMAGE_REFERENCE.test(readFileSync(resolve(APP, file), 'utf8')));
    expect(offenders).toEqual([]);
  });

  test.each(TEXT_FILES)('%s never reaches image prices', (file) => {
    expect(readFileSync(resolve(APP, file), 'utf8')).not.toMatch(IMAGE_REFERENCE);
  });

  test('the text loader reads pricing.json and the image loader reads only its own file', () => {
    const text = readFileSync(resolve(APP, 'src/data/catalog.ts'), 'utf8');
    const images = readFileSync(resolve(APP, 'src/data/imageCatalog.ts'), 'utf8');
    expect(text).toMatch(/pricing\.json/);
    expect(images).toMatch(/data\/images\.json/);
    expect(images).not.toMatch(/pricing\.json'/);
  });
});

describe('no mixing in the app: data', () => {
  const TEXT = JSON.parse(readFileSync(resolve(REPO, 'public/data/pricing.json'), 'utf8')) as PricingCatalog;
  const IMAGES = JSON.parse(readFileSync(resolve(REPO, 'public/data/images.json'), 'utf8')) as ImageCatalog;

  test('the text catalog the app builds finds no image model, by id or vendor id', () => {
    const catalog = new Catalog(TEXT);
    const ids = IMAGES.models.flatMap((m) => [m.id, m.vendorModelId]);
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) expect(catalog.get(id)).toBeUndefined();
    const selectable = new Set(catalog.selectableModels.map((m) => m.id));
    expect(ids.filter((id) => selectable.has(id))).toEqual([]);
  });

  test('the text loader refuses the image file served as pricing.json', async () => {
    const fetcher = jest.fn(async (input: RequestInfo | URL) => ({
      ok: true,
      status: 200,
      json: async () => (String(input).includes('pricing.json') ? IMAGES : null),
    })) as unknown as typeof fetch;
    const cache: MobileCatalogCache = { read: async () => null, write: async () => undefined };
    await expect(loadMobileCatalog({ cache, fetcher })).rejects.toThrow('Pricing is unavailable');
  });
});
