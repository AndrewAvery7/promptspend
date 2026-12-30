import { describe, expect, it } from 'vitest';
import type { Model, Pricing } from '@/lib/pricing/types';
import { decodeScenario, DEFAULT_SCENARIO, encodeScenario, type Scenario } from '@/lib/url/scenario';
import {
  compareModels,
  conversationCost,
  costPerSuccess,
  priceModel,
  sessionTokens,
  type Workload,
} from './cost';
import { buildInsights } from './insights';
import { lastStepThatFits, roundLimit, runBuildUp, stopAfter } from './run-limit';

/**
 * One agent run, by hand, at $2 in and $10 out per million (Claude Sonnet 5).
 *
 * 6,000 tokens of instructions and tools, a 500-token task, 12 steps, 1,500
 * back from a tool and 400 written at each. Step 1 sends 6,500. Every later
 * step sends 1,900 more than the one before (the last reply and the last tool
 * result), so step 12 sends 6,500 + 11 x 1,900 = 27,400.
 *
 *   input   12 x 6,500 + 1,900 x (1 + 2 + ... + 11) = 78,000 + 125,400 = 203,400
 *   output  12 x 400 = 4,800
 *   cost    203,400 x $2 + 4,800 x $10 = $0.4548, and 10% of steps again $0.50028
 */
const RUN: Workload = {
  systemTokens: 6000,
  userTokens: 500,
  outputTokens: 400,
  turns: 12,
  followUpTokens: 1500,
};
const asOf = new Date('2026-12-29T12:00:00Z');

const model = (pricing: Pricing): Model => ({
  id: 'claude-sonnet-5',
  providerId: 'anthropic',
  displayName: 'Claude Sonnet 5',
  status: 'current',
  contextWindow: 1_000_000,
  tokenizer: { kind: 'approx', charsPerToken: 3.8, cjkCharsPerToken: 1.5 },
  capabilities: { reasoning: false, vision: false },
  provenance: { source: 'vendor', lastVerified: '2026-12-29' },
  pricing,
});
const SONNET = model({ input: 2, output: 10, cachedInput: 0.2, cacheWrite: 2.5 });
const options = { asOf, retryRate: 0.1 };

