import {
  DEFAULT_IMAGE_ESTIMATE,
  IMAGE_ESTIMATOR_SLOTS,
  defaultEstimatorIds,
  estimatorChoices,
  formatCheckDate,
  hasOneKPrice,
  imageModelsByPrice,
  statusLabel,
  toggleEstimatorModel,
  wholeNumber,
} from '@/lib/imageModels';
import { imageModelHref } from '@/lib/routes';
import {
  GOOGLE_MODEL,
  OPENAI_MODEL,
  RETIRED_MODEL,
  XAI_MODEL,
  imageCatalogFixture,
} from '@/lib/testing/imageCatalogFixture';
import { estimateImages } from '@promptspend/core/images/estimate';

describe('image model list', () => {
  test('orders every model by its 1K standard price, cheapest first', () => {
    const ids = imageModelsByPrice(imageCatalogFixture()).map((m) => m.id);
    // Retired flat $0.02, GPT Image (1K low $0.02472 is its only non-high tier), xAI medium $0.06, Google $0.067.
    expect(ids).toEqual([RETIRED_MODEL.id, OPENAI_MODEL.id, XAI_MODEL.id, GOOGLE_MODEL.id]);
  });

  test('includes retired models in the list, labeled', () => {
    expect(imageModelsByPrice(imageCatalogFixture())).toHaveLength(4);
    expect(statusLabel(RETIRED_MODEL)).toBe('Retired by its vendor');
    expect(statusLabel(XAI_MODEL)).toBeNull();
  });

  test('a flat any-size price counts as a 1K price', () => {
    expect(hasOneKPrice(RETIRED_MODEL)).toBe(true);
    expect(hasOneKPrice(GOOGLE_MODEL)).toBe(true);
  });
});

describe('image estimator choices', () => {
  test('leaves retired models out of the estimator', () => {
    const ids = estimatorChoices(imageCatalogFixture()).map((m) => m.id);
    expect(ids).not.toContain(RETIRED_MODEL.id);
    expect(ids).toHaveLength(3);
  });

  test('opens on one flagship per provider, at most four', () => {
    const ids = defaultEstimatorIds(imageCatalogFixture());
    expect(ids.length).toBeLessThanOrEqual(IMAGE_ESTIMATOR_SLOTS);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual([GOOGLE_MODEL.id, XAI_MODEL.id, OPENAI_MODEL.id]);
  });

  test('never picks more than four models', () => {
    let picks: string[] = [];
    for (const id of ['a', 'b', 'c', 'd', 'e']) picks = toggleEstimatorModel(picks, id);
    expect(picks).toEqual(['a', 'b', 'c', 'd']);
    expect(toggleEstimatorModel(picks, 'b')).toEqual(['a', 'c', 'd']);
  });

  test('the shared estimator prices the default workload from the shared code', () => {
    const rows = estimateImages([XAI_MODEL, GOOGLE_MODEL], DEFAULT_IMAGE_ESTIMATE);
    expect(rows.map((r) => [r.model.id, Number(r.perMonth.toFixed(2))])).toEqual([
      [XAI_MODEL.id, 60],
      [GOOGLE_MODEL.id, 67],
    ]);
  });

  test('a size the vendor does not list is marked, never priced', () => {
    const rows = estimateImages([XAI_MODEL], { ...DEFAULT_IMAGE_ESTIMATE, size: '4K' });
    expect(rows[0]).toMatchObject({ offered: false, perMonth: 0 });
    expect(rows[0]!.notes).toEqual(['no price listed at 4K']);
  });
});

describe('image helpers', () => {
  test('reads check dates as calendar days', () => {
    expect(formatCheckDate('2026-12-19')).toBe('Dec 19, 2026');
    expect(formatCheckDate('not a date')).toBe('not a date');
  });

  test('clamps form numbers to whole, non-negative values', () => {
    expect(wholeNumber(12.7, 100)).toBe(12);
    expect(wholeNumber(-3, 100)).toBe(0);
    expect(wholeNumber(Number.NaN, 100)).toBe(0);
    expect(wholeNumber(500, 100)).toBe(100);
  });

  test('links to one image model inside the Images section', () => {
    expect(String(imageModelHref('google-nano-banana-2'))).toBe('/images?model=google-nano-banana-2');
  });
});
