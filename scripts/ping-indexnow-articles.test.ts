import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { SITEMAPS, changedArticles, changedPages, sitemapEntries } from './ping-indexnow-articles';

const page = (slug: string, lastmod: string) =>
  `<url>\n    <loc>https://promptspend.com/writing/${slug}/</loc>\n    <lastmod>${lastmod}</lastmod>\n  </url>`;
const sitemap = (...pages: string[]) => `<?xml version="1.0"?><urlset>${pages.join('\n')}</urlset>`;

describe('changedArticles', () => {
  const before = sitemap(page('a', '2026-12-14'), page('b', '2026-12-21'));

  it('submits a new article and the index that lists it', () => {
    const after = sitemap(page('a', '2026-12-14'), page('b', '2026-12-21'), page('c', '2026-12-28'));
    expect(changedArticles(before, after)).toEqual([
      'https://promptspend.com/writing/',
      'https://promptspend.com/writing/c/',
    ]);
  });

  it('submits a revised article', () => {
    const after = sitemap(page('a', '2026-12-28'), page('b', '2026-12-21'));
    expect(changedArticles(before, after)).toEqual([
      'https://promptspend.com/writing/',
      'https://promptspend.com/writing/a/',
    ]);
  });

  it('submits nothing when no article changed', () => {
    expect(changedArticles(before, before)).toEqual([]);
  });

  it('submits nothing, rather than everything, when the earlier sitemap is unreadable', () => {
    expect(changedArticles('', before)).toEqual([]);
    expect(changedArticles('<html>502</html>', before)).toEqual([]);
  });
});

describe('image and video pages', () => {
  const image = (path: string, lastmod: string) =>
    `<url><loc>https://promptspend.com/images/${path}</loc><lastmod>${lastmod}</lastmod></url>`;

  it('submits a new model page and the pages it changed, and nothing else', () => {
    const before = sitemap(image('', '2026-12-19'), image('a/', '2026-12-19'));
    const after = sitemap(image('', '2026-12-30'), image('a/', '2026-12-19'), image('b/', '2026-12-30'));
    expect(changedPages(before, after)).toEqual([
      'https://promptspend.com/images/',
      'https://promptspend.com/images/b/',
    ]);
    expect(changedPages('', after)).toEqual([]);
  });

  it('reads every sitemap the deploy saves', () => {
    const workflow = readFileSync('.github/workflows/deploy.yml', 'utf8');
    expect(workflow).toContain(`for name in ${SITEMAPS.join(' ')}; do`);
  });
});

describe('sitemapEntries', () => {
  it('keeps a page that has no lastmod', () => {
    expect([...sitemapEntries('<url><loc>https://promptspend.com/x/</loc></url>')]).toEqual([
      ['https://promptspend.com/x/', ''],
    ]);
  });
});
