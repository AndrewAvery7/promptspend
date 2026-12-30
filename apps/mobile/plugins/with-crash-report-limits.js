const { withProjectBuildGradle } = require('@expo/config-plugins');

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

module.exports = function withCrashReportLimits(config) {
  return withProjectBuildGradle(config, (result) => {
    if (result.modResults.language !== 'groovy') throw new Error('Expected a Groovy android/build.gradle.');
    result.modResults.contents = limitCrashReports(result.modResults.contents);
    return result;
  });
};
module.exports.limitCrashReports = limitCrashReports;
