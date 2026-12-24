/**
 * What one Claude API request costs, from the four token counts Anthropic's API
 * reports in a response's `usage`: fresh input, cache writes, cache reads and
 * output.
 *
 * Shared by the build, which draws `/claude-token-cost-calculator/` with its
 * first answer already in it, and the page's script, which redraws it. The
 * estimator's engine (`packages/core/src/engine/cost.ts`) prices a described
 * workload and works these counts out; here the visitor states them.
 *
 * A rate the catalog doesn't have is never guessed: the answer is `null` and
 * `missing` says which rate it was.
 */
import { costPico, picoToDollars } from '@/lib/engine/money';
import type { Pricing } from '@/lib/pricing/types';

export interface ClaudeUsage {
  /** Input tokens neither read from nor written to the cache. */
  input: number;
  cacheWrite: number;
  cacheRead: number;
  output: number;
  /** How long a cache write is kept: five minutes, or an hour at a higher rate. */
  ttl: '5m' | '1h';
  batch: boolean;
}

export interface ClaudeCost {
  /** USD for one request; null when a rate it needs is not in the catalog. */
  total: number | null;
  input: number;
  cacheWrite: number | null;
  cacheRead: number | null;
  output: number;
  /** Whether the whole request is billed at the long-context rates. */
  longContext: boolean;
  /** The rates that were needed and are not in the catalog, in words. */
  missing: string[];
}

export function claudeRequestCost(pricing: Pricing, usage: ClaudeUsage): ClaudeCost {
  const tier = pricing.longContext;
  // Anthropic measures the threshold against the whole prompt: fresh input,
  // cache reads and cache writes together.
  const longContext =
    tier !== undefined && usage.input + usage.cacheWrite + usage.cacheRead > tier.thresholdTokens;
  const rates = longContext
    ? {
        input: tier.input,
        output: tier.output,
        cacheRead: tier.cachedInput,
        cacheWrite: usage.ttl === '1h' ? undefined : tier.cacheWrite,
      }
    : {
        input: pricing.input,
        output: pricing.output,
        cacheRead: pricing.cachedInput,
        cacheWrite: usage.ttl === '1h' ? pricing.cacheWrite1h : pricing.cacheWrite,
      };
  const missing: string[] = [];
  let multiplier = 1;
  if (usage.batch) {
    if (pricing.batchDiscount === undefined) missing.push('batch discount');
    else multiplier = pricing.batchDiscount;
  }
  const dollars = (tokens: number, rate: number): number =>
    picoToDollars(costPico(tokens, rate)) * multiplier;
  const optional = (tokens: number, rate: number | undefined, label: string): number | null => {
    if (tokens === 0) return 0;
    if (rate === undefined) {
      missing.push(label);
      return null;
    }
    return dollars(tokens, rate);
  };

  const input = dollars(usage.input, rates.input);
  const output = dollars(usage.output, rates.output);
  const cacheWrite = optional(
    usage.cacheWrite,
    rates.cacheWrite,
    `${usage.ttl === '1h' ? '1-hour' : '5-minute'} cache write rate${longContext ? ' for long prompts' : ''}`,
  );
  const cacheRead = optional(usage.cacheRead, rates.cacheRead, 'cache read rate');
  return {
    total: missing.length > 0 ? null : input + output + (cacheWrite ?? 0) + (cacheRead ?? 0),
    input,
    cacheWrite,
    cacheRead,
    output,
    longContext,
    missing,
  };
}

/** What a table cell or a figure says when the catalog lacks a needed rate. */
export const NO_RATE = 'No rate listed';
