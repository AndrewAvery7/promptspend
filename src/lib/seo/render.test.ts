import { describe, expect, it } from 'vitest';
import type { Model, PricingCatalog } from '@/lib/pricing/types';
import { SCHEMA_VERSION } from '@/lib/pricing/types';
import type { HistoryRow, PriceHistory } from '@/lib/pricing/history';
import { GOOGLE_ANALYTICS_ENABLED, GOOGLE_COUNTRY_DOMAINS } from '@/lib/analytics/config';
import { pageTypeForPath } from '@/lib/analytics/page-type';
import { buildPages } from './pages';
import {
  layout,
  escapeHtml,
  renderAppPage,
  renderComparisonPage,
  renderComparisonsIndex,
  renderModelPage,
  renderModelsIndex,
  renderDataPage,
  renderNotFoundPage,
  renderWritingIndex,
  renderWritingPage,
  renderProviderPage,
  renderProvidersIndex,
  renderRetiredComparisonPage,
  type RenderContext,
} from './render';

const ASOF = new Date('2026-08-02T00:00:00Z');

/** Records what it was asked to hash, so the CSP and the emitted block can be
 *  checked against each other without pulling `node:crypto` into a jsdom test. */
function recordingContext(overrides: Partial<RenderContext> = {}): RenderContext & { hashed: string[] } {
  const hashed: string[] = [];
  return {
    siteUrl: 'https://promptspend.com',
    basePath: '/',
    cssPath: '/assets/pages.abc12345.css',
    generatedAt: '2026-08-02T02:00:00.000Z',
    apiUrl: 'https://promptspend.dev',
    hashInline: (content: string) => {
      hashed.push(content);
      return `LEN${content.length}`;
    },
    hashed,
    ...overrides,
  };
}

function model(id: string, overrides: Partial<Model> = {}): Model {
  return {
    id,
    providerId: 'openai',
    displayName: id,
    status: 'current',
    contextWindow: 400_000,
    maxOutput: 100_000,
    capabilityIndex: 70,
    pricing: { input: 1, output: 4 },
    tokenizer: { kind: 'tiktoken', encoding: 'o200k_base' },
    capabilities: { reasoning: false, vision: false },
    provenance: { source: 'vendor', lastVerified: '2026-08-01' },
    ...overrides,
  };
}

function catalog(models: Model[]): PricingCatalog {
  return {
    schemaVersion: SCHEMA_VERSION,
    generatedAt: '2026-08-02T02:00:00.000Z',
    providers: [
      { id: 'openai', name: 'OpenAI', country: 'US', pricingUrl: 'https://openai.com/api/pricing/' },
      { id: 'anthropic', name: 'Anthropic', country: 'US' },
    ],
    models,
  };
}

function everyPage(models: Model[]): { html: string; ctx: ReturnType<typeof recordingContext> }[] {
  const ctx = recordingContext();
  const set = buildPages(catalog(models), { asOf: ASOF });
  return [
    renderModelsIndex(set, ctx),
    renderProvidersIndex(set, ctx),
    renderComparisonsIndex(set, ctx),
    ...set.models.map((page) => renderModelPage(page, ctx)),
    ...set.providers.map((page) => renderProviderPage(page, ctx)),
    ...set.comparisons.map((page) => renderComparisonPage(page, ctx)),
  ].map((html) => ({ html, ctx }));
}

const SAMPLE = [model('gpt-5'), model('claude-opus-5', { providerId: 'anthropic' })];

describe('escapeHtml', () => {
  it('neutralises every character that can end an attribute or open a tag', () => {
    expect(escapeHtml(`<img src=x onerror="alert('1')">`)).toBe(
      '&lt;img src=x onerror=&quot;alert(&#39;1&#39;)&quot;&gt;',
    );
  });
});

