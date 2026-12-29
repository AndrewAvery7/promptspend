import { createEncoder, type TokenEncoder } from './bpe';

export type Encoding = 'o200k_base' | 'cl100k_base';

const loading = new Map<Encoding, Promise<TokenEncoder | null>>();

/**
 * Load a vocabulary on demand: megabytes, wanted only once somebody pastes
 * text for an OpenAI-family model. Each encoding is a file of its own, so the
 * one no current model uses is never downloaded.
 *
 * Null when it cannot be loaded. That is forgotten again, so the next count
 * tries afresh instead of a moment's lost connection lasting until reload.
 */
export function loadEncoder(encoding: Encoding): Promise<TokenEncoder | null> {
  const started = loading.get(encoding);
  if (started) return started;

  const file =
    encoding === 'o200k_base'
      ? import('js-tiktoken/ranks/o200k_base')
      : import('js-tiktoken/ranks/cl100k_base');
  const encoder = file.then(
    (module) => createEncoder(module.default),
    () => {
      loading.delete(encoding);
      return null;
    },
  );
  loading.set(encoding, encoder);
  return encoder;
}
