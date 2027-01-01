/**
 * Turns a checkout into the throwaway build the phone smoke flows run on.
 *
 * Three things a store build does must not happen in a test:
 * - fetching an update, which would replace the code under test;
 * - counting the run as a visitor in Google Analytics or Meta, or reporting a
 *   crash to Google;
 * - reporting to the live alerts service (the workflow points it elsewhere
 *   with EXPO_PUBLIC_ALERTS_API).
 *
 * It rewrites app.json, firebase.json and the two Firebase project files in
 * place, so it only runs on a CI
 * machine, whose checkout is thrown away.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export function smokeAppConfig(app) {
  const plugins = app.expo.plugins.map((plugin) =>
    Array.isArray(plugin) && plugin[0] === 'react-native-fbsdk-next'
      ? [plugin[0], { ...plugin[1], appID: '0', clientToken: '0', scheme: 'fb0' }]
      : plugin,
  );
  return { ...app, expo: { ...app.expo, plugins, updates: { enabled: false } } };
}

export function smokeFirebaseConfig(firebase) {
  return {
    ...firebase,
    'react-native': { ...firebase['react-native'], analytics_collection_deactivated: true },
  };
}

// Shaped like real ones, because Firebase refuses to start otherwise, and
// belonging to no project, so whatever it tries to send reaches nobody.
const NO_PROJECT = { number: '100000000000', id: 'promptspend-smoke-test', key: `A${'0'.repeat(38)}` };

export function smokeGoogleServices(packageName) {
  return {
    project_info: {
      project_number: NO_PROJECT.number,
      project_id: NO_PROJECT.id,
      storage_bucket: `${NO_PROJECT.id}.invalid`,
    },
    client: [
      {
        client_info: {
          mobilesdk_app_id: `1:${NO_PROJECT.number}:android:0000000000000000000000`,
          android_client_info: { package_name: packageName },
        },
        oauth_client: [],
        api_key: [{ current_key: NO_PROJECT.key }],
        services: { appinvite_service: { other_platform_oauth_client: [] } },
      },
    ],
    configuration_version: '1',
  };
}

export function smokeAppleServices(bundleId) {
  const values = {
    API_KEY: NO_PROJECT.key,
    BUNDLE_ID: bundleId,
    GCM_SENDER_ID: NO_PROJECT.number,
    GOOGLE_APP_ID: `1:${NO_PROJECT.number}:ios:0000000000000000000000`,
    PLIST_VERSION: '1',
    PROJECT_ID: NO_PROJECT.id,
    STORAGE_BUCKET: `${NO_PROJECT.id}.invalid`,
  };
  const entries = Object.entries(values).map(
    ([key, value]) => `  <key>${key}</key>\n  <string>${value}</string>`,
  );
  return `<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0">\n<dict>\n${entries.join('\n')}\n</dict>\n</plist>\n`;
}

function rewrite(file, change) {
  writeFileSync(file, `${JSON.stringify(change(JSON.parse(readFileSync(file, 'utf8'))), null, 2)}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.env.CI) {
    console.error('This rewrites app.json. It only runs on a CI machine.');
    process.exit(1);
  }
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  rewrite(path.join(root, 'app.json'), smokeAppConfig);
  rewrite(path.join(root, 'firebase.json'), smokeFirebaseConfig);
  const { android, ios } = JSON.parse(readFileSync(path.join(root, 'app.json'), 'utf8')).expo;
  rewrite(path.join(root, android.googleServicesFile), () => smokeGoogleServices(android.package));
  writeFileSync(path.join(root, ios.googleServicesFile), smokeAppleServices(ios.bundleIdentifier));
  console.log('Smoke build: updates off; Google Analytics, crash reports and Meta reach nobody.');
}
