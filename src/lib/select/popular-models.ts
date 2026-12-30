import type { Catalog } from '../pricing/catalog';
import { isSpecialized } from '../pricing/specialty';
import type { Model } from '../pricing/types';

/** The vendors most visitors come to compare, in the order their models are listed. */
const VENDORS = ['anthropic', 'openai', 'google'];
const LIMIT = 4;
const PER_VENDOR = 2;
/** Below this many models the whole list is short enough to read. */
const LONG_LIST = 40;

/** Latest release first; on the same day, the stronger model. */
export function newestFirst(a: Model, b: Model): number {
  return (
    (b.releaseDate ?? '').localeCompare(a.releaseDate ?? '') ||
    (b.capabilityIndex ?? 0) - (a.capabilityIndex ?? 0) ||
    a.id.localeCompare(b.id)
  );
}

/**
 * "Popular and new", the first group in the model picker: the latest releases
 * from the best-known vendors, so the list does not open on the letter A.
 *
 * Worked out from the catalog's release dates, so a launch is at the top the
 * morning it is added and nothing here has to be kept up to date by hand.
 */
export function popularModels(catalog: Catalog): Model[] {
  if (catalog.selectableModels.length < LONG_LIST) return [];
  const newest = catalog.selectableModels
    .filter(
      (model) =>
        VENDORS.includes(model.providerId) &&
        model.status === 'current' &&
        model.releaseDate !== undefined &&
        model.provenance.stale !== true &&
        !isSpecialized(model),
    )
    .sort(newestFirst);
  const chosen: Model[] = [];
  for (const model of newest) {
    if (chosen.length === LIMIT) break;
    if (chosen.filter((other) => other.providerId === model.providerId).length < PER_VENDOR) {
      chosen.push(model);
    }
  }
  // A stable sort: within a vendor the newest stays first.
  return chosen.sort((a, b) => VENDORS.indexOf(a.providerId) - VENDORS.indexOf(b.providerId));
}
