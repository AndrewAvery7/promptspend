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
      {
        field: 'input',
        value: 1,
        verifiedOn: '2026-12-29',
        url: 'https://acme.example/pricing',
        line: 'Input $1.00',
      },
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
    // One with the line it stood in, one on the AI reader's word; two more, and
    // no page to look on, belong to the model from a public list.
    expect(report).toMatchObject({ quoted: 1, aiRead: 1, listedNotSeen: 2 });
    expect(report.vendors).toEqual([
      { name: 'Acme', path: '/providers/acme/', figures: 5, seen: 2, oldest: '2026-12-20' },
    ]);
  });

  it('keeps vendor changes, our mistakes and newly recorded prices apart', () => {
    expect(report.history).toMatchObject({ repriced: 1, corrected: 3, since: '2026-08-01' });
    expect(report.vendorRead).toBe(1);
    expect(report.fromFeed).toBe(1);
  });

  it('follows the labels: a change relabeled as ours leaves the vendor count', () => {
    const relabeled = {
      ...history,
      rows: history.rows.map((r) => ({ ...r, change: 'correction' as const })),
    };
    const after = accuracyReport({
      models: [],
      evidence,
      history: relabeled,
      providerName: () => '',
      providerPath: () => undefined,
      modelPath: () => undefined,
    });
    expect(after.history).toMatchObject({ repriced: 0, corrected: 5 });
  });

  it('does not count a price whose stored line shows only matching digits', () => {
    const url = 'https://acme.example/pricing';
    const line = '$0.50 per 1M tokens';
    const digits = {
      ...evidence,
      models: { one: [{ field: 'input', value: 1, verifiedOn: '2026-12-29', url, line }] },
    };
    const after = accuracyReport({
      models: [model('one', 'vendor', { input: 1, output: 5 })],
      evidence: digits,
      history,
      providerName: () => 'Acme',
      providerPath: () => undefined,
      modelPath: () => undefined,
    });
    expect(after.main).toEqual({ figures: 2, seen: 0 });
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
