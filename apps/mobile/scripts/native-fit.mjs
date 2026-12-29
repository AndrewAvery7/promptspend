#!/usr/bin/env node
/**
 * Does the native side of this checkout still match the store builds of the
 * version in app.json? Exit 0 when it does, or when that version has no store
 * build yet; exit 1, naming what changed, when it does not.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nativeFingerprint } from './lib/native-fingerprint.mjs';
import { fitProblems, storeBuildFor } from './lib/release-guard.mjs';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => JSON.parse(readFileSync(resolve(APP, path), 'utf8'));
const { version } = read('app.json').expo;
const records = read('store/native-builds.json');

for (const platform of ['ios', 'android']) {
  const build = storeBuildFor(records, version, platform);
  if (!build) {
    console.log(`• ${platform}: ${version} has no recorded store build yet`);
    continue;
  }
  const current = await nativeFingerprint(APP, platform);
  const problems = fitProblems({ version, platform, build, current });
  if (problems.length === 0) console.log(`✓ ${platform}: matches the store build of ${version}`);
  for (const problem of problems) {
    console.error(`✗ ${problem}`);
    process.exitCode = 1;
  }
}
