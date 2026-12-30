/**
 * Reads the usage files people already have: the CSV from the OpenAI and Claude
 * consoles, ccusage's JSON, or a small table typed or pasted by hand.
 *
 * Runs in the reader's browser on the reader's file. Nothing here sends or
 * stores anything, and only the model name, the token counts, the dates and a
 * cost column are read; project, user and key columns are ignored.
 */
import type { TokenTotals } from '../engine/usage';
import { amount, decimalMark, isBlank, reading, tokenCount } from './number';

export interface UsageLine extends Required<TokenTotals> {
  model: string;
  /** Billed at batch rates: OpenAI's batch and flex rows, Claude's batch rows. */
  batch: boolean;
}

export interface ParsedUsage {
  source: 'OpenAI' | 'Claude' | 'ccusage' | 'table';
  /** One line per model and batch setting, largest first. */
  lines: UsageLine[];
  /** The same usage split by OpenAI's service tier. Empty unless a row is on another tier than the default. */
  tiers: UsageTier[];
  /** Days from the first dated row to the last, both included. Null without dates. */
  days: number | null;
  /** What the file says was charged, when it says. */
  billed: number | null;
  /** Rows with no usage, and "Total" rows, which would count everything twice. */
  skipped: number;
  /** Rows left out because something in them could not be read with certainty. */
  unread: UnreadRow[];
  /** Kinds of usage the file has no column for, as sentences. */
  gaps: string[];
  /** How the file was read, where the reader should know. */
  notes: string[];
  /** 'about' when the file holds rounded counts, 'at most' when cached tokens may be counted twice. */
  sure: 'exact' | 'about' | 'at most';
}

export interface UsageTier {
  /** As the file writes it: "default", "incentivized-tier", "batch". */
  name: string;
  lines: UsageLine[];
}

export interface UnreadRow {
  /** "row 5", counting the line of column names, as a spreadsheet does. */
  where: string;
  why: string;
}

/** A sentence for the reader, never a stack trace. */
export class UsageError extends Error {}

/** One row before it is added up. */
interface Row extends UsageLine {
  tier: string;
  /** Milliseconds; the text itself when it is not a date we can read; null when there is none. */
  date: number | string | null;
  /** NaN when the file has a cost here that cannot be read; null when it has none. */
  cost: number | null;
}

const KINDS = ['input', 'output', 'cacheRead', 'cacheWrite', 'cacheWriteLong'] as const;

const MAX_CHARACTERS = 20_000_000;

export function parseUsage(text: string): ParsedUsage {
  const body = text.replace(/^\uFEFF/, '').trim();
  if (!body) throw new UsageError('Paste your usage, or choose a file.');
  // How an .xlsx, and an older .xls, start when they are read as text.
  if (body.startsWith('PK\u0003\u0004') || body.startsWith('\uFFFD\uFFFD\u0011'))
    throw new UsageError('This looks like an Excel file. Save it as CSV first, then choose the CSV.');
  if (body.includes('\0'))
    throw new UsageError(
      'This file is not plain text we can read. Save it as “CSV UTF-8”, then choose that.',
    );
  if (body.length > MAX_CHARACTERS)
    throw new UsageError('That file is over 20 MB. Export a shorter period, or group it by day.');
  return /^[[{]/.test(body) ? fromJson(body) : fromTable(body);
}

function readDate(value: string | undefined): number | string | null {
  if (!value) return null;
  if (/^\d{9,10}$/.test(value)) return Number(value) * 1000;
  // Day-first and month-first dates look the same, so only year-first ones count.
  if (!/^\d{4}-\d\d(-\d\d)?/.test(value)) return value;
  const date = Date.parse(value);
  return Number.isNaN(date) ? value : date;
}

/** Splits delimited text, keeping commas and line breaks inside quotes. */
function cells(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]!;
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else quoted = false;
    } else if (char === '"' && cell.trim() === '') {
      cell = '';
      quoted = true;
    } else if (char === delimiter) {
      row.push(cell.trim());
      cell = '';
    } else if (char === '\n') {
      rows.push([...row, cell.trim()]);
      row = [];
      cell = '';
    } else if (char !== '\r') cell += char;
  }
  rows.push([...row, cell.trim()]);
  return rows.filter((entry) => entry.some((value) => value !== ''));
}

