import { beforeAll, describe, expect, it } from 'vitest';
import { Tiktoken } from 'js-tiktoken/lite';
import o200k from 'js-tiktoken/ranks/o200k_base';
import { createEncoder, type TokenEncoder } from './bpe';

/** The shapes that froze the page, or crashed the count, before this file existed. */
const row = (cells: number): string => `|${' value |'.repeat(cells)}\n`;
const dna = (length: number): string => {
  let seed = 7;
  return Array.from({ length }, () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return 'ACGT'[Math.floor(seed / 65536) % 4];
  }).join('');
};
const chinese = (length: number): string =>
  '我们正在比较不同模型处理同一段文字所需要的费用而且这段文字没有任何标点符号'
    .repeat(length / 30)
    .slice(0, length);

const SHAPES: Record<string, (size: number) => string> = {
  'a wide table': (size) => row(12).repeat(6) + `|${'-'.repeat(size)}|\n` + `|${' '.repeat(size)}|\n`,
  'one letter repeated': (size) => 'a'.repeat(size),
  'DNA letters': dna,
  'Chinese without punctuation': chinese,
};

describe('createEncoder', () => {
  let ours: TokenEncoder;
  let library: Tiktoken;
  beforeAll(() => {
    ours = createEncoder(o200k);
    library = new Tiktoken(o200k);
  }, 60_000);

  const expected = (text: string): number => library.encode(text, [], []).length;

  it.each([
    'The quick brown fox jumps over the lazy dog.',
    "It's 2026, and we'll ship v1.2.3 -- for $1,234.56!",
    'function add(a, b) {\n\treturn a + b;\n}\n\n\n  // done   \n',
    'naïve café — “quoted” … 😀👩‍👩‍👧 مرحبا بالعالم Привет, мир',
    '你好，世界。これはテストです。한국어 문장입니다.',
    'aGVsbG8gd29ybGQgdGhpcyBpcyBiYXNlNjQgdGV4dA==',
    ' ',
    '\n\n\n',
    '\ud800 a lone surrogate',
    '\u0000\u0001\u007f',
  ])('counts %j as the published tokenizer does', (text) => {
    expect(ours.count(text)).toBe(expected(text));
  });

  it.each(Object.entries(SHAPES))('counts %s as the published tokenizer does', (_, make) => {
    for (const size of [2, 3, 17, 300]) expect(ours.count(make(size))).toBe(expected(make(size)));
  });

  // The library needs up to a minute for the first of these, and each doubling
  // takes it four times as long. The limit is wide because CI machines are slow.
  it.each(Object.entries(SHAPES))(
    'stays quick on a full-size paste of %s',
    (_, make) => {
      expect(ours.count(make(90_000))).toBeGreaterThan(1_000);
    },
    15_000,
  );

  it('counts a marker such as <|endoftext|> as the plain text it is', () => {
    const text = 'before <|endoftext|> after';
    expect(ours.count(text)).toBe(expected(text));
    expect(ours.count('<|endoftext|>')).toBeGreaterThan(1);
  });
});
