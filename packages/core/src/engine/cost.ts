import type { Model, Pricing, RateOption } from '../pricing/types';
import { effectivePricing } from '../pricing/effective';
import { withScheduled } from '../pricing/options';
import { batchMultipliers, batchOffer, type BatchMultipliers } from '../pricing/batch';
import { cacheMinimumTokens, reusesHistory, reusesPrompt, type CacheReuse } from '../pricing/caching';
import { formatDay } from './format';
import { costPico, isExactCost, picoToDollars } from './money';

export { effectivePricing };

/** One typical exchange, described in tokens. */
export interface Workload {
  systemTokens: number;
  userTokens: number;
  outputTokens: number;
  /** Turns in a single conversation; turn N re-sends turns 1..N-1 as input. */
  turns: number;
  /** New input at each turn after the first, where that is not another user
   *  message. Set, it makes this an agent run: the user message is the task,
   *  a turn is a step, and this is what a tool sends back at each one. */
  followUpTokens?: number;
}

/** An agent run rather than a conversation. */
export const isAgentRun = (w: Workload): boolean => w.followUpTokens !== undefined;

export interface EngineOptions {
  /** Fraction of every request (0–1) read from the prompt cache: a hit rate
   *  somebody measured. The rest is what gets written. */
  cachedInputShare: number;
  /** What the cache is used for, worked out turn by turn. Used instead of
   *  `cachedInputShare` unless it is 'none'. */
  cacheReuse: CacheReuse;
  /** Pay the vendor's higher write price to keep the cache for hours. */
  longCache: boolean;
  /** Bill output at this multiple to account for hidden reasoning tokens. */
  reasoningMultiplier: number;
  /** Apply the provider's batch-API discount where one is published. */
  useBatchApi: boolean;
  /** Hours an answer can wait, for a vendor that sells a background rate. */
  backgroundHours: number;
  /** Fraction of the work (0–1) done in a vendor's off-peak hours. */
  offPeakShare: number;
  /** Fraction of requests (0–1) that fail and are sent, and billed, again. */
  retryRate: number;
  /** Tool calls in one conversation or run that a vendor bills by the call. */
  paidToolCalls: number;
  /** What those calls cost, in US dollars per 1,000. */
  toolCallPrice: number;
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
  cacheReuse: 'none',
  longCache: false,
  reasoningMultiplier: 1,
  useBatchApi: false,
  backgroundHours: 0,
  offPeakShare: 0,
  retryRate: 0,
  paidToolCalls: 0,
  toolCallPrice: 10,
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
 * In an agent run the user message is sent once and each later turn brings a
 * tool result instead, so `user` in the second term is that result.
 *
 * The second term is why long conversations get expensive faster than people
 * expect: it grows with the square of the turn count.
 */
export function sessionTokens(w: Workload): SessionTokens {
  const turns = Math.max(1, Math.floor(w.turns));
  const system = Math.max(0, w.systemTokens);
  const user = Math.max(0, w.userTokens);
  const output = Math.max(0, w.outputTokens);

  const added = followUp(w) + output;

  const inputTokens = turns * (system + user) + ((turns * (turns - 1)) / 2) * added;
  return {
    inputTokens,
    outputTokens: turns * output,
    // All of it except the instructions and what each turn sends for the first time.
    historyTokens: inputTokens - turns * system - user - (turns - 1) * followUp(w),
    peakRequestTokens: system + user + (turns - 1) * added,
  };
}

const followUp = (w: Workload): number => Math.max(0, w.followUpTokens ?? w.userTokens);

/**
 * The most of a conversation's input that can come from its own cache.
 *
 * Every turn after the first can reuse the whole request before it, and has to
 * send its own new message and the last reply fresh. The first turn has nothing
 * to reuse. A higher share is only possible if the same system prompt is still
 * cached from somebody else's conversation.
 */
export function ownCacheCeiling(w: Workload): number {
  const { inputTokens, peakRequestTokens } = sessionTokens(w);
  // Every token in the last request was sent fresh exactly once.
  return inputTokens > 0 ? 1 - peakRequestTokens / inputTokens : 0;
}

/**
 * The share of a conversation's input that `reuse` reads from the cache, as one
 * number, for software that only takes a hit rate. `minimum` is left out, so on
 * a vendor that will not cache short requests the true share is lower.
 */
export function reuseShare(w: Workload, reuse: CacheReuse): number {
  const { inputTokens } = sessionTokens(w);
  if (inputTokens <= 0) return 0;
  const systemReads = reusesHistory(reuse) ? 1 : Math.max(1, Math.floor(w.turns));
  return (
    (reusesHistory(reuse) ? ownCacheCeiling(w) : 0) +
    (reusesPrompt(reuse) ? (Math.max(0, w.systemTokens) * systemReads) / inputTokens : 0)
  );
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

/** The write price for a cache kept for hours, as a multiple of the usual one. */
export function longCacheMultiple(pricing: Pricing): number | undefined {
  if (pricing.cacheWrite1h !== undefined && pricing.cacheWrite) {
    return pricing.cacheWrite1h / pricing.cacheWrite;
  }
  return pricing.rateOptions?.find((option) => option.applies === 'cacheWrite')?.multiplier;
}

/** The cheapest background rate whose wait fits inside `hours`. */
function backgroundRate(pricing: Pricing, hours: number): RateOption | undefined {
  return pricing.rateOptions
    ?.filter((option) => Number(/^Background, (\d+)-hour/.exec(option.label)?.[1] ?? Infinity) <= hours)
    .sort((a, b) => a.multiplier - b.multiplier)[0];
}

const offPeakRate = (pricing: Pricing): RateOption | undefined =>
  pricing.rateOptions?.find((option) => option.label === 'Off-peak');

/** 5 × 1.6 and the like: a multiplied price, without the binary tail. */
const tidy = (value: number): number => Number(value.toPrecision(12));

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
  /** Input tokens read from the prompt cache across the whole conversation. */
  cachedTokens: number;
  /** What input would have cost with no caching. */
  inputCostUncached: number;
  /** What input costs after the cache assumption, apart from the tokens written
   *  to the cache, which are in `cacheWriteCost`. */
  inputCost: number;
  /** Input tokens written to the cache, at the write price. That price replaces
   *  the input price for them; it is not added to it. */
  cacheWriteCost: number;
  /** Net saving from caching: uncached input minus (cached input + writes). */
  cacheSavings: number;
  outputCost: number;
  /** Tools the vendor bills by the call, web search for one. */
  toolCost: number;
  /** What each turn costs on its own, in order, before those tools. */
  turnCosts: number[];
  total: number;
  /** What the published rates were multiplied by: batch, a background or an
   *  off-peak price. `cacheWrite` is null where writing is not charged for. */
  multipliers: { rates: number; cachedInput: number; cacheWrite: number | null };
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
  const caching = opts.cacheReuse !== 'none' || opts.cachedInputShare > 0;
  let batch: BatchMultipliers = { rates: 1, cachedInput: 1 };
  if (pricing.ratesApply !== undefined) {
    const cheaper = offPeakRate(pricing);
    const quiet = cheaper ? clamp01(opts.offPeakShare) : 0;
    if (cheaper && quiet > 0) {
      const blended = tidy(1 - quiet * (1 - cheaper.multiplier));
      batch = { rates: blended, cachedInput: blended };
    }
    assumptions.push(
      `Priced at ${model.displayName}’s ${lowerFirst(pricing.ratesApply)}.` +
        (cheaper
          ? ` ${cheaper.label} costs ${percentOff(cheaper)}% less and is ${quiet > 0 ? `used for ${Math.round(quiet * 100)}% of the work` : 'not assumed'}.`
          : ''),
    );
  }
  if (opts.backgroundHours > 0 && !opts.useBatchApi) {
    const slower = backgroundRate(pricing, opts.backgroundHours);
    if (slower) batch = { rates: slower.multiplier, cachedInput: slower.multiplier };
    assumptions.push(
      slower
        ? `${slower.label}: ${percentOff(slower)}% off ${model.displayName}.`
        : `No price for waiting ${opts.backgroundHours} hours on file for ${model.displayName}, so its full rates are used.`,
    );
  }
  if (opts.useBatchApi) {
    const offer = batchOffer(pricing);
    if (offer.state === 'offered') {
      batch = batchMultipliers(pricing);
      assumptions.push(`Batch API discount of ${offer.percentOff}% applied to ${model.displayName}.`);
      if (caching && pricing.cachedInput !== undefined && batch.cachedInput === 1) {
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

  // A cache write is priced for the short life unless the longer one is asked
  // for. Google's write price does not apply to batch work.
  const longWrite = opts.longCache ? longCacheMultiple(pricing) : undefined;
  const freeWrite = opts.useBatchApi && model.providerId === 'google';
  const written = (rates: RateSet): RateSet => ({
    ...rates,
    cacheWrite:
      rates.cacheWrite === undefined || freeWrite ? undefined : tidy(rates.cacheWrite * (longWrite ?? 1)),
  });
  const standard = discounted(written(baseRates(pricing)), batch);
  const longTier = longContextRates(pricing);
  const long = longTier ? discounted(written(longTier), batch) : null;

  const cachedShare = clamp01(opts.cachedInputShare);
  const shareOnly = opts.cacheReuse === 'none';
  // One turn has no conversation so far, so nobody would pay to save it.
  const history = reusesHistory(opts.cacheReuse) && Math.floor(workload.turns) > 1;
  const canCache = caching && pricing.cachedInput !== undefined;
  const minimum = shareOnly ? 0 : cacheMinimumTokens(model);
  const reasoningMultiplier = Math.max(1, opts.reasoningMultiplier);

  const turns = Math.max(1, Math.floor(workload.turns));
  const system = Math.max(0, workload.systemTokens);
  const user = Math.max(0, workload.userTokens);
  const output = Math.max(0, workload.outputTokens);
  const added = followUp(workload) + output;
  const agent = isAgentRun(workload);
  const [unit, turnWord] = agent ? ['run', 'step'] : ['conversation', 'turn'];
  const turnPico: number[] = [];

  let inputPico = 0;
  let inputUncachedPico = 0;
  let cacheWritePico = 0;
  let outputPico = 0;
  let cachedTokens = 0;
  let billedOutputTokens = 0;
  let longContextTurns = 0;
  let tooShort = false;
  let writesPriced = false;
  let writesUnpriced = false;
  let exact = true;

  const charge = (count: number, rate: number): number => {
    if (count <= 0) return 0;
    if (exact && !isExactCost(count, rate)) exact = false;
    return costPico(count, rate);
  };

  // Per turn rather than in aggregate: the long-context tier is a property of a
  // single request, so a conversation can start on the standard rate and cross
  // over partway through. Aggregating first would price every turn wrong.
  let lastCached = 0;
  for (let turn = 1; turn <= turns; turn += 1) {
    const requestInput = system + user + (turn - 1) * added;
    const before = inputPico + cacheWritePico + outputPico;
    const useLong = long !== null && usesLongContextTier(pricing, requestInput);
    if (useLong) longContextTurns += 1;
    const rates = useLong ? long : standard;

    // Every token is billed once: read from the cache, written to it, or
    // neither. Anthropic, OpenAI (from GPT-5.6) and, from January 12, 2027,
    // Google charge the write price in place of the input price, on every turn:
    // "System through User(2) read from cache; Asst(2) + User(3) written to
    // cache" (Anthropic); "cache-write pricing is not an additive fee" (OpenAI).
    let read = 0;
    let write = 0;
    if (canCache && shareOnly) {
      read = Math.round(requestInput * cachedShare);
      write = requestInput - read;
    } else if (canCache) {
      if (reusesPrompt(opts.cacheReuse) && system >= minimum) read = system;
      if (history) {
        read = Math.max(read, lastCached);
        if (requestInput >= minimum) {
          write = requestInput - read;
          lastCached = requestInput;
        }
      }
      if (requestInput < minimum || (!history && system < minimum)) tooShort = true;
    }
    cachedTokens += read;

    inputUncachedPico += charge(requestInput, rates.input);
    inputPico +=
      charge(requestInput - read - write, rates.input) + charge(read, rates.cachedInput ?? rates.input);
    if (rates.cacheWrite === undefined) {
      writesUnpriced ||= write > 0;
      inputPico += charge(write, rates.input);
    } else {
      writesPriced ||= write > 0;
      cacheWritePico += charge(write, rates.cacheWrite);
    }
    const billedOutput = Math.round(output * reasoningMultiplier);
    billedOutputTokens += billedOutput;
    outputPico += charge(billedOutput, rates.output);
    turnPico.push(inputPico + cacheWritePico + outputPico - before);
  }

  // OpenAI (from GPT-5.6) and Google (from January 12, 2027) save every request
  // long enough to be worth it unless told not to, so a bill without caching is
  // one somebody has to ask for.
  const writeRate = standard.cacheWrite;
  if (
    !writesPriced &&
    writeRate !== undefined &&
    (model.providerId === 'openai' || model.providerId === 'google') &&
    tokens.peakRequestTokens >= cacheMinimumTokens(model)
  ) {
    assumptions.push(
      `${model.displayName} saves requests to its cache unless told not to, at $${writeRate}/1M in place of $${standard.input}. This estimate assumes that is turned off.`,
    );
  }

  if (caching) {
    if (writesPriced) {
      assumptions.push(
        `${model.displayName} charges its published ${longWrite ? 'long-lived ' : ''}write rate, instead of the input rate, for new input saved to the cache.`,
      );
    } else if (writesUnpriced) {
      const later = pricing.scheduled;
      assumptions.push(
        later?.cacheWrite !== undefined && !opts.useBatchApi
          ? `Writing the cache is free on ${model.displayName} until ${formatDay(later.from)}, then $${later.cacheWrite}/1M. The next 12 months include it.`
          : `No charge for writing the cache is on file for ${model.displayName}, so new input is billed at the input rate.`,
      );
    }
    if (tooShort) {
      assumptions.push(
        `${model.displayName} caches nothing shorter than ${minimum.toLocaleString('en-US')} tokens, so anything shorter is billed in full.`,
      );
    }
    if (shareOnly) {
      assumptions.push(`${Math.round(cachedShare * 100)}% of input tokens assumed to hit the cache.`);
    } else {
      if (history) {
        assumptions.push(`Each ${turnWord} reads the ${unit} so far from the cache.`);
      }
      if (reusesPrompt(opts.cacheReuse)) {
        assumptions.push(
          `The ${agent ? 'instructions and tool list are' : 'system prompt is'} always in the cache already. Saving ${agent ? 'them' : 'it'} again after a quiet spell is not counted.`,
        );
      }
    }
    if (pricing.cachedInput === undefined) {
      // Inventing a discount here is what makes a calculator flattering rather
      // than useful. If the provider does not publish a cached rate, the honest
      // number is the full one.
      assumptions.push(
        `${model.displayName} publishes no cached-input rate, so cached tokens are counted at the full input rate.`,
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
      `${longContextTurns} of ${turns} ${turnWord}s ${pricing.longContext.thresholdInclusive ? 'reach' : 'exceed'} ${formatTokens(pricing.longContext.thresholdTokens)} input tokens and are billed at this model’s long-context rates.`,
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
      `The largest ${turnWord} needs ${formatTokens(tokens.peakRequestTokens + generated)} tokens${withReasoning}, past ${model.displayName}’s ${formatTokens(model.contextWindow)} context window — this ${agent ? 'run could not finish' : 'conversation could not actually run'}.`,
    );
  }
  if (model.maxInput !== undefined && tokens.peakRequestTokens > model.maxInput) {
    warnings.push(
      `The largest ${turnWord} needs ${formatTokens(tokens.peakRequestTokens)} input tokens, past ${model.displayName}’s ${formatTokens(model.maxInput)} input ceiling.`,
    );
  }
  if (model.maxOutput !== undefined && generated > model.maxOutput) {
    warnings.push(
      `A ${formatTokens(generated)}-token response${withReasoning} is past ${model.displayName}’s ${formatTokens(model.maxOutput)} output ceiling.`,
    );
  }

  const retryRate = clamp01(opts.retryRate);
  if (retryRate > 0) {
    assumptions.push(
      `${Math.round(retryRate * 100)}% of ${agent ? 'steps' : 'requests'} are run again, and both attempts are paid for.`,
    );
    const again = (pico: number) => Math.round(pico * (1 + retryRate));
    inputUncachedPico = again(inputUncachedPico);
    inputPico = again(inputPico);
    cacheWritePico = again(cacheWritePico);
    outputPico = again(outputPico);
  }
  // A tool that is paid by the call has its own price, which no token discount
  // touches. A step sent again is assumed to reuse the answer it already has.
  const toolCalls = Math.max(0, opts.paidToolCalls);
  const toolPico = Math.round(toolCalls * Math.max(0, opts.toolCallPrice) * 1e9);
  if (toolPico > 0) {
    assumptions.push(`${toolCalls} paid tool calls a ${unit} at $${opts.toolCallPrice} per 1,000.`);
  }
  const inputCostUncached = picoToDollars(inputUncachedPico);
  const inputCost = picoToDollars(inputPico);
  const cacheWriteCost = picoToDollars(cacheWritePico);
  const outputCost = picoToDollars(outputPico);

  return {
    ...tokens,
    cachedTokens,
    inputCostUncached,
    inputCost,
    cacheWriteCost,
    cacheSavings: picoToDollars(inputUncachedPico - inputPico - cacheWritePico),
    outputCost,
    billedOutputTokens,
    toolCost: picoToDollars(toolPico),
    turnCosts: turnPico.map((pico) => picoToDollars(Math.round(pico * (1 + retryRate)))),
    total: picoToDollars(inputPico + cacheWritePico + outputPico + toolPico),
    multipliers: {
      rates: batch.rates,
      cachedInput: batch.cachedInput,
      cacheWrite: freeWrite ? null : tidy(batch.rates * (longWrite ?? 1)),
    },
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

/**
 * A month of the same work with caching off. The cost card and the tip both
 * read it here: two sums that differ in the last binary digit can print a
 * dollar apart.
 */
export const monthWithoutCaching = ({
  breakdown,
  scaled,
}: Pick<ComparisonRow, 'breakdown' | 'scaled'>): number =>
  scaled.perMonth + breakdown.cacheSavings * (scaled.perMonth / breakdown.total || 0);

/**
 * What one finished task costs when only some runs finish it. The failed runs
 * are paid for too, so they land on the ones that worked. Null when none do.
 */
export function costPerSuccess(perRun: number, successRate: number): number | null {
  return successRate > 0 ? perRun / Math.min(1, successRate) : null;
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
  /** A price change the vendor has announced for later in that year. */
  change?: {
    /** The first day of the new price, YYYY-MM-DD. */
    from: string;
    /** The monthly bill from that day. */
    perMonthAfter: number;
  };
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
  const daysPerMonth = scale.daysPerMonth ?? 30;
  const yearDays = daysPerMonth * MONTHS_AHEAD;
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
    // A month with fewer working days has fewer billed days before the change.
    const ends = Math.min((Math.round((day - startOfToday) / DAY_MS) * daysPerMonth) / 30, yearDays);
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
    ...(scheduled && changes !== null && changes > startOfToday
      ? { change: { from: scheduled.from, perMonthAfter: at(new Date(changes)).perMonth } }
      : {}),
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

const percentOff = (option: RateOption): number => Math.round((1 - option.multiplier) * 100);

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}
