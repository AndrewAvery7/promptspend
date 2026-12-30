/**
 * Monthly: are the calculator's two Claude token ratios still right?
 *
 *   fixed texts -> Anthropic's token-counting endpoint, one older model and one
 *   newer -> characters per token -> compare with the ratios in the catalog
 *   -> keep one GitHub issue while a ratio is off, close it when it is not
 *
 *   npx tsx scripts/check-claude-token-ratio.ts             # needs ANTHROPIC_API_KEY
 *   npx tsx scripts/check-claude-token-ratio.ts --dry-run   # touch no issue
 *
 * Anthropic's tokenizer is not public, so the calculator estimates Claude tokens
 * from the number of characters: one pair of ratios up to Claude 4.6, a denser
 * pair from 4.7. Since the measurement of 2026-12-30 each family has a figure for
 * plain English, one for code and JSON, one for Chinese and one for Japanese, and
 * a middle figure for text the calculator cannot read (a typed count). This judges
 * each of the four on its own texts taken together and shows the mix of plain
 * English, code and JSON for information. It changes no ratio, no price and no
 * page: what to do about a difference is a person's decision.
 *
 * Run by .github/workflows/check-claude-token-ratio.yml.
 */
import Anthropic from '@anthropic-ai/sdk';
import { appendFile, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { characterMix, estimateTokens } from '../packages/core/src/tokenize/estimate';
import type { PricingCatalog, TokenizerSpec } from '../src/lib/pricing/types';
import { TOKEN_SAMPLES, type TokenSample } from './lib/claude-token-samples';
import { syncIssue } from './lib/github-issues';
import { cell, type RollingIssue } from './lib/rolling-issue';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const TITLE = 'Claude token ratios differ from a measurement';

/**
 * One model per tokenizer. The ids are both the API's and the catalog's. When
 * Anthropic retires one the count fails loudly; put a living model of the same
 * group in its place.
 */
export const MODELS = [
  { id: 'claude-sonnet-4-6', group: '4.6 and earlier' },
  { id: 'claude-sonnet-5-6', group: '4.7 and later' },
] as const;

/**
 * How far an estimate may be from the count. The ratios are rounded (3.6 could be
 * 3.55 or 3.65, 1.4% either way) and one ordinary text differs from the next by a
 * few percent, so a smaller gap says nothing. Past 5% it is a bias in every Claude
 * bill, and of the same order as real differences between models.
 */
export const TOLERANCE = 0.05;

/** The totals that are judged: one per figure the calculator uses on pasted text. */
export const PROSE_TOGETHER = 'Plain English together';
export const CODE_TOGETHER = 'Code and JSON together';
/** Shown, not judged: the mix the middle figure stands for when no text is read. */
export const ORDINARY_TOGETHER = 'Plain English, code and JSON together';
export const CHINESE_TOGETHER = 'Chinese together';
export const JAPANESE_TOGETHER = 'Japanese together';
/** Shown, not judged: the calculator has no figure of its own for Korean. */
export const KOREAN_TOGETHER = 'Korean together';

type ApproxSpec = Extract<TokenizerSpec, { kind: 'approx' }>;

export interface Row {
  model: string;
  group: string;
  sample: string;
  characters: number;
  /** Tokens Anthropic counted, without the message wrapper. */
  counted: number;
  /** Tokens the calculator's own function gives for the same text. */
  estimated: number;
  /** The calculator number this row tests; null when the row is only shown. */
  judges: 'proseCharsPerToken' | 'codeCharsPerToken' | 'cjkCharsPerToken' | 'japaneseCharsPerToken' | null;
}

/** +0.10: the calculator says 10% more tokens than Anthropic counts. Equally, how far
 *  the measured characters per token are above the ratio in use. */
export function error(row: Pick<Row, 'counted' | 'estimated'>): number {
  return row.estimated / row.counted - 1;
}

export function isOff(row: Row): boolean {
  return row.judges !== null && Math.abs(error(row)) > TOLERANCE;
}

/** The ratios the calculator uses, from the file it reads them from. */
export function ratiosOf(catalog: Pick<PricingCatalog, 'models'>, id: string): ApproxSpec {
  const spec = catalog.models.find((model) => model.id === id)?.tokenizer;
  if (spec?.kind !== 'approx') throw new Error(`the catalog has no estimated token ratio for ${id}`);
  return spec;
}

// Counting is free and is not a messages call, so prompt caching does not apply.
async function count(client: Anthropic, model: string, text: string): Promise<number> {
  const { input_tokens: tokens } = await client.messages.countTokens({
    model,
    messages: [{ role: 'user', content: text }],
  });
  if (!Number.isInteger(tokens) || tokens < 1) throw new Error(`${model}: the answer holds no token count`);
  return tokens;
}

export async function measure(client: Anthropic, catalog: Pick<PricingCatalog, 'models'>): Promise<Row[]> {
  const rows: Row[] = [];
  for (const { id, group } of MODELS) {
    const spec = ratiosOf(catalog, id);
    // Every count includes the few tokens that wrap a message. One letter is one
    // token, so whatever else its count holds is that wrapper.
    const wrapper = (await count(client, id, 'a')) - 1;
    const own: Row[] = [];
    for (const sample of TOKEN_SAMPLES) {
      const counted = (await count(client, id, sample.text)) - wrapper;
      if (counted < 1) throw new Error(`${id}: ${sample.name} counted as no tokens`);
      const { cjk, other } = characterMix(sample.text);
      own.push({
        model: id,
        group,
        sample: sample.name,
        characters: cjk + other,
        counted,
        estimated: estimateTokens(sample.text, spec),
        judges: null,
      });
    }
    const total = (sample: string, of: readonly Row[], judges: Row['judges']): Row => {
      const sum = (key: 'characters' | 'counted' | 'estimated') => of.reduce((all, row) => all + row[key], 0);
      return {
        model: id,
        group,
        sample,
        characters: sum('characters'),
        counted: sum('counted'),
        estimated: sum('estimated'),
        judges,
      };
    };
    const pool = (...names: TokenSample['pool'][]) =>
      own.filter((_row, at) => names.includes(TOKEN_SAMPLES[at]!.pool));
    rows.push(
      ...own,
      total(PROSE_TOGETHER, pool('prose'), 'proseCharsPerToken'),
      total(CODE_TOGETHER, pool('code'), 'codeCharsPerToken'),
      total(ORDINARY_TOGETHER, pool('prose', 'code'), null),
      total(CHINESE_TOGETHER, pool('chinese'), 'cjkCharsPerToken'),
      total(JAPANESE_TOGETHER, pool('japanese'), 'japaneseCharsPerToken'),
      total(KOREAN_TOGETHER, pool('korean'), null),
      total('Every text together', pool('prose', 'code', 'chinese', 'japanese', 'korean', null), null),
    );
  }
  return rows;
}

const HEADER =
  '| Claude | Text | Characters | Tokens counted | Characters per token, measured | Calculator uses | Calculator is off by | Verdict |\n' +
  '| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |';

const percent = (value: number) => `${value < 0 ? '-' : '+'}${Math.abs(value * 100).toFixed(1)}%`;

export function line(row: Row): string {
  const verdict = row.judges === null ? 'shown only' : isOff(row) ? '**off**' : 'ok';
  return `| ${[
    `${row.group} (${row.model})`,
    row.sample,
    String(row.characters),
    String(row.counted),
    (row.characters / row.counted).toFixed(2),
    (row.characters / row.estimated).toFixed(2),
    percent(error(row)),
    verdict,
  ]
    .map((text) => (text === '**off**' ? text : cell(text)))
    .join(' | ')} |`;
}

/** Anthropic's "approximately 30 percent more", on the same texts. */
export function denser(rows: readonly Row[]): string {
  const [older, newer] = MODELS.map(({ id }) => rows.filter((row) => row.model === id));
  const parts = older!.map(
    (row, at) => `${row.sample.toLowerCase()} ${percent(newer![at]!.counted / row.counted - 1)}`,
  );
  return `Tokens on 4.7 and later against 4.6 and earlier, same text: ${parts.join(', ')}. Anthropic says approximately 30% more.`;
}

export function toIssue(rows: readonly Row[], today: string): RollingIssue {
  return {
    title: TITLE,
    labels: ['pricing'],
    intro:
      `Measured ${today} with Anthropic's own token counter. A ratio the calculator uses to estimate Claude ` +
      `tokens is more than ${TOLERANCE * 100}% away from the count. **Nothing has been changed**: no ratio, price or page. ` +
      'A plus means the calculator says too many tokens, and so too high a cost.',
    header: HEADER,
    items: rows.filter(isOff).map((row) => ({ key: `${row.group}:${row.judges}`, line: line(row) })),
    outro:
      `<details><summary>Every measurement</summary>\n\n${HEADER}\n${rows.map(line).join('\n')}\n\n${denser(rows)}\n\n</details>\n\n` +
      'To correct a ratio, change `tokenizer` on the two Anthropic families in `data/models-allowlist.json` ' +
      '(`proseCharsPerToken` for plain English, `codeCharsPerToken` for code and JSON, `cjkCharsPerToken` for Chinese, `japaneseCharsPerToken` for Japanese) and the wording that says where it comes from. ' +
      'Every Claude estimate on the site and in the app moves with it. The issue closes itself when a ' +
      'measurement is back within the limit.',
    resolved: `Every judged ratio is within ${TOLERANCE * 100}% of the count again (measured ${today}).`,
  };
}

export interface RunOptions {
  key: string | undefined;
  catalog: () => Promise<Pick<PricingCatalog, 'models'>>;
  today: string;
  /** Opens, rewrites or closes the issue. */
  file: (issue: RollingIssue) => void;
  /** The job summary. */
  summarize: (markdown: string) => Promise<void>;
  /** Tests answer in Anthropic's place. */
  fetch?: typeof fetch;
}

/** Throws when anything could not be counted; the issue is then left as it was. */
export async function run(options: RunOptions): Promise<Row[] | 'skipped'> {
  if (!options.key) {
    const skipped =
      'Claude token ratios: skipped, no key (ANTHROPIC_API_KEY is not set). Nothing was measured.';
    console.log(skipped);
    await options.summarize(`${skipped}\n`);
    return 'skipped';
  }
  const client = new Anthropic({
    apiKey: options.key,
    ...(options.fetch ? { fetch: options.fetch } : {}),
  });
  const rows = await measure(client, await options.catalog());
  const report = [HEADER, ...rows.map(line), '', denser(rows)].join('\n');
  console.log(report);
  await options.summarize(
    `### Claude tokens: measured against the calculator (${options.today})\n\n${report}\n\n` +
      `The verdict allows ${TOLERANCE * 100}%. Each figure the calculator uses on pasted text is judged on its own texts taken ` +
      "together: plain English, code and JSON, Chinese, Japanese. The estimate is the calculator's own, so it includes its " +
      'reading of which lines are code. The mix of plain English, code and JSON (what the middle figure stands for when ' +
      'only a count is typed), each single text, the hold-out texts and Korean are shown for information.\n',
  );
  options.file(toIssue(rows, options.today));
  return rows;
}

/** An error's text without the key, should a library ever put it there. */
export function safeMessage(cause: unknown, key: string | undefined): string {
  const message = cause instanceof Error ? cause.message : String(cause);
  return (key ? message.replaceAll(key, '[key]') : message).replace(/\s+/g, ' ').slice(0, 500);
}

if (process.argv[1]?.endsWith('check-claude-token-ratio.ts')) {
  const key = process.env.ANTHROPIC_API_KEY?.trim();
  run({
    key,
    catalog: async () =>
      JSON.parse(await readFile(resolve(ROOT, 'public/data/pricing.json'), 'utf8')) as PricingCatalog,
    today: new Date().toISOString().slice(0, 10),
    file: (issue) => void syncIssue(issue, { dryRun: process.argv.includes('--dry-run') }),
    summarize: async (markdown) => {
      if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, markdown);
    },
  }).catch((cause: unknown) => {
    // The message only: the whole error object would print the request with it.
    console.error(`::error title=Claude token ratios were not measured::${safeMessage(cause, key)}`);
    process.exitCode = 1;
  });
}
