/**
 * Reading the pricing catalog, once per five minutes per edge location.
 *
 * The catalog is a static file on the site rather than something bundled into
 * this Worker. That is the whole design decision, so it is worth stating why:
 *
 * - **Bundled** would be faster and would mean this API is only as fresh as its
 *   last deploy. The prices change on a daily cron that has nothing to do with
 *   this Worker, so a bundled copy would need a deploy every morning to stay
 *   true — and the failure mode of forgetting is an API confidently serving
 *   last week's numbers.
 * - **Fetched** costs one origin request per edge per five minutes and is
 *   always exactly as current as the site.
 *
 * There is deliberately **no bundled fallback**. A snapshot baked in at deploy
 * time could be months old, and "here are some prices, they might be from
 * March" is worse than an honest 503. What there *is* instead: a cached copy
 * kept for a day, served with an explicit staleness header if the origin cannot
 * be reached. Stale-but-dated beats absent; stale-and-undated does not.
 */

import { validateCatalog, type Model, type PricingCatalog } from '../../src/lib/pricing/types';
import { effectivePricing } from '../../src/lib/engine/cost';
import { csvDocument } from '../../src/lib/engine/csv';
import type { Env } from './env';
import { isPriceHistory, type HistoryRow, type PriceHistory } from '../../src/lib/pricing/history';
import { isSyncStatus, type SyncStatus } from '../../packages/core/src/pricing/health';

/** How long a cached copy is retained, as opposed to how long it stays fresh. */
const CACHE_SECONDS = 86_400;

/** Header carrying the moment the cached body was fetched from the origin. */
const FETCHED_AT = 'X-PromptSpend-Fetched-At';

/**
 * A synthetic key, on a host that is never actually requested.
 *
 * This must NOT be `CATALOG_URL`, and the reason is subtle enough to have
 * shipped: in Workers, `caches.default` and the cache behind `fetch()` are the
 * same cache, keyed by URL. Storing under the catalog's own URL meant every
 * `cache.put` overwrote the entry `fetch()` reads from — with our own
 * `max-age=86400` on it. The Worker then "revalidated" every five minutes by
 * reading back its own day-old copy, stamped it with a new `fetchedAt`, and
 * reported `stale: false`. Freshness looked perfect and the body never moved.
 *
 * In production it served a catalog eighteen minutes out of date while the site
 * had the new one. The tests missed it because they stub `fetch`, so no
 * subrequest ever touched the cache — which is exactly the class of bug a stub
 * hides.
 */
export const CACHE_KEY = 'https://catalog.promptspend.dev/__cache/pricing/v1';
export const SYNC_CACHE_KEY = 'https://catalog.promptspend.dev/__cache/sync-status/v1';

export interface CatalogRead {
  catalog: PricingCatalog;
  /** When this copy was pulled from the site. */
  fetchedAt: Date;
  /** True when the origin was unreachable and a retained copy was served. */
  stale: boolean;
}

/** Zero is a legitimate setting — "revalidate on every request" — so the guard
 *  is `>= 0`, not `> 0`. It is also what makes the stale path testable. */
function freshSeconds(env: Env): number {
  const parsed = Number(env.FRESH_SECONDS);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 300;
}

/**
 * The catalog, from the edge cache when it is fresh enough.
 *
 * `caches.default` is per-colo, so a busy location revalidates every five
 * minutes and a quiet one may go longer between origin hits — which is exactly
 * the behavior wanted from a file that changes once a day.
 */
export async function readCatalog(env: Env, ctx?: ExecutionContext): Promise<CatalogRead> {
  const key = new Request(CACHE_KEY, { method: 'GET' });
  const cache = caches.default;
  const cached = await cache.match(key);

  if (cached) {
    const fetchedAt = new Date(cached.headers.get(FETCHED_AT) ?? 0);
    const age = (Date.now() - fetchedAt.getTime()) / 1000;
    if (age < freshSeconds(env)) {
      return { catalog: (await cached.json()) as PricingCatalog, fetchedAt, stale: false };
    }

    // Past its freshness window. Try the origin; if that fails, the retained
    // copy is still the best answer available, labeled as such.
    try {
      return await fetchAndStore(env, key, cache, ctx);
    } catch {
      return { catalog: (await cached.json()) as PricingCatalog, fetchedAt, stale: true };
    }
  }

  return fetchAndStore(env, key, cache, ctx);
}

