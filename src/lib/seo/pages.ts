/**
 * The page model for everything the site publishes as a real, crawlable URL.
 *
 * The calculator is one page whose views are client state, which is right for
 * the tool and useless for search: nobody types "LLM cost estimator" into
 * Google. They type "gpt-5.6 pricing" and "claude opus vs gemini pro cost".
 * This module turns the catalog into pages that answer exactly those, one URL
 * per question.
 *
 * Everything here is pure. It takes a catalog and a date, and returns data —
 * no HTML, no filesystem, no clock. That is what makes the numbers on 200 pages
 * testable, and it is why `asOf` is a parameter rather than `new Date()`: a
 * promotional rate that expires would otherwise make the test suite fail on a
 * date nobody chose.
 *
 * The rule these pages live or die by: **every page must contain something no
 * other page contains**. Mass-produced pages that differ only in a name are
 * doorway pages, they are recognized as such, and they drag down the pages
 * around them. So each one carries its own rates, its own three monthly bills,
 * its own position in the catalog, and its own honest warnings.
 */

import type { Model, Pricing, PricingCatalog, Provider } from '../pricing/types';
import { Catalog } from '../pricing/catalog';
import {
  SPECIALIZED_PRICING_URL,
  isSpecialized,
  sameSpecialty,
  specialtyInfo,
  specialtyNote,
} from '../pricing/specialty';
import { effectivePricing, ownCacheCeiling, priceModel, type YearAhead } from '../engine/cost';
import { formatContext, formatDay, formatMoney } from '../engine/format';
import { batchOffer, batchSentence } from '../pricing/batch';
import { untilPromoEnds } from '../pricing/promo';
import { featuredPairs, firstSeenFrom, type FeaturedRule } from './featured-pairs';
import { ratePhrase } from './figures';
import { fingerprint, recordedPairs, resolveLastmod, type LedgerPage, type PageLedger } from './ledger';
import { assertUniqueSlugs, comparisonSlug, modelSlug, slugify } from './slug';
import { WORKLOAD_PROFILES, type WorkloadProfile } from './workloads';

/** One workload, costed on one model. */
export interface WorkedExample {
  profile: WorkloadProfile;
  perConversation: number;
  perMonth: number;
  /** The next twelve months, a promotion counted only until it ends. */
  perYear: number;
  /** The promotion this example is priced at, and the bill once it ends. */
  promo: YearAhead['promo'];
  inputTokens: number;
  outputTokens: number;
  /** Output's share of the bill in dollars, 0 to 1. */
  outputShare: number;
  /** Reasons this scenario could not actually run — a request past the
   *  context window, a response past the output ceiling. Never suppressed:
   *  a cost for an impossible workload is a wrong answer stated confidently. */
  warnings: string[];
  /** The same bill with the vendor's prompt cache. See `withCaching`. */
  cached: Discounted | 'one-shot' | 'no-rate';
  /** The same bill through the batch queue: null when this work cannot wait, or
   *  the vendor publishes no batch rate. `batchOffer` says which. */
  batch: Discounted | null;
}

/** A bill after a discount, and what it saves of the list-price bill, 0 to 1. */
export interface Discounted {
  perMonth: number;
  saving: number;
}

export interface Alternative {
  model: Model;
  slug: string;
  /** Rates in force on `asOf`, so the table prints what the reader would pay. */
  effective: Pricing;
  blended: number;
  /** Fraction saved on the blended rate, 0–1. */
  saving: number;
  comparisonPath: string | null;
}

export interface RelatedLink {
  path: string;
  label: string;
}

export interface ModelPage {
  kind: 'model';
  id: string;
  slug: string;
  path: string;
  title: string;
  description: string;
  heading: string;
  model: Model;
  provider: Provider | undefined;
  providerName: string;
  providerPath: string;
  /** Ids that route to this model, for the "also known as" line. */
  aliases: Model[];
  /** Rates in force on `asOf` — promotional pricing already applied. */
  effective: Pricing;
  /** True when `effective` differs from the published base rates. */
  promotional: boolean;
  examples: WorkedExample[];
  /** Position by blended rate among comparable models, cheapest first. */
  rank: { position: number; total: number; blended: number } | null;
  alternatives: Alternative[];
  /** Whether `alternatives` are "cheaper and scored at least as capable" or
   *  merely "cheaper" — two different claims that must not share a heading. */
  alternativesAreComparable: boolean;
  comparisons: RelatedLink[];
  /** Set on a specialized model (healthcare, legal, life sciences,
   *  cybersecurity): the group badge, a one-line note, who can use it, and the
   *  general model it is based on when the catalog lists that one. */
  specialty?: SpecialtyFacts;
  /** The date this model's published rates last moved, when we know it. */
  lastChanged: string | undefined;
  /** Hash of the page's material content — see `modelFacts`. */
  fingerprint: string;
  /** When that content last changed, from the page ledger. Never the build date
   *  on its own: see `./ledger.ts`. */
  lastmod: string;
}

export interface SpecialtyFacts {
  id: string;
  label: string;
  note: string;
  access: string;
  accessSource: string | undefined;
  pricingUrl: string;
  twin: { name: string; path: string } | null;
}

export interface ProviderPage {
  kind: 'provider';
  id: string;
  slug: string;
  path: string;
  title: string;
  description: string;
  heading: string;
  provider: Provider;
  models: {
    model: Model;
    slug: string;
    path: string;
    effective: Pricing;
    blended: number;
    /** The first workload's monthly bill, as on the models index. */
    chatbotPerMonth: number;
  }[];
  /** `models[0]`, by blended rate — its `effective` rates sit in that entry. */
  cheapest: Model | undefined;
  fingerprint: string;
  lastmod: string;
}

export interface ComparisonRowData {
  profile: WorkloadProfile;
  left: number;
  right: number;
  /** Monthly difference, always non-negative; `cheaper` says which side won. */
  difference: number;
  cheaper: 'left' | 'right' | 'tie';
  /** How many times the dearer bill is the cheaper one. */
  multiple: number;
  /** Output's share of each bill in dollars, 0 to 1. */
  outputShare: { left: number; right: number };
  /** The same row with each side's prompt cache in use. A side whose vendor
   *  publishes no cached price keeps its list-price bill. */
  cached: Pick<ComparisonRowData, 'left' | 'right' | 'difference' | 'cheaper'>;
}

export interface ComparisonPage {
  kind: 'comparison';
  id: string;
  slug: string;
  path: string;
  title: string;
  description: string;
  heading: string;
  left: Model;
  right: Model;
  /** Each side's rates in force on `asOf` — what the workload rows were costed at. */
  leftEffective: Pricing;
  rightEffective: Pricing;
  leftSlug: string;
  rightSlug: string;
  leftProvider: string;
  rightProvider: string;
  rows: ComparisonRowData[];
  /** Models are only paired when both are current and comparably priced, so
   *  "cheaper across all three" is the common case and worth stating once. */
  verdict: string;
  /** The same answer as the page opens with it: how much, and what is retired. */
  headline: PairHeadline;
  /** One sentence per side priced at a promotion: when it ends, and what the
   *  three workloads cost after it. Empty when neither side is. */
  promoNotes: string[];
  /** What separates the two apart from price — context, output ceiling,
   *  reasoning, vision, caching — one sentence per real difference. Empty when
   *  they match on all of it. Derived from the catalog, so it is specific to
   *  this pair rather than a sentence every comparison shares. */
  differences: string[];
  /** What is known about batch pricing on each side. Never empty: a rate that
   *  is not on file is said to be missing, not said to be absent. */
  batch: string;
  /** The traits both sides are known to share, for when nothing differs. */
  shared: string[];
  /** True when today's curation would not pick this pair, and the page is
   *  built only because it was published before. See `buildComparisons`. */
  kept: boolean;
  /** Other published comparisons that include either of these two models, up
   *  to three per side, so a comparison is linked from its siblings and not
   *  only from the index. Worked out from the other pages, so it is not part
   *  of `fingerprint`: a new model arriving must not re-date every page. */
  related: RelatedLink[];
  fingerprint: string;
  lastmod: string;
}

