/**
 * The price list, asked for as soon as the homepage opens.
 *
 * The app used to ask for it only once its own code had arrived and started,
 * which left the page looking ready about a request longer than it had to. The
 * build writes `earlyPricesScript` into the small script that already runs with
 * the HTML (`homeShell` in vite.config.ts), and the app takes over the requests
 * it made. A `<link rel="preload">` would not do: the app asks for a fresh copy
 * (`cache: 'no-cache'`), which a preload does not match, so the list would be
 * downloaded twice.
 */
import type { CatalogRequests } from '@/lib/pricing/catalog';

declare global {
  interface Window {
    psEarlyPrices?: CatalogRequests;
  }
}

/** Plain ES5, written to a file as it is. The empty `catch` keeps a failure for the app to report. */
export function earlyPricesScript(pricingUrl: string, healthUrl: string): string {
  return `(function(){if(!window.fetch)return;function get(u){var r=fetch(u,{cache:'no-cache'});r.catch(function(){});return r}window.psEarlyPrices={pricing:get('${pricingUrl}'),health:get('${healthUrl}')}})();
`;
}

/** The requests the page made, once. "Try again" must ask afresh, and so gets none. */
export function takeEarlyPrices(): CatalogRequests | undefined {
  const early = window.psEarlyPrices;
  delete window.psEarlyPrices;
  return early;
}
