import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { SCHEMA_VERSION, validateCatalog, type PricingCatalog } from '../../src/lib/pricing/types';
import {
  comparisonKey,
  fromLiteLLM,
  fromOpenRouter,
  matchFamily,
  prettyName,
  slugify,
  type Allowlist,
  type Override,
} from './normalize';
import { CHANGE_REVIEW_THRESHOLD, DISAGREEMENT_THRESHOLD, mergeCatalog, relativeGap } from './merge';
import { catalogHash, diffCatalogs, diffToFeedItems, renderChangelogEntry, summarizeDiff } from './diff';

const ALLOWLIST: Allowlist = {
  providers: [
    { id: 'anthropic', name: 'Anthropic', country: 'US' },
    { id: 'moonshot', name: 'Moonshot AI', country: 'CN' },
  ],
  globalExclude: ['\\d{8}$', '-latest$'],
  families: [
    {
      id: 'anthropic',
      providerId: 'anthropic',
      include: ['^claude-(opus|sonnet)-\\d+(-\\d+)?$'],
      tokenizer: { kind: 'approx', charsPerToken: 3.6, cjkCharsPerToken: 1.5 },
      capabilities: { reasoning: true, vision: true },
    },
    {
      id: 'moonshot',
      providerId: 'moonshot',
      include: ['^moonshot/kimi-k[\\d.]+$'],
      stripPrefix: 'moonshot/',
      tokenizer: { kind: 'approx', charsPerToken: 3.4, cjkCharsPerToken: 1.6 },
      capabilities: { reasoning: true, vision: false },
    },
  ],
};

const LITELLM = {
  'claude-sonnet-5': {
    mode: 'chat',
    input_cost_per_token: 3e-6,
    output_cost_per_token: 15e-6,
    max_input_tokens: 1_000_000,
  },
  'claude-sonnet-5-20260101': { mode: 'chat', input_cost_per_token: 3e-6, output_cost_per_token: 15e-6 },
  'claude-sonnet-latest': { mode: 'chat', input_cost_per_token: 3e-6, output_cost_per_token: 15e-6 },
  'moonshot/kimi-k2.6': {
    mode: 'chat',
    input_cost_per_token: 0.95e-6,
    output_cost_per_token: 4e-6,
    cache_read_input_token_cost: 0.16e-6,
  },
  'some-embedding-model': { mode: 'embedding', input_cost_per_token: 1e-8 },
  'unmatched-model': { mode: 'chat', input_cost_per_token: 1e-6, output_cost_per_token: 2e-6 },
};

describe('slugify and prettyName', () => {
  it('turns upstream keys into url-safe ids without losing version dots', () => {
    expect(slugify('moonshot/kimi-k2.6')).toBe('moonshot-kimi-k2.6');
    expect(slugify('amazon.nova-2-pro-v1:0')).toBe('amazon.nova-2-pro-v1-0');
    expect(slugify('gpt-5.4')).toBe('gpt-5.4');
  });

  it('derives a readable display name', () => {
    expect(prettyName('moonshot/kimi-k2.6', 'moonshot/')).toBe('Kimi K2.6');
    expect(prettyName('claude-sonnet-5')).toBe('Claude Sonnet 5');
  });
});

describe('matchFamily', () => {
  it('captures a family without naming individual versions', () => {
    expect(matchFamily('claude-sonnet-5', ALLOWLIST)?.providerId).toBe('anthropic');
    expect(matchFamily('claude-opus-4-8', ALLOWLIST)?.providerId).toBe('anthropic');
  });

  it('excludes dated snapshots and floating aliases', () => {
    expect(matchFamily('claude-sonnet-5-20260101', ALLOWLIST)).toBeNull();
    expect(matchFamily('claude-sonnet-latest', ALLOWLIST)).toBeNull();
  });

  it('ignores anything no family claims', () => {
    expect(matchFamily('some-other-model', ALLOWLIST)).toBeNull();
  });
});

describe('OpenAI context limits', () => {
  const allowlist: Allowlist = {
    providers: [{ id: 'openai', name: 'OpenAI', country: 'US' }],
    globalExclude: [],
    families: [
      {
        id: 'openai',
        providerId: 'openai',
        include: ['^gpt-6'],
        tokenizer: { kind: 'approx', charsPerToken: 4, cjkCharsPerToken: 1.5 },
        capabilities: { reasoning: true, vision: true },
      },
    ],
  };
  const litellm = fromLiteLLM(
    {
      'gpt-6-test': {
        mode: 'chat',
        input_cost_per_token: 1e-6,
        output_cost_per_token: 2e-6,
        max_input_tokens: 922000,
        max_output_tokens: 128000,
      },
    },
    allowlist,
  );
  const base = { litellm, openrouter: new Map(), allowlist, generatedAt: new Date('2026-12-12T00:00:00Z') };

  it('never mistakes the input ceiling for a total context window', () => {
    expect(litellm[0]!.contextWindow).toBeUndefined();
    const { catalog, review } = mergeCatalog({ ...base, overrides: [] });
    expect(catalog.models.find((m) => m.id === 'gpt-6-test')).toBeUndefined();
    expect(review).toContainEqual(
      expect.objectContaining({ id: 'gpt-6-test', code: 'needs-first-party-limits', isNew: true }),
    );
  });

  it('keeps independently sourced limits across repeated syncs', () => {
    const overrides = [
      {
        id: 'gpt-6-test',
        contextWindow: 1050000,
        maxInput: 922000,
        limitsSource: 'https://developers.openai.com/api/docs/models/gpt-6-test',
      },
    ];
    const first = mergeCatalog({ ...base, overrides }).catalog;
    const second = mergeCatalog({ ...base, overrides, previous: first }).catalog;
    expect(second.models[0]).toMatchObject({
      contextWindow: 1050000,
      maxInput: 922000,
      maxOutput: 128000,
      limitsSource: overrides[0]!.limitsSource,
    });
    expect(validateCatalog(second)).toEqual([]);
  });
});

describe('fromLiteLLM', () => {
  const rates = fromLiteLLM(LITELLM, ALLOWLIST);

  it('keeps only chat models the allowlist matched', () => {
    expect(rates.map((r) => r.id)).toEqual(['claude-sonnet-5', 'moonshot-kimi-k2.6']);
  });

  it('also keeps a Responses-API model, which is token-priced, but not a realtime one', () => {
    // claude-opus-9 stands in for a Responses-only model such as GPT-5.5 Pro;
    // claude-opus-8 is a realtime (voice) entry, which is not token-priced chat.
    const extra = fromLiteLLM(
      {
        'claude-opus-9': { mode: 'responses', input_cost_per_token: 30e-6, output_cost_per_token: 180e-6 },
        'claude-opus-8': { mode: 'realtime', input_cost_per_token: 4e-6, output_cost_per_token: 24e-6 },
      },
      ALLOWLIST,
    );
    expect(extra.map((r) => r.id)).toEqual(['claude-opus-9']);
  });

  it('converts per-token costs into per-million rates', () => {
    const sonnet = rates.find((r) => r.id === 'claude-sonnet-5')!;
    expect(sonnet.inputPerMillion).toBe(3);
    expect(sonnet.outputPerMillion).toBe(15);
    expect(sonnet.contextWindow).toBe(1_000_000);
  });

  it('carries a published cached-input rate through', () => {
    expect(rates.find((r) => r.id === 'moonshot-kimi-k2.6')!.cachedInputPerMillion).toBeCloseTo(0.16, 6);
  });
});

