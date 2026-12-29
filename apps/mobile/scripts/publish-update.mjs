#!/usr/bin/env node
/**
 * Publish (or roll back) an over-the-air update to PromptSpend's own update
 * server, https://updates.promptspend.dev (the Worker in /updates).
 *
 *   node scripts/publish-update.mjs --message "Fix the Compare empty state"
 *   node scripts/publish-update.mjs --message "..." --platform ios
 *   node scripts/publish-update.mjs --check                may this commit be published? changes nothing
 *   node scripts/publish-update.mjs --dry-run            build, sign, verify; upload nothing
 *   node scripts/publish-update.mjs --rollout 10 --message "..."   offer it to 10% of phones
 *   node scripts/publish-update.mjs --set-rollout 50               widen that (100 finishes it)
 *   node scripts/publish-update.mjs --rollback-to-previous --message "Why"
 *   node scripts/publish-update.mjs --rollback --message "Back to the store build"
 *   node scripts/publish-update.mjs --verify             re-check what is live, change nothing
 *   node scripts/publish-update.mjs --smoke-test         publish to a throwaway version no
 *                                                        build has, verify it live, delete it
 *
 * It refuses to publish unless the commit is on main, CI has passed on that app
 * code, nothing is uncommitted, and the native parts match the store build the
 * update would reach (store/native-builds.json). A dry run reports the same
 * problems without stopping. A fix for an older store build is published from a
 * checkout of that build's commit with --not-on-main "<why>"; that skips the
 * main and CI rules, never the match with the store build.
 *
 * What it does, in order:
 *   1. Resolves the runtime version. The app uses the `appVersion` policy, so
 *      it is the `version` in app.json, and an update only ever reaches store
 *      builds of exactly that version.
 *   2. `expo export`s the JavaScript bundle and assets for each platform.
 *   3. Uploads every file to R2 under its own SHA-256, so an asset URL can
 *      never change underneath a phone that is part-way through downloading.
 *   4. Builds the manifest, signs it with the private key, and checks the
 *      signature against certs/certificate.pem, the certificate compiled into
 *      the app, before anything is published.
 *   5. Publishes the signed manifest as releases/<runtime>/<platform>.json.
 *   6. Fetches it back from the live server the way the app does and verifies
 *      the signature and every asset hash.
 *
 * Needs: a logged-in `wrangler` with R2 access to the promptspend-updates
 * bucket, and the private key at %USERPROFILE%\.promptspend\updates-signing\
 * private-key.pem (or PROMPTSPEND_UPDATES_KEY). The key is read, never printed
 * or copied. See docs/MOBILE_OTA_UPDATES.md.
 */
import { spawnSync } from 'node:child_process';
import { createHash, createPublicKey, randomUUID, sign, verify } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nativeFingerprint } from './lib/native-fingerprint.mjs';
import { commitWithPassedChecks, fitProblems, publishProblems, storeBuildFor } from './lib/release-guard.mjs';
import { changeRollout, parsePercent, previousUpdate, reissue, withRollout } from './lib/update-release.mjs';

const ORIGIN = 'https://updates.promptspend.dev';
const BUCKET = 'promptspend-updates';
const KEY_ID = 'main';
const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const REPO = resolve(APP, '../..');
const WRANGLER_DIR = join(REPO, 'updates');
const CERTIFICATE = join(APP, 'certs/certificate.pem');
const PRIVATE_KEY =
  process.env.PROMPTSPEND_UPDATES_KEY ??
  join(homedir(), '.promptspend', 'updates-signing', 'private-key.pem');

/**
 * The command-line tools this script drives, run by path with this Node.
 *
 * Not `npx`: on Windows that means `npx.cmd`, which Node will only start
 * through a shell, and a shell re-parses every argument. Running the installed
 * entry file directly passes each argument through untouched and can only run
 * the version `npm ci` put on disk.
 */
const TOOLS = {
  expo: join(APP, 'node_modules/expo/bin/cli'),
  'expo-updates': join(APP, 'node_modules/expo-updates/bin/cli.js'),
  wrangler: join(WRANGLER_DIR, 'node_modules/wrangler/bin/wrangler.js'),
};

