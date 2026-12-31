import { describe, expect, it } from 'vitest';
import type { PriceHistory } from '../pricing/history';
import { fixtureImageCatalog } from '../images/test-fixtures';
import { fixtureVideoCatalog } from '../video/test-fixtures';
import { changesPageInput } from './changes-page';
import { renderFeed } from './feed';
import { buildImagePages, IMAGES_LAUNCHED } from './image-pages';
import type { PageLedger } from './ledger';
import { mediaAdditions } from './media-additions';
import { renderChangesPage, type RenderContext } from './render';
import { buildVideoPages, VIDEO_LAUNCHED } from './video-pages';

const images = buildImagePages(fixtureImageCatalog());
const video = buildVideoPages(fixtureVideoCatalog());
const entry = (published: string) => ({ published, lastmod: published, fingerprint: 'x' });

/** Everything on its opening day, except one image and one video model added later. */
const newImage = images.models[0]!;
const newVideo = video.models[0]!;
const LEDGER: PageLedger = {
  ...Object.fromEntries(images.models.map((p) => [p.path, entry(IMAGES_LAUNCHED)])),
  ...Object.fromEntries(video.models.map((p) => [p.path, entry(VIDEO_LAUNCHED)])),
  [newImage.path]: entry('2026-12-30'),
  [newVideo.path]: entry('2026-12-31'),
};
const media = mediaAdditions(images, video, LEDGER);

const HISTORY: PriceHistory = { schemaVersion: 1, firstDate: '2026-08-02', lastDate: '2026-12-31', rows: [] };
const ctx: RenderContext = {
  siteUrl: 'https://promptspend.com',
  basePath: '/',
  cssPath: '/assets/pages.css',
  generatedAt: '2026-12-31T00:00:00.000Z',
  apiUrl: 'https://promptspend.dev',
  hashInline: (content: string) => `LEN${content.length}`,
};

describe('mediaAdditions', () => {
  it('lists models added after the opening day, with the unit in the price', () => {
    expect(media.map((m) => [m.date, m.kind, m.id])).toEqual([
      ['2026-12-30', 'image', newImage.model.id],
      ['2026-12-31', 'video', newVideo.model.id],
    ]);
    expect(media[0]!.price).toMatch(/^(from )?\$[\d.]+ per image$/);
    expect(media[1]!.price).toMatch(/^(from )?\$[\d.]+ per second of video$/);
  });

  it('keeps the price a model arrived with when it is given one', () => {
    const listed = {
      images: new Map([
        [newImage.model.id, { prices: newImage.model.prices.map((p) => ({ ...p, usd: 0.5 })) }],
      ]),
      video: new Map(),
    };
    expect(mediaAdditions(images, video, LEDGER, listed).map((m) => m.price)).toEqual([
      '$0.50 per image',
      media[1]!.price,
    ]);
  });

  it('leaves out a page the ledger has not recorded', () => {
    expect(mediaAdditions(images, video, {})).toEqual([]);
  });
});

describe('where they are announced', () => {
  it('gives a day with only image or video news its own entry on the changes page', () => {
    const input = changesPageInput(HISTORY, {}, media);
    expect(input.days.map((d) => d.date)).toEqual(['2026-12-31', '2026-12-30']);
    expect(input.lastChangeDate).toBe('2026-12-31');
    expect(input.totals).toMatchObject({ added: 0, addedMedia: 2 });
    const html = renderChangesPage(input, ctx);
    expect(html).toContain(`<a href="${newImage.path}">`);
    expect(html).toContain('New models only (2)');
    expect(html).toContain('id="2026-12-30" class="change-day change-day--added"');
  });

  it('puts them in the feed, never under a per-token price', () => {
    const xml = renderFeed(HISTORY, 'https://promptspend.com', media);
    expect(xml).toContain('AI model pricing, 2026-12-30: 1 image model added');
    expect(xml).toContain('AI model pricing, 2026-12-31: 1 video model added');
    expect(xml).toContain(`https://promptspend.com${newImage.path}`);
  });
});
