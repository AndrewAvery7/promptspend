import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

import { logAlertSignupConversion, resetAdToolsForTests, syncAdTools } from './adTools';
import { syncCrashReports } from './crashReports';

/**
 * App usage statistics, reported to the PromptSpend Google Analytics property
 * through Firebase Analytics.
 *
 * Only two kinds of thing are ever sent: which screen is open, and one of the
 * fixed events below. Every value is checked against a closed list at runtime,
 * so nothing a person types or pastes can reach Google even by mistake.
 *
 * firebase.json switches collection off at launch. Collection starts only
 * after the saved choice is read, so a person who turned statistics off sends
 * no statistics, not even the first screen. That is not the same as no contact:
 * on iPhone Google's code also registers its random installation ID with Google
 * the first time the app opens, whatever the switch says, which shows Google
 * the phone's IP address. Not checked on Android. The privacy policy says so.
 *
 * Advertising (owner decision 2026-11-29): the advertising identifier and
 * Google's ad signals are on. firebase.json starts every launch with ad
 * consent denied, so nothing native can run ahead of this code; it then grants
 * it on Android, and on iPhone only after the person taps Allow on Apple's
 * "Allow tracking?" prompt (App Tracking Transparency). After Ask App Not to
 * Track, or a later change in Settings, it stays or becomes denied: the answer
 * is re-read whenever the app comes back to the front. iOS hands out no IDFA
 * without Allow. The prompt is asked once, after onboarding.
 *
 * The same switch and the same advertising answer drive the Facebook SDK
 * (`adTools.ts`). The switch alone drives crash reports (`crashReports.ts`).
 */

export const USAGE_STATS_STORAGE_KEY = 'promptspend.usageStats.v1';

export const USAGE_SCREENS = [
  'home',
  'estimate',
  'compare',
  'data',
  'learn',
  'receipt',
  'images',
  'video',
] as const;
export type UsageScreen = (typeof USAGE_SCREENS)[number];

export const SHARE_CONTENT = [
  'estimate',
  'comparison',
  'estimate_receipt',
  'conversation_receipt',
  'scenario',
  'audit_instructions',
] as const;
export const SHARE_METHODS = ['text', 'image', 'csv'] as const;
export const LINK_NAMES = [
  'privacy',
  'support',
  'support_email',
  'source_code',
  'sync_status',
  'developer_hub',
  'mcp',
  'vscode',
  'open_vsx',
  'market_report',
  'receipt_page',
  'other',
] as const;

export const INPUT_MODES = ['tokens', 'text'] as const;
export const SAVINGS_IDEAS = ['model', 'output', 'turns', 'cache', 'batch'] as const;

export type ShareContent = (typeof SHARE_CONTENT)[number];
export type ShareMethod = (typeof SHARE_METHODS)[number];
export type LinkName = (typeof LINK_NAMES)[number];

export type UsageEvent =
  | { name: 'share'; content: ShareContent; method: ShareMethod }
  | { name: 'tutorial_complete' }
  | { name: 'alert_signup_sent' }
  | { name: 'link_open'; link: LinkName }
  | { name: 'opened_from_link' }
  | { name: 'estimate_changed' }
  | { name: 'input_mode'; mode: (typeof INPUT_MODES)[number] }
  | { name: 'scenario_saved' }
  | { name: 'scenario_reopened' }
  | { name: 'savings_applied'; idea: (typeof SAVINGS_IDEAS)[number] }
  | { name: 'prices_unavailable' };

type AnalyticsModule = typeof import('@react-native-firebase/analytics');
type TrackingModule = typeof import('expo-tracking-transparency');

const SUPPORTED = Platform.OS === 'ios' || Platform.OS === 'android';

let firebase:
  { mod: AnalyticsModule; instance: ReturnType<AnalyticsModule['getAnalytics']> } | null | undefined;
let enabled = false;
let ready: Promise<void> | null = null;

function analytics() {
  if (firebase !== undefined) return firebase;
  firebase = null;
  if (!SUPPORTED) return firebase;
  try {
    // Required lazily: the native module is absent in Expo Go and tests.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('@react-native-firebase/analytics') as AnalyticsModule;
    firebase = { mod, instance: mod.getAnalytics() };
  } catch {
    firebase = null;
  }
  return firebase;
}

let att: TrackingModule | null | undefined;

function tracking(): TrackingModule | null {
  if (att !== undefined) return att;
  att = null;
  if (Platform.OS !== 'ios') return att;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    att = require('expo-tracking-transparency') as TrackingModule;
  } catch {
    att = null;
  }
  return att;
}

