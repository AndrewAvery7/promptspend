import { describe, expect, it } from 'vitest';
import { buildOutboundChanges, type OutboundChange } from './notify';
import { heldPromotions, type CatalogVersion, type Holds, type Sighting } from './promotion-end';
import { SCHEMA_VERSION, type Model, type PricingCatalog } from '../../src/lib/pricing/types';
import type { VendorCheckItem } from './vendor-check';

/**
 * The morning of December 28, 2026, and what could have come after it.
 *
 * The sale price of SubQ Savant 1.4 ran "until December 27". That night the
 * price sync removed it, flagging the row because the vendor's page still showed
 * it; two hours later the vendor's extension to January 3 was recorded.
 */
const ID = 'subq-savant-1.4';
const SALE = { input: 1, output: 4, until: '2026-12-27' };
const STANDARD = { input: 2, output: 8 };

function catalog(intro?: typeof SALE, changes: Partial<Model> = {}): PricingCatalog {
  const { provenance, ...rest } = changes;
  return {
    schemaVersion: SCHEMA_VERSION,
    generatedAt: '2026-12-28T07:22:00.000Z',
    providers: [{ id: 'subq', name: 'SubQ', country: 'US' }],
    models: [
      {
        id: ID,
        providerId: 'subq',
        displayName: 'SubQ Savant 1.4',
        status: 'current',
        contextWindow: 400_000,
        pricing: { ...STANDARD, ...(intro ? { intro } : {}) },
        tokenizer: { kind: 'tiktoken', encoding: 'o200k_base' },
        capabilities: { reasoning: true, vision: true },
        provenance: { source: 'vendor', lastVerified: '2026-12-01', ...provenance },
        ...rest,
      } as Model,
    ],
  };
}
const flagged = { provenance: { needsReview: true } } as Partial<Model>;

/** One published version, or one run: a moment, a catalog and what the page said. */
interface Step {
  at: string;
  catalog: PricingCatalog;
  page?: Partial<VendorCheckItem> & { read?: string };
}
const sighting = ({ at, catalog: seen, page }: Step): Sighting => {
  const { read = at, ...item } = page ?? {};
  return {
    at: new Date(at),
    catalog: seen,
    ...(page
      ? {
          reading: {
            checkedAt: read,
            items: [{ id: ID, url: 'https://example.test/', status: 'confirmed', detail: '', ...item }],
          },
        }
      : {}),
  };
};

/**
 * Play the steps as runs, each measured from the one before, as the workflow
 * does. Returns what every run after the first one announces.
 */
function play(...steps: Step[]): { changes: OutboundChange[]; holds: Holds }[] {
  const history = (upTo: number): CatalogVersion[] =>
    steps
      .slice(0, upTo + 1)
      .filter((step, index) => index === 0 || step.catalog !== steps[index - 1]!.catalog)
      .map((step) => ({ at: new Date(step.at), catalog: step.catalog }))
      .reverse();
  return steps.slice(1).map((step, index) => {
    const before = steps[index]!;
    const holds = heldPromotions(
      { ...sighting(before), history: history(index) },
      { ...sighting(step), history: history(index + 1) },
      () => steps.slice(0, index + 1).map(sighting),
    );
    const times = { before: new Date(before.at), after: new Date(step.at) };
    return { changes: buildOutboundChanges(before.catalog, step.catalog, times, holds), holds };
  });
}
const events = (runs: ReturnType<typeof play>) =>
  runs.map((run) => run.changes.map((change) => change.promotion?.event ?? change.kind));

const onSale = catalog(SALE);
const lapsed = catalog();
const lapsedFlagged = catalog(undefined, flagged);
const extended = catalog({ ...SALE, until: '2027-01-03' });

