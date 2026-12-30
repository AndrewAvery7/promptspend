import type { TokenizerSpec } from '../pricing/types';

/** Calibrated fallback ratios used when a tokenizer cannot run on the client. */
export const DEFAULT_RATIO = { charsPerToken: 3.8, cjkCharsPerToken: 1.5 } as const;

/** CJK punctuation, kana, and Han ideographs. */
const CJK = /[\u3000-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff00-\uffef]/g;

/** Hiragana and katakana: what tells Japanese from Chinese. */
const KANA = /[\u3040-\u30ff]/g;

/**
 * CJK text counts as Japanese when more than one CJK character in twenty is kana.
 * Ordinary Japanese is a third to nine tenths kana; Chinese has none.
 */
const JAPANESE_SHARE = 0.05;

/** The characters code and JSON are dense with and plain writing is not. */
const SYMBOL = /[{}[\]()<>=;:"`\\/|&*+_#$%@~^]/g;

/** A line reads as code when one character in ten, spaces aside, is such a symbol. */
const CODE_SHARE = 0.1;

/**
 * Below this many non-CJK characters a text is too short to tell plain writing
 * from code, and is priced with the family's middle figure.
 */
export const KIND_MIN_CHARS = 80;

/**
 * With more CJK than this share of the other characters, the Latin part of a
 * text is terms inside Chinese or Japanese, which count like neither plain
 * English nor code. It keeps the middle figure.
 */
const MIXED_SCRIPT_SHARE = 0.05;

/** How many characters of a text are CJK, and how many are not. */
export interface CharacterMix {
  cjk: number;
  other: number;
  /** How many of the CJK characters are kana. Left out when there are none. */
  kana?: number;
  /**
   * How many of the other characters sit on lines that read as code or JSON.
   * Left out when the text was not read line by line (a mix built from counts,
   * or a text in a script that was not measured, such as Korean or Russian),
   * which prices all of `other` with the middle figure.
   */
  code?: number;
}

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
  const cjk = text.match(CJK)?.length ?? 0;
  const kana = cjk > 0 ? (text.match(KANA)?.length ?? 0) : 0;
  const other = text.length - cjk;
  const mix = { cjk, other, ...(kana > 0 ? { kana } : {}) };
  if ((text.match(UNMEASURED)?.length ?? 0) > other * 0.05) return mix;
  return { ...mix, code: Math.min(other, codeCharacters(text)) };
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

/**
 * The same estimate from a mix already measured. Reading the text is the slow
 * part, so one long text priced on every model is measured once, not per model.
 */
export function estimateFromMix(mix: CharacterMix, spec?: TokenizerSpec): number {
  const { cjk, other, kana = 0, code } = mix;
  if (cjk + other === 0) return 0;
  const ratio: Exclude<TokenizerSpec, { kind: 'tiktoken' }> | typeof DEFAULT_RATIO =
    spec && spec.kind === 'approx' ? spec : DEFAULT_RATIO;
  // A family that has a measured figure for Japanese uses it for every CJK
  // character of a Japanese text: kanji there count like kana, not like Chinese.
  const japanese = 'japaneseCharsPerToken' in ratio && kana > cjk * JAPANESE_SHARE;
  const cjkCharsPerToken = (japanese && ratio.japaneseCharsPerToken) || ratio.cjkCharsPerToken;
  // A family with separate measured figures for plain writing and for code uses
  // them where the text itself was read and is long enough to tell them apart.
  const split =
    'proseCharsPerToken' in ratio &&
    ratio.proseCharsPerToken &&
    ratio.codeCharsPerToken &&
    code !== undefined;
  const others =
    // Latin terms in a text that is partly Chinese or Japanese are neither: middle figure.
    split && other >= KIND_MIN_CHARS && cjk <= other * MIXED_SCRIPT_SHARE
      ? (other - code) / ratio.proseCharsPerToken! + code / ratio.codeCharsPerToken!
      : other / ratio.charsPerToken;
  return Math.max(1, Math.round(others + cjk / cjkCharsPerToken));
}
