import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SCENARIO, LIMITS, decodeScenario, shareUrl, type Scenario } from '@/lib/url/scenario';
import { readSharedScenario } from '../../../apps/mobile/src/lib/sharedScenarioLink';

/** What the app's router hands the Estimate screen for a link. */
const asAppParams = (url: string) => Object.fromEntries(new URL(url).searchParams);

const SCENARIO: Scenario = {
  ...DEFAULT_SCENARIO,
  modelIds: ['claude-sonnet-5', 'gpt-5.6'],
  systemTokens: 1234,
  turns: 9,
  revenuePerUserPerMonth: 12.5,
  cachedInputShare: 0.6,
  reasoningMultiplier: 2.5,
  useBatchApi: true,
  pastedFields: ['system'],
};

describe('a shared estimate', () => {
  it('uses the address the phone apps claim', () => {
    expect(shareUrl(SCENARIO)).toMatch(/^https:\/\/promptspend\.com\/estimate\/\?/);
    const claimed = readFileSync('public/.well-known/apple-app-site-association', 'utf8');
    expect(claimed).toContain('"/estimate*"');
    expect(readFileSync('apps/mobile/app.json', 'utf8')).toContain('"pathPrefix": "/estimate"');
  });

  it.each([
    ['an ordinary scenario', SCENARIO],
    [
      'the largest amounts either product accepts',
      {
        ...SCENARIO,
        monthlyActiveUsers: LIMITS.monthlyActiveUsers[1],
        revenuePerUserPerMonth: LIMITS.revenuePerUserPerMonth[1],
        conversationsPerDay: LIMITS.conversationsPerDay[1],
      },
    ],
  ])('reads the same in the app and on the website: %s', (_, scenario) => {
    const url = shareUrl(scenario);
    expect(readSharedScenario(asAppParams(url))?.scenario).toEqual(scenario);
    expect(decodeScenario(new URL(url).search)).toEqual(scenario);
  });

  it('is passed on whole by the page a browser lands on', () => {
    const went: string[] = [];
    const url = new URL(shareUrl(SCENARIO));
    const location = {
      pathname: url.pathname,
      search: url.search,
      hash: '',
      replace: (to: string) => went.push(to),
    };
    new Function('window', readFileSync('public/estimate/redirect.js', 'utf8'))({ location });
    expect(went).toEqual([`/${url.search}`]);
  });
});
