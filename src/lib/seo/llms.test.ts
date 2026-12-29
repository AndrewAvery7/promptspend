import { describe, expect, it } from 'vitest';
import type { Model, PricingCatalog } from '@/lib/pricing/types';
import { SCHEMA_VERSION } from '@/lib/pricing/types';
import { buildPages } from './pages';
import { renderIndexMd, renderLlmsFullTxt, renderLlmsTxt } from './llms';
import { buildImagePages } from './image-pages';
import { fixtureImageCatalog } from '@/lib/images/test-fixtures';
import { fixtureVideoCatalog } from '@/lib/video/test-fixtures';
import { buildVideoPages } from './video-pages';

const ASOF = new Date('2026-08-02T00:00:00Z');
const INPUT = {
  siteUrl: 'https://promptspend.com',
  apiUrl: 'https://promptspend.dev',
  generatedAt: '2026-08-02T02:00:00.000Z',
};

function model(id: string, overrides: Partial<Model> = {}): Model {
  return {
    id,
    providerId: 'openai',
    displayName: id,
    status: 'current',
    contextWindow: 400_000,
    capabilityIndex: 70,
    pricing: { input: 1, output: 4 },
    tokenizer: { kind: 'tiktoken', encoding: 'o200k_base' },
    capabilities: { reasoning: false, vision: false },
    provenance: { source: 'vendor', lastVerified: '2026-08-01' },
    ...overrides,
  };
}

function catalog(models: Model[]): PricingCatalog {
  return {
    schemaVersion: SCHEMA_VERSION,
    generatedAt: '2026-08-02T02:00:00.000Z',
    providers: [
      { id: 'openai', name: 'OpenAI', country: 'US' },
      { id: 'anthropic', name: 'Anthropic', country: 'US' },
    ],
    models,
  };
}

const SET = buildPages(
  catalog([
    model('cheap', { pricing: { input: 0.1, output: 0.4 } }),
    model('mid', { pricing: { input: 1, output: 4 } }),
    model('dear', { providerId: 'anthropic', pricing: { input: 10, output: 40 } }),
  ]),
  { asOf: ASOF },
);

describe('renderLlmsFullTxt promotion sorting', () => {
  it('sorts by the effective displayed rate, not the future list rate', () => {
    const set = buildPages(
      catalog([
        model('paid', { pricing: { input: 0.1, output: 0.4 } }),
        model('promo', {
          pricing: { input: 1, output: 4, intro: { input: 0, output: 0, until: '2026-08-31' } },
        }),
      ]),
      { asOf: ASOF },
    );
    const text = renderLlmsFullTxt(set, INPUT);
    expect(text.indexOf('/models/promo/')).toBeLessThan(text.indexOf('/models/paid/'));
  });
});

