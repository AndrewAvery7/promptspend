import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { Catalog } from '@/lib/pricing/catalog';
import { SERVER_INFO } from './schema';
import { compareModels, type EngineOptions, type Scale } from '@/lib/engine/cost';
import type { Model, PricingCatalog } from '@/lib/pricing/types';
import { estimateCost, findCheaper, getPrice, getPriceOn, resolveModel } from './tools';
import type { HistoryRow, PriceHistory } from '@/lib/pricing/history';
import { provenanceOf } from './provenance';

/**
 * A catalog small enough to reason about, exercising every provenance state the
 * real one contains: a hand-verified row, a disputed one, and one upstream has
 * stopped listing.
 */
const RAW: PricingCatalog = {
  schemaVersion: 2,
  generatedAt: '2026-08-03T02:00:00.000Z',
  providers: [
    { id: 'openai', name: 'OpenAI', country: 'US', pricingUrl: 'https://openai.example/pricing' },
    { id: 'deepseek', name: 'DeepSeek', country: 'CN', pricingUrl: 'https://deepseek.example/pricing' },
  ],
  models: [
    {
      id: 'gpt-test-pro',
      providerId: 'openai',
      displayName: 'GPT Test Pro',
      status: 'current',
      contextWindow: 400_000,
      maxInput: 272_000,
      maxOutput: 100_000,
      limitsSource: 'https://openai.example/limits',
      pricing: { input: 10, output: 40, cachedInput: 1, cacheWrite: 12.5 },
      tokenizer: { kind: 'tiktoken', encoding: 'o200k_base' },
      capabilities: { reasoning: true, vision: true },
      capabilityIndex: 95,
      provenance: {
        source: 'vendor',
        lastVerified: '2026-08-01',
        lastChanged: '2026-07-15',
        verifiedUrl: 'https://openai.example/pricing',
      },
    },
    {
      id: 'gpt-test-mini',
      providerId: 'openai',
      displayName: 'GPT Test Mini',
      status: 'current',
      contextWindow: 200_000,
      pricing: { input: 0.5, output: 2 },
      tokenizer: { kind: 'tiktoken', encoding: 'o200k_base' },
      capabilities: { reasoning: false, vision: false },
      capabilityIndex: 80,
      provenance: { source: 'litellm', lastVerified: '2026-08-02' },
    },
    {
      id: 'deepseek-test-v9',
      providerId: 'deepseek',
      displayName: 'DeepSeek Test V9',
      status: 'current',
      contextWindow: 128_000,
      pricing: { input: 0.28, output: 0.4 },
      tokenizer: { kind: 'approx', charsPerToken: 3.5, cjkCharsPerToken: 1.5 },
      capabilities: { reasoning: false, vision: false },
      capabilityIndex: 82,
      provenance: {
        source: 'openrouter',
        lastVerified: '2026-08-02',
        needsReview: true,
        reviewNote: 'OpenRouter disagrees by 33%: $0.28/$0.40 vs $0.21/$0.30',
      },
    },
    {
      id: 'legacy-test-one',
      providerId: 'openai',
      displayName: 'Legacy Test One',
      status: 'legacy',
      contextWindow: 8_000,
      pricing: { input: 30, output: 60 },
      tokenizer: { kind: 'tiktoken', encoding: 'cl100k_base' },
      capabilities: { reasoning: false, vision: false },
      provenance: { source: 'litellm', lastVerified: '2026-06-01', stale: true },
    },
    {
      // A model inside a promotional window, which the real catalog has had
      // since Claude Sonnet 5's introductory pricing landed.
      id: 'promo-test-one',
      providerId: 'openai',
      displayName: 'Promo Test One',
      status: 'current',
      contextWindow: 200_000,
      pricing: {
        input: 3,
        output: 15,
        cachedInput: 0.3,
        intro: { input: 2, output: 10, cachedInput: 0.2, until: '2099-12-31' },
      },
      tokenizer: { kind: 'approx', charsPerToken: 3.6, cjkCharsPerToken: 1.5 },
      capabilities: { reasoning: true, vision: true },
      capabilityIndex: 90,
      provenance: {
        source: 'vendor',
        lastVerified: '2026-08-01',
        verifiedUrl: 'https://openai.example/pricing',
      },
    },
  ],
};

const catalog = new Catalog(RAW);
const AT = RAW.generatedAt;

