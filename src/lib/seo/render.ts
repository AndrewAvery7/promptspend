/**
 * The generated pages, as HTML strings.
 *
 * Three deliberate constraints, each of which is the reason for the next:
 *
 * 1. **Complete without JavaScript.** These pages state numbers, and every one
 *    of them must be in the HTML: a crawler, a reader on a hostile network and
 *    anything that does not run scripts all get the whole page. Since
 *    2026-10-06 (owner decision) a page may add *PromptSpend's own* scripts on
 *    top, served from this site (`script-src 'self'`), to make a chart
 *    interactive or a table filterable — enhancement, never content. No inline
 *    script and no third-party script beyond the approved six: the JSON-LD
 *    data block is admitted by its hash, Cloudflare adds the Web Analytics
 *    beacon (owner-approved 2026-10-05) as it serves the page, and the site
 *    header's script adds Google Analytics while it runs (owner decision
 *    2026-10-06), Ahrefs Web Analytics (2026-11-28), Microsoft Clarity
 *    (2026-11-29) and the Meta Pixel and LinkedIn Insight Tag (2026-11-29).
 * 2. **Therefore a very tight Content Security Policy** — `default-src 'none'`,
 *    with the JSON-LD admitted by its exact SHA-256 rather than by
 *    `'unsafe-inline'`. The hash is computed over the string that is actually
 *    emitted (see `hashInline`), so the two cannot drift apart.
 * 3. **Therefore almost no external anything**: no fonts but this site's own (the
 *    header's typefaces, `font-src 'self'`), no third-party
 *    images beyond the listing badges in the footer. Those are same-origin
 *    copies, except two: LaunchNest's (its verifier refuses a copy; approved
 *    2026-10-05) and Wellknown's live status badge (a copy would freeze it;
 *    approved 2026-11-02). Both load with no referrer, and `img-src` admits
 *    those two origins. A third live badge (mcptry's) comes through this
 *    project's own developer hub, https://promptspend.dev, which relays it so
 *    mcptry never sees a visitor; `img-src` admits that origin too. The Cloudflare beacon's script is
 *    another (`script-src`); it posts only to this site. Google Analytics is
 *    the last, and only while it runs (while it is paused, the policy names no Google host): its script host, and the collection hosts it reports to in
 *    `connect-src` and `img-src`, all named in `src/lib/analytics/config.ts`.
 *    Ahrefs (`analytics.ahrefs.com`) and Clarity (`*.clarity.ms`, `c.bing.com`)
 *    are admitted too, in `script-src` and `connect-src`, and Clarity in `img-src`;
 *    so are the ad tags (`connect.facebook.net`, `snap.licdn.com` in `script-src`;
 *    `www.facebook.com`, `px.ads.linkedin.com`, `px4.ads.linkedin.com` in `connect-src` and `img-src`).
 *
 * Every string that reaches the output goes through `escapeHtml`. Catalog data
 * is not user input, but it is *upstream* input — it arrives from LiteLLM and
 * OpenRouter — and a display name is exactly the field an injection would ride
 * in on.
 */

import { PRIVATE_BOX_HTML } from '../analytics/private-box';
import { createElement } from 'react';
import { optionRates } from '../pricing/options';
import { isVendorChecked } from '../pricing/provenance';
import { renderToStaticMarkup } from 'react-dom/server';
import { Header } from '../../components/Header';
import { DATA_LICENSE } from '../license';
import { DEFAULT_SCENARIO, encodeScenario } from '../url/scenario';
import { GA_POLICY_COLLECT_ORIGINS, GA_POLICY_SCRIPT_ORIGINS } from '../analytics/config';
import { AHREFS_ORIGIN } from '../analytics/ahrefs';
import {
  AD_PIXEL_CONNECT_ORIGINS,
  AD_PIXEL_IMG_ORIGINS,
  AD_PIXEL_SCRIPT_ORIGINS,
} from '../analytics/ad-pixels';
import { BOX_NOTE, BOX_NOTE_ANCHOR } from '../analytics/box-note';
import { CLARITY_POLICY_ORIGINS } from '../analytics/clarity';
import { isPageType, PAGE_TYPE_META, pageTypeForPath, type PageType } from '../analytics/page-type';
import { formatContext, formatDay, formatMoney, formatPercent } from '../engine/format';
import { batchOffer, batchSentence } from '../pricing/batch';
import type { PriceHistory } from '../pricing/history';
import type { Model, Pricing } from '../pricing/types';
import { specialtyInfo } from '../pricing/specialty';
import {
  changesFaq,
  comparisonFaq,
  freeTierFaq,
  modelFaq,
  providerFaq,
  claudeCalculatorFaq,
  freeTierIndexFaq,
  tokenCounterFaq,
  type Faq,
} from './faq';
import { claudeRequestCost, NO_RATE } from '../claude-cost';
import { CLAUDE_DEFAULTS, type ClaudeCalculatorInput } from './claude-calculator-page';
import type { NewestModel } from './newest-models';
import { tokenizerAttributes, type TokenCounterInput } from './token-counter-page';
import { FRAMING_CAVEAT } from '../tokenize';
import type { ChangeRow, ChangesDay, ChangesPageInput } from './changes-page';
import { departurePhrase, promotionPhrase } from './media-change';
import { rateFigure, ratePhrase, writeDays, writeDaysInHtml } from './figures';
import {
  BEFORE_DISCOUNTS,
  cachingBasis,
  cheaperWays,
  checkedCell,
  longList,
  pairBills,
  pairCards,
  priceCard,
  priceCheck,
  promoTag,
  verdictCard,
  withTableRoles,
} from './price-cards';
import type { PriceEvidence } from '../pricing/evidence';
import { whereToBuyHtml, type EmbeddingList, type HostList } from './other-prices';
import { WORKLOAD_PROFILES } from './workloads';
import { priceChartSvg } from './price-chart';
import {
  cacheBreakEvenSentence,
  mixBreakEvenSentence,
  pairHistory,
  workloadVerdict,
  type BenchmarkEntry,
} from './featured';
import { RATE_LABEL } from '../pricing/history';
import {
  correctionCount,
  hasChartableMove,
  modelHistory,
  recentRepricings,
  type RateChange,
} from './price-history-view';
import { pendingChangeOf } from '../pricing/pending';
import { promoFor, promoTitle, untilPromoEnds, type RateField } from '../pricing/promo';
import {
  APP_PAGE_PATH,
  APP_STORE_ID,
  APP_STORE_URL,
  FAQ_PATH,
  GOOGLE_PLAY_URL,
  NAV_LABELS,
  OPEN_VSX_URL,
  ACCESSIBILITY_PATH,
  ACCURACY_PATH,
  COST_MATH_PATH,
  PRIVACY_PATH,
  TERMS_PATH,
  SUPPORT_PATH,
  VSCODE_MARKETPLACE_URL,
} from '../links';
import {
  blendedPricing,
  type ComparisonPage,
  type IndexPage,
  type ModelPage,
  type PageSet,
  type ProviderPage,
  type RetiredComparisonPage,
} from './pages';
import type { FreeTierRecord } from '../free-tiers/types';
import {
  FREE_TIERS_PATH,
  TOPIC_SECTIONS,
  VERDICT_LABEL,
  type CheckedFact,
  type FreeTierPage,
  type FreeTierPageSet,
} from './free-tier-pages';

export interface RenderContext {
  /** Absolute origin the build is served from, no trailing slash. */
  siteUrl: string;
  /** Path the site is mounted at: `/` on a custom domain, `/promptspend/` on
   *  a GitHub Pages project URL. */
  basePath: string;
  /** Site-relative href of the shared stylesheet. */
  cssPath: string;
  /**
   * SHA-256 of a string, base64, without the `sha256-` prefix.
   *
   * Injected rather than imported so this module stays free of `node:crypto`
   * and can be exercised in the browser-shaped test environment the rest of
   * `src/lib` uses.
   */
  hashInline: (content: string) => string;
  /** When the catalog behind these numbers was generated. */
  generatedAt: string;
  /** The page for a model's family name (`/models/gpt-5-6/`), by model id. */
  families?: ReadonlyMap<string, { name: string; path: string }>;
  /** Every article, for `latestArticlesHtml`. Optional so a test context need not
   *  invent them; the build always supplies them. */
  articles?: readonly WritingPage[];
  /**
   * Origin of the public pricing API, no trailing slash.
   *
   * These pages are the most-crawled surface here, and `llms.txt` tells anything
   * reading them to prefer the API over scraping — while their own footer, until
   * now, offered no way to reach it. Two generated artifacts disagreeing about
   * how a machine should read the catalog is the kind of thing nobody notices
   * because each one looks fine alone.
   */
  apiUrl: string;
  /**
   * The figures the calculator's footer prints under its links: how many models
   * the catalog tracks and when prices last moved and sources were last read.
   * Optional so a test context need not invent them; the build always supplies
   * them, and the row is left out where they are absent.
   */
  freshness?: {
    models: number;
    pricesChangedOn: string | null;
    sourcesCheckedOn: string | null;
    /** The last sync degraded: the header's dot goes red and says "last clean check". */
    degraded: boolean;
  };
  /**
   * The site's own header script and stylesheets, as site paths. They make the
   * header the page already contains interactive (search, appearance, theme).
   * Optional: without them the header is still there, as plain HTML, which is
   * also what a visitor without scripts gets.
   */
  /**
   * The freshness tape, as HTML, drawn from the same `Ticker` the calculator
   * runs and placed above the header on every page. Supplied by the build, which
   * holds the catalog; left out of a test context.
   */
  ticker?: string;
  /**
   * The published price history, for the "Price history" section of a model page
   * and the recent-changes list on the models index. Optional so a test context
   * need not build one; without it those sections are left out rather than
   * claiming "no changes" about data nobody loaded.
   */
  history?: PriceHistory;
  /**
   * Comparison slugs that get the full analysis (verdict per workload,
   * break-even points, price history, benchmark), from
   * the rule in `featured-pairs.ts`. Absent in a test context.
   */
  featured?: ReadonlySet<string>;
  /**
   * The day each stored price was last found on its vendor's page, from
   * `/data/price-evidence.json`. Absent, a page falls back to the row's date.
   */
  evidence?: PriceEvidence;
  /** Sourced benchmark figures by model id, from `data/benchmarks.json`. */
  benchmarks?: ReadonlyMap<string, BenchmarkEntry>;
  /** Other companies that sell the same models, from `data/hosts.json`. */
  hosts?: HostList;
  /** Embedding prices for the document-search page, from `data/embeddings.json`. */
  embeddings?: EmbeddingList;
  /** The token counter's own script, as a site path; the page has no counting without it. */
  tokenCounterScript?: string;
  /** The Claude calculator's own script, as a site path; without it the page shows its opening figures. */
  claudeCalculatorScript?: string;
  /** The image estimator's own script, as a site path; without it the estimator shows its default figures. */
  imageEstimatorScript?: string;
  /** The video estimator's own script, as a site path; without it the estimator shows its default figures. */
  videoEstimatorScript?: string;
  /**
   * The providers that have a page of their own (`/providers/<id>/`). A video
   * provider with no text models has none, so its name is printed unlinked.
   */
  providerPages?: ReadonlySet<string>;
  /**
   * Each provider's video models, for the separate Video table on its page:
   * name, page, "from" price per second and status. Built from the video
   * catalog, which a text or image table never reads.
   */
  videoByProvider?: ReadonlyMap<
    string,
    readonly { name: string; path: string; from: string; status: string }[]
  >;
  /**
   * Each provider's image models, for the separate Images table on its page:
   * name, page, "from" price and status. Built from the image catalog, which a
   * text table never reads; absent in a test context and on a build without one.
   */
  imagesByProvider?: ReadonlyMap<
    string,
    readonly { name: string; path: string; from: string; status: string }[]
  >;
  /**
   * Each model, provider and comparison page's own share image, by page path:
   * a site path carrying its cache key, and the alt text naming its figures.
   * Drawn by the build (`scripts/lib/share-card-image.ts`, specs in
   * `share-cards.ts`). A page not listed shares the site-wide card.
   */
  shareImages?: ReadonlyMap<string, { url: string; alt: string }>;
  chrome?: {
    /** The live header: a deferred module. */
    script: string;
    /**
     * The header's typefaces, asked for before the stylesheet has been read. A
     * font the page learns about from its CSS is fetched only once text that
     * needs it is laid out, so the header was drawn in a stand-in face and then
     * redrawn, with the buttons on its right moving as the widths changed.
     */
    fonts: readonly string[];
    /** Applies the saved theme before first paint: a tiny blocking script. */
    themeInit: string;
    styles: readonly string[];
  };
}

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ESCAPES[char] ?? char);
}

/**
 * JSON safe to sit inside a `<script>` element.
 *
 * `</script>` anywhere in the data — including inside a string — ends the
 * element early and turns the rest of the block into markup. Escaping `<`
 * removes the possibility entirely and stays valid JSON.
 */
function jsonForScript(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

/** The pill beside a non-current row. `deprecated` is the catalog's word for a
 *  model its vendor has shut down; "retired" is what a reader needs to hear. */
function statusPill(model: Model): string {
  return model.status === 'deprecated' ? 'retired' : model.status;
}

export function href(ctx: RenderContext, path: string): string {
  return `${ctx.basePath}${path.replace(/^\//, '')}`;
}

export function absolute(ctx: RenderContext, path: string): string {
  return `${ctx.siteUrl}${path}`;
}

/** `$5` per 1M becomes `$0.005` per 1K — the unit half the world quotes in. */
function perThousand(dollarsPerMillion: number): string {
  const value = dollarsPerMillion / 1000;
  if (value === 0) return '$0';
  const [whole, decimals = ''] = String(Number(value.toPrecision(3))).split('.');
  return `$${whole}.${decimals.padEnd(2, '0')}`;
}

/**
 * The marker beside a promotional figure — the same markup `PromoRate.tsx`
 * renders in the app, as a string. A native `title` for pointers and the same
 * sentence as hidden text for screen readers; the glyph is decoration. Empty
 * when the cell is at the standard rate, which is the usual case.
 *
 * `effective` must be what `effectivePricing` returned for `model.pricing` on
 * the page's `asOf` — every page carries that, so no date is parsed here.
 */
function promoIcon(model: Model, effective: Pricing, field: RateField): string {
  const promo = promoFor(model.pricing, effective, field);
  if (!promo) return '';
  const title = escapeHtml(promoTitle(promo));
  return (
    `<span class="rate-promo" title="${title}">` +
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">` +
    `<path d="M3 3h8l10 10-8 8L3 11z"/><circle cx="7.5" cy="7.5" r="1.3" fill="currentColor" stroke="none"/></svg>` +
    `<span class="visually-hidden"> (${title})</span></span>`
  );
}

/** A rate cell's content: the figure in force, marked when promotional. */
function rateCell(model: Model, effective: Pricing, field: RateField): string {
  const value = effective[field];
  if (value === undefined) return '<span class="muted">not published</span>';
  return `${escapeHtml(rateFigure(value))}${promoIcon(model, effective, field)}`;
}

export interface Crumb {
  label: string;
  path: string | null;
}

/** Where the text in the box above it goes. The React views have the same: `BoxNote.tsx`. */
function boxNote(ctx: RenderContext): string {
  return `<p class="muted small">${escapeHtml(BOX_NOTE)} <a href="${escapeHtml(href(ctx, '/privacy/') + BOX_NOTE_ANCHOR)}">How we check</a></p>`;
}

export function breadcrumbHtml(ctx: RenderContext, crumbs: Crumb[]): string {
  const parts = crumbs.map((crumb) =>
    crumb.path === null
      ? `<span aria-current="page">${escapeHtml(crumb.label)}</span>`
      : `<a href="${escapeHtml(href(ctx, crumb.path))}">${escapeHtml(crumb.label)}</a>`,
  );
  return `<nav class="crumbs" aria-label="Breadcrumb">${parts.join('<span>/</span>')}</nav>`;
}

export function breadcrumbLd(ctx: RenderContext, crumbs: Crumb[], selfPath: string): unknown {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((crumb, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: crumb.label,
      item: absolute(ctx, crumb.path ?? selfPath),
    })),
  };
}

export interface LayoutInput {
  path: string;
  /** Where the canonical link points, when it is not `path` itself. Only a
   *  `noindex` signpost should ever set this; see `renderRetiredComparisonPage`. */
  canonicalPath?: string;
  /** A `<meta name="robots">` value, e.g. `noindex, follow`. Omitted means
   *  indexable, which is every page except the signposts. */
  robots?: string;
  /**
   * The kind of page this is, from the closed list in
   * `src/lib/analytics/page-type.ts`, declared in `<meta name="ps:page-type">`
   * and sent to Google Analytics as `page_type`. Required, and never `other`:
   * `layout` refuses a page without a real type.
   */
  pageType: PageType;
  title: string;
  description: string;
  /** Extra `<head>` markup for one page, e.g. the app page's Smart App Banner tag. */
  extraHead?: string;
  /**
   * The Open Graph type. `website` unless the page is a dated piece of writing:
   * a model's price page is a reference that is rebuilt whenever the catalog
   * moves, not an article with a publication date, and calling it one told
   * every platform the opposite. Only the writing pages are `article`.
   */
  ogType?: 'website' | 'article';
  /** `article:published_time`, for an `article` page. */
  publishedTime?: string;
  /** `article:modified_time`, for an `article` page that was revised after publication. */
  modifiedTime?: string;
  /**
   * The page's own share picture, named by the page rather than drawn by the
   * build: an article's cover. Wins over a drawn card and the site-wide card.
   */
  ogImage?: ArticleImage;
  /** Nodes for the JSON-LD `@graph`. */
  graph: unknown[];
  body: string;
  /**
   * PromptSpend's own scripts for this page, as site paths (`/assets/x.js`),
   * loaded as deferred modules from this origin. Enhancement only: the page
   * must read completely without them, which the no-JavaScript browser tests
   * check. Never a remote URL; `layout` refuses one rather than widen the policy.
   */
  scripts?: readonly string[];
  /**
   * The apps band at the top of the footer: both store badges and both QR codes.
   * On by default, so every page offers the apps. Off only on the app page
   * itself, which already shows the same badges and codes as its content.
   */
  appBand?: boolean;
}

/** The site-wide share card, keyed on its hash (`npm run check:social-card`). */
const SITE_CARD_PATH = '/social-card.png?v=b75d1de1';

