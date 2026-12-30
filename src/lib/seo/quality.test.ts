import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { assertCatalog, type Model } from '../pricing/types';
import { costPerTask, PUBLISH_QUALITY, qualityHtml, type QualityList } from './quality';

const read = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));
const sample = read('data/quality.sample.json') as QualityList;
const catalog = read('public/data/pricing.json');
assertCatalog(catalog);
const asOf = new Date(catalog.generatedAt);

describe('quality and speed beside the price', () => {
  it('is off, and shows nothing while it is off', () => {
    expect(PUBLISH_QUALITY).toBe(false);
    expect(qualityHtml(sample, catalog, asOf)).toBe('');
  });

  it('refuses to publish invented figures', () => {
    expect(() => qualityHtml(sample, catalog, asOf, true)).toThrow(/sample/);
  });

  it('works out a task from the tokens it used', () => {
    const model = { pricing: { input: 4, output: 20 } } as unknown as Model;
    // 200,000 x $4 + 20,000 x $20, per million: $0.80 + $0.40.
    expect(costPerTask(model, { taskInput: 200_000, taskOutput: 20_000 }, asOf)).toBeCloseTo(1.2, 10);
  });

  it('lists real rows best first, with the source and its date', () => {
    const html = qualityHtml({ ...sample, sample: false }, catalog, asOf, true);
    expect(html.indexOf('Claude Opus 5.6')).toBeLessThan(html.indexOf('Claude Haiku 5.5'));
    expect(html).toContain('read Dec 29, 2026');
  });
});
