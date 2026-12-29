/**
 * Is each daily check still reading anything?
 *
 * A check that finds nothing wrong and a check that can no longer see look
 * identical from outside: both are green. Google changed its deprecations page
 * in mid-December 2026 and the shut-down check read zero dates from it for
 * twelve days; the job printed a warning and carried on, and nobody was told.
 *
 * Every step in sync-pricing.yml that is allowed to fail without stopping the
 * day's prices leaves a dated report in the repository. This reads those
 * reports and answers one question about each source: how long has it been
 * since we could read it? `scripts/watch-checks.ts` turns the answer into one
 * rolling issue. The rules:
 *
 *   one page or registry unreadable        -> named on its second day running
 *   a whole check that read nothing at all -> named the same day
 *   a report that has stopped being written -> named once two mornings are missed
 *
 * Pure, so it can be tested without the network or GitHub.
 */
import type { AdoptionFile } from '../../src/lib/adoption';
import type { FreeTierCheckReport } from '../../src/lib/free-tiers/check';
import type { ShutdownReport } from './shutdowns';

/** A source that fails on this many calendar days running is worth a person's time. */
export const ALARM_AFTER_DAYS = 2;
/** A daily report older than this means two mornings were missed, not one late run. */
export const REPORT_OVERDUE_HOURS = 40;

export interface HealthProblem {
  /** Stable across days, so a standing problem is announced once. */
  key: string;
  /** Plain words: what could not be read. */
  what: string;
  /** YYYY-MM-DD, or null when no report says. */
  since: string | null;
  detail: string;
}

/** The parts of a vendor-page report (text, image or video) this needs. */
export interface PageCheckReport {
  checkedAt: string;
  pages: { url: string; ok: boolean; note?: string; modelIds: string[]; failingSince?: string }[];
  items: { id: string; url: string; status: string }[];
}

const day = (iso: string): string => iso.slice(0, 10);

