import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { conversationCost, sessionTokens } from '../engine/cost';
import { decodeScenario } from '../url/scenario';
import { assertCatalog, type Model, type PricingCatalog } from '../pricing/types';
import {
  answers,
  answerText,
  buildJobPages,
  HIGH_SCORE,
  introWinner,
  renderCheapestIndex,
  renderJobPage,
} from './cheapest-pages';
import { buildPages } from './pages';
import type { RenderContext } from './render';

const catalog = JSON.parse(
  readFileSync(resolve(__dirname, '../../../public/data/pricing.json'), 'utf8'),
) as PricingCatalog;
assertCatalog(catalog);
const asOf = new Date(catalog.generatedAt);
const set = buildPages(catalog, { asOf });
const pages = buildJobPages(catalog, set, asOf);
const ctx: RenderContext = {
  siteUrl: 'https://promptspend.com',
  basePath: '/',
  cssPath: '/assets/pages.css',
  generatedAt: catalog.generatedAt,
  apiUrl: 'https://promptspend.dev',
  hashInline: () => 'hash',
};

/** A model priced as it will be once any introductory offer is over. */
const regular = (m: Model): Model => ({ ...m, pricing: { ...m.pricing, intro: undefined } });

describe('the cheapest-by-job pages', () => {
  it.each(pages.map((page) => [page.job.slug, page] as const))(
    '%s ranks by the calculator’s own cost at regular prices, and both answers are really the cheapest',
    (_, page) => {
      const { overall, scored } = answers(page);
      const usable = catalog.models.filter(
        (m) =>
          m.status === 'current' &&
          !m.specialty &&
          !m.aliasOf &&
          conversationCost(regular(m), page.job.workload, { asOf }).warnings.length === 0,
      );
      const cost = (list: typeof usable): number =>
        Math.min(...list.map((m) => conversationCost(regular(m), page.job.workload, { asOf }).total));
      expect(page.rows).toHaveLength(usable.length);
      expect(overall!.each).toBe(cost(usable));
      expect(scored!.each).toBe(cost(usable.filter((m) => (m.capabilityIndex ?? 0) >= HIGH_SCORE)));
      expect(overall!.perMonth).toBeCloseTo(overall!.each * page.job.perDay * 30, 6);
    },
  );

  it('leaves out models that cannot take the job, and says how many', () => {
    const tiny: PricingCatalog = {
      ...catalog,
      models: catalog.models.map((m) =>
        m.id === pages[0]!.rows[0]!.model.id ? { ...m, contextWindow: 4_000, maxOutputTokens: undefined } : m,
      ),
    };
    const [page] = buildJobPages(tiny, buildPages(tiny, { asOf }), asOf);
    expect(page!.unable).toBe(pages[0]!.unable + 1);
    expect(renderJobPage(page!, [page!], ctx)).toContain(`${page!.unable} more model`);
  });

  it.each(pages.map((page) => [page.job.slug, page] as const))('%s says what it must', (_, page) => {
    const html = renderJobPage(page, pages, ctx);
    expect(html).toContain(`<h1>Cheapest LLM for ${page.job.name}</h1>`);
    expect(html).toContain('Retries are not included');
    expect(html).toContain('id="all"');
    expect(html).toContain('id="scored-90"');
    expect(html).toMatch(/Prices checked/);
    expect(answerText(page)).toMatch(/^On \w{3} \d{1,2}, 20\d\d, the cheapest model for /);
    // A discount we have no rate for is "not on file", never "none".
    expect(html).not.toMatch(/not offered|undefined|NaN/);
  });

  it('opens the calculator with this job’s numbers and both answers', () => {
    const page = pages[0]!;
    const link = /class="cta" href="\/\?([^"]+)"/.exec(renderJobPage(page, pages, ctx))![1]!;
    const scenario = decodeScenario(link.replace(/&amp;/g, '&'));
    expect(scenario).toMatchObject({ ...page.job.workload, conversationsPerDay: page.job.perDay });
    expect(scenario.modelIds).toEqual([
      ...new Set([answers(page).overall!.model.id, answers(page).scored!.model.id]),
    ]);
  });

  it('marks a model with no score as not scored', () => {
    const page = pages[0]!;
    const unscored = { ...page, rows: [{ ...page.rows[0]!, score: null }, ...page.rows.slice(1)] };
    expect(answerText(unscored)).toContain('(not scored)');
    expect(renderJobPage(unscored, pages, ctx)).toContain('<td class="num">not scored</td>');
  });

  // The numbers a reader can see have to add up to the figure beside them.
  it.each(pages.map((page) => [page.job.slug, page] as const))(
    '%s states every token it charges for',
    (_, { job, rows }) => {
      const { systemTokens, userTokens, outputTokens, turns } = job.workload;
      for (const count of [systemTokens, userTokens, outputTokens])
        expect(job.shape).toContain(count.toLocaleString('en-US'));
      const flat = rows.find((row) => !row.model.pricing.longContext && !row.model.pricing.scheduled)!;
      const read = sessionTokens(job.workload).inputTokens;
      if (turns === 1) expect(read).toBe(systemTokens + userTokens);
      const { input, output } = flat.model.pricing;
      expect(flat.each).toBeCloseTo((read * input + outputTokens * turns * output) / 1_000_000, 9);
    },
  );

  it('prices a summary as 12,200 tokens read and 800 written', () => {
    const { job, rows } = pages.find((page) => page.job.slug === 'long-document-summarizing')!;
    expect(job.shape).toContain('200 tokens of instructions');
    const row = rows.find((r) => !r.model.pricing.longContext && !r.model.pricing.scheduled)!;
    const { input, output } = row.model.pricing;
    expect(row.each * 1_000).toBeCloseTo((12_200 * input + 800 * output) / 1_000, 9);
  });

  it('says how many current models it leaves out, and why', () => {
    const current = catalog.models.filter((m) => m.status === 'current');
    for (const page of pages) {
      const { specialized, duplicates } = page.leftOut;
      expect(page.rows.length + page.unable + specialized + duplicates).toBe(current.length);
    }
    const html = renderCheapestIndex(pages, ctx);
    expect(html).not.toContain('every current model');
    if (pages[0]!.leftOut.specialized > 0)
      expect(html).toContain(`${pages[0]!.leftOut.specialized} models made for one field`);
  });

  it('links every job from the list', () => {
    const html = renderCheapestIndex(pages, ctx);
    for (const page of pages) expect(html).toContain(`href="${page.path}"`);
  });
});