/** Read the independently published sync-health manifest on the same bounded cache. */
export async function readSyncStatus(env: Env, ctx?: ExecutionContext): Promise<SyncStatus | null> {
  const key = new Request(SYNC_CACHE_KEY, { method: 'GET' });
  const cache = caches.default;
  const cached = await cache.match(key);
  if (cached) {
    const fetchedAt = new Date(cached.headers.get(FETCHED_AT) ?? 0);
    if ((Date.now() - fetchedAt.getTime()) / 1000 < freshSeconds(env)) {
      const value: unknown = await cached.json();
      return isSyncStatus(value) ? value : null;
    }
  }

  try {
    const response = await fetch(env.SYNC_STATUS_URL, { cache: 'no-store' });
    if (!response.ok || !(response.headers.get('content-type') ?? '').includes('json')) return null;
    const body = await response.text();
    const value: unknown = JSON.parse(body);
    if (!isSyncStatus(value)) return null;
    const store = new Response(body, {
      headers: {
        'Cache-Control': `public, max-age=${CACHE_SECONDS}`,
        'Content-Type': 'application/json; charset=utf-8',
        [FETCHED_AT]: new Date().toISOString(),
      },
    });
    const put = cache.put(key, store);
    if (ctx) ctx.waitUntil(put);
    else await put;
    return value;
  } catch {
    if (!cached) return null;
    const value: unknown = await cached.json();
    return isSyncStatus(value) ? value : null;
  }
}

/**
 * How many times the origin is asked before the read is called a failure.
 *
 * Two, because the failure that prompted this did not reproduce. On 2026-08-03
 * the catalog URL returned the site's own HTML once; roughly eighteen fetches
 * immediately afterwards — from Node, from the editor's own runtime, and from
 * curl — all returned the catalog. **The cause was never established.** A deploy
 * in flight and a CDN edge without the file yet are both plausible and neither
 * was confirmed, so nothing here claims either.
 *
 * What is known is the shape of the failure: one bad response turned into a
 * Worker serving a 5xx. Retrying once is a response to that fact rather than to
 * a diagnosis.
 *
 * This is not a second cache. Nothing older is being served; a single read is
 * given one more chance before the layer above falls back to what it retained.
 */
const ATTEMPTS = 2;
const RETRY_DELAY_MS = 400;

/** One read of the origin: fetched, type-checked, parsed and validated. */
async function readOrigin(url: string): Promise<{ body: string; parsed: unknown }> {
  // `no-store`: this subrequest must never be served from, or written to,
  // Cloudflare's cache. Caching is what the layer above already does, with a
  // freshness window we control and a `fetchedAt` stamp we can reason about.
  //
  // Two caching layers is one too many, and the second one bit: the previous
  // version stored under the catalog's own URL, which is the same key
  // `fetch()` reads from, and tagged it `max-age=86400`. Every revalidation
  // then read back our own day-old copy. Worse, fixing the key alone was not
  // enough — the poisoned entry outlives the deploy that created it, so the
  // only reliable repair is to stop consulting that cache.
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(`catalog origin returned HTTP ${response.status}`);
  }

  // Checked before parsing so the error reports what arrived. Letting
  // `JSON.parse` fail produces `Unexpected token '<'`, which is true and tells
  // whoever reads the Worker's logs nothing about a web page having arrived
  // where a catalog should be.
  //
  // The message states the status, the type and the first bytes, and stops
  // there. Naming a cause it cannot know is the mistake that produced this
  // whole episode; an error that reports only what it saw is one the next
  // reader can diagnose from — and this one reaches a log nobody is watching
  // live, so it has to carry its own evidence.
  const contentType = response.headers.get('content-type') ?? '(none)';
  if (!contentType.includes('json')) {
    const preview = (await response.text()).slice(0, 80).replace(/\s+/g, ' ');
    throw new Error(
      `Expected JSON from ${url} but got HTTP ${response.status} ` +
        `with content-type "${contentType}". Body began: ${preview}`,
    );
  }

  const body = await response.text();
  const parsed: unknown = JSON.parse(body);
  // The same rules the site enforces at load. An API that will serve anything
  // its upstream hands it has no more integrity than that upstream.
  const errors = validateCatalog(parsed);
  if (errors.length > 0) {
    throw new Error(`catalog failed validation: ${errors.slice(0, 3).join('; ')}`);
  }

  return { body, parsed };
}

