import { describe, expect, it } from 'vitest';
import {
  ESTIMATOR_RESOLUTIONS,
  estimateVideo,
  formatVideoPrice,
  fromPrice,
  headlinePrice,
  inputVideoPerSecond,
  lookupPrice,
  looksLikeVideoCatalog,
  RESOLUTION_ORDER,
  resolutionsOf,
  type EstimateInput,
} from './estimate';
import {
  FIXTURE_PER_SECOND,
  FIXTURE_TOKEN_BILLED,
  FIXTURE_WITH_SOUND,
  fixtureVideoCatalog,
} from './test-fixtures';
import { VIDEO_RESOLUTIONS, type VideoModel } from './types';

const SILENT_ONLY: VideoModel = {
  ...FIXTURE_WITH_SOUND,
  id: 'google-veo-2',
  displayName: 'Veo 2',
  generatesAudio: false,
  prices: [{ resolution: '720p', audio: 'off', usdPerSecond: 0.5, basis: 'list' }],
};
const FLAT: VideoModel = {
  ...FIXTURE_PER_SECOND,
  id: 'runway-gen-4-5',
  providerId: 'runway',
  displayName: 'Gen-4.5',
  prices: [{ resolution: 'any', audio: 'any', usdPerSecond: 0.12, basis: 'list' }],
};
const BASE: EstimateInput = {
  clipsPerMonth: 100,
  secondsPerClip: 8,
  resolution: '720p',
  sound: 'on',
  inputSecondsPerClip: 0,
};

describe('video price lookups', () => {
  it('keeps its resolution order in step with the schema', () => {
    expect(RESOLUTION_ORDER).toEqual(VIDEO_RESOLUTIONS);
    expect(ESTIMATOR_RESOLUTIONS.every((r) => RESOLUTION_ORDER.includes(r))).toBe(true);
  });

  it('picks the with-sound or silent price where the vendor lists both', () => {
    expect(lookupPrice(FIXTURE_WITH_SOUND, '1080p', 'on')?.price.usdPerSecond).toBe(0.12);
    expect(lookupPrice(FIXTURE_WITH_SOUND, '1080p', 'off')?.price.usdPerSecond).toBe(0.1);
  });

  it('answers both sound settings from a price not split by sound', () => {
    expect(lookupPrice(FIXTURE_PER_SECOND, '720p', 'on')).toEqual({ price: FIXTURE_PER_SECOND.prices[1] });
    expect(lookupPrice(FIXTURE_PER_SECOND, '720p', 'off')).toEqual({ price: FIXTURE_PER_SECOND.prices[1] });
  });

  it('says so when sound is included in a price asked for silent', () => {
    const muse = { ...FLAT, generatesAudio: true };
    expect(lookupPrice(muse, '720p', 'off')?.note).toBe('sound is included in the price');
  });

  it('never prices sound on a model that makes silent video', () => {
    expect(lookupPrice(SILENT_ONLY, '720p', 'on')).toBeUndefined();
    expect(lookupPrice(SILENT_ONLY, '720p', 'off')?.price.usdPerSecond).toBe(0.5);
  });

  it('uses the with-sound price for silence when that is all the vendor lists, and says so', () => {
    const soundOnly: VideoModel = {
      ...FIXTURE_WITH_SOUND,
      prices: [{ resolution: '720p', audio: 'on', usdPerSecond: 0.4, basis: 'list' }],
    };
    expect(lookupPrice(soundOnly, '720p', 'off')).toEqual({
      price: soundOnly.prices[0],
      note: 'no silent price listed; with-sound price used',
    });
  });

  it('never invents a resolution the vendor does not list, but lets a flat price answer any', () => {
    expect(lookupPrice(FIXTURE_PER_SECOND, '4K', 'on')).toBeUndefined();
    expect(lookupPrice(FLAT, '4K', 'on')?.price.usdPerSecond).toBe(0.12);
  });

  it('gives a "from" price, a 720p headline and the resolutions in order', () => {
    expect(fromPrice(FIXTURE_WITH_SOUND).usdPerSecond).toBe(0.08);
    expect(headlinePrice(FIXTURE_WITH_SOUND).usdPerSecond).toBe(0.1);
    expect(headlinePrice(SILENT_ONLY).usdPerSecond).toBe(0.5);
    expect(resolutionsOf(FIXTURE_WITH_SOUND)).toEqual(['720p', '1080p', '4K']);
  });

  it('prices input video three ways', () => {
    expect(inputVideoPerSecond({ ...FLAT, inputVideo: { usdPerSecond: 0.01 } }, '720p', 0.12)).toBe(0.01);
    expect(inputVideoPerSecond({ ...FLAT, inputVideo: { atOutputRate: true } }, '720p', 0.12)).toBe(0.12);
    const byRes = { ...FLAT, inputVideo: { byResolution: { '720p': 0.084, '1080p': 0.168 } } };
    expect(inputVideoPerSecond(byRes, '1080p', 0.28)).toBe(0.168);
    expect(inputVideoPerSecond(byRes, '4K', 0.51)).toBeUndefined();
    expect(inputVideoPerSecond(FLAT, '720p', 0.12)).toBeUndefined();
  });

  it('recognizes a video catalog and nothing else', () => {
    expect(looksLikeVideoCatalog(fixtureVideoCatalog())).toBe(true);
    expect(looksLikeVideoCatalog({ section: 'images', models: [] })).toBe(false);
    expect(looksLikeVideoCatalog(null)).toBe(false);
  });
});