describe('a model that wins only on an introductory price', () => {
  // A made-up model with a dear regular price and an offer that ends on January 6.
  const base = pages[0]!.rows.find((row) => !row.intro)!;
  const LAST_DAY = '2027-01-06';
  const offered: PricingCatalog = {
    ...catalog,
    models: catalog.models.map(regular),
  };
  offered.models.push({
    ...base.model,
    id: 'promo-model',
    displayName: 'Promo Model',
    capabilityIndex: 50,
    pricing: {
      input: base.model.pricing.input * 1.5,
      output: base.model.pricing.output * 1.5,
      intro: {
        input: base.model.pricing.input / 4,
        output: base.model.pricing.output / 4,
        until: LAST_DAY,
      },
    },
  });
  const on = (time: string) => {
    const at = new Date(time);
    return buildJobPages(offered, buildPages(offered, { asOf: at }), at);
  };
  const during = on('2027-01-06T12:00:00Z');
  const after = on('2027-01-07T00:00:00Z');

  it('is named beside the regular-price answer, with its last day', () => {
    for (const page of during) {
      expect(answers(page).overall!.model.id).not.toBe('promo-model');
      expect(introWinner(page)!.model.id).toBe('promo-model');
      expect(answerText(page)).toContain('Until Jan 6, 2027, Promo Model');
      expect(renderJobPage(page, during, ctx)).toContain('on an intro price until Jan 6, 2027');
    }
    expect(renderCheapestIndex(during, ctx)).toMatch(/Until Jan 6, 2027, .*Promo Model/);
  });

  it('is gone the morning after, and nothing else on the page has changed', () => {
    for (const [i, page] of after.entries()) {
      expect(introWinner(page)).toBeUndefined();
      expect(answerText(page)).not.toContain('Promo Model');
      expect(answers(page).overall!.model.id).toBe(answers(during[i]!).overall!.model.id);
      expect(answers(page).scored!.model.id).toBe(answers(during[i]!).scored!.model.id);
      expect(page.rows.map((row) => [row.model.id, row.each, row.perMonth, row.perMonthSaved])).toEqual(
        during[i]!.rows.map((row) => [row.model.id, row.each, row.perMonth, row.perMonthSaved]),
      );
    }
    expect(renderCheapestIndex(after, ctx)).not.toContain('Promo Model');
  });

  // The page as built today, read after every offer now on record has ended.
  it('gives the live catalog the same answers once its own offers are over', () => {
    const last = catalog.models
      .flatMap((m) => m.pricing.intro?.until ?? [])
      .sort()
      .at(-1);
    if (!last) return;
    const at = new Date(Date.parse(`${last}T00:00:00Z`) + 86_400_000);
    const settled = { ...catalog, models: catalog.models.filter((m) => !m.pricing.scheduled) };
    const build = (time: Date) => buildJobPages(settled, buildPages(settled, { asOf: time }), time);
    const later = build(at);
    for (const [i, page] of build(asOf).entries()) {
      expect(introWinner(later[i]!)).toBeUndefined();
      expect(answers(later[i]!).overall!.each).toBe(answers(page).overall!.each);
      expect(answers(later[i]!).scored!.each).toBe(answers(page).scored!.each);
    }
  });
});
