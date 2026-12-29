import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { PriceEvidence } from '../pricing/evidence';
import type { HistoryRow, PriceHistory } from '../pricing/history';
import type { Model } from '../pricing/types';
import { accuracyReport, fillAccuracy, share } from './accuracy';

const model = (id: string, source: 'vendor' | 'litellm', pricing: Model['pricing']): Model => ({
  id,
  providerId: 'acme',
  displayName: id,
  status: 'current',
  contextWindow: 1000,
  pricing,
  tokenizer: { kind: 'approx', charsPerToken: 4, cjkCharsPerToken: 1.5 },
  capabilities: { reasoning: false, vision: false },
  provenance: { source, lastVerified: '2026-12-29' },
});

const row = (
  change: HistoryRow['change'],
  field: string,
  from: string,
  to: string,
  date = '2026-12-01',
): HistoryRow => ({
  date,
  commit: 'abc',
  model_id: 'one',
  model_name: 'One',
  provider_id: 'acme',
  provider_name: 'Acme',
  change,
  field,
  old_value: from,
  new_value: to,
  unit: 'USD per 1M tokens',
  source: 'vendor',
  source_url: '',
  provider_pricing_url: '',
});

const evidence: PriceEvidence = {
  schemaVersion: 1,
  checkedAt: '2026-12-29T14:00:00Z',
  models: {
    one: [
      { field: 'input', value: 1, verifiedOn: '2026-12-29', url: 'https://acme.example/pricing' },
      { field: 'output', value: 5, verifiedOn: '2026-12-20', url: 'https://acme.example/pricing' },
      // Seen, but at a price that is no longer the one on file: proof of nothing.
      { field: 'cachedInput', value: 0.5, verifiedOn: '2026-12-29', url: 'https://acme.example/pricing' },
    ],
  },
};

const history: PriceHistory = {
  schemaVersion: 1,
  firstDate: '2026-08-01',
  lastDate: '2026-12-29',
  rows: [
    row('price', 'input', '2', '1'),
    row('correction', 'input', '0.75', '1.5', '2026-12-06'),
    row('correction', 'output', '3.75', '7.5', '2026-12-06'),
    row('correction', 'cachedInput', '', '0.14', '2026-10-21'),
    row('coverage', 'cacheWrite', '', '2'),
  ],
};

const report = accuracyReport({
  models: [
    model('one', 'vendor', { input: 1, output: 5, cachedInput: 0.1 }),
    model('two', 'litellm', { input: 1, output: 2 }),
  ],
  evidence,
  history,
  providerName: () => 'Acme',
  providerPath: () => '/providers/acme/',
  modelPath: () => '/models/one/',
});

describe('the accuracy report', () => {
  it('counts only figures seen at the value on file', () => {
    expect(report.main).toEqual({ figures: 4, seen: 2 });
    expect(report.other).toEqual({ figures: 1, seen: 0 });
    expect(report.seenSameDay).toBe(1);
    expect(report.vendors).toEqual([
      { name: 'Acme', path: '/providers/acme/', figures: 5, seen: 2, oldest: '2026-12-20' },
    ]);
  });

  it('keeps vendor changes, our mistakes and newly recorded prices apart', () => {
    expect(report.history).toMatchObject({ repriced: 1, corrected: 3, since: '2026-08-01' });
    expect(report.vendorRead).toBe(1);
    expect(report.fromFeed).toBe(1);
  });

  it('never rounds up to a perfect score', () => {
    expect(share({ figures: 1000, seen: 999 })).toBe('99%');
    expect(share({ figures: 10, seen: 10 })).toBe('100%');
    expect(share({ figures: 0, seen: 0 })).toBe('none on file');
  });

  it('writes one line for each corrected model and day, newest first', () => {
    expect(fillAccuracy('[[accuracy: corrections]]', report, 'x.md').split('\n')).toEqual([
      '- **Dec 6, 2026, [One](/models/one/):** input from $0.75 to $1.50, output from $3.75 to $7.50',
      '- **Oct 21, 2026, [One](/models/one/):** cached input from nothing to $0.14',
    ]);
  });

  it('stops the build on a name it does not know', () => {
    expect(() => fillAccuracy('[[accuracy: nothing]]', report, 'x.md')).toThrow('x.md');
    expect(() => fillAccuracy('{{accuracy.nothing}}', report, 'x.md')).toThrow('x.md');
  });
});

describe('the accuracy page', () => {
  const page = readFileSync(resolve(__dirname, '../../content/information/accuracy.md'), 'utf8');

  it('has no figure about our own record typed by hand', () => {
    const prose = page.replace(/^---[\s\S]*?\n---\n/, '').replace(/^\d+\. /gm, '');
    expect(prose).not.toMatch(/\d/);
  });

  it('says whose changes they were', () => {
    expect(fillAccuracy(page, report, 'accuracy.md')).toContain(
      'Since Aug 1, 2026, our record shows 1 price changed by vendors. Another 3 prices moved only in our record: a mistake of ours, or its fix.',
    );
  });

  it('fills everything it asks for, and says what the count does not prove', () => {
    expect(fillAccuracy(page, report, 'accuracy.md')).not.toMatch(/\[\[|\{\{/);
    expect(page).toContain('No outside firm has checked it.');
  });
});
