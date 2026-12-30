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

/** Turns in the high figure: there is no half turn, so one turn becomes two. */
export const highTurns = (turns: number): number => Math.ceil(turns * RANGE.highTurns);

export interface CostRange {
  /** US dollars a month. */
  low: number;
  likely: number;
  high: number;
  /**
   * A round monthly figure to set an alert at, or 0 when the bill is 0. It
   * allows for the dearest likely month already announced: an alert below that
   * would go off every month once the price rises.
   */
  alertAt: number;
  /** The likely bill once an announced price rise is in, when there is one inside 12 months. */
  rise: {
    /** The first day of the higher price, YYYY-MM-DD. */
    from: string;
    likely: number;
    /** The alert that is enough until that day. */
    alertUntil: number;
  } | null;
}

const nextDay = (day: string): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** The dearest month this workload is already known to reach, when it is dearer than today's. */
function dearest({
  scaled,
  yearAhead: { promo, change },
}: PricedRow): { from: string; likely: number } | null {
  const [top] = [
    ...(promo ? [{ from: nextDay(promo.until), likely: promo.perMonthAfter }] : []),
    ...(change ? [{ from: change.from, likely: change.perMonthAfter }] : []),
  ].sort((a, b) => b.likely - a.likely);
  return top && top.likely > scaled.perMonth ? top : null;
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
  const price = (change: Partial<Workload>, more: Partial<EngineOptions> = {}) =>
    priceModel(model, { ...workload, ...change }, scale, { ...opts, ...more });
  const likely = price({});
  const low = price({ outputTokens: workload.outputTokens * RANGE.lowReplies });
  const more = {
    outputTokens: workload.outputTokens * RANGE.highReplies,
    turns: highTurns(workload.turns),
  };
  // A longer run goes on making its paid tool calls at the same rate.
  const calls = {
    paidToolCalls: ((opts.paidToolCalls ?? 0) * more.turns) / Math.max(1, workload.turns),
  };
  const uncached = { ...calls, cacheReuse: 'none', cachedInputShare: 0 } as const;
  const rise = dearest(likely);
  const alert = (dollars: number): number => roundLimit(dollars * RANGE.alertAt);
  return {
    low: Math.min(...months(low), ...months(likely)),
    likely: likely.scaled.perMonth,
    // A one-turn job pays more to write a cache than to skip it, so both count.
    high: Math.max(...months(price(more, calls)), ...months(price(more, uncached)), ...months(likely)),
    alertAt: alert(rise?.likely ?? likely.scaled.perMonth),
    rise: rise && { ...rise, alertUntil: alert(likely.scaled.perMonth) },
  };
}
