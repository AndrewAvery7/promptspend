import { DEFAULT_SCENARIO, clampField, type Scenario } from '@promptspend/core';

/** What a bill assumes beyond the workload, batch and thinking. The names are the shared engine's. */
export type CostAssumptions = Pick<
  Scenario,
  'backgroundHours' | 'cacheReuse' | 'daysPerMonth' | 'longCache' | 'offPeakShare' | 'retryRate'
>;

/** Reads them from a shared link or from this phone, falling back to the plain setting for each. */
export function readAssumptions(value: unknown): CostAssumptions {
  const from = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
  const number = (key: 'daysPerMonth' | 'offPeakShare' | 'retryRate') =>
    typeof from[key] === 'number' ? clampField(key, from[key]) : DEFAULT_SCENARIO[key];
  const reuse = from.cacheReuse;
  return {
    backgroundHours: from.backgroundHours === 2 || from.backgroundHours === 8 ? from.backgroundHours : 0,
    cacheReuse: reuse === 'history' || reuse === 'prompt' || reuse === 'both' ? reuse : 'none',
    daysPerMonth: Math.round(number('daysPerMonth')),
    longCache: from.longCache === true,
    offPeakShare: number('offPeakShare'),
    retryRate: number('retryRate'),
  };
}

export const PLAIN_ASSUMPTIONS: CostAssumptions = readAssumptions(null);

const percent = (share: number) => `${Math.round(share * 100)}%`;

/** The website's "Assuming …" line, without the settings that are at their plain value. */
export function assumptionWords({
  assumptions,
  batchEnabled,
  cacheEnabled,
  cacheSharePercent,
  reasoningMultiplier,
}: {
  assumptions: CostAssumptions;
  batchEnabled: boolean;
  cacheEnabled: boolean;
  cacheSharePercent: number;
  reasoningMultiplier: number;
}): string {
  const { backgroundHours, cacheReuse, daysPerMonth, longCache, offPeakShare, retryRate } = assumptions;
  const cached = cacheReuse !== 'none' ? 'on' : cacheEnabled ? percent(cacheSharePercent / 100) : 'off';
  return [
    `Caching ${cached}`,
    `Batch ${batchEnabled ? 'on' : 'off'}`,
    ...(backgroundHours > 0 && !batchEnabled ? [`answers within ${backgroundHours} hours`] : []),
    ...(retryRate > 0 ? [`${percent(retryRate)} retries`] : []),
    ...(daysPerMonth !== PLAIN_ASSUMPTIONS.daysPerMonth ? [`${daysPerMonth} days a month`] : []),
    ...(offPeakShare > 0 ? [`${percent(offPeakShare)} off-peak`] : []),
    ...(longCache ? ['long cache'] : []),
    ...(reasoningMultiplier > 1 ? [`${reasoningMultiplier}× output for thinking`] : []),
  ].join(' · ');
}
