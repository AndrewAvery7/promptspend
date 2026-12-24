/**
 * Daily coverage-gap check and early warning.
 *
 *   fetch another tracker's model list, OpenRouter's model list, the price feed
 *   and the published catalog -> find first-party feed rows no capture rule
 *   picks up, models a tracked vendor sells that the feed lacks, companies not
 *   tracked yet, and rows held back as likely duplicates -> write a report and
 *   tell the workflow whether to open, refresh or close the issue
 *
 * Read-only: it never touches the catalog. The other tracker's list supplies
 * names only; see scripts/lib/coverage-gaps.ts for why its prices are not used.
 *
 *   npx tsx scripts/watch-coverage-gaps.ts
 *
 * Writes `coverage-gaps-report.md` and, when running in GitHub Actions,
 * `found=true|false` to $GITHUB_OUTPUT.
 */
import { appendFile, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findCoverageGaps, renderGapReport, type HintModel, type IgnoreRule } from './lib/coverage-gaps';
import { loadCaptureRules, readStartLine } from './lib/capture-rules';
import { holdLikelyDuplicates } from './lib/capture-guard';
import {
  findNewVendors,
  findUnfedModels,
  renderEarlyWarning,
  type OpenRouterIgnoreRule,
} from './lib/early-warning';
import { fromLiteLLM, type Override } from './lib/normalize';
import type { PricingCatalog } from '../src/lib/pricing/types';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FEED_URL =
  'https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json';
/** Model Price Watch's public list (CC BY 4.0). Names only are used. */
const HINT_URL = 'https://modelpricewatch.com/api/v1/models.json';
const HINT_SOURCE = 'https://modelpricewatch.com';
const OPENROUTER_URL = 'https://openrouter.ai/api/v1/models';
const FETCH_TIMEOUT_MS = 30_000;
const MAX_PAYLOAD_BYTES = 32 * 1024 * 1024;
/** The real feed carries thousands of rows and the hint list hundreds; far fewer means truncation. */
const MIN_FEED_ENTRIES = 500;
const MIN_HINTS = 50;

async function getJson(url: string): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      headers: { 'user-agent': 'promptspend-watch', accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`${url} responded ${response.status}`);
    const text = await response.text();
    if (text.length > MAX_PAYLOAD_BYTES) throw new Error(`${url} is ${text.length} bytes, over the limit`);
    return JSON.parse(text) as unknown;
  } finally {
    clearTimeout(timer);
  }
}

async function readJson<T>(path: string): Promise<T> {
  return JSON.parse(await readFile(resolve(ROOT, path), 'utf8')) as T;
}

async function main(): Promise<void> {
  const allowlist = loadCaptureRules(ROOT);
  const startLine = readStartLine(ROOT);
  const overrides = (await readJson<{ models: Override[] }>('data/pricing-overrides.json')).models;
  const { items: ignore, openrouter: openrouterIgnore } = await readJson<{
    items: IgnoreRule[];
    openrouter: OpenRouterIgnoreRule[];
  }>('data/coverage-ignore.json');
  const catalog = await readJson<PricingCatalog>('public/data/pricing.json');

  const feed = (await getJson(FEED_URL)) as Record<string, unknown>;
  if (typeof feed !== 'object' || feed === null || Object.keys(feed).length < MIN_FEED_ENTRIES) {
    throw new Error('the feed looks truncated; refusing to report from it');
  }
  const hintBody = (await getJson(HINT_URL)) as { data?: unknown };
  const hints = Array.isArray(hintBody?.data) ? (hintBody.data as HintModel[]) : [];
  if (hints.length < MIN_HINTS)
    throw new Error(`the hint list has ${hints.length} rows; refusing to report from it`);

  const gaps = findCoverageGaps({ hints, feed, allowlist, published: catalog.models, ignore });

  const openrouterBody = (await getJson(OPENROUTER_URL)) as { data?: { id?: unknown }[] };
  const openrouterIds = (openrouterBody?.data ?? [])
    .map((item) => item.id)
    .filter((id): id is string => typeof id === 'string');
  if (openrouterIds.length < MIN_HINTS) {
    throw new Error(`OpenRouter listed ${openrouterIds.length} models; refusing to report from it`);
  }
  const unfed = findUnfedModels({
    openrouterIds,
    startLine,
    allowlist,
    published: catalog.models,
    feedKeys: Object.keys(feed),
    ignore: openrouterIgnore,
  });
  const vendors = findNewVendors({ openrouterIds, startLine, allowlist, ignore: openrouterIgnore });
  const { held } = holdLikelyDuplicates({
    rates: fromLiteLLM(feed, allowlist),
    previous: catalog,
    decided: new Set(overrides.map((override) => override.id)),
  });

  const date = new Date().toISOString().slice(0, 10);
  const warning = renderEarlyWarning({ unfed, vendors, held });
  const report =
    gaps.length > 0 || warning === ''
      ? `${renderGapReport(gaps, date, HINT_SOURCE)}${warning ? `\n${warning}` : ''}`
      : `Early warning, checked ${date}.\n\n${warning}`;
  await writeFile(resolve(ROOT, 'coverage-gaps-report.md'), report);

  console.log(`compared ${hints.length} listed models; ${gaps.length} uncaptured first-party feed row(s)`);
  for (const gap of gaps) console.log(`  ${gap.key}: $${gap.inputPerMillion} / $${gap.outputPerMillion}`);
  console.log(
    `${unfed.length} sold but not in the feed; ${vendors.length} new companies; ${held.length} held`,
  );
  for (const row of unfed) console.log(`  not in feed: ${row.openrouterId}`);
  for (const slug of vendors) console.log(`  new company: ${slug}`);
  for (const row of held) console.log(`  held: ${row.sourceKey} looks like ${row.likelyDuplicateOf}`);

  const found = gaps.length + unfed.length + vendors.length + held.length > 0;
  if (process.env.GITHUB_OUTPUT) {
    await appendFile(process.env.GITHUB_OUTPUT, `found=${found}\n`);
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