async function fetchAndStore(
  env: Env,
  key: Request,
  cache: Cache,
  ctx?: ExecutionContext,
): Promise<CatalogRead> {
  let lastError: unknown;
  let read: { body: string; parsed: unknown } | undefined;

  for (let attempt = 1; attempt <= ATTEMPTS && read === undefined; attempt += 1) {
    try {
      read = await readOrigin(env.CATALOG_URL);
    } catch (cause) {
      lastError = cause;
      if (attempt < ATTEMPTS) await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    }
  }
  if (read === undefined) throw lastError;

  const { body, parsed } = read;
  const fetchedAt = new Date();
  const store = new Response(body, {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': `public, max-age=${CACHE_SECONDS}`,
      [FETCHED_AT]: fetchedAt.toISOString(),
    },
  });
  const put = cache.put(key, store);
  if (ctx) ctx.waitUntil(put);
  else await put;

  return { catalog: parsed as PricingCatalog, fetchedAt, stale: false };
}

// ------------------------------------------------------------- projections

/**
 * The flat shape most callers want: one row, one model, only numbers.
 *
 * `input` and `output` are the rates in force on the day of the request, not
 * the standard ones. A caller reading this shape is asking what a token costs
 * today and has nowhere to put a promotional window, so quoting the standard
 * rate during one would answer a question nobody asked. `/v1/models` still
 * returns the full `pricing` object, promotion and all, for callers that want
 * to do their own arithmetic.
 *
 * When a promotion is running, `promotionalUntil` carries the date it lapses
 * and `standardInput` / `standardOutput` carry the rates that take over. All
 * three are null the rest of the time, which is most of the time.
 */
export interface PriceRow {
  id: string;
  provider: string;
  displayName: string;
  input: number;
  output: number;
  cachedInput: number | null;
  cacheWrite: number | null;
  cacheWrite1h: number | null;
  cacheStoragePerMillionTokenHour: number | null;
  contextWindow: number;
  maxInput: number | null;
  maxOutput: number | null;
  limitsSource: string | null;
  status: string;
  lastVerified: string;
  promotionalUntil: string | null;
  standardInput: number | null;
  standardOutput: number | null;
  /** Specialized-model group ('healthcare', 'legal', 'life-sciences',
   *  'cybersecurity'), or null for a general-purpose model. Added 2026-12-17. */
  specialty: string | null;
  /** The general model a specialized configuration is based on, when known. */
  basedOn: string | null;
  /** Who can use a specialized model, in one line. */
  access: string | null;
  /** True when the token limits are an estimate (see the catalog's limitsNote). */
  limitsEstimated: boolean;
  /** 'vendor' when `lastVerified` is the day the price was read on the vendor's
   *  own page; a feed's name when it is only the day the feed listed it.
   *  Added 2026-12-29. */
  source: string;
  /** True when the price is waiting for a human check. Do not present it as settled. */
  needsReview: boolean;
  /** The day the published rate last moved, or null when no change is on record. */
  lastChanged: string | null;
  /** True when a long request is billed at higher rates; `/v1/models` has them. */
  hasLongContextRates: boolean;
}

export function priceRows(catalog: PricingCatalog, asOf: Date = new Date()): PriceRow[] {
  return catalog.models.map((model) => {
    const rates = effectivePricing(model.pricing, asOf);
    const promoted = rates !== model.pricing;
    return {
      id: model.id,
      provider: model.providerId,
      displayName: model.displayName,
      input: rates.input,
      output: rates.output,
      cachedInput: rates.cachedInput ?? null,
      cacheWrite: rates.cacheWrite ?? null,
      cacheWrite1h: model.pricing.cacheWrite1h ?? null,
      cacheStoragePerMillionTokenHour: rates.cacheStoragePerMillionTokenHour ?? null,
      contextWindow: model.contextWindow,
      maxInput: model.maxInput ?? null,
      maxOutput: model.maxOutput ?? null,
      limitsSource: model.limitsSource ?? null,
      status: model.status,
      lastVerified: model.provenance.lastVerified,
      promotionalUntil: promoted ? (model.pricing.intro?.until ?? null) : null,
      standardInput: promoted ? model.pricing.input : null,
      standardOutput: promoted ? model.pricing.output : null,
      specialty: model.specialty ?? null,
      basedOn: model.basedOn ?? null,
      access: model.access ?? null,
      limitsEstimated: model.limitsEstimated === true,
      source: model.provenance.source,
      needsReview: model.provenance.needsReview === true,
      lastChanged: model.provenance.lastChanged ?? null,
      hasLongContextRates: model.pricing.longContext !== undefined,
    };
  });
}

