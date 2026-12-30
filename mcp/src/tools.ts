/**
 * Three tools. Deliberately three.
 *
 * The competing pricing server exposes eight, covering benchmarks, latency and
 * endpoint availability as well as prices. That breadth is not free: MCP tool
 * definitions are loaded into every message, and a heavy server can add
 * thousands of tokens to every turn. The emerging advice in the ecosystem is to
 * prefer a CLI over MCP for read-only data precisely because of that overhead.
 *
 * A pricing server that quietly taxes every turn, in order to tell you about
 * token costs, would be an easy and deserved joke. So this one keeps the surface
 * small, keeps the descriptions short, and measures its own footprint in CI
 * (`npm run check:footprint`). The measurement is published in the README, which
 * nothing else in the ecosystem appears to do.
 *
 * Choosing which three:
 *   get_price      the question people actually ask, answered with provenance
 *   estimate_cost  the one a price lookup CANNOT answer - it runs the real engine
 *   find_cheaper   the decision the price is usually being looked up to make
 *
 * `estimate_cost` is the reason to install this rather than a competitor. A
 * lookup returns dollars per million tokens and leaves the arithmetic - cache
 * writes at 1.25x, long-context tiers applied per request, reasoning multipliers,
 * conversation history compounding quadratically - to whoever asked. Those are
 * exactly the things this project documents everyone getting wrong.
 */
import {
  compareModels,
  costPerSuccess,
  effectivePricing,
  isAgentRun,
  type Workload,
  type Scale,
} from '@/lib/engine/cost';
import { optionRates, type OptionRates } from '@/lib/pricing/options';
import { cacheReuse } from '@/lib/pricing/caching';
import { batchMultipliers, batchOffer } from '@/lib/pricing/batch';
import { Catalog } from '@/lib/pricing/catalog';
import type { Model, Pricing, ScheduledChange } from '@/lib/pricing/types';
import { isCalendarDate, priceOn, type PriceHistory } from '@/lib/pricing/history';
import { provenanceOf } from './provenance';
import { imageSectionPointer, looksLikeImageModel, looksLikeVideoModel, videoSectionPointer } from './media';
import { specialtyInfo } from '@/lib/pricing/specialty';

// The comparison workload and the cheaper-model search moved to the site's lib
// when the VS Code extension needed them verbatim. Re-exported here so this
// module's public surface is unchanged — what `findCheaper` returns is this
// server's response shape, and that stays here where it belongs.
import { findCheaperModels, DEFAULT_WORKLOAD, DEFAULT_SCALE } from '@/lib/select/cheaper';

export { DEFAULT_WORKLOAD, DEFAULT_SCALE };

export interface SpecializedBlock {
  group: string;
  label: string;
  based_on?: string;
  access: string;
  note: string;
}

/**
 * The specialized-model label, for every tool that names a model. The note is
 * the rule an agent must follow: never offer a specialized model as a swap for
 * a general one, or the other way round (owner decision 2026-12-17).
 */
export function specializedBlock(model: Model): SpecializedBlock | undefined {
  const info = specialtyInfo(model);
  if (!info) return undefined;
  return {
    group: info.id,
    label: info.label,
    ...(model.basedOn ? { based_on: model.basedOn } : {}),
    access: model.access ?? info.access,
    note:
      `A specialized ${info.label.toLowerCase()} model. Do not suggest it as a replacement for a general-purpose ` +
      'model, or a general-purpose model as a replacement for it.',
  };
}