describe('rendered pages', () => {
  it("describes a single-model provider's discounts without counting to one", () => {
    const html = (pricing: Model['pricing']) => {
      const set = buildPages(catalog([model('claude', { providerId: 'anthropic', pricing })]), {
        asOf: ASOF,
      });
      return renderProviderPage(set.providers[0]!, recordingContext());
    };
    const cached = html({ input: 1, output: 4, cachedInput: 0.1, batchDiscount: 0.5 });
    expect(cached).toContain(
      'claude has a cached-input rate, 90% off its fresh input rate. claude has a batch discount: 50% off both rates for work that can wait.',
    );
    expect(cached).not.toMatch(/\b1 (of 1|models|current models)\b/);
    expect(html({ input: 1, output: 4 })).toContain(
      'We have no cached-input rate on file for claude. We have no batch rate on file for claude.',
    );
  });

  it('lists every provider and every comparison as an ItemList on the two indexes', () => {
    const set = buildPages(catalog(SAMPLE), { asOf: ASOF });
    expect(set.comparisons.length).toBeGreaterThan(0);
    const providers = renderProvidersIndex(set, recordingContext());
    expect(providers).toContain('"ItemList"');
    expect(providers).toContain(`"numberOfItems":${set.providers.length}`);
    const compare = renderComparisonsIndex(set, recordingContext());
    expect(compare).toContain('"ItemList"');
    expect(compare).toContain(`"numberOfItems":${set.comparisons.length}`);
    for (const page of set.comparisons) {
      expect(compare).toContain(`"https://promptspend.com${page.path}"`);
    }
  });

  it('distinguishes total context from a separately sourced maximum input', () => {
    const limited = model('limited', {
      contextWindow: 1050000,
      maxInput: 922000,
      maxOutput: 128000,
      limitsSource: 'https://example.com/limits',
    });
    const set = buildPages(catalog([limited]), { asOf: ASOF });
    const html = renderModelPage(set.models[0]!, recordingContext());
    expect(html).toContain('Maximum input');
    expect(html).toContain('922K');
    expect(html).toContain('https://example.com/limits');
  });

  it('sorts active free promotions first and never recommends paid alternatives to them', () => {
    const promo = model('promo', {
      pricing: { input: 1, output: 4, intro: { input: 0, output: 0, until: '2026-08-31' } },
      capabilityIndex: undefined,
    });
    const paid = model('paid', { pricing: { input: 0.1, output: 0.4 } });
    const set = buildPages(catalog([paid, promo]), { asOf: ASOF });
    const index = renderModelsIndex(set, recordingContext());
    expect(index.indexOf('/models/promo/')).toBeLessThan(index.indexOf('/models/paid/'));
    const html = renderModelPage(
      set.models.find((page) => page.id === 'promo')!,
      recordingContext(),
    );
    expect(html).toContain('No current, non-stale model in the catalog is cheaper');
    expect(html).not.toContain('simply the cheaper options, best-scored first');
  });

  it('escapes a display name that arrived from upstream carrying markup', () => {
    const hostile = model('evil', { displayName: '<script>alert(1)</script>' });
    const set = buildPages(catalog([hostile]), { asOf: ASOF });
    const html = renderModelPage(set.models[0]!, recordingContext());

    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it("links a model page to its provider's free-tier page when one exists, and only then", () => {
    const set = buildPages(catalog([model('plain', { displayName: 'Plain Model' })]), { asOf: ASOF });
    const page = set.models[0]!;
    const free = renderModelPage(page, recordingContext(), {
      verdict: 'ongoing',
      path: '/providers/acme/free/',
    });
    expect(free).toContain('<th scope="row">Free tier</th>');
    expect(free).toContain('<a href="/providers/acme/free/">Ongoing free tier</a>');
    expect(renderModelPage(page, recordingContext())).not.toContain('<th scope="row">Free tier</th>');
  });

  it("shows a model's sourced benchmark, and nothing for a model without one", () => {
    const set = buildPages(catalog([model('plain', { displayName: 'Plain Model' })]), { asOf: ASOF });
    const entry = {
      modelId: 'plain',
      benchmark: 'Artificial Analysis Intelligence Index',
      score: 42,
      unit: '',
      url: 'https://artificialanalysis.ai/leaderboards/models',
      quote: 'Plain Model | 42',
      reportedBy: 'independent (Artificial Analysis)',
      readOn: '2026-10-30',
    };
    const withRow = renderModelPage(
      set.models[0]!,
      recordingContext({ benchmarks: new Map([['plain', entry]]) }),
    );
    expect(withRow).toContain('<h2>Independent benchmark</h2>');
    expect(withRow).toContain('scores 42 on the Artificial Analysis Intelligence Index');
    expect(withRow).toContain('read Oct 30, 2026');
    expect(renderModelPage(set.models[0]!, recordingContext())).not.toContain('Independent benchmark');
  });

  it('puts the estimate action and the source ahead of the long explanations, and keeps the old route', () => {
    const set = buildPages(catalog([model('plain', { displayName: 'Plain Model' })]), { asOf: ASOF });
    const html = renderModelPage(set.models[0]!, recordingContext());

    const lead = html.indexOf('Price your own workload');
    const rates = html.indexOf('What Plain Model costs');
    const examples = html.indexOf('What that means in practice');
    expect(lead).toBeGreaterThan(-1);
    expect(lead).toBeLessThan(rates);
    expect(rates).toBeLessThan(examples);
    // The proof is up there too, and the section it came from is still below.
    const proof = html.indexOf('own page Aug 1, 2026');
    expect(proof).toBeGreaterThan(-1);
    expect(proof).toBeLessThan(rates);
    expect(html).toContain('<h2 id="source">');
    expect(html).toContain('Change the assumptions in the calculator');
  });

  it('never lets a display name break out of the JSON-LD block', () => {
    const hostile = model('evil', { displayName: 'x</script><script>alert(1)</script>' });
    const set = buildPages(catalog([hostile]), { asOf: ASOF });
    const html = renderModelPage(set.models[0]!, recordingContext());

    // One script element, and it is the data block.
    expect(html.match(/<script/g)).toHaveLength(1);
    expect(html).toContain('\\u003c/script>');
  });

  it('hashes exactly the JSON-LD it emits, so the policy cannot drift', () => {
    for (const { html, ctx } of everyPage(SAMPLE)) {
      const emitted = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)?.[1];
      expect(emitted).toBeDefined();
      expect(ctx.hashed).toContain(emitted);
      expect(html).toContain(`script-src &#39;self&#39; &#39;sha256-LEN${emitted!.length}&#39;`);
    }
  });

  it('emits JSON-LD that parses', () => {
    for (const { html } of everyPage(SAMPLE)) {
      const emitted = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)![1]!;
      const parsed = JSON.parse(emitted) as { '@context': string; '@graph': unknown[] };
      expect(parsed['@context']).toBe('https://schema.org');
      expect(parsed['@graph'].length).toBeGreaterThan(0);
    }
  });

  it('never emits a Product without offers, which Search Console flags as critical', () => {
    const products: Record<string, unknown>[] = [];
    const walk = (node: unknown): void => {
      if (Array.isArray(node)) return node.forEach(walk);
      if (node && typeof node === 'object') {
        const obj = node as Record<string, unknown>;
        if (obj['@type'] === 'Product') products.push(obj);
        Object.values(obj).forEach(walk);
      }
    };
    for (const { html } of everyPage(SAMPLE)) {
      walk(JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)![1]!));
    }
    expect(products.length).toBeGreaterThan(0);
    for (const product of products) {
      expect(product.offers ?? product.review ?? product.aggregateRating).toBeTruthy();
    }
  });

  it('dates every model, provider, comparison and index page from the ledger', () => {
    // Ahrefs, 2026-12-12: ~250 of these pages had no machine-readable date.
    // The date is the ledger's `lastmod` (when the content last changed), so a
    // page re-dated from a ledger must say that date, not the build date.
    const base = buildPages(catalog(SAMPLE), { asOf: ASOF });
    const all = [
      base.modelsIndex,
      base.providersIndex,
      base.comparisonsIndex,
      ...base.models,
      ...base.providers,
      ...base.comparisons,
    ];
    const ledger = Object.fromEntries(
      all.map((page) => [
        page.path,
        { published: '2026-01-02', lastmod: '2026-01-03', fingerprint: page.fingerprint },
      ]),
    );
    const set = buildPages(catalog(SAMPLE), { asOf: ASOF, ledger });
    const ctx = recordingContext();
    const rendered = [
      renderModelsIndex(set, ctx),
      renderProvidersIndex(set, ctx),
      renderComparisonsIndex(set, ctx),
      ...set.models.map((page) => renderModelPage(page, ctx)),
      ...set.providers.map((page) => renderProviderPage(page, ctx)),
      ...set.comparisons.map((page) => renderComparisonPage(page, ctx)),
    ];
    expect(rendered.length).toBeGreaterThan(5);
    for (const html of rendered) {
      const graph = (
        JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)![1]!) as {
          '@graph': { '@type': string; dateModified?: string }[];
        }
      )['@graph'];
      const node = graph.find((n) => n['@type'] === 'WebPage' || n['@type'] === 'CollectionPage');
      expect(node?.dateModified).toBe('2026-01-03');
    }
  });

  it('points comparison pages at the model pages’ own Product ids', () => {
    const set = buildPages(catalog(SAMPLE), { asOf: ASOF });
    const versus = set.comparisons[0]!;
    const ctx = recordingContext();
    const ld = JSON.parse(
      /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(
        renderComparisonPage(versus, ctx),
      )![1]!,
    ) as { '@graph': { '@type': string; about?: { '@id': string }[] }[] };
    const about = ld['@graph'].find((n) => n['@type'] === 'WebPage')!.about!;
    const modelIds = set.models.map((m) => {
      const graph = (
        JSON.parse(
          /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(renderModelPage(m, ctx))![1]!,
        ) as { '@graph': { '@type': string; '@id'?: string }[] }
      )['@graph'];
      return graph.find((n) => n['@type'] === 'Product')!['@id'];
    });
    expect(about).toHaveLength(2);
    for (const ref of about) expect(modelIds).toContain(ref['@id']);
  });

  it('carries a self-referencing absolute canonical', () => {
    const set = buildPages(catalog(SAMPLE), { asOf: ASOF });
    const html = renderModelPage(set.models[0]!, recordingContext());

    expect(html).toContain(`<link rel="canonical" href="https://promptspend.com${set.models[0]!.path}" />`);
    expect(html).toContain(
      `<meta property="og:url" content="https://promptspend.com${set.models[0]!.path}" />`,
    );
  });

  it('offers the API in the footer, since llms.txt tells readers to prefer it', () => {
    // These are the most-crawled pages here, and llms.txt says in as many words:
    // "Prefer the API over scraping these pages." Their footer offered the
    // calculator, the indexes and the source, and no way to reach the API at
    // all — two generated artifacts disagreeing about how a machine should read
    // the catalog, each looking perfectly fine on its own. Since 2026-12-02 the
    // link goes to the /api/ page (endpoints, filters, an example row), which
    // links on to the API itself: a page titled for the question is what
    // search and AI answers find, where the bare API host was never cited.
    for (const { html, ctx } of everyPage(SAMPLE)) {
      expect(html).toContain(`<a href="${ctx.basePath}api/">Pricing API</a>`);
      expect(html).toContain(`<a href="${ctx.basePath}mcp/">MCP server</a>`);
    }
  });

  it('uses no inline style attributes, which the policy would silently drop', () => {
    // style-src is 'self' with no 'unsafe-inline'. An inline style attribute
    // would not error — it would just not apply, on every page at once.
    for (const { html } of everyPage(SAMPLE)) {
      expect(html).not.toMatch(/\sstyle="/);
    }
  });

  it('prefixes every internal link with the base path when the site is on a subpath', () => {
    const ctx = recordingContext({ basePath: '/promptspend/' });
    const set = buildPages(catalog(SAMPLE), { asOf: ASOF });
    const html = renderModelPage(set.models[0]!, ctx);

    expect(html).toContain('href="/promptspend/models/');
    expect(html).toContain('href="/promptspend/assets/pages.abc12345.css"');
    // ...and never a root-relative one that would 404 on a project page.
    expect(html).not.toMatch(/href="\/models\//);
  });

  it('links a model page to the calculator with that model already chosen', () => {
    const set = buildPages(catalog(SAMPLE), { asOf: ASOF });
    const html = renderModelPage(
      set.models.find((page) => page.id === 'gpt-5')!,
      recordingContext(),
    );

    expect(html).toContain('href="/?m=gpt-5&amp;sys=800&amp;usr=400&amp;out=900&amp;t=6&amp;cpd=2500');
  });

  it('names both cache lifetimes when a model sells a one-hour write', () => {
    const base = model('gpt-5');
    const withHour = { ...base, pricing: { ...base.pricing, cacheWrite: 1.5625, cacheWrite1h: 2.5 } };
    const set = buildPages(catalog([withHour]), { asOf: ASOF });
    const html = renderModelPage(
      set.models.find((page) => page.id === 'gpt-5')!,
      recordingContext(),
    );
    expect(html).toContain('Cache write (5 minutes)');
    expect(html).toContain('Cache write (1 hour)');
    expect(html).toContain('$2.50<');
  });

  it('states the promotional window rather than quietly showing the promoted rate', () => {
    const set = buildPages(
      catalog([
        model('promo', {
          pricing: { input: 1, output: 4, intro: { input: 0.5, output: 2, until: '2026-08-31' } },
        }),
      ]),
      { asOf: ASOF },
    );
    const html = renderModelPage(set.models[0]!, recordingContext());

    expect(html).toContain('promotional rates, in force until Aug 31, 2026');
    expect(html).toContain('$0.5');
  });

  it('marks each promotional figure in the rate card, with the standard rate in its tooltip', () => {
    const promo = model('promo', {
      pricing: {
        input: 1,
        output: 4,
        cachedInput: 0.1,
        cacheWrite: 1.25,
        intro: { input: 0.5, output: 2, cachedInput: 0.05, until: '2026-08-31' },
      },
    });
    const set = buildPages(catalog([promo]), { asOf: ASOF });
    const html = renderModelPage(set.models[0]!, recordingContext());

    const cell = (figure: string) =>
      new RegExp(
        `<td role="cell" class="num rates__price">\\${figure}<span class="rate-promo" title="([^"]*)">`,
      ).exec(html)?.[1];

    // Input, output and cached input are promoted; each cell says so and names
    // what it will cost once the promotion ends.
    expect(cell('$0.50')).toBe('Promotional rate until Aug 31, 2026 — standard rate $1/M');
    expect(cell('$2.00')).toBe('Promotional rate until Aug 31, 2026 — standard rate $4/M');
    expect(cell('$0.05')).toBe('Promotional rate until Aug 31, 2026 — standard rate $0.10/M');
    // The vendor published no promotional write rate, so that cell is the
    // standard one and carries no marker.
    expect(html).toMatch(/<td role="cell" class="num rates__price">\$1\.25<\/td>/);
    expect(html.match(/class="rate-promo"/g)).toHaveLength(3);
    // The glyph is decoration; the sentence reaches a screen reader as text.
    expect(html).toContain('<span class="visually-hidden"> (Promotional rate until Aug 31, 2026');
  });

  it('drops the marker, and the promotional figure, once the window has closed', () => {
    const promo = model('promo', {
      pricing: { input: 1, output: 4, intro: { input: 0.5, output: 2, until: '2026-08-31' } },
    });
    const set = buildPages(catalog([promo]), { asOf: new Date('2026-09-01T00:00:00Z') });
    const html = renderModelPage(set.models[0]!, recordingContext());

    expect(html).not.toContain('rate-promo');
    expect(html).not.toContain('promotional rates, in force');
    expect(html).toMatch(/<td role="cell" class="num rates__price">\$1\.00<\/td>/);
  });

  it('marks the same promotion wherever the model is listed, not only on its own page', () => {
    // Cheap enough to be the provider's cheapest and everyone else's alternative,
    // scored highly enough to earn a comparison page.
    const promo = model('promo', {
      providerId: 'anthropic',
      capabilityIndex: 80,
      pricing: { input: 0.8, output: 3.2, intro: { input: 0.4, output: 1.6, until: '2026-08-31' } },
    });
    const set = buildPages(catalog([...SAMPLE, promo]), { asOf: ASOF });
    const ctx = recordingContext();

    const marked = (html: string) => (html.match(/class="rate-promo"/g) ?? []).length;
    // Its own row in the index; the other model's page lists it as an alternative.
    expect(marked(renderModelsIndex(set, ctx))).toBe(2);
    expect(
      marked(
        renderModelPage(
          set.models.find((page) => page.id === 'gpt-5')!,
          ctx,
        ),
      ),
    ).toBe(2);
    // The provider table, and the providers index where it is the cheapest.
    expect(
      marked(
        renderProviderPage(
          set.providers.find((page) => page.id === 'anthropic')!,
          ctx,
        ),
      ),
    ).toBe(2);
    expect(marked(renderProvidersIndex(set, ctx))).toBe(1);
    // Both rate-card rows on a comparison against it.
    const versus = set.comparisons.find((page) => page.left.id === 'promo' || page.right.id === 'promo')!;
    expect(marked(renderComparisonPage(versus, ctx))).toBe(2);
    // And never the standard figure alongside.
    expect(
      renderProviderPage(
        set.providers.find((page) => page.id === 'anthropic')!,
        ctx,
      ),
    ).not.toContain('$0.8<');
  });

  it('surfaces a review flag instead of presenting a disputed price as settled', () => {
    const set = buildPages(
      catalog([
        model('doubtful', {
          provenance: {
            source: 'litellm',
            lastVerified: '2026-08-01',
            needsReview: true,
            reviewNote: 'sources disagree by 40%',
          },
        }),
      ]),
      { asOf: ASOF },
    );
    const html = renderModelPage(set.models[0]!, recordingContext());

    expect(html).toContain('flagged for review');
    expect(html).toContain('sources disagree by 40%');
  });

  it('shows the confirmed price and says a reported change is waiting', () => {
    const provenance = {
      source: 'litellm' as const,
      lastVerified: '2026-12-28',
      needsReview: true,
      reviewNote: 'the price feed moved 900%',
      pendingChange: { input: 5, output: 15, reportedOn: '2026-12-29' },
    };
    const set = buildPages(catalog([model('held', { pricing: { input: 0.5, output: 1.5 }, provenance })]), {
      asOf: ASOF,
    });
    const html = renderModelPage(set.models[0]!, recordingContext());

    expect(html).toContain('Change reported Dec 29, awaiting confirmation');
    expect(html).toContain('$5 in / $15 out');
    expect(html).not.toContain('flagged for review');
  });

  it('shows a small gap as a percentage and a large one as a multiple', () => {
    const set = buildPages(
      catalog([
        model('a', { providerId: 'openai', pricing: { input: 1, output: 4 } }),
        model('b', { providerId: 'anthropic', pricing: { input: 2.4, output: 9.6 } }),
      ]),
      { asOf: ASOF },
    );
    const html = renderComparisonPage(set.comparisons[0]!, recordingContext());

    // 2.4x apart on every rate, so the verdict reads as a multiple.
    expect(html).toContain('b costs 2.4 times as much.');
    expect(html).not.toMatch(/\d% more/);
  });

  it('sorts the index by price even for models that carry no rank', () => {
    // `rank` is null for anything not current, and sorting on it dumped the
    // legacy rows at the bottom in id order — under a heading that says the
    // table is sorted by price.
    const set = buildPages(
      catalog([
        model('dear-current', { pricing: { input: 10, output: 40 } }),
        model('cheap-legacy', { status: 'legacy', pricing: { input: 0.1, output: 0.4 } }),
      ]),
      { asOf: ASOF },
    );
    const html = renderModelsIndex(set, recordingContext());

    expect(html.indexOf('cheap-legacy')).toBeLessThan(html.indexOf('dear-current'));
    // ...and the reader is told why one of them is at the bottom of a list.
    expect(html).toContain('<span class="pill">legacy</span>');
  });

  it('declares a policy with no unsafe-inline and exactly the approved remote origins', () => {
    // Written out by hand rather than imported from src/lib/analytics/config.ts,
    // so that adding an origin there fails here until somebody means it.
    // While Google Analytics is paused the policy names none of
    // Google's hosts; while it runs, exactly these.
    const google = GOOGLE_ANALYTICS_ENABLED
      ? [
          'https://www.googletagmanager.com',
          'https://*.google-analytics.com',
          'https://*.analytics.google.com',
          'https://analytics.google.com',
          'https://*.g.doubleclick.net',
          'https://www.google.com',
          'https://google.com',
          'https://adservice.google.com',
          'https://pagead2.googlesyndication.com',
          // www.google.<country> for Google's 186 country domains (2026-10-30).
          ...GOOGLE_COUNTRY_DOMAINS.map((domain) => `https://www.${domain}`),
        ]
      : [];
    // Written out, so a change to src/lib/analytics/clarity.ts fails here until meant.
    const clarity = ['https://*.clarity.ms', 'https://c.bing.com'];
    // Meta Pixel and LinkedIn Insight Tag (2026-11-29).
    const adScript = ['https://connect.facebook.net', 'https://snap.licdn.com'];
    const adReport = [
      'https://www.facebook.com',
      'https://px.ads.linkedin.com',
      'https://px4.ads.linkedin.com',
    ];
    const approved: Record<string, string[]> = {
      // LaunchNest's badge (2026-10-05), Wellknown's status badge (2026-11-02),
      // and Google Analytics' image fallback.
      // promptspend.dev: our own hub, relaying the mcptry badge.
      // Microsoft Clarity (2026-11-29) in script-src, connect-src and img-src.
      'img-src': [
        'https://launchnest.io',
        'https://wellknown.network',
        'https://promptspend.dev',
        ...clarity,
        ...adReport,
        ...google,
      ],
      // Cloudflare's beacon (2026-10-05) and gtag.js (2026-10-06).
      'script-src': [
        'https://static.cloudflareinsights.com',
        // Ahrefs Web Analytics (2026-11-28).
        'https://analytics.ahrefs.com',
        ...clarity,
        ...adScript,
        ...(GOOGLE_ANALYTICS_ENABLED ? ['https://www.googletagmanager.com'] : []),
      ],
      // Google Analytics' reports. The Cloudflare beacon posts to this site.
      // Ahrefs Web Analytics reports to the host it loads from.
      'connect-src': ['https://analytics.ahrefs.com', ...clarity, ...adReport, ...google],
    };
    for (const { html } of everyPage(SAMPLE)) {
      const csp = (/content="(default-src[^"]*)"/.exec(html)?.[1] ?? '').replaceAll('&#39;', "'");
      expect(csp).toContain("default-src 'none'");
      expect(csp).not.toContain('unsafe-inline');
      // Since 2026-10-06 the pages may also load PromptSpend's own scripts.
      expect(csp).toMatch(/script-src 'self' 'sha256-[^']*' /);
      expect(csp).toMatch(/connect-src 'self'(;| )/);
      const directives = csp.split(';').map((part) => part.trim().split(/\s+/));
      for (const [name, ...sources] of directives) {
        const remote = sources.filter((source) => source.startsWith('http'));
        expect(remote, `${name} admits an unapproved origin`).toEqual(approved[name!] ?? []);
      }
      // The only wildcards are Google Analytics' own three and Clarity's one:
      // never a bare *, and never *.google.com, which would admit Google Forms
      // and Docs.
      expect(csp.match(/\S*\*\S*/g)?.sort() ?? []).toEqual(
        [
          ...Array.from({ length: 3 }, () => 'https://*.clarity.ms'),
          ...(GOOGLE_ANALYTICS_ENABLED
            ? Array.from({ length: 2 }, () => [
                'https://*.analytics.google.com',
                'https://*.g.doubleclick.net',
                'https://*.google-analytics.com',
              ]).flat()
            : []),
        ].sort(),
      );
    }
  });

  it("loads a page's own scripts from this site, and refuses anything remote", () => {
    const ctx = recordingContext({ basePath: '/promptspend/' });
    const page = {
      path: '/x/',
      pageType: 'data' as const,
      title: 't',
      description: 'd',
      graph: [],
      body: '<main id="main"></main>',
    };
    const html = layout(ctx, { ...page, scripts: ['/assets/chart-abc.js'] });
    expect(html).toContain('<script type="module" src="/promptspend/assets/chart-abc.js"></script>');
    expect(layout(ctx, page).match(/<script/g)).toHaveLength(1);
    expect(() => layout(ctx, { ...page, scripts: ['https://cdn.example/x.js'] })).toThrow(
      /path on this site/,
    );
    expect(() => layout(ctx, { ...page, scripts: ['//cdn.example/x.js'] })).toThrow(/path on this site/);
  });

  it('declares every page type, the one its address stands for, and refuses a page without one', () => {
    const ctx = recordingContext();
    const pages = [
      ...everyPage(SAMPLE).map(({ html }) => html),
      renderAppPage(ctx, '2026-12-29'),
      renderNotFoundPage(ctx),
      renderDataPage(
        { models: 1, providers: 1, history: { firstDate: 'x', rows: 0, lastChangeDate: 'x' } },
        ctx,
      ),
    ];
    for (const html of pages) {
      const type = /<meta name="ps:page-type" content="([^"]+)" \/>/.exec(html)?.[1];
      const canonical = /<link rel="canonical" href="https:\/\/promptspend\.com([^"]*)"/.exec(html)?.[1];
      expect(type, canonical).toBeDefined();
      // The not-found page's canonical is the home page; its type is its own.
      if (type !== 'not-found') expect(type).toBe(pageTypeForPath(canonical!));
    }
    const page = { path: '/x/', title: 't', description: 'd', graph: [], body: '' };
    expect(() => layout(ctx, { ...page, pageType: 'other' })).toThrow(/no page type/);
    expect(() => layout(ctx, { ...page, pageType: undefined as never })).toThrow(/no page type/);
  });

  it('never marks an ordinary page noindex', () => {
    for (const { html } of everyPage(SAMPLE)) expect(html).not.toContain('name="robots"');
  });

  it('says what separates a pair besides price, and that a side has been retired', () => {
    const set = buildPages(
      catalog([
        model('a', { providerId: 'openai', capabilities: { reasoning: false, vision: true } }),
        model('b', { providerId: 'anthropic', status: 'deprecated', displayName: 'Old B' }),
      ]),
      {
        asOf: ASOF,
        // A retired model is never newly paired; this pair survives from the ledger.
        ledger: {
          '/compare/a-vs-b/': {
            published: '2026-08-01',
            lastmod: '2026-08-01',
            fingerprint: 'x',
            left: 'a',
            right: 'b',
          },
        },
      },
    );
    const html = renderComparisonPage(set.comparisons[0]!, recordingContext());

    expect(html).toContain('<h2>Beyond the price</h2>');
    expect(html).toContain('<li>Only a accepts images as input.</li>');
    expect(html).toContain('Old B has been retired, so choose a for anything new.');
  });
});

