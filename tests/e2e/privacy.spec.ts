import { expect, test } from './lib/test';
import { isPhoneHeader } from './lib/nav';

/**
 * The privacy promises that can be checked in a browser, checked in one.
 *
 * A promise nobody tests is a promise that becomes false the day someone adds
 * a script. What is asserted is what PromptSpend's own code does: it sets no
 * cookie, stores only interface choices, and talks only to this site and the
 * LaunchNest and Wellknown badges. When accounts or a sponsor are added, these tests fail on
 * purpose, and the fix is to rewrite the promises (README, privacy page,
 * footer, social card, store listings) in the same release and then change the
 * assertion — never to loosen the assertion alone.
 *
 * Google Analytics sets cookies and talks to Google when it runs, but only on
 * promptspend.com, so it never starts on this local server. That absence is
 * itself checked in `analytics.spec.ts`, which also visits the pages as
 * promptspend.com and holds what Google is told.
 *
 * Cloudflare's Web Analytics beacon is never injected here either (it is added
 * at the edge), so the visitor counter is not exercised; its behavior was
 * checked against the live site: it reports the page's address without the
 * query string or fragment.
 *
 * Not covered, on purpose: Cloudflare's Turnstile bot-check, which only loads
 * when the build has an alerts API configured (the test build has none), and
 * anything that happens only on the live domain. Those rest on the manual
 * check recorded in the privacy page's history.
 */

/** One of each kind of page a visitor can land on. */
const PAGES = ['/', '/models/claude-opus-5/', '/free-tiers/', '/receipt/', '/app/', '/privacy/'] as const;

/** Every localStorage key the site may write, and why. Anything else is new. */
const INTERFACE_KEYS = new Set([
  'ps.theme', // light or dark
  'ps.accent', // the accent color
  'ps.canvas', // the page background
  'ps.ticker', // the moving price strip was paused
  'ps.welcomeDismissed', // the welcome banner was closed
  'ps.appsLiveBannerDismissed', // the apps banner was closed
  'ps.analyticsChoice', // the answer to the Google Analytics notice
]);

const HOW_TO_FIX =
  'If this is deliberate (accounts, sponsors, a new analytics service), rewrite the public promises first ' +
  '(README, privacy page, footer, social card, store listings) and then update this test in the same release.';

for (const path of PAGES) {
  test(`${path}: the site's own code sets no cookie and stores nothing until a setting changes`, async ({
    page,
    context,
  }) => {
    await page.goto(path);
    await page.waitForLoadState('networkidle');

    expect(await context.cookies(), `cookies were set. ${HOW_TO_FIX}`).toEqual([]);
    expect(await page.evaluate(() => document.cookie), 'document.cookie is not empty').toBe('');

    const keys = await page.evaluate(() => Object.keys(localStorage));
    expect(
      keys.filter((key) => !INTERFACE_KEYS.has(key)),
      `unexpected localStorage keys. ${HOW_TO_FIX}`,
    ).toEqual([]);
    expect(await page.evaluate(() => Object.keys(sessionStorage)), 'sessionStorage is used').toEqual([]);
    expect(
      await page.evaluate(async () => (await indexedDB.databases?.())?.length ?? 0),
      'IndexedDB is used',
    ).toBe(0);
  });
}

test('changing a setting stores only interface choices, and still no cookie', async ({ page, context }) => {
  await page.goto('/');
  if (isPhoneHeader(page)) {
    // On a phone the switch is in the menu.
    await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await page.getByRole('switch', { name: 'Dark mode' }).click();
    await page.keyboard.press('Escape');
  } else {
    await page.getByRole('button', { name: /Switch to (dark|light) mode/ }).click();
  }
  const welcome = page.getByRole('button', { name: /close|dismiss|got it/i }).first();
  if (await welcome.isVisible().catch(() => false)) await welcome.click();

  // Not at once: a click made before the page is live is answered when it is
  // (src/lib/early-clicks.ts), which on a busy computer is after this line.
  await expect
    .poll(() => page.evaluate(() => Object.keys(localStorage)), {
      message: 'switching the theme should have stored the choice',
    })
    .toContain('ps.theme');
  const keys = await page.evaluate(() => Object.keys(localStorage));
  expect(
    keys.filter((key) => !INTERFACE_KEYS.has(key)),
    `unexpected localStorage keys. ${HOW_TO_FIX}`,
  ).toEqual([]);
  expect(await context.cookies(), `cookies were set. ${HOW_TO_FIX}`).toEqual([]);
});

test('talks only to this site, its developer hub and the LaunchNest and Wellknown badges', async ({
  page,
  baseURL,
}) => {
  const hosts = new Set<string>();
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol === 'http:' || url.protocol === 'https:') hosts.add(url.host);
  });
  for (const path of PAGES) await page.goto(path, { waitUntil: 'networkidle' });

  const here = new URL(baseURL!).host;
  // promptspend.dev is ours: it relays the mcptry badge so mcptry never sees a visitor.
  const badges = ['launchnest.io', 'wellknown.network', 'promptspend.dev'];
  const others = [...hosts].filter((host) => host !== here && !badges.includes(host));
  expect(others, `a request went somewhere unlisted. ${HOW_TO_FIX}`).toEqual([]);
});

test('a private token in the address is removed from it once the page has read it', async ({ page }) => {
  // Alert links arrive as /#alerts=<token>, or /?alerts=<token> in older
  // emails. The token must not sit in the address bar (and so in history,
  // screenshots and analytics) any longer than it takes the page to read it.
  // The last one arrives in a tab already on the site, where only the part
  // after the # changes.
  for (const link of [
    '/?alerts=TEST-TOKEN-NOT-REAL',
    '/#alerts=TEST-TOKEN-NOT-REAL',
    '/#alerts=TEST-TOKEN-AGAIN',
  ]) {
    await page.goto(link);
    await expect.poll(() => page.url(), { timeout: 10_000 }).not.toContain('TEST-TOKEN');
    await page.waitForLoadState('networkidle');
  }
});
