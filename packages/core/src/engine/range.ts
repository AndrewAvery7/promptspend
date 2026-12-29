/**
 * A likely bill with a low and a high beside it.
 *
 * A budget needs "probably this, and at worst that". Low and high move the
 * three things an estimate is most often wrong about, by amounts a reader can
 * check: how long the replies are, how many turns there are, and whether the
 * cache is hit. They are not a forecast, and the brief says so.
 */
import type { Model } from '../pricing/types';
import { priceModel, type EngineOptions, type PricedRow, type Scale, type Workload } from './cost';
import { roundLimit } from './run-limit';

export const RANGE = {
  /** Replies a quarter shorter than planned. */
  lowReplies: 0.75,
  /** Replies, and turns, half as many again. */
  highReplies: 1.5,
  highTurns: 1.5,
  /** The alert goes out a quarter above the likely bill. */
  alertAt: 1.25,
} as const;

export interface CostRange {
  /** US dollars a month. */
  low: number;
  likely: number;
  high: number;
  /** A round monthly figure to set an alert at, or 0 when the bill is 0. */
  alertAt: number;
}

/** The monthly bill at every price already announced for the next 12 months. */
const months = ({ scaled, yearAhead }: PricedRow): number[] => [
  scaled.perMonth,
  ...(yearAhead.promo ? [yearAhead.promo.perMonthAfter] : []),
  ...(yearAhead.change ? [yearAhead.change.perMonthAfter] : []),
];

export function costRange(
  model: Model,
  workload: Workload,
  scale: Scale,
  options: Partial<EngineOptions> = {},
): CostRange {
  const opts = { ...options, asOf: options.asOf ?? new Date() };
  const price = (change: Partial<Workload>, uncached = false) =>
    priceModel(
      model,
      { ...workload, ...change },
      scale,
      uncached ? { ...opts, cacheReuse: 'none', cachedInputShare: 0 } : opts,
    );
  const likely = price({});
  const low = price({ outputTokens: workload.outputTokens * RANGE.lowReplies });
  const more = {
    outputTokens: workload.outputTokens * RANGE.highReplies,
    turns: Math.ceil(workload.turns * RANGE.highTurns),
  };
  return {
    low: Math.min(...months(low), ...months(likely)),
    likely: likely.scaled.perMonth,
    // A one-turn job pays more to write a cache than to skip it, so both count.
    high: Math.max(...months(price(more)), ...months(price(more, true)), ...months(likely)),
    alertAt: roundLimit(likely.scaled.perMonth * RANGE.alertAt),
  };
}
