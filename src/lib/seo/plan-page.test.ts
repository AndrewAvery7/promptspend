import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { conversationCost } from '../engine/cost';
import { assertCatalog, type PricingCatalog } from '../pricing/types';
import { JOBS } from './cheapest-pages';
import { assertPlans, breakEven, planWarnings, renderPlanPage } from './plan-page';
import type { RenderContext } from './render';

const read = (path: string): unknown =>
  JSON.parse(readFileSync(resolve(__dirname, '../../..', path), 'utf8'));
const catalog = read('public/data/pricing.json') as PricingCatalog;
assertCatalog(catalog);
const plans = read('data/plans.json');
assertPlans(plans);
const { vendors } = plans;
const asOf = new Date(catalog.generatedAt);
const ctx: RenderContext = {
  siteUrl: 'https://promptspend.com',
  basePath: '/',
  cssPath: '/assets/pages.css',
  generatedAt: catalog.generatedAt,
  apiUrl: 'https://promptspend.dev',
  hashInline: () => 'hash',
};

describe('the plan-or-API page', () => {
  it('breaks even at the first whole session that costs as much as the plan', () => {
    expect(breakEven(20, 0.5)).toBe(40);
    expect(breakEven(20, 0.51)).toBe(40);
    expect(breakEven(20, 0.49)).toBe(41);
  });

  it('works every figure out from the catalog', () => {
    const html = renderPlanPage(vendors, catalog, {}, asOf, '2026-12-29', ctx);
    for (const vendor of vendors) {
      const model = catalog.models.find((m) => m.id === vendor.everyday && m.status === 'current');
      if (!model) continue;
      const session = conversationCost(model, JOBS[0]!.workload, { asOf, cachedInputShare: 0.6 }).total;
      for (const plan of vendor.plans)
        expect(html).toContain(
          `<td class="num">${breakEven(plan.usd, session).toLocaleString('en-US')}<br />`,
        );
    }
    expect(html).not.toMatch(/undefined|NaN|Infinity/);
  });

  it('names each vendor page with the day it was read, and says limits are not published', () => {
    const html = renderPlanPage(vendors, catalog, {}, asOf, '2026-12-29', ctx);
    for (const vendor of vendors) expect(html).toContain(`href="${vendor.url}"`);
    expect(html).toContain('which most vendors do not publish');
    expect(html).toContain('It is not how');
  });

  it('still builds when a model it uses has been retired', () => {
    const without = { ...catalog, models: catalog.models.filter((m) => m.id !== vendors[0]!.everyday) };
    const html = renderPlanPage(vendors, without, {}, asOf, '2026-12-29', ctx);
    expect(html).toContain('none listed');
    expect(planWarnings(vendors, without, '2026-12-29')).toEqual(
      vendors
        .filter((v) => v.everyday === vendors[0]!.everyday)
        .map((v) => `${v.name}: ${v.everyday} is no longer a current model`),
    );
  });

  it('asks for a new reading once the prices are old', () => {
    expect(planWarnings([{ ...vendors[0]!, readOn: '2026-01-01' }], catalog, '2026-03-01')[0]).toMatch(
      /59 days ago/,
    );
  });

  it('refuses a file that claims an exact allowance without giving it', () => {
    expect(() => assertPlans({ vendors: [{ ...vendors[0]!, exact: true }] })).toThrow(/disagree/);
    expect(() => assertPlans({ vendors: [{ ...vendors[0]!, url: 'http://x' }] })).toThrow(/https/);
  });
});