/** Every price-bearing object anywhere in a response, at any depth. */
function pricedNodes(value: unknown, found: Record<string, unknown>[] = []): Record<string, unknown>[] {
  if (Array.isArray(value)) {
    for (const item of value) pricedNodes(item, found);
  } else if (value && typeof value === 'object') {
    const node = value as Record<string, unknown>;
    const namesAPrice =
      'input_per_million_usd' in node || 'cost_per_month_usd' in node || 'saves_per_month_usd' in node;
    if (namesAPrice) found.push(node);
    for (const child of Object.values(node)) pricedNodes(child, found);
  }
  return found;
}

describe('provenance is structural, not optional', () => {
  /**
   * This is the differentiator. Every competing pricing server returns a bare
   * number; the whole argument for this one is that it cannot. If a refactor
   * ever lets a price out without its source and date, the product is gone and
   * this test is the thing that notices.
   */
  it('attaches provenance to every price any tool returns', () => {
    const responses = [
      getPrice(catalog, AT, 'gpt-test-pro'),
      estimateCost(catalog, AT, { models: ['gpt-test-pro', 'gpt-test-mini', 'deepseek-test-v9'] }),
      findCheaper(catalog, AT, { model: 'gpt-test-pro', min_capability: 75 }),
    ];

    for (const response of responses) {
      const nodes = pricedNodes(response);
      expect(nodes.length).toBeGreaterThan(0);
      for (const node of nodes) {
        expect(
          node.provenance,
          `a price was returned without provenance: ${JSON.stringify(node)}`,
        ).toBeDefined();
        const p = node.provenance as Record<string, unknown>;
        expect(typeof p.last_verified).toBe('string');
        expect(typeof p.source).toBe('string');
        expect(typeof p.confidence).toBe('string');
        expect(typeof p.disputed).toBe('boolean');
      }
    }
  });

  it('says plainly when a price is disputed rather than quietly returning it', () => {
    const result = getPrice(catalog, AT, 'deepseek-test-v9') as Record<string, unknown>;
    const p = result.provenance as Record<string, unknown>;
    expect(p.disputed).toBe(true);
    expect(String(p.confidence)).toContain('DISPUTED');
    expect(String(p.dispute_note)).toContain('33%');
  });

  it('flags a row upstream has stopped listing', () => {
    const p = provenanceOf(RAW.models[3]!);
    expect(p.upstream_stale).toBe(true);
    expect(p.confidence).toContain('stopped listing');
  });

  it('warns that a router price is a resale price', () => {
    const p = provenanceOf(RAW.models[2]!);
    expect(p.source_description).toContain('resale');
  });
});

