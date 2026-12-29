/**
 * An exact count with OpenAI's own token list, without ever holding up the
 * screen.
 *
 * The usual JavaScript port rescans the whole word after every merge, which is
 * fine for prose and hopeless for a long run without spaces: 8,000 letters of
 * DNA take it 14 seconds. Here the next merge comes off a heap, so time grows
 * with length rather than with its square, and the work is done in short
 * slices with a pause after each so typing and scrolling go on. The answers
 * are the same; `exact.test.ts` holds them to the port's own.
 *
 * The token list is passed in, so this package carries none.
 */

import type { TokenizerSpec } from '../pricing/types';
import { O200K_GOLDEN } from './golden';

/** Whether this model is one the counter below is exact for. */
export function hasExactTokenizer(tokenizer: TokenizerSpec): boolean {
  return tokenizer.kind === 'tiktoken' && tokenizer.encoding === 'o200k_base';
}

/** A token list in js-tiktoken's form: `! firstRank base64 base64 ...` per line. */
export interface TokenRanks {
  bpe_ranks: string;
  pat_str: string;
}

export interface CountOptions {
  /** Longest stretch of work between two pauses, in milliseconds. */
  sliceMs?: number;
  /** Give up after this long and let the caller keep its estimate. */
  limitMs?: number;
  signal?: AbortSignal;
}

export interface ExactCounter {
  /** Tokens in `text`, or `null` when it was stopped or ran out of time. */
  count(text: string, options?: CountOptions): Promise<number | null>;
}

const SLICE_MS = 8;
const LIMIT_MS = 2_000;
/** How many small steps to take between two looks at the clock. */
const STEPS_PER_LOOK = 256;

/** Opens OpenAI's `o200k_base` list. Rejects when the known counts do not come out right. */
export async function createExactCounter(ranks: TokenRanks, sliceMs = SLICE_MS): Promise<ExactCounter> {
  const { value: table } = await runInSlices(readRanks(ranks.bpe_ranks), { sliceMs, limitMs: Infinity });
  if (!table) throw new Error('The token list could not be read');
  const pattern = new RegExp(ranks.pat_str, 'gu');
  const counter: ExactCounter = {
    async count(text, { limitMs = LIMIT_MS, signal, sliceMs: slice = sliceMs } = {}) {
      const { value } = await runInSlices(countText(text, new RegExp(pattern), table), {
        limitMs,
        signal,
        sliceMs: slice,
      });
      return value ?? null;
    },
  };
  // JavaScript engines differ in how they split and compare text. One that
  // gets a known count wrong must not call its counts exact.
  for (const { name, text, tokens } of O200K_GOLDEN) {
    if ((await counter.count(text, { limitMs: Infinity })) !== tokens) {
      throw new Error(`This device counts the ${name} sample differently`);
    }
  }
  return counter;
}

interface RankTable {
  /** Rank by the token's bytes, written one character per byte. */
  ranks: Map<string, number>;
  longest: number;
}

function* readRanks(source: string): Generator<undefined, RankTable> {
  const ranks = new Map<string, number>();
  let longest = 0;
  for (const line of source.split('\n')) {
    if (!line) continue;
    const [, first, ...tokens] = line.split(' ');
    let rank = Number.parseInt(first!, 10);
    for (const token of tokens) {
      const bytes = atob(token);
      ranks.set(bytes, rank);
      rank += 1;
      if (bytes.length > longest) longest = bytes.length;
      yield;
    }
  }
  return { ranks, longest };
}

function* countText(text: string, pattern: RegExp, table: RankTable): Generator<undefined, number> {
  let total = 0;
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    const bytes = utf8(match[0]);
    total += table.ranks.has(bytes) ? 1 : yield* countPiece(bytes, table);
    yield;
  }
  return total;
}

/**
 * Byte-pair merging of one piece: join the pair with the lowest rank, leftmost
 * first, until no neighbors form a token. Parts are a linked list by start
 * offset; the heap holds `rank * 2^21 + offset`, so its smallest entry is the
 * next merge. An entry whose pair has changed since is skipped when it surfaces.
 */
