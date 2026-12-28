import { describe, expect, it } from 'vitest';
import { FIXTURE_PER_IMAGE, FIXTURE_TOKEN_BILLED, fixtureImageCatalog } from '@/lib/images/test-fixtures';
import type { ImageModel } from '@/lib/images/types';
import { imagePageProblems } from '../../../scripts/lib/image-seo';
import {
  buildImagePages,
  comparisonSlug,
  defaultEstimatorModels,
  imageLedgerPages,
  imagePagePaths,
  IMAGES_LAUNCHED,
  imagesByProvider,
  renderImageCompareIndex,
  renderImageComparisonPage,
  renderImageModelPage,
  renderImagesIndex,
} from './image-pages';
import { ledgerDrift, updateLedger } from './ledger';
import type { RenderContext } from './render';

const CTX: RenderContext = {
  siteUrl: 'https://promptspend.com',
  basePath: '/',
  cssPath: '/assets/pages.test.css',
  generatedAt: '2026-12-19T02:00:00.000Z',
  apiUrl: 'https://promptspend.dev',
  hashInline: () => 'stub',
};

const QWEN: ImageModel = {
  ...FIXTURE_PER_IMAGE,
  id: 'alibaba-qwen-image-3-0',
  vendorModelId: 'qwen-image-3.0',
  providerId: 'alibaba',
  displayName: 'Qwen Image 3.0',
  prices: [
    { size: '1K', quality: 'standard', usd: 0.03, basis: 'list' },
    { size: '2K', quality: 'standard', usd: 0.03, basis: 'list' },
  ],
  inputImage: { usd: 0.003 },
};

function catalog() {
  const base = fixtureImageCatalog([FIXTURE_PER_IMAGE, FIXTURE_TOKEN_BILLED, QWEN]);
  return base.providers.some((p) => p.id === 'alibaba')
    ? base
    : {
        ...base,
        providers: [
          ...base.providers,
          {
            id: 'alibaba',
            name: 'Alibaba (Qwen)',
            country: 'CN',
            pricingUrl: 'https://www.alibabacloud.com/',
          },
        ],
      };
}

/** The structured-data graph of a rendered page. */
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

describe('buildImagePages', () => {
  const set = buildImagePages(catalog());

  it('builds an index, a comparison index, a page per model and cross-provider pairs', () => {
    expect(set.models.map((p) => p.path)).toEqual([
      '/images/alibaba-qwen-image-3-0/',
      '/images/google-nano-banana-2/',
      '/images/xai-grok-imagine-image-2-0/',
    ]);
    expect(set.comparisons.length).toBeGreaterThan(0);
    for (const pair of set.comparisons) {
      expect(pair.a.provider.id).not.toBe(pair.b.provider.id);
      expect(pair.slug).toBe(comparisonSlug(pair.b.model.id, pair.a.model.id));
    }
    expect(imagePagePaths(set)).toHaveLength(2 + set.models.length + set.comparisons.length);
  });

  it('keeps titles and descriptions short, and never says "token"', () => {
    for (const page of [set.index, set.compareIndex, ...set.models, ...set.comparisons]) {
      expect(page.title.length).toBeLessThanOrEqual(70);
      expect(page.description.length).toBeLessThanOrEqual(160);
      // Shortened by rewording, never by cutting a sentence off.
      expect(page.description).toMatch(/\.$/);
      expect(`${page.title} ${page.description}`).not.toMatch(/\btokens?\b/i);
    }
  });

  it('never dates a page before the section launched', () => {
    for (const page of [set.index, set.compareIndex, ...set.models, ...set.comparisons]) {
      expect(page.lastmod >= IMAGES_LAUNCHED).toBe(true);
    }
  });

  it('groups models by provider for the provider pages', () => {
    const byProvider = imagesByProvider(set);
    expect(byProvider.get('google')!.map((m) => m.name)).toEqual(['Nano Banana 2']);
  });

  it('opens the estimator on at most four models, one per provider', () => {
    const picked = defaultEstimatorModels(catalog());
    expect(picked.length).toBeLessThanOrEqual(4);
    expect(new Set(picked.map((m) => m.providerId)).size).toBe(picked.length);
  });
});