export function layout(ctx: RenderContext, input: LayoutInput): string {
  const canonical = absolute(ctx, input.canonicalPath ?? input.path);
  const ogType = input.ogType ?? 'website';
  // The page's own card when the build drew one, else the site-wide card. The
  // site-wide card's alt text lives in index.html, where check:social-card holds
  // its figures to the catalog, so it is not repeated here.
  const share = ctx.shareImages?.get(input.path);
  const image = input.ogImage
    ? {
        url: absolute(ctx, input.ogImage.url),
        width: input.ogImage.width,
        height: input.ogImage.height,
        alt: input.ogImage.alt,
      }
    : share
      ? { url: absolute(ctx, share.url), width: 1200, height: 630, alt: share.alt }
      : { url: absolute(ctx, SITE_CARD_PATH), width: 1280, height: 640, alt: '' };
  const ld = jsonForScript({ '@context': 'https://schema.org', '@graph': input.graph });
  const scripts = input.scripts ?? [];
  // The header's typefaces are asked for first, ahead of every stylesheet, so
  // their fetch starts with the page; then the header's own stylesheet and the
  // blocking theme script that sets data-theme before first paint.
  const fontLinks = (ctx.chrome?.fonts ?? [])
    .map(
      (font) =>
        `    <link rel="preload" href="${escapeHtml(href(ctx, font))}" as="font" type="font/woff2" crossorigin />
`,
    )
    .join('');
  const chromeLinks = ctx.chrome
    ? [
        ...ctx.chrome.styles.map(
          (sheet) => `    <link rel="stylesheet" href="${escapeHtml(href(ctx, sheet))}" />
`,
        ),
        `    <script src="${escapeHtml(href(ctx, ctx.chrome.themeInit))}"></script>
`,
      ].join('')
    : '';
  if (!isPageType(input.pageType) || input.pageType === 'other') {
    throw new Error(
      `layout: ${input.path} has no page type (got "${String(input.pageType)}"); add it to src/lib/analytics/page-type.ts`,
    );
  }
  for (const src of scripts) {
    if (!src.startsWith('/') || src.startsWith('//')) {
      throw new Error(`layout: script "${src}" must be a path on this site, not a URL`);
    }
  }
  // `'self'` admits PromptSpend's own script files. The data block is named by
  // its own hash: `'unsafe-inline'` would be one word shorter and would also
  // permit every future inline script, which nothing here needs. Google
  // Analytics (owner decision 2026-10-06) is loaded by the site header's own
  // script and reports to the hosts listed in `src/lib/analytics/config.ts`.
  // The Google origins are in the policy only while Google Analytics is
  // running (`GOOGLE_ANALYTICS_ENABLED`); while it is paused there are none.
  // Microsoft Clarity (2026-11-29) needs *.clarity.ms and c.bing.com for its
  // script, its reports and its image pings (src/lib/analytics/clarity.ts).
  const sources = (...parts: (string | readonly string[])[]): string => parts.flat().join(' ');
  const csp = [
    "default-src 'none'",
    "style-src 'self'",
    "font-src 'self'",
    `img-src ${sources("'self' data: https://launchnest.io https://wellknown.network https://promptspend.dev", CLARITY_POLICY_ORIGINS, AD_PIXEL_IMG_ORIGINS, GA_POLICY_SCRIPT_ORIGINS, GA_POLICY_COLLECT_ORIGINS)}`,
    `script-src ${sources(`'self' 'sha256-${ctx.hashInline(ld)}' https://static.cloudflareinsights.com ${AHREFS_ORIGIN}`, CLARITY_POLICY_ORIGINS, AD_PIXEL_SCRIPT_ORIGINS, GA_POLICY_SCRIPT_ORIGINS)}`,
    `connect-src ${sources("'self'", AHREFS_ORIGIN, CLARITY_POLICY_ORIGINS, AD_PIXEL_CONNECT_ORIGINS, GA_POLICY_SCRIPT_ORIGINS, GA_POLICY_COLLECT_ORIGINS)}`,
    "base-uri 'self'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; ');

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(input.title)}</title>
    <meta name="description" content="${escapeHtml(input.description)}" />
    <meta name="color-scheme" content="light dark" />
    <link rel="canonical" href="${escapeHtml(canonical)}" />
    <link rel="alternate" type="application/atom+xml" title="PromptSpend price changes" href="${escapeHtml(absolute(ctx, '/feed.xml'))}" />
${input.robots ? `    <meta name="robots" content="${escapeHtml(input.robots)}" />\n` : ''}    <meta http-equiv="Content-Security-Policy" content="${escapeHtml(csp)}" />
    <meta name="referrer" content="strict-origin-when-cross-origin" />
    <meta name="${PAGE_TYPE_META}" content="${escapeHtml(input.pageType)}" />
${input.extraHead ?? ''}    <meta property="og:type" content="${ogType}" />
${input.publishedTime && ogType === 'article' ? `    <meta property="article:published_time" content="${escapeHtml(input.publishedTime)}" />\n` : ''}${input.modifiedTime && ogType === 'article' ? `    <meta property="article:modified_time" content="${escapeHtml(input.modifiedTime)}" />\n` : ''}    <meta property="og:site_name" content="PromptSpend" />
    <meta property="og:url" content="${escapeHtml(canonical)}" />
    <meta property="og:title" content="${escapeHtml(input.title)}" />
    <meta property="og:description" content="${escapeHtml(input.description)}" />
    <meta property="og:image" content="${escapeHtml(image.url)}" />
    <meta property="og:image:width" content="${image.width}" />
    <meta property="og:image:height" content="${image.height}" />
${image.alt ? `    <meta property="og:image:alt" content="${escapeHtml(image.alt)}" />\n` : ''}    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:image" content="${escapeHtml(image.url)}" />
${image.alt ? `    <meta name="twitter:image:alt" content="${escapeHtml(image.alt)}" />\n` : ''}${fontLinks}    <link rel="stylesheet" href="${escapeHtml(href(ctx, ctx.cssPath))}" />
${chromeLinks}    <link rel="icon" href="${escapeHtml(href(ctx, '/favicon.ico'))}" sizes="any" />
    <link rel="icon" href="${escapeHtml(href(ctx, '/favicon.svg'))}" type="image/svg+xml" />
    <script type="application/ld+json">${ld}</script>
${[...(ctx.chrome ? [ctx.chrome.script] : []), ...scripts]
  .map(
    (src) => `    <script type="module" src="${escapeHtml(href(ctx, src))}"></script>
`,
  )
  .join('')}  </head>
  <body>
    <a class="skip" href="#main">Skip to content</a>
${
  ctx.ticker
    ? `    ${ctx.ticker}
`
    : ''
}${siteHeader(ctx, input.path)}
    <div class="wrap">
${withTableRoles(writeDaysInHtml(input.body))}
      <p class="credit">
        Standard list prices in US dollars, checked ${escapeHtml(formatDay(ctx.generatedAt.slice(0, 10)))}.
      </p>
    </div>
${siteFooter(ctx, input)}
  </body>
</html>
`;
}

/**
 * The header every generated page opens with: the calculator's own `Header`,
 * drawn to static HTML here at build time, so the markup is the same element for
 * element and cannot be hand-copied wrong. It is complete without scripts;
 * `src/chrome/site-header.tsx` replaces it with the live component, which is what
 * makes search, the appearance picker and the theme switch work. Its views are
 * links into the calculator, which honors `/#compare` and the others.
 *
 * The wrapper is `display: contents` (see `css.ts`) so the header still sticks
 * to the top of the window: a sticky box only sticks inside its parent.
 */
/** Every page of the image section lives under this path. */
export const IMAGES_ROOT = '/images/';
/** Every page of the video section lives under this path. */
export const VIDEO_ROOT = '/video/';

function siteHeader(ctx: RenderContext, currentPath: string): string {
  const current = currentPath.startsWith(FREE_TIERS_PATH)
    ? 'freeTiers'
    : currentPath.startsWith('/receipt/')
      ? 'receipt'
      : currentPath.startsWith(WRITING_INDEX_PATH)
        ? 'articles'
        : undefined;
  const section = currentPath.startsWith(IMAGES_ROOT)
    ? 'images'
    : currentPath.startsWith(VIDEO_ROOT)
      ? 'video'
      : 'text';
  const f = ctx.freshness;
  const markup = renderToStaticMarkup(
    createElement(Header, {
      base: ctx.basePath,
      view: null,
      current,
      section,
      sectionPath: section === 'text' ? undefined : currentPath,
      onView: () => undefined,
      pricesChangedOn: f?.pricesChangedOn ?? null,
      sourcesCheckedOn: f?.sourcesCheckedOn ?? null,
      degraded: f?.degraded ?? false,
      freshnessLoading: f === undefined,
      tourActive: false,
      tourPulse: false,
      onTour: () => undefined,
      onCommandPalette: () => undefined,
      theme: 'light',
      accent: 'cobalt',
      canvas: 'cool',
      onTheme: () => undefined,
      onAccent: () => undefined,
      onCanvas: () => undefined,
    }),
  );
  const data = [
    ['data-base', ctx.basePath],
    ['data-current', current ?? ''],
    ['data-section', section],
    ['data-section-path', section === 'text' ? '' : currentPath],
    ['data-prices-changed', f?.pricesChangedOn ?? ''],
    ['data-sources-checked', f?.sourcesCheckedOn ?? ''],
    ['data-degraded', f?.degraded ? '1' : '0'],
    ['data-unknown', f ? '0' : '1'],
  ]
    .map(([name, value]) => `${name}="${escapeHtml(value!)}"`)
    .join(' ');
  return `    <div id="site-header" ${data}>${markup}</div>`;
}

/**
 * The apps band, the first block of every footer: what `SiteFooter.tsx` draws
 * with `StoreBadges` and `StoreQrCodes`, as HTML. The QR codes hide themselves
 * on a phone, where a code on the screen in your hand cannot be scanned.
 */
function appBand(ctx: RenderContext): string {
  const store = (url: string) => `href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer"`;
  const asset = (path: string) => escapeHtml(href(ctx, path));
  return `        <section class="footer__apps" aria-labelledby="footer-apps-title">
          <div class="footer__apps-text">
            <p class="footer__apps-title" id="footer-apps-title">PromptSpend on iPhone and Android</p>
            <p class="footer__apps-sub">The same catalog, sources and dates, built for a phone. Free, no account, no ads.</p>
          </div>
          <div class="store-badges">
            <a ${store(APP_STORE_URL)}><img src="${asset('/store/app-store-badge.svg')}" alt="Download on the App Store" width="120" height="40" loading="lazy" decoding="async" /></a>
            <a ${store(GOOGLE_PLAY_URL)}><img src="${asset('/store/google-play-badge.png')}" alt="Get it on Google Play" width="134" height="40" loading="lazy" decoding="async" /></a>
          </div>
          <div class="store-qr">
            <a class="store-qr__code" ${store(APP_STORE_URL)}><img src="${asset('/store/qr-ios.svg')}" alt="QR code: PromptSpend on the App Store" width="92" height="92" loading="lazy" decoding="async" /><span>iPhone</span></a>
            <a class="store-qr__code" ${store(GOOGLE_PLAY_URL)}><img src="${asset('/store/qr-android.svg')}" alt="QR code: PromptSpend on Google Play" width="92" height="92" loading="lazy" decoding="async" /><span>Android</span></a>
          </div>
          <p class="footer__apps-credit">${escapeHtml(ANDROID_ROBOT_CREDIT)}</p>
        </section>
`;
}

/** The calculator footer's counts row, as HTML; empty where the figures are not known. */
function footerStats(ctx: RenderContext): string {
  const f = ctx.freshness;
  if (!f) return '';
  const checked = f.sourcesCheckedOn
    ? ` &middot; prices checked ${escapeHtml(formatDay(f.sourcesCheckedOn))}`
    : '';
  const changed = f.pricesChangedOn
    ? `last changed ${formatDay(f.pricesChangedOn)}`
    : 'no change recorded since tracking began';
  return `
          <span class="footer__stats">${f.models} models${checked} &middot; ${escapeHtml(changed)}</span>`;
}

/**
 * The footer every generated page closes with, identical in content to the
 * calculator's (`SiteFooter.tsx`): the apps band, the links in four headed
 * columns, the "Listed on" badges and a last line with the license and the
 * counts. It carries no note of its own - the
 * "where these prices come from" sentence sits at the foot of each page's
 * content - because a page with a different footer is a page that reads as a
 * different site. `SiteChrome.test.tsx` fails if the two drift.
 */
function siteFooter(ctx: RenderContext, input: LayoutInput): string {
  const external = 'target="_blank" rel="noreferrer noopener"';
  return `    <footer class="footer">
      <div class="footer__inner">
${input.appBand === false ? '' : appBand(ctx)}        <div class="footer__cols">
          <div class="footer__brand">
            <p class="footer__brand-name">PromptSpend</p>
            <p>LLM API prices that show their work. Open source, no accounts, no ads.</p>
            <a class="footer__gh" href="https://github.com/AndrewAvery7/promptspend">Star it on GitHub</a>
            <a class="footer__gh" href="https://www.linkedin.com/company/promptspend/">Follow on LinkedIn</a>
          </div>
          <nav class="footer__col" aria-labelledby="footer-col-prices">
            <h2 id="footer-col-prices">Prices</h2>
            <ul>
              <li><a href="${escapeHtml(href(ctx, '/models/'))}">All model prices</a></li>
              <li><a href="${escapeHtml(href(ctx, '/providers/'))}">By provider</a></li>
              <li><a href="${escapeHtml(href(ctx, '/cheapest/'))}">Cheapest by job</a></li>
              <li><a href="${escapeHtml(href(ctx, '/price-index/'))}">Price index</a></li>
              <li><a href="${escapeHtml(href(ctx, FREE_TIERS_PATH))}">${escapeHtml(NAV_LABELS.freeTiers)}</a></li>
              <li><a href="${escapeHtml(href(ctx, CHANGES_PATH))}">Changes and new models</a></li>
              <li><a href="${escapeHtml(href(ctx, '/corrections/'))}">Corrections</a></li>
              <li><a href="${escapeHtml(href(ctx, '/topics/'))}">Topic map</a></li>
            </ul>
          </nav>
          <nav class="footer__col" aria-labelledby="footer-col-tools">
            <h2 id="footer-col-tools">Tools</h2>
            <ul>
              <li><a href="${escapeHtml(href(ctx, '/compare/'))}">Comparisons</a></li>
              <li><a href="${escapeHtml(href(ctx, TOKEN_COUNTER_PATH))}">Token counter</a></li>
              <li><a href="${escapeHtml(href(ctx, CLAUDE_CALCULATOR_PATH))}">Claude cost calculator</a></li>
              <li><a href="${escapeHtml(href(ctx, '/check-a-bill/'))}">Check a bill</a></li>
              <li><a href="${escapeHtml(href(ctx, '/api/'))}">Pricing API</a></li>
              <li><a href="${escapeHtml(href(ctx, DATA_PAGE_PATH))}">Open data</a></li>
            </ul>
          </nav>
          <nav class="footer__col" aria-labelledby="footer-col-elsewhere">
            <h2 id="footer-col-elsewhere">Use it elsewhere</h2>
            <ul>
              <li><a href="${escapeHtml(href(ctx, APP_PAGE_PATH))}">iPhone &amp; Android apps</a></li>
              <li><a href="${escapeHtml(href(ctx, '/mcp/'))}">MCP server</a></li>
              <li><a href="${escapeHtml(href(ctx, '/alerts/'))}">Price alerts</a></li>
              <li><a href="${escapeHtml(href(ctx, '/github-action/'))}">GitHub Action</a></li>
              <li><a href="${escapeHtml(VSCODE_MARKETPLACE_URL)}" ${external}>VS Code extension</a></li>
              <li><a href="${escapeHtml(OPEN_VSX_URL)}" ${external}>Open VSX</a></li>
            </ul>
          </nav>
          <nav class="footer__col" aria-labelledby="footer-col-about">
            <h2 id="footer-col-about">About</h2>
            <ul>
              <li><a href="${escapeHtml(href(ctx, '/about/'))}">How we check prices</a></li>
              <li><a href="${escapeHtml(href(ctx, ACCURACY_PATH))}">How accurate they are</a></li>
              <li><a href="${escapeHtml(href(ctx, COST_MATH_PATH))}">Test our cost math</a></li>
              <li><a href="${escapeHtml(href(ctx, WRITING_INDEX_PATH))}">${escapeHtml(NAV_LABELS.articles)}</a></li>
              <li><a href="${escapeHtml(href(ctx, FAQ_PATH))}">Questions (FAQ)</a></li>
              <li><a href="${escapeHtml(href(ctx, SUPPORT_PATH))}">Support</a></li>
              <li><a href="${escapeHtml(href(ctx, PRIVACY_PATH))}">Privacy</a></li>
              <li><a href="${escapeHtml(href(ctx, ACCESSIBILITY_PATH))}">Accessibility</a></li>
              <li><!--email_off--><a href="mailto:info@promptspend.com">info@promptspend.com</a><!--/email_off--></li>
            </ul>
          </nav>
        </div>
        <div class="footer__badge">
          <h2 class="footer__listed">Listed on</h2>
          <a href="https://sellwithboost.com/startups/promptspend" target="_blank" rel="noopener noreferrer">
            <picture>
              <source srcset="${escapeHtml(href(ctx, '/sellwithboost-dark.svg'))}" media="(prefers-color-scheme: dark)" />
              <img src="${escapeHtml(href(ctx, '/sellwithboost-light.svg'))}" alt="Listed on Sell With boost" width="104" height="40" loading="lazy" decoding="async" />
            </picture>
          </a>
          <a href="https://peerlist.io/andrewavery7/project/promptspend" target="_blank" rel="noopener noreferrer">
            <picture>
              <source srcset="${escapeHtml(href(ctx, '/peerlist-badge-dark.svg'))}" media="(prefers-color-scheme: dark)" />
              <img src="${escapeHtml(href(ctx, '/peerlist-badge-light.svg'))}" alt="PromptSpend on Peerlist" width="136" height="40" loading="lazy" decoding="async" />
            </picture>
          </a>
          <a href="https://launchnest.io/p/promptspend" target="_blank" rel="noopener noreferrer">
            <picture>
              <source srcset="https://launchnest.io/badge/promptspend.svg?variant=featured" media="(prefers-color-scheme: dark)" />
              <img src="https://launchnest.io/badge/promptspend.svg?variant=featured&amp;theme=light" alt="PromptSpend on LaunchNest" width="157" height="40" referrerpolicy="no-referrer" loading="lazy" decoding="async" />
            </picture>
          </a>
          <a href="https://fazier.com/launches/promptspend" target="_blank" rel="noopener noreferrer">
            <picture>
              <source srcset="${escapeHtml(href(ctx, '/fazier-badge-dark.svg'))}" media="(prefers-color-scheme: dark)" />
              <img src="${escapeHtml(href(ctx, '/fazier-badge-light.svg'))}" alt="PromptSpend on Fazier" width="94" height="40" loading="lazy" decoding="async" />
            </picture>
          </a>
          <a href="https://www.producthunt.com/products/promptspend/launches/promptspend" target="_blank" rel="noopener noreferrer">
            <picture>
              <source srcset="${escapeHtml(href(ctx, '/producthunt-badge-dark.svg'))}" media="(prefers-color-scheme: dark)" />
              <img src="${escapeHtml(href(ctx, '/producthunt-badge-light.svg'))}" alt="PromptSpend on Product Hunt" width="151" height="40" loading="lazy" decoding="async" />
            </picture>
          </a>
          <a href="https://peerpush.com/p/promptspend" target="_blank" rel="noopener noreferrer">
            <img src="${escapeHtml(href(ctx, '/peerpush-badge.svg'))}" alt="PromptSpend on PeerPush" width="151" height="40" loading="lazy" decoding="async" />
          </a>
          <a href="https://themakerora.com/product/promptspend" target="_blank" rel="noopener noreferrer" title="Listed on Makerora"><img src="${escapeHtml(href(ctx, '/makerora-badge.svg'))}" alt="Listed on Makerora" width="150" height="40" loading="lazy" decoding="async"></a>
          <a href="https://ai-powered.com/mcp/promptspend" target="_blank" rel="noopener noreferrer">
            <picture>
              <source srcset="${escapeHtml(href(ctx, '/aipowered-badge-dark.svg'))}" media="(prefers-color-scheme: dark)" />
              <img src="${escapeHtml(href(ctx, '/aipowered-badge-light.svg'))}" alt="PromptSpend on AI-Powered" width="185" height="40" loading="lazy" decoding="async" />
            </picture>
          </a>
          <a href="https://siftfox.com/tool/promptspend" target="_blank" rel="noopener noreferrer">
            <picture>
              <source srcset="${escapeHtml(href(ctx, '/siftfox-badge-dark.svg'))}" media="(prefers-color-scheme: dark)" />
              <img src="${escapeHtml(href(ctx, '/siftfox-badge-light.svg'))}" alt="Live on SiftFox" width="120" height="40" loading="lazy" decoding="async" />
            </picture>
          </a>
          <a href="https://smollaunch.com" target="_blank" rel="noopener noreferrer">
            <picture>
              <source srcset="${escapeHtml(href(ctx, '/smollaunch-featured-dark.svg'))}" media="(prefers-color-scheme: dark)" />
              <img src="${escapeHtml(href(ctx, '/smollaunch-featured-light.svg'))}" alt="PromptSpend — Featured on Smol Launch" width="167" height="40" loading="lazy" decoding="async" />
            </picture>
          </a>
          <a href="https://launchdir.com/launches/promptspend/?utm_source=badge&amp;utm_medium=referral" target="_blank" rel="noopener noreferrer">
            <picture>
              <source srcset="${escapeHtml(href(ctx, '/launchdir-badge-dark.svg'))}" media="(prefers-color-scheme: dark)" />
              <img src="${escapeHtml(href(ctx, '/launchdir-badge-light.svg'))}" alt="PromptSpend — Featured on LaunchDir" width="185" height="40" loading="lazy" decoding="async" />
            </picture>
          </a>
          <a href="https://indiehunt.io/project/promptspend" target="_blank" rel="noopener noreferrer">
            <picture>
              <source srcset="${escapeHtml(href(ctx, '/indiehunt-badge-dark.svg'))}" media="(prefers-color-scheme: dark)" />
              <img src="${escapeHtml(href(ctx, '/indiehunt-badge-light.svg'))}" alt="Featured on IndieHunt" width="138" height="40" loading="lazy" decoding="async" />
            </picture>
          </a>
          <a href="https://openhunts.com" target="_blank" rel="noopener noreferrer">
            <img src="${escapeHtml(href(ctx, '/openhunts-club.webp'))}" alt="OpenHunts Club Member" width="185" height="40" loading="lazy" decoding="async" />
          </a>
          <a href="https://turbo0.com/item/promptspend" target="_blank" rel="noopener noreferrer">
            <picture>
              <source srcset="${escapeHtml(href(ctx, '/turbo0-badge-listed-dark.svg'))}" media="(prefers-color-scheme: dark)" />
              <img src="${escapeHtml(href(ctx, '/turbo0-badge-listed-light.svg'))}" alt="Listed on Turbo0" width="120" height="40" loading="lazy" decoding="async" />
            </picture>
          </a>
          <a href="https://serverdex.io/server/io-github-andrewavery7-promptspend" target="_blank" rel="noopener noreferrer">
            <picture>
              <source srcset="${escapeHtml(href(ctx, '/serverdex-badge-dark.svg'))}" media="(prefers-color-scheme: dark)" />
              <img src="${escapeHtml(href(ctx, '/serverdex-badge-light.svg'))}" alt="PromptSpend — listed on Serverdex" width="123" height="40" loading="lazy" decoding="async" />
            </picture>
          </a>
          <a href="https://buildlist.io" target="_blank" rel="noopener noreferrer">
            <picture>
              <source srcset="${escapeHtml(href(ctx, '/buildlist-badge-dark.svg'))}" media="(prefers-color-scheme: dark)" />
              <img src="${escapeHtml(href(ctx, '/buildlist-badge-light.svg'))}" alt="Featured on Buildlist" width="80" height="40" loading="lazy" decoding="async" />
            </picture>
          </a>
          <a href="https://evershipped.com/p/promptspend?utm_source=evershipped_badge&amp;utm_medium=badge&amp;utm_campaign=light&amp;utm_content=compact" target="_blank" rel="noopener noreferrer">
            <picture>
              <source srcset="${escapeHtml(href(ctx, '/evershipped-badge-dark.svg'))}" media="(prefers-color-scheme: dark)" />
              <img src="${escapeHtml(href(ctx, '/evershipped-badge-light.svg'))}" alt="PromptSpend on Evershipped" width="190" height="40" loading="lazy" decoding="async" />
            </picture>
          </a>
          <div class="footer__strips">
            <a href="https://mcpservers.org/servers/andrewavery7/promptspend" target="_blank" rel="noopener noreferrer">
              <img src="${escapeHtml(href(ctx, '/mcpservers-badge.svg'))}" alt="PromptSpend listed on mcpservers.org" width="228" height="28" loading="lazy" decoding="async" />
            </a>
            <a href="https://mcp.market/server/andrewavery7-promptspend" target="_blank" rel="noopener noreferrer">
              <img src="${escapeHtml(href(ctx, '/mcpmarket-badge.svg'))}" alt="PromptSpend graded A on MCP Market" width="182" height="28" loading="lazy" decoding="async" />
            </a>
            <a href="https://wellknown.network/agents/promptspend-mcp" target="_blank" rel="noopener noreferrer">
              <img src="https://wellknown.network/agents/promptspend-mcp/badge.svg" alt="PromptSpend MCP server status on Wellknown" width="274" height="28" referrerpolicy="no-referrer" loading="lazy" decoding="async" />
            </a>
            <a href="https://mcptry.com/servers/io.github.AndrewAvery7/promptspend" target="_blank" rel="noopener noreferrer">
              <img src="https://promptspend.dev/status/mcptry.svg" alt="PromptSpend MCP server status on mcptry" width="126" height="20" referrerpolicy="no-referrer" loading="lazy" decoding="async" />
            </a>
          </div>
        </div>
        <div class="footer__legal">
          <span>&copy; 2026 Crestwood Holdings Management LLC &middot; <a href="${escapeHtml(href(ctx, TERMS_PATH))}">Terms</a> &middot; <a href="${escapeHtml(href(ctx, PRIVACY_PATH))}">Privacy</a> &middot; open source under the MIT license &middot; no accounts, no ads</span>${footerStats(ctx)}
        </div>
      </div>
    </footer>`;
}

// ------------------------------------------------------------- shared blocks

function calculatorHref(ctx: RenderContext, modelIds: string[]): string {
  const query = encodeScenario({ ...DEFAULT_SCENARIO, modelIds });
  return `${href(ctx, '/')}?${query}`;
}

function calculatorLink(ctx: RenderContext, modelIds: string[], label: string): string {
  return `<p><a class="cta" href="${escapeHtml(calculatorHref(ctx, modelIds))}">${escapeHtml(label)}</a></p>`;
}

/**
 * The rate card. `pricing` is the model's rates in force on the page's date;
 * the four rates a promotion can move are marked when it has moved them.
 */
/** The batch line of a model's specification. A missing rate is said to be missing. */
function batchFact(model: Model): string {
  const offer = batchOffer(model.pricing);
  if (offer.state === 'none') return 'No batch discount, according to the vendor&rsquo;s own page';
  if (offer.state === 'unknown') return 'No batch rate on file';
  return `${offer.percentOff}% off both rates for non-interactive work${
    model.pricing.batchCachedInputDiscount === 1 ? '; no further discount assumed on cached input' : ''
  }`;
}

/** How many of a provider's models have a batch discount, and what is known of the rest. */
function batchCoverage(models: readonly Model[]): string {
  const names = (state: string) =>
    models.filter((model) => batchOffer(model.pricing).state === state).map((model) => model.displayName);
  const none = names('none');
  const offered = names('offered').length;
  const unknown = names('unknown').length;
  if (unknown === models.length) return 'We have no batch rate on file for any of them.';
  return [
    ...(offered > 0 ? [`${offered} of ${models.length} have a batch discount for work that can wait.`] : []),
    ...(none.length > 0
      ? [
          `${sentenceList(none)} ${none.length === 1 ? 'has' : 'have'} none, according to the vendor's own page.`,
        ]
      : []),
    ...(unknown > 0 ? [`We have no batch rate on file for the other ${unknown}.`] : []),
  ].join(' ');
}

function sentenceList(items: readonly string[]): string {
  return items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

function rateRows(model: Model, pricing: Pricing): string {
  const rows: string[] = [
    row('Input', pricing.input, 'Every token you send: prompt, history, documents.', 'input'),
    row(
      'Output',
      pricing.output,
      'Every token the model generates, including hidden reasoning tokens.',
      'output',
    ),
  ];
  if (pricing.cachedInput !== undefined) {
    rows.push(
      row(
        'Cached input',
        pricing.cachedInput,
        'Input served from the provider’s prompt cache.',
        'cachedInput',
      ),
    );
  } else if (pricing.noCachedInputPrice === true) {
    rows.push(`            <tr>
              <th scope="row">Cached input</th>
              <td class="num"><span class="muted">not published</span></td>
              <td class="num"><span class="muted">not published</span></td>
              <td class="muted">The vendor&rsquo;s price table shows no cached-input price for this model. Estimates count cached tokens at the full input rate.</td>
            </tr>`);
  }
  if (pricing.cacheWrite !== undefined) {
    rows.push(
      pricing.cacheWrite1h === undefined
        ? row(
            'Cache write',
            pricing.cacheWrite,
            'Charged once, to put a prefix into the cache.',
            'cacheWrite',
          )
        : row(
            'Cache write (5 minutes)',
            pricing.cacheWrite,
            'Charged once, to put a prefix into the cache for the default five minutes. Estimates use this rate.',
            'cacheWrite',
          ),
    );
  }
  if (pricing.cacheWrite1h !== undefined) {
    rows.push(
      row(
        'Cache write (1 hour)',
        pricing.cacheWrite1h,
        'The same write with a one-hour lifetime, for prompts reused less often than every five minutes.',
      ),
    );
  }
  if (pricing.cacheStoragePerMillionTokenHour !== undefined) {
    rows.push(
      row(
        'Cache storage / hour',
        pricing.cacheStoragePerMillionTokenHour,
        'Separate residency charge per 1M cached tokens; not included without a retention duration.',
      ),
    );
  }
  if (pricing.longContext !== undefined) {
    const tier = pricing.longContext;
    const past = tier.thresholdInclusive
      ? `from ${formatContext(tier.thresholdTokens)} tokens`
      : `above ${formatContext(tier.thresholdTokens)}`;
    rows.push(
      row(
        'Input ' + past,
        tier.input,
        'Requests past the threshold are billed <em>entirely</em> at this rate, not just the excess.',
      ),
      row('Output ' + past, tier.output, ''),
      ...(tier.cachedInput !== undefined ? [row('Cached input ' + past, tier.cachedInput, '')] : []),
    );
  }
  return rows.join('\n');

  function row(label: string, value: number, note: string, field?: RateField): string {
    // One marker per row, on the per-1M figure: the per-1K cell is the same
    // number in a different unit, and two markers would read as two facts.
    const marker = field ? promoIcon(model, pricing, field) : '';
    return `            <tr>
              <th scope="row">${escapeHtml(label)}</th>
              <td class="num rates__price">${escapeHtml(rateFigure(value))}${marker}</td>
              <td class="num rates__per1k">${escapeHtml(perThousand(value))}</td>
              <td class="muted rates__note">${note}</td>
            </tr>`;
  }
}

/**
 * The vendor's other published prices for the same tokens, and what is about to
 * change. Estimates use the standard rates above, so this says what they leave out.
 */
function otherWaysToPay(model: Model, pricing: Pricing): string {
  const options = pricing.rateOptions ?? [];
  const change = pricing.scheduled;
  const parts: string[] = [];
  if (pricing.ratesApply !== undefined) {
    parts.push(
      `        <p class="note"><strong>The rates above are ${escapeHtml(pricing.ratesApply.charAt(0).toLowerCase() + pricing.ratesApply.slice(1))}.</strong>${options
        .filter((option) => option.applies === 'all')
        .map((option) => {
          const rates = optionRates(pricing, option);
          return ` ${escapeHtml(option.label)}: ${escapeHtml(ratePhrase(rates.input!))} in / ${escapeHtml(ratePhrase(rates.output!))} out per 1M tokens. ${escapeHtml(option.when)}`;
        })
        .join('')} Estimates on this site use the rates above.</p>`,
    );
  }
  if (change !== undefined) {
    const moves = (
      [
        ['input', change.input],
        ['output', change.output],
        ['cached input', change.cachedInput],
        ['cache writes', change.cacheWrite],
      ] as const
    ).flatMap(([name, value]) =>
      value === undefined ? [] : [`${name} at ${ratePhrase(value)} per 1M tokens`],
    );
    parts.push(
      `        <p class="note">From ${escapeHtml(formatDay(change.from))} ${escapeHtml(model.displayName)} bills ${escapeHtml(sentenceList(moves))}. Figures for the next 12 months include it.</p>`,
    );
  }
  // Off-peak is already in the sentence above; a table would only repeat it.
  const listed = pricing.ratesApply === undefined ? options : options.filter((o) => o.applies !== 'all');
  if (listed.length > 0) {
    const value = (amount: number | undefined) =>
      amount === undefined ? '&mdash;' : escapeHtml(rateFigure(amount));
    parts.push(`        <h3>Other published rates</h3>
        <div class="card tablewrap" tabindex="0">
          <table>
            <caption class="unit cap">USD per 1M tokens, not used in estimates</caption>
            <thead><tr><th>Option</th><th class="num">Input</th><th class="num">Output</th><th class="num">Cached input</th><th class="num">Cache write</th><th>When it applies</th></tr></thead>
            <tbody>
${listed
  .map((option) => {
    const rates = optionRates(pricing, option);
    return `              <tr><th scope="row">${escapeHtml(option.label)}</th><td class="num">${value(rates.input)}</td><td class="num">${value(rates.output)}</td><td class="num">${value(rates.cachedInput)}</td><td class="num">${value(rates.cacheWrite)}</td><td class="muted">${escapeHtml(option.when)}</td></tr>`;
  })
  .join('\n')}
            </tbody>
          </table>
        </div>`);
  }
  return parts.join('\n');
}

// ------------------------------------------------------------------- Q&A

/** The visible questions and answers. The same strings go into the markup. */
export function faqSection(faqs: Faq[]): string {
  if (faqs.length === 0) return '';
  return `
        <h2 id="faq">Common questions</h2>
        <div class="faq">
${faqs
  .map(
    (faq) => `          <h3>${escapeHtml(faq.question)}</h3>
          <p>${escapeHtml(faq.answer)}</p>`,
  )
  .join('\n')}
        </div>
`;
}

/** The FAQPage node for the JSON-LD graph: empty when there is nothing to say. */
export function faqLd(faqs: Faq[]): unknown[] {
  if (faqs.length === 0) return [];
  return [
    {
      '@type': 'FAQPage',
      mainEntity: faqs.map((faq) => ({
        '@type': 'Question',
        name: writeDays(faq.question),
        acceptedAnswer: { '@type': 'Answer', text: writeDays(faq.answer) },
      })),
    },
  ];
}

// ------------------------------------------------------- price history

function historyValue(raw: string, unit: string): string {
  if (raw === '') return 'not recorded';
  if (unit === 'multiplier') return `×${raw}`;
  if (unit === 'tokens') return `${Number(raw).toLocaleString('en-US')} tokens`;
  if (unit === 'date') return raw;
  return rateFigure(Number(raw));
}

function historyRow(change: RateChange): string {
  const what =
    change.kind === 'price'
      ? 'The vendor changed the rate'
      : 'PromptSpend&rsquo;s own record was wrong; the vendor&rsquo;s rate did not move';
  return `            <tr>
              <td class="when">${escapeHtml(change.date)}</td>
              <th scope="row">${escapeHtml(RATE_LABEL[change.field] ?? change.field)}</th>
              <td class="num">${escapeHtml(historyValue(change.from, change.unit))}</td>
              <td class="num">${escapeHtml(historyValue(change.to, change.unit))}</td>
              <td class="muted">${what}</td>
            </tr>`;
}

/**
 * The model page's price history: a staircase chart when an input or output
 * rate has ever moved, the table of every change, and a plain sentence when
 * nothing has. Complete without scripts. Left out entirely when the context
 * carries no history, so a page is never made to say "unchanged" on no data.
 */
function priceHistorySection(page: ModelPage, ctx: RenderContext): string {
  if (!ctx.history) return '';
  const view = modelHistory(ctx.history, page.model.id);
  if (view.listedOn === null) return '';
  const name = page.model.displayName;
  const csv = `${ctx.siteUrl}/data/price-history.csv`;

  const began = `Tracking began on ${escapeHtml(ctx.history.firstDate)}, so anything the vendor did before then is not on record here.`;
  const lead =
    view.changes.length === 0
      ? `<p>PromptSpend has recorded ${escapeHtml(name)} since <strong>${escapeHtml(view.listedOn)}</strong>, and none of its rates has changed in that time. ${began}</p>`
      : `<p>PromptSpend has recorded ${escapeHtml(name)} since <strong>${escapeHtml(view.listedOn)}</strong>. ${began}</p>`;

  const chart = hasChartableMove(view)
    ? `        <figure class="card chart-card">
          ${priceChartSvg({
            modelName: name,
            from: view.listedOn,
            to: ctx.history.lastDate,
            series: view.series,
          })}
          <figcaption class="unit">USD per 1M tokens. Each line holds its value until the next published change.</figcaption>
        </figure>`
    : '';

  const table =
    view.changes.length === 0
      ? ''
      : `        <div class="card tablewrap" tabindex="0">
          <table>
            <caption class="unit cap">Every recorded change, oldest first. USD per 1M tokens unless stated.</caption>
            <thead><tr><th>Date</th><th>Rate</th><th class="num">Was</th><th class="num">Now</th><th>What happened</th></tr></thead>
            <tbody>
${view.changes.map(historyRow).join('\n')}
            </tbody>
          </table>
        </div>`;

  const delisted =
    view.delistedOn === null
      ? ''
      : `<p class="note">${escapeHtml(name)} left the catalog on ${escapeHtml(view.delistedOn)}.</p>`;

  return `
        <h2 id="price-history">Price history</h2>
        ${lead}
${chart}
${table}
        ${delisted}
        <p class="muted small">Every row, with the commit that published it, is in the <a href="${escapeHtml(csv)}">price-history dataset</a>; price news is also available as an <a href="${escapeHtml(href(ctx, '/feed.xml'))}">Atom feed</a>.</p>
${
  /* Someone reading a model's price history is the reader most likely to want
     the next change, so the way to hear about it sits here, not only in the
     footer. Left off a retired model: there is no next change to announce. */
  view.delistedOn === null
    ? `        <p>To hear when ${escapeHtml(name)} changes price, <a href="${escapeHtml(href(ctx, '/alerts/'))}">set up a free price alert</a>: email, browser notification, feed or a failing CI check, no account.</p>
`
    : ''
}`;
}

/** The latest vendor repricings across the catalog, linked to the models they concern. */
function recentChangesSection(set: PageSet, ctx: RenderContext): string {
  if (!ctx.history) return '';
  const byId = new Map(set.models.map((entry) => [entry.id, entry]));
  const moves = recentRepricings(ctx.history, 60)
    .filter((move) => byId.has(move.modelId))
    .slice(0, 10);
  const corrections = correctionCount(ctx.history);

  const rows = moves
    .map((move) => {
      const entry = byId.get(move.modelId)!;
      const change = (move.to - move.from) / move.from;
      const direction = change < 0 ? 'cut' : 'rise';
      return `            <tr>
              <td class="when r-note">${escapeHtml(move.date)}</td>
              <td class="r-name"><a href="${escapeHtml(href(ctx, entry.path))}">${escapeHtml(entry.model.displayName)}</a></td>
              <td class="r-sub">${escapeHtml(RATE_LABEL[move.field] ?? move.field)}</td>
              <td class="num r-was">${escapeHtml(rateFigure(move.from))}</td>
              <td class="num r-now">${escapeHtml(rateFigure(move.to))}</td>
              <td class="num r-main ${change < 0 ? 'save' : 'cost'}">${escapeHtml(`${change < 0 ? '−' : '+'}${formatPercent(Math.abs(change))}`)} <span class="unit">${direction}</span></td>
            </tr>`;
    })
    .join('\n');

  const table =
    moves.length === 0
      ? `<p class="muted">No vendor has changed a published rate since tracking began on ${escapeHtml(ctx.history.firstDate)}.</p>`
      : `<div class="card tablewrap" tabindex="0">
          <table class="rows">
            <caption class="unit cap">Vendor rate changes, newest first. USD per 1M tokens.</caption>
            <thead><tr><th>Date</th><th>Model</th><th>Rate</th><th class="num">Was</th><th class="num">Now</th><th class="num">Change</th></tr></thead>
            <tbody>
${rows}
            </tbody>
          </table>
        </div>`;

  const fixes =
    corrections > 0
      ? ` ${corrections} further ${corrections === 1 ? 'entry was' : 'entries were'} PromptSpend&rsquo;s alone, a mistake or its fix, which <a href="${escapeHtml(href(ctx, CHANGES_PATH))}">the price changes page</a> and the <a href="${escapeHtml(href(ctx, '/feed.xml'))}">feed</a> label separately.`
      : '';
  return `
        <h2 id="recent-changes">Recent price changes</h2>
        <p class="muted">Only moves the vendor made are listed.${fixes} Tracking began on ${escapeHtml(ctx.history.firstDate)}.</p>
        ${table}
`;
}

// -------------------------------------------------------------- model page

/**
 * A model's sourced benchmark figure, when `data/benchmarks.json` has one: the
 * same independent index the featured comparisons use, with its source and the
 * date it was read. Nothing is shown for a model without a row, rather than a
 * figure from memory.
 */
function modelBenchmark(page: ModelPage, ctx: RenderContext): string {
  const entry = ctx.benchmarks?.get(page.model.id);
  if (!entry || entry.score === null) return '';
  const name = escapeHtml(page.model.displayName);
  return `<h2>Independent benchmark</h2>
        <p>${name} scores ${escapeHtml(String(entry.score))}${escapeHtml(entry.unit)} on the ${escapeHtml(entry.benchmark)}, ${escapeHtml(entry.reportedBy)}. <a href="${escapeHtml(entry.url)}" rel="nofollow noopener">Source</a>, read ${escapeHtml(entry.readOn)}.</p>
        <p class="muted">One benchmark is a narrow view of quality; test on your own prompts before switching.</p>`;
}

/** The group badge after a specialized model's name in a table, or nothing. */
function specialtyBadgeHtml(model: Model): string {
  const info = specialtyInfo(model);
  return info
    ? ` <span class="spec-badge" data-specialty="${escapeHtml(info.id)}">${escapeHtml(info.label)}</span>`
    : '';
}

export function renderModelPage(page: ModelPage, ctx: RenderContext, freeTier?: FreeTierLink): string {
  const { model, effective } = page;
  const pending = pendingChangeOf(model);
  const check = priceCheck(model, effective, ctx.evidence);
  const faqs = modelFaq(page, { sourceLabel: sourceLabel(model), history: ctx.history });
  const crumbs: Crumb[] = [
    { label: 'PromptSpend', path: '/' },
    { label: 'Models', path: '/models/' },
    { label: model.displayName, path: null },
  ];

  const examples = page.examples
    .map(
      (example) => `        <div class="card">
          <h3>${escapeHtml(example.profile.label)}</h3>
          <p class="unit">${escapeHtml(example.profile.summary)}</p>
          <p class="big">${escapeHtml(formatMoney(example.perMonth))}<span class="unit"> / month</span></p>
          <p class="unit">${example.promo ? 'at the intro price, ' : ''}${BEFORE_DISCOUNTS}</p>
          ${cheaperWays(example, model, batchOffer(model.pricing).state)}
          <p class="unit">${escapeHtml(formatMoney(example.perConversation))} per conversation &middot; ${escapeHtml(formatMoney(example.perYear))} over the next 12 months</p>${
            example.promo
              ? `\n          <p class="note">Promotional price until ${escapeHtml(formatDay(example.promo.until))}; then ${escapeHtml(formatMoney(example.promo.perMonthAfter))} / month.</p>`
              : ''
          }
          <p class="muted small">${escapeHtml(example.profile.detail)}</p>
          ${example.warnings.map((warning) => `<p class="note">${escapeHtml(warning)}</p>`).join('')}
        </div>`,
    )
    .join('\n');

  const spec = page.specialty;
  const alternatives =
    page.alternatives.length === 0
      ? spec
        ? `<p class="muted">No other current ${escapeHtml(spec.label.toLowerCase())} model in the catalog is cheaper on a blended rate.</p>`
        : `<p class="muted">No current, non-stale model in the catalog is cheaper on a blended rate.</p>`
      : `<div class="card tablewrap" tabindex="0"><table class="rows">
          <thead><tr><th>Model</th><th class="num">Input</th><th class="num">Output</th><th class="num">Blended saving</th><th>Compare</th></tr></thead>
          <tbody>
${page.alternatives
  .map(
    (alt) => `            <tr>
              <td class="r-name"><a href="${escapeHtml(href(ctx, `/models/${alt.slug}/`))}">${escapeHtml(alt.model.displayName)}</a></td>
              <td class="num r-in">${rateCell(alt.model, alt.effective, 'input')}</td>
              <td class="num r-out">${rateCell(alt.model, alt.effective, 'output')}</td>
              <td class="num save r-main r-less">${escapeHtml(formatPercent(alt.saving))}</td>
              <td class="r-sub">${
                alt.comparisonPath
                  ? `<a href="${escapeHtml(href(ctx, alt.comparisonPath))}">side by side</a>`
                  : ''
              }</td>
            </tr>`,
  )
  .join('\n')}
          </tbody></table></div>`;

  const alternativesHeading = spec
    ? `Cheaper ${spec.label.toLowerCase()} models`
    : page.alternativesAreComparable
      ? 'Cheaper, and scored at least as capable'
      : 'Cheaper models in the catalog';
  const alternativesLede = spec
    ? `Only other ${escapeHtml(spec.label.toLowerCase())} models are listed here. A general-purpose model is never offered as a cheaper swap for a specialized one, or the other way round: they are sold for different work, often to different customers. Compared using current rates on a blend of 75% input and 25% output.`
    : page.alternatives.length === 0
      ? 'Compared using current rates on a blend of 75% input and 25% output.'
      : page.alternativesAreComparable
        ? `Every model below costs less on a blended rate and carries a capability score at least as high as ${escapeHtml(model.displayName)}&rsquo;s. The score is a rough estimate, not a benchmark — treat it as a shortlist, not a verdict.`
        : model.capabilityIndex === undefined
          ? `${escapeHtml(model.displayName)} has no capability score yet, so there is nothing to rank these against: they are simply the cheaper options, best-scored first. Check that a cheaper model can do the job before switching.`
          : `Nothing cheaper is scored as highly as ${escapeHtml(model.displayName)}, so these are simply the cheaper options, best-scored first. Trading down here is a real trade.`;

  const family = ctx.families?.get(page.id);
  const estimate = model.limitsEstimated ? ' (estimate)' : '';
  const specRows: [string, string][] = [
    ...(spec
      ? ([
          [
            'Specialized model',
            `<span class="spec-badge" data-specialty="${escapeHtml(spec.id)}">${escapeHtml(spec.label)}</span> ${escapeHtml(spec.note)}`,
          ],
          ['Who can use it', escapeHtml(spec.access)],
        ] as [string, string][])
      : []),
    ['Context window', `${formatContext(model.contextWindow)} tokens total${estimate}`],
    ...(model.maxInput
      ? ([['Maximum input', `${formatContext(model.maxInput)} tokens${estimate}`]] as [string, string][])
      : []),
    ...(model.limitsSource
      ? ([['Limits source', `<a href="${escapeHtml(model.limitsSource)}">Vendor documentation</a>`]] as [
          string,
          string,
        ][])
      : []),
    ...(model.maxOutput
      ? ([['Maximum output', `${formatContext(model.maxOutput)} tokens${estimate}`]] as [string, string][])
      : []),
    ...(model.limitsNote
      ? ([['About these limits', escapeHtml(model.limitsNote)]] as [string, string][])
      : []),
    [
      'Provider',
      `<a href="${escapeHtml(href(ctx, page.providerPath))}">${escapeHtml(page.providerName)}</a>`,
    ],
    ...(freeTier
      ? ([
          [
            'Free tier',
            `<a href="${escapeHtml(href(ctx, freeTier.path))}">${escapeHtml(VERDICT_LABEL[freeTier.verdict])}</a> &middot; ${escapeHtml(page.providerName)}&rsquo;s free-use terms, in its own words`,
          ],
        ] as [string, string][])
      : []),
    [
      'Status',
      model.status === 'current' ? 'Current' : model.status === 'legacy' ? 'Legacy' : 'Retired by its vendor',
    ],
    ...(model.releaseDate ? ([['Released', escapeHtml(model.releaseDate)]] as [string, string][]) : []),
    ['Reasoning model', model.capabilities.reasoning ? 'Yes' : 'No'],
    ['Vision', model.capabilities.vision ? 'Yes' : 'No'],
    [
      'Token counting',
      model.tokenizer.kind === 'tiktoken'
        ? `Exact, via <code>${escapeHtml(model.tokenizer.encoding)}</code>`
        : model.tokenizer.proseCharsPerToken && model.tokenizer.note
          ? escapeHtml(model.tokenizer.note)
          : `Estimated at ~${escapeHtml(String(model.tokenizer.charsPerToken))} characters per token${model.tokenizer.note ? ` (${escapeHtml(model.tokenizer.note)})` : ''}`,
    ],
    ['Batch API', batchFact(model)],
    ...(page.aliases.length > 0
      ? ([
          [
            'Also reachable as',
            page.aliases.map((alias) => `<code>${escapeHtml(alias.id)}</code>`).join(', '),
          ],
        ] as [string, string][])
      : []),
    ...(family
      ? ([
          [
            'Family',
            `<a href="${escapeHtml(href(ctx, family.path))}">${escapeHtml(family.name)} pricing, every model</a>`,
          ],
        ] as [string, string][])
      : []),
  ];

  const body = `      ${breadcrumbHtml(ctx, crumbs)}
      <main id="main">
        <h1>${escapeHtml(page.heading)}</h1>
        ${priceCard(page, check, calculatorHref(ctx, [model.id]))}
        <p class="model-line">
          <a href="${escapeHtml(href(ctx, page.providerPath))}">${escapeHtml(page.providerName)}</a> &middot;
          <code>${escapeHtml(model.id)}</code> &middot;
          ${escapeHtml(formatContext(model.contextWindow))} context${estimate}${
            page.rank
              ? ` &middot; ${page.rank.position === 1 ? 'the cheapest' : `${ordinal(page.rank.position)} cheapest`} of ${page.rank.total} current models`
              : ''
          }
        </p>
${
  spec
    ? `        <p class="spec-note"><span class="spec-badge" data-specialty="${escapeHtml(spec.id)}">${escapeHtml(spec.label)}</span> ${escapeHtml(spec.note)}${
        spec.twin
          ? ` See <a href="${escapeHtml(href(ctx, spec.twin.path))}">${escapeHtml(spec.twin.name)}</a>.`
          : ''
      } ${escapeHtml(spec.access)} <a href="${escapeHtml(spec.pricingUrl)}">OpenAI&rsquo;s Specialized models pricing</a>.</p>
`
    : ''
}
        ${pending ? `<p class="note"><strong>${escapeHtml(pending.label)}.</strong> ${escapeHtml(pending.detail)}</p>` : ''}
        ${model.provenance.needsReview && !pending ? `<p class="note">This row is flagged for review: ${escapeHtml(model.provenance.reviewNote ?? 'sources disagree')}. Check the vendor&rsquo;s own page before relying on it.</p>` : ''}

        <h2>What ${escapeHtml(model.displayName)} costs</h2>
        <div class="card tablewrap" tabindex="0">
          <table class="rates">
            <caption class="unit cap">USD per 1M tokens, standard tier, global endpoint</caption>
            <thead><tr><th>Rate</th><th class="num">Per 1M tokens</th><th class="num rates__per1k">Per 1K tokens</th><th>What it covers</th></tr></thead>
            <tbody>
${rateRows(model, effective)}
            </tbody>
          </table>
        </div>
${otherWaysToPay(model, effective)}
${whereToBuyHtml(model, page.providerName, ctx.hosts, new Date(ctx.generatedAt))}        <h2>What that means in practice</h2>
        <p class="muted">The same three workloads are costed on every model page, so these numbers are directly comparable across the catalog. The large figure is the bill at ${page.promotional ? 'today&rsquo;s promotional price' : 'the published price'}, ${BEFORE_DISCOUNTS}.${effective.cachedInput === undefined ? '' : ` ${escapeHtml(cachingBasis([effective]))}`}</p>
        <div class="grid">
${examples}
        </div>
        ${calculatorLink(ctx, [model.id], `Change the assumptions in the calculator`)}

        <h2>${escapeHtml(alternativesHeading)}</h2>
        <p class="muted">${alternativesLede}</p>
        ${alternatives}

        ${
          page.comparisons.length > 0
            ? `<h2>Head to head</h2>
        <ul class="links">
${page.comparisons.map((link) => `          <li><a href="${escapeHtml(href(ctx, link.path))}">${escapeHtml(link.label)}</a></li>`).join('\n')}
        </ul>`
            : ''
        }

        ${modelBenchmark(page, ctx)}

        <h2>Specification</h2>
        <div class="card tablewrap" tabindex="0">
          <table><tbody>
${specRows.map(([label, value]) => `            <tr><th scope="row">${escapeHtml(label)}</th><td>${value}</td></tr>`).join('\n')}
          </tbody></table>
        </div>

        ${priceHistorySection(page, ctx)}
        <h2 id="source">Where these numbers come from</h2>
        <div class="card">
          <p>
            ${isVendorChecked(model.provenance) ? 'Last checked against its source on' : 'Last seen in a feed, not checked on the vendor&rsquo;s own page, on'} <strong>${escapeHtml(model.provenance.lastVerified)}</strong>${
              page.lastChanged
                ? `, and the published rates last actually moved on <strong>${escapeHtml(page.lastChanged)}</strong>`
                : ''
            }. Source of record: <strong>${escapeHtml(sourceLabel(model))}</strong>.
          </p>
          ${
            model.provenance.verifiedUrl
              ? `<p><a href="${escapeHtml(model.provenance.verifiedUrl)}" rel="nofollow noopener">The vendor page we checked</a></p>`
              : page.provider?.pricingUrl
                ? `<p><a href="${escapeHtml(page.provider.pricingUrl)}" rel="nofollow noopener">${escapeHtml(page.providerName)}&rsquo;s own pricing page</a></p>`
                : ''
          }
          <p class="muted">
            Regional and data-residency premiums, priority tiers, server-side tool fees and negotiated
            discounts are not included. Prices change without notice; this page is rebuilt every time the
            catalog does.
          </p>
        </div>
${faqSection(faqs)}      </main>`;

  return layout(ctx, {
    pageType: 'model',
    path: page.path,
    title: page.title,
    description: page.description,
    graph: [
      breadcrumbLd(ctx, crumbs, page.path),
      ...faqLd(faqs),
      // The page itself, so it can carry a date: `dateModified` is not a
      // property of `Product` (Ahrefs, 2026-12-12: model pages had no
      // machine-readable date). The ledger date, never the build date.
      {
        '@type': 'WebPage',
        url: absolute(ctx, page.path),
        name: page.title,
        dateModified: page.lastmod,
        mainEntity: { '@id': productId(ctx, page.path) },
      },
      {
        '@type': 'Product',
        '@id': productId(ctx, page.path),
        name: model.displayName,
        description: page.description,
        category: 'Large language model API',
        url: absolute(ctx, page.path),
        image: productImage(ctx, page.path),
        brand: { '@type': 'Brand', name: page.providerName },
        offers: [
          offer('Input tokens', effective.input, ctx, page),
          offer('Output tokens', effective.output, ctx, page),
        ],
      },
    ],
    body,
  });
}

/**
 * The rate as an `Offer`, which is what lets the price appear in a product
 * snippet. Google supports this on pages that do not sell the thing — its own
 * guidance splits "product snippets" (editorial pages "where people can't
 * directly purchase the product") from "merchant listings" (pages "where
 * customers can purchase products from you"). These are the first kind.
 *
 * Note what is deliberately absent: `availability`. It read
 * `https://schema.org/InStock`, which is a claim to hold stock and sell it —
 * false in every particular. Nobody buys tokens here; the rate belongs to the
 * vendor and the page links to their page to prove it. It was also the loudest
 * signal telling Google to grade these as merchant listings, which is how a
 * catalog that sells nothing came to be asked for a shipping policy.
 */
/** The stable JSON-LD id of a model page's `Product`, so other pages can point at it. */
function productId(ctx: RenderContext, modelPath: string): string {
  return `${absolute(ctx, modelPath)}#product`;
}

/**
 * The page's own share card, else the site-wide one, as an absolute URL: the
 * same picture as `og:image`. Google's validator requires `image` on a
 * `Product` (Ahrefs, 2026-11-28: every model page failed for its absence).
 */
function productImage(ctx: RenderContext, path: string): string {
  const share = ctx.shareImages?.get(path);
  return absolute(ctx, share ? share.url : SITE_CARD_PATH);
}

function offer(name: string, dollarsPerMillion: number, ctx: RenderContext, page: ModelPage): unknown {
  return {
    '@type': 'Offer',
    name,
    url: absolute(ctx, page.path),
    price: dollarsPerMillion,
    priceCurrency: 'USD',
    priceSpecification: {
      '@type': 'UnitPriceSpecification',
      price: dollarsPerMillion,
      priceCurrency: 'USD',
      // `C62` is the UN/CEFACT code for "one" (a count), which Google requires
      // as `unitCode` on a reference quantity; `unitText` says what is counted.
      referenceQuantity: {
        '@type': 'QuantitativeValue',
        value: 1_000_000,
        unitCode: 'C62',
        unitText: 'tokens',
      },
    },
  };
}

function sourceLabel(model: Model): string {
  switch (model.provenance.source) {
    case 'vendor':
      return 'the vendor’s own published pricing';
    case 'litellm':
      return 'LiteLLM’s community-maintained price map';
    default:
      return 'OpenRouter’s published rates';
  }
}

function ordinal(value: number): string {
  const rest = value % 100;
  if (rest >= 11 && rest <= 13) return `${value}th`;
  switch (value % 10) {
    case 1:
      return `${value}st`;
    case 2:
      return `${value}nd`;
    case 3:
      return `${value}rd`;
    default:
      return `${value}th`;
  }
}

// ----------------------------------------------------------- provider page

/** The one-line pointer from a provider's pricing page to its free-tier page. */
export interface FreeTierLink {
  verdict: FreeTierRecord['verdict'];
  path: string;
}

/**
 * Whose page the rates in a provider's table were read from. A feed's price is
 * not the vendor's word for it, so those models are counted apart.
 */
function ratesReadFrom(page: ProviderPage): string {
  const name = escapeHtml(page.provider.name);
  const total = page.models.length;
  const checked = page.models.filter((entry) => isVendorChecked(entry.model.provenance)).length;
  const link = page.provider.pricingUrl
    ? ` (<a href="${escapeHtml(page.provider.pricingUrl)}" rel="nofollow noopener">linked here</a>)`
    : '';
  const dates = 'Each model&rsquo;s page says when its price was last found, and where.';
  if (checked === total)
    return `The input and output rates above were read from ${name}'s own pricing page${link}, which we re-read every morning. ${dates}`;
  if (checked === 0)
    return `The rates above come from a price feed and have not been confirmed on ${name}'s own pricing page${link}. ${dates}`;
  const rest = total - checked;
  return `The input and output rates of ${checked} of the ${total} models above were read from ${name}'s own pricing page${link}, which we re-read every morning. The other ${rest === 1 ? 'one comes' : `${rest} come`} from a price feed and ${rest === 1 ? 'has' : 'have'} not been confirmed there. ${dates}`;
}

/**
 * The sub-headed sections under a provider's rate table: the spread of its
 * prices, which discounts it offers, and its recorded price moves. Worked out
 * from the catalog and the price history, so each provider's text is its own.
 */
function providerDetail(page: ProviderPage, ctx: RenderContext): string {
  const current = page.models.filter((entry) => entry.model.status === 'current');
  if (current.length === 0) return '';
  const byOutput = [...current].sort((a, b) => a.effective.output - b.effective.output);
  const cheapest = byOutput[0]!;
  const dearest = byOutput[byOutput.length - 1]!;
  const name = page.provider.name;
  const spread =
    current.length === 1
      ? `${name} has one current model here, ${cheapest.model.displayName}, at ${ratePhrase(cheapest.effective.input)} per 1M input tokens and ${ratePhrase(cheapest.effective.output)} per 1M output tokens${untilPromoEnds(cheapest.model.pricing, cheapest.effective)}.`
      : `Output prices across ${name}'s ${current.length} current models run from ${ratePhrase(cheapest.effective.output)} per 1M tokens (${cheapest.model.displayName}${untilPromoEnds(cheapest.model.pricing, cheapest.effective)}) to ${ratePhrase(dearest.effective.output)} (${dearest.model.displayName}${untilPromoEnds(dearest.model.pricing, dearest.effective)})${cheapest.effective.output > 0 ? `, a ${(dearest.effective.output / cheapest.effective.output).toFixed(0)}x spread` : ''}. Picking the smallest model that does the job is usually the biggest saving available.`;

  const cached = current.filter((entry) => entry.effective.cachedInput !== undefined);
  const unpublished = current
    .filter((entry) => entry.model.pricing.noCachedInputPrice === true)
    .map((entry) => entry.model.displayName);
  const discounts =
    current.length === 1
      ? `${
          cached.length > 0
            ? `${cheapest.model.displayName} has a cached-input rate, ${Math.round((1 - cheapest.effective.cachedInput! / cheapest.effective.input) * 100)}% off its fresh input rate`
            : cheapest.model.pricing.noCachedInputPrice === true
              ? `${name} does not publish a cached-input price for ${cheapest.model.displayName}`
              : `We have no cached-input rate on file for ${cheapest.model.displayName}`
        }. ${batchSentence(cheapest.model)}`
      : `${cached.length} of ${current.length} current models have a cached-input rate on file${
          cached.length > 0
            ? `, from ${Math.round((1 - cached[0]!.effective.cachedInput! / cached[0]!.effective.input) * 100)}% off the fresh input rate on ${cached[0]!.model.displayName}`
            : ''
        }. ${unpublished.length > 0 ? `${name} does not publish a cached-input price for ${sentenceList(unpublished)}. ` : ''}${batchCoverage(current.map((entry) => entry.model))}`;

  let moves = '';
  if (ctx.history) {
    const lines = page.models.flatMap((entry) =>
      modelHistory(ctx.history!, entry.model.id)
        .changes.filter(
          (change) => change.kind === 'price' && (change.field === 'input' || change.field === 'output'),
        )
        .map((change) => ({ ...change, model: entry.model.displayName })),
    );
    lines.sort((a, b) => b.date.localeCompare(a.date));
    moves =
      lines.length === 0
        ? `<p>No vendor price change to any ${escapeHtml(name)} input or output rate is on record since tracking began. Corrections we made to our own readings are listed on the <a href="${escapeHtml(href(ctx, CHANGES_PATH))}">changes page</a>.</p>`
        : `<ul>
${lines
  .slice(0, 8)
  .map(
    (line) =>
      `          <li>${escapeHtml(`${line.date}: ${line.model} ${line.field} ${ratePhrase(Number(line.from))} to ${ratePhrase(Number(line.to))}`)}</li>`,
  )
  .join('\n')}
        </ul>`;
  }

  return `
        <h2>How ${escapeHtml(name)} prices its models</h2>
        <p>${escapeHtml(spread)}</p>

        <h2>Discounts: caching and batch</h2>
        <p>${escapeHtml(discounts)}</p>
${
  moves
    ? `
        <h2>Recorded price changes</h2>
        ${moves}
`
    : ''
}
        <h2>Where these prices come from</h2>
        <p>${ratesReadFrom(page)} A disputed figure is marked rather than hidden; see <a href="${escapeHtml(href(ctx, '/about/'))}">how PromptSpend checks prices</a>.</p>`;
}

/**
 * A provider's image models, in a table of their own under its text models:
 * priced per image, so never merged into the per-token table above it.
 */
function providerImagesTable(providerId: string, providerName: string, ctx: RenderContext): string {
  const rows = ctx.imagesByProvider?.get(providerId) ?? [];
  if (rows.length === 0) return '';
  return `        <h2 id="images">${escapeHtml(providerName)}&rsquo;s image models</h2>
        <div class="card tablewrap" tabindex="0">
          <table>
            <caption class="unit cap">USD per generated image, the lowest price each model lists</caption>
            <thead><tr><th>Model</th><th class="num">From, per image</th></tr></thead>
            <tbody>
${rows
  .map(
    (row) =>
      `              <tr><td><a href="${escapeHtml(href(ctx, row.path))}">${escapeHtml(row.name)}</a>${row.status === 'deprecated' ? ' <span class="pill">retired</span>' : ''}</td><td class="num">${escapeHtml(row.from)}</td></tr>`,
  )
  .join('\n')}
            </tbody>
          </table>
        </div>
        <p><a href="${escapeHtml(href(ctx, IMAGES_ROOT))}">Every image model&rsquo;s price</a></p>`;
}

/**
 * A provider's video models, in a table of their own: priced per second of
 * video, so never merged into the per-token or per-image tables above it.
 */
function providerVideoTable(providerId: string, providerName: string, ctx: RenderContext): string {
  const rows = ctx.videoByProvider?.get(providerId) ?? [];
  if (rows.length === 0) return '';
  return `        <h2 id="video">${escapeHtml(providerName)}&rsquo;s video models</h2>
        <div class="card tablewrap" tabindex="0">
          <table>
            <caption class="unit cap">USD per second of generated video, the lowest price each model lists</caption>
            <thead><tr><th>Model</th><th class="num">From, per second</th></tr></thead>
            <tbody>
${rows
  .map(
    (row) =>
      `              <tr><td><a href="${escapeHtml(href(ctx, row.path))}">${escapeHtml(row.name)}</a>${row.status === 'deprecated' ? ' <span class="pill">retired</span>' : ''}</td><td class="num">${escapeHtml(row.from)}</td></tr>`,
  )
  .join('\n')}
            </tbody>
          </table>
        </div>
        <p><a href="${escapeHtml(href(ctx, VIDEO_ROOT))}">Every video model&rsquo;s price</a></p>`;
}

/** Characters of a provider's name that fit a phone's second line with the rest of it. */
const LONG_PROVIDER_NAME = 13;

/** What the figures in a price list are, and what puts the rows in order. A
 *  phone hides the column headings, so this is all that explains them there. */
const priceListCaption = () =>
  `USD per 1M tokens, cheapest first by blended rate (75% input, 25% output). The monthly bill is a support chatbot: ${WORKLOAD_PROFILES[0]!.summary}, at today’s prices, ${BEFORE_DISCOUNTS}.`;

/** What a model can do beyond text, after its check date in a provider's list. */
function traits(model: Model): string {
  const names = [
    ...(model.capabilities.reasoning ? ['reasoning'] : []),
    ...(model.capabilities.vision ? ['vision'] : []),
  ];
  return names.length === 0 ? '' : ` <span class="traits">&middot; ${names.join(', ')}</span>`;
}

export function renderProviderPage(page: ProviderPage, ctx: RenderContext, freeTier?: FreeTierLink): string {
  const faqs = providerFaq(
    page,
    freeTier ? { verdict: freeTier.verdict, label: VERDICT_LABEL[freeTier.verdict] } : undefined,
  );
  const crumbs: Crumb[] = [
    { label: 'PromptSpend', path: '/' },
    { label: 'Providers', path: '/providers/' },
    { label: page.provider.name, path: null },
  ];

  const rows = page.models
    .map(
      (entry) => `            <tr>
              <td class="r-name"><a href="${escapeHtml(href(ctx, entry.path))}">${escapeHtml(entry.model.displayName)}</a>${specialtyBadgeHtml(entry.model)}${
                entry.model.status === 'current'
                  ? ''
                  : ` <span class="pill">${escapeHtml(statusPill(entry.model))}</span>`
              }</td>
              <td class="num r-in">${rateCell(entry.model, entry.effective, 'input')}</td>
              <td class="num r-out">${rateCell(entry.model, entry.effective, 'output')}</td>
              <td class="num r-sub r-context">${escapeHtml(formatContext(entry.model.contextWindow))}</td>
              <td class="num r-main r-month">${escapeHtml(formatMoney(entry.chatbotPerMonth))}</td>
              <td class="r-note">${promoTag(entry.model, entry.effective, ctx.generatedAt)}${checkedCell(priceCheck(entry.model, entry.effective, ctx.evidence), ctx.generatedAt, href(ctx, entry.path))}${traits(entry.model)}</td>
            </tr>`,
    )
    .join('\n');

  const body = `      ${breadcrumbHtml(ctx, crumbs)}
      <main id="main">
        <h1>${escapeHtml(page.heading)}</h1>
        <p class="lede">
          ${page.models.length} model${page.models.length === 1 ? '' : 's'} tracked &middot;
          headquartered in ${escapeHtml(page.provider.country)}
          ${page.provider.pricingUrl ? ` &middot; <a href="${escapeHtml(page.provider.pricingUrl)}" rel="nofollow noopener">official pricing</a>` : ''}
        </p>${
          freeTier
            ? `
        <p class="lede">Free tier: ${verdictBadge(freeTier.verdict)} &middot; <a href="${escapeHtml(href(ctx, freeTier.path))}">What ${escapeHtml(page.provider.name)} says about free use</a> &middot; <a href="${escapeHtml(href(ctx, FREE_TIERS_PATH))}">Compare every free LLM API</a></p>`
            : ''
        }
        <div class="card tablewrap" tabindex="0">
          <table class="rows">
            <caption class="unit cap">${escapeHtml(priceListCaption())}</caption>
            <thead><tr><th>Model</th><th class="num">Input</th><th class="num">Output</th><th class="num">Context</th><th class="num">Chatbot / month</th><th>Price checked, and features</th></tr></thead>
            <tbody>
${rows}
            </tbody>
          </table>
        </div>
        ${calculatorLink(
          ctx,
          page.models.slice(0, 4).map((entry) => entry.model.id),
          `Compare ${page.provider.name}’s models on your own workload`,
        )}
${providerImagesTable(page.id, page.provider.name, ctx)}
${providerVideoTable(page.id, page.provider.name, ctx)}
${providerDetail(page, ctx)}
${faqSection(faqs)}      </main>`;

  return layout(ctx, {
    pageType: 'provider',
    path: page.path,
    title: page.title,
    description: page.description,
    graph: [
      breadcrumbLd(ctx, crumbs, page.path),
      ...faqLd(faqs),
      {
        '@type': 'CollectionPage',
        name: page.heading,
        url: absolute(ctx, page.path),
        description: page.description,
        // When the content last changed, from the page ledger (never the build date).
        dateModified: page.lastmod,
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: page.models.length,
          itemListElement: page.models.map((entry, index) => ({
            '@type': 'ListItem',
            position: index + 1,
            name: entry.model.displayName,
            url: absolute(ctx, entry.path),
          })),
        },
      },
    ],
    body,
  });
}

// --------------------------------------------------------- comparison page

/**
 * The analysis below the tables. Every pair of current models gets the verdict,
 * which is computed from the same rows as the table above it; the rest is for
 * featured comparisons. See src/lib/seo/featured.ts and featured-pairs.ts.
 */
function featuredAnalysis(page: ComparisonPage, ctx: RenderContext): string {
  const { left, right, leftEffective: l, rightEffective: r } = page;
  const isFeatured = ctx.featured?.has(page.slug) === true;
  if (!isFeatured && (left.status !== 'current' || right.status !== 'current')) return '';
  const verdict = `
        <h2>Verdict by workload</h2>
        <ul>
${page.rows.map((row) => `          <li>${escapeHtml(workloadVerdict(row, left, right))}</li>`).join('\n')}
        </ul>
`;
  if (!isFeatured) return verdict;
  const cache = cacheBreakEvenSentence(left, right, l, r);

  const history = ctx.history
    ? pairHistory(ctx.history, [left, right])
        .map((entry) => {
          const since = entry.listedOn ? ` (tracked since ${entry.listedOn})` : '';
          const moves =
            entry.changes.length === 0
              ? `no change to its input or output rate on record${since}.`
              : entry.changes
                  .map(
                    (change) =>
                      `${change.date}: ${change.field} ${change.from ? `$${change.from}` : 'unrecorded'} to $${change.to}${change.kind === 'correction' ? ' (our correction, not a vendor change)' : ''}`,
                  )
                  .join('; ') + `${since}.`;
          return `          <li><strong>${escapeHtml(entry.model.displayName)}</strong>: ${escapeHtml(moves)}</li>`;
        })
        .join('\n')
    : '';

  const benchRows = [left, right]
    .map((model) => ({ model, entry: ctx.benchmarks?.get(model.id) }))
    .filter((item): item is { model: Model; entry: BenchmarkEntry } => item.entry?.score != null);
  const sameBenchmark =
    benchRows.length === 2 && benchRows[0]!.entry.benchmark === benchRows[1]!.entry.benchmark;
  const benchmark =
    benchRows.length === 0
      ? `<p class="muted">No benchmark figure from a citable source covers both models yet, so none is shown rather than one from memory.</p>`
      : `<ul>
${benchRows
  .map(
    ({ model, entry }) =>
      `          <li>${escapeHtml(model.displayName)}: ${escapeHtml(String(entry.score))}${escapeHtml(entry.unit)} on ${escapeHtml(entry.benchmark)}, ${escapeHtml(entry.reportedBy)}. <a href="${escapeHtml(entry.url)}" rel="nofollow noopener">Source</a>, read ${escapeHtml(entry.readOn)}.</li>`,
  )
  .join('\n')}
        </ul>
        <p class="muted">${sameBenchmark ? 'One benchmark is a narrow view of quality; test both on your own prompts.' : 'Only one side has a sourced figure on this benchmark, so it is shown for context, not as a head-to-head.'}</p>`;

  return `${verdict}
        <h2>Where the answer flips</h2>
        <p>${escapeHtml(mixBreakEvenSentence(left, right, l, r))}</p>
        ${cache ? `<p>${escapeHtml(cache)}</p>` : ''}

        ${
          history
            ? `<h2>Price history</h2>
        <ul>
${history}
        </ul>`
            : ''
        }

        <h2>Benchmark</h2>
        ${benchmark}
`;
}

export function renderComparisonPage(page: ComparisonPage, ctx: RenderContext): string {
  const faqs = comparisonFaq(page);
  const crumbs: Crumb[] = [
    { label: 'PromptSpend', path: '/' },
    { label: 'Comparisons', path: '/compare/' },
    { label: `${page.left.displayName} vs ${page.right.displayName}`, path: null },
  ];

  const spec = (label: string, left: string, right: string): string =>
    `            <tr><th scope="row">${escapeHtml(label)}</th><td class="num">${left}</td><td class="num">${right}</td></tr>`;

  const differences =
    page.differences.length > 0
      ? `<ul>
${page.differences.map((line) => `          <li>${escapeHtml(line)}</li>`).join('\n')}
          <li>${escapeHtml(page.batch)}</li>
        </ul>`
      : `<p>Beyond price there is little to choose: the two match on ${escapeHtml(sentenceList(page.shared))}. ${escapeHtml(page.batch)}</p>`;

  // Other comparisons that include either model: how a comparison is reached
  // from its siblings and not only from the index. Nothing is drawn when there
  // are none, rather than an empty heading.
  const moreComparisons =
    page.related.length === 0
      ? ''
      : `        <h2>More comparisons</h2>
        <p class="muted">Other head-to-heads that include ${escapeHtml(page.left.displayName)} or ${escapeHtml(page.right.displayName)}.</p>
        <ul class="links">
${page.related
  .map(
    (link) =>
      `          <li><a href="${escapeHtml(href(ctx, link.path))}">${escapeHtml(link.label)}</a></li>`,
  )
  .join('\n')}
        </ul>`;

  const body = `      ${breadcrumbHtml(ctx, crumbs)}
      <main id="main">
        <h1>${escapeHtml(page.heading)}</h1>
        ${verdictCard(page.headline.text)}
        ${pairCards(page, href(ctx, `/models/${page.leftSlug}/`), href(ctx, `/models/${page.rightSlug}/`))}
        <p class="actions"><a class="cta" href="${escapeHtml(calculatorHref(ctx, [page.left.id, page.right.id]))}">Run this on your own numbers</a></p>
        <p class="lede">${escapeHtml(page.leftProvider)} against ${escapeHtml(page.rightProvider)}, costed on the same three workloads: ${escapeHtml(sentenceList(WORKLOAD_PROFILES.map((profile) => `a ${profile.label.toLowerCase()}`)))}.</p>

        <h2>Monthly bill, side by side</h2>
        ${pairBills(page)}
${page.promoNotes.map((note) => `        <p class="note">${escapeHtml(note)}</p>\n`).join('')}${featuredAnalysis(page, ctx)}
        <h2>The rate cards</h2>
        <div class="card tablewrap" tabindex="0">
          <table>
            <thead><tr><th></th><th class="num">${escapeHtml(page.left.displayName)}</th><th class="num">${escapeHtml(page.right.displayName)}</th></tr></thead>
            <tbody>
${spec('Input, per 1M tokens', rateCell(page.left, page.leftEffective, 'input'), rateCell(page.right, page.rightEffective, 'input'))}
${spec('Output, per 1M tokens', rateCell(page.left, page.leftEffective, 'output'), rateCell(page.right, page.rightEffective, 'output'))}
${spec('Cached input', rateCell(page.left, page.leftEffective, 'cachedInput'), rateCell(page.right, page.rightEffective, 'cachedInput'))}
${spec('Context window', escapeHtml(formatContext(page.left.contextWindow)), escapeHtml(formatContext(page.right.contextWindow)))}
${spec('Maximum output', page.left.maxOutput ? escapeHtml(formatContext(page.left.maxOutput)) : '—', page.right.maxOutput ? escapeHtml(formatContext(page.right.maxOutput)) : '—')}
${spec('Reasoning model', page.left.capabilities.reasoning ? 'yes' : 'no', page.right.capabilities.reasoning ? 'yes' : 'no')}
${spec('Vision', page.left.capabilities.vision ? 'yes' : 'no', page.right.capabilities.vision ? 'yes' : 'no')}
            </tbody>
          </table>
        </div>

        <h2>Beyond the price</h2>
        ${differences}

        ${calculatorLink(ctx, [page.left.id, page.right.id], 'Run this comparison on your own numbers')}

        <p>
          Full detail: <a href="${escapeHtml(href(ctx, `/models/${page.leftSlug}/`))}">${escapeHtml(page.left.displayName)} pricing</a>
          &middot; <a href="${escapeHtml(href(ctx, `/models/${page.rightSlug}/`))}">${escapeHtml(page.right.displayName)} pricing</a>
        </p>
${moreComparisons}
${faqSection(faqs)}      </main>`;

  return layout(ctx, {
    pageType: 'comparison',
    path: page.path,
    title: page.title,
    description: page.description,
    graph: [
      breadcrumbLd(ctx, crumbs, page.path),
      ...faqLd(faqs),
      {
        '@type': 'WebPage',
        name: page.heading,
        url: absolute(ctx, page.path),
        description: page.description,
        dateModified: page.lastmod,
        // References, not copies: a bare `Product` here, with no price, is what
        // Search Console flagged ("Either offers, review, or aggregateRating
        // should be specified"). The full product, offers included, lives on
        // each model's own page under this same @id.
        about: [
          { '@id': productId(ctx, `/models/${page.leftSlug}/`) },
          { '@id': productId(ctx, `/models/${page.rightSlug}/`) },
        ],
      },
    ],
    body,
  });
}

/**
 * The page left at a comparison URL whose pair can no longer be built.
 *
 * `noindex`, kept out of the sitemap, and canonical to the best surviving page,
 * so it neither competes in search nor 404s for the people and links that still
 * arrive. A static host cannot send a real 301, and a meta refresh would strand
 * anyone who wanted to know why the comparison went.
 */
export function renderRetiredComparisonPage(page: RetiredComparisonPage, ctx: RenderContext): string {
  const crumbs: Crumb[] = [
    { label: 'PromptSpend', path: '/' },
    { label: 'Comparisons', path: '/compare/' },
    { label: page.heading, path: null },
  ];

  const links = [
    ...page.survivors,
    { path: '/compare/', label: 'Every current comparison' },
    { path: '/models/', label: 'Every model, by price' },
  ];

  const body = `      ${breadcrumbHtml(ctx, crumbs)}
      <main id="main">
        <h1>${escapeHtml(page.heading)}</h1>
        <p class="lede">
          This comparison has been retired: ${escapeHtml(page.leftName)} or ${escapeHtml(page.rightName)} is no
          longer in the catalog, so there are no current prices to set side by side.
        </p>
        <ul class="links">
${links.map((link) => `          <li><a href="${escapeHtml(href(ctx, link.path))}">${escapeHtml(link.label)}</a></li>`).join('\n')}
        </ul>
      </main>`;

  return layout(ctx, {
    pageType: 'comparison',
    path: page.path,
    canonicalPath: page.canonicalPath,
    robots: 'noindex, follow',
    title: page.title,
    description: page.description,
    graph: [breadcrumbLd(ctx, crumbs, page.path)],
    body,
  });
}

// ---------------------------------------------------------------- indexes

/** How many articles `latestArticlesHtml` lists. */
const LATEST_ARTICLES = 5;

/**
 * Links to the newest articles, for the index pages and the articles
 * themselves, so each new one is linked from pages crawlers already visit.
 *
 * On 2026-12-23 Search Console listed two articles as "Discovered, currently
 * not indexed" with no referring page: everything linked to `/writing/`, and
 * nothing else linked to an article. `exceptPath` leaves out the page itself.
 */
export function latestArticlesHtml(ctx: RenderContext, exceptPath?: string): string {
  const latest = [...(ctx.articles ?? [])]
    .filter((page) => page.path !== exceptPath)
    .sort((a, b) => b.publishedDate.localeCompare(a.publishedDate) || a.path.localeCompare(b.path))
    .slice(0, LATEST_ARTICLES);
  if (latest.length === 0) return '';
  const items = latest
    .map(
      (page) =>
        `            <li><a href="${escapeHtml(href(ctx, page.path))}">${escapeHtml(page.heading)}</a></li>`,
    )
    .join('\n');
  return `        <section aria-labelledby="latest-articles">
          <h2 id="latest-articles">Latest articles</h2>
          <ul class="links">
${items}
          </ul>
        </section>
`;
}

/** The newest models' price pages and main comparisons, above the full table. */
function newestModelsSection(newest: readonly NewestModel[], ctx: RenderContext): string {
  if (newest.length === 0) return '';
  const items = newest
    .map((model) => {
      const comparison = model.comparison
        ? ` Compare: <a href="${escapeHtml(href(ctx, model.comparison.path))}">${escapeHtml(model.comparison.label)}</a>.`
        : '';
      return `          <li><a href="${escapeHtml(href(ctx, model.path))}">${escapeHtml(model.name)} pricing</a>: ${escapeHtml(rateFigure(model.input))} in, ${escapeHtml(rateFigure(model.output))} out per 1M tokens${escapeHtml(model.until ?? '')}, added ${dateTag(model.added)}.${comparison}</li>`;
    })
    .join('\n');
  return `        <h2>Newest models</h2>
        <p class="unit">New flagships first, then the latest additions.</p>
        <ul class="plain">
${items}
        </ul>
        <h2>Every model by price</h2>
`;
}

export function renderModelsIndex(
  set: PageSet,
  ctx: RenderContext,
  newest: readonly NewestModel[] = [],
): string {
  const page: IndexPage = set.modelsIndex;
  const crumbs: Crumb[] = [
    { label: 'PromptSpend', path: '/' },
    { label: 'Models', path: null },
  ];

  // By blended rate, every row — not by `rank`, which is null for anything not
  // current and would have quietly dumped the legacy models at the bottom in id
  // order. A table that claims to be sorted by price has to be.
  const ordered = [...set.models].sort(
    // Equal rates by the bill beside them, or $241 prints above $201. Rounded,
    // because two sums that both come to 0.1 can differ in the last bit.
    (a, b) =>
      Number((blendedPricing(a.effective) - blendedPricing(b.effective)).toFixed(9)) ||
      (a.examples[0]?.perMonth ?? 0) - (b.examples[0]?.perMonth ?? 0) ||
      a.id.localeCompare(b.id),
  );

  const rows = ordered
    .map(
      (entry) => `            <tr${entry.providerName.length > LONG_PROVIDER_NAME ? ' class="r-tight"' : ''}>
              <td class="r-name"><a href="${escapeHtml(href(ctx, entry.path))}">${escapeHtml(entry.model.displayName)}</a>${specialtyBadgeHtml(entry.model)}${
                entry.model.status === 'current'
                  ? ''
                  : ` <span class="pill">${escapeHtml(statusPill(entry.model))}</span>`
              }</td>
              <td class="r-sub"><a href="${escapeHtml(href(ctx, entry.providerPath))}">${escapeHtml(entry.providerName)}</a></td>
              <td class="num r-in">${rateCell(entry.model, entry.effective, 'input')}</td>
              <td class="num r-out">${rateCell(entry.model, entry.effective, 'output')}</td>
              <td class="num r-sub2 r-context">${escapeHtml(formatContext(entry.model.contextWindow))}</td>
              <td class="num r-main r-month">${escapeHtml(formatMoney(entry.examples[0]?.perMonth ?? 0))}</td>
              <td class="r-note">${promoTag(entry.model, entry.effective, ctx.generatedAt)}${checkedCell(priceCheck(entry.model, entry.effective, ctx.evidence), ctx.generatedAt, href(ctx, entry.path))}</td>
            </tr>`,
    )
    .join('\n');

  const body = `      ${breadcrumbHtml(ctx, crumbs)}
      <main id="main">
        <h1>${escapeHtml(page.heading)}</h1>
        <p class="lede">
          ${set.models.length} models from ${set.providers.length} providers, cheapest first on a blended rate
          (75% input, 25% output). The monthly bill is what a support chatbot handling 2,500 six-turn
          conversations a day would cost on each — the same workload, every row.
        </p>
${newestModelsSection(newest, ctx)}        ${longList(
    `<div class="card tablewrap" tabindex="0">
          <table class="rows">
            <caption class="unit cap">${escapeHtml(priceListCaption())}</caption>
            <thead><tr><th>Model</th><th>Provider</th><th class="num">Input</th><th class="num">Output</th><th class="num">Context</th><th class="num">Chatbot / month</th><th>Price checked</th></tr></thead>
            <tbody>
${rows}
            </tbody>
          </table>
        </div>`,
    ordered.length,
    'models',
  )}
        ${recentChangesSection(set, ctx)}
        ${calculatorLink(ctx, [], 'Price your own workload')}
${latestArticlesHtml(ctx)}      </main>`;

  return layout(ctx, {
    pageType: 'hub',
    path: page.path,
    title: page.title,
    description: page.description,
    graph: [
      breadcrumbLd(ctx, crumbs, page.path),
      {
        '@type': 'CollectionPage',
        name: page.heading,
        url: absolute(ctx, page.path),
        description: page.description,
        // When the content last changed, from the page ledger (never the build date).
        dateModified: page.lastmod,
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: ordered.length,
          itemListElement: ordered.map((entry, index) => ({
            '@type': 'ListItem',
            position: index + 1,
            name: entry.model.displayName,
            url: absolute(ctx, entry.path),
          })),
        },
      },
    ],
    body,
  });
}