describe('a retired comparison', () => {
  function retired(): string {
    const set = buildPages(
      catalog([
        model('gpt-5'),
        model('gone', {
          providerId: 'anthropic',
          displayName: 'Gone Model',
          provenance: { source: 'vendor', lastVerified: '2026-08-01', stale: true },
        }),
      ]),
      {
        asOf: ASOF,
        ledger: {
          '/compare/gone-vs-gpt-5/': {
            published: '2026-08-01',
            lastmod: '2026-08-01',
            fingerprint: 'x',
            left: 'gone',
            right: 'gpt-5',
          },
        },
      },
    );
    return renderRetiredComparisonPage(set.retiredComparisons[0]!, recordingContext());
  }

  it('is noindex and canonical to the model that survives, so it neither ranks nor 404s', () => {
    const html = retired();
    expect(html).toContain('<meta name="robots" content="noindex, follow" />');
    expect(html).toContain('<link rel="canonical" href="https://promptspend.com/models/gpt-5/" />');
  });

  it('explains itself and links on to the survivor and the index', () => {
    const html = retired();
    expect(html).toContain('This comparison has been retired');
    expect(html).toContain('Gone Model');
    expect(html).toContain('<a href="/models/gpt-5/">gpt-5</a>');
    expect(html).toContain('<a href="/compare/">Every current comparison</a>');
  });
});