const COLUMNS = {
  model: ['model', 'model_version', 'model_name', 'model_id'],
  input: ['usage_input_tokens_no_cache', 'input_uncached_tokens', 'uncached_input_tokens', 'uncached_input'],
  /** Input that still has the cached tokens inside it. */
  inputWithCached: ['input_tokens', 'prompt_tokens', 'n_context_tokens_total', 'input'],
  output: ['usage_output_tokens', 'output_tokens', 'completion_tokens', 'n_generated_tokens_total', 'output'],
  cacheRead: [
    'usage_input_tokens_cache_read',
    'input_cached_tokens',
    'cached_input_tokens',
    'cache_read_input_tokens',
    'cache_read_tokens',
    'cached_tokens',
    'cached_input',
    'cache_read',
    'cached',
  ],
  cacheWrite: [
    'usage_input_tokens_cache_write_5m',
    'input_cache_write_tokens',
    'cache_creation_input_tokens',
    'cache_creation_tokens',
    'cache_write_tokens',
    'cache_write',
    'cache_creation',
    'cache_create',
  ],
  cacheWriteLong: ['usage_input_tokens_cache_write_1h', 'cache_write_1h', 'input_cache_write_12h_tokens'],
  batch: ['batch'],
  tier: ['service_tier', 'usage_type'],
  date: ['usage_date_utc', 'start_time_iso', 'start_time', 'date', 'day'],
  cost: ['cost_usd', 'total_cost', 'cost', 'amount', 'amount_usd'],
} as const;

/** Anthropic's own names. Its input is counted beside the cached tokens, never with them inside. */
const COUNTED_BESIDE = new Set([
  'cache_read_input_tokens',
  'cache_creation_input_tokens',
  'cache_creation_tokens',
  'usage_input_tokens_cache_read',
  'usage_input_tokens_cache_write_5m',
  'usage_input_tokens_cache_write_1h',
]);
/** Names that do not say either way. */
const UNSAID = new Set([
  'cache_read',
  'cache_read_tokens',
  'cache_write',
  'cache_write_tokens',
  'cache_creation',
  'cache_create',
]);

/** Columns that split another column again, and the one each belongs to. */
const PART_OF: Readonly<Record<string, string>> = {
  input_text_tokens: 'input_tokens',
  output_text_tokens: 'output_tokens',
  input_cached_text_tokens: 'input_cached_tokens',
  input_cache_write_30m_tokens: 'input_cache_write_tokens',
};
const DEFAULT_TIER = 'default';

const TOTAL_ROW = /^(grand |sub-?)?totals?:?$/i;

