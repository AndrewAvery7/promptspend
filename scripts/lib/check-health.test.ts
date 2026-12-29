import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  daysRunning,
  failingSince,
  findHealthProblems,
  markFailingPages,
  type HealthInput,
  type PageCheckReport,
} from './check-health';
import { SHUTDOWN_CHECK_SCHEMA_VERSION } from './shutdowns';

const NOW = new Date('2026-12-29T08:00:00Z');
const FRESH = '2026-12-29T07:20:00Z';

const pages = (
  specs: [url: string, ok: boolean, status: string, since?: string][],
  checkedAt = FRESH,
): PageCheckReport => ({
  checkedAt,
  pages: specs.map(([url, ok, , failingSince]) => ({
    url,
    ok,
    modelIds: [`${url}-model`],
    ...(ok ? {} : { note: 'HTTP 404' }),
    ...(failingSince ? { failingSince } : {}),
  })),
  items: specs.map(([url, , status]) => ({ id: `${url}-model`, url, status })),
});

const healthy = (over: Partial<HealthInput> = {}): HealthInput => ({
  now: NOW,
  shutdowns: {
    schemaVersion: SHUTDOWN_CHECK_SCHEMA_VERSION,
    checkedAt: FRESH,
    sources: [
      { url: 'openai', ok: true, notices: 100 },
      { url: 'google', ok: true, notices: 56 },
    ],
    items: [],
  },
  pageChecks: [
    {
      name: 'text',
      report: pages([
        ['a', true, 'confirmed'],
        ['b', true, 'mismatch'],
      ]),
    },
  ],
  freeTiers: {
    checkedAt: FRESH,
    facts: {
      one: { status: 'confirmed', lastConfirmed: '2026-12-29' },
      two: { status: 'missing', lastConfirmed: '2026-12-01' },
    },
  },
  freeTierUrls: new Map([
    ['one', 'page-1'],
    ['two', 'page-2'],
  ]),
  adoption: {
    schemaVersion: 1,
    counts: [
      { id: 'npm', label: 'Downloads', registry: 'npm', url: 'https://x', total: 1, countedOn: '2026-12-29' },
    ],
  },
  ...over,
});
const keys = (input: HealthInput) => findHealthProblems(input).map((p) => p.key);