describe('the app page', () => {
  it('links both official badges and both QR codes to the live listings', () => {
    const html = renderAppPage(recordingContext(), '2026-12-29');
    expect(html.match(/href="https:\/\/apps\.apple\.com\/app\/id6800386428"/g)).toHaveLength(2);
    expect(
      html.match(/href="https:\/\/play\.google\.com\/store\/apps\/details\?id=com\.promptspend\.app"/g),
    ).toHaveLength(2);
    expect(html).toContain('alt="Download on the App Store"');
    expect(html).toContain('alt="Get it on Google Play"');
  });

  it('asks Safari for its App Store banner, credits the Android robot, and is canonical at /app/', () => {
    const html = renderAppPage(recordingContext(), '2026-12-29');
    expect(html).toContain('<meta name="apple-itunes-app" content="app-id=6800386428" />');
    expect(html).toMatch(/Android robot is reproduced or modified/);
    expect(html).toContain('<link rel="canonical" href="https://promptspend.com/app/" />');
  });

  it('is reachable from the footer of every generated page', () => {
    for (const { html } of everyPage(SAMPLE)) {
      expect(html).toContain('<a href="/app/">iPhone &amp; Android apps</a>');
    }
  });
});

describe('the writing index', () => {
  const articles = [
    {
      path: '/writing/older/',
      title: 'Older | PromptSpend',
      description: 'The older one.',
      heading: 'Older report',
      publishedDate: '2026-08-01',
      bodyHtml: '',
    },
    {
      path: '/writing/newer/',
      title: 'Newer | PromptSpend',
      description: 'The newer one.',
      heading: 'Newer report',
      publishedDate: '2026-09-01',
      category: 'cost-guide' as const,
      image: { url: '/writing/newer/cover.png', width: 1200, height: 630, alt: 'A chart' },
      bodyHtml: '',
    },
  ];

  it('features the newest article with its cover, label and date', () => {
    const html = renderWritingIndex(articles, recordingContext());
    const feature = html.slice(html.indexOf('class="art-feature"'), html.indexOf('class="art-list"'));
    expect(feature).toContain('href="/writing/newer/"');
    expect(feature).toContain(
      '<img src="/writing/newer/cover.png" alt="A chart" width="1200" height="630" fetchpriority="high" />',
    );
    expect(feature).toContain('<span class="art-chip" data-category="cost-guide">Cost guide</span>');
    expect(feature).toContain('<time datetime="2026-09-01">Sep 1, 2026</time>');
    expect(feature).toContain('<h2>Newer report</h2>');
    expect(feature).not.toContain('/writing/older/');
  });

  it('shows the small copy of a cover where there is one', () => {
    const [older, newer] = articles;
    const image = { ...newer!.image!, small: '/writing/newer/cover.webp' };
    const html = renderWritingIndex([older!, { ...newer!, image }], recordingContext());
    expect(html).toContain('<img src="/writing/newer/cover.webp"');
  });

  it('lists every other article as a row with its date and a Read cue', () => {
    const html = renderWritingIndex(articles, recordingContext());
    const list = html.slice(html.indexOf('class="art-list"'));
    expect(list).toContain('<a class="art-row" href="/writing/older/">');
    expect(list).toContain('<time class="art-date" datetime="2026-08-01">Aug 1, 2026</time>');
    expect(list).toContain('<span class="art-row__title">Older report</span>');
    expect(list).toContain('Read &rarr;');
    // An article with no category shows no empty label.
    expect(list).not.toContain('art-chip');
  });

  it('links every article, newest first', () => {
    const html = renderWritingIndex(articles, recordingContext());
    expect(html).toContain('href="/writing/older/"');
    expect(html).toContain('href="/writing/newer/"');
    expect(html.indexOf('/writing/newer/')).toBeLessThan(html.indexOf('/writing/older/'));
  });

  it('is canonical at /writing/ and describes itself as a collection', () => {
    const html = renderWritingIndex(articles, recordingContext());
    expect(html).toContain('<link rel="canonical" href="https://promptspend.com/writing/" />');
    expect(html).toContain('"CollectionPage"');
    expect(html).toContain('"ItemList"');
  });
});

