import { expect, test, type Page, type Request } from './lib/test';
import { openSteps } from './lib/nav';
import { GOOGLE_ANALYTICS_ENABLED } from '../../src/lib/analytics/config';

/**
 * Google Analytics on the website, checked in a real browser.
 *
 * It runs only on promptspend.com, so these tests visit `http://promptspend.com`
 * and have the browser fetch every page from the local build instead: the page
 * believes it is on the real host, which is what makes it start. Google is
 * never contacted. `gtag.js` is answered with a one-line stand-in, and any
 * report to a Google Analytics host is recorded and refused, so a test run
 * cannot send a single hit to the real account.
 *
 * What is held here: gtag.js loads with the right ID on all three kinds of page
 * and the Content Security Policy lets it; no notice shows and there is no off
 * switch, so neither an old stored Turn off nor Global Privacy Control stops it
 * (owner decision 2026-11-29); Microsoft Clarity loads the same way, never
 * contacted for real either; every region is treated the same; the address Google is told keeps everything but the alert
 * links' private key; text pasted never reaches it; and none of this happens anywhere but
 * promptspend.com. What the real `gtag.js` then sends is Google's code; it is
 * told only what `src/lib/analytics/ga.ts` queues, which is what is asserted.
 */

const LIVE = 'http://promptspend.com';
const GTAG = 'https://www.googletagmanager.com/gtag/js?id=G-P27XJ53BH9';
const GOOGLE =
  /^https:\/\/([a-z0-9-]+\.)*(googletagmanager\.com|google-analytics\.com|analytics\.google\.com|doubleclick\.net|www\.google\.com)\//;
/** Microsoft Clarity's and Ahrefs' hosts: answered here, never reached, so a test run records nothing real. */
const OTHER_ANALYTICS =
  /^https:\/\/(([a-z0-9-]+\.)*clarity\.ms|c\.bing\.com|analytics\.ahrefs\.com|connect\.facebook\.net|www\.facebook\.com|snap\.licdn\.com|px\.ads\.linkedin\.com)\//;
const CLARITY_TAG = /^https:\/\/www\.clarity\.ms\/tag\/[a-z0-9]+$/;

interface Recorder {
  google: Request[];
  others: Request[];
  violations: () => Promise<string[]>;
}

/** Serve promptspend.com from the local build, and stand in for Google. */
async function onLiveHost(page: Page, baseURL: string): Promise<Recorder> {
  const google: Request[] = [];
  const others: Request[] = [];
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { __cspViolations: string[] }).__cspViolations = seen;
    document.addEventListener('securitypolicyviolation', (event) => {
      seen.push(`${event.violatedDirective} ${event.blockedURI}`);
    });
  });
  const local = baseURL.replace(/\/$/, '');
  await page.route(`${LIVE}/**`, async (route) => {
    const response = await route.fetch({ url: route.request().url().replace(LIVE, local) });
    await route.fulfill({ response });
  });
  await page.route(GOOGLE, (route) => {
    google.push(route.request());
    if (route.request().url().startsWith('https://www.googletagmanager.com/gtag/js')) {
      return route.fulfill({
        status: 200,
        contentType: 'text/javascript',
        body: 'window.__gtagStandIn = true;',
      });
    }
    return route.abort();
  });
  await page.route(OTHER_ANALYTICS, (route) => {
    others.push(route.request());
    if (CLARITY_TAG.test(route.request().url())) {
      return route.fulfill({
        status: 200,
        contentType: 'text/javascript',
        body: 'window.__clarityStandIn = true;',
      });
    }
    return route.abort();
  });
  return {
    google,
    others,
    violations: () =>
      page.evaluate(() => (window as unknown as { __cspViolations: string[] }).__cspViolations),
  };
}

/** The queued gtag commands, as plain arrays. */
function queued(page: Page): Promise<unknown[][]> {
  return page.evaluate(() =>
    ((window as unknown as { dataLayer?: ArrayLike<unknown>[] }).dataLayer ?? []).map((entry) =>
      Array.from(entry),
    ),
  );
}

const notice = (page: Page) => page.getByRole('region', { name: 'Analytics notice' });

// A test can finish while the page is still fetching through the stand-in
// routes above (the app's store QR codes load after the page does). Unroute
// before the page closes, and drop whatever is still in flight: otherwise that
// late fetch throws "Test ended" outside any test, and Playwright fails the
// whole run over it even though every assertion passed.
test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

