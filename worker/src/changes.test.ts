import { describe, expect, it } from 'vitest';
import {
  changedModelIds,
  describeChange,
  describeWeek,
  formatDay,
  formatDollars,
  formatRate,
  headlineFor,
  narrowTo,
  percentChange,
  summariseChangeSet,
  summariseWeek,
  titleFor,
  validateChangeSet,
  type ChangeSet,
  type PriceChange,
} from './changes';

const priceChange = (overrides: Partial<PriceChange> = {}): PriceChange => ({
  modelId: 'gpt-5.6-sol',
  displayName: 'GPT-5.6 Sol',
  provider: 'OpenAI',
  kind: 'price',
  before: { input: 5, output: 30 },
  after: { input: 4, output: 24 },
  ...overrides,
});

const set = (changes: PriceChange[]): ChangeSet => ({
  eventId: 'catalog-abc12345',
  generatedAt: '2026-08-02T06:00:00.000Z',
  changes,
});

describe('validation', () => {
  it('accepts a well-formed change set', () => {
    expect(validateChangeSet(set([priceChange()]))).toEqual([]);
  });

  it.each([
    ['not an object', 'nope'],
    ['a short event id', { ...set([priceChange()]), eventId: 'abc' }],
    ['a bad timestamp', { ...set([priceChange()]), generatedAt: 'yesterday' }],
    ['no changes', set([])],
  ])('rejects %s', (_label, payload) => {
    expect(validateChangeSet(payload).length).toBeGreaterThan(0);
  });

  it('insists a price change carries both sides of the move', () => {
    const problems = validateChangeSet(set([priceChange({ before: undefined })]));
    expect(problems.join(' ')).toContain('before/after');
  });

  it('rejects negative rates', () => {
    const problems = validateChangeSet(set([priceChange({ after: { input: -1, output: 24 } })]));
    expect(problems.length).toBeGreaterThan(0);
  });
});

describe('describing a change', () => {
  it('states direction, magnitude and the new rate', () => {
    expect(describeChange(priceChange())).toBe(
      'GPT-5.6 Sol: input 20.0% down to $4/M, output 20.0% down to $24/M',
    );
  });

  it('mentions only the side that moved', () => {
    const description = describeChange(
      priceChange({ before: { input: 5, output: 30 }, after: { input: 5, output: 45 } }),
    );
    expect(description).toBe('GPT-5.6 Sol: output 50.0% up to $45/M');
    expect(description).not.toContain('input');
  });

  /**
   * A model going from free to paid is a real change but not an infinite
   * percentage — the summary has to stay readable rather than print "+∞%".
   */
  it('handles a move away from free without dividing by zero', () => {
    expect(percentChange(0, 3)).toBeNull();
    expect(
      describeChange(priceChange({ before: { input: 0, output: 0 }, after: { input: 3, output: 9 } })),
    ).toBe('GPT-5.6 Sol: input up to $3/M, output up to $9/M');
  });

  it('formats sub-dollar rates with enough precision to matter', () => {
    expect(formatRate(0)).toBe('free');
    expect(formatRate(0.2)).toBe('$0.2/M');
    expect(formatRate(0.075)).toBe('$0.075/M');
    expect(formatRate(15)).toBe('$15/M');
    expect(formatRate(2.5)).toBe('$2.5/M');
  });

  it('describes additions, removals and flags in their own terms', () => {
    expect(describeChange(priceChange({ kind: 'added', before: undefined }))).toContain('added at $4/M in');
    expect(describeChange(priceChange({ kind: 'removed' }))).toContain('no longer listed upstream');
    expect(describeChange(priceChange({ kind: 'flagged', note: 'sources disagree' }))).toContain(
      'flagged for review — sources disagree',
    );
  });
});

