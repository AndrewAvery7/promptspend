import {
  DEFAULT_SCENARIO,
  effectivePricing,
  shareUrl,
  type Catalog,
  type ComparisonRow,
} from '@promptspend/core';
import { hasExactTokenizer } from '@promptspend/core/tokenize/exact';

import { PLAIN_ASSUMPTIONS, assumptionWords, type CostAssumptions } from '@/lib/costAssumptions';
import type { PromptFieldKey } from '@/lib/promptInput';

export interface ScenarioFacts {
  assumptions?: CostAssumptions;
  batchEnabled: boolean;
  cacheShare: number;
  catalog: Catalog;
  conversationsPerDay: number;
  monthlyActiveUsers: number;
  modelIds: readonly string[];
  outputTokens: number;
  pastedFields: readonly PromptFieldKey[];
  /** Every pasted text has an exact count for OpenAI models. */
  pastedTextCounted?: boolean;
  pricingAsOf: Date;
  reasoningMultiplier: number;
  revenuePerUserPerMonth: number;
  rows: readonly ComparisonRow[];
  systemTokens: number;
  turns: number;
  userTokens: number;
}

export function buildScenarioUrl(props: ScenarioFacts): string {
  return shareUrl({
    ...DEFAULT_SCENARIO,
    ...props.assumptions,
    cachedInputShare: props.cacheShare,
    conversationsPerDay: props.conversationsPerDay,
    modelIds: [...props.modelIds].slice(0, 4),
    monthlyActiveUsers: props.monthlyActiveUsers,
    outputTokens: props.outputTokens,
    pastedFields: [...props.pastedFields],
    reasoningMultiplier: props.reasoningMultiplier,
    revenuePerUserPerMonth: props.revenuePerUserPerMonth,
    systemTokens: props.systemTokens,
    turns: props.turns,
    useBatchApi: props.batchEnabled,
    userTokens: props.userTokens,
  });
}

export function csvForRows(props: ScenarioFacts): string {
  const counted = props.pastedFields.length > 0 && props.pastedTextCounted;
  const assumptions = [...new Set(props.rows.flatMap((row) => row.breakdown.assumptions))];
  const warnings = [...new Set(props.rows.flatMap((row) => row.breakdown.warnings))];
  const notIncluded = [...new Set(props.rows.flatMap((row) => row.breakdown.notIncluded))];
  const rows: unknown[][] = [
    ['PromptSpend estimate'],
    ['exported', new Date().toISOString()],
    ['prices last changed', props.catalog.pricesLastChanged() ?? 'none recorded'],
    ['sources last checked', props.catalog.sourcesLastChecked() ?? 'unknown'],
    [
      'scope',
      'Standard-tier global list prices in USD; regional premiums, priority tiers, tool fees, and negotiated discounts are excluded.',
    ],
    [
      'settings',
      assumptionWords({
        assumptions: props.assumptions ?? PLAIN_ASSUMPTIONS,
        batchEnabled: props.batchEnabled,
        cacheEnabled: props.cacheShare > 0,
        cacheSharePercent: props.cacheShare * 100,
        reasoningMultiplier: props.reasoningMultiplier,
      }),
    ],
    ...assumptions.map((text) => ['assumption', text]),
    ...warnings.map((text) => ['warning', text]),
    ...notIncluded.map((text) => ['not included', text]),
    [],
    [
      'model',
      'model_id',
      'provider',
      'status',
      'source',
      'last_verified',
      'vendor_url',
      'flagged_for_review',
      'tokenizer',
      'input_per_1m',
      'output_per_1m',
      'cached_input_per_1m',
      'cache_write_per_1m',
      'cache_storage_per_1m_token_hour',
      'input_tokens_per_conversation',
      'output_tokens_per_conversation',
      'peak_request_tokens',
      'long_context_turns',
      'cost_per_conversation',
      'cost_per_month',
      'cost_per_year',
      'cost_per_user',
      'margin',
    ],
    ...props.rows.map(({ breakdown, model, scaled }) => {
      const pricing = effectivePricing(model.pricing, props.pricingAsOf);
      return [
        model.displayName,
        model.id,
        props.catalog.providerName(model),
        model.status,
        model.provenance.source,
        model.provenance.lastVerified,
        model.provenance.verifiedUrl ?? props.catalog.provider(model)?.pricingUrl ?? '',
        model.provenance.needsReview ? 'yes' : 'no',
        model.tokenizer.kind === 'tiktoken'
          ? `${counted && hasExactTokenizer(model.tokenizer) ? 'exact' : 'estimated'}:${model.tokenizer.encoding}`
          : 'estimated:ratio',
        pricing.input,
        pricing.output,
        pricing.cachedInput ?? '',
        pricing.cacheWrite ?? '',
        pricing.cacheStoragePerMillionTokenHour ?? '',
        Math.round(breakdown.inputTokens),
        Math.round(breakdown.outputTokens),
        Math.round(breakdown.peakRequestTokens),
        breakdown.longContextTurns,
        scaled.perConversation.toFixed(6),
        scaled.perMonth.toFixed(2),
        scaled.perYear.toFixed(2),
        scaled.costPerUser.toFixed(4),
        scaled.margin === null ? '' : scaled.margin.toFixed(4),
      ];
    }),
  ];
  return `${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

function csvCell(value: unknown): string {
  const text = String(value ?? '');
  // Spreadsheet apps can execute cells that begin with formula sigils even
  // when the CSV field is quoted. Prefix untrusted catalog text with a single
  // quote so exported evidence remains inert when opened in Excel or Sheets.
  const safeText = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(safeText) ? `"${safeText.replaceAll('"', '""')}"` : safeText;
}