describe('the not-found page', () => {
  it('asks not to be indexed but lets crawlers follow its links', () => {
    const html = renderNotFoundPage(recordingContext());
    expect(html).toContain('<meta name="robots" content="noindex, follow" />');
  });

  it('offers the main places to go, with absolute paths so it works at any depth', () => {
    const html = renderNotFoundPage(recordingContext({ basePath: '/promptspend/' }));
    for (const path of ['/models/', '/providers/', '/compare/', '/free-tiers/', '/writing/']) {
      expect(html).toContain(`href="/promptspend${path}"`);
    }
  });
});

describe('the open-data page', () => {
  const input = {
    models: 126,
    providers: 16,
    history: { firstDate: '2026-07-01', rows: 240, lastChangeDate: '2026-10-28' },
  };

  it('describes three datasets under the one data license', () => {
    const html = renderDataPage(input, recordingContext());
    expect(html.match(/"@type":\s*"Dataset"/g)).toHaveLength(3);
    expect(html.match(/"license":\s*"https:\/\/creativecommons\.org\/licenses\/by\/4\.0\/"/g)).toHaveLength(
      3,
    );
    expect(html).toContain('CC BY 4.0');
    expect(html).toContain('Prices: PromptSpend (promptspend.com)');
    // The code's own license is still stated.
    expect(html).toContain('MIT');
    // Copies released before the switch keep their public-domain dedication.
    expect(html).toContain('CC0');
    expect(html).toContain('10.5281/zenodo.23170741');
  });

  it('prints only figures that change when the data does, not on every build', () => {
    const html = renderDataPage(input, recordingContext());
    expect(html).toContain('2026-10-28');
    expect(html).not.toContain('2026-08-02T02:00:00.000Z');
  });

  it('says why the price file has more rows than the site counts models', () => {
    const rowsNote = 'The file has 1 more row, because b is a second name for A. We count that model once.';
    expect(renderDataPage({ ...input, rowsNote }, recordingContext())).toContain(
      `holds 126 models from 16 providers. ${rowsNote}`,
    );
  });

  it('is canonical at /data/', () => {
    expect(renderDataPage(input, recordingContext())).toContain(
      '<link rel="canonical" href="https://promptspend.com/data/" />',
    );
  });
});