describe('summarizing a set', () => {
  it('uses the single change verbatim when there is only one', () => {
    expect(summariseChangeSet(set([priceChange()]))).toBe(describeChange(priceChange()));
  });

  it('names the provider when a batch comes from one place', () => {
    const summary = summariseChangeSet(set([priceChange(), priceChange({ modelId: 'gpt-5.6-luna' })]));
    expect(summary).toBe('2 price changes across OpenAI');
  });

  it('counts providers when a batch spans several', () => {
    const summary = summariseChangeSet(
      set([priceChange(), priceChange({ modelId: 'claude-sonnet-5', provider: 'Anthropic' })]),
    );
    expect(summary).toBe('2 price changes across 2 providers');
  });

  it('deduplicates model ids for targeting', () => {
    expect(changedModelIds(set([priceChange(), priceChange()]))).toEqual(['gpt-5.6-sol']);
  });
});

describe('promotions in words', () => {
  const ended = priceChange({
    displayName: 'Gemini 3.8 Flash',
    before: { input: 0.75, output: 3.75 },
    after: { input: 1.5, output: 7.5 },
    promotion: { event: 'ended', until: '2026-12-31' },
  });

  it('says a promotion ended, when, and what the price is now', () => {
    expect(describeChange(ended)).toBe(
      'Gemini 3.8 Flash: promotion ended December 31. Input $0.75 → $1.50, output $3.75 → $7.50 per 1M tokens.',
    );
    expect(headlineFor(ended)).toBe('Gemini 3.8 Flash promotion ended: price up 100%');
  });

  it('says what a new promotion will cost afterwards', () => {
    const started = priceChange({
      before: { input: 5, output: 30 },
      after: { input: 2.5, output: 15 },
      promotion: { event: 'started', until: '2027-01-31', standard: { input: 5, output: 30 } },
    });
    expect(describeChange(started)).toBe(
      'GPT-5.6 Sol: promotion through January 31. Input $5 → $2.50, output $30 → $15 per 1M tokens. ' +
        'Then $5 input, $30 output per 1M tokens, unless it is extended.',
    );
  });

  it('announces an extension without inventing a price move', () => {
    const extended = priceChange({
      kind: 'promotion',
      before: undefined,
      after: { input: 2.5, output: 15 },
      promotion: { event: 'extended', until: '2027-02-28', standard: { input: 5, output: 30 } },
    });
    expect(validateChangeSet(set([extended]))).toEqual([]);
    expect(describeChange(extended)).toBe(
      'GPT-5.6 Sol: promotion extended through February 28. Now $2.50 input, $15 output per 1M tokens. ' +
        'Then $5 input, $30 output per 1M tokens, unless it is extended.',
    );
    expect(headlineFor(extended)).toBe('GPT-5.6 Sol promotion extended through February 28');
  });

  it('refuses a promotion it could not describe', () => {
    const bad = (promotion: unknown) =>
      validateChangeSet(set([priceChange({ promotion: promotion as PriceChange['promotion'] })]));
    expect(bad({ event: 'exploded' }).length).toBeGreaterThan(0);
    expect(bad({ event: 'ended', until: 'soon' }).length).toBeGreaterThan(0);
    expect(validateChangeSet(set([priceChange({ kind: 'promotion' })])).length).toBeGreaterThan(0);
  });
});

describe('headlines', () => {
  /** Direction used to be read off the input rate alone: this one said "down". */
  it('names the side that moved and which way it went', () => {
    const outputUp = priceChange({ before: { input: 5, output: 30 }, after: { input: 5, output: 48 } });
    expect(headlineFor(outputUp)).toBe('GPT-5.6 Sol output price up 60%');
  });

  it('gives both directions when the two sides disagree', () => {
    const mixed = priceChange({ before: { input: 5, output: 30 }, after: { input: 4, output: 45 } });
    expect(headlineFor(mixed)).toBe('GPT-5.6 Sol input down 20%, output up 50%');
  });

  it('copes with free at either end', () => {
    const free = { input: 0, output: 0 };
    const paid = { input: 3, output: 9 };
    expect(headlineFor(priceChange({ before: free, after: paid }))).toBe('GPT-5.6 Sol price up from free');
    expect(headlineFor(priceChange({ before: paid, after: free }))).toBe('GPT-5.6 Sol price down to free');
  });

  /** "1 model just changed price" was sent for a model that had been added. */
  it('calls an addition an addition, and counts each kind separately', () => {
    const added = priceChange({ kind: 'added', before: undefined, displayName: 'New One', modelId: 'n' });
    expect(headlineFor(added)).toBe('New in the catalog: New One');
    expect(titleFor(set([priceChange(), added]))).toBe('1 price change, 1 new model: OpenAI');
  });
});

