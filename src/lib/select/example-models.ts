import { Catalog } from '../pricing/catalog';
import { isSpecialized } from '../pricing/specialty';
import type { Model } from '../pricing/types';

/** Blended list price per 1M tokens a model must stay under to be suggested. */
export const EXAMPLE_CEILING = { small: 1, mid: 5 } as const;
export type ExampleTier = keyof typeof EXAMPLE_CEILING;

/** Early-access and preview names: priced, but not what a new project starts on. */
const EARLY = /(^|[-_.])(eap|preview|beta|exp|experimental)([-_.]|$)/i;

/**
 * The models an example starts with: from each vendor, the most capable
 * general-purpose model it sells within the tier's price.
 *
 * Worked out from the catalog rather than written down. The lists this replaced
 * were ids typed by hand, and within months they suggested a retired model and
 * three that their own vendor had replaced with something better for less.
 *
 * Measured on the standard price, so a promotion starting or ending does not
 * change what an example suggests.
 */
export function exampleModels(catalog: Catalog, vendors: readonly string[], tier: ExampleTier): string[] {
  return vendors.flatMap((vendor) => {
    const best = catalog.selectableModels
      .filter(
        (model) =>
          model.providerId === vendor &&
          model.status === 'current' &&
          model.provenance.stale !== true &&
          model.capabilityIndex !== undefined &&
          !isSpecialized(model) &&
          !EARLY.test(model.id) &&
          Catalog.blendedRate(model) <= EXAMPLE_CEILING[tier],
      )
      .sort(byCapabilityThenPrice)[0];
    return best ? [best.id] : [];
  });
}

function byCapabilityThenPrice(a: Model, b: Model): number {
  return (
    (b.capabilityIndex ?? 0) - (a.capabilityIndex ?? 0) ||
    Catalog.blendedRate(a) - Catalog.blendedRate(b) ||
    a.id.localeCompare(b.id)
  );
}
