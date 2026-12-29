/**
 * The trust ladder (see docs/ARCHITECTURE.md):
 *   1. hand-verified vendor overrides   — always win
 *   2. the LiteLLM community catalog  — the automated feed
 *   3. OpenRouter                       — cross-check only, never a source
 *   4. sanity rules                     — anything suspicious needs a human
 *
 * Two properties this file is responsible for:
 *
 *   Nothing vanishes quietly. A model that was published yesterday and is
 *   missing from today's feed is kept and marked `stale`, not deleted. One
 *   truncated upstream response must never be able to empty the catalog.
 *
 *   A flag is raised once. Review reasons carry a stable `ReviewCode` and are
 *   compared against the codes already recorded, so a long-standing
 *   disagreement does not re-open a pull request every morning and drown the
 *   genuinely new ones. Comparing the rendered *text* is what broke this
 *   before: it embeds the percentage and both sides' rates, so a standing
 *   disagreement that drifted 38% -> 39% read as brand new.
 *
 *   A flag stays until it is answered. Two of the rules compare against
 *   yesterday ("moved more than half", "new model"), so by the second morning
 *   there was nothing left to compare and the warning cleared itself with the
 *   wrong price still published. A feed-only jump is now held, and a new
 *   model's flag is carried, until a second source or a person agrees.
 */
import type { Model, PricingCatalog } from '../../src/lib/pricing/types';
import { withScheduled } from '../../packages/core/src/pricing/options';
import { SCHEMA_VERSION } from '../../src/lib/pricing/types';
import { modelSlug } from '../../src/lib/seo/slug';
import { effectivePricing } from '../../packages/core/src/engine/cost';
import {
  SPECIALTIES,
  inferSpecialty,
  isSpecialty,
  samePriceAs,
  specialtyInfo,
} from '../../packages/core/src/pricing/specialty';
import { pricingChanged } from './diff';
import { closeEnough, type VendorCheckReport } from './vendor-check';
import { newRowProblems, screenFeedKeys } from './feed-guard';
import type { ShutdownItem } from './shutdowns';
import {
  comparisonKey,
  matchFamily,
  prettyName,
  type Allowlist,
  type Override,
  type RawRate,
} from './normalize';

/** Cross-source disagreement beyond this fraction gets flagged, not published. */
export const DISAGREEMENT_THRESHOLD = 0.2;
/** A day-over-day move beyond this fraction requires human sign-off. When only
 *  the feed reports it, yesterday's price stays until a second source agrees. */
export const CHANGE_REVIEW_THRESHOLD = 0.5;
/** Hand-verified rows must be re-read periodically; otherwise a frozen
 * override can outlive a vendor repricing without any automated signal. */
export const VENDOR_REVIEW_MAX_AGE_DAYS = 30;

export interface MergeInput {
  litellm: RawRate[];
  openrouter: Map<string, RawRate>;
  allowlist: Allowlist;
  overrides: Override[];
  previous?: PricingCatalog | undefined;
  generatedAt: Date;
  /** This morning's reading of the vendors' own pages, when there was one. */
  vendorCheck?: VendorCheckReport | undefined;
  /** This morning's reading of the vendors' deprecation pages (scripts/check-shutdowns.ts). */
  shutdowns?: readonly ShutdownItem[] | undefined;
}

/** A stable identifier for *why* review was raised.
 *
 *  Deliberately distinct from the rendered reason text, which embeds live
 *  figures (the disagreement percentage, both sides' rates) and therefore
 *  changes whenever a rate drifts by a rounding step. Anything deciding
 *  "is this flag new?" must key on the code; only humans read the text. */
export type ReviewCode =
  | 'upstream-missing'
  | 'openrouter-disagreement'
  | 'override-drift'
  | 'vendor-verification-stale'
  | 'vendor-page-mismatch'
  | 'vendor-shutdown'
  | 'day-move'
  | 'change-pending'
  | 'held-back'
  | 'new-model'
  | 'needs-first-party-limits'
  | 'specialty-price-differs'
  | 'estimated-limits-replaced';

/** One raised reason: a stable code plus its human-facing rendering. */
interface Reason {
  code: ReviewCode;
  text: string;
}

export interface ReviewItem {
  id: string;
  reason: string;
  code: ReviewCode;
  /** False when a reason with this code was already recorded in the published
   *  catalog. Compared by code, never by `reason` text — see `ReviewCode`. */
  isNew: boolean;
}

/** A rate that moved because we changed where we read it, not because it moved. */
export interface CorrectionItem {
  id: string;
  from: string | undefined;
  to: string | undefined;
}

