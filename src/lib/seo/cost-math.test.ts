/**
 * Every answer in the published test set, worked out again.
 *
 * The file was written by a separate program. Here each bill is worked out two
 * more ways: in whole numbers straight from the price card (below), and by the
 * engine behind the calculator wherever it covers the case. A test set with a
 * wrong answer in it is worse than none, so all of them must agree exactly.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { observedSessionCost } from '../../../packages/core/src/engine/observed-session-cost';
import { DATA_LICENSE } from '../license';
import type { Model } from '../pricing/types';
import { fillCostMath, type CostMathCase, type CostMathFile, type CostMathRates } from './cost-math';

const ROOT = resolve(__dirname, '../../..');
const file = JSON.parse(
  readFileSync(resolve(ROOT, 'public/data/cost-math-tests.json'), 'utf8'),
) as CostMathFile;

interface Counts {
  fresh: number;
  read: number;
  write: number;
  writeLong: number;
  output: number;
}

type Usage = Record<string, number> &
  Record<string, Record<string, number> & Record<string, Record<string, number>>>;

/** Each vendor's usage record, sorted into kinds of token that never overlap. */
function counts(vendor: string, raw: Record<string, unknown>): Counts {
  const usage = raw as Usage;
  const none = { write: 0, writeLong: 0 };
  switch (vendor) {
    case 'anthropic':
      return {
        fresh: usage.input_tokens!,
        read: usage.cache_read_input_tokens!,
        write: usage.cache_creation!.ephemeral_5m_input_tokens!,
        writeLong: usage.cache_creation!.ephemeral_1h_input_tokens!,
        output: usage.output_tokens!,
      };
    case 'openai': {
      const details = usage.input_tokens_details!;
      const written = details.cache_write_tokens_details!;
      return {
        fresh: usage.input_tokens! - details.cached_tokens! - details.cache_write_tokens!,
        read: details.cached_tokens!,
        write: written.ttl_30m_tokens!,
        writeLong: written.ttl_12h_tokens!,
        output: usage.output_tokens!,
      };
    }
    case 'google':
      return {
        ...none,
        fresh: usage.promptTokenCount! - usage.cachedContentTokenCount!,
        read: usage.cachedContentTokenCount!,
        output: usage.candidatesTokenCount! + usage.thoughtsTokenCount!,
      };
    case 'xai': {
      const read = usage.input_tokens_details!.cached_tokens!;
      return { ...none, fresh: usage.input_tokens! - read, read, output: usage.output_tokens! };
    }
    case 'deepseek':
      return {
        ...none,
        fresh: usage.prompt_cache_miss_tokens!,
        read: usage.prompt_cache_hit_tokens!,
        output: usage.completion_tokens!,
      };
    default:
      throw new Error(`no reader for ${vendor}`);
  }
}

const inputOf = (c: Counts): number => c.fresh + c.read + c.write + c.writeLong;

/** The rates one request pays, before any regional charge. */
function ratesFor(entry: CostMathCase, c: Counts): CostMathRates {
  const card = file.priceCards[entry.model]!;
  const limit = card.longPrompt;
  const long =
    limit !== undefined &&
    (limit.appliesAtThreshold ? inputOf(c) >= limit.thresholdTokens : inputOf(c) > limit.thresholdTokens);
  const rates =
    entry.tier === 'peak'
      ? card.peak
      : entry.tier === 'batch'
        ? long
          ? card.batchLongPrompt
          : card.batch
        : long
          ? limit
          : card.standard;
  if (!rates) throw new Error(`${entry.id}: no ${entry.tier} rates`);
  return rates;
}

/** Whole numbers only: millionths of a dollar per million tokens, times ten for the regional tenth. */
const units = (rate: number | undefined, id: string): bigint => {
  if (rate === undefined) throw new Error(`${id}: tokens with no rate`);
  const scaled = Math.round(rate * 1e6);
  expect(scaled / 1e6, id).toBe(rate);
  return BigInt(scaled);
};

/** The bill in units of 1e-13 dollars. */
function bill(entry: CostMathCase): bigint {
  const card = file.priceCards[entry.model]!;
  const times = entry.region ? BigInt(Math.round(card.regionalMultiplier! * 10)) : 10n;
  let total = 0n;
  for (const request of entry.requests) {
    const c = counts(entry.vendor, request);
    const rates = ratesFor(entry, c);
    const parts: [number, number | undefined][] = [
      [c.fresh, rates.input],
      [c.read, rates.cachedInput],
      [c.write, rates.cacheWrite],
      [c.writeLong, rates.cacheWriteLong],
      [c.output, rates.output],
    ];
    for (const [tokens, rate] of parts) {
      expect(tokens, entry.id).toBeGreaterThanOrEqual(0);
      if (tokens > 0) total += BigInt(tokens) * units(rate, entry.id) * times;
    }
  }
  return total;
}

