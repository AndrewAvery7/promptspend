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
  buildMediaReport,
  checkImageRows,
  groupImageRows,
  priceSpellings,
  unreadImagePage,
} from './media-check';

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
    expect(item!.status).toBe('unconfirmed');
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
    const catalog = fixtureImageCatalog();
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
    expect(report).toMatchObject({ section: 'images', confirmed: 1, unconfirmed: 1, schemaVersion: 1 });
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