function freeTierCell(ctx: RenderContext, link: FreeTierLink | undefined): string {
  if (!link) return '<span class="muted">—</span>';
  return `<a href="${escapeHtml(href(ctx, link.path))}">${escapeHtml(VERDICT_LABEL[link.verdict])}</a>`;
}

export function renderProvidersIndex(
  set: PageSet,
  ctx: RenderContext,
  freeTiers?: ReadonlyMap<string, FreeTierLink>,
): string {
  const page = set.providersIndex;
  const crumbs: Crumb[] = [
    { label: 'PromptSpend', path: '/' },
    { label: 'Providers', path: null },
  ];

  const rows = set.providers
    .map(
      (entry) => `            <tr>
              <td class="r-name"><a href="${escapeHtml(href(ctx, entry.path))}">${escapeHtml(entry.provider.name)}</a></td>
              <td class="r-sub">${escapeHtml(entry.provider.country)}</td>
              <td class="num r-main r-models">${entry.models.length}</td>
              <td class="r-note r-cheapest">${entry.cheapest ? escapeHtml(entry.cheapest.displayName) : '—'}</td>
              <td class="num r-in r-only">${entry.models[0] ? rateCell(entry.models[0].model, entry.models[0].effective, 'input') : '—'}</td>${
                freeTiers
                  ? `
              <td class="r-note2">${freeTierCell(ctx, freeTiers.get(entry.id))}</td>`
                  : ''
              }
            </tr>`,
    )
    .join('\n');

  const body = `      ${breadcrumbHtml(ctx, crumbs)}
      <main id="main">
        <h1>${escapeHtml(page.heading)}</h1>
        <p class="lede">${set.providers.length} providers tracked. &ldquo;Cheapest model&rdquo; is by blended rate, not by input price alone — a model with cheap input and expensive output is not a cheap model.</p>
        <div class="card tablewrap" tabindex="0">
          <table class="rows">
            <thead><tr><th>Provider</th><th>Country</th><th class="num">Models</th><th>Cheapest model</th><th class="num">Its input rate</th>${freeTiers ? '<th>Free tier</th>' : ''}</tr></thead>
            <tbody>
${rows}
            </tbody>
          </table>
        </div>
${latestArticlesHtml(ctx)}      </main>`;

  return layout(ctx, {
    pageType: 'hub',
    path: page.path,
    title: page.title,
    description: page.description,
    graph: [
      breadcrumbLd(ctx, crumbs, page.path),
      {
        '@type': 'CollectionPage',
        name: page.heading,
        url: absolute(ctx, page.path),
        description: page.description,
        // When the content last changed, from the page ledger (never the build date).
        dateModified: page.lastmod,
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: set.providers.length,
          itemListElement: set.providers.map((entry, index) => ({
            '@type': 'ListItem',
            position: index + 1,
            name: entry.provider.name,
            url: absolute(ctx, entry.path),
          })),
        },
      },
    ],
    body,
  });
}

