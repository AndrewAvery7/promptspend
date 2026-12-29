#!/usr/bin/env tsx
/**
 * Which of the comparisons held out of the sitemap would earn a place in it,
 * judged by the same rule that picks the featured ones. It changes nothing:
 * the pages are held by a decision of 2026-11-17, due for review after the
 * checkpoint on 2027-01-27. To return one, delete its line in
 * data/sitemap-held-comparisons.json.
 *
 *   npm run review:held-comparisons
 */
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PricingCatalog } from '../src/lib/pricing/types';
import { firstSeenFrom, whyNotFeatured } from '../src/lib/seo/featured-pairs';
import { modelSlug } from '../src/lib/seo/slug';
import { readLedger } from './lib/page-ledger';
import { buildSitePages } from './lib/site-pages';

const CATALOG = resolve(dirname(fileURLToPath(import.meta.url)), '../public/data/pricing.json');
const catalog = JSON.parse(await readFile(CATALOG, 'utf8')) as PricingCatalog;
const ledger = await readLedger();
const { set, held } = await buildSitePages(catalog, ledger);
const rule = {
  asOf: new Date(catalog.generatedAt),
  firstSeen: firstSeenFrom(ledger, (model) => `/models/${modelSlug(model.id)}/`),
};

const good: string[] = [];
const reasons = new Map<string, number>();
for (const page of set.comparisons.filter(({ path }) => held.has(path))) {
  const why = whyNotFeatured(page, rule);
  if (why === null) good.push(page.path);
  else {
    const kind = why.replace(/^.* (is|has|are) /, '$1 ');
    reasons.set(kind, (reasons.get(kind) ?? 0) + 1);
  }
}
console.log(`${held.size} comparisons are held out of the sitemap. ${good.length} pass the featured rule:`);
for (const path of good) console.log(`  ${path}`);
console.log('The rest do not, because a model:');
for (const [why, count] of [...reasons].sort((a, b) => b[1] - a[1])) console.log(`  ${why}: ${count}`);