describe('the end of a promotion', () => {
  it('is not announced from the date while the row is flagged, and an extension reads as one', () => {
    const runs = play(
      { at: '2026-12-27T07:22:00Z', catalog: onSale },
      { at: '2026-12-28T07:22:00Z', catalog: lapsedFlagged, page: { status: 'mismatch' } },
      { at: '2026-12-28T13:17:00Z', catalog: lapsedFlagged, page: { status: 'mismatch' } },
      { at: '2026-12-28T15:46:00Z', catalog: extended },
    );
    expect(events(runs)).toEqual([[], [], ['extended']]);
    expect(runs[2]!.changes[0]!.promotion).toMatchObject({ until: '2027-01-03' });
  });

  it('waits for 12:00 UTC on the day after, then is announced once', () => {
    const page = { page: STANDARD, read: '2026-12-28T07:20:00Z' };
    const runs = play(
      { at: '2026-12-27T07:22:00Z', catalog: onSale },
      { at: '2026-12-28T07:22:00Z', catalog: lapsed, page },
      { at: '2026-12-28T11:59:00Z', catalog: lapsed, page },
      { at: '2026-12-28T13:17:00Z', catalog: lapsed, page },
      { at: '2026-12-29T07:22:00Z', catalog: lapsed, page },
    );
    expect(events(runs)).toEqual([[], [], ['ended'], []]);
    expect(runs[2]!.changes[0]).toMatchObject({
      before: { input: 1, output: 4 },
      after: STANDARD,
      promotion: { event: 'ended', until: '2026-12-27', checkedOn: '2026-12-28' },
    });
  });

  it.each([
    ['says so', { pagePromo: true as const, page: STANDARD }],
    ['shows its price as the price', { page: { input: 1, output: 4 } }],
  ])('waits while the vendor’s page still %s', (_, page) => {
    const runs = play(
      { at: '2026-12-27T07:22:00Z', catalog: onSale },
      { at: '2026-12-28T13:17:00Z', catalog: lapsed, page },
      { at: '2026-12-29T13:17:00Z', catalog: lapsed, page: { page: STANDARD } },
    );
    expect(events(runs)).toEqual([[], ['ended']]);
    expect(runs[0]!.holds.waiting).toEqual([
      expect.objectContaining({ modelId: ID, reason: expect.stringContaining('still shows') }),
    ]);
  });

  it('waits for a reading made after the end, when there is a page to read', () => {
    const old = { page: STANDARD, read: '2026-12-27T07:20:00Z' };
    const runs = play(
      { at: '2026-12-27T07:22:00Z', catalog: onSale },
      { at: '2026-12-28T13:17:00Z', catalog: lapsed, page: old },
    );
    expect(events(runs)).toEqual([[]]);
  });

  it('goes by the date for a row no page is read for, and does not claim a check', () => {
    const [run] = play(
      { at: '2026-12-27T07:22:00Z', catalog: onSale },
      { at: '2026-12-28T13:17:00Z', catalog: onSale },
    );
    expect(run!.changes[0]!.promotion).toEqual({ event: 'ended', until: '2026-12-27' });
  });

  it('gives a page that could not be read one more day, then claims no check', () => {
    const page = { status: 'unconfirmed' as const };
    const runs = play(
      { at: '2026-12-27T07:22:00Z', catalog: onSale },
      { at: '2026-12-28T13:17:00Z', catalog: lapsed, page },
      { at: '2026-12-29T13:17:00Z', catalog: lapsed, page },
    );
    expect(events(runs)).toEqual([[], ['ended']]);
    expect(runs[1]!.changes[0]!.promotion).not.toHaveProperty('checkedOn');
  });

  it('stays told: a flag raised later does not bring it back', () => {
    const page = { page: STANDARD };
    const runs = play(
      { at: '2026-12-27T07:22:00Z', catalog: onSale },
      { at: '2026-12-28T13:17:00Z', catalog: lapsed, page },
      { at: '2026-12-30T07:22:00Z', catalog: lapsedFlagged, page },
      { at: '2026-12-31T07:22:00Z', catalog: lapsed, page },
      { at: '2027-01-02T07:22:00Z', catalog: catalog({ ...SALE, until: '2027-01-20' }), page },
    );
    expect(events(runs)).toEqual([['ended'], [], [], ['started']]);
  });

  it('is dropped without a word when it is never settled', () => {
    const runs = play(
      { at: '2026-12-27T07:22:00Z', catalog: onSale },
      { at: '2027-01-11T07:22:00Z', catalog: lapsedFlagged },
      { at: '2027-01-12T07:22:00Z', catalog: lapsedFlagged },
      { at: '2027-01-13T07:22:00Z', catalog: lapsed },
    );
    expect(events(runs)).toEqual([[], [], []]);
    expect(runs[1]!.holds.waiting[0]!.reason).toContain('never settled');
  });

  it('gives way to a new standard price, which is news of its own', () => {
    const runs = play(
      { at: '2026-12-27T07:22:00Z', catalog: onSale },
      { at: '2026-12-28T07:22:00Z', catalog: lapsedFlagged },
      { at: '2026-12-28T09:00:00Z', catalog: catalog(undefined, { pricing: { input: 3, output: 9 } }) },
    );
    expect(events(runs)[0]).toEqual([]);
    expect(runs[1]!.changes[0]).toMatchObject({ kind: 'price', after: { input: 3, output: 9 } });
  });

  it('announces a sale withdrawn early at once, unless the page still shows it', () => {
    const early = (page?: Step['page']) =>
      events(
        play(
          { at: '2026-12-20T07:22:00Z', catalog: onSale },
          { at: '2026-12-22T07:22:00Z', catalog: lapsed, page },
        ),
      );
    expect(early({ page: STANDARD })).toEqual([['ended']]);
    expect(early({ pagePromo: true })).toEqual([[]]);
  });

  it('says nothing about a model that has been withdrawn', () => {
    const gone = catalog(SALE, { status: 'deprecated' });
    expect(
      events(
        play({ at: '2026-12-27T07:22:00Z', catalog: gone }, { at: '2026-12-28T13:17:00Z', catalog: gone }),
      ),
    ).toEqual([[]]);
  });
});
