import { answerOutsideBadgesLocally, expect, test } from './lib/test';
import { openAgentRun } from './lib/agent-run';
import { APP_STORE_URL, GOOGLE_PLAY_URL } from '../../src/lib/links';
import { isPhoneHeader, menuSheet, openSteps, openView } from './lib/nav';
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
  { path: '/check-a-bill/', name: 'the bill checker' },
  { path: '/speech-to-text/', name: 'the speech-to-text prices' },
  { path: '/text-to-speech/', name: 'the text-to-speech prices' },
  { path: '/reranking/', name: 're-ranking prices' },
  { path: '/embed/', name: 'the embed page' },
] as const;

test.describe('the app', () => {
  for (const view of VIEWS) {
    test(`${view} fits its viewport`, async ({ page }) => {
      await page.goto('/');
      await openView(page, view);
      // The catalog loads over the network; wait for content, not a timer.
      await expect(page.locator('main')).toBeVisible();
      await page.waitForLoadState('networkidle');

      const offenders = await horizontalOverflow(page);
      expect(offenders, report('elements push the page sideways', offenders)).toEqual([]);
    });
  }

  test('the page ends at its footer', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.cost-card').first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    const below = await page.evaluate(() => {
      const footer = document.querySelector('footer')!.getBoundingClientRect().bottom + window.scrollY;
      return Math.round(document.documentElement.scrollHeight - footer);
    });
    // The phone's cost bar needs a little room of its own.
    expect(below, 'pixels of empty page below the footer').toBeLessThan(150);
  });

  // 24 is the most that get a bar each, 50 the slider's end, 200 the most a link can ask for.
  for (const turns of [12, 16, 50, 200]) {
    test(`an agent run of ${turns} steps can be read on a 320px screen`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await openAgentRun(page, { turns, paidToolCalls: 2 });
      const wide = await horizontalOverflow(page);
      expect(wide, report('elements push the page sideways', wide)).toEqual([]);

      const chart = (await page.locator('.run-chart').boundingBox())!;
      const stop = (await page.locator('.run-chart__stop').boundingBox())!;
      const marks = page.locator('.run-chart__column i, .run-chart__shape polygon');
      for (const mark of await marks.all()) {
        const box = (await mark.boundingBox())!;
        expect(box.width, 'wide enough to see').toBeGreaterThanOrEqual(4);
        expect(box.x).toBeGreaterThanOrEqual(chart.x - 1);
        expect(box.x + box.width, 'clear of the stop line').toBeLessThanOrEqual(stop.x + 1);
      }
      // The plan reads as solid and the rest as an outline, never the reverse.
      const fill = (name: string) =>
        page
          .locator(name)
          .first()
          .evaluate((mark) => {
            const style = getComputedStyle(mark);
            return mark.tagName === 'I' ? style.backgroundColor : style.fill;
          });
      const planned = await fill('.run-chart__planned, .run-chart__step:not(.is-extra) i');
      expect(planned).not.toBe(await fill('.run-chart__extra, .run-chart__step.is-extra i'));

      const labels = await page.locator('.run-chart .run-chart__cost').all();
      const boxes = await Promise.all(labels.map(async (label) => (await label.boundingBox())!));
      boxes.sort((a, b) => a.x - b.x);
      for (const [index, box] of boxes.slice(1).entries()) {
        const before = boxes[index]!;
        const apart =
          before.x + before.width <= box.x ||
          before.y >= box.y + box.height ||
          box.y >= before.y + before.height;
        expect(apart, 'the costs do not print over each other').toBe(true);
      }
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

  test('the folded steps and the open menu fit, with thumb-sized controls', async ({ page, isMobile }) => {
    test.skip(!isPhoneHeader(page), 'phones only');
    await page.goto('/');
    await openSteps(page);
    for (const stage of ['steps open', 'menu open']) {
      if (stage === 'menu open') {
        await page.getByRole('button', { name: 'Menu', exact: true }).click();
        await expect(menuSheet(page)).toBeVisible();
      }
      const wide = await horizontalOverflow(page);
      expect(wide, report(`${stage}: elements push the page sideways`, wide)).toEqual([]);
      if (!isMobile) continue;
      const small = await smallTouchTargets(page);
      expect(small, report(`${stage}: tap targets are under 44px`, small)).toEqual([]);
    }
  });

  test('a wide table never widens the page: it fits, or it scrolls itself', async ({ page }) => {
    await page.goto('/');
    await openView(page, 'Compare');
    await expect(page.locator('table.catalog')).toBeVisible();

    const state = await page.evaluate(() => {
      const table = document.querySelector('table.catalog');
      const wrap = table?.closest('.table-wrap');
      return {
        pageScrolls: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
        fits: wrap ? table!.getBoundingClientRect().right <= wrap.getBoundingClientRect().right + 1 : false,
        wrapScrolls: wrap ? getComputedStyle(wrap).overflowX : null,
      };
    });

    if (!state.fits) {
      expect(state.wrapScrolls, 'a table wider than its box needs to scroll').toMatch(/auto|scroll/);
    }
    expect(state.pageScrolls, 'the table must not widen the document').toBe(false);
  });

  test('on a phone every Compare row shows its prices without a sideways scroll', async ({ page }) => {
    test.skip((page.viewportSize()?.width ?? 0) >= 640, 'phones only');
    await page.goto('/');
    await openView(page, 'Compare');
    const row = page.locator('table.catalog tbody tr').first();
    await row.scrollIntoViewIfNeeded();
    for (const cell of ['.col-name', '.col-input', '.col-output', '.col-cost']) {
      await expect(row.locator(cell), `${cell} is on screen`).toBeInViewport({ ratio: 1 });
    }
    await expect(row.locator('.col-cost')).toContainText(/\$[\d,.]+/);
    await page.getByRole('button', { name: /^Show all/ }).click();
    expect(await page.locator('table.catalog tbody tr').count()).toBeGreaterThan(100);
  });

  test('on a wide screen the results stop below the header, not under it', async ({ page }) => {
    test.skip((page.viewportSize()?.width ?? 0) < 1080, 'one column below this width');
    await page.goto('/');
    await expect(page.locator('.cost-card').first()).toBeVisible();
    await page.evaluate(() => window.scrollTo({ top: 1000, behavior: 'instant' }));
    const clear = () =>
      page.evaluate(() => {
        const header = document.querySelector('.header')!.getBoundingClientRect();
        const results = document.querySelector('#panel-results')!.getBoundingClientRect();
        return Math.round(results.top - header.bottom);
      });
    await expect.poll(clear, 'space between the header and the results').toBeGreaterThanOrEqual(0);
    expect(await clear(), 'and the results are pinned, not scrolled away').toBeLessThan(60);
  });
});