export interface PriceBlock {
  model: string;
  display_name: string;
  provider: string;
  status: string;
  input_per_million_usd: number;
  output_per_million_usd: number;
  cached_input_per_million_usd?: number;
  /** Set when the vendor's own price table shows no cached-input price. */
  cached_input_note?: string;
  cache_write_per_million_usd?: number;
  cache_write_1h_per_million_usd?: number;
  context_window: number;
  max_input?: number;
  max_output?: number;
  limits_source?: string;
  /** Set when the limits are an estimate or borrowed from another model. */
  limits_note?: string;
  limits_estimated?: boolean;
  /** Present on a specialized model (healthcare, legal, life sciences, cybersecurity). */
  specialized?: SpecializedBlock;
  /** When the rates above apply, for a vendor that bills by time of day. */
  rates_apply?: string;
  /** A price change the vendor has announced for a later day. */
  announced_change?: ScheduledChange;
  /** Other published ways to buy the same tokens. `estimate_cost` does not use them. */
  other_published_rates?: { option: string; when: string; per_million_usd: OptionRates }[];
  promotional_pricing?: {
    in_force_until: string;
    standard_input_per_million_usd: number;
    standard_output_per_million_usd: number;
    note: string;
  };
  provenance: ReturnType<typeof provenanceOf>;
}

function priceBlock(catalog: Catalog, model: Model, asOf: Date): PriceBlock {
  // Quote the rate actually in force, not the standard one. `estimate_cost`
  // has always billed through the engine, which honors promotional windows —
  // so reading `pricing.input` here made the two tools disagree about the same
  // model on the same day. Claude Sonnet 5 is the live case: $2/$10 through
  // 2026-08-31, $3/$15 after, and `get_price` was quoting next month's rate as
  // today's while stamping it "confirmed against the vendor's page".
  const p = effectivePricing(model.pricing, asOf);
  const block: PriceBlock = {
    model: model.id,
    display_name: model.displayName,
    provider: catalog.providerName(model),
    status: model.status,
    input_per_million_usd: p.input,
    output_per_million_usd: p.output,
    context_window: model.contextWindow,
    provenance: provenanceOf(model),
  };
  if (p.cachedInput !== undefined) block.cached_input_per_million_usd = p.cachedInput;
  else if (p.noCachedInputPrice === true)
    block.cached_input_note = 'Not published: the vendor shows no cached-input price for this model.';
  if (p.cacheWrite !== undefined) block.cache_write_per_million_usd = p.cacheWrite;
  if (model.pricing.cacheWrite1h !== undefined)
    block.cache_write_1h_per_million_usd = model.pricing.cacheWrite1h;
  if (model.maxInput !== undefined) block.max_input = model.maxInput;
  if (model.maxOutput !== undefined) block.max_output = model.maxOutput;
  if (model.limitsSource !== undefined) block.limits_source = model.limitsSource;
  if (model.limitsNote !== undefined) block.limits_note = model.limitsNote;
  if (model.limitsEstimated === true) block.limits_estimated = true;
  if (p.ratesApply !== undefined) block.rates_apply = p.ratesApply;
  if (p.scheduled !== undefined) block.announced_change = p.scheduled;
  if (p.rateOptions !== undefined) {
    block.other_published_rates = p.rateOptions.map((option) => ({
      option: option.label,
      when: option.when,
      per_million_usd: optionRates(p, option),
    }));
  }
  const specialized = specializedBlock(model);
  if (specialized) block.specialized = specialized;
  // A promoted rate that silently differs from the vendor's headline number is
  // the kind of unexplained discrepancy this server exists to avoid, so say
  // both figures and when the cheaper one lapses.
  if (p !== model.pricing && model.pricing.intro) {
    const intro = model.pricing.intro;
    block.promotional_pricing = {
      in_force_until: intro.until,
      standard_input_per_million_usd: model.pricing.input,
      standard_output_per_million_usd: model.pricing.output,
      note:
        `Promotional pricing is in force until ${intro.until}. The rates above are ` +
        `what you are billed today; the standard rates take over afterwards.`,
    };
  }
  return block;
}

