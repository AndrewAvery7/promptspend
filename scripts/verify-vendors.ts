/**
 * Daily vendor-page check — rung 1 upkeep.
 *
 *   overrides -> group by page -> read each page -> transcribe the listed prices
 *   -> compare with the record -> refresh `lastVerified` where the page agrees
 *   -> write the report the sync consumes
 *
 * Run by .github/workflows/sync-pricing.yml every morning, before the sync,
 * so the catalog it publishes carries today's confirmations and today's
 * disagreements.
 *
 * The check never writes a price and never fails the morning: a page that
 * cannot be read leaves its rows exactly as they were, and the 30-day
 * staleness rule in merge.ts remains the backstop for a page that stays
 * unreadable. What it does do is make the vendor's own page the thing that
 * moves a hand-verified date — every day, for every row, instead of whenever
 * somebody remembered.
 *
 *   npm run verify:vendors              # read pages, refresh dates, write report
 *   npm run verify:vendors -- --dry-run # read and compare, write nothing
 *   npm run verify:vendors -- --only kimi   # pages/ids containing "kimi"
 *
 * Environment — the reader is whichever key is present, in this order:
 *   DEEPSEEK_API_KEY    DeepSeek, OpenAI-style chat completions in JSON mode.
 *                       The default: this is a transcription job, and DeepSeek
 *                       does it for a fraction of the cost.
 *   ANTHROPIC_API_KEY   Anthropic, structured output (schema-enforced JSON).
 *                       The fallback: used when no DeepSeek key is set, or
 *                       for the rest of the morning once DeepSeek refuses its.
 *   Neither             the check is skipped, not failed.
 *   VENDOR_CHECK_MODEL  overrides the reader's model id (deepseek-v4-flash /
 *                       claude-opus-5 by default).
 *   VENDOR_CHECK_READER deepseek or anthropic: use only that one, to test it.
 *   FIRECRAWL_API_KEY   optional; renders JavaScript-heavy pages. Without it a
 *                       plain fetch is used, which only serves server-rendered
 *                       pages faithfully.
 */
import Anthropic from '@anthropic-ai/sdk';
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Model, PricingCatalog } from '../src/lib/pricing/types';
import type { Override } from './lib/normalize';
import {
  applyConfirmations,
  buildChatCompletionRequest,
  buildExtractionPrompt,
  buildReport,
  chatCompletionText,
  checkableRows,
  questionedRows,
  compareGroup,
  DEFAULT_ANTHROPIC_MODEL,
  DEFAULT_DEEPSEEK_MODEL,
  EXTRACTION_SCHEMA,
  EXTRACTION_SYSTEM_PROMPT,
  groupByPage,
  hasHollowTable,
  markdownTwinUrl,
  htmlToText,
  parseJsonReply,
  pageRow,
  parsePageExtraction,
  unreadPage,
  type VendorCheckItem,
  type VendorPageReport,
} from './lib/vendor-check';
import {
  applyImageConfirmations,
  applyImageReviewFlags,
  buildMediaReport,
  checkImageRows,
  groupImageRows,
  unreadImagePage,
  type MediaCheckItem,
  type MediaPageReport,
} from './lib/media-check';
import { assertImageCatalog, type ImageCatalog } from '../src/lib/images/types';
import {
  applyVideoConfirmations,
  applyVideoReviewFlags,
  buildVideoReport,
  checkVideoRows,
  groupVideoRows,
  stripEndedIntros,
  unreadVideoPage,
} from './lib/video-check';
import { assertVideoCatalog, type VideoCatalog } from '../src/lib/video/types';
import { markFailingPages, type PageCheckReport } from './lib/check-health';
import { claudeTokens, deepseekTokens, readerChain, type Reader } from './lib/reader-chain';
import { mergeEvidence, provePage, readFigures } from './lib/price-evidence';
import type { FigureEvidence, PriceEvidence } from '../src/lib/pricing/evidence';
import { isKeyRejection } from '../src/lib/free-tiers/check';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OVERRIDES_PATH = resolve(ROOT, 'data/pricing-overrides.json');
const CATALOG_PATH = resolve(ROOT, 'public/data/pricing.json');
const REPORT_PATH = resolve(ROOT, 'public/data/vendor-check.json');
/** Every stored price, when it was last seen on its page, and the line it stands in. */
const EVIDENCE_PATH = resolve(ROOT, 'public/data/price-evidence.json');
/** The image section: its own catalog, its own report, its own warnings. */
const IMAGES_PATH = resolve(ROOT, 'public/data/images.json');
const IMAGES_REPORT_PATH = resolve(ROOT, 'public/data/vendor-check-images.json');
/** The video section: the same, for `public/data/video.json`. */
const VIDEO_PATH = resolve(ROOT, 'public/data/video.json');
const VIDEO_REPORT_PATH = resolve(ROOT, 'public/data/vendor-check-video.json');