/**
 * A comparison that was published once and can no longer be built, because one
 * of its models no longer has a page — upstream stopped listing it, or it became
 * a routing alias.
 *
 * Its URL keeps answering rather than falling through to GitHub Pages' bare 404:
 * a short page saying so, linking to whatever survives. It carries `noindex`
 * and is left out of the sitemap — it is a signpost for the people and links
 * that still arrive, not a page that should rank.
 */
export interface RetiredComparisonPage {
  kind: 'retired-comparison';
  slug: string;
  path: string;
  title: string;
  description: string;
  heading: string;
  /** Display names for the two sides, or the slug when the model is gone from
   *  the catalog entirely. */
  leftName: string;
  rightName: string;
  /** Model pages that still exist for either side. */
  survivors: RelatedLink[];
  /** The canonical target: the first survivor, or the comparisons index. */
  canonicalPath: string;
}

export interface IndexPage {
  kind: 'index';
  path: string;
  title: string;
  description: string;
  heading: string;
  fingerprint: string;
  lastmod: string;
}

export type GeneratedPage = ModelPage | ProviderPage | ComparisonPage | IndexPage;

export interface PageSet {
  models: ModelPage[];
  providers: ProviderPage[];
  comparisons: ComparisonPage[];
  /** Slugs of the comparisons that carry the full analysis. */
  featured: ReadonlySet<string>;
  /** Every page, including the two index pages, in sitemap order. */
  all: GeneratedPage[];
  modelsIndex: IndexPage;
  providersIndex: IndexPage;
  comparisonsIndex: IndexPage;
  /** Published comparisons that can no longer be built, each written as a
   *  `noindex` signpost. Not in `all`: they are not in the sitemap and not part
   *  of the page counts. */
  retiredComparisons: RetiredComparisonPage[];
  /** Pairs the comparison rule considered and dropped, and why. Reported by
   *  the build so a shrinking page count is never silent. */
  droppedComparisons: number;
  /** Models treated as a new flagship this build (ids), whose head-to-heads
   *  bypass the comparison ceiling. See `NEW_FLAGSHIP_WINDOW_DAYS`. */
  newFlagships: string[];
}

export interface BuildOptions {
  /** Date used for promotional pricing, and the `lastmod` of any page the
   *  ledger has not recorded (or has recorded with different content). */
  asOf: Date;
  /** Hard ceiling on *new* comparison pages, to keep the set curated rather than
   *  combinatorial. Pairs already published do not count against it — they are
   *  kept regardless. Reaching it is logged, never silently absorbed. */
  maxComparisons?: number;
  /**
   * Every page published before, from `data/published-pages.json`. Supplies
   * each page's real `lastmod` and the comparison pairs that must keep being
   * built. Optional so a test can build from a catalog alone; every script
   * that builds or counts the real site passes it.
   */
  ledger?: PageLedger;
  /** Slugs of the featured comparisons, given outright. A model page lists
   *  these first among its comparison links, since they are the ones with full
   *  analysis. The real site passes `featuring` instead. */
  featured?: ReadonlySet<string>;
  /** Pick the featured comparisons by rule (src/lib/seo/featured-pairs.ts). */
  featuring?: Pick<FeaturedRule, 'preferred' | 'held'>;
}

/**
 * New comparison pages allowed per build while the featured set is being
 * deepened (SEO register 3.8, from 2026-10-30). Zero: every published pair keeps
 * being built, nothing new is added. The scripts that build or count the real
 * site pass it; tests keep the library default. Lift it deliberately.
 */
export const COMPARISON_GROWTH_FROZEN = 0;

/**
 * The one exception to the freeze above (Andrew, 2026-11-25): a new flagship
 * gets its head-to-heads on the day it is scored. Search Console showed the
 * only page-1 positions the site holds are matchups of brand-new models, asked
 * about before the large sites have written them up, so waiting out the freeze
 * would hand that window away.
 *
 * A model is a new flagship when its model page first appeared in the ledger
 * within `NEW_FLAGSHIP_WINDOW_DAYS` of the build (or appears in this build),
 * and it carries a capability score of at least `NEW_FLAGSHIP_MIN_CAPABILITY`.
 * It is then paired with its `NEW_FLAGSHIP_PEERS` nearest cross-provider peers
 * by the same rule every comparison uses, and those pairs bypass the ceiling.
 * Once published they are in the ledger and stay, like every other pair; once
 * the window closes the model adds no more. Needs the ledger: without it
 * nothing is "new", so tests built from a catalog alone are unaffected.
 */
export const NEW_FLAGSHIP_WINDOW_DAYS = 30;
export const NEW_FLAGSHIP_MIN_CAPABILITY = 90;
const NEW_FLAGSHIP_PEERS = 4;

const MODELS_ROOT = '/models/';
const PROVIDERS_ROOT = '/providers/';
const COMPARE_ROOT = '/compare/';

/** Peers offered per model. Three is enough to be useful and few enough that
 *  the set stays curated; see `buildComparisons`. */
const PEERS_PER_MODEL = 3;

/** Sibling comparisons linked from a comparison page, per side. Three a side
 *  keeps it a list a reader might use, not a block of links for a crawler. */
const RELATED_PER_SIDE = 3;

/** Beyond this ratio of blended rates the two models are not alternatives to
 *  each other, and a page comparing them answers a question nobody asked. */
const MAX_PRICE_RATIO = 3;

export function blendedPricing(pricing: Pricing): number {
  return 0.75 * pricing.input + 0.25 * pricing.output;
}

export function blendedRate(model: Model, asOf?: Date): number {
  return blendedPricing(asOf ? effectivePricing(model.pricing, asOf) : model.pricing);
}

/** Models that can carry a page: real products, currently sold, still listed. */
function isRankable(model: Model): boolean {
  return model.aliasOf === undefined && model.status === 'current' && model.provenance.stale !== true;
}

/**
 * Models that take part in cross-catalog rankings: the "Nth cheapest" line,
 * the cheaper-alternatives table of general models and the head-to-head
 * comparison pages. A specialized model (healthcare, legal, life sciences,
 * cybersecurity) gets its own page but never a comparison page or a place in
 * those rankings (owner decision 2026-12-17): it is sold for one field, often
 * only to approved organizations, so pairing it with a general model invites a
 * swap nobody can make.
 */
function isGeneralRankable(model: Model): boolean {
  return isRankable(model) && !isSpecialized(model);
}

export function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * The first candidate that fits.
 *
 * Google truncates a title somewhere around 70 characters and everything past
 * the cut does no work at all. Rather than one template that is too long for
 * the models with the longest names, each page tries progressively shorter
 * phrasings and takes the first that fits — so `Gemini 3.1 Flash Lite Preview`
 * gets a shorter template than `GPT 5` without either being hand-written.
 */
