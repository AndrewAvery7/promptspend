import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BUDGET,
  median,
  needsAnotherRun,
  overBudget,
  PAGE_BUDGET,
  PAGES,
  weigh,
  type Measure,
} from './check-pagespeed';

const good: Measure = { performance: 97, lcp: 905, cls: 0, tbt: 100, ownKb: 200, outsideKb: 400 };

describe('overBudget', () => {
  it('passes a page inside or exactly on every limit', () => {
    expect(overBudget(good)).toEqual([]);
    expect(overBudget({ ...good, ...BUDGET })).toEqual([]);
  });

  it('names each limit a page misses, blocking time included', () => {
    const misses = overBudget({ ...good, performance: 60, lcp: 4000, cls: 0.3, tbt: 900, ownKb: 401 });
    expect(misses).toHaveLength(5);
    expect(misses[1]).toContain('4000 ms');
    expect(misses[3]).toBe('blocking 900 ms > 450 ms');
    expect(misses[4]).toBe('download 401 KB > 400 KB');
  });

  it('catches a homepage that became twice as slow', () => {
    expect(overBudget({ ...good, lcp: 1810 }, '/')).toEqual(['largest paint 1810 ms > 1500 ms']);
  });

  it('gives a page its own limit only where one is written down', () => {
    expect(overBudget({ ...good, ownKb: 510 }, '/receipt/')).toEqual([]);
    expect(overBudget({ ...good, ownKb: 510 }, '/about/')).toEqual(['download 510 KB > 400 KB']);
    // The Receipt's headline is held to the same line as every other page's.
    expect(overBudget({ ...good, lcp: 1600 }, '/receipt/')).toEqual(['largest paint 1600 ms > 1500 ms']);
    for (const path of Object.keys(PAGE_BUDGET)) expect(PAGES).toContain(path);
  });
});

describe('the middle of three runs', () => {
  it('is not swayed by one bad run or one lucky one', () => {
    const slow = { ...good, performance: 73, tbt: 900 };
    expect(overBudget(median([good, slow, good]))).toEqual([]);
    expect(overBudget(median([slow, good, slow]))).toHaveLength(2);
  });

  it('skips the third run only when the first two settle it', () => {
    const slow = { ...good, tbt: 900 };
    expect(needsAnotherRun([good], '/')).toBe(true);
    expect(needsAnotherRun([good, good], '/')).toBe(false);
    expect(needsAnotherRun([good, slow], '/')).toBe(true);
    expect(needsAnotherRun([slow, slow, slow], '/')).toBe(false);
  });
});

describe('what a page downloads', () => {
  it('never fails a page for what outside services add', () => {
    expect(overBudget({ ...good, outsideKb: 5000 })).toEqual([]);
  });

  it('counts the site and the outside services apart', () => {
    const requests = [
      { url: 'https://promptspend.com/assets/a.js', transferSize: 2048 },
      { url: 'https://www.googletagmanager.com/gtag/js', transferSize: 4096 },
      { url: 'data:image/png;base64,AA', transferSize: 9999 },
      { url: 'https://promptspend.com/x' },
    ];
    expect(weigh(requests, 'https://promptspend.com')).toEqual({ ownKb: 2, outsideKb: 4 });
  });
});

it('measures an article that exists', () => {
  const slug = PAGES.find((path) => path.startsWith('/writing/'))!.split('/')[2]!;
  expect(existsSync(resolve(__dirname, `../src/content/writing/${slug}.md`))).toBe(true);
});