describe('the shared footer and comparison links', () => {
  it('links Articles and Open data from every generated page', () => {
    for (const { html } of everyPage(SAMPLE)) {
      expect(html).toContain('<a href="/writing/">Articles</a>');
      expect(html).toContain('<a href="/data/">Open data</a>');
    }
  });

  it('shows related comparisons under a comparison when it has siblings', () => {
    const models = [
      model('a', { providerId: 'openai' }),
      model('b', { providerId: 'anthropic' }),
      model('c', { providerId: 'google' }),
    ];
    const set = buildPages(catalog(models), { asOf: ASOF });
    const page = set.comparisons.find((candidate) => candidate.related.length > 0)!;
    const html = renderComparisonPage(page, recordingContext());
    expect(html).toContain('More comparisons');
    expect(html).toContain(`href="${page.related[0]!.path}"`);
  });
});

describe('the price history sections', () => {
  const hist = (rows: Partial<HistoryRow>[]): PriceHistory => ({
    schemaVersion: 1,
    firstDate: '2026-08-02',
    lastDate: '2026-10-01',
    rows: rows.map((r) => ({
      date: '2026-08-02',
      commit: 'abc',
      model_id: 'gpt-5',
      model_name: 'gpt-5',
      provider_id: 'openai',
      provider_name: 'OpenAI',
      change: 'listed',
      field: 'input',
      old_value: '',
      new_value: '1',
      unit: 'USD per 1M tokens',
      source: 'vendor',
      source_url: '',
      provider_pricing_url: '',
      ...r,
    })) as HistoryRow[],
  });

  const MOVED = hist([
    { field: 'input', new_value: '2' },
    { field: 'output', new_value: '8' },
    { date: '2026-09-01', change: 'price', field: 'input', old_value: '2', new_value: '1' },
    { date: '2026-09-02', change: 'correction', field: 'output', old_value: '8', new_value: '4' },
  ]);

  const pageFor = (history: PriceHistory | undefined, id = 'gpt-5'): string => {
    const set = buildPages(catalog(SAMPLE), { asOf: ASOF });
    return renderModelPage(
      set.models.find((p) => p.id === id)!,
      recordingContext({ history }),
    );
  };

  it('draws the chart and lists each change with who made it', () => {
    const html = pageFor(MOVED);
    expect(html).toContain('id="price-history"');
    expect(html).toContain('<svg class="chart"');
    expect(html).toContain('The vendor changed the rate');
    expect(html).toContain('PromptSpend&rsquo;s own record was wrong');
    expect(html).toContain('price-history.csv');
    // The reader of a price history is the one most likely to want the next change.
    const section = html.slice(html.indexOf('id="price-history"'), html.indexOf('id="source"'));
    expect(section).toContain('<a href="/alerts/">set up a free price alert</a>');
  });

  it('says plainly that nothing has changed, without drawing a flat line', () => {
    const html = pageFor(hist([{ field: 'input' }, { field: 'output', new_value: '4' }]));
    expect(html).toContain('none of its rates has changed in that time');
    expect(html).not.toContain('<svg class="chart"');
  });

  it('leaves the section out when there is no history, rather than claim "unchanged"', () => {
    expect(pageFor(undefined)).not.toContain('price-history');
  });

  it('leaves it out for a model the history never listed', () => {
    expect(pageFor(MOVED, 'claude-opus-5')).not.toContain('id="price-history"');
  });

  it('puts no script and no inline style in the section', () => {
    const html = pageFor(MOVED);
    const section = html.slice(html.indexOf('id="price-history"'), html.indexOf('id="source"'));
    expect(section).not.toMatch(/<script|style=/);
  });

  it('lists vendor moves, not corrections, on the models index', () => {
    const set = buildPages(catalog(SAMPLE), { asOf: ASOF });
    const html = renderModelsIndex(set, recordingContext({ history: MOVED }));
    expect(html).toContain('id="recent-changes"');
    // Hidden text is positioned absolutely, and inside a wide table that scrolls it
    // escapes the scroll box and widens the whole page on a phone.
    expect(html.slice(html.indexOf('id="recent-changes"'))).not.toContain('visually-hidden');
    expect(html).toContain('<a href="/models/gpt-5/">gpt-5</a>');
    expect(html).toContain('&minus;50%'.replace('&minus;', '\u2212'));
    expect(html).toContain('1 further entry was PromptSpend&rsquo;s alone, a mistake or its fix');
    expect(renderModelsIndex(set, recordingContext())).not.toContain('recent-changes');
  });
});

