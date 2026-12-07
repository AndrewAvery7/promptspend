/**
 * A small animated-GIF encoder for the build's own flat graphics (the Monday
 * "new on PromptSpend" rotation). No dependency: the pictures are a handful of
 * theme colors plus their antialiased blends, so one shared 256-color palette
 * and plain LZW are enough.
 *
 * Callers work in palette indices, not RGB: `indexFrames` maps a set of RGB
 * pages to one palette once, and every frame built from those pages (holds,
 * slide transitions) is a cheap crop-and-paste of index buffers. Each frame is
 * stored as the rectangle that changed since the one before (disposal "leave
 * in place"), which keeps a 1200x1500 rotation to a few megabytes.
 */

export interface IndexedFrame {
  /** One palette index per pixel, row by row. */
  indices: Uint8Array;
  /** How long the frame shows, in hundredths of a second (GIF's unit). */
  delayCs: number;
}

export interface Palette {
  /** Up to 256 colors, RGB. */
  colors: Uint8Array;
  size: number;
}

const key = (r: number, g: number, b: number) => (r << 16) | (g << 8) | b;

/**
 * One palette for several RGB pictures (3 bytes per pixel), and each picture
 * as palette indices. The 256 most-used colors are kept exactly; any rarer
 * color (an antialiasing blend) takes the nearest kept one.
 */
