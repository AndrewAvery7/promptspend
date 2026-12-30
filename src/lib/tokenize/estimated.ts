/**
 * The labeled estimate: the count, and next to it what was assumed about the
 * text. Apart from `./describe` so that a page which only ever needs an estimate
 * as a fallback does not carry the line reader in its first load.
 */
import type { Model } from '@/lib/pricing/types';
import {
  characterMix,
  estimateFromMix,
  KIND_WORDS,
  textKind,
} from '../../../packages/core/src/tokenize/estimate';
import type { TokenizerSpec } from '../../../packages/core/src/pricing/types';
import type { TokenCount } from './describe';

/**
 * An estimate for a family without a tokenizer of its own, with what was
 * assumed about the text in front of where the figures come from.
 */
export function estimated(text: string, tokenizer: TokenizerSpec | undefined, fallback: string): TokenCount {
  const mix = characterMix(text);
  const kind = textKind(mix, tokenizer);
  const note = (tokenizer?.kind === 'approx' && tokenizer.note) || fallback;
  return {
    tokens: estimateFromMix(mix, tokenizer),
    method: 'estimate',
    note: kind ? `Read as ${KIND_WORDS[kind]}. ${note}` : note,
  };
}

/** Synchronous estimate for a model, for live typing before the encoder lands. */
export function estimateForModel(text: string, model: Model): TokenCount {
  return model.tokenizer.kind === 'tiktoken'
    ? estimated(text, undefined, 'Estimate — exact count loading…')
    : estimated(text, model.tokenizer, 'Estimate — calibrated ratio for this family');
}
