import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { assertCatalog, type PricingCatalog } from '@/lib/pricing/types';
import { buildPages } from '@/lib/seo/pages';
import { assertPlans } from '@/lib/seo/plan-page';
import { PRICE_SITES_PATH, PUBLISH_PRICE_SITES } from '@/lib/seo/price-sites-page';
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
const slug = PRICE_SITES_PATH.replaceAll('/', '');

describe('the guide pages', () => {
  it('leaves no trace of the price-sites page until it is approved', () => {
    expect(JSON.stringify(guidePages(input, ctx, false))).not.toContain(slug);
    // The build passes nothing, so the switch alone decides.
    expect(JSON.stringify(guidePages(input, ctx)).includes(slug)).toBe(PUBLISH_PRICE_SITES);
  });

  it('publishes it, lists it and links to it once the switch is on', () => {
    const { files, sitemap } = guidePages(input, ctx, true);
    expect(files.map((file) => file.path)).toContain(`${slug}/index.html`);
    expect(sitemap.map((entry) => entry.path)).toContain(PRICE_SITES_PATH);
    expect(files.find((file) => file.path === 'cheapest/index.html')?.contents).toContain(PRICE_SITES_PATH);
  });

  it('lists every page it writes in the sitemap', () => {
    const { files, sitemap } = guidePages(input, ctx);
    const pages = files
      .filter((file) => file.path.endsWith('index.html'))
      .map((file) => `/${file.path.replace('index.html', '')}`);
    expect(sitemap.map((entry) => entry.path).sort()).toEqual(pages.sort());
  });
});
