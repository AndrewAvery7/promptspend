import { videoModelHref } from '@/lib/routes';
import {
  BYTEDANCE_MODEL,
  EDIT_ONLY_MODEL,
  GOOGLE_MODEL,
  RETIRED_MODEL,
  RUNWAY_MODEL,
  XAI_MODEL,
  videoCatalogFixture,
} from '@/lib/testing/videoCatalogFixture';
import {
  DEFAULT_VIDEO_ESTIMATE,
  VIDEO_ESTIMATOR_SLOTS,
  billingSentence,
  defaultEstimatorIds,
  estimatorChoices,
  has720pPrice,
  pricesForPage,
  sevenTwentyPrices,
  shutdownWords,
  soundWord,
  statusLabel,
  toggleEstimatorModel,
  videoModelsByPrice,
} from '@/lib/videoModels';
import { estimateVideo } from '@promptspend/core/video/estimate';

describe('video model list', () => {
  test('orders models with a 720p price first, cheapest first, then retired and edit-only models', () => {
    const ids = videoModelsByPrice(videoCatalogFixture()).map((m) => m.id);
    // Gen Test is the cheapest per second ($0.05) but lists no 720p price, so it follows
    // the three that do; the retired and edit-only models come last, as on the website.
    expect(ids).toEqual([
      GOOGLE_MODEL.id,
      XAI_MODEL.id,
      BYTEDANCE_MODEL.id,
      RUNWAY_MODEL.id,
      RETIRED_MODEL.id,
      EDIT_ONLY_MODEL.id,
    ]);
  });

  test('shows the 720p figures with and without sound, as the shared lookup reads them', () => {
    expect(sevenTwentyPrices(GOOGLE_MODEL)).toEqual({ withSound: 0.1, silent: 0.08 });
    // A price that does not depend on sound answers both.
    expect(sevenTwentyPrices(XAI_MODEL)).toEqual({ withSound: 0.14, silent: 0.14 });
    expect(sevenTwentyPrices(RUNWAY_MODEL)).toEqual({ withSound: undefined, silent: undefined });
    expect(has720pPrice(RUNWAY_MODEL)).toBe(false);
    expect(has720pPrice(BYTEDANCE_MODEL)).toBe(true);
  });

  test('labels retired, edit-only, preview and flagged models', () => {
    expect(statusLabel(RETIRED_MODEL)).toBe('Retired by its vendor');
    expect(statusLabel(EDIT_ONLY_MODEL)).toBe('Edits video only');
    expect(statusLabel(RUNWAY_MODEL)).toBe('Preview');
    expect(statusLabel(BYTEDANCE_MODEL)).toBe('We are double-checking this price');
    expect(statusLabel(GOOGLE_MODEL)).toBeNull();
  });
});

describe('video model page', () => {
  test('words a retirement date in the past or the future', () => {
    expect(shutdownWords('2026-06-30', '2026-12-19')).toBe('shut down Jun 30, 2026');
    expect(shutdownWords('2026-12-31', '2026-12-19')).toBe('shutting down Dec 31, 2026');
    expect(shutdownWords('2026-12-19', '2026-12-19')).toBe('shutting down Dec 19, 2026');
  });

  test('lists prices smallest resolution first, with sound before silent', () => {
    expect(pricesForPage(GOOGLE_MODEL).map((p) => `${p.resolution}/${p.audio}`)).toEqual([
      '720p/on',
      '720p/off',
      '1080p/on',
      '1080p/off',
      '4K/on',
      '4K/off',
    ]);
  });

  test('words sound the way the website does', () => {
    expect(soundWord(GOOGLE_MODEL, GOOGLE_MODEL.prices[0]!)).toBe('With sound');
    expect(soundWord(GOOGLE_MODEL, GOOGLE_MODEL.prices[3]!)).toBe('Silent');
    expect(soundWord(XAI_MODEL, XAI_MODEL.prices[0]!)).toBe('Sound not priced apart');
    expect(soundWord(RUNWAY_MODEL, RUNWAY_MODEL.prices[0]!)).toBe('Silent');
  });

  test('says how each model is billed, without per-token prices', () => {
    expect(
      billingSentence(GOOGLE_MODEL, { id: 'google', name: 'Google', country: 'US', pricingUrl: '' }),
    ).toBe('Google charges a price per second of generated video.');
    const tokenBilled = billingSentence(BYTEDANCE_MODEL, undefined);
    expect(tokenBilled).toMatch(/per-second figures come from its own worked examples/);
    expect(tokenBilled).not.toMatch(/per\s+(1m|million)\s+tokens?|per token/i);
  });
});

describe('video estimator choices', () => {
  test('leaves retired and edit-only models out of the estimator', () => {
    const ids = estimatorChoices(videoCatalogFixture()).map((m) => m.id);
    expect(ids).not.toContain(RETIRED_MODEL.id);
    expect(ids).not.toContain(EDIT_ONLY_MODEL.id);
    expect(ids).toHaveLength(4);
  });

  test('opens on each provider’s dearest model with a 720p price with sound, as the website does', () => {
    const ids = defaultEstimatorIds(videoCatalogFixture());
    expect(ids.length).toBeLessThanOrEqual(VIDEO_ESTIMATOR_SLOTS);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual([BYTEDANCE_MODEL.id, XAI_MODEL.id, GOOGLE_MODEL.id]);
  });

  test('never picks more than four models', () => {
    let picks: string[] = [];
    for (const id of ['a', 'b', 'c', 'd', 'e']) picks = toggleEstimatorModel(picks, id);
    expect(picks).toEqual(['a', 'b', 'c', 'd']);
    expect(toggleEstimatorModel(picks, 'b')).toEqual(['a', 'c', 'd']);
  });

  test('the default workload matches the website: 100 clips of 8 seconds at 720p with sound, no input', () => {
    expect(DEFAULT_VIDEO_ESTIMATE).toEqual({
      clipsPerMonth: 100,
      secondsPerClip: 8,
      resolution: '720p',
      sound: 'on',
      inputSecondsPerClip: 0,
    });
    const rows = estimateVideo([BYTEDANCE_MODEL, XAI_MODEL, GOOGLE_MODEL], DEFAULT_VIDEO_ESTIMATE);
    expect(rows.map((r) => [r.model.id, Number(r.perMonth.toFixed(2))])).toEqual([
      [GOOGLE_MODEL.id, 80],
      [XAI_MODEL.id, 112],
      [BYTEDANCE_MODEL.id, 202.4],
    ]);
    expect(rows[0]!.notes).toEqual(['50% off until 2027-01-31']);
  });

  test('a resolution or sound the vendor does not list is marked, never priced', () => {
    const rows = estimateVideo([XAI_MODEL, RUNWAY_MODEL], { ...DEFAULT_VIDEO_ESTIMATE, resolution: '4K' });
    expect(rows.every((r) => !r.offered && r.perMonth === 0)).toBe(true);
    expect(rows.find((r) => r.model.id === XAI_MODEL.id)!.notes).toEqual([
      'no price listed at 4K with sound',
    ]);
    const silentOnly = estimateVideo([RUNWAY_MODEL], { ...DEFAULT_VIDEO_ESTIMATE, resolution: '1080p' });
    expect(silentOnly[0]!.notes).toEqual(['makes silent video only']);
  });
});

describe('video routes', () => {
  test('links to one video model inside the Video section', () => {
    expect(String(videoModelHref('google-veo-3-1-fast'))).toBe('/video?model=google-veo-3-1-fast');
  });
});
