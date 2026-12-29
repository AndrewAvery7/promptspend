/**
 * The records publish-update.mjs writes to the update server, as pure
 * functions: gradual rollouts, and going back to the update before this one.
 */

/** Phones put themselves in one of this many equal groups (src/lib/appUpdates.ts). */
export const ROLLOUT_GROUPS = 20;

/** @typedef {{kind: 'update', manifest: string, signature: string} | {kind: 'rollback', directive: string, signature: string}} SignedRelease */
/** @typedef {SignedRelease & {rollout?: {percent: number, fallback: SignedRelease | null}}} ReleaseRecord */
/** @typedef {{stamp: string, kind: 'update' | 'rollback', id?: string, bundle?: string, commit: string, message: string, publishedAt: string, restores?: string}} HistoryEntry */

/**
 * A share of phones, in steps the groups can express.
 * @param {string | number} value
 */
export function parsePercent(value) {
  const percent = Number(value);
  const step = 100 / ROLLOUT_GROUPS;
  if (!Number.isInteger(percent) || percent < step || percent > 100 || percent % step !== 0) {
    throw new Error(`a rollout share must be a multiple of ${step} from ${step} to 100`);
  }
  return percent;
}

/** The signed part of a record, without any rollout around it. */
export function signedPart(record) {
  if (!record) return null;
  const { rollout: _rollout, ...signed } = record;
  return signed;
}

/**
 * Offer `next` to a share of phones; the rest keep what is live today.
 * @param {SignedRelease} next
 * @param {ReleaseRecord | null} live
 * @param {number} percent
 * @returns {ReleaseRecord}
 */
export function withRollout(next, live, percent) {
  if (percent >= 100) return signedPart(next);
  // A second gradual release while one is running would leave three versions
  // in use and no clear answer to "what is this phone on?".
  if (live?.rollout) {
    throw new Error(
      `the live update is still rolling out (${live.rollout.percent}%); finish it with --set-rollout 100 or roll it back first`,
    );
  }
  return { ...next, rollout: { percent, fallback: signedPart(live) } };
}

/**
 * Widen (or narrow) the rollout that is running.
 * @param {ReleaseRecord | null} live
 * @param {number} percent
 * @returns {ReleaseRecord}
 */
export function changeRollout(live, percent) {
  if (!live?.rollout) throw new Error('nothing is rolling out gradually');
  if (percent >= 100) return signedPart(live);
  return { ...live, rollout: { ...live.rollout, percent } };
}

/**
 * The update that was live before the newest one. It skips repeats of the
 * newest, looks past earlier returns, and still goes back one step when the
 * newest was already withdrawn with a return to the store build.
 * @param {HistoryEntry[]} entries oldest first
 * @returns {HistoryEntry | null}
 */
export function previousUpdate(entries) {
  let at = entries.length - 1;
  while (at >= 0 && entries[at].kind !== 'update') at -= 1;
  if (at < 0) return null;
  const current = entries[at];
  if (current.restores) {
    const original = entries.findIndex((entry) => entry.stamp === current.restores);
    if (original !== -1) at = original;
  }
  for (let i = at - 1; i >= 0; i -= 1) {
    if (entries[i].kind === 'update' && entries[i].bundle !== current.bundle) return entries[i];
  }
  return null;
}

/**
 * The same files as an earlier update under a new id and time. Phones only move
 * to an update that is newer than theirs, so an old manifest sent again as it
 * was would be ignored.
 * @param {string} manifest
 * @param {string} id
 * @param {string} createdAt
 * @param {string} platform signed into it, which updates before 2026-12-29 lack
 */
export function reissue(manifest, id, createdAt, platform) {
  const earlier = JSON.parse(manifest);
  return JSON.stringify({ ...earlier, id, createdAt, metadata: { ...earlier.metadata, platform } });
}