export function renderComparisonsIndex(set: PageSet, ctx: RenderContext): string {
  const page = set.comparisonsIndex;
  const crumbs: Crumb[] = [
    { label: 'PromptSpend', path: '/' },
    { label: 'Comparisons', path: null },
  ];

  const items = set.comparisons
    .map(
      (entry) =>
        `          <li><a href="${escapeHtml(href(ctx, entry.path))}">${escapeHtml(entry.left.displayName)} vs ${escapeHtml(entry.right.displayName)}</a> <span class="unit">${escapeHtml(entry.leftProvider)} &middot; ${escapeHtml(entry.rightProvider)}</span></li>`,
    )
    .join('\n');

  const body = `      ${breadcrumbHtml(ctx, crumbs)}
      <main id="main">
        <h1>${escapeHtml(page.heading)}</h1>
        <p class="lede">
          ${set.comparisons.length} comparisons. A pair is added only for models from <em>different</em> providers
          within 3&times; of each other on price — a $0.14 model against a $75 one is not a decision anybody is
          weighing. Once published, a comparison stays, so a few pairs may since have drifted further apart.
        </p>
        <ul class="links">
${items}
        </ul>
${latestArticlesHtml(ctx)}      </main>`;

  return layout(ctx, {
    pageType: 'hub',
    path: page.path,
    title: page.title,
    description: page.description,
    graph: [
      breadcrumbLd(ctx, crumbs, page.path),
      {
        '@type': 'CollectionPage',
        name: page.heading,
        url: absolute(ctx, page.path),
        description: page.description,
        // When the content last changed, from the page ledger (never the build date).
        dateModified: page.lastmod,
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: set.comparisons.length,
          itemListElement: set.comparisons.map((entry, index) => ({
            '@type': 'ListItem',
            position: index + 1,
            name: `${entry.left.displayName} vs ${entry.right.displayName}`,
            url: absolute(ctx, entry.path),
          })),
        },
      },
    ],
    body,
  });
}

