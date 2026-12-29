/**
 * When a promotion that has run out may be announced as over.
 *
 * The date in the catalog is the vendor's plan, not the event. Vendors do not
 * say which time zone it is in, they leave the offer on the page a while longer,
 * and they extend it at the last minute. On December 28, 2026 the date alone
 * would have told people "SubQ Savant 1.4 promotion ended: price up 100%" while
 * the vendor's page still showed the sale, which was then extended.
 *
 * So an ending waits until all of this is true:
 *
 *   - it is past 12:00 UTC on the day after, when the date is over everywhere;
 *   - the row is not flagged for review;
 *   - the vendor's page, read after the end, no longer shows the promotion. A
 *     page that cannot be read gets one more day.
 *
 * While it waits, subscribers are taken to know what they were last told: the
 * promotion is on. That matters twice over. The sync takes an expired promotion
 * out of the catalog the next morning, and the run that held the news back then
 * becomes the starting point for the next, so a plain comparison would lose it.
 * And an extension found meanwhile has to read "extended", not "ended" and then
 * "started". Hence the look back through the catalog's own history.
 */

import type { Model, PricingCatalog } from '../../src/lib/pricing/types';
import type { HeldPromotions, LapsedPromotion } from './notify';
import { closeEnough, type VendorCheckItem, type VendorCheckReport } from './vendor-check';

/** The catalog as published from `at` until the next version. */
export interface CatalogVersion {
  at: Date;
  catalog: PricingCatalog;
}

