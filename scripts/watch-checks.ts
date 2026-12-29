/**
 * The alarm for the daily checks themselves: is each one still reading?
 *
 *   read the reports the morning's checks left -> find any source unread for a
 *   second day, any check that read nothing, any report no longer written ->
 *   keep one rolling issue -> fail the run while anything is wrong
 *
 * Run by .github/workflows/watch-checks.yml, which the pricing sync starts as
 * it finishes and a schedule starts on its own. Separate from the sync on
 * purpose: a blind check must be loud without holding back the day's prices,
 * and the sync cannot report that it never ran. The rules and the reason for
 * each are in scripts/lib/check-health.ts.
 *
 *   npx tsx scripts/watch-checks.ts --dry-run   # print, touch no issue
 */
import { appendFile, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertAdoptionFile, type AdoptionFile } from '../src/lib/adoption';
import { parseCheckReport } from '../src/lib/free-tiers/check';
import { assertFreeTiers } from '../src/lib/free-tiers/types';
import { daysRunning, findHealthProblems, type PageCheckReport } from './lib/check-health';
import { syncIssue } from './lib/github-issues';
import { cell, type RollingIssue } from './lib/rolling-issue';
import type { ShutdownReport } from './lib/shutdowns';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TITLE = 'A daily check cannot read its source';
const REPO_URL = `https://github.com/${process.env.GH_REPO ?? 'AndrewAvery7/promptspend'}`;

/** A missing or damaged report is a finding here, never a crash. */
async function report<T>(path: string): Promise<T | undefined> {
  try {
    return JSON.parse(await readFile(resolve(ROOT, path), 'utf8')) as T;
  } catch {
    return undefined;
  }
}

async function adoption(): Promise<AdoptionFile | undefined> {
  const raw = await report<unknown>('data/adoption.json');
  try {
    assertAdoptionFile(raw);
    return raw;
  } catch {
    return undefined;
  }
}

async function main(): Promise<void> {
  const dryRun = process.argv.includes('--dry-run');
  const now = new Date();
  const today = now.toISOString().slice(0, 10);

  const facts: unknown = JSON.parse(await readFile(resolve(ROOT, 'data/free-tiers.json'), 'utf8'));
  assertFreeTiers(facts);
  const freeTiers = await report<unknown>('public/data/free-tier-check.json');

  const problems = findHealthProblems({
    now,
    shutdowns: await report<ShutdownReport>('public/data/shutdown-check.json'),
    pageChecks: [
      {
        name: 'check of text model prices on vendor pages',
        report: await report<PageCheckReport>('public/data/vendor-check.json'),
      },
      {
        name: 'check of image prices on vendor pages',
        report: await report<PageCheckReport>('public/data/vendor-check-images.json'),
      },
      {
        name: 'check of video prices on vendor pages',
        report: await report<PageCheckReport>('public/data/vendor-check-video.json'),
      },
    ],
    freeTiers: freeTiers === undefined ? undefined : parseCheckReport(freeTiers),
    freeTierUrls: new Map(
      Object.values(facts.providers).flatMap((record) =>
        record.facts.map((fact) => [fact.id, fact.readUrl ?? fact.url] as const),
      ),
    ),
    adoption: await adoption(),
  });

  const rows = problems.map((problem) => ({
    key: problem.key,
    line: `| ${cell(problem.what)} | ${problem.since ?? 'unknown'} | ${
      problem.since ? daysRunning(problem.since, today) : '—'
    } | ${cell(problem.detail).slice(0, 300)} |`,
  }));
  const issue: RollingIssue = {
    title: TITLE,
    labels: ['pricing'],
    intro:
      `Checked ${today}. A check that cannot read its source finds nothing wrong, so it looks healthy. ` +
      'These are not reading. **No price has been changed because of it**: each affected row keeps its last ' +
      'confirmed date, and a shut-down date already known is kept.',
    header: '| What cannot be read | Since | Days | Why |\n| --- | --- | --- | --- |',
    items: rows,
    outro:
      'Open the page. If the vendor moved or redesigned it, fix the address or the reader (`scripts/lib/shutdowns.ts` ' +
      'for shut-down dates, `verifiedUrl` in `data/pricing-overrides.json` for text prices, `data/free-tiers.json` ' +
      'for free-tier wording). If a whole check is listed, read its step in the latest ' +
      `[Sync pricing](${REPO_URL}/actions/workflows/sync-pricing.yml) run. ` +
      'This text is rewritten every day and the issue ' +
      'closes itself once everything reads again.',
    resolved: `Everything reads again (checked ${today}).`,
  };
  for (const row of rows) console.log(row.line);
  console.log(`${problems.length} source(s) or check(s) not reading`);
  syncIssue(issue, { dryRun });

  if (process.env.GITHUB_STEP_SUMMARY) {
    const body = rows.length > 0 ? [issue.header, ...rows.map((row) => row.line)].join('\n') : issue.resolved;
    await appendFile(process.env.GITHUB_STEP_SUMMARY, `### Are the daily checks reading?\n\n${body}\n`);
  }
  // Red as well as filed, so it also reaches the failure email.
  if (problems.length > 0 && !dryRun) {
    console.error(`::error title=${TITLE}::${problems.map((problem) => problem.what).join('; ')}`);
    process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
