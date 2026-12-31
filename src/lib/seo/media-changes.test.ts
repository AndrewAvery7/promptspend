import { describe, expect, it } from 'vitest';
import type { PriceHistory } from '../pricing/history';
import {
  FIXTURE_PER_IMAGE,
  FIXTURE_TOKEN_BILLED as TOKEN_IMAGE,
  fixtureImageCatalog,
} from '../images/test-fixtures';
import type { ImageCatalog, ImageModel } from '../images/types';
import { FIXTURE_WITH_SOUND, fixtureVideoCatalog } from '../video/test-fixtures';
import type { VideoCatalog, VideoModel } from '../video/types';
import { changesPageInput } from './changes-page';
import { renderFeed } from './feed';
import { firstListed, mediaChanges, type MediaVersion } from './media-changes';
import { renderChangesPage, type RenderContext } from './render';

const HISTORY: PriceHistory = { schemaVersion: 1, firstDate: '2026-08-02', lastDate: '2027-01-09', rows: [] };
const SITE = 'https://promptspend.com';
const ctx: RenderContext = {
  siteUrl: SITE,
  basePath: '/',
  cssPath: '/assets/pages.css',
  generatedAt: '2027-01-09T00:00:00.000Z',
  apiUrl: 'https://promptspend.dev',
  hashInline: (content: string) => `LEN${content.length}`,
};

const at = <C>(day: string, catalog: C): MediaVersion<C> => ({ committedAt: `${day}T07:20:00Z`, catalog });
const images = (day: string, ...models: ImageModel[]): MediaVersion<ImageCatalog> =>
  at(day, fixtureImageCatalog(models));
const video = (day: string, ...models: VideoModel[]): MediaVersion<VideoCatalog> =>
  at(day, fixtureVideoCatalog(models));

/** A copy with its first price set, stamped as the vendor's change or left unstamped. */
function priced(model: ImageModel, usd: number, changed?: string): ImageModel {
  return {
    ...model,
    prices: model.prices.map((p, i) => (i === 0 ? { ...p, usd } : p)),
    provenance: { ...model.provenance, ...(changed ? { lastChanged: changed } : {}) },
  };
}

const cut = mediaChanges(
  [
    images('2026-12-20', FIXTURE_PER_IMAGE),
    images('2027-01-05', priced(FIXTURE_PER_IMAGE, 0.03, '2027-01-05')),
  ],
  [],
);

