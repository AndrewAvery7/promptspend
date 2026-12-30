import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { nativeFingerprint } from './lib/native-fingerprint.mjs';
import { fitProblems, storeBuildFor } from './lib/release-guard.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const APP = JSON.parse(readFileSync(resolve(ROOT, 'app.json'), 'utf8')).expo;
const EAS = JSON.parse(readFileSync(resolve(ROOT, 'eas.json'), 'utf8'));
const PACKAGE = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8'));
const STORE = JSON.parse(readFileSync(resolve(ROOT, 'store/metadata.en-US.json'), 'utf8'));
const problems = [];

// Host/CI preflight only. This script deliberately reads store/privacy/QA
// evidence outside apps/mobile; .easignore then removes those non-build inputs
// from the upload. It must run before archive creation, not as an EAS hook.

function fail(message) {
  problems.push(message);
}

function requireFile(path) {
  try {
    return readFileSync(resolve(ROOT, path));
  } catch {
    fail(`${path} is missing`);
    return null;
  }
}

function sourceFiles(directory) {
  return readdirSync(resolve(ROOT, directory), { withFileTypes: true }).flatMap((entry) => {
    const path = `${directory}/${entry.name}`;
    return entry.isDirectory() ? sourceFiles(path) : [path];
  });
}

// Every module in src/app is interpreted by Expo Router as a screen. A layout
// helper there created a sixth, malformed bottom-tab entry on Android.
if (sourceFiles('src/app').includes('src/app/tabBarLayout.ts')) {
  fail('tab-bar layout helper must stay outside the Expo Router route directory');
}
const tabLayout = requireFile('src/app/_layout.tsx')?.toString('utf8') ?? '';
if (!tabLayout.includes("from '@/lib/tabBarLayout'")) {
  fail('tab navigator must import its layout helper from src/lib, not src/app');
}

function png(path, width, height, alpha) {
  const bytes = requireFile(path);
  if (!bytes) return;
  if (bytes.subarray(1, 4).toString('ascii') !== 'PNG') {
    fail(`${path} is not a PNG`);
    return;
  }
  const actualWidth = bytes.readUInt32BE(16);
  const actualHeight = bytes.readUInt32BE(20);
  const colorType = bytes[25];
  const hasAlpha = colorType === 4 || colorType === 6;
  if (actualWidth !== width || actualHeight !== height) {
    fail(`${path} is ${actualWidth}x${actualHeight}; expected ${width}x${height}`);
  }
  if (alpha === false && hasAlpha) fail(`${path} has an alpha channel; store artwork must be opaque`);
  if (alpha === true && !hasAlpha) fail(`${path} has no alpha channel; transparent artwork is expected`);
}

png('assets/images/icon.png', 1024, 1024, false);
png('assets/images/android-icon-foreground.png', 1024, 1024, true);
png('assets/images/android-icon-monochrome.png', 1024, 1024, true);
png('assets/images/splash-icon.png', 512, 512, true);
png('assets/images/splash-icon-dark.png', 512, 512, true);
png('store/assets/google-play/feature-graphic.png', 1024, 500, false);
png('store/assets/google-play/play-icon.png', 512, 512, false);

for (const file of [
  'assets/fonts/ibm-plex-sans-400.ttf',
  'assets/fonts/ibm-plex-sans-600.ttf',
  'assets/fonts/jetbrains-mono-400.ttf',
  'assets/fonts/jetbrains-mono-700.ttf',
  'assets/fonts/space-grotesk-500.ttf',
  'assets/fonts/space-grotesk-700.ttf',
  'assets/fonts/LICENSE-IBM-PLEX-SANS.txt',
  'assets/fonts/LICENSE-JETBRAINS-MONO.txt',
  'assets/fonts/LICENSE-SPACE-GROTESK.txt',
]) {
  requireFile(file);
}

