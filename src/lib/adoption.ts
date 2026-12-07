/**
 * How many times PromptSpend's installable pieces have been downloaded, as the
 * registries that host them count it.
 *
 * Shown under the homepage hero (`AdoptionStrip`) as the site's social proof.
 * The site has no accounts, so it cannot say how many people use it; what it
 * can say, and source, is how often each registry served the package. Those
 * counts include automated installs (CI runs, mirrors, registry scanners), and
 * the strip says so rather than calling them users.
 *
 * `data/adoption.json` holds the figures. `scripts/sync-adoption.ts` refreshes
 * it each morning inside the pricing sync, and the logic it applies lives here
 * so it can be tested without a network.
 */

export const ADOPTION_SCHEMA_VERSION = 1;

export interface AdoptionCount {
  /** Stable key, so a refresh replaces the right row. */
  id: string;
  /** What was downloaded, in a visitor's words. */
  label: string;
  /** Who counted it. */
  registry: string;
  /** The public page where anyone can check the figure. */
  url: string;
  /** Downloads since the package was first published. */
  total: number;
  /** The date (`YYYY-MM-DD`) the registry was last read successfully for this row. */
  countedOn: string;
}

export interface AdoptionFile {
  schemaVersion: number;
  counts: AdoptionCount[];
}

function isCount(value: unknown): value is AdoptionCount {
  if (typeof value !== 'object' || value === null) return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row.id === 'string' &&
    typeof row.label === 'string' &&
    typeof row.registry === 'string' &&
    typeof row.url === 'string' &&
    /^https:\/\//.test(row.url) &&
    typeof row.total === 'number' &&
    Number.isInteger(row.total) &&
    row.total >= 0 &&
    typeof row.countedOn === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(row.countedOn)
  );
}

export function assertAdoptionFile(value: unknown): asserts value is AdoptionFile {
  if (typeof value !== 'object' || value === null) throw new Error('adoption file is not an object');
  const file = value as Record<string, unknown>;
  if (file.schemaVersion !== ADOPTION_SCHEMA_VERSION) {
    throw new Error(
      `adoption file has schemaVersion ${String(file.schemaVersion)}, expected ${ADOPTION_SCHEMA_VERSION}`,
    );
  }
  if (!Array.isArray(file.counts) || !file.counts.every(isCount)) {
    throw new Error('adoption file has a malformed counts row');
  }
}

/** A registry read: the new total, or the reason there is none. */
export type Reading = { id: string; total: number } | { id: string; error: string };

export interface MergeResult {
  file: AdoptionFile;
  /** One line per row that kept its old figure, for the workflow log. */
  warnings: string[];
}

/**
 * Apply a morning's readings to the stored file.
 *
 * A row only moves forward. A total is cumulative, so a smaller one is a bad
 * read (a registry outage answering zero, a truncated date range), never real:
 * the old figure and its date stay, and the warning says why. A failed read
 * does the same. The strip shows each row's own date, so a figure that could
 * not be refreshed is dated rather than silently presented as today's.
 */
export function mergeReadings(previous: AdoptionFile, readings: Reading[], today: string): MergeResult {
  const warnings: string[] = [];
  const byId = new Map(readings.map((reading) => [reading.id, reading]));
  const counts = previous.counts.map((row) => {
    const reading = byId.get(row.id);
    if (!reading) {
      warnings.push(`${row.id}: not read this morning; keeping ${row.total} from ${row.countedOn}`);
      return row;
    }
    if ('error' in reading) {
      warnings.push(`${row.id}: ${reading.error}; keeping ${row.total} from ${row.countedOn}`);
      return row;
    }
    if (!Number.isInteger(reading.total) || reading.total < row.total) {
      warnings.push(
        `${row.id}: registry answered ${reading.total}, below the stored ${row.total}; keeping the stored figure`,
      );
      return row;
    }
    return { ...row, total: reading.total, countedOn: today };
  });
  return { file: { schemaVersion: ADOPTION_SCHEMA_VERSION, counts }, warnings };
}

/**
 * The date ranges to ask npm for, oldest first.
 *
 * npm's downloads API answers at most 18 months per request, so the span from
 * first publication to today is cut into pieces of `maxDays` (inclusive).
 */
export function npmRanges(created: string, today: string, maxDays = 500): Array<[string, string]> {
  const day = 86_400_000;
  const start = Date.parse(`${created.slice(0, 10)}T00:00:00Z`);
  const end = Date.parse(`${today}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end) return [];
  const ranges: Array<[string, string]> = [];
  for (let from = start; from <= end; from += maxDays * day) {
    const to = Math.min(from + (maxDays - 1) * day, end);
    ranges.push([new Date(from).toISOString().slice(0, 10), new Date(to).toISOString().slice(0, 10)]);
  }
  return ranges;
}
