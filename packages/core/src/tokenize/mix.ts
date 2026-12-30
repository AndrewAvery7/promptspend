/**
 * The light half of the token estimate: counting a text's scripts and turning a
 * measured mix into tokens. The half that reads a text line by line to tell
 * plain writing from code is `./estimate`, which a page can load later.
 */
import type { TokenizerSpec } from '../pricing/types';

/** Calibrated fallback ratios used when a tokenizer cannot run on the client. */
export const DEFAULT_RATIO = { charsPerToken: 3.8, cjkCharsPerToken: 1.5 } as const;

/** CJK punctuation, kana, and Han ideographs. */
export const CJK = /[\u3000-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff00-\uffef]/g;

/** Hiragana and katakana: what tells Japanese from Chinese. */
const KANA = /[\u3040-\u30ff]/g;

/**
 * CJK text counts as Japanese when more than one CJK character in twenty is kana.
 * Ordinary Japanese is a third to nine tenths kana; Chinese has none.
 */
const JAPANESE_SHARE = 0.05;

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
export const MIXED_SCRIPT_SHARE = 0.05;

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
 * CJK and non-CJK character counts alone. A mix from here has no `code`, so the
 * estimate uses the middle figure; `characterMix` in `./estimate` adds it.
 */
export function scriptMix(text: string): CharacterMix {
  const cjk = text.match(CJK)?.length ?? 0;
  const kana = cjk > 0 ? (text.match(KANA)?.length ?? 0) : 0;
  return { cjk, other: text.length - cjk, ...(kana > 0 ? { kana } : {}) };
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
