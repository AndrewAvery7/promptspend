import { answerOutsideBadgesLocally, expect, test } from './lib/test';
import { APP_STORE_URL, GOOGLE_PLAY_URL } from '../../src/lib/links';
import { horizontalOverflow, report, smallTouchTargets, tinyText } from './lib/audit';

/**
 * Mobile layout, checked on every commit instead of by squinting.
 *
 * The unit suite proves the cost engine is right and the copy is present. It
 * runs in jsdom, which has no layout engine at all — it cannot tell you that
 * the rate table pushes the page sideways at 320px, or that a checkbox is 20px
 * under a thumb. Both of those shipped here and both were found by a person.
 *
 * Every check runs on every project in `playwright.config.ts`, so a regression
 * at one width fails loudly and names the element.
 */

/** The app's four views, reached through the nav rather than by URL. */
const VIEWS = ['Estimate', 'Compare', 'Learn', 'Data & Alerts'] as const;

/** Generated pages — now the majority of what a visitor lands on. */
const GENERATED = [
  { path: '/receipt/', name: 'the Receipt page' },
  { path: '/models/', name: 'model index' },
  { path: '/models/claude-opus-5/', name: 'a model page' },
  { path: '/providers/anthropic/', name: 'a provider page' },
  { path: '/compare/', name: 'the comparison index' },
  { path: '/app/', name: 'the apps page' },
  { path: '/free-tiers/', name: 'the free-tier comparison' },
  { path: '/changes/', name: 'the price changes page' },
  { path: '/token-counter/', name: 'the token counter' },
  { path: '/claude-token-cost-calculator/', name: 'the Claude calculator' },
  { path: '/providers/cohere/free/', name: 'a free-tier page' },
] as const;

test.describe('the app', () => {
  for (const view of VIEWS) {
    test(`${view} fits its viewport`, async ({ page }) => {
      await page.goto('/');
      await page.getByRole('button', { name: view, exact: true }).click();
      // The catalog loads over the network; wait for content, not a timer.
      await expect(page.locator('main')).toBeVisible();
      await page.waitForLoadState('networkidle');

      const offenders = await horizontalOverflow(page);
      expect(offenders, report('elements push the page sideways', offenders)).toEqual([]);
    });
  }

  test('every tap target is big enough for a thumb', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'the 44px rules live behind @media (pointer: coarse)');
    await page.goto('/');
    await expect(page.locator('main')).toBeVisible();
    await page.waitForLoadState('networkidle');

    const offenders = await smallTouchTargets(page);
    expect(offenders, report('tap targets are under 44px', offenders)).toEqual([]);
  });

  test('nothing renders below 12px', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('main')).toBeVisible();
    await page.waitForLoadState('networkidle');

    const offenders = await tinyText(page);
    expect(offenders, report('pieces of text are under 12px', offenders)).toEqual([]);
  });

  test('a wide table scrolls itself, not the page', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Compare', exact: true }).click();
    await expect(page.locator('table.catalog')).toBeVisible();

    const state = await page.evaluate(() => {
      const table = document.querySelector('table.catalog');
      const wrap = table?.closest('.table-wrap');
      return {
        pageScrolls: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
        wrapScrolls: wrap ? getComputedStyle(wrap).overflowX : null,
      };
    });

    expect(state.wrapScrolls, 'the table needs a scrolling container').toMatch(/auto|scroll/);
    expect(state.pageScrolls, 'the table must not widen the document').toBe(false);
  });
});

test('the main navigation scrolls instead of squashing its items', async ({ page }) => {
  // On a phone the six nav items do not fit. They must keep their size and
  // scroll sideways; they used to shrink, wrap onto several lines and overlap.
  await page.goto('/');
  const boxes = await page.locator('nav[aria-label="Main"] > *').evaluateAll((items) =>
    items.map((item) => {
      const box = item.getBoundingClientRect();
      return { left: box.left, right: box.right, height: box.height, text: item.textContent ?? '' };
    }),
  );
  expect(boxes.length).toBeGreaterThanOrEqual(6);
  for (let i = 1; i < boxes.length; i += 1) {
    expect(boxes[i]!.left, `${boxes[i]!.text} overlaps ${boxes[i - 1]!.text}`).toBeGreaterThanOrEqual(
      boxes[i - 1]!.right - 0.5,
    );
  }
  const tallest = Math.max(...boxes.map((box) => box.height));
  const shortest = Math.min(...boxes.map((box) => box.height));
  expect(tallest - shortest, 'a nav item has wrapped onto a second line').toBeLessThan(2);
  await expect(
    page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Free Tiers' }),
  ).toHaveAttribute('href', /\/free-tiers\/$/);
});

test('on a phone the header keeps its controls on one row and scrolls away', async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) > 760, 'phones only');
  for (const path of ['/', '/providers/cohere/free/']) {
    await page.goto(path);
    const search = page.getByRole('button', { name: /^Search/ });
    await expect(search).toBeVisible();
    await expect(page.locator('.kbd-button kbd'), 'a phone has no Ctrl key').toBeHidden();
    const tops = await page
      .locator('.header .logo, .header .kbd-button, .header .icon-button')
      .evaluateAll((items) =>
        items.map((item) => {
          const box = item.getBoundingClientRect();
          return Math.round(box.top + box.height / 2);
        }),
      );
    expect(tops).toHaveLength(4);
    expect(Math.max(...tops) - Math.min(...tops), `${path}: a control wrapped`).toBeLessThan(8);

    await page.evaluate(() => window.scrollTo(0, 900));
    await expect(page.locator('.header'), `${path}: the header still covers the page`).not.toBeInViewport();
  }
});