const CONTENT_TYPES = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  ttf: 'font/ttf',
  otf: 'font/otf',
  woff: 'font/woff',
  woff2: 'font/woff2',
  json: 'application/json',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  mp4: 'video/mp4',
};

// ---------------------------------------------------------------------------

const args = parseArgs(process.argv.slice(2));
const platforms = args.platform === 'all' ? ['ios', 'android'] : [args.platform];
const certificate = createPublicKey(readFileSync(CERTIFICATE));

if (args.verify) {
  const runtimeVersion = resolveRuntimeVersion('ios');
  let ok = true;
  for (const platform of platforms) ok = (await verifyLive(platform, runtimeVersion, null)) && ok;
  process.exit(ok ? 0 : 1);
}

if (args.check) {
  await checkPublishable(
    git(['rev-parse', 'HEAD']),
    Object.fromEntries(platforms.map((p) => [p, resolveRuntimeVersion(p)])),
  );
  process.exit(0);
}

if (args.smokeTest) args.message ||= 'smoke test';
if (!args.message && !args.setRollout)
  fail('--message "<what changed>" is required (it is kept with the published record)');
if (!args.setRollout && !existsSync(PRIVATE_KEY))
  fail(`signing key not found at ${PRIVATE_KEY}; see docs/MOBILE_OTA_UPDATES.md`);
const commit = git(['rev-parse', 'HEAD']);
const runtimeVersions = Object.fromEntries(platforms.map((p) => [p, resolveRuntimeVersion(p)]));
log(`runtime version: ${JSON.stringify(runtimeVersions)}  commit: ${commit.slice(0, 7)}`);

// Widening a rollout changes who is offered an update that is already signed
// and live, so it needs neither the key nor the publishing rules.
if (args.setRollout) {
  for (const platform of platforms) {
    const live = readRelease(platform, runtimeVersions[platform]);
    const record = attempt(() => changeRollout(live, args.setRollout));
    if (args.dryRun) continue;
    r2PutText(releaseKey(platform, runtimeVersions[platform]), JSON.stringify(record));
    log(`${platform} ${runtimeVersions[platform]}: offered to ${args.setRollout}% of phones`);
  }
  process.exit(0);
}

// Going back must stay possible at any time, so only new code is checked.
if (!args.rollback && !args.rollbackToPrevious && !args.smokeTest)
  await checkPublishable(commit, runtimeVersions);
if (args.rollout && args.rollout < 100 && !(await serverSupportsRollouts())) {
  const message =
    'the update server is an older version that would send this to every phone; deploy updates/ first';
  if (args.dryRun) log(`would refuse: ${message}`);
  else fail(message);
}
const privateKey = readFileSync(PRIVATE_KEY);

if (args.rollback) {
  for (const platform of platforms) {
    const directive = JSON.stringify({
      type: 'rollBackToEmbedded',
      parameters: { commitTime: new Date().toISOString() },
    });
    const record = { kind: 'rollback', directive, signature: signAndCheck(directive) };
    publishRecord(platform, runtimeVersions[platform], record, { directive: JSON.parse(directive) });
  }
  log('rollback published: phones on these builds return to the code they shipped with on next launch');
  process.exit(0);
}

if (args.rollbackToPrevious) {
  for (const platform of platforms) {
    const runtimeVersion = runtimeVersions[platform];
    const previous = previousUpdate(readHistory(platform, runtimeVersion));
    if (!previous) {
      log(
        `${platform} ${runtimeVersion}: no earlier update to return to; use --rollback for the store build`,
      );
      continue;
    }
    const earlier = JSON.parse(r2GetText(historyKey(platform, runtimeVersion, previous.stamp)));
    const id = randomUUID();
    const manifest = reissue(earlier.manifest, id, new Date().toISOString());
    const record = { kind: 'update', manifest, signature: signAndCheck(manifest) };
    log(
      `${platform}: returning to "${previous.message}" (${previous.commit.slice(0, 7)}, ${previous.publishedAt})`,
    );
    publishRecord(platform, runtimeVersion, record, { id }, previous);
    if (!args.dryRun && !(await verifyLive(platform, runtimeVersion, id))) {
      fail(`${platform}: the live server does not return what was just published`);
    }
  }
  process.exit(0);
}