export interface MergeResult {
  catalog: PricingCatalog;
  /** Models whose numbers a human should look at before publishing. */
  review: ReviewItem[];
  /** Ids that were published yesterday and are missing from today's feed. */
  stale: string[];
  /** Rates restated by a source change, so `lastChanged` was left alone. */
  corrections: CorrectionItem[];
}

/**
 * A row carried forward from yesterday, minus a promotion that has since ended.
 *
 * A freshly priced row drops its ended promotion below. A row copied from the
 * last catalog (retired by its vendor, or missing upstream) used to keep it,
 * and one ended promotion fails validation for the whole catalog: Gemini 3.7
 * Flash was archived with a promotion ending 2026-12-31, so the January 1 run
 * would have published nothing at all.
 */
function withoutEndedPromotion(pricing: Model['pricing'], isoDate: string): Model['pricing'] {
  if (!pricing.intro || pricing.intro.until >= isoDate) return pricing;
  const kept = { ...pricing };
  delete kept.intro;
  return kept;
}

export function mergeCatalog(input: MergeInput): MergeResult {
  const { openrouter, allowlist, overrides, previous, generatedAt, vendorCheck, shutdowns } = input;
  const shutdownById = new Map(
    (shutdowns ?? []).filter((item) => item.shutDown).map((item) => [item.id, item]),
  );
  const vendorReadingById = new Map((vendorCheck?.items ?? []).map((item) => [item.id, item]));
  const duplicateOverrideIds = overrides
    .map((override) => override.id)
    .filter((id, index, ids) => ids.indexOf(id) !== index);
  if (duplicateOverrideIds.length > 0) {
    throw new Error(
      `duplicate pricing override id(s): ${[...new Set(duplicateOverrideIds)].sort().join(', ')}`,
    );
  }
  const overrideById = new Map(overrides.map((o) => [o.id, o]));
  const previousById = new Map((previous?.models ?? []).map((m) => [m.id, m]));

  // Upstream occasionally re-keys a model with different punctuation (a dot
  // where a dash used to be, or vice versa) without it being a new model at
  // all. Ids are permanent once published (see src/lib/seo/slug.ts), so when
  // a feed row we don't already publish collides on URL slug with one we do,
  // treat it as that same model rather than minting a second, colliding id.
  const publishedIdBySlug = new Map<string, string>();
  for (const id of previousById.keys()) publishedIdBySlug.set(modelSlug(id), id);
  const { kept: litellm, held: unsafe } = screenFeedKeys(input.litellm);
  const reconciledLitellm = litellm.map((rate) => {
    if (previousById.has(rate.id)) return rate;
    const knownId = publishedIdBySlug.get(modelSlug(rate.id));
    return knownId ? { ...rate, id: knownId } : rate;
  });
  const feedById = new Map(reconciledLitellm.map((r) => [r.id, r]));
  const review: ReviewItem[] = unsafe.map((row) => ({ ...row, code: 'held-back', isNew: true }));
  const corrections: CorrectionItem[] = [];
  const staleIds: string[] = [];
  const models: Model[] = [];
  const isoDate = generatedAt.toISOString().slice(0, 10);

  // Every id we should end up with: everything the feed matched, every
  // override (so a hand-curated model survives upstream dropping it) and
  // everything already published (so a bad fetch cannot delete the catalog).
  const ids = new Set<string>([...feedById.keys(), ...overrideById.keys(), ...previousById.keys()]);
  for (const id of allowlist.retired ?? []) ids.delete(id);

  for (const id of [...ids].sort()) {
    const feed = feedById.get(id);
    const override = overrideById.get(id);
    const before = previousById.get(id);

    if (override?.vendorVerified && (!override.lastVerified || !override.verifiedUrl)) {
      throw new Error(
        `${id}: vendorVerified overrides require both lastVerified and verifiedUrl; refusing to invent provenance`,
      );
    }

    // Retired by its vendor. The row is a record now, not a price anyone can
    // pay, so it is carried forward exactly as last published: no feed value,
    // no cross-check, no review flag. Every one of those checks asks a question
    // that can never be answered for a model that is no longer sold, which is
    // why they used to re-raise the same flags every morning. Retirement is
    // written down in the override (`status: "deprecated"` plus a `$note`
    // quoting the vendor), so it is a deliberate, reviewable edit, and the row
    // keeps its page and its history instead of being deleted.
    if (override?.status === 'deprecated') {
      if (!before) continue;
      const provenance = { ...before.provenance };
      delete provenance.needsReview;
      delete provenance.reviewNote;
      delete provenance.reviewCodes;
      delete provenance.stale;
      delete provenance.statusBeforeStale;
      models.push({
        ...before,
        pricing: withoutEndedPromotion(before.pricing, isoDate),
        ...(override.displayName ? { displayName: override.displayName } : {}),
        ...(override.contextWindow !== undefined ? { contextWindow: override.contextWindow } : {}),
        ...(override.maxInput !== undefined ? { maxInput: override.maxInput } : {}),
        ...(override.limitsSource ? { limitsSource: override.limitsSource } : {}),
        status: 'deprecated',
        provenance,
      });
      continue;
    }

    // Missing upstream and not hand-curated: keep yesterday's row, mark it.
    if (!feed && !override?.pricing) {
      if (!before) continue;
      const reason: Reason = {
        code: 'upstream-missing',
        text: 'no longer listed upstream — confirm retirement before removing',
      };
      const wasStale = before.provenance.stale === true;
      staleIds.push(id);
      models.push({
        ...before,
        pricing: withoutEndedPromotion(before.pricing, isoDate),
        status: before.status === 'current' ? 'legacy' : before.status,
        provenance: {
          ...before.provenance,
          statusBeforeStale: before.provenance.statusBeforeStale ?? before.status,
          stale: true,
          needsReview: true,
          reviewNote: mergeNote(before.provenance.reviewNote, reason.text),
          reviewCodes: mergeCodes(before.provenance.reviewCodes, [reason.code]),
        },
      });
      // `stale` is already a stable boolean, so it answers "new?" directly.
      review.push({ id, reason: reason.text, code: reason.code, isNew: !wasStale });
      continue;
    }

    const family = feed ? matchFamily(feed.sourceKey, allowlist) : null;
    const providerId = override?.providerId ?? feed?.providerId ?? before?.providerId;
    if (!providerId) continue;

    // A specialized model's group: decided in the override, or read from an
    // OpenAI id (`-healthcare`, `-law`, `rosalind`, `-cyber`) so a new one the
    // feed carries is labeled the morning it arrives.
    const tag = override?.specialty
      ? { specialty: override.specialty, basedOn: override.basedOn }
      : inferSpecialty(id, providerId);
    const specialty = tag?.specialty;
    const basedOn = tag?.basedOn;

    // A configuration of a model the catalog lists (`gpt-6-luna-healthcare` of
    // `gpt-6-luna`) that OpenAI gives no limits of its own takes its twin's,
    // and says so. Recomputed every run, so it follows the twin.
    const twin = basedOn
      ? (previousById.get(basedOn) ?? twinFromOverride(overrideById.get(basedOn)))
      : undefined;
    const inherited =
      !override?.contextWindow && twin && twin.contextWindow > 0
        ? {
            contextWindow: twin.contextWindow,
            ...(twin.maxInput !== undefined ? { maxInput: twin.maxInput } : {}),
            ...(twin.maxOutput !== undefined ? { maxOutput: twin.maxOutput } : {}),
            limitsSource: twin.limitsSource ?? `https://developers.openai.com/api/docs/models/${twin.id}`,
            limitsNote:
              `OpenAI publishes no separate limits for this configuration; shown with those of ` +
              `${twin.displayName}, the model it is based on.`,
          }
        : undefined;

    // Do not invent a total context from an input-only upstream value, or the
    // generic 128K fallback, for a newly captured OpenAI model.
    // It is left out and flagged, never added with a guess: one new model must
    // not stop every other price from refreshing (2026-12-15 to 12-17 it did).
    if (providerId === 'openai' && !override?.contextWindow && !inherited && !before?.contextWindow) {
      review.push({
        id,
        reason:
          'new OpenAI model left out until its context window is confirmed from OpenAI (add an override)',
        code: 'needs-first-party-limits',
        isNew: true,
      });
      continue;
    }
    const reportedInput = override?.pricing?.input ?? feed?.inputPerMillion;
    const reportedOutput = override?.pricing?.output ?? feed?.outputPerMillion;
    if (typeof reportedInput !== 'number' || typeof reportedOutput !== 'number') continue;
    // Where the vendor's own table shows no cached-input price, a figure that
    // only the feed carries is not published: the vendor page wins.
    const unpublishedCached = override?.pricing?.noCachedInputPrice === true;
    const reportedCached = unpublishedCached
      ? undefined
      : (override?.pricing?.cachedInput ?? feed?.cachedInputPerMillion);
    const source: Model['provenance']['source'] = override?.vendorVerified
      ? 'vendor'
      : feed
        ? 'litellm'
        : 'vendor';

    const reasons: Reason[] = [];
    const overrideSuppliesBasePrice =
      override?.pricing?.input !== undefined || override?.pricing?.output !== undefined;

    // A price only the feed vouches for. A large move is held at yesterday's
    // figure until a second source agrees: one bad entry in a community file
    // must not become the published price, and warning about it after the fact
    // proved too late. A row that says "read on the vendor's page" is held for
    // any move at all, because the feed cannot move what the page confirmed.
    const reported: Rates = {
      input: reportedInput,
      output: reportedOutput,
      ...(reportedCached !== undefined ? { cachedInput: reportedCached } : {}),
    };
    const feedOnly = feed !== undefined && !overrideSuppliesBasePrice;
    const reading = vendorReadingById.get(id);
    const peer = feedOnly ? openrouter.get(comparisonKey(feed.sourceKey)) : undefined;
    const onPage = reading?.page !== undefined && ratesAgree(reported, reading.page, before?.pricing);
    const confirmed =
      onPage ||
      (!override?.vendorVerified &&
        [override?.confirmedPrice, peer && ratesOf(peer)].some(
          (source) => source !== undefined && ratesAgree(reported, source, before?.pricing),
        ));
    const move = before ? largestMove(before.pricing, reported) : 0;
    const held =
      before !== undefined &&
      feedOnly &&
      !confirmed &&
      move > (override?.vendorVerified ? 0 : CHANGE_REVIEW_THRESHOLD);
    const input_ = held ? before.pricing.input : reported.input;
    const output = held ? before.pricing.output : reported.output;
    const cachedInput = unpublishedCached
      ? undefined
      : held
        ? (override?.pricing?.cachedInput ?? before.pricing.cachedInput)
        : reported.cachedInput;
    const pendingChange = held
      ? {
          ...reported,
          reportedOn: sameRates(before.provenance.pendingChange, reported)
            ? before.provenance.pendingChange!.reportedOn
            : isoDate,
        }
      : undefined;
    // The page now prints the figure the feed moved to, so its disagreement
    // was with the old price and is settled by publishing the new one.
    const settledByPage = feedOnly && !held && move > 0 && onPage && !reading?.pagePromo;

    // Rung 1 still wins, but rung 2 must remain a drift detector. Without this
    // comparison a literal vendor override could mask a later repricing
    // forever while the daily run continued to report success.
    //
    // While a promotional window is open, third-party feeds report the
    // promo rate (what is actually being billed), not the list price. Compare
    // against whichever one is currently in force so an intentional intro
    // rate doesn't read as drift for the entire length of the promotion.
    if (feed && overrideSuppliesBasePrice) {
      const expected = override?.pricing
        ? effectivePricing(override.pricing as Model['pricing'], generatedAt)
        : undefined;
      const expectedInput = expected?.input ?? override?.pricing?.input;
      const expectedOutput = expected?.output ?? override?.pricing?.output;
      const inputGap = expectedInput === undefined ? 0 : relativeGap(expectedInput, feed.inputPerMillion);
      const outputGap = expectedOutput === undefined ? 0 : relativeGap(expectedOutput, feed.outputPerMillion);
      if (inputGap > DISAGREEMENT_THRESHOLD || outputGap > DISAGREEMENT_THRESHOLD) {
        reasons.push({
          code: 'override-drift',
          text:
            `vendor override differs from the automated feed (${formatPct(Math.max(inputGap, outputGap))}): ` +
            `$${feed.inputPerMillion}/$${feed.outputPerMillion} vs $${input_}/$${output}`,
        });
      }
    }

    if (override?.vendorVerified && override.lastVerified) {
      const verifiedAt = Date.parse(`${override.lastVerified}T00:00:00Z`);
      const ageDays = Math.floor((generatedAt.getTime() - verifiedAt) / 86_400_000);
      if (Number.isFinite(ageDays) && ageDays > VENDOR_REVIEW_MAX_AGE_DAYS) {
        reasons.push({
          code: 'vendor-verification-stale',
          text: `vendor verification is ${ageDays} days old — re-read the first-party pricing page`,
        });
      }
      // The morning's reading of that page. A disagreement never rewrites the
      // record — the page is evidence, the override is the claim — it puts both
      // figures in front of a person.
      // A person who re-read the page after the machine did, and changed the
      // record to match it, has already answered the disagreement: the
      // reading compared the page against a record that no longer exists.
      // Only a lastVerified date strictly after the reading's own date counts,
      // so a same-day hand edit cannot silence that morning's mismatch.
      const mismatch = reading?.status === 'mismatch' && !settledByPage ? reading : undefined;
      const readAt = vendorCheck ? Date.parse(vendorCheck.checkedAt) : Number.NaN;
      const supersededByHandReading = Number.isFinite(readAt) && verifiedAt > readAt;
      if (mismatch && !supersededByHandReading) {
        reasons.push({
          code: 'vendor-page-mismatch',
          text: `the vendor's own page disagrees with the record — ${mismatch.detail}`,
        });
      }
    }

    // The vendor says the model is gone. A price check cannot see this — the
    // pricing table can keep printing a rate long after the shutdown — so it
    // comes from the deprecation pages. It never archives the row itself:
    // that stays a deliberate edit quoting the vendor, and once made, the
    // `status: "deprecated"` branch above stops this from firing.
    const shutdown = shutdownById.get(id);
    if (shutdown) {
      reasons.push({
        code: 'vendor-shutdown',
        text:
          `${shutdown.source} lists \`${shutdown.vendorName}\` as shut down on ${shutdown.date} — ` +
          'archive it (status "deprecated" with a $note quoting the page)',
      });
    }

    // Rung 3: independent cross-check. Never overwrites, only raises a hand.
    if (peer) {
      const inputGap = relativeGap(input_, peer.inputPerMillion);
      const outputGap = relativeGap(output, peer.outputPerMillion);
      if (inputGap > DISAGREEMENT_THRESHOLD || outputGap > DISAGREEMENT_THRESHOLD) {
        reasons.push({
          code: 'openrouter-disagreement',
          text:
            `OpenRouter disagrees (${formatPct(Math.max(inputGap, outputGap))}): ` +
            `$${peer.inputPerMillion}/$${peer.outputPerMillion} vs $${input_}/$${output}`,
        });
      }
    }

    // Rung 4: sanity rules against yesterday's published numbers.
    const raisedBefore = before?.provenance.reviewCodes ?? [];
    if (before && pendingChange) {
      reasons.push({
        code: 'change-pending',
        text:
          `the price feed moved ${formatPct(move)} (${showRates(before.pricing)} -> ${showRates(reported)}, ` +
          `reported ${pendingChange.reportedOn}); still showing ${showRates(before.pricing)} until ` +
          (override?.vendorVerified
            ? "the vendor's own page agrees"
            : "the vendor's page or a second source agrees"),
      });
    } else if (before && !feedOnly) {
      const inputMove = relativeGap(before.pricing.input, input_);
      const outputMove = relativeGap(before.pricing.output, output);
      if (inputMove > CHANGE_REVIEW_THRESHOLD || outputMove > CHANGE_REVIEW_THRESHOLD) {
        reasons.push({
          code: 'day-move',
          text:
            `price moved ${formatPct(Math.max(inputMove, outputMove))} in one day ` +
            `($${before.pricing.input}/$${before.pricing.output} -> $${input_}/$${output})`,
        });
      }
    } else if (before && raisedBefore.includes('day-move') && !confirmed) {
      // Published before changes were held, and never settled.
      reasons.push({
        code: 'day-move',
        text: 'price moved more than half in one day and no second source has confirmed it since',
      });
    }
    if (!override && (before ? raisedBefore.includes('new-model') && !confirmed : previous)) {
      // Raised the morning it appears, and kept until a second source prints
      // the same rates or a person writes an override for it.
      // Only interesting once there is a published catalog to be new *against*;
      // on a cold start every model is "new" and the flag would be noise.
      const group = specialty ? specialtyInfo({ specialty })?.label : undefined;
      reasons.push({
        code: 'new-model',
        text: group
          ? `new specialized model (${group}${basedOn ? `, based on ${basedOn}` : ''}) — confirm name, rates and access`
          : feed?.auto
            ? "new model captured by its vendor's own label — confirm name and rates"
            : 'new model discovered by pattern match — confirm name and rates',
      });
    }

    // Limits a reviewer recorded as an estimate give way to the feed's the
    // morning it publishes both ceilings. OpenAI's model pages give the total
    // context as input plus output (922,000 + 128,000 = 1,050,000), so the
    // total is their sum. Flagged once, so a person moves it into the override.
    const feedLimits =
      override?.limitsEstimated && feed?.maxInput !== undefined && feed.maxOutput !== undefined
        ? {
            maxInput: feed.maxInput,
            maxOutput: feed.maxOutput,
            contextWindow: feed.maxInput + feed.maxOutput,
          }
        : undefined;
    if (feedLimits) {
      reasons.push({
        code: 'estimated-limits-replaced',
        text:
          `the feed now gives limits for this model (${feedLimits.maxInput} in / ${feedLimits.maxOutput} out), ` +
          'replacing the estimate — confirm against OpenAI and update the override',
      });
    }

    const tokenizer = override?.tokenizer ??
      family?.tokenizer ??
      before?.tokenizer ?? {
        kind: 'approx' as const,
        charsPerToken: 3.8,
        cjkCharsPerToken: 1.5,
      };

    const standing: Model['pricing'] = {
      input: input_,
      output,
      ...(cachedInput !== undefined ? { cachedInput } : {}),
      ...(override?.pricing?.cacheWrite !== undefined ? { cacheWrite: override.pricing.cacheWrite } : {}),
      ...(override?.pricing?.cacheWrite1h !== undefined
        ? { cacheWrite1h: override.pricing.cacheWrite1h }
        : {}),
      ...(override?.pricing?.cacheStoragePerMillionTokenHour !== undefined
        ? { cacheStoragePerMillionTokenHour: override.pricing.cacheStoragePerMillionTokenHour }
        : {}),
      ...(override?.pricing?.batchDiscount !== undefined
        ? { batchDiscount: override.pricing.batchDiscount }
        : {}),
      ...(override?.pricing?.batchCachedInputDiscount !== undefined
        ? { batchCachedInputDiscount: override.pricing.batchCachedInputDiscount }
        : {}),
      ...(override?.pricing?.noBatchDiscount === true ? { noBatchDiscount: true } : {}),
      ...(unpublishedCached ? { noCachedInputPrice: true } : {}),
      // A promotion is published through its last day and not after. The engine
      // already stops applying it on the morning after (`effectivePricing`), so
      // the price a visitor is billed is right either way; what an expired block
      // used to do was fail catalog validation, which held the whole morning's
      // catalog back until somebody deleted a block of data by hand. The
      // override keeps the block (it is the record of what the vendor offered)
      // and the vendor-page check still compares the base price it falls back to.
      ...(override?.pricing?.intro && override.pricing.intro.until >= isoDate
        ? { intro: override.pricing.intro }
        : {}),
      ...(override?.pricing?.longContext ? { longContext: override.pricing.longContext } : {}),
      ...(override?.pricing?.scheduled ? { scheduled: override.pricing.scheduled } : {}),
      ...(override?.pricing?.ratesApply ? { ratesApply: override.pricing.ratesApply } : {}),
      ...(override?.pricing?.rateOptions ? { rateOptions: override.pricing.rateOptions } : {}),
    };
    // An announced change becomes the price on its day, with nobody editing data.
    const pricing = withScheduled(standing, new Date(`${isoDate}T00:00:00Z`));

    // "Last changed" is what the freshness badge should actually show: the day
    // the numbers moved, not the day a job happened to run. So it is carried
    // forward untouched unless this model's own pricing differs from what is
    // published — and "differs" is `pricingChanged`, the same comparison the
    // changelog uses, so the two cannot drift apart.
    //
    // Note what is deliberately absent: a `?? isoDate` fallback. A published
    // row that carries no `lastChanged` (one written before the field existed,
    // say) keeps none. Stamping today on it would assert a change that did not
    // happen, and a date that claims everything moved this morning is worth
    // less than an empty field.
    //
    // Second guard: a number that moves in the same run the *source* moved is a
    // correction, not a vendor repricing. Switching Grok from `docs.x.ai/docs/
    // models` to the real pricing page dropped a cached-input rate from 0.5 to
    // 0.3 — xAI had not touched it; we had simply been reading the wrong page.
    // Suppressing here can hide a genuine same-day move, and that trade is
    // deliberate: on a catalog whose whole claim is provenance, announcing a
    // change nobody made costs more than missing one by a day. The next run
    // reads the same source and catches it.
    const sourceMoved =
      before !== undefined &&
      (before.provenance.source !== source ||
        before.provenance.verifiedUrl !== (override?.verifiedUrl ?? undefined));

    // A model that has just appeared has no prior rate, so nothing moved: it
    // gets no date at all. The old `!before ? isoDate` branch would have put
    // "PRICES CHANGED <today>" on the panel the first time any vendor shipped
    // a model — the same false positive by a different route. `diff.added`
    // already records the arrival, which is the honest way to say it.
    const lastChanged = !before
      ? undefined
      : pricingChanged(before.pricing, pricing) && !sourceMoved
        ? isoDate
        : before.provenance.lastChanged;

    if (before && sourceMoved && pricingChanged(before.pricing, pricing)) {
      corrections.push({ id, from: before.provenance.verifiedUrl, to: override?.verifiedUrl });
    }

    const model: Model = {
      id,
      providerId,
      displayName:
        override?.displayName ??
        before?.displayName ??
        prettyName(feed?.sourceKey ?? id, family?.stripPrefix ?? undefined),
      status:
        override?.status ??
        (before?.provenance.stale
          ? (before.provenance.statusBeforeStale ?? before.status)
          : before?.status) ??
        'current',
      contextWindow:
        feedLimits?.contextWindow ??
        override?.contextWindow ??
        inherited?.contextWindow ??
        feed?.contextWindow ??
        before?.contextWindow ??
        128_000,
      pricing,
      tokenizer,
      capabilities: override?.capabilities ??
        feed?.capabilities ??
        family?.capabilities ??
        before?.capabilities ?? { reasoning: false, vision: false },
      provenance: {
        source,
        // A held price was not confirmed by anything today, so it keeps its
        // date. One the vendor's page settled this morning was read today.
        lastVerified: held
          ? before.provenance.lastVerified
          : settledByPage && override?.vendorVerified
            ? isoDate
            : (override?.lastVerified ?? isoDate),
        ...(lastChanged ? { lastChanged } : {}),
        ...(pendingChange ? { pendingChange } : {}),
        ...(override?.verifiedUrl ? { verifiedUrl: override.verifiedUrl } : {}),
        ...(reasons.length > 0
          ? {
              needsReview: true,
              reviewNote: reasons.map((r) => r.text).join('; '),
              reviewCodes: reasons.map((r) => r.code),
            }
          : {}),
      },
      ...(override?.aliasOf ? { aliasOf: override.aliasOf } : {}),
      ...(override?.releaseDate ? { releaseDate: override.releaseDate } : {}),
      ...((feedLimits?.maxInput ?? override?.maxInput ?? inherited?.maxInput ?? before?.maxInput) !==
      undefined
        ? { maxInput: feedLimits?.maxInput ?? override?.maxInput ?? inherited?.maxInput ?? before?.maxInput }
        : {}),
      ...((override?.limitsSource ?? inherited?.limitsSource ?? before?.limitsSource)
        ? { limitsSource: override?.limitsSource ?? inherited?.limitsSource ?? before?.limitsSource }
        : {}),
      ...((feedLimits?.maxOutput ??
      override?.maxOutput ??
      inherited?.maxOutput ??
      feed?.maxOutput ??
      before?.maxOutput)
        ? {
            maxOutput:
              feedLimits?.maxOutput ??
              override?.maxOutput ??
              inherited?.maxOutput ??
              feed?.maxOutput ??
              before?.maxOutput,
          }
        : {}),
      ...(feedLimits
        ? {
            limitsNote:
              "OpenAI has not published this model's limits; the input and output ceilings are the LiteLLM " +
              "feed's, and the context window is their sum, as on OpenAI's own model pages.",
          }
        : override?.limitsEstimated
          ? { limitsEstimated: true, ...(override.limitsNote ? { limitsNote: override.limitsNote } : {}) }
          : override?.limitsNote
            ? { limitsNote: override.limitsNote }
            : inherited && !override?.contextWindow
              ? { limitsNote: inherited.limitsNote }
              : {}),
      // Never scored: a specialized model is not compared on the value map.
      ...(override?.capabilityIndex !== undefined && !specialty
        ? { capabilityIndex: override.capabilityIndex }
        : {}),
      ...(specialty
        ? {
            specialty,
            ...(basedOn ? { basedOn } : {}),
            access: isSpecialty(specialty)
              ? SPECIALTIES[specialty].access
              : 'Check with the vendor whether your account can use it.',
          }
        : {}),
    };

    // A new row is judged alone, before it can stop the morning: one typing
    // mistake in someone else's file must not hold back every other price.
    if (!before && previous) {
      const problems = newRowProblems(model, allowlist.providers, generatedAt);
      if (problems.length > 0) {
        review.push({
          id: id.slice(0, 40),
          reason: `new model held back, not published: ${problems.join('; ').slice(0, 300)}`,
          code: 'held-back',
          isNew: true,
        });
        continue;
      }
    }

    models.push(model);
    for (const reason of reasons) {
      review.push({
        id,
        reason: reason.text,
        code: reason.code,
        isNew: !wasAlreadyRaised(before, reason),
      });
    }
  }

  // Second pass, once every row exists: a configuration must point at a model
  // that is really there, and a healthcare or legal configuration that costs
  // something different from the model it is based on is worth a person's
  // look (flagged, never blocked: OpenAI may price them apart one day).
  const merged = new Map(models.map((m) => [m.id, m]));
  for (const model of models) {
    if (model.basedOn === undefined) continue;
    const twin = merged.get(model.basedOn);
    if (!twin || twin.specialty !== undefined) {
      delete model.basedOn;
      continue;
    }
    if (
      (model.specialty === 'healthcare' || model.specialty === 'legal') &&
      model.status !== 'deprecated' &&
      !samePriceAs(model, twin)
    ) {
      const reason: Reason = {
        code: 'specialty-price-differs',
        text:
          `${model.specialty} configuration priced differently from ${twin.id} ` +
          `($${model.pricing.input}/$${model.pricing.output} vs $${twin.pricing.input}/$${twin.pricing.output}) — confirm on OpenAI's pricing page`,
      };
      const before = previousById.get(model.id);
      model.provenance = {
        ...model.provenance,
        needsReview: true,
        reviewNote: mergeNote(model.provenance.reviewNote, reason.text),
        reviewCodes: mergeCodes(model.provenance.reviewCodes, [reason.code]),
      };
      review.push({
        id: model.id,
        reason: reason.text,
        code: reason.code,
        isNew: !wasAlreadyRaised(before, reason),
      });
    }
  }

  const usedProviders = new Set(models.map((m) => m.providerId));
  const catalog: PricingCatalog = {
    schemaVersion: SCHEMA_VERSION,
    generatedAt: generatedAt.toISOString(),
    providers: allowlist.providers.filter((p) => usedProviders.has(p.id)),
    models: models.sort((a, b) => a.id.localeCompare(b.id)),
  };

  return { catalog, review, stale: staleIds, corrections };
}

