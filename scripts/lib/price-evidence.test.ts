import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { figureChecks, priceAt, storedFigures, type PriceEvidence } from '../../src/lib/pricing/evidence';
import type { Pricing } from '../../src/lib/pricing/types';
import {
  bearsOut,
  isPrinted,
  isStatedDiscount,
  mergeEvidence,
  nameSpans,
  provePage,
  readFigures,
  type PageRow,
} from './price-evidence';

const URL_ = 'https://vendor.example/pricing';
const DAY = '2026-12-29';

const TABLE = `
| Model | Input | Cached input | Output |
| --- | --- | --- | --- |
| gpt-5.4 | $2.50 | $0.25 | $15.00 |
| gpt-5.4-mini | $0.75 | $0.075 | $4.50 |

Prompts above 272K tokens

| Model | Input | Cached input | Output |
| gpt-5.4 | $5.00 | $0.50 | $22.50 |
`;

const FLAGSHIP: PageRow = {
  id: 'gpt-5.4',
  names: ['gpt-5.4'],
  pricing: {
    input: 2.5,
    output: 15,
    cachedInput: 0.25,
    longContext: { thresholdTokens: 272_000, input: 5, output: 22.5, cachedInput: 0.5 },
  },
};
const MINI: PageRow = {
  id: 'gpt-5.4-mini',
  names: ['gpt-5.4-mini'],
  pricing: { input: 0.75, output: 4.5, cachedInput: 0.075 },
};

function prove(rows: PageRow[], page = TABLE) {
  return provePage(page, rows, URL_, DAY);
}

describe('finding every stored price on the vendor’s page', () => {
  it('proves the long-prompt rates as well as the headline ones, with the line', () => {
    const found = prove([FLAGSHIP, MINI]).get('gpt-5.4')!;
    expect(found.map((entry) => entry.field)).toEqual(storedFigures(FLAGSHIP.pricing).map((f) => f.field));
    expect(found.find((entry) => entry.field === 'longContext.output')).toEqual({
      field: 'longContext.output',
      value: 22.5,
      verifiedOn: DAY,
      url: URL_,
      line: '| gpt-5.4 | $5.00 | $0.50 | $22.50 |',
    });
  });

  it('notices a changed long-prompt price while the headline three still match', () => {
    const found = prove([FLAGSHIP, MINI], TABLE.replace('$22.50', '$30.00')).get('gpt-5.4')!;
    expect(found.map((entry) => entry.field)).not.toContain('longContext.output');
    expect(found.map((entry) => entry.field)).toContain('output');
  });

  it('does not accept a neighboring model’s price', () => {
    // $0.75 stands in the mini row only.
    const wrong: PageRow = { ...FLAGSHIP, pricing: { input: 0.75, output: 15 } };
    expect(
      prove([wrong, MINI])
        .get('gpt-5.4')!
        .map((entry) => entry.field),
    ).toEqual(['output']);
  });

  it('quotes the line that names the model before a row below its own', () => {
    // GitHub's page: the row under MAI Code 2 Flash is a model we do not check there.
    const page = `
| MAI Code 2 Flash[^promo] | GA | $0.05 | $0.005 | $0.25 |
| Grok 4.5 | GA | $2.00 | $0.50 | $6.00 |

[^promo]: MAI Code 2 Flash is available at the promotional pricing of $0.05 per 1M input tokens and $0.25 per 1M output tokens until May 17, 2027. Starting May 17, 2027, pricing is $0.10 per 1M input tokens and $0.50 per 1M output tokens.
`;
    const row: PageRow = {
      id: 'flash',
      names: ['MAI Code 2 Flash'],
      pricing: { input: 0.1, output: 0.5, intro: { input: 0.05, output: 0.25, until: '2027-05-16' } },
    };
    const found = prove([row], page).get('flash')!;
    expect(found.map((entry) => entry.field)).toEqual(['input', 'output', 'intro.input', 'intro.output']);
    expect(found.find((entry) => entry.field === 'output')!.line).toContain('$0.50 per 1M output tokens');
    expect(found.find((entry) => entry.field === 'intro.output')!.line).toContain('| MAI Code 2 Flash');
  });

  it('does not accept a cached price the page prints as a dash', () => {
    const page = '| Ministral 3 8B | $0.15 | - | $0.15 |';
    const row: PageRow = {
      id: 'mistral-ministral-3-8b',
      names: ['Ministral 3 8B'],
      pricing: { input: 0.15, output: 0.15, cachedInput: 0.015 },
    };
    expect(
      prove([row], page)
        .get(row.id)!
        .map((entry) => entry.field),
    ).toEqual(['input', 'output']);
  });

  it('does not find 0.5 inside 0.55, 10.5 or 0.5.1', () => {
    const row: PageRow = { id: 'a-one', names: ['Model One'], pricing: { input: 0.5, output: 9 } };
    expect(prove([row], 'Model One $0.55 $10.5 v0.5.1').get('a-one')).toEqual([]);
  });

  it('tells a name from a longer one', () => {
    const page = 'GPT-5.1 GPT-5 mini, gpt-5-codex, xgpt-5, gpt-5-2026-01-31, GPT 5.';
    expect(nameSpans(page, 'gpt-5').map((span) => page.slice(span.start, span.start + 7))).toEqual([
      'gpt-5-2',
      'GPT 5.',
    ]);
  });

  it('keeps the published line short', () => {
    const page = `Model One ${'word '.repeat(100)} $0.5 ${'word '.repeat(100)}`;
    const row: PageRow = { id: 'a-one', names: ['Model One'], pricing: { input: 0.5, output: 9 } };
    const [entry] = prove([row], page).get('a-one')!;
    expect(entry!.line!.length).toBeLessThanOrEqual(160);
    expect(entry!.line).toContain('$0.5');
  });
});

