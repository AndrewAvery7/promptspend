/**
 * The kind of page a visit landed on, sent to Google Analytics as `page_type`
 * with the configuration and every page view, so reports can group the site's
 * ~300 addresses into the handful of page kinds that matter ("comparison
 * page", "model page").
 *
 * A small closed list, never free text: the value is one of the labels below,
 * chosen by PromptSpend's own build, and says nothing about the visitor.
 *
 * Every page declares its own type in `<meta name="ps:page-type">`: the
 * generated pages through `layout()` in `src/lib/seo/render.ts` (which refuses
 * a page without one), the calculator and the Receipt page in their HTML
 * files. `npm run check:seo` reads every page in the built site and fails if
 * one has no type, an unknown type, or a type its address does not match
 * (`pageTypeForPath`, which only the build and the tests use, so it stays out
 * of the browser code). A page that somehow declares none is sent as `other`.
 *
 * This module has no imports, because the build scripts read it too.
 */
export const PAGE_TYPES = [
  /** The calculator, `/`. */
  'home',
  /** The Receipt page, `/receipt/`. */
  'receipt',
  /** One model, `/models/<slug>/`. */
  'model',
  /** One provider, `/providers/<id>/`. */
  'provider',
  /** One pair, `/compare/<a>-vs-<b>/`, including retired pairs' signposts. */
  'comparison',
  /** One image model, `/images/<id>/`. */
  'image-model',
  /** One pair of image models, `/images/compare/<a>-vs-<b>/`. */
  'image-comparison',
  /** One video model, `/video/<id>/`. */
  'video-model',
  /** One pair of video models, `/video/compare/<a>-vs-<b>/`. */
  'video-comparison',
  /** One provider's free tier, `/providers/<id>/free/`. */
  'free-tier',
  /** One article, `/writing/<slug>/`. */
  'article',
  /** A list of other pages: models, providers, comparisons, free tiers, writing, image and video models, image and video comparisons. */
  'hub',
  /** The open-data page, `/data/`. */
  'data',
  /** The price-changes page, `/changes/`. */
  'changes',
  /** The token counter, `/token-counter/`. */
  'token-counter',
  /** The apps page, `/app/`. */
  'app',
  'about',
  'corrections',
  'privacy',
  'support',
  'topics',
  /** A page for one way to use the catalog outside the calculator: `/mcp/`, `/api/`, `/alerts/`, `/github-action/`. */
  'feature',
  /** The page served for an address that does not exist. */
  'not-found',
  /** Only ever the fallback for an address none of the above matches. No generated page uses it. */
  'other',
] as const;

export type PageType = (typeof PAGE_TYPES)[number];

/** The `<meta name>` every page declares its type in. */
export const PAGE_TYPE_META = 'ps:page-type';

export function isPageType(value: unknown): value is PageType {
  return typeof value === 'string' && (PAGE_TYPES as readonly string[]).includes(value);
}

/** The pages whose type is their own top-level folder's name. */
const SINGLE_PAGES: Readonly<Record<string, PageType>> = {
  receipt: 'receipt',
  data: 'data',
  changes: 'changes',
  'token-counter': 'token-counter',
  // A token counter with prices for one family, so it reports as one.
  'claude-token-cost-calculator': 'token-counter',
  app: 'app',
  about: 'about',
  // The questions page explains the same method as About, so it reports as
  // About: a new page type would be a new value sent to Google Analytics.
  faq: 'about',
  // The terms say who runs the site and on what terms; the accessibility page
  // says what works and how to report a barrier. Same reason as the questions page.
  terms: 'about',
  // How accurate the prices are, and how to test cost code against them.
  accuracy: 'about',
  'cost-math': 'about',
  corrections: 'corrections',
  privacy: 'privacy',
  support: 'support',
  accessibility: 'support',
  topics: 'topics',
  mcp: 'feature',
  api: 'feature',
  alerts: 'feature',
  'github-action': 'feature',
  'subscription-or-api': 'feature',
  'check-a-bill': 'feature',
  // Lists of prices, one row a model, like the image and video lists.
  'speech-to-text': 'hub',
  'text-to-speech': 'hub',
  reranking: 'hub',
  embed: 'feature',
  // Not published yet: see src/lib/seo/price-sites-page.ts.
  'llm-price-sites-compared': 'feature',
  // The price index is a dataset with a page around it, so it reports as data.
  'price-index': 'data',
};

/** The folders that hold one page per item, with a list page at their root. */
const COLLECTIONS: Readonly<Record<string, PageType>> = {
  models: 'model',
  providers: 'provider',
  compare: 'comparison',
  'free-tiers': 'free-tier',
  writing: 'article',
  // Each job page is a ranked list of models, so it reports as a list too.
  cheapest: 'hub',
};

/**
 * The type a path stands for, from the address alone. `basePath` is the site's
 * base (`/`, or `/promptspend/` on the project-pages build).
 */
export function pageTypeForPath(pathname: string, basePath = '/'): PageType {
  const base = basePath.endsWith('/') ? basePath : `${basePath}/`;
  let rest = pathname.startsWith(base) ? pathname.slice(base.length) : pathname.replace(/^\//, '');
  rest = rest.replace(/index\.html$/, '');
  if (rest === '') return 'home';
  if (rest === '404.html') return 'not-found';
  const parts = rest.split('/').filter(Boolean);
  // The image section: its list pages, then one model or one pair.
  if (parts[0] === 'images') {
    if (parts.length === 1 || (parts.length === 2 && parts[1] === 'compare')) return 'hub';
    if (parts.length === 2) return 'image-model';
    if (parts.length === 3 && parts[1] === 'compare') return 'image-comparison';
    return 'other';
  }
  // The video section, laid out the same way.
  if (parts[0] === 'video') {
    if (parts.length === 1 || (parts.length === 2 && parts[1] === 'compare')) return 'hub';
    if (parts.length === 2) return 'video-model';
    if (parts.length === 3 && parts[1] === 'compare') return 'video-comparison';
    return 'other';
  }
  if (parts.length === 1) {
    const single = SINGLE_PAGES[parts[0]!];
    if (single) return single;
    if (COLLECTIONS[parts[0]!]) return 'hub';
  }
  if (parts.length === 2 && COLLECTIONS[parts[0]!]) return COLLECTIONS[parts[0]!]!;
  if (parts.length === 3 && parts[0] === 'providers' && parts[2] === 'free') return 'free-tier';
  return 'other';
}

/**
 * This page's type: the one it declares, or `other` if it declares none.
 * Anything not on the list is never passed on.
 */
export function pageTypeOf(doc: Pick<Document, 'querySelector'>): PageType {
  const declared = doc.querySelector(`meta[name="${PAGE_TYPE_META}"]`)?.getAttribute('content');
  return isPageType(declared) ? declared : 'other';
}
