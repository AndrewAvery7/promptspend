/**
 * Scenario <-> URL serialization shared by the website and native apps.
 *
 * Pasted prompt text is deliberately never encoded. URLs can enter browser
 * history, analytics, referrer headers, messaging systems, and server logs.
 * Only derived token counts and explicit pricing assumptions may travel.
 */

import { reuseShare } from '../engine/cost';
import type { CacheReuse } from '../pricing/caching';

export type FieldKey = 'system' | 'user' | 'output';
export const FIELD_KEYS: FieldKey[] = ['system', 'user', 'output'];

/**
 * One estimate. Its names are the engine's own, so a scenario can be handed to
 * `priceModel` as the workload, the scale and the options alike. Do that rather
 * than picking fields out: a setting left behind is a bill that differs from
 * the one the link was shared for.
 */
export interface Scenario {
  modelIds: string[];
  systemTokens: number;
  userTokens: number;
  outputTokens: number;
  turns: number;
  /** Set for an agent run, and only then: what a tool sends back at each step.
   *  The user message is then the task, a turn a step, a conversation a run. */
  followUpTokens?: number;
  /** Share of agent runs that finish the job (0–1). Changes no bill, only what
   *  one finished task costs. */
  successRate: number;
  paidToolCalls: number;
  toolCallPrice: number;
  conversationsPerDay: number;
  monthlyActiveUsers: number;
  revenuePerUserPerMonth: number;
  /** A cache-hit rate typed in as a number. Kept for links made before the two
   *  caching questions, which set `cacheReuse` instead; never both. */
  cachedInputShare: number;
  cacheReuse: CacheReuse;
  longCache: boolean;
  reasoningMultiplier: number;
  useBatchApi: boolean;
  backgroundHours: number;
  offPeakShare: number;
  retryRate: number;
  daysPerMonth: number;
  /** Fields whose token count was measured from pasted text, not chosen. */
  pastedFields: FieldKey[];
}

export const DEFAULT_SCENARIO: Scenario = {
  modelIds: [],
  systemTokens: 800,
  userTokens: 400,
  outputTokens: 900,
  turns: 6,
  successRate: 1,
  paidToolCalls: 0,
  toolCallPrice: 10,
  conversationsPerDay: 2500,
  monthlyActiveUsers: 1500,
  revenuePerUserPerMonth: 12,
  cachedInputShare: 0,
  cacheReuse: 'none',
  longCache: false,
  reasoningMultiplier: 1,
  useBatchApi: false,
  backgroundHours: 0,
  offPeakShare: 0,
  retryRate: 0,
  daysPerMonth: 30,
  pastedFields: [],
};

export const LIMITS = {
  systemTokens: [0, 200_000],
  userTokens: [0, 200_000],
  outputTokens: [0, 200_000],
  turns: [1, 200],
  followUpTokens: [0, 200_000],
  successRate: [0.01, 1],
  paidToolCalls: [0, 1000],
  toolCallPrice: [0, 1000],
  conversationsPerDay: [0, 100_000_000],
  monthlyActiveUsers: [1, 1_000_000_000],
  revenuePerUserPerMonth: [0, 1_000_000],
  cachedInputShare: [0, 1],
  reasoningMultiplier: [1, 10],
  offPeakShare: [0, 1],
  retryRate: [0, 1],
  daysPerMonth: [1, 31],
} as const satisfies Record<string, readonly [number, number]>;

export function clampField<K extends keyof typeof LIMITS>(field: K, value: number): number {
  const [min, max] = LIMITS[field];
  if (!Number.isFinite(value)) return DEFAULT_SCENARIO[field] ?? min;
  return Math.min(max, Math.max(min, value));
}

const KEYS = {
  modelIds: 'm',
  systemTokens: 'sys',
  userTokens: 'usr',
  outputTokens: 'out',
  turns: 't',
  followUpTokens: 'tool',
  successRate: 'ok',
  paidToolCalls: 'calls',
  toolCallPrice: 'callfee',
  conversationsPerDay: 'cpd',
  monthlyActiveUsers: 'mau',
  revenuePerUserPerMonth: 'rev',
  cachedInputShare: 'cache',
  reasoningMultiplier: 'rsn',
  useBatchApi: 'batch',
  cacheReuse: 'reuse',
  longCache: 'hold',
  backgroundHours: 'wait',
  offPeakShare: 'offpeak',
  retryRate: 'retry',
  daysPerMonth: 'days',
  pastedFields: 'px',
} as const;

export const SCENARIO_PARAM_KEYS: readonly string[] = Object.values(KEYS);