export function fitTitle(candidates: readonly string[], limit = 70): string {
  for (const candidate of candidates) {
    if (candidate.length <= limit) return candidate;
  }
  const last = candidates.at(-1) ?? '';
  return last.slice(0, limit);
}

/** Same idea for the meta description, which Google cuts near 160. */
export function fitDescription(candidates: readonly string[], limit = 160): string {
  return fitTitle(candidates, limit);
}

// --------------------------------------------------------------- model pages

/**
 * The share of a job's input that is read from cache in its "with caching"
 * bill: the most a conversation can reuse of its own history, to the whole
 * percent the page prints. The bill itself is worked out turn by turn. 0 for a
 * job with nothing to reuse.
 */
export function cachedShare(profile: WorkloadProfile): number {
  return Math.round(ownCacheCeiling(profile.workload) * 100) / 100;
}

/**
 * The bill when each turn reads the conversation so far from the vendor's
 * cache: the calculator's own sum (`priceModel`) with its first caching
 * question answered yes. New text on every turn is billed at the write price in
 * place of the input price, where the vendor publishes one, and a request too
 * short for the vendor to cache is billed in full. `cachingBasis` in
 * price-cards.ts says so on the page; keep the two in step.
 */
function withCaching(
  model: Model,
  profile: WorkloadProfile,
  asOf: Date,
  list: number,
): WorkedExample['cached'] {
  if (cachedShare(profile) === 0) return 'one-shot';
  if (effectivePricing(model.pricing, asOf).cachedInput === undefined) return 'no-rate';
  const { scaled } = priceModel(model, profile.workload, profile.scale, { asOf, cacheReuse: 'history' });
  return discounted(scaled.perMonth, list);
}

function discounted(perMonth: number, list: number): Discounted {
  return { perMonth, saving: list > 0 ? 1 - perMonth / list : 0 };
}

function workedExample(model: Model, profile: WorkloadProfile, asOf: Date): WorkedExample {
  const { breakdown, scaled, yearAhead } = priceModel(model, profile.workload, profile.scale, { asOf });
  const batchable = profile.notForBatch === undefined && batchOffer(model.pricing).state === 'offered';
  return {
    profile,
    perConversation: breakdown.total,
    perMonth: scaled.perMonth,
    perYear: scaled.perYear,
    promo: yearAhead.promo,
    inputTokens: breakdown.inputTokens,
    outputTokens: breakdown.outputTokens,
    outputShare: breakdown.total > 0 ? breakdown.outputCost / breakdown.total : 0,
    warnings: [...breakdown.warnings, ...breakdown.notIncluded],
    cached: withCaching(model, profile, asOf, scaled.perMonth),
    batch: batchable
      ? discounted(
          priceModel(model, profile.workload, profile.scale, { asOf, useBatchApi: true }).scaled.perMonth,
          scaled.perMonth,
        )
      : null,
  };
}

function modelTitle(model: Model, pricing: Pricing): string {
  const name = model.displayName;
  return fitTitle([
    `${name} pricing — ${ratePhrase(pricing.input)} in / ${ratePhrase(pricing.output)} out per 1M tokens`,
    `${name} pricing — ${ratePhrase(pricing.input)}/${ratePhrase(pricing.output)} per 1M tokens`,
    `${name} pricing — ${ratePhrase(pricing.input)}/${ratePhrase(pricing.output)} per 1M`,
    `${name} API pricing`,
  ]);
}

function modelDescription(
  model: Model,
  pricing: Pricing,
  providerName: string,
  chatbotMonthly: number,
): string {
  // No check date here: the sync moves it every morning, so 185 descriptions a
  // day changed while the page's `dateModified` rightly did not (Ahrefs,
  // 2026-12-28). The page itself shows the date beside its source.
  const { intro } = model.pricing;
  if (intro && pricing !== model.pricing) {
    // A search result outlives the promotion it quotes, so it carries the end
    // date and the price after it. Only the last, priceless form is a fallback.
    const until = formatDay(intro.until);
    const now = `${ratePhrase(pricing.input)} in / ${ratePhrase(pricing.output)} out`;
    const then = `${ratePhrase(model.pricing.input)} / ${ratePhrase(model.pricing.output)}`;
    return fitDescription([
      `${providerName}'s ${model.displayName} costs ${now} per 1M tokens until ${until}, then ${then}. Priced here on three real workloads.`,
      `${model.displayName} costs ${now} per 1M tokens until ${until}, then ${then}. Priced on three real workloads.`,
      `${model.displayName}: ${now} per 1M tokens until ${until}, then ${then}.`,
      `${model.displayName} API pricing, with its source and check date.`,
    ]);
  }
  return fitDescription([
    `${providerName}'s ${model.displayName} costs ${ratePhrase(pricing.input)} per 1M input tokens and ${ratePhrase(pricing.output)} per 1M output tokens. See three real workloads priced, the source and its check date.`,
    `${providerName}'s ${model.displayName} costs ${ratePhrase(pricing.input)} per 1M input tokens and ${ratePhrase(pricing.output)} per 1M output tokens. Priced here on three real workloads.`,
    `${model.displayName}: ${ratePhrase(pricing.input)} per 1M input tokens, ${ratePhrase(pricing.output)} per 1M output. A support chatbot on it runs ${formatCompactMoney(chatbotMonthly)}/mo.`,
    `${model.displayName}: ${ratePhrase(pricing.input)} in / ${ratePhrase(pricing.output)} out per 1M tokens. Costed on three real workloads.`,
    `${model.displayName} API pricing, with its source and check date.`,
  ]);
}

function formatCompactMoney(dollars: number): string {
  if (dollars >= 1000) return `$${Math.round(dollars / 1000)}k`;
  if (dollars >= 1) return `$${Math.round(dollars)}`;
  return `$${dollars.toPrecision(2)}`;
}

// ---------------------------------------------------------------- comparisons

/**
 * Which models are worth a side-by-side page.
 *
 * The combinatorial answer is 222 × 221 ÷ 2 = 24,531 pages, nearly all of which
 * compare things nobody would choose between — a $0.14 flash model against a
 * $75 frontier model is not a decision, it is a category difference. Mass pages
 * like that are the textbook definition of thin content and they cost more
 * ranking than they earn.
 *
 * So a pair qualifies only when it is a real decision: both models current and
 * still listed, from **different providers** (which is what people actually
 * search — "claude vs gpt", never "gpt-5 vs gpt-5-mini"), both scored, and
 * within `MAX_PRICE_RATIO` of each other on blended rate. Each model then
 * contributes its `PEERS_PER_MODEL` nearest peers by capability, and the union
 * is deduplicated.
 *
 * **A pair, once published, stays published.** The rule above is re-run on
 * every build, and a model arriving shifts everybody's nearest peers — so until
 * 2026-10 a pair could qualify one morning and not the next, and its URL fell
 * through to a bare 404 along with whatever it had earned in search. Eight URLs
 * that Google had already shown people went that way. Now every pair in the
 * ledger is built for as long as both its models have pages, whether or not the
 * rule would pick it today, and the cap applies only to pairs being published
 * for the first time. A pair whose model has lost its page entirely becomes a
 * `RetiredComparisonPage` instead of disappearing.
 */