/** Resolve a user-supplied name to a catalog model, tolerantly. */
export function resolveModel(catalog: Catalog, query: string): Model | undefined {
  if (typeof query !== 'string') return undefined;
  const direct = catalog.get(query);
  if (direct) return direct;
  const needle = query
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-');
  if (needle.length < 2 || !/[a-z0-9]/.test(needle)) return undefined;
  const all = catalog.models;
  return (
    all.find((m) => m.id.toLowerCase() === needle) ??
    all.find((m) => m.displayName.toLowerCase() === query.trim().toLowerCase()) ??
    all.find((m) => m.id.toLowerCase().includes(needle)) ??
    all.find((m) =>
      m.displayName
        .toLowerCase()
        .replace(/[\s_]+/g, '-')
        .includes(needle),
    )
  );
}

/** An image model's name, and not the exact id of a text model. Checked before
 *  the tolerant text match, which would otherwise pair "gpt-image-2" with a
 *  text model whose id happens to contain part of it. */
function isImageQuery(catalog: Catalog, query: string): boolean {
  return looksLikeImageModel(query) && catalog.get(query) === undefined;
}

/** The same for a video model's name. Checked first: "grok imagine video"
 *  and "flux video" also look like image families. */
function isVideoQuery(catalog: Catalog, query: string): boolean {
  return looksLikeVideoModel(query) && catalog.get(query) === undefined;
}

/** The media-section pointer for a query, or undefined for a text query. */
function mediaPointer(catalog: Catalog, query: string) {
  if (isVideoQuery(catalog, query)) return videoSectionPointer(shorten(query));
  if (isImageQuery(catalog, query)) return imageSectionPointer(shorten(query));
  return undefined;
}

/** Video models named alongside text ones are listed back, uncosted. */
function videoNote(videoModels: string[]) {
  return videoModels.length === 0
    ? {}
    : { video_models: videoModels, video_models_see: videoSectionPointer(videoModels.join(', ')).see };
}

/** Image models named alongside text ones are listed back, uncosted. */
function imageNote(imageModels: string[]) {
  return imageModels.length === 0
    ? {}
    : { image_models: imageModels, image_models_see: imageSectionPointer(imageModels.join(', ')).see };
}

function withMediaNote<T extends object>(result: T, imageModels: string[], videoModels: string[]): T {
  return imageModels.length === 0 && videoModels.length === 0
    ? result
    : { ...result, ...imageNote(imageModels), ...videoNote(videoModels) };
}

/** Longest piece of a caller's own text repeated back to it. No model name comes close. */
const MAX_ECHO = 100;

/**
 * Cut a caller's text before repeating it in an answer. What comes back goes
 * into an assistant's context, so an answer must not be a way to put a page of
 * somebody's text there under this server's name.
 */
export function shorten(text: string): string {
  return text.length > MAX_ECHO ? `${text.slice(0, MAX_ECHO - 1)}…` : text;
}

function notFound(catalog: Catalog, query: string) {
  const suggestions = catalog.selectableModels
    .map((m) => m.id)
    .filter((id) => id.split('-')[0] === query.trim().toLowerCase().split(/[-\s]/)[0])
    .slice(0, 8);
  return {
    error: `No model matching "${shorten(query)}" in the PromptSpend catalog.`,
    did_you_mean: suggestions.length > 0 ? suggestions : undefined,
    hint: 'Use list ids from https://promptspend.dev/v1/prices, or call estimate_cost with a provider name.',
  };
}

// ---------------------------------------------------------------------------

export function getPrice(catalog: Catalog, generatedAt: string, model_name: string, asOf: Date = new Date()) {
  const media = mediaPointer(catalog, model_name);
  if (media) return media;
  const model = resolveModel(catalog, model_name);
  if (!model) return notFound(catalog, model_name);
  return {
    ...priceBlock(catalog, model, asOf),
    catalog_generated_at: generatedAt,
    note:
      'Rates are the list prices in force today, in USD per million tokens, at standard ' +
      'tier. Where a promotional rate applies it is quoted here and flagged in ' +
      'promotional_pricing. Excludes regional premiums, priority tiers, server-side tool ' +
      'fees and negotiated discounts.',
  };
}

