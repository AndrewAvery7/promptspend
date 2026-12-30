import { useCallback, useDeferredValue, useMemo } from 'react';

import {
  priceModel,
  rankRows,
  type ComparisonRow,
  type EngineOptions,
  type Model,
  type Scale,
} from '@promptspend/core';

import type { CostAssumptions } from '@/lib/costAssumptions';
import { workloadForModel, type PromptInputState } from '@/lib/promptInput';
import { buildSavingsPlaybook, type SavingsLever } from '@/lib/savingsPlaybook';
import {
  DEFAULT_MODEL_ID,
  useLaunchState,
  type SavedScenario,
  type WorkloadState,
} from '@/state/useLaunchState';

/** Midday, so the calendar day is the same wherever it is read. */
export function pricingDate(day: string): Date {
  return new Date(`${day}T12:00:00Z`);
}

export interface PricedScenario {
  assumptions?: CostAssumptions;
  batchEnabled: boolean;
  cacheEnabled: boolean;
  cacheSharePercent: number;
  reasoningMultiplier: number;
  workload: WorkloadState;
}

export function scenarioScale({ assumptions, workload }: PricedScenario): Scale {
  return {
    conversationsPerDay: workload.conversationsPerDay,
    daysPerMonth: assumptions?.daysPerMonth,
    monthlyActiveUsers: workload.monthlyActiveUsers,
    revenuePerUserPerMonth: workload.revenuePerUserPerMonth,
  };
}

/** The one place the app turns its settings into the shared engine's options. */
export function scenarioOptions(scenario: PricedScenario, asOf: Date): Partial<EngineOptions> {
  return {
    ...scenario.assumptions,
    asOf,
    cachedInputShare: scenario.cacheEnabled ? scenario.cacheSharePercent / 100 : 0,
    reasoningMultiplier: scenario.reasoningMultiplier,
    useBatchApi: scenario.batchEnabled,
  };
}

export type PricedModel = ReturnType<typeof priceModel>;

/** What one model costs for a scenario: Home, Estimate, Compare, the pickers and saved rows all ask here. */
export function priceScenario(
  model: Model,
  scenario: PricedScenario,
  asOf: Date,
  inputs?: PromptInputState,
): PricedModel {
  const { workload } = scenario;
  return priceModel(
    model,
    inputs ? workloadForModel(model, inputs, workload) : workload,
    scenarioScale(scenario),
    scenarioOptions(scenario, asOf),
  );
}

/** The chosen model, or a stand-in while the chosen one is no longer sold. */
function chooseModel(models: readonly Model[], selectedId: string): Model | null {
  return (
    models.find((model) => model.id === selectedId) ??
    models.find((model) => model.id === DEFAULT_MODEL_ID) ??
    models[0] ??
    null
  );
}

export function useScenarioPricing() {
  const launch = useLaunchState();
  const {
    assumptions,
    batchEnabled,
    cacheEnabled,
    cacheSharePercent,
    comparisonIds,
    promptInputs,
    reasoningMultiplier,
    selectedId,
    workload,
  } = launch;
  const catalog = launch.catalogResult?.catalog ?? null;
  const asOf = useMemo(() => pricingDate(launch.pricingDay), [launch.pricingDay]);
  const latest = useMemo(
    () => ({
      promptInputs,
      scenario: { assumptions, batchEnabled, cacheEnabled, cacheSharePercent, reasoningMultiplier, workload },
    }),
    [assumptions, batchEnabled, cacheEnabled, cacheSharePercent, promptInputs, reasoningMultiplier, workload],
  );
  // Counting a long paste must not hold up the keys being typed.
  const settled = useDeferredValue(latest);

  const priceOf = useCallback(
    (model: Model, on: Date = asOf) => priceScenario(model, settled.scenario, on, settled.promptInputs),
    [asOf, settled],
  );
  const selectedModel = useMemo(
    () => (catalog ? chooseModel(catalog.selectableModels, selectedId) : null),
    [catalog, selectedId],
  );
  const selected = useMemo(() => selectedModel && priceOf(selectedModel), [priceOf, selectedModel]);
  const rows = useMemo<ComparisonRow[]>(
    () =>
      catalog
        ? rankRows(comparisonIds.flatMap((id) => catalog.get(id) ?? []).map((model) => priceOf(model)))
        : [],
    [catalog, comparisonIds, priceOf],
  );
  return { asOf, catalog, priceOf, rows, selected, selectedModel, settled, settling: settled !== latest };
}

/** The ways to pay less for the estimate on screen. Home and Estimate show the same list. */
export function useSavings(pricing: ReturnType<typeof useScenarioPricing>): SavingsLever[] {
  const { asOf, catalog, priceOf, rows, selected, settled } = pricing;
  return useMemo(
    () =>
      catalog && selected
        ? buildSavingsPlaybook({
            catalog,
            compared: rows,
            current: selected,
            options: scenarioOptions(settled.scenario, asOf),
            priceOf,
            scale: scenarioScale(settled.scenario),
            workload: workloadForModel(selected.model, settled.promptInputs, settled.scenario.workload),
          })
        : [],
    [asOf, catalog, priceOf, rows, selected, settled],
  );
}

export function savedScenarioCost(scenario: SavedScenario, model: Model, asOf: Date): number {
  return priceScenario(model, scenario, asOf).scaled.perMonth;
}
