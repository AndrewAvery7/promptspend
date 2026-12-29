import { describe, expect, it } from 'vitest';
import type { PriceEvidence } from '../pricing/evidence';
import type { Model, PricingCatalog } from '../pricing/types';
import { SCHEMA_VERSION } from '../pricing/types';
import { PAGE_CSS } from './css';
import { modelFaq } from './faq';
import { acrossOptions } from './media-parts';
import { buildPages, type PageSet } from './pages';
import { PHONE_ROWS, listDay, longList, priceCheck, withTableRoles } from './price-cards';
import {
  renderComparisonPage,
  renderModelPage,
  renderModelsIndex,
  renderProviderPage,
  type RenderContext,
} from './render';

const ASOF = new Date('2026-08-02T00:00:00Z');
const CTX: RenderContext = {
  siteUrl: 'https://promptspend.com',
  basePath: '/',
  cssPath: '/assets/pages.css',
  generatedAt: '2026-08-02T02:00:00.000Z',
  apiUrl: 'https://promptspend.dev',
  hashInline: () => 'hash',
};

function model(id: string, overrides: Partial<Model> = {}): Model {
  return {
    id,
    providerId: 'openai',
    displayName: id,
    status: 'current',
    contextWindow: 400_000,
    maxOutput: 100_000,
    capabilityIndex: 70,
    pricing: { input: 4, output: 20, cachedInput: 0.4, cacheWrite: 5, batchDiscount: 0.5 },
    tokenizer: { kind: 'tiktoken', encoding: 'o200k_base' },
    capabilities: { reasoning: false, vision: false },
    provenance: {
      source: 'vendor',
      lastVerified: '2026-08-01',
      verifiedUrl: 'https://openai.com/api/pricing/',
    },
    ...overrides,
  };
}

function pages(models: Model[]): PageSet {
  const catalog: PricingCatalog = {
    schemaVersion: SCHEMA_VERSION,
    generatedAt: '2026-08-02T02:00:00.000Z',
    providers: [
      { id: 'openai', name: 'OpenAI', country: 'US', pricingUrl: 'https://openai.com/api/pricing/' },
      { id: 'google', name: 'Google', country: 'US' },
    ],
    models,
  };
  return buildPages(catalog, { asOf: ASOF });
}

/** What a reader sees, spaces collapsed. */
function text(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&middot;/g, '·')
    .replace(/\s+/g, ' ');
}

function firstPart(html: string): string {
  return html.slice(html.indexOf('<h1'), html.indexOf('<h2'));
}

describe('the price card on a model page', () => {
  it('answers with the price, one bill, the calculator and the source before any other heading', () => {
    const top = firstPart(renderModelPage(pages([model('Alpha')]).models[0]!, CTX));
    const words = text(top);
    expect(words).toContain('$4.00 per 1M input tokens');
    expect(words).toContain('$20.00 per 1M output tokens');
    expect(words).toContain('A support chatbot costs about $16,110 a month');
    expect(words).toContain('Price your own workload');
    expect(words).toContain('Checked on OpenAI’s own page Aug 1, 2026');
    expect(top).toContain('href="https://openai.com/api/pricing/" rel="nofollow noopener"');
    expect(top).toContain('href="/providers/openai/"');
  });

  it('never ticks a price that came from a feed', () => {
    const feed = model('Alpha', { provenance: { source: 'litellm', lastVerified: '2026-08-01' } });
    const top = firstPart(renderModelPage(pages([feed]).models[0]!, CTX));
    expect(text(top)).toContain('Seen in a public price feed Aug 1, 2026, not checked on OpenAI’s own page');
    expect(top).not.toContain('class="tick"');
  });

  it('says so when the model can no longer be bought', () => {
    const top = firstPart(renderModelPage(pages([model('Alpha', { status: 'deprecated' })]).models[0]!, CTX));
    expect(text(top)).toContain('Retired by its vendor. These are the last prices it was sold at.');
  });

  it('gives no bill for a job the model cannot run', () => {
    const tiny = model('Alpha', { contextWindow: 1_000, maxOutput: 100 });
    expect(text(firstPart(renderModelPage(pages([tiny]).models[0]!, CTX)))).not.toContain('a month');
  });
});