/**
 * `get_price` with `as_of`: the rate PromptSpend published on a past UTC day.
 *
 * Read from the published history, never interpolated. A day before the model
 * was tracked is answered "not tracked", not with the first rate we saw, and a
 * later correction is reported with the figure — a rate published before
 * PromptSpend fixed a mistake is what we said, not necessarily what the
 * vendor charged.
 */
export function getPriceOn(catalog: Catalog, history: PriceHistory, model_name: string, as_of: string) {
  if (typeof as_of !== 'string' || !isCalendarDate(as_of))
    return { error: 'as_of must be a real date written YYYY-MM-DD.' };
  const media = mediaPointer(catalog, model_name);
  if (media) return media;
  const model = resolveModel(catalog, model_name);
  if (!model) return notFound(catalog, model_name);
  const r = priceOn(history, model.id, as_of);
  const base = { model: model.id, as_of };
  switch (r.kind) {
    case 'before_history':
      return {
        ...base,
        error: `PromptSpend's price history begins on ${r.firstDate}; there is no record before it.`,
      };
    case 'after_history':
      return {
        ...base,
        error: `The published history runs to ${r.lastDate}. For today's rate, call get_price without as_of.`,
      };
    case 'not_tracked':
      return {
        ...base,
        error:
          r.listedOn === null
            ? 'PromptSpend has no history for this model.'
            : `PromptSpend began tracking this model on ${r.listedOn}, so it has no rate for ${as_of}. ` +
              'That is not a launch date, and the first rate seen is not substituted for an earlier day.',
      };
    case 'delisted':
      return { ...base, error: `This model had left the PromptSpend catalog on ${r.delistedOn}.` };
  }
  const p = r.pricing;
  const corrected = r.later.filter((c) => c.change === 'correction' && r.misread.includes(c.field));
  return {
    ...base,
    display_name: r.modelName,
    input_per_million_usd: p.input,
    output_per_million_usd: p.output,
    ...(p.cachedInput !== undefined ? { cached_input_per_million_usd: p.cachedInput } : {}),
    ...(p.cacheWrite !== undefined ? { cache_write_per_million_usd: p.cacheWrite } : {}),
    ...(p !== r.standard
      ? {
          promotional_pricing: {
            standard_input_per_million_usd: r.standard.input,
            standard_output_per_million_usd: r.standard.output,
            note: 'A promotional rate was in force that day; the rates above are the promoted ones.',
          },
        }
      : {}),
    tracked_since: r.listedOn,
    source: r.source,
    ...(r.sourceUrl ? { source_url: r.sourceUrl } : {}),
    changes_since: r.later.slice(0, 10).map((c) => ({
      date: c.date,
      kind:
        c.change === 'correction'
          ? "correction (PromptSpend's own record was wrong; the vendor did not reprice)"
          : c.change,
      field: c.field,
      from: c.from === '' ? null : c.from,
      to: c.to === '' ? null : c.to,
    })),
    ...(corrected.length > 0
      ? {
          warning:
            `PromptSpend later corrected ${corrected.map((c) => c.field).join(', ')} for this model ` +
            `(${corrected.map((c) => c.date).join(', ')}). The figure published on ${as_of} was wrong, ` +
            'so say so rather than present it as what the vendor charged.',
        }
      : {}),
    note:
      'The rate PromptSpend published at the end of that UTC day, in USD per million tokens. ' +
      'History: https://promptspend.com/data/price-history.csv',
  };
}

export interface EstimateInput {
  models: string[];
  system_tokens?: number;
  user_tokens?: number;
  output_tokens?: number;
  turns?: number;
  conversations_per_day?: number;
  cached_input_share?: number;
  reasoning_multiplier?: number;
  use_batch_api?: boolean;
  /** The calculator's two caching questions. A cached_input_share is used instead of both. */
  reuse_history?: boolean;
  shared_system_prompt?: boolean;
  off_peak_share?: number;
  retry_rate?: number;
  /** Set for an agent run: what a tool sends back at each step after the first. */
  tool_result_tokens?: number;
  success_rate?: number;
  usage?: Usage;
}

