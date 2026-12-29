import { Tiktoken } from 'js-tiktoken/lite';
import o200k from 'js-tiktoken/ranks/o200k_base';
import { describe, expect, it } from 'vitest';
import { createExactCounter } from './exact';
import { O200K_GOLDEN } from './golden';

const counter = createExactCounter(o200k, 1_000);
const port = new Tiktoken(o200k);
const count = async (text: string) => (await counter).count(text, { limitMs: Infinity });

/** The same "random" text on every run. */
function mixed(seed: number, length: number, alphabet: string): string {
  const letters = [...alphabet];
  let out = '';
  for (let at = 0; at < length; at += 1) {
    seed = (seed * 48_271) % 2_147_483_647;
    out += letters[seed % letters.length];
  }
  return out;
}

describe('exact o200k_base counts', () => {
  it.each(O200K_GOLDEN)('counts the $name sample', async ({ text, tokens }) => {
    expect(await count(text)).toBe(tokens);
    expect(port.encode(text, [], []).length).toBe(tokens);
  });

  it('agrees with the js-tiktoken port on 200 mixed texts', async () => {
    const alphabet = 'abcdefgABC   \n\t.,;:()[]{}"\'0123456789éüß漢字カナ한글😀_-/<|>';
    for (let seed = 1; seed <= 200; seed += 1) {
      const text = mixed(seed, 150, alphabet);
      expect(await count(text), JSON.stringify(text)).toBe(port.encode(text, [], []).length);
    }
  });

  it('counts nothing as nothing, special tokens as text, and half a character without failing', async () => {
    expect(await count('')).toBe(0);
    expect(await count('<|endoftext|>')).toBe(port.encode('<|endoftext|>', [], []).length);
    expect(await count('\ud800')).toBe(port.encode('\ud800', [], []).length);
  });

  it('counts 100,000 letters without a space, which the port cannot do in reasonable time', async () => {
    expect(await count('a'.repeat(100_000))).toBe(100_000 / 8);
  });

  it('gives up at the time limit and when it is stopped', async () => {
    const long = mixed(7, 50_000, 'ACGT');
    expect(await (await counter).count(long, { limitMs: 0, sliceMs: 0 })).toBeNull();
    const stop = new AbortController();
    const counting = (await counter).count(long, { limitMs: Infinity, sliceMs: 0, signal: stop.signal });
    stop.abort();
    expect(await counting).toBeNull();
  });

  it('refuses a list that gives a known text another count', async () => {
    const [first, ...rest] = o200k.bpe_ranks.split('\n');
    const damaged = [first!.split(' ').slice(0, 5_000).join(' '), ...rest].join('\n');
    await expect(createExactCounter({ ...o200k, bpe_ranks: damaged }, 1_000)).rejects.toThrow('sample');
  });
});