function buildComparisons(
  ranked: Model[],
  pageable: Model[],
  slugById: Map<string, string>,
  printById: Map<string, string>,
  catalog: Catalog,
  asOf: Date,
  maxComparisons: number,
  ledger: PageLedger | undefined,
): { pages: ComparisonPage[]; retired: RetiredComparisonPage[]; dropped: number; launches: string[] } {
  const scored = ranked.filter((m) => typeof m.capabilityIndex === 'number');
  const wanted = new Map<string, { left: Model; right: Model }>();
  const launchPairs = new Set<string>();
  const launches = newFlagships(scored, slugById, ledger, asOf);

  for (const model of scored) {
    const launch = launches.has(model.id);
    const peers = scored
      .filter((other) => other.id !== model.id && other.providerId !== model.providerId)
      .filter((other) => {
        const ratio = blendedRate(other) / Math.max(blendedRate(model), Number.EPSILON);
        return ratio <= MAX_PRICE_RATIO && ratio >= 1 / MAX_PRICE_RATIO;
      })
      .sort((a, b) => {
        const byCapability =
          Math.abs((a.capabilityIndex ?? 0) - (model.capabilityIndex ?? 0)) -
          Math.abs((b.capabilityIndex ?? 0) - (model.capabilityIndex ?? 0));
        return byCapability || blendedRate(a) - blendedRate(b) || a.id.localeCompare(b.id);
      });

    for (const peer of peers.slice(0, launch ? NEW_FLAGSHIP_PEERS : PEERS_PER_MODEL)) {
      const leftSlug = slugById.get(model.id);
      const rightSlug = slugById.get(peer.id);
      if (!leftSlug || !rightSlug) continue;
      const key = comparisonSlug(leftSlug, rightSlug);
      if (launch) launchPairs.add(key);
      if (wanted.has(key)) continue;
      // Order the page the way the slug is ordered, so the first column and the
      // first half of the URL always name the same model.
      const leftFirst = leftSlug.localeCompare(rightSlug) <= 0;
      wanted.set(key, leftFirst ? { left: model, right: peer } : { left: peer, right: model });
    }
  }

  // Everything published before: rebuilt if both sides still have a page,
  // signposted if not.
  const modelBySlug = new Map(pageable.map((m) => [slugById.get(m.id)!, m]));
  const kept = new Map<string, { left: Model; right: Model }>();
  const retired: RetiredComparisonPage[] = [];
  for (const pair of recordedPairs(ledger, COMPARE_ROOT)) {
    const left = modelBySlug.get(pair.left);
    const right = modelBySlug.get(pair.right);
    if (left && right) kept.set(pair.slug, { left, right });
    else
      retired.push(retiredComparisonPage(pair.slug, pair.left, pair.right, left, right, catalog, slugById));
  }

  // The cap is on new pairs only. A published pair never counts against it,
  // because dropping one to make room is exactly the churn this is preventing.
  // A new flagship's own pairs bypass it: see `NEW_FLAGSHIP_WINDOW_DAYS`.
  const freshAll = [...wanted.keys()].filter((key) => !kept.has(key)).sort((a, b) => a.localeCompare(b));
  const launched = freshAll.filter((key) => launchPairs.has(key));
  const fresh = freshAll.filter((key) => !launchPairs.has(key));
  const dropped = Math.max(0, fresh.length - maxComparisons);
  const chosen = new Map<string, { left: Model; right: Model; kept: boolean }>();
  for (const [slug, pair] of kept) chosen.set(slug, { ...pair, kept: !wanted.has(slug) });
  for (const slug of [...launched, ...fresh.slice(0, maxComparisons)])
    chosen.set(slug, { ...wanted.get(slug)!, kept: false });

  const pages = [...chosen.keys()]
    .sort((a, b) => a.localeCompare(b))
    .map((slug) => {
      const pair = chosen.get(slug)!;
      return comparisonPage(slug, pair.left, pair.right, pair.kept, slugById, printById, catalog, asOf);
    });

  return { pages, retired, dropped, launches: [...launches].sort() };
}

/**
 * Models that count as a new flagship this build: scored at or above the bar,
 * and with a model page first published within the window (or not yet in the
 * ledger, meaning this build publishes it). Empty without a ledger.
 */
function newFlagships(
  scored: Model[],
  slugById: Map<string, string>,
  ledger: PageLedger | undefined,
  asOf: Date,
): Set<string> {
  const launches = new Set<string>();
  if (!ledger) return launches;
  const cutoff = isoDate(new Date(asOf.getTime() - NEW_FLAGSHIP_WINDOW_DAYS * 86_400_000));
  for (const model of scored) {
    if ((model.capabilityIndex ?? 0) < NEW_FLAGSHIP_MIN_CAPABILITY) continue;
    const slug = slugById.get(model.id);
    if (!slug) continue;
    const published = ledger[`${MODELS_ROOT}${slug}/`]?.published;
    if (published === undefined || published >= cutoff) launches.add(model.id);
  }
  return launches;
}

/**
 * The facts that set two models apart other than price, one sentence each.
 *
 * Only real differences are stated; a field the two share says nothing about
 * the choice. Context sizes are compared as the reader will see them printed —
 * 128K against 131K is not a difference worth a sentence.
 */
export function pairDifferences(
  left: Model,
  right: Model,
  leftRates: Pricing,
  rightRates: Pricing,
): string[] {
  const out: string[] = [];
  const name = (model: Model): string => model.displayName;

  if (formatContext(left.contextWindow) !== formatContext(right.contextWindow)) {
    const [big, small] = left.contextWindow > right.contextWindow ? [left, right] : [right, left];
    out.push(
      `${name(big)} has a ${formatContext(big.contextWindow)}-token total context window; ${name(small)} has ${formatContext(small.contextWindow)}.`,
    );
  }
  if (
    left.maxOutput !== undefined &&
    right.maxOutput !== undefined &&
    formatContext(left.maxOutput) !== formatContext(right.maxOutput)
  ) {
    const [big, small] = left.maxOutput > right.maxOutput ? [left, right] : [right, left];
    out.push(
      `${name(big)} can write up to ${formatContext(big.maxOutput!)} tokens in one response, against ${formatContext(small.maxOutput!)} for ${name(small)}.`,
    );
  }
  if (left.capabilities.reasoning !== right.capabilities.reasoning) {
    const thinker = left.capabilities.reasoning ? left : right;
    out.push(
      `Only ${name(thinker)} is a reasoning model, so its output bill also pays for the thinking it does before it answers.`,
    );
  }
  if (left.capabilities.vision !== right.capabilities.vision) {
    const seer = left.capabilities.vision ? left : right;
    out.push(`Only ${name(seer)} accepts images as input.`);
  }

  const cacheDiscount = (rates: Pricing): number | undefined =>
    rates.cachedInput !== undefined && rates.input > 0 ? 1 - rates.cachedInput / rates.input : undefined;
  const leftCache = cacheDiscount(leftRates);
  const rightCache = cacheDiscount(rightRates);
  if ((leftCache === undefined) !== (rightCache === undefined)) {
    const caches = leftCache !== undefined ? left : right;
    const other = caches === left ? right : left;
    // "On file", because a missing rate is a gap in this catalog, not proof
    // that the vendor publishes none, unless the vendor's own table shows that.
    out.push(
      `${name(caches)} has a cached-input rate, which cuts the cost of resending a long, unchanging prompt; ${
        other.pricing.noCachedInputPrice === true
          ? `the vendor publishes no cached-input price for ${name(other)}`
          : `we have none on file for ${name(other)}`
      }.`,
    );
  } else if (
    leftCache !== undefined &&
    rightCache !== undefined &&
    Math.abs(leftCache - rightCache) >= 0.05 &&
    leftCache > 0 &&
    rightCache > 0
  ) {
    out.push(
      `Cached input costs ${Math.round(leftCache * 100)}% less than fresh input on ${name(left)} and ${Math.round(rightCache * 100)}% less on ${name(right)}, which matters most for workloads that resend the same prompt.`,
    );
  }

  return out;
}