describe('priceCheck', () => {
  const evidence = (outputValue: number): PriceEvidence => ({
    schemaVersion: 1,
    checkedAt: '2026-08-02T00:00:00.000Z',
    models: {
      Alpha: [
        { field: 'input', value: 4, verifiedOn: '2026-08-02', url: 'https://example.com/a' },
        { field: 'output', value: outputValue, verifiedOn: '2026-07-30', url: 'https://example.com/b' },
      ],
    },
  });
  const alpha = model('Alpha');

  it('uses the older of the two days the daily check found the prices', () => {
    expect(priceCheck(alpha, alpha.pricing, evidence(20))).toEqual({
      onVendorPage: true,
      on: '2026-07-30',
      url: 'https://example.com/b',
    });
  });

  it('ignores evidence for a different price', () => {
    expect(priceCheck(alpha, alpha.pricing, evidence(25)).on).toBe('2026-08-01');
  });
});

describe('what a workload costs with caching or batch', () => {
  const page = pages([model('Alpha')]).models[0]!;

  it('prices caching only for a conversation, and batch only for work that can wait', () => {
    const [chatbot, summarizer, agent] = page.examples;
    // The caching sum itself is pinned to the calculator in caching-bill.test.ts.
    expect(typeof chatbot!.cached === 'object' && chatbot!.cached.perMonth < chatbot!.perMonth).toBe(true);
    expect(chatbot!.batch).toBeNull();
    expect(summarizer!.cached).toBe('one-shot');
    expect(summarizer!.batch).toEqual({ perMonth: summarizer!.perMonth / 2, saving: 0.5 });
    expect(agent!.batch).toBeNull();
    const words = text(renderModelPage(page, CTX));
    expect(words).toContain('Batch: not suited to live chat');
    expect(words).toContain('Caching does not help one-shot jobs');
    expect(words).toContain('(50% less)');
  });

  it('says when the vendor, not our file, is what lacks a cached price', () => {
    const pricing = { input: 4, output: 20, noCachedInputPrice: true };
    const set = pages([model('Alpha', { pricing })]);
    const words = text(renderModelPage(set.models[0]!, CTX));
    expect(words).toContain('With caching: the vendor publishes no cached price');
    expect(words).not.toContain('no cached price on file');
  });

  it('leaves out what the vendor does not publish', () => {
    const bare = pages([model('Alpha', { pricing: { input: 4, output: 20 } })]).models[0]!;
    const words = text(renderModelPage(bare, CTX));
    expect(words).toContain('With caching: no cached price on file');
    expect(words).toContain('Batch: no batch rate on file');
    expect(modelFaq(bare, { sourceLabel: 'x' }).map((faq) => faq.question)).not.toContain(
      'How much does Alpha cost with prompt caching?',
    );
  });

  it('answers the caching question', () => {
    const faq = modelFaq(page, { sourceLabel: 'x' }).find((entry) =>
      entry.question.includes('prompt caching'),
    )!;
    expect(faq.answer).toContain('$0.40 per 1M tokens instead of $4');
    expect(faq.answer).toContain('instead of $16,110 for a support chatbot');
  });
});

describe('what a bill is said to be', () => {
  const intro = {
    pricing: { input: 4, output: 20, cachedInput: 0.4, intro: { input: 2, output: 10, until: '2026-08-10' } },
  };

  it('is never called the list price, on a regular price or a promotion', () => {
    const set = pages([model('Alpha'), model('Beta', { providerId: 'google', ...intro })]);
    const html = [
      ...set.models.map((page) => renderModelPage(page, CTX)),
      ...set.comparisons.map((page) => renderComparisonPage(page, CTX)),
      ...set.providers.map((page) => renderProviderPage(page, CTX)),
      renderModelsIndex(set, CTX),
    ];
    for (const page of html) expect(text(page)).not.toMatch(/\blist price\b/i);
    expect(
      text(
        firstPart(
          renderModelPage(
            set.models.find((page) => page.id === 'Alpha')!,
            CTX,
          ),
        ),
      ),
    ).toContain('conversations a day, before caching or batch discounts');
  });

  it('names the intro price, its last day and the bill after it', () => {
    const page = pages([model('Beta', intro)]).models[0]!;
    expect(page.examples[0]!.perMonth).toBeCloseTo(8_055, 0);
    expect(text(renderModelPage(page, CTX))).toContain(
      'conversations a day, at the intro price, until Aug 10, 2026; then $16,110 a month',
    );
  });
});

