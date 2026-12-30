import { describe, expect, it } from 'vitest';
import { Catalog } from '@/lib/pricing/catalog';
import type { PricingCatalog } from '@/lib/pricing/types';
import { DEFAULT_SCENARIO, decodeScenario, type Scenario } from '@/lib/url/scenario';
import pricing from '../../../public/data/pricing.json';
import { compareModels } from './cost';
import { estimateCsv } from './estimate-csv';

const real = pricing as unknown as PricingCatalog;
const NOW = new Date('2026-12-29T12:00:00Z');

/** Split one file back into its notes and its table, as a spreadsheet would. */
function read(csv: string): { notes: Map<string, string>; rows: Record<string, string>[] } {
  const lines = csv.trim().split('\r\n').map(cells);
  const start = lines.findIndex((line) => line[0] === 'model');
  const header = lines[start]!;
  return {
    notes: new Map(lines.slice(0, start).map(([key, value]) => [key!, value ?? ''])),
    rows: lines
      .slice(start + 1)
      .map((line) => Object.fromEntries(header.map((name, i) => [name, line[i] ?? '']))),
  };
}

function cells(line: string): string[] {
  return [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map(
    ([, quoted, plain]) => quoted?.replaceAll('""', '"') ?? plain ?? '',
  );
}

/** A conversation's cost from the file's own words. Nothing here comes from the engine. */
function recalculate(notes: Map<string, string>, row: Record<string, string>): number {
  const n = (name: string): number => Number(row[name]);
  const rate = (name: string, otherwise: number): number => (row[name] === '' ? otherwise : n(name));
  const share = Number.parseFloat(notes.get('cache-hit share assumed')!) / 100;
  const reasoning = Number(notes.get('reasoning-token multiplier'));
  const agent = notes.get('priced as') === 'an agent run';
  const turns = Number(notes.get(agent ? 'steps per run' : 'turns per conversation'));
  const long = rate('long_context_from_tokens', Infinity);
  const [multiplier, cachedMultiplier] = [n('rate_multiplier'), n('cached_input_multiplier')];
  const [system, user, output] = [
    n('system_tokens'),
    n(agent ? 'task_tokens' : 'user_tokens_per_turn'),
    n(agent ? 'output_tokens_per_step' : 'output_tokens_per_turn'),
  ];
  // An agent run brings a tool result to each later step, a chat another message.
  const later = Number(notes.get('new input at each later step') ?? user);
  const tools =
    (Number(notes.get(`paid tool calls per ${agent ? 'run' : 'conversation'}`)) *
      Number(notes.get('US dollars per 1,000 paid tool calls'))) /
    1000;
  const minimum = n('cache_minimum_tokens');
  const reuse = notes.get('cache reuse')!;
  const history = /(conversation|run) so far/.test(reuse) && turns > 1;
  const sharedPrompt = /system prompt|instructions and tools/.test(reuse) && system >= minimum;

  let total = 0;
  let saved = 0;
  for (let turn = 0; turn < turns; turn += 1) {
    const request = system + user + turn * (later + output);
    const tier = request >= long ? 'long_context_' : '';
    const input = n(`${tier}input_per_1m`);
    const cachedRate = rate(`${tier}cached_input_per_1m`, NaN);
    let [read, written] = [0, 0];
    if (row.cached_input_per_1m !== '') {
      if (share > 0) {
        read = Math.round(request * share);
        written = request - read;
      } else {
        read = Math.max(sharedPrompt ? system : 0, saved);
        if (history && request >= minimum) {
          written = request - read;
          saved = request;
        }
      }
    }
    total += (request - read - written) * input * multiplier;
    total += read * (Number.isNaN(cachedRate) ? input * multiplier : cachedRate * cachedMultiplier);
    total += written * rate(`${tier}cache_write_per_1m`, input) * multiplier;
    total += Math.round(output * reasoning) * n(`${tier}output_per_1m`) * multiplier;
  }
  const retries = Number.parseFloat(notes.get(agent ? 'steps run again' : 'requests sent again')!) / 100;
  return (total * (1 + retries)) / 1e6 + tools;
}

const scenarios: Record<string, Partial<Scenario>> = {
  'the default chat': {},
  'caching, batch and reasoning': { cachedInputShare: 0.6, useBatchApi: true, reasoningMultiplier: 2.5 },
  'requests past the long-context mark': {
    systemTokens: 150_000,
    userTokens: 40_000,
    outputTokens: 20_000,
    turns: 9,
    cachedInputShare: 0.35,
  },
  'both caching questions, on working days': {
    systemTokens: 3000,
    cacheReuse: 'both',
    retryRate: 0.05,
    daysPerMonth: 22,
  },
  'a long cache, and work that can wait': { cacheReuse: 'history', longCache: true, backgroundHours: 8 },
  'off-peak work with a shared prompt': { systemTokens: 6000, cacheReuse: 'prompt', offPeakShare: 0.79 },
  'an agent run with web searches': {
    systemTokens: 6000,
    userTokens: 500,
    outputTokens: 400,
    turns: 12,
    followUpTokens: 1500,
    cacheReuse: 'both',
    retryRate: 0.1,
    successRate: 0.8,
    paidToolCalls: 3,
    toolCallPrice: 14,
  },
  'cached batch work': { cacheReuse: 'history', useBatchApi: true },
};

describe('estimateCsv', () => {
  // Every model in the catalog, with a promotion put on one so that path is
  // covered whatever happens to be on offer today.
  const models = structuredClone(real.models);
  const promoted = models.find((m) => m.pricing.intro === undefined && m.pricing.longContext === undefined)!;
  promoted.pricing.intro = {
    input: promoted.pricing.input / 2,
    output: promoted.pricing.output / 2,
    until: '2027-01-15',
  };
  const catalog = new Catalog({ ...real, models });

  const build = (change: Partial<Scenario>) => {
    const scenario: Scenario = {
      ...DEFAULT_SCENARIO,
      modelIds: ['claude-sonnet-5', 'gpt-5.4'],
      ...change,
    };
    const rows = compareModels(
      [...catalog.primaryModels],
      {
        systemTokens: scenario.systemTokens,
        userTokens: scenario.userTokens,
        outputTokens: scenario.outputTokens,
        turns: scenario.turns,
        followUpTokens: scenario.followUpTokens,
      },
      scenario,
      { ...scenario, asOf: NOW },
    );
    const csv = estimateCsv({
      rows,
      catalog,
      scenario,
      tokensFor: () => ({
        system: scenario.systemTokens,
        user: scenario.userTokens,
        output: scenario.outputTokens,
        method: 'exact',
      }),
      pageUrl: 'https://promptspend.com/',
      now: NOW,
    });
    return { scenario, ...read(csv) };
  };

  it.each(Object.entries(scenarios))('lets every cost be worked out from the file alone: %s', (_, change) => {
    const { notes, rows } = build(change);
    expect(rows).toHaveLength(catalog.primaryModels.length);
    for (const row of rows) {
      const perConversation = recalculate(notes, row);
      expect(perConversation, row.model_id).toBeCloseTo(
        Number(row.cost_per_run ?? row.cost_per_conversation),
        5,
      );
      const days = Number(notes.get('days per month'));
      const perMonth =
        perConversation * Number(notes.get('runs per day') ?? notes.get('conversations per day')) * days;
      expect(perMonth, row.model_id).toBeCloseTo(Number(row.cost_per_month), 1);
      // Each day a price moves starts a new stretch, billed at that day's rate.
      const today = Date.parse(notes.get('exported')!.slice(0, 10));
      const dayOf = (date: string) => Math.min(360, (Date.parse(date) - today) / 86_400_000);
      const stretches = [{ day: 0, monthly: perMonth }];
      if (row.promotion_ends !== '')
        stretches.push({
          day: Math.min(360, dayOf(row.promotion_ends!) + 1),
          monthly: Number(row.cost_per_month_after_promotion),
        });
      if (row.announced_change_from !== '')
        stretches.push({
          day: dayOf(row.announced_change_from!),
          monthly: Number(row.cost_per_month_after_announced_change),
        });
      stretches.sort((a, b) => a.day - b.day);
      const perYear = stretches.reduce(
        (sum, { day, monthly }, i) => sum + (monthly / 30) * ((stretches[i + 1]?.day ?? 360) - day),
        0,
      );
      expect(perYear, row.model_id).toBeCloseTo(Number(row.cost_per_year), 0);
      const perUser = perMonth / Number(notes.get('monthly active users'));
      expect(perUser, row.model_id).toBeCloseTo(Number(row.cost_per_user), 3);
    }
  });

  it('shows the rate in force beside the standard one while a promotion runs', () => {
    const row = build({}).rows.find((r) => r.model_id === promoted.id)!;
    expect(Number(row.input_per_1m)).toBe(promoted.pricing.input / 2);
    expect(Number(row.standard_input_per_1m)).toBe(promoted.pricing.input);
    expect(row.promotion_ends).toBe('2027-01-15');
  });

  it('says when an announced change starts, and whether the vendor page was read', () => {
    const { rows } = build({ cachedInputShare: 0.6 });
    const carbon = rows.find((r) => r.model_id === 'gemini-gemini-4-carbon')!;
    expect(carbon.announced_change_from).toBe('2027-01-12');
    expect(Number(carbon.cost_per_month_after_announced_change)).toBeGreaterThan(
      Number(carbon.cost_per_month),
    );
    for (const row of rows)
      expect(row.price_check, row.model_id).toBe(
        row.source === 'vendor' ? 'verified on vendor page' : 'seen in community feed',
      );
  });

  it('carries a link that reopens the same estimate', () => {
    const { notes, scenario } = build({ turns: 12, cachedInputShare: 0.4, revenuePerUserPerMonth: 9.5 });
    const link = new URL(notes.get('open this estimate')!);
    expect(link.origin).toBe('https://promptspend.com');
    expect(decodeScenario(link.search)).toEqual(scenario);
  });
});
