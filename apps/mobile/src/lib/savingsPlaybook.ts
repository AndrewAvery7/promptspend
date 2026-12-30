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
        basis: `The same work costs ${formatCompactMoney(cheapestAlternative.scaled.perMonth)} a month on ${cheapestAlternative.model.displayName}.`,
        caution: 'Cheaper models can be weaker. Try your own prompts before switching.',
        id: `model-${cheapestAlternative.model.id}`,
        kind: 'model',
        proposedModelId: cheapestAlternative.model.id,
        title: `Switch to ${cheapestAlternative.model.displayName}`,
      },
      cheapestAlternative.scaled,
    );
  }

  if (workload.outputTokens >= 50) {
    const proposed = Math.max(1, Math.round(workload.outputTokens * 0.8));
    const after = priceScenario(model, { ...workload, outputTokens: proposed }, scale, options);
    addLever(
      {
        basis: `Each answer goes from ${formatCount(workload.outputTokens)} to ${formatCount(proposed)} tokens.`,
        caution: 'Read a few real answers first. One that is too short can leave out what people need.',
        id: 'output-20',
        kind: 'output',
        proposedValue: proposed,
        title: 'Make answers 20% shorter',
      },
      after,
    );
  }

  if (workload.turns > 1) {
    const proposed = Math.max(1, Math.floor(workload.turns) - 1);
    const after = priceScenario(model, { ...workload, turns: proposed }, scale, options);
    addLever(
      {
        basis: `${proposed} ${proposed === 1 ? 'turn' : 'turns'} instead of ${Math.floor(workload.turns)}. Every turn sends the earlier ones again, so the last one costs the most.`,
        caution: 'Get people to their answer sooner. Do not cut a useful conversation off.',
        id: 'turns-minus-one',
        kind: 'turns',
        proposedValue: proposed,
        title: 'Save one turn in each conversation',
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
        basis: `Counts ${Math.round(SUGGESTED_CACHE_SHARE * 100)}% of your input at the lower cached price, and what this model charges to save it.`,
        caution:
          'Works only when the start of each request stays the same and the next one comes within minutes.',
        id: 'cache-suggested',
        kind: 'cache',
        proposedValue: SUGGESTED_CACHE_SHARE * 100,
        title: 'Turn on prompt caching',
      },
      after,
    );
  }

  if (!options.useBatchApi && model.pricing.batchDiscount !== undefined) {
    const after = priceScenario(model, workload, scale, { ...options, useBatchApi: true });
    addLever(
      {
        basis: `This model costs ${Math.round((1 - model.pricing.batchDiscount) * 100)}% less for work that can wait.`,
        caution: 'The answers come back later, often within a day, so it does not suit a live chat.',
        id: 'batch-api',
        kind: 'batch',
        title: 'Use batch for work that can wait',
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
