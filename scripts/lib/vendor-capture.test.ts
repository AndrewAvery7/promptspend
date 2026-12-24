import { describe, expect, it } from 'vitest';
import { fromLiteLLM, makerOf, matchFamily, prettyName, type Allowlist } from './normalize';
import { mergeCatalog } from './merge';
import { holdLikelyDuplicates, versionlessName } from './capture-guard';
import { findNewVendors, findUnfedModels, renderEarlyWarning, squash } from './early-warning';
import type { StartLine } from './capture-rules';

/**
 * Vendor-wide capture (2026-12-02): one rule per vendor's own label, behind
 * the named families, so a model sold under a new product name is captured the
 * morning the feed carries it. A fixture allowlist, so these pin the mechanism;
 * allowlist.test.ts pins the real rules.
 */
const TOKENIZER = { kind: 'approx' as const, charsPerToken: 3.5, cjkCharsPerToken: 1.5 };

const ALLOWLIST: Allowlist = {
  providers: [
    { id: 'alibaba', name: 'Alibaba (Qwen)', country: 'CN' },
    { id: 'mistral', name: 'Mistral AI', country: 'FR' },
  ],
  globalExclude: ['-latest$'],
  families: [
    {
      id: 'alibaba-qwen',
      providerId: 'alibaba',
      include: ['^dashscope/qwen3\\.\\d+-max$'],
      stripPrefix: 'dashscope/',
      tokenizer: TOKENIZER,
      capabilities: { reasoning: true, vision: false },
    },
    {
      id: 'mistral',
      providerId: 'mistral',
      include: ['^mistral/mistral-medium-\\d(-\\d)?$'],
      stripPrefix: 'mistral/',
      tokenizer: TOKENIZER,
      capabilities: { reasoning: false, vision: true },
    },
  ],
  makerExclude: ['-(highspeed|priority)$', '(^|[-/.])(tts|image)([-.]|$)'],
  makers: [
    {
      providerId: 'alibaba',
      include: ['^dashscope/(qwen|qwq)\\d'],
      defaultsFrom: 'alibaba-qwen',
      stripPrefixes: ['dashscope/'],
      openrouter: ['qwen'],
    },
    {
      providerId: 'mistral',
      include: ['^mistral/(mistral|ministral)-'],
      defaultsFrom: 'mistral',
      stripPrefixes: ['mistral/'],
      openrouter: ['mistralai'],
    },
  ],
  startLine: new Set(['dashscope/qwen3-max', 'mistral/mistral-medium-2604']),
  ignore: ['^mistral/ministral-legacy'],
};

const row = (input: number, output: number, extra: Record<string, unknown> = {}) => ({
  mode: 'chat',
  input_cost_per_token: input / 1e6,
  output_cost_per_token: output / 1e6,
  ...extra,
});

