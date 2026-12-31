/**
 * PromptSpend public pricing API, and the developer hub that documents it.
 *
 * Why this exists at all: the most valuable thing this project owns is not the
 * calculator, it is a machine-readable LLM pricing catalog that re-checks itself
 * every morning and shows its sources. Published as a documented, versioned,
 * keyless API, that catalog becomes something other developers depend on and
 * link to from README files and blog posts — which is the strongest organic
 * ranking signal there is, and the hardest one to fake. A redirect from this
 * domain to the calculator earned none of it.
 *
 * The routing is a switch, as in the alerts Worker. There are a dozen endpoints; a
 * router dependency would be larger than the thing it routes.
 */

import { badgeContent, renderBadgeSvg, shieldsEndpoint, type BadgeContent } from './badge';
import {
  EMBED_CALCULATOR_PATH,
  embedCalculatorHtml,
  embedUnavailableHtml,
} from '../../src/lib/embed/calculator';
import { DATA_LICENSE } from '../../src/lib/license';
import { isCalendarDate, type PriceHistory } from '../../src/lib/pricing/history';
import { securityTxt } from '../../src/lib/securityTxt';
import {
  CHANGE_KINDS,
  changeRow,
  filterModels,
  priceCsv,
  priceRows,
  readCatalog,
  readHistory,
  readSyncStatus,
  type CatalogRead,
  type ModelFilter,
} from './catalog';
import { DOCS_CSS, docsPage, llmsTxt } from './docs';
import type { Env } from './env';
import { TRACKING_JS, TRACKING_SCRIPT_PATH } from './tracking';
import {
  ApiError,
  LICENSE_LINK,
  corsHeaders,
  errorResponse,
  framedHtml,
  html,
  json,
  text,
  withEtag,
} from './http';
import { INDEXNOW_KEY } from './indexnow';
import { RETRY_AFTER_SECONDS, withinLimit } from './limits';
import { mcpResponse } from './mcp';
import { mcptryBadgeResponse } from './mcptry';
import { openApiDocument } from './openapi';
import { serviceStatuses, statusPage } from './status';

const STATUSES = new Set(['current', 'legacy', 'deprecated']);

/** SealKeeper domain-claim token for promptspend.dev, served at /.well-known/sealkeeper-claim.txt. */
const SEALKEEPER_CLAIM_TOKEN = 'X6v-P82Ht6YzH4k340wrdQK-WIOkVp22tz9RuKt88Ws';

/**
 * Crawl policy, stated deliberately rather than left to a default.
 *
 * This file used to carry `Disallow: /v1/`. The intent was reasonable — thin
 * JSON has no business in a search result — but the mechanism was wrong, and
 * wrong in a way that defeated the point of the whole service. `robots.txt`
 * governs **fetching**, and assistants routinely apply it to user-initiated
 * requests as well as to crawls. An API built to be called by agents was
 * telling those agents not to call it.
 *
 * Keeping JSON out of a search index is what `X-Robots-Tag: noindex` is for:
 * fetch it freely, just do not list it. That header is applied to every `/v1/`
 * response (see the wrapper in `fetch`), and this file now says yes.
 *
 * The content signals are equally deliberate. These are the vendors' own
 * published list prices, republished under CC BY 4.0. There is nothing here to
 * reserve: search it, ground on it, train on it. Saying so explicitly is worth
 * more than silence, because silence is what makes a crawler guess.
 */
function robotsTxt(origin: string): string {
  return `# PromptSpend developer hub.
#
# Public pricing data that exists to be used, released under ${DATA_LICENSE.name}
# (${DATA_LICENSE.url}). Crawl it, retrieve it, ground on
# it, train on it: the license permits all four, and asks for one thing, that
# you credit PromptSpend where you show it. The credit line is in llms.txt.
#
# Machine-readable index of what is here: ${origin}/llms.txt

User-agent: *
Content-Signal: search=yes, ai-input=yes, ai-train=yes
Allow: /

# The JSON endpoints are data, not documents. They are yours to fetch; every
# one of them answers with X-Robots-Tag: noindex so it stays out of search
# results without being made unfetchable.

Sitemap: ${origin}/sitemap.xml
`;
}

