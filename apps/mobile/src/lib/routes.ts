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
} as const;

export function helpHref(entryId: string): Href {
  return `${String(APP_ROUTES.learn)}?help=${encodeURIComponent(entryId)}` as Href;
}

/** One image model's page inside the Images section. */
export function imageModelHref(modelId: string): Href {
  return `${String(APP_ROUTES.images)}?model=${encodeURIComponent(modelId)}` as Href;
}
