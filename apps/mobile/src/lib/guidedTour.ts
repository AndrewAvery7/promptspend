import type { Href } from 'expo-router';

import { APP_ROUTES, settingsHref } from '@/lib/routes';

export type GuidedTourTargetId =
  | 'home-cost-brief'
  | 'estimate-workload'
  | 'compare-results'
  | 'receipt-audit'
  | 'learn-token-lab'
  | 'data-alerts'
  | 'global-tools';

export interface GuidedTourStep {
  body: string;
  id: string;
  route: Href;
  section: string;
  targetId: GuidedTourTargetId;
  title: string;
}

export const GUIDED_TOUR_STEPS: readonly GuidedTourStep[] = [
  {
    id: 'cost-brief',
    route: APP_ROUTES.home,
    section: 'Home',
    targetId: 'home-cost-brief',
    title: 'Your estimate at a glance',
    body: 'Home shows the estimate you are working on and what it costs a month, cheaper ways to do the same work, what you saved and the models you watch.',
  },
  {
    id: 'estimate',
    route: APP_ROUTES.estimate,
    section: 'Estimate',
    targetId: 'estimate-workload',
    title: 'Describe one conversation',
    body: 'Choose a model, type token counts or paste real text, then set the turns and the traffic. The cost at the top changes as you type. Text you paste stays on this device.',
  },
  {
    id: 'compare',
    route: APP_ROUTES.compare,
    section: 'Compare',
    targetId: 'compare-results',
    title: 'See the same work on four models',
    body: 'Compare prices the same conversation on up to four models, cheapest first. Tap a model to see where its price comes from.',
  },
  {
    id: 'receipt',
    route: APP_ROUTES.receipt,
    section: 'PromptSpend It',
    targetId: 'receipt-audit',
    title: 'See what a finished chat cost',
    body: 'Copy a message into a chat you already had, paste the AI’s reply here, and see roughly what it cost. The chat itself is never uploaded or saved.',
  },
  {
    id: 'alerts',
    route: settingsHref('alerts'),
    section: 'Price alerts',
    targetId: 'data-alerts',
    title: 'Hear when a price changes',
    body: 'Get an email when prices change, for every model or only the ones you choose. The bell on Prices and the gear on Home both lead here.',
  },
  {
    id: 'learn',
    route: APP_ROUTES.learn,
    section: 'Learn',
    targetId: 'learn-token-lab',
    title: 'See why the cost moves',
    body: 'Paste some text to see how many tokens different models count, search the help, or read seven short lessons.',
  },
  {
    id: 'global-tools',
    route: APP_ROUTES.learn,
    section: 'Every screen',
    targetId: 'global-tools',
    title: 'Search from anywhere',
    body: 'Search finds models, prices and help, and starts this tour again. Colors, privacy and alerts are behind the gear on Home.',
  },
] as const;

export function isActiveTourTarget(
  targetId: GuidedTourTargetId,
  currentTargetId: GuidedTourTargetId | null,
): boolean {
  return targetId === currentTargetId;
}

/**
 * Keep the highlighted content clear of the tour card by placing it just
 * beneath the application chrome. Android can return zero from
 * `measureLayout` while a ScrollView is settling; an on-layout coordinate is
 * the safe fallback for that case.
 */
export function tourScrollOffset(measuredY: number, fallbackY: number, topClearance = 88): number {
  const targetY = Number.isFinite(measuredY) && measuredY > 0 ? measuredY : fallbackY;
  return Math.max(0, targetY - topClearance);
}
