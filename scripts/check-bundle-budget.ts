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

/** Gzipped kilobytes. Raise deliberately, with a note about what bought it. */
const BUDGETS = {
  // 100 until 2026-10-24, then 105: the generated pages' live header (its script,
  // the shared header sheet and the theme script) is built into this same folder
  // and this check adds up every file in it, so those ~3 KB are counted here
  // although the calculator never loads them.
  // 107 from 2026-10-29: the token counter's own script (src/chrome/token-counter.ts)
  // lands in the same folder, and the code it shares with the calculator is split
  // into a small chunk of its own, adding about 1.5 KB to this sum. The calculator's
  // own load is unchanged.
  // 109 from 2026-11-10: the homepage conversion pass — the "Start from an example"
  // chips (five workloads and their suggested model ids), the phone cost bar and
  // the hero's "Estimate my cost" jump — estimated at about 1.2 KB gzip, taking the
  // sum from about 107 to a measured 108.2. This one is the calculator's own load.
  // 110 from 2026-11-28: the footer's "Listed on" row grew (PeerPush back on
  // 2026-11-27, MCP Market's grade on 2026-11-28, and the line break that puts
  // the MCP strips on a row of their own), taking the sum to a measured 109.1.
  // 111 from 2026-12-03: hand-drawn flags for Japan and South Korea (Sakana AI and
  // Upstage, listed in #448) so every listed country shows its flag, about 0.3 KB,
  // taking the sum to a measured 110.3.
  // 112 from 2026-12-09: models listed since then (the catalog's model ids and
  // names ride in the calculator's load) took the sum to a measured 111.01 when
  // Muse Ember 1.1 was added; a whole kilobyte of headroom, as before.
  // 113 from 2026-12-17: specialized-model labels (OpenAI's healthcare, legal,
  // life sciences and cybersecurity groups: the group table, the badge, the
  // "Show specialized models" switch and the same-group swap rule) took the sum
  // to a measured 112.05 before the 15 models themselves reach the catalog; a
  // whole kilobyte of headroom, as before.
  // 115 from 2026-12-19: the image section's estimator script (1.6 KB, loaded
  // only by the /images/ pages; the homepage gains nothing but the header's
  // section switcher, about 0.1 KB) took the sum to a measured 113.7. An
  // earlier draft shared the image catalog validator with the homepage's chunk
  // and cost 3.5 KB; estimate.ts imports types only so that cannot recur.
  // 117 from 2026-12-19: the video section's estimator script (1.8 KB, loaded
  // only by the /video/ pages, and like the image one importing types only)
  // took the sum to a measured 116.0; the homepage gains only the switcher's
  // Video link. A whole kilobyte of headroom, as before.
  // 120 from 2026-12-24: the Claude token cost calculator's script (1.3 KB, loaded
  // only by that page) and the home page's links to the free-API comparison and
  // the calculators and its newest models (about 1 KB) took the sum to a measured
  // 118.7; a whole kilobyte of headroom, as before.
  // 123 from 2026-12-29, for two changes that landed the same day and measured
  // 121.8 together. Promotions are counted only until they end (the yearly
  // figure, "cheapest today", and the end date beside each promotional price)
  // and a missing batch rate is told apart from a vendor that offers none. All
  // in the calculator's own load, about 1 KB.
  // The other is the number box beside every slider (reading typed amounts,
  // its limits and its messages, about 1 KB, the calculator's own load). About a
  // kilobyte of headroom, as before.
  // 125 later the same day: the alert sign-up's choices, the rule that picks the
  // example models from the catalog, and announced price changes and time-of-day
  // rates in the engine took the sum to a measured 123.5.
  initialJs: 125,
  initialCss: 40,
  // 2048 until 2026-12-29, when both vocabularies were one file (a measured 1603).
  tokenizer: 1200,
};

async function gzippedKb(path: string): Promise<number> {
  return gzipSync(await readFile(path)).length / 1024;
}

async function main(): Promise<void> {
  if (!existsSync(ASSETS)) {
    console.error(`✗ ${ASSETS} does not exist — run \`npm run build\` first.`);
    process.exitCode = 1;
    return;
  }

  const files = await readdir(ASSETS);
  let initialJs = 0;
  let initialCss = 0;
  let counter = 0;
  const vocabularies: number[] = [];

  for (const file of files) {
    const path = join(ASSETS, file);
    if (!(await stat(path)).isFile()) continue;
    const kb = await gzippedKb(path);
    if (file.startsWith('tokenizer-worker-')) counter += kb;
    else if (file.startsWith('tokenizer-')) vocabularies.push(kb);
    else if (file.endsWith('.js')) initialJs += kb;
    else if (file.endsWith('.css')) initialCss += kb;
  }

  const tokenizer = counter + Math.max(0, ...vocabularies);

  const results = [
    { name: 'initial JS', actual: initialJs, budget: BUDGETS.initialJs },
    { name: 'initial CSS', actual: initialCss, budget: BUDGETS.initialCss },
    { name: 'tokenizer (lazy)', actual: tokenizer, budget: BUDGETS.tokenizer },
  ];

  let failed = false;
  for (const { name, actual, budget } of results) {
    const ok = actual <= budget;
    if (!ok) failed = true;
    console.log(
      `${ok ? '✓' : '✗'} ${name.padEnd(18)} ${actual.toFixed(1).padStart(7)} KB gzip / ${budget} KB budget`,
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