describe('the verdict on a comparison page', () => {
  const pair = (left: Partial<Model>, right: Partial<Model>) =>
    pages([model('Alpha', left), model('Beta', { providerId: 'google', ...right })]).comparisons[0]!;

  it('says who is cheaper and how much more the other costs', () => {
    const page = pair({}, { pricing: { input: 3, output: 15 } });
    expect(page.headline.text).toBe('Beta is cheaper on all three workloads. Alpha costs 33% more.');
    expect([page.headline.left.label, page.headline.right.label]).toEqual(['33% more', 'Cheaper']);
    const html = renderComparisonPage(page, CTX);
    expect(text(firstPart(html))).toContain('Verdict Beta is cheaper on all three workloads.');
    expect(text(html)).toContain('Beta saves $4,027 a month');
  });

  it('gives the range when the gap differs between workloads', () => {
    const page = pair({}, { pricing: { input: 3.5, output: 14 } });
    expect(page.headline.text).toMatch(/Alpha costs \d+% to \d+% more\./);
  });

  it('names the work each one wins when neither wins all of it', () => {
    const page = pair({ pricing: { input: 1, output: 12 } }, { pricing: { input: 2, output: 5 } });
    expect(page.headline.text).toMatch(
      /^It depends on the work: Alpha is cheaper for the .+, Beta for the .+\.$/,
    );
  });

  it('shows both bills in the page, without and with caching', () => {
    const html = renderComparisonPage(pair({}, { pricing: { input: 3, output: 15 } }), CTX);
    expect(html).toContain('data-basis="list"');
    expect(html).toContain('data-basis="cache"');
    // As a block inside a table, a caption drops below the header row.
    expect(PAGE_CSS).not.toMatch(/^\.bills \.unit \{ display: block/m);
    expect(text(html)).toContain('No cached price is on file for Beta, so its bill does not change.');
  });

  it('offers no switch when neither side has a cached price', () => {
    const bare = { pricing: { input: 4, output: 20 } };
    const html = renderComparisonPage(pair(bare, bare), CTX);
    expect(html).not.toContain('data-basis="cache"');
    expect(html).not.toContain('type="radio"');
  });
});

describe('acrossOptions', () => {
  const across = (lead: number, prices: [number | undefined, number | undefined][]) =>
    acrossOptions({
      names: ['Alpha', 'Beta'],
      lead,
      options: prices.map((pair, i) => ({ label: `${i + 1}K`, prices: pair })),
      kind: ['size', 'sizes'],
      format: (usd) => `$${usd}`,
    });

  it('names the size where the answer flips', () => {
    expect(
      across(-1, [
        [1, 2],
        [3, 4],
        [6, 5],
      ]),
    ).toBe('At 3K it is Beta that costs less, $5 against $6.');
  });
  it('says when it holds everywhere both are priced', () => {
    expect(
      across(-1, [
        [1, 2],
        [3, 4],
        [6, undefined],
      ]),
    ).toBe('It is cheaper at every size both price: 1K and 2K.');
  });
  it('does not claim a pattern from one size, or from none', () => {
    expect(across(-1, [[1, 2]])).toBe('1K is the only size both price.');
    expect(across(-1, [[1, undefined]])).toContain('no size in common');
  });
});

describe('price tables on a phone', () => {
  it('says what the monthly figure is for and what the rows are sorted by', () => {
    const caption = renderModelsIndex(pages([model('Alpha')]), CTX).match(
      /<caption[^>]*>(.*?)<\/caption>/,
    )![1];
    expect(caption).toContain('cheapest first by blended rate (75% input, 25% output)');
    expect(caption).toContain('The monthly bill is a support chatbot: 2,500 six-turn conversations a day');
  });

  it('writes a day short and unbroken, with its year only when that is in doubt', () => {
    const day = (iso: string) => text(listDay(iso, '2026-12-29T06:00:00Z')).trim();
    expect(day('2027-01-06')).toBe('Jan 6');
    expect(day('2026-12-29')).toBe('Dec 29');
    expect(day('2027-08-31')).toBe('Aug 31, 2027');
    expect(day('2025-12-20')).toBe('Dec 20, 2025');
    expect(PAGE_CSS).toMatch(/\.checked \{ white-space: nowrap/);
  });

  it('puts models with the same blended rate in the order of the bill shown', () => {
    // Both blend to $0.10; the first costs more for a chatbot.
    const set = pages([
      model('A-dearer', { pricing: { input: 0.1, output: 0.1 } }),
      model('B-cheaper', { pricing: { input: 0.05, output: 0.25 } }),
    ]);
    const bill = (id: string) => set.models.find((page) => page.id === id)!.examples[0]!.perMonth;
    expect(bill('A-dearer')).toBeGreaterThan(bill('B-cheaper'));
    const table = renderModelsIndex(set, CTX).split('<caption')[1]!;
    expect(table.indexOf('>B-cheaper</a>')).toBeLessThan(table.indexOf('>A-dearer</a>'));
  });

  it('gives a long provider name a line without the prices', () => {
    const set = pages([model('Alpha'), model('Beta', { providerId: 'google' })]);
    set.models[0]!.providerName = 'Subquadratic (SubQ)';
    expect(renderModelsIndex(set, CTX).match(/<tr[^>]*class="r-tight"/g)).toHaveLength(1);
  });

  it('calls the first in the ranking the cheapest, not the 1st cheapest', () => {
    const cheap = pages([model('Alpha'), model('Beta', { pricing: { input: 9, output: 40 } })]);
    const alpha = cheap.models.find((page) => page.id === 'Alpha')!;
    expect(text(renderModelPage(alpha, CTX))).toContain('the cheapest of 2 current models');
  });

  it('links each price to where it was read', () => {
    const feed = { provenance: { source: 'litellm' as const, lastVerified: '2026-08-01' } };
    const html = renderModelsIndex(pages([model('Alpha'), model('Beta', feed)]), CTX);
    expect(html).toContain(
      '<a href="https://openai.com/api/pricing/" rel="nofollow noopener">Vendor page</a>',
    );
    expect(html).toContain('<a href="/models/beta/#source">Public price feed</a>');
  });

  it('keeps every row in the page and offers the rest behind a control', () => {
    const many = Array.from({ length: 40 }, (_, i) =>
      model(`Model ${i}`, { pricing: { input: i + 1, output: 5 } }),
    );
    const html = renderModelsIndex(pages(many), CTX);
    expect(html).toContain('Show all 40 models');
    for (const entry of many) expect(html).toContain(`>${entry.displayName}</a>`);
    // The number the stylesheet folds at is the number the label promises.
    expect(PAGE_CSS).toContain(`tr:nth-child(n + ${PHONE_ROWS + 1})`);
  });

  it('adds no control to a short list', () => {
    expect(longList('<table></table>', PHONE_ROWS, 'models')).toBe('<table></table>');
  });

  it('keeps a restyled table a table for a screen reader', () => {
    const html = withTableRoles(
      '<table class="rows"><thead><tr><th>Model</th><th class="num">In</th></tr></thead><tbody><tr><th scope="row">A</th><td class="num">$1</td></tr></tbody></table><table><tr><td>x</td></tr></table>',
    );
    expect(html).toBe(
      '<table role="table" class="rows"><thead role="rowgroup"><tr role="row"><th role="columnheader">Model</th><th role="columnheader" class="num">In</th></tr></thead><tbody role="rowgroup"><tr role="row"><th role="rowheader" scope="row">A</th><td role="cell" class="num">$1</td></tr></tbody></table><table><tr><td>x</td></tr></table>',
    );
  });
});

describe('the page stylesheet', () => {
  it('takes the button text color from the theme in use, not from the computer', () => {
    expect(PAGE_CSS).toMatch(/\.cta \{[^}]*color: var\(--accent-ink\)/);
    expect(PAGE_CSS).not.toMatch(/prefers-color-scheme: dark\) \{ \.cta/);
    // Both fallback token sets, for a page with scripts off.
    expect(PAGE_CSS.match(/--accent-ink: #/g)).toHaveLength(2);
  });

  it('sets nothing under 12px', () => {
    const small = [...PAGE_CSS.matchAll(/font-size: (\d+)px/g)]
      .map((m) => Number(m[1]))
      .filter((px) => px < 12);
    // The chart's axis labels are the one exception, older than this test.
    expect(small).toEqual([11]);
  });
});
