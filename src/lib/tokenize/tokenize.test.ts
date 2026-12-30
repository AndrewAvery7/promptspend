import { describe, expect, it } from 'vitest';
import type { Model } from '@/lib/pricing/types';
import { O200K_GOLDEN } from '@promptspend/core/tokenize/golden';
import {
  characterMix,
  countTokens,
  estimateForModel,
  estimateFromMix,
  estimateTokens,
  textKind,
} from './index';

const base = {
  providerId: 'test',
  status: 'current' as const,
  contextWindow: 200_000,
  capabilities: { reasoning: false, vision: false },
  provenance: { source: 'vendor' as const, lastVerified: '2026-08-01' },
};

const GPT: Model = {
  ...base,
  id: 'gpt',
  displayName: 'GPT',
  pricing: { input: 1, output: 2 },
  tokenizer: { kind: 'tiktoken', encoding: 'o200k_base' },
};

const CLAUDE: Model = {
  ...base,
  id: 'claude',
  displayName: 'Claude',
  pricing: { input: 1, output: 2 },
  tokenizer: { kind: 'approx', charsPerToken: 3.6, cjkCharsPerToken: 1.5, note: 'ratio' },
};

describe('characterMix', () => {
  it('separates CJK characters from everything else', () => {
    expect(characterMix('hello')).toEqual({ cjk: 0, other: 5, code: 0 });
    expect(characterMix('你好')).toEqual({ cjk: 2, other: 0, code: 0 });
    expect(characterMix('hi 你好')).toEqual({ cjk: 2, other: 3, code: 0 });
  });
});

describe('estimateTokens', () => {
  it('lands near the four-characters-per-token rule for English prose', () => {
    const text = 'The quick brown fox jumps over the lazy dog and keeps on running.'; // 65 chars
    const tokens = estimateTokens(text);
    expect(tokens).toBeGreaterThan(12);
    expect(tokens).toBeLessThan(22);
  });

  it('charges CJK text far more per character — the trap this tool exposes', () => {
    const english = estimateTokens('aaaaaaaaaa');
    const chinese = estimateTokens('一一一一一一一一一一');
    expect(chinese).toBeGreaterThan(english * 2);
  });

  it('honors a family-specific ratio', () => {
    const dense = estimateTokens('a'.repeat(100), {
      kind: 'approx',
      charsPerToken: 2,
      cjkCharsPerToken: 1,
    });
    const sparse = estimateTokens('a'.repeat(100), {
      kind: 'approx',
      charsPerToken: 5,
      cjkCharsPerToken: 1,
    });
    expect(dense).toBe(50);
    expect(sparse).toBe(20);
  });

  describe('a family with a measured figure for Japanese', () => {
    const spec = { kind: 'approx', charsPerToken: 4, cjkCharsPerToken: 1, japaneseCharsPerToken: 2 } as const;

    it('uses it for every CJK character of a text that has kana, kanji included', () => {
      // Eleven characters with the full stop, six of them kana.
      expect(characterMix('今日は天気がいいです。')).toEqual({ cjk: 11, other: 0, kana: 6, code: 0 });
      expect(estimateTokens('東京都に住んでいます', spec)).toBe(5);
      // The Latin part of a mixed sentence keeps the ordinary ratio.
      expect(estimateTokens('abcdefgh東京都に住んでいます', spec)).toBe(7);
    });

    it('leaves Chinese on the Chinese figure, even with a stray kana in a long text', () => {
      expect(estimateTokens('我住在北京市朝阳区的公寓', spec)).toBe(12);
      // One kana among forty Chinese characters is a quotation, not Japanese.
      expect(estimateTokens('我住在北京市朝阳区的'.repeat(4) + 'の', spec)).toBe(41);
    });

    it('is ignored by a family that has none', () => {
      const plain = { kind: 'approx', charsPerToken: 4, cjkCharsPerToken: 1 } as const;
      expect(estimateTokens('東京都に住んでいます', plain)).toBe(10);
      // No tokenizer given at all: the fallback has no Japanese figure either.
      expect(estimateTokens('東京都に住んでいます')).toBe(estimateTokens('东京都东京都东京都东'));
    });
  });

  describe('a family with separate figures for plain text and for code', () => {
    const spec = {
      kind: 'approx',
      charsPerToken: 3,
      cjkCharsPerToken: 1,
      proseCharsPerToken: 4,
      codeCharsPerToken: 2,
    } as const;
    const plain = 'The quarterly review went well and the team agreed on three goals for the spring. '.repeat(
      2,
    );
    const code = [
      'export function total(items: Item[]): number {',
      '  let sum = 0;',
      '  for (const item of items) sum += item.price * item.count;',
      '  return sum',
      '}',
    ].join('\n');

    it('prices plain writing with the plain figure and says so', () => {
      const mix = characterMix(plain);
      expect(mix.code).toBe(0);
      expect(textKind(mix, spec)).toBe('plain');
      expect(estimateTokens(plain, spec)).toBe(Math.round(plain.length / 4));
    });

    it('prices code with the code figure, quiet lines inside it included', () => {
      const mix = characterMix(code);
      // `return sum` has no symbol in it, but sits between two lines that do.
      expect(mix.code).toBe(code.length);
      expect(textKind(mix, spec)).toBe('code');
      expect(estimateTokens(code, spec)).toBe(Math.round(code.length / 2));
    });

    it('prices a prompt with a code block part by part', () => {
      const prompt = `${plain}\n\n${code}`;
      const mix = characterMix(prompt);
      expect(textKind(mix, spec)).toBe('mixed');
      expect(mix.code).toBeGreaterThanOrEqual(code.length);
      expect(mix.code).toBeLessThanOrEqual(code.length + 2);
      const tokens = estimateTokens(prompt, spec);
      expect(tokens).toBeGreaterThan(Math.round(prompt.length / 4));
      expect(tokens).toBeLessThan(Math.round(prompt.length / 2));
    });

    it('does not take a list, a heading or a quoted sentence for code', () => {
      const notes = [
        '# Notes from Monday',
        '- Ship the invoice page before the end of the month.',
        '- Ask Dana whether the "late fee" wording is final.',
        '1. Call the supplier and confirm the delivery date (Thursday at the latest).',
      ].join('\n');
      expect(characterMix(notes).code).toBe(0);
    });

    it('falls back to the middle figure when the text is too short to tell', () => {
      expect(textKind(characterMix('const x = {};'), spec)).toBeNull();
      expect(estimateTokens('const x = {};', spec)).toBe(Math.round(13 / 3));
      expect(estimateTokens('Thanks, see you on Friday.', spec)).toBe(Math.round(26 / 3));
    });

    it('keeps the middle figure for Latin terms scattered through Chinese', () => {
      const text =
        '我们在周五之前把发票页面发布到生产环境然后通知所有客户'.repeat(4) +
        ' API SDK JSON HTTP OAuth '.repeat(4);
      const mix = characterMix(text);
      expect(mix.other).toBeGreaterThanOrEqual(80);
      expect(textKind(mix, spec)).toBeNull();
      expect(estimateTokens(text, spec)).toBe(Math.round(mix.other / 3 + mix.cjk));
    });

    it('leaves Korean and other scripts that were not measured on the middle figure', () => {
      const korean =
        '오늘 회의에서는 다음 분기 계획과 예산을 함께 검토하고 일정에 대해 이야기했습니다. '.repeat(3);
      const russian = 'Сегодня на встрече мы обсудили план на следующий квартал и бюджет проекта. '.repeat(3);
      for (const text of [korean, russian]) {
        expect(characterMix(text)).toEqual({ cjk: 0, other: text.length });
        expect(textKind(characterMix(text), spec)).toBeNull();
        expect(estimateTokens(text, spec)).toBe(Math.round(text.length / 3));
      }
    });

    it('uses the middle figure for a mix that was built from counts, not read', () => {
      expect(estimateFromMix({ cjk: 0, other: 1200 }, spec)).toBe(400);
    });

    it('is ignored by a family that has no such figures', () => {
      const one = { kind: 'approx', charsPerToken: 3, cjkCharsPerToken: 1 } as const;
      expect(textKind(characterMix(code), one)).toBeNull();
      expect(estimateTokens(code, one)).toBe(Math.round(code.length / 3));
      expect(estimateTokens(plain, one)).toBe(Math.round(plain.length / 3));
    });

    it('says next to the count what the text was read as', () => {
      const model = {
        ...base,
        id: 'c',
        displayName: 'C',
        pricing: { input: 1, output: 2 },
        tokenizer: { ...spec, note: 'Estimate — measured' },
      } as Model;
      expect(estimateForModel(code, model).note).toBe('Read as code. Estimate — measured');
      expect(estimateForModel(plain, model).note).toBe('Read as plain text. Estimate — measured');
      expect(estimateForModel('short', model).note).toBe('Estimate — measured');
    });
  });

  it('returns zero for empty text and never a fraction', () => {
    expect(estimateTokens('')).toBe(0);
    expect(Number.isInteger(estimateTokens('abc'))).toBe(true);
  });
});

