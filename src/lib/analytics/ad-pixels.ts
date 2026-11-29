/**
 * Advertising pixels: the Meta Pixel and the LinkedIn Insight Tag (owner
 * decision 2026-11-29, recorded in docs/DEFERRED.md), so PromptSpend can
 * measure and retarget website visitors with ads on Facebook, Instagram and
 * LinkedIn.
 *
 * What they are told is deliberately narrow:
 *
 * - **Page views only, from our code.** The Meta Pixel sends `PageView` (and, being Meta's
 *   code, a page view for each change of the page address). `autoConfig` is
 *   switched off, so it does not collect button clicks or page metadata on its
 *   own, and no advanced matching is set up: no email address, phone number
 *   or other customer data is ever passed to `fbq`; in the Meta dataset itself,
 *   automatic advanced matching and automatic events are off. The LinkedIn
 *   Insight Tag sends its page view and, on its own, each button or link
 *   clicked with its visible label (never the contents of a text box, as
 *   checked on 2026-11-29); PromptSpend adds nothing.
 * - **No pasted text, no alert keys.** Neither is in the address, and neither
 *   pixel reads form fields with this configuration. Like Ahrefs and Clarity,
 *   they never load on a page whose address or referrer carries an alert
 *   link's private key (`private-key.ts`), and `src/main.tsx` skips them on the
 *   calculator page opened from an alert link.
 *
 * Both load on promptspend.com only, with no off switch and regardless of
 * Global Privacy Control (owner decision 2026-11-29). They set cookies: Meta's
 * `_fbp` on promptspend.com, and Meta's and LinkedIn's own cookies on their
 * domains for a visitor signed in there. The privacy page lists them.
 *
 * Added by the site's own entry scripts (`src/main.tsx`,
 * `src/chrome/site-header.tsx`, `src/receipt/main.tsx`), so no page carries a
 * remote script tag.
 */
import { pageCarriesPrivateKey } from './private-key';

/** The "PromptSpend website" dataset in the PromptSpend Meta business portfolio. Public by design. */
export const META_PIXEL_ID = '1434431415502998';
/** The PromptSpend LinkedIn ad account's Insight Tag partner ID. Public by design. */
export const LINKEDIN_PARTNER_ID = '10483892';
/** LinkedIn conversion "PromptSpend price alert sign-up" (category Lead, event-specific). */
export const LINKEDIN_ALERT_SIGNUP_CONVERSION = 30794556;

export const META_SCRIPT_URL = 'https://connect.facebook.net/en_US/fbevents.js';
export const LINKEDIN_SCRIPT_URL = 'https://snap.licdn.com/li.lms-analytics/insight.min.js';

/**
 * The origins the page policies admit, per directive, from Meta's and
 * LinkedIn's CSP guidance and checked against what the live tags request.
 */
export const AD_PIXEL_SCRIPT_ORIGINS: readonly string[] = [
  'https://connect.facebook.net',
  'https://snap.licdn.com',
];
export const AD_PIXEL_CONNECT_ORIGINS: readonly string[] = [
  'https://www.facebook.com',
  'https://px.ads.linkedin.com',
  // LinkedIn's tag also reports to px4 (seen blocked 2026-11-29).
  'https://px4.ads.linkedin.com',
];
export const AD_PIXEL_IMG_ORIGINS: readonly string[] = [
  'https://www.facebook.com',
  'https://px.ads.linkedin.com',
  // LinkedIn's tag also reports to px4 (seen blocked 2026-11-29).
  'https://px4.ads.linkedin.com',
];

const PIXEL_HOSTNAMES: readonly string[] = ['promptspend.com', 'www.promptspend.com'];

export interface AdPixelDecision {
  hostname: string;
  href: string;
  referrer: string;
}

export function shouldLoadAdPixels(d: AdPixelDecision): boolean {
  if (!PIXEL_HOSTNAMES.includes(d.hostname)) return false;
  return !pageCarriesPrivateKey(d.href, d.referrer);
}

type Queue = ((...args: unknown[]) => void) & {
  queue?: unknown[][];
  push?: unknown;
  loaded?: boolean;
  version?: string;
  callMethod?: (...args: unknown[]) => void;
};
export type AdPixelWindow = {
  fbq?: Queue;
  _fbq?: Queue;
  _linkedin_partner_id?: string;
  _linkedin_data_partner_ids?: string[];
  lintrk?: (...args: unknown[]) => void;
  /** Set by `startAdPixels`; the alerts form calls it after a successful sign-up. */
  psAlertSignup?: () => void;
};

function addScript(doc: Document, src: string): void {
  const script = doc.createElement('script');
  script.async = true;
  script.src = src;
  doc.head.appendChild(script);
}

/**
 * Add both pixels to the page if allowed. Returns whether they were added.
 * Meta's base code (without its `<noscript>` image, automatic configuration
 * off) and LinkedIn's Insight Tag base code, whose `lintrk` queue is left to
 * LinkedIn's script since PromptSpend never calls it.
 */
export function startAdPixels(
  doc: Document = document,
  win: AdPixelWindow = window as unknown as AdPixelWindow,
  decision: AdPixelDecision = {
    hostname: doc.location.hostname,
    href: doc.location.href,
    referrer: doc.referrer,
  },
): boolean {
  if (!shouldLoadAdPixels(decision) || doc.querySelector(`script[src="${META_SCRIPT_URL}"]`)) return false;
  const fbq: Queue = (win.fbq ??= function (...args: unknown[]) {
    if (fbq.callMethod) fbq.callMethod(...args);
    else fbq.queue!.push(args);
  });
  fbq.push ??= fbq;
  fbq.loaded = true;
  fbq.version ??= '2.0';
  fbq.queue ??= [];
  win._fbq ??= fbq;
  fbq('set', 'autoConfig', false, META_PIXEL_ID);
  fbq('init', META_PIXEL_ID);
  fbq('track', 'PageView');
  addScript(doc, META_SCRIPT_URL);
  win._linkedin_partner_id = LINKEDIN_PARTNER_ID;
  win._linkedin_data_partner_ids = [LINKEDIN_PARTNER_ID];
  addScript(doc, LINKEDIN_SCRIPT_URL);
  // The price-alert sign-up as an ad conversion (owner decision 2026-11-29),
  // called by the alerts form once a sign-up has been sent: Meta `Lead` and
  // LinkedIn's "PromptSpend price alert sign-up" conversion. Event names only,
  // never the address or anything typed; and it exists only where the tags run.
  // (LinkedIn's script has long loaded by the time a form is sent.)
  win.psAlertSignup = () => {
    fbq('track', 'Lead');
    win.lintrk?.('track', { conversion_id: LINKEDIN_ALERT_SIGNUP_CONVERSION });
  };
  return true;
}
