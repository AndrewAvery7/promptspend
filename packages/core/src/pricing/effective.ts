import type { Pricing } from './types';

// On its own, so a page that only shows prices does not load the cost engine.

/** Pricing in force on a given date, honoring promotional windows. */
export function effectivePricing(pricing: Pricing, asOf: Date): Pricing {
  const intro = pricing.intro;
  if (!intro) return pricing;
  // A date-only promotion includes the full named UTC calendar day. Parsing
  // YYYY-MM-DD alone yields midnight and used to expire the rate 24 hours early.
  const until = Date.parse(`${intro.until}T23:59:59.999Z`);
  if (Number.isNaN(until) || asOf.getTime() > until) return pricing;
  return {
    ...pricing,
    input: intro.input,
    output: intro.output,
    // Cache rates are a multiple of the input rate, so a promotion moves them
    // too. Only override where the vendor actually publishes the promoted
    // figure — otherwise the standard rate stands, which errs high.
    ...(intro.cachedInput !== undefined ? { cachedInput: intro.cachedInput } : {}),
    ...(intro.cacheWrite !== undefined ? { cacheWrite: intro.cacheWrite } : {}),
    ...(intro.cacheStoragePerMillionTokenHour !== undefined
      ? { cacheStoragePerMillionTokenHour: intro.cacheStoragePerMillionTokenHour }
      : {}),
  };
}
