import { SELF, env } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PricingCatalog } from '../../src/lib/pricing/types';
import { frameable } from '../../src/lib/embed/frameable';
import { badgeContent } from './badge';
import { CACHE_KEY, HISTORY_CACHE_KEY, SYNC_CACHE_KEY, priceRows, type PriceRow } from './catalog';
import { INDEXNOW_KEY } from './indexnow';

const API = 'https://promptspend.dev';

const CATALOG: PricingCatalog = {
  schemaVersion: 2,
  generatedAt: new Date().toISOString(),
  providers: [
    { id: 'openai', name: 'OpenAI', country: 'US', pricingUrl: 'https://openai.com/api/pricing/' },
    { id: 'anthropic', name: 'Anthropic', country: 'US' },
  ],
  models: [
    {
      id: 'gpt-5',
      providerId: 'openai',
      displayName: 'GPT-5',
      status: 'current',
      contextWindow: 400_000,
      maxInput: 272_000,
      maxOutput: 128_000,
      limitsSource: 'https://developers.openai.com/api/docs/models/gpt-5',
      pricing: { input: 1.25, output: 10, cachedInput: 0.125 },
      tokenizer: { kind: 'tiktoken', encoding: 'o200k_base' },
      capabilities: { reasoning: true, vision: true },
      provenance: {
        source: 'vendor',
        lastVerified: '2026-08-01',
        lastChanged: '2026-07-20',
        verifiedUrl: 'https://openai.com/api/pricing/',
      },
    },
    {
      id: 'gpt-5-alias',
      providerId: 'openai',
      displayName: 'GPT-5 (alias)',
      status: 'current',
      aliasOf: 'gpt-5',
      contextWindow: 400_000,
      pricing: { input: 1.25, output: 10 },
      tokenizer: { kind: 'tiktoken', encoding: 'o200k_base' },
      capabilities: { reasoning: true, vision: true },
      provenance: {
        source: 'vendor',
        lastVerified: '2026-08-01',
        verifiedUrl: 'https://openai.com/api/pricing/',
      },
    },
    {
      id: 'claude-opus-5',
      providerId: 'anthropic',
      displayName: 'Claude, "the Opus" 5',
      status: 'legacy',
      contextWindow: 1_000_000,
      pricing: { input: 5, output: 25, cachedInput: 0.5, cacheWrite: 6.25 },
      tokenizer: { kind: 'approx', charsPerToken: 3.6, cjkCharsPerToken: 1.7 },
      capabilities: { reasoning: true, vision: true },
      provenance: { source: 'litellm', lastVerified: '2026-08-01', needsReview: true, reviewNote: 'x' },
    },
  ],
};

/** How many times the origin was asked for the catalog in this test. */
let originHits = 0;

/**
 * What the origin answers.
 *
 * Throws by default. A test that needs the catalog has to say so, and a test
 * that does not thereby proves it never asked.
 */
let origin: () => Response;

/** What mcptry answers for the relayed status badge. */
let mcptry: () => Response;

function serveCatalog(body: unknown = CATALOG, status = 200): void {
  origin = () =>
    new Response(typeof body === 'string' ? body : JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
}

/** An arbitrary status, content type and body — the shapes `serveCatalog` cannot make. */
function serveRaw(status: number, contentType: string, body: string): void {
  origin = () => new Response(body, { status, headers: { 'Content-Type': contentType } });
}

function originUnreachable(): void {
  origin = () => {
    throw new Error('origin unreachable');
  };
}

beforeEach(async () => {
  originHits = 0;
  originUnreachable();
  mcptry = () => {
    throw new Error('mcptry unreachable');
  };
  // The Cache API is shared across a test file, and caching is most of what
  // this Worker does. Clearing it makes every test start from the same place.
  await caches.default.delete(new Request(CACHE_KEY));
  await caches.default.delete(new Request(SYNC_CACHE_KEY));
  await caches.default.delete(new Request(HISTORY_CACHE_KEY));

  // The Worker runs in this isolate, so replacing the global reaches it.
  // Nothing here may touch the real network: a test that quietly passed
  // because promptspend.com happened to be up would be worse than no test.
  vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url === env.SYNC_STATUS_URL) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            schemaVersion: 1,
            attemptedAt: new Date().toISOString(),
            succeededAt: new Date().toISOString(),
            outcome: 'ok',
            problems: [],
            sources: [],
            modelCount: CATALOG.models.length,
            flaggedCount: 1,
            staleCount: 0,
            catalogHash: 'test',
            pricesLastChanged: null,
          }),
          { headers: { 'Content-Type': 'application/json' } },
        ),
      );
    }
    if (url === env.CATALOG_URL.replace('pricing.json', 'price-history.json')) {
      const row = (date: string, change: string, field: string, from: string, to: string) => ({
        date,
        commit: 'c0ffee',
        model_id: 'gpt-5',
        model_name: 'GPT-5',
        provider_id: 'openai',
        provider_name: 'OpenAI',
        change,
        field,
        old_value: from,
        new_value: to,
        unit: 'USD per 1M tokens',
        source: 'vendor',
        source_url: '',
        provider_pricing_url: '',
      });
      return Promise.resolve(
        new Response(
          JSON.stringify({
            schemaVersion: 1,
            firstDate: '2026-08-02',
            lastDate: '2026-10-29',
            rows: [
              row('2026-08-02', 'listed', 'input', '', '1.5'),
              row('2026-08-02', 'listed', 'output', '', '10'),
              row('2026-09-01', 'price', 'input', '1.5', '1.25'),
            ],
          }),
          { headers: { 'Content-Type': 'application/json' } },
        ),
      );
    }
    if (url === env.MCPTRY_BADGE_URL) return Promise.resolve(mcptry());
    if (url !== env.CATALOG_URL) throw new Error(`unexpected outbound fetch to ${url}`);
    originHits += 1;
    return Promise.resolve(origin());
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const get = (path: string, headers: Record<string, string> = {}) => SELF.fetch(`${API}${path}`, { headers });

