import { describe, expect, it } from 'vitest';

import { articleMeta, COVER_REQUIRED_FROM, imageSize } from './article-meta';

const size = () => ({ width: 1200, height: 630 });
const missing = () => null;

describe('articleMeta', () => {
  it('lets an article from before the cover rule go without a cover', () => {
    expect(articleMeta({ category: 'report', published: '2026-12-12' }, 'old.md', missing)).toEqual({
      category: 'report',
    });
  });

  it('refuses an article from the cover rule on that names no cover', () => {
    expect(() =>
      articleMeta({ category: 'report', published: COVER_REQUIRED_FROM }, 'new.md', missing),
    ).toThrow(/need a cover/);
  });

  it('reads a cover with its real size and alt text', () => {
    const meta = articleMeta(
      { category: 'report', published: '2026-12-14', image: '/writing/a/cover.png', imageAlt: 'A chart' },
      'a.md',
      size,
    );
    expect(meta.image).toEqual({ url: '/writing/a/cover.png', width: 1200, height: 630, alt: 'A chart' });
  });

  it('refuses a cover with no alt text, outside /writing/, or missing from disk', () => {
    expect(() =>
      articleMeta({ category: 'report', published: '2026-12-14', image: '/writing/a/c.png' }, 'a.md', size),
    ).toThrow(/imageAlt/);
    expect(() =>
      articleMeta(
        { category: 'report', published: '2026-12-14', image: 'https://x.test/c.png', imageAlt: 'x' },
        'a.md',
        size,
      ),
    ).toThrow(/under \/writing\//);
    expect(() =>
      articleMeta(
        { category: 'report', published: '2026-12-14', image: '/writing/a/c.png', imageAlt: 'x' },
        'a.md',
        missing,
      ),
    ).toThrow(/missing/);
  });

  it('requires a known category', () => {
    expect(articleMeta({ category: 'cost-guide', published: '2026-12-01' }, 'a.md', missing).category).toBe(
      'cost-guide',
    );
    expect(() => articleMeta({ published: '2026-12-01' }, 'a.md', missing)).toThrow(
      /"category" must be one of/,
    );
    expect(() => articleMeta({ category: 'news', published: '2026-12-01' }, 'a.md', missing)).toThrow(
      /report, cost-guide, pricing, how-to/,
    );
  });

  it('checks the updated date', () => {
    expect(
      articleMeta({ category: 'report', published: '2026-12-01', updated: '2026-12-05' }, 'a.md', missing)
        .updatedDate,
    ).toBe('2026-12-05');
    expect(() =>
      articleMeta({ category: 'report', published: '2026-12-05', updated: '2026-12-01' }, 'a.md', missing),
    ).toThrow(/before/);
    expect(() =>
      articleMeta({ category: 'report', published: '2026-12-05', updated: 'soon' }, 'a.md', missing),
    ).toThrow(/YYYY-MM-DD/);
  });
});

describe('imageSize', () => {
  it('reads a PNG header', () => {
    const png = new Uint8Array(24);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    new DataView(png.buffer).setUint32(16, 1200);
    new DataView(png.buffer).setUint32(20, 630);
    expect(imageSize(png)).toEqual({ width: 1200, height: 630 });
  });

  it('reads a JPEG start-of-frame', () => {
    const jpg = new Uint8Array([
      0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x02, 0x76, 0x04, 0xb0, 0, 0, 0, 0,
    ]);
    expect(imageSize(jpg)).toEqual({ width: 1200, height: 630 });
  });

  it('refuses anything else', () => {
    expect(imageSize(new TextEncoder().encode('<svg></svg>'))).toBeNull();
  });
});