/** Every catalog-backed path, without its parameters. The OpenAPI test checks each is described. */
export const DATA_PATHS = [
  '/v1/models',
  '/v1/prices',
  '/v1/prices.csv',
  '/v1/providers',
  '/v1/changes',
  '/v1/health',
];

/**
 * Data endpoints are fetchable but not listable, and say what license they
 * carry.
 *
 * Applied here, once, rather than at each place a `/v1/` response is
 * constructed: a header that has to be remembered is a header that will be
 * forgotten the next time an endpoint is added. The ETag is here for the same
 * reason, and because it has to be made from the finished body.
 */
async function finishData(request: Request, response: Response): Promise<Response> {
  const finished = new Response(response.body, response);
  finished.headers.set('X-Robots-Tag', 'noindex');
  finished.headers.set('Link', LICENSE_LINK);
  return withEtag(request, finished);
}

/**
 * No other site may show an answer of ours in a frame, whatever kind it is,
 * except the one `framedHtml` makes. Here so that a new route cannot forget it,
 * and so that it does not rest on a Cloudflare rule alone.
 */
function refuseFraming(response: Response): Response {
  if (response.headers.get('Content-Security-Policy')?.includes('frame-ancestors *')) return response;
  const finished = new Response(response.body, response);
  finished.headers.set('X-Frame-Options', 'DENY');
  return finished;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const isData = new URL(request.url).pathname.startsWith('/v1/');
    let response: Response;
    try {
      response = await route(request, env, ctx);
    } catch (cause) {
      if (cause instanceof ApiError) {
        if (cause.detail) console.warn(`${cause.status} ${cause.message} — ${cause.detail}`);
        response = errorResponse(
          cause.code,
          cause.message,
          cause.code === 'rate_limited' ? { 'Retry-After': String(RETRY_AFTER_SECONDS) } : {},
        );
      } else {
        console.error('unhandled error', cause);
        response = errorResponse('internal_error', 'Something went wrong on our side.');
      }
    }
    return refuseFraming(isData ? await finishData(request, response) : response);
  },
};

/**
 * Documents served over plain http move to https.
 *
 * Until 2026-12 `http://promptspend.dev/` answered 200 with a full copy of the
 * hub whose canonical pointed at the http address itself, so Ahrefs' site audit
 * saw two home pages, each missing what the other's links supplied. Only the
 * documents move: the data endpoints, badges and MCP keep answering on http so
 * that no script or README embed that already calls them breaks. Local
 * `wrangler dev` runs on http and is left alone.
 */
function httpsRedirect(url: URL): Response | null {
  if (url.protocol !== 'http:') return null;
  if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') return null;
  if (/^\/((v1|badge|mcp)(\/|$)|status\/)/.test(url.pathname)) return null;
  const target = new URL(url);
  target.protocol = 'https:';
  return new Response(null, { status: 301, headers: { Location: target.toString() } });
}

/**
 * `www.promptspend.dev` moves to the apex, whatever was asked for.
 *
 * One hostname serves the hub, so the two never compete in search results (see
 * docs/DOMAINS.md). It goes straight to https, so a plain-http visitor makes one
 * hop rather than two. 308 for anything that is not a read, because a 301 lets a
 * client turn an MCP POST into a GET.
 */
function wwwRedirect(url: URL, method: string): Response | null {
  if (url.hostname !== 'www.promptspend.dev') return null;
  const target = new URL(url);
  target.protocol = 'https:';
  target.hostname = 'promptspend.dev';
  const status = method === 'GET' || method === 'HEAD' ? 301 : 308;
  return new Response(null, { status, headers: { Location: target.toString() } });
}