describe('share metadata', () => {
  const set = buildPages(catalog(SAMPLE), { asOf: ASOF });
  const reference = [
    renderModelPage(set.models[0]!, recordingContext()),
    renderProviderPage(set.providers[0]!, recordingContext()),
    renderComparisonPage(set.comparisons[0]!, recordingContext()),
  ];

  it('calls reference pages websites, not articles', () => {
    for (const html of reference) {
      expect(html).toContain('<meta property="og:type" content="website" />');
      expect(html).not.toContain('article:published_time');
    }
  });

  it('calls a piece of writing an article, with its publication date', () => {
    const html = renderWritingPage(
      {
        path: '/writing/report/',
        title: 'Report | PromptSpend',
        description: 'A report.',
        heading: 'Report',
        publishedDate: '2026-09-01',
        bodyHtml: '<p>Body.</p>',
      },
      recordingContext(),
    );
    expect(html).toContain('<meta property="og:type" content="article" />');
    expect(html).toContain('<meta property="article:published_time" content="2026-09-01T00:00:00-05:00" />');
    expect(html).toContain('<a href="/alerts/">Free price alerts</a>');
    expect(html).toContain('<a href="/changes/">the price changes page</a>');
  });

  it("leads an article's breadcrumb back to the articles list", () => {
    const html = renderWritingPage(
      {
        path: '/writing/report/',
        title: 'Report | PromptSpend',
        description: 'A report.',
        heading: 'Report',
        publishedDate: '2026-09-01',
        bodyHtml: '<p>Body.</p>',
      },
      recordingContext(),
    );
    expect(html).toContain(
      '<nav class="crumbs" aria-label="Breadcrumb"><a href="/">PromptSpend</a><span>/</span><a href="/writing/">Articles</a><span>/</span><span aria-current="page">Report</span></nav>',
    );
    expect(html).toContain('"name":"Articles","item":"https://promptspend.com/writing/"');
  });

  it('gives an article its own cover and a full Article record', () => {
    const html = renderWritingPage(
      {
        path: '/writing/report/',
        title: 'Report | PromptSpend',
        description: 'A report.',
        heading: 'Report',
        publishedDate: '2026-12-14',
        updatedDate: '2026-12-20',
        image: { url: '/writing/report/cover.png', width: 1200, height: 630, alt: 'A bar chart' },
        bodyHtml: '<p>Body.</p>',
      },
      recordingContext(),
    );
    const url = 'https://promptspend.com/writing/report/cover.png';
    expect(html).toContain(`<meta property="og:image" content="${url}" />`);
    expect(html).toContain('<meta property="og:image:alt" content="A bar chart" />');
    expect(html).toContain('<meta property="article:modified_time" content="2026-12-20T00:00:00-06:00" />');
    expect(html).toContain(`"image":{"@type":"ImageObject","url":"${url}","width":1200,"height":630}`);
    expect(html).toContain('"dateModified":"2026-12-20T00:00:00-06:00"');
    expect(html).toContain('"publisher":{"@type":"Organization","name":"PromptSpend"');
  });

  it('falls back to the site card as an article image when no cover is named', () => {
    const html = renderWritingPage(
      {
        path: '/writing/old/',
        title: 'Old | PromptSpend',
        description: 'Old.',
        heading: 'Old',
        publishedDate: '2026-09-01',
        bodyHtml: '<p>Body.</p>',
      },
      recordingContext(),
    );
    expect(html).toContain('"image":{"@type":"ImageObject","url":"https://promptspend.com/social-card.png');
    expect(html).toContain('"dateModified":"2026-09-01T00:00:00-05:00"');
  });

  it('uses the page’s own card, with its size and alt text, when the build drew one', () => {
    const page = set.models[0]!;
    const ctx = recordingContext({
      shareImages: new Map([
        [page.path, { url: `/og/models/${page.slug}.png?v=0123abcd`, alt: 'Figures & more' }],
      ]),
    });
    const html = renderModelPage(page, ctx);
    const url = `https://promptspend.com/og/models/${page.slug}.png?v=0123abcd`;
    expect(html).toContain(`<meta property="og:image" content="${url}" />`);
    expect(html).toContain(`<meta name="twitter:image" content="${url}" />`);
    expect(html).toContain('<meta property="og:image:width" content="1200" />');
    expect(html).toContain('<meta property="og:image:height" content="630" />');
    expect(html).toContain('<meta property="og:image:alt" content="Figures &amp; more" />');
  });

  it('falls back to the site-wide card, at its own size, for every other page', () => {
    const html = renderNotFoundPage(recordingContext());
    expect(html).toMatch(
      /<meta property="og:image" content="https:\/\/promptspend\.com\/social-card\.png\?v=[0-9a-f]{8}" \/>/,
    );
    expect(html).toContain('<meta property="og:image:width" content="1280" />');
    expect(html).not.toContain('og:image:alt');
  });
});