describe('a figure an AI reading returns', () => {
  it('must be printed on the page', () => {
    expect(isPrinted(TABLE, 22.5)).toBe(true);
    expect(isPrinted(TABLE, 23)).toBe(false);
  });
});

describe('a date for each figure', () => {
  const held = new Map<string, Pricing>([['gpt-5.4', FLAGSHIP.pricing]]);
  const yesterday = mergeEvidence(
    undefined,
    provePage(TABLE, [FLAGSHIP], URL_, '2026-12-28'),
    held,
    new Date('2026-12-28T05:00:00Z'),
  );

  it('moves for the figures found and stays for the one that was not', () => {
    const page = TABLE.replace('$22.50', '$30.00');
    const next = mergeEvidence(yesterday, prove([FLAGSHIP], page), held, new Date('2026-12-29T05:00:00Z'));
    const checks = figureChecks({ id: 'gpt-5.4', pricing: FLAGSHIP.pricing }, next);
    expect(checks.find((check) => check.field === 'output')?.verifiedOn).toBe('2026-12-29');
    expect(checks.find((check) => check.field === 'longContext.output')?.verifiedOn).toBe('2026-12-28');
  });

  it('drops the proof of a price we no longer hold', () => {
    const repriced = { ...FLAGSHIP.pricing, input: 2 };
    const next = mergeEvidence(yesterday, new Map(), new Map([['gpt-5.4', repriced]]), new Date());
    const checks = figureChecks({ id: 'gpt-5.4', pricing: repriced }, next);
    expect(checks.find((check) => check.field === 'input')?.verifiedOn).toBeUndefined();
    expect(checks.find((check) => check.field === 'output')?.verifiedOn).toBe('2026-12-28');
  });

  it('says nothing for a row that was never proved', () => {
    expect(figureChecks({ id: 'other', pricing: { input: 1, output: 2 } }, yesterday)).toEqual([
      { field: 'input', value: 1 },
      { field: 'output', value: 2 },
    ]);
  });
});

describe('what the AI reading may add', () => {
  const pricing = { input: 0.834, output: 2.501, cachedInput: 0.042, cacheWrite: 1 };
  const read = (rate: object, page: string) =>
    readFigures(page, pricing, { id: 'hy4', found: true, ...rate }, 'https://x.test', '2026-12-29');

  it('dates each rate it confirmed, and none it left out', () => {
    const page = 'Prices: 0.834 in, 2.501 out, 0.042 cached, 1.00 write';
    expect(read({ input: 0.834, output: 2.501 }, page)).toEqual([
      { field: 'input', value: 0.834, verifiedOn: '2026-12-29', url: 'https://x.test' },
      { field: 'output', value: 2.501, verifiedOn: '2026-12-29', url: 'https://x.test' },
    ]);
  });

  it('dates nothing the page does not print, or that disagrees', () => {
    expect(read({ input: 0.834, output: 9 }, 'only 9 here')).toEqual([]);
  });

  it('accepts a promotion the page states as a percentage, and only that percentage', () => {
    const page = 'fees are settled at 50% of the list price';
    expect(isStatedDiscount(page, 1.2505, 2.501)).toBe(true);
    expect(isStatedDiscount('Now 25% off', 3, 4)).toBe(true);
    expect(isStatedDiscount(page, 1.7, 2.501)).toBe(false);
    expect(isStatedDiscount('list price 2.501', 1.2505, 2.501)).toBe(false);
    expect(isStatedDiscount(page, 1.2505, undefined)).toBe(false);
  });
});

