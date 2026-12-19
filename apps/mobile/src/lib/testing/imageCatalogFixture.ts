/**
 * A small, valid image catalog for the app's tests only (nothing the app ships
 * imports it). Three providers and four models cover each kind of row: a
 * per-image list price, a vendor-stated token price, a calculated token price
 * with its working, and a retired model.
 */
import type { ImageCatalog, ImageModel } from '@promptspend/core';

const PROVENANCE = { source: 'vendor' as const, lastVerified: '2026-12-19' };

export const XAI_MODEL: ImageModel = {
  id: 'xai-grok-imagine-image-2-0',
  vendorModelId: 'grok-imagine-image-2.0',
  providerId: 'xai',
  displayName: 'Grok Imagine Image 2.0',
  status: 'current',
  billing: 'per-image',
  prices: [
    { size: '1K', quality: 'low', usd: 0.04, basis: 'list' },
    { size: '2K', quality: 'low', usd: 0.06, basis: 'list' },
    { size: '1K', quality: 'medium', usd: 0.06, basis: 'list' },
    { size: '2K', quality: 'medium', usd: 0.08, basis: 'list' },
  ],
  inputImage: { usd: 0.01 },
  provenance: { ...PROVENANCE, verifiedUrl: 'https://docs.x.ai/docs/models' },
};

export const GOOGLE_MODEL: ImageModel = {
  id: 'google-nano-banana-2',
  vendorModelId: 'gemini-3.1-flash-image',
  providerId: 'google',
  displayName: 'Nano Banana 2',
  aka: 'Gemini 3.1 Flash Image',
  status: 'current',
  billing: 'per-image-tokens',
  prices: [
    { size: '1K', quality: 'standard', usd: 0.067, basis: 'vendor-stated' },
    { size: '2K', quality: 'standard', usd: 0.101, basis: 'vendor-stated' },
    { size: '4K', quality: 'standard', usd: 0.151, basis: 'vendor-stated' },
  ],
  tokenRates: { imageOutputPerMillion: 60 },
  provenance: { ...PROVENANCE, verifiedUrl: 'https://ai.google.dev/gemini-api/docs/pricing' },
};

export const OPENAI_MODEL: ImageModel = {
  id: 'openai-gpt-image-test',
  vendorModelId: 'gpt-image-test',
  providerId: 'openai',
  displayName: 'GPT Image Test',
  status: 'current',
  billing: 'per-image-tokens',
  prices: [
    {
      size: '1K',
      quality: 'low',
      usd: 0.02472,
      basis: 'calculated',
      label: '1024x1024',
      working: '824 output tokens at $30 per million image-output tokens: 824 x 30 / 1,000,000 = $0.02472.',
    },
    {
      size: '1K',
      quality: 'high',
      usd: 0.1,
      basis: 'calculated',
      working: '3,333 output tokens at $30 per million: about $0.1.',
    },
  ],
  tokenRates: { imageOutputPerMillion: 30 },
  provenance: { ...PROVENANCE, verifiedUrl: 'https://openai.com/api/pricing/' },
};

export const RETIRED_MODEL: ImageModel = {
  id: 'google-imagen-old',
  vendorModelId: 'imagen-old',
  providerId: 'google',
  displayName: 'Imagen Old',
  status: 'deprecated',
  shutdownDate: '2026-12-31',
  billing: 'per-image',
  prices: [{ size: 'any', quality: 'standard', usd: 0.02, basis: 'list' }],
  provenance: { ...PROVENANCE, verifiedUrl: 'https://ai.google.dev/gemini-api/docs/pricing' },
};

export function imageCatalogFixture(
  models: ImageModel[] = [XAI_MODEL, GOOGLE_MODEL, OPENAI_MODEL, RETIRED_MODEL],
) {
  const catalog: ImageCatalog = {
    schemaVersion: 1,
    section: 'images',
    generatedAt: '2026-12-19T12:00:00.000Z',
    catalogHash: '0123456789abcdef',
    providers: [
      {
        id: 'google',
        name: 'Google',
        country: 'US',
        pricingUrl: 'https://ai.google.dev/gemini-api/docs/pricing',
      },
      { id: 'openai', name: 'OpenAI', country: 'US', pricingUrl: 'https://openai.com/api/pricing/' },
      { id: 'xai', name: 'xAI', country: 'US', pricingUrl: 'https://docs.x.ai/docs/models' },
    ],
    models,
  };
  return catalog;
}