/** Measured token totals, e.g. a month from a usage export. `input` excludes cache reads. */
export interface Usage {
  input?: number;
  output?: number;
  cache_read?: number;
  cache_write?: number;
}

export function estimateCost(catalog: Catalog, generatedAt: string, input: EstimateInput) {
  const invalid = validateEstimateInput(input);
  if (invalid) return { error: invalid };
  const resolved: Model[] = [];
  const unknown: string[] = [];
  // A model its vendor has retired is still in the catalog as a record, and
  // `get_price` will say what it cost. It is not costed here: an estimate is a
  // plan to spend money, and nobody can spend it on a model that is gone.
  const retired: string[] = [];
  // Image and video models are named back with a pointer, never costed in tokens.
  const imageModels: string[] = [];
  const videoModels: string[] = [];
  for (const name of input.models) {
    if (isVideoQuery(catalog, name)) {
      videoModels.push(shorten(name));
      continue;
    }
    if (isImageQuery(catalog, name)) {
      imageModels.push(shorten(name));
      continue;
    }
    const m = resolveModel(catalog, name);
    if (!m) unknown.push(shorten(name));
    else if (m.aliasOf === undefined && !Catalog.isSelectable(m)) retired.push(m.id);
    else resolved.push(m);
  }
  const onlyMedia = unknown.length === 0 && retired.length === 0;
  if (resolved.length === 0 && onlyMedia && imageModels.length > 0 && videoModels.length === 0) {
    return { ...imageSectionPointer(imageModels.join(', ')), image_models: imageModels };
  }
  if (resolved.length === 0 && onlyMedia && videoModels.length > 0 && imageModels.length === 0) {
    return { ...videoSectionPointer(videoModels.join(', ')), video_models: videoModels };
  }
  if (resolved.length === 0) {
    return {
      image_models: imageModels.length > 0 ? imageModels : undefined,
      video_models: videoModels.length > 0 ? videoModels : undefined,
      error:
        retired.length > 0 && unknown.length === 0
          ? 'Every requested model has been retired by its vendor and can no longer be used.'
          : 'None of the requested models are in the catalog.',
      unknown_models: unknown.length > 0 ? unknown : undefined,
      retired_models: retired.length > 0 ? retired : undefined,
    };
  }

  if (input.usage !== undefined)
    return withMediaNote(
      estimateUsage(catalog, generatedAt, resolved, input, unknown, retired),
      imageModels,
      videoModels,
    );

  const workload: Workload = {
    systemTokens: input.system_tokens ?? DEFAULT_WORKLOAD.systemTokens,
    userTokens: input.user_tokens ?? DEFAULT_WORKLOAD.userTokens,
    outputTokens: input.output_tokens ?? DEFAULT_WORKLOAD.outputTokens,
    turns: input.turns ?? DEFAULT_WORKLOAD.turns,
    followUpTokens: input.tool_result_tokens,
  };
  const agent = isAgentRun(workload);
  const scale: Scale = {
    ...DEFAULT_SCALE,
    conversationsPerDay: input.conversations_per_day ?? DEFAULT_SCALE.conversationsPerDay,
  };

  const rows = compareModels(resolved, workload, scale, {
    cachedInputShare: input.cached_input_share ?? 0,
    reasoningMultiplier: input.reasoning_multiplier ?? 1,
    useBatchApi: input.use_batch_api ?? false,
    cacheReuse: input.cached_input_share
      ? 'none'
      : cacheReuse(input.reuse_history === true, input.shared_system_prompt === true),
    offPeakShare: input.off_peak_share ?? 0,
    retryRate: input.retry_rate ?? 0,
  });

  return {
    workload: {
      system_tokens: workload.systemTokens,
      user_tokens: workload.userTokens,
      output_tokens: workload.outputTokens,
      turns: workload.turns,
      conversations_per_day: scale.conversationsPerDay,
      ...(agent ? { tool_result_tokens: workload.followUpTokens } : {}),
      note: agent
        ? `An agent run: ${workload.turns} steps, each re-sending every step before it, so the last ` +
          'costs several times the first. A conversation here is one run.'
        : `Turn N re-sends turns 1..N-1 as input, so a ${workload.turns}-turn conversation ` +
          `bills far more input than ${workload.userTokens} tokens. This is the single most ` +
          `common mistake in hand-rolled estimates.`,
    },
    results: rows.map((r) => ({
      model: r.model.id,
      display_name: r.model.displayName,
      provider: catalog.providerName(r.model),
      cost_per_conversation_usd: Number(r.breakdown.total.toFixed(6)),
      ...(agent && input.success_rate
        ? {
            cost_per_finished_run_usd: Number(
              costPerSuccess(r.breakdown.total, input.success_rate)!.toFixed(6),
            ),
          }
        : {}),
      cost_per_month_usd: Number(r.scaled.perMonth.toFixed(2)),
      // The next twelve months, not this month times twelve: a promotion is
      // counted only until it ends.
      cost_per_year_usd: Number(r.scaled.perYear.toFixed(2)),
      ...(r.yearAhead.promo
        ? {
            promotional_price: {
              in_force_until: r.yearAhead.promo.until,
              cost_per_month_after_usd: Number(r.yearAhead.promo.perMonthAfter.toFixed(2)),
            },
          }
        : {}),
      input_share_of_cost: Number((r.breakdown.inputCost / (r.breakdown.total || 1)).toFixed(3)),
      extra_per_month_vs_cheapest_usd: Number(r.deltaPerMonth.toFixed(2)),
      multiple_of_cheapest: r.multipleOfCheapest === null ? null : Number(r.multipleOfCheapest.toFixed(2)),
      is_cheapest: r.isCheapest,
      is_cheapest_over_next_12_months: r.isCheapestOverYear,
      provenance: provenanceOf(r.model),
    })),
    unknown_models: unknown.length > 0 ? unknown : undefined,
    retired_models: retired.length > 0 ? retired : undefined,
    ...imageNote(imageModels),
    ...videoNote(videoModels),
    catalog_generated_at: generatedAt,
    assumptions:
      'Standard-tier list prices. Tokens written to a cache are billed at the write rate, in place of the input ' +
      'rate, where the provider publishes one. ' +
      'Long-context tiers are applied per request where published. Yearly figures cover the next 12 months ' +
      'and return to the standard price when a promotion ends. Excludes regional premiums, ' +
      'priority tiers, tool-call fees and negotiated discounts.',
  };
}