/** Everything one run could see. */
export interface Sighting {
  at: Date;
  catalog: PricingCatalog;
  /** The last reading of the vendors' own pages, when there is one. */
  reading?: Pick<VendorCheckReport, 'checkedAt' | 'items'>;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * An ending still in doubt after this long is no longer news. The row has had a
 * review flag, and so an open issue, for all of that time.
 */
export const HOLD_LIMIT_MS = 14 * DAY_MS;

const dayOf = (at: Date): string => at.toISOString().slice(0, 10);

/** 12:00 UTC on the day after: midnight has passed in every time zone. */
function overEverywhere(until: string): Date {
  return new Date(Date.parse(`${until}T12:00:00Z`) + DAY_MS);
}

/**
 * Promotions that were in force and have since run out or been withdrawn.
 *
 * `history` is newest first, starting with the version in force at `at`. Only a
 * model's latest promotion counts, and only while its standard price is the one
 * it had then: a new standard price is a decision somebody made afterwards, and
 * is announced as the price change it is.
 */
export function lapsedPromotions(history: readonly CatalogVersion[], at: Date): Map<string, LapsedPromotion> {
  const lapsed = new Map<string, LapsedPromotion>();
  const seen = new Set<string>();
  const current = new Map((history[0]?.catalog.models ?? []).map((model) => [model.id, model]));
  history.forEach(({ catalog }, index) => {
    const removedAt = history[index - 1]?.at;
    for (const model of catalog.models) {
      const { intro } = model.pricing;
      if (!intro || seen.has(model.id)) continue;
      seen.add(model.id);

      const now = current.get(model.id);
      if (!now || !samePrice(now.pricing, model.pricing)) continue;
      const withdrawn = removedAt !== undefined && dayOf(removedAt) <= intro.until;
      if (!withdrawn && dayOf(at) <= intro.until) continue;
      const announceFrom = withdrawn ? removedAt : overEverywhere(intro.until);
      lapsed.set(model.id, { intro, withdrawn, announceFrom });
    }
  });
  return lapsed;
}

type Price = Pick<Model['pricing'], 'input' | 'output'>;

/** Held for so long that it is no longer news, whatever the page turns out to say. */
const tooOld = (promotion: LapsedPromotion, at: Date): boolean =>
  at.getTime() - promotion.announceFrom.getTime() > HOLD_LIMIT_MS;

const samePrice = (a: Price, b: Price): boolean => a.input === b.input && a.output === b.output;
const readsAs = (a: Price, b: Price): boolean =>
  closeEnough(a.input, b.input) && closeEnough(a.output, b.output);

const itemFor = (seen: Sighting, id: string): VendorCheckItem | undefined =>
  seen.reading?.items.find((item) => item.id === id);

/** Why a run may not yet say that this promotion is over, or null when it may. */
export function reasonToWait(id: string, promotion: LapsedPromotion, seen: Sighting): string | null {
  if (seen.at < promotion.announceFrom) {
    return `the date is not over everywhere until ${promotion.announceFrom.toISOString().slice(0, 16)}Z`;
  }
  const model = seen.catalog.models.find((candidate) => candidate.id === id);
  if (model?.provenance.needsReview) return 'the row is flagged for review';

  // A row no vendor page is read for has only the date to go by.
  const item = itemFor(seen, id);
  if (!item) return null;
  if (!promotion.withdrawn && seen.reading!.checkedAt.slice(0, 10) <= promotion.intro.until) {
    return "the vendor's page has not been read since the end date";
  }
  if (item.pagePromo || (item.page && readsAs(item.page, promotion.intro))) {
    return "the vendor's page still shows the promotional price";
  }
  // One bad reading gets a second morning. After that the stated date decides,
  // and the message claims no more than that.
  const secondMorning = promotion.announceFrom.getTime() + DAY_MS;
  if (item.status === 'unconfirmed' && !item.page && seen.at.getTime() < secondMorning) {
    return "the vendor's page could not be read today";
  }
  return null;
}

/** The day the vendor's page was read after the end and showed the standard price, if it was. */
function checkedOn(id: string, promotion: LapsedPromotion, seen: Sighting): string | undefined {
  const item = itemFor(seen, id);
  const standard = seen.catalog.models.find((model) => model.id === id)?.pricing;
  const day = seen.reading?.checkedAt.slice(0, 10);
  const shown =
    item?.status === 'confirmed' && !item.pagePromo && item.page && standard && readsAs(item.page, standard);
  return shown && day! > promotion.intro.until ? day : undefined;
}

export interface Holds extends HeldPromotions {
  before: Map<string, LapsedPromotion>;
  after: Map<string, LapsedPromotion>;
  /** For the log: what is being held back, and why. */
  waiting: { modelId: string; until: string; reason: string }[];
}

/**
 * Which promotions subscribers still believe in, at the starting point and now.
 *
 * `earlierRuns` are the successful runs up to and including the starting point.
 * An ending any of them was free to announce has been announced, whatever has
 * happened to the row since: a flag raised in February must not bring a sale
 * from December back.
 */
export function heldPromotions(
  before: Sighting & { history: readonly CatalogVersion[] },
  after: Sighting & { history: readonly CatalogVersion[] },
  earlierRuns: () => readonly Sighting[] = () => [],
): Holds {
  const holds: Holds = { before: new Map(), after: new Map(), checkedOn: new Map(), waiting: [] };
  const lapsedBefore = lapsedPromotions(before.history, before.at);
  const lapsedAfter = lapsedPromotions(after.history, after.at);
  if (lapsedBefore.size + lapsedAfter.size === 0) return holds;

  const runs = [before, ...earlierRuns()];
  const told = (id: string, promotion: LapsedPromotion) =>
    runs.some((run) => reasonToWait(id, promotion, run) === null);

  for (const [id, promotion] of lapsedBefore) {
    if (!tooOld(promotion, before.at) && !told(id, promotion)) holds.before.set(id, promotion);
  }
  for (const [id, promotion] of lapsedAfter) {
    if (told(id, promotion)) continue;
    const reason = reasonToWait(id, promotion, after);
    if (tooOld(promotion, after.at)) {
      // Given up, without ever saying something nobody could confirm: forgotten on
      // both sides, so the two compare as equal.
      if (holds.before.delete(id)) {
        holds.waiting.push({
          modelId: id,
          until: promotion.intro.until,
          reason: `never settled within ${HOLD_LIMIT_MS / DAY_MS} days, so it will not be announced`,
        });
      }
      continue;
    }
    if (reason) {
      holds.after.set(id, promotion);
      holds.waiting.push({ modelId: id, until: promotion.intro.until, reason });
      continue;
    }
    const day = checkedOn(id, promotion, after);
    if (day) holds.checkedOn.set(id, day);
  }
  return holds;
}