describe('estimate_cost — the thing a price lookup cannot answer', () => {
  it('bills conversation history compounding, not just one exchange', () => {
    const single = estimateCost(catalog, AT, { models: ['gpt-test-pro'], turns: 1 }) as never;
    const four = estimateCost(catalog, AT, { models: ['gpt-test-pro'], turns: 4 }) as never;
    const one = (single as { results: { cost_per_conversation_usd: number }[] }).results[0]!;
    const many = (four as { results: { cost_per_conversation_usd: number }[] }).results[0]!;
    // Four turns re-send earlier turns, so cost grows faster than 4x a single turn.
    expect(many.cost_per_conversation_usd).toBeGreaterThan(one.cost_per_conversation_usd * 4);
  });

  it('agrees exactly with the engine the website runs', () => {
    // The claim in the README is that this server cannot disagree with the site.
    // That is only true while it calls the same function - so assert it does,
    // rather than trusting that it still imports it.
    const models = catalog.getAll(['gpt-test-pro', 'gpt-test-mini']);
    const expected = compareModels(
      models,
      { systemTokens: 800, userTokens: 150, outputTokens: 350, turns: 4 },
      { conversationsPerDay: 1000, monthlyActiveUsers: 1000, revenuePerUserPerMonth: 0 },
      { cachedInputShare: 0, reasoningMultiplier: 1, useBatchApi: false },
    );
    const actual = estimateCost(catalog, AT, {
      models: ['gpt-test-pro', 'gpt-test-mini'],
    }) as { results: { model: string; cost_per_month_usd: number }[] };

    for (const row of expected) {
      const got = actual.results.find((r) => r.model === row.model.id)!;
      expect(got.cost_per_month_usd).toBeCloseTo(Number(row.scaled.perMonth.toFixed(2)), 2);
    }
  });

  it('answers the two caching questions and counts retries as the calculator does', () => {
    const workload = { systemTokens: 2000, userTokens: 150, outputTokens: 350, turns: 4 };
    const cost = (input: object) =>
      (
        estimateCost(catalog, AT, { models: ['gpt-test-pro'], system_tokens: 2000, ...input }) as {
          results: { cost_per_month_usd: number }[];
        }
      ).results[0]!.cost_per_month_usd;
    const engine = (options: Partial<EngineOptions>) =>
      compareModels(
        [catalog.get('gpt-test-pro')!],
        workload,
        { conversationsPerDay: 1000 } as Scale,
        options,
      )[0]!.scaled.perMonth;

    expect(cost({ reuse_history: true })).toBeCloseTo(engine({ cacheReuse: 'history' }), 2);
    expect(cost({ reuse_history: true, shared_system_prompt: true })).toBeCloseTo(
      engine({ cacheReuse: 'both' }),
      2,
    );
    expect(cost({ retry_rate: 0.1 })).toBeCloseTo(cost({}) * 1.1, 1);
    // A measured hit rate is a better answer than either question.
    expect(cost({ cached_input_share: 0.4, reuse_history: true })).toBe(cost({ cached_input_share: 0.4 }));

    // Tokens written to a cache are input, so everything but output is input's share.
    const cached = estimateCost(catalog, AT, { models: ['gpt-test-pro'], reuse_history: true }) as {
      workload: { turns: number; output_tokens: number };
      results: { cost_per_conversation_usd: number; input_share_of_cost: number }[];
    };
    const row = cached.results[0]!;
    const outputCost = (cached.workload.turns * cached.workload.output_tokens * 40) / 1e6;
    expect(row.input_share_of_cost).toBeCloseTo(1 - outputCost / row.cost_per_conversation_usd, 3);
  });

  it('prices an agent run, and what a finished one costs', () => {
    const run = {
      models: ['deepseek-test-v9'],
      system_tokens: 6000,
      user_tokens: 500,
      output_tokens: 400,
      turns: 12,
      tool_result_tokens: 1500,
      success_rate: 0.8,
    };
    const { input, output } = catalog.get('deepseek-test-v9')!.pricing;
    // 12 x 6,500 + 1,900 x 66 = 203,400 tokens in, and 12 x 400 = 4,800 out.
    const byHand = (203_400 * input + 4_800 * output) / 1e6;
    const { results } = estimateCost(catalog, AT, run) as {
      results: { cost_per_conversation_usd: number; cost_per_finished_run_usd: number }[];
    };
    expect(results[0]!.cost_per_conversation_usd).toBeCloseTo(byHand, 5);
    expect(results[0]!.cost_per_finished_run_usd).toBeCloseTo(byHand / 0.8, 5);
  });

  it('ranks cheapest first and reports the multiple', () => {
    const r = estimateCost(catalog, AT, {
      models: ['gpt-test-pro', 'deepseek-test-v9'],
    }) as { results: { model: string; is_cheapest: boolean; multiple_of_cheapest: number }[] };
    expect(r.results[0]!.model).toBe('deepseek-test-v9');
    expect(r.results[0]!.is_cheapest).toBe(true);
    expect(r.results[1]!.multiple_of_cheapest).toBeGreaterThan(1);
  });

  it('reports unknown models instead of silently dropping them', () => {
    const r = estimateCost(catalog, AT, {
      models: ['gpt-test-pro', 'not-a-real-model-xyz'],
    }) as { unknown_models?: string[] };
    expect(r.unknown_models).toEqual(['not-a-real-model-xyz']);
  });

  it('names a retired model rather than costing it', () => {
    const withRetired = new Catalog({
      ...RAW,
      models: [...RAW.models, { ...RAW.models[2]!, id: 'deepseek-test-old', status: 'deprecated' }],
    });
    const r = estimateCost(withRetired, AT, { models: ['gpt-test-pro', 'deepseek-test-old'] }) as {
      results: { model: string }[];
      retired_models?: string[];
    };
    expect(r.results.map((row) => row.model)).toEqual(['gpt-test-pro']);
    expect(r.retired_models).toEqual(['deepseek-test-old']);

    const only = estimateCost(withRetired, AT, { models: ['deepseek-test-old'] }) as { error?: string };
    expect(only.error).toMatch(/retired/);
  });

  it('errors rather than guessing when nothing resolves', () => {
    const r = estimateCost(catalog, AT, { models: ['nonsense'] }) as { error?: string };
    expect(r.error).toBeDefined();
  });
});