describe('dates and dollars', () => {
  it('writes U.S. dates and price-list dollars', () => {
    expect(formatDay('2026-12-28T07:22:00Z')).toBe('December 28');
    expect(formatDollars(0.75)).toBe('$0.75');
    expect(formatDollars(1.5)).toBe('$1.50');
    expect(formatDollars(1.2505)).toBe('$1.2505');
    expect(formatDollars(15)).toBe('$15');
    expect(formatDollars(0)).toBe('free');
  });
});

describe('one person’s share of a change set', () => {
  it('keeps only what they follow, and everything for somebody following all', () => {
    const both = set([priceChange(), priceChange({ modelId: 'other', displayName: 'Other' })]);
    expect(narrowTo(both, ['other']).changes.map((c) => c.modelId)).toEqual(['other']);
    expect(narrowTo(both, null)).toBe(both);
  });
});

describe('a week of changes', () => {
  const day = (date: string, ...changes: PriceChange[]): ChangeSet => ({
    eventId: `catalog-${date}`,
    generatedAt: `${date}T07:00:00.000Z`,
    changes,
  });
  const step = (from: number, to: number) =>
    priceChange({ before: { input: from, output: 30 }, after: { input: to, output: 30 } });

  /** Keeping the last report only turned this into "50% down". */
  it('says a price moved and came back, given in any order', () => {
    const [entry] = summariseWeek([day('2026-12-24', step(10, 5)), day('2026-12-22', step(5, 10))]);
    expect(entry.returned).toBe(true);
    expect(describeWeek(entry)).toBe('GPT-5.6 Sol: moved and came back. Input $5 → $10 → $5 per 1M tokens.');
  });

  it('spans the whole week when a price moved twice the same way', () => {
    const [entry] = summariseWeek([day('2026-12-22', step(5, 6)), day('2026-12-24', step(6, 8))]);
    expect(entry.change).toMatchObject({ before: { input: 5 }, after: { input: 8 } });
    expect(describeWeek(entry)).toContain('moved 2 times. Input $5 → $6 → $8');
  });

  it('gives a new model its latest price, and lets a removal have the last word', () => {
    const added = priceChange({ kind: 'added', before: undefined, after: { input: 5, output: 30 } });
    const [fresh] = summariseWeek([day('2026-12-22', added), day('2026-12-23', step(5, 4))]);
    expect(fresh.change).toMatchObject({ kind: 'added', after: { input: 4, output: 30 } });

    const [gone] = summariseWeek([
      day('2026-12-22', step(5, 4)),
      day('2026-12-23', priceChange({ kind: 'removed' })),
    ]);
    expect(gone.change.kind).toBe('removed');
  });
});