/** The workload the batch sentence is worked on: the one that can wait. */
const BATCH_EXAMPLE = WORKLOAD_PROFILES.find((profile) => profile.id === 'summarizer')!;

/**
 * What batch does to this pair.
 *
 * Until 2026-12-29 this read "Only X offers a batch discount" whenever the
 * other side's rate was missing from the catalog. On at least 49 of the 113
 * pages that said it, the other vendor sold batch at half price.
 */
function pairBatch(left: Model, right: Model, asOf: Date): string {
  const l = batchOffer(left.pricing);
  const r = batchOffer(right.pricing);
  if (l.state === 'unknown' && r.state === 'unknown') {
    return `We have no batch rate on file for ${left.displayName} or ${right.displayName}.`;
  }
  const monthly = (model: Model, useBatchApi: boolean): string =>
    formatMoney(
      priceModel(model, BATCH_EXAMPLE.workload, BATCH_EXAMPLE.scale, { asOf, useBatchApi }).scaled.perMonth,
    );
  const example = BATCH_EXAMPLE.label.toLowerCase();
  if (l.state !== 'offered' || r.state !== 'offered') {
    return `${batchSentence(left)} ${batchSentence(right)}`;
  }
  const drop = (model: Model): [string, string] => [monthly(model, false), monthly(model, true)];
  const [leftFrom, leftTo] = drop(left);
  const [rightFrom, rightTo] = drop(right);
  const offers =
    l.percentOff === r.percentOff
      ? `Both models offer a batch discount: ${l.percentOff}% off both rates for work that can wait.`
      : `Both models offer a batch discount for work that can wait: ${l.percentOff}% off both rates on ${left.displayName} and ${r.percentOff}% on ${right.displayName}.`;
  const effect =
    leftFrom === rightFrom && leftTo === rightTo
      ? `from ${leftFrom} to ${leftTo} a month on either model`
      : `from ${leftFrom} to ${leftTo} a month on ${left.displayName} and from ${rightFrom} to ${rightTo} on ${right.displayName}`;
  return `${offers} With it, the ${example} above drops ${effect}.`;
}

/** What the two are known to match on; a trait missing on either side is left out. */
function sharedTraits(left: Model, right: Model): string[] {
  const traits = ['context window'];
  if (left.maxOutput !== undefined && right.maxOutput !== undefined) traits.push('output ceiling');
  traits.push('reasoning', 'vision');
  if (left.pricing.cachedInput !== undefined && right.pricing.cachedInput !== undefined) {
    traits.push('cached-input discount');
  }
  return traits;
}

function pairRows(left: Model, right: Model, asOf: Date): ComparisonRowData[] {
  return WORKLOAD_PROFILES.map((profile) => {
    const leftExample = workedExample(left, profile, asOf);
    const rightExample = workedExample(right, profile, asOf);
    const l = leftExample.perMonth;
    const r = rightExample.perMonth;
    const low = Math.min(l, r);
    return {
      profile,
      ...bills(l, r),
      multiple: low > 0 ? Math.max(l, r) / low : 1,
      outputShare: { left: leftExample.outputShare, right: rightExample.outputShare },
      cached: bills(cachedBill(leftExample), cachedBill(rightExample)),
    };
  });
}

/** The gap between two bills as a reader works it out, from the figures printed
 *  above it: $16,110 against $12,083 is $4,027, whatever the cents say. */
function printedGap(left: number, right: number): number {
  const printed = (bill: number) => Number(formatMoney(bill).replace(/[$,]/g, ''));
  const gap = Math.abs(printed(left) - printed(right));
  return gap > 0 ? gap : Math.abs(left - right);
}

function bills(left: number, right: number): ComparisonRowData['cached'] {
  return {
    left,
    right,
    difference: printedGap(left, right),
    cheaper: left === right ? 'tie' : left < right ? 'left' : 'right',
  };
}

function cachedBill(example: WorkedExample): number {
  return typeof example.cached === 'string' ? example.perMonth : example.cached.perMonth;
}

/** "33%", "12% to 40%", "1.5 to 2.3 times": how much more the dearer side costs. */
function costsMore(multiples: readonly number[]): string {
  const low = Math.min(...multiples);
  const high = Math.max(...multiples);
  if (high < 2) {
    const [a, b] = [low, high].map((multiple) => Math.round((multiple - 1) * 100)) as [number, number];
    if (b === 0) return 'less than 1% more';
    return a === b ? `${a}% more` : a === 0 ? `up to ${b}% more` : `${a}% to ${b}% more`;
  }
  const [a, b] = [low, high].map((multiple) => Number(multiple.toFixed(multiple < 10 ? 1 : 0))) as [
    number,
    number,
  ];
  if (a === b) return a === 2 ? 'twice as much' : `${a} times as much`;
  return `${a} to ${b} times as much`;
}

export interface PairHeadline {
  /** The answer, in the two or three sentences the page opens with. */
  text: string;
  /** The word under each model: what the answer means for that one. */
  left: PairLabel;
  right: PairLabel;
}

export interface PairLabel {
  label: string;
  tone: 'good' | 'plain' | 'retired';
}

/**
 * The answer at the top of a comparison page: who is cheaper, by how much, and
 * whether the winner can still be bought. A model its vendor has shut down is
 * never presented as the one to choose.
 */
export function pairHeadline(
  left: Model,
  right: Model,
  rows: readonly ComparisonRowData[],
  promoVerdicts: readonly string[] = [],
): PairHeadline {
  const wins = (side: 'left' | 'right') => rows.filter((row) => row.cheaper === side).length;
  const jobs = (side: 'left' | 'right') =>
    rows
      .filter((row) => row.cheaper === side)
      .map((row) => row.profile.label.toLowerCase())
      .join(' and the ');
  const [l, r] = [wins('left'), wins('right')];
  const gone = [left, right].filter((model) => model.status === 'deprecated');
  const tie = l === 0 && r === 0;
  const split = l > 0 && r > 0;
  const dearer = l > 0 ? right : left;
  const extra = costsMore(rows.filter((row) => row.cheaper !== 'tie').map((row) => row.multiple));

  const sentences = [
    tie && gone.length > 0
      ? 'Same price.'
      : split
        ? `It depends on the work: ${left.displayName} is cheaper for the ${jobs('left')}, ${right.displayName} for the ${jobs('right')}.`
        : pairVerdict(left, right, rows),
    ...(tie || split ? [] : [`${dearer.displayName} costs ${extra}.`]),
    ...(gone.length === 2
      ? ['Both have been retired by their vendors, so these are the last prices each was sold at.']
      : gone.length === 1
        ? [
            `${gone[0]!.displayName} has been retired, so choose ${(gone[0] === left ? right : left).displayName} for anything new.`,
          ]
        : promoVerdicts),
  ];

  const label = (model: Model, won: number, lost: number): PairLabel => {
    if (model.status === 'deprecated') return { label: 'Retired · last price', tone: 'retired' };
    if (gone.length > 0) return { label: 'Current', tone: 'good' };
    if (tie) return { label: 'Same price', tone: 'plain' };
    if (split) return { label: `Cheaper on ${won} of ${rows.length}`, tone: 'plain' };
    return lost === 0 ? { label: 'Cheaper', tone: 'good' } : { label: extra, tone: 'plain' };
  };
  return { text: sentences.join(' '), left: label(left, l, r), right: label(right, r, l) };
}

