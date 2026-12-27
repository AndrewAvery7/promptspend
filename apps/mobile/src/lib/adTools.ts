import { Platform } from 'react-native';

/**
 * The Facebook SDK in the app (owner decision 2026-11-29, recorded in
 * docs/DEFERRED.md). It follows the app's usage-statistics switch: it starts
 * only while that is on, and stops when it is turned off. `usageStats.ts`
 * drives it; nothing else should.
 *
 * It reports installs and app opens (its automatic app events), and one event
 * of our own: a price-alert sign-up, sent as Meta's standard "complete
 * registration" event with no details, so it can count as an ad conversion,
 * with the advertising identifier. On Android that happens while statistics
 * are on; on iPhone only after Allow on Apple's tracking prompt, because Apple
 * counts it as tracking: until then our code sends Meta nothing at all. The
 * SDK's native code still loads with the app (its iOS app-delegate hook and
 * Android start-up provider) and may fetch its settings from Meta; the app's
 * config keeps its automatic events and advertiser-ID collection off, so only
 * the calls below turn them on.
 *
 * Microsoft Clarity's screen recordings and their one-time notice were removed
 * from the apps on 2026-12-26 (owner decision). The website keeps Clarity.
 *
 * The native module is required lazily: it is absent in Expo Go and on the
 * web, where every function here does nothing.
 */

type FacebookModule = typeof import('react-native-fbsdk-next');

const SUPPORTED = Platform.OS === 'ios' || Platform.OS === 'android';

let facebookModule: FacebookModule | null | undefined;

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
let facebookStarted = false;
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
 * Starts, updates or stops the Facebook SDK to match the statistics switch and the
 * advertising answer. Called by `usageStats.ts` whenever either changes.
 */
export async function syncAdTools(statsOn: boolean, adsAllowed: boolean): Promise<void> {
  on = statsOn;
  await syncFacebook(statsOn && adsAllowed);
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
  facebookModule = undefined;
  on = false;
  facebookAllowed = false;
  facebookStarted = false;
}
