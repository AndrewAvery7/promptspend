/**
 * The image-model price catalog: `public/data/images.json`.
 *
 * A separate file from the text catalog (`pricing.json`) by design. Every text
 * tool PromptSpend ships (calculator, comparisons, find-cheaper, the MCP
 * server, the VS Code extension, the pricing API, the phone app) assumes a
 * price is per token. Keeping image prices in their own file means none of
 * them can show a $0.04 image price in a token table by forgetting a filter:
 * they never open this file at all. `src/lib/images/no-mixing.test.ts` holds
 * that line.
 *
 * What a row records mirrors the text catalog: provider, status (archived,
 * never deleted), the vendor page the price was read on, the day it was last
 * read, open promotions and dated intro rates. What differs is the unit.
 *
 *   per-image         the vendor prices each output image by size and/or
 *                     quality tier (xAI, Alibaba, ByteDance, Imagen).
 *   per-image-tokens  the vendor bills image tokens per million (Gemini,
 *                     OpenAI, Microsoft). The token rates are stored, and each
 *                     per-image figure says where it came from: the vendor's
 *                     own stated equivalent (`vendor-stated`), or our own
 *                     arithmetic with the working shown (`calculated`).
 */

import {
  ID,
  TOKEN_PRICE_WORDING,
  fnv1a,
  isRate,
  validateMediaProviders,
  validateMediaRowBase,
  type MediaIntro,
  type MediaModelStatus,
  type MediaOpenPromo,
  type MediaProvenance,
  type MediaProvider,
} from '../media/shared';

export const IMAGE_SCHEMA_VERSION = 1;

/** Output size classes, by the longest edge of a square image. `any` is a
 *  flat price that applies to every size the model supports. */
export const IMAGE_SIZES = ['0.5K', '1K', '1.5K', '2K', '3K', '4K', '8K', 'any'] as const;
export type ImageSize = (typeof IMAGE_SIZES)[number];

/** Vendor quality tiers, cheapest first. A model without tiers uses `standard`. */
export const IMAGE_QUALITIES = ['low', 'medium', 'standard', 'high'] as const;
export type ImageQuality = (typeof IMAGE_QUALITIES)[number];

export type ImageModelStatus = MediaModelStatus;
export type ImageBilling = 'per-image' | 'per-image-tokens';

/**
 * Where a per-image dollar figure came from.
 *   list           the vendor's price table prices the image directly.
 *   vendor-stated  token-billed, and the vendor itself states this
 *                  per-image equivalent on its pricing page.
 *   calculated     token-billed with no vendor per-image figure; PromptSpend
 *                  multiplied the vendor's token rate by the vendor's own
 *                  token count for the size. `working` must show the sum.
 */
export type ImagePriceBasis = 'list' | 'vendor-stated' | 'calculated';

export interface ImagePrice {
  size: ImageSize;
  quality: ImageQuality;
  /** USD per output image. */
  usd: number;
  basis: ImagePriceBasis;
  /** The vendor's own wording for the tier, e.g. "0.92–2.60 MP". */
  label?: string;
  /** Required for `calculated`: the arithmetic, in words a reader can redo. */
  working?: string;
}

export interface ImageTokenRates {
  /** USD per million image-output tokens. */
  imageOutputPerMillion: number;
  imageInputPerMillion?: number;
  textInputPerMillion?: number;
  textOutputPerMillion?: number;
}

export interface ImageInputPrice {
  /** USD per reference/input image; 0 when the vendor says input images are free. */
  usd: number;
  /** e.g. "first input image free". */
  note?: string;
}

/** A promotion with a published end date. Never folded into the base price. */
export type ImageIntro = MediaIntro;

/** A promotion the vendor has announced without an end date. Shown, never used in estimates. */
export type ImageOpenPromo = MediaOpenPromo;

export type ImageProvenance = MediaProvenance;

export interface ImageModel {
  /** Page slug: `/images/<id>/`. Provider-prefixed, lowercase. */
  id: string;
  /** The id the vendor's API takes. */
  vendorModelId: string;
  providerId: string;
  displayName: string;
  /** Other names the vendor uses, e.g. "Gemini 3.1 Flash Image". */
  aka?: string;
  status: ImageModelStatus;
  /** Announced shutdown day, for deprecated rows. */
  shutdownDate?: string;
  /** The day the maker released it, from the maker's own announcement. Absent until read. */
  releaseDate?: string;
  /** True for edit-only models (they need an input image). */
  editOnly?: boolean;
  billing: ImageBilling;
  prices: ImagePrice[];
  tokenRates?: ImageTokenRates;
  inputImage?: ImageInputPrice;
  /** Batch / offline price multiplier, when the vendor offers one. */
  batchFactor?: number;
  intro?: ImageIntro;
  openPromo?: ImageOpenPromo;
  provenance: ImageProvenance;
}

export type ImageProvider = MediaProvider;

export interface ImageCatalog {
  schemaVersion: number;
  section: 'images';
  generatedAt: string;
  /** FNV-1a fingerprint of the prices (`imageCatalogHash`). Hand edits must
   *  update it; `validate:catalog` prints the expected value. */
  catalogHash: string;
  providers: ImageProvider[];
  models: ImageModel[];
}

const BILLINGS: ImageBilling[] = ['per-image', 'per-image-tokens'];
const BASES: ImagePriceBasis[] = ['list', 'vendor-stated', 'calculated'];
/** Above this a per-image price is a typo or a per-million rate in the wrong field. */
const MAX_IMAGE_USD = 5;