describe('find_cheaper', () => {
  it('only offers models at or above the capability bar', () => {
    const r = findCheaper(catalog, AT, { model: 'gpt-test-pro' }) as {
      alternatives: { model: string; capability_index: number | null }[];
    };
    // The bar defaults to gpt-test-pro's own 95; nothing else reaches it.
    expect(r.alternatives).toHaveLength(0);
  });

  it('finds savings once the bar is lowered, and quantifies them', () => {
    const r = findCheaper(catalog, AT, { model: 'gpt-test-pro', min_capability: 80 }) as {
      alternatives: { model: string; saves_per_month_usd: number; saves_per_year_usd: number }[];
    };
    expect(r.alternatives.length).toBeGreaterThan(0);
    for (const alt of r.alternatives) {
      expect(alt.saves_per_month_usd).toBeGreaterThan(0);
      expect(alt.saves_per_year_usd).toBeCloseTo(alt.saves_per_month_usd * 12, 1);
    }
  });

  it('never presents a cheaper model as a decision', () => {
    const r = findCheaper(catalog, AT, { model: 'gpt-test-pro', min_capability: 80 }) as {
      caveat: string;
    };
    expect(r.caveat).toContain('TEST');
    expect(r.caveat).toContain('not a benchmark');
  });

  it('excludes legacy and upstream-stale rows from suggestions', () => {
    const r = findCheaper(catalog, AT, { model: 'gpt-test-pro', min_capability: 0 }) as {
      alternatives: { model: string }[];
    };
    expect(r.alternatives.map((a) => a.model)).not.toContain('legacy-test-one');
  });
});

describe('model resolution is tolerant of how people actually type', () => {
  it.each([
    ['gpt-test-pro', 'gpt-test-pro'],
    ['GPT Test Pro', 'gpt-test-pro'],
    ['gpt test pro', 'gpt-test-pro'],
    ['  gpt-test-pro  ', 'gpt-test-pro'],
  ])('resolves %j', (query, expected) => {
    expect(resolveModel(catalog, query)?.id).toBe(expected);
  });

  it('suggests alternatives instead of a bare failure', () => {
    const r = getPrice(catalog, AT, 'gpt-does-not-exist') as { did_you_mean?: string[] };
    expect(r.did_you_mean).toContain('gpt-test-pro');
  });

  it.each(['', ' ', '-', '_'])('refuses a degenerate model query %j', (query) => {
    expect(resolveModel(catalog, query)).toBeUndefined();
    expect(getPrice(catalog, AT, query)).toHaveProperty('error');
  });
});

describe('tool argument validation', () => {
  it('requires a bounded model array', () => {
    expect(estimateCost(catalog, AT, { models: 'gpt-test-pro' } as never)).toHaveProperty('error');
    expect(estimateCost(catalog, AT, { models: [] })).toHaveProperty('error');
    expect(estimateCost(catalog, AT, { models: Array(21).fill('gpt-test-pro') })).toHaveProperty('error');
  });

  it.each([
    { models: ['gpt-test-pro'], system_tokens: Number.NaN },
    { models: ['gpt-test-pro'], output_tokens: Number.POSITIVE_INFINITY },
    { models: ['gpt-test-pro'], turns: -1 },
    { models: ['gpt-test-pro'], conversations_per_day: -1 },
    { models: ['gpt-test-pro'], cached_input_share: 1.1 },
    { models: ['gpt-test-pro'], reasoning_multiplier: 6 },
    { models: ['gpt-test-pro'], retry_rate: 2 },
  ])('rejects unsafe numeric input %#', (input) => {
    expect(estimateCost(catalog, AT, input)).toHaveProperty('error');
  });
});

describe('the caveats the site publishes travel with the numbers', () => {
  it('states what list prices exclude', () => {
    const r = getPrice(catalog, AT, 'gpt-test-pro') as { note: string };
    expect(r).toMatchObject({
      context_window: 400_000,
      max_input: 272_000,
      limits_source: 'https://openai.example/limits',
    });
    expect(r.note).toContain('regional');
    expect(r.note).toContain('negotiated');
  });

  it('explains the compounding-history trap in the workload echo', () => {
    const r = estimateCost(catalog, AT, { models: ['gpt-test-pro'] }) as {
      workload: { note: string };
    };
    expect(r.workload.note).toContain('re-sends');
  });

  it('stamps every response with the catalog it priced against', () => {
    for (const r of [
      getPrice(catalog, AT, 'gpt-test-pro'),
      estimateCost(catalog, AT, { models: ['gpt-test-pro'] }),
      findCheaper(catalog, AT, { model: 'gpt-test-pro', min_capability: 80 }),
    ] as Record<string, unknown>[]) {
      expect(r.catalog_generated_at).toBe(AT);
    }
  });
});

