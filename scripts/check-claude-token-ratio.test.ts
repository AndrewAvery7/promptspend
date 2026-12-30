import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { characterMix, estimateTokens } from '../packages/core/src/tokenize/estimate';
import type { PricingCatalog } from '../src/lib/pricing/types';
import {
  CHINESE_TOGETHER,
  CODE_TOGETHER,
  isOff,
  JAPANESE_TOGETHER,
  KOREAN_TOGETHER,
  MODELS,
  ORDINARY_TOGETHER,
  PROSE_TOGETHER,
  ratiosOf,
  run,
  safeMessage,
  TITLE,
  type Row,
} from './check-claude-token-ratio';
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
    // Every text, plus the letter that measures the message wrapper, on each model.
    expect(fetch).toHaveBeenCalledTimes(MODELS.length * (TOKEN_SAMPLES.length + 1));
    expect(filed).toHaveLength(1);
    expect(filed[0]!.items).toEqual([]);
    const prose = (outcome as Row[])[0]!;
    // The wrapper is taken off, so the count is the text alone.
    expect(prose.counted).toBe(Math.round(prose.estimated * 1.04));
    expect(summary).toContain('| ok |');
    expect(summary).not.toContain('**off**');
  });

  it('adds up each group of texts and judges the four totals, never a single text', async () => {
    const { outcome, filed } = await check(counter(() => 1));
    const rows = (outcome as Row[]).filter((row) => row.model === MODELS[0].id);
    const own = rows.slice(0, TOKEN_SAMPLES.length);
    const counted = (...pools: (typeof TOKEN_SAMPLES)[number]['pool'][]) =>
      own
        .filter((_row, at) => pools.includes(TOKEN_SAMPLES[at]!.pool))
        .reduce((sum, row) => sum + row.counted, 0);
    const total = (name: string) => rows.find((row) => row.sample === name)!;
    expect(total(PROSE_TOGETHER).counted).toBe(counted('prose'));
    expect(total(CODE_TOGETHER).counted).toBe(counted('code'));
    expect(total(ORDINARY_TOGETHER).counted).toBe(counted('prose', 'code'));
    expect(total(CHINESE_TOGETHER).counted).toBe(counted('chinese'));
    expect(total(JAPANESE_TOGETHER).counted).toBe(counted('japanese'));
    expect(total(KOREAN_TOGETHER).counted).toBe(counted('korean'));
    // The hold-out texts test the rule that reads a text; they are in no total.
    expect(total('Every text together').counted).toBe(
      own.reduce((sum, row) => sum + row.counted, 0) - counted('holdout'),
    );
    expect(own.every((row) => row.judges === null)).toBe(true);
    expect(rows.slice(TOKEN_SAMPLES.length).map((row) => row.judges)).toEqual([
      'proseCharsPerToken',
      'codeCharsPerToken',
      // The mix is what the middle figure stands for; it is shown, not judged.
      null,
      'cjkCharsPerToken',
      'japaneseCharsPerToken',
      // Korean has no figure of its own to judge, and neither has everything together.
      null,
      null,
    ]);
    expect(filed[0]!.items).toEqual([]);
  });

  it('files only the ratio that is off, with its size and direction', async () => {
    const newer = MODELS[1].id;
    const code = TOKEN_SAMPLES.filter((sample) => sample.pool === 'code').map((sample) => sample.text);
    const { filed, summary } = await check(
      counter((model, text) => (model === newer && code.includes(text) ? 1.25 : 1)),
    );
    expect(filed[0]!.title).toBe(TITLE);
    expect(filed[0]!.items.map((item) => item.key)).toEqual(['4.7 and later:codeCharsPerToken']);
    // A quarter more tokens than estimated: the estimate is a fifth too low.
    expect(filed[0]!.items[0]!.line).toContain(CODE_TOGETHER);
    expect(filed[0]!.items[0]!.line).toContain('| -20.0% | **off** |');
    expect(summary).toContain('**off**');
  });

  it('notices a gap in either direction, and ignores the texts that belong to neither total', async () => {
    // Four judged ratios on each of the two models.
    expect((await check(counter(() => 0.9))).filed[0]!.items).toHaveLength(8);
    expect((await check(counter(() => 1.1))).filed[0]!.items).toHaveLength(8);
    const neither = TOKEN_SAMPLES.filter(
      (sample) => sample.pool === null || sample.pool === 'korean' || sample.pool === 'holdout',
    ).map((sample) => sample.text);
    expect(neither.length).toBeGreaterThan(0);
    const { filed } = await check(counter((_model, text) => (neither.includes(text) ? 2 : 1)));
    expect(filed[0]!.items).toEqual([]);
  });

  it('judges plain English and code each on its own, so a mix that agrees hides neither', async () => {
    // Plain English well under the estimate and code well over: together they can cancel.
    const prose = TOKEN_SAMPLES.filter((sample) => sample.pool === 'prose').map((sample) => sample.text);
    const code = TOKEN_SAMPLES.filter((sample) => sample.pool === 'code').map((sample) => sample.text);
    const skew = (text: string) => (prose.includes(text) ? 0.8 : code.includes(text) ? 1.15 : 1);
    const { outcome, filed } = await check(counter((_model, text) => skew(text)));
    expect(filed[0]!.items.map((item) => item.key)).toEqual([
      '4.6 and earlier:proseCharsPerToken',
      '4.6 and earlier:codeCharsPerToken',
      '4.7 and later:proseCharsPerToken',
      '4.7 and later:codeCharsPerToken',
    ]);
    const mix = (outcome as Row[]).filter((row) => row.sample === ORDINARY_TOGETHER);
    expect(mix.map((row) => row.judges)).toEqual([null, null]);
  });

  it('finds every published figure within the limit on the counts of 2026-12-30', async () => {
    // What Anthropic answered that day, older model then newer, in the order of the texts.
    const fetch = vi.fn(async (_url: unknown, init?: { body?: unknown }) => {
      const { model, messages } = JSON.parse(String(init?.body)) as {
        model: string;
        messages: { content: string }[];
      };
      const text = messages[0]!.content;
      const at = TOKEN_SAMPLES.findIndex((sample) => sample.text === text);
      const tokens = text === 'a' ? 1 : COUNTED_2026_12_30[at]![model === MODELS[0].id ? 0 : 1]!;
      return Response.json({ input_tokens: tokens + WRAPPER });
    });
    const { outcome, filed } = await check(fetch);
    expect(filed[0]!.items).toEqual([]);
    const rows = outcome as Row[];
    expect(rows.filter((row) => row.judges !== null)).toHaveLength(8);
    expect(rows.some(isOff)).toBe(false);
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

/** Tokens counted on 2026-12-30: [4.6 and earlier, 4.7 and later], one pair per text, in order. */
const COUNTED_2026_12_30: readonly (readonly [number, number])[] = [
  [575, 764],
  [726, 967],
  [792, 791],
  [409, 485],
  [465, 653],
  [554, 731],
  [731, 983],
  [971, 1181],
  [760, 1013],
  [524, 627],
  [554, 553],
  [578, 577],
  [1174, 1173],
  [621, 620],
  [586, 656],
  [584, 583],
  [521, 521],
  [499, 498],
  [498, 497],
  [365, 426],
  [577, 576],
  [590, 589],
  [316, 416],
  [274, 396],
  [701, 877],
  [465, 636],
  [667, 794],
  [406, 510],
  [348, 448],
  [369, 472],
];

/** The first 12 characters of each text's SHA-256. */
const PRINTS: Record<string, string> = {
  prose: '22ee105a7255',
  code: '0f3ccbf16c82',
  chinese: '7c709590f0ce',
  json: '17e25baaf7fb',
  'prose-technical': 'f9c2861f455b',
  'prose-conversation': 'd041aade1f0b',
  'code-go-shell': 'd188127cb511',
  'code-web-java': 'c9b9a5c7f510',
  'json-compact': 'a5c094393893',
  'json-config': '709128cc9d05',
  'chinese-news': '5daff6484429',
  'chinese-conversation': 'f7f4620e55c7',
  'chinese-long': '14f9ab223c1c',
  'chinese-traditional': '073c51e188ac',
  'chinese-technical': '41005e49e5fa',
  japanese: '8c6e4f950df9',
  'japanese-kana': 'eb9015ee80a2',
  'japanese-kanji': '425c44e34170',
  'japanese-katakana': '9f44f45406fa',
  'japanese-technical': '7c2c2a9b5c8f',
  korean: '564e1ac596f0',
  'korean-news': '5e15fa4864e5',
  'holdout-essay': '5d7b7bc1172b',
  'holdout-email': '273b41df56a2',
  'holdout-rust': '87167f885419',
  'holdout-csharp': '2c7ab6613d8e',
  'holdout-json': '538b5d224bb7',
  'holdout-prompt-code': '4115d9a372ce',
  'holdout-prompt-json': '077f4dbe9c3c',
  'holdout-docs': 'e44aeed0c58d',
};

describe('what the catalog says about its own Claude ratios', () => {
  it('names in its note every figure it uses, and uses one Chinese and one Japanese figure for both groups', () => {
    const [older, newer] = MODELS.map(({ id }) => ratiosOf(catalog, id));
    for (const spec of [older!, newer!]) {
      expect(spec.note).toContain(`${spec.charsPerToken} is a middle figure for mixed text`);
      expect(spec.note).toContain(`plain English ${spec.proseCharsPerToken!.toFixed(2)}`);
      expect(spec.note).toContain(`code and JSON ${spec.codeCharsPerToken}`);
      expect(spec.note).toContain(`Chinese ${spec.cjkCharsPerToken}`);
      expect(spec.note).toContain(`Japanese ${spec.japaneseCharsPerToken}`);
    }
    expect(older!.japaneseCharsPerToken).toBe(newer!.japaneseCharsPerToken);
    // Measured on 2026-12-30: Chinese counts the same on both tokenizers.
    expect(older!.cjkCharsPerToken).toBe(newer!.cjkCharsPerToken);
    // Every Claude model carries one of the two, so none is left on an old figure.
    const claude = catalog.models.filter((model) => model.providerId === 'anthropic');
    const used = new Set(claude.map((model) => JSON.stringify(model.tokenizer)));
    expect([...used].sort()).toEqual([JSON.stringify(older), JSON.stringify(newer)].sort());
  });
});

describe('the fixed texts', () => {
  it('are the ones every earlier month counted', () => {
    const print = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 12);
    expect(Object.fromEntries(TOKEN_SAMPLES.map(({ id, text }) => [id, print(text)]))).toEqual(PRINTS);
  });

  it('test one ratio each: no Chinese in the ordinary texts, nothing else in the Chinese', () => {
    for (const { text, pool } of TOKEN_SAMPLES) {
      const { cjk, other, kana = 0 } = characterMix(text);
      if (pool === 'chinese') expect([other, kana]).toEqual([0, 0]);
      if (pool === 'prose' || pool === 'code' || pool === 'korean' || pool === 'holdout') expect(cjk).toBe(0);
      if (pool === 'korean') expect(text).toMatch(/[\uac00-\ud7af]/);
      // All Japanese, and by a wide margin over the share of kana that decides it.
      if (pool === 'japanese') expect([other, kana > cjk * 0.25]).toEqual([0, true]);
      // A text in no group really is a mixture, or it would belong in one.
      if (pool === null) expect(Math.min(cjk, other)).toBeGreaterThan(0);
      // Long enough that one token more or less is well under 1%.
      expect(text.length).toBeGreaterThan(500);
    }
  });

  it('give each total several texts of different kinds, so no figure rests on one', () => {
    const names = (pool: 'prose' | 'code' | 'chinese' | 'japanese' | 'holdout') =>
      TOKEN_SAMPLES.filter((sample) => sample.pool === pool).map((sample) => sample.id);
    expect(names('chinese').length).toBeGreaterThanOrEqual(5);
    expect(names('japanese').length).toBeGreaterThanOrEqual(4);
    for (const kind of ['prose', 'code', 'json']) {
      expect(names(kind === 'prose' ? 'prose' : 'code').filter((id) => id.startsWith(kind))).toHaveLength(3);
    }
    // Simplified and Traditional are different characters for the same words.
    const text = (id: string) => TOKEN_SAMPLES.find((sample) => sample.id === id)!.text;
    expect(text('chinese-traditional')).toMatch(/[\u98b1\u9ebc\u9019\u500b]/);
    expect(text('chinese-news')).not.toMatch(/[\u98b1\u9ebc\u9019\u500b]/);
  });
});
