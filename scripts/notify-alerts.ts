/**
 * Tell the alerts worker what changed since subscribers were last told.
 *
 * Covers text models, and image and video models in their own units.
 *
 * Runs when a price file changes on `main` (the moment the site
 * starts publishing new numbers) and once a day regardless, because a promotion
 * that ends by date changes what people pay without changing the file.
 *
 *   npx tsx scripts/notify-alerts.ts [--dry-run]
 *
 * "Since subscribers were last told" is the last successful run of this
 * workflow: its commit and its time (see `lib/notify-run.ts`). Anything a
 * failed, dropped or out-of-order run missed is picked up by the next one.
 *
 * Environment:
 *   ALERTS_API      origin of the worker, e.g. https://alerts.promptspend.dev
 *   NOTIFY_SECRET   shared HMAC secret, the same value the worker holds
 *   CATALOG_URL     the live catalog, checked before anything is announced
 *   GITHUB_TOKEN, GITHUB_REPOSITORY, GITHUB_RUN_ID
 *                   read this workflow's own run history (Actions: read)
 *
 * With ALERTS_API or NOTIFY_SECRET unset the script explains itself and exits
 * 0. A repository that has not wired up alerts yet should not have a red build
 * every morning.
 *
 * To see what a comparison would announce, without GitHub or the worker:
 *   npx tsx scripts/notify-alerts.ts --dry-run --since <sha> --since-time <iso> [--now <iso>] [--to <sha>]
 */

import { createHmac } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { buildOutboundChanges, type OutboundChange } from './lib/notify';
import { buildMediaChanges, mediaNotYetLive, type MediaCatalogs } from './lib/notify-media';
import {
  eventIdFor,
  findBaseline,
  notYetLive,
  RUNS_PER_PAGE,
  runsBehind,
  type WorkflowRunRecord,
} from './lib/notify-run';
import {
  heldPromotions,
  HOLD_LIMIT_MS,
  type CatalogVersion,
  type Holds,
  type Sighting,
} from './lib/promotion-end';
import type { VendorCheckReport } from './lib/vendor-check';
import type { PricingCatalog } from '../src/lib/pricing/types';

const CATALOG_PATH = 'public/data/pricing.json';
const MEDIA_FILES = { image: 'images.json', video: 'video.json' } as const;
const VENDOR_CHECK_PATH = 'public/data/vendor-check.json';
const WORKFLOW = 'notify-alerts.yml';
/** How far back a promotion whose end is still being held can have been removed. */
const HISTORY_MS = HOLD_LIMIT_MS + 3 * 24 * 60 * 60 * 1000;
const DRY_RUN = process.argv.includes('--dry-run');

/** A deploy takes about ten minutes and may queue behind another. */
const LIVE_WAIT_MS = 40 * 60 * 1000;
const LIVE_POLL_MS = 30 * 1000;
/** An earlier run's other job takes about a minute. */
const EARLIER_RUN_WAIT_MS = 5 * 60 * 1000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function option(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index === -1 ? undefined : process.argv[index + 1];
}

