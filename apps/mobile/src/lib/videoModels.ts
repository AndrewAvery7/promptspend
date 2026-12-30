/**
 * What the app's Video section shows, worked out from the video catalog.
 *
 * Every price and sum comes from the shared code in
 * `@promptspend/core/video/estimate` (the website's video pages use the same
 * functions), so a phone and promptspend.com always agree. This file only
 * orders, filters and words things for the screens.
 *
 * Video prices never meet text or image prices: nothing here touches the other
 * catalogs, and no text or image screen imports this file
 * (`videoNoMixing-test.ts` holds that). A video price is per second of output.
 */
import {
  ESTIMATOR_RESOLUTIONS,
  ESTIMATOR_SOUND,
  RESOLUTION_ORDER,
  fromPrice,
  headlinePrice,
  lookupPrice,
  type EstimateInput,
  type EstimatorSound,
} from '@promptspend/core/video/estimate';
import type { VideoCatalog, VideoModel, VideoPrice, VideoProvider } from '@promptspend/core';

import { formatCheckDate } from '@/lib/mediaFormat';

/** How many models the estimator sets side by side, as on the website. */
export const VIDEO_ESTIMATOR_SLOTS = 4;

/**
 * The workload the estimator opens on, as on the website (`DEFAULT_ESTIMATE`
 * in src/lib/seo/video-pages.ts): 100 clips a month of 8 seconds at 720p with
 * sound, and no input video.
 */
export const DEFAULT_VIDEO_ESTIMATE: EstimateInput = {
  clipsPerMonth: 100,
  secondsPerClip: 8,
  resolution: '720p',
  sound: 'on',
  inputSecondsPerClip: 0,
};

/** The clip length the model page's "cost of a clip" figures are worked in. */
export const EXAMPLE_SECONDS = DEFAULT_VIDEO_ESTIMATE.secondsPerClip;

export const CLIPS_PER_MONTH_MAX = 10_000_000;
/** The website's estimator allows up to 600 seconds per clip and of input video. */
export const SECONDS_MAX = 600;

export const SOUND_WORDS: Record<EstimatorSound, string> = { on: 'With sound', off: 'Silent' };

export { ESTIMATOR_RESOLUTIONS, ESTIMATOR_SOUND };

/** Models a reader can still choose: not retired, and able to make a video from a prompt. */
export function isComparable(model: VideoModel): boolean {
  return model.status !== 'deprecated' && !model.editOnly;
}

/** True when the model lists a 720p price, with or without sound. */
export function has720pPrice(model: VideoModel): boolean {
  return lookupPrice(model, '720p', 'on') !== undefined || lookupPrice(model, '720p', 'off') !== undefined;
}

/**
 * Every model in the website's index order: models a reader can choose first,
 * then those with a 720p price before those without, cheapest at 720p first
 * (with sound where offered, else silent, else the "from" price).
 */
export function videoModelsByPrice(catalog: VideoCatalog): VideoModel[] {
  return [...catalog.models].sort(
    (a, b) =>
      Number(isComparable(b)) - Number(isComparable(a)) ||
      Number(has720pPrice(b)) - Number(has720pPrice(a)) ||
      headlinePrice(a).usdPerSecond - headlinePrice(b).usdPerSecond ||
      a.id.localeCompare(b.id),
  );
}

/** The two 720p figures a list row shows, each undefined when the vendor lists none. */
export function sevenTwentyPrices(model: VideoModel): { withSound?: number; silent?: number } {
  return {
    withSound: lookupPrice(model, '720p', 'on')?.price.usdPerSecond,
    silent: lookupPrice(model, '720p', 'off')?.price.usdPerSecond,
  };
}

export function fromPerSecond(model: VideoModel): number {
  return fromPrice(model).usdPerSecond;
}

export function providerOf(catalog: VideoCatalog, model: VideoModel): VideoProvider | undefined {
  return catalog.providers.find((p) => p.id === model.providerId);
}

