/**
 * Scenario <-> URL serialization shared by the website and native apps.
 *
 * Pasted prompt text is deliberately never encoded. URLs can enter browser
 * history, analytics, referrer headers, messaging systems, and server logs.
 * Only derived token counts and explicit pricing assumptions may travel.
 */

export type FieldKey = 'system' | 'user' | 'output';
export const FIELD_KEYS: FieldKey[] = ['system', 'user', 'output'];

export interface Scenario {
  modelIds: string[];
  systemTokens: number;
  userTokens: number;
  outputTokens: number;
  turns: number;
  conversationsPerDay: number;
  monthlyActiveUsers: number;
  revenuePerUserPerMonth: number;
  cachedInputShare: number;
  reasoningMultiplier: number;
  useBatchApi: boolean;
  /** Fields whose token count was measured from pasted text, not chosen. */
  pastedFields: FieldKey[];
}

export const DEFAULT_SCENARIO: Scenario = {
  modelIds: [],
  systemTokens: 800,
  userTokens: 400,
  outputTokens: 900,
  turns: 6,
  conversationsPerDay: 2500,
  monthlyActiveUsers: 1500,
  revenuePerUserPerMonth: 12,
  cachedInputShare: 0,
  reasoningMultiplier: 1,
  useBatchApi: false,
  pastedFields: [],
};

export const LIMITS = {
  systemTokens: [0, 200_000],
  userTokens: [0, 200_000],
  outputTokens: [0, 200_000],
  turns: [1, 200],
  conversationsPerDay: [0, 100_000_000],
  monthlyActiveUsers: [1, 1_000_000_000],
  revenuePerUserPerMonth: [0, 1_000_000],
  cachedInputShare: [0, 1],
  reasoningMultiplier: [1, 10],
} as const satisfies Record<string, readonly [number, number]>;

export function clampField<K extends keyof typeof LIMITS>(field: K, value: number): number {
  const [min, max] = LIMITS[field];
  if (!Number.isFinite(value)) return DEFAULT_SCENARIO[field] as number;
  return Math.min(max, Math.max(min, value));
}

const KEYS = {
  modelIds: 'm',
  systemTokens: 'sys',
  userTokens: 'usr',
  outputTokens: 'out',
  turns: 't',
  conversationsPerDay: 'cpd',
  monthlyActiveUsers: 'mau',
  revenuePerUserPerMonth: 'rev',
  cachedInputShare: 'cache',
  reasoningMultiplier: 'rsn',
  useBatchApi: 'batch',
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
  params.set(KEYS.conversationsPerDay, String(Math.round(scenario.conversationsPerDay)));
  params.set(KEYS.monthlyActiveUsers, String(Math.round(scenario.monthlyActiveUsers)));
  params.set(KEYS.revenuePerUserPerMonth, String(scenario.revenuePerUserPerMonth));
  params.set(KEYS.cachedInputShare, scenario.cachedInputShare.toFixed(2));
  if (scenario.reasoningMultiplier !== 1) {
    params.set(KEYS.reasoningMultiplier, String(scenario.reasoningMultiplier));
  }
  if (scenario.useBatchApi) params.set(KEYS.useBatchApi, '1');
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

  return {
    modelIds,
    systemTokens: clampField('systemTokens', num(KEYS.systemTokens, base.systemTokens)),
    userTokens: clampField('userTokens', num(KEYS.userTokens, base.userTokens)),
    outputTokens: clampField('outputTokens', num(KEYS.outputTokens, base.outputTokens)),
    turns: Math.round(clampField('turns', num(KEYS.turns, base.turns))),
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
    cachedInputShare: clampField('cachedInputShare', num(KEYS.cachedInputShare, base.cachedInputShare)),
    reasoningMultiplier: clampField(
      'reasoningMultiplier',
      num(KEYS.reasoningMultiplier, base.reasoningMultiplier),
    ),
    useBatchApi: params.get(KEYS.useBatchApi) === '1' ? true : base.useBatchApi,
    pastedFields: [...new Set(pastedFields)],
  };
}

/** Comparing more than four models at once stops being readable. */
export const MAX_MODELS = 4;
