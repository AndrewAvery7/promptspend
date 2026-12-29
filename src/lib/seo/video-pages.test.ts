import { describe, expect, it } from 'vitest';
import {
  FIXTURE_PER_SECOND,
  FIXTURE_TOKEN_BILLED,
  FIXTURE_WITH_SOUND,
  fixtureVideoCatalog,
} from '@/lib/video/test-fixtures';
import type { VideoModel } from '@/lib/video/types';
import { videoPageProblems } from '../../../scripts/lib/video-seo';
import { ledgerDrift, updateLedger } from './ledger';
import type { RenderContext } from './render';
import {
  buildVideoPages,
  comparisonSlug,
  defaultEstimatorModels,
  renderVideoCompareIndex,
  renderVideoComparisonPage,
  renderVideoIndex,
  renderVideoModelPage,
  VIDEO_LAUNCHED,
  videoByProvider,
  videoLedgerPages,
  videoPagePaths,
} from './video-pages';

const CTX: RenderContext = {
  siteUrl: 'https://promptspend.com',
  basePath: '/',
  cssPath: '/assets/pages.test.css',
  generatedAt: '2026-12-19T02:00:00.000Z',
  apiUrl: 'https://promptspend.dev',
  hashInline: () => 'stub',
};

/** A retired model: built and dated like the rest, never offered in a picker or comparison. */
const RETIRED: VideoModel = {
  ...FIXTURE_WITH_SOUND,
  id: 'google-veo-2',
  vendorModelId: 'veo-2.0-generate-001',
  displayName: 'Veo 2',
  status: 'deprecated',
  shutdownDate: '2026-06-30',
  generatesAudio: false,
  prices: [{ resolution: '720p', audio: 'off', usdPerSecond: 0.5, basis: 'list' }],
};

const catalog = () =>
  fixtureVideoCatalog([FIXTURE_PER_SECOND, FIXTURE_WITH_SOUND, FIXTURE_TOKEN_BILLED, RETIRED]);

function graph(html: string) {
  const ld = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)![1]!;
  return (JSON.parse(ld) as { '@graph': Record<string, unknown>[] })['@graph'];
}

function meta(html: string) {
  return {
    title: /<title>([^<]*)<\/title>/.exec(html)![1]!.replaceAll('&amp;', '&'),
    description: /<meta\s+name="description"\s+content="([^"]*)"/.exec(html)![1]!,
  };
}

describe('buildVideoPages', () => {
  const set = buildVideoPages(catalog());

  it('builds an index, a comparison index, a page per model and cross-provider pairs', () => {
    expect(set.models.map((p) => p.path)).toEqual([
      '/video/bytedance-seedance-2-6/',
      '/video/google-veo-2/',
      '/video/google-veo-3-1-fast/',
      '/video/xai-grok-imagine-video-1-5/',
    ]);
    expect(set.comparisons.length).toBeGreaterThan(0);
    for (const pair of set.comparisons) {
      expect(pair.a.provider.id).not.toBe(pair.b.provider.id);
      expect(pair.slug).toBe(comparisonSlug(pair.b.model.id, pair.a.model.id));
      // A retired model gets its own page but is never set against another.
      expect([pair.a.model.id, pair.b.model.id]).not.toContain(RETIRED.id);
    }
    expect(videoPagePaths(set)).toHaveLength(2 + set.models.length + set.comparisons.length);
  });

  it('keeps titles and descriptions short, says "per second", and never says "token"', () => {
    for (const page of [set.index, set.compareIndex, ...set.models, ...set.comparisons]) {
      expect(page.title.length).toBeLessThanOrEqual(70);
      expect(page.description.length).toBeLessThanOrEqual(160);
      // Shortened by rewording, never by cutting a sentence off.
      expect(page.description).toMatch(/\.$/);
      expect(`${page.title} ${page.description}`).not.toMatch(/\btokens?\b/i);
    }
    expect(set.models.find((p) => p.model.id === FIXTURE_WITH_SOUND.id)!.title).toBe(
      'Veo 3.1 Fast cost per second (Google)',
    );
  });

  it('never dates a page before the section launched', () => {
    for (const page of [set.index, set.compareIndex, ...set.models, ...set.comparisons]) {
      expect(page.lastmod >= VIDEO_LAUNCHED).toBe(true);
    }
  });

  it('groups models by provider for the provider pages, cheapest first', () => {
    expect(
      videoByProvider(set)
        .get('google')!
        .map((m) => [m.name, m.status]),
    ).toEqual([
      ['Veo 3.1 Fast', 'current'],
      ['Veo 2', 'deprecated'],
    ]);
  });

  it('opens the estimator on current models with a 720p with-sound price, one per provider', () => {
    const picked = defaultEstimatorModels(catalog());
    expect(picked.length).toBeLessThanOrEqual(4);
    expect(new Set(picked.map((m) => m.providerId)).size).toBe(picked.length);
    expect(picked.map((m) => m.id)).not.toContain(RETIRED.id);
  });
});

