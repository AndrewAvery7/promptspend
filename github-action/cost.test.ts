import { describe, expect, it } from 'vitest';
import { conversationCost } from '../packages/core/src/engine/cost';
import type { Model } from '../packages/core/src/pricing/types';
// @ts-expect-error — plain ESM with no types, so the action needs no build step.
import { compareCosts, monthlyCost, parseWorkloads, renderCost, usd } from './cost.mjs';

const TODAY = '2026-12-29';

const model = (id: string, pricing: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
  id,
  displayName: id,
  status: 'current',
  contextWindow: 1_000_000,
  pricing,
  provenance: { source: 'vendor', lastVerified: '2026-12-28' },
  ...extra,
});

const small = model('small', { input: 1, output: 4 });
const large = model('large', { input: 5, output: 30 }, { provenance: { lastVerified: '2026-12-20' } });

const workload = (extra: Record<string, unknown> = {}) => ({
  name: 'Support bot',
  model: 'small',
  inputTokens: 1000,
  outputTokens: 500,
  requestsPerMonth: 100_000,
  cachedInputTokens: 0,
  batch: false,
  ...extra,
});

const file = (...workloads: unknown[]) => JSON.stringify({ workloads });

describe('the cost of a pull request', () => {
  it('prices a request exactly as the PromptSpend calculator does', () => {
    const tiered = {
      input: 5,
      output: 30,
      cachedInput: 0.5,
      batchDiscount: 0.5,
      batchCachedInputDiscount: 1,
      longContext: { thresholdTokens: 272_000, input: 10, output: 45, cachedInput: 1 },
    };
    const cases = [
      { pricing: tiered, inputTokens: 272_000 },
      { pricing: tiered, inputTokens: 272_001 },
      {
        pricing: { ...tiered, longContext: { ...tiered.longContext, thresholdInclusive: true } },
        inputTokens: 272_000,
      },
      {
        pricing: { input: 3, output: 15, intro: { input: 2, output: 10, until: TODAY } },
        inputTokens: 4000,
      },
      { pricing: { input: 3, output: 15 }, inputTokens: 4000 },
    ];
    for (const { pricing, inputTokens } of cases) {
      for (const batch of [false, true]) {
        for (const share of [0, 0.5]) {
          const listed = model('m', pricing);
          const engine = conversationCost(
            listed as unknown as Model,
            { systemTokens: inputTokens, userTokens: 0, outputTokens: 700, turns: 1 },
            { asOf: new Date(`${TODAY}T12:00:00Z`), useBatchApi: batch, cachedInputShare: share },
          );
          const ours = monthlyCost(
            listed,
            workload({
              inputTokens,
              outputTokens: 700,
              requestsPerMonth: 1,
              batch,
              cachedInputTokens: Math.round(inputTokens * share),
            }),
            TODAY,
          );
          // The action says it leaves cache writes out; everything else must agree.
          expect(ours).toBeCloseTo(engine.inputCost + engine.outputCost, 10);
        }
      }
    }
  });

  it('says what a model switch adds, in dollars and percent', () => {
    const result = compareCosts({
      before: [workload()],
      after: [workload({ model: 'large' })],
      models: [small, large],
      today: TODAY,
    });
    expect([result.before, result.after]).toEqual([300, 2000]);
    const { title, body } = renderCost(result);
    expect(title).toBe('AI cost change: +$1,700/month (+567%)');
    expect(body).toContain('| Support bot | $300<br>`small` | $2,000<br>`large` | +$1,700/month (+567%) |');
    expect(body).toContain('Prices checked 2026-12-20, [PromptSpend]');
  });

  it('counts added and removed workloads, and calls no change none', () => {
    const run = (before: unknown[], after: unknown[]) =>
      renderCost(compareCosts({ before, after, models: [small, large], today: TODAY })).title;
    expect(run([], [workload()])).toBe('AI cost change: +$300/month');
    expect(run([workload()], [])).toBe('AI cost change: -$300/month (-100%)');
    expect(run([workload()], [workload()])).toBe('AI cost change: none');
  });

  it('leaves an unpriced model out of both totals instead of reporting a false saving', () => {
    const result = compareCosts({
      before: [workload()],
      after: [workload({ model: 'house-model' })],
      models: [small],
      today: TODAY,
    });
    expect([result.before, result.after]).toEqual([0, 0]);
    const { body } = renderCost(result);
    expect(body).toContain('not counted');
    expect(body).toContain('Not in the catalog, so not counted: `house-model`.');
  });

  it('prices an alias as the model it routes to', () => {
    const alias = model('latest', { input: 99, output: 99 }, { aliasOf: 'small' });
    const result = compareCosts({
      before: null,
      after: [workload({ model: 'latest' })],
      models: [small, alias],
      today: TODAY,
    });
    expect(result.after).toBe(300);
    expect(renderCost(result).title).toBe('AI cost: $300/month');
  });

  it('refuses names that could put a link, a mention or markup in the comment', () => {
    for (const name of [
      '@someone',
      'see https://example.com',
      'see www.example.com',
      '[a](b)',
      '<img src=x>',
      'a | b',
      'two\nlines',
      '',
    ])
      expect(() => parseWorkloads(file({ ...workload(), name }), 'w.json'), name).toThrow(/"name" must be/);
    expect(() => parseWorkloads(file({ ...workload(), model: 'a`b' }), 'w.json')).toThrow(/"model" must be/);
  });

  it('says what is wrong with a workload file instead of pricing half of it', () => {
    const bad = (extra: object) => () => parseWorkloads(file({ ...workload(), ...extra }), 'w.json');
    expect(() => parseWorkloads('{', 'w.json')).toThrow('w.json is not valid JSON.');
    expect(() => parseWorkloads('{}', 'w.json')).toThrow('needs a "workloads" list');
    expect(bad({ inputTokens: '1000' })).toThrow('"inputTokens" must be a number');
    expect(bad({ requestsPerMonth: -1 })).toThrow('"requestsPerMonth" must be a number');
    expect(bad({ cachedInputTokens: 2000 })).toThrow('no larger than "inputTokens"');
    expect(bad({ cachedTokens: 10 })).toThrow('a field this check does not know');
    expect(() => parseWorkloads(file(workload(), workload()), 'w.json')).toThrow('the same name');
    expect(parseWorkloads(file(workload()), 'w.json')).toEqual([workload()]);
  });

  it('never prints a cost as nothing', () => {
    expect([usd(0), usd(0.001), usd(12.345), usd(1234.5)]).toEqual([
      '$0.00',
      'under $0.01',
      '$12.35',
      '$1,235',
    ]);
  });
});