describe('image and video models', () => {
  const move = (rate: string, from: number, to: number) => ({
    rate,
    from,
    to,
    fromText: `$${from}`,
    toText: `$${to}`,
  });
  const media = (overrides: Partial<PriceChange>): PriceChange => ({
    modelId: 'maker-pic-1',
    displayName: 'Pic 1',
    provider: 'Maker',
    kind: 'price',
    ...overrides,
  });
  const cut = media({ media: { section: 'image', moves: [move('per image', 0.04, 0.03)] } });

  it('accepts each kind in its own unit, and refuses one that does not say enough', () => {
    const good = [
      cut,
      media({ kind: 'added', media: { section: 'video', price: 'from $0.10 per second of video' } }),
      media({
        kind: 'removed',
        media: { section: 'video', departure: 'retired', shutdownDate: '2027-03-15' },
      }),
      media({ kind: 'promotion', promotion: { event: 'started' }, media: { section: 'image', off: 25 } }),
    ];
    expect(validateChangeSet(set(good))).toEqual([]);
    for (const bad of [
      media({ media: { section: 'image' } }),
      media({ media: { section: 'image', moves: [{ ...move('per image', 1, 2), toText: '' }] } }),
      media({ kind: 'added', media: { section: 'image' } }),
      media({ kind: 'removed', media: { section: 'image' } }),
      media({ kind: 'promotion', promotion: { event: 'started' }, media: { section: 'image' } }),
      media({ kind: 'promotion', media: { section: 'image', off: 25 } }),
      media({ media: { section: 'sound' as 'image', moves: [move('per image', 1, 2)] } }),
    ])
      expect(validateChangeSet(set([bad])).length).toBeGreaterThan(0);
  });

  it('names the unit, the direction and whose change it was, never tokens', () => {
    expect(describeChange(cut)).toBe('Pic 1: $0.04 → $0.03 per image');
    expect(headlineFor(cut)).toBe('Pic 1 price down 25%');
    const ours = media({ media: { ...cut.media!, correction: true } });
    expect(headlineFor(ours)).toBe('Pic 1 price corrected');
    expect(describeChange(ours)).toContain("the vendor's price did not move");
    const mixed = [move('per image, 1K', 1, 2), move('per image, 2K', 2, 1)];
    expect(headlineFor(media({ media: { section: 'image', moves: mixed } }))).toBe('Pic 1 prices changed');
    const going = media({
      kind: 'removed',
      media: { section: 'image', departure: 'retired', shutdownDate: '2027-03-15' },
    });
    expect(describeChange(going)).toBe(
      'Pic 1 (image model) is being retired by its maker, shutdown date March 15, 2027',
    );
    const offer = media({
      kind: 'promotion',
      promotion: { event: 'started', until: '2027-01-31' },
      media: { section: 'image', off: 25 },
    });
    expect(describeChange(offer)).toBe(
      'Pic 1: 25% off through January 31. The standard price has not changed.',
    );
    expect(titleFor(set([cut, ours, going]))).toBe(
      '1 price change, 1 price corrected, 1 model retired: Maker',
    );
  });

  it('writes out four prices and counts the rest', () => {
    const moves = [1, 2, 3, 4, 5, 6].map((n) => move(`per image, ${n}K`, n, n * 2));
    expect(describeChange(media({ media: { section: 'image', moves } }))).toMatch(/4K; and 2 more prices$/);
  });

  it('sums a week from where each price began, beside the promotion news', () => {
    const day = (iso: string, ...changes: PriceChange[]) => ({ ...set(changes), generatedAt: iso });
    const second = media({ media: { section: 'image', moves: [move('per image', 0.03, 0.02)] } });
    const back = media({ media: { section: 'image', moves: [move('per image', 0.03, 0.04)] } });
    const offer = media({
      kind: 'promotion',
      promotion: { event: 'started' },
      media: { section: 'image', off: 25 },
    });
    const first = day('2026-12-29T07:00:00Z', cut);
    expect(summariseWeek([first, day('2026-12-30T07:00:00Z', second, offer)]).map(describeWeek)).toEqual([
      'Pic 1: $0.04 → $0.02 per image',
      'Pic 1: 25% off. The standard price has not changed.',
    ]);
    expect(summariseWeek([first, day('2026-12-30T07:00:00Z', back)]).map(describeWeek)).toEqual([
      'Pic 1: moved and came back to where it began',
    ]);
  });
});
