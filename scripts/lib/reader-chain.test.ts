import { describe, expect, it } from 'vitest';
import type { Model } from '../../src/lib/pricing/types';
import { claudeTokens, costOf, deepseekTokens, readerChain, type Reader } from './reader-chain';

const TOKENS = { inputTokens: 1000, cachedInputTokens: 400, cacheWriteTokens: 0, outputTokens: 50 };

/** Fails for the first `failures` pages, then reads. */
function reader(label: string, failures: number, message = 'DeepSeek responded 503') {
  const seen: string[] = [];
  const self: Reader = {
    label,
    async read(url, _rows, _text, used) {
      seen.push(url);
      if (seen.length <= failures) throw new Error(message);
      used(TOKENS);
      return { models: [] };
    },
  };
  return { self, seen };
}

describe('the vendor-page readers', () => {
  it('reads the page with the backup when the first reader is down', async () => {
    const first = reader('deepseek/flash', 99);
    const second = reader('anthropic/opus', 0);
    const chain = readerChain([first.self, second.self]);
    expect((await chain.read('a', [], '')).reader).toBe('anthropic/opus');
  });

  it('sets a reader aside after two failures running, not after one', async () => {
    const first = reader('deepseek/flash', 99);
    const second = reader('anthropic/opus', 0);
    const warnings: string[] = [];
    const chain = readerChain([first.self, second.self], { warn: (message) => warnings.push(message) });
    for (const page of ['a', 'b', 'c', 'd']) await chain.read(page, [], '');
    expect(first.seen).toEqual(['a', 'b']);
    expect(second.seen).toEqual(['a', 'b', 'c', 'd']);
    expect(warnings.filter((message) => message.startsWith('::warning::'))).toHaveLength(1);
  });

  it('goes back to the first reader after a single bad page', async () => {
    const first = reader('deepseek/flash', 1);
    const second = reader('anthropic/opus', 0);
    const chain = readerChain([first.self, second.self]);
    await chain.read('a', [], '');
    expect((await chain.read('b', [], '')).reader).toBe('deepseek/flash');
  });

  it('sets a refused key aside at once', async () => {
    const first = reader('deepseek/flash', 99, 'DeepSeek responded 401');
    const second = reader('anthropic/opus', 0);
    const chain = readerChain([first.self, second.self], { keyRejected: () => true });
    await chain.read('a', [], '');
    await chain.read('b', [], '');
    expect(first.seen).toEqual(['a']);
  });

  it('reports the failure when nobody could read the page, and still tries the next one', async () => {
    const only = reader('deepseek/flash', 3);
    const chain = readerChain([only.self]);
    for (const page of ['a', 'b', 'c']) await expect(chain.read(page, [], '')).rejects.toThrow('503');
    expect((await chain.read('d', [], '')).reader).toBe('deepseek/flash');
  });

  it('adds up tokens, cached tokens and cost per reader', async () => {
    const chain = readerChain([reader('deepseek/flash', 1).self, reader('anthropic/opus', 0).self]);
    for (const page of ['a', 'b', 'c']) await chain.read(page, [], '');
    const models = [
      { id: 'deepseek-flash', pricing: { input: 1, cachedInput: 0.1, output: 2 } },
    ] as unknown as Model[];
    expect(chain.usage(models)).toEqual([
      {
        reader: 'deepseek/flash',
        calls: 2,
        failures: 1,
        inputTokens: 2000,
        cachedInputTokens: 800,
        cacheWriteTokens: 0,
        outputTokens: 100,
        // 1200 fresh at $1, 800 cached at $0.10, 100 out at $2, per million.
        costUsd: 0.00148,
      },
      expect.objectContaining({ reader: 'anthropic/opus', calls: 1, costUsd: null }),
    ]);
  });
});

describe('token counts', () => {
  it('counts the cached part of a Claude prompt inside the total', () => {
    const tokens = claudeTokens({
      input_tokens: 100,
      output_tokens: 10,
      cache_read_input_tokens: 900,
      cache_creation_input_tokens: null,
    });
    expect(tokens).toEqual({
      inputTokens: 1000,
      cachedInputTokens: 900,
      cacheWriteTokens: 0,
      outputTokens: 10,
    });
  });

  it('charges a cache write at its own rate', () => {
    const models = [{ id: 'opus', pricing: { input: 4, cacheWrite: 5, output: 20 } }] as unknown as Model[];
    const tokens = { inputTokens: 1e6, cachedInputTokens: 0, cacheWriteTokens: 1e6, outputTokens: 0 };
    expect(costOf('anthropic/opus', tokens, models)).toBe(5);
  });

  it('reads DeepSeek’s own names, and survives a reply without them', () => {
    expect(
      deepseekTokens({ usage: { prompt_tokens: 500, prompt_cache_hit_tokens: 128, completion_tokens: 9 } }),
    ).toEqual({ inputTokens: 500, cachedInputTokens: 128, cacheWriteTokens: 0, outputTokens: 9 });
    expect(deepseekTokens({}).inputTokens).toBe(0);
  });
});
