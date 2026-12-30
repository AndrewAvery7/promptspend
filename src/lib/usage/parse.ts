/**
 * Reads the usage files people already have: the CSV from the OpenAI and Claude
 * consoles, ccusage's JSON, or a small table typed or pasted by hand.
 *
 * Runs in the reader's browser on the reader's file. Nothing here sends or
 * stores anything, and only the model name, the token counts, the dates and a
 * cost column are read; project, user and key columns are ignored.
 */
import type { TokenTotals } from '../engine/usage';

export interface UsageLine extends Required<TokenTotals> {
  model: string;
  /** Billed at batch rates: OpenAI's batch and flex rows, Claude's batch rows. */
  batch: boolean;
}

export interface ParsedUsage {
  source: 'OpenAI' | 'Claude' | 'ccusage' | 'table';
  /** One line per model and batch setting, largest first. */
  lines: UsageLine[];
  /** Days from the first dated row to the last, both included. Null without dates. */
  days: number | null;
  /** What the file says was charged, when it says. */
  billed: number | null;
  /** Rows without a model or any tokens. */
  skipped: number;
}

/** A sentence for the reader, never a stack trace. */
export class UsageError extends Error {}

/** One row before it is added up. `date` is milliseconds. */
interface Row extends UsageLine {
  date: number | null;
  cost: number | null;
}

const MAX_CHARACTERS = 20_000_000;

export function parseUsage(text: string): ParsedUsage {
  const body = text.replace(/^\uFEFF/, '').trim();
  if (!body) throw new UsageError('Paste your usage, or choose a file.');
  if (body.length > MAX_CHARACTERS)
    throw new UsageError('That file is over 20 MB. Export a shorter period, or group it by day.');
  return /^[[{]/.test(body) ? fromJson(body) : fromTable(body);
}

/** "1,234", "1.2M" and "$3.50" as people type them; anything else is NaN. */
export function readNumber(value: unknown): number {
  if (typeof value === 'number') return value;
  const match = /^\$?\s*(\d[\d,\s]*(?:\.\d+)?|\.\d+)\s*([kmb]?)$/i.exec(String(value ?? '').trim());
  if (!match) return NaN;
  const unit = { k: 1e3, m: 1e6, b: 1e9 }[match[2]!.toLowerCase()] ?? 1;
  return Number(match[1]!.replace(/[,\s]/g, '')) * unit;
}

const count = (value: unknown): number => {
  const number = readNumber(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
};

function readDate(value: string | undefined): number | null {
  if (!value) return null;
  if (/^\d{9,10}$/.test(value)) return Number(value) * 1000;
  // Day-first and month-first dates look the same, so only year-first ones count.
  if (!/^\d{4}-\d\d(-\d\d)?/.test(value)) return null;
  const date = Date.parse(value);
  return Number.isNaN(date) ? null : date;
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
  ],
  cacheWriteLong: ['usage_input_tokens_cache_write_1h', 'cache_write_1h'],
  batch: ['batch'],
  tier: ['service_tier', 'usage_type'],
  date: ['usage_date_utc', 'start_time_iso', 'start_time', 'date', 'day'],
  cost: ['cost_usd', 'total_cost', 'cost', 'amount', 'amount_usd'],
} as const;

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

  const rows = body.map((row): Row => {
    const cell = (column: keyof typeof COLUMNS): string | undefined => row[columns[column]];
    const cacheRead = count(cell('cacheRead'));
    const cacheWrite = count(cell('cacheWrite'));
    const cacheWriteLong = count(cell('cacheWriteLong'));
    const cost = readNumber(cell('cost'));
    return {
      model: cell('model') ?? '',
      // OpenAI counts cached tokens inside the input; Claude counts them beside it.
      input:
        columns.input >= 0
          ? count(cell('input'))
          : Math.max(0, count(cell('inputWithCached')) - cacheRead - cacheWrite - cacheWriteLong),
      output: count(cell('output')),
      cacheRead,
      cacheWrite,
      cacheWriteLong,
      batch: /^(true|1|yes)$/i.test(cell('batch') ?? '') || /batch|flex/i.test(cell('tier') ?? ''),
      date: readDate(cell('date')),
      cost: Number.isFinite(cost) ? cost : null,
    };
  });
  const source = names.includes('usage_input_tokens_no_cache')
    ? 'Claude'
    : names.includes('num_model_requests')
      ? 'OpenAI'
      : 'table';
  return total(rows, source);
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
  const rows = periods.flatMap((period) =>
    list(period.modelBreakdowns).map((entry): Row => {
      const cost = readNumber(entry.cost);
      return {
        model: String(entry.modelName ?? ''),
        input: count(entry.inputTokens),
        output: count(entry.outputTokens),
        cacheRead: count(entry.cacheReadTokens),
        cacheWrite: count(entry.cacheCreationTokens),
        cacheWriteLong: 0,
        batch: false,
        // Only a daily report says how many days it covers.
        date: data.daily ? readDate(String(period.date ?? period.period ?? '')) : null,
        cost: Number.isFinite(cost) ? cost : null,
      };
    }),
  );
  if (rows.length === 0)
    throw new UsageError('That JSON has no usage by model. For ccusage, run: ccusage daily --json');
  return total(rows, 'ccusage');
}

function total(rows: readonly Row[], source: ParsedUsage['source']): ParsedUsage {
  const lines = new Map<string, UsageLine>();
  const dates: number[] = [];
  let billed: number | null = null;
  let skipped = 0;
  for (const { date, cost, ...row } of rows) {
    if (!row.model || row.input + row.output + row.cacheRead + row.cacheWrite + row.cacheWriteLong === 0) {
      skipped += 1;
      continue;
    }
    if (date !== null) dates.push(date);
    if (cost !== null) billed = (billed ?? 0) + cost;
    const key = `${row.model} ${row.batch}`;
    const line = lines.get(key);
    if (!line) lines.set(key, row);
    else
      for (const kind of ['input', 'output', 'cacheRead', 'cacheWrite', 'cacheWriteLong'] as const)
        line[kind] += row[kind];
  }
  if (lines.size === 0) throw new UsageError('No rows with a model and a token count were found.');
  const DAY = 86_400_000;
  const day = (time: number): number => Math.floor(time / DAY);
  return {
    source,
    lines: [...lines.values()].sort((a, b) => tokensIn(b) - tokensIn(a)),
    // A loop, not `Math.min(...dates)`: a year by the minute is half a million rows.
    days:
      dates.length > 0
        ? day(dates.reduce((a, b) => Math.max(a, b))) - day(dates.reduce((a, b) => Math.min(a, b))) + 1
        : null,
    billed,
    skipped,
  };
}

export const tokensIn = (line: UsageLine): number =>
  line.input + line.output + line.cacheRead + line.cacheWrite + line.cacheWriteLong;
