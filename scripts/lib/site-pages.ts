/**
 * The site's page set, built one way for every script that needs to know which
 * comparisons are featured. Each used to read the hand-kept list for itself;
 * now a rule picks them (src/lib/seo/featured-pairs.ts), and a script working
 * it out separately could disagree with the pages that were written.
 */
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PricingCatalog } from '../../src/lib/pricing/types';
import type { PageLedger } from '../../src/lib/seo/ledger';
import { COMPARISON_GROWTH_FROZEN, buildPages, type PageSet } from '../../src/lib/seo/pages';
import { siteDate } from './site-date';

const DATA = resolve(dirname(fileURLToPath(import.meta.url)), '../../data');

const listIn = async (file: string, key: string): Promise<string[]> =>
  (JSON.parse(await readFile(resolve(DATA, file), 'utf8')) as Record<string, string[]>)[key] ?? [];

export interface SitePages {
  set: PageSet;
  /** Comparison paths held out of the sitemap (still built and linked). */
  held: ReadonlySet<string>;
  /** Hand-picked pairs, including any that no longer qualify. */
  preferred: readonly string[];
}

export async function buildSitePages(catalog: PricingCatalog, ledger: PageLedger): Promise<SitePages> {
  const preferred = await listIn('featured-comparisons.json', 'slugs');
  const held = new Set(await listIn('sitemap-held-comparisons.json', 'paths'));
  const set = buildPages(catalog, {
    asOf: siteDate(catalog),
    ledger,
    featuring: { preferred, held },
    maxComparisons: COMPARISON_GROWTH_FROZEN,
  });
  return { set, held, preferred };
}
