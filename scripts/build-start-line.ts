/**
 * Draws the start line for vendor-wide capture: data/feed-start-line.json.
 *
 *   npx tsx scripts/build-start-line.ts                 # print what it would record
 *   npx tsx scripts/build-start-line.ts --write --admit "dashscope/qwen4-max,meta/muse-ember-1.0"
 *
 * The maker rules in data/models-allowlist.json take every priced chat row a
 * vendor sells under its own label. Run against the feed as it stood when they
 * were introduced, that would have added hundreds of old versions, dated
 * copies and floating aliases at once. The start line records those rows as
 * already decided, so the rules only ever take what appears after it. Keys
 * passed with --admit are the ones decided IN: they are left off the line and
 * the next sync captures them.
 *
 * Normally run once. Re-drawing it later forgets which rows arrived since the
 * first drawing, so prefer a coverage-ignore entry for a single row.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { START_LINE_PATH, loadCaptureRules, type StartLine } from './lib/capture-rules';
import { vendorSlug } from './lib/early-warning';
import { makerOf, matchNamedFamily, slugify } from './lib/normalize';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FEED_URL =
  'https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json';
const OPENROUTER_URL = 'https://openrouter.ai/api/v1/models';

async function getJson(url: string): Promise<unknown> {
  const response = await fetch(url, { headers: { 'user-agent': 'promptspend-start-line' } });
  if (!response.ok) throw new Error(`${url} responded ${response.status}`);
  return response.json() as Promise<unknown>;
}

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index === -1 ? undefined : process.argv[index + 1];
}

async function main(): Promise<void> {
  const write = process.argv.includes('--write');
  const admit = new Set((argValue('--admit') ?? '').split(',').filter(Boolean));
  const feedFile = argValue('--litellm-file');

  const rules = { ...loadCaptureRules(ROOT), startLine: new Set<string>() };
  const catalog = JSON.parse(await readFile(resolve(ROOT, 'public/data/pricing.json'), 'utf8')) as {
    models: { id: string }[];
  };
  const published = new Set(catalog.models.map((model) => model.id));
  const feed = (feedFile ? JSON.parse(await readFile(feedFile, 'utf8')) : await getJson(FEED_URL)) as Record<
    string,
    Record<string, unknown>
  >;

  const feedKeys: string[] = [];
  for (const [key, entry] of Object.entries(feed)) {
    if (typeof entry !== 'object' || entry === null) continue;
    if (entry.mode !== 'chat' && entry.mode !== 'responses') continue;
    if (matchNamedFamily(key, rules) || !makerOf(key, rules)) continue;
    if (published.has(slugify(key)) || admit.has(key)) continue;
    feedKeys.push(key);
  }
  for (const key of admit) {
    if (!(key in feed)) throw new Error(`--admit ${key}: not a key in the feed`);
    if (!makerOf(key, rules)) throw new Error(`--admit ${key}: no maker rule would capture it`);
  }

  const openrouter = (await getJson(OPENROUTER_URL)) as { data?: { id: string }[] };
  // `~vendor/…-latest` ids are floating pointers, not models; the early warning skips them too.
  const ids = (openrouter.data ?? []).map((item) => item.id).filter((id) => !id.startsWith('~'));
  if (ids.length < 50) throw new Error(`OpenRouter listed only ${ids.length} models; refusing`);
  const tracked = new Set((rules.makers ?? []).flatMap((maker) => maker.openrouter ?? []));

  const line: StartLine = {
    date: new Date().toISOString().slice(0, 10),
    feedKeys: feedKeys.sort(),
    openrouterModels: ids.filter((id) => tracked.has(vendorSlug(id))).sort(),
    openrouterVendors: [...new Set(ids.map(vendorSlug))].filter(Boolean).sort(),
  };

  console.log(
    `${line.feedKeys.length} feed rows decided at the line; ${admit.size} admitted; ` +
      `${line.openrouterModels.length} OpenRouter models under tracked vendors; ` +
      `${line.openrouterVendors.length} OpenRouter vendors`,
  );
  if (!write) {
    for (const key of line.feedKeys) console.log(`  ${key}`);
    return;
  }
  const body = {
    $comment:
      'The start line for vendor-wide capture (see "$makers" in data/models-allowlist.json). feedKeys are the feed rows a maker rule would match that already existed on this date and were decided then; a maker rule never captures one. A row that appears after this date is captured the morning the feed carries it, flagged for review. openrouterModels and openrouterVendors are what OpenRouter listed on this date, so the daily early warning names only what is new. Drawn by scripts/build-start-line.ts; to leave out one row later, add it to data/coverage-ignore.json instead of re-drawing.',
    ...line,
  };
  await writeFile(resolve(ROOT, START_LINE_PATH), `${JSON.stringify(body, null, 2)}\n`);
  console.log(`wrote ${START_LINE_PATH}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
