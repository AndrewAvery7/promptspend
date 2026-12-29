import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { imageCatalogHash } from '../../src/lib/images/types';
import {
  FIXTURE_PER_IMAGE,
  FIXTURE_TOKEN_BILLED,
  fixtureImageCatalog,
} from '../../src/lib/images/test-fixtures';
import {
  applyImageConfirmations,
  applyImageReviewFlags,
  buildMediaReport,
  IMAGE_REVIEW_MAX_AGE_DAYS,
  checkImageRows,
  figuresToConfirm,
  groupImageRows,
  priceSpellings,
  unreadImagePage,
} from './media-check';
import type { ImageModel } from '../../src/lib/images/types';

const URL = 'https://docs.grok.com/developers/pricing';
const XAI_PAGE = `Image generation
grok-imagine-image-2.0  Output 1K Low $0.04  1.5K Low $0.05  2K Low $0.06
1K Medium $0.06 1.5K Medium $0.07 2K Medium $0.08  Input image $0.01`;

describe('media check', () => {
  it('groups rows by the page they were read on, and filters with --only', () => {
    const pages = groupImageRows(fixtureImageCatalog());
    expect([...pages.keys()].sort()).toEqual([FIXTURE_TOKEN_BILLED.provenance.verifiedUrl, URL].sort());
    expect([...groupImageRows(fixtureImageCatalog(), 'grok').keys()]).toEqual([URL]);
    expect(groupImageRows(fixtureImageCatalog(), 'nothing-matches').size).toBe(0);
  });

  it('spells a price the ways a page prints it', () => {
    expect(priceSpellings(0.02)).toEqual(['0.02', '0.020', '0.0200']);
    expect(priceSpellings(0.0336)).toEqual(['0.0336']);
    expect(priceSpellings(0.1)).toEqual(['0.1', '0.10', '0.100', '0.1000']);
  });

  it('confirms a row whose every price sits next to its name', () => {
    const [item] = checkImageRows([FIXTURE_PER_IMAGE], URL, XAI_PAGE);
    expect(item).toMatchObject({ id: FIXTURE_PER_IMAGE.id, status: 'confirmed' });
  });

  it('names the figure it could not find, and never matches 0.02 inside 0.025', () => {
    const page = XAI_PAGE.replace('$0.08', '$0.085');
    const [item] = checkImageRows([FIXTURE_PER_IMAGE], URL, page);
    expect(item!.status).toBe('mismatch');
    expect(item!.detail).toMatch(/2K medium \$0.08/);
  });

  it('does not confirm a row the page never names', () => {
    const [item] = checkImageRows([FIXTURE_TOKEN_BILLED], URL, XAI_PAGE);
    expect(item!.status).toBe('unconfirmed');
    expect(item!.detail).toMatch(/does not name gemini-3.1-flash-image/);
  });

  it('records an unreadable page against each of its rows', () => {
    const items = unreadImagePage([FIXTURE_PER_IMAGE, FIXTURE_TOKEN_BILLED], URL, 'HTTP 503');
    expect(items.map((i) => i.status)).toEqual(['unconfirmed', 'unconfirmed']);
    expect(items[0]!.detail).toBe('page could not be read: HTTP 503');
  });

  it('moves dates on confirmed rows only, and never the fingerprint', () => {
    const catalog = structuredClone(fixtureImageCatalog());
    catalog.models[0]!.provenance.lastVerified = '2026-12-10';
    catalog.models[1]!.provenance.lastVerified = '2026-12-10';
    const items = [
      ...checkImageRows([FIXTURE_PER_IMAGE], URL, XAI_PAGE),
      ...unreadImagePage([FIXTURE_TOKEN_BILLED], 'https://x', 'down'),
    ];
    const at = new Date('2026-12-20T06:00:00Z');
    const { catalog: updated, bumped } = applyImageConfirmations(catalog, items, at);
    expect(bumped).toEqual([FIXTURE_PER_IMAGE.id]);
    expect(updated.models[0]!.provenance.lastVerified).toBe('2026-12-20');
    expect(updated.models[1]!.provenance.lastVerified).toBe('2026-12-10');
    expect(updated.generatedAt).toBe(at.toISOString());
    expect(imageCatalogHash(updated)).toBe(catalog.catalogHash);
    const unchanged = applyImageConfirmations(updated, items, at);
    expect(unchanged.bumped).toEqual([]);
    expect(unchanged.catalog).toBe(updated);
  });

  it('builds a report that counts its own section', () => {
    const items = checkImageRows([FIXTURE_PER_IMAGE, FIXTURE_TOKEN_BILLED], URL, XAI_PAGE);
    const report = buildMediaReport(new Date('2026-12-20T06:00:00Z'), [], items);
    expect(report).toMatchObject({
      section: 'images',
      confirmed: 1,
      mismatched: 0,
      unconfirmed: 1,
      schemaVersion: 1,
    });
  });

  it('flags a row whose vendor page disagrees, and the hash follows the flag', () => {
    const catalog = structuredClone(fixtureImageCatalog());
    catalog.models[0]!.provenance.lastVerified = '2026-12-19';
    catalog.models[1]!.provenance.lastVerified = '2026-12-19';
    const items = checkImageRows([FIXTURE_PER_IMAGE], URL, XAI_PAGE.replace('$0.08', '$0.09'));
    const at = new Date('2026-12-20T06:00:00Z');
    const { catalog: updated, flagged, cleared } = applyImageReviewFlags(catalog, items, at);
    expect(flagged.map((f) => f.id)).toEqual([FIXTURE_PER_IMAGE.id]);
    expect(cleared).toEqual([]);
    const row = updated.models.find((m) => m.id === FIXTURE_PER_IMAGE.id)!;
    expect(row.provenance.needsReview).toBe(true);
    expect(row.provenance.reviewNote).toMatch(/^vendor-page-mismatch: .*2K medium \$0.08/);
    expect(row.prices).toEqual(FIXTURE_PER_IMAGE.prices); // a price is never rewritten
    expect(updated.catalogHash).toBe(imageCatalogHash(updated));
    expect(updated.catalogHash).not.toBe(catalog.catalogHash);
    // The same disagreement the next morning is not announced again.
    expect(applyImageReviewFlags(updated, items, new Date('2026-12-21T06:00:00Z')).flagged).toEqual([]);
  });

  it('clears its own flag once the page agrees again, but never a flag a person set', () => {
    const catalog = structuredClone(fixtureImageCatalog());
    const mine = catalog.models.find((m) => m.id === FIXTURE_PER_IMAGE.id)!;
    mine.provenance = {
      ...mine.provenance,
      lastVerified: '2026-12-20',
      needsReview: true,
      reviewNote: 'vendor-page-mismatch: old',
    };
    const items = checkImageRows([FIXTURE_PER_IMAGE], URL, XAI_PAGE);
    const { catalog: updated, cleared } = applyImageReviewFlags(
      catalog,
      items,
      new Date('2026-12-20T06:00:00Z'),
    );
    expect(cleared).toEqual([FIXTURE_PER_IMAGE.id]);
    const row = updated.models.find((m) => m.id === FIXTURE_PER_IMAGE.id)!;
    expect(row.provenance.needsReview).toBeUndefined();
    expect(row.provenance.reviewNote).toBeUndefined();

    const hand = structuredClone(fixtureImageCatalog());
    const held = hand.models.find((m) => m.id === FIXTURE_PER_IMAGE.id)!;
    held.provenance = {
      ...held.provenance,
      lastVerified: '2026-12-20',
      needsReview: true,
      reviewNote: 'checked by hand: intro price',
    };
    const kept = applyImageReviewFlags(hand, items, new Date('2026-12-20T06:00:00Z'));
    expect(kept.cleared).toEqual([]);
    expect(kept.catalog).toBe(hand);
  });

  it(`flags a current row left unconfirmed for over ${IMAGE_REVIEW_MAX_AGE_DAYS} days, like text rows`, () => {
    const catalog = structuredClone(fixtureImageCatalog());
    for (const m of catalog.models) m.provenance.lastVerified = '2026-11-01';
    const deprecated = catalog.models[1]!;
    deprecated.status = 'deprecated';
    const items = unreadImagePage(catalog.models, URL, 'HTTP 503');
    const at = new Date('2026-12-02T06:00:00Z'); // 31 days later
    const { flagged } = applyImageReviewFlags(catalog, items, at);
    expect(flagged).toEqual([
      {
        id: catalog.models[0]!.id,
        note: "vendor-verification-stale: not confirmed on the vendor's page for 31 days",
      },
    ]);
    // Exactly 30 days is still inside the window.
    expect(applyImageReviewFlags(catalog, items, new Date('2026-12-01T06:00:00Z')).flagged).toEqual([]);
  });

  it('the daily run reads every row of the published image catalog', () => {
    const catalog = JSON.parse(
      readFileSync(resolve(__dirname, '../../public/data/images.json'), 'utf8'),
    ) as import('../../src/lib/images/types').ImageCatalog;
    const checked = [...groupImageRows(catalog).values()]
      .flat()
      .map((m) => m.id)
      .sort();
    expect(checked).toEqual(catalog.models.map((m) => m.id).sort());
    expect(checked.length).toBeGreaterThan(0);
    // The image pages are read before the text readers' key check, so a
    // morning without a reader key still re-reads them.
    const script = readFileSync(resolve(__dirname, '../verify-vendors.ts'), 'utf8');
    const main = script.slice(script.indexOf('async function main'));
    expect(main.indexOf('checkImagePages(')).toBeGreaterThan(-1);
    expect(main.indexOf('checkImagePages(')).toBeLessThan(main.indexOf('chooseReaders()'));
    // And the morning workflow runs that script.
    const workflow = readFileSync(resolve(__dirname, '../../.github/workflows/sync-pricing.yml'), 'utf8');
    expect(workflow).toMatch(/run: npm run verify:vendors\b/);
    // A row it flags is then listed for a person, from the published file itself.
    expect(workflow).toContain('run: npx tsx scripts/review-inbox.ts');
    expect(readFileSync(resolve(__dirname, '../review-inbox.ts'), 'utf8')).toContain(
      'public/data/images.json',
    );
  });

  it('the morning workflow commits the image catalog and its report', () => {
    const workflow = readFileSync(resolve(__dirname, '../../.github/workflows/sync-pricing.yml'), 'utf8');
    const adds = workflow.split('\n').filter((line) => line.trim().startsWith('git add public/data/'));
    expect(adds.length).toBeGreaterThanOrEqual(3);
    for (const line of adds) {
      expect(line).toContain('public/data/images.json');
      expect(line).toContain('public/data/vendor-check-images.json');
    }
  });
});