describe('renderLlmsTxt', () => {
  it('is an index, not a data dump', () => {
    const text = renderLlmsTxt(SET, INPUT);

    // Points at the pages and the API...
    expect(text).toContain('https://promptspend.com/models/');
    expect(text).toContain('https://promptspend.com/compare/');
    expect(text).toContain('https://promptspend.dev/v1/prices');
    expect(text).toContain('https://promptspend.com/data/pricing.json');
    // ...and stays small enough to be worth reading. Inlining 70 models'
    // rate cards would be stale by morning and enormous either way.
    expect(text.length).toBeLessThan(8_000);
  });

  it('points an agent at the two surfaces built for agents', () => {
    const text = renderLlmsTxt(SET, INPUT);

    // This file exists to tell a model what is here. It listed the HTTP API and
    // the raw catalog and named neither the MCP server — which exists so an
    // agent never has to make an HTTP call — nor the extension, which runs
    // inside the editors those agents live in. An index that omits the two most
    // agent-native things it indexes is the one omission that matters here.
    expect(text).toContain('@promptspend/mcp');
    expect(text).toContain('claude mcp add promptspend');
    expect(text).toContain('marketplace.visualstudio.com');
    expect(text).toContain('open-vsx.org');

    // And says the thing that makes either safe to quote.
    expect(text).toMatch(/source and confirmation date/i);
  });

  it('names both native apps and their permanent page', () => {
    const text = renderLlmsTxt(SET, INPUT);
    expect(text).toContain('https://apps.apple.com/app/id6800386428');
    expect(text).toContain('https://play.google.com/store/apps/details?id=com.promptspend.app');
    expect(text).toContain('https://promptspend.com/app/');
  });

  it('uses absolute URLs throughout, since it is read away from the site', () => {
    const text = renderLlmsTxt(SET, INPUT);
    const links = [...text.matchAll(/\]\(([^)]+)\)/g)].map((match) => match[1]!);

    expect(links.length).toBeGreaterThan(5);
    for (const link of links) expect(link).toMatch(/^https:\/\//);
  });

  it('names the cheapest models first, because that is what gets asked about', () => {
    const text = renderLlmsTxt(SET, INPUT);
    expect(text.indexOf('](https://promptspend.com/models/cheap/)')).toBeLessThan(
      text.indexOf('](https://promptspend.com/models/dear/)'),
    );
  });

  it('states the boundary of what a price here means', () => {
    // A confident wrong number repeated by an assistant is worse than none.
    const text = renderLlmsTxt(SET, INPUT);
    expect(text).toContain('USD per 1,000,000 tokens');
    expect(text).toContain('not** included');
    expect(text).toContain('list prices, not a quote');
  });

  it('warns off the fields that are most easily misread', () => {
    const text = renderLlmsTxt(SET, INPUT);
    // Every one of these has bitten somebody reading the raw catalog.
    expect(text).toContain('cacheWrite');
    expect(text).toContain('longContext');
    expect(text).toContain('capabilityIndex');
    expect(text).toContain('needsReview');
    expect(text).toMatch(/Do not present those as settled/);
  });

  it('carries the catalog timestamp, so staleness is visible', () => {
    expect(renderLlmsTxt(SET, INPUT)).toContain('2026-08-02T02:00:00.000Z');
  });

  it('keeps unranked models out of the highlights', () => {
    // Only current models are ranked. A legacy one still has a page — it is in
    // the sitemap and reachable — but naming it as a "most-asked model" would
    // point an assistant at something nobody should be told to buy today.
    const set = buildPages(
      catalog([
        model('current-one', { pricing: { input: 1, output: 4 } }),
        model('retired-one', { status: 'legacy', pricing: { input: 0.01, output: 0.04 } }),
      ]),
      { asOf: ASOF },
    );
    const text = renderLlmsTxt(set, INPUT);

    // Cheapest by a distance, and still excluded.
    expect(text).toContain('/models/current-one/');
    expect(text).not.toContain('/models/retired-one/');
  });
});

describe('renderLlmsTxt writing section', () => {
  const writing = [
    { path: '/writing/october-report/', heading: 'October price report', description: 'What moved.' },
  ];

  it('lists the articles, the feed and the open-data page when there is writing', () => {
    const text = renderLlmsTxt(SET, { ...INPUT, writing });
    expect(text).toContain('## Writing');
    expect(text).toContain('[All writing](https://promptspend.com/writing/)');
    expect(text).toContain(
      '[October price report](https://promptspend.com/writing/october-report/): What moved.',
    );
    expect(text).toContain('https://promptspend.com/feed.xml');
    expect(text).toContain('https://promptspend.com/data/');
  });

  it('leaves the section out when there is no writing to list', () => {
    expect(renderLlmsTxt(SET, INPUT)).not.toContain('## Writing');
    expect(renderLlmsTxt(SET, { ...INPUT, writing: [] })).not.toContain('## Writing');
  });
});

