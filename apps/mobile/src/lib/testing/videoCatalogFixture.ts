/**
 * A small, valid video catalog for the app's tests only (nothing the app ships
 * imports it). Four providers and six models cover each kind of row: a price
 * that depends on sound, one that does not, a token-billed model with a
 * vendor-stated and a calculated figure, a model with no 720p price, a retired
 * model and an edit-only one.
 */
import { videoCatalogHash, type VideoCatalog, type VideoModel } from '@promptspend/core';

const PROVENANCE = { source: 'vendor' as const, lastVerified: '2026-12-19' };

/** Priced by resolution and by sound, with an introductory offer and a clip limit. */
export const GOOGLE_MODEL: VideoModel = {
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
  intro: { factor: 0.5, until: '2027-01-31' },
  maxSeconds: 8,
  provenance: {
    ...PROVENANCE,
    lastChanged: '2026-12-10',
    verifiedUrl: 'https://cloud.google.com/vertex-ai/generative-ai/pricing',
  },
};

/** Priced by resolution only (sound not itemized), with an input-video price. */
export const XAI_MODEL: VideoModel = {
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
  inputVideo: { usdPerSecond: 0.05 },
  inputImageUsd: 0.01,
  provenance: { ...PROVENANCE, verifiedUrl: 'https://docs.x.ai/docs/models' },
};

/** Token-billed: a vendor-stated figure at 720p and a calculated one at 1080p. Flagged for review. */
export const BYTEDANCE_MODEL: VideoModel = {
  id: 'bytedance-seedance-2-6',
  vendorModelId: 'dreamina-seedance-2-6-261215',
  providerId: 'bytedance',
  displayName: 'Seedance 2.6',
  status: 'current',
  billing: 'per-video-tokens',
  prices: [
    { resolution: '720p', audio: 'any', usdPerSecond: 0.253, basis: 'vendor-stated' },
    {
      resolution: '1080p',
      audio: 'any',
      usdPerSecond: 0.622,
      basis: 'calculated',
      working: 'The vendor prices a 5-second 1080p clip at $3.11: 3.11 / 5 = $0.622 a second.',
    },
  ],
  tokenRates: { videoPerMillion: 11.7 },
  provenance: {
    ...PROVENANCE,
    verifiedUrl: 'https://docs.byteplus.com/en/docs/modelark/model-pricing',
    needsReview: true,
    reviewNote: 'The vendor page and its calculator disagree at 1080p.',
  },
};

/** The cheapest per second, but with no 720p price: it sorts after every model that has one. */
export const RUNWAY_MODEL: VideoModel = {
  id: 'runway-gen-test',
  vendorModelId: 'gen-test',
  providerId: 'runway',
  displayName: 'Gen Test',
  status: 'preview',
  generatesAudio: false,
  billing: 'per-second',
  prices: [{ resolution: '1080p', audio: 'any', usdPerSecond: 0.05, basis: 'list' }],
  provenance: { ...PROVENANCE, verifiedUrl: 'https://docs.dev.runwayml.com/guides/pricing/' },
};

/** Retired: listed, labeled, never in the estimator. */
export const RETIRED_MODEL: VideoModel = {
  id: 'google-veo-old',
  vendorModelId: 'veo-old',
  providerId: 'google',
  displayName: 'Veo Old',
  status: 'deprecated',
  shutdownDate: '2026-12-31',
  billing: 'per-second',
  prices: [{ resolution: '720p', audio: 'any', usdPerSecond: 0.04, basis: 'list' }],
  provenance: { ...PROVENANCE, verifiedUrl: 'https://cloud.google.com/vertex-ai/generative-ai/pricing' },
};

/** Needs an input video: listed, labeled, never in the estimator. */
export const EDIT_ONLY_MODEL: VideoModel = {
  id: 'xai-grok-video-edit',
  vendorModelId: 'grok-video-edit',
  providerId: 'xai',
  displayName: 'Grok Video Edit',
  status: 'current',
  editOnly: true,
  billing: 'per-second',
  prices: [{ resolution: '720p', audio: 'any', usdPerSecond: 0.06, basis: 'list' }],
  inputVideo: { atOutputRate: true },
  provenance: { ...PROVENANCE, verifiedUrl: 'https://docs.x.ai/docs/models' },
};

export const ALL_VIDEO_MODELS = [
  GOOGLE_MODEL,
  XAI_MODEL,
  BYTEDANCE_MODEL,
  RUNWAY_MODEL,
  RETIRED_MODEL,
  EDIT_ONLY_MODEL,
];

export function videoCatalogFixture(models: VideoModel[] = ALL_VIDEO_MODELS): VideoCatalog {
  const base = {
    schemaVersion: 1,
    section: 'video' as const,
    generatedAt: '2026-12-19T12:00:00.000Z',
    providers: [
      {
        id: 'bytedance',
        name: 'ByteDance',
        country: 'CN',
        pricingUrl: 'https://docs.byteplus.com/en/docs/modelark/model-pricing',
      },
      {
        id: 'google',
        name: 'Google',
        country: 'US',
        pricingUrl: 'https://cloud.google.com/vertex-ai/generative-ai/pricing',
      },
      {
        id: 'runway',
        name: 'Runway',
        country: 'US',
        pricingUrl: 'https://docs.dev.runwayml.com/guides/pricing/',
      },
      { id: 'xai', name: 'xAI', country: 'US', pricingUrl: 'https://docs.x.ai/docs/models' },
    ],
    models: [...models],
  };
  return { ...base, catalogHash: videoCatalogHash(base) };
}