describe('figures a token-billed or per-thousand row must show', () => {
  const calculated: ImageModel = {
    ...FIXTURE_TOKEN_BILLED,
    id: 'openai-gpt-image-2-6-flare',
    vendorModelId: 'gpt-image-2.6-flare',
    displayName: 'GPT Image 2.6 Flare',
    prices: [
      { size: '1K', quality: 'low', usd: 0.02472, basis: 'calculated', working: '824 x 30 / 1,000,000' },
    ],
    tokenRates: { imageOutputPerMillion: 30, imageInputPerMillion: 8, textInputPerMillion: 5 },
  };

  it('checks the token rates a calculated figure came from, not the figure itself', () => {
    expect(figuresToConfirm(calculated).map((f) => f.what)).toEqual([
      'imageOutputPerMillion $30',
      'imageInputPerMillion $8',
      'textInputPerMillion $5',
    ]);
    const page = 'gpt-image-2.6-flare  Image input $8.00 cached $2.00 output $30.00  Text input $5.00';
    expect(checkImageRows([calculated], 'https://openai', page)[0]!.status).toBe('confirmed');
    const repriced = page.replace('$30.00', '$40.00');
    expect(checkImageRows([calculated], 'https://openai', repriced)[0]!.detail).toContain(
      'imageOutputPerMillion $30',
    );
  });

  it('accepts a price the vendor states per 1,000 images', () => {
    const mai: ImageModel = {
      ...FIXTURE_TOKEN_BILLED,
      id: 'microsoft-mai-image-2-7',
      vendorModelId: 'MAI-Image-2.7',
      displayName: 'MAI Image 2.7',
      prices: [
        {
          size: '1K',
          quality: 'standard',
          usd: 0.035,
          basis: 'vendor-stated',
          label: 'about $35 per 1,000 images at 1024x1024, as Microsoft states',
        },
      ],
    };
    const page = 'MAI Image 2.7 costs ~$35 per 1,000 images';
    expect(checkImageRows([mai], 'https://microsoft.ai', page)[0]!.status).toBe('confirmed');
    expect(checkImageRows([mai], 'https://microsoft.ai', 'MAI Image 2.7 costs ~$45')[0]!.status).toBe(
      'mismatch',
    );
  });
});