describe('mediaChanges', () => {
  it("records a vendor's new price once, with its unit and the size it is for", () => {
    expect(cut).toHaveLength(1);
    expect(cut[0]).toMatchObject({
      type: 'price',
      date: '2027-01-05',
      kind: 'image',
      vendor: 'xAI',
      path: '/images/xai-grok-imagine-image-2-0/',
      rate: 'per image, 1K, low quality',
      fromText: '$0.04',
      toText: '$0.03',
    });
    expect((cut[0] as { change: number }).change).toBeCloseTo(-0.25);
  });

  it('calls a price that moved without its date a correction', () => {
    const fixed = mediaChanges(
      [images('2026-12-20', FIXTURE_PER_IMAGE), images('2027-01-05', priced(FIXTURE_PER_IMAGE, 0.03))],
      [],
    );
    expect(fixed.map((c) => c.type)).toEqual(['correction']);
  });

  it('ignores the opening day, re-reads, and prices only newly recorded', () => {
    const extra: ImageModel = {
      ...FIXTURE_PER_IMAGE,
      prices: [...FIXTURE_PER_IMAGE.prices, { size: '4K', quality: 'low', usd: 0.2, basis: 'list' }],
      provenance: { ...FIXTURE_PER_IMAGE.provenance, lastVerified: '2026-12-21' },
    };
    expect(
      mediaChanges(
        [
          images('2026-12-19', priced(FIXTURE_PER_IMAGE, 0.09)),
          images('2026-12-19', FIXTURE_PER_IMAGE),
          images('2026-12-21', extra),
        ],
        [],
      ),
    ).toEqual([]);
  });

  it('tells a token rate and the image price worked out from it as one change', () => {
    const rate = (imageOutputPerMillion: number, model: ImageModel): ImageModel => ({
      ...model,
      tokenRates: { ...model.tokenRates!, imageOutputPerMillion },
      provenance: { ...model.provenance, lastChanged: '2027-01-05' },
    });
    const rates = (after: ImageModel) =>
      mediaChanges([images('2026-12-20', TOKEN_IMAGE), images('2027-01-05', after)], []).map((c) =>
        'rate' in c ? c.rate : c.type,
      );
    expect(rates(rate(30, priced(TOKEN_IMAGE, 0.02)))).toEqual(['per image, 0.5K']);
    expect(rates(rate(30, TOKEN_IMAGE))).toEqual(['per 1M image output tokens']);
  });

  it('remembers a model as it was first listed, whatever its price does later', () => {
    const first = firstListed([
      images('2026-12-20', FIXTURE_PER_IMAGE),
      images('2027-01-05', priced(FIXTURE_PER_IMAGE, 0.03, '2027-01-05')),
    ]);
    expect(first.get(FIXTURE_PER_IMAGE.id)!.prices[0]!.usd).toBe(0.04);
  });

  it('prices video per second, naming the resolution and the sound', () => {
    const dearer: VideoModel = {
      ...FIXTURE_WITH_SOUND,
      prices: FIXTURE_WITH_SOUND.prices.map((p) =>
        p.audio === 'off' ? p : { ...p, usdPerSecond: p.usdPerSecond * 2 },
      ),
      provenance: { ...FIXTURE_WITH_SOUND.provenance, lastChanged: '2027-01-06' },
    };
    const moves = mediaChanges([], [video('2026-12-20', FIXTURE_WITH_SOUND), video('2027-01-06', dearer)]);
    expect(moves.map((m) => 'rate' in m && [m.rate, m.fromText, m.toText])).toEqual([
      ['per second, 720p, with sound', '$0.10', '$0.20'],
      ['per second, 1080p, with sound', '$0.12', '$0.24'],
      ['per second, 4K, with sound', '$0.30', '$0.60'],
    ]);
  });
});

describe('promotions', () => {
  const offer = (factor: number, until: string): ImageModel => ({
    ...FIXTURE_PER_IMAGE,
    intro: { factor, until },
  });
  const plain = FIXTURE_PER_IMAGE;
  const told = (versions: MediaVersion<ImageCatalog>[], asOf?: string) =>
    mediaChanges(versions, [], asOf ? new Date(asOf) : undefined).map((c) =>
      c.type === 'promotion' ? [c.date, c.event, c.off, c.until] : [c.date, c.type],
    );

  it('tells a start, a change and an extension, each on the day it was recorded', () => {
    expect(
      told([
        images('2026-12-20', plain),
        images('2027-01-02', offer(0.75, '2027-01-31')),
        images('2027-01-03', offer(0.75, '2027-01-31')),
        images('2027-01-05', offer(0.5, '2027-01-31')),
        images('2027-01-08', offer(0.5, '2027-02-28')),
      ]),
    ).toEqual([
      ['2027-01-02', 'started', 25, '2027-01-31'],
      ['2027-01-05', 'changed', 50, '2027-01-31'],
      ['2027-01-08', 'extended', 50, '2027-02-28'],
    ]);
  });

  it('ends one by date although the file never changed, once, from noon the day after', () => {
    const run = [images('2026-12-20', plain), images('2027-01-02', offer(0.75, '2027-01-31'))];
    const started = ['2027-01-02', 'started', 25, '2027-01-31'];
    const ended = ['2027-02-01', 'ended', 25, '2027-01-31'];
    expect(told(run, '2027-02-01T11:59:00Z')).toEqual([started]);
    expect(told(run, '2027-02-01T12:00:00Z')).toEqual([started, ended]);
    expect(told(run, '2027-03-09T07:00:00Z')).toEqual([started, ended]);
    expect(told([...run, images('2027-02-03', plain)], '2027-03-09T07:00:00Z')).toEqual([started, ended]);
  });

  it('does not give the planned last day of one withdrawn early', () => {
    expect(
      told([
        images('2026-12-20', plain),
        images('2027-01-02', offer(0.75, '2027-01-31')),
        images('2027-01-10', plain),
      ]).at(-1),
    ).toEqual(['2027-01-10', 'ended', 25, null]);
  });

  it('keeps one running while its row is flagged, and says one thing when the model is retired', () => {
    const flagged: ImageModel = {
      ...offer(0.75, '2027-01-31'),
      provenance: { ...plain.provenance, needsReview: true, reviewNote: 'The page still shows it.' },
    };
    expect(
      told([images('2026-12-20', plain), images('2027-01-02', flagged)], '2027-02-05T07:00:00Z'),
    ).toEqual([['2027-01-02', 'started', 25, '2027-01-31']]);
    const gone: ImageModel = { ...plain, status: 'deprecated' };
    expect(
      told([
        images('2026-12-20', plain),
        images('2027-01-02', offer(0.75, '2027-01-31')),
        images('2027-01-10', gone),
      ]).at(-1),
    ).toEqual(['2027-01-10', 'retired']);
  });

  it('tells an open-ended offer, and the one a new model arrives with', () => {
    const open: ImageModel = { ...plain, openPromo: { factor: 0.8, note: '20% off for now' } };
    const changes = mediaChanges(
      [images('2026-12-20', TOKEN_IMAGE), images('2027-01-02', TOKEN_IMAGE, open)],
      [],
    );
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ event: 'started', off: 20, until: null });
  });

  it('puts them on the page and in the feed without calling them price changes', () => {
    const changes = mediaChanges(
      [images('2026-12-20', plain), images('2027-01-02', offer(0.75, '2027-01-31'))],
      [],
    );
    const input = changesPageInput(HISTORY, {}, [], changes);
    expect(input.totals).toMatchObject({ promotedMedia: 1, repricedMedia: 0 });
    const html = renderChangesPage(input, ctx);
    expect(html).toContain('<h3>Image and video promotions</h3>');
    expect(html).toContain('promotion started: 25% off through Jan 31, 2027');
    const xml = renderFeed(HISTORY, SITE, [], changes);
    expect(xml).toContain('2027-01-02: 1 image promotion update<');
    expect(xml).toContain('promotion started: 25% off through 2027-01-31');
  });
});

