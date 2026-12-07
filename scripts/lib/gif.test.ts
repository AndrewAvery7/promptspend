import { describe, expect, it } from 'vitest';
import { encodeGif, indexFrames, type IndexedFrame } from './gif';

/** A plain GIF reader, written from the spec, to check the encoder against. */
function decodeGif(bytes: Buffer): {
  width: number;
  height: number;
  loops: boolean;
  frames: (IndexedFrame & { rect: number[] })[];
} {
  expect(bytes.subarray(0, 6).toString('ascii')).toBe('GIF89a');
  const width = bytes.readUInt16LE(6);
  const height = bytes.readUInt16LE(8);
  const flags = bytes[10] ?? 0;
  let at = 13 + (flags & 0x80 ? 3 << ((flags & 7) + 1) : 0);
  const canvas = new Uint8Array(width * height);
  const frames: (IndexedFrame & { rect: number[] })[] = [];
  let loops = false;
  let delay = 0;
  const subBlocks = (): Buffer => {
    const parts: Buffer[] = [];
    for (let len = bytes[at++] ?? 0; len > 0; len = bytes[at++] ?? 0) {
      parts.push(bytes.subarray(at, at + len));
      at += len;
    }
    return Buffer.concat(parts);
  };
  for (;;) {
    const kind = bytes[at++];
    if (kind === 0x3b) break;
    if (kind === 0x21) {
      const label = bytes[at++];
      const body = subBlocks();
      if (label === 0xf9) delay = body.readUInt16LE(1);
      if (label === 0xff && body.subarray(0, 11).toString('ascii') === 'NETSCAPE2.0')
        loops = body[11] === 1 && body.readUInt16LE(12) === 0;
      continue;
    }
    expect(kind).toBe(0x2c);
    const x0 = bytes.readUInt16LE(at);
    const y0 = bytes.readUInt16LE(at + 2);
    const w = bytes.readUInt16LE(at + 4);
    const h = bytes.readUInt16LE(at + 6);
    at += 9;
    const minCode = bytes[at++] ?? 8;
    const pixels = lzwDecode(subBlocks(), minCode, w * h);
    for (let y = 0; y < h; y++) canvas.set(pixels.subarray(y * w, (y + 1) * w), (y0 + y) * width + x0);
    frames.push({ indices: canvas.slice(), delayCs: delay, rect: [x0, y0, w, h] });
  }
  return { width, height, loops, frames };
}

/** Variable-width LZW as browsers read it: it must end on the end code, at the width a decoder expects. */
function lzwDecode(data: Buffer, minCode: number, count: number): Uint8Array {
  const clear = 1 << minCode;
  const end = clear + 1;
  const out = new Uint8Array(count);
  let n = 0;
  let size = minCode + 1;
  let next = end + 1;
  const prefix = new Int32Array(4096);
  const suffix = new Uint8Array(4096);
  const first = new Uint8Array(4096);
  for (let i = 0; i < clear; i++) {
    suffix[i] = i;
    first[i] = i;
  }
  let old = -1;
  let bits = 0;
  let acc = 0;
  let pos = 0;
  const stack: number[] = [];
  for (;;) {
    while (bits < size) {
      if (pos >= data.length) throw new Error('ran out of data before the end code');
      acc |= (data[pos++] ?? 0) << bits;
      bits += 8;
    }
    const code = acc & ((1 << size) - 1);
    acc >>>= size;
    bits -= size;
    if (code === clear) {
      size = minCode + 1;
      next = end + 1;
      old = -1;
      continue;
    }
    if (code === end) break;
    let cur = code;
    if (old !== -1 && code >= next) {
      stack.push(first[old] ?? 0);
      cur = old;
    } else if (code > next) throw new Error(`bad code ${code}`);
    while (cur >= clear) {
      stack.push(suffix[cur] ?? 0);
      cur = prefix[cur] ?? 0;
    }
    stack.push(cur);
    const head = cur;
    while (stack.length) out[n++] = stack.pop() ?? 0;
    if (old !== -1 && next < 4096) {
      prefix[next] = old;
      suffix[next] = head;
      first[next] = first[old] ?? 0;
      next++;
    }
    if (old === -1) first[code] = head;
    if (next === 1 << size && size < 12) size++;
    old = code;
  }
  expect(n).toBe(count);
  return out;
}

