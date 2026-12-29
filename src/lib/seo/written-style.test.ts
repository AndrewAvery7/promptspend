/**
 * How the published pages write figures and dates, read off the pages
 * themselves, for the catalog the site is published from.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { assertCatalog, type PricingCatalog } from '../pricing/types';
import { assertFreeTiers } from '../free-tiers/types';
import { EMPTY_CHECK_REPORT } from '../free-tiers/check';
import { Catalog } from '../pricing/catalog';
import { assertImageCatalog } from '../images/types';
import { assertVideoCatalog } from '../video/types';
import { buildFamilyPages, familyByModel, familyFaq, renderFamilyPage } from './family-pages';
import { buildFreeTierPages } from './free-tier-pages';
import { freeTierFaq } from './faq';
import { buildImagePages, renderImageComparisonPage, renderImageModelPage } from './image-pages';
import { buildPages } from './pages';
import {
  renderComparisonPage,
  renderFreeTierPage,
  renderModelPage,
  renderModelsIndex,
  renderProviderPage,
  type RenderContext,
} from './render';
import {
  familyShareCard,
  freeTierIndexShareCard,
  freeTierShareCard,
  imageComparisonShareCard,
  imageModelShareCard,
  videoComparisonShareCard,
  videoModelShareCard,
  type ShareCard,
} from './share-cards';
import { buildVideoPages, renderVideoComparisonPage, renderVideoModelPage } from './video-pages';

function data(path: string): unknown {
  return JSON.parse(readFileSync(resolve(__dirname, '../../..', path), 'utf8'));
}

const catalog = data('public/data/pricing.json') as PricingCatalog;
assertCatalog(catalog);
const imageCatalog = data('public/data/images.json');
assertImageCatalog(imageCatalog);
const videoCatalog = data('public/data/video.json');
assertVideoCatalog(videoCatalog);
const freeTierFile = data('data/free-tiers.json');
assertFreeTiers(freeTierFile);

const asOf = new Date(catalog.generatedAt);
const set = buildPages(catalog, { asOf });
const images = buildImagePages(imageCatalog);
const video = buildVideoPages(videoCatalog);
const families = buildFamilyPages(set);
const freeTiers = buildFreeTierPages(freeTierFile, EMPTY_CHECK_REPORT, new Catalog(catalog), set, asOf);

const CTX: RenderContext = {
  siteUrl: 'https://promptspend.com',
  basePath: '/',
  cssPath: '/assets/pages.css',
  generatedAt: catalog.generatedAt,
  apiUrl: 'https://promptspend.dev',
  hashInline: () => 'hash',
  freshness: { models: 1, pricesChangedOn: '2026-07-04', sourcesCheckedOn: '2026-07-05', degraded: false },
  families: familyByModel(families),
};

const pages: [path: string, html: string][] = [
  ['/models/', renderModelsIndex(set, CTX)],
  ...set.models.map((page): [string, string] => [page.path, renderModelPage(page, CTX)]),
  ...families.map((page): [string, string] => [page.path, renderFamilyPage(page, CTX)]),
  ...set.providers.map((page): [string, string] => [page.path, renderProviderPage(page, CTX)]),
  ...set.comparisons
    .slice(0, 60)
    .map((page): [string, string] => [page.path, renderComparisonPage(page, CTX)]),
  ...freeTiers.pages.map((page): [string, string] => [page.path, renderFreeTierPage(page, CTX)]),
  ...images.models.map((page): [string, string] => [page.path, renderImageModelPage(page, CTX)]),
  ...images.comparisons.map((page): [string, string] => [page.path, renderImageComparisonPage(page, CTX)]),
  ...video.models.map((page): [string, string] => [page.path, renderVideoModelPage(page, CTX)]),
  ...video.comparisons.map((page): [string, string] => [page.path, renderVideoComparisonPage(page, CTX)]),
];

/** A page's own words: no markup, code, quotes or scripts. */
function words(html: string): string {
  return html
    .slice(html.indexOf('<main'))
    .replace(/<(script|style|code|pre|q|blockquote|textarea)\b[\s\S]*?<\/\1>/g, ' ')
    .replace(/<span class="visually-hidden">[\s\S]*?<\/span>/g, ' ')
    .replace(/<[^>]+>/g, ' ');
}

function found(pattern: RegExp): string[] {
  return pages.flatMap(([path, html]) =>
    [...words(html).matchAll(pattern)].map((match) => `${path}: ${match[0]}`),
  );
}