const out = mkdtempSync(join(tmpdir(), 'promptspend-update-'));
try {
  run('npx', ['expo', 'export', ...platforms.flatMap((p) => ['--platform', p]), '--output-dir', out], APP);
  const metadata = JSON.parse(readFileSync(join(out, 'metadata.json'), 'utf8'));
  const expoClient = JSON.parse(run('npx', ['expo', 'config', '--type', 'public', '--json'], APP, true));

  for (const platform of platforms) {
    const files = metadata.fileMetadata?.[platform];
    if (!files?.bundle) fail(`expo export produced no ${platform} bundle`);
    const runtimeVersion = runtimeVersions[platform];

    const launchAsset = describe(out, files.bundle, null, true);
    const assets = files.assets.map((entry) => describe(out, entry.path, entry.ext, false));

    const manifest = JSON.stringify({
      id: randomUUID(),
      createdAt: new Date().toISOString(),
      runtimeVersion,
      launchAsset: strip(launchAsset),
      assets: assets.map(strip),
      metadata: {},
      // expo-constants reads the app config from here once an update is
      // running (expo-linking's scheme, for one), exactly as EAS does.
      extra: { expoClient },
    });
    const signed = { kind: 'update', manifest, signature: signAndCheck(manifest) };
    const record =
      args.rollout && args.rollout < 100
        ? attempt(() => withRollout(signed, readRelease(platform, runtimeVersion), args.rollout))
        : signed;

    log(`${platform}: ${1 + assets.length} files, ${kb([launchAsset, ...assets])} KB`);
    if (args.dryRun) continue;
    for (const file of [launchAsset, ...assets]) {
      r2Put(`assets/${file.hash}`, file.source, file.contentType);
    }
    publishRecord(platform, runtimeVersion, record, { id: JSON.parse(manifest).id });
    if (!(await verifyLive(platform, runtimeVersion, JSON.parse(manifest).id))) {
      fail(`${platform}: the live server does not return what was just published`);
    }
  }
  if (args.smokeTest) {
    for (const platform of platforms) r2Delete(`releases/smoke-test/${platform}.json`);
    log('smoke test passed; its release records are deleted (content-addressed assets stay, unreferenced)');
  } else {
    log(args.dryRun ? 'dry run complete: built, signed and verified locally; nothing uploaded' : 'published');
  }
} finally {
  rmSync(out, { recursive: true, force: true });
}

// ---------------------------------------------------------------------------

/** Everything a manifest says about one file, plus where it lives locally. */
function describe(root, path, ext, isLaunchAsset) {
  const source = join(root, path);
  const bytes = readFileSync(source);
  const hash = createHash('sha256').update(bytes).digest('base64url');
  return {
    source,
    size: bytes.length,
    hash,
    key: createHash('md5').update(bytes).digest('hex'),
    contentType: isLaunchAsset
      ? 'application/javascript'
      : (CONTENT_TYPES[ext] ?? 'application/octet-stream'),
    ...(isLaunchAsset ? {} : { fileExtension: `.${ext}` }),
    url: `${ORIGIN}/assets/${hash}`,
  };
}

function strip({ source: _source, size: _size, ...asset }) {
  return asset;
}

/** Sign with the private key, then prove the app's certificate accepts it. */
function signAndCheck(body) {
  const signature = sign('sha256', Buffer.from(body), privateKey).toString('base64');
  if (!verify('sha256', Buffer.from(body), certificate, Buffer.from(signature, 'base64'))) {
    fail('the private key does not match certs/certificate.pem; the app would reject this update');
  }
  return signature;
}

