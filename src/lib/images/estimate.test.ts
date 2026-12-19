import { describe, expect, it } from 'vitest';
import {
  estimateImages,
  formatImagePrice,
  fromPrice,
  headlinePrice,
  looksLikeImageCatalog,
  lookupPrice,
  QUALITY_ORDER,
  SIZE_ORDER,
  sizesOf,
} from './estimate';
import { IMAGE_QUALITIES, IMAGE_SIZES, type ImageModel } from './types';
import { FIXTURE_PER_IMAGE, FIXTURE_TOKEN_BILLED, fixtureImageCatalog } from './test-fixtures';

const FLAT: ImageModel = {
  ...FIXTURE_PER_IMAGE,
  id: 'alibaba-flat',
  providerId: 'alibaba',
  displayName: 'Flat',
  prices: [{ size: 'any', quality: 'standard', usd: 0.03, basis: 'list' }],
  inputImage: undefined,
};

describe('the estimator keeps its own copy of the size and quality order', () => {
  it('matches the catalog types exactly', () => {
    // estimate.ts may not import values from ./types (it would pull the
    // validator into the homepage's script), so it repeats the lists.
    expect(SIZE_ORDER).toEqual(IMAGE_SIZES);
    expect(QUALITY_ORDER).toEqual(IMAGE_QUALITIES);
  });
});

describe('lookupPrice', () => {
  it('maps low and high onto the vendor’s cheapest and dearest tier, and says so', () => {
    expect(lookupPrice(FIXTURE_PER_IMAGE, '1K', 'low')).toEqual({ price: FIXTURE_PER_IMAGE.prices[0] });
    const high = lookupPrice(FIXTURE_PER_IMAGE, '1K', 'high')!;
    expect(high.price.usd).toBe(0.06);
    expect(high.note).toBe("vendor's medium tier");
  });

  it('takes the medium tier for standard when there is no standard tier', () => {
    const found = lookupPrice(FIXTURE_PER_IMAGE, '2K', 'standard')!;
    expect(found.price.usd).toBe(0.08);
    expect(found.note).toBe("vendor's medium tier");
  });

  it('uses a flat price at every size, and never invents a size', () => {
    expect(lookupPrice(FLAT, '4K')!.price.usd).toBe(0.03);
    expect(lookupPrice(FIXTURE_PER_IMAGE, '4K')).toBeUndefined();
  });

  it('adds no note when a model has one standard tier', () => {
    expect(lookupPrice(FIXTURE_TOKEN_BILLED, '1K')).toEqual({ price: FIXTURE_TOKEN_BILLED.prices[1] });
    expect(lookupPrice(FIXTURE_TOKEN_BILLED, '1K', 'low')!.note).toBe('one quality tier (standard)');
  });
});

describe('fromPrice, headlinePrice and sizesOf', () => {
  it('finds the cheapest price and the 1K standard figure', () => {
    expect(fromPrice(FIXTURE_TOKEN_BILLED).usd).toBe(0.045);
    expect(headlinePrice(FIXTURE_TOKEN_BILLED).usd).toBe(0.067);
    expect(headlinePrice(FIXTURE_PER_IMAGE).usd).toBe(0.06);
  });

  it('lists sizes smallest first', () => {
    expect(sizesOf(FIXTURE_TOKEN_BILLED)).toEqual(['0.5K', '1K', '2K', '4K']);
    expect(sizesOf(FLAT)).toEqual(['any']);
  });
});

describe('estimateImages', () => {
  const base = { imagesPerMonth: 1000, size: '1K' as const, quality: 'low' as const, inputImagesPerImage: 0 };

  it('costs a month and a year, cheapest first', () => {
    const rows = estimateImages([FIXTURE_TOKEN_BILLED, FIXTURE_PER_IMAGE, FLAT], base);
    expect(rows.map((r) => r.model.id)).toEqual([
      'alibaba-flat',
      'xai-grok-imagine-image-2-0',
      'google-nano-banana-2',
    ]);
    const grok = rows[1]!;
    expect(grok.perMonth).toBeCloseTo(40, 10);
    expect(grok.perYear).toBeCloseTo(480, 10);
  });

  it('adds input images where the vendor prices them, and says where it cannot', () => {
    const rows = estimateImages([FIXTURE_PER_IMAGE, FIXTURE_TOKEN_BILLED, FLAT], {
      ...base,
      inputImagesPerImage: 2,
    });
    const byId = new Map(rows.map((r) => [r.model.id, r]));
    // 1,000 × (0.04 + 2 × 0.01)
    expect(byId.get('xai-grok-imagine-image-2-0')!.perMonth).toBeCloseTo(60, 10);
    expect(byId.get('google-nano-banana-2')!.notes).toContain(
      'input images are billed as tokens; not included',
    );
    expect(byId.get('alibaba-flat')!.notes).toContain('vendor lists no separate input-image charge');
  });

  it('puts a model with no price at the size last, with no figure', () => {
    const rows = estimateImages([FIXTURE_PER_IMAGE, FIXTURE_TOKEN_BILLED], { ...base, size: '4K' });
    expect(rows[1]).toMatchObject({ offered: false, perMonth: 0, notes: ['no price listed at 4K'] });
    expect(rows[0]!.model.id).toBe('google-nano-banana-2');
  });

  it('treats a blank, negative or fractional count as a whole number of images', () => {
    expect(estimateImages([FLAT], { ...base, imagesPerMonth: -5 })[0]!.perMonth).toBe(0);
    expect(estimateImages([FLAT], { ...base, imagesPerMonth: Number.NaN })[0]!.perMonth).toBe(0);
    expect(estimateImages([FLAT], { ...base, imagesPerMonth: 10.9 })[0]!.perMonth).toBeCloseTo(0.3, 10);
  });

  it('labels a calculated per-image figure', () => {
    const calculated: ImageModel = {
      ...FLAT,
      prices: [{ size: 'any', quality: 'standard', usd: 0.03, basis: 'calculated', working: 'w' }],
    };
    expect(estimateImages([calculated], base)[0]!.notes).toContain(
      'per-image figure calculated from token rates',
    );
  });
});

describe('formatImagePrice', () => {
  it.each([
    [0.04, '$0.04'],
    [0.0336, '$0.0336'],
    [0.113, '$0.113'],
    [0.5, '$0.50'],
    [1234.5, '$1,234.50'],
    [0, '$0.00'],
  ])('%s is %s', (usd, text) => {
    expect(formatImagePrice(usd)).toBe(text);
  });
});

describe('looksLikeImageCatalog', () => {
  it('accepts an image catalog and refuses the text catalog shape', () => {
    expect(looksLikeImageCatalog(fixtureImageCatalog())).toBe(true);
    expect(looksLikeImageCatalog({ schemaVersion: 1, models: [] })).toBe(false);
    expect(looksLikeImageCatalog(null)).toBe(false);
  });
});