describe('what counts as seeing a price', () => {
  it('needs the price itself: matching digits prove nothing', () => {
    // Every one of these lines was once stored as proof of the price beside it.
    for (const [line, price] of [
      ['Input: $0.50 per 1M tokens', 1],
      ['$1M tokens', 1],
      ['Gemma 4 is free. gemini-4-carbon', 4],
      ['and $0.24 per 4K image', 4],
      ['$0.134 per 1K/2K image', 2],
      ['Kimi K3', 3],
      ['MiniMax-M3.1', 3.1],
      ['Phi-3-small-8k-instruct |', 8],
      ['Save $3% today', 3],
      ['| 8 |', 8],
      ['\u00a53', 3],
    ] as const)
      expect(priceAt(line, price), line).toBe(-1);
  });

  it('knows a price however the vendor writes it', () => {
    for (const [line, price] of [
      ['Input: $1.00 per 1M tokens', 1],
      ['Input price (text) $ 1', 1],
      ['US$3.00', 3],
      ['USD 3', 3],
      ['3 USD per million', 3],
      ['| 0.834', 0.834],
      ['| **0.132** |', 0.132],
      ['"input_usd_per_mtok":0.1,', 0.1],
      ['now $2.', 2],
    ] as const)
      expect(priceAt(line, price), line).toBeGreaterThan(-1);
  });

  it('passes over the 1 in "per 1M tokens" and quotes the price that is there', () => {
    const row: PageRow = { id: 'm', names: ['Model M'], pricing: { input: 1, output: 9 } };
    const page = 'Model M\nCached $0.10 per 1M tokens\nInput $1.00 per 1M tokens\n';
    expect(prove([row], page).get('m')).toEqual([
      { field: 'input', value: 1, verifiedOn: DAY, url: URL_, line: 'Input $1.00 per 1M tokens' },
    ]);
    expect(prove([row], 'Model M\nCached $0.10 per 1M tokens\n').get('m') ?? []).toEqual([]);
  });

  it('holds an AI reading to the page too', () => {
    expect(bearsOut('Price (USD)\n| 2\n| Per million tokens', 2)).toBe(true);
    expect(bearsOut('Prices: 0.834 in', 0.834)).toBe(true);
    expect(bearsOut('83.4 cents', 0.834)).toBe(true);
    for (const [page, price] of [
      ['$0.50 per 1M tokens', 1],
      ['qwen3.5-27b', 3.5],
      ['settled at 50% of the list price', 0.5],
      ['up to 2 images', 2],
    ] as const)
      expect(bearsOut(page, price), page).toBe(false);
  });

  it('drops stored proof whose line does not show the price', () => {
    const wrong = { field: 'input', value: 1, verifiedOn: DAY, url: URL_, line: '$0.50 per 1M tokens' };
    const stored = { schemaVersion: 1 as const, checkedAt: `${DAY}T00:00:00Z`, models: { m: [wrong] } };
    const pricing = { input: 1, output: 9 };
    expect(figureChecks({ id: 'm', pricing }, stored)[0]).toEqual({ field: 'input', value: 1 });
    expect(mergeEvidence(stored, new Map(), new Map([['m', pricing]]), new Date()).models).toEqual({});
  });

  it('holds for every line in the published file', () => {
    const file = JSON.parse(
      readFileSync(resolve(__dirname, '../../public/data/price-evidence.json'), 'utf8'),
    ) as PriceEvidence;
    const quoted = Object.values(file.models)
      .flat()
      .filter((entry) => entry.line !== undefined);
    expect(quoted.length).toBeGreaterThan(400);
    expect(quoted.filter((entry) => priceAt(entry.line!, entry.value) === -1)).toEqual([]);
  });
});
