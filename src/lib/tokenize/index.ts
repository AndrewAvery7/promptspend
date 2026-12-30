/**
 * Token counting in the calling thread, for the VS Code extension and tests.
 * The website's pages count through `./background` instead, so that nothing a
 * visitor pastes can hold up the page.
 */
import type { Model } from '@/lib/pricing/types';
import { countWith, type TokenCount } from './describe';
import { estimated } from './estimated';
import { loadEncoder } from './encoder';

export {
  characterMix,
  DEFAULT_RATIO,
  estimateFromMix,
  estimateTokens,
  textKind,
  type CharacterMix,
  type TextKind,
} from '../../../packages/core/src/tokenize/estimate';
export { FRAMING_CAVEAT, type CountMethod, type TokenCount } from './describe';
export { estimateForModel } from './estimated';

export function countTokens(text: string, model: Model): Promise<TokenCount> {
  return countWith(
    async (value, encoding) => (await loadEncoder(encoding))?.count(value) ?? 'unavailable',
    text,
    model,
    estimated,
  );
}