describe('the server describes itself accurately', () => {
  // 0.1.2 shipped announcing 0.1.1, from `--version` and from the MCP
  // handshake's serverInfo. The package version had been bumped and the
  // literal in schema.ts had not, and every gate passed because not one of
  // them compared the two. A client that trusts serverInfo has no way to
  // notice, which is what makes it worth a test rather than a convention.
  it('reports the version it was actually published as', async () => {
    const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')) as {
      version: string;
    };
    expect(SERVER_INFO.version).toBe(pkg.version);
  });
});

describe('a promotional rate is the rate', () => {
  // get_price read `pricing.input` while estimate_cost billed through the
  // engine, which honors promotional windows. So on 2026-08-06 the two tools
  // disagreed about Claude Sonnet 5 on the same day: get_price quoted $3/$15,
  // the September rate, while estimate_cost billed a million tokens at $2 —
  // and get_price stamped its answer "confirmed against the provider's own
  // pricing page". Wrong is recoverable; wrong with a confidence claim is not.
  // The window is far-future on purpose: estimate_cost bills at the real
  // current date (it takes no `at`), so the agreement test below needs "now"
  // to sit inside the promotion for as long as the suite runs. The original
  // fixture rode the real Sonnet 5 window (`until` 2026-08-31) and the suite
  // turned red the morning after it lapsed, unrelated to any code change.
  const INSIDE = new Date('2026-08-06T00:00:00Z');
  const AFTER = new Date('2100-01-01T00:00:00Z');

  it('quotes the promoted rate while the promotion is running', () => {
    const r = getPrice(catalog, AT, 'promo-test-one', INSIDE) as Record<string, unknown>;
    expect(r.input_per_million_usd).toBe(2);
    expect(r.output_per_million_usd).toBe(10);
    expect(r.cached_input_per_million_usd).toBe(0.2);
  });

  it('says the standard rate and when the promotion lapses', () => {
    const r = getPrice(catalog, AT, 'promo-test-one', INSIDE) as Record<string, unknown>;
    const promo = r.promotional_pricing as Record<string, unknown>;
    expect(promo).toBeDefined();
    expect(promo.in_force_until).toBe('2099-12-31');
    expect(promo.standard_input_per_million_usd).toBe(3);
    expect(promo.standard_output_per_million_usd).toBe(15);
  });

  it('reverts to the standard rate once the promotion has lapsed', () => {
    const r = getPrice(catalog, AT, 'promo-test-one', AFTER) as Record<string, unknown>;
    expect(r.input_per_million_usd).toBe(3);
    expect(r.output_per_million_usd).toBe(15);
    expect(r.promotional_pricing).toBeUndefined();
  });

  it('leaves a model with no promotion untouched', () => {
    const r = getPrice(catalog, AT, 'gpt-test-pro', INSIDE) as Record<string, unknown>;
    expect(r.input_per_million_usd).toBe(10);
    expect(r.promotional_pricing).toBeUndefined();
  });

  // The guard that matters: the two tools must not be able to disagree again.
  it('quotes the same input rate that estimate_cost bills', () => {
    const quoted = getPrice(catalog, AT, 'promo-test-one', INSIDE) as Record<string, unknown>;
    const billed = estimateCost(catalog, AT, {
      models: ['promo-test-one'],
      system_tokens: 200_000,
      user_tokens: 0,
      output_tokens: 0,
      turns: 1,
      conversations_per_day: 1,
    }) as Record<string, unknown>;
    const row = (billed.results as Record<string, unknown>[])[0]!;
    // 200k input tokens, nothing else — cost per conversation is one fifth
    // of the per-million input rate, in dollars.
    expect(row.cost_per_conversation_usd).toBe(
      Number((Number(quoted.input_per_million_usd) * 0.2).toFixed(6)),
    );
  });
});