async function route(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const method = request.method.toUpperCase();

  const toApex = wwwRedirect(url, method);
  if (toApex) return toApex;

  const upgrade = httpsRedirect(url);
  if (upgrade) return upgrade;

  // The hosted MCP server speaks JSON-RPC over POST, so it is routed before the
  // read-only rule below. Every tool it exposes is still a read.
  if (path === '/mcp') return mcpResponse(request, env, ctx);

  if (method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders() });
  if (method !== 'GET' && method !== 'HEAD') {
    // Everything here is a read. Saying so is more useful than a bare 404.
    throw new ApiError('method_not_allowed', 'This API is read-only; use GET.');
  }

  // Documents that do not depend on the catalog, so they answer even when the
  // origin is down.
  switch (path) {
    case '/':
      return html(docsPage(url.origin, env.SITE_ORIGIN));
    case '/status/mcptry.svg':
      return mcptryBadgeResponse(env);
    case TRACKING_SCRIPT_PATH:
      return text(TRACKING_JS, 'text/javascript; charset=utf-8', { maxAge: 3600 });
    case '/style.css':
      return text(DOCS_CSS, 'text/css; charset=utf-8', { maxAge: 86_400 });
    case '/openapi.json':
      return json(openApiDocument(url.origin), { maxAge: 3600 });
    case '/llms.txt':
      return text(llmsTxt(url.origin, env.SITE_ORIGIN), 'text/plain; charset=utf-8', { maxAge: 3600 });
    case '/robots.txt':
      return text(robotsTxt(url.origin), 'text/plain; charset=utf-8', { maxAge: 86_400 });
    case '/.well-known/sealkeeper-claim.txt':
      // Proves to SealKeeper that this host is ours. It reads the file daily,
      // so it has to stay.
      return text(SEALKEEPER_CLAIM_TOKEN, 'text/plain; charset=utf-8', { maxAge: 300 });
    case '/.well-known/security.txt':
      return text(securityTxt(), 'text/plain; charset=utf-8', { maxAge: 86_400 });
    case `/${INDEXNOW_KEY}.txt`:
      return text(INDEXNOW_KEY, 'text/plain; charset=utf-8', { maxAge: 86_400 });
    case '/sitemap.xml':
      // One URL, and that is the honest answer: the hub is the only page here.
      // Everything else this Worker serves is data. `/v1/` is omitted from the
      // sitemap and marked noindex while remaining fetchable by agents.
      return text(
        `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${url.origin}/</loc>
    <changefreq>monthly</changefreq>
    <priority>1.0</priority>
  </url>
</urlset>
`,
        'application/xml; charset=utf-8',
        { maxAge: 86_400 },
      );
    default:
      break;
  }

  // Decide *before* reading the catalog. A request for an endpoint that does
  // not exist should cost nothing, and should not be able to report 503 because
  // the origin happened to be down — that is a confusing way to be told about a
  // typo in a URL.
  const history = /^\/v1\/models\/(.+)\/history$/.exec(path);
  const single = history ? null : /^\/v1\/models\/(.+)$/.exec(path);
  const badge = /^\/badge\/(.+)\.(svg|json)$/.exec(path);
  if (
    !single &&
    !history &&
    !badge &&
    path !== '/status' &&
    path !== EMBED_CALCULATOR_PATH &&
    !DATA_PATHS.includes(path)
  ) {
    throw new ApiError('unknown_endpoint', 'There is no such endpoint.');
  }

  // Not counted: one image proxy fetches badges for everybody's README, so a
  // limit per address would blank them all at once.
  if (badge) return badgeResponse(badge[1]!, badge[2] as 'svg' | 'json', env, ctx);

  if (path === EMBED_CALCULATOR_PATH) return embedResponse(request, env, ctx);

  if (!(await withinLimit(request, env.API_LIMITER))) {
    throw new ApiError(
      'rate_limited',
      `Too many requests from this address. Try again in ${RETRY_AFTER_SECONDS} seconds.`,
    );
  }

  if (path === '/status') return statusResponse(url, env, ctx);
  if (path === '/v1/changes') return changesResponse(url, env, ctx);
  if (history) return modelHistoryResponse(decodeId(history[1]!), url, env, ctx);

  const { read, stale, catalogAgeHours, sync } = await catalogState(env, ctx);
  const freshness = { generatedAt: read.catalog.generatedAt, stale };
  if (path === '/v1/health') {
    return json(
      {
        ok: !stale,
        generatedAt: read.catalog.generatedAt,
        fetchedAt: read.fetchedAt.toISOString(),
        stale,
        catalogAgeHours: Number(catalogAgeHours.toFixed(2)),
        syncOutcome: sync?.outcome ?? 'unknown',
        syncSucceededAt: sync?.succeededAt ?? null,
        reason: stale ? 'catalog_or_sync_freshness' : null,
        models: read.catalog.models.length,
        providers: read.catalog.providers.length,
        // Flagged rows are the ones a caller should not present as settled, so
        // the count belongs where a monitor can see it.
        needsReview: read.catalog.models.filter((model) => model.provenance.needsReview === true).length,
      },
      { freshness, maxAge: 60, warnings: unknownParameters(url, []), status: stale ? 503 : 200 },
    );
  }

  if (path === '/v1/providers') {
    const counts = new Map<string, number>();
    for (const model of read.catalog.models) {
      counts.set(model.providerId, (counts.get(model.providerId) ?? 0) + 1);
    }
    const warnings = unknownParameters(url, []);
    return json(
      {
        generatedAt: read.catalog.generatedAt,
        count: read.catalog.providers.length,
        providers: read.catalog.providers.map((provider) => ({
          ...provider,
          models: counts.get(provider.id) ?? 0,
        })),
        ...said(warnings),
      },
      { freshness, warnings },
    );
  }

  if (single) {
    const id = decodeId(single[1]!);
    const model = read.catalog.models.find((entry) => entry.id === id);
    if (!model) throw modelNotFound(id);
    // The body is the model itself, so a warning goes in the header alone.
    return json(model, { freshness, warnings: unknownParameters(url, []) });
  }

  const filter = parseFilter(url);
  const warnings = unknownParameters(url, ['provider', 'status', 'aliases']);
  // An empty list stays a 200 (see parseFilter), but a typo should not look like an answer.
  if (filter.provider && !read.catalog.providers.some((provider) => provider.id === filter.provider)) {
    warnings.push(`No provider has the id "${clip(filter.provider)}"; see /v1/providers.`);
  }
  const models = filterModels(read.catalog, filter);

  if (path === '/v1/models') {
    return json(
      { generatedAt: read.catalog.generatedAt, count: models.length, models, ...said(warnings) },
      { freshness, warnings },
    );
  }

  const filtered = { ...read.catalog, models };
  if (path === '/v1/prices') {
    const rows = priceRows(filtered);
    return json(
      {
        generatedAt: read.catalog.generatedAt,
        unit: 'USD per 1M tokens',
        count: rows.length,
        prices: rows,
        ...said(warnings),
      },
      { freshness, warnings },
    );
  }

  return text(priceCsv(filtered), 'text/csv; charset=utf-8', { freshness, warnings });
}

