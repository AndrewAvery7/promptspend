/**
 * Ahrefs Web Analytics and Ahrefs Webmaster Tools ownership (owner decision
 * 2026-11-28, recorded in docs/DEFERRED.md).
 *
 * The script sets no cookies and uses no local or session storage (checked in
 * analytics.js itself). For each page view it sends Ahrefs the full address
 * (query string and fragment included), the page title, `document.referrer`,
 * the browser's languages and the screen size and pixel ratio; it also reports
 * the destination of each link clicked and the action address of each form
 * submitted. Ahrefs works out browser, device and country from the request.
 * The privacy page lists all of this.
 *
 * It obeys the same off switches as Google Analytics: it never loads off
 * promptspend.com, after the visitor turned analytics off on the privacy page
 * (`ANALYTICS_CHOICE_KEY` = `declined`), or when the browser sends Global
 * Privacy Control. It also never loads on a page whose address or referrer
 * carries an alert link's private key (`PRIVATE_ADDRESS_PARAMS`): it sends
 * both raw, so skipping the page is the only way to keep the key from it. On
 * the calculator `src/main.tsx` has already taken the key out of the address
 * bar before this runs, so only an odd hand-made link is ever skipped.
 *
 * It is added by the site's own entry scripts (`src/main.tsx`,
 * `src/chrome/site-header.tsx`, `src/receipt/main.tsx`), so no page carries a
 * remote script tag.
 */
import { ANALYTICS_CHOICE_KEY, PRIVATE_ADDRESS_PARAMS } from './config';

/** Where the script loads from and reports to (`script-src` and `connect-src`). */
export const AHREFS_ORIGIN = 'https://analytics.ahrefs.com';

export const AHREFS_SCRIPT_URL = `${AHREFS_ORIGIN}/analytics.js`;

/** The Web Analytics key for the PromptSpend project. Public by design: it is in every page. */
export const AHREFS_ANALYTICS_KEY = 'wMoY86S20dmYk7XRUQTL0g';

const AHREFS_HOSTNAMES: readonly string[] = ['promptspend.com', 'www.promptspend.com'];

/** What decides whether the script loads on this page view. */
export interface AhrefsDecision {
  hostname: string;
  /** The page's own address. */
  href: string;
  /** `document.referrer`, possibly empty. */
  referrer: string;
  /** The stored analytics choice, if any. */
  choice: string | null;
  globalPrivacyControl: boolean;
}

/** Whether an address carries an alert link's private key. Unparseable addresses count as carrying one. */
function carriesPrivateKey(address: string): boolean {
  if (!address) return false;
  try {
    const url = new URL(address);
    return PRIVATE_ADDRESS_PARAMS.some((name) => url.searchParams.has(name));
  } catch {
    return true;
  }
}

export function shouldLoadAhrefs(d: AhrefsDecision): boolean {
  if (!AHREFS_HOSTNAMES.includes(d.hostname)) return false;
  if (d.choice === 'declined') return false;
  if (d.globalPrivacyControl) return false;
  return !carriesPrivateKey(d.href) && !carriesPrivateKey(d.referrer);
}

function storedChoice(): string | null {
  try {
    return window.localStorage.getItem(ANALYTICS_CHOICE_KEY);
  } catch {
    return null;
  }
}

function browserDecision(doc: Document): AhrefsDecision {
  const nav = window.navigator as Navigator & { globalPrivacyControl?: boolean };
  return {
    hostname: doc.location.hostname,
    href: doc.location.href,
    referrer: doc.referrer,
    choice: storedChoice(),
    globalPrivacyControl: nav.globalPrivacyControl === true,
  };
}

/** Add the Ahrefs script to the page if allowed. Returns whether it was added. */
export function startAhrefsAnalytics(
  doc: Document = document,
  decision: AhrefsDecision = browserDecision(doc),
): boolean {
  if (!shouldLoadAhrefs(decision)) return false;
  if (doc.querySelector(`script[src="${AHREFS_SCRIPT_URL}"]`)) return false;
  const script = doc.createElement('script');
  script.src = AHREFS_SCRIPT_URL;
  script.async = true;
  script.dataset.key = AHREFS_ANALYTICS_KEY;
  doc.head.appendChild(script);
  return true;
}