const headerName = (value: string): string =>
  value
    .replace(/([a-z])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .replace(/\((usd|\$)\)/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');

function fromTable(text: string): ParsedUsage {
  const first = text.slice(0, text.search(/\n|$/));
  const delimiter = ['\t', ';', ','].find((mark) => first.includes(mark)) ?? ',';
  const [header, ...body] = cells(text, delimiter);
  const names = header!.map(headerName);
  const at = (column: keyof typeof COLUMNS): number => {
    for (const name of COLUMNS[column]) if (names.includes(name)) return names.indexOf(name);
    return -1;
  };
  const columns = Object.fromEntries(
    (Object.keys(COLUMNS) as (keyof typeof COLUMNS)[]).map((key) => [key, at(key)]),
  ) as Record<keyof typeof COLUMNS, number>;

  if (columns.model < 0)
    throw new UsageError(
      'No model column found. The first line should name the columns, for example: model, input, cached, output. In OpenAI’s export, group by model first.',
    );
  if (columns.input < 0 && columns.inputWithCached < 0 && columns.output < 0)
    throw new UsageError(
      'No token columns found. A cost-only export cannot be checked: choose the token or activity export.',
    );

  const semicolons = delimiter === ';';
  const numeric = [...KINDS, 'inputWithCached', 'cost'] as const;
  const mark = decimalMark(
    (function* () {
      for (const row of body)
        for (const column of numeric) if (columns[column] >= 0) yield row[columns[column]] ?? '';
    })(),
  );
  let rounded = false;

  /** A token count, or why it cannot be read. */
  const count = (row: string[], column: keyof typeof COLUMNS): number | string => {
    const at = columns[column];
    if (at < 0) return 0;
    const cell = row[at];
    if (cell === undefined) return 'the row is cut short';
    if (isBlank(cell)) return 0;
    if (/^[-−(]\s*\$?\d/.test(cell)) return `a negative number in “${header![at]}”`;
    const read = reading(cell);
    const value = read ? tokenCount(read, mark, semicolons) : NaN;
    if (Number.isNaN(value)) return `“${cell.slice(0, 20)}” in “${header![at]}”`;
    rounded ||= read!.rounded;
    return value;
  };

  const inputColumn = columns.input >= 0 ? 'input' : 'inputWithCached';
  const cacheNames = [columns.cacheRead, columns.cacheWrite, columns.cacheWriteLong].flatMap((at) =>
    at >= 0 ? [names[at]!] : [],
  );
  // LiteLLM's prompt_tokens holds the cached tokens even beside Anthropic's names.
  const beside =
    columns.input >= 0 ||
    (names[columns.inputWithCached] !== 'prompt_tokens' &&
      cacheNames.some((name) => COUNTED_BESIDE.has(name)));
  const unsaid = !beside && cacheNames.length > 0 && cacheNames.every((name) => UNSAID.has(name));

  const rows: Row[] = [];
  const unread: UnreadRow[] = [];
  let skipped = 0;
  let nameless = 0;
  let uneven = 0;
  let totals = 0;
  body.forEach((row, index) => {
    const leaveOut = (why: string): void => void unread.push({ where: `row ${index + 2}`, why });
    if (row.some((cell) => TOTAL_ROW.test(cell))) {
      totals += 1;
      return void (skipped += 1);
    }
    if (row.slice(header!.length).some((cell) => cell !== ''))
      return leaveOut('more columns than the first line names, perhaps a number with commas in it');
    const counts = [inputColumn, 'output', 'cacheRead', 'cacheWrite', 'cacheWriteLong'] as const;
    const values = counts.map((column) => count(row, column));
    const wrong = values.find((value) => typeof value === 'string');
    if (wrong !== undefined) return leaveOut(String(wrong));
    const [input, output, cacheRead, written, cacheWriteLong] = values as number[];
    if (values.every((value) => value === 0)) return void (skipped += 1);
    // OpenAI's count of writes has its 12-hour ones inside it; Claude's two counts are apart.
    const longInside =
      cacheWriteLong! > 0 && names[columns.cacheWrite] === 'input_cache_write_tokens' ? cacheWriteLong! : 0;
    if (longInside > written!) return leaveOut('more 12-hour cache writes than cache writes');
    const cacheWrite = written! - longInside;

    const cell = (column: keyof typeof COLUMNS): string | undefined => row[columns[column]];
    const model = cell('model') ?? '';
    if (!model) {
      nameless += 1;
      return leaveOut('no model name');
    }
    const cached = cacheRead! + cacheWrite + cacheWriteLong!;
    if (!beside && !unsaid && cached > input!) return leaveOut('more cached tokens than input tokens');
    // OpenAI's own total, where the file also splits it: the split is what gets priced.
    if (names[columns.input] === 'input_uncached_tokens' && columns.inputWithCached >= 0) {
      const whole = count(row, 'inputWithCached');
      if (typeof whole === 'number' && whole !== input! + cached) uneven += 1;
    }
    const batch = /^(true|1|yes)$/i.test(cell('batch') ?? '');
    const tier = names[columns.tier] === 'service_tier' ? (cell('tier') ?? '').toLowerCase() : '';
    const cost = cell('cost') ?? '';
    const read = reading(cost);
    rows.push({
      model,
      // OpenAI counts cached tokens inside the input; Claude counts them beside it.
      input: beside || unsaid ? input! : input! - cached,
      output: output!,
      cacheRead: cacheRead!,
      cacheWrite,
      cacheWriteLong: cacheWriteLong!,
      batch: batch || /batch|flex/i.test(cell('tier') ?? ''),
      tier: batch ? 'batch' : tier || DEFAULT_TIER,
      date: readDate(cell('date')),
      cost: isBlank(cost) ? null : read ? amount(read, mark, semicolons) : NaN,
    });
  });
  if (rows.length === 0 && nameless > 0)
    throw new UsageError('The model column is empty. In OpenAI’s export, group by model first.');

  const used = new Set(Object.values(columns));
  const others = names.flatMap((name, at) =>
    /(^|_)tokens(_|$)/.test(name) &&
    !used.has(at) &&
    !names.includes(PART_OF[name] ?? '') &&
    !(COLUMNS.inputWithCached as readonly string[]).includes(name) &&
    !/total|max|limit|price|cost|per_/.test(name) &&
    body.some((row) => (reading(row[at] ?? '')?.value ?? 0) > 0)
      ? [header![at]!]
      : [],
  );
  const source = names.includes('usage_input_tokens_no_cache')
    ? 'Claude'
    : names.includes('num_model_requests')
      ? 'OpenAI'
      : 'table';
  // One row with more cached than input settles it: they cannot be inside.
  const maybeTwice =
    unsaid && rows.every((row) => row.cacheRead + row.cacheWrite + row.cacheWriteLong <= row.input);
  return total(rows, source, {
    sure: maybeTwice ? 'at most' : rounded ? 'about' : 'exact',
    skipped,
    unread,
    gaps: [
      ...(columns.output < 0 ? ['There is no output column, so the replies are not in this total.'] : []),
      ...(columns[inputColumn] < 0
        ? ['There is no input column, so the prompts are not in this total.']
        : []),
    ],
    notes: [
      ...(rounded
        ? [
            'Some counts are written like 2.4E+08, which a spreadsheet does after rounding them, so this total is approximate. For an exact one, format those columns as whole numbers and save the file again.',
          ]
        : []),
      ...(maybeTwice
        ? [
            'The file does not say whether its input includes the cached tokens. We counted them separately. If they are inside the input, the right total is lower: name the cache column “cached” and check again.',
          ]
        : []),
      ...(totals > 0
        ? [
            `${totals === 1 ? 'A “Total” row was' : `${totals} “Total” rows were`} left out, so nothing is counted twice.`,
          ]
        : []),
      ...(uneven > 0
        ? [
            `In ${uneven === 1 ? 'one row' : `${uneven} rows`} the new, cached and written input do not add up to “${header![columns.inputWithCached]}”. We priced the three parts.`,
          ]
        : []),
      ...(others.length > 0
        ? [
            `Not counted: ${others.slice(0, 5).join(', ')}. These columns may be part of the others, or priced differently.`,
          ]
        : []),
    ],
  });
}

type Json = Record<string, unknown>;
const list = (value: unknown): Json[] => (Array.isArray(value) ? (value as Json[]) : []);

/** `ccusage daily --json`, and the same from its weekly, monthly and session reports. */
function fromJson(text: string): ParsedUsage {
  let data: Json;
  try {
    data = JSON.parse(text) as Json;
  } catch {
    throw new UsageError('That looks like JSON, but it is cut off or damaged. Copy the whole output again.');
  }
  const periods = ['daily', 'weekly', 'monthly', 'sessions', 'session'].flatMap((key) => list(data[key]));
  const entries = periods.flatMap((period) =>
    list(period.modelBreakdowns).map((entry) => ({
      entry,
      // Only a daily report says how many days it covers.
      date: data.daily ? readDate(String(period.date ?? period.period ?? '')) : null,
    })),
  );
  if (entries.length === 0)
    throw new UsageError('That JSON has no usage by model. For ccusage, run: ccusage daily --json');
  const rows: Row[] = [];
  const unread: UnreadRow[] = [];
  let skipped = 0;
  entries.forEach(({ entry, date }, index) => {
    const leaveOut = (why: string): void => void unread.push({ where: `entry ${index + 1}`, why });
    const keys = ['inputTokens', 'outputTokens', 'cacheReadTokens', 'cacheCreationTokens'] as const;
    const values = keys.map((key) => entry[key] ?? 0);
    const wrong = values.findIndex((value) => !Number.isInteger(value) || (value as number) < 0);
    if (wrong >= 0) return leaveOut(`“${String(values[wrong]).slice(0, 20)}” in “${keys[wrong]}”`);
    if (values.every((value) => value === 0)) return void (skipped += 1);
    if (!entry.modelName) return leaveOut('no model name');
    const [input, output, cacheRead, cacheWrite] = values as number[];
    rows.push({
      model: String(entry.modelName),
      input: input!,
      output: output!,
      cacheRead: cacheRead!,
      cacheWrite: cacheWrite!,
      cacheWriteLong: 0,
      batch: false,
      tier: DEFAULT_TIER,
      date,
      cost: entry.cost == null ? null : typeof entry.cost === 'number' ? entry.cost : NaN,
    });
  });
  return total(rows, 'ccusage', { skipped, unread, gaps: [], notes: [], sure: 'exact' });
}

function total(
  rows: readonly Row[],
  source: ParsedUsage['source'],
  { notes, ...rest }: Pick<ParsedUsage, 'skipped' | 'unread' | 'gaps' | 'notes' | 'sure'>,
): ParsedUsage {
  if (rows.length === 0)
    throw new UsageError(
      rest.unread.length > 0
        ? `No row could be read. The first problem is in ${rest.unread[0]!.where}: ${rest.unread[0]!.why}.`
        : 'No rows with a model and a token count were found.',
    );
  const lines = new Map<string, UsageLine>();
  const tiers = new Map<string, Map<string, UsageLine>>();
  const dates: number[] = [];
  let badDate: string | null = null;
  let billed = 0;
  let costs = 0;
  let badCosts = 0;
  for (const { date, cost, tier, ...row } of rows) {
    if (typeof date === 'number') dates.push(date);
    else badDate ??= date;
    if (Number.isNaN(cost)) badCosts += 1;
    else if (cost !== null) {
      billed += cost;
      costs += 1;
    }
    if (!tiers.has(tier)) tiers.set(tier, new Map());
    for (const group of [lines, tiers.get(tier)!]) {
      const key = `${row.model} ${row.batch}`;
      const line = group.get(key);
      if (!line) group.set(key, { ...row });
      else for (const kind of KINDS) line[kind] += row[kind];
    }
  }
  const DAY = 86_400_000;
  const day = (time: number): number => Math.floor(time / DAY);
  return {
    source,
    lines: [...lines.values()].sort((a, b) => tokensIn(b) - tokensIn(a)),
    tiers: [...tiers.keys()].every((name) => name === DEFAULT_TIER)
      ? []
      : [...tiers].map(([name, group]) => ({ name, lines: [...group.values()] })),
    // A loop, not `Math.min(...dates)`: a year by the minute is half a million rows.
    days:
      dates.length > 0 && badDate === null
        ? day(dates.reduce((a, b) => Math.max(a, b))) - day(dates.reduce((a, b) => Math.min(a, b))) + 1
        : null,
    // Half a column of costs is not what was charged.
    billed: costs === rows.length ? billed : null,
    ...rest,
    notes: [
      ...notes,
      ...(badDate === null
        ? []
        : [
            `We could not read the dates (for example “${badDate.slice(0, 20)}”). Type how many days this covers to see a 30-day figure.`,
          ]),
      ...(costs + badCosts > 0 && costs < rows.length
        ? ['Some rows have no cost we can read, so the costs in the file are not compared.']
        : []),
    ],
  };
}

export const tokensIn = (line: UsageLine): number =>
  line.input + line.output + line.cacheRead + line.cacheWrite + line.cacheWriteLong;