describe('documents that do not need the catalog', () => {
  // Owner decision 2026-11-29: the hub carries the website's visit statistics
  // and ad tags, from one same-origin script and no inline code.
  it('serves the hub with a policy header and only the same-origin tag loader', async () => {
    const response = await get('/');
    const body = await response.text();
    const policy = response.headers.get('Content-Security-Policy') ?? '';

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toContain('text/html');
    // One script that runs; the only other <script> is the JSON-LD data block,
    // which browsers never execute.
    expect(body.match(/<script(?! type="application\/ld\+json")/g)).toHaveLength(1);
    expect(body.match(/<script type="application\/ld\+json">/g)).toHaveLength(1);
    expect(body).toContain('<script src="/t.js" async></script>');
    expect(body).toContain('<meta name="ahrefs-site-verification"');
    expect(body).toContain('<link rel="canonical" href="https://promptspend.dev/" />');
    expect(policy).not.toContain("'unsafe-inline'");
    expect(policy).toMatch(
      /script-src 'self' https:\/\/static\.cloudflareinsights\.com https:\/\/www\.googletagmanager\.com https:\/\/analytics\.ahrefs\.com/,
    );
    for (const host of ['https://*.clarity.ms', 'https://connect.facebook.net', 'https://snap.licdn.com']) {
      expect(policy).toContain(host);
    }
    expect(policy).toMatch(/connect-src 'self' [^;]*https:\/\/px4\.ads\.linkedin\.com/);
    expect(policy).toContain("form-action 'none'");
  });

  // Ahrefs site audit, 2026-12-06: social cards incomplete, no Organization
  // schema, and llms.txt reachable from no page.
  it('gives the hub full share cards, Organization schema and a link to llms.txt', async () => {
    const body = await (await get('/')).text();

    expect(body).toContain(
      '<meta property="og:image" content="https://promptspend.com/social-card.png?v=b75d1de1" />',
    );
    expect(body).toContain('<meta name="twitter:card" content="summary_large_image" />');
    expect(body).toContain(
      '<meta name="twitter:image" content="https://promptspend.com/social-card.png?v=b75d1de1" />',
    );
    expect(body).toContain('<a href="/llms.txt">llms.txt</a>');

    const ld = /<script type="application\/ld\+json">(.*?)<\/script>/s.exec(body);
    const graph = JSON.parse(ld![1]!)['@graph'] as Array<Record<string, unknown>>;
    const org = graph.find((node) => node['@type'] === 'Organization')!;
    expect(org['@id']).toBe('https://promptspend.com/#organization');
    expect(org).toMatchObject({ name: 'PromptSpend', url: 'https://promptspend.com/' });
    expect(org['logo']).toBe('https://promptspend.com/icon-512.png');
    expect(org['sameAs']).toContain('https://www.linkedin.com/company/promptspend/');
    expect(graph.find((node) => node['@type'] === 'WebAPI')).toMatchObject({
      provider: { '@id': 'https://promptspend.com/#organization' },
    });
  });

  it('moves documents on plain http to https, but leaves data and badges on http', async () => {
    const home = await SELF.fetch('http://promptspend.dev/', { redirect: 'manual' });
    expect(home.status).toBe(301);
    expect(home.headers.get('Location')).toBe('https://promptspend.dev/');

    const llms = await SELF.fetch('http://promptspend.dev/llms.txt', { redirect: 'manual' });
    expect(llms.headers.get('Location')).toBe('https://promptspend.dev/llms.txt');

    for (const path of ['/v1/models', '/v1/health', '/badge/claude-opus-5.svg']) {
      const response = await SELF.fetch(`http://promptspend.dev${path}`, { redirect: 'manual' });
      expect(response.status, path).not.toBe(301);
    }
  });

  it('moves everything on www to the apex in one hop, keeping the path and query', async () => {
    for (const [from, to] of [
      ['https://www.promptspend.dev/', 'https://promptspend.dev/'],
      ['http://www.promptspend.dev/', 'https://promptspend.dev/'],
      [
        'http://www.promptspend.dev/v1/models?provider=openai',
        'https://promptspend.dev/v1/models?provider=openai',
      ],
    ] as const) {
      const response = await SELF.fetch(from, { redirect: 'manual' });
      expect(response.status, from).toBe(301);
      expect(response.headers.get('Location'), from).toBe(to);
    }

    const post = await SELF.fetch('https://www.promptspend.dev/mcp', {
      method: 'POST',
      body: '{}',
      redirect: 'manual',
    });
    expect(post.status).toBe(308);
    expect(post.headers.get('Location')).toBe('https://promptspend.dev/mcp');
    expect(originHits).toBe(0);
  });

  it('serves the tag loader: page views only, no advanced matching, no custom events', async () => {
    const response = await get('/t.js');
    const js = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toContain('javascript');
    expect(js).toContain('gtag(\'config\', "G-P27XJ53BH9"');
    expect(js).toContain('https://www.clarity.ms/tag/zlaw6jdbfr');
    expect(js).toContain('data-key');
    expect(js.split("f('").length - 1).toBe(3);
    expect(js).toContain("f('set', 'autoConfig', false");
    expect(js).toContain("f('track', 'PageView')");
    expect(js).not.toMatch(/lintrk\(|localStorage|navigator\.|document\.cookie|globalPrivacyControl/);
  });

  it('carries no tags on anything a program reads', async () => {
    for (const path of ['/openapi.json', '/llms.txt', '/robots.txt']) {
      const body = await (await get(path)).text();
      expect(body, path).not.toContain('/t.js');
      expect(body, path).not.toContain('googletagmanager');
    }
  });

  it('answers even when the origin is unreachable', async () => {
    expect((await get('/')).status).toBe(200);
    expect((await get('/openapi.json')).status).toBe(200);
    expect((await get('/llms.txt')).status).toBe(200);
    expect((await get('/style.css')).status).toBe(200);
    expect(originHits).toBe(0);
  });

  it('describes itself at the origin the request arrived on', async () => {
    const document = (await (await get('/openapi.json')).json()) as { servers: { url: string }[] };
    expect(document.servers[0]!.url).toBe(API);
  });

  it('lets agents fetch the data, and keeps it out of search results', async () => {
    // These two goals used to be in conflict: `Disallow: /v1/` kept the JSON
    // out of search results by making it unfetchable, and assistants apply
    // robots.txt to user-initiated requests too — so an API built to be called
    // by agents was telling them not to call it. `noindex` is the right tool.
    const robots = await (await get('/robots.txt')).text();
    expect(robots).not.toContain('Disallow');
    expect(robots).toContain('Allow: /');

    serveCatalog();
    for (const path of ['/v1/models', '/v1/prices', '/v1/health']) {
      expect((await get(path)).headers.get('X-Robots-Tag')).toBe('noindex');
    }
  });

  it('serves the SealKeeper claim token as plain text', async () => {
    const res = await get('/.well-known/sealkeeper-claim.txt');
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('text/plain');
    expect(await res.text()).toBe('X6v-P82Ht6YzH4k340wrdQK-WIOkVp22tz9RuKt88Ws');
  });

  it('serves its IndexNow key file, so the deploy job’s ping is accepted', async () => {
    const res = await get(`/${INDEXNOW_KEY}.txt`);
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('text/plain');
    expect(await res.text()).toBe(INDEXNOW_KEY);
  });

  it('leaves the documents indexable — they are the point', async () => {
    for (const path of ['/', '/openapi.json', '/llms.txt']) {
      expect((await get(path)).headers.get('X-Robots-Tag')).toBeNull();
    }
  });

  it('declares its content signals rather than leaving a crawler to guess', async () => {
    // Vendors' own list prices, republished under CC BY 4.0. Nothing to reserve.
    const robots = await (await get('/robots.txt')).text();
    expect(robots).toContain('Content-Signal: search=yes, ai-input=yes, ai-train=yes');
    expect(robots).toContain('/llms.txt');
  });

  it('names its own sitemap, not the other host’s', async () => {
    // A cross-host sitemap reference is only honored when both hosts are
    // verified in the same search-console account, and it tells a crawler of
    // .dev about pages that are not on .dev.
    const robots = await (await get('/robots.txt')).text();
    expect(robots).toContain(`Sitemap: ${API}/sitemap.xml`);
    expect(robots).not.toContain('promptspend.com');

    const sitemap = await (await get('/sitemap.xml')).text();
    expect(sitemap).toContain(`<loc>${API}/</loc>`);
    // One page. Everything else here is data, and /v1/ is disallowed above so
    // it is not crawled as content.
    expect(sitemap.match(/<loc>/g)).toHaveLength(1);
  });
});

describe('catalog endpoints', () => {
  beforeEach(() => serveCatalog());

  it('excludes routing aliases by default and includes them on request', async () => {
    const plain = (await (await get('/v1/models')).json()) as { count: number; models: { id: string }[] };
    expect(plain.models.map((model) => model.id)).toEqual(['gpt-5', 'claude-opus-5']);
    expect(plain.count).toBe(2);

    const all = (await (await get('/v1/models?aliases=include')).json()) as { models: { id: string }[] };
    expect(all.models.map((model) => model.id)).toContain('gpt-5-alias');
  });

  it('filters by provider and by status', async () => {
    const byProvider = (await (await get('/v1/models?provider=anthropic')).json()) as {
      models: { id: string }[];
    };
    expect(byProvider.models.map((model) => model.id)).toEqual(['claude-opus-5']);

    const byStatus = (await (await get('/v1/models?status=current')).json()) as { models: { id: string }[] };
    expect(byStatus.models.map((model) => model.id)).toEqual(['gpt-5']);
  });

  it('returns an empty list, not an error, for a provider with no models', async () => {
    // A caller enumerating providers would otherwise look like it had a bug.
    const response = await get('/v1/models?provider=nobody');
    expect(response.status).toBe(200);
    expect(((await response.json()) as { count: number }).count).toBe(0);
  });

  it('rejects a status value that cannot mean anything', async () => {
    const response = await get('/v1/models?status=retired');
    expect(response.status).toBe(400);
    expect(((await response.json()) as { error: string }).error).toMatch(/status must be one of/);
  });

  it('returns one model, and 404 for an id it does not have', async () => {
    const model = (await (await get('/v1/models/gpt-5')).json()) as { id: string; pricing: unknown };
    expect(model.id).toBe('gpt-5');
    expect(model).toMatchObject({
      contextWindow: 400_000,
      maxInput: 272_000,
      limitsSource: 'https://developers.openai.com/api/docs/models/gpt-5',
    });
    expect(model.pricing).toEqual({ input: 1.25, output: 10, cachedInput: 0.125 });

    expect((await get('/v1/models/does-not-exist')).status).toBe(404);
  });

  it('counts models per provider', async () => {
    const body = (await (await get('/v1/providers')).json()) as {
      providers: { id: string; models: number }[];
    };
    expect(body.providers.find((provider) => provider.id === 'openai')!.models).toBe(2);
    expect(body.providers.find((provider) => provider.id === 'anthropic')!.models).toBe(1);
  });

  it('states the unit on the flat price rows, so a bare number cannot be misread', async () => {
    const body = (await (await get('/v1/prices')).json()) as {
      unit: string;
      prices: { id: string; input: number; cacheWrite: number | null }[];
    };
    expect(body.unit).toBe('USD per 1M tokens');
    const opus = body.prices.find((row) => row.id === 'claude-opus-5')!;
    expect(opus.input).toBe(5);
    expect(opus.cacheWrite).toBe(6.25);
    // Absent rates are null rather than missing, so a CSV column never shifts.
    expect(body.prices.find((row) => row.id === 'gpt-5')!.cacheWrite).toBeNull();
  });

  it('quotes a display name containing a comma and a quote, per RFC 4180', async () => {
    const csv = await (await get('/v1/prices.csv')).text();
    expect(csv.split('\r\n')[0]).toBe(
      'id,provider,displayName,input,output,cachedInput,cacheWrite,contextWindow,maxOutput,status,lastVerified,promotionalUntil,standardInput,standardOutput,cacheStoragePerMillionTokenHour,cacheWrite1h,maxInput,limitsSource,specialty,basedOn,access,limitsEstimated,source,needsReview,lastChanged,hasLongContextRates',
    );
    expect(csv).toContain('"Claude, ""the Opus"" 5"');
  });

  it('carries a one-hour cache-write rate where the model has one, and null where it does not', async () => {
    const rows = priceRows({
      ...CATALOG,
      models: [
        { ...CATALOG.models[0]!, pricing: { input: 5, output: 25, cacheWrite: 6.25, cacheWrite1h: 10 } },
      ],
    });
    expect(rows[0]!.cacheWrite1h).toBe(10);
    expect(priceRows(CATALOG)[0]!.cacheWrite1h).toBeNull();
  });

  it('labels a specialized model, and leaves a general one null, appended after the older columns', async () => {
    const rows = priceRows({
      ...CATALOG,
      models: [
        {
          ...CATALOG.models[0]!,
          id: 'gpt-6-luna-healthcare',
          specialty: 'healthcare',
          basedOn: 'gpt-6-luna',
          access: 'Check with OpenAI whether your account can use it.',
        },
        CATALOG.models[0]!,
      ],
    });
    expect(rows[0]).toMatchObject({
      specialty: 'healthcare',
      basedOn: 'gpt-6-luna',
      access: 'Check with OpenAI whether your account can use it.',
      limitsEstimated: false,
    });
    expect(rows[1]).toMatchObject({ specialty: null, basedOn: null, access: null, limitsEstimated: false });
  });

  it('reports freshness in headers as well as the body', async () => {
    const response = await get('/v1/models');
    expect(response.headers.get('X-PromptSpend-Generated-At')).toBe(CATALOG.generatedAt);
    // Absent, not "false" — a header on every response is a header nobody reads.
    expect(response.headers.get('X-PromptSpend-Stale')).toBeNull();
  });

  it('counts flagged rows in health, where a monitor can see them', async () => {
    const body = (await (await get('/v1/health')).json()) as { ok: boolean; needsReview: number };
    expect(body.ok).toBe(true);
    expect(body.needsReview).toBe(1);
  });

  it('answers 304 when the caller already has this version', async () => {
    const first = await get('/v1/models');
    const etag = first.headers.get('ETag')!;
    expect(etag).toMatch(/^W\//);

    const second = await get('/v1/models', { 'If-None-Match': etag });
    expect(second.status).toBe(304);
    expect(second.headers.get('X-PromptSpend-Generated-At')).toBe(CATALOG.generatedAt);
    expect(second.headers.get('X-PromptSpend-Stale')).toBeNull();
  });

  it('gives different paths different ETags', async () => {
    const models = (await get('/v1/models')).headers.get('ETag');
    const prices = (await get('/v1/prices')).headers.get('ETag');
    expect(models).not.toBe(prices);
  });

  it('is callable from any origin, because everything it serves is public', async () => {
    for (const path of ['/v1/models', '/v1/prices', '/openapi.json']) {
      expect((await get(path)).headers.get('Access-Control-Allow-Origin')).toBe('*');
    }
  });

  it('locks response content types on data and document responses', async () => {
    for (const path of ['/v1/prices', '/v1/prices.csv', '/llms.txt', '/not-found']) {
      expect((await get(path)).headers.get('X-Content-Type-Options')).toBe('nosniff');
    }
  });

  it('ignores filter-like query parameters on endpoints that do not use filters', async () => {
    expect((await get('/v1/health?status=not-a-status')).status).toBe(200);
    expect((await get('/v1/providers?aliases=all')).status).toBe(200);
    expect((await get('/v1/models?status=not-a-status')).status).toBe(400);
  });

  it('reads the origin once and serves the rest from cache', async () => {
    await get('/v1/models');
    await get('/v1/prices');
    await get('/v1/providers');
    expect(originHits).toBe(1);
  });
});

describe('price badges', () => {
  it('prints a rate as published, and says when it only came off a feed', () => {
    const row = { id: 'm', input: 0.035, output: 0.14, status: 'current', lastVerified: '2026-12-29' };
    expect(badgeContent({ ...row, source: 'vendor' } as PriceRow).message).toBe(
      '$0.035/$0.14 per 1M · 2026-12-29',
    );
    expect(badgeContent({ ...row, source: 'litellm' } as PriceRow).message).toBe(
      '$0.035/$0.14 per 1M · community feed 2026-12-29',
    );
  });

  beforeEach(() => serveCatalog());

  it('serves an SVG badge with the price and confirmation date visible in the text', async () => {
    const response = await get('/badge/gpt-5.svg');
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('image/svg+xml; charset=utf-8');
    expect(response.headers.get('Cache-Control')).toBe('no-cache');
    const svg = await response.text();
    expect(svg).toContain('<svg');
    expect(svg).toContain('gpt-5');
    expect(svg).toContain('$1.25/$10 per 1M');
    expect(svg).toContain('2026-08-01');
  });

  it('serves a shields.io endpoint JSON with the same content', async () => {
    const response = await get('/badge/gpt-5.json');
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('application/json; charset=utf-8');
    expect(response.headers.get('Cache-Control')).toBe('no-cache');
    const body = (await response.json()) as {
      schemaVersion: number;
      label: string;
      message: string;
      color: string;
    };
    expect(body).toEqual({
      schemaVersion: 1,
      label: 'gpt-5',
      message: '$1.25/$10 per 1M · 2026-08-01',
      color: 'brightgreen',
    });
  });

  it('renders a legible fallback badge for an unknown model instead of a 404', async () => {
    const response = await get('/badge/not-a-real-model.svg');
    expect(response.status).toBe(200);
    const svg = await response.text();
    expect(svg).toContain('model not found');

    const json = (await (await get('/badge/not-a-real-model.json')).json()) as { message: string };
    expect(json.message).toBe('model not found');
  });

  it('is callable from any origin, like the rest of the API', async () => {
    expect((await get('/badge/gpt-5.svg')).headers.get('Access-Control-Allow-Origin')).toBe('*');
  });

  it('still answers with a badge, not a JSON error body, when the origin is down', async () => {
    // A prior test in this file may have left a cached catalog whose write was
    // still in flight when the top-level `beforeEach` cleared it — clearing it
    // again here, synchronously before the request, is what actually forces
    // the no-cache-entry path this test means to exercise.
    await caches.default.delete(new Request(CACHE_KEY));
    originUnreachable();
    const response = await get('/badge/gpt-5.svg');
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('image/svg+xml; charset=utf-8');
    expect(await response.text()).toContain('catalog unavailable');
  });
});

describe('mcptry status relay', () => {
  const GOOD =
    '<svg xmlns="http://www.w3.org/2000/svg" width="126" height="20" role="img" aria-label="mcptry: working, score 96/100"><title>mcptry: working</title><rect width="126" height="20" fill="#2ea44f"/></svg>';

  it('relays the live badge with a short cache and a lockdown policy', async () => {
    mcptry = () => new Response(GOOD, { headers: { 'Content-Type': 'image/svg+xml; charset=utf-8' } });
    const response = await get('/status/mcptry.svg');
    expect(response.status).toBe(200);
    expect(await response.text()).toBe(GOOD);
    expect(response.headers.get('Content-Type')).toBe('image/svg+xml; charset=utf-8');
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=300');
    expect(response.headers.get('Content-Security-Policy')).toContain("default-src 'none'");
    expect(response.headers.get('X-PromptSpend-Relay')).toBe('mcptry');
  });

  it('shows a grey "unavailable" badge when mcptry cannot be reached', async () => {
    const response = await get('/status/mcptry.svg');
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('unavailable');
    expect(response.headers.get('X-PromptSpend-Relay')).toBe('fallback');
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=60');
  });

  it.each([
    ['a script', '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'],
    ['an event handler', '<svg xmlns="http://www.w3.org/2000/svg" onload="x()"></svg>'],
    [
      'an outside link',
      '<svg xmlns="http://www.w3.org/2000/svg"><image href="https://evil.example/x.png"/></svg>',
    ],
    ['something that is not an SVG', '<html><body>hi</body></html>'],
    ['an oversized file', `<svg xmlns="http://www.w3.org/2000/svg">${'a'.repeat(30_000)}</svg>`],
  ])('refuses %s and serves the fallback instead', async (_name, body) => {
    mcptry = () => new Response(body, { headers: { 'Content-Type': 'image/svg+xml' } });
    const response = await get('/status/mcptry.svg');
    expect(response.headers.get('X-PromptSpend-Relay')).toBe('fallback');
    expect(await response.text()).not.toContain('alert(1)');
  });

  it('refuses a non-SVG content type and a failing status', async () => {
    mcptry = () => new Response(GOOD, { headers: { 'Content-Type': 'text/html' } });
    expect((await get('/status/mcptry.svg')).headers.get('X-PromptSpend-Relay')).toBe('fallback');
    mcptry = () => new Response(GOOD, { status: 500, headers: { 'Content-Type': 'image/svg+xml' } });
    expect((await get('/status/mcptry.svg')).headers.get('X-PromptSpend-Relay')).toBe('fallback');
  });
});

describe('when the catalog cannot be trusted', () => {
  it('returns 503 rather than an empty answer when the origin is down', async () => {
    serveCatalog('nope', 500);

    const response = await get('/v1/models');
    expect(response.status).toBe(503);
    expect(((await response.json()) as { error: string }).error).toMatch(/could not be read/);
  });

  it('refuses to serve a catalog that fails the site own validation rules', async () => {
    // Output priced below a tenth of input has always meant a parsing error
    // upstream. Passing it through would launder somebody else's bug into an
    // authoritative-looking API.
    serveCatalog({
      ...CATALOG,
      models: [{ ...CATALOG.models[0]!, pricing: { input: 100, output: 0.5 } }],
    });

    expect((await get('/v1/models')).status).toBe(503);
  });

  it('caches under a key of its own, never the catalog URL', async () => {
    // `caches.default` and the cache behind `fetch()` are the same cache, keyed
    // by URL. Storing under CATALOG_URL meant every `cache.put` overwrote the
    // entry `fetch()` reads from, so the Worker "revalidated" by reading back
    // its own day-old copy — new `fetchedAt`, `stale: false`, and a body that
    // never moved. It served an eighteen-minute-old catalog in production.
    expect(CACHE_KEY).not.toBe(env.CATALOG_URL);
    expect(new URL(CACHE_KEY).host).not.toBe(new URL(env.CATALOG_URL).host);
  });

  it('serves the new body once the freshness window has passed', async () => {
    const vars = env as unknown as Record<string, string>;
    const configured = vars.FRESH_SECONDS!;
    vars.FRESH_SECONDS = '0';
    try {
      serveCatalog();
      expect(((await (await get('/v1/models')).json()) as { count: number }).count).toBe(2);

      // The catalog moves, as it does every morning.
      const movedAt = new Date(Date.now() + 1000).toISOString();
      serveCatalog({ ...CATALOG, models: [CATALOG.models[0]!], generatedAt: movedAt });
      const response = await get('/v1/models');
      const body = (await response.json()) as { count: number; generatedAt: string };

      expect(body.count).toBe(1);
      expect(body.generatedAt).toBe(movedAt);
      expect(response.headers.get('X-PromptSpend-Generated-At')).toBe(movedAt);
    } finally {
      vars.FRESH_SECONDS = configured;
    }
  });

  it('serves a retained copy, labeled, rather than nothing at all', async () => {
    // Zero seconds of freshness means every request revalidates, which is the
    // same code path a cached copy takes once its window has passed — and it is
    // reachable from a test, where reaching into `caches.default` is not: the
    // Cache API only works inside a request context, and this is not one.
    //
    // `wrangler types` narrows each var to the literal string in
    // wrangler.jsonc, which is right for source and unhelpful for a test whose
    // whole point is to change one — hence the widening cast.
    const vars = env as unknown as Record<string, string>;
    const configured = vars.FRESH_SECONDS!;
    vars.FRESH_SECONDS = '0';
    try {
      serveCatalog();
      expect((await get('/v1/models')).status).toBe(200);

      originUnreachable();
      const response = await get('/v1/models');

      expect(response.status).toBe(200);
      expect(response.headers.get('X-PromptSpend-Stale')).toBe('true');
      expect(response.headers.get('Cache-Control')).toContain('max-age=0');
      expect(response.headers.get('Cache-Control')).not.toContain('stale-while-revalidate');
      expect(((await response.json()) as { count: number }).count).toBe(2);
    } finally {
      vars.FRESH_SECONDS = configured;
    }
  });
});

/**
 * How the origin read fails, as opposed to what the endpoints do afterwards.
 *
 * These go through `SELF.fetch` rather than calling `readCatalog` directly
 * because the Cache API only works inside a request context, and a test body is
 * not one. That also means the loopback-server approach `vscode/src/fetch.test.ts`
 * uses is unavailable here — workerd has no `node:http` server — so the origin is
 * the stub installed above, driven to produce the same five shapes.
 */
describe('how the catalog read fails', () => {
  /**
   * A cold cache, verified rather than assumed.
   *
   * `fetchAndStore` stores under `ctx.waitUntil`, so a write from the previous
   * test can land *after* the `beforeEach` delete. That is not hypothetical: it
   * served a good cached catalog to the test below that asserts a persistently
   * bad origin produces a 503, which passed as a 200 in 17ms. Every case here
   * asserts on what happens when the origin is actually read, so every case has
   * to start by making sure it will be.
   */
  async function coldCache(): Promise<void> {
    const key = new Request(CACHE_KEY);
    for (let attempt = 0; attempt < 20; attempt += 1) {
      await caches.default.delete(key);
      if ((await caches.default.match(key)) === undefined) {
        originHits = 0;
        return;
      }
    }
    throw new Error('the retained catalog could not be cleared');
  }

  /** The 503 detail is logged and never sent, so the log is where it is checked. */
  async function detailOf(path: string): Promise<string> {
    await coldCache();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      expect((await get(path)).status).toBe(503);
      return warn.mock.calls.map((call) => String(call[0])).join('\n');
    } finally {
      warn.mockRestore();
    }
  }

  it('names HTML for what it is instead of reporting a JSON syntax error', async () => {
    // Verbatim shape of the real incident: the catalog path served the site's
    // own page, 200 and all. Why it did is not known. `JSON.parse` would say
    // `Unexpected token '<'`, which is true and tells whoever reads these logs
    // nothing about a web page having arrived where a catalog should.
    serveRaw(200, 'text/html; charset=utf-8', '<!doctype html><html><body>PromptSpend</body></html>');

    const detail = await detailOf('/v1/models');
    expect(detail).toMatch(/Expected JSON/);
    expect(detail).toMatch(/text\/html/);
    // The status matters as much as the type: it is what separates "the origin
    // 404d and something rendered an error page" from "the origin answered 200
    // with the wrong body". The message that started this recorded neither.
    expect(detail).toMatch(/HTTP 200/);
    expect(detail).toMatch(/<!doctype html>/);
  });

  it('gives up after the retry rather than hammering a persistently bad origin', async () => {
    serveRaw(200, 'text/html', '<!doctype html>');
    await detailOf('/v1/models');
    expect(originHits).toBe(2);
  });

  it('reports the status code when the origin answers 503', async () => {
    serveRaw(503, 'text/plain', 'down for maintenance');
    expect(await detailOf('/v1/models')).toMatch(/HTTP 503/);
  });

  it('rejects JSON that is not a catalog rather than serving it as an empty one', async () => {
    // A server that answers with the right content type and the wrong shape is
    // the most dangerous case: it would otherwise become `count: 0`, which
    // looks identical to a catalog with nothing in it.
    serveCatalog({ hello: 'world' });
    expect(await detailOf('/v1/models')).toMatch(/failed validation/);
  });

  it('rejects a truncated body', async () => {
    serveRaw(200, 'application/json', JSON.stringify(CATALOG).slice(0, 400));
    await detailOf('/v1/models');
  });

  // Last in the block on purpose: it is the only case here that succeeds, so it
  // is the only one that leaves a `waitUntil` write in flight behind it.
  it('retries, so one bad response does not 503 the whole API', async () => {
    // The shape the real failure had: one bad response, then a good one. That
    // it did not repeat is the only thing established about it, and it is
    // enough to justify a second attempt — 400ms rather than an outage.
    await coldCache();
    let call = 0;
    origin = () => {
      call += 1;
      return call === 1
        ? new Response('<!doctype html>', { status: 200, headers: { 'Content-Type': 'text/html' } })
        : new Response(JSON.stringify(CATALOG), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
    };

    const response = await get('/v1/models');
    expect(response.status).toBe(200);
    expect(((await response.json()) as { count: number }).count).toBe(2);
    expect(originHits).toBe(2);
  });
});

describe('method handling', () => {
  it('says plainly that it is read-only', async () => {
    const response = await SELF.fetch(`${API}/v1/models`, { method: 'POST' });
    expect(response.status).toBe(405);
  });

  it('answers a preflight without touching the catalog', async () => {
    const response = await SELF.fetch(`${API}/v1/models`, { method: 'OPTIONS' });
    expect(response.status).toBe(204);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(originHits).toBe(0);
  });

  it('404s an endpoint that does not exist', async () => {
    expect((await get('/v2/models')).status).toBe(404);
    expect((await get('/v1/nonsense')).status).toBe(404);
  });

  it('calls a malformed model id a bad request rather than a server failure', async () => {
    serveCatalog();
    const response = await get('/v1/models/%');
    expect(response.status).toBe(400);
    expect(await response.text()).not.toContain('on our side');
  });

  it('bounds a reflected missing model id', async () => {
    serveCatalog();
    const response = await get(`/v1/models/${'x'.repeat(500)}`);
    expect(response.status).toBe(404);
    expect((await response.text()).length).toBeLessThan(250);
  });
});

describe('freshness ceiling', () => {
  it('marks a valid but abandoned catalog unhealthy', async () => {
    serveCatalog({ ...CATALOG, generatedAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString() });
    const health = await get('/v1/health');
    expect(health.status).toBe(503);
    expect(health.headers.get('X-PromptSpend-Stale')).toBe('true');
    expect(((await health.json()) as { ok: boolean }).ok).toBe(false);

    const prices = await get('/v1/prices');
    expect(prices.headers.get('X-PromptSpend-Stale')).toBe('true');
  });
});

describe('a promotional rate is the rate', () => {
  // /v1/prices is the "only numbers" shape: a caller reading it is asking what
  // a token costs today and has nowhere to put a promotional window. It read
  // pricing.input directly, so during Claude Sonnet 5's introductory period it
  // served $3/$15 -- September's rate, quoted in August.
  const PROMO = {
    ...CATALOG,
    models: [
      {
        ...CATALOG.models[0]!,
        id: 'promo-model',
        pricing: {
          input: 3,
          output: 15,
          cachedInput: 0.3,
          intro: { input: 2, output: 10, cachedInput: 0.2, until: '2026-08-31' },
        },
      },
    ],
  } as PricingCatalog;

  it('quotes the promoted rate while the promotion is running', () => {
    const row = priceRows(PROMO, new Date('2026-08-06T00:00:00Z'))[0]!;
    expect(row.input).toBe(2);
    expect(row.output).toBe(10);
    expect(row.cachedInput).toBe(0.2);
  });

  it('carries the standard rates and the lapse date alongside', () => {
    const row = priceRows(PROMO, new Date('2026-08-06T00:00:00Z'))[0]!;
    expect(row.promotionalUntil).toBe('2026-08-31');
    expect(row.standardInput).toBe(3);
    expect(row.standardOutput).toBe(15);
  });

  it('reverts once the promotion has lapsed', () => {
    const row = priceRows(PROMO, new Date('2026-09-01T00:00:00Z'))[0]!;
    expect(row.input).toBe(3);
    expect(row.output).toBe(15);
    expect(row.promotionalUntil).toBeNull();
    expect(row.standardInput).toBeNull();
  });

  it('leaves a model with no promotion alone', () => {
    const row = priceRows(CATALOG, new Date('2026-08-06T00:00:00Z'))[0]!;
    expect(row.input).toBe(1.25);
    expect(row.promotionalUntil).toBeNull();
  });
});

describe('the hosted MCP server', () => {
  beforeEach(() => serveCatalog());

  const rpc = (body: unknown) =>
    SELF.fetch(`${API}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
      body: JSON.stringify(body),
    });

  it('completes the handshake and agrees on a protocol version', async () => {
    const response = await rpc({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } },
    });
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('application/json; charset=utf-8');
    const body = (await response.json()) as {
      result: { protocolVersion: string; serverInfo: { name: string } };
    };
    expect(body.result.protocolVersion).toBe('2025-06-18');
    expect(body.result.serverInfo.name).toBe('promptspend');
  });

  it('offers its newest protocol version to a client asking for one it does not know', async () => {
    const body = (await (
      await rpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '1999-01-01' } })
    ).json()) as { result: { protocolVersion: string } };
    expect(body.result.protocolVersion).toBe('2025-11-25');
  });

  it('acknowledges a notification with 202 and no body', async () => {
    const response = await rpc({ jsonrpc: '2.0', method: 'notifications/initialized' });
    expect(response.status).toBe(202);
    expect(await response.text()).toBe('');
  });

  it('lists the same three tools as the npm package, without reading the catalog', async () => {
    const body = (await (await rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' })).json()) as {
      result: { tools: { name: string; annotations?: { readOnlyHint?: boolean } }[] };
    };
    expect(body.result.tools.map((t) => t.name)).toEqual(['get_price', 'estimate_cost', 'find_cheaper']);
    expect(body.result.tools.every((t) => t.annotations?.readOnlyHint === true)).toBe(true);
    expect(originHits).toBe(0);
  });

  it('answers a past date from the published history', async () => {
    const body = (await (
      await rpc({
        jsonrpc: '2.0',
        id: 9,
        method: 'tools/call',
        params: { name: 'get_price', arguments: { model_name: 'gpt-5', as_of: '2026-08-20' } },
      })
    ).json()) as { result: { content: { text: string }[]; isError?: boolean } };
    expect(body.result.isError).toBeUndefined();
    const price = JSON.parse(body.result.content[0]!.text) as {
      input_per_million_usd: number;
      changes_since: { date: string; kind: string }[];
    };
    expect(price.input_per_million_usd).toBe(1.5);
    expect(price.changes_since).toEqual([expect.objectContaining({ date: '2026-09-01', kind: 'price' })]);
  });

  it('prices a model with its provenance', async () => {
    const body = (await (
      await rpc({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'get_price', arguments: { model_name: 'gpt-5' } },
      })
    ).json()) as { result: { content: { text: string }[]; isError?: boolean } };
    expect(body.result.isError).toBeUndefined();
    const price = JSON.parse(body.result.content[0]!.text) as {
      input_per_million_usd: number;
      provenance: { last_verified: string };
    };
    expect(price.input_per_million_usd).toBe(1.25);
    expect(price.provenance.last_verified).toBe('2026-08-01');
  });

  it('reports an unknown tool as a JSON-RPC error and an unknown method as not found', async () => {
    const tool = (await (
      await rpc({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'nope', arguments: {} } })
    ).json()) as { error: { code: number } };
    expect(tool.error.code).toBe(-32602);
    const method = (await (await rpc({ jsonrpc: '2.0', id: 5, method: 'resources/list' })).json()) as {
      error: { code: number };
    };
    expect(method.error.code).toBe(-32601);
  });

  it('turns an unreachable catalog into a tool error the agent can relay, not a protocol failure', async () => {
    originUnreachable();
    const body = (await (
      await rpc({
        jsonrpc: '2.0',
        id: 6,
        method: 'tools/call',
        params: { name: 'get_price', arguments: { model_name: 'gpt-5' } },
      })
    ).json()) as { result: { isError: boolean; content: { text: string }[] } };
    expect(body.result.isError).toBe(true);
    expect(body.result.content[0]!.text).toContain('could not be read');
  });

  it('answers a batch, rejects malformed JSON, and declines GET', async () => {
    const batch = (await (
      await rpc([
        { jsonrpc: '2.0', id: 1, method: 'ping' },
        { jsonrpc: '2.0', method: 'notifications/initialized' },
      ])
    ).json()) as unknown[];
    expect(batch).toHaveLength(1);

    const bad = await SELF.fetch(`${API}/mcp`, { method: 'POST', body: '{not json' });
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as { error: { code: number } }).error.code).toBe(-32700);

    const getResponse = await get('/mcp');
    expect(getResponse.status).toBe(405);
  });

  it('lets a browser-based client call it cross-origin', async () => {
    const preflight = await SELF.fetch(`${API}/mcp`, { method: 'OPTIONS' });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('Access-Control-Allow-Methods')).toContain('POST');
    expect(preflight.headers.get('Access-Control-Allow-Headers')).toContain('Mcp-Protocol-Version');
  });
});

describe('the calculator other sites may frame', () => {
  const EMBED = '/embed/calculator/';

  it('may be framed by anybody, and may do nothing but run its own script', async () => {
    serveCatalog();
    const response = await get(`${EMBED}?model=gpt-5&input=2000`);
    const body = await response.text();
    const policy = response.headers.get('Content-Security-Policy') ?? '';

    expect(response.status).toBe(200);
    expect(policy).toContain('frame-ancestors *');
    expect(response.headers.get('X-Frame-Options')).toBeNull();
    expect(policy).toContain("default-src 'none'");
    expect(policy).toContain("form-action 'none'");
    expect(policy).toContain('sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox');
    expect(policy).not.toMatch(/unsafe|connect-src|allow-same-origin|https?:/);
    expect(response.headers.get('Set-Cookie')).toBeNull();
    expect(response.headers.get('Access-Control-Allow-Origin')).toBeNull();
    expect(response.headers.get('Cache-Control')).toContain('no-transform');
    // No measuring tag, and no script from anywhere else. `data-no-clarity` keeps Clarity out of a box.
    expect(body).not.toMatch(
      /<script[^>]+src=|googletagmanager|(?<!data-no-)clarity|facebook|licdn|ahrefs|cloudflareinsights/,
    );

    // The policy names exactly the script and style in the page, or a browser runs neither.
    for (const [tag, directive] of [
      ['<script>', 'script-src'],
      ['<style>', 'style-src'],
    ] as const) {
      const source = body.split(tag)[1]!.split('</')[0]!;
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(source));
      const hash = btoa(String.fromCharCode(...new Uint8Array(digest)));
      expect(policy).toContain(`${directive} 'sha256-${hash}'`);
    }
  });

  it('is the same document whatever the address says', async () => {
    serveCatalog();
    const plain = await (await get(EMBED)).text();
    const loaded = await (await get(`${EMBED}?model="><script>alert(1)</script>&input=9`)).text();
    expect(loaded).toBe(plain);
  });

  it('is the only address that may be framed', async () => {
    serveCatalog();
    const others = [
      '/',
      '/status',
      '/embed',
      '/embed/',
      '/embed/calculator/x',
      '/embed/calculators',
      '/embed/%63alculator',
      '/EMBED/CALCULATOR',
      '//embed/calculator',
      '/v1/health',
      '/v1/models',
      '/v1/models/gpt-5',
      '/v1/models/embed/calculator',
      '/v1/providers',
      '/v1/prices',
      '/v1/prices.csv',
      '/v1/changes',
      '/badge/gpt-5.svg',
      '/badge/gpt-5.json',
      '/llms.txt',
      '/openapi.json',
      '/robots.txt',
      '/sitemap.xml',
      '/style.css',
      '/t.js',
    ];
    for (const path of others) {
      const response = await get(path);
      const policy = response.headers.get('Content-Security-Policy') ?? '';
      expect(frameable(response.headers), path).toBe(false);
      expect(response.headers.get('X-Frame-Options'), path).toBe('DENY');
      expect(policy, path).not.toContain('frame-ancestors *');
      if (response.headers.get('Content-Type')?.includes('text/html'))
        expect(policy, path).toContain("frame-ancestors 'none'");
    }
    const post = await SELF.fetch(`${API}${EMBED}`, { method: 'POST' });
    expect(post.status).toBe(405);
    expect(frameable(post.headers)).toBe(false);
    expect(frameable((await get(EMBED)).headers)).toBe(true);
  });

  it('shows a sentence and the way to the site when the prices cannot be read', async () => {
    originUnreachable();
    const response = await get(EMBED);
    const body = await response.text();
    expect(response.status).toBe(503);
    expect(response.headers.get('Cache-Control')).toContain('no-store');
    expect(response.headers.get('Content-Security-Policy')).toContain('frame-ancestors *');
    expect(body).toContain('Prices are not available right now');
    expect(body).not.toContain('$');
  });
});
