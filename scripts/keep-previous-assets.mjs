/**
 * Keep the scripts and styles of the last few days' releases on the site.
 *
 *   node scripts/keep-previous-assets.mjs dist
 *
 * Every release renames the files under `/assets/` that changed, and a release
 * replaces the whole site. A page is kept in browsers for ten minutes, so a
 * visitor holding one from just before a release asked for files that no longer
 * existed: a calculator that never starts. So the files a release drops stay for
 * `KEEP_DAYS` more.
 *
 * The list of what the site holds is the site's own `/release-assets.json`,
 * written here. The files come from the live site, which needs no key and no
 * stored artifact. Nothing here may stop a release: whatever cannot be read is
 * left out and said so. Plain JavaScript, so the packaging job installs nothing.
 */
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const KEEP_DAYS = 3;
export const LIST = 'release-assets.json';
/** More than this many old files means something is wrong with the list, not with the site. */
export const MAX_KEPT = 600;

const DAY_MS = 86_400_000;
/** A built file's own name: no folder, so a listed name cannot leave `/assets/`. */
const FILE = /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/;

/**
 * Which old files to fetch, and when each was dropped.
 *
 * @param {unknown} list      the live site's list: `{ files: { name: null | "when it was dropped" } }`
 * @param {string[]} current  the files in this release
 * @param {Date} now
 * @returns {Record<string, string>} name to the time it was dropped
 */
export function filesToKeep(list, current, now) {
  const files = list && typeof list === 'object' ? list.files : null;
  if (!files || typeof files !== 'object') return {};
  const have = new Set(current);
  const kept = {};
  for (const [name, dropped] of Object.entries(files)) {
    if (!FILE.test(name) || have.has(name)) continue;
    // In the last release and not in this one: this release is what drops it.
    const since = dropped === null ? now.toISOString() : dropped;
    const age = now.getTime() - Date.parse(since);
    if (age >= 0 && age < KEEP_DAYS * DAY_MS) kept[name] = since;
  }
  return Object.keys(kept).length > MAX_KEPT ? {} : kept;
}

/** The list this release publishes. */
export function newList(current, kept) {
  return { files: { ...Object.fromEntries([...current].sort().map((name) => [name, null])), ...kept } };
}

/** Add the old files to `dist` and write the new list. */
export async function keepPreviousAssets({ dist, site, now = new Date(), get = fetch, log = console.log }) {
  const folder = join(dist, 'assets');
  await mkdir(folder, { recursive: true });
  const current = (await readdir(folder, { withFileTypes: true }))
    .filter((e) => e.isFile())
    .map((e) => e.name);

  let list = null;
  try {
    // The page cache must not answer with the list of an older release.
    const response = await get(`${site}/${LIST}?t=${now.getTime()}`, { signal: AbortSignal.timeout(20_000) });
    if (response.ok) list = await response.json();
    else log(`No list on the live site (HTTP ${response.status}); keeping nothing this time.`);
  } catch (error) {
    log(`Could not read the live list (${error.message}); keeping nothing this time.`);
  }

  const kept = {};
  for (const [name, since] of Object.entries(filesToKeep(list, current, now))) {
    try {
      const response = await get(`${site}/assets/${name}`, { signal: AbortSignal.timeout(20_000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      await writeFile(join(folder, name), Buffer.from(await response.arrayBuffer()));
      kept[name] = since;
    } catch (error) {
      log(`Left out ${name}: ${error.message}`);
    }
  }
  await writeFile(join(dist, LIST), `${JSON.stringify(newList(current, kept))}\n`);
  log(
    `${current.length} files in this release, ${Object.keys(kept).length} kept from the last ${KEEP_DAYS} days.`,
  );
  return kept;
}

if (process.argv[1]?.endsWith('keep-previous-assets.mjs')) {
  const dist = process.argv[2];
  if (!dist) throw new Error('Say which folder holds the built site.');
  await keepPreviousAssets({ dist, site: process.env.SITE_URL || 'https://promptspend.com' });
}