/** Calendar days from `since` through `today`, counting both. */
export function daysRunning(since: string, today: string): number {
  return Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${since}T00:00:00Z`)) / 86_400_000) + 1;
}

/**
 * The first day of a run of failures, given what yesterday's report said about
 * the same source. Call it only for a source that failed today.
 */
export function failingSince(
  previous: { ok: boolean; failingSince?: string } | undefined,
  previousCheckedAt: string | undefined,
  today: string,
): string {
  if (!previous || previous.ok) return today;
  return previous.failingSince ?? (previousCheckedAt ? day(previousCheckedAt) : today);
}

/**
 * Whether a page gave the check nothing: it did not load, or it loaded and not
 * one of the models it is cited for could be found on it. The second is the
 * silent kind, because the page itself answered 200.
 */
function readNothing(page: PageCheckReport['pages'][number], items: PageCheckReport['items']): boolean {
  if (!page.ok) return true;
  const own = items.filter((item) => item.url === page.url && page.modelIds.includes(item.id));
  return own.length > 0 && own.every((item) => item.status === 'unconfirmed');
}

/**
 * Today's pages, each one that gave nothing marked with the day that began.
 * Used by scripts/verify-vendors.ts as it writes each report.
 */
export function markFailingPages<P extends PageCheckReport['pages'][number]>(
  pages: readonly P[],
  items: PageCheckReport['items'],
  previous: PageCheckReport | undefined,
  today: string,
): P[] {
  const before = new Map((previous?.pages ?? []).map((page) => [page.url, page]));
  return pages.map((page) => {
    if (!readNothing(page, items)) return page;
    const last = before.get(page.url);
    const lastFailed = last && previous && readNothing(last, previous.items);
    return {
      ...page,
      failingSince: failingSince(
        last && { ok: !lastFailed, ...(last.failingSince ? { failingSince: last.failingSince } : {}) },
        previous?.checkedAt,
        today,
      ),
    };
  });
}

export interface HealthInput {
  now: Date;
  /** Undefined when the file is missing or could not be parsed. */
  shutdowns: ShutdownReport | undefined;
  pageChecks: { name: string; report: PageCheckReport | undefined }[];
  freeTiers: FreeTierCheckReport | undefined;
  /** Where each free-tier fact is read, so unread facts are grouped by page. */
  freeTierUrls: ReadonlyMap<string, string>;
  adoption: AdoptionFile | undefined;
}

/** A report that is missing or has stopped being written, if so. */
function overdue(name: string, checkedAt: string | null | undefined, now: Date): HealthProblem | undefined {
  const at = Date.parse(checkedAt ?? '');
  if (!Number.isFinite(at)) {
    return {
      key: `report:${name}`,
      what: `The ${name}`,
      since: null,
      detail: 'its report is missing or cannot be read',
    };
  }
  if (now.getTime() - at <= REPORT_OVERDUE_HOURS * 3_600_000) return undefined;
  return {
    key: `report:${name}`,
    what: `The ${name}`,
    since: day(checkedAt!),
    detail: 'it has not finished since that day; the step is failing before it writes its report',
  };
}

export function findHealthProblems(input: HealthInput): HealthProblem[] {
  const today = day(input.now.toISOString());
  const problems: HealthProblem[] = [];
  const longEnough = (since: string): boolean => daysRunning(since, today) >= ALARM_AFTER_DAYS;

  /** Failing sources of one check, after its own report has been judged current. */
  const sources = (
    name: string,
    all: number,
    failing: Omit<HealthProblem, 'key'>[],
    keys: string[],
  ): void => {
    // Everything unread at once is the check being blind, not one page having a
    // bad day, and it is said the same morning.
    const blind = all > 0 && failing.length === all;
    failing.forEach((problem, i) => {
      if (blind || problem.since === null || longEnough(problem.since)) {
        problems.push({ key: `${name}:${keys[i]}`, ...problem });
      }
    });
  };

  const SHUTDOWNS = 'check of vendor shut-down dates';
  const shutdownOverdue = overdue(SHUTDOWNS, input.shutdowns?.checkedAt, input.now);
  if (shutdownOverdue) problems.push(shutdownOverdue);
  else {
    const failing = input.shutdowns!.sources.filter((source) => !source.ok);
    sources(
      SHUTDOWNS,
      input.shutdowns!.sources.length,
      failing.map((source) => ({
        what: `Shut-down dates on ${source.url}`,
        since: source.failingSince ?? day(input.shutdowns!.checkedAt),
        detail: source.note ?? 'unreadable',
      })),
      failing.map((source) => source.url),
    );
  }

  for (const { name, report } of input.pageChecks) {
    const late = overdue(name, report?.checkedAt, input.now);
    if (late) {
      problems.push(late);
      continue;
    }
    const failing = report!.pages.filter((page) => readNothing(page, report!.items));
    sources(
      name,
      report!.pages.length,
      failing.map((page) => ({
        what: `Prices on ${page.url} (${page.modelIds.length} model${page.modelIds.length === 1 ? '' : 's'})`,
        since: page.failingSince ?? day(report!.checkedAt),
        detail: page.ok
          ? 'the page loads, but none of its models could be found on it'
          : (page.note ?? 'unreadable'),
      })),
      failing.map((page) => page.url),
    );
  }

  const FREE_TIERS = 'check of free-tier wording';
  const freeOverdue = overdue(FREE_TIERS, input.freeTiers?.checkedAt, input.now);
  if (freeOverdue) problems.push(freeOverdue);
  else {
    // A fact unread today was last seen on `lastConfirmed`; the trouble began the day after.
    const pages = new Map<string, { facts: string[]; last: string }>();
    const all = new Set<string>();
    for (const [id, fact] of Object.entries(input.freeTiers!.facts)) {
      const url = input.freeTierUrls.get(id);
      if (!url) continue;
      all.add(url);
      if (fact.status !== 'unread') continue;
      const page = pages.get(url) ?? { facts: [], last: fact.lastConfirmed };
      page.facts.push(id);
      if (fact.lastConfirmed < page.last) page.last = fact.lastConfirmed;
      pages.set(url, page);
    }
    const failing = [...pages];
    sources(
      FREE_TIERS,
      all.size,
      failing.map(([url, page]) => ({
        what: `Free-tier wording on ${url}`,
        since: nextDay(page.last),
        detail: `could not settle ${page.facts.map((id) => `\`${id}\``).join(', ')}`,
      })),
      failing.map(([url]) => url),
    );
  }

  if (!input.adoption) {
    problems.push({
      key: 'report:download counts',
      what: 'The download counts',
      since: null,
      detail: 'data/adoption.json is missing or cannot be read',
    });
  } else {
    for (const row of input.adoption.counts) {
      const since = nextDay(row.countedOn);
      if (daysRunning(since, today) < ALARM_AFTER_DAYS) continue;
      problems.push({
        key: `adoption:${row.id}`,
        what: `${row.label} on ${row.registry}`,
        since,
        detail: `the figure shown is still the one counted on ${row.countedOn}`,
      });
    }
  }

  return problems;
}

function nextDay(isoDate: string): string {
  const at = Date.parse(`${isoDate}T00:00:00Z`);
  return Number.isFinite(at) ? new Date(at + 86_400_000).toISOString().slice(0, 10) : isoDate;
}