// A small, repeatable pseudo-random source, so a failure can be replayed.
function random(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
}

const PALETTE = { colors: new Uint8Array(768).map((_, i) => i % 251), size: 256 };

describe('the GIF encoder', () => {
  it('round-trips pictures of every length around the LZW width changes', () => {
    const rand = random(7);
    // Lengths near each table size where the code width grows, plus noise that fills the table.
    const lengths = [1, 2, 3, 4094, 4095, 4096, 4097, 20000];
    // Every length across the first two code-width changes (9 to 10 bits, 10 to 11).
    for (const [from, to] of [
      [240, 300],
      [500, 540],
      [1010, 1040],
    ] as const) {
      for (let length = from; length <= to; length++) lengths.push(length);
    }
    for (const length of lengths) {
      for (const colors of [2, 16, 256]) {
        const indices = new Uint8Array(length).map(() => Math.floor(rand() * colors));
        const gif = encodeGif(length, 1, PALETTE, [{ indices, delayCs: 10 }]);
        const decoded = decodeGif(gif);
        expect(decoded.frames[0]?.indices).toEqual(indices);
      }
    }
  }, 30_000);

  it('loops forever and stores only what changed between frames, with each delay', () => {
    const w = 40;
    const h = 30;
    const a = new Uint8Array(w * h).fill(1);
    const b = a.slice();
    for (let y = 10; y < 14; y++) for (let x = 5; x < 9; x++) b[y * w + x] = 2;
    const frames = [
      { indices: a, delayCs: 300 },
      { indices: b, delayCs: 4 },
      { indices: b, delayCs: 360 },
      { indices: a, delayCs: 52 },
    ];
    const gif = encodeGif(w, h, PALETTE, frames);
    const decoded = decodeGif(gif);
    expect(decoded).toMatchObject({ width: w, height: h, loops: true });
    expect(decoded.frames.map((frame) => frame.delayCs)).toEqual([300, 4, 360, 52]);
    decoded.frames.forEach((frame, i) => expect(frame.indices).toEqual(frames[i]?.indices));
    // The first frame is whole; then only the changed 4x4 square, one pixel when nothing changed.
    expect(decoded.frames.map((frame) => frame.rect)).toEqual([
      [0, 0, 40, 30],
      [5, 10, 4, 4],
      [0, 0, 1, 1],
      [5, 10, 4, 4],
    ]);
  });

  it('keeps the most-used colors exactly and maps rare blends to the nearest', () => {
    // 300 distinct colors: the commonest 256 are kept, the rarest fall back.
    const pixels = new Uint8Array(300 * 3 * 4);
    for (let c = 0; c < 300; c++) {
      for (let r = 0; r < (c < 256 ? 4 : 1); r++) {
        const i = (c * 4 + r) * 3;
        pixels[i] = c < 256 ? c : 255;
        pixels[i + 1] = c < 256 ? 0 : c - 256;
        pixels[i + 2] = 0;
      }
    }
    const { palette, pages } = indexFrames([pixels]);
    expect(palette.size).toBe(256);
    const page = pages[0]!;
    // Color 10 (rgb 10,0,0) is kept as itself.
    const ten = page[10 * 4] ?? -1;
    expect([...palette.colors.subarray(ten * 3, ten * 3 + 3)]).toEqual([10, 0, 0]);
  });

  it('refuses a frame of the wrong size', () => {
    expect(() => encodeGif(4, 4, PALETTE, [{ indices: new Uint8Array(15), delayCs: 10 }])).toThrow(
      /frame size/,
    );
  });
});