describe('fromOpenRouter and comparisonKey', () => {
  it('matches the same model across differently-named catalogs', () => {
    expect(comparisonKey('moonshot/kimi-k2.6')).toBe(comparisonKey('moonshotai/kimi-k2.6'));
    expect(comparisonKey('anthropic/claude-sonnet-5')).toBe(comparisonKey('claude-sonnet-5'));
  });

  it('parses string prices into per-million numbers', () => {
    const parsed = fromOpenRouter({
      data: [{ id: 'anthropic/claude-sonnet-5', pricing: { prompt: '0.000003', completion: '0.000015' } }],
    });
    expect(parsed.get('claudesonnet5')?.inputPerMillion).toBe(3);
  });

  it('survives a malformed payload rather than crashing the run', () => {
    expect(fromOpenRouter(null).size).toBe(0);
    expect(fromOpenRouter({ data: 'nope' }).size).toBe(0);
    expect(fromOpenRouter({ data: [{ id: 'x' }] }).size).toBe(0);
  });
});

describe('mergeCatalog — the trust ladder', () => {
  const generatedAt = new Date('2026-08-01T06:00:00.000Z');
  const litellm = fromLiteLLM(LITELLM, ALLOWLIST);

  it('produces a catalog that passes its own validation', () => {
    const { catalog } = mergeCatalog({
      litellm,
      openrouter: new Map(),
      allowlist: ALLOWLIST,
      overrides: [],
      generatedAt,
    });
    expect(validateCatalog(catalog)).toEqual([]);
    expect(catalog.models).toHaveLength(2);
  });

  it('rejects duplicate overrides instead of silently letting the last one win', () => {
    expect(() =>
      mergeCatalog({
        litellm,
        openrouter: new Map(),
        allowlist: ALLOWLIST,
        overrides: [{ id: 'claude-sonnet-5' }, { id: 'claude-sonnet-5' }],
        generatedAt,
      }),
    ).toThrow(/duplicate pricing override id/);
  });

  it('lets a hand-verified override beat the automated feed', () => {
    const { catalog } = mergeCatalog({
      litellm,
      openrouter: new Map(),
      allowlist: ALLOWLIST,
      overrides: [
        {
          id: 'claude-sonnet-5',
          displayName: 'Claude Sonnet 5',
          vendorVerified: true,
          lastVerified: '2026-08-01',
          verifiedUrl: 'https://platform.claude.com/docs/en/about-claude/pricing',
          pricing: { input: 3, output: 15, intro: { input: 2, output: 10, until: '2026-08-31' } },
        },
      ],
      generatedAt,
    });
    const sonnet = catalog.models.find((m) => m.id === 'claude-sonnet-5')!;
    expect(sonnet.provenance.source).toBe('vendor');
    expect(sonnet.pricing.intro?.input).toBe(2);
  });

  it('publishes a promotion through its last day and not a morning longer', () => {
    const overrides = [
      {
        id: 'claude-sonnet-5',
        vendorVerified: true,
        lastVerified: '2026-08-31',
        verifiedUrl: 'https://platform.claude.com/docs/en/about-claude/pricing',
        pricing: { input: 3, output: 15, intro: { input: 2, output: 10, until: '2026-08-31' } },
      },
    ];
    const merge = (at: string) =>
      mergeCatalog({
        litellm,
        openrouter: new Map(),
        allowlist: ALLOWLIST,
        overrides,
        generatedAt: new Date(at),
      }).catalog;

    // The last day: still in force, still published.
    const lastDay = merge('2026-08-31T11:00:00.000Z');
    expect(lastDay.models.find((m) => m.id === 'claude-sonnet-5')!.pricing.intro?.until).toBe('2026-08-31');
    expect(validateCatalog(lastDay)).toEqual([]);

    // The morning after: the block falls out and the base price stands, so the
    // catalog still validates. Before this, an expired block failed validation
    // and held back the whole morning's catalog until somebody edited the file.
    const nextDay = merge('2026-09-01T11:00:00.000Z');
    const sonnet = nextDay.models.find((m) => m.id === 'claude-sonnet-5')!;
    expect(sonnet.pricing.intro).toBeUndefined();
    expect(sonnet.pricing.input).toBe(3);
    expect(sonnet.pricing.output).toBe(15);
    expect(validateCatalog(nextDay)).toEqual([]);
  });

  it('still publishes the real catalog the morning after each promotion in it ends', async () => {
    // The published file and the real overrides, because the row that broke this
    // was a retired one nobody would think to put in a fixture.
    const read = async (path: string) => JSON.parse(await readFile(path, 'utf8'));
    const previous = (await read('public/data/pricing.json')) as PricingCatalog;
    const real = (await read('data/pricing-overrides.json')) as { models: Override[] };
    const allowlist = (await read('data/models-allowlist.json')) as Allowlist;
    const ends = [...new Set(previous.models.flatMap((m) => m.pricing.intro?.until ?? []))];

    for (const until of ends) {
      const nextMorning = new Date(Date.parse(`${until}T07:17:00Z`) + 86_400_000);
      const { catalog } = mergeCatalog({
        litellm: [],
        openrouter: new Map(),
        allowlist,
        overrides: real.models,
        previous,
        generatedAt: nextMorning,
      });
      const problems = validateCatalog(catalog).filter((problem) => problem.includes('intro'));
      expect(problems, `the morning after ${until}`).toEqual([]);
      expect(catalog.models.filter((m) => m.pricing.intro && m.pricing.intro.until <= until)).toEqual([]);
    }
  });

  it('flags a cross-source disagreement instead of publishing it quietly', () => {
    const openrouter = fromOpenRouter({
      data: [{ id: 'anthropic/claude-sonnet-5', pricing: { prompt: '0.000006', completion: '0.00003' } }],
    });
    const { catalog, review } = mergeCatalog({
      litellm,
      openrouter,
      allowlist: ALLOWLIST,
      overrides: [],
      generatedAt,
    });
    const sonnet = catalog.models.find((m) => m.id === 'claude-sonnet-5')!;
    expect(sonnet.provenance.needsReview).toBe(true);
    expect(sonnet.pricing.input).toBe(3); // the feed's number is still what ships
    expect(review.some((item) => item.reason.includes('OpenRouter disagrees'))).toBe(true);
  });

  it('does not flag a disagreement inside the tolerance', () => {
    const openrouter = fromOpenRouter({
      data: [{ id: 'anthropic/claude-sonnet-5', pricing: { prompt: '0.0000031', completion: '0.0000152' } }],
    });
    const { review } = mergeCatalog({
      litellm,
      openrouter,
      allowlist: ALLOWLIST,
      overrides: [],
      generatedAt,
    });
    expect(review).toEqual([]);
  });

  it('holds back a price that moved more than half in a day', () => {
    const previous: PricingCatalog = {
      schemaVersion: SCHEMA_VERSION,
      generatedAt: '2026-07-31T06:00:00.000Z',
      providers: ALLOWLIST.providers,
      models: [
        {
          id: 'claude-sonnet-5',
          providerId: 'anthropic',
          displayName: 'Claude Sonnet 5',
          status: 'current',
          contextWindow: 1_000_000,
          pricing: { input: 12, output: 15 },
          tokenizer: { kind: 'approx', charsPerToken: 3.6, cjkCharsPerToken: 1.5 },
          capabilities: { reasoning: true, vision: true },
          provenance: { source: 'litellm', lastVerified: '2026-07-31' },
        },
      ],
    };
    const { review } = mergeCatalog({
      litellm,
      openrouter: new Map(),
      allowlist: ALLOWLIST,
      overrides: [],
      previous,
      generatedAt,
    });
    expect(review.some((item) => item.reason.includes('moved'))).toBe(true);
  });

  it('flags a genuinely new model, but not every model on a cold start', () => {
    const cold = mergeCatalog({
      litellm,
      openrouter: new Map(),
      allowlist: ALLOWLIST,
      overrides: [],
      generatedAt,
    });
    expect(cold.review).toEqual([]);

    const previous: PricingCatalog = { ...cold.catalog, models: [cold.catalog.models[0]!] };
    const warm = mergeCatalog({
      litellm,
      openrouter: new Map(),
      allowlist: ALLOWLIST,
      overrides: [],
      previous,
      generatedAt,
    });
    expect(warm.review.map((item) => item.id)).toEqual(['moonshot-kimi-k2.6']);
  });

  it('folds a re-keyed upstream duplicate into the existing id instead of colliding on URL slug', () => {
    // LiteLLM occasionally lists the same model under a differently-punctuated
    // key (a dot where a dash used to be). Both are valid catalog ids on their
    // own, but they collapse to the identical URL slug — assertUniqueSlugs in
    // src/lib/seo/slug.ts is what catches that at build time — so a same-priced
    // dot-form arriving later must be folded into the id already published,
    // not minted as a second "new" model.
    const mistralAllowlist: Allowlist = {
      ...ALLOWLIST,
      providers: [...ALLOWLIST.providers, { id: 'mistral', name: 'Mistral AI', country: 'FR' }],
      families: [
        ...ALLOWLIST.families,
        {
          id: 'mistral',
          providerId: 'mistral',
          include: ['^mistral/mistral-medium-\\d(\\.\\d|-\\d)?$'],
          stripPrefix: 'mistral/',
          tokenizer: { kind: 'approx', charsPerToken: 3.7, cjkCharsPerToken: 1.8 },
          capabilities: { reasoning: false, vision: true },
        },
      ],
    };
    const previous: PricingCatalog = {
      schemaVersion: SCHEMA_VERSION,
      generatedAt: '2026-08-01T06:00:00.000Z',
      providers: mistralAllowlist.providers,
      models: [
        {
          id: 'mistral-mistral-medium-3-5',
          providerId: 'mistral',
          displayName: 'Mistral Medium 3.5',
          status: 'current',
          contextWindow: 262_144,
          pricing: { input: 1.5, output: 7.5 },
          tokenizer: { kind: 'approx', charsPerToken: 3.7, cjkCharsPerToken: 1.8 },
          capabilities: { reasoning: false, vision: true },
          provenance: { source: 'litellm', lastVerified: '2026-08-01' },
        },
      ],
    };
    const feed = fromLiteLLM(
      {
        'mistral/mistral-medium-3.5': {
          mode: 'chat',
          input_cost_per_token: 1.5e-6,
          output_cost_per_token: 7.5e-6,
        },
      },
      mistralAllowlist,
    );
    const { catalog, review } = mergeCatalog({
      litellm: feed,
      openrouter: new Map(),
      allowlist: mistralAllowlist,
      overrides: [],
      previous,
      generatedAt,
    });
    const mistralModels = catalog.models.filter((m) => m.providerId === 'mistral');
    expect(mistralModels).toHaveLength(1);
    expect(mistralModels[0]!.id).toBe('mistral-mistral-medium-3-5');
    expect(review).toEqual([]);
  });

  it('keeps a previously published model when the feed stops listing it', () => {
    // One truncated upstream response used to be enough to delete most of the
    // catalog — and because removals did not trip the review rule, the deletion
    // would have been committed straight to main and deployed.
    const cold = mergeCatalog({
      litellm,
      openrouter: new Map(),
      allowlist: ALLOWLIST,
      overrides: [],
      generatedAt,
    });
    const empty = mergeCatalog({
      litellm: [],
      openrouter: new Map(),
      allowlist: ALLOWLIST,
      overrides: [],
      previous: cold.catalog,
      generatedAt,
    });

    expect(empty.catalog.models).toHaveLength(cold.catalog.models.length);
    expect(empty.stale.sort()).toEqual(cold.catalog.models.map((m) => m.id).sort());
    for (const model of empty.catalog.models) {
      expect(model.provenance.stale).toBe(true);
      expect(model.provenance.needsReview).toBe(true);
      expect(model.status).toBe('legacy');
      expect(model.provenance.statusBeforeStale).toBe('current');
    }
    expect(empty.review.every((item) => item.isNew)).toBe(true);

    const recovered = mergeCatalog({
      litellm,
      openrouter: new Map(),
      allowlist: ALLOWLIST,
      overrides: [],
      previous: empty.catalog,
      generatedAt: new Date('2026-08-02T06:00:00.000Z'),
    });
    for (const model of recovered.catalog.models) {
      expect(model.status).toBe('current');
      expect(model.provenance.stale).toBeUndefined();
      expect(model.provenance.statusBeforeStale).toBeUndefined();
    }
  });

  it('carries a retired model forward as a record, with no flags, once the feed drops it', () => {
    // A vendor-retired model can never answer "confirm retirement before
    // removing" — that question re-raised itself every morning. Marking the
    // override deprecated is the answer: the row keeps its page and its last
    // published price, and stops asking.
    const cold = mergeCatalog({
      litellm,
      openrouter: new Map(),
      allowlist: ALLOWLIST,
      overrides: [],
      generatedAt,
    });
    const missing = mergeCatalog({
      litellm: litellm.filter((rate) => rate.id !== 'moonshot-kimi-k2.6'),
      openrouter: new Map(),
      allowlist: ALLOWLIST,
      overrides: [],
      previous: cold.catalog,
      generatedAt,
    });
    expect(missing.review.map((item) => item.code)).toEqual(['upstream-missing']);

    const retired = mergeCatalog({
      litellm: litellm.filter((rate) => rate.id !== 'moonshot-kimi-k2.6'),
      openrouter: new Map(),
      allowlist: ALLOWLIST,
      overrides: [{ id: 'moonshot-kimi-k2.6', status: 'deprecated' }],
      previous: missing.catalog,
      generatedAt: new Date('2026-08-02T06:00:00.000Z'),
    });
    const kimi = retired.catalog.models.find((m) => m.id === 'moonshot-kimi-k2.6')!;
    expect(kimi.status).toBe('deprecated');
    expect(kimi.pricing).toEqual(cold.catalog.models.find((m) => m.id === 'moonshot-kimi-k2.6')!.pricing);
    expect(kimi.provenance.needsReview).toBeUndefined();
    expect(kimi.provenance.reviewCodes).toBeUndefined();
    expect(kimi.provenance.stale).toBeUndefined();
    expect(kimi.provenance.statusBeforeStale).toBeUndefined();
    expect(retired.review).toEqual([]);
    expect(retired.stale).toEqual([]);
    expect(validateCatalog(retired.catalog)).toEqual([]);
  });

  it('freezes a retired model the feed still lists, ignoring its price and the cross-check', () => {
    const cold = mergeCatalog({
      litellm,
      openrouter: new Map(),
      allowlist: ALLOWLIST,
      overrides: [],
      generatedAt,
    });
    const repriced = litellm.map((rate) =>
      rate.id === 'claude-sonnet-5' ? { ...rate, inputPerMillion: 30, outputPerMillion: 150 } : rate,
    );
    const openrouter = fromOpenRouter({
      data: [{ id: 'anthropic/claude-sonnet-5', pricing: { prompt: '0.000006', completion: '0.00003' } }],
    });
    const { catalog, review } = mergeCatalog({
      litellm: repriced,
      openrouter,
      allowlist: ALLOWLIST,
      overrides: [{ id: 'claude-sonnet-5', status: 'deprecated' }],
      previous: cold.catalog,
      generatedAt: new Date('2026-08-02T06:00:00.000Z'),
    });
    const sonnet = catalog.models.find((m) => m.id === 'claude-sonnet-5')!;
    expect(sonnet.status).toBe('deprecated');
    expect(sonnet.pricing.input).toBe(3);
    expect(sonnet.provenance.needsReview).toBeUndefined();
    expect(review).toEqual([]);
  });

  it('does not invent a retired row that was never published', () => {
    const { catalog } = mergeCatalog({
      litellm,
      openrouter: new Map(),
      allowlist: ALLOWLIST,
      overrides: [{ id: 'claude-sonnet-5', status: 'deprecated' }],
      generatedAt,
    });
    expect(catalog.models.some((m) => m.id === 'claude-sonnet-5')).toBe(false);
  });

  it('keeps a vendor override but flags feed drift and does not re-raise it', () => {
    const overrides = [
      {
        id: 'claude-sonnet-5',
        vendorVerified: true,
        lastVerified: '2026-08-01',
        verifiedUrl: 'https://platform.claude.com/docs/en/about-claude/pricing',
        pricing: { input: 1, output: 5 },
      },
    ];
    const first = mergeCatalog({
      litellm,
      openrouter: new Map(),
      allowlist: ALLOWLIST,
      overrides,
      generatedAt,
    });
    const item = first.review.find((candidate) => candidate.code === 'override-drift');
    expect(first.catalog.models.find((model) => model.id === 'claude-sonnet-5')?.pricing.input).toBe(1);
    expect(item?.isNew).toBe(true);

    const second = mergeCatalog({
      litellm,
      openrouter: new Map(),
      allowlist: ALLOWLIST,
      overrides,
      previous: first.catalog,
      generatedAt: new Date('2026-08-02T06:00:00.000Z'),
    });
    expect(second.review.find((candidate) => candidate.code === 'override-drift')?.isNew).toBe(false);
  });

  it('does not flag drift when the feed reports the currently active intro rate', () => {
    const overrides = [
      {
        id: 'claude-sonnet-5',
        vendorVerified: true,
        lastVerified: '2026-08-01',
        verifiedUrl: 'https://platform.claude.com/docs/en/about-claude/pricing',
        pricing: { input: 3, output: 15, intro: { input: 1, output: 5, until: '2026-08-31' } },
      },
    ];
    // The feed (litellm/comparisonKey) reports 3/15 for claude-sonnet-5 per LITELLM fixture above;
    // point it at the promo rate instead to simulate a feed that bills the live intro price.
    const promoLitellm = fromLiteLLM(
      {
        ...LITELLM,
        'claude-sonnet-5': { mode: 'chat', input_cost_per_token: 1e-6, output_cost_per_token: 5e-6 },
      },
      ALLOWLIST,
    );
    const result = mergeCatalog({
      litellm: promoLitellm,
      openrouter: new Map(),
      allowlist: ALLOWLIST,
      overrides,
      generatedAt, // 2026-08-01, inside the intro window
    });
    expect(result.review.find((candidate) => candidate.code === 'override-drift')).toBeUndefined();

    // Once the promo lapses, the feed reporting the promo rate against a base-priced
    // override should flag again — the fix must not blind the check permanently.
    const afterPromo = mergeCatalog({
      litellm: promoLitellm,
      openrouter: new Map(),
      allowlist: ALLOWLIST,
      overrides,
      generatedAt: new Date('2026-09-05T06:00:00.000Z'),
    });
    expect(afterPromo.review.find((candidate) => candidate.code === 'override-drift')).toBeDefined();
  });

  it('raises the morning’s vendor-page disagreement without touching the price', () => {
    const overrides = [
      {
        id: 'claude-sonnet-5',
        vendorVerified: true,
        lastVerified: '2026-08-01',
        verifiedUrl: 'https://platform.claude.com/docs/en/about-claude/pricing',
        pricing: { input: 3, output: 15 },
      },
    ];
    const vendorCheck = {
      schemaVersion: 1,
      checkedAt: generatedAt.toISOString(),
      extractionModel: 'claude-opus-5',
      pages: [],
      items: [
        {
          id: 'claude-sonnet-5',
          url: overrides[0]!.verifiedUrl,
          status: 'mismatch' as const,
          detail: 'page lists $4/$20 vs recorded $3/$15',
        },
        { id: 'moonshot-kimi-k2.6', url: 'x', status: 'confirmed' as const, detail: '' },
      ],
      confirmed: 1,
      mismatched: 1,
      unconfirmed: 0,
    };
    const { catalog, review } = mergeCatalog({
      litellm,
      openrouter: new Map(),
      allowlist: ALLOWLIST,
      overrides,
      generatedAt,
      vendorCheck,
    });
    const sonnet = catalog.models.find((model) => model.id === 'claude-sonnet-5')!;
    expect(sonnet.pricing.input).toBe(3);
    expect(sonnet.provenance.reviewCodes).toContain('vendor-page-mismatch');
    expect(review.find((item) => item.code === 'vendor-page-mismatch')?.reason).toContain(
      '$4/$20 vs recorded $3/$15',
    );
    expect(
      catalog.models.find((model) => model.id === 'moonshot-kimi-k2.6')!.provenance.needsReview,
    ).toBeUndefined();
  });

  it('lets a later hand re-reading answer the machine’s mismatch, but not a same-day one', () => {
    const readAt = new Date('2026-07-31T18:24:00.000Z');
    const vendorCheck = {
      schemaVersion: 1,
      checkedAt: readAt.toISOString(),
      extractionModel: 'claude-opus-5',
      pages: [],
      items: [
        {
          id: 'claude-sonnet-5',
          url: 'https://platform.claude.com/docs/en/about-claude/pricing',
          status: 'mismatch' as const,
          detail: 'page lists $4/$20 vs recorded $3/$15',
        },
      ],
      confirmed: 0,
      mismatched: 1,
      unconfirmed: 0,
    };
    const codesFor = (lastVerified: string) =>
      mergeCatalog({
        litellm,
        openrouter: new Map(),
        allowlist: ALLOWLIST,
        overrides: [
          {
            id: 'claude-sonnet-5',
            vendorVerified: true,
            lastVerified,
            verifiedUrl: 'https://platform.claude.com/docs/en/about-claude/pricing',
            pricing: { input: 4, output: 20 },
          },
        ],
        generatedAt,
        vendorCheck,
      }).catalog.models.find((model) => model.id === 'claude-sonnet-5')!.provenance.reviewCodes ?? [];
    // Re-read by hand the day after the machine's reading: the old reading is moot.
    expect(codesFor('2026-08-01')).not.toContain('vendor-page-mismatch');
    // Dated the same day as the reading: the reading still stands.
    expect(codesFor('2026-07-31')).toContain('vendor-page-mismatch');
  });

  it('flags a live model its vendor has shut down, and leaves a scheduled one alone', () => {
    const item = (id: string, shutDown: boolean) => ({
      id,
      providerId: 'anthropic',
      vendorName: `${id}-20250101`,
      date: shutDown ? '2026-07-01' : '2027-01-01',
      shutDown,
      source: "Anthropic's model deprecations page",
      url: 'https://example.test/deprecations',
    });
    const { catalog, review } = mergeCatalog({
      litellm,
      openrouter: new Map(),
      allowlist: ALLOWLIST,
      overrides: [],
      generatedAt,
      shutdowns: [item('claude-sonnet-5', true), item('moonshot-kimi-k2.6', false)],
    });
    const sonnet = catalog.models.find((model) => model.id === 'claude-sonnet-5')!;
    expect(sonnet.status).toBe('current'); // flagged, never archived by the merge
    expect(sonnet.provenance.reviewCodes).toContain('vendor-shutdown');
    expect(review.find((r) => r.code === 'vendor-shutdown')?.reason).toContain(
      'lists `claude-sonnet-5-20250101` as shut down on 2026-07-01',
    );
    expect(
      catalog.models.find((model) => model.id === 'moonshot-kimi-k2.6')!.provenance.reviewCodes ?? [],
    ).not.toContain('vendor-shutdown');
  });

  it('flags old vendor verification and rejects invented provenance', () => {
    const stale = mergeCatalog({
      litellm,
      openrouter: new Map(),
      allowlist: ALLOWLIST,
      overrides: [
        {
          id: 'claude-sonnet-5',
          vendorVerified: true,
          lastVerified: '2026-06-01',
          verifiedUrl: 'https://platform.claude.com/docs/en/about-claude/pricing',
        },
      ],
      generatedAt,
    });
    expect(stale.review.some((item) => item.code === 'vendor-verification-stale')).toBe(true);

    expect(() =>
      mergeCatalog({
        litellm,
        openrouter: new Map(),
        allowlist: ALLOWLIST,
        overrides: [{ id: 'claude-sonnet-5', vendorVerified: true }],
        generatedAt,
      }),
    ).toThrow(/require both lastVerified and verifiedUrl/);
  });

  it('does not re-raise a flag it already recorded', () => {
    // A permanent disagreement must not open a fresh pull request every
    // morning; only a reason that was not there yesterday should.
    const openrouter = fromOpenRouter({
      data: [{ id: 'anthropic/claude-sonnet-5', pricing: { prompt: '0.000006', completion: '0.00003' } }],
    });
    const first = mergeCatalog({
      litellm,
      openrouter,
      allowlist: ALLOWLIST,
      overrides: [],
      generatedAt,
    });
    expect(first.review.some((item) => item.isNew)).toBe(true);

    const second = mergeCatalog({
      litellm,
      openrouter,
      allowlist: ALLOWLIST,
      overrides: [],
      previous: first.catalog,
      generatedAt,
    });
    expect(second.review.length).toBeGreaterThan(0);
    expect(second.review.every((item) => item.isNew)).toBe(false);
  });

  it('does not re-raise a standing disagreement whose figures drifted', () => {
    // The regression that shipped. The test above passes the *same* peer prices
    // twice, so the rendered reason is byte-identical and a substring match
    // suppresses it. In production the peer moves a little every morning: the
    // reason text embeds the percentage and both sides' rates, so it re-rendered
    // 38% -> 39% and read as a brand-new flag. That opened one pull request per
    // day against the same unchanged disagreement (#51 and #57, identical
    // catalog hash). Suppression must key on the code, not the text.
    const monday = fromOpenRouter({
      data: [{ id: 'anthropic/claude-sonnet-5', pricing: { prompt: '0.000006', completion: '0.00003' } }],
    });
    // Same disagreement, still far past the threshold, figures nudged.
    const tuesday = fromOpenRouter({
      data: [{ id: 'anthropic/claude-sonnet-5', pricing: { prompt: '0.0000061', completion: '0.0000305' } }],
    });

    const first = mergeCatalog({
      litellm,
      openrouter: monday,
      allowlist: ALLOWLIST,
      overrides: [],
      generatedAt,
    });
    const raised = first.review.filter((item) => item.code === 'openrouter-disagreement');
    expect(raised).toHaveLength(1);
    expect(raised[0]?.isNew).toBe(true);

    // The code is persisted on the row, which is what the next run compares to.
    const flagged = first.catalog.models.find((m) => m.id === 'claude-sonnet-5');
    expect(flagged?.provenance.reviewCodes).toEqual(['openrouter-disagreement']);

    const second = mergeCatalog({
      litellm,
      openrouter: tuesday,
      allowlist: ALLOWLIST,
      overrides: [],
      previous: first.catalog,
      generatedAt,
    });
    const again = second.review.filter((item) => item.code === 'openrouter-disagreement');
    expect(again).toHaveLength(1);

    // The guard rail: the rendered text really did change between the runs, so
    // a text-keyed comparison would call this new. It must not be.
    expect(again[0]?.reason).not.toEqual(raised[0]?.reason);
    expect(again[0]?.isNew).toBe(false);
    expect(second.review.some((item) => item.isNew)).toBe(false);
  });

  it('suppresses a standing flag carried on a catalog published before reviewCodes', () => {
    // The transition run. Rows already in production have `reviewNote` and no
    // `reviewCodes`; without a fallback every one of them would re-raise on the
    // first sync after this change and open the very pull request it prevents.
    const monday = fromOpenRouter({
      data: [{ id: 'anthropic/claude-sonnet-5', pricing: { prompt: '0.000006', completion: '0.00003' } }],
    });
    const tuesday = fromOpenRouter({
      data: [{ id: 'anthropic/claude-sonnet-5', pricing: { prompt: '0.0000061', completion: '0.0000305' } }],
    });

    const first = mergeCatalog({
      litellm,
      openrouter: monday,
      allowlist: ALLOWLIST,
      overrides: [],
      generatedAt,
    });

    // Strip the codes: this is exactly what a pre-change catalog looks like.
    const legacy: PricingCatalog = {
      ...first.catalog,
      models: first.catalog.models.map((model) => {
        const provenance = { ...model.provenance };
        delete provenance.reviewCodes;
        return { ...model, provenance };
      }),
    };
    expect(legacy.models.every((m) => m.provenance.reviewCodes === undefined)).toBe(true);

    const second = mergeCatalog({
      litellm,
      openrouter: tuesday,
      allowlist: ALLOWLIST,
      overrides: [],
      previous: legacy,
      generatedAt,
    });
    expect(second.review.some((item) => item.isNew)).toBe(false);
  });

  it('retires a model only when the allowlist says so', () => {
    const cold = mergeCatalog({
      litellm,
      openrouter: new Map(),
      allowlist: ALLOWLIST,
      overrides: [],
      generatedAt,
    });
    const retired = mergeCatalog({
      litellm: [],
      openrouter: new Map(),
      allowlist: { ...ALLOWLIST, retired: ['claude-sonnet-5'] },
      overrides: [],
      previous: cold.catalog,
      generatedAt,
    });
    expect(retired.catalog.models.map((m) => m.id)).not.toContain('claude-sonnet-5');
  });

  it('records when a price last changed, separately from when it was checked', () => {
    // Cold start: nothing has moved yet, because there is nothing to move
    // against. A model that has just appeared gets no date at all — `added`
    // records the arrival, and "changed" would be a different claim.
    const first = mergeCatalog({
      litellm,
      openrouter: new Map(),
      allowlist: ALLOWLIST,
      overrides: [],
      generatedAt: new Date('2026-07-01T06:00:00.000Z'),
    });
    expect(
      first.catalog.models.find((m) => m.id === 'claude-sonnet-5')!.provenance.lastChanged,
    ).toBeUndefined();

    // A genuine move: same source, a rate that is now a different number.
    const repriced = litellm.map((rate) =>
      rate.id === 'claude-sonnet-5' ? { ...rate, outputPerMillion: rate.outputPerMillion + 3 } : rate,
    );
    const moved = mergeCatalog({
      litellm: repriced,
      openrouter: new Map(),
      allowlist: ALLOWLIST,
      overrides: [],
      previous: first.catalog,
      generatedAt: new Date('2026-07-20T06:00:00.000Z'),
    });
    expect(moved.catalog.models.find((m) => m.id === 'claude-sonnet-5')!.provenance.lastChanged).toBe(
      '2026-07-20',
    );

    // A quiet run: the check date advances, the change date does not.
    const laterSameNumbers = mergeCatalog({
      litellm: repriced,
      openrouter: new Map(),
      allowlist: ALLOWLIST,
      overrides: [],
      previous: moved.catalog,
      generatedAt: new Date('2026-08-15T06:00:00.000Z'),
    });
    const sonnet = laterSameNumbers.catalog.models.find((m) => m.id === 'claude-sonnet-5')!;
    expect(sonnet.provenance.lastVerified).toBe('2026-08-15');
    expect(sonnet.provenance.lastChanged).toBe('2026-07-20');
  });

  // The bug this guards: `lastChanged` was stamped with today for every model
  // on every run, so the published catalog claimed all 70 rows moved the same
  // morning. Provenance is the whole point of this project — a freshness date
  // that is true of everything is true of nothing.
  it('leaves every other model alone when a single price moves', () => {
    const cold = mergeCatalog({
      litellm,
      openrouter: new Map(),
      allowlist: ALLOWLIST,
      overrides: [],
      generatedAt: new Date('2026-07-01T06:00:00.000Z'),
    });

    // Distinct, hand-written dates, so "untouched" has to mean these exact
    // values — not a date today's run happens to regenerate for everyone.
    const published: PricingCatalog = {
      ...cold.catalog,
      models: cold.catalog.models.map((m) => ({
        ...m,
        provenance: {
          ...m.provenance,
          lastVerified: '2026-07-31',
          lastChanged: m.id === 'claude-sonnet-5' ? '2026-03-04' : '2026-05-20',
        },
      })),
    };

    // Exactly one model's output rate moves. Nothing else about the run differs.
    const oneMoved = litellm.map((rate) =>
      rate.id === 'claude-sonnet-5' ? { ...rate, outputPerMillion: 18 } : rate,
    );
    const { catalog } = mergeCatalog({
      litellm: oneMoved,
      openrouter: new Map(),
      allowlist: ALLOWLIST,
      overrides: [],
      previous: published,
      generatedAt: new Date('2026-08-15T06:00:00.000Z'),
    });

    for (const model of catalog.models) {
      // Every model was re-checked today; only one of them moved.
      expect(model.provenance.lastVerified).toBe('2026-08-15');
      expect(model.provenance.lastChanged).toBe(model.id === 'claude-sonnet-5' ? '2026-08-15' : '2026-05-20');
    }
  });

  it('counts a cache rate moving as a change, exactly as the changelog does', () => {
    // `lastChanged` used to be decided by its own comparison of `input` and
    // `output` only. A cached-input move was reported as a **Price** change in
    // the changelog and simultaneously left `lastChanged` on the old date. Both
    // now read the same field list.
    const first = mergeCatalog({
      litellm,
      openrouter: new Map(),
      allowlist: ALLOWLIST,
      overrides: [],
      generatedAt: new Date('2026-07-01T06:00:00.000Z'),
    });
    const cacheMoved = litellm.map((rate) =>
      rate.id === 'moonshot-kimi-k2.6' ? { ...rate, cachedInputPerMillion: 0.2 } : rate,
    );
    const second = mergeCatalog({
      litellm: cacheMoved,
      openrouter: new Map(),
      allowlist: ALLOWLIST,
      overrides: [],
      previous: first.catalog,
      generatedAt: new Date('2026-08-15T06:00:00.000Z'),
    });

    const kimi = second.catalog.models.find((m) => m.id === 'moonshot-kimi-k2.6')!;
    expect(diffCatalogs(first.catalog, second.catalog).changed.map((c) => c.field)).toEqual(['cachedInput']);
    expect(kimi.provenance.lastChanged).toBe('2026-08-15');
    // Untouched by the same run, and still carrying no date: nothing has ever
    // moved for it, which is a real answer rather than a missing one.
    expect(
      second.catalog.models.find((m) => m.id === 'claude-sonnet-5')!.provenance.lastChanged,
    ).toBeUndefined();
  });

  // The 2026-08-06 defect, in miniature. Switching x.ai from its model list to
  // its real pricing page restated a cached-input rate from 0.5 to 0.3. The
  // number on the page had not moved; we had been reading the wrong page. The
  // old rule stamped `lastChanged`, and the results panel announced a price
  // change no vendor had made.
  it('treats a rate restated by a new source as a correction, not a change', () => {
    const at = (url: string, cachedInput: number) => [
      {
        id: 'claude-sonnet-5',
        vendorVerified: true,
        lastVerified: '2026-08-15',
        verifiedUrl: url,
        pricing: { input: 3, output: 15, cachedInput },
      },
    ];

    const first = mergeCatalog({
      litellm,
      openrouter: new Map(),
      allowlist: ALLOWLIST,
      overrides: at('https://example.test/models', 0.5),
      generatedAt: new Date('2026-07-01T06:00:00.000Z'),
    });

    const corrected = mergeCatalog({
      litellm,
      openrouter: new Map(),
      allowlist: ALLOWLIST,
      overrides: at('https://example.test/pricing', 0.3),
      previous: first.catalog,
      generatedAt: new Date('2026-08-15T06:00:00.000Z'),
    });

    const sonnet = corrected.catalog.models.find((m) => m.id === 'claude-sonnet-5')!;
    expect(sonnet.pricing.cachedInput).toBe(0.3);
    expect(sonnet.provenance.lastChanged).toBeUndefined();
    expect(corrected.corrections).toEqual([
      { id: 'claude-sonnet-5', from: 'https://example.test/models', to: 'https://example.test/pricing' },
    ]);

    // Same source next time: now a move is a move.
    const moved = mergeCatalog({
      litellm,
      openrouter: new Map(),
      allowlist: ALLOWLIST,
      overrides: at('https://example.test/pricing', 0.25),
      previous: corrected.catalog,
      generatedAt: new Date('2026-08-16T06:00:00.000Z'),
    });
    expect(moved.catalog.models.find((m) => m.id === 'claude-sonnet-5')!.provenance.lastChanged).toBe(
      '2026-08-16',
    );
    expect(moved.corrections).toEqual([]);
  });

  it('does not invent a lastChanged for a row published without one', () => {
    // Rows written before the field existed carry no date. Filling one in with
    // today would assert a change that never happened — the exact way the
    // published catalog came to claim all 70 models moved on the same day.
    const previous: PricingCatalog = {
      schemaVersion: SCHEMA_VERSION,
      generatedAt: '2026-07-31T06:00:00.000Z',
      providers: ALLOWLIST.providers,
      models: [
        {
          id: 'claude-sonnet-5',
          providerId: 'anthropic',
          displayName: 'Claude Sonnet 5',
          status: 'current',
          contextWindow: 1_000_000,
          pricing: { input: 3, output: 15 },
          tokenizer: { kind: 'approx', charsPerToken: 3.6, cjkCharsPerToken: 1.5 },
          capabilities: { reasoning: true, vision: true },
          provenance: { source: 'litellm', lastVerified: '2026-07-31' },
        },
      ],
    };
    const { catalog } = mergeCatalog({
      litellm,
      openrouter: new Map(),
      allowlist: ALLOWLIST,
      overrides: [],
      previous,
      generatedAt: new Date('2026-08-15T06:00:00.000Z'),
    });

    const sonnet = catalog.models.find((m) => m.id === 'claude-sonnet-5')!;
    expect(sonnet.provenance.lastVerified).toBe('2026-08-15');
    expect(sonnet.provenance.lastChanged).toBeUndefined();
    expect(validateCatalog(catalog)).toEqual([]);
  });

  it('carries cache writes, batch discounts and long-context tiers from an override', () => {
    const { catalog } = mergeCatalog({
      litellm,
      openrouter: new Map(),
      allowlist: ALLOWLIST,
      overrides: [
        {
          id: 'claude-sonnet-5',
          vendorVerified: true,
          lastVerified: '2026-08-01',
          verifiedUrl: 'https://platform.claude.com/docs/en/about-claude/pricing',
          pricing: {
            input: 3,
            output: 15,
            cachedInput: 0.3,
            cacheWrite: 3.75,
            batchDiscount: 0.5,
            longContext: { thresholdTokens: 272_000, input: 6, output: 22.5 },
          },
        },
      ],
      generatedAt,
    });
    const sonnet = catalog.models.find((m) => m.id === 'claude-sonnet-5')!;
    expect(sonnet.pricing.cacheWrite).toBe(3.75);
    expect(sonnet.pricing.batchDiscount).toBe(0.5);
    expect(sonnet.pricing.longContext?.thresholdTokens).toBe(272_000);
    expect(sonnet.provenance.verifiedUrl).toMatch(/^https:/);
  });

  it('marks an alias so it is not counted as a separate model', () => {
    const { catalog } = mergeCatalog({
      litellm,
      openrouter: new Map(),
      allowlist: ALLOWLIST,
      overrides: [{ id: 'claude-sonnet-5', aliasOf: 'moonshot-kimi-k2.6' }],
      generatedAt,
    });
    expect(catalog.models.find((m) => m.id === 'claude-sonnet-5')!.aliasOf).toBe('moonshot-kimi-k2.6');
  });

  it('keeps a hand-curated model even if the feed drops it', () => {
    const { catalog } = mergeCatalog({
      litellm: [],
      openrouter: new Map(),
      allowlist: ALLOWLIST,
      overrides: [
        {
          id: 'claude-opus-5',
          providerId: 'anthropic',
          displayName: 'Claude Opus 5',
          vendorVerified: true,
          lastVerified: '2026-08-01',
          verifiedUrl: 'https://platform.claude.com/docs/en/about-claude/pricing',
          pricing: { input: 5, output: 25 },
        },
      ],
      generatedAt,
    });
    expect(catalog.models.map((m) => m.id)).toEqual(['claude-opus-5']);
  });

  it('lists only providers that actually have models', () => {
    const { catalog } = mergeCatalog({
      litellm: litellm.filter((r) => r.providerId === 'anthropic'),
      openrouter: new Map(),
      allowlist: ALLOWLIST,
      overrides: [],
      generatedAt,
    });
    expect(catalog.providers.map((p) => p.id)).toEqual(['anthropic']);
  });
});

