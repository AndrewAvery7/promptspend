/**
 * The video-model price catalog: `public/data/video.json`.
 *
 * A third file, apart from the text catalog (`pricing.json`) and the image
 * catalog, for the same reason the image file is apart: every text tool
 * assumes a price is per token, and the image tools assume per image. A
 * video price is per second of output, so it lives where neither can read it.
 * `src/lib/video/no-mixing.test.ts` holds that line.
 *
 * What a row records apart from its unit is shared with the image section
 * (see ../media/shared.ts). The unit:
 *
 *   per-second        the vendor prices each second of output video by
 *                     resolution, and sometimes by whether sound is generated
 *                     (Veo, xAI, Alibaba, Meta, Black Forest Labs, Runway).
 *   per-video-tokens  the vendor bills video tokens per million (ByteDance
 *                     Seedance, Google Gemini Omni). The token rates are
 *                     stored, and each per-second figure says where it came
 *                     from: the vendor's own stated equivalent or worked
 *                     example (`vendor-stated`), or our arithmetic with the
 *                     working shown (`calculated`).
 */
import {
  ID,
  TOKEN_PRICE_WORDING,
  fnv1a,
  isRate,
  validateMediaProviders,
  validateMediaRowBase,
  type MediaProvider,
  type MediaRowBase,
} from '../media/shared';

export const VIDEO_SCHEMA_VERSION = 1;

/**
 * Output resolution classes, by the short edge. `any` is a flat price that
 * applies to every resolution the model offers. Vendors' own names map here:
 * HD = 720p, FHD = 1080p, QHD = 1440p, UHD = 4K.
 */
export const VIDEO_RESOLUTIONS = ['360p', '480p', '540p', '720p', '1080p', '1440p', '4K', 'any'] as const;
export type VideoResolution = (typeof VIDEO_RESOLUTIONS)[number];

/**
 * Sound, as the price depends on it.
 *   on    the price when the model generates sound with the video
 *   off   the price for silent video
 *   any   the vendor's price does not depend on sound (or does not say)
 */
export const VIDEO_AUDIO = ['on', 'off', 'any'] as const;
export type VideoAudio = (typeof VIDEO_AUDIO)[number];

export type VideoBilling = 'per-second' | 'per-video-tokens';

/** Where a per-second dollar figure came from; the same three as images. */
export type VideoPriceBasis = 'list' | 'vendor-stated' | 'calculated';

export interface VideoPrice {
  resolution: VideoResolution;
  audio: VideoAudio;
  /** USD per second of output video. */
  usdPerSecond: number;
  basis: VideoPriceBasis;
  /** The vendor's own wording for the tier, e.g. "FHD". */
  label?: string;
  /** Required for `calculated`: the arithmetic, in words a reader can redo. */
  working?: string;
}

export interface VideoTokenRates {
  /** USD per million video tokens (output, or output plus input where the
   *  vendor bills both seconds at one rate). */
  videoPerMillion: number;
  /** How the vendor counts tokens, in its own words, e.g. "(input + output
   *  seconds) × width × height × fps / 1024". */
  tokenFormula?: string;
  /** The rate per resolution, when the vendor prices tokens differently by
   *  resolution (ByteDance). `videoPerMillion` is then the lowest of them. */
  byResolution?: Partial<Record<VideoResolution, number>>;
  textInputPerMillion?: number;
}

/**
 * Feeding a video in (edit, extend, reference). Exactly one of the three
 * ways a vendor states it:
 *   usdPerSecond   one rate for every input second (0 when free)
 *   atOutputRate   input seconds cost the same as output seconds at the
 *                  chosen resolution (Alibaba's Wan 3.0: "billable duration =
 *                  input video duration + output video duration")
 *   byResolution   input seconds have their own rate per resolution
 */
export interface VideoInputPrice {
  usdPerSecond?: number;
  atOutputRate?: true;
  byResolution?: Partial<Record<VideoResolution, number>>;
  note?: string;
}

