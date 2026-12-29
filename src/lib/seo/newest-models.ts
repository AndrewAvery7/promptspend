/**
 * The newest models, for the "Newest models" list on the home page and on
 * `/models/`.
 *
 * People search for a model's price in the days after it launches, so its page
 * needs a link from the site's strongest pages the day it is added. Nothing is
 * chosen by hand: the date is the one the page ledger recorded when the model's
 * page was first published (a model not in it yet is new in this build), new
 * flagships come first by the rule that already gives them their comparison
 * pages (`PageSet.newFlagships`), and the comparison beside each model is the
 * first one on its own page, where featured comparisons are listed first.
 */
import { untilPromoEnds } from '../pricing/promo';
import type { PageLedger } from './ledger';
import type { ModelPage, PageSet } from './pages';

export interface NewestModel {
  path: string;
  name: string;
  /** USD per million tokens, in force on the build date. */
  input: number;
  output: number;
  /** ` until Jan 3, 2027` while those rates are promotional. */
  until?: string;
  /** The catalog date the model's page was first published, YYYY-MM-DD. */
  added: string;
  /** The model's main comparison, when it has one. */
  comparison?: { path: string; label: string };
}

export const NEWEST_LIMIT = 6;
/** So one vendor's launch day can't fill the list. */
const PER_PROVIDER = 2;
/** Places kept for models that are not flagships, so the list stays about what is new. */
const OPEN_PLACES = 2;

export function newestModels(
  set: PageSet,
  ledger: PageLedger,
  asOf: Date,
  limit: number = NEWEST_LIMIT,
): NewestModel[] {
  const today = asOf.toISOString().slice(0, 10);
  const added = (page: ModelPage): string => ledger[page.path]?.published ?? today;
  const byNewest = set.models
    .filter((page) => page.model.status === 'current' && page.model.specialty === undefined)
    .sort(
      (a, b) =>
        added(b).localeCompare(added(a)) ||
        (b.model.capabilityIndex ?? 0) - (a.model.capabilityIndex ?? 0) ||
        a.id.localeCompare(b.id),
    );

  const flagships = new Set(set.newFlagships);
  const chosen: ModelPage[] = [];
  const take = (pages: readonly ModelPage[], places: number): void => {
    for (const page of pages) {
      if (chosen.length >= places) return;
      if (chosen.includes(page)) continue;
      if (chosen.filter((other) => other.providerPath === page.providerPath).length >= PER_PROVIDER) continue;
      chosen.push(page);
    }
  };
  take(
    byNewest.filter((page) => flagships.has(page.id)),
    Math.max(1, limit - OPEN_PLACES),
  );
  take(byNewest, limit);

  return chosen.map((page) => {
    const main = page.comparisons[0];
    return {
      path: page.path,
      name: page.model.displayName,
      input: page.effective.input,
      output: page.effective.output,
      ...(page.promotional ? { until: untilPromoEnds(page.model.pricing, page.effective) } : {}),
      added: added(page),
      ...(main ? { comparison: { path: main.path, label: main.label } } : {}),
    };
  });
}