describe('countTokens', () => {
  it('runs the real tokenizer for OpenAI-family models', async () => {
    const result = await countTokens('The quick brown fox jumps over the lazy dog.', GPT);
    expect(result.method).toBe('exact');
    expect(result.tokens).toBeGreaterThan(6);
    expect(result.tokens).toBeLessThan(15);
    expect(result.note).toMatch(/o200k_base/);
  });

  it('labels ratio-based families honestly rather than implying precision', async () => {
    const result = await countTokens('The quick brown fox jumps over the lazy dog.', CLAUDE);
    expect(result.method).toBe('estimate');
    expect(result.note).toBe('ratio');
  });

  it('agrees with the estimate within a sane margin on ordinary prose', async () => {
    const text = 'Estimating the cost of a language model feature before you build it is cheap insurance.';
    const exact = await countTokens(text, GPT);
    const approx = estimateTokens(text);
    const ratio = approx / exact.tokens;
    expect(ratio).toBeGreaterThan(0.6);
    expect(ratio).toBeLessThan(1.6);
  });

  it.each(O200K_GOLDEN)('counts the $name sample as the apps do', async ({ text, tokens }) => {
    expect(await countTokens(text, GPT)).toMatchObject({ tokens, method: 'exact' });
  });

  it('reports empty input as an exact zero', async () => {
    expect(await countTokens('', GPT)).toMatchObject({ tokens: 0, method: 'exact' });
  });
});

describe('estimateForModel', () => {
  it('is synchronous so typing never waits on a tokenizer download', () => {
    const result = estimateForModel('hello world', GPT);
    expect(result.method).toBe('estimate');
    expect(result.note).toMatch(/loading/);
  });
});
