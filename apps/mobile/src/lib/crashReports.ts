import { Platform, TurboModuleRegistry, type TurboModule } from 'react-native';

/**
 * Google's crash reports (Firebase Crashlytics, from app 0.2.7), for the
 * crashes `errorReports.ts` cannot see: the native side of the app.
 *
 * It follows the Share usage statistics switch. firebase.json keeps it off
 * until this code has read the saved choice; the library then remembers that
 * choice and acts on it the next time the app opens, before any other code
 * runs. With the switch off, a report still on the phone is deleted unsent.
 *
 * Its native module is called directly, never through the package's own
 * JavaScript. Loading that would add handlers that send the message of every
 * JavaScript error, and a message can quote what a person typed. No user ID,
 * custom value or log line is set anywhere.
 */
interface CrashReporter extends TurboModule {
  setCrashlyticsCollectionEnabled(on: boolean): Promise<null>;
  deleteUnsentReports(): Promise<null>;
}

export async function syncCrashReports(on: boolean): Promise<void> {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return;
  try {
    const reporter = TurboModuleRegistry.get<CrashReporter>('NativeRNFBTurboCrashlytics');
    if (!reporter) return;
    await reporter.setCrashlyticsCollectionEnabled(on);
    if (!on) await reporter.deleteUnsentReports();
  } catch {
    // Reports never get in the way of the app.
  }
}