describe('vendor-wide capture', () => {
  it('captures a model under a new product name through its vendor rule', () => {
    const family = matchFamily('dashscope/qwen4-max', ALLOWLIST);
    expect(family?.id).toBe('alibaba-auto');
    expect(family?.auto).toBe(true);
    expect(family?.providerId).toBe('alibaba');
    expect(family?.stripPrefix).toBe('dashscope/');
    expect(family?.tokenizer).toEqual(TOKENIZER);
  });

  it('lets a named family decide first, exactly as before', () => {
    expect(matchFamily('dashscope/qwen3.8-max', ALLOWLIST)?.id).toBe('alibaba-qwen');
    expect(matchFamily('dashscope/qwen3.8-max', ALLOWLIST)?.auto).toBeUndefined();
  });

  it('never captures a row that was decided at the start line', () => {
    expect(matchFamily('dashscope/qwen3-max', ALLOWLIST)).toBeNull();
    expect(matchFamily('mistral/mistral-medium-2604', ALLOWLIST)).toBeNull();
    // ...though the row still belongs to its vendor, which the gap report uses.
    expect(makerOf('dashscope/qwen3-max', ALLOWLIST)?.providerId).toBe('alibaba');
  });

  it('keeps shared noise, deliberate exclusions and other labs out', () => {
    for (const key of [
      'dashscope/qwen4-max-highspeed', // speed tier
      'dashscope/qwen4-image', // not chat
      'dashscope/qwen4-max-latest', // floating alias (globalExclude)
      'mistral/ministral-legacy-3b', // coverage-ignore
      'mistral/zai-glm-6', // another lab hosted by Mistral: not the vendor's label
      'dashscope/deepseek-v5', // another lab hosted by Alibaba
      'qwen4-max', // no vendor label at all
    ]) {
      expect(matchFamily(key, ALLOWLIST), key).toBeNull();
    }
  });

  it('is off when no start line is loaded, so fixture allowlists behave as before', () => {
    const withoutLine: Allowlist = { ...ALLOWLIST, startLine: undefined };
    expect(matchFamily('dashscope/qwen4-max', withoutLine)).toBeNull();
  });

  it("takes a captured row's capabilities from the feed and skips free rows", () => {
    const rates = fromLiteLLM(
      {
        'dashscope/qwen4-max': row(1.5, 4.5, { supports_reasoning: true, supports_vision: true }),
        'dashscope/qwen4-flash': row(0, 0),
        'dashscope/qwen3.8-max': row(2, 6, { supports_vision: true, supports_reasoning: true }),
      },
      ALLOWLIST,
    );
    expect(rates.map((rate) => rate.id)).toEqual(['dashscope-qwen3.8-max', 'dashscope-qwen4-max']);
    const auto = rates.find((rate) => rate.id === 'dashscope-qwen4-max');
    expect(auto?.auto).toBe(true);
    expect(auto?.capabilities).toEqual({ reasoning: true, vision: true });
    // A named family's row keeps the family's capabilities, as before.
    expect(rates.find((rate) => rate.id === 'dashscope-qwen3.8-max')?.capabilities).toBeUndefined();
  });

  it('publishes the captured row flagged for review, with the feed flags', () => {
    const generatedAt = new Date('2026-12-03T08:00:00Z');
    const first = mergeCatalog({
      litellm: fromLiteLLM({ 'dashscope/qwen3.8-max': row(2, 6) }, ALLOWLIST),
      openrouter: new Map(),
      allowlist: ALLOWLIST,
      overrides: [],
      generatedAt,
    }).catalog;
    const { catalog, review } = mergeCatalog({
      litellm: fromLiteLLM(
        {
          'dashscope/qwen3.8-max': row(2, 6),
          'dashscope/qwen4-max': row(1.5, 4.5, { supports_reasoning: true, supports_vision: true }),
        },
        ALLOWLIST,
      ),
      openrouter: new Map(),
      allowlist: ALLOWLIST,
      overrides: [],
      previous: first,
      generatedAt,
    });
    const added = catalog.models.find((model) => model.id === 'dashscope-qwen4-max');
    expect(added?.displayName).toBe('Qwen4 Max');
    expect(added?.capabilities).toEqual({ reasoning: true, vision: true });
    expect(added?.provenance.needsReview).toBe(true);
    expect(review.find((item) => item.id === 'dashscope-qwen4-max')?.reason).toMatch(/vendor's own label/);
  });
});

describe('prettyName for Bedrock ids', () => {
  it("drops Bedrock's API version, which is not part of the name", () => {
    expect(prettyName('amazon.nova-premier-v1:0', 'amazon.')).toBe('Nova Premier');
    expect(prettyName('global.amazon.ergo-1.0', 'global.amazon.')).toBe('Ergo 1.0');
  });
});

describe('the duplicate guard', () => {
  const previous = mergeCatalog({
    litellm: fromLiteLLM({ 'mistral/mistral-medium-3-5': row(1.5, 7.5) }, ALLOWLIST),
    openrouter: new Map(),
    allowlist: ALLOWLIST,
    overrides: [{ id: 'mistral-mistral-medium-3-5', displayName: 'Mistral Medium 3.5' }],
    generatedAt: new Date('2026-12-02T08:00:00Z'),
  }).catalog;
  const rules: Allowlist = { ...ALLOWLIST, startLine: new Set() };

  it('sets version numbers aside when comparing names', () => {
    expect(versionlessName('mistral/mistral-medium-2604')).toBe('mistral-medium');
    expect(versionlessName('Mistral Medium 3.5')).toBe('mistral-medium');
    expect(versionlessName('global.amazon.ergo-1.0')).toBe('ergo');
    expect(versionlessName('dashscope/qwen4-max')).toBe('qwen4-max');
  });

  it('holds a second name for a published model back', () => {
    const { kept, held } = holdLikelyDuplicates({
      rates: fromLiteLLM({ 'mistral/mistral-medium-2604': row(1.5, 7.5) }, rules),
      previous,
      decided: new Set(),
    });
    expect(kept).toEqual([]);
    expect(held).toEqual([
      {
        id: 'mistral-mistral-medium-2604',
        sourceKey: 'mistral/mistral-medium-2604',
        inputPerMillion: 1.5,
        outputPerMillion: 7.5,
        likelyDuplicateOf: 'mistral-mistral-medium-3-5',
      },
    ]);
  });

  it('lets through a new version at a new price, a decided id, and anything a named family matched', () => {
    const rates = fromLiteLLM(
      {
        'mistral/mistral-medium-2701': row(2, 8), // same name, new price: a new model
        'mistral/mistral-small-2603': row(0.15, 0.6),
      },
      rules,
    );
    expect(holdLikelyDuplicates({ rates, previous, decided: new Set() }).held).toEqual([]);
    const twin = fromLiteLLM({ 'mistral/mistral-medium-2604': row(1.5, 7.5) }, rules);
    expect(
      holdLikelyDuplicates({ rates: twin, previous, decided: new Set(['mistral-mistral-medium-2604']) }).held,
    ).toEqual([]);
    const named = fromLiteLLM({ 'mistral/mistral-medium-4': row(1.5, 7.5) }, rules);
    expect(holdLikelyDuplicates({ rates: named, previous, decided: new Set() }).held).toEqual([]);
  });
});

describe('the early warning', () => {
  const startLine: StartLine = {
    date: '2026-12-02',
    feedKeys: [],
    openrouterModels: ['qwen/qwen3.8-max'],
    openrouterVendors: ['qwen', 'mistralai', 'somelab'],
  };
  const published = [{ id: 'dashscope-qwen3.8-max', displayName: 'Qwen 3.8 Max' }];

  it('names a model a tracked vendor sells that the feed does not carry yet', () => {
    const unfed = findUnfedModels({
      openrouterIds: [
        'qwen/qwen3.8-max', // on the start line
        'qwen/qwen5-max', // new, and not in the feed: named
        'qwen/qwen5-max:free', // a variant of the same model: named once
        'qwen/qwen5-flash', // new, but the feed has it: the sync's business
        '~qwen/qwen-latest', // a floating pointer, not a model
        'somelab/model-1', // not a tracked vendor
      ],
      startLine,
      allowlist: ALLOWLIST,
      published,
      feedKeys: ['dashscope/qwen5-flash'],
    });
    expect(unfed).toEqual([{ openrouterId: 'qwen/qwen5-max', providerId: 'alibaba' }]);
  });

  it('stops naming a model with a recorded decision, and only that model', () => {
    const unfed = findUnfedModels({
      openrouterIds: ['qwen/qwen5-max', 'qwen/qwen5-max:free', 'qwen/qwen5-max-pro'],
      startLine,
      allowlist: ALLOWLIST,
      published,
      feedKeys: [],
      ignore: [{ openrouterId: '^qwen/qwen5-max$', reason: 'fixture' }],
    });
    expect(unfed).toEqual([{ openrouterId: 'qwen/qwen5-max-pro', providerId: 'alibaba' }]);
  });

  it('names a company that was not listed on the start date', () => {
    const vendors = findNewVendors({
      openrouterIds: ['somelab/model-1', 'newlab/model-1', 'mistralai/mistral-small-5', '~other/x-latest'],
      startLine,
      allowlist: ALLOWLIST,
    });
    expect(vendors).toEqual(['newlab']);
  });

  it('stops naming a company whose models all have a recorded decision, until it lists another', () => {
    const args = {
      startLine,
      allowlist: ALLOWLIST,
      ignore: [{ openrouterId: '^newlab/model-1$', reason: 'fixture' }],
    };
    expect(findNewVendors({ ...args, openrouterIds: ['newlab/model-1', 'newlab/model-1:free'] })).toEqual([]);
    expect(findNewVendors({ ...args, openrouterIds: ['newlab/model-1', 'newlab/model-2'] })).toEqual([
      'newlab',
    ]);
  });

  it('writes only the sections that have something in them', () => {
    expect(renderEarlyWarning({ unfed: [], vendors: [], held: [] })).toBe('');
    const text = renderEarlyWarning({ unfed: [], vendors: ['newlab'], held: [] });
    expect(text).toContain('Companies PromptSpend does not track yet');
    expect(text).toContain('`newlab`');
    expect(text).not.toContain('not in the price feed yet');
  });

  it('compares ids by their letters and digits, ignoring a variant suffix', () => {
    expect(squash('qwen/qwen5-max:free')).toBe('qwen5max');
    expect(squash('Qwen 3.8 Max')).toBe('qwen38max');
  });
});