export function indexFrames(pages: readonly Uint8Array[]): { palette: Palette; pages: Uint8Array[] } {
  const counts = new Map<number, number>();
  for (const rgb of pages) {
    for (let i = 0; i < rgb.length; i += 3) {
      const k = key(rgb[i] ?? 0, rgb[i + 1] ?? 0, rgb[i + 2] ?? 0);
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
  }
  const kept = [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .slice(0, 256)
    .map(([k]) => k);
  const colors = new Uint8Array(256 * 3);
  kept.forEach((k, i) => {
    colors[i * 3] = (k >> 16) & 255;
    colors[i * 3 + 1] = (k >> 8) & 255;
    colors[i * 3 + 2] = k & 255;
  });
  const lookup = new Map<number, number>(kept.map((k, i) => [k, i]));
  const nearest = (k: number): number => {
    const r = (k >> 16) & 255;
    const g = (k >> 8) & 255;
    const b = k & 255;
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < kept.length; i++) {
      const dr = r - (colors[i * 3] ?? 0);
      const dg = g - (colors[i * 3 + 1] ?? 0);
      const db = b - (colors[i * 3 + 2] ?? 0);
      const d = dr * dr * 2 + dg * dg * 4 + db * db * 3;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  };
  for (const k of counts.keys()) if (!lookup.has(k)) lookup.set(k, nearest(k));
  const indexed = pages.map((rgb) => {
    const out = new Uint8Array(rgb.length / 3);
    for (let p = 0, i = 0; p < out.length; p++, i += 3) {
      out[p] = lookup.get(key(rgb[i] ?? 0, rgb[i + 1] ?? 0, rgb[i + 2] ?? 0)) ?? 0;
    }
    return out;
  });
  return { palette: { colors, size: Math.max(2, kept.length) }, pages: indexed };
}

class ByteWriter {
  private chunks: Uint8Array[] = [];
  private buf = new Uint8Array(1 << 16);
  private at = 0;
  byte(b: number): void {
    if (this.at === this.buf.length) this.flush();
    this.buf[this.at++] = b & 255;
  }
  word(w: number): void {
    this.byte(w & 255);
    this.byte((w >> 8) & 255);
  }
  bytes(list: ArrayLike<number>): void {
    for (let i = 0; i < list.length; i++) this.byte(list[i] ?? 0);
  }
  private flush(): void {
    this.chunks.push(this.buf.slice(0, this.at));
    this.at = 0;
  }
  result(): Buffer {
    this.flush();
    return Buffer.concat(this.chunks);
  }
}

/** GIF's variable-length LZW, 8-bit pixels, written as 255-byte sub-blocks. */
function lzw(out: ByteWriter, pixels: Uint8Array): void {
  const minCode = 8;
  const clear = 1 << minCode;
  const end = clear + 1;
  out.byte(minCode);

  const block = new Uint8Array(255);
  let blockLen = 0;
  let acc = 0;
  let accBits = 0;
  let codeSize = minCode + 1;
  const emit = (code: number) => {
    acc |= code << accBits;
    accBits += codeSize;
    while (accBits >= 8) {
      block[blockLen++] = acc & 255;
      acc >>>= 8;
      accBits -= 8;
      if (blockLen === 255) {
        out.byte(255);
        out.bytes(block);
        blockLen = 0;
      }
    }
  };

  // Open-addressing table: (prefix << 8 | next) -> code.
  const SIZE = 1 << 14;
  const keys = new Int32Array(SIZE);
  const codes = new Int16Array(SIZE);
  let next = end + 1;
  const reset = () => {
    keys.fill(-1);
    next = end + 1;
    codeSize = minCode + 1;
  };
  reset();
  emit(clear);
  if (pixels.length === 0) {
    emit(end);
  } else {
    let prefix = pixels[0] ?? 0;
    for (let i = 1; i < pixels.length; i++) {
      const c = pixels[i] ?? 0;
      const k = (prefix << 8) | c;
      let h = ((k * 2654435761) >>> 18) & (SIZE - 1);
      while (keys[h] !== -1 && keys[h] !== k) h = (h + 1) & (SIZE - 1);
      if (keys[h] === k) {
        prefix = codes[h] ?? 0;
        continue;
      }
      emit(prefix);
      if (next < 4096) {
        keys[h] = k;
        codes[h] = next++;
        if (next > 1 << codeSize && codeSize < 12) codeSize++;
      } else {
        emit(clear);
        reset();
      }
      prefix = c;
    }
    emit(prefix);
    // A decoder counts this last code as if it made an entry too, so the end
    // code may need the next width (decoders that rely on it read garbage otherwise).
    if (++next > 1 << codeSize && codeSize < 12) codeSize++;
    emit(end);
  }
  if (accBits > 0) {
    block[blockLen++] = acc & 255;
    if (blockLen === 255) {
      out.byte(255);
      out.bytes(block);
      blockLen = 0;
    }
  }
  if (blockLen > 0) {
    out.byte(blockLen);
    out.bytes(block.subarray(0, blockLen));
  }
  out.byte(0);
}

/** An endlessly looping GIF. Each frame after the first stores only what changed. */
export function encodeGif(
  width: number,
  height: number,
  palette: Palette,
  frames: readonly IndexedFrame[],
): Buffer {
  if (frames.length === 0) throw new Error('a GIF needs at least one frame');
  const out = new ByteWriter();
  out.bytes([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]); // GIF89a
  out.word(width);
  out.word(height);
  out.byte(0xf7); // global color table, 8 bits, 256 entries
  out.byte(0); // background color index
  out.byte(0); // pixel aspect ratio
  out.bytes(palette.colors);
  // NETSCAPE2.0: loop forever.
  out.bytes([0x21, 0xff, 0x0b, ...Buffer.from('NETSCAPE2.0', 'ascii'), 0x03, 0x01, 0x00, 0x00, 0x00]);

  let prev: Uint8Array | null = null;
  for (const frame of frames) {
    if (frame.indices.length !== width * height) throw new Error('frame size does not match the GIF');
    let x0 = 0;
    let y0 = 0;
    let x1 = width - 1;
    let y1 = height - 1;
    if (prev) {
      x0 = width;
      y0 = height;
      x1 = -1;
      y1 = -1;
      for (let y = 0; y < height; y++) {
        const row = y * width;
        for (let x = 0; x < width; x++) {
          if (frame.indices[row + x] !== prev[row + x]) {
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            y1 = y;
          }
        }
      }
      if (x1 < 0) {
        // Nothing changed: one pixel keeps the frame (and its delay) in the file.
        x0 = x1 = y0 = y1 = 0;
      }
    }
    const w = x1 - x0 + 1;
    const h = y1 - y0 + 1;
    const sub = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      sub.set(frame.indices.subarray((y0 + y) * width + x0, (y0 + y) * width + x0 + w), y * w);
    }
    // Graphic control extension: leave the frame in place, then the delay.
    out.bytes([0x21, 0xf9, 0x04, 0x04]);
    out.word(Math.max(2, Math.round(frame.delayCs)));
    out.bytes([0x00, 0x00]);
    out.byte(0x2c);
    out.word(x0);
    out.word(y0);
    out.word(w);
    out.word(h);
    out.byte(0); // no local color table, not interlaced
    lzw(out, sub);
    prev = frame.indices;
  }
  out.byte(0x3b);
  return out.result();
}