const FIRECRAWL_URL = 'https://api.firecrawl.dev/v2/scrape';
const DEEPSEEK_URL = 'https://api.deepseek.com/chat/completions';
const PAGE_FETCH_TIMEOUT_MS = 60_000;
/** A long pricing page is a long prompt; give the reader room. */
const READER_TIMEOUT_MS = 180_000;
/** Above this a page is not a pricing page; refuse rather than read a fragment. */
const MAX_PAGE_CHARS = 600_000;
/** Image rows are checked by pattern, not by a paid reader, so a long page
 *  costs nothing extra: Alibaba's one price page runs to about 670,000. */
const MAX_IMAGE_PAGE_CHARS = 2_000_000;

interface Args {
  dryRun: boolean;
  only?: string;
}

function parseArgs(argv: string[]): Args {
  const args: Args = { dryRun: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') args.dryRun = true;
    else if (arg === '--only') args.only = argv[++i];
  }
  return args;
}

async function readJson<T>(path: string): Promise<T | undefined> {
  if (!existsSync(path)) return undefined;
  return JSON.parse(await readFile(path, 'utf8')) as T;
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** Set once Firecrawl has refused the key, so a bad secret is reported once
 *  and the rest of the morning reads the pages the other way. */
let firecrawlRejected: string | undefined;

/** The page as text: its markdown twin where the vendor serves one, else
 *  rendered by Firecrawl when a key works, else fetched plain.
 *
 *  Markdown first, not Firecrawl: the rendered OpenAI page shows a flagship
 *  table and hides the rest behind an expander no renderer opens, so a
 *  Firecrawl read reported thirteen rows "not listed". `<url>.md` carries
 *  the whole table, costs nothing, and is the vendor's own text.
 *
 *  A Firecrawl failure is a reason to read the page another way, not a
 *  reason to leave its rows unread — the first live run with a stale key
 *  turned every page into "unconfirmed". */
async function readPage(
  url: string,
  options: { skipMarkdown?: boolean } = {},
): Promise<{ text: string; via: 'firecrawl' | 'markdown' | 'fetch' }> {
  const markdownTwin = options.skipMarkdown ? undefined : await fetchMarkdownVariant(url);
  if (markdownTwin) return { text: markdownTwin, via: 'markdown' };

  const firecrawlKey = process.env.FIRECRAWL_API_KEY;
  if (firecrawlKey && !firecrawlRejected) {
    try {
      return { text: await renderWithFirecrawl(url, firecrawlKey), via: 'firecrawl' };
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      // Firecrawl answers 403 both for a bad key and for one site it will not
      // read ("we do not support this site"). Only a key problem may switch it
      // off for the rest of the run: on 20 Dec the Meta page's refusal turned
      // every later page into a plain read and reported a dead key.
      if (error instanceof FirecrawlHttpError && isKeyRejection(error.status, error.detail)) {
        firecrawlRejected = reason;
        console.warn(
          `::warning::Firecrawl rejected the key (${reason}) — check FIRECRAWL_API_KEY. Reading every page without it.`,
        );
      } else {
        console.warn(`  · Firecrawl could not render this page (${reason}) — reading it another way`);
      }
    }
  }

  const response = await fetchWithTimeout(
    url,
    { headers: { 'user-agent': 'promptspend-vendor-check', accept: 'text/html,application/xhtml+xml' } },
    PAGE_FETCH_TIMEOUT_MS,
  );
  if (!response.ok) throw new Error(`page responded ${response.status}`);
  const text = htmlToText(await response.text());
  if (text.length < 200) throw new Error('page returned almost no text — probably rendered by JavaScript');
  return { text, via: 'fetch' };
}

class FirecrawlHttpError extends Error {
  constructor(
    readonly status: number,
    readonly detail: string,
  ) {
    super(`Firecrawl responded ${status}${detail ? ` (${detail})` : ''}`);
  }
}

async function renderWithFirecrawl(url: string, apiKey: string): Promise<string> {
  const response = await fetchWithTimeout(
    FIRECRAWL_URL,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ url, formats: ['markdown'], onlyMainContent: true, waitFor: 2000 }),
    },
    PAGE_FETCH_TIMEOUT_MS,
  );
  if (!response.ok) {
    const detail = (await response.text().catch(() => '')).replace(/\s+/g, ' ').trim().slice(0, 200);
    throw new FirecrawlHttpError(response.status, detail);
  }
  const payload = (await response.json()) as {
    success?: boolean;
    data?: { markdown?: string };
    error?: string;
  };
  const markdown = payload.data?.markdown;
  if (!payload.success || typeof markdown !== 'string' || markdown.trim() === '') {
    throw new Error(`Firecrawl returned no markdown${payload.error ? ` (${payload.error})` : ''}`);
  }
  return markdown;
}

