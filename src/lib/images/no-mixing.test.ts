/**
 * "No mixing": the text tools can never show an image price.
 *
 * Image prices live in public/data/images.json and text prices in
 * public/data/pricing.json. These tests hold that line from three sides:
 *
 *   1. Files. Only the image section's own code may open images.json. Every
 *      text tool (calculator, comparisons, find-cheaper, MCP, VS Code
 *      extension, pricing API, Chrome data, phone app) reads pricing.json and
 *      never the image file.
 *   2. Data. No id is in both files, a row from one file is rejected by the
 *      other file's validator, and the text catalog holds no image-shaped row.
 *   3. Behavior. The text Catalog, the calculator's model list, comparisons,
 *      find-cheaper and the capability score return zero image models, even
 *      when asked for one by name.
 *
 * The MCP server's own answer for an image id (a pointer to /images/) is
 * tested in mcp/src/tools.test.ts, where its tools live.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Catalog } from '@/lib/pricing/catalog';
import { validateCatalog, type PricingCatalog } from '@/lib/pricing/types';
import { compareModels } from '@/lib/engine/cost';
import { findCheaperModels } from '@/lib/select/cheaper';
import { validateImageCatalog, type ImageCatalog } from './types';
import { FIXTURE_PER_IMAGE, FIXTURE_TOKEN_BILLED, fixtureImageCatalog } from './test-fixtures';

const ROOT = resolve(__dirname, '../../..');
const read = (path: string) => readFileSync(resolve(ROOT, path), 'utf8');
const TEXT = JSON.parse(read('public/data/pricing.json')) as PricingCatalog;
const IMAGES = JSON.parse(read('public/data/images.json')) as ImageCatalog;

/** Real image rows plus the fixture rows, so the guard bites before any real row exists. */
const IMAGE_IDS = [
  ...new Set(
    [...IMAGES.models, FIXTURE_PER_IMAGE, FIXTURE_TOKEN_BILLED].flatMap((m) => [m.id, m.vendorModelId]),
  ),
];

/** Files allowed to open the image catalog. Adding one is a deliberate act. */
const IMAGE_FILE_READERS = new Set([
  'packages/core/src/images/types.ts',
  'scripts/validate-catalog.ts',
  'scripts/lib/image-catalog.ts',
  'scripts/verify-vendors.ts',
  'scripts/lib/media-check.ts',
  'src/components/Flag.test.tsx',
  'src/lib/images/no-mixing.test.ts',
  // The video section's no-mixing test checks that no id is in both media files.
  'src/lib/video/no-mixing.test.ts',
  'scripts/lib/media-check.test.ts',
  // The alarm on the daily checks opens that step's report
  // (vendor-check-images.json), never the catalog: it reads no price.
  'scripts/watch-checks.ts',
  // Lists the rows each catalog flags for a person, section by section, in one
  // GitHub issue. It reads flags and notes, and writes no catalog.
  'scripts/review-inbox.ts',
  'scripts/lib/review-inbox.ts',
  // The image section's own pages: they build, check and describe /images/.
  'scripts/build-pages.ts',
  'scripts/check-pages.ts',
  'src/chrome/image-estimator.ts',
  'src/lib/seo/image-pages.ts',
  // llms.txt links the image catalog in its own, per-image section.
  'src/lib/seo/llms.ts',
  // The phone app's Images section: its own loader and the tests that hold
  // the app's own no-mixing line (apps/mobile/src/lib/__tests__/imageNoMixing-test.ts).
  'apps/mobile/src/data/imageCatalog.ts',
  'apps/mobile/src/data/__tests__/imageCatalog-test.ts',
  'apps/mobile/src/data/__tests__/alertMediaModels-test.ts',
  'apps/mobile/src/lib/__tests__/imageNoMixing-test.ts',
  // These check that released apps can read each published file. They look
  // at one catalog at a time and never use a price.
  'scripts/lib/released-apps.test.ts',
  // Builds each section's pages from its own catalog and checks how they write
  // prices and dates. It never compares one section's price with another's.
  'src/lib/seo/written-style.test.ts',
  'packages/core/src/pricing/tolerant.test.ts',
  // Price alerts tell image and video news beside text news, each in its own unit.
  'scripts/notify-alerts.ts',
  // The alert sign-up lists models to follow. It reads names, never a price.
  'src/lib/alerts/media-models.ts',
  // The weekly email's "promotions ending soon" reads each file's end dates.
  'worker/src/catalog-status.ts',
  'worker/src/catalog-status.test.ts',
  'src/components/AlertsPanel.test.tsx',
]);

