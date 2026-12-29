/**
 * Google Analytics 4 for the website: what it is told, and when it loads.
 *
 * Owner decision, 2026-10-29: use everything Google Analytics offers. Two rules
 * still hold, each enforced here and held by `ga.test.ts`:
 *
 * 1. **No private keys.** The whole address goes to Google, scenario, campaign
 *    tags and `#view` included, except the query-string names in
 *    `PRIVATE_ADDRESS_PARAMS`, an alert link's private key. `src/main.tsx` takes
 *    that key out of the address bar before this code runs, and the cleaning
 *    here is the second guard, which also covers the referrer.
 * 2. **No pasted text.** PromptSpend's code hands `gtag` only the page fields
 *    below (address, referrer, title and the page's type), fixed settings, and the key events in `KeyEvent` (fixed labels and
 *    catalog model ids). Pasted prompt text is never in the address and
 *    never passed on. (Google's own automatic tracking, which is on, reads
 *    clicks, scrolls, form starts and the address, and its user-provided data
 *    collection hashes the email address typed into the price-alert form; see
 *    SECURITY.md.)
 *
 * Google signals and ad personalization are on, and every consent type is
 * granted, in every region (owner decision 2026-10-30: Europe, the UK and
 * Switzerland included, with no regional consent default).
 *
 * Whether it loads at all is `shouldLoad`: only on promptspend.com and - when
 * the switch in `config.ts` asks for consent - only after "Accept". Without
 * consent mode it loads for every visitor (owner decision 2026-11-29): there is
 * no off switch on the site any more, Global Privacy Control is not honored,
 * and a `declined` choice stored by the retired privacy-page control is
 * ignored.
 */
import {
  ANALYTICS_CHOICE_KEY,
  GA_HOSTNAMES,
  GA_MEASUREMENT_ID,
  GA_SCRIPT_ORIGIN,
  PRIVATE_ADDRESS_PARAMS,
} from './config';
import { DISABLE_FLAG, keyEventForClick, queueOn, sendKeyEvent, type GtagWindow } from './events';
import { pageTypeOf, type PageType } from './page-type';
import { hashCarriesPrivateKey } from './private-key';

export type { GtagWindow } from './events';

/**
 * The visitor's stored choice: `accepted` / `declined` from the consent-mode
 * notice (or the privacy-page control retired on 2026-11-29), `dismissed` from
 * the older notice's OK. Absent means they have not chosen. Outside consent
 * mode no stored choice changes anything.
 */
export type AnalyticsChoice = 'dismissed' | 'accepted' | 'declined';

const CHOICES: readonly AnalyticsChoice[] = ['dismissed', 'accepted', 'declined'];

/**
 * An address with its private keys removed: the query-string names in
 * `PRIVATE_ADDRESS_PARAMS`, and any user name or password. Everything else is
 * kept, including the rest of the query string and the fragment. Anything that
 * is not an ordinary web address becomes the empty string rather than being
 * passed on unexamined.
 */
export function cleanAddress(address: string | null | undefined): string {
  if (!address) return '';
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return '';
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
  url.username = '';
  url.password = '';
  for (const name of PRIVATE_ADDRESS_PARAMS) url.searchParams.delete(name);
  if (hashCarriesPrivateKey(url.hash)) url.hash = '';
  return url.href;
}

/**
 * The four page fields PromptSpend's own code hands Google. `page_type` is one
 * label from the closed list in `page-type.ts` ("comparison", "model"...), set
 * by the build, never anything the visitor typed.
 */
export interface PageFields {
  page_location: string;
  page_referrer: string;
  page_title: string;
  page_type: PageType;
}

export function pageFields(
  doc: Pick<Document, 'referrer' | 'title' | 'querySelector'> & {
    location: { href: string };
  },
): PageFields {
  return {
    page_location: cleanAddress(doc.location.href),
    page_referrer: cleanAddress(doc.referrer),
    page_title: doc.title,
    page_type: pageTypeOf(doc),
  };
}

export interface LoadDecision {
  hostname: string;
  choice: AnalyticsChoice | null;
  requiresConsent: boolean;
}

/**
 * Whether Google Analytics may load on this page view. In consent mode an
 * explicit "Accept" is the only thing that loads Google. Without it, every
 * visit on promptspend.com loads it (owner decision 2026-11-29): an old
 * `declined` from the retired privacy-page control and Global Privacy Control
 * are both ignored.
 */
export function shouldLoad(d: LoadDecision): boolean {
  if (!GA_HOSTNAMES.includes(d.hostname)) return false;
  if (d.requiresConsent) return d.choice === 'accepted';
  return true;
}

/**
 * Whether the notice is shown on this page view: only in consent mode, which
 * keeps asking until there is an answer. Without consent mode there is no
 * notice (owner decision 2026-10-30) and, since 2026-11-29, no off switch.
 */
export function shouldShowNotice(d: LoadDecision): boolean {
  if (!GA_HOSTNAMES.includes(d.hostname)) return false;
  // A notice merely dismissed under the old mode is not an answer.
  if (d.requiresConsent) return d.choice !== 'accepted' && d.choice !== 'declined';
  return false;
}