export function estimatorChoices(catalog: VideoCatalog): VideoModel[] {
  return catalog.models.filter(isComparable).sort((a, b) => a.displayName.localeCompare(b.displayName));
}

/**
 * The four models the estimator opens on, picked as the website's video index
 * picks them (`defaultEstimatorModels`): each provider's dearest current model
 * that lists a 720p price with sound, so the default compares flagships.
 */
export function defaultEstimatorIds(catalog: VideoCatalog): string[] {
  const picked: VideoModel[] = [];
  const byPrice = catalog.models
    .filter(isComparable)
    .filter((m) => lookupPrice(m, '720p', 'on'))
    .sort(
      (a, b) => headlinePrice(b).usdPerSecond - headlinePrice(a).usdPerSecond || a.id.localeCompare(b.id),
    );
  for (const model of byPrice) {
    if (picked.length === VIDEO_ESTIMATOR_SLOTS) break;
    if (!picked.some((p) => p.providerId === model.providerId)) picked.push(model);
  }
  return picked.map((m) => m.id);
}

/** Adds or removes one model from the estimator's picks, keeping at most four. */
export function toggleEstimatorModel(selected: readonly string[], id: string): string[] {
  if (selected.includes(id)) return selected.filter((x) => x !== id);
  if (selected.length >= VIDEO_ESTIMATOR_SLOTS) return [...selected];
  return [...selected, id];
}

/** The short label a list row carries, in the website's order of importance. */
export function statusLabel(model: VideoModel): string | null {
  if (model.status === 'deprecated') return 'Retired by its vendor';
  if (model.editOnly) return 'Edits video only';
  if (model.status === 'preview') return 'Preview';
  if (model.provenance.needsReview) return 'We are double-checking this price';
  return null;
}

/** "720p", or "Any resolution" for a flat price. */
export function resolutionWord(resolution: VideoPrice['resolution']): string {
  return resolution === 'any' ? 'Any resolution' : resolution;
}

/** What the sound side of a price means, as the website's price table words it. */
export function soundWord(model: VideoModel, price: VideoPrice): string {
  if (price.audio === 'on') return 'With sound';
  if (price.audio === 'off') return 'Silent';
  if (model.generatesAudio === true) return 'Sound included';
  if (model.generatesAudio === false) return 'Silent';
  return 'Sound not priced apart';
}

/** A model's prices for its page: smallest resolution first, with sound before silent. */
export function pricesForPage(model: VideoModel): VideoPrice[] {
  const soundRank = (audio: VideoPrice['audio']) => ['on', 'off', 'any'].indexOf(audio);
  return [...model.prices].sort(
    (a, b) =>
      RESOLUTION_ORDER.indexOf(a.resolution) - RESOLUTION_ORDER.indexOf(b.resolution) ||
      soundRank(a.audio) - soundRank(b.audio),
  );
}

/** How the vendor bills the model, in a sentence, as on the website's model page. */
export function billingSentence(model: VideoModel, provider: VideoProvider | undefined): string {
  const name = provider?.name ?? model.providerId;
  if (model.billing === 'per-second') return `${name} charges a price per second of generated video.`;
  const stated = model.prices.every((p) => p.basis === 'vendor-stated');
  return stated
    ? `${name} bills this model by the video tokens it produces and states the resulting price per second itself; those are the figures shown.`
    : `${name} bills this model by the video tokens it produces. The per-second figures come from its own worked examples; each shows its working.`;
}

/** Percent off for an intro or open promotion's factor, e.g. 0.5 -> 50. */
export function percentOff(factor: number): number {
  return Math.round((1 - factor) * 100);
}

/** "shut down Jun 30, 2026" once the day has passed, "shutting down Dec 31, 2026" before it. */
export function shutdownWords(day: string, today = new Date().toISOString().slice(0, 10)): string {
  return `${day < today ? 'shut down' : 'shutting down'} ${formatCheckDate(day)}`;
}