describe('estimate_cost with measured usage', () => {
  const usage = { input: 1_000_000, output: 500_000, cache_read: 2_000_000, cache_write: 100_000 };

  it('bills each kind of token at its own rate', () => {
    const r = estimateCost(catalog, AT, { models: ['gpt-test-pro'], usage }) as {
      results: { model: string; cost_usd: number }[];
    };
    // 1M × $10 + 2M × $1 + 0.1M × $12.50 + 0.5M × $40
    expect(r.results[0]!.cost_usd).toBe(10 + 2 + 1.25 + 20);
  });

  it('bills a missing cache rate at the full input rate, and says so', () => {
    const r = estimateCost(catalog, AT, { models: ['gpt-test-mini'], usage }) as {
      results: { cost_usd: number; note?: string }[];
    };
    expect(r.results[0]!.cost_usd).toBeCloseTo(3.1 * 0.5 + 0.5 * 2, 6);
    expect(r.results[0]!.note).toContain('cache reads billed at the input rate');
  });

  it('ranks cheapest first and rejects malformed totals', () => {
    const r = estimateCost(catalog, AT, { models: ['gpt-test-pro', 'gpt-test-mini'], usage }) as {
      results: { model: string; is_cheapest: boolean }[];
    };
    expect(r.results.map((x) => x.model)).toEqual(['gpt-test-mini', 'gpt-test-pro']);
    expect(r.results[0]!.is_cheapest).toBe(true);
    expect(estimateCost(catalog, AT, { models: ['gpt-test-pro'], usage: { tokens: 5 } as never })).toEqual({
      error: 'usage has an unknown field "tokens"; use input, output, cache_read and cache_write.',
    });
    expect(estimateCost(catalog, AT, { models: ['gpt-test-pro'], usage: { input: -1 } })).toHaveProperty(
      'error',
    );
    expect(estimateCost(catalog, AT, { models: ['gpt-test-pro'], usage: {} })).toHaveProperty('error');
  });
});

describe('get_price on a past date', () => {
  const base: Omit<HistoryRow, 'date' | 'change' | 'field' | 'old_value' | 'new_value'> = {
    commit: 'c0ffee',
    model_id: 'gpt-test-pro',
    model_name: 'GPT Test Pro',
    provider_id: 'openai',
    provider_name: 'OpenAI',
    unit: 'USD per 1M tokens',
    source: 'vendor',
    source_url: 'https://openai.example/pricing',
    provider_pricing_url: '',
  };
  const history: PriceHistory = {
    schemaVersion: 1,
    firstDate: '2026-08-02',
    lastDate: '2026-10-29',
    rows: [
      { ...base, date: '2026-08-02', change: 'listed', field: 'input', old_value: '', new_value: '12' },
      { ...base, date: '2026-08-02', change: 'listed', field: 'output', old_value: '', new_value: '40' },
      { ...base, date: '2026-09-01', change: 'correction', field: 'input', old_value: '12', new_value: '10' },
    ],
  };

  it('returns the rate published that day, with the correction that followed it', () => {
    const r = getPriceOn(catalog, history, 'GPT Test Pro', '2026-08-20') as Record<string, unknown>;
    expect(r.input_per_million_usd).toBe(12);
    expect(r.tracked_since).toBe('2026-08-02');
    expect(String(r.warning)).toContain('was wrong');
    expect((r.changes_since as { kind: string }[])[0]!.kind).toMatch(/^correction/);
  });

  it('refuses a date before the record or a malformed one rather than guessing', () => {
    expect(getPriceOn(catalog, history, 'gpt-test-pro', '2026-07-01')).toHaveProperty('error');
    expect(getPriceOn(catalog, history, 'gpt-test-pro', '20 August')).toEqual({
      error: 'as_of must be a real date written YYYY-MM-DD.',
    });
    expect(getPriceOn(catalog, history, 'gpt-test-mini', '2026-08-20')).toHaveProperty('error');
  });
});