describe('where they are announced', () => {
  const retired: VideoModel = { ...FIXTURE_WITH_SOUND, status: 'deprecated', shutdownDate: '2027-03-15' };
  const changes = [
    ...cut,
    ...mediaChanges(
      [images('2026-12-20', FIXTURE_PER_IMAGE, TOKEN_IMAGE), images('2027-01-07', FIXTURE_PER_IMAGE)],
      [video('2026-12-20', FIXTURE_WITH_SOUND), video('2027-01-06', retired), video('2027-01-08', retired)],
    ),
  ];

  it('gives each its own section on the changes page, linking only pages that exist', () => {
    const input = changesPageInput(HISTORY, {}, [], changes);
    expect(input.days.map((d) => d.date)).toEqual(['2027-01-07', '2027-01-06', '2027-01-05']);
    expect(input.totals).toMatchObject({ repriced: 0, repricedMedia: 1, correctedMedia: 0, removedMedia: 2 });
    const html = renderChangesPage(input, ctx);
    expect(html).toContain('<h3>Image and video price changes</h3>');
    expect(html).toMatch(/<td[^>]* class="r-sub">per image, 1K, low quality<\/td>/);
    expect(html).toContain('−25%');
    expect(html).toContain(
      '<a href="/video/google-veo-3-1-fast/">Veo 3.1 Fast</a> (video) &mdash; retired by its maker, shutdown date Mar 15, 2027',
    );
    expect(html).toContain('<li>Nano Banana 2 (image) &mdash; no longer listed</li>');
    expect(html).toContain(
      'image and video prices have changed 1 time and 2 image or video models were retired',
    );
  });

  it('puts them in the feed, never under a per-token price', () => {
    const xml = renderFeed(HISTORY, SITE, [], changes);
    expect(xml).toContain('AI model pricing, 2027-01-05: 1 image price change<');
    expect(xml).toContain('AI model pricing, 2027-01-06: 1 video model retired<');
    expect(xml).toContain('AI model pricing, 2027-01-07: 1 image model removed<');
    expect(xml).toContain('per image, 1K, low quality: $0.04 → $0.03');
    expect(xml).toContain('Text model rates are USD per 1M tokens');
  });
});
