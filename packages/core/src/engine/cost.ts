import type { Model, Pricing } from '../pricing/types';
import { withScheduled } from '../pricing/options';
import { batchMultipliers, batchOffer, type BatchMultipliers } from '../pricing/batch';
import { formatDay } from './format';
import { costPico, isExactCost, picoToDollars } from './money';

/** One typical exchange, described in tokens. */
export interface Workload {
  systemTokens: number;
  userTokens: number;
  outputTokens: number;
  /** Turns in a single conversation; turn N re-sends turns 1..N-1 as input. */
  turns: number;
}

export interface EngineOptions {
  /** Fraction of input tokens (0–1) assumed to be served from prompt cache. */
  cachedInputShare: number;
  /** Bill output at this multiple to account for hidden reasoning tokens. */
  reasoningMultiplier: number;
  /** Apply the provider's batch-API discount where one is published. */
  useBatchApi: boolean;
  /** Date used to decide whether promotional pricing is still in effect. */
  asOf: Date;
}

/**
 * No caching by default.
 *
 * A cache-hit rate is a property of someone's traffic, not of the model, and
 * the first number a visitor sees should contain no discount they have not
 * asked for. Assuming a healthy hit rate made the headline figure the best
 * case rather than the expected one — the control is on the main panel, one
 * click away, and every assumption it turns on is listed under the results.
 */
export const DEFAULT_OPTIONS: Omit<EngineOptions, 'asOf'> = {
  cachedInputShare: 0,
  reasoningMultiplier: 1,
  useBatchApi: false,
};

/** The cache share applied when the visitor switches caching on. */
export const SUGGESTED_CACHE_SHARE = 0.6;

export interface SessionTokens {
  /** Total input tokens billed across the whole conversation. */
  inputTokens: number;
  /** Total output tokens billed across the whole conversation. */
  outputTokens: number;
  /** The share of `inputTokens` that is re-sent conversation history. */
  historyTokens: number;
  /** Input tokens in the single largest request — the last turn. This, not the
   *  conversation total, is what a context window and a long-context price
   *  tier are measured against. */
  peakRequestTokens: number;
}

/**
 * Token accounting for one conversation.
 *
 * At turn `t` the request carries the system prompt, the new user message and
 * every previous (user, response) pair. Summing t = 1..T:
 *
 *   input  = T·(system + user) + (user + output)·T·(T−1)/2
 *   output = T·output
 *
 * The second term is why long conversations get expensive faster than people
 * expect: it grows with the square of the turn count.
 */
export function sessionTokens(w: Workload): SessionTokens {
  const turns = Math.max(1, Math.floor(w.turns));
  const system = Math.max(0, w.systemTokens);
  const user = Math.max(0, w.userTokens);
  const output = Math.max(0, w.outputTokens);

  const historyPairs = (turns * (turns - 1)) / 2;
  const historyTokens = historyPairs * (user + output);
  return {
    inputTokens: turns * (system + user) + historyTokens,
    outputTokens: turns * output,
    historyTokens,
    peakRequestTokens: system + user + (turns - 1) * (user + output),
  };
}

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

/** Whether one request is billed at the model's long-context rates. */
export function usesLongContextTier(pricing: Pricing, requestInputTokens: number): boolean {
  const tier = pricing.longContext;
  if (!tier) return false;
  return tier.thresholdInclusive === true
    ? requestInputTokens >= tier.thresholdTokens
    : requestInputTokens > tier.thresholdTokens;
}

/** The line that says a promotional price is in an estimate, and for how long. */
export function promoAssumption(model: Model): string {
  const until = model.pricing.intro?.until;
  return (
    `Promotional pricing applied to ${model.displayName}` +
    (until ? ` through ${formatDay(until)}; its standard price applies after that.` : '.')
  );
}

/** The four rates one request is billed at, after every modifier. */
interface RateSet {
  input: number;
  output: number;
  cachedInput: number | undefined;
  cacheWrite: number | undefined;
}

function baseRates(pricing: Pricing): RateSet {
  return {
    input: pricing.input,
    output: pricing.output,
    cachedInput: pricing.cachedInput,
    cacheWrite: pricing.cacheWrite,
  };
}

function longContextRates(pricing: Pricing): RateSet | null {
  const tier = pricing.longContext;
  if (!tier) return null;
  return {
    input: tier.input,
    output: tier.output,
    cachedInput: tier.cachedInput,
    cacheWrite: tier.cacheWrite,
  };
}