// ------------------------------------------------------------ writing page

/**
 * A prose page — the calculator's pages so far are all catalog-driven, this
 * is the one kind that isn't. `bodyHtml` arrives pre-rendered (see
 * `../seo/prose.ts`) rather than being built here, so this stays a thin,
 * consistent wrapper: same `layout()`, same breadcrumb and CSP handling as
 * every other page, none of the markdown-to-HTML concern mixed in.
 */
/** A picture an article names for itself: its cover, a site path under `/writing/`. */
export interface ArticleImage {
  url: string;
  width: number;
  height: number;
  alt: string;
  /** An 800-pixel WebP copy for showing on our own pages; sharing keeps the PNG. */
  small?: string;
}

/** An article's type, shown as a colored label on the Articles page. */
export type ArticleCategory = 'report' | 'cost-guide' | 'pricing' | 'how-to';

export const ARTICLE_CATEGORY_LABELS: Readonly<Record<ArticleCategory, string>> = {
  report: 'Monthly price report',
  'cost-guide': 'Cost guide',
  pricing: 'How pricing works',
  'how-to': 'How-to',
};

export interface WritingPage {
  path: string;
  title: string;
  description: string;
  heading: string;
  /** ISO date (`YYYY-MM-DD`) the article was published. */
  publishedDate: string;
  /** ISO date of the last revision, when the article was changed after publication. */
  updatedDate?: string;
  /**
   * The article's cover: its share picture (`og:image`) and the `image` Google
   * asks for before it shows an article as a rich result. Without one the page
   * falls back to the site-wide card for both.
   */
  image?: ArticleImage;
  /** The article's type, for its label on the Articles page. */
  category?: ArticleCategory;
  bodyHtml: string;
}

/** The site-wide card as an Article `image` when an article names no cover. */
const SITE_CARD_IMAGE = { url: SITE_CARD_PATH, width: 1280, height: 640 };

/**
 * An article's day as a full timestamp: midnight in U.S. Central time, where
 * the articles are published. Google's Rich Results Test flags a bare day as an
 * invalid datetime with no time zone, and LinkedIn reads one as midnight UTC,
 * which shows American readers the day before.
 */