/** Every problem in the file, as readable sentences. Empty means valid. */
export function validateImageCatalog(input: unknown): string[] {
  const errors: string[] = [];
  const cat = input as Partial<ImageCatalog> | null;
  if (cat === null || typeof cat !== 'object') return ['image catalog is not an object'];
  if (cat.schemaVersion !== IMAGE_SCHEMA_VERSION)
    errors.push(`schemaVersion must be ${IMAGE_SCHEMA_VERSION}`);
  if (cat.section !== 'images') errors.push('section must be "images"');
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
    const label = m?.id ? `images/${m.id}` : `models[${i}]`;
    if (typeof m?.id !== 'string' || !ID.test(m.id)) {
      errors.push(`${label}: id must be a lowercase slug`);
      continue;
    }
    if (ids.has(m.id)) errors.push(`${label}: duplicate id`);
    ids.add(m.id);
    validateMediaRowBase(m, { label, providerIds, today }, errors);
    if (!BILLINGS.includes(m.billing)) errors.push(`${label}: billing must be one of ${BILLINGS.join(', ')}`);

    if (!Array.isArray(m.prices) || m.prices.length === 0) {
      errors.push(`${label}: at least one price is required`);
    } else {
      const seen = new Set<string>();
      for (const [j, price] of m.prices.entries()) {
        const where = `${label}: prices[${j}]`;
        if (!IMAGE_SIZES.includes(price?.size))
          errors.push(`${where}: size must be one of ${IMAGE_SIZES.join(', ')}`);
        if (!IMAGE_QUALITIES.includes(price?.quality))
          errors.push(`${where}: quality must be one of ${IMAGE_QUALITIES.join(', ')}`);
        if (!isRate(price?.usd, MAX_IMAGE_USD) || price.usd === 0)
          errors.push(`${where}: usd must be a positive per-image price under $${MAX_IMAGE_USD}`);
        if (!BASES.includes(price?.basis)) errors.push(`${where}: basis must be one of ${BASES.join(', ')}`);
        if (m.billing === 'per-image' && price?.basis !== 'list')
          errors.push(`${where}: a per-image model's prices are "list" prices`);
        if (m.billing === 'per-image-tokens' && price?.basis === 'list')
          errors.push(`${where}: a token-billed model's per-image figure is "vendor-stated" or "calculated"`);
        if (
          price?.basis === 'calculated' &&
          (typeof price.working !== 'string' || price.working.trim() === '')
        )
          errors.push(`${where}: a calculated price must show its working`);
        for (const text of [price?.label, price?.working]) {
          if (typeof text === 'string' && TOKEN_PRICE_WORDING.test(text) && price?.basis !== 'calculated')
            errors.push(`${where}: per-token wording belongs only in a calculated price's working`);
        }
        const key = `${price?.size}/${price?.quality}`;
        if (seen.has(key)) errors.push(`${where}: duplicate size and quality ${key}`);
        seen.add(key);
      }
      if (m.prices.some((p) => p?.size === 'any') && m.prices.some((p) => p?.size !== 'any'))
        errors.push(`${label}: a flat "any" size price cannot be mixed with sized prices`);
    }

    if (m.billing === 'per-image-tokens') {
      const t = m.tokenRates;
      if (!t || !isRate(t.imageOutputPerMillion) || t.imageOutputPerMillion === 0)
        errors.push(`${label}: a token-billed model needs tokenRates.imageOutputPerMillion`);
      else
        for (const key of ['imageInputPerMillion', 'textInputPerMillion', 'textOutputPerMillion'] as const)
          if (t[key] !== undefined && !isRate(t[key]))
            errors.push(`${label}: tokenRates.${key} must be a rate`);
    } else if (m.tokenRates !== undefined) {
      errors.push(`${label}: tokenRates belong only to token-billed models`);
    }

    if (m.inputImage !== undefined && !isRate(m.inputImage.usd, MAX_IMAGE_USD))
      errors.push(`${label}: inputImage.usd must be a per-image price`);
    if (m.batchFactor !== undefined && !(isRate(m.batchFactor, 1) && m.batchFactor > 0))
      errors.push(`${label}: batchFactor must be between 0 and 1`);
  }
  return errors;
}

export function assertImageCatalog(input: unknown): asserts input is ImageCatalog {
  const errors = validateImageCatalog(input);
  if (errors.length > 0) throw new Error(`Invalid image catalog:\n  - ${errors.join('\n  - ')}`);
}

/**
 * Fingerprint of what a reader is charged: providers, models, prices, rates,
 * status and promotions. `lastVerified` is left out on purpose, so the daily
 * re-read of a page that still agrees does not look like a price change.
 */
export function imageCatalogHash(
  catalog: Pick<ImageCatalog, 'schemaVersion' | 'providers' | 'models'>,
): string {
  const canonical = JSON.stringify({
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
          .sort((a, b) => `${a.size}/${a.quality}`.localeCompare(`${b.size}/${b.quality}`))
          .map((p) => [p.size, p.quality, p.usd, p.basis]),
        m.tokenRates ?? null,
        m.inputImage?.usd ?? null,
        m.batchFactor ?? null,
        m.intro ? [m.intro.factor, m.intro.until] : null,
        m.openPromo?.factor ?? null,
        m.provenance.verifiedUrl,
        m.provenance.needsReview ?? false,
      ]),
  });
  return fnv1a(canonical);
}
