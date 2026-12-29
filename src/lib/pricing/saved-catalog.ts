/**
 * The price list as it stood when this copy of the site was built.
 *
 * Shown, with its date, when the live list cannot be had. A chunk of its own:
 * nobody downloads it unless that happens.
 */
import { Catalog, usableCatalog } from './catalog';

export async function loadSavedCatalog(): Promise<Catalog> {
  const { default: saved } = await import('../../../public/data/pricing.json');
  return new Catalog(usableCatalog(saved));
}