async function fetchMarkdownVariant(url: string): Promise<string | undefined> {
  try {
    const response = await fetchWithTimeout(
      markdownTwinUrl(url),
      { headers: { 'user-agent': 'promptspend-vendor-check', accept: 'text/markdown, text/plain' } },
      PAGE_FETCH_TIMEOUT_MS,
    );
    if (!response.ok) return undefined;
    const body = await response.text();
    const type = response.headers.get('content-type') ?? '';
    // Some hosts answer the `.md` path with the ordinary HTML page.
    if (!type.includes('markdown') || /^\s*<(!doctype|html)/i.test(body)) return undefined;
    // A twin whose tables are empty frames is filled in by the browser: render the page.
    if (hasHollowTable(body)) {
      console.log(`  · ${url}.md has empty tables — rendering the page instead`);
      return undefined;
    }
    return body.trim().length >= 200 ? body : undefined;
  } catch {
    return undefined;
  }
}

/** DeepSeek: JSON mode promises an object, not our shape, so the reply is
 *  validated and a failure earns one retry that quotes the problem back. */
function deepseekReader(apiKey: string, model: string): Reader {
  return {
    label: `deepseek/${model}`,
    async read(url, rows, pageText, used) {
      const userPrompt = buildExtractionPrompt(url, rows, pageText);
      let previousError: string | undefined;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const response = await fetchWithTimeout(
          DEEPSEEK_URL,
          {
            method: 'POST',
            headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
            body: JSON.stringify(buildChatCompletionRequest(model, userPrompt, previousError)),
          },
          READER_TIMEOUT_MS,
        );
        if (!response.ok) {
          const body = (await response.text()).slice(0, 200).replace(/\s+/g, ' ');
          throw new Error(`DeepSeek responded ${response.status}${body ? ` (${body})` : ''}`);
        }
        const payload: unknown = await response.json();
        used(deepseekTokens(payload));
        try {
          return parsePageExtraction(parseJsonReply(chatCompletionText(payload)));
        } catch (error) {
          previousError = error instanceof Error ? error.message : String(error);
          if (attempt === 1) throw new Error(`the reading could not be used after a retry: ${previousError}`);
          console.warn(`  · reply could not be used (${previousError}) — asking once more`);
        }
      }
      // The loop above always returns or throws; this satisfies the type checker.
      throw new Error('unreachable');
    },
  };
}