describe('a specialized model page', () => {
  const twin = model('gpt-6-luna', { displayName: 'GPT-6 Luna', pricing: { input: 0.1, output: 0.5 } });
  const health = model('gpt-6-luna-healthcare', {
    displayName: 'GPT-6 Luna (Healthcare)',
    pricing: { input: 0.1, output: 0.5 },
    capabilityIndex: undefined,
    specialty: 'healthcare',
    basedOn: 'gpt-6-luna',
    access: 'Sold by OpenAI under Specialized models. Check with OpenAI whether your account can use it.',
    limitsSource: 'https://developers.openai.com/api/docs/models/gpt-6-luna',
    limitsNote: 'OpenAI publishes no separate limits for this configuration; shown with those of GPT-6 Luna.',
  });
  const research = model('gpt-rosalind-research', {
    displayName: 'GPT-Rosalind Research (Life Sciences)',
    pricing: { input: 5, output: 25 },
    capabilityIndex: undefined,
    specialty: 'life-sciences',
    access: "API use needs OpenAI's GPT-Rosalind approval for your organization.",
    limitsEstimated: true,
    limitsNote: "OpenAI has not published this model's limits; shown at a conservative estimate.",
  });
  const set = buildPages(catalog([twin, health, research]), { asOf: ASOF });
  const html = (id: string) =>
    renderModelPage(
      set.models.find((p) => p.id === id)!,
      recordingContext(),
    );

  it('shows the group badge, the one-line note, who can use it and OpenAI’s pricing link', () => {
    const page = html('gpt-6-luna-healthcare');
    expect(page).toContain('<span class="spec-badge" data-specialty="healthcare">Healthcare</span>');
    expect(page).toContain('A healthcare version of GPT-6 Luna, same price.');
    expect(page).toContain('href="/models/gpt-6-luna/"');
    expect(page).toContain('Check with OpenAI whether your account can use it.');
    expect(page).toContain('https://developers.openai.com/api/docs/pricing#specialized-models');
    expect(page).toContain('About these limits');
    expect(page).toContain('Cheaper healthcare models');
    expect(page).not.toContain('cheapest of');
  });

  it('marks estimated limits as an estimate and says why', () => {
    const page = html('gpt-rosalind-research');
    expect(page).toContain('tokens total (estimate)');
    expect(page).toContain('shown at a conservative estimate');
    expect(page).toContain('data-specialty="life-sciences"');
  });

  it('badges specialized rows in the models index', () => {
    expect(renderModelsIndex(set, recordingContext())).toContain(
      '<span class="spec-badge" data-specialty="healthcare">Healthcare</span>',
    );
  });
});

describe('latest articles', () => {
  const set = buildPages(catalog(SAMPLE), { asOf: ASOF });
  const article = (slug: string, publishedDate: string) => ({
    path: `/writing/${slug}/`,
    title: slug,
    description: slug,
    heading: `About ${slug}`,
    publishedDate,
    bodyHtml: '<p>Body.</p>',
  });
  const articles = [
    article('oldest', '2026-09-01'),
    article('newest', '2026-12-21'),
    article('second', '2026-12-14'),
    article('third', '2026-12-12'),
    article('fourth', '2026-12-02'),
    article('fifth', '2026-10-01'),
  ];
  const linked = (html: string) =>
    [...html.matchAll(/href="\/writing\/([a-z]+)\/"/g)].map((match) => match[1]);

  it('links the five newest from every index page', () => {
    const ctx = { ...recordingContext(), articles };
    for (const html of [
      renderModelsIndex(set, ctx),
      renderProvidersIndex(set, ctx),
      renderComparisonsIndex(set, ctx),
    ]) {
      expect(linked(html)).toEqual(['newest', 'second', 'third', 'fourth', 'fifth']);
    }
  });

  it('never links an article to itself', () => {
    const html = renderWritingPage(articles[1]!, { ...recordingContext(), articles });
    expect(linked(html)).toEqual(['second', 'third', 'fourth', 'fifth', 'oldest']);
  });

  it('leaves the section out when there are no articles', () => {
    expect(renderModelsIndex(set, recordingContext())).not.toContain('Latest articles');
  });
});
