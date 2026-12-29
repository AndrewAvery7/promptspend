import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { conversationCost } from '../engine/cost';
import { decodeScenario } from '../url/scenario';
import { assertCatalog, type PricingCatalog } from '../pricing/types';
import {
  answers,
  answerText,
  buildJobPages,
  HIGH_SCORE,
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

describe('the cheapest-by-job pages', () => {
  it.each(pages.map((page) => [page.job.slug, page] as const))(
    '%s ranks by the calculator’s own cost, and both answers are really the cheapest',
    (_, page) => {
      const { overall, scored } = answers(page);
      const usable = catalog.models.filter(
        (m) =>
          m.status === 'current' &&
          !m.specialty &&
          !m.aliasOf &&
          conversationCost(m, page.job.workload, { asOf }).warnings.length === 0,
      );
      const cost = (list: typeof usable): number =>
        Math.min(...list.map((m) => conversationCost(m, page.job.workload, { asOf }).total));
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

  it('links every job from the list', () => {
    const html = renderCheapestIndex(pages, ctx);
    for (const page of pages) expect(html).toContain(`href="${page.path}"`);
  });
});
