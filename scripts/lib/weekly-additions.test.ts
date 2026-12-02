import { describe, expect, it } from 'vitest';
import type { PricingCatalog } from '../../src/lib/pricing/types';
import {
  BRIOPOST_LINE,
  addedByDate,
  caption,
  dollars,
  previousWeek,
  renderWeeklyCard,
  weeklyAdditions,
} from './weekly-additions';

const CHANGELOG = [
  '## 2026-11-29',
  '',
  '- **Added** `old-model` — Old ($1 in / $2 out per 1M)',
  '',
  '## 2026-12-02',
  '',
  '- **Added** `global.amazon.ergo-1.0` — Ergo 1.0 ($1 in / $3 out per 1M)',
  '- **Changed** `gpt-6` input: 2 → 3',
  '',
  '## 2026-12-02',
  '',
  '- **Added** `dashscope-qwen4-max` — Qwen 4 Max ($1.5 in / $4.5 out per 1M)',
  '- **Added** `gone-model` — Gone ($1 in / $1 out per 1M)',
  '',
  '## 2026-12-07',
  '',
  '- **Added** `next-week` — Next ($1 in / $1 out per 1M)',
].join('\n');

const model = (id: string, providerId: string, displayName: string, input: number, output: number) => ({
  id,
  providerId,
  displayName,
  status: 'current',
  pricing: { input, output },
});

const CATALOG = {
  providers: [
    { id: 'amazon', name: 'Amazon' },
    { id: 'alibaba', name: 'Alibaba (Qwen)' },
  ],
  models: [
    model('global.amazon.ergo-1.0', 'amazon', 'Ergo 1.0', 1, 3),
    model('dashscope-qwen4-max', 'alibaba', 'Qwen 4 Max', 1.5, 4.5),
    { ...model('gone-model', 'amazon', 'Gone', 1, 1), status: 'deprecated' },
    model('old-model', 'amazon', 'Old', 1, 2),
    model('next-week', 'amazon', 'Next', 1, 1),
  ],
} as unknown as PricingCatalog;

describe('the Monday post of last week’s additions', () => {
  it('covers the Monday to Sunday before the run date', () => {
    expect(previousWeek('2026-12-07')).toEqual({ weekStart: '2026-11-30', weekEnd: '2026-12-06' });
    // A late run on Tuesday still reports the week before, not the one in progress.
    expect(previousWeek('2026-12-08')).toEqual({ weekStart: '2026-11-30', weekEnd: '2026-12-06' });
    expect(previousWeek('2026-12-13')).toEqual({ weekStart: '2026-11-30', weekEnd: '2026-12-06' });
  });

  it('reads each Added line under the date it was published', () => {
    expect(addedByDate(CHANGELOG).map((row) => `${row.date} ${row.id}`)).toEqual([
      '2026-11-29 old-model',
      '2026-12-02 global.amazon.ergo-1.0',
      '2026-12-02 dashscope-qwen4-max',
      '2026-12-02 gone-model',
      '2026-12-07 next-week',
    ]);
  });

  it('lists only live models added that week, with page links and plain company names', () => {
    const week = weeklyAdditions({ today: '2026-12-07', changelog: CHANGELOG, catalog: CATALOG });
    expect(week.models).toEqual([
      {
        id: 'dashscope-qwen4-max',
        name: 'Qwen 4 Max',
        vendor: 'Alibaba',
        input: 1.5,
        output: 4.5,
        url: 'https://promptspend.com/models/dashscope-qwen4-max/',
      },
      {
        id: 'global.amazon.ergo-1.0',
        name: 'Ergo 1.0',
        vendor: 'Amazon',
        input: 1,
        output: 3,
        url: 'https://promptspend.com/models/global-amazon-ergo-1-0/',
      },
    ]);
  });

  it('ends the caption with #Briopost and the Briopost line, each exactly once', () => {
    const text = caption(weeklyAdditions({ today: '2026-12-07', changelog: CHANGELOG, catalog: CATALOG }));
    expect(text.split('\n').at(-1)).toBe(BRIOPOST_LINE);
    expect(text.match(/#Briopost\b/g)).toHaveLength(1);
    expect(text.match(/Created and posted with Briopost/g)).toHaveLength(1);
    expect(text).not.toMatch(/BrioPost|Brio post/);
    expect(text).toContain('2 new models on PromptSpend last week (Nov 30 to Dec 6, 2026)');
    expect(text).toContain('• Qwen 4 Max (Alibaba): $1.50 in / $4.50 out per 1M tokens');
  });

  it('prints prices with at least two decimals', () => {
    expect(dollars(1.5)).toBe('$1.50');
    expect(dollars(3)).toBe('$3.00');
    expect(dollars(0.075)).toBe('$0.075');
    expect(dollars(12.5)).toBe('$12.50');
  });

  it('draws a 1200x1500 PNG, the same bytes every time', () => {
    const week = weeklyAdditions({ today: '2026-12-07', changelog: CHANGELOG, catalog: CATALOG });
    const first = renderWeeklyCard(week);
    expect(first.subarray(1, 4).toString('ascii')).toBe('PNG');
    expect(first.readUInt32BE(16)).toBe(1200);
    expect(first.readUInt32BE(20)).toBe(1500);
    expect(renderWeeklyCard(week).equals(first)).toBe(true);
  });
});