test('the logo and the model names in Compare open their pages', async ({ page }) => {
  await page.goto('/providers/cohere/free/');
  await page.getByRole('link', { name: 'PromptSpend home' }).click();
  await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/(\?.*)?$/);
  // The home page is drawn before its buttons work; a click before then is lost.
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  const names = page.locator('table.catalog a.model-name');
  await expect(names.first()).toBeVisible();
  const ink = await names
    .first()
    .evaluate((a) => [getComputedStyle(a).color, getComputedStyle(a.parentElement!).color]);
  expect(ink[0], 'the default link blue is unreadable in dark mode').toBe(ink[1]);
  // Every link, not a sample: a name that opens a missing page is worse than plain text.
  const paths = await names.evaluateAll((links) => links.map((a) => (a as HTMLAnchorElement).pathname));
  expect(paths.length).toBeGreaterThan(20);
  // By canonical address, not status: the preview server answers a missing
  // path with the calculator and a 200.
  const missing = await page.evaluate(
    async (all) =>
      (await Promise.all(all.map(async (path) => ({ path, html: await (await fetch(path)).text() }))))
        .filter(({ path, html }) => !new RegExp(`rel="canonical" href="[^"]*${path}"`).test(html))
        .map(({ path }) => path),
    paths,
  );
  expect(missing).toEqual([]);
});

test.describe('the generated pages', () => {
  for (const { path, name } of GENERATED) {
    test(`${name} fits its viewport`, async ({ page }) => {
      const response = await page.goto(path);
      expect(response?.status(), `${path} should exist`).toBe(200);

      const offenders = await horizontalOverflow(page);
      expect(offenders, report('elements push the page sideways', offenders)).toEqual([]);

      const small = await tinyText(page);
      expect(small, report('pieces of text are under 12px', small)).toEqual([]);
    });
  }

  test('a model page is readable with no JavaScript at all', async ({ browser }) => {
    // These pages ship none, and that is the point: they have to be complete
    // in the HTML for a crawler and for anyone on a hostile network.
    const context = await browser.newContext({ javaScriptEnabled: false });
    await answerOutsideBadgesLocally(context);
    const page = await context.newPage();
    await page.goto('/models/claude-opus-5/');

    await expect(page.getByRole('heading', { level: 1 })).toContainText('pricing');
    await expect(page.getByText('$5', { exact: false }).first()).toBeVisible();
    const offenders = await horizontalOverflow(page);
    expect(offenders, report('elements push the page sideways', offenders)).toEqual([]);

    await context.close();
  });

  test('a free-tier page still fits with every quote opened, and works without JavaScript', async ({
    browser,
  }) => {
    // The vendors' own words sit in <details> blocks, closed by default. Long
    // unbroken text - a URL inside a quote - is exactly what pushes a phone
    // sideways, and it only shows once a reader opens one.
    const context = await browser.newContext({ javaScriptEnabled: false });
    await answerOutsideBadgesLocally(context);
    const page = await context.newPage();
    const response = await page.goto('/providers/zai/free/');
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('free');

    const summaries = page.locator('details.quote summary');
    const count = await summaries.count();
    expect(count).toBeGreaterThan(0);
    for (let i = 0; i < count; i += 1) await summaries.nth(i).click();
    await expect(page.locator('details.quote[open]')).toHaveCount(count);

    const offenders = await horizontalOverflow(page);
    expect(offenders, report('elements push the page sideways', offenders)).toEqual([]);
    await context.close();
  });

  test('the apps page is readable with no JavaScript at all', async ({ browser, isMobile }) => {
    // Most people reach it from a store listing, a QR code or a shared link on
    // a phone, so the store links have to work before anything else loads.
    const context = await browser.newContext({ javaScriptEnabled: false });
    await answerOutsideBadgesLocally(context);
    const page = await context.newPage();
    await page.goto('/app/');

    await expect(page.getByRole('heading', { level: 1 })).toContainText('iPhone and Android');
    const appStore = page.getByRole('link', { name: 'Download on the App Store' });
    const googlePlay = page.getByRole('link', { name: 'Get it on Google Play' });
    await expect(appStore).toBeVisible();
    await expect(appStore).toHaveAttribute('href', APP_STORE_URL);
    await expect(googlePlay).toBeVisible();
    await expect(googlePlay).toHaveAttribute('href', GOOGLE_PLAY_URL);

    // A phone cannot scan its own screen, so the QR codes are for a computer
    // only. By class, not role: a role query skips hidden elements, so it would
    // find nothing on a phone and pass whether the rule worked or not.
    const qr = page.locator('.store-qr__code');
    await expect(qr).toHaveCount(2);
    if (isMobile) await expect(qr.first()).toBeHidden();
    else await expect(qr.first()).toBeVisible();

    const offenders = await horizontalOverflow(page);
    expect(offenders, report('elements push the page sideways', offenders)).toEqual([]);

    await context.close();
  });
});