export interface VideoModel extends MediaRowBase {
  /** True for models that only transform an input video (they need one). */
  editOnly?: boolean;
  /** Whether the model can generate sound at all. Absent when the vendor does not say. */
  generatesAudio?: boolean;
  billing: VideoBilling;
  prices: VideoPrice[];
  tokenRates?: VideoTokenRates;
  inputVideo?: VideoInputPrice;
  /** USD per input image (image-to-video), when the vendor charges for it. */
  inputImageUsd?: number;
  /** The longest clip one request can return, in seconds. */
  maxSeconds?: number;
  /** Batch / offline price multiplier, when the vendor offers one. */
  batchFactor?: number;
  /** Something a reader must know to read the prices right, shown on the
   *  model's page, e.g. why a lower token rate still costs more per second. */
  note?: string;
}

export type VideoProvider = MediaProvider;

export interface VideoCatalog {
  schemaVersion: number;
  section: 'video';
  generatedAt: string;
  /** FNV-1a fingerprint of the prices (`videoCatalogHash`). Hand edits must
   *  update it; `validate:catalog` prints the expected value. */
  catalogHash: string;
  providers: VideoProvider[];
  models: VideoModel[];
}

const BILLINGS: VideoBilling[] = ['per-second', 'per-video-tokens'];
const BASES: VideoPriceBasis[] = ['list', 'vendor-stated', 'calculated'];
/** Above this a per-second price is a typo or a per-million rate in the wrong field. */
const MAX_USD_PER_SECOND = 5;
/** Image-section fields on a video row mean a row was pasted into the wrong file. */
const IMAGE_FIELDS = ['inputImage', 'size', 'quality'] as const;

