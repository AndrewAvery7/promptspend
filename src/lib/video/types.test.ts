import { describe, expect, it } from 'vitest';
import {
  assertVideoCatalog,
  cheapestPerSecond,
  validateVideoCatalog,
  videoCatalogHash,
  type VideoModel,
} from './types';
import {
  FIXTURE_PER_SECOND,
  FIXTURE_TOKEN_BILLED,
  FIXTURE_WITH_SOUND,
  fixtureVideoCatalog,
} from './test-fixtures';

function withModel(patch: Partial<VideoModel> | ((m: VideoModel) => VideoModel), base = FIXTURE_PER_SECOND) {
  const model =
    typeof patch === 'function' ? patch(structuredClone(base)) : { ...structuredClone(base), ...patch };
  return fixtureVideoCatalog([model]);
}

const errorsFor = (patch: Parameters<typeof withModel>[0], base?: VideoModel) =>
  validateVideoCatalog(withModel(patch, base)).join('\n');

describe('validateVideoCatalog', () => {
  it('accepts both billing units and sound on/off prices', () => {
    expect(validateVideoCatalog(fixtureVideoCatalog())).toEqual([]);
    expect(() => assertVideoCatalog(fixtureVideoCatalog())).not.toThrow();
  });

  it('accepts an empty section', () => {
    expect(validateVideoCatalog(fixtureVideoCatalog([]))).toEqual([]);
  });

  it('rejects a non-object and a wrong envelope', () => {
    expect(validateVideoCatalog(null)).toEqual(['video catalog is not an object']);
    expect(
      validateVideoCatalog({ schemaVersion: 2, section: 'images', generatedAt: 'x', catalogHash: 'nope' }),
    ).toEqual(
      expect.arrayContaining([
        'schemaVersion must be 1',
        'section must be "video"',
        'generatedAt must be an ISO date-time',
        'catalogHash must be 16 hex characters',
        'providers must be an array',
        'models must be an array',
      ]),
    );
    expect(() => assertVideoCatalog(null)).toThrow(/Invalid video catalog/);
  });

  it('shares the provider and provenance rules with the image section', () => {
    expect(errorsFor({ providerId: 'meta' })).toMatch(/providerId "meta" is not listed/);
    expect(errorsFor({ id: 'google-grok-imagine-video-1-5' }, FIXTURE_PER_SECOND)).toMatch(
      /must start with its provider/,
    );
    expect(
      errorsFor((m) => ({ ...m, provenance: { ...m.provenance, source: 'reseller' as 'vendor' } })),
    ).toMatch(/first-party only/);
    expect(errorsFor((m) => ({ ...m, provenance: { ...m.provenance, needsReview: true } }))).toMatch(
      /needs a reviewNote/,
    );
    expect(errorsFor((m) => ({ ...m, provenance: { ...m.provenance, lastVerified: '2027-01-01' } }))).toMatch(
      /after generatedAt/,
    );
  });

  it('keeps an intro rate with its end date, and tolerates one that just ended', () => {
    expect(errorsFor({ intro: { factor: 0.5 } as never })).toMatch(/must keep its end date/);
    expect(errorsFor({ intro: { factor: 1.5, until: '2026-12-23' } })).toMatch(/intro.factor/);
    expect(errorsFor({ intro: { factor: 0.5, until: '2026-12-23' } })).toBe('');
    // The daily check removes it the morning after; until then the file stays valid.
    expect(errorsFor({ intro: { factor: 0.5, until: '2026-12-01' } })).toBe('');
  });

  it('refuses text-catalog and image-catalog fields', () => {
    expect(errorsFor({ pricing: { input: 1 } } as never)).toMatch(/"pricing" is a text-catalog field/);
    expect(errorsFor({ contextWindow: 1 } as never)).toMatch(/text-catalog field/);
    expect(errorsFor({ inputImage: { usd: 0.01 } } as never)).toMatch(
      /"inputImage" is an image-catalog field/,
    );
    expect(
      errorsFor((m) => ({
        ...m,
        prices: [{ size: '1K', quality: 'standard', usd: 0.04, basis: 'list' } as never],
      })),
    ).toMatch(/image-price fields/);
  });

  it('checks every price', () => {
    const bad = (price: object) => errorsFor((m) => ({ ...m, prices: [{ ...m.prices[0]!, ...price }] }));
    expect(bad({ resolution: '8K' })).toMatch(/resolution must be one of/);
    expect(bad({ audio: 'yes' })).toMatch(/audio must be one of/);
    expect(bad({ usdPerSecond: 0 })).toMatch(/positive per-second price/);
    expect(bad({ usdPerSecond: 12.8 })).toMatch(/positive per-second price under \$5/);
    expect(bad({ basis: 'vendor-stated' })).toMatch(/per-second model's prices are "list"/);
    expect(bad({ label: '$11.70 per million tokens' })).toMatch(/per-token wording/);
  });

  it('refuses duplicate and mixed tiers', () => {
    expect(errorsFor((m) => ({ ...m, prices: [m.prices[0]!, { ...m.prices[0]! }] }))).toMatch(
      /duplicate resolution and sound 480p\/any/,
    );
    expect(
      errorsFor((m) => ({ ...m, prices: [{ ...m.prices[0]!, resolution: 'any' }, m.prices[1]!] })),
    ).toMatch(/flat "any" resolution/);
    expect(errorsFor((m) => ({ ...m, prices: [m.prices[0]!, { ...m.prices[1]!, audio: 'on' }] }))).toMatch(
      /sound-independent/,
    );
    expect(errorsFor({ generatesAudio: false }, FIXTURE_WITH_SOUND)).toMatch(/generates no sound/);
  });

  it('requires token rates on token-billed models only', () => {
    expect(errorsFor({ tokenRates: undefined }, FIXTURE_TOKEN_BILLED)).toMatch(
      /needs tokenRates.videoPerMillion/,
    );
    expect(errorsFor({ tokenRates: { videoPerMillion: 1 } }, FIXTURE_PER_SECOND)).toMatch(
      /tokenRates belong only to token-billed/,
    );
    expect(
      errorsFor((m) => ({ ...m, prices: [{ ...m.prices[0]!, basis: 'list' }] }), FIXTURE_TOKEN_BILLED),
    ).toMatch(/"vendor-stated" or "calculated"/);
    expect(
      errorsFor((m) => ({ ...m, prices: [{ ...m.prices[0]!, basis: 'calculated' }] }), FIXTURE_TOKEN_BILLED),
    ).toMatch(/must show its working/);
  });

  it('checks per-resolution token rates', () => {
    const rates = (byResolution: object, videoPerMillion = 11.7) =>
      errorsFor((m) => ({ ...m, tokenRates: { videoPerMillion, byResolution } }), FIXTURE_TOKEN_BILLED);
    expect(rates({ '720p': 11.7, '1080p': 12.8, '4K': 5.2 }, 5.2)).toBe('');
    expect(rates({ '720p': 11.7, '1080p': 12.8 }, 12.8)).toMatch(/must be the lowest byResolution rate/);
    expect(rates({ '8K': 11.7 })).toMatch(/unknown resolution "8K"/);
    expect(rates({})).toMatch(/byResolution is empty/);
  });

  it('takes exactly one way of pricing an input video', () => {
    expect(errorsFor({ inputVideo: { usdPerSecond: 0.08 } })).toBe('');
    expect(errorsFor({ inputVideo: { atOutputRate: true } })).toBe('');
    expect(errorsFor({ inputVideo: { byResolution: { '480p': 0.0408, '4K': 0.31 } } })).toBe('');
    expect(errorsFor({ inputVideo: {} })).toMatch(/exactly one of/);
    expect(errorsFor({ inputVideo: { usdPerSecond: 0.08, atOutputRate: true } })).toMatch(/exactly one of/);
    expect(errorsFor({ inputVideo: { byResolution: { '9K': 1 } } } as never)).toMatch(/unknown resolution/);
  });

  it('keeps a reader note free of per-token wording', () => {
    expect(errorsFor({ note: '4K costs more per second, as the vendor shows.' })).toBe('');
    expect(errorsFor({ note: ' ' })).toMatch(/note must be text/);
    expect(errorsFor({ note: '$5.20 per million tokens at 4K' })).toMatch(/per-token wording/);
  });

  it('checks the extras', () => {
    expect(errorsFor({ inputVideo: { usdPerSecond: -1 } })).toMatch(/inputVideo/);
    expect(errorsFor({ maxSeconds: 2.5 })).toMatch(/maxSeconds/);
    expect(errorsFor({ batchFactor: 2 })).toMatch(/batchFactor/);
  });
});

describe('videoCatalogHash', () => {
  it('moves when a price moves, and not when only the check date does', () => {
    const cat = fixtureVideoCatalog();
    const before = videoCatalogHash(cat);
    const reread = structuredClone(cat);
    reread.models[0]!.provenance.lastVerified = '2026-12-18';
    expect(videoCatalogHash(reread)).toBe(before);
    const repriced = structuredClone(cat);
    repriced.models[0]!.prices[0]!.usdPerSecond = 0.09;
    expect(videoCatalogHash(repriced)).not.toBe(before);
  });

  it('ignores row order', () => {
    const cat = fixtureVideoCatalog();
    const reversed = { ...cat, models: [...cat.models].reverse() };
    expect(videoCatalogHash(reversed)).toBe(videoCatalogHash(cat));
  });
});

describe('cheapestPerSecond', () => {
  it('is the lowest figure a model lists', () => {
    expect(cheapestPerSecond(FIXTURE_WITH_SOUND)).toBe(0.08);
    expect(cheapestPerSecond(FIXTURE_TOKEN_BILLED)).toBe(0.253);
  });
});
