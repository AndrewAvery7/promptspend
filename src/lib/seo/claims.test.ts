/**
 * Reads what the site actually publishes about prices, for the catalog it is
 * published from, and fails when a sentence says more than the catalog knows.
 *
 * These run over the generated statements rather than over the functions that
 * write them: every false claim this file exists for was written by a function
 * whose own test passed.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { conversationCost, effectivePricing } from '../engine/cost';
import { formatDay, formatMoney } from '../engine/format';
import { batchOffer } from '../pricing/batch';
import { assertCatalog, type Model, type PricingCatalog } from '../pricing/types';
import { Catalog } from '../pricing/catalog';
import { comparisonFaq, modelFaq, providerFaq } from './faq';
import { ratePhrase } from './figures';
import { workloadVerdict } from './featured';
import { renderLlmsFullTxt } from './llms';
import { buildPages, type PageSet } from './pages';
import { renderComparisonPage, renderModelPage, renderProviderPage, type RenderContext } from './render';

const raw: unknown = JSON.parse(
  readFileSync(resolve(__dirname, '../../../public/data/pricing.json'), 'utf8'),
);
assertCatalog(raw);
const published: PricingCatalog = raw;
const TODAY = new Date(published.generatedAt);

/** The live catalog with a promotion on it whatever the season: the oldest rows
 *  lose their promotions, and these tests must not quietly run out of cases. */
const UNTIL = new Date(TODAY.getTime() + 2 * 86_400_000).toISOString().slice(0, 10);
const NEXT = new Date(Date.parse(UNTIL) + 86_400_000);
const catalog: PricingCatalog = {
  ...published,
  models: published.models.map((model) =>
    // Hy4 is compared with Gemini 3.8 Flash: two promotions that end on one day.
    ['gemini-gemini-3.8-flash', 'gpt-6.1-terra', 'tencent-hy4'].includes(model.id)
      ? {
          ...model,
          pricing: {
            ...model.pricing,
            intro: { input: model.pricing.input / 2, output: model.pricing.output / 2, until: UNTIL },
          },
        }
      : model,
  ),
};

const ctx: RenderContext = {
  siteUrl: 'https://promptspend.com',
  basePath: '/',
  cssPath: '/assets/pages.css',
  generatedAt: published.generatedAt,
  apiUrl: 'https://promptspend.dev',
  hashInline: (content) => `LEN${content.length}`,
};

const text = (html: string): string =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&middot;/g, '·')
    .replace(/&rsquo;/g, '’')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ');

const today: PageSet = buildPages(catalog, { asOf: TODAY });
const promoted = today.models.filter((page) => page.promotional);
/** The standing note on every page about what the example bills leave out. */
const withoutNote = (page: string): string =>
  page.replace(/No prompt caching and no batch discount (is assumed|on either side)/g, '');

describe('batch claims on published pages', () => {
  const byId = new Map(catalog.models.map((model) => [model.id, model]));

  it('never says a vendor has no batch discount unless its own page says so', () => {
    const wrong: string[] = [];
    const check = (where: string, html: string, models: readonly Model[]) => {
      const page = withoutNote(text(html));
      if (
        /publishes no batch|lists no batch|Only (?:(?!\. ).){1,60} (offers|has) a batch discount/.test(page)
      ) {
        wrong.push(`${where}: a one-sided batch claim`);
      }
      const denied = /no batch discount/i.test(page);
      const confirmed = models.some((model) => batchOffer(model.pricing).state === 'none');
      if (denied && !confirmed) wrong.push(`${where}: denies a batch discount nobody confirmed`);
    };
    for (const page of today.models) check(page.path, renderModelPage(page, ctx), [page.model]);
    for (const page of today.comparisons) {
      check(page.path, renderComparisonPage(page, ctx), [page.left, page.right]);
    }
    for (const page of today.providers) {
      check(
        page.path,
        renderProviderPage(page, ctx),
        page.models.map((entry) => entry.model),
      );
    }
    expect(wrong).toEqual([]);
    expect(today.comparisons.length).toBeGreaterThan(100);
  });

  it('states every known batch discount on both sides of a comparison', () => {
    for (const page of today.comparisons) {
      for (const model of [page.left, page.right]) {
        const offer = batchOffer(model.pricing);
        if (offer.state === 'offered') expect(page.batch).toContain(`${offer.percentOff}%`);
        if (offer.state === 'unknown') expect(page.batch).toContain('no batch rate on file');
      }
    }
  });

  // Read on the vendors' own pages on 2026-12-29. If a vendor drops one, the
  // override changes and this list changes with it.
  it.each([
    ['xai-grok-4.7', 20],
    ['xai-grok-4.3', 20],
    ['gemini-gemini-4-carbon', 50],
    ['gemini-gemini-3.8-flash', 50],
    ['gpt-5.2', 50],
    ['mistral-mistral-large-4', 50],
    ['moonshot-kimi-k3', 40],
  ])('carries the batch discount %s has on its vendor page', (id, percentOff) => {
    expect(batchOffer(byId.get(id)!.pricing)).toEqual({ state: 'offered', percentOff });
  });
});