describe('relativeGap', () => {
  it('is symmetric and scale-free', () => {
    expect(relativeGap(3, 6)).toBeCloseTo(0.5, 10);
    expect(relativeGap(6, 3)).toBeCloseTo(0.5, 10);
    expect(relativeGap(0, 0)).toBe(0);
  });

  it('sits either side of the documented thresholds as expected', () => {
    expect(relativeGap(3, 3.5)).toBeLessThan(DISAGREEMENT_THRESHOLD);
    expect(relativeGap(3, 6)).toBeGreaterThanOrEqual(CHANGE_REVIEW_THRESHOLD);
  });
});

describe('diffCatalogs', () => {
  const base: PricingCatalog = {
    schemaVersion: SCHEMA_VERSION,
    generatedAt: '2026-07-31T06:00:00.000Z',
    providers: ALLOWLIST.providers,
    models: [
      {
        id: 'a',
        providerId: 'anthropic',
        displayName: 'Model A',
        status: 'current',
        contextWindow: 1000,
        pricing: { input: 1, output: 2 },
        tokenizer: { kind: 'approx', charsPerToken: 3.8, cjkCharsPerToken: 1.5 },
        capabilities: { reasoning: false, vision: false },
        provenance: { source: 'litellm', lastVerified: '2026-07-31' },
      },
    ],
  };

  it('reports nothing when nothing moved', () => {
    const diff = diffCatalogs(base, base);
    expect(diff.isEmpty).toBe(true);
    expect(summarizeDiff(diff)).toBe('no catalog changes');
    expect(renderChangelogEntry('2026-08-01', diff)).toMatch(/No changes/);
  });

  // The diff compared `pricing.input` and `pricing.output` and nothing else, so
  // a run that changed a cache rate, a context window, a tokenizer or a review
  // flag reported "no changes" — and the workflow discarded the file it had
  // just produced. Each of these is that bug.
  it.each([
    ['a cached rate', { pricing: { input: 1, output: 2, cachedInput: 0.1 } }, 'changed'],
    ['a cache-write rate', { pricing: { input: 1, output: 2, cacheWrite: 1.25 } }, 'changed'],
    ['a batch discount', { pricing: { input: 1, output: 2, batchDiscount: 0.5 } }, 'changed'],
    [
      'promotional pricing',
      { pricing: { input: 1, output: 2, intro: { input: 0.5, output: 1, until: '2026-12-31' } } },
      'changed',
    ],
    [
      'a long-context tier',
      { pricing: { input: 1, output: 2, longContext: { thresholdTokens: 272_000, input: 2, output: 3 } } },
      'changed',
    ],
    ['a context window', { contextWindow: 2000 }, 'metadata'],
    ['a max output', { maxOutput: 500 }, 'metadata'],
    ['a status', { status: 'legacy' as const }, 'metadata'],
    ['a display name', { displayName: 'Model A (renamed)' }, 'metadata'],
    ['a capability index', { capabilityIndex: 80 }, 'metadata'],
    [
      'a tokenizer',
      { tokenizer: { kind: 'tiktoken' as const, encoding: 'o200k_base' as const } },
      'metadata',
    ],
    ['a capability flag', { capabilities: { reasoning: true, vision: false } }, 'metadata'],
  ])('notices %s changing', (_label, patch, bucket) => {
    const next: PricingCatalog = { ...base, models: [{ ...base.models[0]!, ...patch }] };
    const diff = diffCatalogs(base, next);
    expect(diff.isEmpty).toBe(false);
    expect(diff[bucket as 'changed' | 'metadata'].length).toBeGreaterThan(0);
  });

  it('notices a review flag being raised even when no price moved', () => {
    // The case that mattered most: a model gets flagged, prices are unchanged,
    // and the workflow used to see `changed=false` — so it neither committed
    // the flag nor opened a pull request about it.
    const next: PricingCatalog = {
      ...base,
      models: [
        {
          ...base.models[0]!,
          provenance: {
            source: 'litellm',
            lastVerified: '2026-08-01',
            needsReview: true,
            reviewNote: 'OpenRouter disagrees',
          },
        },
      ],
    };
    const diff = diffCatalogs(base, next);
    expect(diff.isEmpty).toBe(false);
    expect(diff.changed).toHaveLength(0);
    expect(diff.reviewState.map((c) => c.field)).toContain('provenance.needsReview');
    expect(diff.hasPriceChange).toBe(false);
  });

  it('ignores the two fields that move on every run', () => {
    // `generatedAt` and `lastVerified` change whether or not anything happened.
    // Counting them would make every diff non-empty and every day a commit.
    const next: PricingCatalog = {
      ...base,
      generatedAt: '2026-08-01T06:00:00.000Z',
      models: [
        {
          ...base.models[0]!,
          provenance: { ...base.models[0]!.provenance, lastVerified: '2026-08-01' },
        },
      ],
    };
    expect(diffCatalogs(base, next).isEmpty).toBe(true);
  });

  it('fingerprints the catalog so two runs can be compared at a glance', () => {
    const restamped: PricingCatalog = {
      ...base,
      generatedAt: '2026-08-01T06:00:00.000Z',
      models: [
        { ...base.models[0]!, provenance: { ...base.models[0]!.provenance, lastVerified: '2026-08-01' } },
      ],
    };
    const moved: PricingCatalog = {
      ...base,
      models: [{ ...base.models[0]!, pricing: { input: 1, output: 9 } }],
    };
    expect(catalogHash(restamped)).toBe(catalogHash(base));
    expect(catalogHash(moved)).not.toBe(catalogHash(base));
  });

  it('detects additions, removals and per-field price moves', () => {
    const next: PricingCatalog = {
      ...base,
      models: [
        { ...base.models[0]!, pricing: { input: 1, output: 3 } },
        { ...base.models[0]!, id: 'b', displayName: 'Model B' },
      ],
    };
    const diff = diffCatalogs(base, next);
    expect(diff.added.map((m) => m.id)).toEqual(['b']);
    expect(diff.changed).toEqual([
      { id: 'a', displayName: 'Model A', field: 'output', from: 2, to: 3, kind: 'move' },
    ]);
    expect(diff.removed).toEqual([]);
    expect(summarizeDiff(diff)).toBe('1 added, 1 price change');
  });

  it('treats a first run as all-new', () => {
    expect(diffCatalogs(undefined, base).added).toHaveLength(1);
  });

  it('writes a changelog entry a human can read', () => {
    const next: PricingCatalog = {
      ...base,
      models: [{ ...base.models[0]!, pricing: { input: 1, output: 3 } }],
    };
    const entry = renderChangelogEntry('2026-08-01', diffCatalogs(base, next));
    expect(entry).toMatch(/## 2026-08-01/);
    expect(entry).toMatch(/\*\*Price\*\* `a` — output up 2 → 3/);
  });

  it('notices a provider being added, changed or dropped', () => {
    const added: PricingCatalog = {
      ...base,
      providers: [...base.providers, { id: 'openai', name: 'OpenAI', country: 'US' }],
    };
    expect(diffCatalogs(base, added).providers.map((c) => c.to)).toContain('added');

    const renamed: PricingCatalog = {
      ...base,
      providers: base.providers.map((p) => ({ ...p, name: `${p.name} Inc.` })),
    };
    expect(diffCatalogs(base, renamed).providers.map((c) => c.field)).toContain('name');

    const dropped: PricingCatalog = { ...base, providers: [base.providers[0]!] };
    expect(diffCatalogs(base, dropped).providers.map((c) => c.to)).toContain('removed');
  });

  it('turns a diff into feed items a subscriber can read', () => {
    const next: PricingCatalog = {
      ...base,
      models: [
        { ...base.models[0]!, pricing: { input: 1, output: 3 } },
        { ...base.models[0]!, id: 'b', displayName: 'Model B' },
      ],
    };
    const items = diffToFeedItems('2026-08-01', diffCatalogs(base, next));
    expect(items.map((i) => i.title)).toEqual(['New model: Model B', 'Model A: output increase']);
    expect(items[1]!.body).toMatch(/moved from 2 to 3/);

    const removedItems = diffToFeedItems('2026-08-01', diffCatalogs(base, { ...base, models: [] }));
    expect(removedItems[0]!.title).toBe('Removed: Model A');
  });

  it('describes a price cut as a cut and a rise as an increase', () => {
    const cheaper: PricingCatalog = {
      ...base,
      models: [{ ...base.models[0]!, pricing: { input: 1, output: 1 } }],
    };
    const entry = renderChangelogEntry('2026-08-01', diffCatalogs(base, cheaper));
    expect(entry).toMatch(/output down 2 → 1/);
    expect(diffToFeedItems('2026-08-01', diffCatalogs(base, cheaper))[0]!.title).toMatch(/cut/);
  });

  it('calls a value that appeared from nothing coverage, not a price change', () => {
    const withCache: PricingCatalog = {
      ...base,
      models: [{ ...base.models[0]!, pricing: { input: 1, output: 2, cachedInput: 0.1 } }],
    };
    const diff = diffCatalogs(base, withCache);
    const entry = renderChangelogEntry('2026-08-01', diff);

    expect(entry).toMatch(/\*\*Coverage\*\* `a` — cachedInput now tracked: — → 0\.1/);
    expect(entry).not.toMatch(/\*\*Price\*\*/);
    expect(entry).not.toMatch(/undefined/);

    // The distinction has to reach everything downstream of it: no feed item,
    // no `price_changed=true`, and no `lastChanged` stamp. This is the shape
    // of the defect that put "PRICES CHANGED 2026-08-06" on the results panel
    // when x.ai had not touched a rate.
    expect(diff.changed).toHaveLength(1);
    expect(diff.priceMoves).toHaveLength(0);
    expect(diff.hasPriceChange).toBe(false);
    expect(diffToFeedItems('2026-08-01', diff)).toHaveLength(0);
    expect(summarizeDiff(diff)).toBe('1 coverage');
  });

  it('calls a value that disappeared coverage too', () => {
    const withCache: PricingCatalog = {
      ...base,
      models: [{ ...base.models[0]!, pricing: { input: 1, output: 2, cachedInput: 0.1 } }],
    };
    const diff = diffCatalogs(withCache, base);
    expect(renderChangelogEntry('2026-08-01', diff)).toMatch(
      /\*\*Coverage\*\* `a` — cachedInput no longer published: 0\.1 → —/,
    );
    expect(diff.hasPriceChange).toBe(false);
  });

  it('lists a removal and a review change in the changelog', () => {
    const next: PricingCatalog = {
      ...base,
      models: [
        {
          ...base.models[0]!,
          id: 'c',
          provenance: {
            source: 'litellm',
            lastVerified: '2026-08-01',
            stale: true,
            needsReview: true,
            reviewNote: 'gone upstream',
          },
        },
      ],
    };
    const entry = renderChangelogEntry('2026-08-01', diffCatalogs(base, next));
    expect(entry).toMatch(/\*\*Removed\*\* `a`/);
    expect(summarizeDiff(diffCatalogs(base, next))).toMatch(/1 added, 1 removed/);
  });

  it('separates price changes from metadata in the changelog', () => {
    const next: PricingCatalog = {
      ...base,
      models: [{ ...base.models[0]!, contextWindow: 2000 }],
    };
    const diff = diffCatalogs(base, next);
    const entry = renderChangelogEntry('2026-08-01', diff);
    expect(entry).toMatch(/\*\*Metadata\*\* `a` — contextWindow: 1000 → 2000/);
    expect(diff.hasPriceChange).toBe(false);
  });
});