/** Read a file at a git revision. Missing is allowed; malformed is fatal. */
function readAtRevision<T>(revision: string, path: string): T | undefined {
  try {
    execFileSync('git', ['cat-file', '-e', `${revision}:${path}`], { stdio: 'ignore' });
  } catch {
    return undefined;
  }
  const raw = execFileSync('git', ['show', `${revision}:${path}`], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  return JSON.parse(raw) as T;
}

async function github<T>(path: string): Promise<T> {
  const repository = process.env.GITHUB_REPOSITORY ?? '';
  let failure = '';
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await fetch(`https://api.github.com/repos/${repository}${path}`, {
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${process.env.GITHUB_TOKEN ?? ''}`,
          'X-GitHub-Api-Version': '2022-11-28',
        },
      });
      if (response.ok) return (await response.json()) as T;
      failure = `HTTP ${response.status}`;
    } catch (cause) {
      failure = cause instanceof Error ? cause.message : String(cause);
    }
    if (attempt < 3) await sleep(attempt * 5000);
  }
  // Guessing a starting point here would either repeat old news or skip some.
  // A failed run is not a baseline, so the next one covers this one's ground.
  throw new Error(`Could not read this workflow's run history from GitHub (${failure}).`);
}

interface Comparison {
  previous: PricingCatalog;
  before: Date;
  after: Date;
  baselineKey: string;
  baselineSha: string;
  /** Earlier runs that succeeded, for as far back as an ending can be held. */
  earlierRuns: { sha: string; at: Date }[];
}

/** The two states to compare, or null when there is nothing left to say. */
async function comparison(): Promise<Comparison | null> {
  const since = option('--since');
  if (since) {
    const before = new Date(option('--since-time') ?? Number.NaN);
    if (Number.isNaN(before.getTime())) throw new Error('--since needs --since-time <iso timestamp>.');
    const after = new Date(option('--now') ?? Date.now());
    return {
      previous: catalogAt(since),
      before,
      after,
      baselineKey: since,
      baselineSha: since,
      earlierRuns: [],
    };
  }

  const runId = process.env.GITHUB_RUN_ID;
  if (!runId || !process.env.GITHUB_TOKEN) {
    throw new Error('Run outside GitHub Actions: pass --since <sha> --since-time <iso timestamp>.');
  }
  const current = await github<WorkflowRunRecord>(`/actions/runs/${runId}`);
  const readPage = async (page: number) => {
    const listing = await github<{ workflow_runs: WorkflowRunRecord[] }>(
      `/actions/workflows/${WORKFLOW}/runs?branch=main&per_page=${RUNS_PER_PAGE}&page=${page}`,
    );
    return listing.workflow_runs;
  };
  const choose = () => findBaseline(current, readPage, sleep, (line) => console.log(line));

  let { baseline, runs } = await choose();
  const deadline = Date.now() + EARLIER_RUN_WAIT_MS;
  while (baseline.kind === 'wait') {
    if (Date.now() > deadline)
      throw new Error(`Run #${baseline.for} has not finished; not guessing what it sent.`);
    console.log(`Waiting for run #${baseline.for} to finish.`);
    await sleep(10_000);
    ({ baseline, runs } = await choose());
  }
  if (baseline.kind === 'superseded') {
    console.log(`Run #${baseline.by} finished after this one and covered it: nothing to announce.`);
    return null;
  }
  // This run's own start is the "now" it compares at, and what the next run
  // measures from, so no moment falls between the two or is counted twice.
  const after = new Date(current.created_at);
  if (baseline.kind === 'none') {
    // Only true of a brand-new repository. Anywhere else the history has been
    // lost, and going green would skip whatever happened in the gap.
    if (current.run_number > 1) throw new Error('GitHub listed no earlier successful run to compare with.');
    console.log('The first run: this is the starting point, and it announces nothing.');
    return null;
  }
  console.log(`Comparing with run ${baseline.runId} (${baseline.at.toISOString()}, ${baseline.sha}).`);
  return {
    previous: catalogAt(baseline.sha),
    before: baseline.at,
    after,
    baselineKey: String(baseline.runId),
    baselineSha: baseline.sha,
    earlierRuns: runsBehind(runs, baseline.runId, new Date(baseline.at.getTime() - HISTORY_MS)),
  };
}

/** Every published version of the catalog a held promotion could be in, newest first. */
function historyUpTo(revision: string, at: Date): CatalogVersion[] {
  const git = (...args: string[]) =>
    execFileSync('git', ['log', '--first-parent', '--format=%H %cI', ...args, revision, '--', CATALOG_PATH], {
      encoding: 'utf8',
    })
      .split('\n')
      .filter(Boolean);
  const start = new Date(at.getTime() - HISTORY_MS).toISOString();
  // One version older than the window, which was in force when it began.
  return [...git(`--since=${start}`), ...git(`--before=${start}`, '-1')].map((line) => {
    const space = line.indexOf(' ');
    return { at: new Date(line.slice(space + 1)), catalog: catalogAt(line.slice(0, space)) };
  });
}

function sightingAt(sha: string, at: Date): Sighting {
  const reading = readAtRevision<VendorCheckReport>(sha, VENDOR_CHECK_PATH);
  return { at, catalog: catalogAt(sha), ...(reading ? { reading } : {}) };
}

/** Which endings to keep quiet about, with a line in the log for each. */
function holdsFor(compared: Comparison, revision: string): Holds {
  const { baselineSha, before, after, earlierRuns } = compared;
  const holds = heldPromotions(
    { ...sightingAt(baselineSha, before), history: historyUpTo(baselineSha, before) },
    { ...sightingAt(revision, after), history: historyUpTo(revision, after) },
    () => earlierRuns.map((run) => sightingAt(run.sha, run.at)),
  );
  for (const { modelId, until, reason } of holds.waiting) {
    const days = Math.floor((after.getTime() - Date.parse(until)) / 86_400_000);
    // Two mornings is ordinary. Longer means the page and the record disagree.
    const mark = days > 3 ? '::warning::' : '';
    console.log(`${mark}Not announcing the end of ${modelId}'s promotion (${until}) yet: ${reason}.`);
  }
  return holds;
}

/** Both sides of a comparison share most of their history. */
const catalogs = new Map<string, PricingCatalog>();

function catalogAt(sha: string): PricingCatalog {
  const known = catalogs.get(sha);
  if (known) return known;
  const catalog = readAtRevision<PricingCatalog>(sha, CATALOG_PATH);
  if (!catalog) throw new Error(`No catalog at ${sha}; is the full history checked out?`);
  catalogs.set(sha, catalog);
  return catalog;
}

/** The image and video price files at a commit. Either may be younger than the commit. */
function mediaAt(sha: string): MediaCatalogs {
  const read = <T>(file: string) => readAtRevision<T>(sha, `public/data/${file}`);
  const image = read<NonNullable<MediaCatalogs['image']>>(MEDIA_FILES.image);
  const video = read<NonNullable<MediaCatalogs['video']>>(MEDIA_FILES.video);
  return { ...(image ? { image } : {}), ...(video ? { video } : {}) };
}

async function readLive<T>(url: string): Promise<T> {
  const response = await fetch(`${url}?alerts=${Date.now()}`, { headers: { 'Cache-Control': 'no-cache' } });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return (await response.json()) as T;
}

/** The changes the live site does not show yet, reading only the files they are in. */
async function pendingOn(
  url: string,
  changes: OutboundChange[],
  announced: MediaCatalogs,
  at: Date,
): Promise<string[]> {
  const text = changes.filter((change) => !change.media);
  const media = changes.filter((change) => change.media);
  const live: MediaCatalogs = {};
  if (media.some((change) => change.media?.section === 'image'))
    live.image = await readLive(new URL(MEDIA_FILES.image, url).href);
  if (media.some((change) => change.media?.section === 'video'))
    live.video = await readLive(new URL(MEDIA_FILES.video, url).href);
  return [
    ...(text.length > 0 ? notYetLive(text, await readLive<PricingCatalog>(url), at) : []),
    ...mediaNotYetLive(media, announced, live),
  ];
}

/** Hold the message until the site shows what it says. */
async function waitUntilLive(changes: OutboundChange[], announced: MediaCatalogs, at: Date): Promise<void> {
  const url = process.env.CATALOG_URL;
  if (!url) {
    console.log('CATALOG_URL is not set, so the live site is not checked before sending.');
    return;
  }
  const deadline = Date.now() + LIVE_WAIT_MS;
  for (;;) {
    let waitingFor: string;
    try {
      const pending = await pendingOn(url, changes, announced, at);
      if (pending.length === 0) {
        console.log('The live site shows these prices.');
        return;
      }
      waitingFor = `not published yet: ${pending.slice(0, 5).join(', ')}`;
    } catch (cause) {
      waitingFor = `the live catalog could not be read (${cause instanceof Error ? cause.message : String(cause)})`;
    }
    if (Date.now() + LIVE_POLL_MS > deadline) {
      throw new Error(
        `The live site still does not show these prices after ${LIVE_WAIT_MS / 60_000} minutes (${waitingFor}). ` +
          'Nothing was sent; the next run will announce them once the site is up to date.',
      );
    }
    console.log(`Waiting for the site: ${waitingFor}`);
    await sleep(LIVE_POLL_MS);
  }
}

async function main(): Promise<void> {
  const api = (process.env.ALERTS_API ?? '').replace(/\/+$/, '');
  const secret = process.env.NOTIFY_SECRET ?? '';

  const compared = await comparison();
  if (!compared) return;

  // `--to` is for replaying a past morning; a real run announces what it checked out.
  const revision = option('--to') ?? 'HEAD';
  const next = catalogAt(revision);
  const media = mediaAt(revision);
  const changes = [
    ...buildOutboundChanges(compared.previous, next, compared, holdsFor(compared, revision)),
    ...buildMediaChanges(mediaAt(compared.baselineSha), media, compared),
  ];
  if (changes.length === 0) {
    console.log('No price, promotion or model changes since then: nothing to notify.');
    return;
  }

  const payload = {
    eventId: eventIdFor(changes, compared.baselineKey),
    generatedAt: compared.after.toISOString(),
    since: compared.baselineKey,
    changes,
  };

  console.log(`${changes.length} change(s) to notify:`);
  for (const change of changes) {
    console.log(
      `  - ${change.media ? `${change.media.section} ` : ''}${change.kind}: ${change.displayName}${change.promotion ? ` (promotion ${change.promotion.event})` : ''}`,
    );
  }

  if (DRY_RUN) {
    console.log(`\n--dry-run: would POST to ${api || '<ALERTS_API>'}/v1/notify`);
    console.log(JSON.stringify(payload, null, 2));
    return;
  }
  if (!api || !secret) {
    console.log('\nALERTS_API or NOTIFY_SECRET is not set — skipping delivery.');
    console.log('This is the expected state until the alerts worker has a domain.');
    return;
  }

  await waitUntilLive(changes, media, compared.after);

  const body = JSON.stringify(payload);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');

  // Safe to repeat: the event id makes a second delivery of the same news a no-op.
  const post = () =>
    fetch(`${api}/v1/notify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-PromptSpend-Timestamp': timestamp,
        'X-PromptSpend-Signature': `v1=${signature}`,
      },
      body,
    });
  let response = await post().catch(() => null);
  for (let attempt = 1; attempt < 3 && (!response || response.status >= 500); attempt += 1) {
    await sleep(attempt * 5000);
    response = await post().catch(() => null);
  }
  if (!response) throw new Error('The alerts worker could not be reached.');

  const text = await response.text();
  if (!response.ok) {
    // Loud, and a failed job. A silent notify failure means subscribers stop
    // hearing from us and nobody finds out until one of them complains.
    console.error(`::error::Notify failed with HTTP ${response.status}: ${text.slice(0, 500)}`);
    process.exit(1);
  }
  console.log(`Notified: ${text}`);
}

main().catch((cause: unknown) => {
  console.error(`::error::${cause instanceof Error ? cause.message : String(cause)}`);
  process.exit(1);
});
