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

/** How many characters of a text are CJK, and how many are not. */
export interface CharacterMix {
  cjk: number;
  other: number;
  /** How many of the CJK characters are kana. Left out when there are none. */
  kana?: number;
}

/** Split text into CJK and non-CJK character counts. */
export function characterMix(text: string): CharacterMix {
  const cjk = text.match(CJK)?.length ?? 0;
  const kana = cjk > 0 ? (text.match(KANA)?.length ?? 0) : 0;
  return { cjk, other: text.length - cjk, ...(kana > 0 ? { kana } : {}) };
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
export function estimateFromMix({ cjk, other, kana = 0 }: CharacterMix, spec?: TokenizerSpec): number {
  if (cjk + other === 0) return 0;
  const ratio = spec && spec.kind === 'approx' ? spec : DEFAULT_RATIO;
  // A family that has a measured figure for Japanese uses it for every CJK
  // character of a Japanese text: kanji there count like kana, not like Chinese.
  const japanese = 'japaneseCharsPerToken' in ratio && kana > cjk * JAPANESE_SHARE;
  const cjkCharsPerToken = (japanese && ratio.japaneseCharsPerToken) || ratio.cjkCharsPerToken;
  return Math.max(1, Math.round(other / ratio.charsPerToken + cjk / cjkCharsPerToken));
}
