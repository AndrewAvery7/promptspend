import { Catalog } from '../pricing/catalog';
import { MAX_MODELS, type Scenario } from '../url/scenario';

/**
 * The models a first visit starts with, and the scale a scenario is priced at.
 *
 * Out of `useEstimator` so the home page's worked example can use the very same
 * two rules when the build draws it, under plain Node: the example and the
 * calculator below it then always show the same models and the same bills.
 */

/** Whether `id` names a model a person may add: in the catalog and still sold. */
export function isSelectableId(catalog: Catalog, id: string): boolean {
  const model = catalog.get(id);
  return model !== undefined && Catalog.isSelectable(model);
}

/** Pick sensible starting models: a frontier one, a mid-tier one, two budget ones. */
export function defaultSelection(catalog: Catalog): string[] {
  // Filtered by `isSelectableId`, not mere presence: a preferred model the
  // vendor has since retired stays in the catalog as a record, and must not
  // become the first thing a new visitor is shown pricing.
  const preferred = ['claude-sonnet-5', 'gpt-5.4', 'deepseek-deepseek-v4-flash', 'moonshot-kimi-k2.6'];
  const found = preferred.filter((id) => isSelectableId(catalog, id));
  if (found.length >= 2) return found.slice(0, MAX_MODELS);

  const sorted = [...catalog.selectableModels].sort((a, b) => a.pricing.output - b.pricing.output);
  const cheap = sorted.slice(0, 2).map((m) => m.id);
  const dear = sorted.slice(-2).map((m) => m.id);
  return [...new Set([...dear, ...cheap])].slice(0, MAX_MODELS);
}

export function scenarioScale(scenario: Scenario) {
  return {
    conversationsPerDay: scenario.conversationsPerDay,
    monthlyActiveUsers: scenario.monthlyActiveUsers,
    revenuePerUserPerMonth: scenario.revenuePerUserPerMonth,
  };
}
