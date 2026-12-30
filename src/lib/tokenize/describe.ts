import type { Model } from '@/lib/pricing/types';
import type { TokenizerSpec } from '../../../packages/core/src/pricing/types';
import { estimateFromMix, scriptMix } from '../../../packages/core/src/tokenize/mix';
import type { Encoding } from './encoder';

export type CountMethod = 'exact' | 'estimate';

export interface TokenCount {
  tokens: number;
  method: CountMethod;
  /** Why this number is what it is — surfaced in the UI next to the count. */
  note: string;
}

/** A real tokenizer's answer: the count, or why there is none. */
export type ExactCount = number | 'unavailable' | 'too-slow';

/**
 * What "exact" does and does not mean.
 *
 * The tokenizer is exact over *the string it is given*. A real API request
 * carries more than that string: role and message framing, tool definitions,
 * structured-output schemas, images. Those are billed too. Calling the result
 * "exact" without saying so would overstate it, so the number is labeled
 * exact **raw-text** tokens everywhere it appears.
 */
export const FRAMING_CAVEAT =
  'Counts the text only. A real request also bills message framing, tool definitions and any images.';

/**
 * How a count that cannot be exact is estimated and labeled. `./estimated` reads
 * the text line by line; a page that never shows the estimate passes none and
 * gets the middle figure, without carrying the reader in its first load.
 */
export type Estimate = (text: string, tokenizer: TokenizerSpec | undefined, fallback: string) => TokenCount;

const middleFigure: Estimate = (text, tokenizer, fallback) => ({
  tokens: estimateFromMix(scriptMix(text), tokenizer),
  method: 'estimate',
  note: (tokenizer?.kind === 'approx' && tokenizer.note) || fallback,
});

const NO_COUNT = {
  unavailable: 'Estimate — tokenizer could not be loaded, fell back to a calibrated ratio',
  'too-slow': 'Estimate — this text took too long to count exactly, fell back to a calibrated ratio',
} as const;

/**
 * Count tokens for a model: with its real tokenizer, run by `count`, where
 * there is one, and as a clearly labeled estimate everywhere else.
 */
export async function countWith(
  count: (text: string, encoding: Encoding) => Promise<ExactCount>,
  text: string,
  model: Model,
  estimated: Estimate = middleFigure,
): Promise<TokenCount> {
  if (text.length === 0) return { tokens: 0, method: 'exact', note: 'Empty' };

  const { tokenizer } = model;
  if (tokenizer.kind !== 'tiktoken') {
    return estimated(text, tokenizer, 'Estimate — calibrated characters-per-token ratio for this family');
  }

  const exact = await count(text, tokenizer.encoding);
  if (typeof exact !== 'number') {
    return estimated(text, undefined, NO_COUNT[exact]);
  }
  return exactCount(exact, tokenizer.encoding);
}

/** A real tokenizer's count, described. */
export function exactCount(tokens: number, encoding: Encoding): TokenCount {
  return {
    tokens,
    method: 'exact',
    note: `Exact raw-text count — the ${encoding} tokenizer ran in your browser. ${FRAMING_CAVEAT}`,
  };
}
