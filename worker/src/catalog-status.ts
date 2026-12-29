/**
 * What the daily price check last found, in the figures the site publishes.
 *
 * The weekly digest says something about how well the prices were checked. It
 * used to say so without looking; this is where it looks.
 */

import { isSyncStatus } from '../../packages/core/src/pricing/health';
import type { Env } from './env';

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