/** The limits an override records for a model the catalog has not published yet. */
function twinFromOverride(override: Override | undefined): Model | undefined {
  if (!override?.contextWindow) return undefined;
  return {
    id: override.id,
    displayName: override.displayName ?? override.id,
    contextWindow: override.contextWindow,
    ...(override.maxInput !== undefined ? { maxInput: override.maxInput } : {}),
    ...(override.maxOutput !== undefined ? { maxOutput: override.maxOutput } : {}),
    ...(override.limitsSource ? { limitsSource: override.limitsSource } : {}),
  } as Model;
}

/** Keep an existing note but do not repeat a reason already recorded in it. */
function mergeNote(existing: string | undefined, reason: string): string {
  if (!existing) return reason;
  return existing.includes(reason) ? existing : `${existing}; ${reason}`;
}

/** Union of review codes — order-stable and duplicate-free. */
function mergeCodes(existing: string[] | undefined, incoming: ReviewCode[]): string[] {
  return [...new Set([...(existing ?? []), ...incoming])];
}

/** Strip every figure, so two renderings of the same standing reason compare
 *  equal. Only used for rows published before `reviewCodes` existed. */
function stem(text: string): string {
  return text.replace(/[\d.,$%]+/g, '');
}

/** Has a reason of this kind already been raised against the published row?
 *
 *  Keyed on the code. Rows published before `reviewCodes` existed carry only
 *  the note, so those fall back to comparing the note's *stem* — without that
 *  fallback the first run after this change would re-raise every standing flag
 *  and open exactly the pull request this change exists to prevent. */
