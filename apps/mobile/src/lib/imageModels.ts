/**
 * What the app's Images section shows, worked out from the image catalog.
 *
 * Every price and sum comes from the shared code in
 * `@promptspend/core/images/estimate` (the website's image pages use the same
 * functions), so a phone and promptspend.com always agree. This file only
 * orders, filters and words things for the screens.
 *
 * Image prices never meet text prices: nothing here touches the text catalog,
 * and no text screen imports this file (`imageNoMixing-test.ts` holds that).
 */
import {
  ESTIMATOR_QUALITIES,
  ESTIMATOR_SIZES,
  fromPrice,
  headlinePrice,
  lookupPrice,
  type EstimatorQuality,
  type EstimatorSize,
} from '@promptspend/core/images/estimate';
import type { ImageCatalog, ImageModel, ImageProvider, ImageQuality } from '@promptspend/core';

/** How many models the estimator sets side by side, as on the website. */
export const IMAGE_ESTIMATOR_SLOTS = 4;

/** The workload the estimator opens on, as on the website. */
export const DEFAULT_IMAGE_ESTIMATE = {
  imagesPerMonth: 1000,
  size: '1K' as EstimatorSize,
  quality: 'standard' as EstimatorQuality,
  inputImagesPerImage: 0,
};

export const IMAGES_PER_MONTH_MAX = 100_000_000;
export const INPUT_IMAGES_MAX = 16;

export const QUALITY_WORDS: Record<ImageQuality, string> = {
  low: 'Low',
  medium: 'Medium',
  standard: 'Standard',
  high: 'High',
};

export { ESTIMATOR_QUALITIES, ESTIMATOR_SIZES };

/** Every model, cheapest at 1K standard first (its "from" price where 1K is not offered). */
export function imageModelsByPrice(catalog: ImageCatalog): ImageModel[] {
  return [...catalog.models].sort(
    (a, b) =>
      headlinePrice(a).usd - headlinePrice(b).usd ||
      fromPrice(a).usd - fromPrice(b).usd ||
      a.displayName.localeCompare(b.displayName),
  );
}

/** True when the 1K standard figure is a real 1K price, not the "from" fallback. */
export function hasOneKPrice(model: ImageModel): boolean {
  return lookupPrice(model, '1K', 'standard') !== undefined;
}

export function providerOf(catalog: ImageCatalog, model: ImageModel): ImageProvider | undefined {
  return catalog.providers.find((p) => p.id === model.providerId);
}

/** Models a reader can still choose in the estimator: not retired, and able to work from a prompt. */
export function isEstimatorChoice(model: ImageModel): boolean {
  return model.status !== 'deprecated' && !model.editOnly;
}

export function estimatorChoices(catalog: ImageCatalog): ImageModel[] {
  return catalog.models.filter(isEstimatorChoice).sort((a, b) => a.displayName.localeCompare(b.displayName));
}

/**
 * The four models the estimator opens on, picked as the website's image index
 * picks them: each provider's dearest current model at 1K standard, so the
 * default compares flagships rather than four budget models.
 */
export function defaultEstimatorIds(catalog: ImageCatalog): string[] {
  const picked: ImageModel[] = [];
  const byPrice = catalog.models
    .filter(isEstimatorChoice)
    .filter(hasOneKPrice)
    .sort((a, b) => headlinePrice(b).usd - headlinePrice(a).usd || a.id.localeCompare(b.id));
  for (const model of byPrice) {
    if (picked.length === IMAGE_ESTIMATOR_SLOTS) break;
    if (!picked.some((p) => p.providerId === model.providerId)) picked.push(model);
  }
  return picked.map((m) => m.id);
}

/** Adds or removes one model from the estimator's picks, keeping at most four. */
export function toggleEstimatorModel(selected: readonly string[], id: string): string[] {
  if (selected.includes(id)) return selected.filter((x) => x !== id);
  if (selected.length >= IMAGE_ESTIMATOR_SLOTS) return [...selected];
  return [...selected, id];
}

export function statusLabel(model: ImageModel): string | null {
  if (model.status === 'deprecated') return 'Retired by its vendor';
  if (model.status === 'preview') return 'Preview';
  return null;
}

/** "2026-12-19" as "Dec 19, 2026", read as a calendar day (no time zone shift). */
export function formatCheckDate(day: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return day;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const month = months[Number(match[2]) - 1];
  return month ? `${month} ${Number(match[3])}, ${match[1]}` : day;
}

/** A whole number from a form field, clamped; blank or negative is zero. */
export function wholeNumber(raw: number, max: number): number {
  return Number.isFinite(raw) && raw > 0 ? Math.min(Math.floor(raw), max) : 0;
}