/** Which model is cheaper on these three bills, in one sentence. */
function pairVerdict(left: Model, right: Model, rows: readonly ComparisonRowData[]): string {
  const leftWins = rows.filter((row) => row.cheaper === 'left').length;
  const rightWins = rows.filter((row) => row.cheaper === 'right').length;
  // A tie is not a split. Two flagships launched at the same list price (Claude
  // Fable 5.2 and GPT-6.2 Astra, 2026-11) used to read "which one wins depends
  // on how much you read versus write", which was simply untrue.
  const count = ['none', 'one', 'two', 'three'];
  const oneSided = (name: string, wins: number) =>
    wins === rows.length
      ? `${name} is cheaper on all three workloads.`
      : `${name} is cheaper on ${count[wins] ?? wins} of the three workloads and costs the same on the rest.`;
  return leftWins === 0 && rightWins === 0
    ? `${left.displayName} and ${right.displayName} cost the same on all three workloads: their list rates match, so the choice comes down to the differences below.`
    : rightWins === 0
      ? oneSided(left.displayName, leftWins)
      : leftWins === 0
        ? oneSided(right.displayName, rightWins)
        : `Neither is cheaper everywhere — which one wins depends on how much you read versus write.`;
}

/**
 * For each side priced at a promotion: when it ends, what the three workloads
 * cost then, and whether the answer changes. A verdict worked out at a price
 * that ends in two days is only half an answer without this.
 */
function pairPromos(left: Model, right: Model, asOf: Date): { note: string; verdict: string }[] {
  const running = [left, right].filter((model) => effectivePricing(model.pricing, asOf) !== model.pricing);
  running.sort((a, b) => a.pricing.intro!.until.localeCompare(b.pricing.intro!.until));
  let answer = pairVerdict(left, right, pairRows(left, right, asOf));
  return running.map((model, index) => {
    const until = model.pricing.intro!.until;
    // Two promotions ending on one day are one change of price, told once.
    const together =
      running.length === 2 && running[0]!.pricing.intro!.until === running[1]!.pricing.intro!.until;
    const dayAfter = new Date(Date.parse(`${until}T00:00:00Z`) + 86_400_000);
    const after = WORKLOAD_PROFILES.map((profile) =>
      formatMoney(workedExample(model, profile, dayAfter).perMonth),
    );
    const next = pairVerdict(left, right, pairRows(left, right, dayAfter));
    const changed = next !== answer;
    answer = next;
    const name = model.displayName;
    const subject = together
      ? `${running[0]!.displayName} and ${running[1]!.displayName} are at promotional prices until ${formatDay(until)}`
      : `${name} is at a promotional price until ${formatDay(until)}`;
    return {
      note: `${name} is at a promotional price until ${formatDay(until)}. After that the same three workloads cost ${after.slice(0, -1).join(', ')} and ${after.at(-1)} a month on it.`,
      verdict:
        together && index > 0
          ? ''
          : changed
            ? `${subject}; from ${formatDay(isoDate(dayAfter))} the answer changes. ${next}`
            : `${subject}, and the answer stays the same after it.`,
    };
  });
}

function comparisonPage(
  slug: string,
  left: Model,
  right: Model,
  kept: boolean,
  slugById: Map<string, string>,
  printById: Map<string, string>,
  catalog: Catalog,
  asOf: Date,
): ComparisonPage {
  const rows = pairRows(left, right, asOf);
  const today = pairVerdict(left, right, rows);
  const promos = pairPromos(left, right, asOf);
  const verdict = [today, ...promos.map((promo) => promo.verdict)].filter(Boolean).join(' ');

  const leftProvider = catalog.providerName(left);
  const rightProvider = catalog.providerName(right);
  const leftEffective = effectivePricing(left.pricing, asOf);
  const rightEffective = effectivePricing(right.pricing, asOf);
  const path = `${COMPARE_ROOT}${slug}/`;
  // The comparison says nothing its two models' facts do not, so its content
  // changes exactly when one of theirs does.
  const print = fingerprint({ left: printById.get(left.id), right: printById.get(right.id) });

  return {
    kind: 'comparison',
    id: slug,
    slug,
    path,
    title: fitTitle([
      `${left.displayName} vs ${right.displayName}: API price comparison`,
      `${left.displayName} vs ${right.displayName}: price comparison`,
      `${left.displayName} vs ${right.displayName} pricing`,
    ]),
    description: fitDescription([
      // A quoted promotional price would outlive the promotion in a search
      // result, and there is no room here for two dates.
      ...(promos.length > 0
        ? []
        : [
            `${left.displayName} costs ${ratePhrase(leftEffective.input)}/${ratePhrase(leftEffective.output)} per 1M tokens and ${right.displayName} ${ratePhrase(rightEffective.input)}/${ratePhrase(rightEffective.output)}. Here is the monthly bill for each on three real workloads.`,
          ]),
      `${left.displayName} against ${right.displayName} on rates, context window and the monthly bill for three real workloads.`,
      `${left.displayName} vs ${right.displayName}: rates and monthly cost, side by side.`,
    ]),
    heading: `${left.displayName} vs ${right.displayName}`,
    left,
    right,
    leftEffective,
    rightEffective,
    leftSlug: slugById.get(left.id) ?? modelSlug(left.id),
    rightSlug: slugById.get(right.id) ?? modelSlug(right.id),
    leftProvider,
    rightProvider,
    rows,
    verdict,
    headline: pairHeadline(
      left,
      right,
      rows,
      promos.map((promo) => promo.verdict),
    ),
    promoNotes: promos.map((promo) => promo.note),
    differences: pairDifferences(left, right, leftEffective, rightEffective),
    batch: pairBatch(left, right, asOf),
    shared: sharedTraits(left, right),
    kept,
    related: [], // filled in once every comparison exists, in `buildPages`
    fingerprint: print,
    lastmod: '', // resolved against the ledger once every page exists
  };
}

/**
 * The signpost for a published pair that can no longer be built.
 *
 * A side "survives" when it still has a model page, or when its id now routes
 * to a model that does — an id that became an alias was renamed, not retired.
 */
function retiredComparisonPage(
  slug: string,
  leftSlug: string,
  rightSlug: string,
  left: Model | undefined,
  right: Model | undefined,
  catalog: Catalog,
  slugById: Map<string, string>,
): RetiredComparisonPage {
  const describe = (side: string, model: Model | undefined): { name: string; link: RelatedLink | null } => {
    if (model) {
      return { name: model.displayName, link: { path: `${MODELS_ROOT}${side}/`, label: model.displayName } };
    }
    const former = catalog.models.find((m) => modelSlug(m.id) === side);
    const target = former?.aliasOf ? catalog.get(former.aliasOf) : undefined;
    const targetSlug = target ? slugById.get(target.id) : undefined;
    return {
      name: former?.displayName ?? side,
      link: target && targetSlug ? { path: `${MODELS_ROOT}${targetSlug}/`, label: target.displayName } : null,
    };
  };
  const a = describe(leftSlug, left);
  const b = describe(rightSlug, right);
  const survivors = [a.link, b.link].filter((link): link is RelatedLink => link !== null);

  return {
    kind: 'retired-comparison',
    slug,
    path: `${COMPARE_ROOT}${slug}/`,
    title: fitTitle([`${a.name} vs ${b.name}: comparison retired`, `Comparison retired`]),
    description: fitDescription([
      `This comparison of ${a.name} and ${b.name} has been retired because one of them is no longer in the catalog.`,
      `This comparison has been retired because one of its models is no longer in the catalog.`,
    ]),
    heading: `${a.name} vs ${b.name}`,
    leftName: a.name,
    rightName: b.name,
    survivors,
    canonicalPath: survivors[0]?.path ?? COMPARE_ROOT,
  };
}