describe('the page ledger', () => {
  it('records every video page, so a second check finds nothing to add', () => {
    const ledger = updateLedger(undefined, videoLedgerPages(buildVideoPages(catalog())), '2026-12-19');
    expect(ledgerDrift(ledger, videoLedgerPages(buildVideoPages(catalog(), { ledger })))).toEqual([]);
  });

  it('re-dates a page only when its prices change, not when they are re-checked', () => {
    const ledger = updateLedger(undefined, videoLedgerPages(buildVideoPages(catalog())), '2026-12-19');
    const rechecked = {
      ...catalog(),
      generatedAt: '2027-01-05T00:00:00.000Z',
      models: catalog().models.map((m) => ({
        ...m,
        provenance: { ...m.provenance, lastVerified: '2027-01-05' },
      })),
    };
    expect(buildVideoPages(rechecked, { ledger }).models.every((p) => p.lastmod === '2026-12-19')).toBe(true);
    const repriced = {
      ...rechecked,
      models: rechecked.models.map((m) =>
        m.id === FIXTURE_PER_SECOND.id
          ? { ...m, prices: m.prices.map((p) => ({ ...p, usdPerSecond: p.usdPerSecond / 2 })) }
          : m,
      ),
    };
    const moved = buildVideoPages(repriced, { ledger });
    expect(moved.models.find((p) => p.model.id === FIXTURE_PER_SECOND.id)!.lastmod).toBe('2027-01-05');
    expect(moved.models.find((p) => p.model.id === FIXTURE_WITH_SOUND.id)!.lastmod).toBe('2026-12-19');
  });
});

describe('the rendered pages', () => {
  const set = buildVideoPages(catalog());
  const pages: [string, string][] = [
    [set.index.path, renderVideoIndex(set, CTX)],
    [set.compareIndex.path, renderVideoCompareIndex(set, CTX)],
    ...set.models.map((p): [string, string] => [p.path, renderVideoModelPage(p, CTX)]),
    ...set.comparisons.map((p): [string, string] => [p.path, renderVideoComparisonPage(p, CTX)]),
  ];

  it.each(pages.map(([path]) => [path]))('%s meets the video SEO rules', (path) => {
    const html = pages.find(([p]) => p === path)![1];
    expect(videoPageProblems(path, { ...meta(html), graph: graph(html) })).toEqual([]);
    expect(html).toContain(`<link rel="canonical" href="https://promptspend.com${path}"`);
  });

  it('prices a model page per second, one offer per listed price', () => {
    const page = set.models.find((p) => p.model.id === FIXTURE_WITH_SOUND.id)!;
    const product = graph(renderVideoModelPage(page, CTX)).find((n) => n['@type'] === 'Product')!;
    const offers = product.offers as { name: string; price: number }[];
    expect(offers).toHaveLength(FIXTURE_WITH_SOUND.prices.length);
    expect(offers[0]).toMatchObject({ name: 'One second of video at 720p, with sound', price: 0.1 });
  });

  it('shows an 8-second clip beside each price, and the source and its date', () => {
    const html = renderVideoModelPage(
      set.models.find((p) => p.model.id === FIXTURE_WITH_SOUND.id)!,
      CTX,
    );
    expect(html).toContain('8-second clip');
    expect(html).toContain('$0.80');
    expect(html).toContain('https://cloud.google.com/model-garden/pricing');
    expect(html).toContain('2026-12-19');
  });

  it('marks a retired model and keeps it out of the estimator choices', () => {
    const html = renderVideoModelPage(
      set.models.find((p) => p.model.id === RETIRED.id)!,
      CTX,
    );
    expect(html).toContain('Retired by its vendor: shut down on Jun 30, 2026');
    expect(renderVideoIndex(set, CTX)).not.toContain(`<option value="${RETIRED.id}"`);
  });

  it('describes an intro offer as off the prices shown, and shows a flag and a note', () => {
    const promo: VideoModel = {
      ...FIXTURE_PER_SECOND,
      intro: { factor: 0.5, until: '2026-12-23' },
      note: 'Text- or image-to-video rate.',
      provenance: { ...FIXTURE_PER_SECOND.provenance, needsReview: true, reviewNote: 'Unit not printed.' },
    };
    const page = buildVideoPages(fixtureVideoCatalog([promo, FIXTURE_WITH_SOUND])).models.find(
      (p) => p.model.id === promo.id,
    )!;
    const html = renderVideoModelPage(page, CTX);
    expect(html).toContain('Introductory offer until Dec 23, 2026: 50% off the standard prices shown below');
    expect(html).toContain('Text- or image-to-video rate.');
    expect(html).toContain('Flagged for review: Unit not printed.');
  });

  it('links the provider only when it has a page of its own', () => {
    const page = set.models.find((p) => p.model.id === FIXTURE_WITH_SOUND.id)!;
    expect(renderVideoModelPage(page, CTX)).not.toContain('href="/providers/google/"');
    expect(renderVideoModelPage(page, { ...CTX, providerPages: new Set(['google']) })).toContain(
      'href="/providers/google/"',
    );
  });

  it('escapes a model name everywhere it is printed', () => {
    const hostile = { ...FIXTURE_PER_SECOND, displayName: 'Evil <script>alert(1)</script>' };
    const html = renderVideoModelPage(
      buildVideoPages(fixtureVideoCatalog([hostile, FIXTURE_WITH_SOUND])).models.find(
        (p) => p.model.id === hostile.id,
      )!,
      CTX,
    );
    expect(html).not.toContain('<script>alert(1)</script>');
  });
});
