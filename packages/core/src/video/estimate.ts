/**
 * Video price lookups and the video estimator's arithmetic.
 *
 * Shared by the website's video pages, the estimator script that runs on them
 * and the phone app, so all three answer "what does a second of video cost"
 * the same way. Pure: no catalog loading, no formatting beyond plain numbers.
 */
// Types only: the estimator's browser script imports this file, and a value
// import of './types' would pull the catalog validator into its chunk.
import type { VideoCatalog, VideoModel, VideoPrice, VideoResolution } from './types';

/** Same order as VIDEO_RESOLUTIONS in ./types; a test holds them equal. */
export const RESOLUTION_ORDER: readonly VideoResolution[] = [
  '360p',
  '480p',
  '540p',
  '720p',
  '1080p',
  '1440p',
  '4K',
  'any',
];

/** A light check that fetched JSON is a video catalog, for the browser script (the build runs the full validator). */
export function looksLikeVideoCatalog(value: unknown): value is VideoCatalog {
  const v = value as Partial<VideoCatalog> | null;
  return (
    v !== null &&
    typeof v === 'object' &&
    v.section === 'video' &&
    Array.isArray(v.models) &&
    v.models.every((m) => typeof m?.id === 'string' && Array.isArray(m.prices))
  );
}

/** Resolutions the estimator offers. A model priced flat (`any`) answers all four. */
export const ESTIMATOR_RESOLUTIONS = ['480p', '720p', '1080p', '4K'] as const;
export type EstimatorResolution = (typeof ESTIMATOR_RESOLUTIONS)[number];

/** Whether the clip has sound: generated audio, where the vendor prices it apart. */
export const ESTIMATOR_SOUND = ['on', 'off'] as const;
export type EstimatorSound = (typeof ESTIMATOR_SOUND)[number];

export interface PriceLookup {
  price: VideoPrice;
  /** Set when the price used is not exactly the one asked for, saying why. */
  note?: string;
}

/** The prices a model has at one resolution: its own, else its flat price. */
function atResolution(model: VideoModel, resolution: VideoResolution): VideoPrice[] {
  const exact = model.prices.filter((p) => p.resolution === resolution);
  return exact.length > 0 ? exact : model.prices.filter((p) => p.resolution === 'any');
}

/**
 * The per-second price at a resolution, with or without sound, or undefined
 * when the vendor lists no such price. Never interpolates a price:
 * - a price marked `any` for sound answers both;
 * - asking for silence on a model that only lists a with-sound price uses that
 *   price and says so (the vendor charges it either way);
 * - asking for sound on a model that only makes silent video is no price.
 */
export function lookupPrice(
  model: VideoModel,
  resolution: VideoResolution,
  sound: EstimatorSound = 'on',
): PriceLookup | undefined {
  const options = atResolution(model, resolution);
  if (options.length === 0) return undefined;
  const exact = options.find((p) => p.audio === sound);
  if (exact) return { price: exact };
  const either = options.find((p) => p.audio === 'any');
  if (either) {
    if (sound === 'on' && model.generatesAudio === false) return undefined;
    if (sound === 'off' && model.generatesAudio)
      return { price: either, note: 'sound is included in the price' };
    return { price: either };
  }
  // Only the other kind is listed.
  if (sound === 'off')
    return {
      price: options.find((p) => p.audio === 'on')!,
      note: 'no silent price listed; with-sound price used',
    };
  return undefined;
}

/** The cheapest price a model publishes at any resolution: its "from" figure. */
export function fromPrice(model: Pick<VideoModel, 'prices'>): VideoPrice {
  return [...model.prices].sort((a, b) => a.usdPerSecond - b.usdPerSecond)[0]!;
}

/** The figure an index row leads with: 720p with sound where offered, else 720p silent, else the "from" price. */
export function headlinePrice(model: VideoModel): VideoPrice {
  return (lookupPrice(model, '720p', 'on') ?? lookupPrice(model, '720p', 'off'))?.price ?? fromPrice(model);
}

