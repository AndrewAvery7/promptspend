import { describe, expect, it } from 'vitest';
import type { Model } from '../pricing/types';
import {
  FEATURED_COUNT,
  MAX_PAIRS_PER_MODEL,
  RECENT_DAYS,
  featuredPairs,
  firstSeenFrom,
  whyNotFeatured,
  type FeaturedRule,
  type PairPage,
} from './featured-pairs';

const model = (id: string, providerId: string, extra: Partial<Model> = {}): Model =>
  ({ id, providerId, displayName: id, status: 'current', capabilityIndex: 90, ...extra }) as Model;
const pair = (left: Model, right: Model): PairPage => {
  const slug = `${left.id}-vs-${right.id}`;
  return { slug, path: `/compare/${slug}/`, left, right };
};
const rule = (extra: Partial<FeaturedRule> = {}): FeaturedRule => ({
  asOf: new Date('2026-12-29T07:00:00Z'),
  firstSeen: () => '2026-12-01',
  preferred: [],
  held: new Set(),
  ...extra,
});

const FABLE = model('fable', 'anthropic', { capabilityIndex: 98 });
const ASTRA = model('astra', 'openai', { capabilityIndex: 97 });
const ARGON = model('argon', 'google', { capabilityIndex: 95 });
const RETIRED = model('old-argon', 'google', { status: 'deprecated' });

describe('which comparisons are featured', () => {
  it('drops a hand-picked pair when either model retires, and features the flagships', () => {
    const pages = [pair(FABLE, RETIRED), pair(FABLE, ASTRA)];
    expect([...featuredPairs(pages, rule({ preferred: ['fable-vs-old-argon'] }))]).toEqual([
      'fable-vs-astra',
    ]);
  });

  it.each([
    [pair(FABLE, model('opus', 'anthropic')), 'both models are from one vendor'],
    [pair(FABLE, model('x', 'openai', { status: 'legacy' })), 'x is an older model'],
    [pair(FABLE, RETIRED), 'old-argon is retired'],
    [
      pair(FABLE, model('x', 'openai', { specialty: 'health' } as Partial<Model>)),
      'x is a specialized model',
    ],
    [pair(FABLE, { ...ASTRA, capabilityIndex: undefined } as Model), 'astra has no capability score'],
    [pair(FABLE, ASTRA), null],
  ])('says why a pair does not qualify', (page, why) => {
    expect(whyNotFeatured(page, rule())).toBe(why);
  });

  it('lets a modest model in while it is recent, and not after', () => {
    const luna = model('luna', 'openai', { capabilityIndex: 60 });
    const seen = (days: number) => () =>
      new Date(rule().asOf.getTime() - days * 86_400_000).toISOString().slice(0, 10);
    expect(whyNotFeatured(pair(FABLE, luna), rule({ firstSeen: seen(RECENT_DAYS - 1) }))).toBeNull();
    expect(whyNotFeatured(pair(FABLE, luna), rule({ firstSeen: seen(RECENT_DAYS + 2) }))).toContain(
      'neither recent',
    );
  });

  it('keeps a hand-picked pair of current models whatever they score', () => {
    const modest = pair(model('a', 'x', { capabilityIndex: 60 }), model('b', 'y', { capabilityIndex: 61 }));
    const old = { firstSeen: () => '2026-01-01' };
    expect(featuredPairs([modest], rule(old)).size).toBe(0);
    expect([...featuredPairs([modest], rule({ ...old, preferred: ['a-vs-b'] }))]).toEqual(['a-vs-b']);
  });

  it('never features a page held out of the sitemap', () => {
    const page = pair(FABLE, ASTRA);
    expect(featuredPairs([page], rule({ preferred: [page.slug], held: new Set([page.path]) })).size).toBe(0);
  });

  it('keeps chosen pairs first, then the strongest, and spreads them over models', () => {
    const others = Array.from({ length: 12 }, (_, i) => model(`m${i}`, `p${i}`, { capabilityIndex: 90 - i }));
    const pages = others.map((other) => pair(FABLE, other));
    const chosen = [...featuredPairs(pages, rule({ preferred: ['fable-vs-m11'] }))];
    expect(chosen[0]).toBe('fable-vs-m11');
    expect(chosen.slice(1)).toEqual(['fable-vs-m0', 'fable-vs-m1', 'fable-vs-m2', 'fable-vs-m3']);
    expect(chosen).toHaveLength(MAX_PAIRS_PER_MODEL);
  });

  it('stops at the size of the list', () => {
    const many = Array.from({ length: 80 }, (_, i) => pair(model(`a${i}`, 'x'), model(`b${i}`, 'y')));
    expect(featuredPairs(many, rule()).size).toBe(FEATURED_COUNT);
  });

  it('reads first-published dates from the page ledger', () => {
    const ledger = { '/models/argon/': { published: '2026-11-02' } } as never;
    const seen = firstSeenFrom(ledger, ({ id }) => `/models/${id}/`);
    expect(seen(ARGON)).toBe('2026-11-02');
    expect(seen(ASTRA)).toBeUndefined();
  });
});
