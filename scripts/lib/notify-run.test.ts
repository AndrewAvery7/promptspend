import { describe, expect, it } from 'vitest';
import {
  chooseBaseline,
  eventIdFor,
  findBaseline,
  notYetLive,
  runsBehind,
  type WorkflowRunRecord,
} from './notify-run';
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

describe('reading the run history', () => {
  const failures = (count: number, newest: number) =>
    Array.from({ length: count }, (_, index) =>
      run(newest - index, { conclusion: 'failure', created_at: '2026-12-29T07:22:00Z' }),
    );

  /** Answers each request with the next list; the last one repeats. No network, no real waiting. */
  const ask = async (number: number, ...answers: WorkflowRunRecord[][]) => {
    const pages: number[] = [];
    const waits: number[] = [];
    const lines: string[] = [];
    const found = await findBaseline(
      run(number, { status: 'in_progress', conclusion: null }),
      async (page) => {
        pages.push(page);
        return answers[Math.min(pages.length, answers.length) - 1] ?? [];
      },
      async (ms) => waits.push(ms),
      (line) => lines.push(line),
    );
    return { ...found, pages, waits, lines };
  };

  it('asks once when the first answer holds a success', async () => {
    const { baseline, pages, waits, lines } = await ask(13, [run(12)]);
    expect(baseline).toMatchObject({ kind: 'run', runId: 1200 });
    expect(pages).toEqual([1]);
    expect(waits).toEqual([]);
    expect(lines).toEqual(['Run history, attempt 1: 1 run(s) on 1 page(s), 1 successful, this run missing.']);
  });

  /** Run 253 on 2026-12-30: one bad answer failed a run that had two hundred successes behind it. */
  it('asks again after an empty list, and after a list of only itself', async () => {
    const self = run(13, { status: 'in_progress', conclusion: null });
    const { baseline, runs, waits, lines } = await ask(13, [], [self], [self, run(12), run(10)]);
    expect(baseline).toMatchObject({ kind: 'run', runId: 1200, sha: 'sha-12' });
    expect(runs.map((found) => found.run_number)).toEqual([13, 12, 10]);
    expect(waits).toEqual([10_000, 20_000]);
    expect(lines[0]).toContain('0 run(s) on 1 page(s), 0 successful, this run missing');
    expect(lines[2]).toContain('1 run(s) on 1 page(s), 0 successful, this run included');
  });

  it('still reports none, for the caller to fail on, when the answer never changes', async () => {
    const { baseline, pages, waits } = await ask(13, []);
    expect(baseline).toEqual({ kind: 'none' });
    expect(pages).toHaveLength(5);
    expect(waits).toEqual([10_000, 20_000, 40_000, 80_000]);
  });

  it('still waits for a busy earlier run that only a later answer shows', async () => {
    const busy = run(12, { status: 'in_progress', conclusion: null });
    expect((await ask(13, [], [busy, run(11)])).baseline).toEqual({ kind: 'wait', for: 12 });
  });

  it('believes the very first run at once', async () => {
    const { baseline, waits } = await ask(1, []);
    expect(baseline).toEqual({ kind: 'none' });
    expect(waits).toEqual([]);
  });

  it('reads the next page when a full one holds no success', async () => {
    const { baseline, runs, pages, waits } = await ask(300, failures(100, 299), [
      run(199, { created_at: '2026-12-01T07:22:00Z' }),
    ]);
    expect(baseline).toMatchObject({ kind: 'run', runId: 19_900 });
    expect(runs).toHaveLength(101);
    expect(pages).toEqual([1, 2]);
    expect(waits).toEqual([]);
  });

  it('stops at the last page GitHub serves', async () => {
    const { baseline, pages } = await ask(3000, failures(100, 2999));
    expect(baseline).toEqual({ kind: 'none' });
    expect(pages.slice(0, 11)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 1]);
  });

  it('does not swallow a request that failed', async () => {
    const refused = findBaseline(
      run(13),
      () => Promise.reject(new Error('HTTP 503')),
      () => Promise.resolve(),
      () => undefined,
    );
    await expect(refused).rejects.toThrow('HTTP 503');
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