function discounted(rates: RateSet, multipliers: BatchMultipliers): RateSet {
  const { rates: multiplier, cachedInput } = multipliers;
  return {
    input: rates.input * multiplier,
    output: rates.output * multiplier,
    cachedInput: rates.cachedInput === undefined ? undefined : rates.cachedInput * cachedInput,
    cacheWrite: rates.cacheWrite === undefined ? undefined : rates.cacheWrite * multiplier,
  };
}

export interface CostBreakdown extends SessionTokens {
  /** Output tokens actually billed after a reasoning multiplier is applied. */
  billedOutputTokens: number;
  /** What input would have cost with no caching. */
  inputCostUncached: number;
  /** What input actually costs after the cache assumption. */
  inputCost: number;
  /** What it costs to *write* the cached prefix, where a rate is published. */
  cacheWriteCost: number;
  /** Net saving from caching: uncached input minus (cached input + writes). */
  cacheSavings: number;
  outputCost: number;
  total: number;
  /** Requests in this conversation billed at the long-context tier. */
  longContextTurns: number;
  /** Human-readable notes about every non-published number used. */
  assumptions: string[];
  /** Things that make this scenario questionable rather than merely assumed —
   *  a request that cannot fit, a response past the model's ceiling. */
  /** Reasons this conversation could not run: past the window, or a ceiling. */
  warnings: string[];
  /** Real charges the total leaves out, because the scenario does not say enough to price them. */
  notIncluded: string[];
  /** False once the numbers are large enough that the last pico-dollars of the
   *  integer arithmetic have been rounded. Never false for a real workload. */
  exact: boolean;
}

