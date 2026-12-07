/**
 * Refresh the download counts shown under the homepage hero.
 *
 *   read npm and Open VSX -> keep only totals that moved forward ->
 *   write data/adoption.json
 *
 * Run by .github/workflows/sync-pricing.yml each morning, before its commit
 * steps, so a changed figure rides along with the day's catalog. Needs no keys:
 * both registries publish these numbers openly. It never fails the morning: a
 * registry that cannot be read keeps yesterday's figure, with yesterday's date,
 * and the reason is printed as a workflow warning. See src/lib/adoption.ts.
 *
 *   npx tsx scripts/sync-adoption.ts             # read and write
 *   npx tsx scripts/sync-adoption.ts --dry-run   # read and print, write nothing
 */
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertAdoptionFile, mergeReadings, npmRanges, type Reading } from '../src/lib/adoption';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FILE = resolve(ROOT, 'data/adoption.json');
const TIMEOUT_MS = 20_000;
const HEADERS = { 'user-agent': 'promptspend-adoption-check', accept: 'application/json' };

const NPM_PACKAGE = '@promptspend/mcp';
const OPEN_VSX_EXTENSION = 'promptspend/promptspend';

async function getJson(url: string): Promise<unknown> {
  const response = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`${url} answered HTTP ${response.status}`);
  return response.json();
}

function message(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

async function readNpm(today: string): Promise<Reading> {
  const id = 'npm-mcp';
  try {
    const encoded = NPM_PACKAGE.replace('/', '%2f');
    const meta = (await getJson(`https://registry.npmjs.org/${encoded}`)) as { time?: { created?: string } };
    const created = meta.time?.created;
    if (!created) return { id, error: 'registry gave no first-publication date' };
    let total = 0;
    for (const [from, to] of npmRanges(created, today)) {
      const point = (await getJson(`https://api.npmjs.org/downloads/point/${from}:${to}/${NPM_PACKAGE}`)) as {
        downloads?: unknown;
      };
      if (typeof point.downloads !== 'number') return { id, error: `no download figure for ${from}..${to}` };
      total += point.downloads;
    }
    return { id, total };
  } catch (cause) {
    return { id, error: message(cause) };
  }
}

async function readOpenVsx(): Promise<Reading> {
  const id = 'openvsx-extension';
  try {
    const body = (await getJson(`https://open-vsx.org/api/${OPEN_VSX_EXTENSION}`)) as {
      downloadCount?: unknown;
    };
    if (typeof body.downloadCount !== 'number') return { id, error: 'no downloadCount in the answer' };
    return { id, total: body.downloadCount };
  } catch (cause) {
    return { id, error: message(cause) };
  }
}

async function main(): Promise<void> {
  const dryRun = process.argv.includes('--dry-run');
  const today = new Date().toISOString().slice(0, 10);
  const previous: unknown = JSON.parse(await readFile(FILE, 'utf8'));
  assertAdoptionFile(previous);

  const readings = await Promise.all([readNpm(today), readOpenVsx()]);
  const { file, warnings } = mergeReadings(previous, readings, today);
  for (const warning of warnings) console.log(`::warning::adoption ${warning}`);
  for (const row of file.counts) console.log(`  ${row.id}: ${row.total} (counted ${row.countedOn})`);

  const next = `${JSON.stringify(file, null, 2)}\n`;
  if (dryRun) {
    console.log('dry run: nothing written');
    return;
  }
  if (next === `${JSON.stringify(previous, null, 2)}\n`) {
    console.log('✓ adoption counts unchanged');
    return;
  }
  await writeFile(FILE, next, 'utf8');
  console.log('✓ adoption counts written');
}

main().catch((cause: unknown) => {
  // A broken file is the one thing worth stopping for: the strip reads it at
  // build time. Everything network-side is a warning above.
  console.error(`::error::${message(cause)}`);
  process.exitCode = 1;
});
