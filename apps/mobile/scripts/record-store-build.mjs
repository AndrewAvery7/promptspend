#!/usr/bin/env node
/**
 * Record what a store build was made from, so later over-the-air updates can be
 * checked against it (store/native-builds.json, read by publish-update.mjs and
 * check-release.mjs).
 *
 *   node scripts/record-store-build.mjs --platform ios --build-number 36
 *
 * Run it in a checkout of the exact commit that was built, after `npm ci`.
 * The Android workflow runs it by itself. Options:
 *
 *   --app-dir <path>        fingerprint another checkout's apps/mobile (used to
 *                           record a past build from a worktree of its commit)
 *   --commit-unconfirmed    the commit is an inference, not read from the build
 *   --print                 print the record instead of saving it
 *   --from <file>           save a record printed earlier with --print
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nativeFingerprint } from './lib/native-fingerprint.mjs';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const RECORDS = resolve(APP, 'store/native-builds.json');
const HISTORY = resolve(APP, 'store/build-history.json');

function option(name) {
  const at = process.argv.indexOf(`--${name}`);
  return at === -1 ? undefined : process.argv[at + 1];
}
const flag = (name) => process.argv.includes(`--${name}`);

function fail(message) {
  console.error(`✗ ${message}`);
  process.exit(1);
}

async function describe() {
  const platform = option('platform');
  if (platform !== 'ios' && platform !== 'android') fail('--platform must be ios or android');
  const buildNumber = Number(option('build-number'));
  if (!Number.isInteger(buildNumber) || buildNumber <= 0) fail('--build-number must be a whole number');
  const root = resolve(option('app-dir') ?? APP);
  const git = (...args) => spawnSync('git', args, { cwd: root, encoding: 'utf8' }).stdout.trim();
  if (git('status', '--porcelain', '--', '.')) fail(`${root} has uncommitted changes`);
  const version = JSON.parse(readFileSync(resolve(root, 'app.json'), 'utf8')).expo.version;
  const { hash, sources } = await nativeFingerprint(root, platform);
  return {
    version,
    platform,
    build: {
      buildNumber,
      commit: git('rev-parse', 'HEAD'),
      commitConfirmed: !flag('commit-unconfirmed'),
      recordedOn: new Date().toISOString().slice(0, 10),
      fingerprint: hash,
      sources,
    },
  };
}

const from = option('from');
const record = from ? JSON.parse(readFileSync(from, 'utf8')) : await describe();
if (flag('print')) {
  console.log(JSON.stringify(record));
} else {
  const records = JSON.parse(readFileSync(RECORDS, 'utf8'));
  const { version, platform, build } = record;
  records.builds[version] = { ...records.builds[version], [platform]: build };
  writeFileSync(RECORDS, `${JSON.stringify(records, null, 2)}\n`);
  // The list people read, beside the fingerprints that the scripts read.
  const history = JSON.parse(readFileSync(HISTORY, 'utf8'));
  const numberKey = platform === 'ios' ? 'buildNumber' : 'versionCode';
  const known = history.records.some(
    (row) =>
      row.platform === platform && row.marketingVersion === version && row[numberKey] === build.buildNumber,
  );
  if (!known) {
    history.records.push({
      platform,
      marketingVersion: version,
      [numberKey]: build.buildNumber,
      gitCommit: build.commit,
      channel: 'store-candidate',
      status: 'built',
      recordedOn: build.recordedOn,
    });
    writeFileSync(HISTORY, `${JSON.stringify(history, null, 2)}\n`);
  }
  // The rules this build reads price files with, kept so that no later price
  // file is published that it would refuse (scripts/validate-catalog.ts).
  for (const file of ['pricing/types.ts', 'images/types.ts', 'video/types.ts', 'media/shared.ts']) {
    const { status, stdout } = spawnSync('git', ['show', `${build.commit}:packages/core/src/${file}`], {
      cwd: APP,
      encoding: 'utf8',
    });
    if (status !== 0) {
      console.error(`✗ could not read ${file} at ${build.commit}; run this again after git fetch`);
      process.exitCode = 1;
      continue;
    }
    const target = resolve(APP, 'store/validators', version, file);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, stdout);
  }
  console.log(
    `✓ ${platform} ${version} (${build.buildNumber}) recorded from ${build.commit.slice(0, 7)}, fingerprint ${build.fingerprint.slice(0, 12)}`,
  );
}