describe('the alarm on the daily checks', () => {
  it('is silent while everything reads, a price disagreement or a gone quote included', () => {
    expect(findHealthProblems(healthy())).toEqual([]);
  });

  it('would have named the Google page on its second blind day, not its first', () => {
    const google = (since: string): HealthInput => {
      const input = healthy();
      input.shutdowns!.sources[1] = {
        url: 'google',
        ok: false,
        notices: 0,
        note: 'no dated rows found',
        failingSince: since,
      };
      return input;
    };
    expect(findHealthProblems(google('2026-12-29'))).toEqual([]);
    const [problem] = findHealthProblems(google('2026-12-28'));
    expect(problem).toMatchObject({ since: '2026-12-28', detail: 'no dated rows found' });
    expect(problem!.what).toContain('google');
  });

  it('says a whole check read nothing the same day', () => {
    const input = healthy({
      pageChecks: [
        {
          name: 'text',
          report: pages([
            ['a', false, 'unconfirmed', '2026-12-29'],
            ['b', true, 'unconfirmed', '2026-12-29'],
          ]),
        },
      ],
    });
    expect(keys(input)).toEqual(['text:a', 'text:b']);
    // The second page answered 200 and still gave nothing: the silent kind.
    expect(findHealthProblems(input)[1]!.detail).toContain('none of its models');
  });

  it('names a report that is missing, or that two mornings have not rewritten', () => {
    const stale = '2026-12-27T07:20:00Z';
    const input = healthy({
      freeTiers: undefined,
      adoption: undefined,
      pageChecks: [{ name: 'text', report: pages([['a', true, 'confirmed']], stale) }],
    });
    input.shutdowns = { ...input.shutdowns!, checkedAt: stale };
    expect(keys(input)).toEqual([
      'report:check of vendor shut-down dates',
      'report:text',
      'report:check of free-tier wording',
      'report:download counts',
    ]);
    // One late morning is not an alarm.
    const yesterday = healthy({
      pageChecks: [{ name: 'text', report: pages([['a', true, 'confirmed']], '2026-12-28T07:20:00Z') }],
    });
    expect(keys(yesterday)).toEqual([]);
  });

  it('groups unread free-tier facts by page and counts from the day after they were last seen', () => {
    const input = healthy();
    input.freeTiers!.facts.one = { status: 'unread', lastConfirmed: '2026-12-28' };
    expect(keys(input)).toEqual([]);
    input.freeTiers!.facts.one = { status: 'unread', lastConfirmed: '2026-12-15' };
    expect(findHealthProblems(input)).toEqual([
      expect.objectContaining({ since: '2026-12-16', detail: 'could not settle `one`' }),
    ]);
  });

  it('names a download count that has stopped moving forward', () => {
    const input = healthy();
    input.adoption!.counts[0]!.countedOn = '2026-12-27';
    expect(keys(input)).toEqual(['adoption:npm']);
  });

  it('dates a run of failures from its first day', () => {
    expect(failingSince(undefined, undefined, '2026-12-29')).toBe('2026-12-29');
    expect(failingSince({ ok: true }, '2026-12-28T07:00:00Z', '2026-12-29')).toBe('2026-12-29');
    expect(failingSince({ ok: false }, '2026-12-28T07:00:00Z', '2026-12-29')).toBe('2026-12-28');
    expect(
      failingSince({ ok: false, failingSince: '2026-12-17' }, '2026-12-28T07:00:00Z', '2026-12-29'),
    ).toBe('2026-12-17');
    expect(daysRunning('2026-12-17', '2026-12-29')).toBe(13);
  });

  it('marks failing pages from yesterday’s report and clears the mark on recovery', () => {
    const yesterday = pages(
      [
        ['a', true, 'unconfirmed'],
        ['b', false, 'unconfirmed', '2026-12-20'],
        ['c', false, 'unconfirmed', '2026-12-20'],
      ],
      '2026-12-28T07:20:00Z',
    );
    const today = pages([
      ['a', true, 'unconfirmed'],
      ['b', false, 'unconfirmed'],
      ['c', true, 'confirmed'],
      ['d', false, 'unconfirmed'],
    ]);
    const marked = markFailingPages(today.pages, today.items, yesterday, '2026-12-29');
    expect(marked.map((page) => page.failingSince)).toEqual([
      '2026-12-28',
      '2026-12-20',
      undefined,
      '2026-12-29',
    ]);
  });

  it('is started by every sync, a failed one included, and cannot write to the repository', () => {
    const sync = readFileSync(resolve(__dirname, '../../.github/workflows/sync-pricing.yml'), 'utf8');
    const step = sync.split(/\n {6}- /).find((part) => part.includes('gh workflow run watch-checks.yml'));
    expect(step).toContain('if: always() && !cancelled()');
    const watch = readFileSync(resolve(__dirname, '../../.github/workflows/watch-checks.yml'), 'utf8');
    expect(watch).toMatch(/permissions:\n {2}contents: read\n {2}issues: write\n\n/);
  });

  it('covers every step the sync allows to fail', () => {
    const sync = readFileSync(resolve(__dirname, '../../.github/workflows/sync-pricing.yml'), 'utf8');
    const allowed = sync
      .split(/\n {6}- /)
      .filter((part) => part.includes('continue-on-error: true'))
      .map((part) => /run: (.+)/.exec(part)?.[1]);
    // Adding one here means giving it a dated report and a rule in check-health.ts.
    expect(allowed).toEqual([
      'npm run check:free-tiers',
      'npm run check:shutdowns',
      'npx tsx scripts/sync-adoption.ts',
    ]);
  });
});
