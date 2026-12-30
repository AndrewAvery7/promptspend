import {
  priceModel,
  printedGap,
  specialtyInfo,
  type Catalog,
  type ComparisonRow,
  type EngineOptions,
  type Model,
  type Scale,
  type Workload,
} from '@promptspend/core';

import { formatCount, formatMoney } from './format';

export type SavingsLeverKind = 'batch' | 'cache' | 'model' | 'output' | 'turns';

type Priced = ReturnType<typeof priceModel>;

export interface SavingsLever {
  annualSavings: number;
  /** What to check before doing it. */
  caution: string;
  /** What changes, in one line. */
  detail: string;
  id: string;
  kind: SavingsLeverKind;
  /** The gap between the two bills as printed, so it adds up on screen. */
  monthlySavings: number;
  percentSavings: number;
  proposedModelId?: string;
  proposedValue?: number;
  title: string;
}

interface SavingsPlaybookInput {
  catalog: Catalog;
  /** The compared models, cheapest first. */
  compared: readonly ComparisonRow[];
  current: Priced;
  options: Partial<EngineOptions>;
  priceOf: (model: Model) => Priced;
  scale: Scale;
  /** As counted for the current model. */
  workload: Workload;
}

/** Said wherever a cheaper model is offered: price is not quality. */
export const QUALITY_CAUTION = 'Cheaper models can be weaker. Try your own prompts before switching.';

/**
 * Every way to pay less, biggest saving first. Home and Estimate both read
 * this one list, so "the most you could save" is the same amount on each.
 */
export function buildSavingsPlaybook({
  catalog,
  compared,
  current,
  options,
  priceOf,
  scale,
  workload,
}: SavingsPlaybookInput): SavingsLever[] {
  const { model } = current;
  const now = current.scaled;
  if (now.perMonth <= 0) return [];

  // Both must hold: an intro price can be cheaper this month and dearer over the year.
  const less = ({ scaled }: Pick<Priced, 'scaled'>) =>
    now.perMonth - scaled.perMonth >= 0.01 && scaled.perYear < now.perYear;
  const levers: SavingsLever[] = [];
  const add = (
    lever: Omit<SavingsLever, 'annualSavings' | 'monthlySavings' | 'percentSavings'>,
    then: Priced,
  ) => {
    if (!less(then)) return;
    levers.push({
      ...lever,
      annualSavings: printedGap(now.perYear, then.scaled.perYear),
      monthlySavings: printedGap(now.perMonth, then.scaled.perMonth),
      percentSavings: Math.min(1, 1 - then.scaled.perMonth / now.perMonth),
    });
  };
  const addModel = (row: Priced, why: string) =>
    add(
      {
        caution: QUALITY_CAUTION,
        detail: `${why} The same work costs ${formatMoney(row.scaled.perMonth)} a month.`,
        id: `model-${row.model.id}`,
        kind: 'model',
        proposedModelId: row.model.id,
        title: `Switch to ${row.model.displayName}`,
      },
      row,
    );

  // One that warns, for example about too small a context, cannot do the same work.
  const able = (row: Priced) => row.model.id !== model.id && less(row) && row.breakdown.warnings.length === 0;
  const sibling = catalog.selectableModels
    .filter(
      (candidate) => candidate.providerId === model.providerId && specialtyInfo(candidate) === undefined,
    )
    .map((candidate) => priceOf(candidate))
    .filter(able)
    .sort((left, right) => left.scaled.perMonth - right.scaled.perMonth)[0];
  const rival = compared.find(able);
  if (sibling) addModel(sibling, `Also from ${catalog.providerName(model)}.`);
  if (rival && rival.model.id !== sibling?.model.id) {
    addModel(
      rival,
      `${rival.isCheapest ? 'Cheapest' : 'One'} of the ${compared.length} models you compared.`,
    );
  }

  if (workload.outputTokens >= 50) {
    const proposed = Math.max(1, Math.round(workload.outputTokens * 0.8));
    add(
      {
        caution: 'Check that nothing important is cut.',
        detail: `Each answer goes from ${formatCount(workload.outputTokens)} to ${formatCount(proposed)} tokens.`,
        id: 'output-20',
        kind: 'output',
        proposedValue: proposed,
        title: 'Answers 20% shorter',
      },
      priceModel(model, { ...workload, outputTokens: proposed }, scale, options),
    );
  }

  if (workload.turns > 1) {
    const turns = Math.floor(workload.turns);
    const proposed = turns - 1;
    add(
      {
        caution: 'Only if people still get their answer.',
        detail: `${proposed} ${proposed === 1 ? 'turn' : 'turns'} instead of ${turns}, so less is sent again.`,
        id: 'turns-minus-one',
        kind: 'turns',
        proposedValue: proposed,
        title: 'One fewer back-and-forth',
      },
      priceModel(model, { ...workload, turns: proposed }, scale, options),
    );
  }

  const caching = (options.cachedInputShare ?? 0) > 0 || (options.cacheReuse ?? 'none') !== 'none';
  if (!caching && workload.turns > 1 && model.pricing.cachedInput !== undefined) {
    add(
      {
        caution:
          'Only works if the next turn comes within minutes and each request starts with the same text.',
        detail:
          'Each turn reads the earlier ones at the lower cached price, after paying what this model charges to save them.',
        id: 'cache-history',
        kind: 'cache',
        title: 'Reuse the conversation so far',
      },
      priceModel(model, workload, scale, { ...options, cacheReuse: 'history' }),
    );
  }

  if (!options.useBatchApi && model.pricing.batchDiscount !== undefined) {
    add(
      {
        caution: 'Not for live chat.',
        detail: `${Math.round((1 - model.pricing.batchDiscount) * 100)}% off, but answers arrive later, often within a day.`,
        id: 'batch-api',
        kind: 'batch',
        title: 'Send work in batches',
      },
      priceModel(model, workload, scale, { ...options, useBatchApi: true }),
    );
  }

  return levers.sort(
    (left, right) => right.monthlySavings - left.monthlySavings || left.id.localeCompare(right.id),
  );
}
