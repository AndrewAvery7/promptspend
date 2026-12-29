/**
 * The estimate as a spreadsheet file.
 *
 * It carries everything needed to work each cost out again, not just the cost:
 * a figure a colleague cannot re-derive is one they cannot argue with, which is
 * worse than useless in a budget conversation. `estimate-csv.test.ts` holds it
 * to that by recalculating every row from the file alone.
 */
import type { Catalog } from '@/lib/pricing/catalog';
import type { Model } from '@/lib/pricing/types';
import { batchMultipliers, batchOffer } from '../../../packages/core/src/pricing/batch';
import { PRICING_SCOPE } from '@/config';
import { encodeScenario, type Scenario } from '@/lib/url/scenario';
import { effectivePricing, type ComparisonRow } from './cost';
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
  const assumptions = [...new Set(rows.flatMap((row) => row.breakdown.assumptions))];
  const warnings = [...new Set(rows.flatMap((row) => row.breakdown.warnings))];

  const preamble: unknown[][] = [
    ['PromptSpend estimate'],
    ['exported', now.toISOString()],
    ['open this estimate', `${pageUrl}?${encodeScenario(scenario)}`],
    ['prices last changed', catalog.pricesLastChanged() ?? 'none recorded'],
    ['sources last checked', catalog.sourcesLastChecked() ?? 'unknown'],
    ['scope', PRICING_SCOPE],
    ['turns per conversation', scenario.turns],
    ['conversations per day', scenario.conversationsPerDay],
    ['days per month', 30],
    ['monthly active users', scenario.monthlyActiveUsers],
    ['revenue per user per month', scenario.revenuePerUserPerMonth],
    ['cache-hit share assumed', `${Math.round(scenario.cachedInputShare * 100)}%`],
    ['reasoning-token multiplier', scenario.reasoningMultiplier],
    ['batch API', scenario.useBatchApi ? 'yes' : 'no'],
    ['rates', 'US dollars per 1M tokens, before any batch multiplier'],
    [
      'cost per year',
      'the next 12 months of 30 days: the promotional price through promotion_ends, the standard price after it',
    ],
    ...assumptions.map((text) => ['assumption', text]),
    ...warnings.map((text) => ['warning', text]),
    [],
  ];

  const batch = ({ pricing }: Model) =>
    scenario.useBatchApi && batchOffer(pricing).state === 'offered'
      ? batchMultipliers(pricing)
      : { rates: 1, cachedInput: 1 };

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
    ['input_per_1m', ({ model }) => effectivePricing(model.pricing, now).input],
    ['output_per_1m', ({ model }) => effectivePricing(model.pricing, now).output],
    ['cached_input_per_1m', ({ model }) => effectivePricing(model.pricing, now).cachedInput],
    ['cache_write_per_1m', ({ model }) => effectivePricing(model.pricing, now).cacheWrite],
    [
      'cache_storage_per_1m_token_hour',
      ({ model }) => effectivePricing(model.pricing, now).cacheStoragePerMillionTokenHour,
    ],
    ['standard_input_per_1m', ({ model }) => model.pricing.input],
    ['standard_output_per_1m', ({ model }) => model.pricing.output],
    [
      'promotion_ends',
      ({ model }) =>
        effectivePricing(model.pricing, now) === model.pricing ? undefined : model.pricing.intro?.until,
    ],
    ['batch_multiplier', ({ model }) => batch(model).rates],
    ['batch_cached_input_multiplier', ({ model }) => batch(model).cachedInput],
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
    ['long_context_cache_write_per_1m', ({ model }) => model.pricing.longContext?.cacheWrite],
    ['input_tokens_per_conversation', ({ breakdown }) => Math.round(breakdown.inputTokens)],
    ['output_tokens_per_conversation', ({ breakdown }) => Math.round(breakdown.outputTokens)],
    ['billed_output_tokens_per_conversation', ({ breakdown }) => breakdown.billedOutputTokens],
    ['peak_request_tokens', ({ breakdown }) => Math.round(breakdown.peakRequestTokens)],
    ['long_context_turns', ({ breakdown }) => breakdown.longContextTurns],
    ['cost_per_conversation', ({ scaled }) => scaled.perConversation.toFixed(6)],
    ['cost_per_month', ({ scaled }) => scaled.perMonth.toFixed(2)],
    ['cost_per_month_after_promotion', ({ yearAhead }) => yearAhead.promo?.perMonthAfter.toFixed(2)],
    ['cost_per_year', ({ scaled }) => scaled.perYear.toFixed(2)],
    ['cost_per_user', ({ scaled }) => scaled.costPerUser.toFixed(4)],
    ['margin', ({ scaled }) => scaled.margin?.toFixed(4)],
  ];

  return csvDocument([
    ...preamble,
    columns.map(([name]) => name),
    ...rows.map((row) => columns.map(([, read]) => read(row))),
  ]);
}