export function encodeScenario(scenario: Scenario): string {
  const params = new URLSearchParams();
  if (scenario.modelIds.length > 0) params.set(KEYS.modelIds, scenario.modelIds.join(','));
  params.set(KEYS.systemTokens, String(Math.round(scenario.systemTokens)));
  params.set(KEYS.userTokens, String(Math.round(scenario.userTokens)));
  params.set(KEYS.outputTokens, String(Math.round(scenario.outputTokens)));
  params.set(KEYS.turns, String(Math.round(scenario.turns)));
  if (scenario.followUpTokens !== undefined) {
    params.set(KEYS.followUpTokens, String(Math.round(scenario.followUpTokens)));
  }
  params.set(KEYS.conversationsPerDay, String(Math.round(scenario.conversationsPerDay)));
  params.set(KEYS.monthlyActiveUsers, String(Math.round(scenario.monthlyActiveUsers)));
  params.set(KEYS.revenuePerUserPerMonth, String(scenario.revenuePerUserPerMonth));
  // `cache` is sent beside `reuse` as the nearest single hit rate, so an app
  // that has not been updated opens the link at almost the same bill.
  const { cacheReuse } = scenario;
  const share = cacheReuse === 'none' ? scenario.cachedInputShare : reuseShare(scenario, cacheReuse);
  params.set(KEYS.cachedInputShare, share.toFixed(2));
  if (cacheReuse !== 'none') params.set(KEYS.cacheReuse, cacheReuse);
  if (scenario.longCache) params.set(KEYS.longCache, 'long');
  if (scenario.reasoningMultiplier !== 1) {
    params.set(KEYS.reasoningMultiplier, String(scenario.reasoningMultiplier));
  }
  if (scenario.useBatchApi) params.set(KEYS.useBatchApi, '1');
  for (const key of [
    'backgroundHours',
    'offPeakShare',
    'retryRate',
    'daysPerMonth',
    'successRate',
    'paidToolCalls',
    'toolCallPrice',
  ] as const) {
    if (scenario[key] !== DEFAULT_SCENARIO[key]) params.set(KEYS[key], String(scenario[key]));
  }
  if (scenario.pastedFields.length > 0) params.set(KEYS.pastedFields, scenario.pastedFields.join(','));
  return params.toString();
}

/**
 * The address to share. `/estimate/` is the one the phone apps claim, so it
 * opens the app where that is installed and the calculator everywhere else.
 */
export function shareUrl(scenario: Scenario, site = 'https://promptspend.com/'): string {
  return `${site}estimate/?${encodeScenario(scenario)}`;
}

export function decodeScenario(search: string, base: Scenario = DEFAULT_SCENARIO): Scenario {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const num = (key: string, fallback: number): number => {
    const raw = params.get(key);
    if (raw === null || raw.trim() === '') return fallback;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : fallback;
  };

  const modelsRaw = params.get(KEYS.modelIds);
  const modelIds = modelsRaw
    ? modelsRaw
        .split(',')
        .map((id) => id.trim())
        .filter((id) => id.length > 0 && /^[\w.:-]+$/.test(id))
        .slice(0, MAX_MODELS)
    : base.modelIds;

  const pastedRaw = params.get(KEYS.pastedFields);
  const pastedFields: FieldKey[] = pastedRaw
    ? FIELD_KEYS.filter((field) => pastedRaw.split(',').includes(field))
    : base.pastedFields;

  const reuseRaw = params.get(KEYS.cacheReuse);
  const answered = reuseRaw === 'history' || reuseRaw === 'prompt' || reuseRaw === 'both';
  const wait = params.get(KEYS.backgroundHours);

  return {
    modelIds,
    systemTokens: clampField('systemTokens', num(KEYS.systemTokens, base.systemTokens)),
    userTokens: clampField('userTokens', num(KEYS.userTokens, base.userTokens)),
    outputTokens: clampField('outputTokens', num(KEYS.outputTokens, base.outputTokens)),
    turns: Math.round(clampField('turns', num(KEYS.turns, base.turns))),
    ...(params.has(KEYS.followUpTokens) || base.followUpTokens !== undefined
      ? { followUpTokens: clampField('followUpTokens', num(KEYS.followUpTokens, base.followUpTokens ?? 0)) }
      : {}),
    successRate: clampField('successRate', num(KEYS.successRate, base.successRate)),
    paidToolCalls: clampField('paidToolCalls', num(KEYS.paidToolCalls, base.paidToolCalls)),
    toolCallPrice: clampField('toolCallPrice', num(KEYS.toolCallPrice, base.toolCallPrice)),
    conversationsPerDay: clampField(
      'conversationsPerDay',
      num(KEYS.conversationsPerDay, base.conversationsPerDay),
    ),
    monthlyActiveUsers: clampField(
      'monthlyActiveUsers',
      num(KEYS.monthlyActiveUsers, base.monthlyActiveUsers),
    ),
    revenuePerUserPerMonth: clampField(
      'revenuePerUserPerMonth',
      num(KEYS.revenuePerUserPerMonth, base.revenuePerUserPerMonth),
    ),
    cachedInputShare: answered
      ? 0
      : clampField('cachedInputShare', num(KEYS.cachedInputShare, base.cachedInputShare)),
    cacheReuse: answered ? reuseRaw : params.has(KEYS.cachedInputShare) ? 'none' : base.cacheReuse,
    longCache: params.has(KEYS.longCache) ? params.get(KEYS.longCache) === 'long' : base.longCache,
    reasoningMultiplier: clampField(
      'reasoningMultiplier',
      num(KEYS.reasoningMultiplier, base.reasoningMultiplier),
    ),
    useBatchApi: params.get(KEYS.useBatchApi) === '1' ? true : base.useBatchApi,
    backgroundHours: wait === '2' || wait === '8' ? Number(wait) : base.backgroundHours,
    offPeakShare: clampField('offPeakShare', num(KEYS.offPeakShare, base.offPeakShare)),
    retryRate: clampField('retryRate', num(KEYS.retryRate, base.retryRate)),
    daysPerMonth: Math.round(clampField('daysPerMonth', num(KEYS.daysPerMonth, base.daysPerMonth))),
    pastedFields: [...new Set(pastedFields)],
  };
}

/** Comparing more than four models at once stops being readable. */
export const MAX_MODELS = 4;
