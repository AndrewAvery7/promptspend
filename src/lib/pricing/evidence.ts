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
    const proof = seen.find((entry) => entry.field === field && entry.value === value);
    return {
      field,
      value,
      ...(proof
        ? { verifiedOn: proof.verifiedOn, url: proof.url, ...(proof.line ? { line: proof.line } : {}) }
        : {}),
    };
  });
}