/** Cost of one conversation on one model. */
export function conversationCost(
  model: Model,
  workload: Workload,
  options: Partial<EngineOptions> = {},
): CostBreakdown {
  const opts: EngineOptions = { ...DEFAULT_OPTIONS, asOf: new Date(), ...options };
  const tokens = sessionTokens(workload);
  const assumptions: string[] = [];
  const warnings: string[] = [];
  const notIncluded: string[] = [];

  const listed = withScheduled(model.pricing, opts.asOf);
  const pricing = effectivePricing(listed, opts.asOf);
  if (pricing !== listed) {
    assumptions.push(promoAssumption(model));
  }
  if (pricing.ratesApply !== undefined) {
    const cheaper = (pricing.rateOptions ?? []).find((option) => option.applies === 'all');
    assumptions.push(
      `Priced at ${model.displayName}’s ${lowerFirst(pricing.ratesApply)}.` +
        (cheaper
          ? ` ${cheaper.label} costs ${Math.round((1 - cheaper.multiplier) * 100)}% less and is not assumed.`
          : ''),
    );
  }

  let batch: BatchMultipliers = { rates: 1, cachedInput: 1 };
  if (opts.useBatchApi) {
    const offer = batchOffer(pricing);
    if (offer.state === 'offered') {
      batch = batchMultipliers(pricing);
      assumptions.push(`Batch API discount of ${offer.percentOff}% applied to ${model.displayName}.`);
      if (opts.cachedInputShare > 0 && pricing.cachedInput !== undefined && batch.cachedInput === 1) {
        assumptions.push(`No further batch discount is assumed on cached input for ${model.displayName}.`);
      }
    } else if (offer.state === 'none') {
      assumptions.push(
        `${model.displayName} has no batch discount, according to its vendor’s own page — full rates used.`,
      );
    } else {
      assumptions.push(`No batch rate on file for ${model.displayName} — full rates used.`);
    }
  }

  const standard = discounted(baseRates(pricing), batch);
  const longTier = longContextRates(pricing);
  const long = longTier ? discounted(longTier, batch) : null;

  const cachedShare = clamp01(opts.cachedInputShare);
  const reasoningMultiplier = Math.max(1, opts.reasoningMultiplier);

  const turns = Math.max(1, Math.floor(workload.turns));
  const system = Math.max(0, workload.systemTokens);
  const user = Math.max(0, workload.userTokens);
  const output = Math.max(0, workload.outputTokens);

  let inputPico = 0;
  let inputUncachedPico = 0;
  let outputPico = 0;
  let billedOutputTokens = 0;
  let longContextTurns = 0;
  let exact = true;

  const charge = (count: number, rate: number): number => {
    if (count <= 0) return 0;
    if (exact && !isExactCost(count, rate)) exact = false;
    return costPico(count, rate);
  };

  // Per turn rather than in aggregate: the long-context tier is a property of a
  // single request, so a conversation can start on the standard rate and cross
  // over partway through. Aggregating first would price every turn wrong.
  for (let turn = 1; turn <= turns; turn += 1) {
    const requestInput = system + user + (turn - 1) * (user + output);
    const useLong = long !== null && usesLongContextTier(pricing, requestInput);
    if (useLong) longContextTurns += 1;
    const rates = useLong ? long : standard;

    const cachedTokens = Math.round(requestInput * cachedShare);
    const freshTokens = requestInput - cachedTokens;
    const cachedRate = rates.cachedInput ?? rates.input;

    inputUncachedPico += charge(requestInput, rates.input);
    inputPico += charge(freshTokens, rates.input) + charge(cachedTokens, cachedRate);
    const billedOutput = Math.round(output * reasoningMultiplier);
    billedOutputTokens += billedOutput;
    outputPico += charge(billedOutput, rates.output);
  }

  // The cached prefix has to be written before it can be read. Both OpenAI and
  // Anthropic charge 1.25x base input for that write. Modelled as one write per
  // conversation: the prefix is stable within a session, which is the case the
  // cache assumption is about.
  let cacheWritePico = 0;
  if (cachedShare > 0) {
    const prefix = Math.round((system + user) * cachedShare);
    const prefixUsesLongTier = long !== null && usesLongContextTier(pricing, system + user);
    const writeRates = prefixUsesLongTier ? long : standard;
    if (writeRates.cacheWrite !== undefined) {
      cacheWritePico = charge(prefix, writeRates.cacheWrite);
      assumptions.push(
        `One cache write per conversation, at the provider’s published ${prefixUsesLongTier ? 'long-context ' : ''}write rate.`,
      );
    } else if (prefix > 0) {
      assumptions.push(
        'Cache writes are not modelled for this model — no published write rate, so the real bill is a little higher.',
      );
    }
    const change = pricing.scheduled;
    if (change?.cacheWrite !== undefined && prefix > 0) {
      assumptions.push(
        `From ${formatDay(change.from)} ${model.displayName} charges $${change.cacheWrite}/1M to write the cache. The figure for the next 12 months includes it.`,
      );
    }
  }

  if (cachedShare > 0) {
    assumptions.push(`${Math.round(cachedShare * 100)}% of input tokens assumed to hit the cache.`);
    if (pricing.cachedInput === undefined) {
      // Inventing a discount here is what makes a calculator flattering rather
      // than useful. If the provider does not publish a cached rate, the honest
      // number is the full one.
      assumptions.push(
        `${model.displayName} publishes no cached-input rate — cached tokens are billed at the full input rate.`,
      );
    }
    if (pricing.cacheStoragePerMillionTokenHour !== undefined) {
      notIncluded.push(
        `Cache storage is billed separately at $${pricing.cacheStoragePerMillionTokenHour}/1M cached tokens/hour and is not included because no retention duration was supplied.`,
      );
    }
  }
  if (reasoningMultiplier > 1) {
    assumptions.push(`Output billed at ${reasoningMultiplier}× to account for hidden reasoning tokens.`);
  }
  if (longContextTurns > 0 && pricing.longContext) {
    assumptions.push(
      `${longContextTurns} of ${turns} turns ${pricing.longContext.thresholdInclusive ? 'reach' : 'exceed'} ${formatTokens(pricing.longContext.thresholdTokens)} input tokens and are billed at this model’s long-context rates.`,
    );
  } else if (long === null && tokens.peakRequestTokens > 272_000) {
    assumptions.push(
      'No long-context tier is published for this model — some providers bill large requests at a premium that this estimate does not include.',
    );
  }

  // What a response actually generates is the visible answer plus any hidden
  // reasoning, and that total is what the vendor bills and what has to fit. The
  // reasoning is not replayed into later turns' history here, so only the
  // limits use it; input accounting is unchanged.
  const generated = Math.round(output * reasoningMultiplier);
  const withReasoning = generated > output ? ` (${formatTokens(output)} visible plus hidden reasoning)` : '';

  if (tokens.peakRequestTokens + generated > model.contextWindow) {
    warnings.push(
      `The largest turn needs ${formatTokens(tokens.peakRequestTokens + generated)} tokens${withReasoning}, past ${model.displayName}’s ${formatTokens(model.contextWindow)} context window — this conversation could not actually run.`,
    );
  }
  if (model.maxInput !== undefined && tokens.peakRequestTokens > model.maxInput) {
    warnings.push(
      `The largest turn needs ${formatTokens(tokens.peakRequestTokens)} input tokens, past ${model.displayName}’s ${formatTokens(model.maxInput)} input ceiling.`,
    );
  }
  if (model.maxOutput !== undefined && generated > model.maxOutput) {
    warnings.push(
      `A ${formatTokens(generated)}-token response${withReasoning} is past ${model.displayName}’s ${formatTokens(model.maxOutput)} output ceiling.`,
    );
  }

  const inputCostUncached = picoToDollars(inputUncachedPico);
  const inputCost = picoToDollars(inputPico);
  const cacheWriteCost = picoToDollars(cacheWritePico);
  const outputCost = picoToDollars(outputPico);

  return {
    ...tokens,
    inputCostUncached,
    inputCost,
    cacheWriteCost,
    cacheSavings: picoToDollars(inputUncachedPico - inputPico - cacheWritePico),
    outputCost,
    billedOutputTokens,
    total: picoToDollars(inputPico + cacheWritePico + outputPico),
    longContextTurns,
    assumptions,
    warnings,
    notIncluded,
    exact,
  };
}

