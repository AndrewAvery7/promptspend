/**
 * Byte-pair counting that stays fast whatever is pasted.
 *
 * This replaces `js-tiktoken`'s own `encode`, keeping its vocabulary files. The
 * library rescans every remaining pair after each merge, so the time grows with
 * the square of the longest run without a break: a wide text table, a DNA
 * sequence or 20,000 repeated letters froze the page for between seconds and a
 * minute. Here the pairs wait in a priority queue and only a merge's two
 * neighbors are looked up again, which gives the same tokens in time that grows
 * about in step with the text. `bpe.test.ts` holds the two to identical counts.
 *
 * Text is handled as "binary strings", one character per UTF-8 byte: that is
 * what `atob` gives for the vocabulary, and a string makes a cheaper map key
 * than a list of numbers.
 */

/** The shape of a `js-tiktoken/ranks/*` file. */
export interface RankFile {
  pat_str: string;
  bpe_ranks: string;
}

export interface TokenEncoder {
  /** How many tokens `text` is. Markers such as `<|endoftext|>` are ordinary text. */
  count: (text: string) => number;
}

const utf8 = new TextEncoder();

function toBinary(text: string): string {
  const bytes = utf8.encode(text);
  let out = '';
  // In slices, because every byte becomes a function argument.
  for (let i = 0; i < bytes.length; i += 8192) {
    out += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return out;
}

export function createEncoder(file: RankFile): TokenEncoder {
  const ranks = new Map<string, number>();
  let longest = 0;
  for (const line of file.bpe_ranks.split('\n')) {
    if (!line) continue;
    // "<prefix> <first rank> <token> <token> ...", ranks counting up along the line.
    const [, first, ...tokens] = line.split(' ');
    const offset = Number.parseInt(first!, 10);
    tokens.forEach((token, i) => {
      const bytes = atob(token);
      ranks.set(bytes, offset + i);
      if (bytes.length > longest) longest = bytes.length;
    });
  }
  const pattern = new RegExp(file.pat_str, 'gu');

  return {
    count(text) {
      let total = 0;
      for (const [match] of text.matchAll(pattern)) {
        const piece = toBinary(match);
        total += ranks.has(piece) ? 1 : countPiece(piece, ranks, longest);
      }
      return total;
    },
  };
}

/**
 * Merge one piece, always the lowest-ranked pair first and the leftmost of
 * equals, and return how many tokens are left.
 */
function countPiece(piece: string, ranks: ReadonlyMap<string, number>, longest: number): number {
  const length = piece.length;
  // Parts are named by where they start. `next[i]` is where the part after `i`
  // starts; `rankAt[i]` is the rank of joining the two, or -1.
  const next = new Int32Array(length + 1);
  const previous = new Int32Array(length + 1);
  const rankAt = new Int32Array(length + 1).fill(-1);
  for (let i = 0; i <= length; i += 1) {
    next[i] = i + 1;
    previous[i] = i - 1;
  }

  // One number per queued pair, rank first and position second, so comparing
  // numbers is comparing (rank, position). Both fit well inside 2^53.
  const heap: number[] = [];
  const width = length + 1;

  const offer = (start: number): void => {
    rankAt[start] = -1;
    const middle = next[start]!;
    if (middle >= length) return;
    const end = next[middle]!;
    if (end - start > longest) return;
    const rank = ranks.get(piece.slice(start, end));
    if (rank === undefined) return;
    rankAt[start] = rank;
    push(heap, rank * width + start);
  };

  for (let i = 0; i < length - 1; i += 1) offer(i);

  let parts = length;
  while (heap.length > 0) {
    const top = pop(heap);
    const start = top % width;
    // Left over from before a neighbor merged: the pair it described is gone.
    if (rankAt[start] !== (top - start) / width) continue;
    const middle = next[start]!;
    const end = next[middle]!;
    next[start] = end;
    previous[end] = start;
    rankAt[middle] = -1;
    parts -= 1;
    offer(start);
    if (start > 0) offer(previous[start]!);
  }
  return parts;
}

function push(heap: number[], value: number): void {
  let i = heap.length;
  heap.push(value);
  while (i > 0) {
    const parent = (i - 1) >> 1;
    if (heap[parent]! <= value) break;
    heap[i] = heap[parent]!;
    i = parent;
  }
  heap[i] = value;
}

function pop(heap: number[]): number {
  const top = heap[0]!;
  const last = heap.pop()!;
  const size = heap.length;
  if (size === 0) return top;
  let i = 0;
  for (;;) {
    let child = 2 * i + 1;
    if (child >= size) break;
    if (child + 1 < size && heap[child + 1]! < heap[child]!) child += 1;
    if (heap[child]! >= last) break;
    heap[i] = heap[child]!;
    i = child;
  }
  heap[i] = last;
  return top;
}
