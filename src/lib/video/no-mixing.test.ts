/**
 * "No mixing": neither the text tools nor the image section can show a video
 * price, and a video row can never sit in either of their files.
 *
 * Video prices live in public/data/video.json, apart from text prices
 * (public/data/pricing.json) and image prices (public/data/images.json).
 * These tests hold that line from three sides:
 *
 *   1. Files. Only the video section's own code may open video.json. Every
 *      text tool (calculator, comparisons, find-cheaper, MCP, VS Code
 *      extension, pricing API, Chrome data, phone app) reads pricing.json and
 *      never the video file; the image section never reads it either.
 *   2. Data. No id is in two files, a video row is rejected by the text and
 *      image validators (and theirs by the video validator), no video row has
 *      a per-token field, and neither other catalog holds a video-shaped row.
 *   3. Behavior. The text Catalog, the calculator's model list, comparisons,
 *      find-cheaper and the capability score return zero video models, even
 *      when asked for one by name.
 *
 * The MCP server's own answer for a video id (a pointer to /video/) is tested
 * in mcp/src/tools.test.ts, where its tools live.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Catalog } from '@/lib/pricing/catalog';
import { validateCatalog, type PricingCatalog } from '@/lib/pricing/types';
import { compareModels } from '@/lib/engine/cost';
import { findCheaperModels } from '@/lib/select/cheaper';
import { validateImageCatalog, type ImageCatalog } from '@/lib/images/types';
import { FIXTURE_PER_IMAGE, fixtureImageCatalog } from '@/lib/images/test-fixtures';
import { validateVideoCatalog, type VideoCatalog } from './types';
import {
  FIXTURE_PER_SECOND,
  FIXTURE_TOKEN_BILLED,
  FIXTURE_WITH_SOUND,
  fixtureVideoCatalog,
} from './test-fixtures';

const ROOT = resolve(__dirname, '../../..');
const read = (path: string) => readFileSync(resolve(ROOT, path), 'utf8');
const TEXT = JSON.parse(read('public/data/pricing.json')) as PricingCatalog;
const IMAGES = JSON.parse(read('public/data/images.json')) as ImageCatalog;
const VIDEO = JSON.parse(read('public/data/video.json')) as VideoCatalog;

const FIXTURES = [FIXTURE_PER_SECOND, FIXTURE_WITH_SOUND, FIXTURE_TOKEN_BILLED];
/** Real video rows plus the fixture rows, so the guard bites before any real row exists. */
const VIDEO_IDS = [...new Set([...VIDEO.models, ...FIXTURES].flatMap((m) => [m.id, m.vendorModelId]))];

/** Files allowed to open the video catalog. Adding one is a deliberate act. */
const VIDEO_FILE_READERS = new Set([
  'packages/core/src/video/types.ts',
  'scripts/validate-catalog.ts',
  'src/components/Flag.test.tsx',
  'src/lib/video/no-mixing.test.ts',
  // The video section's own pages: they build, check and describe /video/.
  'scripts/build-pages.ts',
  'scripts/check-pages.ts',
  'src/chrome/video-estimator.ts',
  'src/lib/seo/video-pages.ts',
  // llms.txt links the video catalog in its own, per-second section.
  'src/lib/seo/llms.ts',
  // The phone app's Video section: its own loader and the tests that hold
  // the app's own no-mixing line (apps/mobile/src/lib/__tests__/videoNoMixing-test.ts).
  'apps/mobile/src/data/videoCatalog.ts',
  'apps/mobile/src/data/__tests__/videoCatalog-test.ts',
  'apps/mobile/src/data/__tests__/alertMediaModels-test.ts',
  'apps/mobile/src/lib/__tests__/videoNoMixing-test.ts',
  // The daily vendor-page check reads video.json in its own [video] step
  // (scripts/lib/video-check.ts), apart from the text and image steps.
  'scripts/verify-vendors.ts',
  'scripts/lib/video-check.ts',
  'scripts/lib/video-check.test.ts',
  // The alarm on the daily checks opens that step's report
  // (vendor-check-video.json), never the catalog: it reads no price.
  'scripts/watch-checks.ts',
  // Lists the rows each catalog flags for a person, section by section, in one
  // GitHub issue. It reads flags and notes, and writes no catalog.
  'scripts/review-inbox.ts',
  'scripts/lib/review-inbox.ts',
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
  'src/components/AlertsPanel.test.tsx',
]);

/** The image section's own code, which must not read video prices either. */
const IMAGE_SECTION = [
  'src/lib/images/types.ts',
  'packages/core/src/images/types.ts',
  'packages/core/src/images/estimate.ts',
  'scripts/lib/image-catalog.ts',
  'src/chrome/image-estimator.ts',
  'src/lib/seo/image-pages.ts',
];

