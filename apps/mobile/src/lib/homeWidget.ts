import { modelSlug, type Catalog } from '@promptspend/core';
import { modelHistory, type PriceHistory, type RateChange } from '@promptspend/core/pricing/history';

import { formatDay, formatMoney, formatRateColumn } from '@/lib/format';
import { ratesLine } from '@/lib/pricingDisplay';
import type { SavedScenario } from '@/state/useLaunchState';
import { savedScenarioCost } from '@/state/useScenarioPricing';

/** Rows the wide widget has room for. */
const WATCHED = 3;
const CHANGE_DAYS = 7;
const DAY = 86_400_000;

/**
 * Everything the home-screen widgets draw, already in words. They keep it on
 * the phone and never go online themselves. The saved estimate's name is the
 * only thing in it that a person typed.
 */
export interface HomeWidgetData {
  /** The day the prices were checked, so "Checked today" stops being said the day after. */
  checkedOn: string;
  checkedDay: string;
  saved: { name: string; cost: string; model: string; opens: string } | null;
  watching: { name: string; price: string; change: string; cheaper: boolean; opens: string }[];
}

export function savedEstimateLink(id: string): string {
  return `promptspend://home?estimate=${encodeURIComponent(id)}`;
}

/** The newest price change of the last seven days; a correction to our own record is not one. */
function recentChange(history: PriceHistory | null, modelId: string, asOf: Date): RateChange | undefined {
  if (!history) return undefined;
  const since = new Date(asOf.getTime() - CHANGE_DAYS * DAY).toISOString().slice(0, 10);
  return modelHistory(history, modelId)
    .changes.filter(
      ({ date, field, from, kind, to }) =>
        kind === 'price' &&
        date > since &&
        (field === 'input' || field === 'output') &&
        from !== '' &&
        Number.isFinite(Number(from)) &&
        Number.isFinite(Number(to)) &&
        Number(from) !== Number(to),
    )
    .at(-1);
}

export function homeWidgetData({
  asOf,
  catalog,
  favorites,
  history,
  savedScenarios,
}: {
  asOf: Date;
  catalog: Catalog;
  favorites: readonly string[];
  history: PriceHistory | null;
  savedScenarios: readonly SavedScenario[];
}): HomeWidgetData {
  const checkedOn = catalog.freshness(asOf).checkedOn ?? '';
  const newest = savedScenarios.find((scenario) => catalog.get(scenario.selectedId));
  const model = newest && catalog.get(newest.selectedId);
  return {
    checkedOn,
    checkedDay: checkedOn && formatDay(checkedOn),
    saved:
      newest && model
        ? {
            name: newest.name,
            cost: formatMoney(savedScenarioCost(newest, model, asOf)),
            model: model.displayName,
            opens: savedEstimateLink(newest.id),
          }
        : null,
    watching: favorites
      .flatMap((id) => catalog.get(id) ?? [])
      .slice(0, WATCHED)
      .map((watched) => {
        const change = recentChange(history, watched.id, asOf);
        const step = change ? Number(change.to) - Number(change.from) : 0;
        return {
          name: watched.displayName,
          price: ratesLine(watched, asOf),
          change: step === 0 ? '' : `${step < 0 ? '↓' : '↑'} ${formatRateColumn(Math.abs(step))}`,
          cheaper: step < 0,
          opens: `promptspend://compare?details=${modelSlug(watched.id)}`,
        };
      }),
  };
}
