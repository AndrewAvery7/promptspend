/**
 * The SEO rules every image page must meet, on top of the ones all generated
 * pages share (scripts/check-seo.ts). Pure, so it is tested on its own.
 *
 * - Every page under /images/ carries a BreadcrumbList.
 * - A model page carries a Product whose every Offer is priced per image: a
 *   UnitPriceSpecification for a reference quantity of one image.
 * - The two list pages carry a CollectionPage with an ItemList.
 * - No title or description mentions tokens, and the structured data states
 *   no per-token price: the image section is priced per image, and a per-token
 *   figure there would be the mixing of units the section exists to avoid. (An
 *   answer may say a vendor bills by image tokens; it may not quote a rate.)
 */

/** A price stated per token: "per 1M tokens", "per million tokens", "/1M tokens". */
export const PER_TOKEN_PRICE =
  /(per|\/)\s*(1\s*m|1,000,000|1k|1,000|a\s+million|million|thousand)\s+tokens?/i;
export type ImagePageKind = 'index' | 'compare-index' | 'model' | 'comparison';

/** Which image page a site path is, or null if it is not one. */
export function imagePageKind(path: string): ImagePageKind | null {
  if (!path.startsWith('/images/')) return null;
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

export function imagePageProblems(
  path: string,
  page: { title: string; description: string; graph: readonly LdNode[] },
): string[] {
  const kind = imagePageKind(path);
  if (kind === null) return [];
  const problems: string[] = [];
  const say = (message: string) => problems.push(`${path} ${message}`);
  const of = (type: string) => page.graph.filter((node) => node['@type'] === type);

  if (of('BreadcrumbList').length === 0) say('has no BreadcrumbList');
  if (/\btokens?\b/i.test(page.title)) say('mentions tokens in its title; image prices are per image');
  if (/\btokens?\b/i.test(page.description))
    say('mentions tokens in its description; image prices are per image');
  if (PER_TOKEN_PRICE.test(JSON.stringify(page.graph)))
    say('states a per-token price in its structured data');

  if (kind === 'model') {
    const product = of('Product')[0];
    const offers = Array.isArray(product?.offers) ? (product.offers as Record<string, unknown>[]) : [];
    if (!product) say('has no Product');
    else if (offers.length === 0) say('has a Product with no offers');
    for (const offer of offers) {
      const spec = offer.priceSpecification as
        { '@type'?: string; referenceQuantity?: { value?: number; unitText?: string } } | undefined;
      if (
        spec?.['@type'] !== 'UnitPriceSpecification' ||
        spec.referenceQuantity?.value !== 1 ||
        spec.referenceQuantity.unitText !== 'image'
      ) {
        say(`has an offer not priced per image: ${String(offer.name ?? '(unnamed)')}`);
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
