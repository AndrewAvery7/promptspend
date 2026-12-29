/**
 * The day the generated pages price themselves on.
 *
 * Pages are priced on the catalog's own date and not the clock, so that two
 * builds of one commit are identical. But a promotion ends at midnight UTC and
 * the next sync is hours later, and until then a rebuild would print the price
 * that has just ended, while the calculator already shows the regular one.
 *
 * So `scripts/turn-site-date.ts` runs just after midnight and, on a day a
 * promotion has ended, records that day in `data/site-date.json`. Pages use
 * whichever is later, the catalog's date or that day. Recorded in a file, it
 * holds for every build of that commit, and no page claims its prices were
 * checked that day: those dates come from the catalog.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Model, PricingCatalog } from '../../src/lib/pricing/types';

export const SITE_DATE_FILE = 'data/site-date.json';
const PATH = resolve(dirname(fileURLToPath(import.meta.url)), '../..', SITE_DATE_FILE);
const DAY_MS = 86_400_000;

export function recordedDay(text: string = readFileSync(PATH, 'utf8')): string {
  const { pricesAsOf } = JSON.parse(text) as { pricesAsOf?: unknown };
  if (typeof pricesAsOf !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(pricesAsOf)) {
    throw new Error(`${SITE_DATE_FILE} needs a "pricesAsOf" day, such as "2027-01-01".`);
  }
  return pricesAsOf;
}

export function siteDate(catalog: Pick<PricingCatalog, 'generatedAt'>, day: string = recordedDay()): Date {
  return new Date(Math.max(Date.parse(catalog.generatedAt), Date.parse(`${day}T00:00:00Z`)));
}

/**
 * The first full day at the regular price, for the latest promotion that ended
 * after the pages were last priced. Null when none has, which is most days, and
 * whenever the pages are already past it.
 */
export function dayToTurnTo(
  models: readonly Pick<Model, 'pricing'>[],
  pricedOn: Date,
  now: Date,
): string | null {
  const ended = models.flatMap(({ pricing }) => {
    if (!pricing.intro) return [];
    const regularFrom = Date.parse(`${pricing.intro.until}T00:00:00Z`) + DAY_MS;
    return regularFrom > pricedOn.getTime() && regularFrom <= now.getTime() ? [regularFrom] : [];
  });
  return ended.length === 0 ? null : new Date(Math.max(...ended)).toISOString().slice(0, 10);
}
