/**
 * Which comparison pages carry the full analysis.
 *
 * It was a list kept by hand, and it aged: by December 2026 five of its thirty
 * pairs had a retired model on one side, while the two strongest current
 * models of the two largest vendors were live and not on it. Now a rule picks
 * the pairs on every build.
 *
 *   A pair qualifies when both models are current, general purpose, scored and
 *   from different vendors, each is recent or high scoring, its page is
 *   published, and the page is not being held out of the sitemap.
 *
 *   The pairs somebody chose keep their place while both models are current:
 *   a person already judged them worth comparing, whatever their scores. The
 *   rest of the list is filled with the strongest pairs, newest first on a tie,
 *   with no model in more than a few so that one launch does not fill it.
 *
 * The rule never publishes a page. Comparison growth is frozen, and which pages
 * are held out of the sitemap is a decision, not a calculation.
 */
import type { Model } from '../pricing/types';
import type { PageLedger } from './ledger';

export const FEATURED_COUNT = 30;
/** A model whose page first appeared within this many days counts as recent. */
export const RECENT_DAYS = 120;
/** A capability score that counts as high whatever the model's age. */
export const HIGH_CAPABILITY = 85;
export const MAX_PAIRS_PER_MODEL = 5;

export interface PairPage {
  slug: string;
  path: string;
  left: Model;
  right: Model;
}

export interface FeaturedRule {
  asOf: Date;
  /** First-publication dates, by page path. */
  firstSeen: (model: Model) => string | undefined;
  /** Slugs chosen by hand (`data/featured-comparisons.json`), kept while they qualify. */
  preferred: readonly string[];
  /** Comparison paths held out of the sitemap. */
  held: ReadonlySet<string>;
}

/** Why a pair may not be featured, or null when it may. */
export function whyNotFeatured(
  page: PairPage,
  rule: Pick<FeaturedRule, 'asOf' | 'firstSeen'>,
): string | null {
  const unsuitable = whyNotComparable(page);
  if (unsuitable !== null) return unsuitable;
  for (const model of [page.left, page.right]) {
    if (typeof model.capabilityIndex !== 'number') return `${model.displayName} has no capability score`;
    if (model.capabilityIndex < HIGH_CAPABILITY && !isRecent(model, rule)) {
      return `${model.displayName} is neither recent nor high scoring`;
    }
  }
  return null;
}

/** The part of the rule no pair is excused from, chosen by hand or not. */
function whyNotComparable({ left, right }: PairPage): string | null {
  if (left.providerId === right.providerId) return 'both models are from one vendor';
  for (const model of [left, right]) {
    if (model.status !== 'current')
      return `${model.displayName} is ${model.status === 'legacy' ? 'an older model' : 'retired'}`;
    if (model.specialty !== undefined) return `${model.displayName} is a specialized model`;
  }
  return null;
}

function isRecent(model: Model, rule: Pick<FeaturedRule, 'asOf' | 'firstSeen'>): boolean {
  const seen = rule.firstSeen(model);
  return seen !== undefined && rule.asOf.getTime() - Date.parse(seen) <= RECENT_DAYS * 86_400_000;
}

export function featuredPairs(pages: readonly PairPage[], rule: FeaturedRule): Set<string> {
  const open = pages.filter((page) => !rule.held.has(page.path));
  const qualifying = open.filter((page) => whyNotFeatured(page, rule) === null);
  const bySlug = new Map(
    open.filter((page) => whyNotComparable(page) === null).map((page) => [page.slug, page]),
  );
  const chosen = new Set<string>();
  const uses = new Map<string, number>();
  const take = (page: PairPage): void => {
    chosen.add(page.slug);
    for (const { id } of [page.left, page.right]) uses.set(id, (uses.get(id) ?? 0) + 1);
  };
  for (const slug of rule.preferred) {
    const page = bySlug.get(slug);
    if (page && chosen.size < FEATURED_COUNT) take(page);
  }
  // The weaker side decides: a flagship against a small model is not a choice
  // many people face.
  const weaker = (page: PairPage): number =>
    Math.min(page.left.capabilityIndex ?? 0, page.right.capabilityIndex ?? 0);
  const newest = (page: PairPage): string =>
    [rule.firstSeen(page.left) ?? '', rule.firstSeen(page.right) ?? ''].sort()[1]!;
  const rest = qualifying
    .filter((page) => !chosen.has(page.slug))
    .sort(
      (a, b) => weaker(b) - weaker(a) || newest(b).localeCompare(newest(a)) || a.slug.localeCompare(b.slug),
    );
  for (const page of rest) {
    if (chosen.size >= FEATURED_COUNT) break;
    if ([page.left, page.right].some(({ id }) => (uses.get(id) ?? 0) >= MAX_PAIRS_PER_MODEL)) continue;
    take(page);
  }
  return chosen;
}

/** Reads the day a model's page was first published from the page ledger. */
export function firstSeenFrom(ledger: PageLedger | undefined, pathOf: (model: Model) => string) {
  return (model: Model): string | undefined => ledger?.[pathOf(model)]?.published;
}
