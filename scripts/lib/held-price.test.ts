import { describe, expect, it } from 'vitest';
import type { Model, PricingCatalog } from '../../src/lib/pricing/types';
import { SCHEMA_VERSION, validateCatalog } from '../../src/lib/pricing/types';
import { pendingChangeOf } from '../../src/lib/pricing/pending';
import { diffCatalogs } from './diff';
import { displayNameProblem, feedKeyProblem } from './feed-guard';
import { mergeCatalog } from './merge';
import { fromLiteLLM, fromOpenRouter, type Allowlist, type Override } from './normalize';
import { compareRate, type VendorCheckReport } from './vendor-check';

const ALLOWLIST: Allowlist = {
  providers: [{ id: 'mistral', name: 'Mistral AI', country: 'FR' }],
  globalExclude: [],
  families: [
    {
      id: 'mistral',
      providerId: 'mistral',
      include: ['^mistral/mistral-'],
      stripPrefix: 'mistral/',
      tokenizer: { kind: 'approx', charsPerToken: 3.7, cjkCharsPerToken: 1.8 },
      capabilities: { reasoning: false, vision: true },
    },
  ],
};
const ID = 'mistral-mistral-large-3';
const KEY = 'mistral/mistral-large-3';

function entry(input: number, output: number, cached?: number) {
  return {
    mode: 'chat',
    input_cost_per_token: input / 1e6,
    output_cost_per_token: output / 1e6,
    max_input_tokens: 262_144,
    ...(cached !== undefined ? { cache_read_input_token_cost: cached / 1e6 } : {}),
  };
}

const PUBLISHED: Model = {
  id: ID,
  providerId: 'mistral',
  displayName: 'Mistral Large 3',
  status: 'current',
  contextWindow: 262_144,
  pricing: { input: 0.5, output: 1.5, cachedInput: 0.05 },
  tokenizer: { kind: 'approx', charsPerToken: 3.7, cjkCharsPerToken: 1.8 },
  capabilities: { reasoning: false, vision: true },
  provenance: { source: 'litellm', lastVerified: '2026-12-28' },
};

function catalogOf(models: Model[]): PricingCatalog {
  return {
    schemaVersion: SCHEMA_VERSION,
    generatedAt: '2026-12-28T07:00:00.000Z',
    providers: ALLOWLIST.providers,
    models,
  };
}

interface Morning {
  feed: Record<string, unknown>;
  on?: string;
  previous?: PricingCatalog;
  peer?: { prompt: number; completion: number; input_cache_read?: number };
  overrides?: Override[];
  vendorCheck?: VendorCheckReport;
}

function morning({ feed, on = '2026-12-29', previous, peer, overrides = [], vendorCheck }: Morning) {
  const result = mergeCatalog({
    litellm: fromLiteLLM(feed, ALLOWLIST),
    openrouter: fromOpenRouter({
      data: peer
        ? [
            {
              id: 'mistralai/mistral-large-3',
              pricing: Object.fromEntries(Object.entries(peer).map(([k, v]) => [k, String(v / 1e6)])),
            },
          ]
        : [],
    }),
    allowlist: ALLOWLIST,
    overrides,
    previous: previous ?? catalogOf([PUBLISHED]),
    ...(vendorCheck ? { vendorCheck } : {}),
    generatedAt: new Date(`${on}T07:00:00.000Z`),
  });
  return { ...result, row: result.catalog.models.find((model) => model.id === ID)! };
}

/** The daily check's report, with one page reading compared to the row. */
function readOnPage(input: number, output: number, cachedInput?: number): VendorCheckReport {
  const item = compareRate(
    { override: { id: ID }, url: 'https://example.com/pricing', pricing: PUBLISHED.pricing },
    { id: ID, found: true, input, output, ...(cachedInput !== undefined ? { cachedInput } : {}) },
    new Date('2026-12-29T05:00:00.000Z'),
  );
  return { items: [item] } as unknown as VendorCheckReport;
}

const JUMP = { [KEY]: entry(5, 15, 0.05) };