describe('an agent run', () => {
  it('counts every step re-sending the ones before it', () => {
    expect(sessionTokens(RUN)).toEqual({
      inputTokens: 203_400,
      outputTokens: 4_800,
      // Everything but the instructions, the task and each new tool result.
      historyTokens: 203_400 - 12 * 6_000 - 500 - 11 * 1_500,
      peakRequestTokens: 27_400,
    });
  });

  it('costs what the hand sum says, a run, a finished task and a month', () => {
    const run = conversationCost(SONNET, RUN, options).total;
    expect(run).toBeCloseTo(0.50028, 9);
    expect(costPerSuccess(run, 0.8)).toBeCloseTo(0.62535, 9);
    expect(costPerSuccess(run, 0)).toBeNull();
    const scale = { conversationsPerDay: 200, monthlyActiveUsers: 1500, revenuePerUserPerMonth: 12 };
    expect(priceModel(SONNET, RUN, scale, options).scaled.perMonth).toBeCloseTo(3001.68, 6);
  });

  it('prices each step on its own, and the steps add up to the run', () => {
    const { turnCosts, total } = conversationCost(SONNET, RUN, options);
    // 6,500 in and 400 out; then 27,400 in and 400 out; both with a tenth again.
    expect(turnCosts[0]).toBeCloseTo(0.0187, 9);
    expect(turnCosts[11]).toBeCloseTo(0.06468, 9);
    expect(turnCosts.reduce((sum, step) => sum + step, 0)).toBeCloseTo(total, 9);
  });

  it('reads the run so far from the cache and writes what is new', () => {
    // Read: every request but the last, 203,400 - 27,400 = 176,000 at $0.20.
    // Written once each: 27,400 at $2.50. Output: 4,800 at $10. A tenth again.
    const sum = ((176_000 * 0.2 + 27_400 * 2.5 + 4_800 * 10) / 1e6) * 1.1;
    expect(conversationCost(SONNET, RUN, { ...options, cacheReuse: 'history' }).total).toBeCloseTo(sum, 9);
  });

  it('adds tools billed by the call, untouched by token discounts or repeats', () => {
    const batch = model({ input: 2, output: 10, batchDiscount: 0.5 });
    const tools = { ...options, paidToolCalls: 3, toolCallPrice: 10 };
    // Three searches at $10 per 1,000 are $0.03.
    expect(conversationCost(SONNET, RUN, tools).total).toBeCloseTo(0.53028, 9);
    expect(conversationCost(batch, RUN, { ...tools, useBatchApi: true }).total).toBeCloseTo(0.28014, 9);
    expect(conversationCost(SONNET, RUN, tools).assumptions).toContain(
      '3 paid tool calls a run at $10 per 1,000.',
    );
  });

  it('is the same bill as a chat whose messages are as long as the tool results', () => {
    const chat: Workload = { systemTokens: 800, userTokens: 400, outputTokens: 900, turns: 6 };
    const asRun = { ...chat, followUpTokens: 400 };
    expect(sessionTokens(asRun)).toEqual(sessionTokens(chat));
    expect(conversationCost(SONNET, asRun, options).total).toBe(
      conversationCost(SONNET, chat, options).total,
    );
  });

  it('speaks of steps and runs, not turns and conversations', () => {
    const small = { ...SONNET, contextWindow: 20_000 };
    const { warnings, assumptions } = conversationCost(small, RUN, options);
    expect(warnings.join(' ')).toMatch(/largest step .* this run could not finish/);
    expect(assumptions).toContain('10% of steps are run again, and both attempts are paid for.');
  });

  it('opens from a shared link at the same bill', () => {
    const scenario: Scenario = {
      ...DEFAULT_SCENARIO,
      ...RUN,
      retryRate: 0.1,
      successRate: 0.8,
      paidToolCalls: 2,
      toolCallPrice: 14,
      conversationsPerDay: 200,
    };
    const opened = decodeScenario(encodeScenario(scenario));
    expect(opened).toEqual(scenario);
    const bill = (s: Scenario) => priceModel(SONNET, s, s, { ...s, asOf }).scaled.perMonth;
    expect(bill(opened)).toBe(bill(scenario));
    // A chat's link says nothing of any of this.
    expect(encodeScenario(DEFAULT_SCENARIO)).not.toMatch(/tool=|ok=|calls=|callfee=/);
    expect(decodeScenario(encodeScenario(DEFAULT_SCENARIO))).toEqual(DEFAULT_SCENARIO);
  });
});

describe('where to stop a run', () => {
  it('allows half as many steps again, and a round sum of money', () => {
    expect(stopAfter(12)).toBe(18);
    expect(stopAfter(1)).toBe(2);
    // Eighteen steps: 18 x 6,500 + 1,900 x 153 = 407,700 in and 7,200 out.
    const longer = conversationCost(SONNET, { ...RUN, turns: stopAfter(12) }, options).total;
    expect(longer).toBeCloseTo(((407_700 * 2 + 7_200 * 10) / 1e6) * 1.1, 9);
    expect(roundLimit(longer)).toBe(1);
    expect([0.121, 0.15, 7.4, 23, 0].map(roundLimit)).toEqual([0.15, 0.15, 7.5, 25, 0]);
  });
});