/** The catalog, with everything that decides whether it may be called fresh. */
async function catalogState(env: Env, ctx: ExecutionContext) {
  const [read, sync] = await Promise.all([
    readCatalog(env, ctx).catch((cause: unknown): CatalogRead => {
      throw new ApiError(
        'catalog_unavailable',
        'The pricing catalog could not be read right now. Try again shortly.',
        cause instanceof Error ? cause.message : String(cause),
      );
    }),
    readSyncStatus(env, ctx),
  ]);
  const hoursSince = (iso: string) => Math.max(0, (Date.now() - Date.parse(iso)) / 3.6e6);
  const catalogAgeHours = hoursSince(read.catalog.generatedAt);
  const syncAgeHours = sync?.succeededAt ? hoursSince(sync.succeededAt) : null;
  const stale =
    read.stale ||
    catalogAgeHours > 48 ||
    sync?.outcome === 'degraded' ||
    (syncAgeHours !== null && syncAgeHours > 48);
  return { read, sync, stale, catalogAgeHours };
}

/** The calculator for other sites. Whatever goes wrong, a reader of that site sees a sentence, not JSON. */
async function embedResponse(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  if (!(await withinLimit(request, env.API_LIMITER))) {
    const busy = await framedHtml(embedUnavailableHtml(env.SITE_ORIGIN), 429);
    busy.headers.set('Retry-After', String(RETRY_AFTER_SECONDS));
    return busy;
  }
  try {
    const { read } = await catalogState(env, ctx);
    return await framedHtml(embedCalculatorHtml(read.catalog, new Date(), env.SITE_ORIGIN));
  } catch (cause) {
    console.warn('embed: no price could be shown', cause);
    return framedHtml(embedUnavailableHtml(env.SITE_ORIGIN), 503);
  }
}

