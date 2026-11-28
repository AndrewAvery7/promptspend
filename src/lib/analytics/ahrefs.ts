/**
 * Ahrefs Web Analytics and Ahrefs Webmaster Tools ownership (owner decision
 * 2026-11-28).
 *
 * Ahrefs Web Analytics is cookieless, like Cloudflare's counter: it uses no
 * cookies or local storage and reports the page address, referrer, browser,
 * device and country to analytics.ahrefs.com. It runs on promptspend.com only.
 *
 * On the calculator it is added by `startAhrefsAnalytics`, called from
 * `src/main.tsx` after the alert link's private key has been taken out of the
 * address bar, so the key never reaches Ahrefs. The generated pages and the
 * Receipt call it from their own entry scripts (`src/chrome/site-header.tsx`,
 * `src/receipt/main.tsx`), so no page carries a remote script tag.
 *
 * This module imports nothing, because `vite.config.ts`, `render.ts` and
 * `scripts/check-csp.ts` all read its constants.
 */

/** Where the script loads from and reports to (`script-src` and `connect-src`). */
export const AHREFS_ORIGIN = 'https://analytics.ahrefs.com';

export const AHREFS_SCRIPT_URL = `${AHREFS_ORIGIN}/analytics.js`;

/** The Web Analytics key for the PromptSpend project. Public by design: it is in every page. */
export const AHREFS_ANALYTICS_KEY = 'wMoY86S20dmYk7XRUQTL0g';

/**
 * Ahrefs Webmaster Tools ownership proof, read from the homepage's
 * `<meta name="ahrefs-site-verification">`. Public by design, like Bing's.
 */
export const AHREFS_SITE_VERIFICATION = '85ba3a829875eb3bd6ad40c7c5185daebc9d4e71530db88bc52b57678961e94f';

const AHREFS_HOSTNAMES: readonly string[] = ['promptspend.com', 'www.promptspend.com'];

/** Add the Ahrefs script to the page, on promptspend.com only. Returns whether it was added. */
export function startAhrefsAnalytics(
  doc: Document = document,
  hostname: string = doc.location.hostname,
): boolean {
  if (!AHREFS_HOSTNAMES.includes(hostname)) return false;
  if (doc.querySelector(`script[src="${AHREFS_SCRIPT_URL}"]`)) return false;
  const script = doc.createElement('script');
  script.src = AHREFS_SCRIPT_URL;
  script.async = true;
  script.dataset.key = AHREFS_ANALYTICS_KEY;
  doc.head.appendChild(script);
  return true;
}