describe('the page ledger', () => {
  it('records every image page, so a second check finds nothing to add', () => {
    const set = buildImagePages(catalog());
    const ledger = updateLedger(undefined, imageLedgerPages(set), '2026-12-19');
    expect(ledgerDrift(ledger, imageLedgerPages(buildImagePages(catalog(), { ledger })))).toEqual([]);
  });

  it('keeps a published pair built after a nearer-priced model would have pushed it out', () => {
    const ledger = updateLedger(
      undefined,
      [
        {
          path: '/images/compare/alibaba-qwen-image-3-0-vs-xai-grok-imagine-image-2-0/',
          fingerprint: 'old',
          leftSlug: 'alibaba-qwen-image-3-0',
          rightSlug: 'xai-grok-imagine-image-2-0',
        },
      ],
      '2026-12-19',
    );
    const set = buildImagePages(fixtureImageCatalog([FIXTURE_PER_IMAGE, FIXTURE_TOKEN_BILLED]), {
      ledger,
    });
    // Qwen is no longer listed, so its pair cannot be rebuilt and is not.
    expect(set.comparisons.map((p) => p.slug)).not.toContain(
      'alibaba-qwen-image-3-0-vs-xai-grok-imagine-image-2-0',
    );
    const withQwen = buildImagePages(catalog(), { ledger });
    expect(withQwen.comparisons.map((p) => p.slug)).toContain(
      'alibaba-qwen-image-3-0-vs-xai-grok-imagine-image-2-0',
    );
  });

  it('re-dates a page only when its prices change, not when they are re-checked', () => {
    const first = buildImagePages(catalog());
    const ledger = updateLedger(undefined, imageLedgerPages(first), '2026-12-19');
    const rechecked = {
      ...catalog(),
      generatedAt: '2027-01-05T00:00:00.000Z',
      models: catalog().models.map((m) => ({
        ...m,
        provenance: { ...m.provenance, lastVerified: '2027-01-05' },
      })),
    };
    const again = buildImagePages(rechecked, { ledger });
    expect(again.models.every((p) => p.lastmod === '2026-12-19')).toBe(true);

    const repriced = {
      ...rechecked,
      models: rechecked.models.map((m) =>
        m.id === QWEN.id ? { ...m, prices: m.prices.map((p) => ({ ...p, usd: 0.02 })) } : m,
      ),
    };
    const moved = buildImagePages(repriced, { ledger });
    expect(moved.models.find((p) => p.model.id === QWEN.id)!.lastmod).toBe('2027-01-05');
    expect(moved.models.find((p) => p.model.id !== QWEN.id)!.lastmod).toBe('2026-12-19');
  });
});

describe('the rendered pages meet the image SEO rules', () => {
  const set = buildImagePages(catalog());
  const pages: [string, string][] = [
    [set.index.path, renderImagesIndex(set, CTX)],
    [set.compareIndex.path, renderImageCompareIndex(set, CTX)],
    ...set.models.map((p): [string, string] => [p.path, renderImageModelPage(p, CTX)]),
    ...set.comparisons.map((p): [string, string] => [p.path, renderImageComparisonPage(p, CTX)]),
  ];

  it.each(pages.map(([path]) => [path]))('%s', (path) => {
    const html = pages.find(([p]) => p === path)![1];
    expect(imagePageProblems(path, { ...meta(html), graph: graph(html) })).toEqual([]);
    expect(html).toContain(`<link rel="canonical" href="https://promptspend.com${path}"`);
  });

  it('prices a model page per image, one offer per listed price', () => {
    const page = set.models.find((p) => p.model.id === FIXTURE_PER_IMAGE.id)!;
    const product = graph(renderImageModelPage(page, CTX)).find((n) => n['@type'] === 'Product')!;
    expect(product.offers).toHaveLength(FIXTURE_PER_IMAGE.prices.length);
  });

  it('escapes a model name everywhere it is printed', () => {
    const hostile = { ...QWEN, displayName: 'Evil <script>alert(1)</script>' };
    const html = renderImageModelPage(
      buildImagePages({ ...catalog(), models: [hostile, FIXTURE_PER_IMAGE] }).models.find(
        (p) => p.model.id === QWEN.id,
      )!,
      CTX,
    );
    expect(html).not.toContain('<script>alert(1)</script>');
  });
});
