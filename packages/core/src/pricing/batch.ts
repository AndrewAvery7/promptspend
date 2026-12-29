import type { Model, Pricing } from './types';

/**
 * What the catalog knows about a model's batch discount.
 *
 * Three states, never two. A missing rate used to be printed as "this provider
 * publishes no batch discount", which was false for every vendor whose batch
 * table had simply not been recorded yet. "None" is only ever said when the
 * vendor's own page says it; anything else is a gap in this catalog and is
 * described as one.
 */
export type BatchOffer =
  /** `percentOff` is a whole number: 50 means half price. */
  { state: 'offered'; percentOff: number } | { state: 'none' } | { state: 'unknown' };

export function batchOffer(pricing: Pricing): BatchOffer {
  if (pricing.batchDiscount !== undefined) {
    return { state: 'offered', percentOff: Math.round((1 - pricing.batchDiscount) * 100) };
  }
  return pricing.noBatchDiscount === true ? { state: 'none' } : { state: 'unknown' };
}

export interface BatchMultipliers {
  /** Applied to fresh input, output and cache writes. */
  rates: number;
  /** Applied to cached input, which some vendors do not discount further. */
  cachedInput: number;
}

/** What to multiply a model's rates by in batch; 1 where no rate is on file. */
export function batchMultipliers(pricing: Pricing): BatchMultipliers {
  const rates = pricing.batchDiscount ?? 1;
  return { rates, cachedInput: pricing.batchCachedInputDiscount ?? rates };
}

/** One model's batch position in a sentence, for text about that model alone. */
export function batchSentence(model: Pick<Model, 'displayName' | 'pricing'>): string {
  const offer = batchOffer(model.pricing);
  const name = model.displayName;
  if (offer.state === 'offered') {
    return `${name} has a batch discount: ${offer.percentOff}% off both rates for work that can wait.`;
  }
  return offer.state === 'none'
    ? `${name} has no batch discount, according to its vendor's own page.`
    : `We have no batch rate on file for ${name}.`;
}