export function centralMidnight(day: string): string {
  const zone = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', timeZoneName: 'longOffset' })
    .formatToParts(new Date(`${day}T06:00:00Z`))
    .find((part) => part.type === 'timeZoneName')?.value;
  return `${day}T00:00:00${(zone ?? 'GMT-06:00').replace('GMT', '')}`;
}

export function renderWritingPage(page: WritingPage, ctx: RenderContext): string {
  const crumbs: Crumb[] = [
    { label: 'PromptSpend', path: '/' },
    { label: NAV_LABELS.articles, path: WRITING_INDEX_PATH },
    { label: page.heading, path: null },
  ];

  const body = `      ${breadcrumbHtml(ctx, crumbs)}
      <main id="main">
        <article>
          <h1>${escapeHtml(page.heading)}</h1>
          <p class="lede">Published ${escapeHtml(page.publishedDate)}</p>
${page.bodyHtml}
          <p class="muted small">Prices move. <a href="${escapeHtml(href(ctx, '/alerts/'))}">Free price alerts</a> tell you when a model you use changes price; every recorded change is on <a href="${escapeHtml(href(ctx, CHANGES_PATH))}">the price changes page</a>.</p>
        </article>
${latestArticlesHtml(ctx, page.path)}      </main>`;

  // The same picture `layout` puts in og:image: the cover, else the page's own card.
  const card = ctx.shareImages?.get(page.path);
  const picture = page.image ?? (card ? { url: card.url, width: 1200, height: 630 } : SITE_CARD_IMAGE);
  return layout(ctx, {
    pageType: 'article',
    path: page.path,
    title: page.title,
    description: page.description,
    ogType: 'article',
    publishedTime: centralMidnight(page.publishedDate),
    ...(page.updatedDate ? { modifiedTime: centralMidnight(page.updatedDate) } : {}),
    ...(page.image ? { ogImage: page.image } : {}),
    graph: [
      breadcrumbLd(ctx, crumbs, page.path),
      {
        '@type': 'Article',
        headline: page.heading,
        description: page.description,
        url: absolute(ctx, page.path),
        mainEntityOfPage: absolute(ctx, page.path),
        image: {
          '@type': 'ImageObject',
          url: absolute(ctx, picture.url),
          width: picture.width,
          height: picture.height,
        },
        datePublished: centralMidnight(page.publishedDate),
        dateModified: centralMidnight(page.updatedDate ?? page.publishedDate),
        author: { '@type': 'Organization', name: 'PromptSpend', url: absolute(ctx, '/') },
        publisher: {
          '@type': 'Organization',
          name: 'PromptSpend',
          url: absolute(ctx, '/'),
          logo: { '@type': 'ImageObject', url: absolute(ctx, '/icon-512.png'), width: 512, height: 512 },
        },
      },
    ],
    body,
  });
}

// ------------------------------------------------------------ writing index

/** Where the articles are listed. */
export const WRITING_INDEX_PATH = '/writing/';

/**
 * The page that lists every article and report, newest first.
 *
 * Until it existed the articles had no inbound link at all and this address
 * answered "not found". A page nobody links to is a page a crawler is given no
 * reason to value, and the monthly price reports are among the best things on
 * the site.
 */
export function renderWritingIndex(pages: readonly WritingPage[], ctx: RenderContext): string {
  const crumbs: Crumb[] = [
    { label: 'PromptSpend', path: '/' },
    { label: NAV_LABELS.articles, path: null },
  ];
  const newestFirst = [...pages].sort(
    (a, b) => b.publishedDate.localeCompare(a.publishedDate) || a.path.localeCompare(b.path),
  );
  // The newest article leads as a feature, with its cover; every other one is a
  // row with its date, type label, title, summary and a "Read" cue. Chosen by
  // Andrew on 2026-12-21 over a card grid and a grouped layout: a plain list of
  // underlined links looked flat.
  const [latest, ...rest] = newestFirst;
  const dateLabel = (iso: string): string =>
    new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    });
  const chip = (page: WritingPage): string =>
    page.category
      ? `<span class="art-chip" data-category="${page.category}">${escapeHtml(ARTICLE_CATEGORY_LABELS[page.category])}</span>`
      : '';
  const feature = latest
    ? `        <a class="art-feature" href="${escapeHtml(href(ctx, latest.path))}">
          ${
            latest.image
              ? `<img src="${escapeHtml(href(ctx, latest.image.small ?? latest.image.url))}" alt="${escapeHtml(latest.image.alt)}" width="${latest.image.width}" height="${latest.image.height}" fetchpriority="high" />`
              : ''
          }
          <div class="art-feature__text">
            <div class="art-meta">${chip(latest)}<span class="art-date">Latest &middot; <time datetime="${escapeHtml(latest.publishedDate)}">${escapeHtml(dateLabel(latest.publishedDate))}</time></span></div>
            <h2>${escapeHtml(latest.heading)}</h2>
            <p>${escapeHtml(latest.description)}</p>
            <span class="art-go">Read the article &rarr;</span>
          </div>
        </a>`
    : '';
  const items = rest
    .map(
      (page) =>
        `          <li><a class="art-row" href="${escapeHtml(href(ctx, page.path))}"><time class="art-date" datetime="${escapeHtml(page.publishedDate)}">${escapeHtml(dateLabel(page.publishedDate))}</time><span class="art-row__text">${chip(page)}<span class="art-row__title">${escapeHtml(page.heading)}</span><span class="art-row__desc">${escapeHtml(page.description)}</span></span><span class="art-go" aria-hidden="true">Read &rarr;</span></a></li>`,
    )
    .join('\n');

  const body = `      ${breadcrumbHtml(ctx, crumbs)}
      <main id="main">
        <h1>Articles</h1>
        <p class="lede">
          The monthly price-movement reports and notes on how LLM API costs are really counted. Every figure
          names the vendor page it came from and the date it was checked.
        </p>
${feature}
        <ul class="art-list">
${items}
        </ul>
        <p>The same price changes as they happen: <a href="${escapeHtml(href(ctx, '/feed.xml'))}">the Atom feed</a>.</p>
      </main>`;

  const description =
    'Monthly LLM price-movement reports and notes on how AI API costs are really counted, each figure with its source and the date it was checked.';
  return layout(ctx, {
    pageType: 'hub',
    path: WRITING_INDEX_PATH,
    title: 'Articles: LLM price reports and notes on what AI really costs',
    description,
    graph: [
      breadcrumbLd(ctx, crumbs, WRITING_INDEX_PATH),
      {
        '@type': 'CollectionPage',
        name: 'Articles',
        url: absolute(ctx, WRITING_INDEX_PATH),
        description,
      },
      {
        '@type': 'ItemList',
        itemListElement: newestFirst.map((page, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          name: page.heading,
          url: absolute(ctx, page.path),
        })),
      },
    ],
    body,
  });
}

// ---------------------------------------------------------------- not found

/**
 * The page GitHub Pages serves for any address that does not exist.
 *
 * Until now that was GitHub's own "page not found", which says nothing about
 * this site and offers nobody a next step. This one is `noindex`, links to the
 * places people are usually looking for, and is built from the same layout as
 * every other page, so it keeps the header and footer.
 */
export function renderNotFoundPage(ctx: RenderContext): string {
  const link = (path: string, label: string): string =>
    `          <li><a href="${escapeHtml(href(ctx, path))}">${escapeHtml(label)}</a></li>`;
  const body = `      <main id="main">
        <h1>That page is not here</h1>
        <p class="lede">The address may be old or mistyped. These are the places most people are looking for.</p>
        <ul class="links">
${[
  link('/', 'The cost calculator'),
  link('/models/', 'Every model, by price'),
  link('/providers/', 'Prices by provider'),
  link('/compare/', 'Head-to-head comparisons'),
  link(FREE_TIERS_PATH, 'Free API tiers, compared'),
  link(WRITING_INDEX_PATH, 'Writing and the monthly price reports'),
].join('\n')}
        </ul>
        <p>If a link on this site brought you here, please tell <!--email_off--><a href="mailto:info@promptspend.com">info@promptspend.com</a><!--/email_off-->.</p>
      </main>`;

  return layout(ctx, {
    pageType: 'not-found',
    path: NOT_FOUND_PATH,
    title: 'Page not found | PromptSpend',
    description:
      'That address is not on PromptSpend. Start from the model prices, the providers, the comparisons or the writing.',
    graph: [{ '@type': 'WebPage', name: 'Page not found', url: absolute(ctx, NOT_FOUND_PATH) }],
    robots: 'noindex, follow',
    body,
  });
}

/** The file GitHub Pages serves for a missing address, at the site root. */
export const NOT_FOUND_PATH = '/404.html';

// ------------------------------------------------------------- what changed

export const CHANGES_PATH = '/changes/';

function changeCell(value: string, unit: string): string {
  return escapeHtml(historyValue(value, unit));
}

function changesTable(
  ctx: RenderContext,
  input: ChangesPageInput,
  rows: ChangeRow[],
  caption: string,
  withPercent: boolean,
): string {
  const link = (row: ChangeRow): string => {
    const path = input.modelPaths[row.modelId];
    return path
      ? `<a href="${escapeHtml(href(ctx, path))}">${escapeHtml(row.modelName)}</a>`
      : escapeHtml(row.modelName);
  };
  const body = rows
    .map((row) => {
      const percent =
        row.change === null
          ? '<td class="num r-main"></td>'
          : `<td class="num r-main ${row.change < 0 ? 'save' : 'cost'}">${escapeHtml(`${row.change < 0 ? '−' : '+'}${formatPercent(Math.abs(row.change))}`)} <span class="unit">${row.change < 0 ? 'cut' : 'rise'}</span></td>`;
      return `              <tr>
                <td class="r-name">${link(row)}</td>
                <td class="r-sub">${escapeHtml(RATE_LABEL[row.field] ?? row.field)}</td>
                <td class="num r-was">${changeCell(row.from, row.unit)}</td>
                <td class="num r-now">${changeCell(row.to, row.unit)}</td>${withPercent ? `\n                ${percent}` : ''}
              </tr>`;
    })
    .join('\n');
  return `          <div class="card tablewrap" tabindex="0">
            <table class="rows">
              <caption class="unit cap">${escapeHtml(caption)}</caption>
              <thead><tr><th>Model</th><th>Rate</th><th class="num">Was</th><th class="num">Now</th>${withPercent ? '<th class="num">Change</th>' : ''}</tr></thead>
              <tbody>
${body}
              </tbody>
            </table>
          </div>`;
}

/** Image and video prices: the same table, with each row's unit in its Rate cell. */
function mediaChangesTable(
  ctx: RenderContext,
  rows: ChangesDay['repricedMedia'],
  caption: string,
  withPercent: boolean,
): string {
  const body = rows
    .map((row) => {
      const percent =
        row.change === null
          ? '<td class="num r-main"></td>'
          : `<td class="num r-main ${row.change < 0 ? 'save' : 'cost'}">${escapeHtml(`${row.change < 0 ? '−' : '+'}${formatPercent(Math.abs(row.change))}`)} <span class="unit">${row.change < 0 ? 'cut' : 'rise'}</span></td>`;
      return `              <tr>
                <td class="r-name">${mediaLink(ctx, row)}</td>
                <td class="r-sub">${escapeHtml(row.rate)}</td>
                <td class="num r-was">${escapeHtml(row.fromText)}</td>
                <td class="num r-now">${escapeHtml(row.toText)}</td>${withPercent ? `\n                ${percent}` : ''}
              </tr>`;
    })
    .join('\n');
  return `          <div class="card tablewrap" tabindex="0">
            <table class="rows">
              <caption class="unit cap">${escapeHtml(caption)}</caption>
              <thead><tr><th>Model</th><th>Price</th><th class="num">Was</th><th class="num">Now</th>${withPercent ? '<th class="num">Change</th>' : ''}</tr></thead>
              <tbody>
${body}
              </tbody>
            </table>
          </div>`;
}

/** "Image and video prices have changed 3 times and 1 model was retired or removed.", or nothing yet. */
function mediaNews(t: ChangesPageInput['totals']): string {
  const parts: string[] = [];
  if (t.repricedMedia > 0)
    parts.push(
      `image and video prices have changed ${t.repricedMedia} ${t.repricedMedia === 1 ? 'time' : 'times'}`,
    );
  if (t.removedMedia > 0)
    parts.push(
      `${t.removedMedia} image or video ${t.removedMedia === 1 ? 'model was' : 'models were'} retired or removed`,
    );
  return parts.length > 0 ? ` Since those sections opened, ${parts.join(' and ')}.` : '';
}

function mediaLink(ctx: RenderContext, m: { name: string; path: string | null }): string {
  return m.path ? `<a href="${escapeHtml(href(ctx, m.path))}">${escapeHtml(m.name)}</a>` : escapeHtml(m.name);
}

/** The address that shows only the days a model was added, by CSS alone. */
export const NEW_MODELS_ANCHOR = 'new-models';

/**
 * `/changes/`: every model added and every recorded price change, newest
 * first, in words.
 *
 * The page form of the Atom feed, built from the same days. It prints nothing
 * that depends on the date it was built, so the page's date in the sitemap
 * moves only when a price does.
 *
 * `/changes/#new-models` shows only the models added (since 2026-12-03). The
 * filter is a stylesheet rule keyed on that fragment (`:target` and `:has()`),
 * not a script, so it needs no CSP change and leaves every day's own `#date`
 * address working. Without `:has()` support the filter links are hidden and
 * the whole page shows.
 */
export function renderChangesPage(input: ChangesPageInput, ctx: RenderContext): string {
  const crumbs: Crumb[] = [
    { label: 'PromptSpend', path: '/' },
    { label: 'Changes and new models', path: null },
  ];
  const t = input.totals;
  const modelLink = (id: string, name: string): string => {
    const path = input.modelPaths[id];
    return path ? `<a href="${escapeHtml(href(ctx, path))}">${escapeHtml(name)}</a>` : escapeHtml(name);
  };

  const days = input.days
    .map((day) => {
      const parts: string[] = [];
      if (day.startedWith) {
        parts.push(
          `          <div class="change-kind">
          <p>PromptSpend began tracking on this day, with ${day.startedWith} ${day.startedWith === 1 ? 'model' : 'models'} in the catalog. Nothing before it is on record here.</p>
          </div>`,
        );
      }
      if (day.repriced.length > 0) {
        parts.push(
          `          <div class="change-kind">
          <h3>Price changes</h3>
          <p class="muted small">The vendor changed a published rate.</p>
${changesTable(ctx, input, day.repriced, `Vendor rate changes on ${day.date}. USD per 1M tokens.`, true)}
          </div>`,
        );
      }
      if (day.corrected.length > 0) {
        parts.push(
          `          <div class="change-kind">
          <h3>Corrections</h3>
          <p class="muted small">PromptSpend&rsquo;s own record was wrong. The vendor&rsquo;s rate did not move.</p>
${changesTable(ctx, input, day.corrected, `Corrections on ${day.date}. USD per 1M tokens.`, false)}
          </div>`,
        );
      }
      if (day.added.length > 0) {
        parts.push(
          `          <div class="change-kind change-kind--added">
          <h3>Models added</h3>
          <ul class="plain">
${day.added
  .map(
    (m) =>
      `            <li>${modelLink(m.id, m.name)}${m.input && m.output ? ` &mdash; ${escapeHtml(ratePhrase(Number(m.input)))} in, ${escapeHtml(ratePhrase(Number(m.output)))} out per 1M tokens` : ''}</li>`,
  )
  .join('\n')}
          </ul>
          </div>`,
        );
      }
      if (day.addedMedia.length > 0) {
        parts.push(
          `          <div class="change-kind change-kind--added">
          <h3>Image and video models added</h3>
          <ul class="plain">
${day.addedMedia
  .map(
    (m) =>
      `            <li><a href="${escapeHtml(href(ctx, m.path))}">${escapeHtml(m.name)}</a> (${m.kind}) &mdash; ${escapeHtml(m.price)}</li>`,
  )
  .join('\n')}
          </ul>
          </div>`,
        );
      }
      if (day.repricedMedia.length > 0) {
        parts.push(
          `          <div class="change-kind">
          <h3>Image and video price changes</h3>
          <p class="muted small">The vendor changed a published price.</p>
${mediaChangesTable(ctx, day.repricedMedia, `Image and video price changes on ${day.date}. USD, in the unit each row names.`, true)}
          </div>`,
        );
      }
      if (day.correctedMedia.length > 0) {
        parts.push(
          `          <div class="change-kind">
          <h3>Image and video corrections</h3>
          <p class="muted small">PromptSpend&rsquo;s own record was wrong. The vendor&rsquo;s price did not move.</p>
${mediaChangesTable(ctx, day.correctedMedia, `Image and video corrections on ${day.date}. USD, in the unit each row names.`, false)}
          </div>`,
        );
      }
      if (day.promotedMedia.length > 0) {
        parts.push(
          `          <div class="change-kind">
          <h3>Image and video promotions</h3>
          <p class="muted small">A discount on the standard price, which did not move.</p>
          <ul class="plain">
${day.promotedMedia
  .map(
    (m) => `            <li>${mediaLink(ctx, m)} (${m.kind}) &mdash; ${escapeHtml(promotionPhrase(m))}</li>`,
  )
  .join('\n')}
          </ul>
          </div>`,
        );
      }
      if (day.removedMedia.length > 0) {
        parts.push(
          `          <div class="change-kind">
          <h3>Image and video models retired or removed</h3>
          <ul class="plain">
${day.removedMedia
  .map(
    (m) => `            <li>${mediaLink(ctx, m)} (${m.kind}) &mdash; ${escapeHtml(departurePhrase(m))}</li>`,
  )
  .join('\n')}
          </ul>
          </div>`,
        );
      }
      if (day.removed.length > 0) {
        parts.push(
          `          <div class="change-kind">
          <h3>Models removed</h3>
          <ul class="plain">
${day.removed.map((m) => `            <li>${modelLink(m.id, m.name)}</li>`).join('\n')}
          </ul>
          </div>`,
        );
      }
      return `        <section id="${escapeHtml(day.date)}" class="change-day${day.added.length + day.addedMedia.length > 0 ? ' change-day--added' : ''}">
          <h2><a href="#${escapeHtml(day.date)}">${escapeHtml(day.date)}</a></h2>
${parts.join('\n')}
        </section>`;
    })
    .join('\n');

  const faqs = changesFaq(input);
  const body = `      ${breadcrumbHtml(ctx, crumbs)}
      <main id="main">
        <h1>LLM API price changes and new models</h1>
        <p class="lede">
          Every model PromptSpend has added and every change it has recorded to an LLM API price, newest first. Since tracking began on
          ${escapeHtml(input.firstDate)}, vendors have changed a published rate ${t.repriced} ${t.repriced === 1 ? 'time' : 'times'}
          on ${t.repricingDays} ${t.repricingDays === 1 ? 'day' : 'days'}, ${t.added} ${t.added === 1 ? 'model was' : 'models were'} added and
          ${t.removed} ${t.removed === 1 ? 'was' : 'were'} removed.${t.addedMedia > 0 ? ` New <a href="${escapeHtml(href(ctx, '/images/'))}">image</a> and <a href="${escapeHtml(href(ctx, '/video/'))}">video</a> models are listed too: ${t.addedMedia} so far.` : ''}${mediaNews(t)}
        </p>
        <div class="card">
          <p>
            <strong>How to read it.</strong> A <em>price change</em> is the vendor changing a rate. A
            <em>correction</em> is PromptSpend&rsquo;s own mistake or its fix, so the figure changes here but the
            vendor&rsquo;s price did not; it is labeled apart so repricing is never overstated. A rate
            PromptSpend only began recording is not a change to anyone&rsquo;s bill and is left out.
          </p>
          <p class="muted small">
            The same changes, one entry a day: <a href="${escapeHtml(href(ctx, '/feed.xml'))}">the Atom feed</a>.
            Every row, with the commit that published it:
            <a href="${escapeHtml(absolute(ctx, '/data/price-history.csv'))}">the price-history dataset</a>.
            Current prices with their sources are on <a href="${escapeHtml(href(ctx, '/models/'))}">the models page</a>.
          </p>
          <p>
            <strong>Hear about the next one.</strong> <a href="${escapeHtml(href(ctx, '/alerts/'))}">Free price alerts</a>
            by email or browser notification can watch every model or only the ones you use; no account needed.
          </p>
        </div>
        <span id="${NEW_MODELS_ANCHOR}" class="change-filter-target"></span>
        <nav class="change-filter" aria-label="Filter the list">
          <span class="muted small">Show:</span>
          <a class="change-filter__all" href="#all">Everything</a>
          <a class="change-filter__new" href="#${NEW_MODELS_ANCHOR}">New models only (${t.added + t.addedMedia})</a>
        </nav>
        <p class="change-filter-note muted small">Showing only the days a model was added. <a href="#all">Show everything</a>.</p>

${days}
${faqSection(faqs)}${latestArticlesHtml(ctx)}      </main>`;

  const description =
    'Every new LLM model PromptSpend has listed and every API price change it has recorded, newest first, with vendor repricing labeled apart from corrections.';
  return layout(ctx, {
    pageType: 'changes',
    path: CHANGES_PATH,
    title: 'New LLM models and API price changes, dated and sourced',
    description,
    graph: [
      breadcrumbLd(ctx, crumbs, CHANGES_PATH),
      {
        '@type': 'WebPage',
        name: 'LLM API price changes and new models',
        url: absolute(ctx, CHANGES_PATH),
        description,
        dateModified: input.lastChangeDate,
      },
      ...faqLd(faqs),
    ],
    body,
  });
}

// ------------------------------------------------------------ token counter

export const TOKEN_COUNTER_PATH = '/token-counter/';

function attributeString(attributes: Record<string, string>): string {
  return Object.entries(attributes)
    .map(([name, value]) => `${name}="${escapeHtml(value)}"`)
    .join(' ');
}

/**
 * `/token-counter/`: paste text, see tokens and input cost for any model.
 *
 * Drawn complete at build time (the explanation, every model and its rate), with
 * the counting added by `src/chrome/token-counter.ts` when scripts run. The text
 * a visitor pastes is counted in their browser.
 */
