import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { assertCatalog } from '../pricing/types';
import { embedHeight, embedSvg, embedTables, renderEmbedPage } from './embed-page';

const catalog: unknown = JSON.parse(readFileSync('public/data/pricing.json', 'utf8'));
assertCatalog(catalog);
const asOf = new Date(catalog.generatedAt);
const tables = embedTables(catalog, asOf);
const svgOf = (table: (typeof tables)[number]) => embedSvg(table, '2026-12-29', asOf, 'example.com');

describe('the price tables other sites can show', () => {
  it('fills each one from current models', () => {
    expect(tables.map((table) => table.slug)).toEqual([
      'popular',
      'cheapest',
      'openai',
      'anthropic',
      'google',
    ]);
    for (const { slug, models } of tables) {
      expect(models.length, slug).toBeGreaterThan(2);
      expect(
        models.every((model) => model.status === 'current'),
        slug,
      ).toBe(true);
    }
  });

  it('is one picture that loads nothing, runs nothing and names its source', () => {
    for (const table of tables) {
      const svg = svgOf(table);
      expect(svg).not.toMatch(/<script|<image|<foreignObject|href=|@import|url\(/i);
      expect(svg.replace('http://www.w3.org/2000/svg', '')).not.toContain('http');
      expect(svg).toContain('Prices from PromptSpend (example.com), checked Dec 29, 2026');
      const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
      expect(doc.querySelector('parsererror')).toBeNull();
      expect(Number(doc.documentElement.getAttribute('height'))).toBe(embedHeight(table));
    }
  });

  it('offers a snippet for each with no script, frame or tracking in it', () => {
    const html = renderEmbedPage(tables, '/assets/copy.js', '2026-12-29', {
      siteUrl: 'https://example.com',
      basePath: '/',
      cssPath: '/assets/pages.css',
      generatedAt: catalog.generatedAt,
      apiUrl: 'https://api.example.com',
      hashInline: () => 'stub',
    });
    const page = new DOMParser().parseFromString(html, 'text/html');
    for (const { slug } of tables) {
      const snippet = page.getElementById(`${slug}-html`)!.textContent!;
      expect(snippet).toContain(`src="https://example.com/embed/${slug}.svg"`);
      expect(snippet).toContain('Prices from <a href="https://example.com/"');
      expect(snippet).not.toMatch(/<script|<iframe|\?/);
    }
  });
});
