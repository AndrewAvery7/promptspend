import type { Pricing, RateOption } from './types';

/** Rates an option works out to, against the standard rates in force. */
export interface OptionRates {
  input?: number;
  output?: number;
  cachedInput?: number;
  cacheWrite?: number;
}

/** 0.3 × 0.5 is 0.15, not 0.15000000000000002. */
const tidy = (value: number): number => Number(value.toPrecision(12));

export function optionRates(pricing: Pricing, option: RateOption): OptionRates {
  const times = (rate: number | undefined) =>
    rate === undefined ? undefined : tidy(rate * option.multiplier);
  const cacheWrite = times(pricing.cacheWrite);
  if (option.applies === 'cacheWrite') return cacheWrite === undefined ? {} : { cacheWrite };
  const cachedInput = times(pricing.cachedInput);
  return {
    input: times(pricing.input)!,
    output: times(pricing.output)!,
    ...(cachedInput !== undefined ? { cachedInput } : {}),
    ...(cacheWrite !== undefined ? { cacheWrite } : {}),
  };
}

/** The pricing with an announced change applied, once its day has come. */
export function withScheduled(pricing: Pricing, asOf: Date): Pricing {
  const { scheduled, ...rest } = pricing;
  if (!scheduled || asOf.getTime() < Date.parse(`${scheduled.from}T00:00:00Z`)) return pricing;
  const next: Pricing = { ...rest };
  for (const field of ['input', 'output', 'cachedInput', 'cacheWrite'] as const) {
    const rate = scheduled[field];
    if (rate !== undefined) next[field] = rate;
  }
  return next;
}