describe('where the cost builds up', () => {
  const sum = (steps: readonly number[]) => steps.reduce((total, step) => total + step, 0);

  it.each([
    ['tokens only', {}],
    ['paid tool calls', { paidToolCalls: 12, toolCallPrice: 10 }],
    ['fewer calls than steps', { paidToolCalls: 5, toolCallPrice: 14 }],
    ['the run so far cached', { cacheReuse: 'history' as const }],
    ['both caches and paid calls', { cacheReuse: 'both' as const, paidToolCalls: 3, toolCallPrice: 10 }],
  ])('adds up to the run on the card, and the limit to the longer run: %s', (_, extra) => {
    for (const turns of [1, 2, 12, 50, 200]) {
      const workload = { ...RUN, turns };
      const built = runBuildUp(SONNET, workload, { ...options, ...extra });
      const card = conversationCost(SONNET, workload, { ...options, ...extra }).total;
      expect(sum(built.steps.slice(0, turns))).toBeCloseTo(card, 9);
      expect(built.plannedCost).toBe(card);
      expect(sum(built.steps)).toBeCloseTo(built.total, 9);
      // The longer run, priced on its own at the same number of calls a step.
      const stop = built.steps.length;
      const calls = ((extra as { paidToolCalls?: number }).paidToolCalls ?? 0) * (stop / turns);
      const longer = { ...options, ...extra, paidToolCalls: calls };
      expect(built.total).toBeCloseTo(conversationCost(SONNET, { ...RUN, turns: stop }, longer).total, 9);
    }
  });

  it('counts a call a step in the longer run, by hand', () => {
    // As planned: $0.50028 of tokens and 12 calls at a cent. To step 18:
    // $0.97614 of tokens and 18 calls.
    const built = runBuildUp(SONNET, RUN, { ...options, paidToolCalls: 12, toolCallPrice: 10 });
    expect(built.plannedCost).toBeCloseTo(0.62028, 9);
    expect(built.total).toBeCloseTo(1.15614, 9);
    expect(roundLimit(built.total)).toBeGreaterThanOrEqual(built.total);
  });

  it.each([
    // 6,000 read or not, 500 new, 400 written, a tenth again.
    ['none', 6_500 * 2 + 400 * 10],
    ['history', 6_500 * 2 + 400 * 10],
    ['prompt', 6_000 * 0.2 + 500 * 2 + 400 * 10],
    ['both', 6_000 * 0.2 + 500 * 2 + 400 * 10],
  ] as const)('starts a one-step run at what the card says, caching %s', (cacheReuse, perMillion) => {
    const one = { ...RUN, turns: 1 };
    const { steps } = runBuildUp(SONNET, one, { ...options, cacheReuse });
    expect(steps).toHaveLength(2);
    expect(steps[0]).toBeCloseTo((perMillion / 1e6) * 1.1, 9);
    expect(steps[0]).toBeCloseTo(conversationCost(SONNET, one, { ...options, cacheReuse }).total, 9);
  });

  it('stops where the model runs out of room', () => {
    // Step 102 sends 6,500 + 101 x 1,900 = 198,400 and writes 400. Step 103 is
    // 1,900 more: 200,700, past 200,000.
    const small = { ...SONNET, contextWindow: 200_000 };
    expect(lastStepThatFits(small, RUN)).toBe(102);
    expect(runBuildUp(small, { ...RUN, turns: 80 }, options).steps).toHaveLength(102);
    expect(runBuildUp(small, RUN, options).steps).toHaveLength(18);
    // A plan that is itself too long is drawn as planned, and says so.
    expect(runBuildUp(small, { ...RUN, turns: 120 }, options)).toMatchObject({ planned: 120, fits: 102 });
    expect(lastStepThatFits({ ...small, contextWindow: 5_000 }, RUN)).toBe(0);
    expect(lastStepThatFits({ ...small, maxInput: 6_500 }, RUN)).toBe(1);
    expect(lastStepThatFits(small, { ...RUN, followUpTokens: 0, outputTokens: 0 })).toBe(Infinity);
  });

  it('names the part of the bill that is biggest, tools included', () => {
    const scale = { conversationsPerDay: 200, monthlyActiveUsers: 1500, revenuePerUserPerMonth: 0 };
    const first = (extra: object) =>
      buildInsights(compareModels([SONNET], RUN, scale, { ...options, ...extra }), RUN, 0)[0];
    // Input is 203,400 x $2 x 1.1 = $0.44748 of $0.50028.
    expect(first({})?.text).toMatch(/^Input is \*\*89%\*\*/);
    // With 12 calls at a cent, of $0.62028.
    expect(first({ paidToolCalls: 12 })?.text).toMatch(/^Input is \*\*72%\*\*/);
    // With 100, a dollar of $1.50028.
    expect(first({ paidToolCalls: 100 })?.text).toMatch(/^Paid tool calls are \*\*67%\*\*/);
  });
});
