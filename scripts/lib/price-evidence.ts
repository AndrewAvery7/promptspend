/**
 * Finds every price a row holds on the vendor's page, in plain code.
 *
 * The image and video checks have always worked this way; text prices relied
 * on an AI reading of three figures. This looks for all of them beside the
 * model's name, keeps the line that proves each one, and gives each its own
 * date. It never moves a price and never raises a flag: a page can lay a
 * figure out in a way this does not recognize, so "not found" means only that
 * the figure keeps the date it had.
 */
import {
  PRICE_EVIDENCE_SCHEMA_VERSION,
  priceAt,
  priceSpellings,
  provesPrice,
  storedFigures,
  type FigureEvidence,
  type PriceEvidence,
} from '../../src/lib/pricing/evidence';
import type { Pricing } from '../../src/lib/pricing/types';
import { containsFigure } from './media-check';
import { closeEnough, type PageRate } from './vendor-check';

/** How far past a model's name its own prices can be, when the page gives
 *  each model a block rather than a table row. */
export const BLOCK_CHARS = 1500;
const LINE_CHARS = 160;

export interface PageRow {
  id: string;
  /** Every name the page may use for the model. */
  names: string[];
  pricing: Pricing;
}

/** Lowercase, with hyphens, underscores and runs of spaces all one space, and
 *  the same length as the original so a position means the same in both. */
function flat(text: string): string {
  return text.toLowerCase().replace(/[\s_-]/g, ' ');
}

/** What follows a name when it is really a longer one: `.1`, `-mini`, ` Pro`. */
const LONGER_NAME =
  /^(?:[\p{L}\p{N}]|\.\p{N}|[-_][\p{L}]|[-_]\p{N}{1,3}(?!\p{N})|\s(?:mini|nano|micro|pro|max|plus|lite|flash|turbo|code|codex|fast|thinking|vision|preview|premier|air)\b)/iu;

/** Where the page names this model, and not a longer name that starts or ends
 *  the same: "gpt-5" is not named by "gpt-5.1" or "gpt-5-mini". */
export function nameSpans(page: string, name: string): { start: number; end: number }[] {
  const wanted = flat(name).trim();
  if (wanted.length < 2) return [];
  const flatPage = flat(page);
  const spans: { start: number; end: number }[] = [];
  for (let at = flatPage.indexOf(wanted); at !== -1; at = flatPage.indexOf(wanted, at + 1)) {
    const end = at + wanted.length;
    const before = flatPage[at - 1] ?? ' ';
    if (/[\p{L}\p{N}.]/u.test(before) || LONGER_NAME.test(page.slice(end, end + 12))) continue;
    spans.push({ start: at, end });
  }
  return spans;
}

interface Region {
  start: number;
  end: number;
}

/**
 * The parts of the page that belong to one model: from each place it is named
 * to the next place another listed model is, and no further than a block. On a
 * table that is the model's own row, so a neighbor's identical price is never
 * mistaken for proof.
 */
function regionsOf(page: string, row: PageRow, rows: readonly PageRow[]): Region[] {
  const own = row.names.flatMap((name) => nameSpans(page, name));
  const others = rows
    .filter((other) => other.id !== row.id)
    .flatMap((other) => other.names.flatMap((name) => nameSpans(page, name)))
    // A longer name containing ours at the same place is that other model.
    .sort((a, b) => a.start - b.start);
  return own
    .filter(
      (span) =>
        !others.some(
          (other) =>
            other.start <= span.start &&
            other.end >= span.end &&
            other.end - other.start > span.end - span.start,
        ),
    )
    .map((span) => {
      const next = others.find((other) => other.start >= span.end);
      return { start: span.start, end: Math.min(span.start + BLOCK_CHARS, next?.start ?? page.length) };
    });
}

/** The line a figure stands in, cut to something short enough to publish. */
function lineAround(page: string, at: number): string {
  const from = page.lastIndexOf('\n', at) + 1;
  const next = page.indexOf('\n', at);
  const line = page.slice(from, next === -1 ? page.length : next);
  const offset = at - from;
  const cut = Math.max(0, Math.min(offset - LINE_CHARS / 2, line.length - LINE_CHARS));
  return line
    .slice(cut, cut + LINE_CHARS)
    .replace(/\s+/g, ' ')
    .replace(/[<>]/g, '')
    .trim();
}

/**
 * A line that names the model comes first, wherever on the page it is. The last
 * listed row of a table has no neighbor to end it, so its region runs on into
 * rows of models we do not track: MAI Code 2 Flash's standard $0.50 was once
 * proved by the Grok row below it, while the footnote that states it stood
 * further down.
 */
function findFigure(page: string, regions: readonly Region[], value: number): string | undefined {
  const named = regions.map(({ start, end }) => {
    const lineEnd = page.indexOf('\n', start);
    return { start, end: lineEnd === -1 ? end : Math.min(end, lineEnd) };
  });
  for (const { start, end } of [...named, ...regions]) {
    const region = page.slice(start, end);
    const at = priceAt(region, value);
    if (at !== -1) return lineAround(page, start + at);
  }
  return undefined;
}