export function renderTokenCounterPage(input: TokenCounterInput, ctx: RenderContext): string {
  const crumbs: Crumb[] = [
    { label: 'PromptSpend', path: '/' },
    { label: 'Token counter', path: null },
  ];
  // Opens on an OpenAI model so a first paste is counted exactly, not estimated.
  // Named, because the list sorts by provider; if that model is ever retired the
  // first exactly-counted model takes its place (gpt-5 was, on 2026-12-11).
  const first =
    input.models.find((m) => m.id === 'gpt-6.2-sol') ??
    input.models.find((m) => m.tokenizer.kind === 'tiktoken' && m.tokenizer.encoding === 'o200k_base') ??
    input.models[0];

  const options = input.models
    .map(
      (m) =>
        `              <option value="${escapeHtml(m.id)}" data-input="${m.input}" data-context="${m.contextWindow}" ${attributeString(tokenizerAttributes(m.tokenizer))}${m.id === first?.id ? ' selected' : ''}>${escapeHtml(m.providerName)}: ${escapeHtml(m.name)}</option>`,
    )
    .join('\n');

  const rows = input.models
    .map(
      (m) => `              <tr data-input="${m.input}" ${attributeString(tokenizerAttributes(m.tokenizer))}>
                <td class="r-name"><a href="${escapeHtml(href(ctx, m.path))}">${escapeHtml(m.name)}</a></td>
                <td class="r-sub">${escapeHtml(m.providerName)}</td>
                <td class="num r-in r-tokens tc-row-tokens">&mdash;</td>
                <td class="r-out tc-row-method">&mdash;</td>
                <td class="num r-main tc-row-cost">&mdash;</td>
              </tr>`,
    )
    .join('\n');

  const faqs = tokenCounterFaq();
  const body = `      ${breadcrumbHtml(ctx, crumbs)}
      <main id="main">
        <h1>Token counter</h1>
        <p class="lede">
          Paste text to see how many tokens it is for any model in the catalog, and what it would cost as
          input. Counting runs in your browser.
        </p>

        <div class="card tc">
          <label for="tc-text" class="tc-label">Your text</label>
          <textarea ${PRIVATE_BOX_HTML} id="tc-text" class="tc-text" data-clarity-mask="true" rows="10" spellcheck="false" placeholder="Paste or type text here"></textarea>
          ${boxNote(ctx)}
          <p id="tc-needs-js" class="note">The counter needs JavaScript. The explanation and the model list below do not.</p>

          <label for="tc-model" class="tc-label">Count for this model</label>
          <select id="tc-model" class="tc-select">
${options}
          </select>

          <dl class="tc-stats" aria-live="polite">
            <div><dt>Tokens</dt><dd id="tc-tokens">0</dd></div>
            <div><dt>Count</dt><dd id="tc-method">&mdash;</dd></div>
            <div><dt>As input</dt><dd id="tc-cost">$0</dd></div>
            <div><dt>Context window used</dt><dd id="tc-context">0%</dd></div>
            <div><dt>Characters</dt><dd id="tc-chars">0</dd></div>
            <div><dt>Words</dt><dd id="tc-words">0</dd></div>
            <div><dt>Lines</dt><dd id="tc-lines">0</dd></div>
          </dl>
          <p id="tc-note" class="muted small"></p>
        </div>

        <h2>The same text on every model</h2>
        <p class="muted">
          Each family has its own tokenizer, so one text is a different number of tokens on different
          models. The cost is for sending this text as input at each model&rsquo;s
          <a href="${escapeHtml(href(ctx, '/models/'))}">current input price</a>.
        </p>
        ${longList(
          `<div class="card tablewrap" tabindex="0">
          <table class="rows">
            <caption class="unit cap">USD for this text as input. Rates in force when the page was built.</caption>
            <thead><tr><th>Model</th><th>Provider</th><th class="num">Tokens</th><th>Count</th><th class="num">As input</th></tr></thead>
            <tbody>
${rows}
            </tbody>
          </table>
        </div>`,
          input.models.length,
          'models',
        )}

        <h2>What a token is</h2>
        <p>
          Language models read and bill in tokens: pieces of words rather than whole words. A short common
          word is usually one token; a long or rare word, a number or a line of code is several. As a rough
          guide, English text averages somewhere around four characters per token, and code and
          non-Latin scripts use more tokens for the same number of characters.
        </p>

        <h2>Exact and estimated counts</h2>
        <p>
          For OpenAI-family models this page runs the real tokenizer in your browser, so the count is exact
          for the text. For other families the vendor&rsquo;s tokenizer is not available in a browser, so
          the count is an estimate from a calibrated characters-per-token ratio, and it is labeled as one.
          For Claude the page reads the text line by line and uses a measured figure for plain English and
          another for code and JSON, because code uses more tokens for the same number of characters. It says
          next to the count what the text was read as. Other languages written in Latin letters are counted
          with the plain-English figure, which was not measured for them.
        </p>

        <h2>What the count leaves out</h2>
        <p>
          ${escapeHtml(FRAMING_CAVEAT)} The cost shown is for sending the text as input; the reply is billed
          separately as output tokens, usually at a higher rate. Cached input, batch discounts, long-context
          tiers and tool fees are not included. For a full estimate use
          <a href="${escapeHtml(href(ctx, '/'))}">the calculator</a>. For Claude with prompt caching or batch
          pricing, use the
          <a href="${escapeHtml(href(ctx, CLAUDE_CALCULATOR_PATH))}">Claude token cost calculator</a>.
        </p>
        <p>
          Just testing? <a href="${escapeHtml(href(ctx, FREE_TIERS_PATH))}">Compare the free LLM APIs</a>: who
          has one, the limits, and whether you need a card.
        </p>
${faqSection(faqs)}      </main>`;

  const description =
    'Paste text to count its tokens and see its input cost on any LLM. It runs in your browser and your text is not sent. Exact for OpenAI-family models.';
  return layout(ctx, {
    pageType: 'token-counter',
    path: TOKEN_COUNTER_PATH,
    title: 'Token counter: tokens and input cost for any LLM',
    description,
    graph: [
      breadcrumbLd(ctx, crumbs, TOKEN_COUNTER_PATH),
      {
        '@type': 'WebApplication',
        name: 'PromptSpend token counter',
        url: absolute(ctx, TOKEN_COUNTER_PATH),
        description,
        applicationCategory: 'UtilitiesApplication',
        operatingSystem: 'Any',
        isAccessibleForFree: true,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      },
      ...faqLd(faqs),
    ],
    scripts: ctx.tokenCounterScript ? [ctx.tokenCounterScript] : [],
    body,
  });
}

// ------------------------------------------------------- Claude calculator

export const CLAUDE_CALCULATOR_PATH = '/claude-token-cost-calculator/';

/**
 * `/claude-token-cost-calculator/`: one Claude request priced from its token
 * counts, cache writes and reads included, at standard or batch rates.
 *
 * Drawn complete at build time, opening answer and every rate included; the
 * redrawing is `src/chrome/claude-calculator.ts`. Both use `claudeRequestCost`.
 */
export function renderClaudeCalculatorPage(input: ClaudeCalculatorInput, ctx: RenderContext): string {
  const crumbs: Crumb[] = [
    { label: 'PromptSpend', path: '/' },
    { label: 'Claude token cost calculator', path: null },
  ];
  const defaults = CLAUDE_DEFAULTS;
  const money = (value: number | null): string => (value === null ? NO_RATE : formatMoney(value));
  const monthly = (value: number | null): number | null =>
    value === null ? null : value * defaults.requests;
  const opening = input.selected ? claudeRequestCost(input.selected.pricing, defaults) : null;
  const optionalRate = (value: number | undefined): string =>
    value === undefined ? '<span class="muted">not listed</span>' : escapeHtml(rateFigure(value));

  const options = input.models
    .map(
      (m) =>
        `              <option value="${escapeHtml(m.id)}" data-pricing="${escapeHtml(JSON.stringify(m.pricing))}" data-tokenizer="${escapeHtml(JSON.stringify(m.tokenizer))}"${m.id === input.selected?.id ? ' selected' : ''}>${escapeHtml(m.name)}</option>`,
    )
    .join('\n');
  const field = (id: string, label: string, value: number): string =>
    `            <label class="ie-field" for="${id}"><span>${label}</span><input ${PRIVATE_BOX_HTML} id="${id}" type="number" inputmode="numeric" min="0" step="1" value="${value}"></label>`;
  const rows = input.models
    .map((m) => {
      const { total } = claudeRequestCost(m.pricing, defaults);
      return `              <tr data-pricing="${escapeHtml(JSON.stringify(m.pricing))}">
                <td><a href="${escapeHtml(href(ctx, m.path))}">${escapeHtml(m.name)}</a></td>
                <td class="num cc-row-one">${money(total)}</td>
                <td class="num cc-row-month">${money(monthly(total))}</td>
              </tr>`;
    })
    .join('\n');
  const rates = input.models
    .map(
      (m) => `              <tr>
                <td><a href="${escapeHtml(href(ctx, m.path))}">${escapeHtml(m.name)}</a></td>
                <td class="num">${escapeHtml(rateFigure(m.pricing.input))}</td>
                <td class="num">${optionalRate(m.pricing.cacheWrite)}</td>
                <td class="num">${optionalRate(m.pricing.cacheWrite1h)}</td>
                <td class="num">${optionalRate(m.pricing.cachedInput)}</td>
                <td class="num">${escapeHtml(rateFigure(m.pricing.output))}</td>
                <td class="num">${m.pricing.batchDiscount === undefined ? '<span class="muted">not listed</span>' : `&times;${m.pricing.batchDiscount}`}</td>
              </tr>`,
    )
    .join('\n');
  const longNotes = input.models
    .filter((m) => m.pricing.longContext)
    .map((m) => {
      const tier = m.pricing.longContext!;
      return `        <p class="small muted">${escapeHtml(m.name)}: when the whole prompt, cached tokens included, is over ${tier.thresholdTokens.toLocaleString('en-US')} tokens, the entire request is billed at ${escapeHtml(ratePhrase(tier.input))} input and ${escapeHtml(ratePhrase(tier.output))} output per million. The calculator applies this.</p>`;
    })
    .join('\n');

  const faqs = claudeCalculatorFaq(input);
  const body = `      ${breadcrumbHtml(ctx, crumbs)}
      <main id="main">
        <h1>Claude token cost calculator</h1>
        <p class="lede">
          Enter token counts, or paste a prompt to estimate them, and see what the request costs on any Claude
          model: input, output, prompt caching and batch. Text you paste is counted in your browser.
        </p>

        <div class="card tc ie" id="cc-form">
          <p id="cc-needs-js" class="note">Changing the numbers needs JavaScript. The figures shown are for the numbers already filled in, and the rates are below.</p>
          <label for="cc-model" class="tc-label">Claude model</label>
          <select id="cc-model" class="tc-select">
${options}
          </select>
          <label for="cc-text" class="tc-label">Count tokens from text (optional)</label>
          <textarea ${PRIVATE_BOX_HTML} id="cc-text" class="tc-text" data-clarity-mask="true" rows="5" spellcheck="false" placeholder="Paste a prompt here"></textarea>
          ${boxNote(ctx)}
          <p id="cc-tokens" class="muted small" aria-live="polite">No text pasted.</p>
          <div class="ie-inputs">
${field('cc-input', 'Fresh input tokens', defaults.input)}
${field('cc-write', 'Cache write tokens', defaults.cacheWrite)}
${field('cc-read', 'Cache read tokens', defaults.cacheRead)}
${field('cc-output', 'Output tokens', defaults.output)}
            <label class="ie-field" for="cc-ttl"><span>Cache kept for</span><select id="cc-ttl"><option value="5m" selected>5 minutes</option><option value="1h">1 hour</option></select></label>
            <label class="ie-field" for="cc-mode"><span>Processing</span><select id="cc-mode"><option value="standard" selected>Standard</option><option value="batch">Batch API</option></select></label>
${field('cc-requests', 'Requests a month', defaults.requests)}
          </div>
          <dl class="tc-stats" aria-live="polite">
            <div><dt>One request</dt><dd id="cc-total">${money(opening?.total ?? null)}</dd></div>
            <div><dt>A month</dt><dd id="cc-monthly">${money(monthly(opening?.total ?? null))}</dd></div>
            <div><dt>Fresh input</dt><dd id="cc-cost-input">${money(opening?.input ?? null)}</dd></div>
            <div><dt>Cache writes</dt><dd id="cc-cost-write">${money(opening?.cacheWrite ?? null)}</dd></div>
            <div><dt>Cache reads</dt><dd id="cc-cost-read">${money(opening?.cacheRead ?? null)}</dd></div>
            <div><dt>Output</dt><dd id="cc-cost-output">${money(opening?.output ?? null)}</dd></div>
          </dl>
          <p id="cc-note" class="small" aria-live="polite"></p>
        </div>

        <h2>The same request on every Claude model</h2>
        <div class="card tablewrap" tabindex="0">
          <table>
            <caption class="unit cap">USD for the numbers above. The same token counts are used for every model.</caption>
            <thead><tr><th>Model</th><th class="num">One request</th><th class="num">A month</th></tr></thead>
            <tbody>
${rows}
            </tbody>
          </table>
        </div>

        <h2>Claude token prices</h2>
        <div class="card tablewrap" tabindex="0">
          <table>
            <caption class="unit cap">USD per million tokens. Rates in force when the page was built.</caption>
            <thead><tr><th>Model</th><th class="num">Input</th><th class="num">Cache write, 5 min</th><th class="num">Cache write, 1 hour</th><th class="num">Cache read</th><th class="num">Output</th><th class="num">Batch</th></tr></thead>
            <tbody>
${rates}
            </tbody>
          </table>
        </div>
${longNotes}
        <p>
          &ldquo;Not listed&rdquo; means our price data does not hold that rate, so the calculator gives no
          total for a request that needs it. Check
          <a href="https://platform.claude.com/docs/en/about-claude/pricing" rel="nofollow noopener">Anthropic&rsquo;s pricing page</a>.
          Each model&rsquo;s page shows its source and the date its price was last confirmed.
        </p>

        <h2>How the cost is worked out</h2>
        <p>
          Each kind of token is multiplied by its own rate and the results are added up. The four counts match
          the <code>usage</code> block in a Claude API response, so you can copy them from a real call:
        </p>
        <ul class="plain">
          <li><code>input_tokens</code>: fresh input, neither written to nor read from the cache.</li>
          <li><code>cache_creation_input_tokens</code>: cache writes. The one-hour cache costs more to write than the five-minute one.</li>
          <li><code>cache_read_input_tokens</code>: cache reads, the cheapest input.</li>
          <li><code>output_tokens</code>: the reply.</li>
        </ul>
        <p>The Batch API discount applies to all four. Tool fees, such as web search, are not included.</p>

        <h2>How close is the token count?</h2>
        <p>
          A count made from pasted text here is an estimate, from the number of characters. On December 30,
          2026 we had Anthropic&rsquo;s own counter count texts written for the purpose, and the estimate uses
          what it found. Plain English came to 4.45 characters per token on Claude up to 4.6 and 3.30 on
          Claude 4.7 and later (single texts ran from 3.9 to 4.9 and from 2.9 to 3.5). Code and JSON came to
          2.82 and 2.21 (2.5 to 3.1 and 1.9 to 2.5). Chinese came to 0.88 on both and Japanese to 1.07. The
          page reads your text line by line, counts lines dense with symbols as code and the rest as plain
          text, and says next to the count what it read. On eight more texts the rule had never seen, the
          estimate missed Anthropic&rsquo;s count by 7% to 8% on average and by 21% at worst; one figure for
          everything missed by 15% to 17% on average. A text too short to tell uses a middle figure, 3.6 or
          2.8. Languages other than English, Chinese and Japanese were not measured. Anthropic calls its
          counter an estimate too. For a
          closer number, Anthropic&rsquo;s
          <a href="https://platform.claude.com/docs/en/build-with-claude/token-counting" rel="nofollow noopener">token counting endpoint</a>
          is free with an API key. What you are billed is the <code>usage</code> in the response.
        </p>
        <p>
          Comparing Claude with other models? Use the
          <a href="${escapeHtml(href(ctx, TOKEN_COUNTER_PATH))}">token counter for any LLM</a> or
          <a href="${escapeHtml(href(ctx, '/'))}">the full calculator</a>, or see
          <a href="${escapeHtml(href(ctx, '/providers/anthropic/'))}">all Anthropic prices</a>.
        </p>
${faqSection(faqs)}      </main>`;

  const description =
    'What a Claude API request costs: input, output, cache writes and reads, and batch. Paste a prompt to estimate its tokens and compare every Claude model.';
  return layout(ctx, {
    pageType: 'token-counter',
    path: CLAUDE_CALCULATOR_PATH,
    title: 'Claude token cost calculator and token counter',
    description,
    graph: [
      breadcrumbLd(ctx, crumbs, CLAUDE_CALCULATOR_PATH),
      {
        '@type': 'WebApplication',
        name: 'PromptSpend Claude token cost calculator',
        url: absolute(ctx, CLAUDE_CALCULATOR_PATH),
        description,
        applicationCategory: 'UtilitiesApplication',
        operatingSystem: 'Any',
        isAccessibleForFree: true,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      },
      ...faqLd(faqs),
    ],
    scripts: ctx.claudeCalculatorScript ? [ctx.claudeCalculatorScript] : [],
    body,
  });
}

// ---------------------------------------------------------------- open data

export const DATA_PAGE_PATH = '/data/';

/** The archived copy of the price history on Zenodo (the 2026-10-05 version). */
export const PRICE_HISTORY_DOI = '10.5281/zenodo.23170741';

export interface DataPageInput {
  /** Models and providers in the catalog this build was made from. */
  models: number;
  providers: number;
  /** Why the file has more rows than that, when it does (see `second-names.ts`). */
  rowsNote?: string;
  history: {
    firstDate: string;
    /** Rows in the published table. */
    rows: number;
    /** The date of the newest row, which moves only when a price does. */
    lastChangeDate: string;
  };
}

/**
 * The page that describes the files the site already publishes as data.
 *
 * The facts here are the ones the repository already states (docs/PRICE_HISTORY.md
 * and src/lib/license.ts): all the data is CC BY 4.0. Copies taken before the
 * switch keep the terms they came with: the price history was CC0 up to
 * 2026-10-30, which covers its archived copy with a DOI, and the catalog and
 * free-tier facts were MIT up to 2026-12-29. Nothing is printed that changes every day,
 * so the page's date in the sitemap moves only when a price does.
 */
export function renderDataPage(input: DataPageInput, ctx: RenderContext): string {
  const crumbs: Crumb[] = [
    { label: 'PromptSpend', path: '/' },
    { label: 'Open data', path: null },
  ];
  const file = (path: string, label: string): string =>
    `<a href="${escapeHtml(href(ctx, path))}">${escapeHtml(label)}</a>`;
  const { history } = input;

  const body = `      ${breadcrumbHtml(ctx, crumbs)}
      <main id="main">
        <h1>Open data</h1>
        <p class="lede">
          Everything PromptSpend publishes about LLM API prices is a plain file you can download, with no key
          and no sign-up. The pages on this site are built from the same files.
        </p>

        <h2 id="license">One license for all of it</h2>
        <p>
          The catalog, the price history, the free-tier facts and the pricing API’s answers are all released under
          <a href="${DATA_LICENSE.url}" rel="license">${DATA_LICENSE.name}</a>. Use them for anything, including
          commercially, and credit PromptSpend wherever you show or republish them. Copy this line, or the HTML version:
        </p>
        <pre><code>${escapeHtml(DATA_LICENSE.credit)}</code></pre>
        <pre><code>${escapeHtml(DATA_LICENSE.creditHtml)}</code></pre>
        <p>
          Copies you already have keep the terms they came with: the catalog and free-tier facts were MIT until
          December 29, 2026, and the price history was public domain
          (<a href="https://creativecommons.org/publicdomain/zero/1.0/">CC0 1.0</a>) until October 30, 2026. The code
          that builds all of it stays MIT.
        </p>

        <h2>The price catalog</h2>
        <p>
          ${file('/data/pricing.json', 'pricing.json')} holds ${input.models} models from ${input.providers} providers.${input.rowsNote ? ` ${escapeHtml(input.rowsNote)}` : ''}
          Every price carries the vendor page it came from and the date it was last confirmed, and the file is
          rebuilt every morning. Notes on reading a price correctly are in ${file('/llms.txt', 'llms.txt')}.
        </p>

        <h2>Price history</h2>
        <p>
          ${file('/data/price-history.csv', 'price-history.csv')} and ${file('/data/price-history.json', 'price-history.json')}
          list every rate PromptSpend has published: one row for each rate that appeared, moved, was restated or went
          away, from ${escapeHtml(history.firstDate)} onward (${history.rows} rows so far). Every row names the commit that published it.
          A fixed copy from before October 30, 2026, in the public domain, is archived on Zenodo:
          <a href="https://doi.org/${PRICE_HISTORY_DOI}">doi:${PRICE_HISTORY_DOI}</a>.
        </p>

        <h2 id="price-index">Price index</h2>
        <p>
          ${file('/data/price-index.csv', 'price-index.csv')} and ${file('/data/price-index.json', 'price-index.json')} hold
          the middle price of a flagship and of a budget model, month by month. ${file('/price-index/', 'The price index page')}
          explains the method and gives facts to quote, each with its own address.
        </p>

        <h2>Free-tier facts</h2>
        <p>
          ${file('/data/free-tiers.json', 'free-tiers.json')} records what each tracked provider says about free use,
          with a link and the date it was read on every fact.
        </p>

        <h2>Proof and tests</h2>
        <p>
          ${file('/data/price-evidence.json', 'price-evidence.json')} records the page and the day each price was last seen
          on a vendor's own page; ${file('/accuracy/', 'the accuracy scoreboard')} counts it.
          ${file('/data/cost-math-tests.json', 'cost-math-tests.json')} holds worked bills with exact answers, for testing
          code that turns tokens into dollars; ${file('/cost-math/', 'what it covers')}.
        </p>

        <h2>Price changes as a feed</h2>
        <p>
          New models, price changes and corrections, one entry a day, in ${file('/feed.xml', 'the Atom feed')}.
          Corrections (PromptSpend&rsquo;s record was wrong) are labeled apart from repricing (the vendor changed a rate).
          For an email, a browser notification or a failing build instead, see ${file('/alerts/', 'price alerts')}.
        </p>

        <h2>The pricing API</h2>
        <p>
          The same prices as JSON or CSV, keyless and open to browsers, at
          <a href="${escapeHtml(ctx.apiUrl)}">${escapeHtml(ctx.apiUrl.replace(/^https?:\/\//, ''))}</a>.
          Endpoints, filters and an example row are on
          ${file('/api/', 'the pricing API page')}; a coding agent can use the same prices through ${file('/mcp/', 'the MCP server')}.
        </p>

        <h2>Citing it</h2>
        <p>
          The credit line above is enough. To cite a fixed version, use the archived price history’s DOI. The code
          that builds all of it is open source on <a href="https://github.com/AndrewAvery7/promptspend">GitHub</a>.
        </p>
      </main>`;

  const creator = { '@type': 'Organization', name: 'PromptSpend', url: absolute(ctx, '/') };
  const dataset = (
    name: string,
    description: string,
    anchor: string,
    downloads: { path: string; type: string }[],
    extra: Record<string, unknown> = {},
  ): Record<string, unknown> => ({
    '@type': 'Dataset',
    name,
    description,
    url: `${absolute(ctx, DATA_PAGE_PATH)}#${anchor}`,
    creator,
    license: DATA_LICENSE.url,
    isAccessibleForFree: true,
    dateModified: history.lastChangeDate,
    distribution: downloads.map((download) => ({
      '@type': 'DataDownload',
      encodingFormat: download.type,
      contentUrl: absolute(ctx, download.path),
    })),
    ...extra,
  });

  const description =
    'Download PromptSpend’s LLM price catalog, its price history and its free-tier facts as plain files, under one open license (CC BY 4.0), with no key or sign-up.';
  return layout(ctx, {
    pageType: 'data',
    path: DATA_PAGE_PATH,
    title: 'Open data: LLM API prices, price history and free tiers',
    description,
    graph: [
      breadcrumbLd(ctx, crumbs, DATA_PAGE_PATH),
      {
        '@type': 'WebPage',
        name: 'Open data',
        url: absolute(ctx, DATA_PAGE_PATH),
        description,
      },
      dataset(
        'PromptSpend LLM API price catalog',
        `Current API prices for ${input.models} language models from ${input.providers} providers, each with the vendor page it came from and the date it was last confirmed. Rebuilt every morning.`,
        'catalog',
        [{ path: '/data/pricing.json', type: 'application/json' }],
      ),
      dataset(
        'PromptSpend LLM API price history',
        'Every rate PromptSpend has published for an LLM API: one row for each rate that appeared, moved, was restated or went away, each naming the commit that published it.',
        'history',
        [
          { path: '/data/price-history.csv', type: 'text/csv' },
          { path: '/data/price-history.json', type: 'application/json' },
        ],
        {
          identifier: `https://doi.org/${PRICE_HISTORY_DOI}`,
          temporalCoverage: `${history.firstDate}/..`,
        },
      ),
      dataset(
        'PromptSpend free-tier facts',
        'What each tracked LLM provider says about free use of its API, with a link and the date it was read on every fact.',
        'free-tiers',
        [{ path: '/data/free-tiers.json', type: 'application/json' }],
      ),
    ],
    body,
  });
}