test('the main navigation never squashes its items', async ({ page }) => {
  // They must keep their size; they used to shrink, wrap onto several lines and
  // overlap. A phone has the Menu instead, tested below.
  test.skip(isPhoneHeader(page), 'a phone has the Menu');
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
      .locator('.header .logo, .header .kbd-button, .header .menu-button')
      .evaluateAll((items) =>
        items.map((item) => {
          const box = item.getBoundingClientRect();
          return Math.round(box.top + box.height / 2);
        }),
      );
    expect(tops).toHaveLength(3);
    expect(Math.max(...tops) - Math.min(...tops), `${path}: a control wrapped`).toBeLessThan(8);

    await page.evaluate(() => window.scrollTo(0, 900));
    await expect(page.locator('.header'), `${path}: the header still covers the page`).not.toBeInViewport();
  }
});

test('the phone menu holds every section, and works from the keyboard', async ({ page }) => {
  test.skip(!isPhoneHeader(page), 'phones only');
  await page.goto('/');
  const button = page.getByRole('button', { name: 'Menu', exact: true });
  await button.focus();
  await page.keyboard.press('Enter');
  const sheet = menuSheet(page);
  for (const name of ['Estimate', 'Compare', 'Learn', 'Data & Alerts']) {
    await expect(sheet.getByRole('button', { name, exact: true })).toBeVisible();
  }
  await expect(sheet.getByRole('link', { name: 'Free Tiers' })).toHaveAttribute('href', /\/free-tiers\/$/);
  await expect(sheet.getByRole('link', { name: 'PromptSpend It' })).toHaveAttribute('href', /\/receipt\/$/);
  await expect(sheet.locator('[aria-current="page"]')).toHaveText('Estimate');

  // Tab stays inside the open menu, and Escape gives the button back its focus.
  for (let i = 0; i < 20; i += 1) {
    await page.keyboard.press('Tab');
    const inside = await page.evaluate(() => Boolean(document.activeElement?.closest('.header')));
    expect(inside, `Tab ${i + 1} left the open menu`).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(page.getByRole('button', { name: 'Menu', exact: true })).toBeFocused();
});

test('the logo and the model names in Compare open their pages', async ({ page }) => {
  await page.goto('/providers/cohere/free/');
  await page.getByRole('link', { name: 'PromptSpend home' }).click();
  await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/(\?.*)?$/);
  await openView(page, 'Compare');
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

  test('the answer is on the first screen of a model page and a comparison', async ({ page }) => {
    const height = page.viewportSize()!.height;
    const bottomOf = async (selector: string) => {
      const box = (await page.locator(selector).first().boundingBox())!;
      return box.y + box.height;
    };
    await page.goto('/models/claude-opus-5/');
    expect(await bottomOf('.price-card__figures')).toBeLessThan(height);
    await page.goto('/compare/claude-opus-5-vs-gpt-5-5/');
    // The smallest phone fits the start of the verdict; every other screen, all of it.
    const verdict = height > 700 ? '.pair-verdict' : '.pair-verdict__label';
    expect(await bottomOf(verdict)).toBeLessThan(height);
  });

  test('a long price list needs no sideways scrolling on a phone, and opens in full', async ({ browser }) => {
    // With scripts off: the list, its fold and its control are HTML and CSS.
    const context = await browser.newContext({ javaScriptEnabled: false });
    await answerOutsideBadgesLocally(context);
    const page = await context.newPage();
    await page.goto('/models/');
    const list = page.locator('.long');
    const rows = list.locator('tbody tr');
    const total = await rows.count();
    expect(total).toBeGreaterThan(100);
    const shown = () => rows.evaluateAll((all) => all.filter((row) => row.clientHeight > 0).length);

    if (page.viewportSize()!.width >= 640) {
      expect(await shown()).toBe(total);
      await context.close();
      return;
    }
    const cut = await list.locator('.tablewrap').evaluate((wrap) => wrap.scrollWidth - wrap.clientWidth);
    expect(cut, 'the list is wider than its box').toBeLessThanOrEqual(0);
    // No cell may run into another: the two halves of a row's second line are
    // separate cells placed side by side.
    const collisions = await rows.evaluateAll((all) =>
      all.flatMap((row) => {
        const [left, right] = ['.r-sub2', '.r-in'].map((cell) => {
          const range = document.createRange();
          range.selectNodeContents(row.querySelector(cell)!);
          return range.getBoundingClientRect();
        });
        const sameLine = left!.top < right!.bottom && right!.top < left!.bottom;
        return row.clientHeight > 0 && sameLine && left!.right > right!.left + 1 ? [row.textContent] : [];
      }),
    );
    expect(collisions).toEqual([]);

    expect(await shown()).toBe(25);
    await list.getByText(`Show all ${total} models`).click();
    expect(await shown()).toBe(total);
    await context.close();
  });

  test('a comparison switches to the bills with caching, without JavaScript', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    await answerOutsideBadgesLocally(context);
    const page = await context.newPage();
    await page.goto('/compare/claude-opus-5-vs-gpt-5-5/');
    const list = page.locator('[data-basis="list"]');
    const cached = page.locator('[data-basis="cache"]');
    await expect(list).toBeVisible();
    await expect(cached).toBeHidden();
    await page.getByRole('radio', { name: 'With caching' }).check();
    await expect(cached).toBeVisible();
    await expect(list).toBeHidden();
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