describe('specialized models (healthcare, legal, life sciences, cybersecurity)', () => {
  const pro = RAW.models[0]!;
  const withSpecialized = new Catalog({
    ...RAW,
    models: [
      ...RAW.models,
      {
        ...pro,
        id: 'gpt-test-pro-healthcare',
        displayName: 'GPT Test Pro (Healthcare)',
        capabilityIndex: undefined,
        // Far cheaper than anything general, so it would win any search it entered.
        pricing: { input: 0.01, output: 0.02 },
        specialty: 'healthcare',
        basedOn: 'gpt-test-pro',
        access: 'Check with OpenAI whether your account can use it.',
      },
      {
        ...pro,
        id: 'gpt-test-cyber',
        displayName: 'GPT Test Cyber (Cybersecurity)',
        capabilityIndex: undefined,
        pricing: { input: 20, output: 100 },
        specialty: 'cybersecurity',
        access: "Needs OpenAI's Daybreak Red approval for your organization.",
        limitsEstimated: true,
        limitsNote: "OpenAI has not published this model's limits; shown at a conservative estimate.",
      },
    ],
  });

  it('get_price labels the group, the twin, who can use it, and estimated limits', () => {
    const health = getPrice(withSpecialized, AT, 'gpt-test-pro-healthcare') as {
      specialized: { group: string; based_on: string; access: string; note: string };
    };
    expect(health.specialized).toMatchObject({
      group: 'healthcare',
      label: 'Healthcare',
      based_on: 'gpt-test-pro',
      access: 'Check with OpenAI whether your account can use it.',
    });
    expect(health.specialized.note).toContain('Do not suggest it as a replacement');
    const cyber = getPrice(withSpecialized, AT, 'gpt-test-cyber') as {
      limits_estimated?: boolean;
      limits_note?: string;
    };
    expect(cyber.limits_estimated).toBe(true);
    expect(cyber.limits_note).toContain('estimate');
    expect(
      (getPrice(withSpecialized, AT, 'gpt-test-pro') as { specialized?: unknown }).specialized,
    ).toBeUndefined();
  });

  it('find_cheaper never offers a specialized model for a general one', () => {
    const r = findCheaper(withSpecialized, AT, { model: 'gpt-test-pro', min_capability: 0 }) as {
      alternatives: { model: string }[];
    };
    expect(r.alternatives.length).toBeGreaterThan(0);
    for (const alt of r.alternatives) expect(alt.model).not.toMatch(/healthcare|cyber/);
  });

  it('find_cheaper never offers a general model, or another group, for a specialized one', () => {
    const r = findCheaper(withSpecialized, AT, { model: 'gpt-test-cyber', min_capability: 0 }) as {
      alternatives: unknown[];
      note: string;
      specialized: { group: string };
    };
    expect(r.alternatives).toEqual([]);
    expect(r.specialized.group).toBe('cybersecurity');
    expect(r.note).toContain('never suggested as a swap');
  });
});

describe('image models are pointed to /images/, never priced in tokens', () => {
  const IMAGE_NAMES = [
    'gpt-image-2.6-flare',
    'Nano Banana 2',
    'gemini-3.1-flash-image',
    'imagen-4-ultra',
    'seedream-5-5',
    'SeedEdit 3.0',
    'grok-imagine-image-2.0',
    'qwen-image-3.0-pro',
    'wan2.7-image-pro',
    'MAI-Image-2.5',
    'muse image 2',
  ];

  it.each(IMAGE_NAMES)('get_price answers %s with a pointer', (name) => {
    const r = getPrice(catalog, AT, name) as Record<string, unknown>;
    expect(r.section).toBe('images');
    expect(r.see).toBe('https://promptspend.com/images/');
    expect(r).not.toHaveProperty('input_per_million_usd');
  });

  it('get_price with as_of and find_cheaper point the same way', () => {
    const history = { generatedAt: AT, firstDate: '2026-08-01', lastDate: '2026-08-03', rows: [] } as never;
    expect(
      (getPriceOn(catalog, history, 'nano banana pro', '2026-08-02') as { section?: string }).section,
    ).toBe('images');
    expect((findCheaper(catalog, AT, { model: 'seedream-4-0' }) as { section?: string }).section).toBe(
      'images',
    );
  });

  it('estimate_cost costs the text models and lists the image ones back, uncosted', () => {
    const mixed = estimateCost(catalog, AT, { models: ['gpt-test-pro', 'nano-banana-2'] }) as unknown as {
      results: { model: string }[];
      image_models?: string[];
      image_models_see?: string;
    };
    expect(mixed.results.map((m) => m.model)).toEqual(['gpt-test-pro']);
    expect(mixed.image_models).toEqual(['nano-banana-2']);
    expect(mixed.image_models_see).toBe('https://promptspend.com/images/');
    const only = estimateCost(catalog, AT, { models: ['imagen-4'] }) as {
      section?: string;
      image_models?: string[];
    };
    expect(only.section).toBe('images');
    expect(only.image_models).toEqual(['imagen-4']);
    const withUnknown = estimateCost(catalog, AT, { models: ['imagen-4', 'nonsense'] }) as {
      error?: string;
      image_models?: string[];
    };
    expect(withUnknown.error).toMatch(/None of the requested models/);
    expect(withUnknown.image_models).toEqual(['imagen-4']);
  });

  it('a text model is still found by its own name', () => {
    expect((getPrice(catalog, AT, 'gpt-test-pro') as { model?: string }).model).toBe('gpt-test-pro');
    expect((getPrice(catalog, AT, 'GPT Test Pro') as { model?: string }).model).toBe('gpt-test-pro');
  });
});