/** Whether Google's ad signals may be used: always on Android, on iPhone only after Allow. */
export async function adSignalsAllowed(): Promise<boolean> {
  if (Platform.OS === 'android') return true;
  if (Platform.OS !== 'ios') return false;
  const module = tracking();
  if (!module) return false;
  try {
    return (await module.getTrackingPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

async function applyConsent(fb: ReturnType<typeof analytics>) {
  const ads = await adSignalsAllowed();
  await syncAdTools(true, ads);
  if (!fb) return;
  await fb.mod.setConsent(fb.instance, {
    analytics_storage: true,
    ad_storage: ads,
    ad_user_data: ads,
    ad_personalization: ads,
  });
}

/**
 * On iPhone, asks Apple's "Allow tracking?" question once, if statistics are
 * on and the person has not answered yet, then applies the answer. Does
 * nothing elsewhere, or after an answer (iOS never shows the prompt twice).
 */
export async function askToTrack(): Promise<void> {
  await initUsageStats();
  const module = tracking();
  const fb = analytics();
  if (!enabled || !module) return;
  try {
    const current = await module.getTrackingPermissionsAsync();
    if (current.status !== 'undetermined' || !current.canAskAgain) return;
    await module.requestTrackingPermissionsAsync();
    await applyConsent(fb);
  } catch {
    // Statistics never get in the way of the app.
  }
}

/** Re-reads the tracking answer (it can change in Settings) and applies it. */
export async function refreshAdConsent(): Promise<void> {
  await initUsageStats();
  const fb = analytics();
  if (!enabled) return;
  try {
    await applyConsent(fb);
  } catch {
    // Statistics never get in the way of the app.
  }
}

/** Reads the saved choice and starts collection unless it is off. Safe to call more than once. */
export function initUsageStats(): Promise<void> {
  ready ??= (async () => {
    let saved: string | null = null;
    try {
      saved = await AsyncStorage.getItem(USAGE_STATS_STORAGE_KEY);
    } catch {
      // Unreadable storage keeps the defaults: statistics on.
    }
    await apply(saved !== 'off');
  })();
  return ready;
}

async function apply(on: boolean) {
  enabled = on;
  await syncCrashReports(on);
  const fb = analytics();
  try {
    if (on) await applyConsent(fb);
    else await syncAdTools(false, false);
    if (!fb) return;
    await fb.mod.setAnalyticsCollectionEnabled(fb.instance, on);
    if (!on) await fb.mod.resetAnalyticsData(fb.instance);
  } catch {
    // Statistics never get in the way of the app.
  }
}

export async function getUsageStatsEnabled(): Promise<boolean> {
  await initUsageStats();
  return enabled;
}

export async function setUsageStatsEnabled(on: boolean): Promise<void> {
  await initUsageStats();
  try {
    await AsyncStorage.setItem(USAGE_STATS_STORAGE_KEY, on ? 'on' : 'off');
  } catch {
    // The choice still applies for this session.
  }
  await apply(on);
}

/** Maps an Expo Router pathname to a screen name, or null for anything not on the list. */
export function screenForPath(pathname: string): UsageScreen | null {
  const segment = pathname.replace(/^\/+/, '').split(/[/?#]/)[0] || 'home';
  return (USAGE_SCREENS as readonly string[]).includes(segment) ? (segment as UsageScreen) : null;
}

/** Builds the exact event name and parameters sent, or null if a value is off the lists. */
export function eventPayload(event: UsageEvent): { name: string; params: Record<string, string> } | null {
  switch (event.name) {
    case 'share':
      if (!SHARE_CONTENT.includes(event.content) || !SHARE_METHODS.includes(event.method)) return null;
      return { name: 'share', params: { content_type: event.content, method: event.method } };
    case 'link_open':
      if (!LINK_NAMES.includes(event.link)) return null;
      return { name: 'link_open', params: { link: event.link } };
    case 'input_mode':
      if (!INPUT_MODES.includes(event.mode)) return null;
      return { name: 'input_mode', params: { mode: event.mode } };
    case 'savings_applied':
      if (!SAVINGS_IDEAS.includes(event.idea)) return null;
      return { name: 'savings_applied', params: { idea: event.idea } };
    case 'tutorial_complete':
    case 'alert_signup_sent':
    case 'opened_from_link':
    case 'estimate_changed':
    case 'scenario_saved':
    case 'scenario_reopened':
    case 'prices_unavailable':
      return { name: event.name, params: {} };
    default:
      return null;
  }
}

export function trackScreen(pathname: string): void {
  const screen = screenForPath(pathname);
  if (!screen) return;
  void initUsageStats().then(async () => {
    const fb = analytics();
    if (!enabled || !fb) return;
    try {
      await fb.mod.logScreenView(fb.instance, { screen_class: screen, screen_name: screen });
    } catch {
      // Ignored: see apply().
    }
  });
}

const onceThisLaunch = new Set<UsageEvent['name']>();

/** For things that repeat with every keystroke or retry: only the first counts. */
export function trackOnce(event: UsageEvent): void {
  if (onceThisLaunch.has(event.name)) return;
  onceThisLaunch.add(event.name);
  trackEvent(event);
}

export function trackEvent(event: UsageEvent): void {
  const payload = eventPayload(event);
  if (!payload) return;
  void initUsageStats().then(async () => {
    if (enabled && event.name === 'alert_signup_sent') logAlertSignupConversion();
    const fb = analytics();
    if (!enabled || !fb) return;
    try {
      await fb.mod.logEvent(fb.instance, payload.name, payload.params);
    } catch {
      // Ignored: see apply().
    }
  });
}

/** Test hook: forget cached state between tests. */
export function resetUsageStatsForTests(): void {
  firebase = undefined;
  att = undefined;
  enabled = false;
  ready = null;
  onceThisLaunch.clear();
  resetAdToolsForTests();
}
