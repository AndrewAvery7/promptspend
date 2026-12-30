/**
 * Bundle budget.
 *
 * The initial payload is the one number that decides whether a phone on a bad
 * connection ever sees a cost card. It is easy to lose fifty kilobytes at a
 * time and never notice, so the limit is written down and checked in CI.
 *
 * The tokenizer is measured separately and given a much larger allowance: it is
 * fetched only when someone actually pastes text for an OpenAI-family model. It
 * must never join the initial chunk — a regression that inlines it would blow the
 * initial budget, which is the point. Each vocabulary is a file of its own and a
 * paste needs one of them, so what is measured is the counting script plus the
 * largest vocabulary.
 *
 *   npm run build && npm run check:budget
 */
import { readdir, readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ASSETS = resolve(ROOT, 'dist/assets');
const README = resolve(ROOT, 'README.md');

/**
 * Gzipped kilobytes of script each kind of page loads before anyone touches it.
 * Raise deliberately, with a note about what bought it.
 *
 * Until 2026-12-29 one number covered every script in the build added together
 * (122 KB at the end), so a script for one page counted against all of them and
 * no page's own weight was known. The notes behind that number are in this
 * file's history. Each limit below is the measured size plus about two kilobytes.
 */
const PAGES: Record<string, number> = {
  // 91 until 2026-12-30: the Evershipped badge in the footer (a measured 91.1).
  'index.html': 92,
  'receipt/index.html': 76,
  'token-counter/index.html': 63,
  'claude-token-cost-calculator/index.html': 63,
  'images/index.html': 63,
  'video/index.html': 63,
  'models/index.html': 60,
  'free-tiers/index.html': 60,
};

const BUDGETS = {
  initialCss: 40,
  // 2048 until 2026-12-29, when both vocabularies were one file (a measured 1603).
  tokenizer: 1200,
};

async function gzippedKb(path: string): Promise<number> {
  return gzipSync(await readFile(path)).length / 1024;
}

/**
 * Every script a page fetches by itself: the ones its HTML names, and the ones
 * those import. A dynamic `import()` is not followed, because nothing loads it
 * until it is needed.
 */
async function pageScripts(page: string): Promise<Set<string>> {
  const found = new Set<string>();
  const visit = async (file: string): Promise<void> => {
    if (found.has(file) || !existsSync(join(ASSETS, file))) return;
    found.add(file);
    const code = await readFile(join(ASSETS, file), 'utf8');
    for (const [, next] of code.matchAll(/(?:from|import)\s*["']\.\/([^"']+\.js)["']/g)) await visit(next!);
  };
  const html = await readFile(resolve(ROOT, 'dist', page), 'utf8');
  for (const [, file] of html.matchAll(/(?:src|href)="[^"]*\/assets\/([^"?/]+\.js)/g)) await visit(file!);
  return found;
}

async function main(): Promise<void> {
  if (!existsSync(ASSETS)) {
    console.error(`✗ ${ASSETS} does not exist — run \`npm run build\` first.`);
    process.exitCode = 1;
    return;
  }

  const files = await readdir(ASSETS);
  let initialCss = 0;
  let counter = 0;
  const vocabularies: number[] = [];

  for (const file of files) {
    const path = join(ASSETS, file);
    if (!(await stat(path)).isFile()) continue;
    const kb = await gzippedKb(path);
    if (file.startsWith('tokenizer-worker-')) counter += kb;
    else if (file.startsWith('tokenizer-')) vocabularies.push(kb);
    else if (file.endsWith('.css')) initialCss += kb;
  }

  const tokenizer = counter + Math.max(0, ...vocabularies);

  const results: { name: string; actual: number; budget: number }[] = [];
  let initialJs = 0;
  for (const [page, budget] of Object.entries(PAGES)) {
    const scripts = await pageScripts(page);
    let actual = 0;
    for (const file of scripts) actual += await gzippedKb(join(ASSETS, file));
    if (page === 'index.html') initialJs = actual;
    // A page whose scripts were not found would pass any limit.
    if (scripts.size === 0) actual = Number.POSITIVE_INFINITY;
    results.push({ name: `/${page.replace('index.html', '')}`, actual, budget });
  }
  results.push(
    { name: 'initial CSS', actual: initialCss, budget: BUDGETS.initialCss },
    { name: 'tokenizer (lazy)', actual: tokenizer, budget: BUDGETS.tokenizer },
  );

  let failed = false;
  for (const { name, actual, budget } of results) {
    const ok = actual <= budget;
    if (!ok) failed = true;
    console.log(
      `${ok ? '✓' : '✗'} ${name.padEnd(32)} ${actual.toFixed(1).padStart(7)} KB gzip / ${budget} KB budget`,
    );
  }

  if (counter === 0 || vocabularies.length < 2) {
    console.error(
      '✗ the tokenizer should be a counting script and one file per vocabulary — it may have been inlined',
    );
    failed = true;
  }

  /**
   * The README badge has to match what was just measured.
   *
   * It claimed 74 KB while the real payload was 80.8 — stale since some commit
   * nobody can name, because a hand-written number in a README has nothing
   * checking it. That is the same failure as the test count badge and the
   * `docs/` totals: a figure that was true once and quietly stopped being so.
   * The script holding the measurement is the only thing that can keep it
   * honest, so it does.
   */
  const badge = /initial%20payload-(\d+)%20KB%20gzip/.exec(await readFile(README, 'utf8'));
  const claimed = badge ? Number(badge[1]) : null;
  const measured = Math.round(initialJs);
  // gzip output differs by a few bytes between machines (CI's Linux build and a
  // Windows build disagreed on 2026-11-29 at 109.5 KB), so within 0.05 KB of a
  // half either neighboring whole number is accepted. Anything further off
  // still fails.
  const nearHalf = Math.abs((initialJs % 1) - 0.5) <= 0.05;
  const badgeOk =
    claimed === measured || (nearHalf && claimed !== null && Math.abs(initialJs - claimed) < 0.56);
  if (claimed === null) {
    console.error('✗ the README has no initial-payload badge to check');
    failed = true;
  } else if (!badgeOk) {
    console.error(`✗ README badge says ${claimed} KB, the build measures ${measured} KB — update the badge`);
    failed = true;
  } else {
    console.log(`✓ README badge      ${claimed} KB, matching the build (${initialJs.toFixed(2)} KB)`);
  }

  if (failed) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
