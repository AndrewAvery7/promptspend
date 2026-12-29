/**
 * The published promises, checked against real answers.
 *
 * `openapi.json` is what generators and assistants build clients from. It used
 * to be written by hand beside the code and had drifted: endpoints, fields and
 * error answers were missing from it. Here every endpoint is called with the
 * catalog this repository really ships, and each answer is held to its schema
 * in both directions, so a field nobody described fails too.
 */
import { SELF, env as rawEnv } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import catalogJson from '../../public/data/pricing.json';
import { formatListPrice } from '../../packages/core/src/engine/format';
import { DATA_LICENSE } from '../../src/lib/license';
import type { PricingCatalog } from '../../src/lib/pricing/types';
import wranglerText from '../wrangler.jsonc?raw';
import { badgeContent } from './badge';
import { priceRows } from './catalog';
import type { Env } from './env';
import { ERROR_CODES } from './http';
import worker, { DATA_PATHS } from './index';
import { API_PER_MINUTE, MAX_BATCH, MAX_BODY_BYTES, MCP_PER_MINUTE, networkOf, withinLimit } from './limits';

const env = rawEnv as unknown as Env;
const API = 'https://promptspend.dev';
const catalog = catalogJson as unknown as PricingCatalog;
const NOW = new Date(`${catalog.generatedAt.slice(0, 10)}T12:00:00Z`);

const historyRow = (over: Record<string, string>) => ({
  date: '2026-12-01',
  commit: 'c0ffee',
  model_id: 'gone-1',
  model_name: 'Gone 1',
  provider_id: 'openai',
  provider_name: 'OpenAI',
  change: 'price',
  field: 'input',
  old_value: '2',
  new_value: '1.5',
  unit: 'USD per 1M tokens',
  source: 'vendor',
  source_url: '',
  provider_pricing_url: '',
  ...over,
});
const HISTORY = {
  schemaVersion: 1,
  firstDate: '2026-08-02',
  lastDate: '2026-12-29',
  rows: [
    historyRow({ date: '2026-08-02', change: 'listed', old_value: '', new_value: '2' }),
    historyRow({
      date: '2026-09-15',
      change: 'price',
      field: 'intro.until',
      old_value: '',
      new_value: '2026-10-01',
    }),
    historyRow({ date: '2026-12-01' }),
    historyRow({ date: '2026-12-20', change: 'correction', provider_id: 'google', model_id: 'other' }),
    historyRow({ date: '2026-12-20', change: 'delisted', new_value: '' }),
  ],
};

let served: unknown;
let historyUp = true;
let alertsUp = true;
let requests: string[] = [];

async function clearCaches(): Promise<void> {
  for (const key of ['pricing', 'sync-status', 'price-history']) {
    await caches.default.delete(new Request(`https://catalog.promptspend.dev/__cache/${key}/v1`));
  }
  for (const key of ['alerts', 'updates']) {
    await caches.default.delete(new Request(`https://catalog.promptspend.dev/__cache/status/v1/${key}`));
  }
}