/** Every resolution a model is priced at, smallest first (`any` last). */
export function resolutionsOf(model: Pick<VideoModel, 'prices'>): VideoResolution[] {
  const present = new Set(model.prices.map((p) => p.resolution));
  return RESOLUTION_ORDER.filter((r) => present.has(r));
}

/**
 * What one second of input video costs at a resolution, or undefined when the
 * vendor lists no charge for it. `atOutputRate` means the vendor bills input
 * seconds at the output price just looked up.
 */
export function inputVideoPerSecond(
  model: VideoModel,
  resolution: VideoResolution,
  outputPerSecond: number,
): number | undefined {
  const input = model.inputVideo;
  if (!input) return undefined;
  if (input.usdPerSecond !== undefined) return input.usdPerSecond;
  if (input.atOutputRate) return outputPerSecond;
  return input.byResolution?.[resolution] ?? input.byResolution?.any;
}

export interface EstimateInput {
  clipsPerMonth: number;
  secondsPerClip: number;
  resolution: EstimatorResolution;
  sound: EstimatorSound;
  /** Seconds of video sent in with each clip (to edit or extend); 0 for none. */
  inputSecondsPerClip: number;
}

export interface EstimateRow {
  model: VideoModel;
  offered: boolean;
  perSecond: number;
  /** One clip: its seconds of output plus any input-video charge. */
  perClip: number;
  perMonth: number;
  perYear: number;
  notes: string[];
}

/** A non-negative whole number, or 0. Estimator inputs come from form fields. */
function count(value: number): number {
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

/**
 * Monthly cost on each model for the same workload, cheapest first; models
 * with no price listed for it come last, marked, and are never given one.
 */
export function estimateVideo(models: readonly VideoModel[], input: EstimateInput): EstimateRow[] {
  const clips = count(input.clipsPerMonth);
  const seconds = count(input.secondsPerClip);
  const inputSeconds = count(input.inputSecondsPerClip);
  const rows = models.map((model): EstimateRow => {
    const found = lookupPrice(model, input.resolution, input.sound);
    if (!found) {
      const why =
        input.sound === 'on' && model.generatesAudio === false
          ? 'makes silent video only'
          : `no price listed at ${input.resolution}${input.sound === 'on' ? ' with sound' : ''}`;
      return {
        model,
        offered: false,
        perSecond: 0,
        perClip: 0,
        perMonth: 0,
        perYear: 0,
        notes: [why],
      };
    }
    const notes = found.note ? [found.note] : [];
    const perSecond = found.price.usdPerSecond;
    let inputCharge = 0;
    if (inputSeconds > 0) {
      const rate = inputVideoPerSecond(model, input.resolution, perSecond);
      if (rate !== undefined) inputCharge = inputSeconds * rate;
      else notes.push('no input-video price listed; not included');
    }
    if (model.maxSeconds !== undefined && seconds > model.maxSeconds)
      notes.push(`longest clip is ${model.maxSeconds} s; priced per second all the same`);
    if (found.price.basis === 'calculated') notes.push('per-second figure calculated from token rates');
    if (model.intro)
      notes.push(`${Math.round((1 - model.intro.factor) * 100)}% off until ${model.intro.until}`);
    const perClip = seconds * perSecond + inputCharge;
    const perMonth = clips * perClip;
    return {
      model,
      offered: true,
      perSecond,
      perClip,
      perMonth,
      perYear: perMonth * 12,
      notes,
    };
  });
  return rows.sort(
    (a, b) =>
      Number(b.offered) - Number(a.offered) ||
      a.perMonth - b.perMonth ||
      a.perSecond - b.perSecond ||
      a.model.id.localeCompare(b.model.id),
  );
}

/** "$0.04", "$0.0408", "$1,234.50": enough decimals to show the vendor's own figure. */
export function formatVideoPrice(usd: number): string {
  if (usd >= 1)
    return `$${usd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const digits = Math.max(2, Math.min(4, String(Number(usd.toPrecision(6))).split('.')[1]?.length ?? 2));
  return `$${usd.toFixed(digits)}`;
}
