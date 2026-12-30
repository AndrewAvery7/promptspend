import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { assertCatalog, type PricingCatalog } from '@/lib/pricing/types';
import { buildPages } from '@/lib/seo/pages';
import { assertPlans } from '@/lib/seo/plan-page';
import { assertSpeechAndReranking } from '@/lib/unit-prices';
import { guidePages, type GuideInput } from './guide-pages';

const read = (path: string): unknown => JSON.parse(readFileSync(resolve(__dirname, '../..', path), 'utf8'));
const catalog = read('public/data/pricing.json') as PricingCatalog;
assertCatalog(catalog);
const plans = read('data/plans.json');
assertPlans(plans);
const speech = read('data/speech-and-reranking.json');
assertSpeechAndReranking(speech);
const day = catalog.generatedAt.slice(0, 10);
const input: GuideInput = {
  catalog,
  set: buildPages(catalog, { asOf: new Date(catalog.generatedAt) }),
  asOf: new Date(catalog.generatedAt),
  catalogs: [{ date: day, catalog }],
  history: { schemaVersion: 1, firstDate: day, lastDate: day, rows: [] },
  plans: plans.vendors,
  copyScript: undefined,
  speech,
};
const ctx = {
  siteUrl: 'https://promptspend.com',
  basePath: '/',
  cssPath: '/assets/pages.css',
  generatedAt: catalog.generatedAt,
  apiUrl: 'https://promptspend.dev',
  hashInline: () => 'hash',
};
/** Withdrawn before publication at the owner's decision. `check:seo` holds the whole built site to the same rule. */
const WITHDRAWN = 'llm-price-sites-compared';

describe('the guide pages', () => {
  it('never writes, lists or links to the withdrawn page', () => {
    const { files, sitemap, llms } = guidePages(input, ctx);
    expect(files.map((file) => file.path)).not.toContain(`${WITHDRAWN}/index.html`);
    expect(sitemap.map((entry) => entry.path)).not.toContain(`/${WITHDRAWN}/`);
    expect(JSON.stringify({ files, sitemap, llms })).not.toContain(WITHDRAWN);
  });

  it('lists every page it writes in the sitemap', () => {
    const { files, sitemap } = guidePages(input, ctx);
    const pages = files
      .filter((file) => file.path.endsWith('index.html'))
      .map((file) => `/${file.path.replace('index.html', '')}`);
    expect(sitemap.map((entry) => entry.path).sort()).toEqual(pages.sort());
  });
});