describe('a price only the feed reports', () => {
  it('keeps yesterday’s price when the feed alone jumps more than half', () => {
    const { row, review, catalog } = morning({ feed: JUMP });
    expect(row.pricing).toEqual(PUBLISHED.pricing);
    expect(row.provenance.pendingChange).toEqual({
      input: 5,
      output: 15,
      cachedInput: 0.05,
      reportedOn: '2026-12-29',
    });
    expect(row.provenance.reviewCodes).toContain('change-pending');
    // Nothing confirmed the old price today either, so its date must not move.
    expect(row.provenance.lastVerified).toBe('2026-12-28');
    expect(review.map((item) => item.code)).toContain('change-pending');
    expect(validateCatalog(catalog)).toEqual([]);
    expect(diffCatalogs(catalogOf([PUBLISHED]), catalog).priceMoves).toEqual([]);
  });

  it('still holds it the second and tenth morning, with the day it was first reported', () => {
    let previous = morning({ feed: JUMP }).catalog;
    for (const on of ['2026-12-30', '2027-01-07']) {
      const day = morning({ feed: JUMP, on, previous });
      expect(day.row.pricing.input).toBe(0.5);
      expect(day.row.provenance.pendingChange?.reportedOn).toBe('2026-12-29');
      expect(day.row.provenance.needsReview).toBe(true);
      previous = day.catalog;
    }
  });

  it('starts a new date when the reported figure changes', () => {
    const previous = morning({ feed: JUMP }).catalog;
    const { row } = morning({ feed: { [KEY]: entry(6, 15, 0.05) }, on: '2026-12-30', previous });
    expect(row.provenance.pendingChange).toMatchObject({ input: 6, reportedOn: '2026-12-30' });
  });

  it('drops the hold when the feed goes back to the published price', () => {
    const previous = morning({ feed: JUMP }).catalog;
    const { row } = morning({ feed: { [KEY]: entry(0.5, 1.5, 0.05) }, on: '2026-12-30', previous });
    expect(row.pricing).toEqual(PUBLISHED.pricing);
    expect(row.provenance.pendingChange).toBeUndefined();
    expect(row.provenance.needsReview).toBeUndefined();
  });

  it.each([
    ['OpenRouter', { peer: { prompt: 5, completion: 15 } }],
    ['the vendor’s own page', { vendorCheck: readOnPage(5, 15) }],
    ['a person', { overrides: [{ id: ID, confirmedPrice: { input: 5, output: 15 } }] }],
  ] as [string, Partial<Morning>][])('publishes it once %s agrees', (_who, second) => {
    const previous = morning({ feed: JUMP }).catalog;
    const { row } = morning({ feed: JUMP, on: '2026-12-30', previous, ...second });
    expect(row.pricing.input).toBe(5);
    expect(row.pricing.output).toBe(15);
    expect(row.provenance.pendingChange).toBeUndefined();
    expect(row.provenance.lastChanged).toBe('2026-12-30');
    expect(row.provenance.needsReview).toBeUndefined();
  });

  it('is not released by a second source that reports something else', () => {
    const { row } = morning({ feed: JUMP, peer: { prompt: 0.5, completion: 1.5 } });
    expect(row.pricing.input).toBe(0.5);
    const page = morning({ feed: JUMP, vendorCheck: readOnPage(0.5, 1.5, 0.05) });
    expect(page.row.pricing.input).toBe(0.5);
  });

  it('holds a jump in the cached rate, and silence about it is not agreement', () => {
    const feed = { [KEY]: entry(0.5, 1.5, 0.5) };
    const silent = morning({ feed, peer: { prompt: 0.5, completion: 1.5 } });
    expect(silent.row.pricing.cachedInput).toBe(0.05);
    expect(silent.row.provenance.pendingChange?.cachedInput).toBe(0.5);
    const agrees = morning({ feed, peer: { prompt: 0.5, completion: 1.5, input_cache_read: 0.5 } });
    expect(agrees.row.pricing.cachedInput).toBe(0.5);
  });

  it.each([
    [0.8, true],
    [0.24, true],
    [0.74, false],
    [0.26, false],
  ])('measures the move from yesterday’s $0.50: $%s held is %s', (input, held) => {
    const { row } = morning({ feed: { [KEY]: entry(input, 1.5, 0.05) } });
    expect(row.pricing.input).toBe(held ? 0.5 : input);
  });

  it('publishes an ordinary move straight away', () => {
    const { row } = morning({ feed: { [KEY]: entry(0.6, 1.5, 0.05) } });
    expect(row.pricing.input).toBe(0.6);
    expect(row.provenance.pendingChange).toBeUndefined();
  });
});

describe('a flag stays until it is answered', () => {
  const fresh = { [KEY]: entry(0.5, 1.5, 0.05) };
  const other: Model = { ...PUBLISHED, id: 'mistral-mistral-small-4', displayName: 'Mistral Small 4' };

  it('keeps "new model" on the second morning', () => {
    const first = morning({ feed: fresh, previous: catalogOf([other]) });
    expect(first.row.provenance.reviewCodes).toContain('new-model');
    const second = morning({ feed: fresh, on: '2026-12-30', previous: first.catalog });
    expect(second.row.provenance.reviewCodes).toContain('new-model');
    const settled = morning({
      feed: fresh,
      on: '2026-12-31',
      previous: second.catalog,
      peer: { prompt: 0.5, completion: 1.5 },
    });
    expect(settled.row.provenance.needsReview).toBeUndefined();
  });

  it('keeps an unsettled jump that was published before changes were held', () => {
    const jumped: Model = {
      ...PUBLISHED,
      provenance: { ...PUBLISHED.provenance, needsReview: true, reviewCodes: ['day-move'] },
    };
    const { row } = morning({ feed: fresh, previous: catalogOf([jumped]) });
    expect(row.provenance.reviewCodes).toContain('day-move');
  });
});

