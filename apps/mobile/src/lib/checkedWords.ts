import type { Catalog } from '@promptspend/core';

import { formatDay } from '@/lib/format';

/** "checked today", or the day, or that nobody can say. */
export function checkedWords(catalog: Catalog, now: Date = new Date()): string {
  const { ageDays, checkedOn } = catalog.freshness(now);
  if (!checkedOn) return 'last check unknown';
  return ageDays === 0 ? 'checked today' : `last checked ${formatDay(checkedOn)}`;
}

/** "Prices for 221 models from 24 companies, checked today." */
export function pricesSentence(catalog: Catalog, now: Date = new Date()): string {
  return `Prices for ${catalog.primaryModels.length} models from ${catalog.providers.length} companies, ${checkedWords(catalog, now)}.`;
}
