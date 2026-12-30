import { effectivePricing, rateOn, type Catalog, type Model } from '@promptspend/core';

import { countryName } from '@/lib/countries';
import { formatDay } from '@/lib/format';

export type ModelOrder = 'cheapest' | 'company' | 'newest';

/** Models whose name, company or country says every word typed. */
export function matchModels(catalog: Catalog, models: readonly Model[], query: string): Model[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...models];
  return models.filter((model) => {
    const country = catalog.provider(model)?.country;
    const text =
      `${model.displayName} ${catalog.providerName(model)} ${model.id} ${country ? countryName(country) : ''}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

/** `cost` is whatever "cheapest" means here: a month of this workload, or the list price. */
export function orderModels(
  catalog: Catalog,
  models: readonly Model[],
  order: ModelOrder,
  cost: (model: Model) => number,
): Model[] {
  const byName = (left: Model, right: Model) => left.displayName.localeCompare(right.displayName);
  const byCompany = (left: Model, right: Model) =>
    catalog.providerName(left).localeCompare(catalog.providerName(right)) || byName(left, right);
  return [...models].sort((left, right) => {
    if (order === 'company') return byCompany(left, right);
    if (order === 'newest') {
      // A model with no known date goes last rather than pretending to be old or new.
      return (right.releaseDate ?? '').localeCompare(left.releaseDate ?? '') || byName(left, right);
    }
    return cost(left) - cost(right) || byName(left, right);
  });
}

/** Input and output for a million tokens of each, at the price that applies on the day. */
export function listPrice(model: Model, asOf: Date): number {
  const { input, output } = effectivePricing(model.pricing, asOf);
  return input + output;
}

/** The last day of an intro price, and the first day after it. */
export function introPrice(model: Model, asOf: Date): { after: Date; until: string } | null {
  const until =
    rateOn(model, 'input', asOf).promo?.until ?? rateOn(model, 'output', asOf).promo?.until ?? null;
  if (!until) return null;
  const after = new Date(`${until}T12:00:00Z`);
  if (Number.isNaN(after.getTime())) return null;
  after.setUTCDate(after.getUTCDate() + 1);
  return { after, until: formatDay(until) };
}