function* countPiece(bytes: string, { longest, ranks }: RankTable): Generator<undefined, number> {
  const length = bytes.length;
  const OFFSET = 2 ** 21;
  const next = new Int32Array(length + 1);
  const previous = new Int32Array(length + 1);
  const pairRank = new Int32Array(length + 1).fill(-1);
  const heap = new MinHeap();
  for (let at = 0; at <= length; at += 1) {
    next[at] = at + 1;
    previous[at] = at - 1;
  }
  const rate = (at: number): void => {
    const middle = next[at]!;
    const end = middle < length ? next[middle]! : 0;
    const rank = end > 0 && end - at <= longest ? ranks.get(bytes.slice(at, end)) : undefined;
    pairRank[at] = rank ?? -1;
    if (rank !== undefined) heap.push(rank * OFFSET + at);
  };
  for (let at = 0; at < length - 1; at += 1) {
    rate(at);
    yield;
  }
  let parts = length;
  for (let top = heap.pop(); top !== undefined; top = heap.pop()) {
    yield;
    const at = top % OFFSET;
    if (pairRank[at] !== (top - at) / OFFSET) continue;
    const joined = next[at]!;
    const after = next[joined]!;
    next[at] = after;
    previous[after] = at;
    pairRank[joined] = -1;
    parts -= 1;
    rate(at);
    if (at > 0) rate(previous[at]!);
  }
  return parts;
}

class MinHeap {
  private readonly items: number[] = [];

  push(value: number): void {
    const { items } = this;
    let at = items.push(value) - 1;
    while (at > 0) {
      const parent = (at - 1) >> 1;
      if (items[parent]! <= value) break;
      items[at] = items[parent]!;
      at = parent;
    }
    items[at] = value;
  }

  pop(): number | undefined {
    const { items } = this;
    const top = items[0];
    const last = items.pop();
    if (top === undefined || last === undefined || items.length === 0) return top;
    let at = 0;
    for (;;) {
      let child = at * 2 + 1;
      if (child >= items.length) break;
      if (child + 1 < items.length && items[child + 1]! < items[child]!) child += 1;
      if (items[child]! >= last) break;
      items[at] = items[child]!;
      at = child;
    }
    items[at] = last;
    return top;
  }
}

/** UTF-8 bytes as a string of one character per byte. */
function utf8(text: string): string {
  let out = '';
  let plain = 0;
  for (let at = 0; at < text.length; at += 1) {
    const unit = text.charCodeAt(at);
    if (unit < 0x80) continue;
    out += text.slice(plain, at);
    const point = text.codePointAt(at)!;
    // Half of a surrogate pair is not a character; UTF-8 writes U+FFFD for it.
    const code = point >= 0xd800 && point <= 0xdfff ? 0xfffd : point;
    if (code < 0x800) out += String.fromCharCode(0xc0 | (code >> 6), 0x80 | (code & 63));
    else if (code < 0x10000)
      out += String.fromCharCode(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
    else {
      out += String.fromCharCode(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 63),
        0x80 | ((code >> 6) & 63),
        0x80 | (code & 63),
      );
      at += 1;
    }
    plain = at + 1;
  }
  return plain === 0 ? text : out + text.slice(plain);
}

/** Runs a generator to its end, pausing often; `value` is missing if it was stopped. */
async function runInSlices<T>(
  steps: Generator<undefined, T>,
  { limitMs, signal, sliceMs }: { limitMs: number; signal?: AbortSignal; sliceMs: number },
): Promise<{ value?: T }> {
  const started = Date.now();
  let sliceStarted = started;
  for (let step = 1; ; step += 1) {
    const { done, value } = steps.next();
    if (done) return { value };
    if (step % STEPS_PER_LOOK !== 0) continue;
    const now = Date.now();
    if (now - sliceStarted < sliceMs) continue;
    if (now - started > limitMs) return {};
    await new Promise((resolve) => setTimeout(resolve, 0));
    if (signal?.aborted) return {};
    sliceStarted = Date.now();
  }
}
