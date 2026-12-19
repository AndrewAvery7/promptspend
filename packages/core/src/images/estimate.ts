/**
 * Image price lookups and the image estimator's arithmetic.
 *
 * Shared by the website's image pages, the estimator script that runs on them
 * and the phone app, so all three answer "what does one image cost" the same
 * way. Pure: no catalog loading, no formatting beyond plain numbers.
 */
// Types only: the estimator's browser script imports this file, and a value
// import of './types' would pull the catalog validator into a chunk the
// homepage shares (it cost the homepage 3.5 KB of script when it did).
import type { ImageCatalog, ImageModel, ImagePrice, ImageQuality, ImageSize } from './types';

/** Same order as IMAGE_SIZES and IMAGE_QUALITIES in ./types; a test holds them equal. */
export const SIZE_ORDER: readonly ImageSize[] = ['0.5K', '1K', '1.5K', '2K', '3K', '4K', '8K', 'any'];
export const QUALITY_ORDER: readonly ImageQuality[] = ['low', 'medium', 'standard', 'high'];

/** A light check that fetched JSON is an image catalog, for the browser script (the build runs the full validator). */
export function looksLikeImageCatalog(value: unknown): value is ImageCatalog {
  const v = value as Partial<ImageCatalog> | null;
  return (
    v !== null &&
    typeof v === 'object' &&
    v.section === 'images' &&
    Array.isArray(v.models) &&
    v.models.every((m) => typeof m?.id === 'string' && Array.isArray(m.prices))
  );
}

/** Sizes the estimator offers. A model priced flat (`any`) answers all three. */
export const ESTIMATOR_SIZES = ['1K', '2K', '4K'] as const;
export type EstimatorSize = (typeof ESTIMATOR_SIZES)[number];

/** Quality as a reader asks for it; mapped onto each vendor's own tiers. */
export const ESTIMATOR_QUALITIES = ['low', 'standard', 'high'] as const;
export type EstimatorQuality = (typeof ESTIMATOR_QUALITIES)[number];

export interface PriceLookup {
  price: ImagePrice;
  /** Set when the vendor's tier is not the one asked for, saying which was used. */
  note?: string;
}

const QUALITY_RANK = new Map(QUALITY_ORDER.map((q, i) => [q, i]));

/** The prices a model has at one size: its own size, else its flat price. */
function atSize(model: ImageModel, size: ImageSize): ImagePrice[] {
  const exact = model.prices.filter((p) => p.size === size);
  return exact.length > 0 ? exact : model.prices.filter((p) => p.size === 'any');
}

/**
 * The per-image price for a size and quality, or undefined when the vendor
 * does not offer that size. Quality maps onto the vendor's tiers: `low` takes
 * the cheapest tier, `high` the dearest, `standard` the vendor's standard (or
 * medium) tier, else the only one. Never interpolates a price.
 */
export function lookupPrice(
  model: ImageModel,
  size: ImageSize,
  quality: EstimatorQuality = 'standard',
): PriceLookup | undefined {
  const options = [...atSize(model, size)].sort(
    (a, b) => QUALITY_RANK.get(a.quality)! - QUALITY_RANK.get(b.quality)!,
  );
  if (options.length === 0) return undefined;
  const pick =
    quality === 'low'
      ? options[0]!
      : quality === 'high'
        ? options[options.length - 1]!
        : (options.find((p) => p.quality === 'standard') ??
          options.find((p) => p.quality === 'medium') ??
          options[0]!);
  const single = options.length === 1;
  // Said whenever the tier used is not the one asked for, so Low or High on a
  // model with a single tier reads as that, not as a real low or high price.
  const note =
    pick.quality === quality
      ? undefined
      : single
        ? `one quality tier (${pick.quality})`
        : `vendor's ${pick.quality} tier`;
  return note ? { price: pick, note } : { price: pick };
}

/** The cheapest price a model publishes at any size: its "from" figure. */
export function fromPrice(model: ImageModel): ImagePrice {
  return [...model.prices].sort((a, b) => a.usd - b.usd)[0]!;
}

/** The figure an index row leads with: 1K standard where offered, else the "from" price. */
export function headlinePrice(model: ImageModel): ImagePrice {
  return lookupPrice(model, '1K', 'standard')?.price ?? fromPrice(model);
}

/** Every size a model is priced at, smallest first (`any` last). */
export function sizesOf(model: ImageModel): ImageSize[] {
  const present = new Set(model.prices.map((p) => p.size));
  return SIZE_ORDER.filter((size) => present.has(size));
}

export interface EstimateInput {
  imagesPerMonth: number;
  size: EstimatorSize;
  quality: EstimatorQuality;
  /** Reference / input images sent with each generated image. */
  inputImagesPerImage: number;
}

export interface EstimateRow {
  model: ImageModel;
  offered: boolean;
  perImage: number;
  /** Input-image charge per generated image. */
  inputPerImage: number;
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
 * with no price listed at the size come last, marked, and are never given one.
 */
export function estimateImages(models: readonly ImageModel[], input: EstimateInput): EstimateRow[] {
  const images = count(input.imagesPerMonth);
  const refs = count(input.inputImagesPerImage);
  const rows = models.map((model): EstimateRow => {
    const found = lookupPrice(model, input.size, input.quality);
    if (!found) {
      return {
        model,
        offered: false,
        perImage: 0,
        inputPerImage: 0,
        perMonth: 0,
        perYear: 0,
        notes: [`no price listed at ${input.size}`],
      };
    }
    const notes = found.note ? [found.note] : [];
    let inputPerImage = 0;
    if (refs > 0) {
      if (model.inputImage) inputPerImage = refs * model.inputImage.usd;
      else if (model.billing === 'per-image-tokens')
        notes.push('input images are billed as tokens; not included');
      else notes.push('vendor lists no separate input-image charge');
      if (model.inputImage?.note) notes.push(model.inputImage.note);
    }
    if (found.price.basis === 'calculated') notes.push('per-image figure calculated from token rates');
    const perImage = found.price.usd;
    const perMonth = images * (perImage + inputPerImage);
    return { model, offered: true, perImage, inputPerImage, perMonth, perYear: perMonth * 12, notes };
  });
  return rows.sort(
    (a, b) =>
      Number(b.offered) - Number(a.offered) ||
      a.perMonth - b.perMonth ||
      a.model.id.localeCompare(b.model.id),
  );
}

/** "$0.04", "$0.0336", "$1,234.50": enough decimals to show the vendor's own figure. */
export function formatImagePrice(usd: number): string {
  if (usd >= 1)
    return `$${usd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const digits = Math.max(2, Math.min(4, String(Number(usd.toPrecision(6))).split('.')[1]?.length ?? 2));
  return `$${usd.toFixed(digits)}`;
}
