import {
  SUGGESTED_CACHE_SHARE,
  priceModel,
  type ComparisonRow,
  type EngineOptions,
  type Model,
  type Scale,
  type ScaledCost,
  type Workload,
} from '@promptspend/core';
import { formatMoney, formatCount } from './format';

export type SavingsLeverKind = 'batch' | 'cache' | 'model' | 'output' | 'turns';

export interface SavingsLever {
  annualSavings: number;
  basis: string;
  caution: string;
  id: string;
  kind: SavingsLeverKind;
  monthlySavings: number;
  percentSavings: number;
  proposedModelId?: string;
  proposedValue?: number;
  title: string;
}

interface SavingsPlaybookInput {
  comparisonRows: readonly ComparisonRow[];
  model: Model;
  options: Partial<EngineOptions>;
  scale: Scale;
  workload: Workload;
}

export function buildSavingsPlaybook({
  comparisonRows,
  model,
  options,
  scale,
  workload,
}: SavingsPlaybookInput): SavingsLever[] {
  const now = priceScenario(model, workload, scale, options);
  const baseline = now.perMonth;
  if (baseline <= 0) return [];

  const levers: SavingsLever[] = [];
  const addLever = (
    lever: Omit<SavingsLever, 'annualSavings' | 'monthlySavings' | 'percentSavings'>,
    then: ScaledCost,
  ) => {
    const monthlySavings = baseline - then.perMonth;
    // Both must hold: a promotion can be cheaper this month and dearer over the year.
    const annualSavings = now.perYear - then.perYear;
    if (!Number.isFinite(monthlySavings) || monthlySavings < 0.01 || annualSavings <= 0) return;
    levers.push({
      ...lever,
      annualSavings,
      monthlySavings,
      percentSavings: Math.min(1, monthlySavings / baseline),
    });
  };

  const cheapestAlternative = comparisonRows.find(
    (row) =>
      row.model.id !== model.id && row.scaled.perMonth + 0.01 < baseline && row.scaled.perYear < now.perYear,
  );
  if (cheapestAlternative) {
    addLever(
      {
        basis: `${cheapestAlternative.model.displayName} prices the same modeled workload at ${formatCompactMoney(cheapestAlternative.scaled.perMonth)} per month.`,
        caution:
          'Price does not establish equivalent quality, latency, safety, context handling, or tool support. Validate the workload before switching.',
        id: `model-${cheapestAlternative.model.id}`,
        kind: 'model',
        proposedModelId: cheapestAlternative.model.id,
        title: `Evaluate ${cheapestAlternative.model.displayName}`,
      },
      cheapestAlternative.scaled,
    );
  }

  if (workload.outputTokens >= 50) {
    const proposed = Math.max(1, Math.round(workload.outputTokens * 0.8));
    const after = priceScenario(model, { ...workload, outputTokens: proposed }, scale, options);
    addLever(
      {
        basis: `Previews a 20% reduction from ${formatCount(workload.outputTokens)} to ${formatCount(proposed)} output tokens per turn.`,
        caution:
          'Use a representative response sample; aggressive length limits can reduce usefulness or omit required detail.',
        id: 'output-20',
        kind: 'output',
        proposedValue: proposed,
        title: 'Tighten response length by 20%',
      },
      after,
    );
  }

  if (workload.turns > 1) {
    const proposed = Math.max(1, Math.floor(workload.turns) - 1);
    const after = priceScenario(model, { ...workload, turns: proposed }, scale, options);
    addLever(
      {
        basis: `Previews ${proposed} turns instead of ${Math.floor(workload.turns)}; this also removes one layer of re-sent conversation history.`,
        caution:
          'Shorter sessions may require better routing, summarization, or handoff design rather than simply ending a useful conversation.',
        id: 'turns-minus-one',
        kind: 'turns',
        proposedValue: proposed,
        title: 'Remove one history-bearing turn',
      },
      after,
    );
  }

  const cachedShare = options.cachedInputShare ?? 0;
  if (cachedShare <= 0 && model.pricing.cachedInput !== undefined) {
    const after = priceScenario(model, workload, scale, {
      ...options,
      cachedInputShare: SUGGESTED_CACHE_SHARE,
    });
    addLever(
      {
        basis: `Previews a ${Math.round(SUGGESTED_CACHE_SHARE * 100)}% cache-hit share using this model's published cached-input rate and cache-write rate where available.`,
        caution:
          'Savings require a stable reusable prefix and actual provider cache hits; they are not guaranteed.',
        id: 'cache-suggested',
        kind: 'cache',
        proposedValue: SUGGESTED_CACHE_SHARE * 100,
        title: 'Prototype prompt caching',
      },
      after,
    );
  }

  if (!options.useBatchApi && model.pricing.batchDiscount !== undefined) {
    const after = priceScenario(model, workload, scale, { ...options, useBatchApi: true });
    addLever(
      {
        basis: `Uses the provider's published ${Math.round((1 - model.pricing.batchDiscount) * 100)}% batch discount for this model.`,
        caution:
          'Batch processing is suitable only when the workload can tolerate asynchronous completion and provider-specific limits.',
        id: 'batch-api',
        kind: 'batch',
        title: 'Move eligible work to batch',
      },
      after,
    );
  }

  return levers
    .sort((left, right) => right.monthlySavings - left.monthlySavings || left.id.localeCompare(right.id))
    .slice(0, 5);
}

function priceScenario(
  model: Model,
  workload: Workload,
  scale: Scale,
  options: Partial<EngineOptions>,
): ScaledCost {
  return priceModel(model, workload, scale, options).scaled;
}

function formatCompactMoney(value: number): string {
  return formatMoney(value);
}
