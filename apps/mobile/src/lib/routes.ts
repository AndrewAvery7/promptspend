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

/** The settings pages share the Prices tab's address. */
export type SettingsView = 'alerts' | 'checks' | 'developers' | 'privacy' | 'settings';

export function settingsHref(view: SettingsView = 'settings'): Href {
  return `${String(APP_ROUTES.data)}?view=${view}` as Href;
}

/** Compare, with the picker open and asking which model this one replaces. */
export function swapModelHref(modelId: string): Href {
  return `${String(APP_ROUTES.compare)}?swap=${encodeURIComponent(modelId)}` as Href;
}

/** One image model's page inside the Images section. */
export function imageModelHref(modelId: string): Href {
  return `${String(APP_ROUTES.images)}?model=${encodeURIComponent(modelId)}` as Href;
}

/** One video model's page inside the Video section. */
export function videoModelHref(modelId: string): Href {
  return `${String(APP_ROUTES.video)}?model=${encodeURIComponent(modelId)}` as Href;
}
