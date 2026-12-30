/**
 * The figures on `/accuracy/`: how many of PromptSpend's own numbers were found
 * on the vendor's page, how old the oldest reading is, and how often we were
 * wrong.
 *
 * Every number on that page comes from here, counted at build time from files
 * the site already publishes: the catalog, the evidence file the daily check
 * writes, and the price history. None is typed by hand, so the page cannot go
 * on claiming a good day after a bad one. The words around the numbers live in
 * `src/content/information/accuracy.md`, which asks for each table on a line of
 * its own:
 *
 *   [[accuracy: today]]        the scoreboard
 *   [[accuracy: vendors]]      the same count, one row for each vendor
 *   [[accuracy: corrections]]  our own latest mistakes, newest first
 *
 * What it does not claim: that a figure found on the right page was read
 * correctly. A person can check that, which is why the evidence file is linked.
 */
import { formatDay, formatListPrice } from '../engine/format';
import type { PriceEvidence } from '../pricing/evidence';
import { figureChecks } from '../pricing/evidence';
import type { PriceHistory } from '../pricing/history';
import { isVendorChecked } from '../pricing/provenance';
import type { Model } from '../pricing/types';

/** Figures counted in one group. */
export interface Tally {
  /** Prices on file. */
  figures: number;
  /** Of those, found on the vendor's own page at the value on file. */
  seen: number;
}

export interface VendorAccuracy extends Tally {
  name: string;
  path: string | undefined;
  /** The oldest reading among the figures seen, YYYY-MM-DD. Absent when none was. */
  oldest: string | undefined;
}

export interface OwnCorrection {
  date: string;
  model: string;
  path: string | undefined;
  field: string;
  from: string;
  to: string;
}

export interface AccuracyReport {
  /** The day the evidence was last gathered, YYYY-MM-DD. */
  checkedOn: string;
  models: number;
  rowsNote: string;
  /** Models whose price was read from the vendor's own page. */
  vendorRead: number;
  /** The rest: taken from a public price list, and said so on every page. */
  fromFeed: number;
  main: Tally;
  other: Tally;
  /** Seen with the line the price stood in, found by the program itself. */
  quoted: number;
  /** Seen by the AI reader only, with no line kept. */
  aiRead: number;
  /** Not seen, on a model whose price comes from a public list. */
  listedNotSeen: number;
  /** Seen on the vendor's page on `checkedOn` itself. */
  seenSameDay: number;
  vendors: VendorAccuracy[];
  history: {
    since: string;
    /** Prices a vendor changed. */
    repriced: number;
    /** Moves in our record that were our own mistake or its fix. */
    corrected: number;
    corrections: OwnCorrection[];
  };
}

/** The rates every estimate uses; the rest apply only to some requests. */
const MAIN_FIELDS = new Set(['input', 'output']);

export function accuracyReport(input: {
  models: readonly Model[];
  /** Why the price file has more rows than there are models (see `second-names.ts`). */
  rowsNote?: string;
  evidence: PriceEvidence;
  history: PriceHistory;
  providerName: (id: string) => string;
  providerPath: (id: string) => string | undefined;
  modelPath: (id: string) => string | undefined;
}): AccuracyReport {
  const { models, evidence, history } = input;
  const checkedOn = evidence.checkedAt.slice(0, 10);
  const main: Tally = { figures: 0, seen: 0 };
  const other: Tally = { figures: 0, seen: 0 };
  const vendors = new Map<string, VendorAccuracy>();
  let seenSameDay = 0;
  let quoted = 0;
  let listedNotSeen = 0;

  for (const model of models) {
    const vendor = vendors.get(model.providerId) ?? {
      name: input.providerName(model.providerId),
      path: input.providerPath(model.providerId),
      figures: 0,
      seen: 0,
      oldest: undefined,
    };
    vendors.set(model.providerId, vendor);
    for (const check of figureChecks(model, evidence)) {
      const group = MAIN_FIELDS.has(check.field) ? main : other;
      group.figures += 1;
      vendor.figures += 1;
      if (check.verifiedOn === undefined) {
        if (!isVendorChecked(model.provenance)) listedNotSeen += 1;
        continue;
      }
      if (check.line !== undefined) quoted += 1;
      group.seen += 1;
      vendor.seen += 1;
      if (check.verifiedOn === checkedOn) seenSameDay += 1;
      if (vendor.oldest === undefined || check.verifiedOn < vendor.oldest) vendor.oldest = check.verifiedOn;
    }
  }

  const corrections = history.rows
    .filter((row) => row.change === 'correction')
    .map((row) => ({
      date: row.date,
      model: row.model_name,
      path: input.modelPath(row.model_id),
      field: row.field,
      from: row.old_value,
      to: row.new_value,
    }))
    .sort((a, b) => b.date.localeCompare(a.date) || a.model.localeCompare(b.model));
  const vendorRead = models.filter((model) => isVendorChecked(model.provenance)).length;

  return {
    checkedOn,
    models: models.length,
    rowsNote: input.rowsNote ?? '',
    vendorRead,
    fromFeed: models.length - vendorRead,
    main,
    other,
    quoted,
    aiRead: main.seen + other.seen - quoted,
    listedNotSeen,
    seenSameDay,
    vendors: [...vendors.values()].sort((a, b) => b.figures - a.figures || a.name.localeCompare(b.name)),
    history: {
      since: history.firstDate,
      repriced: history.rows.filter((row) => row.change === 'price').length,
      corrected: corrections.length,
      corrections,
    },
  };
}

