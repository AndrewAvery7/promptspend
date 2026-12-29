/**
 * What a store build is made of, as a comparable fingerprint.
 *
 * An over-the-air update replaces only the app's JavaScript. If it was written
 * against native packages the installed build does not have, the app can crash
 * on launch. Expo's own tool lists everything native a build contains (the
 * native packages and their versions, app.json, config plugins, embedded fonts
 * and icons); this wraps it, so each store build's list can be saved and every
 * later publish compared with it. See docs/MOBILE_OTA_UPDATES.md.
 */
import { createRequire } from 'node:module';

/**
 * On top of Expo's "balanced" defaults: npm script names and .gitignore cannot
 * change what is inside a build. The app version is compared separately.
 */
const SKIPS = [
  'PackageJsonAndroidAndIosScriptsIfNotContainRun',
  'PackageJsonScriptsAll',
  'GitIgnore',
  'ExpoConfigVersions',
  'ExpoConfigRuntimeVersionIfString',
  'EasJson',
  'Easignore',
  'AutolinkingConfigPaths',
];

/** @param {{type: string, filePath?: string, id?: string}} source */
export function sourceKey(source) {
  return source.filePath ?? source.id ?? source.type;
}

/**
 * @param {string} root apps/mobile
 * @param {'ios' | 'android'} platform
 * @returns {Promise<{hash: string, sources: Record<string, string>}>}
 */
export async function nativeFingerprint(root, platform) {
  const require = createRequire(`${root.replaceAll('\\', '/')}/package.json`);
  const { createFingerprintAsync, SourceSkips } = require('@expo/fingerprint');
  const { hash, sources } = await createFingerprintAsync(root, {
    platforms: [platform],
    sourceSkips: SKIPS.reduce((all, name) => all | SourceSkips[name], 0),
    silent: true,
  });
  /** @type {Record<string, string>} */
  const listed = {};
  for (const source of sources) if (source.hash) listed[sourceKey(source)] = source.hash.slice(0, 12);
  return { hash, sources: Object.fromEntries(Object.entries(listed).sort(([a], [b]) => (a < b ? -1 : 1))) };
}
