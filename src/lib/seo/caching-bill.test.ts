import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import pricing from '../../../public/data/pricing.json';
import { useEstimator } from '@/state/useEstimator';
import { Catalog } from '../pricing/catalog';
import type { PricingCatalog } from '../pricing/types';
import { formatMoney } from '../engine/format';
import { buildPages, cachedShare } from './pages';
import { renderModelPage, type RenderContext } from './render';

/**
 * The "with caching" bill on a page and the one in the calculator are the same
 * sum. This drives the calculator's own hook with the numbers a reader would
 * type, so a change to either side that parts them fails here.
 */
const published = pricing as unknown as PricingCatalog;
const NOW = new Date(published.generatedAt);
const CTX: RenderContext = {
  siteUrl: 'https://promptspend.com',
  basePath: '/',
  cssPath: '/assets/pages.css',
  generatedAt: published.generatedAt,
  apiUrl: 'https://promptspend.dev',
  hashInline: () => 'hash',
};

/** The published catalog with one model at fixed prices, so the pinned figures hold. */
const PINNED_ID = 'claude-opus-5-6';
const fixed: PricingCatalog = {
  ...published,
  models: published.models.map((model) =>
    model.id === PINNED_ID
      ? { ...model, pricing: { input: 4, output: 20, cachedInput: 0.2, cacheWrite: 5 } }
      : model,
  ),
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  window.history.replaceState(null, '', '/');
});
afterEach(() => vi.useRealTimers());

const set = buildPages(fixed, { asOf: NOW });

function calculatorBill(modelId: string, exampleIndex: number, share: number): number {
  const { profile } = set.models.find((page) => page.id === modelId)!.examples[exampleIndex]!;
  const { result } = renderHook(() => useEstimator(new Catalog(fixed)));
  act(() => {
    result.current.update('modelIds', [modelId]);
    result.current.updateNumber('systemTokens', profile.workload.systemTokens);
    result.current.updateNumber('userTokens', profile.workload.userTokens);
    result.current.updateNumber('outputTokens', profile.workload.outputTokens);
    result.current.updateNumber('turns', profile.workload.turns);
    result.current.updateNumber('conversationsPerDay', profile.scale.conversationsPerDay);
    result.current.updateNumber('cachedInputShare', share);
  });
  return result.current.rows[0]!.scaled.perMonth;
}

describe('the "with caching" bill', () => {
  it('is the calculator’s bill at the share the page names, and the sum the page describes', () => {
    const page = set.models.find((entry) => entry.id === PINNED_ID)!;
    const [chatbot, , agent] = page.examples;
    expect([cachedShare(chatbot!.profile), cachedShare(agent!.profile)]).toEqual([0.71, 0.85]);

    // By hand, for one chat: 26,700 input tokens over six turns. 18,957 of them
    // (71% of each request) are read at $0.20, 7,743 sent at $4, 852 (71% of the
    // first request) written once at $5, and 5,400 tokens of output at $20.
    const oneChat = (18_957 * 0.2 + 7_743 * 4 + 852 * 5 + 5_400 * 20) / 1e6;
    const shown = (example: typeof chatbot) => (example!.cached as { perMonth: number }).perMonth;
    expect(shown(chatbot)).toBeCloseTo(oneChat * 2_500 * 30, 6);
    expect(shown(chatbot)).toBeCloseTo(calculatorBill(PINNED_ID, 0, 0.71), 6);
    expect(shown(agent)).toBeCloseTo(calculatorBill(PINNED_ID, 2, 0.85), 6);

    const html = renderModelPage(page, CTX);
    expect(html).toContain(`With caching about <strong>${formatMoney(shown(chatbot))}</strong>`);
    expect(html).toContain('71% of the support chatbot’s input tokens and 85% of the coding agent’s');
    expect(html).toContain(
      'One cache write per conversation is counted, for the same share of the first request.',
    );
    expect(html).not.toMatch(/whole earlier conversation/);
  });

  it('agrees for a promotion, a long-prompt price, and a model with no write price', () => {
    const cached = set.models.filter((page) => typeof page.examples[0]!.cached === 'object');
    const picks = [
      cached.find((page) => page.promotional),
      cached.find((page) => page.model.pricing.longContext && page.model.status === 'current'),
      cached.find((page) => page.effective.cacheWrite === undefined && page.model.status === 'current'),
    ].filter((page) => page !== undefined);
    expect(picks.length).toBeGreaterThan(0);
    for (const page of picks) {
      const bill = page.examples[0]!.cached as { perMonth: number };
      expect(bill.perMonth, page.path).toBeCloseTo(calculatorBill(page.id, 0, 0.71), 6);
    }
  });
});