beforeEach(async () => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  served = catalog;
  historyUp = true;
  alertsUp = true;
  requests = [];
  await clearCaches();
  vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    requests.push(url);
    const reply = (body: unknown, status = 200) =>
      Promise.resolve(
        new Response(typeof body === 'string' ? body : JSON.stringify(body), {
          status,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    if (url === env.CATALOG_URL) return reply(served);
    if (url === env.SYNC_STATUS_URL) {
      return reply({
        schemaVersion: 1,
        attemptedAt: NOW.toISOString(),
        succeededAt: NOW.toISOString(),
        outcome: 'ok',
        problems: [],
        sources: [],
        modelCount: catalog.models.length,
        flaggedCount: 0,
        staleCount: 0,
        catalogHash: 'x',
        pricesLastChanged: null,
      });
    }
    if (url.endsWith('/price-history.json')) return historyUp ? reply(HISTORY) : reply('down', 503);
    if (url === env.ALERTS_HEALTH_URL) return reply({ ok: alertsUp }, alertsUp ? 200 : 503);
    if (url === env.UPDATES_URL) return reply('PromptSpend app update server');
    throw new Error(`unexpected outbound fetch to ${url}`);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const get = (path: string, headers: Record<string, string> = {}) => SELF.fetch(`${API}${path}`, { headers });

interface Schema {
  $ref?: string;
  type?: string | string[];
  anyOf?: Schema[];
  enum?: unknown[];
  format?: string;
  required?: string[];
  properties?: Record<string, Schema>;
  items?: Schema;
}
interface Operation {
  parameters?: { name: string; in: string }[];
  responses: Record<string, { content?: Record<string, { schema: Schema }> }>;
}
interface Document {
  paths: Record<string, { get: Operation }>;
  components: { schemas: Record<string, Schema> };
  info: { license: { name: string; url: string }; description: string };
}

/** Everything wrong with `value`, by path. An undescribed field is wrong. */
function problems(value: unknown, schema: Schema, doc: Document, at = '$'): string[] {
  if (schema.$ref) {
    const target = doc.components.schemas[schema.$ref.split('/').pop()!];
    return target ? problems(value, target, doc, at) : [`${at}: dangling ${schema.$ref}`];
  }
  if (schema.anyOf) {
    const each = schema.anyOf.map((option) => problems(value, option, doc, at));
    return each.some((found) => found.length === 0) ? [] : each.flat();
  }
  const actual =
    value === null
      ? 'null'
      : Array.isArray(value)
        ? 'array'
        : Number.isInteger(value)
          ? 'integer'
          : typeof value;
  const types = schema.type === undefined ? [] : [schema.type].flat();
  if (types.length > 0 && !types.includes(actual) && !(actual === 'integer' && types.includes('number'))) {
    return [`${at}: is ${actual}, described as ${types.join(' or ')}`];
  }
  if (value === null) return [];
  const found: string[] = [];
  if (schema.enum && !schema.enum.includes(value)) found.push(`${at}: ${String(value)} is not in the enum`);
  if (schema.format === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(String(value))) found.push(`${at}: not a date`);
  if (actual === 'array' && schema.items) {
    (value as unknown[]).forEach((item, i) =>
      found.push(...problems(item, schema.items!, doc, `${at}[${i}]`)),
    );
  }
  if (actual === 'object' && schema.properties) {
    const record = value as Record<string, unknown>;
    for (const name of schema.required ?? []) if (!(name in record)) found.push(`${at}.${name}: missing`);
    for (const [name, item] of Object.entries(record)) {
      const described = schema.properties[name];
      if (!described) found.push(`${at}.${name}: not described`);
      else found.push(...problems(item, described, doc, `${at}.${name}`));
    }
  }
  return found;
}

const openapi = async () => (await (await get('/openapi.json')).json()) as Document;

/** One real request for each described path. */
const SAMPLES: Record<string, string[]> = {
  '/v1/models': ['/v1/models?aliases=include', '/v1/models?bogus=1'],
  '/v1/models/{id}': catalog.models.slice(0, 5).map((model) => `/v1/models/${encodeURIComponent(model.id)}`),
  '/v1/models/{id}/history': ['/v1/models/gone-1/history'],
  '/v1/changes': ['/v1/changes', '/v1/changes?since=2026-08-01&change=listed'],
  '/v1/providers': ['/v1/providers'],
  '/v1/prices': ['/v1/prices?aliases=include'],
  '/v1/prices.csv': ['/v1/prices.csv'],
  '/v1/health': ['/v1/health'],
  '/badge/{id}.svg': [`/badge/${catalog.models[0]!.id}.svg`],
  '/badge/{id}.json': [`/badge/${catalog.models[0]!.id}.json`],
};

describe('the OpenAPI description', () => {
  it('describes every data path the router serves, and nothing it does not', async () => {
    const paths = Object.keys((await openapi()).paths);
    expect(paths).toEqual(expect.arrayContaining(DATA_PATHS));
    expect(paths.sort()).toEqual(Object.keys(SAMPLES).sort());
  });

  it('matches what every endpoint really answers, field for field', async () => {
    const doc = await openapi();
    for (const [path, urls] of Object.entries(SAMPLES)) {
      for (const url of urls) {
        const response = await get(url);
        expect(response.status, url).toBe(200);
        const content = doc.paths[path]!.get.responses['200']!.content!;
        const type = response.headers.get('Content-Type')!.split(';')[0]!;
        expect(Object.keys(content), url).toContain(type);
        if (type === 'application/json') {
          expect(problems(await response.json(), content[type]!.schema, doc), url).toEqual([]);
        } else {
          await response.text();
        }
      }
    }
  });

  it('describes the error answers it really gives', async () => {
    const doc = await openapi();
    const failures: [string, string, number, string][] = [
      ['/v1/models', '/v1/models?status=nope', 400, 'invalid_parameter'],
      ['/v1/changes', '/v1/changes?since=yesterday', 400, 'invalid_parameter'],
      ['/v1/changes', '/v1/changes?since=2026-02-30', 400, 'invalid_parameter'],
      ['/v1/changes', '/v1/changes?change=moved', 400, 'invalid_parameter'],
      ['/v1/models/{id}', '/v1/models/%E0%A4%A', 400, 'invalid_model_id'],
      ['/v1/models/{id}', '/v1/models/nope', 404, 'model_not_found'],
      ['/v1/models/{id}/history', '/v1/models/nope/history', 404, 'model_not_found'],
    ];
    for (const [path, url, status, code] of failures) {
      const response = await get(url);
      expect(response.status, url).toBe(status);
      expect(response.headers.get('Cache-Control'), url).toBe('no-store');
      expect(response.headers.get('ETag'), url).toBeNull();
      const body = (await response.json()) as { code: string; docs: string };
      expect(body.code, url).toBe(code);
      expect(ERROR_CODES[body.code as keyof typeof ERROR_CODES].status, url).toBe(status);
      const schema = doc.paths[path]!.get.responses[status]!.content!['application/json']!.schema;
      expect(problems(body, schema, doc), url).toEqual([]);
    }

    historyUp = false;
    await clearCaches();
    const down = await get('/v1/changes');
    expect(down.status).toBe(503);
    expect(((await down.json()) as { code: string }).code).toBe('history_unavailable');
  });

  it('is what the hub documents: every field, every error code, every endpoint', async () => {
    const hub = await (await get('/')).text();
    for (const field of Object.keys(priceRows(catalog)[0]!))
      expect(hub, field).toContain(`<code>${field}</code>`);
    for (const code of Object.keys(ERROR_CODES)) expect(hub, code).toContain(`<code>${code}</code>`);
    for (const path of DATA_PATHS) expect(hub, path).toContain(path);
    expect(hub).toContain('id="errors"');
    expect(hub).toContain(`${API_PER_MINUTE} requests a minute`);
    expect(hub).not.toMatch(/no rate limit/i);
  });
});

describe('prices carry their evidence', () => {
  it('puts source, review flag, last change and long-context marker on every flat row', async () => {
    const { prices } = (await (await get('/v1/prices?aliases=include')).json()) as {
      prices: Record<string, unknown>[];
    };
    for (const row of prices) {
      const model = catalog.models.find((entry) => entry.id === row.id)!;
      expect(row.source).toBe(model.provenance.source);
      expect(row.needsReview).toBe(model.provenance.needsReview === true);
      expect(row.lastChanged).toBe(model.provenance.lastChanged ?? null);
      expect(row.hasLongContextRates).toBe(model.pricing.longContext !== undefined);
    }
  });

  it('never rounds a list price on a badge', () => {
    expect([0.035, 0.5, 1.25, 10, 0, 0.0036, 1.2505, 0.3125, 1e-7].map(formatListPrice)).toEqual([
      '$0.035',
      '$0.50',
      '$1.25',
      '$10',
      '$0',
      '$0.0036',
      '$1.2505',
      '$0.3125',
      '$0.0000001',
    ]);
    for (const row of priceRows(catalog, NOW)) {
      const shown = badgeContent(row).message.match(/^\$([\d.]+)\/\$([\d.]+) per 1M/)!;
      expect([Number(shown[1]), Number(shown[2])], row.id).toEqual([row.input, row.output]);
    }
  });

  it('stops a spreadsheet running a display name as a formula', async () => {
    const first = structuredClone(catalog);
    first.models[0]!.displayName = '=HYPERLINK("https://evil.test","x")';
    served = first;
    const csv = await (await get('/v1/prices.csv')).text();
    expect(csv).toContain(`"'=HYPERLINK(""https://evil.test"",""x"")"`);
  });
});

describe('ETags follow the body', () => {
  it('changes at the end of a promotion, when the catalog has not', async () => {
    const promo = catalog.models.find((model) => model.pricing.intro);
    const body = structuredClone(catalog);
    const target = body.models.find((model) => model.id === (promo ?? catalog.models[0]!).id)!;
    const today = NOW.toISOString().slice(0, 10);
    target.pricing.intro = { input: 0.01, output: 0.02, until: today };
    served = body;
    const before = await get('/v1/prices');
    const tag = before.headers.get('ETag')!;
    await before.text();
    expect((await get('/v1/prices', { 'If-None-Match': tag })).status).toBe(304);

    vi.setSystemTime(new Date(NOW.getTime() + 86_400_000));
    const after = await get('/v1/prices', { 'If-None-Match': tag });
    expect(after.status).toBe(200);
    expect(after.headers.get('ETag')).not.toBe(tag);
    await after.text();
  });

  it('understands a list of tags and a strong form, and answers a HEAD', async () => {
    const first = await get('/v1/providers');
    const tag = first.headers.get('ETag')!;
    await first.text();
    expect((await get('/v1/providers', { 'If-None-Match': `"other", ${tag}` })).status).toBe(304);
    expect((await get('/v1/providers', { 'If-None-Match': tag.replace('W/', '') })).status).toBe(304);
    const head = await SELF.fetch(`${API}/v1/providers`, { method: 'HEAD' });
    expect(head.headers.get('ETag')).toBe(tag);
  });

  it('never calls an unhealthy answer unchanged', async () => {
    const healthy = await get('/v1/health');
    const tag = healthy.headers.get('ETag')!;
    await healthy.text();
    const old = structuredClone(catalog);
    old.generatedAt = new Date(NOW.getTime() - 5 * 86_400_000).toISOString();
    served = old;
    // Past the freshness window, so the cached copy is asked about again.
    vi.setSystemTime(new Date(NOW.getTime() + 600_000));
    const sick = await get('/v1/health', { 'If-None-Match': tag });
    expect(sick.status).toBe(503);
    expect(sick.headers.get('ETag')).toBeNull();
    await sick.text();
  });
});

describe('a request that is partly ignored says so', () => {
  it('names an unknown parameter in the body and a header, and still answers', async () => {
    const response = await get('/v1/prices?limit=5&provider=openai');
    expect(response.status).toBe(200);
    expect(response.headers.get('X-PromptSpend-Warning')).toContain('"limit"');
    const body = (await response.json()) as { warnings: string[]; count: number };
    expect(body.warnings[0]).toContain('provider, status, aliases');
    expect(body.count).toBeGreaterThan(5);
  });

  it('names an unknown provider beside the empty list', async () => {
    const body = (await (await get('/v1/models?provider=opneai')).json()) as { warnings: string[] };
    expect(body.warnings).toEqual(['No provider has the id "opneai"; see /v1/providers.']);
  });

  it('keeps a header legal whatever was typed, and says nothing when nothing was ignored', async () => {
    const odd = await get(`/v1/prices?${encodeURIComponent('é\n')}=1`);
    expect(odd.status).toBe(200);
    expect(odd.headers.get('X-PromptSpend-Warning')).toMatch(/^[\x20-\x7e]+$/);
    await odd.text();
    const clean = await get('/v1/prices');
    expect(clean.headers.has('X-PromptSpend-Warning')).toBe(false);
    expect(await clean.json()).not.toHaveProperty('warnings');
  });
});

describe('price changes', () => {
  interface Changes {
    since: string;
    count: number;
    changes: { date: string; model: string; change: string; from: unknown; to: unknown }[];
  }
  const changes = async (query = '') => (await (await get(`/v1/changes${query}`)).json()) as Changes;

  it('lists the last 30 days by default, newest first', async () => {
    const body = await changes();
    expect(body.since).toBe('2026-11-29');
    expect(body.changes.map((row) => row.date)).toEqual(['2026-12-20', '2026-12-20', '2026-12-01']);
    expect(body.changes[2]).toMatchObject({ from: 2, to: 1.5 });
  });

  it('includes the day asked for, and filters by kind and provider', async () => {
    expect((await changes('?since=2026-08-02')).count).toBe(5);
    expect((await changes('?since=2026-08-03')).count).toBe(4);
    expect((await changes('?since=2026-08-02&change=price')).count).toBe(2);
    expect((await changes('?provider=google')).changes.map((row) => row.model)).toEqual(['other']);
  });

  it('tells one model’s whole story, oldest first, after it has gone', async () => {
    const body = (await (await get('/v1/models/gone-1/history')).json()) as Changes;
    expect(body.changes.map((row) => row.change)).toEqual(['listed', 'price', 'price', 'delisted']);
    expect(body.changes[0]).toMatchObject({ from: null, to: 2 });
    // A date stays a date; an absent rate is null, never zero.
    expect(body.changes[1]).toMatchObject({ from: null, to: '2026-10-01' });
    expect(body.changes[3]).toMatchObject({ to: null });
  });

  it('answers from the history alone, so a catalog outage does not take it down', async () => {
    await (await get('/v1/changes')).text();
    expect(requests).not.toContain(env.CATALOG_URL);
  });
});

describe('fair use', () => {
  const limiter = (allow: boolean, seen: string[] = []) => ({
    limit: async ({ key }: { key: string }) => {
      seen.push(key);
      return { success: allow };
    },
  });
  const ctx = {
    waitUntil: () => undefined,
    passThroughOnException: () => undefined,
  } as unknown as ExecutionContext;
  const call = (path: string, over: Partial<Env>, init: RequestInit = {}) =>
    worker.fetch(
      new Request(`${API}${path}`, {
        ...init,
        headers: { 'CF-Connecting-IP': '203.0.113.9', ...(init.headers as Record<string, string>) },
      }),
      { ...env, ...over },
      ctx,
    );

  it('publishes the limits it is deployed with', () => {
    expect(wranglerText).toMatch(new RegExp(`"API_LIMITER".*"limit": ${API_PER_MINUTE}, "period": 60`));
    expect(wranglerText).toMatch(new RegExp(`"MCP_LIMITER".*"limit": ${MCP_PER_MINUTE}, "period": 60`));
  });

  it('answers 429 with Retry-After, callable cross-origin, without reading the catalog', async () => {
    const response = await call('/v1/prices', { API_LIMITER: limiter(false) });
    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBe('60');
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(response.headers.get('Access-Control-Expose-Headers')).toContain('Retry-After');
    expect(((await response.json()) as { code: string }).code).toBe('rate_limited');
    expect(requests).toEqual([]);
  });

  it('never limits a badge, which one image proxy fetches for everyone', async () => {
    const response = await call(`/badge/${catalog.models[0]!.id}.svg`, { API_LIMITER: limiter(false) });
    expect(response.status).toBe(200);
  });

  it('lets everybody through when the limiter is missing or broken', async () => {
    const broken = { limit: () => Promise.reject(new Error('down')) };
    expect((await call('/v1/providers', { API_LIMITER: broken })).status).toBe(200);
    expect((await call('/v1/providers', { API_LIMITER: undefined })).status).toBe(200);
  });

  it('counts an IPv6 network as one caller', () => {
    expect(networkOf('2001:db8:1:2:aaaa::1')).toBe(networkOf('2001:0db8:0001:0002:bbbb:0:0:9'));
    expect(networkOf('2001:db8:1:3::1')).not.toBe(networkOf('2001:db8:1:2::1'));
    expect(networkOf('::ffff:203.0.113.9')).toBe('203.0.113.9');
    expect(networkOf('::1')).toBe('0:0:0:0::/64');
  });

  const rpc = (id: number) => ({ jsonrpc: '2.0', id, method: 'ping' });
  const mcp = (body: string, over: Partial<Env> = {}) =>
    call('/mcp', over, { method: 'POST', body, headers: { 'Content-Type': 'application/json' } });

  it('counts every call in an /mcp batch and answers a flood in JSON-RPC', async () => {
    const seen: string[] = [];
    expect(
      (await mcp(JSON.stringify([rpc(1), rpc(2), rpc(3)]), { MCP_LIMITER: limiter(true, seen) })).status,
    ).toBe(200);
    expect(seen).toEqual(['203.0.113.9', '203.0.113.9', '203.0.113.9']);
    const refused = await mcp(JSON.stringify(rpc(1)), { MCP_LIMITER: limiter(false) });
    expect(refused.status).toBe(429);
    expect(refused.headers.get('Retry-After')).toBe('60');
    expect(await refused.json()).toMatchObject({ jsonrpc: '2.0', error: { code: -32029 } });
  });

  it('counts with the binding it is deployed with, one address at a time', { timeout: 30_000 }, async () => {
    const from = (ip: string, calls?: number) =>
      withinLimit(new Request(API, { headers: { 'CF-Connecting-IP': ip } }), env.API_LIMITER, calls);
    // The real local binding, so an option it refuses cannot silently mean "no limit".
    const errors = vi.spyOn(console, 'warn');
    expect(await from('198.51.100.7', API_PER_MINUTE)).toBe(true);
    expect(await from('198.51.100.7')).toBe(false);
    expect(await from('198.51.100.8')).toBe(true);
    expect(errors).not.toHaveBeenCalled();
  });

  it('refuses an oversized body or batch', async () => {
    const big = JSON.stringify({ ...rpc(1), params: { pad: 'x'.repeat(MAX_BODY_BYTES) } });
    expect((await mcp(big)).status).toBe(413);
    // The same without a Content-Length, which a caller can leave out.
    const stream = new Response(big).body!.pipeThrough(new TransformStream());
    const chunked = await worker.fetch(
      new Request(`${API}/mcp`, { method: 'POST', body: stream, duplex: 'half' } as RequestInit),
      env,
      ctx,
    );
    expect(chunked.status).toBe(413);
    const batch = (size: number) => JSON.stringify(Array.from({ length: size }, (_, i) => rpc(i)));
    expect((await mcp(batch(MAX_BATCH))).status).toBe(200);
    expect((await mcp(batch(MAX_BATCH + 1))).status).toBe(400);
  });

  it('reads the catalog once however many calls a batch holds, and cuts an echoed name', async () => {
    const lookup = (id: number) => ({
      jsonrpc: '2.0',
      id,
      method: 'tools/call',
      params: { name: 'get_price', arguments: { model_name: 'zz'.repeat(2000) } },
    });
    const response = await mcp(JSON.stringify([1, 2, 3, 4].map(lookup)));
    const body = await response.text();
    expect(requests.filter((url) => url === env.CATALOG_URL)).toHaveLength(1);
    expect(body).toContain('zz');
    expect(body).not.toContain('z'.repeat(101));
  });
});

describe('license, status and security contact', () => {
  it('states one data license everywhere a machine or a person looks', async () => {
    const link = (await get('/v1/prices')).headers.get('Link');
    expect(link).toBe(`<${DATA_LICENSE.url}>; rel="license"`);
    const doc = await openapi();
    expect(doc.info.license).toEqual({ name: DATA_LICENSE.name, url: DATA_LICENSE.url });
    for (const path of ['/', '/llms.txt', '/robots.txt']) {
      const body = await (await get(path)).text();
      expect(body, path).toContain(DATA_LICENSE.name);
      expect(body, path).toContain(DATA_LICENSE.url);
      expect(body, path).not.toMatch(/MIT[- ]licensed|attribution is appreciated/i);
    }
    expect(await (await get('/')).text()).toContain(DATA_LICENSE.credit);
  });

  it('shows each service in words, with no script and no outside host', async () => {
    const good = await get('/status');
    const page = await good.text();
    expect(good.status).toBe(200);
    expect(page).toContain('Everything is working');
    expect(page).not.toContain('<script');
    expect(good.headers.get('Content-Security-Policy')).toContain("script-src 'none'");
    expect(good.headers.get('Content-Security-Policy')).not.toContain('https:');
    expect(good.headers.get('X-Robots-Tag')).toBe('noindex');

    alertsUp = false;
    await clearCaches();
    const bad = await (await get('/status')).text();
    expect(bad).toContain('1 of 4 services has a problem');
  });

  it('still shows the status page when the catalog itself is the problem', async () => {
    served = { not: 'a catalog' };
    const response = await get('/status');
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('2 of 4 services have a problem');
  });

  it('serves the security contact', async () => {
    const response = await get('/.well-known/security.txt');
    expect(response.headers.get('Content-Type')).toContain('text/plain');
    expect(await response.text()).toContain('Contact: mailto:security@promptspend.com');
  });
});