/** Every problem in the file, as readable sentences. Empty means valid. */
export function validateVideoCatalog(input: unknown): string[] {
  const errors: string[] = [];
  const cat = input as Partial<VideoCatalog> | null;
  if (cat === null || typeof cat !== 'object') return ['video catalog is not an object'];
  if (cat.schemaVersion !== VIDEO_SCHEMA_VERSION)
    errors.push(`schemaVersion must be ${VIDEO_SCHEMA_VERSION}`);
  if (cat.section !== 'video') errors.push('section must be "video"');
  if (typeof cat.generatedAt !== 'string' || Number.isNaN(Date.parse(cat.generatedAt)))
    errors.push('generatedAt must be an ISO date-time');
  if (typeof cat.catalogHash !== 'string' || !/^[0-9a-f]{16}$/.test(cat.catalogHash))
    errors.push('catalogHash must be 16 hex characters');
  if (!Array.isArray(cat.providers)) errors.push('providers must be an array');
  if (!Array.isArray(cat.models)) errors.push('models must be an array');
  if (errors.length > 0) return errors;

  const providerIds = validateMediaProviders(cat.providers!, errors);
  const today = cat.generatedAt!.slice(0, 10);
  const ids = new Set<string>();
  for (const [i, m] of cat.models!.entries()) {
    const label = m?.id ? `video/${m.id}` : `models[${i}]`;
    if (typeof m?.id !== 'string' || !ID.test(m.id)) {
      errors.push(`${label}: id must be a lowercase slug`);
      continue;
    }
    if (ids.has(m.id)) errors.push(`${label}: duplicate id`);
    ids.add(m.id);
    // The daily check removes an intro the day after it ends, so an ended
    // intro in a file not yet rewritten is not an error here.
    validateMediaRowBase(m, { label, providerIds, today, rejectExpiredIntro: false }, errors);
    if (!BILLINGS.includes(m.billing)) errors.push(`${label}: billing must be one of ${BILLINGS.join(', ')}`);

    for (const foreign of IMAGE_FIELDS) {
      if (foreign in (m as object)) errors.push(`${label}: "${foreign}" is an image-catalog field`);
    }

    if (!Array.isArray(m.prices) || m.prices.length === 0) {
      errors.push(`${label}: at least one price is required`);
    } else {
      const seen = new Set<string>();
      for (const [j, price] of m.prices.entries()) {
        const where = `${label}: prices[${j}]`;
        if ('size' in (price as object) || 'quality' in (price as object) || 'usd' in (price as object))
          errors.push(
            `${where}: size, quality and usd are image-price fields; a video price is usdPerSecond`,
          );
        if (!VIDEO_RESOLUTIONS.includes(price?.resolution))
          errors.push(`${where}: resolution must be one of ${VIDEO_RESOLUTIONS.join(', ')}`);
        if (!VIDEO_AUDIO.includes(price?.audio))
          errors.push(`${where}: audio must be one of ${VIDEO_AUDIO.join(', ')}`);
        if (!isRate(price?.usdPerSecond, MAX_USD_PER_SECOND) || price.usdPerSecond === 0)
          errors.push(
            `${where}: usdPerSecond must be a positive per-second price under $${MAX_USD_PER_SECOND}`,
          );
        if (!BASES.includes(price?.basis)) errors.push(`${where}: basis must be one of ${BASES.join(', ')}`);
        if (m.billing === 'per-second' && price?.basis !== 'list')
          errors.push(`${where}: a per-second model's prices are "list" prices`);
        if (m.billing === 'per-video-tokens' && price?.basis === 'list')
          errors.push(
            `${where}: a token-billed model's per-second figure is "vendor-stated" or "calculated"`,
          );
        if (
          price?.basis === 'calculated' &&
          (typeof price.working !== 'string' || price.working.trim() === '')
        )
          errors.push(`${where}: a calculated price must show its working`);
        for (const text of [price?.label, price?.working]) {
          if (typeof text === 'string' && TOKEN_PRICE_WORDING.test(text) && price?.basis !== 'calculated')
            errors.push(`${where}: per-token wording belongs only in a calculated price's working`);
        }
        const key = `${price?.resolution}/${price?.audio}`;
        if (seen.has(key)) errors.push(`${where}: duplicate resolution and sound ${key}`);
        seen.add(key);
      }
      if (m.prices.some((p) => p?.resolution === 'any') && m.prices.some((p) => p?.resolution !== 'any'))
        errors.push(`${label}: a flat "any" resolution price cannot be mixed with priced resolutions`);
      if (m.prices.some((p) => p?.audio === 'any') && m.prices.some((p) => p?.audio !== 'any'))
        errors.push(`${label}: a sound-independent ("any") price cannot be mixed with sound on/off prices`);
      if (m.generatesAudio === false && m.prices.some((p) => p?.audio === 'on'))
        errors.push(`${label}: a model that generates no sound cannot have a sound-on price`);
    }

    if (m.billing === 'per-video-tokens') {
      const t = m.tokenRates;
      if (!t || !isRate(t.videoPerMillion) || t.videoPerMillion === 0)
        errors.push(`${label}: a token-billed model needs tokenRates.videoPerMillion`);
      else {
        if (t.textInputPerMillion !== undefined && !isRate(t.textInputPerMillion))
          errors.push(`${label}: tokenRates.textInputPerMillion must be a rate`);
        if (t.byResolution !== undefined) {
          const rates = Object.entries(t.byResolution);
          if (rates.length === 0) errors.push(`${label}: tokenRates.byResolution is empty`);
          for (const [res, rate] of rates) {
            if (!VIDEO_RESOLUTIONS.includes(res as VideoResolution))
              errors.push(`${label}: tokenRates.byResolution has an unknown resolution "${res}"`);
            if (!isRate(rate) || rate === 0)
              errors.push(`${label}: tokenRates.byResolution.${res} must be a rate`);
          }
          if (rates.length > 0 && Math.min(...rates.map(([, r]) => r as number)) !== t.videoPerMillion)
            errors.push(`${label}: tokenRates.videoPerMillion must be the lowest byResolution rate`);
        }
      }
    } else if (m.tokenRates !== undefined) {
      errors.push(`${label}: tokenRates belong only to token-billed models`);
    }

    if (m.inputVideo !== undefined) {
      const iv = m.inputVideo;
      const ways = [
        iv.usdPerSecond !== undefined,
        iv.atOutputRate !== undefined,
        iv.byResolution !== undefined,
      ];
      if (ways.filter(Boolean).length !== 1)
        errors.push(`${label}: inputVideo needs exactly one of usdPerSecond, atOutputRate or byResolution`);
      if (iv.usdPerSecond !== undefined && !isRate(iv.usdPerSecond, MAX_USD_PER_SECOND))
        errors.push(`${label}: inputVideo.usdPerSecond must be a per-second price`);
      if (iv.atOutputRate !== undefined && iv.atOutputRate !== true)
        errors.push(`${label}: inputVideo.atOutputRate can only be true`);
      if (iv.byResolution !== undefined)
        for (const [res, rate] of Object.entries(iv.byResolution)) {
          if (!VIDEO_RESOLUTIONS.includes(res as VideoResolution))
            errors.push(`${label}: inputVideo.byResolution has an unknown resolution "${res}"`);
          if (!isRate(rate, MAX_USD_PER_SECOND))
            errors.push(`${label}: inputVideo.byResolution.${res} must be a price`);
        }
    }
    if (m.note !== undefined && (typeof m.note !== 'string' || m.note.trim() === ''))
      errors.push(`${label}: note must be text`);
    if (typeof m.note === 'string' && TOKEN_PRICE_WORDING.test(m.note))
      errors.push(`${label}: per-token wording does not belong in a video row's note`);
    if (m.inputImageUsd !== undefined && !isRate(m.inputImageUsd, MAX_USD_PER_SECOND))
      errors.push(`${label}: inputImageUsd must be a per-image price`);
    if (
      m.maxSeconds !== undefined &&
      !(Number.isInteger(m.maxSeconds) && m.maxSeconds > 0 && m.maxSeconds <= 600)
    )
      errors.push(`${label}: maxSeconds must be a whole number of seconds`);
    if (m.batchFactor !== undefined && !(isRate(m.batchFactor, 1) && m.batchFactor > 0))
      errors.push(`${label}: batchFactor must be between 0 and 1`);
  }
  return errors;
}