/**
 * Price measured totals rather than a described workload — "what would last
 * month's usage have cost on X". The engine models conversations; totals have
 * no conversations in them, so they are billed straight at the rates in force.
 *
 * Two things follow and are said in the response rather than hidden. A missing
 * cache-read or cache-write rate is billed at the full input rate (never an
 * invented discount). And long-context tiers apply per request, which totals
 * cannot show, so those models carry a warning that the figure is a floor.
 */
function estimateUsage(
  catalog: Catalog,
  generatedAt: string,
  models: Model[],
  input: EstimateInput,
  unknown: string[],
  retired: string[],
) {
  const u = input.usage!;
  const tokens = {
    input: u.input ?? 0,
    output: u.output ?? 0,
    cache_read: u.cache_read ?? 0,
    cache_write: u.cache_write ?? 0,
  };
  const now = new Date();
  const rows = models.map((model) => {
    const p: Pricing = effectivePricing(model.pricing, now);
    const fallbacks: string[] = [];
    const readRate = p.cachedInput ?? p.input;
    if (tokens.cache_read > 0 && p.cachedInput === undefined)
      fallbacks.push('cache reads billed at the input rate');
    const writeRate = p.cacheWrite ?? p.input;
    if (tokens.cache_write > 0 && p.cacheWrite === undefined)
      fallbacks.push('cache writes billed at the input rate');
    const batch = input.use_batch_api && p.batchDiscount !== undefined ? p.batchDiscount : 1;
    const cachedBatch = input.use_batch_api ? batchMultipliers(p).cachedInput : 1;
    if (input.use_batch_api) {
      const { state } = batchOffer(p);
      if (state === 'none')
        fallbacks.push("no batch discount, according to the vendor's own page; full rates used");
      if (state === 'unknown') fallbacks.push('no batch rate on file; full rates used');
    }
    const cost =
      ((tokens.input * p.input + tokens.cache_write * writeRate + tokens.output * p.output) * batch +
        tokens.cache_read * readRate * cachedBatch) /
      1_000_000;
    return {
      model: model.id,
      display_name: model.displayName,
      provider: catalog.providerName(model),
      cost_usd: Number(cost.toFixed(4)),
      ...(fallbacks.length > 0 ? { note: fallbacks.join('; ') } : {}),
      ...(p.longContext
        ? {
            long_context_warning:
              `Requests ${p.longContext.thresholdInclusive ? 'of' : 'over'} ${p.longContext.thresholdTokens} input tokens${p.longContext.thresholdInclusive ? ' or more' : ''} bill at higher rates; totals cannot ` +
              'show which requests crossed it, so this is a floor.',
          }
        : {}),
      provenance: provenanceOf(model),
    };
  });
  const cheapest = Math.min(...rows.map((r) => r.cost_usd));
  return {
    usage: tokens,
    results: rows
      .sort((a, b) => a.cost_usd - b.cost_usd)
      .map((r) => ({
        ...r,
        extra_vs_cheapest_usd: Number((r.cost_usd - cheapest).toFixed(4)),
        is_cheapest: r.cost_usd === cheapest,
      })),
    unknown_models: unknown.length > 0 ? unknown : undefined,
    retired_models: retired.length > 0 ? retired : undefined,
    catalog_generated_at: generatedAt,
    assumptions:
      "Today's standard-tier list prices applied to the totals given. Output totals should include any " +
      'reasoning tokens. Excludes regional premiums, priority tiers, tool-call fees and negotiated discounts.',
  };
}

