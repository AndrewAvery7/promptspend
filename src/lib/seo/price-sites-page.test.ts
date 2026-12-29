import { describe, expect, it } from 'vitest';
import { PRICE_SITES_PATH, priceSites, renderPriceSitesPage } from './price-sites-page';
import type { RenderContext } from './render';

const own = { models: 222, providers: 24, historyFrom: '2026-08-02' };
const ctx: RenderContext = {
  siteUrl: 'https://promptspend.com',
  basePath: '/',
  cssPath: '/assets/pages.css',
  generatedAt: '2026-12-29T06:00:00Z',
  apiUrl: 'https://promptspend.dev',
  hashInline: () => 'hash',
};

describe('the price-sites comparison', () => {
  it('lists every site by name, ours included, and favors none', () => {
    const names = priceSites(own).map((site) => site.name);
    expect(names).toContain('PromptSpend');
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' })));
    const html = renderPriceSitesPage(own, ctx);
    const rows = html.match(/<tr><td><a [^>]*>[^<]*<\/a><\/td>/g) ?? [];
    expect(rows).toHaveLength(names.length);
    expect(html).toContain('We make PromptSpend');
  });

  it('says where each statement was read, on that site', () => {
    for (const site of priceSites(own)) {
      expect(site.readAt.length).toBeGreaterThan(0);
      for (const url of site.readAt) expect(url).toMatch(/^(https:\/\/|\/)/);
      expect(site.bestFor).toMatch(/^You /);
    }
  });

  it('keeps its address for when it is approved', () => {
    expect(renderPriceSitesPage(own, ctx)).toContain(`https://promptspend.com${PRICE_SITES_PATH}`);
  });
});
