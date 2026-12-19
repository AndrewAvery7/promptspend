/**
 * A small, valid image catalog for tests. The figures are real (read on the
 * vendors' own pages on 2026-12-19) so a test that prints them prints the
 * truth, but tests must not depend on them staying current.
 */
import { imageCatalogHash, type ImageCatalog, type ImageModel } from './types';

export const FIXTURE_PER_IMAGE: ImageModel = {
  id: 'xai-grok-imagine-image-2-0',
  vendorModelId: 'grok-imagine-image-2.0',
  providerId: 'xai',
  displayName: 'Grok Imagine Image 2.0',
  status: 'current',
  billing: 'per-image',
  prices: [
    { size: '1K', quality: 'low', usd: 0.04, basis: 'list' },
    { size: '1.5K', quality: 'low', usd: 0.05, basis: 'list' },
    { size: '2K', quality: 'low', usd: 0.06, basis: 'list' },
    { size: '1K', quality: 'medium', usd: 0.06, basis: 'list' },
    { size: '1.5K', quality: 'medium', usd: 0.07, basis: 'list' },
    { size: '2K', quality: 'medium', usd: 0.08, basis: 'list' },
  ],
  inputImage: { usd: 0.01 },
  provenance: {
    source: 'vendor',
    lastVerified: '2026-12-19',
    verifiedUrl: 'https://docs.grok.com/developers/pricing',
  },
};

export const FIXTURE_TOKEN_BILLED: ImageModel = {
  id: 'google-nano-banana-2',
  vendorModelId: 'gemini-3.1-flash-image',
  providerId: 'google',
  displayName: 'Nano Banana 2',
  aka: 'Gemini 3.1 Flash Image',
  status: 'current',
  billing: 'per-image-tokens',
  prices: [
    { size: '0.5K', quality: 'standard', usd: 0.045, basis: 'vendor-stated' },
    { size: '1K', quality: 'standard', usd: 0.067, basis: 'vendor-stated' },
    { size: '2K', quality: 'standard', usd: 0.101, basis: 'vendor-stated' },
    { size: '4K', quality: 'standard', usd: 0.151, basis: 'vendor-stated' },
  ],
  tokenRates: { imageOutputPerMillion: 60, textInputPerMillion: 0.5 },
  batchFactor: 0.5,
  provenance: {
    source: 'vendor',
    lastVerified: '2026-12-19',
    verifiedUrl: 'https://ai.google.dev/gemini-api/docs/pricing',
  },
};

export function fixtureImageCatalog(
  models: ImageModel[] = [FIXTURE_PER_IMAGE, FIXTURE_TOKEN_BILLED],
): ImageCatalog {
  const base = {
    schemaVersion: 1,
    section: 'images' as const,
    generatedAt: '2026-12-19T00:00:00.000Z',
    providers: [
      {
        id: 'google',
        name: 'Google',
        country: 'US',
        pricingUrl: 'https://ai.google.dev/gemini-api/docs/pricing',
      },
      { id: 'xai', name: 'xAI', country: 'US', pricingUrl: 'https://docs.grok.com/developers/pricing' },
    ],
    models,
  };
  return { ...base, catalogHash: imageCatalogHash(base) };
}
