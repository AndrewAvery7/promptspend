/**
 * Visit statistics and advertising tags on the developer hub, promptspend.dev/
 * (owner decision 2026-11-29: "do the same for the other sites under
 * PromptSpend"). The same five services as promptspend.com, with the same
 * accounts, so the hub's visitors show up in the same reports and audiences:
 *
 * - Google Analytics (the promptspend.com property), with Google signals and
 *   ad personalization on and every consent type granted, as on the website;
 * - Microsoft Clarity (the promptspend.com project, which masks all text that
 *   is typed; the hub has no text box);
 * - Ahrefs Web Analytics (its own "PromptSpend developer hub" project, since an
 *   Ahrefs project covers one domain);
 * - the Meta Pixel and LinkedIn Insight Tag, page views only: `autoConfig` off,
 *   no advanced matching, no custom events.
 *
 * Only the hub page `/` loads them. Every other route this Worker serves (the
 * JSON API, the OpenAPI document, llms.txt, the MCP endpoint, the badges) is
 * read by programs, not browsed, and carries none. The hub has no form and no
 * sign-up, so it sends no conversion. No off switch and no cookie banner, and
 * Global Privacy Control is not read, as on the website.
 *
 * The tags load from one same-origin script, `/t.js`, so the page itself keeps
 * no inline script and the policy can name exactly the hosts these tags use.
 */
// Kept in step with the website's modules (src/lib/analytics/*) by
// scripts/lib/privacy-config.test.ts; they cannot be imported here because
// they reach for the browser's document and window.
export const GA_MEASUREMENT_ID = 'G-P27XJ53BH9';
export const CLARITY_PROJECT_ID = 'zlaw6jdbfr';
export const META_PIXEL_ID = '1434431415502998';
export const LINKEDIN_PARTNER_ID = '10483892';
const GA_SCRIPT_ORIGIN = 'https://www.googletagmanager.com';
const AHREFS_ORIGIN = 'https://analytics.ahrefs.com';
const META_SCRIPT_URL = 'https://connect.facebook.net/en_US/fbevents.js';
const LINKEDIN_SCRIPT_URL = 'https://snap.licdn.com/li.lms-analytics/insight.min.js';
const CLARITY_POLICY_ORIGINS = ['https://*.clarity.ms', 'https://c.bing.com'];
// The measurement hosts of Google's CSP guide for GA4 with advertising features,
// without the per-country google.<tld> list the website carries for audience
// reports (a blocked report there loses a count and leaks nothing).
const GA_COLLECT_ORIGINS = [
  'https://*.google-analytics.com',
  'https://*.analytics.google.com',
  'https://analytics.google.com',
  'https://*.g.doubleclick.net',
  'https://www.google.com',
  'https://google.com',
  'https://adservice.google.com',
  'https://pagead2.googlesyndication.com',
];
const AD_PIXEL_SCRIPT_ORIGINS = ['https://connect.facebook.net', 'https://snap.licdn.com'];
const AD_PIXEL_CONNECT_ORIGINS = [
  'https://www.facebook.com',
  'https://px.ads.linkedin.com',
  'https://px4.ads.linkedin.com',
];
const AD_PIXEL_IMG_ORIGINS = [
  'https://www.facebook.com',
  'https://px.ads.linkedin.com',
  'https://px4.ads.linkedin.com',
];

/** The hub's own Ahrefs Web Analytics project ("PromptSpend developer hub"). Public by design. */
export const HUB_AHREFS_KEY = 'BMJv/15pmWDqbzK2J/DfpQ';
/** Ahrefs' site-ownership token for promptspend.dev, read from the hub page's head. Public by design. */
export const HUB_AHREFS_VERIFICATION = '85ba3a829875eb3bd6ad40c7c5185daebc9d4e71530db88bc52b57678961e94f';

export const TRACKING_SCRIPT_PATH = '/t.js';

/** The hosts the hub's policy admits, per directive. */
export const HUB_SCRIPT_ORIGINS: readonly string[] = [
  // Cloudflare Web Analytics, which Cloudflare injects into the page itself
  // (cookieless; reports to this site's own /cdn-cgi/rum).
  'https://static.cloudflareinsights.com',
  GA_SCRIPT_ORIGIN,
  AHREFS_ORIGIN,
  ...CLARITY_POLICY_ORIGINS,
  ...AD_PIXEL_SCRIPT_ORIGINS,
];
export const HUB_CONNECT_ORIGINS: readonly string[] = [
  GA_SCRIPT_ORIGIN,
  ...GA_COLLECT_ORIGINS,
  AHREFS_ORIGIN,
  ...CLARITY_POLICY_ORIGINS,
  ...AD_PIXEL_CONNECT_ORIGINS,
];
export const HUB_IMG_ORIGINS: readonly string[] = [
  GA_SCRIPT_ORIGIN,
  ...GA_COLLECT_ORIGINS,
  ...CLARITY_POLICY_ORIGINS,
  ...AD_PIXEL_IMG_ORIGINS,
];

const json = (value: unknown) => JSON.stringify(value);

/** The browser script served at `/t.js`. Plain ES2017, no imports. */
export const TRACKING_JS = `(function () {
  var d = document, w = window;
  if (w.__psHubTags) return;
  w.__psHubTags = true;
  function add(src, key) {
    var s = d.createElement('script');
    s.async = true;
    s.src = src;
    if (key) s.setAttribute('data-key', key);
    d.head.appendChild(s);
  }

  // Google Analytics: every consent type granted, signals and ad personalization on.
  w.dataLayer = w.dataLayer || [];
  function gtag() { w.dataLayer.push(arguments); }
  gtag('consent', 'default', { ad_storage: 'granted', ad_user_data: 'granted', ad_personalization: 'granted', analytics_storage: 'granted' });
  gtag('js', new Date());
  gtag('config', ${json(GA_MEASUREMENT_ID)}, { page_type: 'developer_hub', allow_google_signals: true, allow_ad_personalization_signals: true });
  add(${json(`${GA_SCRIPT_ORIGIN}/gtag/js?id=${GA_MEASUREMENT_ID}`)});

  // Microsoft Clarity, storage granted.
  w.clarity = w.clarity || function () { (w.clarity.q = w.clarity.q || []).push(arguments); };
  w.clarity('consentv2', { ad_Storage: 'granted', analytics_Storage: 'granted' });
  add(${json(`https://www.clarity.ms/tag/${CLARITY_PROJECT_ID}`)});

  // Ahrefs Web Analytics (cookieless).
  add(${json(`${AHREFS_ORIGIN}/analytics.js`)}, ${json(HUB_AHREFS_KEY)});

  // Meta Pixel: automatic configuration off, page view only, no advanced matching.
  var f = w.fbq = w.fbq || function () { f.callMethod ? f.callMethod.apply(f, arguments) : f.queue.push(arguments); };
  if (!w._fbq) w._fbq = f;
  f.push = f; f.loaded = true; f.version = '2.0'; f.queue = f.queue || [];
  f('set', 'autoConfig', false, ${json(META_PIXEL_ID)});
  f('init', ${json(META_PIXEL_ID)});
  f('track', 'PageView');
  add(${json(META_SCRIPT_URL)});

  // LinkedIn Insight Tag: its page view only.
  w._linkedin_partner_id = ${json(LINKEDIN_PARTNER_ID)};
  w._linkedin_data_partner_ids = [${json(LINKEDIN_PARTNER_ID)}];
  add(${json(LINKEDIN_SCRIPT_URL)});
})();
`;