/** "0.01515" in units of 1e-13 dollars. */
function exact(usd: string): bigint {
  expect(usd).toMatch(/^\d+(\.\d{1,13})?$/);
  const [whole, part = ''] = usd.split('.');
  return BigInt(whole! + part.padEnd(13, '0'));
}

describe('the published cost-math tests', () => {
  it('are 50 to 100 cases with their own names, under the data license', () => {
    expect(file.cases.length).toBeGreaterThanOrEqual(50);
    expect(file.cases.length).toBeLessThanOrEqual(100);
    expect(new Set(file.cases.map((entry) => entry.id)).size).toBe(file.cases.length);
    expect(file.license).toBe(DATA_LICENSE.name);
    expect(file.credit).toBe(DATA_LICENSE.credit);
  });

  it.each(file.cases.map((entry) => [entry.id, entry] as const))('%s adds up', (_, entry) => {
    expect(bill(entry)).toBe(exact(entry.expected.usd));
    expect(entry.expected.lines.reduce((sum, line) => sum + exact(line.usd), 0n)).toBe(
      exact(entry.expected.usd),
    );
    for (const wrong of entry.wrongAnswers ?? [])
      expect(exact(wrong.usd)).not.toBe(exact(entry.expected.usd));
    expect(entry.source).toMatch(/^https:\/\//);
  });

  /** The engine takes one write rate and has no regional charge. */
  const priced = file.cases.filter(
    (entry) =>
      !entry.region && entry.requests.every((request) => counts(entry.vendor, request).writeLong === 0),
  );

  it.each(priced.map((entry) => [entry.id, entry] as const))(
    '%s is what the calculator charges',
    (_, entry) => {
      const card = file.priceCards[entry.model]!;
      const standard = { batch: card.batch, peak: card.peak, standard: card.standard }[entry.tier]!;
      const long = entry.tier === 'batch' ? card.batchLongPrompt : card.longPrompt;
      const strip = ({ input, output, cachedInput, cacheWrite }: CostMathRates) => ({
        input,
        output,
        ...(cachedInput === undefined ? {} : { cachedInput }),
        ...(cacheWrite === undefined ? {} : { cacheWrite }),
      });
      const model: Model = {
        id: entry.model,
        providerId: entry.vendor,
        displayName: entry.model,
        status: 'current',
        contextWindow: 2_000_000,
        pricing: {
          ...strip(standard),
          ...(card.longPrompt && long
            ? {
                longContext: {
                  thresholdTokens: card.longPrompt.thresholdTokens,
                  thresholdInclusive: card.longPrompt.appliesAtThreshold,
                  ...strip(long),
                },
              }
            : {}),
        },
        tokenizer: { kind: 'approx', charsPerToken: 4, cjkCharsPerToken: 1.5 },
        capabilities: { reasoning: true, vision: true },
        provenance: { source: 'vendor', lastVerified: entry.readOn },
      };
      const result = observedSessionCost(model, {
        requests: entry.requests.map((request) => {
          const c = counts(entry.vendor, request);
          return {
            inputTokens: inputOf(c),
            outputTokens: c.output,
            cachedInputTokens: c.read,
            cacheWriteTokens: c.write,
            reasoningTokens: 0,
          };
        }),
      });
      expect(result.exact).toBe(true);
      expect(result.total).toBeCloseTo(Number(entry.expected.usd), 11);
    },
  );

  it('covers most of them with the calculator', () => {
    expect(priced.length / file.cases.length).toBeGreaterThan(0.8);
  });
});

describe('the page about them', () => {
  const page = readFileSync(resolve(ROOT, 'src/content/information/cost-math.md'), 'utf8');

  it('fills every table and number, and quotes answers that are in the file', () => {
    const filled = fillCostMath(page, file, 'cost-math.md');
    expect(filled).not.toMatch(/\[\[|\{\{/);
    expect(filled).toContain(`It holds ${file.cases.length} worked examples`);
    const quoted = file.cases.find((entry) => entry.id === 'cache-read-openai-sol')!;
    expect(filled).toContain(`$${quoted.expected.usd}`);
  });

  it('stops the build on a name it does not know', () => {
    expect(() => fillCostMath('[[costmath: nothing]]', file, 'x.md')).toThrow('x.md');
    expect(() => fillCostMath('{{costmath.nothing}}', file, 'x.md')).toThrow('x.md');
  });
});
