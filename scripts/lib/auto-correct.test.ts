import { describe, expect, it } from 'vitest';
import type { PriceEvidence } from '../../src/lib/pricing/evidence';
import { autoCorrect, correctionLines } from './auto-correct';
import type { Override, RawRate } from './normalize';
import { compareRate, type PageRate, type VendorCheckReport } from './vendor-check';

const DAY = '2026-12-29';
const ID = 'mistral-mistral-large-4';

/** The real case: we held $1.36/$4.18 for eight days after both sources said $0.70/$2.10. */
const HELD: Override = {
  id: ID,
  vendorVerified: true,
  verifiedUrl: 'https://vendor.example/pricing',
  lastVerified: '2026-12-20',
  pricing: { input: 1.36, output: 4.18 },
};

function run(
  change: {
    override?: Partial<Override>;
    page?: Partial<PageRate>;
    feed?: Partial<RawRate>;
    proved?: { field: string; value: number; verifiedOn?: string }[];
    /** The new figures were not found beside the model's name in plain code. */
    unproved?: true;
  } = {},
) {
  const override: Override = { ...HELD, ...change.override };
  const page: PageRate = { id: ID, found: true, input: 0.7, output: 2.1, ...change.page };
  const item = compareRate(
    {
      override,
      url: 'https://vendor.example/pricing',
      pricing: override.pricing as { input: number; output: number },
    },
    page,
    new Date(`${DAY}T05:00:00Z`),
  );
  const line = (field: string, value: number) => ({
    field,
    value,
    verifiedOn: DAY,
    url: '',
    line: 'as printed',
  });
  const proof = Object.entries(item.page ?? {}).map(([field, value]) => line(field, value));
  return autoCorrect({
    overrides: [override],
    litellm: [
      {
        id: ID,
        sourceKey: ID,
        providerId: 'mistral',
        inputPerMillion: 0.7,
        outputPerMillion: 2.1,
        ...change.feed,
      },
    ],
    vendorCheck: {
      schemaVersion: 1,
      checkedAt: `${DAY}T05:00:00Z`,
      extractionModel: 'test',
      pages: [],
      items: [change.unproved ? item : { ...item, proof }],
      confirmed: 0,
      mismatched: 1,
      unconfirmed: 0,
    } satisfies VendorCheckReport,
    evidence: {
      schemaVersion: 1,
      checkedAt: `${DAY}T05:00:00Z`,
      models: {
        [ID]: (change.proved ?? []).map((entry) => ({ verifiedOn: DAY, url: '', line: '', ...entry })),
      },
    } satisfies PriceEvidence,
    isoDate: DAY,
  });
}

describe('correcting our record when the page and the feed agree', () => {
  it('takes the figure both print, dates it today and settles the disagreement', () => {
    const result = run();
    expect(result.overrides[0]).toMatchObject({ pricing: { input: 0.7, output: 2.1 }, lastVerified: DAY });
    expect(result.corrections).toEqual([
      {
        id: ID,
        from: { input: 1.36, output: 4.18 },
        to: { input: 0.7, output: 2.1 },
        url: 'https://vendor.example/pricing',
      },
    ]);
    expect(result.vendorCheck).toMatchObject({ confirmed: 1, mismatched: 0 });
    expect(result.vendorCheck!.items[0]!.detail).toContain('corrected automatically, two sources');
    expect(result.evidence!.models[ID]!.map((entry) => [entry.field, entry.value])).toEqual([
      ['input', 0.7],
      ['output', 2.1],
    ]);
    expect(correctionLines(result.corrections)).toBe(
      `- **Corrected** \`${ID}\` — $1.36/$4.18 → $0.7/$2.1, corrected automatically, two sources: ` +
        "the vendor's page (https://vendor.example/pricing) and the price feed\n",
    );
  });

  it('corrects a cached rate when both sources print it', () => {
    const result = run({
      override: { pricing: { input: 0.7, output: 2.1, cachedInput: 0.1 } },
      page: { cachedInput: 0.07 },
      feed: { cachedInputPerMillion: 0.07 },
    });
    expect(result.overrides[0]!.pricing!.cachedInput).toBe(0.07);
  });

  it.each([
    ['the feed says something else', { feed: { inputPerMillion: 0.8 } }],
    [
      'the feed is silent on a cached rate we publish',
      {
        override: { pricing: { input: 1.36, output: 4.18, cachedInput: 0.1 } },
        page: { cachedInput: 0.07 },
      },
    ],
    ['only the AI reading saw the new figure', { unproved: true }],
    ['the move is more than half', { page: { input: 0.5 }, feed: { inputPerMillion: 0.5 } }],
    [
      'the page shows a promotion',
      {
        page: { promo: { input: 0.7, output: 2.1 }, input: 0.8, output: 2.4 },
        feed: { inputPerMillion: 0.8, outputPerMillion: 2.4 },
      },
    ],
    ['we hold a promotion', { override: { openPromo: { input: 0.3, output: 1 } } }],
    [
      'another stored figure is no longer on the page',
      {
        override: { pricing: { input: 1.36, output: 4.18, cacheWrite: 1.7 } },
      },
    ],
    [
      'that figure was last seen on an earlier day',
      {
        override: { pricing: { input: 1.36, output: 4.18, cacheWrite: 1.7 } },
        proved: [{ field: 'cacheWrite', value: 1.7, verifiedOn: '2026-12-28' }],
      },
    ],
  ] as [string, Parameters<typeof run>[0]][])('leaves it to a person when %s', (_why, change) => {
    const result = run(change);
    expect(result.corrections).toEqual([]);
    expect(result.overrides[0]!.lastVerified).toBe('2026-12-20');
    expect(result.vendorCheck!.mismatched).toBe(1);
  });

  it('goes ahead when every other stored figure is still printed today', () => {
    const result = run({
      override: { pricing: { input: 1.36, output: 4.18, cacheWrite: 1.7 } },
      proved: [{ field: 'cacheWrite', value: 1.7 }],
    });
    expect(result.corrections).toHaveLength(1);
    expect(result.overrides[0]!.pricing).toEqual({ input: 0.7, output: 2.1, cacheWrite: 1.7 });
  });
});
