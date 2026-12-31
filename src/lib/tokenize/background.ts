/**
 * Token counting off the page's own thread.
 *
 * Reading the vocabulary alone held a page still for over half a second, and
 * the count itself for as long as the text took. In a worker neither can: the
 * labeled estimate stays on screen, the page keeps answering, and a count that
 * has not finished in time is given up rather than waited for.
 */
import type { Model } from '@/lib/pricing/types';
import { countWith, type Estimate, type ExactCount, type TokenCount } from './describe';
import type { Encoding } from './encoder';

export interface CountRequest {
  id: number;
  text: string;
  encoding: Encoding;
}

export type CountReply =
  | { id: number; state: 'unavailable' }
  | { id: number; state: 'counting' }
  | { id: number; state: 'done'; tokens: number };

/** How long one count may take, from when the vocabulary is ready. */
export const COUNT_LIMIT_MS = 2_000;

interface Waiting {
  settle: (result: ExactCount) => void;
  timer?: ReturnType<typeof setTimeout>;
}

let worker: Worker | null = null;
let lastId = 0;
const waiting = new Map<number, Waiting>();

function finish(id: number, result: ExactCount): void {
  const request = waiting.get(id);
  if (!request) return;
  waiting.delete(id);
  clearTimeout(request.timer);
  request.settle(result);
}

/** Stop the worker, busy or broken; the next count starts a new one. */
function giveUp(result: ExactCount): void {
  worker?.terminate();
  worker = null;
  for (const id of [...waiting.keys()]) finish(id, result);
}

function startWorker(): Worker {
  const started = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  started.addEventListener('message', (event: MessageEvent<CountReply>) => {
    const message = event.data;
    if (message.state === 'done') finish(message.id, message.tokens);
    else if (message.state === 'unavailable') finish(message.id, 'unavailable');
    else {
      const request = waiting.get(message.id);
      if (request) request.timer = setTimeout(() => giveUp('too-slow'), COUNT_LIMIT_MS);
    }
  });
  started.addEventListener('error', () => {
    if (worker === started) giveUp('unavailable');
  });
  return started;
}

function countInWorker(text: string, encoding: Encoding): Promise<ExactCount> {
  return new Promise((settle) => {
    const id = (lastId += 1);
    waiting.set(id, { settle });
    try {
      worker ??= startWorker();
      worker.postMessage({ id, text, encoding } satisfies CountRequest);
    } catch {
      // No workers here, or none allowed: the estimate still stands.
      finish(id, 'unavailable');
    }
  });
}

/** `estimate` is `estimated` from `./estimated` on a page that shows the estimate. */
export function countTokens(text: string, model: Model, estimate?: Estimate): Promise<TokenCount> {
  return countWith(countInWorker, text, model, estimate);
}
