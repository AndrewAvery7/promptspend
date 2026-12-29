import { useEffect, useState } from 'react';

import { createExactCounter, type ExactCounter, type TokenRanks } from '@promptspend/core/tokenize/exact';

/**
 * Counting pasted text with OpenAI's own token list, on the phone.
 *
 * The list is large, so it is opened only when someone has pasted text and an
 * OpenAI model is on screen. Until the count is ready, and whenever it cannot
 * be had (a very long text without spaces, a list that failed to open), the
 * estimate stays and is labeled as one. The text never leaves the device.
 */

/** Wait for a pause in typing before counting. */
export const COUNT_AFTER_MS = 400;

let counter: Promise<ExactCounter> | null = null;

function openCounter(): Promise<ExactCounter> {
  counter ??= Promise.resolve()
    .then(() => {
      // Not an import at the top: opening the list takes time and memory.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const list = require('js-tiktoken/ranks/o200k_base') as TokenRanks | { default: TokenRanks };
      // The package's two builds export it differently.
      return createExactCounter('default' in list ? list.default : list);
    })
    .catch((error: unknown) => {
      // The next text tries again.
      counter = null;
      throw error;
    });
  return counter;
}

/** `null` when the text takes too long to count here. Rejects when the list cannot be opened. */
export async function countExactly(text: string, signal?: AbortSignal): Promise<number | null> {
  return (await openCounter()).count(text, { signal });
}

/**
 * Exact counts for the texts on screen, as they become ready. Pass a stable
 * array. A text that could not be counted in time is present as `null`.
 */
export function useExactTokens(
  texts: readonly string[],
  needed: boolean,
): ReadonlyMap<string, number | null> {
  const [counts, setCounts] = useState<ReadonlyMap<string, number | null>>(new Map());
  useEffect(() => {
    if (!needed || texts.every((text) => text === '' || counts.has(text))) return;
    const stop = new AbortController();
    const timer = setTimeout(() => {
      void (async () => {
        const next = new Map<string, number | null>();
        for (const text of texts) {
          if (text === '') continue;
          const count = counts.has(text) ? counts.get(text)! : await countExactly(text, stop.signal);
          if (stop.signal.aborted) return;
          next.set(text, count);
        }
        setCounts(next);
      })().catch(() => undefined);
    }, COUNT_AFTER_MS);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [counts, needed, texts]);
  return counts;
}