if (APP.name !== 'PromptSpend') fail('app name must remain PromptSpend');
if (APP.version !== '0.2.7') fail(`unexpected release version ${APP.version}`);
if (APP.ios?.bundleIdentifier !== 'com.promptspend.app') fail('iOS bundle identifier drifted');
if (APP.android?.package !== 'com.promptspend.app') fail('Android package name drifted');
if (APP.ios?.supportsTablet !== true) fail('iPad support must remain enabled');
if (APP.userInterfaceStyle !== 'automatic') fail('system light/dark support must remain enabled');
if (APP.ios?.infoPlist?.ITSAppUsesNonExemptEncryption !== false) {
  fail('export-compliance declaration is missing or changed');
}
if (APP.android?.allowBackup !== false) fail('Android backup must remain disabled for local scenario data');
// React Native 0.88 only listens for the preview gesture on Android 16. With it
// on, Back on Android 13 to 15 never reaches the app and closes it.
if (APP.android?.predictiveBackGestureEnabled !== false) {
  fail('Android predictive back must stay off until React Native handles it on Android 13 to 15');
}
if (!APP.ios?.associatedDomains?.includes('applinks:promptspend.com')) {
  fail('iOS Associated Domains must include applinks:promptspend.com');
}
const estimateAppLink = APP.android?.intentFilters?.find(
  (filter) =>
    filter?.action === 'VIEW' &&
    filter?.autoVerify === true &&
    filter?.category?.includes('BROWSABLE') &&
    filter?.category?.includes('DEFAULT') &&
    filter?.data?.some(
      (entry) =>
        entry?.scheme === 'https' && entry?.host === 'promptspend.com' && entry?.pathPrefix === '/estimate',
    ),
);
if (!estimateAppLink) fail('Android verified App Link configuration for /estimate is missing');
if (!APP.plugins?.includes('./plugins/with-android-data-protection')) {
  fail('Android cloud-backup and device-transfer protection plugin is missing');
}
if (APP.android?.usesCleartextTraffic === true) fail('Android cleartext network traffic must not be enabled');
if (PACKAGE.dependencies?.['react-native-webview'] !== '14.0.1') {
  fail('react-native-webview must stay on the Expo SDK 58 supported version');
}
if (Array.isArray(APP.android?.permissions) && APP.android.permissions.length > 0) {
  fail('launch build must not request explicit Android runtime permissions');
}
const iosUsageDescriptions = Object.keys(APP.ios?.infoPlist ?? {}).filter((key) =>
  /^NS.*UsageDescription$/.test(key),
);
if (iosUsageDescriptions.length > 0) {
  fail(`launch build contains unexpected iOS permission descriptions: ${iosUsageDescriptions.join(', ')}`);
}
// Over-the-air updates come only from PromptSpend's own server and only when
// signed. Expo's hosted service (u.expo.dev) would add a third party that sees
// every launch, which the privacy policy does not allow; an unsigned setup
// would let whoever controlled the server run code on every phone.
if (APP.updates?.url !== 'https://updates.promptspend.dev/manifest') {
  fail('updates.url must be the self-hosted server https://updates.promptspend.dev/manifest');
}
if (APP.updates?.enabled === false) fail('updates must stay enabled once the release carries expo-updates');
if (APP.runtimeVersion?.policy !== 'appVersion') {
  fail('runtimeVersion must use the appVersion policy the publish script and runbook assume');
}
if (
  APP.updates?.codeSigningCertificate !== './certs/certificate.pem' ||
  APP.updates?.codeSigningMetadata?.keyid !== 'main' ||
  APP.updates?.codeSigningMetadata?.alg !== 'rsa-v1_5-sha256'
) {
  fail('update code signing must be configured with certs/certificate.pem, keyid main, rsa-v1_5-sha256');
}
const updatesCertificate = requireFile('certs/certificate.pem')?.toString('utf8') ?? '';
if (updatesCertificate && !updatesCertificate.includes('BEGIN CERTIFICATE')) {
  fail('certs/certificate.pem is not a PEM certificate');
}
if (/PRIVATE KEY/.test(updatesCertificate)) fail('certs/certificate.pem contains a private key');
// The repo ignores *.pem, and EAS builds read .easignore rather than
// .gitignore. Both need an exception for this one file, or the build ships no
// certificate and every signed update is refused.
if (!/^!certs\/certificate\.pem$/m.test(requireFile('.gitignore')?.toString('utf8') ?? '')) {
  fail('apps/mobile/.gitignore must un-ignore certs/certificate.pem');
}
if (
  !/^!apps\/mobile\/certs\/certificate\.pem$/m.test(requireFile('../../.easignore')?.toString('utf8') ?? '')
) {
  fail('.easignore must un-ignore apps/mobile/certs/certificate.pem so EAS builds embed it');
}
for (const file of sourceFiles('certs')) {
  if (file !== 'certs/certificate.pem') fail(`${file} must not be committed next to the update certificate`);
}
if (EAS.build?.production?.channel || EAS.build?.preview?.channel) {
  fail('EAS build channels belong to EAS Update; this app is served by its own update server');
}
if (
  !/updates\.promptspend\.dev/.test(
    requireFile('../../src/content/information/privacy.md')?.toString('utf8') ?? '',
  )
) {
  fail('privacy policy must disclose the app-update check to updates.promptspend.dev');
}
if (EAS.submit?.production?.ios?.ascAppId !== '6800386428') fail('App Store Connect app id drifted');
if (EAS.cli?.appVersionSource !== 'remote') fail('EAS appVersionSource must remain remote');
if (EAS.build?.production?.autoIncrement !== true)
  fail('production build auto-increment must remain enabled');
