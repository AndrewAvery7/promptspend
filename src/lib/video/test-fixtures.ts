/**
 * A small, valid video catalog for tests. The figures are real (read on the
 * vendors' own pages on 2026-12-19) so a test that prints them prints the
 * truth, but tests must not depend on them staying current.
 */
import { videoCatalogHash, type VideoCatalog, type VideoModel } from './types';

/** Per second, priced by resolution only: xAI does not itemize sound. */
export const FIXTURE_PER_SECOND: VideoModel = {
  id: 'xai-grok-imagine-video-1-5',
  vendorModelId: 'grok-imagine-video-1.5',
  providerId: 'xai',
  displayName: 'Grok Imagine Video 1.5',
  status: 'current',
  billing: 'per-second',
  prices: [
    { resolution: '480p', audio: 'any', usdPerSecond: 0.08, basis: 'list' },
    { resolution: '720p', audio: 'any', usdPerSecond: 0.14, basis: 'list' },
    { resolution: '1080p', audio: 'any', usdPerSecond: 0.25, basis: 'list' },
  ],
  inputImageUsd: 0.01,
  provenance: {
    source: 'vendor',
    lastVerified: '2026-12-19',
    verifiedUrl: 'https://docs.grok.com/developers/pricing',
  },
};

/** Per second, priced by resolution and by whether sound is generated. */
export const FIXTURE_WITH_SOUND: VideoModel = {
  id: 'google-veo-3-1-fast',
  vendorModelId: 'veo-3.1-fast-generate-001',
  providerId: 'google',
  displayName: 'Veo 3.1 Fast',
  status: 'current',
  generatesAudio: true,
  billing: 'per-second',
  prices: [
    { resolution: '720p', audio: 'on', usdPerSecond: 0.1, basis: 'list' },
    { resolution: '1080p', audio: 'on', usdPerSecond: 0.12, basis: 'list' },
    { resolution: '4K', audio: 'on', usdPerSecond: 0.3, basis: 'list' },
    { resolution: '720p', audio: 'off', usdPerSecond: 0.08, basis: 'list' },
    { resolution: '1080p', audio: 'off', usdPerSecond: 0.1, basis: 'list' },
    { resolution: '4K', audio: 'off', usdPerSecond: 0.25, basis: 'list' },
  ],
  provenance: {
    source: 'vendor',
    lastVerified: '2026-12-19',
    verifiedUrl: 'https://cloud.google.com/model-garden/pricing',
  },
};

/** Token-billed, with the vendor's own worked per-second examples. */
export const FIXTURE_TOKEN_BILLED: VideoModel = {
  id: 'bytedance-seedance-2-6',
  vendorModelId: 'dreamina-seedance-2-6-261215',
  providerId: 'bytedance',
  displayName: 'Seedance 2.6',
  status: 'current',
  billing: 'per-video-tokens',
  prices: [
    { resolution: '720p', audio: 'any', usdPerSecond: 0.253, basis: 'vendor-stated' },
    { resolution: '1080p', audio: 'any', usdPerSecond: 0.622, basis: 'vendor-stated' },
    { resolution: '4K', audio: 'any', usdPerSecond: 1.011, basis: 'vendor-stated' },
  ],
  tokenRates: {
    videoPerMillion: 11.7,
    tokenFormula: '(input + output seconds) × width × height × fps / 1024',
  },
  provenance: {
    source: 'vendor',
    lastVerified: '2026-12-19',
    verifiedUrl: 'https://docs.byteplus.com/en/docs/modelark/model-pricing',
  },
};

export function fixtureVideoCatalog(
  models: VideoModel[] = [FIXTURE_PER_SECOND, FIXTURE_WITH_SOUND, FIXTURE_TOKEN_BILLED],
): VideoCatalog {
  const base = {
    schemaVersion: 1,
    section: 'video' as const,
    generatedAt: '2026-12-19T00:00:00.000Z',
    providers: [
      {
        id: 'google',
        name: 'Google',
        country: 'US',
        pricingUrl: 'https://cloud.google.com/model-garden/pricing',
      },
      { id: 'xai', name: 'xAI', country: 'US', pricingUrl: 'https://docs.grok.com/developers/pricing' },
      {
        id: 'bytedance',
        name: 'ByteDance',
        country: 'CN',
        pricingUrl: 'https://docs.byteplus.com/en/docs/modelark/model-pricing',
      },
    ],
    models,
  };
  return { ...base, catalogHash: videoCatalogHash(base) };
}