function wasAlreadyRaised(before: Model | undefined, reason: Reason): boolean {
  const codes = before?.provenance.reviewCodes;
  if (codes && codes.length > 0) return codes.includes(reason.code);
  return stem(before?.provenance.reviewNote ?? '').includes(stem(reason.text));
}

type Rates = Pick<Model['pricing'], 'input' | 'output' | 'cachedInput'>;

function ratesOf(rate: RawRate): Rates {
  return {
    input: rate.inputPerMillion,
    output: rate.outputPerMillion,
    ...(rate.cachedInputPerMillion !== undefined ? { cachedInput: rate.cachedInputPerMillion } : {}),
  };
}

function sameRates(a: Rates | undefined, b: Rates): boolean {
  return a !== undefined && a.input === b.input && a.output === b.output && a.cachedInput === b.cachedInput;
}

/** How far a price moved, as a share of the price it moved from: $1.00 to
 *  $1.60 is 60%. (`relativeGap` compares two sources, where neither is the
 *  starting point, and would call the same rise 38%.) */
export function moveSize(from: number, to: number): number {
  if (from === to) return 0;
  return from === 0 ? 1 : Math.abs(to - from) / Math.abs(from);
}

/** The biggest move of any rate both sides carry. */
function largestMove(from: Rates, to: Rates): number {
  return Math.max(
    moveSize(from.input, to.input),
    moveSize(from.output, to.output),
    from.cachedInput !== undefined && to.cachedInput !== undefined
      ? moveSize(from.cachedInput, to.cachedInput)
      : 0,
  );
}

/**
 * Whether a second source prints the rates the feed reports. A source silent
 * on cached input still confirms the rest, unless cached input is itself what
 * moved: silence is not agreement about the one figure in question.
 */
function ratesAgree(reported: Rates, source: Rates, published: Rates | undefined): boolean {
  if (!closeEnough(reported.input, source.input) || !closeEnough(reported.output, source.output))
    return false;
  if (reported.cachedInput === undefined) return true;
  if (source.cachedInput !== undefined) return closeEnough(reported.cachedInput, source.cachedInput);
  return published?.cachedInput === undefined || closeEnough(reported.cachedInput, published.cachedInput);
}

function showRates(rates: Rates): string {
  return `$${rates.input}/$${rates.output}${rates.cachedInput !== undefined ? ` (cached $${rates.cachedInput})` : ''}`;
}

export function relativeGap(a: number, b: number): number {
  const base = Math.max(Math.abs(a), Math.abs(b));
  if (base === 0) return 0;
  return Math.abs(a - b) / base;
}

function formatPct(fraction: number): string {
  return `${Math.round(fraction * 100)}%`;
}
