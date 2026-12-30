import { describe, expect, it } from 'vitest';
import { ownFigures, PRICE_SITES_PATH, priceSites, renderPriceSitesPage } from './price-sites-page';
import type { PricingCatalog } from '../pricing/types';
import type { RenderContext } from './render';

const own = { models: 222, providers: 24, historyFrom: '2026-08-02', fromLiteLlm: 31 };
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

  it('counts the prices we take from another site here, and says so in the table and the text', () => {
    const source = (name: string) => ({ provenance: { source: name } });
    const catalog = {
      providers: [{}, {}],
      models: [source('vendor'), source('litellm'), source('vendor'), source('litellm')],
    } as unknown as PricingCatalog;
    expect(ownFigures(catalog, '2026-08-02')).toEqual({
      models: 4,
      providers: 2,
      historyFrom: '2026-08-02',
      fromLiteLlm: 2,
    });
    const html = renderPriceSitesPage(own, ctx);
    expect(html).toContain('31 of the 222 prices come from LiteLLM’s public list');
    expect(html).toContain('31 of our 222 prices come from LiteLLM’s public list');
  });

  it('gives OpenRouter’s fee with the day it was read', () => {
    expect(priceSites(own).find((site) => site.name === 'OpenRouter')!.bestFor).toMatch(
      /on \w{3} \d{1,2}, 20\d\d it was 5\.5%/,
    );
  });

  it('keeps its address for when it is approved', () => {
    expect(renderPriceSitesPage(own, ctx)).toContain(`https://promptspend.com${PRICE_SITES_PATH}`);
  });
});