export function assertVideoCatalog(input: unknown): asserts input is VideoCatalog {
  const errors = validateVideoCatalog(input);
  if (errors.length > 0) throw new Error(`Invalid video catalog:\n  - ${errors.join('\n  - ')}`);
}

/**
 * Fingerprint of what a reader is charged: providers, models, prices, rates,
 * status and promotions. `lastVerified` is left out on purpose, so the daily
 * re-read of a page that still agrees does not look like a price change.
 */
export function videoCatalogHash(
  catalog: Pick<VideoCatalog, 'schemaVersion' | 'providers' | 'models'>,
): string {
  const canonical = JSON.stringify({
    section: 'video',
    schemaVersion: catalog.schemaVersion,
    providers: [...catalog.providers]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((p) => [p.id, p.name, p.country, p.pricingUrl]),
    models: [...catalog.models]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((m) => [
        m.id,
        m.vendorModelId,
        m.providerId,
        m.displayName,
        m.status,
        m.shutdownDate ?? null,
        m.billing,
        [...m.prices]
          .sort((a, b) => `${a.resolution}/${a.audio}`.localeCompare(`${b.resolution}/${b.audio}`))
          .map((p) => [p.resolution, p.audio, p.usdPerSecond, p.basis]),
        m.tokenRates
          ? [
              m.tokenRates.videoPerMillion,
              m.tokenRates.textInputPerMillion ?? null,
              m.tokenRates.byResolution ? Object.entries(m.tokenRates.byResolution).sort() : null,
            ]
          : null,
        m.inputVideo
          ? [
              m.inputVideo.usdPerSecond ?? null,
              m.inputVideo.atOutputRate ?? null,
              m.inputVideo.byResolution ? Object.entries(m.inputVideo.byResolution).sort() : null,
            ]
          : null,
        m.inputImageUsd ?? null,
        m.maxSeconds ?? null,
        m.batchFactor ?? null,
        m.intro ? [m.intro.factor, m.intro.until] : null,
        m.openPromo?.factor ?? null,
        m.provenance.verifiedUrl,
        m.provenance.needsReview ?? false,
      ]),
  });
  return fnv1a(canonical);
}

/** A video model's display price: the cheapest per-second figure it lists. */
export function cheapestPerSecond(model: Pick<VideoModel, 'prices'>): number {
  return Math.min(...model.prices.map((p) => p.usdPerSecond));
}
