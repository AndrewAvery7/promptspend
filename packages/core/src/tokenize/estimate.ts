/**
 * The token estimate for a text: `./mix` plus the line-by-line reading that
 * tells plain writing from code.
 */
import type { TokenizerSpec } from '../pricing/types';
import {
  CJK,
  estimateFromMix,
  KIND_MIN_CHARS,
  MIXED_SCRIPT_SHARE,
  scriptMix,
  type CharacterMix,
} from './mix';

export { DEFAULT_RATIO, estimateFromMix, KIND_MIN_CHARS, scriptMix, type CharacterMix } from './mix';

/** The characters code and JSON are dense with and plain writing is not. */
const SYMBOL = /[{}[\]()<>=;:"`\\/|&*+_#$%@~^]/g;

/** A line reads as code when one character in ten, spaces aside, is such a symbol. */
const CODE_SHARE = 0.1;

/**
 * How many non-CJK characters of a text sit on lines that read as code or JSON.
 * A fixed rule, no model: a line is code when it is dense with symbols, or when
 * it is a quiet line (`return total`) inside a run of such lines.
 */
function codeCharacters(text: string): number {
  const lines = text.split('\n').map((line) => {
    const body = line.trim().replace(/^(?:[-*>#]+|\d+[.)])\s+/, '');
    const solid = body.replace(/\s/g, '').length;
    return {
      size: line.length - (line.match(CJK)?.length ?? 0) + 1,
      solid,
      code: solid > 0 && (body.match(SYMBOL)?.length ?? 0) / solid >= CODE_SHARE,
      indented: /^(?:\t| {2})/.test(line),
      ends: /[.?!]["')]?$/.test(body),
    };
  });
  const near = (at: number, step: number): boolean => {
    for (let i = at + step; i >= 0 && i < lines.length; i += step)
      if (lines[i]!.solid > 0) return lines[i]!.code;
    return false;
  };
  let code = 0;
  let last = false;
  lines.forEach((line, at) => {
    let isCode = line.code;
    if (line.solid === 0) isCode = last;
    else if (!isCode && !line.ends) {
      const before = near(at, -1);
      const after = near(at, 1);
      isCode = (before || after) && (before || line.indented) && (after || line.indented);
    }
    last = isCode;
    if (isCode) code += line.size;
  });
  // Every line was counted with a line break; the last one has none.
  return Math.max(0, code - (last ? 1 : 0));
}

/**
 * Letters of scripts that were not measured apart: Greek, Cyrillic, Hebrew,
 * Arabic, the Indic scripts, Thai, Hangul and so on. A text with more than one
 * such character in twenty is not read as plain English or code; it keeps the
 * middle figure, as before the two were told apart.
 */
const UNMEASURED = /[\u0370-\u1fff\ua000-\ud7ff]/g;

/** Split text into CJK and non-CJK character counts, and say how much reads as code. */
export function characterMix(text: string): CharacterMix {
  const mix = scriptMix(text);
  if ((text.match(UNMEASURED)?.length ?? 0) > mix.other * 0.05) return mix;
  return { ...mix, code: Math.min(mix.other, codeCharacters(text)) };
}

/** What a text was read as, for the few words shown next to an estimate. */
export type TextKind = 'plain' | 'code' | 'mixed';

/** Those few words, to follow "read as". */
export const KIND_WORDS: Record<TextKind, string> = {
  plain: 'plain text',
  code: 'code',
  mixed: 'text and code',
};

/**
 * What the estimate assumed about a text, or null where it assumed nothing: the
 * family has no separate figures, or the text is too short to tell.
 */
export function textKind({ cjk, other, code }: CharacterMix, spec?: TokenizerSpec): TextKind | null {
  if (!spec || spec.kind !== 'approx' || !spec.proseCharsPerToken || !spec.codeCharsPerToken) return null;
  if (code === undefined || other < KIND_MIN_CHARS || cjk > other * MIXED_SCRIPT_SHARE) return null;
  const share = code / other;
  return share >= 0.75 ? 'code' : share <= 0.1 ? 'plain' : 'mixed';
}

/**
 * Ratio-based token estimate. Pure, synchronous, platform-neutral, and safe to
 * run for every keystroke because the text never leaves the calling process.
 */
export function estimateTokens(text: string, spec?: TokenizerSpec): number {
  return estimateFromMix(characterMix(text), spec);
}