export interface CheaperInput {
  model: string;
  system_tokens?: number;
  user_tokens?: number;
  output_tokens?: number;
  turns?: number;
  conversations_per_day?: number;
  min_capability?: number;
}

export function findCheaper(catalog: Catalog, generatedAt: string, input: CheaperInput) {
  const invalid = validateCheaperInput(input);
  if (invalid) return { error: invalid };
  const media = mediaPointer(catalog, input.model);
  if (media) return media;
  const target = resolveModel(catalog, input.model);
  if (!target) return notFound(catalog, input.model);

  const { targetRow, capabilityBar, cheaper, note } = findCheaperModels(catalog, target, {
    minCapability: input.min_capability,
    workload: {
      systemTokens: input.system_tokens ?? DEFAULT_WORKLOAD.systemTokens,
      userTokens: input.user_tokens ?? DEFAULT_WORKLOAD.userTokens,
      outputTokens: input.output_tokens ?? DEFAULT_WORKLOAD.outputTokens,
      turns: input.turns ?? DEFAULT_WORKLOAD.turns,
    },
    scale: {
      ...DEFAULT_SCALE,
      conversationsPerDay: input.conversations_per_day ?? DEFAULT_SCALE.conversationsPerDay,
    },
  });

  const specialized = specializedBlock(target);
  if (note !== undefined) {
    return {
      model: target.id,
      ...(specialized ? { specialized } : {}),
      alternatives: [],
      // The shared helper words this for a general caller; the tool's own
      // parameter is what an agent can actually change, so say so.
      note: note.replace('lower the bar', 'lower min_capability'),
    };
  }

  return {
    model: target.id,
    current_cost_per_month_usd: Number((targetRow?.scaled.perMonth ?? 0).toFixed(2)),
    capability_bar: capabilityBar ?? null,
    ...(specialized
      ? {
          specialized,
          scope: `Only other ${specialized.label.toLowerCase()} models are compared with a specialized model.`,
        }
      : {}),
    alternatives: cheaper.slice(0, 5).map((r) => ({
      model: r.model.id,
      display_name: r.model.displayName,
      provider: catalog.providerName(r.model),
      cost_per_month_usd: Number(r.scaled.perMonth.toFixed(2)),
      saves_per_month_usd: Number(((targetRow?.scaled.perMonth ?? 0) - r.scaled.perMonth).toFixed(2)),
      // Negative when a promotion makes it cheaper today and it ends too soon.
      saves_per_year_usd: Number(((targetRow?.scaled.perYear ?? 0) - r.scaled.perYear).toFixed(2)),
      ...(r.yearAhead.promo ? { promotional_price_until: r.yearAhead.promo.until } : {}),
      capability_index: r.model.capabilityIndex ?? null,
      provenance: provenanceOf(r.model),
    })),
    catalog_generated_at: generatedAt,
    caveat:
      'The capability index is an illustrative estimate, not a benchmark. A cheaper model ' +
      'clearing the bar is a candidate to TEST, not a decision. Testing it costs pennies.',
  };
}