export interface Scale {
  conversationsPerDay: number;
  monthlyActiveUsers: number;
  revenuePerUserPerMonth: number;
  /** Days billed per month. 30 keeps month-to-month comparisons stable. */
  daysPerMonth?: number;
}

export interface ScaledCost {
  perConversation: number;
  perDay: number;
  perMonth: number;
  /** The next twelve forecast months. `costAtScale` is handed one price, so it
   *  assumes that price holds all year; `yearAhead` knows when a promotion
   *  ends, and rows from `compareModels` carry its figure here. */
  perYear: number;
  costPerUser: number;
  /** Gross margin on AI cost alone, as a fraction. Null when no revenue given. */
  margin: number | null;
  /** Conversations/day at which AI cost consumes all revenue. Null if never. */
  breakEvenConversationsPerDay: number | null;
}

export function costAtScale(perConversation: number, scale: Scale): ScaledCost {
  const days = scale.daysPerMonth ?? 30;
  const perDay = perConversation * Math.max(0, scale.conversationsPerDay);
  const perMonth = perDay * days;
  const users = Math.max(1, scale.monthlyActiveUsers);
  const costPerUser = perMonth / users;
  const revenue = Math.max(0, scale.revenuePerUserPerMonth);
  const monthlyRevenue = revenue * users;

  let breakEven: number | null = null;
  if (monthlyRevenue > 0 && perConversation > 0) {
    breakEven = monthlyRevenue / (perConversation * days);
  }

  return {
    perConversation,
    perDay,
    perMonth,
    // "Per year" is twelve forecast months, so custom daysPerMonth stays
    // internally consistent instead of mixing a 30-day month with 365 days.
    perYear: perMonth * 12,
    costPerUser,
    margin: revenue > 0 ? (revenue - costPerUser) / revenue : null,
    breakEvenConversationsPerDay: breakEven,
  };
}

/** Forecast months in a yearly figure. */
const MONTHS_AHEAD = 12;
const DAY_MS = 86_400_000;

export interface YearAhead {
  /** Cost of the next twelve forecast months, each day at the price in force. */
  total: number;
  /** The promotion inside that year, or null when one price covers all of it. */
  promo: {
    /** Last day of the promotional price, YYYY-MM-DD. */
    until: string;
    /** Days still billed at it, today included. */
    daysLeft: number;
    /** The monthly bill once the standard price is back. */
    perMonthAfter: number;
  } | null;
}

/**
 * What this workload costs over the next twelve months, including price changes
 * the vendor has already announced.
 *
 * A promotional price multiplied by twelve is a bill nobody will receive: on
 * 2026-12-28 the site projected $36,248 a year for Gemini 3.8 Flash, whose
 * launch price had four days left, against a real $72,092. The promotion is
 * counted through its last day and the standard price after it.
 */
export function yearAhead(
  model: Model,
  workload: Workload,
  scale: Scale,
  options: Partial<EngineOptions> = {},
): YearAhead {
  const asOf = options.asOf ?? new Date();
  const at = (date: Date) =>
    costAtScale(conversationCost(model, workload, { ...options, asOf: date }).total, scale);
  const today = at(asOf);
  const startOfToday = Math.floor(asOf.getTime() / DAY_MS) * DAY_MS;
  const yearDays = (scale.daysPerMonth ?? 30) * MONTHS_AHEAD;
  const { intro, scheduled } = model.pricing;
  const promoted = intro !== undefined && effectivePricing(model.pricing, asOf) !== model.pricing;
  const promoEnds = promoted ? Date.parse(`${intro.until}T00:00:00Z`) + DAY_MS : null;
  const changes = scheduled ? Date.parse(`${scheduled.from}T00:00:00Z`) : null;

  // Every day a rate moves splits the year; each stretch is billed at the rate
  // in force on its first day.
  const moves = [promoEnds, changes]
    .filter((day): day is number => day !== null && day > startOfToday)
    .sort((a, b) => a - b);
  if (moves.length === 0) return { total: today.perYear, promo: null };
  let total = 0;
  let begins = 0;
  let perDay = today.perDay;
  for (const day of moves) {
    const ends = Math.min(Math.round((day - startOfToday) / DAY_MS), yearDays);
    total += perDay * (ends - begins);
    begins = ends;
    perDay = at(new Date(day)).perDay;
  }
  total += perDay * (yearDays - begins);
  return {
    total,
    promo:
      promoted && promoEnds !== null
        ? {
            until: intro.until,
            daysLeft: Math.round((promoEnds - startOfToday) / DAY_MS),
            perMonthAfter: at(new Date(promoEnds)).perMonth,
          }
        : null,
  };
}

