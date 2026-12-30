/**
 * When each stored price was last seen on the vendor's page, and the words
 * that prove it.
 *
 * `provenance.lastVerified` is one date for a whole row, and it moves when the
 * input, output and cached-input rates are confirmed. A row can hold eleven
 * more figures (cache writes, storage, long-prompt rates, a promotion's own
 * rates), and for those the date claimed more than anyone had checked. The
 * daily check now looks for every one of them and records what it found here,
 * published as `/data/price-evidence.json`, so a page can say "checked today",
 * or "not re-checked since [date]", for exactly the figure it is showing.
 */
import type { Model, Pricing } from './types';

export const PRICE_EVIDENCE_SCHEMA_VERSION = 1;

/** One figure, as seen on the vendor's page. */
export interface FigureEvidence {
  /** Path under `pricing`, e.g. `input`, `longContext.output`, `intro.input`. */
  field: string;
  /** USD, as stored in the catalog when it was confirmed. */
  value: number;
  /** YYYY-MM-DD: the last day the figure was found on the page. */
  verifiedOn: string;
  /** The page it was read from. */
  url: string;
  /** The short line of page text the figure stands in, found in plain code.
   *  Absent when only the AI reading placed the figure (a page can lay its
   *  prices out in a way the code cannot follow): the page does print the
   *  number, and the reading said it is this one. */
  line?: string;
}

export interface PriceEvidence {
  schemaVersion: number;
  /** The last run of the check that writes this file. */
  checkedAt: string;
  models: Record<string, FigureEvidence[]>;
}

/** Every price in dollars a row holds. The batch discount is a multiplier, not
 *  a printed price, and a threshold is a token count; neither is listed. */
export function storedFigures(pricing: Pricing): { field: string; value: number }[] {
  const { longContext, intro } = pricing;
  const all: [string, number | undefined][] = [
    ['input', pricing.input],
    ['output', pricing.output],
    ['cachedInput', pricing.cachedInput],
    ['cacheWrite', pricing.cacheWrite],
    ['cacheWrite1h', pricing.cacheWrite1h],
    ['cacheStoragePerMillionTokenHour', pricing.cacheStoragePerMillionTokenHour],
    ['longContext.input', longContext?.input],
    ['longContext.output', longContext?.output],
    ['longContext.cachedInput', longContext?.cachedInput],
    ['longContext.cacheWrite', longContext?.cacheWrite],
    ['intro.input', intro?.input],
    ['intro.output', intro?.output],
    ['intro.cachedInput', intro?.cachedInput],
    ['intro.cacheWrite', intro?.cacheWrite],
    ['intro.cacheStoragePerMillionTokenHour', intro?.cacheStoragePerMillionTokenHour],
  ];
  return all.flatMap(([field, value]) => (typeof value === 'number' ? [{ field, value }] : []));
}

/** The ways a vendor page may print one dollar figure: 0.02 as "0.02" or "0.020". */
export function priceSpellings(usd: number): string[] {
  const exact = String(Number(usd.toPrecision(6)));
  const spellings = new Set([exact]);
  const [, decimals = ''] = exact.split('.');
  for (let width = decimals.length + 1; width <= 4; width += 1) spellings.add(usd.toFixed(width));
  return [...spellings];
}

/** What stands before a number that is a price in dollars: a dollar sign, the
 *  word USD, or a data field that says so (`"input_usd_per_mtok":0.1`). */
const PRICE_BEFORE = String.raw`(?:\$[^\S\n]*|\bUSD[^\S\n]*|"[\w-]*(?:usd|price|cost)[\w-]*"\s*:\s*"?)`;
/** Not part of a longer number, a share or a count: `$0.55`, `50%`, `1M`, `2K`. */
const NUMBER_ENDS = String.raw`(?![0-9]|[.,][0-9]|\s?%|[kmb]\b)`;

/**
 * Where this text prints the value as a price, or -1.
 *
 * The digits alone are not enough. "$0.50 per 1M input tokens" holds a 1, and
 * `gemini-4-carbon` holds a 4, and both were once taken as proof of a $1 and a
 * $4 price. A price has a dollar sign or the word USD beside it, or stands in
 * a data field named for one. A decimal alone in a table cell also counts,
 * because some vendors print the currency once, in the heading; a whole number
 * alone in a cell does not, because it could be a count of anything.
 */
export function priceAt(text: string, value: number): number {
  for (const spelling of priceSpellings(value)) {
    const number = spelling.replace('.', '\\.');
    const forms = [
      `(${PRICE_BEFORE})${number}${NUMBER_ENDS}`,
      `((?:^|[^0-9.,\\p{L}-]))${number}(?=\\s*USD\\b)`,
      ...(spelling.includes('.') ? [`(\\|[^\\S\\n]*\\**)${number}(?=\\**[^\\S\\n]*(?:\\||$))`] : []),
    ];
    for (const form of forms) {
      const match = new RegExp(form, 'imu').exec(text);
      if (match) return match.index + match[1]!.length;
    }
  }
  return -1;
}

/** Whether a stored finding still proves its price. One with no line rests on
 *  the AI reading, and is counted apart from the ones with a line. */
export function provesPrice({ line, value }: FigureEvidence): boolean {
  return line === undefined || priceAt(line, value) !== -1;
}

export interface FigureCheck {
  field: string;
  value: number;
  /** Absent when the figure has never been found on the vendor's page. */
  verifiedOn?: string;
  url?: string;
  line?: string;
}

/** What may truthfully be said about each figure a row shows. Evidence for a
 *  different value is evidence for a different price, and is not used. */
export function figureChecks(
  model: Pick<Model, 'id' | 'pricing'>,
  evidence: PriceEvidence | undefined,
): FigureCheck[] {
  const seen = evidence?.models[model.id] ?? [];
  return storedFigures(model.pricing).map(({ field, value }) => {
    const proof = seen.find((entry) => entry.field === field && entry.value === value && provesPrice(entry));
    return {
      field,
      value,
      ...(proof
        ? { verifiedOn: proof.verifiedOn, url: proof.url, ...(proof.line ? { line: proof.line } : {}) }
        : {}),
    };
  });
}
