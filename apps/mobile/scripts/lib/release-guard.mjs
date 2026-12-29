/**
 * The rules that decide whether a commit may be published over the air, kept
 * free of git, network and file access so they can be tested.
 */

/** @typedef {{commit: string, commitConfirmed?: boolean, buildNumber?: number, fingerprint: string, sources: Record<string, string>}} StoreBuild */

/**
 * The newest recorded store build of one version on one platform.
 * @param {{builds: Record<string, Record<string, StoreBuild>>}} records
 * @param {string} version
 * @param {string} platform
 * @returns {StoreBuild | null}
 */
export function storeBuildFor(records, version, platform) {
  return records.builds?.[version]?.[platform] ?? null;
}

/** Plain names for the parts of a fingerprint a person may need to act on. */
function readable(key) {
  const packageName = /^(?:.*\/)?node_modules\/((?:@[^/]+\/)?[^/]+)\/package\.json$/.exec(key)?.[1];
  if (packageName) return `native package ${packageName}`;
  if (key.startsWith('expoAutolinkingConfig') || key.startsWith('rncoreAutolinkingConfig')) return null;
  if (key === 'expoConfig') return 'app.json';
  return key;
}

/**
 * What differs between a store build and the current code, in plain words.
 * @param {Record<string, string>} before
 * @param {Record<string, string>} after
 * @returns {string[]}
 */
export function nativeDifferences(before, after) {
  const changes = [];
  for (const key of [...new Set([...Object.keys(before), ...Object.keys(after)])].sort()) {
    if (before[key] === after[key]) continue;
    const name = readable(key);
    // The linked-package list always changes along with a package named here.
    if (name) changes.push(`${name} ${!before[key] ? 'added' : !after[key] ? 'removed' : 'changed'}`);
  }
  return changes.length > 0 || sameKeys(before, after) ? changes : ['the list of linked native packages'];
}

function sameKeys(before, after) {
  const keys = Object.keys(before);
  return keys.length === Object.keys(after).length && keys.every((key) => before[key] === after[key]);
}

/**
 * Why this code does not fit the store build of `version`, or [] when it does.
 * @param {{version: string, platform: string, build: StoreBuild | null, current: {hash: string, sources: Record<string, string>}}} input
 */
export function fitProblems({ version, platform, build, current }) {
  if (!build) {
    return [
      `no ${platform} store build of ${version} is recorded in store/native-builds.json, so nothing proves this code fits it (scripts/record-store-build.mjs adds one)`,
    ];
  }
  if (build.fingerprint === current.hash) return [];
  const differences = nativeDifferences(build.sources, current.sources);
  return [
    `this code does not fit the ${platform} store build of ${version} (made from ${build.commit.slice(0, 7)}): ${differences.join('; ') || 'its native fingerprint differs'}. Raise the version and make a new store build instead`,
  ];
}

/**
 * Everything standing between a commit and phones.
 * @param {{dirty: boolean, onMain: boolean, checkedCommit: string | null, commit: string, fit: string[]}} state
 */
export function publishProblems({ dirty, onMain, checkedCommit, commit, fit }) {
  const problems = [];
  if (dirty) problems.push('there are uncommitted changes; publish from a clean checkout of main');
  if (!onMain) problems.push(`${commit.slice(0, 7)} is not on main; merge it first`);
  if (!checkedCommit) {
    problems.push(
      `no passed CI run on main covers the app code in ${commit.slice(0, 7)}; wait for one to pass`,
    );
  }
  return [...problems, ...fit];
}

/**
 * The newest passed run whose app code is identical to this commit's. The price
 * bot's commits start no CI run of their own, so the tip of main often has none.
 * @param {string[]} passedCommits newest first
 * @param {(commit: string) => boolean} sameAppCode
 */
export function commitWithPassedChecks(passedCommits, sameAppCode) {
  return passedCommits.find((commit) => sameAppCode(commit)) ?? null;
}
