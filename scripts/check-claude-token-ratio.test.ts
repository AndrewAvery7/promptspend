import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { characterMix, estimateTokens } from '../packages/core/src/tokenize/estimate';
import type { PricingCatalog } from '../src/lib/pricing/types';
import { MODELS, ratiosOf, run, safeMessage, TITLE, type Row } from './check-claude-token-ratio';
import { TOKEN_SAMPLES } from './lib/claude-token-samples';
import type { RollingIssue } from './lib/rolling-issue';

const catalog = JSON.parse(
  readFileSync(resolve(__dirname, '../public/data/pricing.json'), 'utf8'),
) as PricingCatalog;

const KEY = 'test-key-not-real';
const WRAPPER = 7;

/** Anthropic's counter, answering the calculator's own estimate times `skew`. */
function counter(skew: (model: string, text: string) => number) {
  return vi.fn(async (_url: unknown, init?: { body?: unknown }) => {
    const { model, messages } = JSON.parse(String(init?.body)) as {
      model: string;
      messages: { content: string }[];
    };
    const text = messages[0]!.content;
    const tokens =
      text === 'a' ? 1 : Math.round(estimateTokens(text, ratiosOf(catalog, model)) * skew(model, text));
    return Response.json({ input_tokens: tokens + WRAPPER });
  });
}

async function check(answer: unknown, key: string | undefined = KEY) {
  const filed: RollingIssue[] = [];
  let summary = '';
  const result = run({
    key,
    catalog: async () => catalog,
    today: '2026-12-30',
    file: (issue) => filed.push(issue),
    summarize: async (markdown) => void (summary += markdown),
    fetch: answer as typeof fetch,
  });
  const outcome = await result.catch((cause: unknown) => cause);
  return { outcome, filed, summary };
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  // The suite runs in a pretend browser, where Anthropic's library refuses to hold a key.
  vi.stubGlobal('navigator', undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the Claude token ratio check', () => {
  it('has nothing to file when both models are inside the tolerance, so an open issue closes', async () => {
    const fetch = counter(() => 1.04);
    const { outcome, filed, summary } = await check(fetch);
    // Four texts, plus the letter that measures the message wrapper, on each model.
    expect(fetch).toHaveBeenCalledTimes(MODELS.length * (TOKEN_SAMPLES.length + 1));
    expect(filed).toHaveLength(1);
    expect(filed[0]!.items).toEqual([]);
    const prose = (outcome as Row[])[0]!;
    // The wrapper is taken off, so the count is the text alone.
    expect(prose.counted).toBe(Math.round(prose.estimated * 1.04));
    expect(summary).toContain('| ok |');
    expect(summary).not.toContain('**off**');
  });

  it('files only the ratio that is off, with its size and direction', async () => {
    const newer = MODELS[1].id;
    const prose = TOKEN_SAMPLES[0]!.text;
    const { filed, summary } = await check(
      counter((model, text) => (model === newer && text === prose ? 1.25 : 1)),
    );
    expect(filed[0]!.title).toBe(TITLE);
    expect(filed[0]!.items.map((item) => item.key)).toEqual(['4.7 and later:charsPerToken']);
    // A quarter more tokens than estimated: the estimate is a fifth too low.
    expect(filed[0]!.items[0]!.line).toContain('| -20.0% | **off** |');
    expect(summary).toContain('**off**');
  });

  it('notices a gap in either direction, and never judges code or JSON', async () => {
    expect((await check(counter(() => 0.9))).filed[0]!.items).toHaveLength(4);
    const shownOnly = TOKEN_SAMPLES.filter((sample) => sample.judges === null).map((sample) => sample.text);
    const { filed } = await check(counter((_model, text) => (shownOnly.includes(text) ? 2 : 1)));
    expect(filed[0]!.items).toEqual([]);
  });

  it.each([undefined, ''])('says it was skipped without a key (%j) and asks nobody', async (key) => {
    const fetch = counter(() => 1);
    const filed = vi.fn();
    const summarize = vi.fn(async () => {});
    const outcome = await run({
      key,
      catalog: async () => catalog,
      today: '2026-12-30',
      file: filed,
      summarize,
      fetch: fetch as unknown as typeof globalThis.fetch,
    });
    expect(outcome).toBe('skipped');
    expect(fetch).not.toHaveBeenCalled();
    expect(filed).not.toHaveBeenCalled();
    expect(summarize).toHaveBeenCalledWith(expect.stringContaining('skipped, no key'));
  });

  it('fails when Anthropic answers with an error, and leaves the issue alone', async () => {
    const refused = async () =>
      Response.json(
        { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } },
        { status: 401 },
      );
    const { outcome, filed, summary } = await check(refused);
    expect(outcome).toBeInstanceOf(Error);
    expect((outcome as Error).message).toContain('401');
    expect((outcome as Error).message).not.toContain(KEY);
    expect(filed).toEqual([]);
    expect(summary).toBe('');
  });

  it('fails when an answer holds no count', async () => {
    const { outcome, filed } = await check(async () => Response.json({}));
    expect(outcome).toBeInstanceOf(Error);
    expect(filed).toEqual([]);
  });

  it('keeps the key out of an error that quotes it', () => {
    expect(safeMessage(new Error(`bad header ${KEY}`), KEY)).toBe('bad header [key]');
  });
});

describe('the fixed texts', () => {
  it('are the ones every earlier month counted', () => {
    const print = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 12);
    expect(Object.fromEntries(TOKEN_SAMPLES.map(({ id, text }) => [id, print(text)]))).toEqual({
      prose: '22ee105a7255',
      code: '0f3ccbf16c82',
      chinese: '7c709590f0ce',
      json: '17e25baaf7fb',
    });
  });

  it('test one ratio each: no Chinese in the English, nothing else in the Chinese', () => {
    for (const { text, judges } of TOKEN_SAMPLES) {
      const { cjk, other } = characterMix(text);
      expect(judges === 'cjkCharsPerToken' ? other : cjk).toBe(0);
      // Long enough that one token more or less is well under 1%.
      expect(text.length).toBeGreaterThan(500);
    }
  });
});