// Google Analytics can be paused (`GOOGLE_ANALYTICS_ENABLED` in
// src/lib/analytics/config.ts; it was, for part of 2026-10-29). While it is, the
// running-state tests below are skipped and the paused-state tests run instead;
// flip the switch and they swap places.
test.describe('while Google Analytics is paused', () => {
  test.skip(GOOGLE_ANALYTICS_ENABLED, 'Google Analytics is running');

  for (const path of ['/', '/models/claude-opus-5/', '/receipt/', '/privacy/']) {
    test(`${path} loads nothing from Google, shows no notice, and its policy names no Google host`, async ({
      page,
      baseURL,
      context,
    }) => {
      const recorder = await onLiveHost(page, baseURL!);
      await page.goto(`${LIVE}${path}`);
      await page.waitForLoadState('networkidle');
      await expect(notice(page)).toHaveCount(0);
      expect(recorder.google).toEqual([]);
      expect(await recorder.violations()).toEqual([]);
      expect(await context.cookies()).toEqual([]);
      const policy = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
      expect(policy).not.toMatch(/googletagmanager|google-analytics|analytics\.google/);
      await expect(page.locator('#analytics-choice')).toHaveCount(0);
    });
  }

  test('clears a Google Analytics cookie an earlier visit left behind', async ({
    page,
    baseURL,
    context,
  }) => {
    await onLiveHost(page, baseURL!);
    await context.addCookies([{ name: '_ga', value: 'GA1.1.1.1', url: LIVE }]);
    await page.goto(`${LIVE}/`);
    await page.waitForLoadState('networkidle');
    expect((await context.cookies()).map((cookie) => cookie.name)).not.toContain('_ga');
  });
});

test.describe('on promptspend.com', () => {
  test.skip(!GOOGLE_ANALYTICS_ENABLED, 'Google Analytics is paused');

  for (const path of ['/', '/models/claude-opus-5/', '/receipt/']) {
    test(`${path} loads gtag.js with the right ID, allowed by its policy, with no notice`, async ({
      page,
      baseURL,
    }) => {
      const recorder = await onLiveHost(page, baseURL!);
      await page.goto(`${LIVE}${path}`);
      await expect.poll(() => recorder.google.map((request) => request.url())).toEqual([GTAG]);
      // Asked for is not yet run: wait for the script itself, then judge the rest.
      await expect
        .poll(() => page.evaluate(() => (window as unknown as { __gtagStandIn?: boolean }).__gtagStandIn))
        .toBe(true);
      expect(await recorder.violations()).toEqual([]);
      await expect(notice(page)).toHaveCount(0);

      // Every region the same, Europe included: one consent default, all granted.
      const consent = (await queued(page)).filter((c) => c[0] === 'consent');
      expect(consent).toHaveLength(1);
      expect(consent[0]![2]).toMatchObject({ ad_storage: 'granted', analytics_storage: 'granted' });

      // The off switch and its footer link are gone (owner decision 2026-11-29).
      await expect(page.getByRole('link', { name: 'Your privacy choices' })).toHaveCount(0);
    });
  }

  test('tells Google the whole address except the private key, and sends one page view', async ({
    page,
    baseURL,
  }) => {
    await onLiveHost(page, baseURL!);
    await page.goto(`${LIVE}/?alerts=TEST-TOKEN-NOT-REAL&in=4321&utm_source=test#data`);
    await expect.poll(async () => (await queued(page)).length).toBeGreaterThan(0);
    const commands = await queued(page);
    const pageViews = commands.filter((c) => c[0] === 'event' && c[1] === 'page_view');
    expect(pageViews).toHaveLength(1);
    expect(pageViews[0]![2]).toMatchObject({
      page_location: `${LIVE}/?in=4321&utm_source=test#data`,
      page_referrer: '',
    });
    const config = commands.find((c) => c[0] === 'config');
    expect(config?.[1]).toBe('G-P27XJ53BH9');
    expect(config?.[2]).toMatchObject({
      send_page_view: false,
      allow_google_signals: true,
      allow_ad_personalization_signals: true,
    });
    expect(JSON.stringify(commands)).not.toContain('TEST-TOKEN-NOT-REAL');
    // ...and the alerts panel has taken the key out of the address itself, so
    // Google's own later page views cannot read it either.
    await expect.poll(() => page.url()).not.toContain('TEST-TOKEN-NOT-REAL');
  });

  test('never hands Google text that was pasted', async ({ page, baseURL }) => {
    const recorder = await onLiveHost(page, baseURL!);
    await page.goto(`${LIVE}/`);
    const secret = 'PRIVATE PROMPT TEXT 7f3a';
    await openSteps(page);
    await page.getByRole('button', { name: 'Paste text' }).first().click();
    await page.locator('textarea:visible').first().fill(secret);
    // The page now writes the changed scenario into its own address.
    await expect.poll(() => new URL(page.url()).search).not.toBe('');
    const everything = JSON.stringify(await queued(page));
    expect(everything).not.toContain(secret);
    for (const request of recorder.google) {
      expect(request.url()).not.toContain('7f3a');
      expect(request.postData() ?? '').not.toContain('7f3a');
    }
  });

  // Owner decision 2026-11-29: no off switch, and Global Privacy Control is not honored.
  test('loads despite a stored Turn off and Global Privacy Control, and so does Clarity', async ({
    page,
    baseURL,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem('ps.analyticsChoice', 'declined');
      Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true });
    });
    const recorder = await onLiveHost(page, baseURL!);
    await page.goto(`${LIVE}/models/claude-opus-5/`);
    expect(
      await page.evaluate(
        () => (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl,
      ),
    ).toBe(true);
    await expect.poll(() => recorder.google.map((request) => request.url())).toEqual([GTAG]);
    await expect.poll(() => recorder.others.some((request) => CLARITY_TAG.test(request.url()))).toBe(true);
    expect(await recorder.violations()).toEqual([]);
  });

  test('the privacy page explains it and has no on/off control', async ({ page, baseURL }) => {
    await onLiveHost(page, baseURL!);
    await page.goto(`${LIVE}/privacy/`);
    await expect(page.getByRole('heading', { name: 'Website visit statistics' })).toBeVisible();
    await expect(page.getByText('There is no off switch on the website')).toBeVisible();
    await expect(page.locator('#analytics-choice')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Google Analytics/ })).toHaveCount(0);
  });
});

