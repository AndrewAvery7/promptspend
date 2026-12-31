import * as Updates from 'expo-updates';
import { Platform } from 'react-native';

import { ALERTS_API_URL } from '@/lib/emailAlerts';
import { getUsageStatsEnabled, screenForPath, USAGE_SCREENS } from '@/lib/usageStats';

/**
 * Tells PromptSpend's own service that the app's code failed, so a problem on
 * someone's phone does not stay unseen.
 *
 * What is sent: the app version, iPhone or Android, the update that was
 * running, the screen, the kind of error, and its position in the app's code.
 * Never the error's message, which can quote what a person typed, and nothing
 * that says whose phone it was. It follows the Share usage statistics switch.
 *
 * It sees errors in the app's JavaScript. A crash of the native side (memory, a
 * system library, a failed start before this code loads) goes to Crashlytics
 * instead: `crashReports.ts`.
 *
 * The lists are checked again by the service: `worker/src/app-errors.ts`.
 */
export const ERROR_NAMES = [
  'Error',
  'TypeError',
  'RangeError',
  'ReferenceError',
  'SyntaxError',
  'other',
] as const;
/** `screen`: caught, and the error screen shown. `crash`: the app had to close. */
export const ERROR_KINDS = ['screen', 'crash'] as const;
export const ERROR_SCREENS = [...USAGE_SCREENS, 'app'] as const;

export interface ErrorReport {
  app: string;
  platform: 'ios' | 'android';
  /** The over-the-air update that was running, or `store` for the build itself. */
  update: string;
  kind: (typeof ERROR_KINDS)[number];
  screen: (typeof ERROR_SCREENS)[number];
  name: (typeof ERROR_NAMES)[number];
  /** Line and column in the bundle, which the update's source map turns into a file. */
  at: string;
}

/** A failing screen can fail again on every retry; a handful tells us as much. */
const MAX_PER_LAUNCH = 5;
const SEND_WITHIN_MS = 1_500;

let sent = new Set<string>();
let currentPath = '/';

/** The screen in front, for errors that do not come from one screen's own boundary. */
export function noteScreen(pathname: string): void {
  currentPath = pathname;
}

export function describeError(error: unknown, kind: ErrorReport['kind']): ErrorReport | null {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return null;
  const name = error instanceof Error ? error.name : 'other';
  const stack = error instanceof Error ? (error.stack ?? '') : '';
  return {
    app: Updates.runtimeVersion ?? 'unknown',
    platform: Platform.OS,
    update: Updates.isEmbeddedLaunch ? 'store' : (Updates.updateId ?? 'store'),
    kind,
    screen: screenForPath(currentPath) ?? 'app',
    name: (ERROR_NAMES as readonly string[]).includes(name) ? (name as ErrorReport['name']) : 'other',
    // The first frame. Digits only, so no path or name comes along.
    at: /:(\d{1,7}:\d{1,9})\)?\s*(?:\n|$)/.exec(stack)?.[1] ?? 'unknown',
  };
}

export async function reportError(error: unknown, kind: ErrorReport['kind']): Promise<void> {
  try {
    if (__DEV__ || !(await getUsageStatsEnabled())) return;
    const report = describeError(error, kind);
    if (!report) return;
    const body = JSON.stringify(report);
    if (sent.has(body) || sent.size >= MAX_PER_LAUNCH) return;
    sent.add(body);
    await fetch(`${ALERTS_API_URL}/v1/app-error`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    });
  } catch {
    // A report that fails must never become a second error.
  }
}

/**
 * How long after the first screen an uncaught error on Android gets the error
 * screen instead of the system's own handling.
 *
 * On Android, expo-updates takes over the handling of such an error, and stops
 * doing so 10 seconds after the first screen appears without giving it back:
 * the app then neither closes nor recovers, and stays blank. Before that it
 * must see the error, because it uses it to leave a broken update. 7 seconds,
 * plus the 1.5 a report may take, stays inside its 10.
 */
export const ERROR_SCREEN_AFTER_MS = 7_000;

let firstScreenAt: number | null = null;
let showErrorScreen: ((error: Error) => void) | null = null;

/** Called by the root layout once it is on screen. Returns how to stop. */
export function onLateError(show: (error: Error) => void): () => void {
  firstScreenAt ??= performance.now();
  showErrorScreen = show;
  return () => {
    if (showErrorScreen === show) showErrorScreen = null;
  };
}

function needsErrorScreen(): boolean {
  return (
    Platform.OS === 'android' &&
    firstScreenAt !== null &&
    performance.now() - firstScreenAt >= ERROR_SCREEN_AFTER_MS
  );
}

interface GlobalErrors {
  getGlobalHandler: () => (error: unknown, isFatal?: boolean) => void;
  setGlobalHandler: (handler: (error: unknown, isFatal?: boolean) => void) => void;
}

/**
 * The same failure without its message. Closing the app copies the error into
 * the phone's own crash log, which Crashlytics, Apple and Google can read, so
 * only the kind of error, the screen and positions in the code may be in it.
 */
export function withoutMessage(error: unknown): Error {
  const report = describeError(error, 'crash');
  const safe = new Error(report ? `on ${report.screen} at ${report.at}` : 'details withheld');
  safe.name = report?.name === 'other' || !report ? 'Error' : report.name;
  const written = error instanceof Error ? (error.stack ?? '') : '';
  const message = error instanceof Error ? error.message : '';
  const frames = (message ? written.split(message).join('') : written)
    .split('\n')
    .map((line) => /^\s+at (?:([\w$.<>]{1,80}) )?\(?.*:(\d{1,7}:\d{1,9})\)?\s*$/.exec(line))
    .flatMap((frame) => (frame ? [`    at ${frame[1] ?? 'anonymous'} (address at bundle:${frame[2]})`] : []));
  safe.stack = [`${safe.name}: ${safe.message}`, ...frames].join('\n');
  return safe;
}

/** Reports errors that are about to close the app, then lets it close as before. */
export function reportCrashes(): void {
  const errors = (globalThis as { ErrorUtils?: GlobalErrors }).ErrorUtils;
  if (__DEV__ || !errors) return;
  const previous = errors.getGlobalHandler();
  errors.setGlobalHandler((error, isFatal) => {
    if (!isFatal) {
      previous(error, isFatal);
      return;
    }
    // Here Android would not close the app but leave it blank.
    if (needsErrorScreen()) {
      void reportError(error, 'screen');
      // Nobody listens while the error screen is already up: nothing to add.
      showErrorScreen?.(error instanceof Error ? error : new Error('Unknown error'));
      return;
    }
    const timeUp = new Promise((resolve) => setTimeout(resolve, SEND_WITHIN_MS));
    void Promise.race([reportError(error, 'crash'), timeUp]).then(() =>
      previous(withoutMessage(error), isFatal),
    );
  });
}

export function resetErrorReportsForTests(): void {
  sent = new Set();
  currentPath = '/';
  firstScreenAt = null;
  showErrorScreen = null;
}