/** Every stored figure of every row this page proves today. */
export function provePage(
  pageText: string,
  rows: readonly PageRow[],
  url: string,
  isoDate: string,
): Map<string, FigureEvidence[]> {
  return new Map(
    rows.map((row) => {
      const regions = regionsOf(pageText, row, rows);
      return [
        row.id,
        storedFigures(row.pricing).flatMap(({ field, value }) => {
          const line = findFigure(pageText, regions, value);
          return line === undefined ? [] : [{ field, value, verifiedOn: isoDate, url, line }];
        }),
      ];
    }),
  );
}

/** Whether the page prints this number at all: an AI reading that returns a
 *  figure the page does not contain is a mistake, whatever it says it read. */
export function isPrinted(pageText: string, value: number): boolean {
  // Some vendors print cents, or a price per thousand tokens.
  return [value, value * 100, value / 1000].some((figure) =>
    priceSpellings(figure).some((spelling) => containsFigure(pageText, spelling)),
  );
}

/** Whether the page states this promotional figure as a share of the list
 *  price: "settled at 50% of the list price" prints no discounted dollars. */
export function isStatedDiscount(pageText: string, promo: number, list: number | undefined): boolean {
  if (list === undefined || list <= 0) return false;
  const pays = Math.round((promo / list) * 100);
  if (pays <= 0 || pays >= 100 || Math.abs(promo - (list * pays) / 100) > list * 0.001) return false;
  return [pays, 100 - pays].some((share) => new RegExp(`(^|[^0-9.])${share}\\s?%`).test(pageText));
}

/**
 * Whether the page bears out a price the AI reading found beside the model's
 * name. The reading says which number belongs to the model, so this asks less
 * than `priceAt`: a number alone in a table cell will do, whole or not, and so
 * will a decimal standing by itself. Stray digits will not: the 1 in "1M
 * tokens", the 3.5 in "qwen3.5-27b" or the 50 in "50%".
 */
export function bearsOut(pageText: string, value: number): boolean {
  const cents = String(Number((value * 100).toPrecision(6))).replace('.', '\\.');
  if (new RegExp(`(^|[^0-9.,\\p{L}-])${cents}\\s*(¢|cents?\\b)`, 'iu').test(pageText)) return true;
  return [value, value / 1000].some(
    (figure) =>
      priceAt(pageText, figure) !== -1 ||
      priceSpellings(figure).some((spelling) => {
        const number = spelling.replace('.', '\\.');
        const alone = new RegExp(`\\|[^\\S\\n]*\\**${number}\\**[^\\S\\n]*(\\||$)`, 'm');
        const decimal = new RegExp(`(^|[^0-9.,\\p{L}_-])${number}(?![0-9\\p{L}_-]|[.,][0-9]|\\s?%)`, 'mu');
        return alone.test(pageText) || (spelling.includes('.') && decimal.test(pageText));
      }),
  );
}

/**
 * The stored rates an AI reading confirmed on this page today. Each one agrees
 * with the reading and is a price the page bears out; a rate the reading left
 * out is not here, however well the rest of the row agreed.
 */
export function readFigures(
  pageText: string,
  pricing: Pricing,
  rate: PageRate | undefined,
  url: string,
  isoDate: string,
): FigureEvidence[] {
  if (!rate?.found) return [];
  const { input, output, cachedInput, promo } = rate;
  const read = new Map<string, number | undefined>([
    ['input', input],
    ['output', output],
    ['cachedInput', cachedInput],
    ['intro.input', promo?.input],
    ['intro.output', promo?.output],
    ['intro.cachedInput', promo?.cachedInput],
  ]);
  return storedFigures(pricing).flatMap(({ field, value }) => {
    const seen = read.get(field);
    return seen !== undefined && closeEnough(value, seen) && bearsOut(pageText, seen)
      ? [{ field, value, verifiedOn: isoDate, url }]
      : [];
  });
}

/**
 * Today's findings over yesterday's file. A figure found today carries today's
 * date; one not found keeps its last date while the stored value is unchanged and
 * its line still proves a price;
 * a row or figure the catalog no longer holds is dropped.
 */
export function mergeEvidence(
  previous: PriceEvidence | undefined,
  today: ReadonlyMap<string, readonly FigureEvidence[]>,
  held: ReadonlyMap<string, Pricing>,
  checkedAt: Date,
): PriceEvidence {
  const models: Record<string, FigureEvidence[]> = {};
  for (const id of [...held.keys()].sort()) {
    const found = today.get(id) ?? [];
    const kept = storedFigures(held.get(id)!).flatMap(({ field, value }) => {
      const same = (entry: FigureEvidence): boolean =>
        entry.field === field && entry.value === value && provesPrice(entry);
      const proof = found.find(same) ?? previous?.models[id]?.find(same);
      return proof ? [proof] : [];
    });
    if (kept.length > 0) models[id] = kept;
  }
  return { schemaVersion: PRICE_EVIDENCE_SCHEMA_VERSION, checkedAt: checkedAt.toISOString(), models };
}
