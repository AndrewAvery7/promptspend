/**
 * The SEO rules every video page must meet, on top of the ones all generated
 * pages share (scripts/check-seo.ts). Pure, so it is tested on its own.
 *
 * - Every page under /video/ carries a BreadcrumbList.
 * - A model page carries a Product whose every Offer is priced per second: a
 *   UnitPriceSpecification for a reference quantity of one second (unit SEC).
 * - The two list pages carry a CollectionPage with an ItemList.
 * - No title or description mentions tokens, and the structured data states
 *   no per-token price: the video section is priced per second, and a
 *   per-token figure there would be the mixing of units the section exists to
 *   avoid. (An answer may say a vendor bills by video tokens; it may not quote
 *   a rate.)
 */
import { PER_TOKEN_PRICE } from './image-seo';

export type VideoPageKind = 'index' | 'compare-index' | 'model' | 'comparison';

/** Which video page a site path is, or null if it is not one. */
export function videoPageKind(path: string): VideoPageKind | null {
  if (!path.startsWith('/video/')) return null;
  const parts = path.split('/').filter(Boolean);
  if (parts.length === 1) return 'index';
  if (parts.length === 2) return parts[1] === 'compare' ? 'compare-index' : 'model';
  if (parts.length === 3 && parts[1] === 'compare') return 'comparison';
  return null;
}

interface LdNode {
  '@type'?: string;
  offers?: unknown;
  mainEntity?: unknown;
}

export function videoPageProblems(
  path: string,
  page: { title: string; description: string; graph: readonly LdNode[] },
): string[] {
  const kind = videoPageKind(path);
  if (kind === null) return [];
  const problems: string[] = [];
  const say = (message: string) => problems.push(`${path} ${message}`);
  const of = (type: string) => page.graph.filter((node) => node['@type'] === type);

  if (of('BreadcrumbList').length === 0) say('has no BreadcrumbList');
  if (/\btokens?\b/i.test(page.title)) say('mentions tokens in its title; video prices are per second');
  if (/\btokens?\b/i.test(page.description))
    say('mentions tokens in its description; video prices are per second');
  if (PER_TOKEN_PRICE.test(JSON.stringify(page.graph)))
    say('states a per-token price in its structured data');

  if (kind === 'model') {
    const product = of('Product')[0];
    const offers = Array.isArray(product?.offers) ? (product.offers as Record<string, unknown>[]) : [];
    if (!product) say('has no Product');
    else if (offers.length === 0) say('has a Product with no offers');
    for (const offer of offers) {
      const spec = offer.priceSpecification as
        | { '@type'?: string; referenceQuantity?: { value?: number; unitCode?: string; unitText?: string } }
        | undefined;
      if (
        spec?.['@type'] !== 'UnitPriceSpecification' ||
        spec.referenceQuantity?.value !== 1 ||
        spec.referenceQuantity.unitCode !== 'SEC' ||
        spec.referenceQuantity.unitText !== 'second'
      ) {
        say(`has an offer not priced per second: ${String(offer.name ?? '(unnamed)')}`);
      }
    }
  }
  if (kind === 'index' || kind === 'compare-index') {
    const list = of('CollectionPage')[0]?.mainEntity as
      { '@type'?: string; itemListElement?: unknown[] } | undefined;
    if (list?.['@type'] !== 'ItemList' || (list.itemListElement ?? []).length === 0) {
      say('has no CollectionPage with an ItemList');
    }
  }
  return problems;
}
