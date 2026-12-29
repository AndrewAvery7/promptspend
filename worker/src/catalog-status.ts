/**
 * What the daily price check last found, in the figures the site publishes.
 *
 * The weekly digest says something about how well the prices were checked. It
 * used to say so without looking; this is where it looks.
 */

import { isSyncStatus } from '../../packages/core/src/pricing/health';
import type { PricingCatalog } from '../../packages/core/src/pricing/types';
import type { Rates } from './changes';
import type { Env } from './env';

/** A promotion that ends soon, for the weekly digest. */
export interface EndingPromotion {
  modelId: string;
  displayName: string;
  /** Its last day, `YYYY-MM-DD`. */
  until: string;
  now: Rates;
  standard: Rates;
}

const SOON_DAYS = 14;

/** Promotions running now whose last day is within two weeks, soonest first. */
export async function readEndingPromotions(
  env: Env,
  now: Date,
  fetchImpl: typeof fetch = fetch,
): Promise<EndingPromotion[]> {
  try {
    const response = await fetchImpl(env.CATALOG_URL, { signal: AbortSignal.timeout(10_000) });
    if (!response.ok) return [];
    const { models } = (await response.json()) as PricingCatalog;
    const today = now.toISOString().slice(0, 10);
    const limit = new Date(now.getTime() + SOON_DAYS * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    return models
      .flatMap(({ id, displayName, pricing: { intro, input, output } }) =>
        intro && intro.until >= today && intro.until <= limit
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
      )
      .sort((a, b) => a.until.localeCompare(b.until) || a.displayName.localeCompare(b.displayName));
  } catch {
    // The digest is worth sending without this part.
    return [];
  }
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