function publishRecord(platform, runtimeVersion, record, summary, restored = null) {
  const at = new Date().toISOString();
  const body = JSON.stringify(record);
  // Going back publishes earlier code, so its history names that code's commit.
  const from = restored?.commit ?? commit;
  const history = JSON.stringify({
    ...record,
    publishedAt: at,
    commit: from,
    message: args.message,
    ...(args.notOnMain ? { notOnMain: args.notOnMain } : {}),
  });
  if (args.dryRun) return;
  const stamp = at.replace(/[:.]/g, '-');
  if (!args.smokeTest) {
    r2PutText(historyKey(platform, runtimeVersion, stamp), history);
    const manifest = record.manifest ? JSON.parse(record.manifest) : null;
    const entries = readHistory(platform, runtimeVersion);
    entries.push({
      stamp,
      kind: record.kind,
      ...(manifest ? { id: manifest.id, bundle: manifest.launchAsset.hash } : {}),
      commit: from,
      message: args.message,
      publishedAt: at,
      ...(restored ? { restores: restored.restores ?? restored.stamp } : {}),
    });
    r2PutText(historyKey(platform, runtimeVersion, 'index'), JSON.stringify(entries));
  }
  // Last, so a failure part-way leaves phones on the previous release.
  r2PutText(releaseKey(platform, runtimeVersion), body);
  log(`${platform} ${runtimeVersion}: ${JSON.stringify(summary)}`);
}

function releaseKey(platform, runtimeVersion) {
  return `releases/${runtimeVersion}/${platform}.json`;
}

function historyKey(platform, runtimeVersion, stamp) {
  return `history/${runtimeVersion}/${platform}/${stamp}.json`;
}

function readRelease(platform, runtimeVersion) {
  return JSON.parse(r2GetText(releaseKey(platform, runtimeVersion)) ?? 'null');
}

function readHistory(platform, runtimeVersion) {
  return JSON.parse(r2GetText(historyKey(platform, runtimeVersion, 'index')) ?? '[]');
}

/** Refuse (or, on a dry run, report) anything that should not reach phones. */
async function checkPublishable(commit, runtimeVersions) {
  const records = JSON.parse(readFileSync(join(APP, 'store/native-builds.json'), 'utf8'));
  const fit = [];
  for (const platform of platforms) {
    const version = runtimeVersions[platform];
    fit.push(
      ...fitProblems({
        version,
        platform,
        build: storeBuildFor(records, version, platform),
        current: await nativeFingerprint(APP, platform),
      }),
    );
  }
  const dirty = Boolean(git(['status', '--porcelain', '--', '.', '../../packages/core']));
  let onMain = true;
  let checkedCommit = commit;
  if (!args.notOnMain) {
    git(['fetch', '--quiet', 'origin', 'main']);
    onMain = isAncestor(commit, 'origin/main');
    const passed = JSON.parse(
      run(
        'gh',
        [
          'run',
          'list',
          '--workflow',
          'ci.yml',
          '--branch',
          'main',
          '--status',
          'success',
          '--limit',
          '50',
          '--json',
          'headSha',
        ],
        APP,
        true,
      ),
    ).map((entry) => entry.headSha);
    checkedCommit = commitWithPassedChecks(
      passed,
      (sha) => isAncestor(sha, commit) && sameAppCode(sha, commit),
    );
  }
  const problems = publishProblems({ dirty, onMain, checkedCommit, commit, fit });
  if (problems.length === 0) {
    log(
      `checks: fits the store build${args.notOnMain ? '' : `, on main, CI passed at ${checkedCommit.slice(0, 7)}`}`,
    );
    return;
  }
  if (!args.dryRun) fail(problems.join('\n✗ '));
  for (const problem of problems) log(`would refuse: ${problem}`);
}

function isAncestor(older, newer) {
  return spawnSync('git', ['merge-base', '--is-ancestor', older, newer], { cwd: APP }).status === 0;
}

function sameAppCode(a, b) {
  return (
    spawnSync('git', ['diff', '--quiet', a, b, '--', '.', '../../packages/core'], { cwd: APP }).status === 0
  );
}