for (const profile of ['development', 'preview', 'production']) {
  if (EAS.build?.[profile]?.env?.EXPO_PUBLIC_ALERTS_API !== 'https://api.promptspend.dev') {
    fail(`${profile} alerts API must be pinned to https://api.promptspend.dev`);
  }
}

// Once a store build of this version exists, over-the-air updates published from
// here reach it. A native change (a package, app.json, a plugin, an icon) must
// therefore arrive together with a new version, never under the old one.
const BUILDS = JSON.parse(requireFile('store/native-builds.json')?.toString('utf8') ?? '{}');
for (const version of Object.keys(BUILDS.builds ?? {})) {
  // scripts/validate-catalog.ts holds every new price file to these.
  requireFile(`store/validators/${version}/pricing/types.ts`);
}
for (const platform of ['ios', 'android']) {
  const build = storeBuildFor(BUILDS, APP.version, platform);
  if (!build) continue;
  const current = await nativeFingerprint(ROOT, platform);
  for (const problem of fitProblems({ version: APP.version, platform, build, current })) fail(problem);
}

const utf8Bytes = (value) => Buffer.byteLength(value, 'utf8');
const limits = [
  ['store name', STORE.name, 30, 'characters'],
  ['Apple subtitle', STORE.apple?.subtitle, 30, 'characters'],
  ['Apple promotional text', STORE.apple?.promotionalText, 170, 'characters'],
  ['Apple keywords', STORE.apple?.keywords, 100, 'bytes'],
  ['Apple description', STORE.apple?.description, 4000, 'characters'],
  ['Google short description', STORE.google?.shortDescription, 80, 'characters'],
  ['Google full description', STORE.google?.fullDescription, 4000, 'characters'],
];
for (const [label, value, limit, unit] of limits) {
  if (typeof value !== 'string' || value.trim() === '') {
    fail(`${label} is missing`);
    continue;
  }
  const length = unit === 'bytes' ? utf8Bytes(value) : [...value].length;
  if (length > limit) fail(`${label} is ${length} ${unit}; limit is ${limit}`);
}
for (const key of ['supportUrl', 'marketingUrl', 'privacyPolicyUrl']) {
  if (!/^https:\/\//.test(STORE[key] ?? '')) fail(`${key} must be an absolute HTTPS URL`);
}
if (STORE.supportEmail !== 'info@promptspend.com') fail('support email drifted');

for (const dependency of [
  'expo-camera',
  'expo-contacts',
  'expo-location',
  'expo-media-library',
  'expo-notifications',
  'react-native-permissions',
]) {
  if (PACKAGE.dependencies?.[dependency]) {
    fail(`${dependency} was added, but the launch privacy contract allows no sensitive permissions`);
  }
}

// App Tracking Transparency (owner decision 2026-11-29: the advertising ID is
// on). The one permission the app asks for; Apple shows this text in the
// prompt, so it must be there and say what it is for.
if (PACKAGE.dependencies?.['expo-tracking-transparency']) {
  const plugin = (APP.plugins ?? []).find(
    (entry) => Array.isArray(entry) && entry[0] === 'expo-tracking-transparency',
  );
  const text = plugin?.[1]?.userTrackingPermission ?? '';
  if (
    !/Google Analytics and Meta/.test(text) ||
    !/Neither ever receives anything you type or paste/.test(text)
  ) {
    fail(
      'expo-tracking-transparency needs a userTrackingPermission that names Google Analytics and Meta and the paste promise',
    );
  }
}

// Facebook SDK (owner decision 2026-11-29, app 0.2.2): its automatic start,
// automatic events and advertiser-ID collection stay off in the native config,
// so only src/lib/adTools.ts turns them on (iPhone: after App Tracking
// Transparency Allow), and it must not write its own tracking-prompt text.
if (PACKAGE.dependencies?.['react-native-fbsdk-next']) {
  const plugin = (APP.plugins ?? []).find(
    (entry) => Array.isArray(entry) && entry[0] === 'react-native-fbsdk-next',
  );
  const config = plugin?.[1] ?? {};
  if (
    config.appID !== '1009646958884508' ||
    !/^[0-9a-f]{32}$/.test(config.clientToken ?? '') ||
    config.isAutoInitEnabled !== false ||
    config.autoLogAppEventsEnabled !== false ||
    config.advertiserIDCollectionEnabled !== false ||
    config.iosUserTrackingPermission !== false
  ) {
    fail(
      'react-native-fbsdk-next must keep auto-init, automatic events and advertiser-ID collection off, and no prompt text of its own',
    );
  }
}

// Crash reports (owner decision 2026-12-30, app 0.2.7): the same Firebase
// version as the rest, nothing collected before the saved switch is read, and
// no Android report that copies the app's memory.
if (PACKAGE.dependencies?.['@react-native-firebase/crashlytics']) {
  const settings = JSON.parse(requireFile('firebase.json')?.toString('utf8') ?? '{}')['react-native'] ?? {};
  if (
    PACKAGE.dependencies['@react-native-firebase/crashlytics'] !==
    PACKAGE.dependencies['@react-native-firebase/app']
  ) {
    fail('@react-native-firebase/crashlytics must be the same exact version as @react-native-firebase/app');
  }
  if (
    settings.crashlytics_auto_collection_enabled !== false ||
    settings.crashlytics_is_error_generation_on_js_crash_enabled !== false
  ) {
    fail('firebase.json must start with crash reports off and JavaScript error messages out of them');
  }
  for (const plugin of ['@react-native-firebase/crashlytics', './plugins/with-crash-report-limits']) {
    if (!APP.plugins?.includes(plugin)) fail(`${plugin} is missing from the app.json plugins`);
  }
}

for (const path of sourceFiles('src')) {
  if (!/\.[cm]?[jt]sx?$/.test(path) || /\.web\.[cm]?[jt]sx?$/.test(path)) continue;
  const source = requireFile(path)?.toString('utf8') ?? '';
  if (source.includes('expo-router/head')) {
    fail(`${path} imports Expo Head on native; keep web document metadata in a .web module`);
  }
}

const easIgnore = requireFile('../../.easignore')?.toString('utf8') ?? '';
for (const pattern of [
  '.env',
  'referrers-*.json',
  'credentials.json',
  'google-services.json',
  'GoogleService-Info.plist',
  '*.jks',
  '*.p8',
  '*.p12',
  '*.mobileprovision',
]) {
  if (!easIgnore.split(/\r?\n/).includes(pattern)) {
    fail(`.easignore must exclude ${pattern}`);
  }
}

for (const path of [
  '../../worker/src/turnstile-page.ts',
  '../../src/content/information/privacy.md',
  '../../src/content/information/support.md',
  '../../docs/STORE_RELEASE_PACKAGE.md',
  '../../docs/STORE_SCREENSHOTS.md',
  '../../docs/MOBILE_BETA_QA.md',
  '../../docs/MOBILE_RELEASE_RUNBOOK.md',
  'assets/images/favicon.png',
  'plugins/with-android-data-protection.js',
  'store/build-history.json',
  'store/linking/apple-app-site-association.template.json',
  'store/linking/assetlinks.template.json',
  'scripts/prepare-associated-domain-files.mjs',
  '../../public/.well-known/apple-app-site-association',
  '../../public/.well-known/assetlinks.json',
  '../../public/estimate/index.html',
]) {
  requireFile(path);
}

const appleAssociation = JSON.parse(
  requireFile('../../public/.well-known/apple-app-site-association')?.toString('utf8') ?? '{}',
);
const appleAppIds = appleAssociation?.applinks?.details?.flatMap((detail) => detail.appIDs ?? []) ?? [];
if (!appleAppIds.some((appId) => /^[A-Z0-9]{10}\.com\.promptspend\.app$/.test(appId))) {
  fail('Apple association file must contain the organization Team ID and iOS bundle identifier');
}

const androidAssociation = JSON.parse(
  requireFile('../../public/.well-known/assetlinks.json')?.toString('utf8') ?? '[]',
);
const androidTarget = androidAssociation.find(
  (statement) =>
    statement?.target?.namespace === 'android_app' && statement.target.package_name === APP.android.package,
);
if (
  !androidTarget?.target?.sha256_cert_fingerprints?.some((fingerprint) =>
    /^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(fingerprint),
  )
) {
  fail('Android association file must contain the final Play App Signing SHA-256 fingerprint');
}

const privacy = requireFile('../../src/content/information/privacy.md')?.toString('utf8') ?? '';
const releasePackage = requireFile('../../docs/STORE_RELEASE_PACKAGE.md')?.toString('utf8') ?? '';
const security = requireFile('SECURITY.md')?.toString('utf8') ?? '';
const metadataText = JSON.stringify(STORE);
for (const [label, source] of [
  ['privacy policy', privacy],
  ['store release package', releasePackage],
  ['store metadata', metadataText],
]) {
  if (!/email address/i.test(source) || !/alert/i.test(source)) {
    fail(`${label} must disclose optional email alerts and email-address processing`);
  }
}
for (const staleClaim of ['we do not collect data from this app', 'No account exists']) {
  if (releasePackage.includes(staleClaim)) fail(`store release package contains stale claim: ${staleClaim}`);
}
if (!/Email Address[\s\S]{0,220}App Functionality/i.test(releasePackage)) {
  fail('Apple privacy draft must classify Email Address for App Functionality');
}
if (
  !/device-transfer|device transfer/i.test(
    requireFile('plugins/with-android-data-protection.js')?.toString('utf8') ?? '',
  )
) {
  fail('Android data-protection plugin must explicitly exclude device transfer');
}
// The triage's age is the one verdict here the calendar decides rather than
// the commit. It gates a release (RELEASE_CHECK=1, set by the runbook), where
// a stale triage is a real defect. On an ordinary push or pull request it only
// warns: on 2026-09-05 it turned this job red on every PR for nothing the PR
// had done. mobile-audit.yml keeps the date current weekly by re-running the
// audit and moving the date only when the findings are unchanged.
const securityReviewed = security.match(/Last reviewed:\s+([A-Za-z]+ \d{1,2}, \d{4})/i)?.[1];
if (!securityReviewed) {
  fail('SECURITY.md has no "Last reviewed" date');
} else if (!/<!-- audit-fingerprint: [0-9a-f]{12} /.test(security)) {
  fail('SECURITY.md carries no audit fingerprint — run scripts/audit-triage.mjs --stamp after triaging');
} else {
  // "; N accepted" counts high findings that trace only to advisories reviewed
  // in audit-accepted.json; audit-triage.mjs writes it and is the only judge of
  // which findings it covers.
  const stamped =
    /<!-- audit-fingerprint: [0-9a-f]{12} \((\d+) findings: (\d+) moderate, (\d+) high, (\d+) critical(?:; (\d+) accepted)?\)/.exec(
      security,
    );
  const accepted = stamped ? Number(stamped[5] ?? 0) : 0;
  const serious = stamped ? Number(stamped[3]) + Number(stamped[4]) - accepted : 0;
  if (serious > 0) {
    const message = `SECURITY.md records ${serious} high/critical advisories not covered by a reviewed acceptance; the standing policy blocks a release until they are assessed and fixed`;
    if (process.env.RELEASE_CHECK === '1') fail(message);
    else console.warn(`⚠ ${message}`);
  }
  // An acceptance that lapsed after the record was stamped no longer covers
  // anything; the next weekly run would escalate it, and a release must not
  // ship in the gap.
  if (accepted > 0) {
    const now = new Date().toISOString().slice(0, 10);
    const lapsed = (
      JSON.parse(readFileSync(resolve(ROOT, 'audit-accepted.json'), 'utf8')).accepted ?? []
    ).filter((entry) => !(entry.reviewBy >= now));
    if (lapsed.length) {
      const message = `audit-accepted.json review date has passed for ${lapsed.map((e) => e.advisory).join(', ')}; re-assess before release`;
      if (process.env.RELEASE_CHECK === '1') fail(message);
      else console.warn(`⚠ ${message}`);
    }
  }
  const ageDays = Math.floor((Date.now() - new Date(securityReviewed).getTime()) / (24 * 60 * 60 * 1000));
  if (ageDays > 14) {
    const message = `SECURITY.md dependency triage is ${ageDays} days old; a release requires it re-derived within 14 days (scripts/audit-triage.mjs --refresh)`;
    if (process.env.RELEASE_CHECK === '1') fail(message);
    else console.warn(`⚠ ${message}`);
  }
}

if (problems.length) {
  for (const problem of problems) console.error(`✗ ${problem}`);
  process.exitCode = 1;
} else {
  console.log('✓ Source-controlled mobile release contract checks passed');
  console.log(
    '  Device QA, screenshots, live dependency audit, credentials, and store answers still require release-time verification.',
  );
}
