/**
 * Daily shut-down check.
 *
 *   read each vendor's deprecation page -> find exact shutdown dates -> match
 *   them to the published catalog -> write public/data/shutdown-check.json
 *
 * Run by .github/workflows/sync-pricing.yml before the sync, which raises a
 * review flag on any still-live model whose shutdown date has passed. Needs no
 * keys: the pages are plain markdown or HTML tables. It never edits the
 * catalog and never fails the morning. An unreadable page is recorded as
 * unread, with the day the trouble began, and keeps the dates it last gave;
 * scripts/watch-checks.ts opens an issue when that lasts a second day. See
 * scripts/lib/shutdowns.ts.
 *
 *   npm run check:shutdowns              # read, match, write the report
 *   npm run check:shutdowns -- --dry-run # read and match, write nothing
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PricingCatalog } from '../src/lib/pricing/types';
import { failingSince } from './lib/check-health';
import {
  blindReading,
  carryForward,
  matchShutdowns,
  readNotices,
  SHUTDOWN_CHECK_SCHEMA_VERSION,
  SOURCES,
  type Notice,
  type ShutdownReport,
  type ShutdownSource,
} from './lib/shutdowns';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CATALOG_PATH = resolve(ROOT, 'public/data/pricing.json');
const REPORT_PATH = resolve(ROOT, 'public/data/shutdown-check.json');
const FETCH_TIMEOUT_MS = 30_000;
const MAX_PAGE_CHARS = 2_000_000;
const ATTEMPTS = 3;

async function fetchPage(source: ShutdownSource): Promise<string> {
  // Ask for what the page is: a markdown source gets markdown, an HTML one HTML.
  const response = await fetch(source.url, {
    headers: {
      'user-agent': 'promptspend-shutdown-check',
      // Without it Google serves a machine translation chosen at random (zh-TW,
      // pt-BR were both seen), whose headers no longer say "Shutdown date".
      'accept-language': 'en',
      accept: source.format === 'markdown' ? 'text/markdown, text/plain' : 'text/html',
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const text = await response.text();
  if (text.length > MAX_PAGE_CHARS) throw new Error(`page is ${text.length} characters, over the limit`);
  return text;
}

/** A blip is not a layout change: three tries before a page counts as unread. */
async function readPage(source: ShutdownSource): Promise<string> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await fetchPage(source);
    } catch (error) {
      if (attempt === ATTEMPTS) throw error;
      await new Promise((done) => setTimeout(done, attempt * 2000));
    }
  }
}

async function readPrevious(): Promise<ShutdownReport | undefined> {
  try {
    return JSON.parse(await readFile(REPORT_PATH, 'utf8')) as ShutdownReport;
  } catch {
    return undefined; // the first run, or a damaged report: nothing to carry forward
  }
}

async function main(): Promise<void> {
  const dryRun = process.argv.includes('--dry-run');
  const checkedAt = new Date();
  const today = checkedAt.toISOString().slice(0, 10);
  const catalog = JSON.parse(await readFile(CATALOG_PATH, 'utf8')) as PricingCatalog;
  // Rows already archived are settled; asking about them again is noise.
  const live = catalog.models.filter((model) => model.status !== 'deprecated');

  const previous = await readPrevious();
  const sinceByUrl = new Map((previous?.sources ?? []).map((source) => [source.url, source]));
  const sources: ShutdownReport['sources'] = [];
  const unread: ShutdownSource[] = [];
  const results: { source: ShutdownSource; notices: Notice[] }[] = [];
  for (const source of SOURCES) {
    let notices: Notice[] = [];
    let problem: string | undefined;
    try {
      notices = readNotices(source, await readPage(source));
      problem = blindReading(source, notices);
    } catch (error) {
      problem = error instanceof Error ? error.message : String(error);
    }
    // Rows that did read are still used: a short reading is a warning about the
    // page, not a reason to ignore the dates it gave.
    results.push({ source, notices });
    if (problem === undefined) {
      sources.push({ url: source.url, ok: true, notices: notices.length });
      console.log(`✓ ${source.label}: ${notices.length} dated model(s)`);
      continue;
    }
    unread.push(source);
    const since = failingSince(sinceByUrl.get(source.url), previous?.checkedAt, today);
    sources.push({
      url: source.url,
      ok: false,
      notices: notices.length,
      note: problem,
      failingSince: since,
    });
    console.warn(
      `::warning::could not read ${source.label} (${source.url}), failing since ${since}: ${problem}`,
    );
  }

  const read = matchShutdowns({ models: live, results, today });
  const kept = carryForward({ previous, unread, read, models: live, today });
  const items = [...read, ...kept].sort((a, b) => a.id.localeCompare(b.id));
  for (const item of items) {
    console.log(
      `  ${item.shutDown ? '✗ SHUT DOWN' : '· scheduled'} ${item.id} (${item.vendorName}) on ${item.date}` +
        (item.lastReadOn ? ` (page unread today; last read ${item.lastReadOn})` : ''),
    );
  }
  const overdue = items.filter((item) => item.shutDown);
  console.log(`→ ${overdue.length} live model(s) past their vendor's shutdown date`);

  const report: ShutdownReport = {
    schemaVersion: SHUTDOWN_CHECK_SCHEMA_VERSION,
    checkedAt: checkedAt.toISOString(),
    sources,
    items,
  };
  if (dryRun) {
    console.log('(dry run — nothing written)');
    return;
  }
  await mkdir(dirname(REPORT_PATH), { recursive: true });
  await writeFile(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  console.log(`✓ wrote ${REPORT_PATH}`);
}

main().catch((error: unknown) => {
  // Never fail the morning: the price sync runs regardless.
  console.warn(
    `::warning::shut-down check failed: ${error instanceof Error ? error.message : String(error)}`,
  );
});