describe('promotional prices on published pages', () => {
  it('has promotions to check', () => {
    expect(promoted.length).toBeGreaterThanOrEqual(2);
  });

  it('puts the end date and the price after it on every page that shows one', () => {
    for (const page of promoted) {
      const { intro } = page.model.pricing;
      const until = formatDay(intro!.until);
      const html = text(renderModelPage(page, ctx));
      expect(html).toContain(until);
      expect(page.description, page.path).toMatch(new RegExp(`until ${until}|with its source`));
      for (const example of page.examples) {
        // Worked out here from the standard rates, not read back from the page.
        const standard = { ...page.model, pricing: { ...page.model.pricing, intro: undefined } } as Model;
        const after =
          conversationCost(standard, example.profile.workload).total *
          example.profile.scale.conversationsPerDay *
          30;
        expect(html).toContain(`Promotional price until ${until}; then ${formatMoney(after)} / month.`);

        const daysLeft =
          (Date.parse(intro!.until) - Date.parse(TODAY.toISOString().slice(0, 10))) / 86_400_000 + 1;
        const promoDays = Math.min(360, daysLeft);
        const year = (example.perMonth / 30) * promoDays + (after / 30) * (360 - promoDays);
        expect(example.perYear, `${page.path} ${example.profile.id}`).toBeCloseTo(year, 4);
      }
      const answers = modelFaq(page, { sourceLabel: 'the vendor' })
        .map((faq) => faq.answer)
        .join(' ');
      expect(answers).toContain(`which ends on ${until}`);
    }
  });

  it('dates the verdict of every comparison priced at a promotion', () => {
    const pairs = today.comparisons.filter(
      (page) => page.leftEffective !== page.left.pricing || page.rightEffective !== page.right.pricing,
    );
    expect(pairs.length).toBeGreaterThan(0);
    for (const page of pairs) {
      const answers = comparisonFaq(page)
        .map((faq) => faq.answer)
        .join(' ');
      const html = text(renderComparisonPage(page, ctx));
      for (const model of [page.left, page.right]) {
        if (effectivePricing(model.pricing, TODAY) === model.pricing) continue;
        const until = formatDay(model.pricing.intro!.until);
        expect(page.verdict).toMatch(/(is at a promotional price|are at promotional prices) until/);
        expect(page.verdict).toContain(until);
        // One change of price is told once. Counted by "until", because the day one
        // promotion ends can also be the day after another did: "from January 1 the
        // answer changes. … is at a promotional price until January 1".
        expect(page.verdict.split(`until ${until}`).length - 1, page.verdict).toBe(1);
        expect(answers).toContain(until);
        expect(html).toContain('After that the same three workloads cost');
      }
    }
  });

  it('dates a promotional rate quoted in passing, on any page', () => {
    const wrong: string[] = [];
    let quoted = 0;
    const pages = [
      ...today.models.map((page) => [page.path, renderModelPage(page, ctx)] as const),
      ...today.providers.map((page) => [page.path, renderProviderPage(page, ctx)] as const),
    ];
    for (const [path, html] of pages) {
      const page = text(html);
      for (const { model, effective } of promoted) {
        // "SubQ Savant 1.5 ($0.05 in, …" and "SubQ Savant 1.5, at $0.05 per …"
        const quote = `${model.displayName}(?: \\(|, at )\\$${effective.input}(?: in\\b| per)`;
        for (const match of page.matchAll(new RegExp(quote, 'g'))) {
          quoted++;
          const rest = page.slice(match.index, match.index + 200);
          if (!rest.includes(`until ${formatDay(model.pricing.intro!.until)}`))
            wrong.push(`${path}: ${rest}`);
        }
      }
    }
    expect(wrong).toEqual([]);
    expect(quoted).toBeGreaterThan(0);
  });

  it('never calls twelve times this month "a year"', () => {
    for (const page of today.models) {
      expect(text(renderModelPage(page, ctx)), page.path).not.toMatch(/\$[\d,.]+ a year/);
    }
  });

  it('shows the standard price the day after, with nobody having touched the catalog', () => {
    const tomorrow = buildPages(catalog, { asOf: NEXT });
    for (const id of ['gemini-gemini-3.8-flash', 'gpt-6.1-terra']) {
      const page = tomorrow.models.find((candidate) => candidate.model.id === id)!;
      expect(page.promotional).toBe(false);
      expect(page.effective.input).toBe(page.model.pricing.input);
      const html = text(renderModelPage(page, ctx));
      // Other models on the page may still be promotional; this date is over.
      expect(html).not.toContain(formatDay(UNTIL));
      for (const example of page.examples) expect(example.promo).toBeNull();
    }
  });
});

