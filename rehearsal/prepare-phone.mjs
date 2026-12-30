// The 0.2.6 checkout, changed only where a rehearsal must differ from the store:
// this machine's update address, plain http, and Google Analytics and Meta off.
// The certificate file is swapped by run.sh. Every other update setting stays.
import { readFileSync, writeFileSync } from 'node:fs';
const { smokeAppConfig, smokeFirebaseConfig } = await import(`${process.argv[3]}/scripts/prepare-smoke-build.mjs`);
const root = process.argv[2];
const rewrite = (file, change) =>
  writeFileSync(file, `${JSON.stringify(change(JSON.parse(readFileSync(file, 'utf8'))), null, 2)}\n`);
rewrite(`${root}/app.json`, (app) => {
  const { expo } = smokeAppConfig(app);
  return {
    ...app,
    expo: {
      ...expo,
      updates: { ...app.expo.updates, url: 'http://127.0.0.1:8787/manifest' },
      ios: {
        ...expo.ios,
        infoPlist: { ...expo.ios.infoPlist, NSAppTransportSecurity: { NSAllowsArbitraryLoads: true } },
      },
      plugins: expo.plugins.map((plugin) =>
        plugin[0] === 'expo-build-properties'
          ? [plugin[0], { ...plugin[1], android: { ...plugin[1].android, usesCleartextTraffic: true } }]
          : plugin,
      ),
    },
  };
});
rewrite(`${root}/firebase.json`, smokeFirebaseConfig);
