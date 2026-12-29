import type { Provenance } from './types';

/**
 * How strongly a price has been checked, in words every surface shares.
 *
 * "Verified" means one thing: somebody, or the daily check, read the price on
 * the vendor's own page. A row that came from a feed also carries a date, but
 * that date only says the feed still listed it that morning. Printed as
 * "verified", it vouched for prices nobody had checked.
 */
export function isVendorChecked(provenance: Provenance): boolean {
  return provenance.source === 'vendor';
}

/** "Vendor page", "Community feed", "Reseller feed". */
export function sourceName(provenance: Provenance): string {
  if (provenance.source === 'vendor') return 'Vendor page';
  return provenance.source === 'litellm' ? 'Community feed' : 'Reseller feed';
}

/** "verified 2026-12-29" for a vendor-checked price, "seen 2026-12-29" for one off a feed. */
export function checkedPhrase(provenance: Provenance): string {
  return `${isVendorChecked(provenance) ? 'verified' : 'seen'} ${provenance.lastVerified}`;
}
