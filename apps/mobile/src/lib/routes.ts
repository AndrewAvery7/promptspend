import type { Href } from 'expo-router';

// Expo regenerates the concrete typed-route union during bundling. These
// constants keep source checks stable before that generated file is refreshed.
export const APP_ROUTES = {
  compare: '/compare' as Href,
  data: '/data' as Href,
  estimate: '/estimate' as Href,
  home: '/home' as Href,
  images: '/images' as Href,
  learn: '/learn' as Href,
  receipt: '/receipt' as Href,
  video: '/video' as Href,
} as const;

export function helpHref(entryId: string): Href {
  return `${String(APP_ROUTES.learn)}?help=${encodeURIComponent(entryId)}` as Href;
}

/** Home with every saved scenario listed, for choosing what to remove. */
export function savedScenariosHref(): Href {
  return `${String(APP_ROUTES.home)}?saved=all` as Href;
}

/** Estimate, at its list of ways to cut the cost. */
export function waysToSaveHref(): Href {
  return `${String(APP_ROUTES.estimate)}?ways=1` as Href;
}

/** The settings pages share the Prices tab's address. */
export type SettingsView = 'alerts' | 'checks' | 'developers' | 'privacy' | 'settings';

export function settingsHref(view: SettingsView = 'settings'): Href {
  return `${String(APP_ROUTES.data)}?view=${view}` as Href;
}

/** Compare, asking which model each of these replaces if it is not there already. */
export function swapModelHref(...modelIds: string[]): Href {
  return `${String(APP_ROUTES.compare)}?swap=${encodeURIComponent(modelIds.join(','))}` as Href;
}

/** Images or Video, opened from the Prices tab rather than from Estimate. */
export function pricesSectionHref(section: 'images' | 'video'): Href {
  return `${String(APP_ROUTES[section])}?from=prices` as Href;
}

const fromPrices = (from: 'estimate' | 'prices') => (from === 'prices' ? '&from=prices' : '');

/** One image model's page inside the Images section. */
export function imageModelHref(modelId: string, from: 'estimate' | 'prices' = 'estimate'): Href {
  return `${String(APP_ROUTES.images)}?model=${encodeURIComponent(modelId)}${fromPrices(from)}` as Href;
}

/** One video model's page inside the Video section. */
export function videoModelHref(modelId: string, from: 'estimate' | 'prices' = 'estimate'): Href {
  return `${String(APP_ROUTES.video)}?model=${encodeURIComponent(modelId)}${fromPrices(from)}` as Href;
}

/** Where a help answer's button leads: a tab, or a page behind the gear on Home. */
export function helpDestinationHref(
  destination: 'compare' | 'data' | 'estimate' | 'home' | 'learn' | 'receipt' | SettingsView,
): Href {
  switch (destination) {
    case 'compare':
    case 'data':
    case 'estimate':
    case 'home':
    case 'learn':
    case 'receipt':
      return APP_ROUTES[destination];
    default:
      return settingsHref(destination);
  }
}
