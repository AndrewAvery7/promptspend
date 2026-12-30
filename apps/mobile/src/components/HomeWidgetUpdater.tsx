import { useEffect, useMemo, useState } from 'react';

import type { PriceHistory } from '@promptspend/core/pricing/history';

import { hasHomeWidgets, showOnHomeWidgets } from '../../modules/home-widget';
import { loadPriceHistory } from '@/data/priceHistory';
import { homeWidgetData } from '@/lib/homeWidget';
import { useLaunchState } from '@/state/useLaunchState';
import { pricingDate } from '@/state/useScenarioPricing';

/** Hands the home-screen widgets the newest saved estimate and the watched prices. Draws nothing. */
export function HomeWidgetUpdater() {
  return hasHomeWidgets ? <Updater /> : null;
}

function Updater() {
  const { catalogResult, favorites, hydrated, persistenceBlocked, pricingDay, savedScenarios } =
    useLaunchState();
  const catalog = catalogResult?.catalog;
  const [history, setHistory] = useState<PriceHistory | null>(null);
  const watching = favorites.length > 0;
  useEffect(() => {
    if (!watching) return;
    let current = true;
    // Without the history the prices still show, only without their arrows.
    loadPriceHistory().then(
      (loaded) => current && setHistory(loaded),
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [pricingDay, watching]);
  // Storage that cannot be read must not empty a widget that is already right.
  const ready = hydrated && !persistenceBlocked;
  const data = useMemo(
    () =>
      ready && catalog
        ? JSON.stringify(
            homeWidgetData({ asOf: pricingDate(pricingDay), catalog, favorites, history, savedScenarios }),
          )
        : null,
    [catalog, favorites, history, pricingDay, ready, savedScenarios],
  );
  useEffect(() => {
    if (data) showOnHomeWidgets(data);
  }, [data]);
  return null;
}
