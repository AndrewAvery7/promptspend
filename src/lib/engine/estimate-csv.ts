/**
 * The estimate as a spreadsheet file.
 *
 * It carries everything needed to work each cost out again, not just the cost:
 * a figure a colleague cannot re-derive is one they cannot argue with, which is
 * worse than useless in a budget conversation. `estimate-csv.test.ts` holds it
 * to that by recalculating every row from the file alone.
 */
import type { Catalog } from '@/lib/pricing/catalog';
import { withScheduled } from '@/lib/pricing/options';
import { isVendorChecked } from '@/lib/pricing/provenance';
import type { Model } from '@/lib/pricing/types';
import { cacheMinimumTokens, reusesHistory, reusesPrompt } from '@/lib/pricing/caching';
import { PRICING_SCOPE, PRICING_SCOPE_WITH_TOOLS } from '@/config';
import { encodeScenario, type Scenario } from '@/lib/url/scenario';
import { costPerSuccess, effectivePricing, isAgentRun, type ComparisonRow } from './cost';
import { csvDocument } from './csv';

export interface EstimateCsvInput {
  rows: readonly ComparisonRow[];
  catalog: Catalog;
  scenario: Scenario;
  /** Token counts per model: pasted text is a different size on each. */
  tokensFor: (model: Model) => { system: number; user: number; output: number; method: string };
  /** Where the calculator lives, for the link that reopens this estimate. */
  pageUrl: string;
  now: Date;
}