/** Anthropic: the schema is enforced server-side, so the reply always parses. */
function anthropicReader(model: string): Reader {
  const client = new Anthropic();
  return {
    label: `anthropic/${model}`,
    async read(url, rows, pageText, used) {
      const stream = client.messages.stream({
        model,
        max_tokens: 16_000,
        // The rules are the same for every page, so they are cached: written by
        // the first page of the morning, read back by the rest.
        system: [{ type: 'text', text: EXTRACTION_SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
        messages: [{ role: 'user', content: buildExtractionPrompt(url, rows, pageText) }],
        output_config: { format: { type: 'json_schema', schema: EXTRACTION_SCHEMA } },
      });
      const message = await stream.finalMessage();
      used(claudeTokens(message.usage));
      if (message.stop_reason === 'refusal') {
        throw new Error(
          `the reading was refused${message.stop_details?.explanation ? `: ${message.stop_details.explanation}` : ''}`,
        );
      }
      if (message.stop_reason === 'max_tokens') throw new Error('the reading was cut off at max_tokens');
      // Any other ending ("schema_enforcement_failed" on newer models) can carry
      // half an answer that still parses, so only a finished reply is used.
      if (message.stop_reason !== 'end_turn')
        throw new Error(`the reading ended early: ${message.stop_reason}`);
      const text = message.content
        .filter((block): block is Anthropic.TextBlock => block.type === 'text')
        .map((block) => block.text)
        .join('');
      return parsePageExtraction(JSON.parse(text));
    },
  };
}

/** Every reader with a key, in order of preference. `VENDOR_CHECK_MODEL`
 *  names a model for the first of them only — a model id is provider-specific. */
function chooseReaders(): Reader[] {
  const override = process.env.VENDOR_CHECK_MODEL;
  const readers: Reader[] = [];
  const wanted = process.env.VENDOR_CHECK_READER;
  if (process.env.DEEPSEEK_API_KEY && wanted !== 'anthropic') {
    readers.push(deepseekReader(process.env.DEEPSEEK_API_KEY, override || DEFAULT_DEEPSEEK_MODEL));
  }
  if (process.env.ANTHROPIC_API_KEY && wanted !== 'deepseek') {
    readers.push(anthropicReader(readers.length === 0 && override ? override : DEFAULT_ANTHROPIC_MODEL));
  }
  return readers;
}

/** A reader whose key is refused is refused for the whole morning. */
function isKeyRejected(error: unknown): boolean {
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError)
    return true;
  return error instanceof Error && /responded (401|403)\b/.test(error.message);
}

async function writeOutputs(lines: string[]): Promise<void> {
  const githubOutput = process.env.GITHUB_OUTPUT;
  if (githubOutput) await appendFile(githubOutput, `${lines.join('\n')}\n`, 'utf8');
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const checkedAt = new Date();
  const isoDate = checkedAt.toISOString().slice(0, 10);

  // The image pages first. They need no reader key, so a morning without one
  // still re-reads them, and a failure here can never touch a text row.
  try {
    await checkImagePages(args, checkedAt);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.warn(`::warning::[images] the image vendor-page check did not run: ${reason.slice(0, 300)}`);
  }
  // The video pages next, for the same reasons, and kept apart from both.
  try {
    await checkVideoPages(args, checkedAt);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.warn(`::warning::[video] the video vendor-page check did not run: ${reason.slice(0, 300)}`);
  }

  const readers = chooseReaders();
  if (readers.length === 0) {
    console.log(
      'Neither DEEPSEEK_API_KEY nor ANTHROPIC_API_KEY is set — skipping the vendor-page check. Nothing changes.',
    );
    await writeOutputs(['vendor_check=skipped']);
    return;
  }

  const overridesFile = (await readJson<{ models: Override[]; [key: string]: unknown }>(OVERRIDES_PATH))!;
  const catalog = await readJson<PricingCatalog>(CATALOG_PATH);
  const published = new Map<string, Model['pricing']>((catalog?.models ?? []).map((m) => [m.id, m.pricing]));
  const providers = new Map<string, string>((catalog?.models ?? []).map((m) => [m.id, m.providerId]));

  let rows = checkableRows(overridesFile.models, published, providers);
  if (catalog) rows = [...rows, ...questionedRows(catalog, overridesFile.models, rows)];
  if (args.only) {
    const needle = args.only.toLowerCase();
    rows = rows.filter(
      (row) => row.url.toLowerCase().includes(needle) || row.override.id.toLowerCase().includes(needle),
    );
  }
  const pages = groupByPage(rows);
  const chain = readerChain(readers, {
    keyRejected: isKeyRejected,
    warn: (message) => console.warn(message),
  });
  console.log(
    `→ ${rows.length} row(s) (hand-verified, or with an open question) across ${pages.size} vendor page(s), read by ${readers
      .map((reader) => reader.label)
      .join(', then ')}`,
  );
  console.log(
    `  pages via ${process.env.FIRECRAWL_API_KEY ? 'Firecrawl' : 'plain fetch (set FIRECRAWL_API_KEY for rendered pages)'}`,
  );

  const pageReports: VendorPageReport[] = [];
  const items: VendorCheckItem[] = [];
  const proved = new Map<string, readonly FigureEvidence[]>();

  for (const [url, group] of pages) {
    // The rows this page is the recorded source of. One looked for here only
    // because its price is in question may not be on it, and says nothing about
    // whether the page can still be read.
    const modelIds = group.filter((row) => row.override.vendorVerified).map((row) => row.override.id);
    process.stdout.write(`\n${url}\n`);
    try {
      const page = await readPage(url);
      if (page.text.length > MAX_PAGE_CHARS) {
        throw new Error(`page is ${page.text.length} characters — too large to be a pricing page`);
      }
      // Plain code first: it needs no reader, so a morning when every reader is
      // down still records which figures the page prints.
      // It judges the figures the site publishes, whichever source each came from:
      // a hand-kept row can leave its cached rate to the feed.
      const shown = group.map((row) => {
        const named = pageRow(row);
        return { ...named, pricing: published.get(named.id) ?? named.pricing };
      });
      for (const [id, found] of provePage(page.text, shown, url, isoDate)) proved.set(id, found);
      const { extraction, reader } = await chain.read(url, group, page.text);
      const compared = compareGroup(group, extraction, checkedAt, page.text);
      for (const { id, pricing } of shown) {
        const rate = extraction.models.find((model) => model.id === id);
        const found = proved.get(id) ?? [];
        const read = readFigures(page.text, pricing, rate, url, isoDate);
        proved.set(id, [
          ...found,
          ...read.filter(({ field }) => !found.some((entry) => entry.field === field)),
        ]);
      }
      items.push(...compared);
      pageReports.push({
        url,
        ok: true,
        note: `${page.text.length} chars via ${page.via}, read by ${reader}`,
        modelIds,
      });
      for (const item of compared) console.log(`  ${label(item.status)} ${item.id}: ${item.detail}`);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      console.warn(`  ! could not check this page: ${reason}`);
      items.push(...unreadPage(group, reason));
      pageReports.push({ url, ok: false, note: reason, modelIds });
    }
  }

  const usage = chain.usage(catalog?.models ?? []);
  const readersUsed =
    usage
      .filter((row) => row.calls > 0)
      .map((row) => row.reader)
      .join(', then ') || null;
  const report = buildReport(
    checkedAt,
    readersUsed,
    markFailingPages(pageReports, items, await readJson<PageCheckReport>(REPORT_PATH), isoDate),
    items,
    usage,
  );
  const { overrides, bumped } = applyConfirmations(overridesFile.models, items, isoDate);

  console.log(
    `\n→ ${report.confirmed} confirmed, ${report.mismatched} mismatched, ${report.unconfirmed} unconfirmed; ` +
      `${bumped.length} date(s) move to ${isoDate}`,
  );
  for (const row of usage) {
    console.log(
      `  ${row.reader}: ${row.calls} call(s), ${row.failures} failure(s), ${row.inputTokens} tokens in ` +
        `(${row.cachedInputTokens} from cache, ${row.cacheWriteTokens} written to it), ${row.outputTokens} out, ` +
        `${row.costUsd === null ? 'cost unknown: the catalog does not list this model' : `$${row.costUsd}`}`,
    );
  }

  const evidence = mergeEvidence(await readJson<PriceEvidence>(EVIDENCE_PATH), proved, published, checkedAt);
  const today = Object.values(evidence.models)
    .flat()
    .filter((entry) => entry.verifiedOn === isoDate).length;
  console.log(`→ ${today} separate figure(s) seen on their pages today`);
  const mismatches = items.filter((item) => item.status === 'mismatch');
  if (mismatches.length > 0) {
    console.log('\n⚠ the vendor page disagrees with the record — a human decides which is right:');
    for (const item of mismatches) console.log(`   ${item.id}: ${item.detail}`);
  }

  if (args.dryRun) {
    console.log('\n(dry run — nothing written)');
    return;
  }

  if (bumped.length > 0) {
    await writeFile(
      OVERRIDES_PATH,
      `${JSON.stringify({ ...overridesFile, models: overrides }, null, 2)}\n`,
      'utf8',
    );
  }
  await mkdir(dirname(REPORT_PATH), { recursive: true });
  await writeFile(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  await writeFile(EVIDENCE_PATH, `${JSON.stringify(evidence, null, 2)}\n`, 'utf8');
  console.log(
    `✓ wrote ${REPORT_PATH}${bumped.length > 0 ? ` and refreshed ${bumped.length} date(s) in ${OVERRIDES_PATH}` : ''}`,
  );

  const unreadable = pageReports.filter((page) => !page.ok).length;
  await writeOutputs([
    `vendor_check=${unreadable === pageReports.length && pageReports.length > 0 ? 'failed' : 'ok'}`,
    `vendor_confirmed=${report.confirmed}`,
    `vendor_mismatched=${report.mismatched}`,
    `vendor_unconfirmed=${report.unconfirmed}`,
    `vendor_mismatch_list=${
      mismatches
        .map((item) => `${item.id} (${item.detail})`)
        .join('; ')
        .replace(/\s+/g, ' ')
        .slice(0, 900) || 'none'
    }`,
  ]);
  if (unreadable > 0) {
    console.log(
      `::warning::${unreadable} of ${pageReports.length} vendor page(s) could not be read; their rows keep their dates.`,
    );
  }
}

/**
 * Re-read every page `public/data/images.json` cites and move `lastVerified`
 * on the rows whose prices are all still printed next to their name. See
 * scripts/lib/media-check.ts for what counts as agreement.
 */
async function checkImagePages(args: Args, checkedAt: Date): Promise<void> {
  const raw = await readJson<unknown>(IMAGES_PATH);
  if (raw === undefined) return;
  assertImageCatalog(raw);
  const catalog: ImageCatalog = raw;
  const pages = groupImageRows(catalog, args.only);
  if (pages.size === 0) {
    console.log('→ [images] no image rows to check');
    // The workflow commits the report by name, so it must always exist.
    if (!args.dryRun && !args.only)
      await writeFile(
        IMAGES_REPORT_PATH,
        `${JSON.stringify(buildMediaReport(checkedAt, [], []), null, 2)}\n`,
        'utf8',
      );
    return;
  }
  console.log(
    `→ [images] ${[...pages.values()].flat().length} image row(s) across ${pages.size} vendor page(s)`,
  );
  const pageReports: MediaPageReport[] = [];
  const items: MediaCheckItem[] = [];
  for (const [url, rows] of pages) {
    process.stdout.write(`\n[images] ${url}\n`);
    const modelIds = rows.map((row) => row.id);
    try {
      let page = await readPage(url);
      if (page.text.length > MAX_IMAGE_PAGE_CHARS) throw new Error(`page is ${page.text.length} characters`);
      let checked = checkImageRows(rows, url, page.text);
      // A markdown twin can be a summary: xAI's lists one "from" price per
      // image model and leaves the size and quality grid to the full page.
      if (page.via === 'markdown' && checked.some((item) => item.status !== 'confirmed')) {
        try {
          const full = await readPage(url, { skipMarkdown: true });
          if (full.text.length <= MAX_IMAGE_PAGE_CHARS) {
            const again = checkImageRows(rows, url, full.text);
            if (
              again.filter((i) => i.status === 'confirmed').length >
              checked.filter((i) => i.status === 'confirmed').length
            ) {
              page = full;
              checked = again;
            }
          }
        } catch {
          // Keep the markdown reading.
        }
      }
      items.push(...checked);
      pageReports.push({ url, ok: true, note: `${page.text.length} chars via ${page.via}`, modelIds });
      for (const item of checked)
        console.log(
          `  ${item.status === 'confirmed' ? '✓' : item.status === 'mismatch' ? '✗' : '·'} ${item.id}: ${item.detail}`,
        );
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      console.warn(`  ! could not check this page: ${reason}`);
      items.push(...unreadImagePage(rows, url, reason));
      pageReports.push({ url, ok: false, note: reason, modelIds });
    }
  }
  const report = buildMediaReport(
    checkedAt,
    markFailingPages(
      pageReports,
      items,
      await readJson<PageCheckReport>(IMAGES_REPORT_PATH),
      checkedAt.toISOString().slice(0, 10),
    ),
    items,
  );
  const confirmedToday = applyImageConfirmations(catalog, items, checkedAt);
  // A partial run (--only) reads some pages, so it must not judge the others stale.
  const flags = args.only
    ? { catalog: confirmedToday.catalog, flagged: [], cleared: [] }
    : applyImageReviewFlags(confirmedToday.catalog, items, checkedAt);
  const updated = flags.catalog;
  const bumped = confirmedToday.bumped;
  console.log(
    `\n→ [images] ${report.confirmed} confirmed, ${report.mismatched} mismatched, ${report.unconfirmed} unconfirmed; ` +
      `${bumped.length} date(s) move, ${flags.flagged.length} newly flagged, ${flags.cleared.length} flag(s) cleared`,
  );
  if (flags.flagged.length > 0) {
    console.log(
      '\n⚠ [images] flagged for review (the vendor page disagrees, or a row went 30 days unconfirmed):',
    );
    for (const flag of flags.flagged) console.log(`   ${flag.id}: ${flag.note}`);
  }
  if (report.unconfirmed > 0) {
    console.log(
      `::warning::[images] ${report.unconfirmed} image row(s) could not be confirmed on their vendor page; they keep their dates.`,
    );
  }
  if (args.dryRun) return;
  if (bumped.length > 0 || flags.flagged.length > 0 || flags.cleared.length > 0)
    await writeFile(IMAGES_PATH, `${JSON.stringify(updated, null, 2)}\n`, 'utf8');
  await writeFile(IMAGES_REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  await writeOutputs([
    `images_confirmed=${report.confirmed}`,
    `images_mismatched=${report.mismatched}`,
    `images_flagged_count=${updated.models.filter((m) => m.provenance.needsReview).length}`,
    `images_new_review=${flags.flagged
      .map((flag) => `${flag.id} (${flag.note})`)
      .join('; ')
      .replace(/\s+/g, ' ')
      .slice(0, 900)}`,
  ]);
}

/**
 * Re-read every page `public/data/video.json` cites, as `checkImagePages` does
 * for images (see scripts/lib/video-check.ts), and first remove any
 * introductory offer whose end date has passed.
 */
async function checkVideoPages(args: Args, checkedAt: Date): Promise<void> {
  const raw = await readJson<unknown>(VIDEO_PATH);
  if (raw === undefined) return;
  assertVideoCatalog(raw);
  // An ended intro goes first, and on a partial run too: it is a date, not a reading.
  const intros = stripEndedIntros(raw as VideoCatalog, checkedAt);
  const catalog: VideoCatalog = intros.catalog;
  for (const id of intros.ended) console.log(`→ [video] ${id}: its introductory offer has ended; removed`);
  const pages = groupVideoRows(catalog, args.only);
  if (pages.size === 0) {
    console.log('→ [video] no video rows to check');
    if (!args.dryRun && intros.ended.length > 0)
      await writeFile(VIDEO_PATH, `${JSON.stringify(catalog, null, 2)}\n`, 'utf8');
    if (!args.dryRun && !args.only)
      await writeFile(
        VIDEO_REPORT_PATH,
        `${JSON.stringify(buildVideoReport(checkedAt, [], [], intros.ended), null, 2)}\n`,
        'utf8',
      );
    return;
  }
  console.log(
    `→ [video] ${[...pages.values()].flat().length} video row(s) across ${pages.size} vendor page(s)`,
  );
  const pageReports: MediaPageReport[] = [];
  const items: MediaCheckItem[] = [];
  for (const [url, rows] of pages) {
    process.stdout.write(`\n[video] ${url}\n`);
    const modelIds = rows.map((row) => row.id);
    try {
      let page = await readPage(url);
      if (page.text.length > MAX_IMAGE_PAGE_CHARS) throw new Error(`page is ${page.text.length} characters`);
      let checked = checkVideoRows(rows, url, page.text);
      // A markdown twin can be a summary; try the full page before giving up.
      if (page.via === 'markdown' && checked.some((item) => item.status !== 'confirmed')) {
        try {
          const full = await readPage(url, { skipMarkdown: true });
          if (full.text.length <= MAX_IMAGE_PAGE_CHARS) {
            const again = checkVideoRows(rows, url, full.text);
            if (
              again.filter((i) => i.status === 'confirmed').length >
              checked.filter((i) => i.status === 'confirmed').length
            ) {
              page = full;
              checked = again;
            }
          }
        } catch {
          // Keep the markdown reading.
        }
      }
      items.push(...checked);
      pageReports.push({ url, ok: true, note: `${page.text.length} chars via ${page.via}`, modelIds });
      for (const item of checked)
        console.log(
          `  ${item.status === 'confirmed' ? '✓' : item.status === 'mismatch' ? '✗' : '·'} ${item.id}: ${item.detail}`,
        );
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      console.warn(`  ! could not check this page: ${reason}`);
      items.push(...unreadVideoPage(rows, url, reason));
      pageReports.push({ url, ok: false, note: reason, modelIds });
    }
  }
  const report = buildVideoReport(
    checkedAt,
    markFailingPages(
      pageReports,
      items,
      await readJson<PageCheckReport>(VIDEO_REPORT_PATH),
      checkedAt.toISOString().slice(0, 10),
    ),
    items,
    intros.ended,
  );
  const confirmedToday = applyVideoConfirmations(catalog, items, checkedAt);
  // A partial run (--only) reads some pages, so it must not judge the others stale.
  const flags = args.only
    ? { catalog: confirmedToday.catalog, flagged: [], cleared: [] }
    : applyVideoReviewFlags(confirmedToday.catalog, items, checkedAt);
  const updated = flags.catalog;
  const bumped = confirmedToday.bumped;
  console.log(
    `\n→ [video] ${report.confirmed} confirmed, ${report.mismatched} mismatched, ${report.unconfirmed} unconfirmed; ` +
      `${bumped.length} date(s) move, ${flags.flagged.length} newly flagged, ${flags.cleared.length} flag(s) cleared, ` +
      `${intros.ended.length} ended intro(s) removed`,
  );
  if (flags.flagged.length > 0) {
    console.log(
      '\n⚠ [video] flagged for review (the vendor page disagrees, or a row went 30 days unconfirmed):',
    );
    for (const flag of flags.flagged) console.log(`   ${flag.id}: ${flag.note}`);
  }
  if (report.unconfirmed > 0) {
    console.log(
      `::warning::[video] ${report.unconfirmed} video row(s) could not be confirmed on their vendor page; they keep their dates.`,
    );
  }
  if (args.dryRun) return;
  if (bumped.length > 0 || flags.flagged.length > 0 || flags.cleared.length > 0 || intros.ended.length > 0)
    await writeFile(VIDEO_PATH, `${JSON.stringify(updated, null, 2)}\n`, 'utf8');
  await writeFile(VIDEO_REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  await writeOutputs([
    `video_confirmed=${report.confirmed}`,
    `video_mismatched=${report.mismatched}`,
    `video_flagged_count=${updated.models.filter((m) => m.provenance.needsReview).length}`,
    `video_new_review=${flags.flagged
      .map((flag) => `${flag.id} (${flag.note})`)
      .join('; ')
      .replace(/\s+/g, ' ')
      .slice(0, 900)}`,
  ]);
}

function label(status: VendorCheckItem['status']): string {
  return status === 'confirmed' ? '✓' : status === 'mismatch' ? '✗' : '·';
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
