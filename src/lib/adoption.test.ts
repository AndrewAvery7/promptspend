import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ADOPTION_SCHEMA_VERSION,
  assertAdoptionFile,
  mergeReadings,
  npmRanges,
  type AdoptionFile,
} from './adoption';

const FILE: AdoptionFile = {
  schemaVersion: ADOPTION_SCHEMA_VERSION,
  counts: [
    {
      id: 'npm-mcp',
      label: 'MCP server downloads',
      registry: 'npm',
      url: 'https://www.npmjs.com/package/@promptspend/mcp',
      total: 100,
      countedOn: '2026-12-01',
    },
    {
      id: 'openvsx-extension',
      label: 'VS Code extension downloads',
      registry: 'Open VSX',
      url: 'https://open-vsx.org/extension/promptspend/promptspend',
      total: 200,
      countedOn: '2026-12-01',
    },
  ],
};

describe('the committed adoption file', () => {
  it('is well formed, so the homepage build cannot read a broken one', () => {
    const raw: unknown = JSON.parse(readFileSync(resolve(__dirname, '../../data/adoption.json'), 'utf8'));
    expect(() => assertAdoptionFile(raw)).not.toThrow();
  });
});

describe('mergeReadings', () => {
  it('moves a row forward and dates it today', () => {
    const { file, warnings } = mergeReadings(FILE, [{ id: 'npm-mcp', total: 150 }], '2026-12-07');
    expect(file.counts[0]).toMatchObject({ total: 150, countedOn: '2026-12-07' });
    expect(warnings).toEqual([expect.stringMatching(/openvsx-extension: not read/)]);
  });

  it('keeps the stored figure and its date when the registry answers less', () => {
    const { file, warnings } = mergeReadings(FILE, [{ id: 'npm-mcp', total: 0 }], '2026-12-07');
    expect(file.counts[0]).toMatchObject({ total: 100, countedOn: '2026-12-01' });
    expect(warnings[0]).toMatch(/below the stored 100/);
  });

  it('keeps the stored figure when the read failed', () => {
    const { file, warnings } = mergeReadings(
      FILE,
      [{ id: 'openvsx-extension', error: 'HTTP 503' }],
      '2026-12-07',
    );
    expect(file.counts[1]).toMatchObject({ total: 200, countedOn: '2026-12-01' });
    expect(warnings.join(' ')).toMatch(/HTTP 503; keeping 200 from 2026-12-01/);
  });

  it('accepts an unchanged total as a fresh count', () => {
    const { file } = mergeReadings(FILE, [{ id: 'openvsx-extension', total: 200 }], '2026-12-07');
    expect(file.counts[1]?.countedOn).toBe('2026-12-07');
  });
});

describe('npmRanges', () => {
  it('covers the whole span in pieces npm will answer, with no gap or overlap', () => {
    const ranges = npmRanges('2024-01-01T10:00:00.000Z', '2026-12-07', 500);
    expect(ranges[0]?.[0]).toBe('2024-01-01');
    expect(ranges[ranges.length - 1]?.[1]).toBe('2026-12-07');
    for (let i = 1; i < ranges.length; i += 1) {
      const previousEnd = Date.parse(`${ranges[i - 1]![1]}T00:00:00Z`);
      expect(Date.parse(`${ranges[i]![0]}T00:00:00Z`) - previousEnd).toBe(86_400_000);
    }
  });

  it('is one range for a young package', () => {
    expect(npmRanges('2026-08-03T15:04:14.451Z', '2026-12-07')).toEqual([['2026-08-03', '2026-12-07']]);
  });

  it('is empty for a date it cannot read', () => {
    expect(npmRanges('not a date', '2026-12-07')).toEqual([]);
  });
});

describe('assertAdoptionFile', () => {
  it('rejects a negative or fractional total', () => {
    const bad = { ...FILE, counts: [{ ...FILE.counts[0], total: -1 }] };
    expect(() => assertAdoptionFile(bad)).toThrow(/malformed/);
    const fractional = { ...FILE, counts: [{ ...FILE.counts[0], total: 1.5 }] };
    expect(() => assertAdoptionFile(fractional)).toThrow(/malformed/);
  });

  it('rejects a source link that is not https', () => {
    const bad = { ...FILE, counts: [{ ...FILE.counts[0], url: 'javascript:alert(1)' }] };
    expect(() => assertAdoptionFile(bad)).toThrow(/malformed/);
  });
});
