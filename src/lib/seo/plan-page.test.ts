import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { conversationCost } from '../engine/cost';
import { assertCatalog, type PricingCatalog } from '../pricing/types';
import { JOBS } from './cheapest-pages';
import { assertPlans, breakEven, creditWords, planWarnings, renderPlanPage } from './plan-page';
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

  it('shows a monthly API credit with what it covers, and counts it only for those who would use it', () => {
    const html = renderPlanPage(vendors, catalog, {}, asOf, '2026-12-29', ctx);
    expect(html).not.toContain('The exception');
    const withCredit = vendors.filter((v) => v.credit);
    expect(withCredit.length).toBeGreaterThan(0);
    for (const vendor of withCredit) {
      expect(html).toContain(`href="${vendor.credit!.url}"`);
      for (const plan of vendor.plans)
        if (plan.creditUsd !== undefined) expect(html).toContain(`<td class="num">$${plan.creditUsd}</td>`);
    }
    const session = { model: catalog.models[0]!, path: undefined, cached: 0.5, best: 0.4, full: 1 };
    const vendor = {
      ...vendors[0]!,
      plans: [
        { name: 'Small', usd: 20 },
        { name: 'Middle', usd: 50, creditUsd: 10 },
        { name: 'Large', usd: 100, creditUsd: 100 },
      ],
    };
    const words = creditWords(vendor, session);
    expect(words).toContain('Large costs you nothing extra');
    expect(words).toContain('80 sessions for Middle'); // ($50 - $10) / $0.50
    expect(words).not.toContain('Small');
  });

  it('gives the break-even as a range, because the cache share is a guess', () => {
    const html = renderPlanPage(vendors, catalog, {}, asOf, '2026-12-29', ctx);
    const vendor = vendors.find(
      (v) =>
        v.plans.some((plan) => plan.usd === 20) &&
        catalog.models.some((m) => m.id === v.everyday && m.status === 'current'),
    );
    if (!vendor) return;
    const model = catalog.models.find((m) => m.id === vendor.everyday)!;
    const at = [0, 0.6].map((cachedInputShare) =>
      breakEven(20, conversationCost(model, JOBS[0]!.workload, { asOf, cachedInputShare }).total),
    );
    // 269,500 of the session's 318,000 tokens repeat an earlier step. The other 48,500 are written once.
    const { input, output, cachedInput = input, cacheWrite = input } = model.pricing;
    at.push(breakEven(20, (269_500 * cachedInput + 48_500 * cacheWrite + 30_000 * output) / 1_000_000));
    expect(html).toContain(`${at[0]} sessions with no caching, ${at[1]} at 60% and ${at[2]} at 85%`);
  });

  it('writes a plan’s price as its vendor does', () => {
    const html = renderPlanPage(vendors, catalog, {}, asOf, '2026-12-29', ctx);
    for (const plan of vendors.flatMap((v) => v.plans))
      expect(html).toContain(`<td class="num">$${plan.usd}</td>`);
  });

  it('refuses a file that claims an exact allowance without giving it', () => {
    expect(() => assertPlans({ vendors: [{ ...vendors[0]!, exact: true }] })).toThrow(/disagree/);
    expect(() => assertPlans({ vendors: [{ ...vendors[0]!, url: 'http://x' }] })).toThrow(/https/);
    expect(() => assertPlans({ vendors: [{ ...vendors[0]!, credit: undefined }] })).toThrow(/credit/);
  });
});