// Appended rather than inserted: a reader taking the first eleven columns
// positionally keeps working, and gains the promotional ones only if it looks.
export const CSV_COLUMNS: (keyof PriceRow)[] = [
  'id',
  'provider',
  'displayName',
  'input',
  'output',
  'cachedInput',
  'cacheWrite',
  'contextWindow',
  'maxOutput',
  'status',
  'lastVerified',
  'promotionalUntil',
  'standardInput',
  'standardOutput',
  'cacheStoragePerMillionTokenHour',
  'cacheWrite1h',
  'maxInput',
  'limitsSource',
  'specialty',
  'basedOn',
  'access',
  'limitsEstimated',
  'source',
  'needsReview',
  'lastChanged',
  'hasLongContextRates',
];

/**
 * RFC 4180, through the site's own encoder. It also stops a spreadsheet from
 * running a cell as a formula: display names come partly from outside feeds.
 */
export function priceCsv(catalog: PricingCatalog): string {
  return csvDocument([
    CSV_COLUMNS,
    ...priceRows(catalog).map((row) => CSV_COLUMNS.map((column) => row[column])),
  ]);
}

export interface ModelFilter {
  provider?: string | undefined;
  status?: string | undefined;
  /** Exclude routing aliases, which are the same product under another id. */
  primaryOnly: boolean;
}

export function filterModels(catalog: PricingCatalog, filter: ModelFilter): Model[] {
  return catalog.models.filter((model) => {
    if (filter.primaryOnly && model.aliasOf !== undefined) return false;
    if (filter.provider && model.providerId !== filter.provider) return false;
    if (filter.status && model.status !== filter.status) return false;
    return true;
  });
}

export const HISTORY_CACHE_KEY = 'https://catalog.promptspend.dev/__cache/price-history/v1';

/** The history file sits beside the catalog on the site. */
export function historyUrl(env: Env): string {
  return env.CATALOG_URL.replace(/pricing\.json$/, 'price-history.json');
}

/**
 * The published price history, for `get_price` with `as_of`. Same bounded cache
 * as the catalog, under its own synthetic key. A past date's answer does not
 * age, so a retained copy is served when the origin cannot be reached.
 */
export async function readHistory(env: Env, ctx?: ExecutionContext): Promise<PriceHistory> {
  const key = new Request(HISTORY_CACHE_KEY, { method: 'GET' });
  const cache = caches.default;
  const cached = await cache.match(key);
  if (cached) {
    const fetchedAt = new Date(cached.headers.get(FETCHED_AT) ?? 0);
    if ((Date.now() - fetchedAt.getTime()) / 1000 < freshSeconds(env)) {
      const value: unknown = await cached.json();
      if (isPriceHistory(value)) return value;
    }
  }
  try {
    const url = historyUrl(env);
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) throw new Error(`price history origin returned HTTP ${response.status}`);
    if (!(response.headers.get('content-type') ?? '').includes('json'))
      throw new Error(`Expected JSON from ${url}`);
    const body = await response.text();
    const value: unknown = JSON.parse(body);
    if (!isPriceHistory(value)) throw new Error(`${url} is not a price history`);
    const store = new Response(body, {
      headers: {
        'Cache-Control': `public, max-age=${CACHE_SECONDS}`,
        'Content-Type': 'application/json; charset=utf-8',
        [FETCHED_AT]: new Date().toISOString(),
      },
    });
    const put = cache.put(key, store);
    if (ctx) ctx.waitUntil(put);
    else await put;
    return value;
  } catch (cause) {
    if (cached) {
      const value: unknown = await cached.json();
      if (isPriceHistory(value)) return value;
    }
    throw cause;
  }
}

/** What happened to a rate. `correction` is PromptSpend's own mistake or its fix, not a vendor repricing. */
export const CHANGE_KINDS = ['listed', 'delisted', 'price', 'correction', 'coverage'] as const;

/** One recorded change to one rate, in this API's field style. */
export interface ChangeRow {
  date: string;
  model: string;
  displayName: string | null;
  provider: string | null;
  change: string;
  field: string;
  /** A number, or a date for `intro.until`. Null means the rate was not on record: not zero, not free. */
  from: number | string | null;
  to: number | string | null;
  unit: string | null;
  source: string | null;
  sourceUrl: string | null;
}

function historyValue(field: string, raw: string | undefined): number | string | null {
  if (raw === undefined || raw === '') return null;
  const value = Number(raw);
  return field === 'intro.until' || !Number.isFinite(value) ? raw : value;
}

export function changeRow(row: HistoryRow): ChangeRow {
  return {
    date: row.date,
    model: row.model_id,
    displayName: row.model_name || null,
    provider: row.provider_id || null,
    change: row.change,
    field: row.field,
    from: historyValue(row.field, row.old_value),
    to: historyValue(row.field, row.new_value),
    unit: row.unit || null,
    source: row.source || null,
    sourceUrl: row.source_url || null,
  };
}