/** Fields only a text row carries (per-token prices and the like). */
const TEXT_ONLY_FIELDS = ['pricing', 'contextWindow', 'tokenizer', 'capabilityIndex', 'maxOutputTokens'];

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
  it('only the video section opens video.json', () => {
    const offenders = SCANNED.flatMap((dir) => walk(resolve(ROOT, dir)))
      .map((file) => relative(ROOT, file).replace(/\\/g, '/'))
      .filter((file) => !VIDEO_FILE_READERS.has(file) && !file.startsWith('src/lib/video/'))
      .filter((file) => readFileSync(resolve(ROOT, file), 'utf8').includes('video.json'));
    expect(offenders, 'A text or image tool must never open the video catalog').toEqual([]);
  });

  it.each(Object.entries(TEXT_TOOLS))('the %s reads pricing.json and not video.json', (_tool, file) => {
    const source = read(file);
    expect(source).toMatch(/pricing\.json/);
    expect(source).not.toMatch(/video\.json/);
    expect(source).not.toMatch(/lib\/video|core\/src\/video/);
  });

  it.each(IMAGE_SECTION)('the image section file %s never reads video prices', (file) => {
    const source = read(file);
    expect(source).not.toMatch(/video\.json/);
    expect(source).not.toMatch(/lib\/video|core\/src\/video/);
  });
});

describe('no mixing: data', () => {
  it('no id is in two catalogs', () => {
    const taken = new Set([
      ...TEXT.models.map((m) => m.id.toLowerCase()),
      ...IMAGES.models.flatMap((m) => [m.id, m.vendorModelId]).map((id) => id.toLowerCase()),
    ]);
    expect(VIDEO_IDS.filter((id) => taken.has(id.toLowerCase()))).toEqual([]);
  });

  it('neither the text nor the image catalog holds a video-generation model', () => {
    const videoish = /(^|[-.])(veo|sora|seedance|video|t2v|i2v|happywan|happyhorse|gen4|kling)([-.]|$)/i;
    expect(TEXT.models.filter((m) => videoish.test(m.id)).map((m) => m.id)).toEqual([]);
    expect(IMAGES.models.filter((m) => videoish.test(m.id)).map((m) => m.id)).toEqual([]);
  });

  it('no video row carries a per-token or text-catalog field', () => {
    for (const m of [...VIDEO.models, ...FIXTURES]) {
      for (const field of TEXT_ONLY_FIELDS) expect(field in m, `${m.id} has ${field}`).toBe(false);
      for (const p of m.prices) expect(Object.keys(p).sort()).not.toContain('input');
    }
  });

  it('the text validator rejects a video row', () => {
    for (const row of FIXTURES) {
      const mixed = structuredClone(TEXT) as PricingCatalog;
      mixed.models.push(row as unknown as PricingCatalog['models'][number]);
      expect(validateCatalog(mixed).length).toBeGreaterThan(0);
    }
  });

  it('the image validator rejects a video row', () => {
    for (const row of FIXTURES) {
      const errors = validateImageCatalog(fixtureImageCatalog([row as never]));
      expect(errors.length, row.id).toBeGreaterThan(0);
    }
  });

  it('the video validator rejects a text row and an image row', () => {
    const textRow = structuredClone(TEXT.models.find((m) => m.providerId === 'google')!);
    expect(validateVideoCatalog({ ...fixtureVideoCatalog([]), models: [textRow] }).length).toBeGreaterThan(0);
    const imageRow = structuredClone({ ...FIXTURE_PER_IMAGE, id: 'xai-grok-imagine-image-2-0' });
    expect(validateVideoCatalog({ ...fixtureVideoCatalog([]), models: [imageRow] }).length).toBeGreaterThan(
      0,
    );
  });

  it('the real video file is valid and only video-shaped', () => {
    expect(validateVideoCatalog(VIDEO)).toEqual([]);
    expect(VIDEO.section).toBe('video');
  });
});

describe('no mixing: behavior of the text tools with video names', () => {
  const catalog = new Catalog(TEXT);

  it('the text Catalog cannot find an video model by id', () => {
    for (const id of VIDEO_IDS) expect(catalog.get(id), id).toBeUndefined();
  });

  it('the calculator, comparisons and capability score list zero video models', () => {
    const ids = new Set(VIDEO_IDS);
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

  it('find-cheaper never offers an video model', () => {
    const ids = new Set(VIDEO_IDS);
    for (const target of catalog.selectableModels
      .filter((m) => m.capabilityIndex !== undefined)
      .slice(0, 15)) {
      const { cheaper } = findCheaperModels(catalog, target, { minCapability: 0 });
      expect(cheaper.some((row) => ids.has(row.model.id))).toBe(false);
    }
  });
});
