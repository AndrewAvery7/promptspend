import { describe, expect, it } from 'vitest';
import { figureChecks, storedFigures } from '../../src/lib/pricing/evidence';
import type { Pricing } from '../../src/lib/pricing/types';
import {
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
