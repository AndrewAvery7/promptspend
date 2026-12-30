export const TAB_BAR_MIN_HEIGHT = 72;

/**
 * BottomTabBar calculates its height and bottom padding from the Android
 * system-navigation inset. Supplying a custom height replaces that internal
 * calculation, which can put the tab contents beneath the system controls.
 *
 * This belongs outside `src/app`: Expo Router treats every module there as a
 * screen, including layout helpers without a component export.
 */
export function getTabBarNavigatorStyle() {
  return { minHeight: TAB_BAR_MIN_HEIGHT };
}

export const TABS = [
  { icon: 'home', label: 'Home', name: 'home', spoken: 'Home' },
  { icon: 'calculator', label: 'Estimate', name: 'estimate', spoken: 'Estimate one model' },
  { icon: 'podium', label: 'Compare', name: 'compare', spoken: 'Compare up to four models' },
  { icon: 'pricetag', label: 'Prices', name: 'data', spoken: 'Prices of every model' },
  { icon: 'book', label: 'Learn', name: 'learn', spoken: 'Learn about AI costs' },
] as const;

type TabName = (typeof TABS)[number]['name'];

/**
 * The tab a screen without one of its own belongs to. Images and Video sit
 * inside Estimate or Prices, whichever opened them; PromptSpend It and the
 * pages behind the gear are reached from Home.
 */
export function tabFor(pathname: string, params: { from?: unknown; view?: unknown }): TabName {
  if (pathname === '/images' || pathname === '/video') {
    return params.from === 'prices' ? 'data' : 'estimate';
  }
  if (pathname === '/data' && params.view) return 'home';
  return TABS.find(({ name }) => pathname === `/${name}`)?.name ?? 'home';
}