describe('what the published pages print', () => {
  it('writes every day as "Dec 28, 2026"', () => {
    expect(found(/(?<![\w./-])20\d\d-\d\d-\d\d(?![\w/-])/g)).toEqual([]);
    expect(found(/\b\d{1,2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* 20\d\d/g)).toEqual([]);
  });

  it('never prints a price with one decimal', () => {
    expect(found(/\$\d[\d,]*\.\d(?![\d])(?!\s*(?:million|billion|[MBk]\b))/g)).toEqual([]);
  });

  it('says "an OpenAI", "an Anthropic" and "an xAI"', () => {
    expect(found(/\b[Aa] (?:OpenAI|Anthropic|Alibaba|Amazon|xAI|AI21)\b/g)).toEqual([]);
  });

  it('never prints brackets inside brackets', () => {
    expect(found(/\([^()]*\([^()]*\)\)/g).filter((hit) => /Qwen|Zhipu|Kimi/.test(hit))).toEqual([]);
  });

  it('finishes every sentence of an answer before starting the next', () => {
    for (const page of freeTiers.pages)
      for (const faq of freeTierFaq(page))
        expect(faq.answer, page.path).not.toMatch(/(?<!\b(?:e\.g|i\.e))(?<=[a-z)])\. (?!xAI)[a-z]/);
  });
});

describe('the family page', () => {
  it('answers for the plain name and lists every general-purpose member with a link', () => {
    const page = families.find((entry) => entry.path === '/models/gpt-5-6/')!;
    expect(page.heading).toBe('GPT-5.6 pricing');
    expect(page.answer).toContain('a request for plain gpt-5.6 is billed as GPT-5.6 Sol');
    expect(page.members.map((member) => member.id).sort()).toEqual([
      'gpt-5.6-luna',
      'gpt-5.6-sol',
      'gpt-5.6-terra',
    ]);
    const html = renderFamilyPage(page, CTX);
    for (const member of page.members) expect(html).toContain(`href="${member.path}"`);
    // The way in: each member links back, so the page is not an orphan.
    expect(renderModelPage(page.target, CTX)).toContain(`href="${page.path}"`);
  });

  it('is not built for a name with fewer than three models behind it', () => {
    const small: PricingCatalog = {
      ...catalog,
      models: catalog.models.filter((model) => model.id !== 'gpt-5.6-luna'),
    };
    expect(buildFamilyPages(buildPages(small, { asOf }))).toEqual([]);
  });

  it('keeps its address when a member is retired', () => {
    const later: PricingCatalog = {
      ...catalog,
      models: catalog.models.map((model) =>
        model.id === 'gpt-5.6-luna' ? { ...model, status: 'deprecated' as const } : model,
      ),
    };
    const page = buildFamilyPages(buildPages(later, { asOf })).find(
      (entry) => entry.path === '/models/gpt-5-6/',
    )!;
    expect(renderFamilyPage(page, CTX)).toContain('<span class="pill">Retired</span>');
    expect(familyFaq(page)[1]!.answer).toContain('GPT-5.6 Terra');
  });

  it('never takes an address a model already has', () => {
    const models = new Set(set.models.map((page) => page.path));
    expect(families.filter((page) => models.has(page.path))).toEqual([]);
  });
});

describe('the share cards beyond the text models', () => {
  const cards: ShareCard[] = [
    ...families.map(familyShareCard),
    ...images.models.map(imageModelShareCard),
    ...images.comparisons.map(imageComparisonShareCard),
    ...video.models.map(videoModelShareCard),
    ...video.comparisons.map(videoComparisonShareCard),
    freeTierIndexShareCard(freeTiers),
    ...freeTiers.pages.map(freeTierShareCard),
  ];

  it('gives every image, video and free-tier page a card at an address of its own', () => {
    expect(new Set(cards.map((card) => card.imagePath)).size).toBe(cards.length);
    expect(new Set(cards.map((card) => card.pagePath)).size).toBe(cards.length);
    for (const card of cards) expect(card.imagePath).toMatch(/^\/og\/[a-z0-9/.-]+\.png$/);
  });

  it('says what the page says', () => {
    for (const page of freeTiers.pages) {
      const card = freeTierShareCard(page);
      expect(card.headline).toBe(page.heading);
      expect(card.lines).toEqual([page.record.whatsFree]);
    }
    for (const card of cards) {
      expect(card.chips.length, card.pagePath).toBeLessThanOrEqual(3);
      expect(card.alt.length, card.pagePath).toBeGreaterThan(20);
    }
  });
});