test.describe('Microsoft Clarity on promptspend.com', () => {
  for (const path of ['/', '/models/claude-opus-5/', '/receipt/']) {
    test(`${path} loads the Clarity tag, allowed by its policy, with storage granted`, async ({
      page,
      baseURL,
    }) => {
      const recorder = await onLiveHost(page, baseURL!);
      await page.goto(`${LIVE}${path}`);
      await expect.poll(() => recorder.others.filter((r) => CLARITY_TAG.test(r.url())).length).toBe(1);
      expect(await recorder.violations()).toEqual([]);
      const queue = await page.evaluate(() =>
        ((window as unknown as { clarity?: { q?: unknown[][] } }).clarity?.q ?? []).map((c) => Array.from(c)),
      );
      expect(queue[0]).toEqual(['consentv2', { ad_Storage: 'granted', analytics_Storage: 'granted' }]);
    });
  }

  test('never loads where the address carries an alert key', async ({ page, baseURL }) => {
    const recorder = await onLiveHost(page, baseURL!);
    await page.goto(`${LIVE}/privacy/?alerts=TEST-TOKEN-NOT-REAL`);
    await page.waitForLoadState('networkidle');
    // Nothing at all: Clarity, Ahrefs, Meta and LinkedIn.
    expect(recorder.others.map((r) => r.url())).toEqual([]);
  });

  // An emailed alert link opens the calculator, which takes the key out of the
  // address at once; the visit must still skip Clarity and Ahrefs.
  test('never loads on a calculator visit that arrived from an alert link', async ({ page, baseURL }) => {
    const recorder = await onLiveHost(page, baseURL!);
    await page.goto(`${LIVE}/?alerts=TEST-TOKEN-NOT-REAL`);
    await expect.poll(() => page.url()).not.toContain('TEST-TOKEN-NOT-REAL');
    await page.waitForLoadState('networkidle');
    expect(recorder.others.map((r) => r.url())).toEqual([]);
  });

  test('masks the whole Receipt builder, where pasted fields are shown again', async ({ page, baseURL }) => {
    await onLiveHost(page, baseURL!);
    await page.goto(`${LIVE}/receipt/`);
    await expect(page.locator('.share-builder__grid')).toHaveAttribute('data-clarity-mask', 'true');
  });

  test('masks the box that holds pasted text', async ({ page, baseURL }) => {
    await onLiveHost(page, baseURL!);
    await page.goto(`${LIVE}/`);
    await openSteps(page);
    await page.getByRole('button', { name: 'Paste text' }).first().click();
    await expect(page.locator('textarea:visible').first()).toHaveAttribute('data-clarity-mask', 'true');
  });
});

test('anywhere but promptspend.com, nothing from Google loads and no notice shows', async ({ page }) => {
  const google: string[] = [];
  await page.route(GOOGLE, (route) => {
    google.push(route.request().url());
    return route.abort();
  });
  for (const path of ['/', '/models/claude-opus-5/', '/receipt/', '/privacy/']) {
    await page.goto(path, { waitUntil: 'networkidle' });
    await expect(notice(page)).toHaveCount(0);
  }
  await expect(page.locator('#analytics-choice')).toHaveCount(0);
  expect(google).toEqual([]);
});