/** Rounded down, so 99.6% never reads as "100%". */
export const share = ({ figures, seen }: Tally): string =>
  figures === 0 ? 'none on file' : `${Math.floor((seen / figures) * 100)}%`;

const table = (head: readonly string[], rule: readonly string[], rows: readonly string[][]): string =>
  [head, rule, ...rows].map((cells) => `| ${cells.join(' | ')} |`).join('\n');

const linked = (text: string, path: string | undefined): string => (path ? `[${text}](${path})` : text);

function today(report: AccuracyReport): string {
  const all: Tally = {
    figures: report.main.figures + report.other.figures,
    seen: report.main.seen + report.other.seen,
  };
  return table(
    ['Prices', 'On file', 'Seen', 'Share'],
    ['---', '---:', '---:', '---:'],
    [
      ['Input and output', `${report.main.figures}`, `${report.main.seen}`, share(report.main)],
      ['All others', `${report.other.figures}`, `${report.other.seen}`, share(report.other)],
      ['**Total**', `**${all.figures}**`, `**${all.seen}**`, `**${share(all)}**`],
    ],
  );
}

function vendors(report: AccuracyReport): string {
  return table(
    ['Vendor', 'On file', 'Seen', 'Share', 'Oldest reading'],
    ['---', '---:', '---:', '---:', '---'],
    report.vendors.map((vendor) => [
      linked(vendor.name, vendor.path),
      `${vendor.figures}`,
      `${vendor.seen}`,
      share(vendor),
      vendor.oldest ? formatDay(vendor.oldest) : 'Not seen yet',
    ]),
  );
}

const FIELD_NAMES: Record<string, string> = {
  input: 'input',
  output: 'output',
  cachedInput: 'cached input',
  cacheWrite: 'cache write',
  cacheWrite1h: 'one-hour cache write',
};

/** How many of our own mistakes the page lists; the changes page has them all. */
export const CORRECTIONS_SHOWN = 10;

/** "$0.14", or "nothing" where no price was on file. */
const dollars = (value: string): string => (value === '' ? 'nothing' : formatListPrice(Number(value)));

/** One line for each model put right on a day, however many of its prices moved. */
function corrections(report: AccuracyReport): string {
  const groups = new Map<string, OwnCorrection[]>();
  for (const row of report.history.corrections) {
    const key = `${row.date} ${row.model}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  if (groups.size === 0) return 'None on record.';
  return [...groups.values()]
    .slice(0, CORRECTIONS_SHOWN)
    .map((rows) => {
      const { date, model, path } = rows[0]!;
      const moves = rows.map(
        (row) => `${FIELD_NAMES[row.field] ?? row.field} from ${dollars(row.from)} to ${dollars(row.to)}`,
      );
      return `- **${formatDay(date)}, ${linked(model, path)}:** ${moves.join(', ')}`;
    })
    .join('\n');
}

const plural = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`;

/** A number inside a sentence: `{{accuracy.models}}`. */
function inline(report: AccuracyReport): Record<string, string> {
  return {
    models: `${report.models}`,
    rowsNote: report.rowsNote,
    vendorRead: `${report.vendorRead}`,
    fromFeed: plural(report.fromFeed, 'model', 'models'),
    quoted: plural(report.quoted, 'price', 'prices'),
    aiRead: plural(report.aiRead, 'price', 'prices'),
    listed: `${report.listedNotSeen}`,
    seenSameDay: `${report.seenSameDay}`,
    checkedOn: formatDay(report.checkedOn),
    since: formatDay(report.history.since),
    repriced: plural(report.history.repriced, 'price', 'prices'),
    corrected: plural(report.history.corrected, 'price', 'prices'),
  };
}

const TABLES: Record<string, (report: AccuracyReport) => string> = { today, vendors, corrections };

/** Fills the tables and numbers a page asks for. An unknown name stops the
 *  build, so a typing slip cannot publish an empty space. */
export function fillAccuracy(markdown: string, report: AccuracyReport, file: string): string {
  const numbers = inline(report);
  return markdown
    .replace(/^\[\[accuracy: ([a-z]+)\]\][ \t]*$/gm, (_, name: string) => {
      const build = TABLES[name];
      if (!build) throw new Error(`${file}: there is no accuracy table called "${name}"`);
      return build(report);
    })
    .replace(/\{\{accuracy\.(\w+)\}\}/g, (_, name: string) => {
      const value = numbers[name];
      if (value === undefined) throw new Error(`${file}: there is no accuracy figure called "${name}"`);
      return value;
    });
}