describe('Grok 4.7 above 200,000 tokens', () => {
  it('bills the whole request at the long-prompt rates', () => {
    const grok = catalog.models.find((model) => model.id === 'xai-grok-4.7')!;
    const bill = (userTokens: number) =>
      conversationCost(
        grok,
        { systemTokens: 0, userTokens, outputTokens: 1_000, turns: 1 },
        { cachedInputShare: 0, asOf: TODAY },
      ).total;
    // $2/$6 per million below 200K, $4/$12 from 200K up, read on 2026-12-29.
    expect(bill(199_000)).toBeCloseTo(0.199 * 2 + 0.001 * 6, 8);
    expect(bill(200_000)).toBeCloseTo(0.2 * 4 + 0.001 * 12, 8);
    expect(bill(250_000)).toBeCloseTo(0.25 * 4 + 0.001 * 12, 8);
  });
});

describe('which model a provider page calls cheapest and dearest', () => {
  const answers = today.providers
    .filter((page) => page.models.some((entry) => Catalog.isSelectable(entry.model)))
    .map((page) => ({ page, answer: providerFaq(page, undefined)[0]!.answer }));

  it('never names a retired model', () => {
    const wrong = answers.flatMap(({ page, answer }) =>
      page.models
        .filter((entry) => !Catalog.isSelectable(entry.model))
        .filter(({ model }) => {
          // "GPT-5" is inside "GPT-5 Mini", so match the whole name only.
          const name = model.displayName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          return new RegExp(`(?:is|are|and|,) ${name}(?:, at| and |, [A-Z])`).test(answer);
        })
        .map(({ model }) => `${page.path}: ${model.displayName} in "${answer}"`),
    );
    expect(wrong).toEqual([]);
    expect(answers.length).toBeGreaterThan(10);
  });

  it('quotes rates that a model still on sale really charges', () => {
    for (const { page, answer } of answers) {
      const rates = page.models
        .filter((entry) => Catalog.isSelectable(entry.model))
        .map(({ effective }) => ratePhrase(effective.input));
      const quoted = [...answer.matchAll(/at (\$\d+(?:\.\d+)?)/g)].map((match) => match[1]!);
      expect(quoted.length, page.path).toBeGreaterThan(0);
      for (const figure of quoted) expect(rates, page.path).toContain(figure);
    }
  });
});