export function estimateCsv({ rows, catalog, scenario, tokensFor, pageUrl, now }: EstimateCsvInput): string {
  const agent = isAgentRun(scenario);
  const assumptions = [...new Set(rows.flatMap((row) => row.breakdown.assumptions))];
  const warnings = [...new Set(rows.flatMap((row) => row.breakdown.warnings))];
  const notIncluded = [...new Set(rows.flatMap((row) => row.breakdown.notIncluded))];

  const preamble: unknown[][] = [
    ['PromptSpend estimate'],
    ['exported', now.toISOString()],
    ['open this estimate', `${pageUrl}?${encodeScenario(scenario)}`],
    ['prices last changed', catalog.pricesLastChanged() ?? 'none recorded'],
    ['sources last checked', catalog.sourcesLastChecked() ?? 'unknown'],
    ['scope', scenario.paidToolCalls > 0 ? PRICING_SCOPE_WITH_TOOLS : PRICING_SCOPE],
    ['priced as', agent ? 'an agent run' : 'a conversation'],
    [agent ? 'steps per run' : 'turns per conversation', scenario.turns],
    ...(agent
      ? [
          ['new input at each later step', scenario.followUpTokens],
          ['runs that succeed', `${Math.round(scenario.successRate * 100)}%`],
        ]
      : []),
    [`paid tool calls per ${agent ? 'run' : 'conversation'}`, scenario.paidToolCalls],
    ['US dollars per 1,000 paid tool calls', scenario.toolCallPrice],
    [agent ? 'runs per day' : 'conversations per day', scenario.conversationsPerDay],
    ['days per month', scenario.daysPerMonth],
    ['monthly active users', scenario.monthlyActiveUsers],
    ['revenue per user per month', scenario.revenuePerUserPerMonth],
    ['cache-hit share assumed', `${Math.round(scenario.cachedInputShare * 100)}%`],
    ['cache reuse', reuseInWords(scenario)],
    [agent ? 'steps run again' : 'requests sent again', `${Math.round(scenario.retryRate * 100)}%`],
    ['reasoning-token multiplier', scenario.reasoningMultiplier],
    ['batch API', scenario.useBatchApi ? 'yes' : 'no'],
    ['rates', 'US dollars per 1M tokens, before rate_multiplier and cached_input_multiplier'],
    [
      'rate_multiplier',
      'applies to input, output and cache writes: batch, background and off-peak prices, where the vendor sells them',
    ],
    [
      'cost per year',
      'the next 12 months: the promotional price through promotion_ends, the standard price after it, and an announced change from announced_change_from',
    ],
    ...assumptions.map((text) => ['assumption', text]),
    ...warnings.map((text) => ['warning', text]),
    ...notIncluded.map((text) => ['not included', text]),
    [],
  ];

  // The rates the engine billed at: an announced change from its day, then the
  // promotion while one runs.
  const listed = ({ pricing }: Model) => withScheduled(pricing, now);
  const inForce = (model: Model) => effectivePricing(listed(model), now);

  const promotionRuns = (model: Model) => {
    const pricing = listed(model);
    return effectivePricing(pricing, now) !== pricing;
  };

  /** The write price as billed: for the longer life when that was asked for,
   *  and blank where the vendor charges nothing extra to write. */
  const writeRate = ({ breakdown: { multipliers } }: ComparisonRow, listedRate: number | undefined) =>
    listedRate === undefined || multipliers.cacheWrite === null
      ? undefined
      : Number(((listedRate * multipliers.cacheWrite) / multipliers.rates).toPrecision(12));

  /** A run is counted in steps, so its file says so. */
  const inSteps = (name: string) =>
    agent
      ? name
          .replace('user_tokens_per_turn', 'task_tokens')
          .replace('per_turn', 'per_step')
          .replace('_turns', '_steps')
          .replace('per_conversation', 'per_run')
      : name;

  const columns: [string, (row: ComparisonRow) => unknown][] = [
    ['model', ({ model }) => model.displayName],
    ['model_id', ({ model }) => model.id],
    ['provider', ({ model }) => catalog.providerName(model)],
    ['status', ({ model }) => model.status],
    ['source', ({ model }) => model.provenance.source],
    ['last_verified', ({ model }) => model.provenance.lastVerified],
    ['vendor_url', ({ model }) => model.provenance.verifiedUrl ?? catalog.provider(model)?.pricingUrl],
    ['flagged_for_review', ({ model }) => (model.provenance.needsReview ? 'yes' : 'no')],
    [
      'tokenizer',
      ({ model }) =>
        model.tokenizer.kind === 'tiktoken' ? `exact:${model.tokenizer.encoding}` : 'estimated:ratio',
    ],
    ['system_tokens', ({ model }) => tokensFor(model).system],
    ['user_tokens_per_turn', ({ model }) => tokensFor(model).user],
    ['output_tokens_per_turn', ({ model }) => tokensFor(model).output],
    ['token_counts', ({ model }) => tokensFor(model).method],
    // The rates the cost was worked out with: the promotion's while one runs.
    ['input_per_1m', ({ model }) => inForce(model).input],
    ['output_per_1m', ({ model }) => inForce(model).output],
    ['cached_input_per_1m', ({ model }) => inForce(model).cachedInput],
    ['cache_write_per_1m', (row) => writeRate(row, inForce(row.model).cacheWrite)],
    ['cache_minimum_tokens', ({ model }) => cacheMinimumTokens(model)],
    ['cache_storage_per_1m_token_hour', ({ model }) => inForce(model).cacheStoragePerMillionTokenHour],
    ['standard_input_per_1m', ({ model }) => listed(model).input],
    ['standard_output_per_1m', ({ model }) => listed(model).output],
    ['promotion_ends', ({ model }) => (promotionRuns(model) ? model.pricing.intro?.until : undefined)],
    ['rate_multiplier', ({ breakdown }) => breakdown.multipliers.rates],
    ['cached_input_multiplier', ({ breakdown }) => breakdown.multipliers.cachedInput],
    // The smallest request billed at the long-context rates.
    [
      'long_context_from_tokens',
      ({ model: { pricing } }) =>
        pricing.longContext &&
        pricing.longContext.thresholdTokens + (pricing.longContext.thresholdInclusive ? 0 : 1),
    ],
    ['long_context_input_per_1m', ({ model }) => model.pricing.longContext?.input],
    ['long_context_output_per_1m', ({ model }) => model.pricing.longContext?.output],
    ['long_context_cached_input_per_1m', ({ model }) => model.pricing.longContext?.cachedInput],
    ['long_context_cache_write_per_1m', (row) => writeRate(row, row.model.pricing.longContext?.cacheWrite)],
    ['input_tokens_per_conversation', ({ breakdown }) => Math.round(breakdown.inputTokens)],
    ['output_tokens_per_conversation', ({ breakdown }) => Math.round(breakdown.outputTokens)],
    ['billed_output_tokens_per_conversation', ({ breakdown }) => breakdown.billedOutputTokens],
    ['peak_request_tokens', ({ breakdown }) => Math.round(breakdown.peakRequestTokens)],
    ['long_context_turns', ({ breakdown }) => breakdown.longContextTurns],
    ['cost_per_conversation', ({ scaled }) => scaled.perConversation.toFixed(6)],
    [
      'cost_per_successful_task',
      ({ scaled }) =>
        agent ? costPerSuccess(scaled.perConversation, scenario.successRate)?.toFixed(6) : undefined,
    ],
    ['cost_per_month', ({ scaled }) => scaled.perMonth.toFixed(2)],
    ['cost_per_month_after_promotion', ({ yearAhead }) => yearAhead.promo?.perMonthAfter.toFixed(2)],
    ['cost_per_year', ({ scaled }) => scaled.perYear.toFixed(2)],
    ['cost_per_user', ({ scaled }) => scaled.costPerUser.toFixed(4)],
    ['margin', ({ scaled }) => scaled.margin?.toFixed(4)],
    ['announced_change_from', ({ yearAhead }) => yearAhead.change?.from],
    ['cost_per_month_after_announced_change', ({ yearAhead }) => yearAhead.change?.perMonthAfter.toFixed(2)],
    [
      'price_check',
      ({ model }) =>
        isVendorChecked(model.provenance) ? 'verified on vendor page' : 'seen in community feed',
    ],
  ];

  return csvDocument([
    ...preamble,
    columns.map(([name]) => inSteps(name)),
    ...rows.map((row) => columns.map(([, read]) => read(row))),
  ]);
}

function reuseInWords(scenario: Scenario): string {
  const { cacheReuse } = scenario;
  const parts = [
    ...(reusesHistory(cacheReuse) ? [`the ${isAgentRun(scenario) ? 'run' : 'conversation'} so far`] : []),
    ...(reusesPrompt(cacheReuse)
      ? [
          isAgentRun(scenario)
            ? 'instructions and tools shared across runs'
            : 'a system prompt shared across conversations',
        ]
      : []),
  ];
  return parts.join(' and ') || 'none';
}