// ------------------------------------------------------------------- assembly

/**
 * What a reader came to a model page for: its rates, its limits, its status.
 *
 * Deliberately *not* here: `lastVerified`, which the sync moves every morning
 * whether or not anything changed — including it would put the build date
 * back into `lastmod` by another route — and anything that depends on other
 * models (rank, alternatives), which would re-date every page whenever one
 * model arrived.
 */
function specialtyFacts(model: Model, catalog: Catalog, slugById: Map<string, string>): SpecialtyFacts {
  const info = specialtyInfo(model)!;
  const twin = catalog.twinOf(model);
  const twinSlug = twin ? slugById.get(twin.id) : undefined;
  return {
    id: info.id,
    label: info.label,
    note: specialtyNote(model, twin) ?? info.description,
    access: model.access ?? info.access,
    accessSource: info.accessSource,
    pricingUrl: SPECIALIZED_PRICING_URL,
    twin: twin && twinSlug ? { name: twin.displayName, path: `${MODELS_ROOT}${twinSlug}/` } : null,
  };
}

function modelFacts(model: Model, effective: Pricing, providerName: string, aliases: Model[]): unknown {
  return {
    id: model.id,
    name: model.displayName,
    provider: providerName,
    status: model.status,
    releaseDate: model.releaseDate,
    contextWindow: model.contextWindow,
    maxInput: model.maxInput,
    limitsSource: model.limitsSource,
    maxOutput: model.maxOutput,
    capabilities: model.capabilities,
    tokenizer: model.tokenizer,
    pricing: model.pricing,
    effective,
    source: model.provenance.source,
    aliases: aliases.map((alias) => alias.id).sort(),
    // Undefined on a general model, so its fingerprint (and lastmod) is unchanged.
    specialty: model.specialty,
    basedOn: model.basedOn,
    access: model.access,
    limitsEstimated: model.limitsEstimated,
    limitsNote: model.limitsNote,
  };
}