function validateEstimateInput(input: EstimateInput): string | null {
  if (!input || !Array.isArray(input.models)) return 'models must be an array of model names.';
  if (input.models.length < 1 || input.models.length > 20)
    return 'models must contain between 1 and 20 model names.';
  if (input.models.some((value) => typeof value !== 'string' || value.trim().length < 2))
    return 'Every model name must be a non-blank string.';
  if (input.usage !== undefined) {
    const u = input.usage as Record<string, unknown>;
    if (typeof u !== 'object' || u === null || Array.isArray(u))
      return 'usage must be an object of token totals: input, output, cache_read, cache_write.';
    const keys = Object.keys(u);
    const bad = keys.find((k) => !['input', 'output', 'cache_read', 'cache_write'].includes(k));
    if (bad)
      return `usage has an unknown field "${shorten(bad)}"; use input, output, cache_read and cache_write.`;
    for (const k of keys) {
      const v = u[k];
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1e13)
        return `usage.${k} must be a token count from 0 to 10 trillion.`;
    }
    if (keys.every((k) => u[k] === 0)) return 'usage must contain at least one non-zero total.';
  }
  return validateNumbers(input);
}

function validateCheaperInput(input: CheaperInput): string | null {
  if (!input || typeof input.model !== 'string' || input.model.trim().length < 2)
    return 'model must be a non-blank model name.';
  return validateNumbers(input);
}

function validateNumbers(input: EstimateInput | CheaperInput): string | null {
  type NumericField =
    | 'system_tokens'
    | 'user_tokens'
    | 'output_tokens'
    | 'turns'
    | 'conversations_per_day'
    | 'cached_input_share'
    | 'reasoning_multiplier'
    | 'off_peak_share'
    | 'retry_rate'
    | 'tool_result_tokens'
    | 'success_rate'
    | 'min_capability';
  const fields: Array<[NumericField, number, number]> = [
    ['system_tokens', 0, 200_000],
    ['user_tokens', 0, 200_000],
    ['output_tokens', 0, 200_000],
    ['turns', 1, 200],
    ['conversations_per_day', 0, 100_000_000],
    ['cached_input_share', 0, 1],
    ['reasoning_multiplier', 1, 5],
    ['off_peak_share', 0, 1],
    ['retry_rate', 0, 1],
    ['tool_result_tokens', 0, 200_000],
    ['success_rate', 0.01, 1],
    ['min_capability', 0, 100],
  ];
  for (const [field, min, max] of fields) {
    const value = (input as Partial<Record<NumericField, unknown>>)[field];
    if (value === undefined) continue;
    if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
      return `${String(field)} must be a finite number from ${min} to ${max}.`;
    }
  }
  return null;
}