/** Storage can be missing or refuse access (private modes, blocked storage). */
export function readChoice(storage: Pick<Storage, 'getItem'> | undefined): AnalyticsChoice | null {
  try {
    const value = storage?.getItem(ANALYTICS_CHOICE_KEY);
    return CHOICES.includes(value as AnalyticsChoice) ? (value as AnalyticsChoice) : null;
  } catch {
    return null;
  }
}

export function writeChoice(storage: Pick<Storage, 'setItem'> | undefined, choice: AnalyticsChoice): void {
  try {
    storage?.setItem(ANALYTICS_CHOICE_KEY, choice);
  } catch {
    /* the choice holds for this page view only */
  }
}

/** The script tag's address. */
export const GA_SCRIPT_URL = `${GA_SCRIPT_ORIGIN}/gtag/js?id=${encodeURIComponent(GA_MEASUREMENT_ID)}`;

/**
 * When to add the `gtag.js` tag, given the function that adds it. The default
 * adds it at once. The homepage passes one that waits until the estimator has
 * drawn: gtag.js is a large script, and fetching and running it during start-up
 * pushed the homepage headline from about 1 s to over 5 s on Google's phone
 * test (PageSpeed, November 2026). The configuration and the page view are
 * queued first either way, so the page view records the address as it was on
 * arrival and gtag.js sends it once it runs.
 */
export type ScriptTiming = (addScript: () => void) => void;

const atOnce: ScriptTiming = (addScript) => addScript();

/** Pages whose configuration is queued and whose gtag.js tag is still waiting to be added. */
const pending = new WeakSet<Document>();

/**
 * Queue the configuration and one clean page view, then add `gtag.js`.
 * Safe to call twice: the second call does nothing.
 */
export function loadGoogleAnalytics(win: GtagWindow, doc: Document, timing: ScriptTiming = atOnce): void {
  win[DISABLE_FLAG] = false;
  if (pending.has(doc) || doc.querySelector(`script[src="${GA_SCRIPT_URL}"]`)) return;

  const layer = (win.dataLayer = win.dataLayer ?? []);
  const gtag = queueOn(layer);

  const page = pageFields(doc);
  gtag('consent', 'default', {
    ad_storage: 'granted',
    ad_user_data: 'granted',
    ad_personalization: 'granted',
    analytics_storage: 'granted',
  });
  gtag('js', new Date());
  // The referrer is set for the whole page, so every later event carries the
  // redacted one. The location is not: Google's history-change page views must
  // read the address as it is then, after the alerts panel has removed its key.
  gtag('set', { page_referrer: page.page_referrer });
  // The page's type goes with the configuration too, so Google's own events on
  // this page (scrolls, clicks, history-change page views) carry it as well.
  gtag('config', GA_MEASUREMENT_ID, {
    page_type: page.page_type,
    send_page_view: false,
    allow_google_signals: true,
    allow_ad_personalization_signals: true,
  });
  gtag('event', 'page_view', page);

  pending.add(doc);
  timing(() => {
    pending.delete(doc);
    if (doc.querySelector(`script[src="${GA_SCRIPT_URL}"]`)) return;
    const script = doc.createElement('script');
    script.async = true;
    script.src = GA_SCRIPT_URL;
    doc.head.append(script);
  });

  // One listener for the whole page, in the capture phase so a click still
  // counts when a handler further down stops it.
  if (!listening.has(doc)) {
    listening.add(doc);
    doc.addEventListener(
      'click',
      (event) => {
        const keyEvent = keyEventForClick(event.target);
        if (keyEvent) sendKeyEvent(win, keyEvent);
      },
      true,
    );
  }
}

/** The documents that already have the key-event click listener. */
const listening = new WeakSet<Document>();

/**
 * Stop Google Analytics on this page and remove its cookies.
 *
 * `ga-disable-<id>` is Google's documented off switch: `gtag.js` checks it
 * before sending anything. It also removes the cookies (`_ga`, `_ga_<stream>`).
 */
export function disableGoogleAnalytics(win: GtagWindow, doc: Document, hostname: string): void {
  win[DISABLE_FLAG] = true;
  expireCookies(doc, hostname, (name) => name === '_ga' || name.startsWith('_ga_'));
}

/**
 * The stream cookies of Measurement IDs the site no longer reports to. The
 * first property (G-08GFGLY4VD) ran from 2026-10-24 until its account was
 * deleted on 2026-10-29; a visitor from those days still holds its cookie.
 */
const RETIRED_STREAM_COOKIES: readonly string[] = ['_ga_08GFGLY4VD'];

/** Remove the cookies of retired Measurement IDs, and nothing else. */
export function clearRetiredStreamCookies(doc: Document, hostname: string): void {
  expireCookies(doc, hostname, (name) => RETIRED_STREAM_COOKIES.includes(name));
}

/**
 * Expire the matching cookies. They are set on the site's registrable domain,
 * so they are expired there and on the host itself.
 */
function expireCookies(doc: Document, hostname: string, matches: (name: string) => boolean): void {
  const names = doc.cookie
    .split(';')
    .map((pair) => pair.split('=')[0]!.trim())
    .filter(matches);
  const domains = new Set(['', hostname, `.${hostname}`, `.${hostname.replace(/^www\./, '')}`]);
  for (const name of names) {
    for (const domain of domains) {
      doc.cookie = `${name}=; Max-Age=0; path=/${domain ? `; domain=${domain}` : ''}`;
    }
  }
}