export function buildPages(raw: PricingCatalog, options: BuildOptions): PageSet {
  const { asOf, maxComparisons = 160, ledger, featuring } = options;
  const catalog = new Catalog(raw);
  const today = isoDate(asOf);

  const pageable = catalog.primaryModels.filter((m) => m.provenance.stale !== true);
  const slugById = new Map(pageable.map((m) => [m.id, modelSlug(m.id)]));
  assertUniqueSlugs(
    [...slugById.entries()].map(([id, slug]) => ({ id, slug })),
    'model',
  );

  const providerSlugs = new Map(catalog.providers.map((p) => [p.id, slugify(p.id)]));
  assertUniqueSlugs(
    [...providerSlugs.entries()].map(([id, slug]) => ({ id, slug })),
    'provider',
  );

  const printById = new Map(
    pageable.map((model) => [
      model.id,
      fingerprint(
        modelFacts(
          model,
          effectivePricing(model.pricing, asOf),
          catalog.providerName(model),
          catalog.aliasesOf(model.id),
        ),
      ),
    ]),
  );

  const ranked = [...pageable.filter(isGeneralRankable)].sort(
    (a, b) => blendedRate(a, asOf) - blendedRate(b, asOf) || a.id.localeCompare(b.id),
  );
  const rankIndex = new Map(ranked.map((m, index) => [m.id, index]));

  const {
    pages: comparisons,
    retired: retiredComparisons,
    dropped,
    launches,
  } = buildComparisons(ranked, pageable, slugById, printById, catalog, asOf, maxComparisons, ledger);
  const comparisonBySlug = new Map(comparisons.map((page) => [page.slug, page]));
  const comparisonsByModel = new Map<string, RelatedLink[]>();
  for (const page of comparisons) {
    for (const [model, other] of [
      [page.left, page.right],
      [page.right, page.left],
    ] as const) {
      const list = comparisonsByModel.get(model.id) ?? [];
      list.push({ path: page.path, label: `${model.displayName} vs ${other.displayName}` });
      comparisonsByModel.set(model.id, list);
    }
  }
  // Featured comparisons first (a stable sort keeps the rest in their order), so
  // the six links on a model page reach the pages with the full analysis.
  const recorded = firstSeenFrom(ledger, (model) => `${MODELS_ROOT}${slugById.get(model.id)}/`);
  const featured: ReadonlySet<string> = featuring
    ? // A model with no page on record is new in this very build.
      featuredPairs(comparisons, { ...featuring, asOf, firstSeen: (model) => recorded(model) ?? today })
    : (options.featured ?? new Set());
  const featuredPaths = new Set(
    comparisons.filter((page) => featured.has(page.slug)).map((page) => page.path),
  );
  for (const list of comparisonsByModel.values())
    list.sort((a, b) => Number(featuredPaths.has(b.path)) - Number(featuredPaths.has(a.path)));

  const models: ModelPage[] = pageable.map((model) => {
    const slug = slugById.get(model.id)!;
    const effective = effectivePricing(model.pricing, asOf);
    const providerName = catalog.providerName(model);
    const examples = WORKLOAD_PROFILES.map((profile) => workedExample(model, profile, asOf));
    const position = rankIndex.get(model.id);
    const blended = blendedRate(model, asOf);

    const scored = typeof model.capabilityIndex === 'number';
    // A specialized model's cheaper options come from its own group only, and
    // a general model's never include a specialized one (`ranked` has none).
    const candidates = isSpecialized(model)
      ? pageable.filter((other) => isRankable(other) && sameSpecialty(model, other))
      : ranked;
    const cheaper = candidates.filter((other) => other.id !== model.id && blendedRate(other, asOf) < blended);
    const comparable = scored
      ? cheaper.filter((other) => (other.capabilityIndex ?? -1) >= (model.capabilityIndex ?? 0))
      : [];
    const pool = comparable.length > 0 ? comparable : cheaper;

    const alternatives: Alternative[] = pool
      .sort(
        (a, b) =>
          (b.capabilityIndex ?? 0) - (a.capabilityIndex ?? 0) || blendedRate(a, asOf) - blendedRate(b, asOf),
      )
      .slice(0, 5)
      .map((other) => {
        const otherSlug = slugById.get(other.id)!;
        const pairSlug = comparisonSlug(slug, otherSlug);
        const hasPage = comparisonBySlug.has(pairSlug);
        return {
          model: other,
          slug: otherSlug,
          effective: effectivePricing(other.pricing, asOf),
          blended: blendedRate(other, asOf),
          saving: blended > 0 ? 1 - blendedRate(other, asOf) / blended : 0,
          comparisonPath: hasPage ? `${COMPARE_ROOT}${pairSlug}/` : null,
        };
      });

    const path = `${MODELS_ROOT}${slug}/`;
    const print = printById.get(model.id)!;
    return {
      kind: 'model',
      id: model.id,
      slug,
      path,
      title: modelTitle(model, effective),
      description: modelDescription(model, effective, providerName, examples[0]?.perMonth ?? 0),
      heading: `${model.displayName} pricing`,
      model,
      provider: catalog.provider(model),
      providerName,
      providerPath: `${PROVIDERS_ROOT}${providerSlugs.get(model.providerId) ?? slugify(model.providerId)}/`,
      aliases: catalog.aliasesOf(model.id),
      effective,
      promotional: effective !== model.pricing,
      examples,
      rank: position === undefined ? null : { position: position + 1, total: ranked.length, blended },
      alternatives,
      alternativesAreComparable: comparable.length > 0,
      comparisons: (comparisonsByModel.get(model.id) ?? []).slice(0, 6),
      ...(isSpecialized(model) ? { specialty: specialtyFacts(model, catalog, slugById) } : {}),
      lastChanged: model.provenance.lastChanged,
      fingerprint: print,
      lastmod: resolveLastmod(ledger, path, print, today),
    };
  });

  for (const page of comparisons) page.lastmod = resolveLastmod(ledger, page.path, page.fingerprint, today);

  // Each comparison links to a few siblings that share one of its models. Until
  // now a comparison was reachable only from the index and its two model pages,
  // so the set read as a pile of pages with no relation to one another.
  for (const page of comparisons) {
    const seen = new Set<string>([page.path]);
    page.related = [page.left, page.right].flatMap((model) =>
      (comparisonsByModel.get(model.id) ?? [])
        .filter((link) => !seen.has(link.path))
        .slice(0, RELATED_PER_SIDE)
        .map((link) => {
          seen.add(link.path);
          return link;
        }),
    );
  }

  const providers: ProviderPage[] = catalog.providers
    .map((provider) => {
      const slug = providerSlugs.get(provider.id)!;
      const owned = pageable
        .filter((m) => m.providerId === provider.id)
        .sort((a, b) => blendedRate(a, asOf) - blendedRate(b, asOf) || a.id.localeCompare(b.id))
        .map((model) => ({
          model,
          slug: slugById.get(model.id)!,
          path: `${MODELS_ROOT}${slugById.get(model.id)!}/`,
          effective: effectivePricing(model.pricing, asOf),
          blended: blendedRate(model, asOf),
          chatbotPerMonth: workedExample(model, WORKLOAD_PROFILES[0]!, asOf).perMonth,
        }));

      // Retired rows stay in the provider's table as records, but "from X at
      // $Y" is an offer to the reader, so it names only a model still sold.
      const cheapestEntry = owned.find(
        (entry) => Catalog.isSelectable(entry.model) && !isSpecialized(entry.model),
      );
      const cheapest = cheapestEntry?.model;
      const cheapestRate = cheapestEntry?.effective.input;
      const until = cheapestEntry ? untilPromoEnds(cheapestEntry.model.pricing, cheapestEntry.effective) : '';
      // "All 1 models compared" is wrong twice over, so a provider with a single
      // model names that model instead of counting it.
      const only = owned.length === 1 ? owned[0]!.model : undefined;
      const from =
        cheapest && cheapestRate !== undefined
          ? `${ratePhrase(cheapestRate)} per 1M input tokens${until}`
          : undefined;
      const path = `${PROVIDERS_ROOT}${slug}/`;
      // The table is its rows: a provider page changes when one of its models
      // does, or when one arrives or leaves.
      const print = fingerprint({
        name: provider.name,
        country: provider.country,
        pricingUrl: provider.pricingUrl,
        models: owned.map((entry) => [entry.slug, printById.get(entry.model.id)]),
      });
      return {
        kind: 'provider' as const,
        id: provider.id,
        slug,
        path,
        title: fitTitle([
          ...(only
            ? [`${provider.name} API pricing — ${only.displayName}`]
            : [
                `${provider.name} API pricing — all ${owned.length} models compared`,
                `${provider.name} API pricing — ${owned.length} models`,
              ]),
          `${provider.name} API pricing`,
        ]),
        description: fitDescription([
          only
            ? `Current API prices for ${only.displayName}, the one ${provider.name} model PromptSpend tracks${from ? `: ${from}` : ''}. Re-checked every morning.`
            : `Current API prices for all ${owned.length} ${provider.name} models in one table${cheapest && from ? `, from ${cheapest.displayName} at ${from}` : ''}. Re-checked every morning.`,
          `Current API prices for every ${provider.name} model, re-checked every morning against ${provider.name}'s own pricing page.`,
          only
            ? `${provider.name} API pricing for ${only.displayName}.`
            : `${provider.name} API pricing for all ${owned.length} models.`,
        ]),
        heading: `${provider.name} API pricing`,
        provider,
        models: owned,
        cheapest,
        fingerprint: print,
        lastmod: resolveLastmod(ledger, path, print, today),
      };
    })
    .filter((page) => page.models.length > 0);

  const indexPage = (
    path: string,
    content: unknown,
    page: Omit<IndexPage, 'kind' | 'path' | 'fingerprint' | 'lastmod'>,
  ): IndexPage => {
    const print = fingerprint(content);
    return {
      kind: 'index',
      path,
      ...page,
      fingerprint: print,
      lastmod: resolveLastmod(ledger, path, print, today),
    };
  };

  const modelsIndex = indexPage(
    MODELS_ROOT,
    models.map((page) => [page.slug, page.fingerprint]),
    {
      title: fitTitle([`LLM API pricing: every model, compared side by side`, `LLM API pricing by model`]),
      description: fitDescription([
        `Input and output prices for ${models.length} language models from ${providers.length} providers, in one sortable table, re-checked against the vendors every morning.`,
        `Input and output prices for ${models.length} models from ${providers.length} providers, re-checked every morning.`,
      ]),
      heading: 'Every model, by price',
    },
  );

  const providersIndex = indexPage(
    PROVIDERS_ROOT,
    providers.map((page) => [page.slug, page.fingerprint]),
    {
      title: fitTitle([`LLM API pricing by provider`, `API pricing by provider`]),
      description: fitDescription([
        `Every provider in the catalog, with how many models each publishes and what the cheapest of them costs. ${providers.length} providers, re-checked every morning.`,
        `Every provider in the catalog, with model counts and the cheapest rate each publishes.`,
      ]),
      heading: 'Every provider',
    },
  );

  const comparisonsIndex = indexPage(
    COMPARE_ROOT,
    comparisons.map((page) => [page.slug, page.left.displayName, page.right.displayName]),
    {
      title: fitTitle([
        `LLM price comparisons — ${comparisons.length} head-to-heads`,
        `LLM price comparisons`,
      ]),
      description: fitDescription([
        `${comparisons.length} side-by-side price comparisons between models from different providers, each costed on the same three real workloads.`,
        `Side-by-side LLM price comparisons, each costed on the same three real workloads.`,
      ]),
      heading: 'Head to head',
    },
  );

  // Sitemap order: the index pages first, then models, providers and
  // comparisons. Crawlers do not read priority from order, but a human reading
  // the file should be able to see the shape of the site from it.
  const all: GeneratedPage[] = [
    modelsIndex,
    providersIndex,
    comparisonsIndex,
    ...models,
    ...providers,
    ...comparisons,
  ];

  return {
    models,
    providers,
    comparisons,
    featured,
    all,
    modelsIndex,
    providersIndex,
    comparisonsIndex,
    retiredComparisons,
    droppedComparisons: dropped,
    newFlagships: launches,
  };
}

/** What the ledger records for a build: every page in the sitemap. */
export function ledgerPages(set: PageSet): LedgerPage[] {
  return set.all.map((page) =>
    page.kind === 'comparison'
      ? { path: page.path, fingerprint: page.fingerprint, leftSlug: page.leftSlug, rightSlug: page.rightSlug }
      : { path: page.path, fingerprint: page.fingerprint },
  );
}
