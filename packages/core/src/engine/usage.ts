/**
 * What a month of measured tokens costs at the rates in force: the sum behind
 * the bill checker and the MCP server's `usage` input.
 *
 * Totals have no conversations in them, so nothing is assumed about history or
 * caching: each kind of token is billed at its own rate. A rate the vendor does
 * not publish is billed as full-price input and said so, never as a made-up
 * discount. Which requests crossed a long-prompt price is not in a total, so
 * those models carry a note that the figure is the least it could be.
 */
import { batchMultipliers, batchOffer } from '../pricing/batch';
import type { Model } from '../pricing/types';
import { effectivePricing, longCacheMultiple } from './cost';

export interface TokenTotals {
  /** Input billed at the full rate: cache reads and writes are not in it. */
  input: number;
  output: number;
  cacheRead: number;
  /** Written to the vendor's usual, short-lived cache. */
  cacheWrite: number;
  /** Written to a cache kept for an hour or more. */
  cacheWriteLong?: number;
}

export interface UsageCost {
  /** US dollars. */
  cost: number;
  /** Rates that were missing, and what was billed instead. */
  fallbacks: string[];
}

export function usageCost(
  model: Model,
  tokens: TokenTotals,
  { batch = false, asOf = new Date() }: { batch?: boolean; asOf?: Date } = {},
): UsageCost {
  const p = effectivePricing(model.pricing, asOf);
  const long = tokens.cacheWriteLong ?? 0;
  const fallbacks: string[] = [];
  if (tokens.cacheRead > 0 && p.cachedInput === undefined)
    fallbacks.push('cache reads billed at the input rate');
  if (tokens.cacheWrite + long > 0 && p.cacheWrite === undefined)
    fallbacks.push('cache writes billed at the input rate');
  if (batch) {
    const { state } = batchOffer(p);
    if (state === 'none')
      fallbacks.push("no batch discount, according to the vendor's own page; full rates used");
    if (state === 'unknown') fallbacks.push('no batch rate on file; full rates used');
  }
  const write = p.cacheWrite ?? p.input;
  const multiplier = batch ? (p.batchDiscount ?? 1) : 1;
  return {
    cost:
      ((tokens.input * p.input +
        tokens.cacheWrite * write +
        long * write * (p.cacheWrite === undefined ? 1 : (longCacheMultiple(p) ?? 1)) +
        tokens.output * p.output) *
        multiplier +
        tokens.cacheRead * (p.cachedInput ?? p.input) * (batch ? batchMultipliers(p).cachedInput : 1)) /
      1_000_000,
    fallbacks,
  };
}
