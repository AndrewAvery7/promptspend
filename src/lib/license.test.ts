/**
 * What the project publishes about its terms, held to one answer.
 *
 * Code reads `license.ts`, `limits.ts` and `securityTxt.ts`. Markdown and plain
 * files cannot, and those are where MIT, CC BY and "no rate limit" were all
 * being promised at once.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { API_PER_MINUTE } from '../../api/src/limits';
import { DATA_LICENSE } from './license';
import { EXPIRES, securityTxt } from './securityTxt';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8').replace(/\r\n/g, '\n');

const STATES_THE_LICENSE = [
  'README.md',
  'docs/API.md',
  'docs/PRICE_HISTORY.md',
  'src/content/information/api.md',
  'src/content/information/topics.md',
];

describe('the data license', () => {
  it.each(STATES_THE_LICENSE)('is CC BY 4.0 in %s', (path) => {
    expect(read(path)).toContain(DATA_LICENSE.name);
  });

  it.each([
    ...STATES_THE_LICENSE,
    'api/src/docs.ts',
    'api/src/index.ts',
    'api/src/openapi.ts',
    'src/components/DataView.tsx',
    'src/lib/seo/llms.ts',
    'src/lib/seo/render.ts',
    'skills/promptspend/SKILL.md',
  ])('is not called MIT, optional or unlimited in %s', (path) => {
    const text = read(path);
    expect(text).not.toMatch(
      /(catalog|data|facts|prices)[^.\n]{0,40}\bMIT[- ]licensed|republished under MIT/i,
    );
    expect(text).not.toMatch(/appreciated\s+and\s+not\s+required|attribution (is )?appreciated/i);
    expect(text).not.toMatch(/no rate limit/i);
    expect(text).not.toContain('opensource.org/licenses/MIT');
  });

  it('comes with the same credit line wherever one is suggested', () => {
    for (const path of [
      'README.md',
      'docs/API.md',
      'docs/PRICE_HISTORY.md',
      'src/content/information/api.md',
    ]) {
      expect(read(path), path).toContain(`"${DATA_LICENSE.credit}"`);
    }
  });
});

describe('the fair-use limit', () => {
  it('is the enforced number wherever it is written', () => {
    for (const path of ['docs/API.md', 'src/content/information/api.md']) {
      expect(read(path), path).toContain(`${API_PER_MINUTE} requests a minute`);
    }
  });
});

describe('security.txt', () => {
  it('is the same text on promptspend.com as the API serves on promptspend.dev', () => {
    expect(read('public/.well-known/security.txt')).toBe(securityTxt());
  });

  it('expires within a year, as RFC 9116 asks', () => {
    // Only the upper bound. A test that starts failing on a date would stop the
    // morning price update from publishing over a text file, so running out is
    // watched by .github/workflows/service-health.yml instead.
    expect((Date.parse(EXPIRES) - Date.now()) / 86_400_000).toBeLessThan(366);
  });

  it('gives the address SECURITY.md gives', () => {
    const address = /mailto:(\S+)/.exec(securityTxt())![1]!;
    expect(read('SECURITY.md')).toContain(address);
  });
});
