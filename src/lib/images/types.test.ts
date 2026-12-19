import { describe, expect, it } from 'vitest';
import { assertImageCatalog, imageCatalogHash, validateImageCatalog, type ImageModel } from './types';
import { FIXTURE_PER_IMAGE, FIXTURE_TOKEN_BILLED, fixtureImageCatalog } from './test-fixtures';

function withModel(patch: Partial<ImageModel> | ((m: ImageModel) => ImageModel), base = FIXTURE_PER_IMAGE) {
  const model =
    typeof patch === 'function' ? patch(structuredClone(base)) : { ...structuredClone(base), ...patch };
  return fixtureImageCatalog([model]);
}

describe('validateImageCatalog', () => {
  it('accepts both billing units', () => {
    expect(validateImageCatalog(fixtureImageCatalog())).toEqual([]);
    expect(() => assertImageCatalog(fixtureImageCatalog())).not.toThrow();
  });

  it('accepts an empty section', () => {
    expect(validateImageCatalog(fixtureImageCatalog([]))).toEqual([]);
  });

  it('rejects a non-object and a wrong envelope', () => {
    expect(validateImageCatalog(null)).toEqual(['image catalog is not an object']);
    const errors = validateImageCatalog({
      schemaVersion: 2,
      section: 'text',
      generatedAt: 'x',
      catalogHash: 'nope',
    });
    expect(errors).toEqual(
      expect.arrayContaining([
        'schemaVersion must be 1',
        'section must be "images"',
        'generatedAt must be an ISO date-time',
        'catalogHash must be 16 hex characters',
        'providers must be an array',
        'models must be an array',
      ]),
    );
    expect(() => assertImageCatalog(null)).toThrow(/Invalid image catalog/);
  });

  it('rejects bad providers', () => {
    const cat = fixtureImageCatalog([]);
    cat.providers.push(
      { id: 'google', name: 'Google again', country: 'US', pricingUrl: 'https://example.com' },
      { id: 'Bad Id', name: '', country: 'usa', pricingUrl: 'http://insecure.example' },
    );
    const errors = validateImageCatalog(cat).join('\n');
    expect(errors).toMatch(/duplicate provider id/);
    expect(errors).toMatch(/id must be lowercase/);
    expect(errors).toMatch(/name is required/);
    expect(errors).toMatch(/two-letter upper-case code/);
    expect(errors).toMatch(/pricingUrl must be an https address/);
  });

  it('rejects a text-catalog row pasted into the image file', () => {
    const textRow = {
      ...FIXTURE_PER_IMAGE,
      pricing: { input: 1, output: 2 },
      contextWindow: 1000,
      tokenizer: {},
      capabilityIndex: 50,
    } as unknown as ImageModel;
    const errors = validateImageCatalog(fixtureImageCatalog([textRow])).join('\n');
    for (const field of ['pricing', 'contextWindow', 'tokenizer', 'capabilityIndex'])
      expect(errors).toContain(`"${field}" is a text-catalog field`);
  });

  it('checks ids, provider and required names', () => {
    expect(validateImageCatalog(withModel({ id: 'Grok Image' })).join()).toMatch(/lowercase slug/);
    expect(validateImageCatalog(withModel({ providerId: 'nobody' })).join()).toMatch(/is not listed/);
    expect(validateImageCatalog(withModel({ id: 'google-grok' })).join()).toMatch(
      /must start with its provider/,
    );
    expect(validateImageCatalog(withModel({ vendorModelId: ' ', displayName: '' })).join()).toMatch(
      /vendorModelId is required.*displayName is required/,
    );
    const dup = fixtureImageCatalog([FIXTURE_PER_IMAGE, FIXTURE_PER_IMAGE]);
    expect(validateImageCatalog(dup).join()).toMatch(/duplicate id/);
  });

  it('checks status, shutdown date and billing', () => {
    const errors = validateImageCatalog(
      withModel({ status: 'legacy' as never, shutdownDate: 'March', billing: 'per-second' as never }),
    ).join('\n');
    expect(errors).toMatch(/status must be one of current, preview, deprecated/);
    expect(errors).toMatch(/shutdownDate must be YYYY-MM-DD/);
    expect(errors).toMatch(/billing must be one of/);
  });

  it('checks each price', () => {
    expect(validateImageCatalog(withModel({ prices: [] })).join()).toMatch(/at least one price/);
    const errors = validateImageCatalog(
      withModel({
        prices: [
          { size: '16K' as never, quality: 'ultra' as never, usd: 0, basis: 'guess' as never },
          { size: '1K', quality: 'low', usd: 30, basis: 'list' },
          { size: '1K', quality: 'low', usd: 0.04, basis: 'list' },
        ],
      }),
    ).join('\n');
    expect(errors).toMatch(/size must be one of/);
    expect(errors).toMatch(/quality must be one of/);
    expect(errors).toMatch(/positive per-image price under \$5/);
    expect(errors).toMatch(/basis must be one of/);
    expect(errors).toMatch(/duplicate size and quality 1K\/low/);
  });

  it('keeps per-image and token-billed bases apart', () => {
    expect(
      validateImageCatalog(
        withModel({ prices: [{ size: '1K', quality: 'low', usd: 0.04, basis: 'vendor-stated' }] }),
      ).join(),
    ).toMatch(/per-image model's prices are "list"/);
    expect(
      validateImageCatalog(
        withModel(
          (m) => ({ ...m, prices: [{ size: '1K', quality: 'standard', usd: 0.067, basis: 'list' }] }),
          FIXTURE_TOKEN_BILLED,
        ),
      ).join(),
    ).toMatch(/"vendor-stated" or "calculated"/);
  });

  it('makes a calculated figure show its working, and keeps token wording to the working', () => {
    const calculated = (working?: string, label?: string) =>
      withModel(
        (m) => ({
          ...m,
          prices: [{ size: '1K', quality: 'standard', usd: 0.05, basis: 'calculated', working, label }],
        }),
        FIXTURE_TOKEN_BILLED,
      );
    expect(validateImageCatalog(calculated()).join()).toMatch(/must show its working/);
    expect(validateImageCatalog(calculated('1,056 tokens × $30 per 1M tokens = $0.0317'))).toEqual([]);
    const labelled = withModel(
      (m) => ({
        ...m,
        prices: [
          { size: '1K', quality: 'standard', usd: 0.067, basis: 'vendor-stated', label: '$60 per 1M tokens' },
        ],
      }),
      FIXTURE_TOKEN_BILLED,
    );
    expect(validateImageCatalog(labelled).join()).toMatch(/per-token wording belongs only/);
  });

  it('refuses to mix a flat price with sized prices', () => {
    const errors = validateImageCatalog(
      withModel({
        prices: [
          { size: 'any', quality: 'standard', usd: 0.04, basis: 'list' },
          { size: '1K', quality: 'standard', usd: 0.04, basis: 'list' },
        ],
      }),
    ).join();
    expect(errors).toMatch(/cannot be mixed/);
  });

  it('requires token rates on token-billed rows only', () => {
    expect(
      validateImageCatalog(withModel((m) => ({ ...m, tokenRates: undefined }), FIXTURE_TOKEN_BILLED)).join(),
    ).toMatch(/needs tokenRates.imageOutputPerMillion/);
    expect(
      validateImageCatalog(
        withModel(
          (m) => ({ ...m, tokenRates: { imageOutputPerMillion: 60, textInputPerMillion: -1 } }),
          FIXTURE_TOKEN_BILLED,
        ),
      ).join(),
    ).toMatch(/tokenRates.textInputPerMillion must be a rate/);
    expect(validateImageCatalog(withModel({ tokenRates: { imageOutputPerMillion: 1 } })).join()).toMatch(
      /tokenRates belong only to token-billed models/,
    );
  });

  it('checks input image, batch, intro and open promotions', () => {
    const errors = validateImageCatalog(
      withModel({
        inputImage: { usd: 9 },
        batchFactor: 2,
        intro: { factor: 1.5, until: 'soon' },
        openPromo: { factor: 0, note: '' },
      }),
    ).join('\n');
    expect(errors).toMatch(/inputImage.usd/);
    expect(errors).toMatch(/batchFactor must be between 0 and 1/);
    expect(errors).toMatch(/intro.factor/);
    expect(errors).toMatch(/must keep its end date/);
    expect(errors).toMatch(/openPromo.factor/);
    expect(errors).toMatch(/openPromo needs a note/);
    expect(validateImageCatalog(withModel({ intro: { factor: 0.5, until: '2026-12-01' } })).join()).toMatch(
      /intro expired on 2026-12-01/,
    );
    expect(validateImageCatalog(withModel({ intro: { factor: 0.5, until: '2026-12-23' } }))).toEqual([]);
  });

  it('checks provenance: first-party only, dates in order, flags explained', () => {
    const at = (provenance: object) => withModel({ provenance: provenance as ImageModel['provenance'] });
    expect(validateImageCatalog(at({ source: 'reseller' })).join()).toMatch(/first-party only/);
    const errors = validateImageCatalog(
      at({ source: 'vendor', lastVerified: '19 Dec', verifiedUrl: 'ftp://x', lastChanged: 'yesterday' }),
    ).join('\n');
    expect(errors).toMatch(/lastVerified must be YYYY-MM-DD/);
    expect(errors).toMatch(/verifiedUrl must be an https address/);
    expect(errors).toMatch(/lastChanged must be YYYY-MM-DD/);
    const base = { source: 'vendor', verifiedUrl: 'https://docs.grok.com/developers/pricing' };
    expect(validateImageCatalog(at({ ...base, lastVerified: '2026-12-20' })).join()).toMatch(
      /after generatedAt/,
    );
    expect(
      validateImageCatalog(at({ ...base, lastVerified: '2026-12-10', lastChanged: '2026-12-12' })).join(),
    ).toMatch(/changed 2026-12-12 but last verified 2026-12-10/);
    expect(
      validateImageCatalog(at({ ...base, lastVerified: '2026-12-19', needsReview: true })).join(),
    ).toMatch(/needs a reviewNote/);
  });
});

describe('imageCatalogHash', () => {
  it('moves with a price and ignores a re-verification', () => {
    const cat = fixtureImageCatalog();
    const before = imageCatalogHash(cat);
    expect(before).toMatch(/^[0-9a-f]{16}$/);
    const reverified = structuredClone(cat);
    reverified.models[0]!.provenance.lastVerified = '2026-12-18';
    expect(imageCatalogHash(reverified)).toBe(before);
    const repriced = structuredClone(cat);
    repriced.models[0]!.prices[0]!.usd = 0.041;
    expect(imageCatalogHash(repriced)).not.toBe(before);
  });

  it('does not depend on row or price order', () => {
    const cat = fixtureImageCatalog();
    const shuffled = structuredClone(cat);
    shuffled.models.reverse();
    shuffled.providers.reverse();
    shuffled.models[0]!.prices.reverse();
    expect(imageCatalogHash(shuffled)).toBe(imageCatalogHash(cat));
  });
});
