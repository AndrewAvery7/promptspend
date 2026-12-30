/**
 * What the alert job compares, and when it may send.
 *
 * Two questions this file answers without touching the network itself:
 *
 *   1. **Compared with what?** With the state subscribers were last told
 *      about: the commit and the time of the last run of this workflow that
 *      finished successfully. Working it out from "the commit before this one"
 *      lost an alert whenever something else merged first, whenever GitHub
 *      dropped a queued run, and whenever a run failed. Measured from the last
 *      success, a missed run is simply caught up by the next one.
 *   2. **Is the new price on the website yet?** The site takes about ten
 *      minutes to publish. A message sent before then takes its reader to the
 *      old price, so the job waits until the live catalog says the same thing
 *      the message will.
 */

import { createHash } from 'node:crypto';
import { effectivePricing } from '../../packages/core/src/engine/cost';
import type { PricingCatalog } from '../../src/lib/pricing/types';
import type { OutboundChange } from './notify';

/** The parts of GitHub's workflow-run record this needs. */
export interface WorkflowRunRecord {
  id: number;
  run_number: number;
  head_sha: string;
  created_at: string;
  /** queued | in_progress | completed | waiting | requested | pending */
  status: string;
  conclusion: string | null;
}

export type Baseline =
  | { kind: 'run'; runId: number; sha: string; at: Date }
  /** A later run already succeeded, so everything this one could say is said. */
  | { kind: 'superseded'; by: number }
  /** An earlier run is still finishing, so what it told people is not known yet. */
  | { kind: 'wait'; for: number }
  /** No successful run on record: the very first one. */
  | { kind: 'none' };

/**
 * The last successful run before this one.
 *
 * Runs are ordered by `run_number`, which GitHub never reuses, rather than by
 * time: re-running an old failed job keeps its number, and must not repeat what
 * a newer run has already announced.
 *
 * An earlier run can have sent its alerts and still be busy with its other job.
 * Until it completes it does not count as a success, and measuring from the one
 * before it would tell everybody the same news twice: hence `wait`.
 */
export function chooseBaseline(
  runs: readonly WorkflowRunRecord[],
  current: Pick<WorkflowRunRecord, 'id' | 'run_number'>,
): Baseline {
  const busy = runs.find((run) => run.run_number < current.run_number && run.status === 'in_progress');
  if (busy) return { kind: 'wait', for: busy.run_number };

  const others = runs.filter((run) => run.id !== current.id && run.conclusion === 'success');
  const later = others.find((run) => run.run_number > current.run_number);
  if (later) return { kind: 'superseded', by: later.run_number };

  const last = others.reduce<WorkflowRunRecord | undefined>(
    (best, run) => (!best || run.run_number > best.run_number ? run : best),
    undefined,
  );
  if (!last) return { kind: 'none' };
  return { kind: 'run', runId: last.id, sha: last.head_sha, at: new Date(last.created_at) };
}

/** GitHub's largest page, and how many of them it will serve for one search. */
export const RUNS_PER_PAGE = 100;
const MAX_PAGES = 10;
/** Two and a half minutes in all, well inside the job's own time limit. */
const RETRY_WAITS_MS = [10_000, 20_000, 40_000, 80_000];

/**
 * Read the run history and choose the starting point, doubting an empty answer.
 *
 * On 2026-12-30 GitHub answered run 253 with a list holding no earlier success,
 * although 252 were on record, and no error to go with it. So
 * "none" is believed at once only from the very first run. Any other asks again
 * a few times, and reads on when a full page holds no success. If the answer
 * never changes it is still `none`, which the caller must treat as a failure.
 */
export async function findBaseline(
  current: Pick<WorkflowRunRecord, 'id' | 'run_number'>,
  readPage: (page: number) => Promise<readonly WorkflowRunRecord[]>,
  sleep: (ms: number) => Promise<unknown>,
  log: (line: string) => void,
): Promise<{ baseline: Baseline; runs: WorkflowRunRecord[] }> {
  for (let attempt = 0; ; attempt += 1) {
    const runs: WorkflowRunRecord[] = [];
    let baseline: Baseline = { kind: 'none' };
    let pages = 0;
    let full = true;
    while (baseline.kind === 'none' && full && pages < MAX_PAGES) {
      pages += 1;
      const page = await readPage(pages);
      runs.push(...page);
      full = page.length >= RUNS_PER_PAGE;
      baseline = chooseBaseline(runs, current);
    }
    const succeeded = runs.filter((run) => run.conclusion === 'success').length;
    const listed = runs.some((run) => run.id === current.id) ? 'included' : 'missing';
    log(
      `Run history, attempt ${attempt + 1}: ${runs.length} run(s) on ${pages} page(s), ` +
        `${succeeded} successful, this run ${listed}.`,
    );
    const wait = RETRY_WAITS_MS[attempt];
    if (baseline.kind !== 'none' || current.run_number <= 1 || wait === undefined) return { baseline, runs };
    log(`No earlier success in that list; asking GitHub again in ${wait / 1000} seconds.`);
    await sleep(wait);
  }
}

/**
 * The successful runs up to and including the starting point, since a moment.
 *
 * What subscribers have been told is the sum of these, not only of the last.
 */
export function runsBehind(
  runs: readonly WorkflowRunRecord[],
  baselineId: number,
  since: Date,
): { sha: string; at: Date }[] {
  const baseline = runs.find((run) => run.id === baselineId);
  return runs
    .filter((run) => run.conclusion === 'success' && baseline && run.run_number <= baseline.run_number)
    .map((run) => ({ sha: run.head_sha, at: new Date(run.created_at) }))
    .filter((run) => run.at >= since);
}

/**
 * An id the alerts Worker can deduplicate on.
 *
 * The same news measured from the same starting point has the same id, so
 * re-running a job is a no-op. The starting point is part of it because news
 * can genuinely repeat: a price that drops, recovers and drops again is three
 * events, and an id made from the two prices alone would swallow the third.
 */
export function eventIdFor(changes: readonly OutboundChange[], baselineKey: string): string {
  const digest = createHash('sha256')
    .update(JSON.stringify([baselineKey, changes]))
    .digest('hex');
  return `prices-${digest.slice(0, 32)}`;
}

/**
 * The changes a visitor would not find on the live site yet.
 *
 * Compared model by model on what the message is about, not on the whole file:
 * an unrelated catalog edit publishing in between must not hold an alert back.
 */
export function notYetLive(changes: readonly OutboundChange[], live: PricingCatalog, at: Date): string[] {
  const models = new Map(live.models.map((model) => [model.id, model]));
  return changes
    .filter((change) => {
      const model = models.get(change.modelId);
      if (change.kind === 'removed') return model !== undefined;
      if (!model || !change.after) return true;
      const rates = effectivePricing(model.pricing, at);
      if (rates.input !== change.after.input || rates.output !== change.after.output) return true;
      return (
        change.kind === 'promotion' &&
        change.promotion?.until !== undefined &&
        model.pricing.intro?.until !== change.promotion.until
      );
    })
    .map((change) => change.displayName);
}
