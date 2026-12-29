/**
 * Turns a checkout into the throwaway build the phone smoke flows run on.
 *
 * Three things a store build does must not happen in a test:
 * - fetching an update, which would replace the code under test;
 * - counting the run as a visitor in Google Analytics or Meta;
 * - reporting to the live alerts service (the workflow points it elsewhere
 *   with EXPO_PUBLIC_ALERTS_API).
 *
 * It rewrites app.json and firebase.json in place, so it only runs on a CI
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
  console.log('Smoke build: updates off, Google Analytics and Meta off.');
}