async function serverSupportsRollouts() {
  const response = await fetch(`${ORIGIN}/`);
  return (response.headers.get('x-promptspend-features') ?? '').split(/,\s*/).includes('rollout');
}

function attempt(action) {
  try {
    return action();
  } catch (error) {
    return fail(error.message);
  }
}

/**
 * Ask the live server exactly what a phone asks, and check the answer the way
 * expo-updates does: signature against the app's certificate, then every
 * asset against the hash the manifest promises.
 */
async function verifyLive(platform, runtimeVersion, expectedId) {
  const response = await fetch(`${ORIGIN}/manifest`, {
    headers: {
      'expo-protocol-version': '1',
      'expo-platform': platform,
      'expo-runtime-version': runtimeVersion,
      accept: 'application/expo+json;q=0.9, application/json;q=0.8, multipart/mixed',
      'expo-expect-signature': `sig, keyid="${KEY_ID}", alg="rsa-v1_5-sha256"`,
      // The first group is in every gradual rollout, so this sees the newest.
      'expo-extra-params': 'rollout-group="0"',
    },
  });
  if (response.status === 204) {
    log(`${platform} ${runtimeVersion}: nothing published (phones run the code they shipped with)`);
    return expectedId === null;
  }
  const boundary = /boundary=([^;]+)/.exec(response.headers.get('content-type') ?? '')?.[1];
  if (response.status !== 200 || !boundary) {
    console.error(`${platform}: unexpected reply ${response.status} ${response.headers.get('content-type')}`);
    return false;
  }
  const raw = Buffer.from(await response.arrayBuffer()).toString('utf8');
  for (const chunk of raw.split(`--${boundary}`).slice(1, -1)) {
    const [head, ...rest] = chunk.replace(/^\r\n/, '').split('\r\n\r\n');
    const body = rest.join('\r\n\r\n').replace(/\r\n$/, '');
    const name = /name="([^"]+)"/.exec(head)?.[1];
    if (name !== 'manifest' && name !== 'directive') continue;
    const signature = /expo-signature:.*sig="([^"]+)"/i.exec(head)?.[1] ?? '';
    if (!verify('sha256', Buffer.from(body), certificate, Buffer.from(signature, 'base64'))) {
      console.error(`${platform}: the ${name} signature does not verify against certs/certificate.pem`);
      return false;
    }
    if (name === 'directive') {
      log(`${platform} ${runtimeVersion}: rollback directive live and signed (${JSON.parse(body).type})`);
      return expectedId === null;
    }
    const manifest = JSON.parse(body);
    if (expectedId && manifest.id !== expectedId) {
      console.error(`${platform}: live manifest is ${manifest.id}, expected ${expectedId}`);
      return false;
    }
    for (const asset of [manifest.launchAsset, ...manifest.assets]) {
      const bytes = Buffer.from(await (await fetch(asset.url)).arrayBuffer());
      if (createHash('sha256').update(bytes).digest('base64url') !== asset.hash) {
        console.error(`${platform}: asset ${asset.key} does not match its hash`);
        return false;
      }
    }
    log(
      `${platform} ${runtimeVersion}: live update ${manifest.id} verified (signature + ${1 + manifest.assets.length} files)`,
    );
    return true;
  }
  console.error(`${platform}: reply had no manifest or directive part`);
  return false;
}

function resolveRuntimeVersion(platform) {
  // A version string no store build will ever carry: the whole pipeline runs
  // for real against the live server, and no phone can receive the result.
  if (args.smokeTest) return 'smoke-test';
  const out = run('npx', ['expo-updates', 'runtimeversion:resolve', '--platform', platform], APP, true);
  const runtimeVersion = JSON.parse(out.slice(out.indexOf('{'))).runtimeVersion;
  if (typeof runtimeVersion !== 'string' || !runtimeVersion)
    fail(`could not resolve the ${platform} runtime version`);
  return runtimeVersion;
}

function r2Put(key, file, contentType) {
  run(
    'npx',
    [
      'wrangler',
      'r2',
      'object',
      'put',
      `${BUCKET}/${key}`,
      '--file',
      file,
      '--content-type',
      contentType,
      '--remote',
    ],
    WRANGLER_DIR,
    true,
  );
}

