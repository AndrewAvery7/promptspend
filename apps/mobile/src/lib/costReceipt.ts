import {
  buildComparisonShareText,
  buildEstimateShareText,
  effectivePricing,
  formatCount,
  formatGap,
  formatMoney,
  type Catalog,
  type ComparisonRow,
} from '@promptspend/core';

import { formatPastDay } from '@/lib/format';
import type { PromptFieldKey } from '@/lib/promptInput';

export interface CostReceiptInput {
  batchEnabled: boolean;
  cacheShare: number;
  catalog: Catalog;
  /** The cheapest of the compared models and how many there were, for a card about one model. */
  cheapest?: { of: number; row: ComparisonRow };
  conversationsPerDay: number;
  outputTokens: number;
  pastedFields: readonly PromptFieldKey[];
  pricingAsOf: Date;
  reasoningMultiplier: number;
  rows: readonly ComparisonRow[];
  systemTokens: number;
  turns: number;
  userTokens: number;
}

export interface CostReceiptRow {
  deltaLabel: string | null;
  isLowest: boolean;
  /** Of the most expensive model's monthly cost, 0 to 1: how long its bar is. */
  length: number;
  modelName: string;
  monthly: string;
  perConversation: string;
  providerName: string;
  promotional: boolean;
  yearly: string;
}

export interface CostReceiptData {
  assumptionLines: string[];
  freshnessLabel: string;
  headline: string;
  isComparison: boolean;
  privacyLine: string;
  rows: CostReceiptRow[];
  savingsLabel: string | null;
  shareText: string;
  /** For one model: what the month's cost is made of, and what else it could cost. */
  single: {
    alternative: string | null;
    input: string;
    inputShare: number;
    output: string;
    year: string;
  } | null;
  title: string;
}

/**
 * Produces the complete share artifact from derived values only. Raw prompt text
 * is deliberately absent from this function's input contract.
 */
export function buildCostReceiptData(input: CostReceiptInput): CostReceiptData | null {
  const rows = [...input.rows].sort(
    (left, right) =>
      left.scaled.perMonth - right.scaled.perMonth || left.model.id.localeCompare(right.model.id),
  );
  const lowest = rows[0];
  if (!lowest) return null;

  const highest = rows.at(-1) ?? lowest;
  const isComparison = rows.length > 1;
  const lastVerified = rows
    .map((row) => row.model.provenance.lastVerified)
    .sort()
    .at(-1);
  const receiptRows = rows.map((row, index): CostReceiptRow => ({
    deltaLabel: index === 0 ? null : `+${formatGap(row.scaled.perMonth, lowest.scaled.perMonth)}`,
    isLowest: index === 0,
    length: highest.scaled.perMonth > 0 ? row.scaled.perMonth / highest.scaled.perMonth : 0,
    modelName: row.model.displayName,
    monthly: formatMoney(row.scaled.perMonth),
    perConversation: `${formatMoney(row.breakdown.total)} a conversation`,
    providerName: input.catalog.providerName(row.model),
    promotional: effectivePricing(row.model.pricing, input.pricingAsOf) !== row.model.pricing,
    yearly: `${formatMoney(row.scaled.perYear)} a year`,
  }));

  const assumptionLines = [
    isComparison && input.pastedFields.length > 0
      ? 'Pasted text was counted for each model on its own'
      : `${formatCount(input.systemTokens + input.userTokens)} tokens in, ${formatCount(input.outputTokens)} out`,
    `${formatCount(input.turns)} ${input.turns === 1 ? 'turn' : 'turns'} · ${formatCount(input.conversationsPerDay)} conversations a day`,
  ];
  if (input.cacheShare > 0)
    assumptionLines.push(`${Math.round(input.cacheShare * 100)}% prompt-cache hit share`);
  if (input.batchEnabled) assumptionLines.push('Published batch pricing applied where available');
  if (input.reasoningMultiplier !== 1)
    assumptionLines.push(`${input.reasoningMultiplier.toFixed(1)}× reasoning-token multiplier`);
  const promotionalAssumptions = [
    ...new Set(
      rows.flatMap((row) =>
        row.breakdown.assumptions.filter((line) => line.includes('Promotional pricing applied')),
      ),
    ),
  ];
  assumptionLines.push(...promotionalAssumptions);

  const checked = input.catalog.sourcesLastChecked() ?? lastVerified;
  const freshnessLabel = checked
    ? `Prices checked ${formatPastDay(checked)}`
    : 'Price check date unavailable';
  const perMonth = (cost: number) =>
    formatMoney(lowest.breakdown.total > 0 ? (cost / lowest.breakdown.total) * lowest.scaled.perMonth : 0);
  const inputCost = lowest.breakdown.inputCost + lowest.breakdown.cacheWriteCost;
  const { cheapest } = input;

  return {
    assumptionLines,
    freshnessLabel,
    headline: isComparison
      ? `${formatMoney(lowest.scaled.perMonth)} a month`
      : formatMoney(lowest.scaled.perMonth),
    isComparison,
    privacyLine:
      input.pastedFields.length > 0
        ? 'The pasted text stayed on-device. Only its counts are on this card.'
        : 'Made from counts and settings. No prompt text is on this card.',
    rows: receiptRows,
    savingsLabel:
      isComparison && highest.scaled.perMonth > lowest.scaled.perMonth
        ? `${formatGap(highest.scaled.perYear, lowest.scaled.perYear)} a year between the cheapest and the most expensive`
        : null,
    shareText: isComparison
      ? `${buildComparisonShareText(rows)}\r\n• ${freshnessLabel}`
      : buildEstimateShareText({
          breakdown: lowest.breakdown,
          model: lowest.model,
          scaled: lowest.scaled,
        }),
    single: isComparison
      ? null
      : {
          alternative:
            cheapest && cheapest.row.model.id !== lowest.model.id && cheapest.of > 1
              ? `Same work on the cheapest of ${cheapest.of}, ${cheapest.row.model.displayName}: ${formatMoney(cheapest.row.scaled.perMonth)}`
              : null,
          input: perMonth(inputCost),
          inputShare: lowest.breakdown.total > 0 ? inputCost / lowest.breakdown.total : 0,
          output: perMonth(lowest.breakdown.outputCost),
          year: `${formatMoney(lowest.scaled.perYear)} a year`,
        },
    title: isComparison ? `${lowest.model.displayName} is cheapest` : lowest.model.displayName,
  };
}

export function costReceiptAccessibilityLabel(receipt: CostReceiptData): string {
  const rows = receipt.rows
    .map((row) => `${row.modelName}, ${row.monthly} a month, ${row.perConversation}, ${row.yearly}`)
    .join('. ');
  return `PromptSpend ${receipt.title}. ${receipt.headline}. ${rows}. ${receipt.freshnessLabel}. ${receipt.privacyLine}`;
}