async function statusResponse(url: URL, env: Env, ctx: ExecutionContext): Promise<Response> {
  const state = await catalogState(env, ctx).catch(() => null);
  const services = await serviceStatuses(
    {
      readable: state !== null,
      stale: state?.stale ?? true,
      generatedAt: state?.read.catalog.generatedAt ?? null,
      sync: state?.sync ?? null,
    },
    env,
    ctx,
  );
  const page = html(statusPage(url.origin, env.SITE_ORIGIN, services, new Date()), {
    maxAge: 30,
    tags: false,
  });
  // The hub is the one page here meant for a search result.
  page.headers.set('X-Robots-Tag', 'noindex');
  return page;
}

async function publishedHistory(env: Env, ctx: ExecutionContext): Promise<PriceHistory> {
  try {
    return await readHistory(env, ctx);
  } catch (cause) {
    throw new ApiError(
      'history_unavailable',
      'The price history could not be read right now. Try again shortly.',
      cause instanceof Error ? cause.message : String(cause),
    );
  }
}

/** Days `/v1/changes` looks back when it is not told. */
const DEFAULT_CHANGE_DAYS = 30;

/** `/v1/changes`: what moved, newest first. */
async function changesResponse(url: URL, env: Env, ctx: ExecutionContext): Promise<Response> {
  const asked = url.searchParams.get('since');
  const kind = url.searchParams.get('change');
  const provider = url.searchParams.get('provider');
  if (asked !== null && !isCalendarDate(asked)) {
    throw new ApiError('invalid_parameter', 'since must be a real date written YYYY-MM-DD.');
  }
  if (kind !== null && !(CHANGE_KINDS as readonly string[]).includes(kind)) {
    throw new ApiError('invalid_parameter', `change must be one of ${CHANGE_KINDS.join(', ')}.`);
  }

  const history = await publishedHistory(env, ctx);
  const since =
    asked ??
    new Date(Date.parse(`${history.lastDate}T00:00:00Z`) - DEFAULT_CHANGE_DAYS * 86_400_000)
      .toISOString()
      .slice(0, 10);
  const warnings = unknownParameters(url, ['since', 'change', 'provider']);
  if (provider && !history.rows.some((row) => row.provider_id === provider)) {
    warnings.push(`No provider has the id "${clip(provider)}"; see /v1/providers.`);
  }
  const changes = history.rows
    .filter(
      (row) =>
        row.date >= since && (!kind || row.change === kind) && (!provider || row.provider_id === provider),
    )
    .map(changeRow)
    // Newest day first; within a day, the published order.
    .sort((a, b) => b.date.localeCompare(a.date));
  return json(
    {
      since,
      through: history.lastDate,
      historyBegins: history.firstDate,
      count: changes.length,
      changes,
      ...said(warnings),
    },
    { warnings },
  );
}

/** `/v1/models/{id}/history`: every recorded change to one model, oldest first. Retired models included. */
async function modelHistoryResponse(
  id: string,
  url: URL,
  env: Env,
  ctx: ExecutionContext,
): Promise<Response> {
  const history = await publishedHistory(env, ctx);
  const changes = history.rows.filter((row) => row.model_id === id).map(changeRow);
  if (changes.length === 0) throw modelNotFound(id);
  const warnings = unknownParameters(url, []);
  return json(
    {
      model: id,
      through: history.lastDate,
      historyBegins: history.firstDate,
      count: changes.length,
      changes,
      ...said(warnings),
    },
    { warnings },
  );
}

