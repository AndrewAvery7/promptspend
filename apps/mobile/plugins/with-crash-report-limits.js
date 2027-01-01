const {
  withAppBuildGradle,
  withAppDelegate,
  withMainApplication,
  withProjectBuildGradle,
} = require('@expo/config-plugins');

const MARKER = "// PromptSpend: crash reports carry no copy of the app's memory.";

/**
 * Keeps what Crashlytics can send from an Android phone down to call stacks.
 *
 * - `firebase-crashlytics-ndk` records native crashes as a minidump, which holds
 *   the raw memory of every thread's stack.
 * - `firebase-crashlytics` 21.1.0 can upload a heap dump, a copy of everything
 *   the app had in memory, on Android 17 (21.0.x already asks the phone to
 *   write one). 20.0.6 is the last release with none of that code.
 *
 * Either could hold a prompt someone pasted, and the app promises that never
 * leaves the phone. Google Play's own console still lists native crashes.
 */
const CRASHLYTICS = '20.0.6';

const RULES = `
${MARKER}
allprojects {
  configurations.all {
    exclude group: 'com.google.firebase', module: 'firebase-crashlytics-ndk'
    resolutionStrategy.force 'com.google.firebase:firebase-crashlytics:${CRASHLYTICS}'
  }
}
`;

function limitCrashReports(buildGradle) {
  return buildGradle.includes(MARKER) ? buildGradle : `${buildGradle.trimEnd()}\n${RULES}`;
}

/**
 * Turning Share usage statistics off must stop crash reports at once. The
 * library alone only notes the choice and hands it to Google's code at the next
 * start, after that code has already asked Google for its settings one more
 * time. So the app passes an "off" on as soon as the library has noted it.
 *
 * With Crashlytics comes a note to Google that the app was opened. It waits on
 * the phone and is sent at the next start, even if the switch went off in
 * between. So with the switch off, the waiting notes are deleted at each start,
 * before Google's code can read them.
 */
const SWITCH = "// PromptSpend: 'Share usage statistics' off stops crash reports at once.";
const NOTES = 'io.invertase.firebase';
const CHOICE = 'crashlytics_auto_collection_enabled';

const KOTLIN = `
  ${SWITCH}
  private val crashChoice =
    android.content.SharedPreferences.OnSharedPreferenceChangeListener { saved, key ->
      if (key == "${CHOICE}" && !saved.getBoolean(key, false)) {
        com.google.firebase.crashlytics.FirebaseCrashlytics.getInstance().setCrashlyticsCollectionEnabled(false)
      }
    }

  override fun attachBaseContext(base: android.content.Context) {
    super.attachBaseContext(base)
    if (!getSharedPreferences("${NOTES}", MODE_PRIVATE).getBoolean("${CHOICE}", true)) {
      deleteDatabase("com.google.android.datatransport.events")
    }
  }
`;

// Moved aside first, in one step: Google's code may be writing in that folder
// already, and a delete that meets a new file stops halfway.
const SWIFT_START = `    if UserDefaults(suiteName: "${NOTES}")?.object(forKey: "${CHOICE}") as? Bool == false,
      let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first {
      let aside = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
      try? FileManager.default.moveItem(at: caches.appendingPathComponent("google-sdks-events"), to: aside)
      try? FileManager.default.removeItem(at: aside)
    }
`;

// Every package holds its own copy of Google's code on iPhone, so the class is
// looked up by name: importing it here would give the app a second, idle copy.
const SWIFT = `    ${SWITCH}
    DispatchQueue.main.async {
      let notes = UserDefaults(suiteName: "${NOTES}")
      NotificationCenter.default.addObserver(
        forName: UserDefaults.didChangeNotification, object: nil, queue: nil
      ) { _ in
        guard notes?.object(forKey: "${CHOICE}") as? Bool == false,
          let library = NSClassFromString("FIRCrashlytics") as AnyObject?,
          let reporter = library.perform(NSSelectorFromString("crashlytics"))?.takeUnretainedValue() as? NSObject,
          reporter.value(forKey: "crashlyticsCollectionEnabled") as? Bool == true
        else { return }
        reporter.setValue(false, forKey: "crashlyticsCollectionEnabled")
      }
    }
`;

function insert(contents, anchor, text, after = false) {
  if (contents.split(anchor).length !== 2)
    throw new Error(`Expected one "${anchor.trim()}" in the native code.`);
  return contents.replace(anchor, () => (after ? anchor + text : text + anchor));
}

function stopAtOnceOnAndroid(kotlin) {
  if (kotlin.includes(SWITCH)) return kotlin;
  const listening = insert(
    kotlin,
    '    super.onCreate()\n',
    `    getSharedPreferences("${NOTES}", MODE_PRIVATE).registerOnSharedPreferenceChangeListener(crashChoice)\n`,
    true,
  );
  return insert(listening, '\n  override fun onCreate() {', KOTLIN);
}

function stopAtOnceOnIphone(swift) {
  if (swift.includes(SWITCH)) return swift;
  const listening = insert(
    swift,
    '    return super.application(application, didFinishLaunchingWithOptions: launchOptions)',
    SWIFT,
  );
  return insert(listening, '    let delegate = ReactNativeDelegate()\n', SWIFT_START);
}

function linkCrashReports(appGradle) {
  const line = `    implementation 'com.google.firebase:firebase-crashlytics:${CRASHLYTICS}'\n`;
  return appGradle.includes(line) ? appGradle : insert(appGradle, '\ndependencies {\n', line, true);
}

const edit = (withFile, change) => (config) =>
  withFile(config, (result) => {
    result.modResults.contents = change(result.modResults.contents);
    return result;
  });

module.exports = function withCrashReportLimits(config) {
  return [
    edit(withAppBuildGradle, linkCrashReports),
    edit(withMainApplication, stopAtOnceOnAndroid),
    edit(withAppDelegate, stopAtOnceOnIphone),
    (current) =>
      withProjectBuildGradle(current, (result) => {
        if (result.modResults.language !== 'groovy')
          throw new Error('Expected a Groovy android/build.gradle.');
        result.modResults.contents = limitCrashReports(result.modResults.contents);
        return result;
      }),
  ].reduce((current, step) => step(current), config);
};
Object.assign(module.exports, { limitCrashReports, stopAtOnceOnAndroid, stopAtOnceOnIphone });
