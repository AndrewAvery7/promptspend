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

  it('says when a promotional price ends, and stops saying it the day after', () => {
    const google = tables.find(({ slug }) => slug === 'google')!;
    const flash = { ...google.models[0]!, displayName: 'Flash' };
    flash.pricing = { input: 1.5, output: 7.5, intro: { input: 0.75, output: 3.75, until: '2026-12-31' } };
    const on = (day: string) =>
      embedSvg({ ...google, models: [flash] }, '2026-12-29', new Date(day), 'example.com');
    expect(on('2026-12-31T23:00:00Z')).toMatch(/Flash<tspan[^>]*>until Dec 31<.*\$0\.75/);
    expect(on('2027-01-01T00:00:00Z')).not.toContain('until');
    expect(on('2027-01-01T00:00:00Z')).toContain('$1.50');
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
      // Without it the picture runs off a phone's screen.
      expect(snippet).toContain('max-width:100%');
    }

    // The calculator is the one frame, and its snippet gives it no more than it needs.
    for (const id of ['calculator-html', 'calculator-narrow', 'calculator-start']) {
      const box = document.createElement('div');
      box.innerHTML = page.getElementById(id)!.textContent!;
      const frame = box.querySelector('iframe')!;
      expect(new URL(frame.src).origin + new URL(frame.src).pathname).toBe(
        'https://promptspend.dev/embed/calculator/',
      );
      expect(frame.getAttribute('sandbox')).toBe('allow-scripts allow-popups allow-popups-to-escape-sandbox');
      expect(frame.getAttribute('allow')).toBeNull();
      expect(frame.title).not.toBe('');
      for (const name of ['model', 'compare']) {
        const asked = new URL(frame.src).searchParams.get(name);
        if (asked) expect(catalog.models.some((m) => m.id === asked && m.status === 'current')).toBe(true);
      }
    }
  });
});
