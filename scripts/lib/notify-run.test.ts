import { describe, expect, it } from 'vitest';
import { chooseBaseline, eventIdFor, notYetLive, runsBehind, type WorkflowRunRecord } from './notify-run';
import type { OutboundChange } from './notify';
import { SCHEMA_VERSION, type Model, type PricingCatalog } from '../../src/lib/pricing/types';

const run = (number: number, overrides: Partial<WorkflowRunRecord> = {}): WorkflowRunRecord => ({
  id: number * 100,
  run_number: number,
  head_sha: `sha-${number}`,
  created_at: `2026-12-${String(number).padStart(2, '0')}T07:22:00Z`,
  status: 'completed',
  conclusion: 'success',
  ...overrides,
});

describe('what a run compares with', () => {
  it('uses the last run that succeeded, skipping failed and dropped ones', () => {
    const runs = [
      run(13, { status: 'in_progress', conclusion: null }),
      run(12, { conclusion: 'cancelled' }),
      run(11, { conclusion: 'failure' }),
      run(10),
      run(9),
    ];
    expect(chooseBaseline(runs, run(13))).toEqual({
      kind: 'run',
      runId: 1000,
      sha: 'sha-10',
      at: new Date('2026-12-10T07:22:00Z'),
    });
  });

  it('stands down when a newer run has already covered it', () => {
    expect(chooseBaseline([run(12), run(11, { conclusion: null }), run(10)], run(11))).toEqual({
      kind: 'superseded',
      by: 12,
    });
  });

  /** Its alerts may be out already, and the run before it is the wrong start. */
  it('waits for an earlier run that is still finishing', () => {
    const runs = [
      run(12, { conclusion: null }),
      run(11, { status: 'in_progress', conclusion: null }),
      run(10),
    ];
    expect(chooseBaseline(runs, run(12))).toEqual({ kind: 'wait', for: 11 });
  });

  it('knows when there is nothing to compare with', () => {
    expect(chooseBaseline([run(1, { conclusion: null })], run(1))).toEqual({ kind: 'none' });
  });
});

const change = (overrides: Partial<OutboundChange> = {}): OutboundChange => ({
  modelId: 'gemini',
  displayName: 'Gemini',
  provider: 'Google',
  kind: 'price',
  before: { input: 0.75, output: 3.75 },
  after: { input: 1.5, output: 7.5 },
  ...overrides,
});

describe('what subscribers have been told so far', () => {
  it('is every successful run up to the starting point, and none after it', () => {
    const runs = [run(13), run(12), run(11, { conclusion: 'failure' }), run(10), run(3)];
    expect(runsBehind(runs, 1200, new Date('2026-12-05T00:00:00Z')).map(({ sha }) => sha)).toEqual([
      'sha-12',
      'sha-10',
    ]);
  });
});

describe('the event id', () => {
  it('is the same for a re-run and acceptable to the worker', () => {
    expect(eventIdFor([change()], '1000')).toBe(eventIdFor([change()], '1000'));
    expect(eventIdFor([change()], '1000')).toMatch(/^[\w-]{8,128}$/);
  });

  it('differs when the same move happens again later', () => {
    expect(eventIdFor([change()], '1000')).not.toBe(eventIdFor([change()], '1400'));
  });
});

describe('waiting for the site', () => {
  const live = (pricing: Model['pricing'], id = 'gemini'): PricingCatalog => ({
    schemaVersion: SCHEMA_VERSION,
    generatedAt: '2026-12-31T07:22:00.000Z',
    providers: [{ id: 'google', name: 'Google', country: 'US' }],
    models: [
      {
        id,
        providerId: 'google',
        displayName: 'Gemini',
        status: 'current',
        contextWindow: 1_000_000,
        pricing,
        tokenizer: { kind: 'approx', charsPerToken: 4, cjkCharsPerToken: 1.5 },
        capabilities: { reasoning: true, vision: true },
        provenance: { source: 'vendor', lastVerified: '2026-12-31' },
      },
    ],
  });
  const at = new Date('2027-01-01T09:17:00Z');

  it('holds a price change until the live catalog has it', () => {
    expect(notYetLive([change()], live({ input: 0.75, output: 3.75 }), at)).toEqual(['Gemini']);
    expect(notYetLive([change()], live({ input: 1.5, output: 7.5 }), at)).toEqual([]);
  });

  it('counts a promotion that lapsed by date as live without a new file', () => {
    const lapsed = live({
      input: 1.5,
      output: 7.5,
      intro: { input: 0.75, output: 3.75, until: '2026-12-31' },
    });
    expect(notYetLive([change()], lapsed, at)).toEqual([]);
  });

  it('holds an extension until the live catalog carries the new date', () => {
    const extended = change({
      kind: 'promotion',
      after: { input: 0.75, output: 3.75 },
      promotion: { event: 'extended', until: '2027-01-31' },
    });
    const pricing = (until: string) => ({
      input: 1.5,
      output: 7.5,
      intro: { input: 0.75, output: 3.75, until },
    });
    expect(notYetLive([extended], live(pricing('2027-01-02')), at)).toEqual(['Gemini']);
    expect(notYetLive([extended], live(pricing('2027-01-31')), at)).toEqual([]);
  });

  it('holds an addition until it is there and a removal until it is gone', () => {
    const other = live({ input: 1, output: 2 }, 'other');
    const here = live({ input: 1.5, output: 7.5 });
    expect(notYetLive([change({ kind: 'added' })], other, at)).toEqual(['Gemini']);
    expect(notYetLive([change({ kind: 'removed', after: undefined })], here, at)).toEqual(['Gemini']);
    expect(notYetLive([change({ kind: 'removed', after: undefined })], other, at)).toEqual([]);
  });
});
