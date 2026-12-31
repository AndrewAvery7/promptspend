/**
 * What the daily price check last found, in the figures the site publishes.
 *
 * The weekly digest says something about how well the prices were checked. It
 * used to say so without looking; this is where it looks.
 */

import { isSyncStatus } from '../../packages/core/src/pricing/health';
import type { MediaRowBase } from '../../packages/core/src/media/shared';
import type { PricingCatalog } from '../../packages/core/src/pricing/types';
import type { Rates } from './changes';
import type { Env } from './env';

/** A promotion that ends soon, for the weekly digest. */
export interface EndingPromotion {
  modelId: string;
  displayName: string;
  /** Its last day, `YYYY-MM-DD`. */
  until: string;
  /** A text model's rates per 1M tokens, with the promotion and without. */
  now?: Rates;
  standard?: Rates;
  /** An image or video model's discount instead, in whole percent. */
  off?: number;
}

const SOON_DAYS = 14;

/** Promotions running now whose last day is within two weeks, soonest first. */
export async function readEndingPromotions(
  env: Env,
  now: Date,
  fetchImpl: typeof fetch = fetch,
): Promise<EndingPromotion[]> {
  const today = now.toISOString().slice(0, 10);
  const limit = new Date(now.getTime() + SOON_DAYS * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const soon = (intro: { until: string }) => intro.until >= today && intro.until <= limit;

  // The digest is worth sending without this part, or with only some of it.
  const read = async <C>(file: string, pick: (catalog: C) => EndingPromotion[]) => {
    try {
      const response = await fetchImpl(new URL(file, env.CATALOG_URL), {
        signal: AbortSignal.timeout(10_000),
      });
      return response.ok ? pick((await response.json()) as C) : [];
    } catch {
      return [];
    }
  };
  const media = ({ models }: { models: MediaRowBase[] }) =>
    models.flatMap(({ id, displayName, status, intro }) =>
      intro && status !== 'deprecated' && soon(intro)
        ? [
            {
              modelId: id,
              displayName,
              until: intro.until,
              off: Math.round((1 - intro.factor) * 100),
            },
          ]
        : [],
    );

  const found = await Promise.all([
    read<PricingCatalog>('pricing.json', ({ models }) =>
      models.flatMap(({ id, displayName, pricing: { intro, input, output } }) =>
        intro && soon(intro)
          ? [
              {
                modelId: id,
                displayName,
                until: intro.until,
                now: { input: intro.input, output: intro.output },
                standard: { input, output },
              },
            ]
          : [],
      ),
    ),
    read('images.json', media),
    read('video.json', media),
  ]);
  return found
    .flat()
    .sort((a, b) => a.until.localeCompare(b.until) || a.displayName.localeCompare(b.displayName));
}

export interface CatalogStatus {
  /** When vendors' own pages were last read, ISO 8601. */
  checkedAt: string;
  /** Prices a vendor's own page agreed with. */
  confirmed: number;
  /** Prices marked as disputed on the site. */
  disputed: number;
}

/** Null when it cannot be read. Then the digest makes no claim about it. */
export async function readCatalogStatus(
  env: Env,
  fetchImpl: typeof fetch = fetch,
): Promise<CatalogStatus | null> {
  try {
    const url = new URL('sync-status.json', env.CATALOG_URL);
    const response = await fetchImpl(url, { signal: AbortSignal.timeout(10_000) });
    if (!response.ok) return null;
    const status: unknown = await response.json();
    if (!isSyncStatus(status) || !status.vendorCheck?.checkedAt) return null;
    return {
      checkedAt: status.vendorCheck.checkedAt,
      confirmed: status.vendorCheck.confirmed,
      disputed: status.flaggedCount,
    };
  } catch {
    return null;
  }
}