describe('estimateVideo', () => {
  it('multiplies clips by seconds by the per-second price, cheapest first', () => {
    const rows = estimateVideo([FIXTURE_TOKEN_BILLED, FIXTURE_PER_SECOND, FIXTURE_WITH_SOUND], BASE);
    expect(rows.map((r) => r.model.id)).toEqual([
      'google-veo-3-1-fast',
      'xai-grok-imagine-video-1-5',
      'bytedance-seedance-2-6',
    ]);
    expect(rows[0]).toMatchObject({ perSecond: 0.1, offered: true });
    expect(rows[0]!.perClip).toBeCloseTo(0.8);
    expect(rows[0]!.perMonth).toBeCloseTo(80);
    expect(rows[0]!.perYear).toBeCloseTo(960);
  });

  it('marks a model with no price for the workload, last, and never prices it', () => {
    const rows = estimateVideo([SILENT_ONLY, FIXTURE_PER_SECOND], BASE);
    expect(rows[1]).toMatchObject({ offered: false, perMonth: 0, notes: ['makes silent video only'] });
    const at4k = estimateVideo([FIXTURE_PER_SECOND], { ...BASE, resolution: '4K' });
    expect(at4k[0]!.notes).toEqual(['no price listed at 4K with sound']);
  });

  it('adds input video when the vendor prices it, and says when it does not', () => {
    const withInput = { ...FLAT, inputVideo: { usdPerSecond: 0.01 } };
    const rows = estimateVideo([withInput, FIXTURE_PER_SECOND], { ...BASE, inputSecondsPerClip: 5 });
    const flat = rows.find((r) => r.model.id === FLAT.id)!;
    expect(flat.perClip).toBeCloseTo(8 * 0.12 + 5 * 0.01);
    const grok = rows.find((r) => r.model.id === FIXTURE_PER_SECOND.id)!;
    expect(grok.notes).toContain('no input-video price listed; not included');
  });

  it('notes a clip longer than the model makes, an intro offer and a calculated price', () => {
    const model: VideoModel = {
      ...FLAT,
      maxSeconds: 5,
      intro: { factor: 0.5, until: '2026-12-23' },
      prices: [{ resolution: 'any', audio: 'any', usdPerSecond: 0.024, basis: 'calculated', working: 'w' }],
    };
    expect(estimateVideo([model], BASE)[0]!.notes).toEqual([
      'longest clip is 5 s; priced per second all the same',
      'per-second figure calculated from token rates',
      '50% off until 2026-12-23',
    ]);
  });

  it('treats blank, negative and fractional inputs as whole non-negative numbers', () => {
    const rows = estimateVideo([FIXTURE_WITH_SOUND], { ...BASE, clipsPerMonth: -3, secondsPerClip: 4.9 });
    expect(rows[0]!.perMonth).toBe(0);
    expect(rows[0]!.perClip).toBeCloseTo(0.4);
  });
});

describe('formatVideoPrice', () => {
  it('shows enough decimals for the vendor figure', () => {
    expect(formatVideoPrice(0.1)).toBe('$0.10');
    expect(formatVideoPrice(0.0408)).toBe('$0.0408');
    expect(formatVideoPrice(1234.5)).toBe('$1,234.50');
  });
});