/** One model priced on one workload, before it is ranked against others. */
export interface PricedRow {
  model: Model;
  breakdown: CostBreakdown;
  scaled: ScaledCost;
  yearAhead: YearAhead;
}

export interface ComparisonRow extends PricedRow {
  /** Extra monthly spend versus the cheapest model in the comparison. */
  deltaPerMonth: number;
  /** Multiple of the cheapest model's monthly cost; null when the baseline is
   *  free and a ratio would be mathematically undefined. */
  multipleOfCheapest: number | null;
  isCheapest: boolean;
  /** Cheapest over the next twelve months. Differs from `isCheapest` when the
   *  lowest price today is a promotion that ends too soon to win the year. */
  isCheapestOverYear: boolean;
}

/** Price one model on one workload at one scale. */
export function priceModel(
  model: Model,
  workload: Workload,
  scale: Scale,
  options: Partial<EngineOptions> = {},
): PricedRow {
  // One moment for every figure on the row, so a promotion ending mid-call
  // cannot put two prices in it.
  const opts = { ...options, asOf: options.asOf ?? new Date() };
  const breakdown = conversationCost(model, workload, opts);
  const year = yearAhead(model, workload, scale, opts);
  return {
    model,
    breakdown,
    scaled: { ...costAtScale(breakdown.total, scale), perYear: year.total },
    yearAhead: year,
  };
}

/** Sort priced models cheapest first and mark each against the cheapest. */
export function rankRows(priced: readonly PricedRow[]): ComparisonRow[] {
  const sorted = [...priced].sort(
    (a, b) => a.scaled.perMonth - b.scaled.perMonth || a.model.id.localeCompare(b.model.id),
  );
  const cheapest = sorted[0];
  if (!cheapest) return [];
  const lowest = cheapest.scaled.perMonth;
  const lowestYear = Math.min(...sorted.map((row) => row.yearAhead.total));

  return sorted.map(({ model, breakdown, scaled, yearAhead: year }) => ({
    model,
    breakdown,
    scaled,
    yearAhead: year,
    deltaPerMonth: scaled.perMonth - lowest,
    multipleOfCheapest: lowest > 0 ? scaled.perMonth / lowest : scaled.perMonth === 0 ? 1 : null,
    isCheapest: scaled.perMonth === lowest,
    isCheapestOverYear: year.total === lowestYear,
  }));
}

export interface YearVerdict {
  /** The row that costs least over the next twelve months. */
  winner: ComparisonRow;
  /** Today's cheapest row, when it is a different one: its promotion ends and
   *  the year goes to `winner`. Null when today's cheapest also wins the year. */
  cheapestOnlyToday: ComparisonRow | null;
}

/** Whether the cheapest model today is still the cheapest over the year. */
export function yearVerdict(rows: readonly ComparisonRow[]): YearVerdict | null {
  const both = rows.find((row) => row.isCheapest && row.isCheapestOverYear);
  if (both) return { winner: both, cheapestOnlyToday: null };
  const today = rows.find((row) => row.isCheapest);
  const overYear = rows.find((row) => row.isCheapestOverYear);
  return today && overYear ? { winner: overYear, cheapestOnlyToday: today } : null;
}

/** Cost every selected model on the same workload, cheapest first. */
export function compareModels(
  models: Model[],
  workload: Workload,
  scale: Scale,
  options: Partial<EngineOptions> = {},
): ComparisonRow[] {
  return rankRows(models.map((model) => priceModel(model, workload, scale, options)));
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function formatTokens(count: number): string {
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(count >= 10_000_000 ? 0 : 1)}M`;
  if (count >= 1_000) return `${Math.round(count / 1_000)}K`;
  return String(Math.round(count));
}

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}