describe('which rate a comparison says decides the bill', () => {
  it('agrees with where the dollars go, on every comparison and workload', () => {
    let checked = 0;
    for (const page of today.comparisons) {
      for (const row of page.rows) {
        if (row.cheaper === 'tie') continue;
        // The split is worked out again here from the engine, not read off the row.
        const share = (model: Model): number => {
          const cost = conversationCost(model, row.profile.workload, { asOf: TODAY });
          return cost.outputCost / cost.total;
        };
        const [l, r] = [share(page.left), share(page.right)];
        const sentence = workloadVerdict(row, page.left, page.right);
        const says = (words: string) => sentence.includes(words);
        expect(says('the output rate decides most'), sentence).toBe(l > 0.6 && r > 0.6);
        expect(says('the input rate decides most'), sentence).toBe(l < 0.4 && r < 0.4);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(20);
  });
});

describe('how strongly a page says a price was checked', () => {
  it('says "seen", never "checked" or "verified", for a price that only came off a feed', () => {
    const feedOnly = today.models.filter((page) => page.model.provenance.source !== 'vendor');
    expect(feedOnly.length).toBeGreaterThan(0);
    for (const page of feedOnly) {
      const html = text(renderModelPage(page, ctx));
      expect(html, page.path).not.toMatch(/(?:last checked|last verified|verified on|last confirmed)/i);
      expect(html, page.path).toMatch(/seen in/i);
      expect(html, page.path).toContain('not checked on the vendor’s own page');
    }
  });
});

describe('a vendor that bills by the hour', () => {
  it('labels every quoted price as peak and prints the off-peak one with its hours', () => {
    const pages = today.models.filter((page) => page.effective.ratesApply !== undefined);
    expect(pages.map((page) => page.model.id).sort()).toEqual([
      'deepseek-deepseek-v4-flash',
      'deepseek-deepseek-v4-pro',
    ]);
    for (const page of pages) {
      const html = text(renderModelPage(page, ctx));
      expect(html).toMatch(/rates above are peak-hour rates \(.*UTC/);
      expect(html).toContain(`Off-peak: $${Number((page.effective.input / 2).toFixed(6))} in`);
      expect(modelFaq(page, { sourceLabel: 'x' })[0]!.answer).toMatch(/peak-hour rates .*Off-peak it costs/);
    }
  });
});

describe('a price change the vendor has announced', () => {
  it('is dated on the page of every model it touches', () => {
    const pages = today.models.filter(
      (page) =>
        page.model.pricing.scheduled && page.model.pricing.scheduled.from > catalog.generatedAt.slice(0, 10),
    );
    for (const page of pages) {
      const { from, cacheWrite } = page.model.pricing.scheduled!;
      const html = text(renderModelPage(page, ctx));
      expect(html, page.path).toContain(`From ${formatDay(from)}`);
      if (cacheWrite !== undefined)
        expect(html, page.path).toContain(`cache writes at $${cacheWrite} per 1M`);
    }
  });
});

describe('a model whose vendor publishes no cached-input price', () => {
  // Mistral's price table prints a dash under "Cached input" for these four;
  // the site used to publish a tenth of the input rate, taken from the feed.
  const unpublished = today.models.filter((page) => page.model.pricing.noCachedInputPrice === true);
  const priced = /cached[- ]input[^.|]{0,60}\$\d/i;

  it('covers the Mistral models whose row shows a dash', () => {
    expect(unpublished.map((page) => page.model.displayName).sort()).toEqual(
      expect.arrayContaining(['Ministral 3 14B', 'Ministral 3 3B', 'Ministral 3 8B', 'Mistral Small 4']),
    );
    for (const { model } of unpublished) expect(model.pricing.cachedInput, model.id).toBeUndefined();
  });

  it('says the price is not published, and never that caching is absent or free', () => {
    for (const page of unpublished) {
      const said = text(renderModelPage(page, ctx));
      const row = said.match(/Cached input not published not published [^.]+\./)?.[0];
      expect(row, page.path).toContain('shows no cached-input price for this model');
      expect(said, page.path).not.toMatch(priced);
      expect(said, page.path).not.toMatch(
        /(no|does not support|without) (prompt )?caching(?! and no batch)/i,
      );
      expect(said, page.path).not.toMatch(/cach\w+[^.]{0,30}\bfree\b/i);
    }
  });

  it('names them on the provider page and in the full catalog', () => {
    const provider = today.providers.find((page) => page.provider.id === 'mistral')!;
    const said = text(renderProviderPage(provider, ctx));
    expect(said).toMatch(/does not publish a cached-input price for [^.]*Ministral 3 3B/);
    const full = renderLlmsFullTxt(today, {
      siteUrl: ctx.siteUrl,
      apiUrl: ctx.apiUrl,
      generatedAt: ctx.generatedAt,
    });
    for (const { model } of unpublished) {
      const line = full.split('\n').find((row) => row.startsWith(`| [${model.displayName}](`));
      expect(line, model.id).toContain('| not published |');
    }
  });

  it('gives cached tokens the batch discount instead of charging them full price', () => {
    for (const { model } of unpublished) {
      if (model.pricing.batchDiscount === undefined) continue;
      const load = { systemTokens: 0, userTokens: 10_000, outputTokens: 0, turns: 1 };
      const cached = conversationCost(model, load, { cachedInputShare: 1, useBatchApi: true });
      const fresh = conversationCost(model, load, { cachedInputShare: 0, useBatchApi: true });
      expect(cached.total, model.id).toBeCloseTo(fresh.total, 12);
      expect(cached.assumptions.join(' ')).toContain(
        `${model.displayName} publishes no cached-input rate, so cached tokens are counted at the full input rate.`,
      );
    }
  });
});
