import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Three places point readers at "the latest" monthly price report: the README,
 * the website's Learn page and the phone app's Learn screen. They are plain
 * links, so nothing moves them when a new report ships, and in December 2026
 * all three were found still pointing at September after October and
 * November had been published. This test fails as soon as a newer report
 * exists in src/content/writing and any of the three still names an older one.
 */
const ROOT = resolve(__dirname, '../..');
const REPORT = /^(\d{4})-(\d{2})-price-movement-report\.md$/;

const newestReportSlug = (): string => {
  const months = readdirSync(resolve(ROOT, 'src/content/writing'))
    .filter((name) => REPORT.test(name))
    .map((name) => name.replace(/\.md$/, ''))
    .sort();
  const newest = months.at(-1);
  if (!newest) throw new Error('no monthly price reports found in src/content/writing');
  return newest;
};

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const PLACES = ['README.md', 'src/components/LearnView.tsx', 'apps/mobile/src/components/LearnSection.tsx'];

describe('latest price report links', () => {
  const slug = newestReportSlug();
  const [, year, month] = slug.match(/^(\d{4})-(\d{2})/)!;
  const label = `${MONTHS[Number(month) - 1]} ${year}`;

  it.each(PLACES)('%s links the newest monthly report', (file) => {
    const text = readFileSync(resolve(ROOT, file), 'utf8');
    const linked = [...text.matchAll(/\/writing\/(\d{4}-\d{2}-price-movement-report)\//g)].map((m) => m[1]);
    expect(linked.length, `${file} has no price-report link`).toBeGreaterThan(0);
    for (const found of linked) {
      expect(found, `${file} links ${found}; point it at ${slug} (${label})`).toBe(slug);
    }
    expect(text, `${file} should name the report's month, "${label}"`).toContain(label);
  });
});