/** Every text tool, by the file that loads its prices. Each must read pricing.json. */
const TEXT_TOOLS: Record<string, string> = {
  'MCP server': 'mcp/src/catalog.ts',
  'VS Code extension': 'vscode/src/catalog.ts',
  'pricing API': 'api/wrangler.jsonc',
  'Chrome data / homepage shell': 'scripts/build-chrome-data.ts',
  'phone app': 'apps/mobile/src/data/catalog.ts',
  'website data loader': 'src/config.ts',
};

const SCANNED = [
  'src',
  'scripts',
  'mcp/src',
  'vscode/src',
  'api/src',
  'apps/mobile/src',
  'packages',
  'worker',
  'github-action',
];

function walk(dir: string, out: string[] = []): string[] {
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const name of entries) {
    if (name === 'node_modules' || name === 'dist' || name.startsWith('.')) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx|js|mjs|cjs|jsonc)$/.test(name)) out.push(full);
  }
  return out;
}

describe('no mixing: files', () => {
  it('only the image section opens images.json', () => {
    const offenders = SCANNED.flatMap((dir) => walk(resolve(ROOT, dir)))
      .map((file) => relative(ROOT, file).replace(/\\/g, '/'))
      .filter((file) => !IMAGE_FILE_READERS.has(file) && !file.startsWith('src/lib/images/'))
      .filter((file) => readFileSync(resolve(ROOT, file), 'utf8').includes('images.json'));
    expect(offenders, 'A text tool must never open the image catalog').toEqual([]);
  });

  it.each(Object.entries(TEXT_TOOLS))('the %s reads pricing.json and not images.json', (_tool, file) => {
    const source = read(file);
    expect(source).toMatch(/pricing\.json/);
    expect(source).not.toMatch(/images\.json/);
    expect(source).not.toMatch(/lib\/images|core\/src\/images/);
  });
});

describe('no mixing: data', () => {
  it('no id is in both catalogs', () => {
    const textIds = new Set(TEXT.models.map((m) => m.id.toLowerCase()));
    expect(IMAGE_IDS.filter((id) => textIds.has(id.toLowerCase()))).toEqual([]);
  });

  it('the text catalog holds no image-generation model', () => {
    const imageish = /(^|[-.])(image|imagen|nano-banana|seedream|seededit|imagine)([-.]|$)/i;
    expect(TEXT.models.filter((m) => imageish.test(m.id)).map((m) => m.id)).toEqual([]);
  });

  it('the text validator rejects an image row', () => {
    for (const row of [FIXTURE_PER_IMAGE, FIXTURE_TOKEN_BILLED]) {
      const mixed = structuredClone(TEXT) as PricingCatalog;
      mixed.models.push(row as unknown as PricingCatalog['models'][number]);
      expect(validateCatalog(mixed).length).toBeGreaterThan(0);
    }
  });

  it('the image validator rejects a text row', () => {
    const textRow = structuredClone(TEXT.models.find((m) => m.providerId === 'google')!);
    const cat = fixtureImageCatalog([]);
    const errors = validateImageCatalog({ ...cat, models: [textRow] });
    expect(errors.length).toBeGreaterThan(0);
  });

  it('the real image file is valid and only image-shaped', () => {
    expect(validateImageCatalog(IMAGES)).toEqual([]);
    expect(IMAGES.section).toBe('images');
  });
});

describe('no mixing: behavior of the text tools', () => {
  const catalog = new Catalog(TEXT);

  it('the text Catalog cannot find an image model by id', () => {
    for (const id of IMAGE_IDS) expect(catalog.get(id), id).toBeUndefined();
  });

  it('the calculator, comparisons and capability score list zero image models', () => {
    const ids = new Set(IMAGE_IDS);
    expect(catalog.models.filter((m) => ids.has(m.id))).toEqual([]);
    expect(catalog.selectableModels.filter((m) => ids.has(m.id))).toEqual([]);
    const rows = compareModels(
      catalog.selectableModels.slice(0, 20),
      { systemTokens: 500, userTokens: 500, outputTokens: 500, turns: 1 },
      { conversationsPerDay: 100, daysPerMonth: 30 } as never,
    );
    expect(rows.some((r) => ids.has(r.model.id))).toBe(false);
    expect(catalog.models.filter((m) => m.capabilityIndex !== undefined && ids.has(m.id))).toEqual([]);
  });

  it('find-cheaper never offers an image model', () => {
    const ids = new Set(IMAGE_IDS);
    for (const target of catalog.selectableModels
      .filter((m) => m.capabilityIndex !== undefined)
      .slice(0, 15)) {
      const { cheaper } = findCheaperModels(catalog, target, { minCapability: 0 });
      expect(cheaper.some((row) => ids.has(row.model.id))).toBe(false);
    }
  });
});