function decodeId(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    throw new ApiError('invalid_model_id', 'That model id is not a valid URL-encoded string.');
  }
}

/** A caller's own text, short enough to repeat back. */
function clip(value: string): string {
  return value.length > 100 ? `${value.slice(0, 99)}…` : value;
}

const modelNotFound = (id: string) => new ApiError('model_not_found', `Model "${clip(id)}" not found.`);

/** `warnings` appears in a body only when there is one. */
function said(warnings: string[]): { warnings?: string[] } {
  return warnings.length > 0 ? { warnings } : {};
}

/**
 * Names query parameters this endpoint does not have.
 *
 * A warning and not a 400: `?limit=5` used to be ignored in silence, which is
 * the fault, but callers add cache-busters of their own and refusing those
 * would break programs that work today.
 */
function unknownParameters(url: URL, known: string[]): string[] {
  const unknown = [...new Set(url.searchParams.keys())].filter((name) => !known.includes(name));
  if (unknown.length === 0) return [];
  const names = unknown
    .slice(0, 5)
    .map((name) => `"${name.slice(0, 40)}"`)
    .join(', ');
  return [
    `Ignored: ${names}. ${known.length > 0 ? `This endpoint accepts ${known.join(', ')}.` : 'This endpoint takes no parameters.'}`,
  ];
}

/**
 * `/badge/<model>.svg` and `/badge/<model>.json` (a shields.io "endpoint").
 *
 * Handled ahead of the freshness/ETag machinery below: a badge embedded in a
 * README is fetched by GitHub's Camo proxy, which does not send conditional
 * request headers back to the origin, so there is no caller here to serve a
 * 304 to. `Cache-Control: no-cache` instead — Camo must revalidate on every
 * fetch rather than trust a cached image showing yesterday's date, which is
 * the one failure this product cannot afford.
 *
 * A catalog read failure still answers with a badge, not a 503 with a JSON
 * body: whatever is consuming this URL is an `<img>` tag, and an error body
 * only leaves it showing a broken-image icon regardless of status code.
 */
async function badgeResponse(
  rawId: string,
  ext: 'svg' | 'json',
  env: Env,
  ctx: ExecutionContext,
): Promise<Response> {
  let id: string;
  try {
    id = decodeURIComponent(rawId);
  } catch {
    id = rawId;
  }

  let content: BadgeContent;
  try {
    const { catalog } = await readCatalog(env, ctx);
    content = badgeContent(priceRows(catalog).find((row) => row.id === id));
  } catch {
    content = { label: 'promptspend', message: 'catalog unavailable', color: 'lightgrey' };
  }

  const headers: Record<string, string> = { 'Cache-Control': 'no-cache', ...corsHeaders() };
  if (ext === 'svg') {
    return new Response(renderBadgeSvg(content), {
      headers: { ...headers, 'Content-Type': 'image/svg+xml; charset=utf-8' },
    });
  }
  return new Response(JSON.stringify(shieldsEndpoint(content)), {
    headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8' },
  });
}

function parseFilter(url: URL): ModelFilter {
  const provider = url.searchParams.get('provider') ?? undefined;
  const status = url.searchParams.get('status') ?? undefined;
  const aliases = url.searchParams.get('aliases') ?? 'exclude';

  if (status !== undefined && !STATUSES.has(status)) {
    throw new ApiError('invalid_parameter', `status must be one of ${[...STATUSES].join(', ')}.`);
  }
  if (aliases !== 'include' && aliases !== 'exclude') {
    throw new ApiError('invalid_parameter', 'aliases must be "include" or "exclude".');
  }
  // A provider id that matches nothing returns an empty list rather than a 400:
  // "no models from x" is a legitimate answer, and 400 would make a caller
  // enumerating providers look like it had a bug.
  return { provider, status, primaryOnly: aliases === 'exclude' };
}