describe('video models are pointed to /video/, never priced in tokens', () => {
  const VIDEO_NAMES = [
    'veo-3.1-generate-001',
    'Veo 3.1 Fast',
    'gemini-omni-1.2-flash',
    'grok-imagine-video-1.5',
    'wan3.0-video-prime',
    'wan2.7-t2v',
    'happywan-prime',
    'dreamina-seedance-2-6-261215',
    'Seedance 2.0 Fast',
    'muse-video-2.0',
    'FLUX 3.1 Video',
    'gen4.5',
    'gen4_turbo',
    'sora-2-pro',
  ];

  it.each(VIDEO_NAMES)('get_price answers %s with a pointer', (name) => {
    const r = getPrice(catalog, AT, name) as Record<string, unknown>;
    expect(r.section).toBe('video');
    expect(r.see).toBe('https://promptspend.com/video/');
    expect(r).not.toHaveProperty('input_per_million_usd');
  });

  it('get_price with as_of and find_cheaper point the same way', () => {
    const history = { generatedAt: AT, firstDate: '2026-08-01', lastDate: '2026-08-03', rows: [] } as never;
    expect((getPriceOn(catalog, history, 'veo 3.1', '2026-08-02') as { section?: string }).section).toBe(
      'video',
    );
    expect((findCheaper(catalog, AT, { model: 'seedance-2-0' }) as { section?: string }).section).toBe(
      'video',
    );
  });

  it('estimate_cost costs the text models and lists the video ones back, uncosted', () => {
    const mixed = estimateCost(catalog, AT, {
      models: ['gpt-test-pro', 'veo-3.1-fast', 'nano-banana-2'],
    }) as unknown as {
      results: { model: string }[];
      video_models?: string[];
      video_models_see?: string;
      image_models?: string[];
    };
    expect(mixed.results.map((m) => m.model)).toEqual(['gpt-test-pro']);
    expect(mixed.video_models).toEqual(['veo-3.1-fast']);
    expect(mixed.video_models_see).toBe('https://promptspend.com/video/');
    expect(mixed.image_models).toEqual(['nano-banana-2']);
    const only = estimateCost(catalog, AT, { models: ['seedance-2-6'] }) as {
      section?: string;
      video_models?: string[];
    };
    expect(only.section).toBe('video');
    expect(only.video_models).toEqual(['seedance-2-6']);
    const both = estimateCost(catalog, AT, { models: ['seedance-2-6', 'imagen-4'] }) as {
      error?: string;
      video_models?: string[];
      image_models?: string[];
    };
    expect(both.error).toMatch(/None of the requested models/);
    expect(both.video_models).toEqual(['seedance-2-6']);
    expect(both.image_models).toEqual(['imagen-4']);
  });

  it('a video family name does not swallow an image or text model', () => {
    expect((getPrice(catalog, AT, 'grok-imagine-image-2.0') as { section?: string }).section).toBe('images');
    expect((getPrice(catalog, AT, 'gpt-test-pro') as { model?: string }).model).toBe('gpt-test-pro');
  });
});

describe('a cached-input price the vendor does not publish', () => {
  it('is said to be unpublished rather than left out in silence', () => {
    const base = catalog.get('promo-test-one')!;
    const unpriced: Model = {
      ...base,
      id: 'no-cached-price',
      pricing: { input: 0.1, output: 0.1, noCachedInputPrice: true },
    };
    const r = getPrice(new Catalog({ ...RAW, models: [unpriced] }), AT, 'no-cached-price') as Record<
      string,
      unknown
    >;
    expect(r.cached_input_per_million_usd).toBeUndefined();
    expect(r.cached_input_note).toMatch(/^Not published/);
  });
});