/** The object's text, or null when it does not exist. Any other failure stops. */
function r2GetText(key) {
  const folder = mkdtempSync(join(tmpdir(), 'promptspend-record-'));
  const file = join(folder, 'record.json');
  try {
    const result = spawnSync(
      process.execPath,
      [tool('wrangler'), 'r2', 'object', 'get', `${BUCKET}/${key}`, '--file', file, '--remote'],
      { cwd: WRANGLER_DIR, encoding: 'utf8' },
    );
    if (result.status === 0) return readFileSync(file, 'utf8');
    const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
    if (/key does not exist|not found|\b404\b/i.test(output)) return null;
    return fail(`could not read ${key}\n${output.trim()}`);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

function r2Delete(key) {
  run('npx', ['wrangler', 'r2', 'object', 'delete', `${BUCKET}/${key}`, '--remote'], WRANGLER_DIR, true);
}

function r2PutText(key, text) {
  const file = join(mkdtempSync(join(tmpdir(), 'promptspend-record-')), 'record.json');
  writeFileSync(file, text);
  try {
    r2Put(key, file, 'application/json');
  } finally {
    rmSync(dirname(file), { recursive: true, force: true });
  }
}

function run(command, commandArgs, cwd, quiet = false) {
  const [file, argv] =
    command === 'npx'
      ? [process.execPath, [tool(commandArgs[0]), ...commandArgs.slice(1)]]
      : [command, commandArgs];
  const result = spawnSync(file, argv, {
    cwd,
    encoding: 'utf8',
    stdio: quiet ? ['ignore', 'pipe', 'pipe'] : ['ignore', 'pipe', 'inherit'],
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.status !== 0) {
    fail(`${command} ${commandArgs.slice(0, 3).join(' ')} failed
${(result.stderr ?? result.error?.message ?? '').trim()}`);
  }
  return result.stdout;
}

function tool(name) {
  const path = TOOLS[name];
  if (!path || !existsSync(path)) {
    fail(`${name} is not installed; run npm ci in ${name === 'wrangler' ? 'updates/' : 'apps/mobile/'}`);
  }
  return path;
}

function git(gitArgs) {
  return run('git', gitArgs, APP, true).trim();
}

function kb(files) {
  return Math.round(files.reduce((total, file) => total + file.size, 0) / 1024);
}

function parseArgs(argv) {
  const parsed = {
    platform: 'all',
    dryRun: false,
    rollback: false,
    verify: false,
    check: false,
    rollbackToPrevious: false,
    notOnMain: '',
    rollout: 0,
    setRollout: 0,
    smokeTest: false,
    message: '',
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--dry-run') parsed.dryRun = true;
    else if (arg === '--rollback') parsed.rollback = true;
    else if (arg === '--verify') parsed.verify = true;
    else if (arg === '--check') parsed.check = true;
    else if (arg === '--rollback-to-previous') parsed.rollbackToPrevious = true;
    else if (arg === '--rollout') parsed.rollout = attempt(() => parsePercent(argv[++i]));
    else if (arg === '--set-rollout') parsed.setRollout = attempt(() => parsePercent(argv[++i]));
    else if (arg === '--not-on-main') {
      parsed.notOnMain = argv[++i] ?? '';
      if (!parsed.notOnMain || parsed.notOnMain.startsWith('--')) fail('--not-on-main needs a reason');
    } else if (arg === '--smoke-test') parsed.smokeTest = true;
    else if (arg === '--message') parsed.message = argv[++i] ?? '';
    else if (arg === '--platform') parsed.platform = argv[++i] ?? '';
    else fail(`unknown argument ${arg}`);
  }
  if (!['ios', 'android', 'all'].includes(parsed.platform)) fail('--platform must be ios, android or all');
  return parsed;
}

function log(message) {
  console.log(`• ${message}`);
}

function fail(message) {
  console.error(`✗ ${message}`);
  process.exit(1);
}