describe('renderLlmsFullTxt', () => {
  const FULL_SET = buildPages(
    catalog([
      model('cheap', { pricing: { input: 0.1, output: 0.4, cachedInput: 0.01 } }),
      model('dear', { providerId: 'anthropic', pricing: { input: 10, output: 40 } }),
      model('promo', {
        pricing: { input: 2, output: 8, intro: { input: 1, output: 4, until: '2026-12-31' } },
      }),
      model('disputed', {
        provenance: {
          source: 'litellm',
          lastVerified: '2026-08-01',
          needsReview: true,
          reviewNote: 'sources disagree \\| by 2x',
        },
      }),
    ]),
    { asOf: ASOF },
  );

  it('starts with an H1 and carries the caveats', () => {
    const text = renderLlmsFullTxt(FULL_SET, INPUT);
    expect(text.startsWith('# PromptSpend')).toBe(true);
    expect(text).toContain('USD per 1,000,000 tokens');
    expect(text).toContain('list prices, not a quote');
    expect(text).toContain('2026-08-02T02:00:00.000Z');
  });

  it('lists every model in one table, cheapest first, with absolute links', () => {
    const text = renderLlmsFullTxt(FULL_SET, INPUT);
    for (const id of ['cheap', 'dear', 'promo', 'disputed']) {
      expect(text).toContain(`](https://promptspend.com/models/${id}/)`);
    }
    expect(text.indexOf('/models/cheap/)')).toBeLessThan(text.indexOf('/models/dear/)'));
    expect(text).toContain('| $0.1 | $0.4 | $0.01 | vendor pricing page | verified 2026-08-01 |');
    const links = [...text.matchAll(/\]\(([^)]+)\)/g)].map((match) => match[1]!);
    for (const link of links) expect(link).toMatch(/^https:\/\//);
  });

  it('keeps an intro rate visible with its expiry and the standard rate', () => {
    const row = renderLlmsFullTxt(FULL_SET, INPUT)
      .split('\n')
      .find((line) => line.includes('/models/promo/'))!;
    expect(row).toContain('| $1 | $4 |');
    expect(row).toContain('Intro rate until 2026-12-31; standard $2 in / $8 out');
  });

  it('marks a disputed row instead of hiding it, and escapes pipes', () => {
    const row = renderLlmsFullTxt(FULL_SET, INPUT)
      .split('\n')
      .find((line) => line.includes('/models/disputed/'))!;
    // A backslash already in the note is escaped too, so it cannot cancel the
    // escape added for the pipe after it.
    expect(row).toContain('FLAGGED FOR REVIEW: sources disagree \\\\\\| by 2x');
    expect(row).toContain('LiteLLM community catalog');
  });

  it('is linked from llms.txt', () => {
    expect(renderLlmsTxt(FULL_SET, INPUT)).toContain('https://promptspend.com/llms-full.txt');
    expect(renderLlmsTxt(FULL_SET, INPUT)).toContain('https://promptspend.com/index.md');
  });
});

describe('renderIndexMd', () => {
  it('is a markdown homepage for agents with absolute links and the caveats', () => {
    const text = renderIndexMd(SET, INPUT);
    expect(text.startsWith('# PromptSpend')).toBe(true);
    expect(text).toContain('list prices, not a quote');
    expect(text).toContain('USD per 1,000,000 tokens');
    for (const path of ['/models/', '/providers/', '/compare/', '/receipt/', '/llms.txt', '/llms-full.txt']) {
      expect(text).toContain(`https://promptspend.com${path}`);
    }
    expect(text).toContain('https://promptspend.dev');
    expect(text).toContain('@promptspend/mcp');
    const links = [...text.matchAll(/\]\(([^)]+)\)/g)].map((match) => match[1]!);
    for (const link of links) expect(link).toMatch(/^https:\/\//);
  });
});

describe('the image section in llms.txt', () => {
  it('lists the image pages apart, priced per image', () => {
    const images = buildImagePages(fixtureImageCatalog());
    const text = renderLlmsTxt(SET, { ...INPUT, images });
    const section = text.slice(text.indexOf('## Image generation prices'));
    expect(section).toContain('https://promptspend.com/images/');
    expect(section).toContain('https://promptspend.com/images/google-nano-banana-2/');
    expect(section).toContain('per image');
    expect(section.split('\n## ')[0]).not.toMatch(/per (1M|million) tokens/i);
  });

  it('says nothing about images when the build has none', () => {
    expect(renderLlmsTxt(SET, INPUT)).not.toContain('## Image generation prices');
  });
});

describe('the video section in llms.txt', () => {
  it('lists the video pages apart, priced per second', () => {
    const video = buildVideoPages(fixtureVideoCatalog());
    const text = renderLlmsTxt(SET, { ...INPUT, video });
    const section = text.slice(text.indexOf('## Video generation prices')).split('\n## ')[0]!;
    expect(section).toContain('https://promptspend.com/video/');
    expect(section).toContain('https://promptspend.com/video/google-veo-3-1-fast/');
    expect(section).toContain('from $0.08 per second');
    expect(section).not.toMatch(/per (1M|million) tokens/i);
  });

  it('says nothing about video when the build has none', () => {
    expect(renderLlmsTxt(SET, INPUT)).not.toContain('## Video generation prices');
  });
});
