import { Platform } from 'react-native';

/**
 * Microsoft Clarity screen recordings and the Facebook SDK in the app (owner
 * decision 2026-11-29, recorded in docs/DEFERRED.md). Both follow the app's
 * usage-statistics switch: they start only while it is on, and stop when it
 * is turned off. `usageStats.ts` drives them; nothing else should.
 *
 * - **Clarity** records how the screens are used. The "PromptSpend app"
 *   Clarity project is set to Strict masking, so every piece of text and every
 *   image on screen is replaced by blocks before it leaves the phone: pasted
 *   prompts, email addresses and prices are never visible in a recording.
 *   Recording is paused on top of that while the price-alert management view
 *   is open, and never starts in a launch that came from a price-alert link.
 *   It also never starts until the person has seen the one-time recording
 *   notice (`recordingNotice.ts`, owner decision 2026-12-12), which says that
 *   screens are recorded and how to turn it off (App Review Guideline 2.5.14).
 * - **Facebook SDK** reports installs and app opens (its automatic app
 *   events), and one event of our own: a price-alert sign-up, sent as Meta's
 *   standard "complete registration" event with no details, so it can count
 *   as an ad conversion, with the advertising identifier. On Android that
 *   happens while statistics are on; on iPhone only after Allow on Apple's
 *   tracking prompt, because Apple counts it as tracking: until then our code
 *   sends Meta nothing at all. The SDK's native code still loads with the app
 *   (its iOS app-delegate hook and Android start-up provider) and may fetch
 *   its settings from Meta; the app's config keeps its automatic events and
 *   advertiser-ID collection off, so only the calls below turn them on.
 *
 * Both native modules are required lazily: they are absent in Expo Go and on
 * the web, where every function here does nothing.
 */

/** The "PromptSpend app" project in Microsoft Clarity (Strict masking). Public by design. */
export const CLARITY_PROJECT_ID = 'zlda7pfgyc';

type ClarityModule = typeof import('@microsoft/react-native-clarity');
type FacebookModule = typeof import('react-native-fbsdk-next');

const SUPPORTED = Platform.OS === 'ios' || Platform.OS === 'android';

let clarityModule: ClarityModule | null | undefined;
let facebookModule: FacebookModule | null | undefined;

function clarity(): ClarityModule | null {
  if (clarityModule !== undefined) return clarityModule;
  clarityModule = null;
  if (!SUPPORTED) return clarityModule;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    clarityModule = require('@microsoft/react-native-clarity') as ClarityModule;
  } catch {
    clarityModule = null;
  }
  return clarityModule;
}

function facebook(): FacebookModule | null {
  if (facebookModule !== undefined) return facebookModule;
  facebookModule = null;
  if (!SUPPORTED) return facebookModule;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    facebookModule = require('react-native-fbsdk-next') as FacebookModule;
  } catch {
    facebookModule = null;
  }
  return facebookModule;
}

let on = false;
let clarityStarted = false;
let facebookStarted = false;
/** Set for the rest of a launch that came from a price-alert link. */
let noRecordingThisLaunch = false;
/** How many price-alert management views are open right now. */
let privateViews = 0;
/** Whether the person has seen the one-time screen-recording notice. */
let recordingNoticeSeen = false;

function recordingWanted(): boolean {
  return on && recordingNoticeSeen && !noRecordingThisLaunch && privateViews === 0;
}

/**
 * Records whether the screen-recording notice has been shown. Clarity starts
 * only once it has; `usageStats.ts` reads the saved answer at launch and the
 * notice sets it when the person answers.
 */
export async function setRecordingNoticeSeen(seen: boolean): Promise<void> {
  recordingNoticeSeen = seen;
  await syncClarity();
}

async function syncClarity(): Promise<void> {
  const module = clarity();
  if (!module) return;
  try {
    if (recordingWanted()) {
      if (!clarityStarted) {
        module.initialize(CLARITY_PROJECT_ID);
        clarityStarted = true;
      } else {
        await module.resume();
      }
    } else if (clarityStarted) {
      await module.pause();
    }
  } catch {
    // Recordings never get in the way of the app.
  }
}

/** Whether Meta may receive events: statistics on and, on iPhone, Allow on the tracking prompt. */
let facebookAllowed = false;

async function syncFacebook(adsAllowed: boolean): Promise<void> {
  facebookAllowed = on && (Platform.OS !== 'ios' || adsAllowed);
  const module = facebook();
  if (!module) return;
  try {
    const { Settings } = module;
    if (facebookAllowed) {
      if (Platform.OS === 'ios') await Settings.setAdvertiserTrackingEnabled(adsAllowed);
      Settings.setAdvertiserIDCollectionEnabled(adsAllowed);
      Settings.setAutoLogAppEventsEnabled(true);
      if (!facebookStarted) {
        Settings.initializeSDK();
        facebookStarted = true;
      }
    } else if (facebookStarted) {
      Settings.setAutoLogAppEventsEnabled(false);
      Settings.setAdvertiserIDCollectionEnabled(false);
      if (Platform.OS === 'ios') await Settings.setAdvertiserTrackingEnabled(false);
    }
  } catch {
    // Ad measurement never gets in the way of the app.
  }
}

/**
 * Starts, updates or stops both tools to match the statistics switch and the
 * advertising answer. Called by `usageStats.ts` whenever either changes.
 */
export async function syncAdTools(statsOn: boolean, adsAllowed: boolean): Promise<void> {
  on = statsOn;
  await syncClarity();
  await syncFacebook(statsOn && adsAllowed);
}

/** For a launch opened from a price-alert link: no recording until the app is next launched. */
export function skipRecordingThisLaunch(): void {
  noRecordingThisLaunch = true;
  void syncClarity();
}

/**
 * Pauses recording while a private view (price-alert management) is open.
 * Returns the function that ends the pause; call it when the view closes.
 */
export function pauseRecordingWhileOpen(): () => void {
  privateViews += 1;
  void syncClarity();
  let ended = false;
  return () => {
    if (ended) return;
    ended = true;
    privateViews -= 1;
    void syncClarity();
  };
}

/** The price-alert sign-up as an ad conversion: Meta's standard event name, no details. */
export function logAlertSignupConversion(): void {
  if (!facebookAllowed) return;
  const module = facebook();
  if (!module || !facebookStarted) return;
  try {
    module.AppEventsLogger.logEvent(module.AppEventsLogger.AppEvents.CompletedRegistration);
  } catch {
    // Ad measurement never gets in the way of the app.
  }
}

/** Test hook: forget cached state between tests. */
export function resetAdToolsForTests(): void {
  clarityModule = undefined;
  facebookModule = undefined;
  on = false;
  facebookAllowed = false;
  clarityStarted = false;
  facebookStarted = false;
  noRecordingThisLaunch = false;
  privateViews = 0;
  recordingNoticeSeen = false;
}
