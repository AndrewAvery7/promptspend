/**
 * Microsoft Clarity: session recordings and heatmaps (owner decision
 * 2026-11-29, recorded in docs/DEFERRED.md).
 *
 * Clarity records how a visitor uses each page: clicks, taps, scrolling, mouse
 * movement, the page's content and layout as it changes, the full address,
 * the referrer, and the browser, device, screen size and approximate country.
 * It sets two first-party cookies (`_clck`, about a year, and `_clsk`, one
 * day) and Microsoft sets its own on clarity.ms and bing.com (`CLID`, `MUID`,
 * `ANONCHK`, `MR`, `SM`, and `SRM_B`, seen on c.bing.com on the live site on
 * 2026-11-29 though Microsoft's list omits it). The privacy page lists all of this.
 *
 * Pasted text is never recorded. The Clarity project masks every text input
 * (its "Balanced" masking mode, set in the Clarity dashboard), and each box
 * that can hold pasted text also carries `data-clarity-mask="true"`, which
 * Clarity masks whatever the project's mode: the estimator's prompt box, the
 * Learn tab's token demo, the token counter and the Receipt page's import box.
 * `clarity.test.ts` fails if any textarea in `src/` lacks it.
 *
 * Like Ahrefs it loads on promptspend.com only and never on a page whose
 * address or referrer carries an alert link's private key: Clarity records the
 * address raw, so skipping the page is the only way to keep the key from it.
 * There is no off switch, and Global Privacy Control is not honored.
 *
 * Every region is treated the same, as Google Analytics is (owner decision
 * 2026-10-30): Clarity is told storage is granted (its `consentv2` call), so it
 * sets its cookies in Europe, the UK and Switzerland too, where without that
 * signal it would run cookieless.
 *
 * It is added by the site's own entry scripts (`src/main.tsx`,
 * `src/chrome/site-header.tsx`, `src/receipt/main.tsx`), so no page carries a
 * remote script tag.
 */
import { pageCarriesPrivateKey } from './private-key';

/** Where the tag loads from. It then loads Clarity's script and reports to other `*.clarity.ms` hosts. */
export const CLARITY_TAG_ORIGIN = 'https://www.clarity.ms';

/**
 * The origins the page policies admit for Clarity, in `script-src`,
 * `connect-src` and `img-src`, as Microsoft's CSP guide lists them
 * (learn.microsoft.com/clarity/setup-and-installation/clarity-csp): Clarity
 * spreads its traffic over `a.clarity.ms` to `z.clarity.ms` and `www`, and
 * syncs its user ID through c.bing.com.
 */
export const CLARITY_POLICY_ORIGINS: readonly string[] = ['https://*.clarity.ms', 'https://c.bing.com'];

/** The PromptSpend project in Clarity. Public by design: it is in every page's tag address. */
export const CLARITY_PROJECT_ID = 'zlaw6jdbfr';

export const CLARITY_TAG_URL = `${CLARITY_TAG_ORIGIN}/tag/${CLARITY_PROJECT_ID}`;

const CLARITY_HOSTNAMES: readonly string[] = ['promptspend.com', 'www.promptspend.com'];

/** What decides whether Clarity loads on this page view. */
export interface ClarityDecision {
  hostname: string;
  /** The page's own address. */
  href: string;
  /** `document.referrer`, possibly empty. */
  referrer: string;
}

export function shouldLoadClarity(d: ClarityDecision): boolean {
  if (!CLARITY_HOSTNAMES.includes(d.hostname)) return false;
  return !pageCarriesPrivateKey(d.href, d.referrer);
}

function browserDecision(doc: Document): ClarityDecision {
  return { hostname: doc.location.hostname, href: doc.location.href, referrer: doc.referrer };
}

type ClarityQueue = ((...args: unknown[]) => void) & { q?: unknown[][] };
export type ClarityWindow = { clarity?: ClarityQueue };

/**
 * Add Clarity to the page if allowed. Returns whether it was added. The queue
 * function is Clarity's own snippet: calls made before the script arrives wait
 * in `clarity.q`, and the consent call is the first of them.
 */
export function startClarity(
  doc: Document = document,
  win: ClarityWindow = window as unknown as ClarityWindow,
  decision: ClarityDecision = browserDecision(doc),
): boolean {
  if (!shouldLoadClarity(decision)) return false;
  if (doc.querySelector(`script[src="${CLARITY_TAG_URL}"]`)) return false;
  const clarity: ClarityQueue =
    win.clarity ??
    function queue(...args: unknown[]) {
      (clarity.q = clarity.q ?? []).push(args);
    };
  win.clarity = clarity;
  clarity('consentv2', { ad_Storage: 'granted', analytics_Storage: 'granted' });
  const script = doc.createElement('script');
  script.async = true;
  script.src = CLARITY_TAG_URL;
  doc.head.appendChild(script);
  return true;
}
