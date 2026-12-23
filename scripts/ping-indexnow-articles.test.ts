import { describe, expect, it } from 'vitest';
import { changedArticles, sitemapEntries } from './ping-indexnow-articles';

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

describe('sitemapEntries', () => {
  it('keeps a page that has no lastmod', () => {
    expect([...sitemapEntries('<url><loc>https://promptspend.com/x/</loc></url>')]).toEqual([
      ['https://promptspend.com/x/', ''],
    ]);
  });
});