// -------------------------------------------------------- information page

/** A durable product-information page such as Support or Privacy. */
export interface InformationPage {
  path: string;
  title: string;
  description: string;
  heading: string;
  /** ISO date (`YYYY-MM-DD`) the information was last reviewed. */
  updatedDate: string;
  /** ISO date its words last changed, from the page ledger. */
  modifiedDate?: string;
  bodyHtml: string;
  /** Questions shown after the body and described as FAQPage markup (the `/faq/` page). */
  faqs?: Faq[];
}

export function renderInformationPage(page: InformationPage, ctx: RenderContext): string {
  const crumbs: Crumb[] = [
    { label: 'PromptSpend', path: '/' },
    { label: page.heading, path: null },
  ];

  const body = `      ${breadcrumbHtml(ctx, crumbs)}
      <main id="main">
        <article>
          <h1>${escapeHtml(page.heading)}</h1>
          <p class="lede">Last reviewed ${escapeHtml(page.updatedDate)}</p>
${page.bodyHtml}${faqSection(page.faqs ?? [])}
        </article>
      </main>`;

  return layout(ctx, {
    pageType: pageTypeForPath(page.path),
    path: page.path,
    title: page.title,
    description: page.description,
    graph: [
      breadcrumbLd(ctx, crumbs, page.path),
      {
        '@type': 'WebPage',
        name: page.heading,
        description: page.description,
        url: absolute(ctx, page.path),
        dateModified: page.modifiedDate ?? page.updatedDate,
      },
      ...faqLd(page.faqs ?? []),
    ],
    body,
  });
}

// ------------------------------------------------------------------ app page

const ANDROID_ROBOT_CREDIT =
  'The Android robot is reproduced or modified from work created and shared by Google and used according to terms described in the Creative Commons 3.0 Attribution License.';

/**
 * The permanent home of the two native apps.
 *
 * Every surface that mentions the apps links here (the footer's apps band, the
 * calculator's side list and the store listings). It is generated rather than
 * drawn by the calculator so it renders without JavaScript — which is also what a store reviewer, a crawler, or
 * anyone following a printed link gets.
 *
 * The feature list is taken from the store listings, not written fresh, so the
 * page cannot promise something the app does not do.
 *
 * `updated` is the day its words last changed, from the page ledger
 * (scripts/lib/written-pages.ts), so nobody has to remember to type it.
 */
export function renderAppPage(ctx: RenderContext, updated: string): string {
  const crumbs: Crumb[] = [
    { label: 'PromptSpend', path: '/' },
    { label: 'iPhone & Android apps', path: null },
  ];
  const store = (url: string) => `href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer"`;
  const asset = (path: string) => escapeHtml(href(ctx, path));

  const body = `      ${breadcrumbHtml(ctx, crumbs)}
      <main id="main">
        <article class="app-page">
          <h1>PromptSpend for iPhone and Android</h1>
          <p class="lede">The same catalog, the same sources and dates, built for a phone. The apps are free, with no account and no ads.</p>
          <div class="store-badges">
            <a ${store(APP_STORE_URL)}><img src="${asset('/store/app-store-badge.svg')}" alt="Download on the App Store" width="120" height="40" /></a>
            <a ${store(GOOGLE_PLAY_URL)}><img src="${asset('/store/google-play-badge.png')}" alt="Get it on Google Play" width="134" height="40" /></a>
          </div>
          <p class="store-qr store-qr__hint">On a computer? Point your phone&rsquo;s camera at the code for your phone.</p>
          <div class="store-qr">
            <a class="store-qr__code" ${store(APP_STORE_URL)}><img src="${asset('/store/qr-ios.svg')}" alt="QR code: PromptSpend on the App Store" width="132" height="132" /><span>iPhone &amp; iPad</span></a>
            <a class="store-qr__code" ${store(GOOGLE_PLAY_URL)}><img src="${asset('/store/qr-android.svg')}" alt="QR code: PromptSpend on Google Play" width="132" height="132" /><span>Android</span></a>
          </div>

          <h2>What it does</h2>
          <ul class="plain">
            <li><b>Forecast a conversation.</b> Paste sample text or enter known token counts, choose your traffic, and see the cost per conversation, day, month and year.</li>
            <li><b>Compare up to four models</b> side by side, ranked, with the monthly difference from the lowest-cost option.</li>
            <li><b>See what moves the number</b>: input, output, prompt-cache writes, long-context tiers, reasoning assumptions, batch discounts and conversation growth.</li>
            <li><b>Prices with evidence.</b> The same public catalog as this site, showing when each source was checked and flagging disagreements for review.</li>
            <li><b>Optional price alerts</b> by email, without creating an account.</li>
            <li><b>Share the result</b> as a readable estimate, a four-model comparison, a CSV or an Estimate Receipt &mdash; built from counts and costs, never your pasted text.</li>
          </ul>

          <h2>Private by design</h2>
          <p>Text you paste is processed on your phone and is not uploaded or saved by PromptSpend. There is no account and no ads. The app counts which screens are opened, how long it is used and a few actions through Google Analytics, and tells Meta when it is installed or opened and when a price-alert sign-up is sent. Both receive the advertising identifier (on iPhone only if you allow tracking) and neither receives your text. One switch in the app turns all of that off. The random installation code the update check carries is not read, logged or stored. The details are in the <a href="${escapeHtml(href(ctx, '/privacy/'))}">privacy policy</a>.</p>

          <h2>Rather use the browser?</h2>
          <p>Nothing to install: <a href="${escapeHtml(href(ctx, '/'))}">the PromptSpend calculator</a> runs the same estimates in any browser.</p>

          <p class="credit">${escapeHtml(ANDROID_ROBOT_CREDIT)}</p>
        </article>
      </main>`;

  const app = (name: string, os: string, url: string) => ({
    '@type': 'MobileApplication',
    name,
    operatingSystem: os,
    applicationCategory: 'DeveloperApplication',
    url,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  });

  return layout(ctx, {
    pageType: 'app',
    path: APP_PAGE_PATH,
    title: 'PromptSpend for iPhone and Android — free AI cost estimates',
    description:
      "Forecast what an AI conversation will cost and compare up to four models, with every price's source. Free on the App Store and Google Play, no account, no ads.",
    // Safari on iPhone turns this into its own "Open in the App Store" strip.
    extraHead: `    <meta name="apple-itunes-app" content="app-id=${APP_STORE_ID}" />\n`,
    // This page is the apps; the footer band would repeat its own badges and codes.
    appBand: false,
    graph: [
      breadcrumbLd(ctx, crumbs, APP_PAGE_PATH),
      {
        '@type': 'WebPage',
        name: 'PromptSpend for iPhone and Android',
        url: absolute(ctx, APP_PAGE_PATH),
        dateModified: updated,
      },
      app('PromptSpend for iPhone and iPad', 'iOS', APP_STORE_URL),
      app('PromptSpend for Android', 'Android', GOOGLE_PLAY_URL),
    ],
    body,
  });
}

// ---------------------------------------------------------- free-tier pages

/** `2026-10-05` as "Oct 5, 2026" inside a machine-readable `<time>`. */
function dateTag(iso: string): string {
  return `<time datetime="${escapeHtml(iso)}">${escapeHtml(formatDay(iso))}</time>`;
}

/** The host a link goes to, which is what tells a reader whose page it is. */
function sourceHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

const CARD_LABEL: Record<FreeTierRecord['card'], string> = { yes: 'Yes', no: 'No', unclear: 'Not stated' };
const TRAINING_LABEL: Record<FreeTierRecord['training'], string> = {
  yes: 'Yes',
  no: 'No',
  'opt-out': 'Yes, unless you opt out',
  unclear: 'Not clear',
};

function verdictBadge(verdict: FreeTierRecord['verdict']): string {
  return `<span class="verdict verdict-${escapeHtml(verdict)}">${escapeHtml(VERDICT_LABEL[verdict])}</span>`;
}

function factHtml(fact: CheckedFact, conflictName: string | null): string {
  const check = fact.check;
  const status =
    check.status === 'missing'
      ? `\n              <p class="note">When we re-read this page on ${dateTag(check.changedOn ?? check.lastConfirmed)}, this wording was no longer there. It is under review; treat it as possibly out of date.</p>`
      : '';
  const confirmed =
    check.lastConfirmed > fact.readOn ? ` &middot; still there on ${dateTag(check.lastConfirmed)}` : '';
  const conflict = conflictName
    ? `\n              <p class="conflict">Another of ${escapeHtml(conflictName)}&rsquo;s own pages says something different. Both are shown; we don&rsquo;t pick one.</p>`
    : '';
  return `            <li class="fact" id="${escapeHtml(fact.id)}">
              <p>${escapeHtml(fact.statement)}</p>${conflict}
              <details class="quote">
                <summary>Their exact words</summary>
                <blockquote cite="${escapeHtml(fact.url)}"><p>&ldquo;${escapeHtml(fact.quote)}&rdquo;</p></blockquote>
              </details>
              <p class="src">Source: <a href="${escapeHtml(fact.url)}" rel="nofollow noopener">${escapeHtml(sourceHost(fact.url))}</a> &middot; read ${dateTag(fact.readOn)}${confirmed}</p>${status}
            </li>`;
}

export function renderFreeTierPage(page: FreeTierPage, ctx: RenderContext): string {
  const name = page.provider.name;
  const record = page.record;
  const faqs = freeTierFaq(page);
  const crumbs: Crumb[] = [
    { label: 'PromptSpend', path: '/' },
    { label: NAV_LABELS.freeTiers, path: FREE_TIERS_PATH },
    { label: name, path: null },
  ];

  const sections = TOPIC_SECTIONS.map((section) => {
    const facts = page.facts.filter((fact) => section.topics.includes(fact.topic));
    if (facts.length === 0) return '';
    const items = facts.map((fact) => factHtml(fact, fact.conflictsWith ? name : null)).join('\n');
    return `        <h2>${escapeHtml(section.heading)}</h2>
        <ul class="facts">
${items}
        </ul>`;
  })
    .filter(Boolean)
    .join('\n');

  const unpublished =
    record.unpublished.length > 0
      ? `        <h2>What ${escapeHtml(name)} doesn&rsquo;t publish</h2>
        <p>We looked for these on ${escapeHtml(name)}&rsquo;s own pages and could not find them. We leave them blank rather than guess.</p>
        <ul class="plain">
${record.unpublished.map((item) => `          <li>${escapeHtml(item)}</li>`).join('\n')}
        </ul>`
      : '';

  const after = page.after
    ? `        <h2>After the free tier</h2>
        <p>${escapeHtml(name)}&rsquo;s lowest-priced model on sale today is
          <a href="${escapeHtml(href(ctx, page.after.path))}">${escapeHtml(page.after.model.displayName)}</a>, at
          ${rateCell(page.after.model, page.after.effective, 'input')} per million input tokens and
          ${rateCell(page.after.model, page.after.effective, 'output')} per million output tokens.
          <a href="${escapeHtml(href(ctx, page.providerPath))}">Every ${escapeHtml(name)} price</a> shows where it was read and when it was last checked.</p>
        ${calculatorLink(ctx, [page.after.model.id], `Estimate what ${page.after.model.displayName} would cost you`)}`
    : '';

  const training = `${TRAINING_LABEL[record.training]}${record.trainingNote ? ` (${record.trainingNote})` : ''}`;

  const body = `      ${breadcrumbHtml(ctx, crumbs)}
      <main id="main">
        <h1>${escapeHtml(page.heading)}</h1>
        <div class="card answer">
          <p>${verdictBadge(record.verdict)}</p>
          <p class="answer-text">${escapeHtml(record.answer)}</p>
          <p class="answer-next">
            <a href="${escapeHtml(href(ctx, FREE_TIERS_PATH))}">${record.verdict === 'ongoing' ? 'Compare with other free LLM APIs' : 'See which LLM APIs are free'}</a>
            <a href="${escapeHtml(href(ctx, page.providerPath))}">${escapeHtml(name)} API prices</a>
          </p>
        </div>
        <div class="card tablewrap" tabindex="0">
          <table>
            <caption class="unit cap">At a glance, from ${escapeHtml(name)}&rsquo;s own pages &middot; last updated ${dateTag(record.updated)}</caption>
            <tbody>
              <tr><th scope="row">Free to start</th><td>${escapeHtml(VERDICT_LABEL[record.verdict])}</td></tr>
              <tr><th scope="row">What is free</th><td>${escapeHtml(record.whatsFree)}</td></tr>
              <tr><th scope="row">Payment needed to start</th><td>${escapeHtml(CARD_LABEL[record.card])}</td></tr>
              <tr><th scope="row">Free use trains their models</th><td>${escapeHtml(training)}</td></tr>
            </tbody>
          </table>
        </div>
${[sections, unpublished, after].filter(Boolean).join('\n')}
        <h2>How this page is kept accurate</h2>
        <p class="small muted">Every fact above is ${escapeHtml(name)}&rsquo;s own wording, with a link to the page it came from and the date it was read. Each morning we re-read those pages and check the wording is still there; if it has gone, the fact is marked as under review rather than quietly changed. <a href="${escapeHtml(href(ctx, FREE_TIERS_PATH))}">Compare every free LLM API</a>.</p>
${faqSection(faqs)}      </main>`;

  return layout(ctx, {
    pageType: 'free-tier',
    path: page.path,
    title: page.title,
    description: page.description,
    graph: [
      breadcrumbLd(ctx, crumbs, page.path),
      ...faqLd(faqs),
      {
        '@type': 'WebPage',
        name: page.heading,
        description: page.description,
        url: absolute(ctx, page.path),
        dateModified: page.lastmod,
        about: {
          '@type': 'Organization',
          name,
          ...(page.provider.pricingUrl ? { url: page.provider.pricingUrl } : {}),
        },
        citation: [...new Set(page.facts.map((fact) => fact.url))],
      },
    ],
    body,
  });
}

/** The comparison's sections, in the order a reader looking for free use wants them. */
const FREE_TIER_GROUPS: readonly {
  verdict: FreeTierRecord['verdict'];
  id: string;
  heading: string;
  lede: string;
}[] = [
  {
    verdict: 'ongoing',
    id: 'ongoing',
    heading: 'Free LLM APIs you can keep using',
    lede: 'An ongoing free tier: some models cost nothing, within limits, with no end date stated.',
  },
  {
    verdict: 'one-time',
    id: 'trial-credits',
    heading: 'One-time free credits',
    lede: 'A starting allowance that runs out or expires. After that you pay.',
  },
  {
    verdict: 'unclear',
    id: 'unclear',
    heading: 'Unclear from the provider\u2019s own pages',
    lede: 'The provider\u2019s pages contradict each other or leave the terms out. This is what they do say.',
  },
  {
    verdict: 'none',
    id: 'no-free-api',
    heading: 'No free API',
    lede: 'You pay, usually in advance, before your first real request.',
  },
];

/** The page the headline answer was read on, and the last day its wording was seen there. */
function freeTierSource(entry: FreeTierPage): string {
  const fact = entry.facts.find((f) => entry.record.basis.verdict.includes(f.id)) ?? entry.facts[0];
  if (!fact) return '';
  const link = `<a href="${escapeHtml(fact.url)}" rel="nofollow noopener">${escapeHtml(sourceHost(fact.url))}</a>`;
  return fact.check.status === 'missing'
    ? `${link}<br>under review since ${dateTag(fact.check.changedOn ?? fact.check.lastConfirmed)}`
    : `${link}<br>checked ${dateTag(fact.check.lastConfirmed)}`;
}

function freeTierGroup(
  group: (typeof FREE_TIER_GROUPS)[number],
  entries: readonly FreeTierPage[],
  ctx: RenderContext,
): string {
  if (entries.length === 0) return '';
  // A provider with nothing free has no free-use limits to list.
  const limits = group.verdict !== 'none';
  const rows = entries
    .map(
      (entry) => `            <tr>
              <td><a href="${escapeHtml(href(ctx, entry.path))}">${escapeHtml(entry.provider.name)}</a></td>
              <td>${escapeHtml(entry.record.whatsFree)}</td>${
                limits
                  ? `
              <td>${entry.record.limits ? escapeHtml(entry.record.limits) : '<span class="muted">Not published</span>'}</td>`
                  : ''
              }
              <td>${escapeHtml(CARD_LABEL[entry.record.card])}</td>
              <td>${escapeHtml(TRAINING_LABEL[entry.record.training])}${entry.record.trainingNote ? '<sup>*</sup>' : ''}</td>
              <td class="small">${freeTierSource(entry)}</td>
            </tr>`,
    )
    .join('\n');
  return `        <h2 id="${group.id}">${escapeHtml(group.heading)}</h2>
        <p>${verdictBadge(group.verdict)} ${escapeHtml(group.lede)}</p>
        <div class="card tablewrap" tabindex="0">
          <table>
            <thead><tr><th>Provider</th><th>What is free</th>${limits ? '<th>Limits</th>' : ''}<th>Card or payment to start</th><th>Free use trains models</th><th>Source</th></tr></thead>
            <tbody>
${rows}
            </tbody>
          </table>
        </div>`;
}

export function renderFreeTierIndex(set: FreeTierPageSet, ctx: RenderContext): string {
  const page = set.index;
  const crumbs: Crumb[] = [
    { label: 'PromptSpend', path: '/' },
    { label: NAV_LABELS.freeTiers, path: null },
  ];
  const count = (verdict: FreeTierRecord['verdict']) =>
    set.pages.filter((p) => p.record.verdict === verdict).length;
  const unclear = count('unclear');
  const verb = (n: number, one: string, many: string) => (n === 1 ? one : many);
  const faqs = freeTierIndexFaq(set.pages);

  const groups = FREE_TIER_GROUPS.map((group) =>
    freeTierGroup(
      group,
      set.pages.filter((entry) => entry.record.verdict === group.verdict),
      ctx,
    ),
  )
    .filter(Boolean)
    .join('\n');
  const notes = set.pages
    .filter((entry) => entry.record.trainingNote)
    .map(
      (entry) =>
        `        <p class="small muted"><sup>*</sup> ${escapeHtml(entry.provider.name)}: ${escapeHtml(entry.record.trainingNote!.replace(/\.$/, ''))}.</p>`,
    )
    .join('\n');

  const body = `      ${breadcrumbHtml(ctx, crumbs)}
      <main id="main">
        <h1>${escapeHtml(page.heading)}</h1>
        <p class="lede">Of ${set.pages.length} providers, ${count('ongoing')} ${verb(count('ongoing'), 'has', 'have')} an ongoing free tier, ${count('one-time')} ${verb(count('one-time'), 'gives', 'give')} one-time credit, ${count('none')} ${verb(count('none'), 'has', 'have')} none, and ${unclear} ${verb(unclear, 'is', 'are')} unclear because the provider&rsquo;s own pages don&rsquo;t settle it. Each row links to the provider&rsquo;s own page, and each name opens the full answer in the provider&rsquo;s own words.</p>
${groups}
        <h2>How to read the tables</h2>
        <p>&ldquo;Not published&rdquo; and &ldquo;Not stated&rdquo; mean we looked on the provider&rsquo;s own pages and could not find it; we don&rsquo;t fill the gap with a guess. &ldquo;Trains models&rdquo; means the provider says it may use free-tier prompts and responses to train or improve its models.</p>
${notes}
        <p>Free tiers change often and are phrased loosely. We re-read every source each morning and mark any wording that has disappeared.</p>
        <h2>When the free part runs out</h2>
        <ul class="plain">
          <li><a href="${escapeHtml(href(ctx, TOKEN_COUNTER_PATH))}">Token counter</a>: see how many tokens your prompts use, and so how far a free allowance goes.</li>
          <li><a href="${escapeHtml(href(ctx, '/models/'))}">Every model by price</a>, cheapest first.</li>
          <li><a href="${escapeHtml(href(ctx, '/providers/'))}">Every provider&rsquo;s pricing</a>.</li>
        </ul>
${faqSection(faqs)}      </main>`;

  return layout(ctx, {
    pageType: 'hub',
    path: page.path,
    title: page.title,
    description: page.description,
    graph: [
      breadcrumbLd(ctx, crumbs, page.path),
      ...faqLd(faqs),
      {
        '@type': 'CollectionPage',
        name: page.heading,
        url: absolute(ctx, page.path),
        description: page.description,
        dateModified: page.lastmod,
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: set.pages.length,
          itemListElement: set.pages.map((entry, index) => ({
            '@type': 'ListItem',
            position: index + 1,
            name: `${entry.provider.name} free tier`,
            url: absolute(ctx, entry.path),
          })),
        },
      },
    ],
    body,
  });
}
