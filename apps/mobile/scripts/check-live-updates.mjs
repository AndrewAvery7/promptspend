#!/usr/bin/env node
/**
 * Is what the update server offers still exactly what was signed?
 *
 *   node scripts/check-live-updates.mjs
 *
 * For every version and platform the stores have (store/native-builds.json),
 * asks the live server what a phone would be told and checks the signature, the
 * platform and version, and every file. The service-health workflow runs it
 * several times a day; the deploy workflow runs it after changing the server.
 * It needs no key and no install, and changes nothing.
 */
import { createPublicKey } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkLiveUpdate } from './lib/live-update.mjs';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const certificate = createPublicKey(readFileSync(join(APP, 'certs/certificate.pem')));
const { builds } = JSON.parse(readFileSync(join(APP, 'store/native-builds.json'), 'utf8'));

let failed = false;
for (const [runtimeVersion, platforms] of Object.entries(builds)) {
  for (const platform of ['ios', 'android'].filter((name) => platforms[name])) {
    let result;
    // Three tries: one dropped connection is not a tampered update.
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        result = await checkLiveUpdate({ platform, runtimeVersion, certificate });
      } catch (error) {
        result = { ok: false, message: `${platform} ${runtimeVersion}: ${error.message}` };
      }
      if (result.ok || attempt === 3) break;
      await new Promise((done) => setTimeout(done, 10_000));
    }
    if (!result.ok) failed = true;
    console.log(`${result.ok ? '•' : '✗'} ${result.message}`);
  }
}
process.exitCode = failed ? 1 : 0;
