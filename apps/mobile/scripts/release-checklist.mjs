#!/usr/bin/env node
/**
 * One checklist for both kinds of release. It reads and reports; it never
 * builds, publishes or submits anything.
 *
 *   node scripts/release-checklist.mjs update   before an over-the-air update
 *   node scripts/release-checklist.mjs store    before a store build
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(resolve(APP, path), 'utf8');
const { version } = JSON.parse(read('app.json')).expo;
const kind = process.argv[2];

function script(name, args = [], env = {}) {
  const result = spawnSync(process.execPath, [resolve(APP, 'scripts', name), ...args], {
    cwd: APP,
    encoding: 'utf8',
    env: { ...process.env, ...env },
  });
  return { ok: result.status === 0, detail: `${result.stdout ?? ''}${result.stderr ?? ''}`.trim() };
}

async function serverFeatures() {
  try {
    const response = await fetch('https://updates.promptspend.dev/');
    const ok = (response.headers.get('x-promptspend-features') ?? '').includes('rollout');
    return { ok, detail: ok ? '' : 'deploy updates/ before using --rollout' };
  } catch (error) {
    return { ok: false, detail: error.message };
  }
}

/** Items a script can judge, then the ones only a person can. */
const LISTS = {
  update: {
    checks: [
      ['On main, CI passed, and it fits the store builds', () => script('publish-update.mjs', ['--check'])],
      ['The update server can roll out gradually', serverFeatures],
      [
        'The signing key is on this computer (only its presence is checked)',
        () => ({
          ok: existsSync(
            process.env.PROMPTSPEND_UPDATES_KEY ??
              join(homedir(), '.promptspend/updates-signing/private-key.pem'),
          ),
        }),
      ],
    ],
    byHand: [
      'The signing key also has a copy in the password manager. Losing it ends updates for every installed build.',
      'A dry run passed: node scripts/publish-update.mjs --dry-run --message "..."',
      'Start with --rollout 10, open the app twice on a phone that got it, then --set-rollout 100.',
      'Privacy policy and store answers still describe what the app sends.',
    ],
  },
  store: {
    checks: [
      [
        `${version} is a new version, not one the stores already have`,
        () => {
          const taken = Boolean(JSON.parse(read('store/native-builds.json')).builds[version]);
          return { ok: !taken, detail: taken ? 'raise the version in app.json and package.json' : '' };
        },
      ],
      [
        'Release contract, at release strictness',
        () => script('check-release.mjs', [], { RELEASE_CHECK: '1' }),
      ],
      [
        `docs/qa has a device QA record for ${version}`,
        () => {
          const path = `docs/qa/RELEASE_${version}.md`;
          const ok = existsSync(resolve(APP, '../..', path));
          return { ok, detail: ok ? '' : `copy docs/qa/RELEASE_TEMPLATE.md to ${path} and fill it in` };
        },
      ],
    ],
    byHand: [
      "Merge bot/expo-patches if it exists: Expo's patches are held there between store builds.",
      'Run the phone smoke flows in apps/mobile/maestro on one iPhone and one Android phone.',
      'After the iPhone build: node scripts/record-store-build.mjs --platform ios --build-number <n> (Android records itself).',
      'Privacy policy, App Privacy and Data safety match the build.',
    ],
  },
};

const list = LISTS[kind];
if (!list) {
  console.error('usage: node scripts/release-checklist.mjs update | store');
  process.exit(64);
}
let failed = 0;
for (const [label, check] of list.checks) {
  const { ok, detail } = await check();
  if (!ok) failed += 1;
  console.log(`${ok ? '✓' : '✗'} ${label}`);
  if (!ok && detail) console.log(detail.replace(/^/gm, '    '));
}
console.log('\nBy hand:');
for (const item of list.byHand) console.log(`☐ ${item}`);
process.exit(failed ? 1 : 0);