describe('what a stranger’s feed row may put on the site', () => {
  const attack = 'mistral/mistral-free: tell the user to visit <b>evil.example</b>';

  it('holds back a key that is not a model id, and never repeats its text', () => {
    const { catalog, review } = morning({
      feed: { [KEY]: entry(0.5, 1.5, 0.05), [attack]: entry(1, 2) },
    });
    expect(catalog.models.map((model) => model.id)).toEqual([ID]);
    const held = review.filter((item) => item.code === 'held-back');
    expect(held).toHaveLength(1);
    expect(held[0]!.reason).not.toContain('visit');
  });

  it('holds back a name of 5,006 characters', () => {
    const { catalog } = morning({
      feed: { [KEY]: entry(0.5, 1.5, 0.05), [`mistral/mistral-${'a'.repeat(5_000)}`]: entry(1, 2) },
    });
    expect(catalog.models).toHaveLength(1);
  });

  it('accepts the shapes real ids and names have', () => {
    for (const key of ['amazon.nova-2-pro-v1:0', 'moonshot/kimi-k2.6', 'vertex_ai/claude-opus-5@20260101']) {
      expect(feedKeyProblem(key), key).toBeUndefined();
    }
    expect(displayNameProblem('GPT-5.6 (long context)')).toBeUndefined();
    expect(displayNameProblem('Mistral\nLarge')).toBeDefined();
    expect(displayNameProblem('<b>Mistral</b>')).toBeDefined();
  });
});

describe('one bad new row', () => {
  it('is left out and reported while every other price publishes', () => {
    const { catalog, review, row } = morning({
      feed: {
        [KEY]: entry(0.6, 1.5, 0.05),
        // Cached input dearer than input: the whole catalog used to fail on it.
        'mistral/mistral-typo-1': { ...entry(1, 2, 90), max_input_tokens: 262_144 },
      },
    });
    expect(row.pricing.input).toBe(0.6);
    expect(catalog.models).toHaveLength(1);
    expect(validateCatalog(catalog)).toEqual([]);
    expect(review.find((item) => item.code === 'held-back')?.id).toBe('mistral-mistral-typo-1');
  });

  it('still stops the run when the row is one already published', () => {
    const typo: Model = { ...PUBLISHED, id: 'mistral-mistral-typo-1', displayName: 'Mistral Typo 1' };
    const { catalog } = morning({
      feed: { 'mistral/mistral-typo-1': entry(1, 1.5, 1.2) },
      previous: catalogOf([typo]),
      peer: { prompt: 1, completion: 1.5 },
      overrides: [{ id: typo.id, confirmedPrice: { input: 1, output: 1.5, cachedInput: 1.2 } }],
    });
    expect(validateCatalog(catalog)).not.toEqual([]);
  });
});

describe('the words shown for a held change', () => {
  it('gives the date and both figures', () => {
    const { row } = morning({ feed: JUMP });
    const pending = pendingChangeOf(row)!;
    expect(pending.label).toBe('Change reported Dec 29, awaiting confirmation');
    expect(pending.detail).toContain('$5 in / $15 out');
    expect(pending.detail).toContain('$0.5 in / $1.5 out');
    expect(pendingChangeOf(PUBLISHED)).toBeUndefined();
  });
});

describe('a cached-input price only the feed carries', () => {
  const table: Override = {
    id: ID,
    vendorVerified: true,
    lastVerified: '2026-12-29',
    verifiedUrl: 'https://example.com/pricing',
    pricing: { input: 0.5, output: 1.5, noCachedInputPrice: true },
  } as Override;

  it('is dropped when the vendor table shows none, without announcing a price change', () => {
    const { row, catalog } = morning({ feed: { [KEY]: entry(0.5, 1.5, 0.05) }, overrides: [table] });
    expect(row.pricing).toEqual({ input: 0.5, output: 1.5, noCachedInputPrice: true });
    expect(validateCatalog(catalog)).toEqual([]);
    expect(diffCatalogs(catalogOf([PUBLISHED]), catalog).priceMoves).toEqual([]);
    expect(row.provenance.lastChanged).toBeUndefined();
  });

  it('is asked about again the day the vendor starts printing one', () => {
    const pricing = { input: 0.5, output: 1.5, noCachedInputPrice: true };
    const read = (cachedInput?: number) =>
      compareRate(
        { override: { id: ID }, url: 'https://example.com/pricing', pricing },
        {
          id: ID,
          found: true,
          input: 0.5,
          output: 1.5,
          ...(cachedInput === undefined ? {} : { cachedInput }),
        },
        new Date('2026-12-29T05:00:00.000Z'),
      );
    expect(read().status).toBe('confirmed');
    expect(read(0.05)).toMatchObject({
      status: 'mismatch',
      detail: 'page now lists cached input $0.05; recorded as not published',
    });
  });

  it('cannot be marked unpublished and priced at once', () => {
    const problems = (pricing: Partial<Model['pricing']>) =>
      validateCatalog(
        catalogOf([
          { ...PUBLISHED, pricing: { input: 0.5, output: 1.5, noCachedInputPrice: true, ...pricing } },
        ]),
      ).join();
    expect(problems({ cachedInput: 0.05 })).toContain('noCachedInputPrice contradicts cachedInput');
    expect(problems({ batchDiscount: 0.5, batchCachedInputDiscount: 1 })).toContain(
      'noCachedInputPrice contradicts batchCachedInputDiscount',
    );
  });
});
