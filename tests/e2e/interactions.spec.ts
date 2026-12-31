import { expect, test } from './lib/test';
import { isPhoneHeader, menuSheet, openSteps, openView } from './lib/nav';

/**
 * The handful of interactions whose failure mode is layout rather than logic.
 *
 * Deliberately small. Everything that can be proved in jsdom already is, and
 * duplicating it here would buy nothing but a slower, flakier suite. What
 * belongs here is what needs a real layout engine: a popover that has to be on
 * screen, a control that has to be reachable under a thumb.
 */

test('the CHECK popover opens fully on screen, at any width', async ({ page }) => {
  await page.goto('/');
  await openView(page, 'Compare');
  await expect(page.locator('table.catalog')).toBeVisible();

  const badge = page.getByRole('button', { name: 'Why this price is flagged' }).first();
  const count = await page.getByRole('button', { name: 'Why this price is flagged' }).count();
  test.skip(count === 0, 'no flagged rows in this catalog');

  await badge.click();
  const note = page.getByRole('note');
  await expect(note).toBeVisible();

  // It used to be clipped by the scrolling model picker, and positioning it
  // against a trigger scrolled out of view put it off-screen entirely.
  const fits = await note.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return {
      top: r.top >= -0.5,
      bottom: r.bottom <= window.innerHeight + 0.5,
      left: r.left >= -0.5,
      right: r.right <= window.innerWidth + 0.5,
    };
  });
  expect(fits, 'the note must be fully within the viewport').toEqual({
    top: true,
    bottom: true,
    left: true,
    right: true,
  });
});

test('the LaunchNest, Fazier, PeerPush, Makerora and Evershipped badges are in the HTML, and on screen exactly once', async ({
  page,
  request,
}) => {
  // Their verifiers read the page without running scripts, so the links have
  // to be in the HTML as served - not only in what React draws.
  const html = await (await request.get('/')).text();
  expect(html).toContain('href="https://launchnest.io/p/promptspend"');
  expect(html).toContain('href="https://fazier.com/launches/promptspend"');
  expect(html).toContain('href="https://peerpush.com/p/promptspend"');
  expect(html).toContain('href="https://themakerora.com/product/promptspend"');
  expect(html).toContain('href="https://evershipped.com/p/promptspend?');

  // React replaces those copies on mount and the footer draws its own: one, not two.
  await page.goto('/');
  await expect(page.locator('main')).toBeVisible();
  const links = page.locator('a[href="https://launchnest.io/p/promptspend"]');
  await expect(links).toHaveCount(1);
  await expect(links.locator('img')).toHaveAttribute(
    'src',
    /^https:\/\/launchnest\.io\/badge\/promptspend\.svg\?variant=featured/,
  );
  const fazier = page.locator('a[href="https://fazier.com/launches/promptspend"]');
  await expect(fazier).toHaveCount(1);
  await expect(fazier.locator('img')).toHaveAttribute('src', /\/fazier-badge-(light|dark)\.svg$/);
  const peerpush = page.locator('a[href="https://peerpush.com/p/promptspend"]');
  await expect(peerpush).toHaveCount(1);
  await expect(peerpush.locator('img')).toHaveAttribute('src', /\/peerpush-badge\.svg$/);
  const makerora = page.locator('a[href="https://themakerora.com/product/promptspend"]');
  await expect(makerora).toHaveCount(1);
  await expect(makerora.locator('img')).toHaveAttribute('src', /\/makerora-badge\.svg$/);
  const evershipped = page.locator('a[href^="https://evershipped.com/p/promptspend"]');
  await expect(evershipped).toHaveCount(1);
  await expect(evershipped.locator('img')).toHaveAttribute('src', /\/evershipped-badge-(light|dark)\.svg$/);
});

test('Clear all empties the selection and leaves the workload alone', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('main')).toBeVisible();
  await page.waitForLoadState('networkidle');

  const turns = page.getByLabel(/turns/i).first();
  const before = (await turns.count()) > 0 ? await turns.inputValue() : null;

  await expect(page.getByRole('button', { name: 'Clear all' })).toBeVisible();
  await page.getByRole('button', { name: 'Clear all' }).click();

  // The count goes to zero and the button retires, having nothing left to do.
  await expect(page.locator('.selection-count')).toContainText('0 of 4');
  await expect(page.getByRole('button', { name: 'Clear all' })).toHaveCount(0);

  // Changing which models you compare is not starting over: the scenario stays.
  if (before !== null) expect(await turns.inputValue()).toBe(before);
});

test('the ticker leaves room under itself at every width', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.ticker')).toBeVisible();

  const gap = await page.evaluate(() => {
    const ticker = document.querySelector('.ticker')?.getBoundingClientRect();
    const logo = document.querySelector('.logo')?.getBoundingClientRect();
    return ticker && logo ? Math.round(logo.top - ticker.bottom) : null;
  });

  // Raised three times before it took, because two media queries reset the
  // padding and only the base rule was being edited.
  expect(gap, 'the header must not sit flush against the ticker').not.toBeNull();
  expect(gap!).toBeGreaterThanOrEqual(8);
});

/**
 * The copy button actually puts the command on the clipboard.
 *
 * `navigator.clipboard.writeText` needs a secure context AND transient user
 * activation, so this cannot be checked by calling `.click()` from a console:
 * a synthetic click has no activation and the write is refused. Only a trusted
 * event proves the thing works, which is exactly what Playwright produces.
 *
 * Worth a test rather than a look because the failure is quiet — the button
 * still depresses, and a user pastes whatever was on the clipboard before.
 */
test('the install command copy button writes to the clipboard', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'clipboard permissions are chromium-specific here');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');

  // Data & Alerts rather than the landing hero: the hero aside used to carry the
  // MCP install command and now advertises all four surfaces without a command,
  // because every install route lives together on that panel instead.
  await openView(page, 'Data & Alerts');
  await page.locator('.build-grid').waitFor();
  await page.locator('.build-grid .copy-button').first().click();

  await expect(page.locator('.toast')).toContainText('Install command copied');
  const clipboard = await page.evaluate(() => navigator.clipboard.readText());
  expect(clipboard).toBe('claude mcp add promptspend -- npx -y @promptspend/mcp');
});

/**
 * The phone apps claim `/estimate/`, not `/`, so the shared link has to use it
 * or it never opens the app. In a browser the same link must still land on the
 * calculator with the scenario restored.
 */
test('the Share button copies a link the phone apps open', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'clipboard permissions are chromium-specific here');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/?m=claude-sonnet-5&t=9&sys=1234');
  await page.getByRole('button', { name: 'Share this estimate' }).click();
  await expect(page.locator('.toast')).toContainText('Scenario link copied');

  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(new URL(link).pathname).toBe('/estimate/');
  await page.goto(link);
  await expect(page).toHaveURL((url) => url.pathname === '/' && url.searchParams.get('t') === '9');
  await expect(page).toHaveURL(/sys=1234/);
});

/**
 * No two labels on the value map may overlap.
 *
 * They did: the frontier models sit within a few capability points and a couple
 * of dollars of each other, and every label was drawn 15px above its dot with
 * no regard for what was already there, so four names printed through one
 * another. Placement now tries four positions and drops a label that fits
 * nowhere.
 *
 * Measured on screen, not estimated, because the placement code estimates
 * — if that estimate drifts from what the font actually does, this is the thing
 * that notices. It regresses quietly the next time a model lands near a crowded
 * corner, which is why it is a test rather than a look.
 */
test('the value map never prints one model label through another', async ({ page }) => {
  await page.goto('/');
  await openView(page, 'Compare');
  // Wait for the labels themselves, not just the frame around them. An earlier
  // version of this test asserted the svg was visible and then measured before
  // the catalog had loaded: it found zero labels, zero pairs, and passed while
  // the built site had four clashes. The count assertion is what stops a green
  // result meaning nothing was looked at.
  const labels = page.locator('.value-map svg text[font-weight="600"]');
  await expect(labels.first()).toBeVisible();
  expect(await labels.count(), 'no labels were drawn, so nothing was checked').toBeGreaterThan(4);

  const overlaps = await page.evaluate(() => {
    // Read the rect properties explicitly. A rect exposes x/y/width/height as
    // prototype accessors, not own enumerable properties, so spreading one
    // copies nothing and every comparison silently comes out false. That is how
    // the first version of this test passed against a chart with four visible
    // collisions on screen.
    //
    // Measured where the text is *drawn* (`getBoundingClientRect`), not in each
    // element's own coordinates (`getBBox`). The y-axis title is rotated with a
    // transform, and `getBBox` ignores that: it reports the title as a wide,
    // flat box lying across the plot's left edge, where it never is. For as long
    // as no label sat in that phantom box the difference was invisible. It
    // surfaced the day two cheap, mid-scale models (GPT-6 Luna, MiMo V2.6 Flash)
    // were scored and their labels landed there, and the test failed on a
    // collision that the screen does not have. On screen the title is a 13px
    // strip in the gutter, and labels are kept out of the gutter by placement.
    const measure = (t: Element) => {
      const r = t.getBoundingClientRect();
      return { name: t.textContent ?? '', x: r.x, y: r.y, w: r.width, h: r.height };
    };
    const all = [...document.querySelectorAll('.value-map svg text')];
    const labels = all.filter((t) => t.getAttribute('font-weight') === '600').map(measure);
    // Everything else that is drawn: axis tick numbers and axis titles. A model
    // name printed over the y-axis "70" is exactly as unreadable as one printed
    // over another model, and the label-versus-label check cannot see it.
    const furniture = all.filter((t) => t.getAttribute('font-weight') !== '600').map(measure);

    const hits = (a: ReturnType<typeof measure>, b: ReturnType<typeof measure>) =>
      a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

    const points = [...document.querySelectorAll('.value-map__point')];
    const nameOf = (point: Element) => (point.getAttribute('aria-label') ?? '').split(', $')[0]!;
    const dots = points.map((point) => ({
      ...measure(point.querySelector('circle:last-of-type')!),
      name: nameOf(point),
    }));
    const chosen = new Set(points.filter((p) => p.getAttribute('aria-pressed') === 'true').map(nameOf));

    const clashes: string[] = [];
    for (let i = 0; i < labels.length; i += 1) {
      const a = labels[i]!;
      if (!Number.isFinite(a.x) || !Number.isFinite(a.w)) {
        clashes.push(`${a.name} could not be measured`);
        continue;
      }
      for (let j = i + 1; j < labels.length; j += 1) {
        if (hits(a, labels[j]!)) clashes.push(`${a.name} over ${labels[j]!.name}`);
      }
      // Nor over another model's dot, unless the reader chose the model named.
      if (!chosen.has(a.name)) {
        for (const dot of dots) if (dot.name !== a.name && hits(a, dot)) clashes.push(`${a.name} over a dot`);
      }
      for (const f of furniture) {
        if (f.name.trim() && hits(a, f)) clashes.push(`${a.name} over axis text "${f.name}"`);
      }
    }
    return clashes;
  });

  expect(overlaps, `overlapping labels: ${overlaps.join(', ')}`).toEqual([]);
});

/**
 * The chart's caption tells the reader to hover or tab a dot for its details,
 * so both routes have to actually show them.
 *
 * Focus was setting the hover state to (0, 0) while the tooltip renders only
 * when `x > 0`, so tabbing a dot displayed nothing at all. The aria-label
 * carried the same information, which is why it survived an axe pass and a
 * manual read: a screen reader was never affected, only a sighted person using
 * a keyboard.
 */
/**
 * The build draws the header into the page, so its buttons are on screen before
 * the price list that the app waits for. Held back here until after the click,
 * because on a fast machine the gap is too short to hit on purpose.
 */
test('a click on Compare before the prices arrive still opens Compare', async ({ page }) => {
  let release = () => {};
  const clicked = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/data/pricing.json*', async (route) => {
    await clicked;
    await route.continue();
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => 'psEarlyClick' in window);
  // On a phone the way to Compare is the Menu button, so that is the early tap.
  const phone = isPhoneHeader(page);
  await page.getByRole('button', { name: phone ? 'Menu' : 'Compare', exact: true }).click();
  await expect(page.locator('table.catalog'), 'nothing is live yet').toHaveCount(0);
  release();
  if (phone) await menuSheet(page).getByRole('button', { name: 'Compare', exact: true }).click();
  await expect(page.locator('table.catalog')).toBeVisible();
});

test('a button pressed before the page is live and let go after still works', async ({ page }) => {
  let release = () => {};
  const pressed = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/data/pricing.json*', async (route) => {
    await pressed;
    await route.continue();
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => 'psEarlyClick' in window);
  const phone = isPhoneHeader(page);
  const button = page.getByRole('button', { name: phone ? 'Menu' : 'Switch to dark mode', exact: true });
  const box = (await button.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  release();
  await expect(page.locator('.home-shell')).toHaveCount(0);
  await page.mouse.up();
  if (phone) await expect(menuSheet(page)).toBeVisible();
  else await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('a dot shows its details on hover and on keyboard focus', async ({ page }) => {
  await page.goto('/');
  await openView(page, 'Compare');
  const dot = page.locator('.value-map svg g[tabindex="0"]').first();
  await expect(dot).toBeAttached();
  const tip = page.locator('.chart-tooltip');

  // Explicit coordinates rather than `hover()`. The dot is an svg <g> whose
  // only painted children are transparent circles, and Playwright's
  // actionability wait never settles on it.
  await dot.scrollIntoViewIfNeeded();
  const box = (await dot.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await expect(tip).toBeVisible();
  const hovered = await tip.innerText();
  expect(hovered.length).toBeGreaterThan(0);

  await page.mouse.move(1, 1);
  await expect(tip).toBeHidden();

  await dot.focus();
  await expect(tip, 'focusing a dot must show its details, as hovering does').toBeVisible();

  // Not compared against the hovered text: the 22px transparent hit areas
  // overlap, so the pixel under the cursor is often a different model from the
  // one `.first()` focuses. What matters is that focus names the dot it landed
  // on, so the tooltip is checked against that dot's own accessible name.
  const name = ((await dot.getAttribute('aria-label')) ?? '').split(',')[0]!;
  expect(await tip.innerText()).toContain(name);
});

/**
 * The shortlist on Compare must agree with the cost cards on Estimate.
 *
 * Compare used to let you assemble a selection and then show you none of its
 * money, so the panel exists to answer "what do these cost" without changing
 * page. It reads the same `estimator.rows` the cards do, and that is the point
 * — two different numbers for the same model on two tabs of one site is the
 * failure this whole project argues against, and it would look like a pricing
 * error rather than a plumbing one.
 */
test('the Compare shortlist and the Estimate cards report the same monthly cost', async ({ page }) => {
  await page.goto('/');

  await openView(page, 'Compare');
  const items = page.locator('.shortlist li');
  await expect(items.first()).toBeVisible();
  const shortlist = await items.evaluateAll((nodes) =>
    nodes.map((n) => ({
      // The name only: the "CHEAPEST" tag and a promotion's end date sit beside it.
      name: n.querySelector('.shortlist__name')?.firstChild?.textContent?.trim() ?? '',
      cost: n.querySelector('.shortlist__cost')?.textContent?.trim() ?? '',
    })),
  );
  expect(shortlist.length, 'the default selection should populate the shortlist').toBeGreaterThan(1);

  await openView(page, 'Estimate');
  await expect(page.locator('.cost-card__total').first()).toBeVisible();
  const cards = await page.locator('.card-grid > *').evaluateAll((nodes) =>
    nodes.map((n) => ({
      name: n.querySelector('.cost-card__name')?.textContent?.trim() ?? '',
      total: n.querySelector('.cost-card__total')?.textContent?.trim() ?? '',
    })),
  );

  for (const row of shortlist) {
    const card = cards.find((c) => c.name === row.name);
    expect(card, `${row.name} is on Compare but not on Estimate`).toBeTruthy();
    // The card prints "$723/mo" with the unit in a child; compare the figure.
    const figure = row.cost.replace('/mo', '').trim();
    expect(card!.total.replace(/\s+/g, ''), `${row.name} disagrees between the two pages`).toContain(figure);
  }
});

/**
 * The shortlist has to be on screen while the chart is being used.
 *
 * It was added to the hero, above the chart, which meant clicking a dot changed
 * a panel that had already scrolled out of the window: the reader made a choice
 * and saw no consequence, which is the exact failure the panel was added to
 * fix. The two now share a row and the panel is sticky.
 *
 * Asserted at the moment it matters — scrolled to the bottom of the plot, where
 * the cheap models are and where the panel had furthest to fall.
 */
test('the shortlist stays on screen, and updates, while the chart is in use', async ({ page, viewport }) => {
  // Only where the two-column layout applies. Under 1080px the panel is meant
  // to stack below the chart, and asserting otherwise would be asserting the
  // opposite of the design at three of the four viewports.
  test.skip((viewport?.width ?? 0) < 1080, 'single column below 1080px, by design');
  await page.goto('/');
  await openView(page, 'Compare');

  const side = page.locator('.compare-layout__side');
  const map = page.locator('.value-map');
  await expect(side).toBeVisible();

  // Side by side, not stacked, at this width.
  const sideBox = (await side.boundingBox())!;
  const mapBox = (await map.boundingBox())!;
  expect(sideBox.x, 'the shortlist should sit beside the chart').toBeGreaterThanOrEqual(
    mapBox.x + mapBox.width - 2,
  );

  // Scroll to the bottom of the plot and confirm the panel came along.
  await map.evaluate((el) => {
    window.scrollTo({ top: el.getBoundingClientRect().bottom + window.scrollY - window.innerHeight + 40 });
  });
  await expect(side, 'the shortlist must stay visible while the chart is').toBeInViewport();

  // Toggling a dot from down here must change the list, in view. The lowest
  // selected dot, not the first in document order: which models the default
  // estimate holds changes as vendors retire them, and the first one can sit at
  // the top of the plot, under the sticky header, where it cannot be clicked
  // from this scroll position at all.
  const before = await page.locator('.shortlist li').count();
  const selectedDots = page.locator('.value-map svg g[aria-label*="In your estimate"]');
  const heights = await selectedDots.evaluateAll((dots) =>
    dots.map((dot) => dot.getBoundingClientRect().top),
  );
  await selectedDots.nth(heights.indexOf(Math.max(...heights))).click();
  await expect(page.locator('.shortlist li')).toHaveCount(before - 1);
  await expect(side).toBeInViewport();
});

test('an amount can be typed: cleared, retyped, and past the end of its slider', async ({ page }) => {
  await page.goto('/');
  await openSteps(page);
  const users = page.getByLabel('Monthly active users');
  await users.click();
  await page.keyboard.press('End');
  for (let i = 0; i < 8; i += 1) await page.keyboard.press('Backspace');
  await expect(users).toHaveValue('');
  await page.keyboard.type('5000');
  await expect(users).toHaveValue('5000');
  await expect(page).toHaveURL(/mau=5000/);

  const perDay = page.getByLabel('Conversations per day, exact number');
  await perDay.fill('200000');
  await expect(page).toHaveURL(/cpd=200000/);

  // The longest amount and the longest message both have to fit the column.
  await perDay.fill('999999999');
  await expect(page.getByText('The most this takes is 100,000,000.')).toBeVisible();
  await perDay.blur();
  await expect(perDay).toHaveValue('100,000,000');
  const box = await perDay.evaluate((el) => ({ content: el.scrollWidth, width: el.clientWidth }));
  expect(box.content, 'the whole number is visible in its box').toBeLessThanOrEqual(box.width);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, 'nothing pushes the page sideways').toBeLessThanOrEqual(1);
});

test('a pasted text that used to freeze the page is counted exactly while the page keeps answering', async ({
  page,
}) => {
  await page.goto('/?m=gpt-5.4');
  await openSteps(page);
  const field = page.getByRole('group', { name: 'System prompt input mode' });
  await field.getByRole('button', { name: /paste/i }).click();
  // The longest pause between two ticks of the page's own clock while it counts.
  await page.evaluate(() => {
    const w = window as unknown as { longest: number };
    let last = performance.now();
    w.longest = 0;
    setInterval(() => {
      const now = performance.now();
      w.longest = Math.max(w.longest, now - last);
      last = now;
    }, 20);
  });
  // 40,000 unbroken letters: about a minute on the page's thread before.
  await page.locator('textarea').first().fill('ACGTTGCA'.repeat(5_000));
  await expect(page.locator('.field__controls').first()).toContainText('raw text', { timeout: 20_000 });
  expect(await page.evaluate(() => (window as unknown as { longest: number }).longest)).toBeLessThan(2_000);
});

test('the prices are asked for once, before the app starts', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (
      /\/data\/(pricing|sync-status)\.json$/.test(pathname) ||
      /\/assets\/(app|CompareView)-/.test(pathname)
    ) {
      asked.push(pathname.replace(/.*\/(pricing|sync-status|app|CompareView).*/, '$1'));
    }
  });
  await page.goto('/');
  await expect(page.locator('.cost-card').first()).toBeVisible();
  expect(asked.filter((name) => name === 'pricing')).toHaveLength(1);
  expect(asked.filter((name) => name === 'sync-status')).toHaveLength(1);
  expect(asked, 'a view nobody opened is not downloaded').not.toContain('CompareView');
});

test('saved prices stand in, dated, when the live list cannot be had', async ({ page }) => {
  await page.route('**/data/pricing.json', (route) => route.abort());
  await page.goto('/');
  await expect(
    page.getByText(/^Showing prices from \w+ \d+\. Live prices could not be loaded\./),
  ).toBeVisible();
  await expect(page.locator('.cost-card').first()).toContainText('$');
  await page.unroute('**/data/pricing.json');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText(/^Showing prices from/)).toHaveCount(0);
});

test('Compare says four are chosen, explains a refused fifth, and lets one be swapped', async ({ page }) => {
  await page.goto('/');
  await openView(page, 'Compare');
  const count = page.locator('#chosen-count');
  await expect(count).toHaveText('4 of 4 chosen. Remove one to add another.');
  await expect(page.locator('main')).not.toContainText('Tick any model to add it');

  const unticked = page.locator('table.catalog tbody input[type=checkbox]:not(:checked):enabled').first();
  await unticked.click();
  await expect(page.locator('.toast')).toHaveText('4 of 4 models chosen. Remove one to add another.');

  // On a phone the chips open from the count.
  if ((page.viewportSize()?.width ?? 0) < 640) await count.click();
  const chips = page.locator('.chosen .chip');
  await expect(chips).toHaveCount(4);
  await chips.first().click();
  await expect(count).toHaveText('3 of 4 chosen. Tick a model to add it.');
  await expect(page.locator('main')).toContainText('Tick any model to add it');
  await unticked.click();
  await expect(chips).toHaveCount(4);
});

/** How many lines an element's own text takes. */
const lines = (locator: import('@playwright/test').Locator) =>
  locator.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const tops = [...range.getClientRects()].filter((box) => box.width > 1).map((box) => box.bottom);
    return new Set(tops.map((bottom) => Math.round(bottom / 8))).size;
  });

test('a phone keeps its short lines on one line, and shows a price on the first screen of Compare', async ({
  page,
}) => {
  test.skip((page.viewportSize()?.width ?? 0) > 400, 'phone layout');
  for (const width of [page.viewportSize()!.width, 360]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/');
    const label = page.locator('.mobile-cost-bar__label');
    await expect(label).toHaveText('Example: cheapest of 4');
    expect(await lines(label), `cost bar label at ${width}px`).toBe(1);
    const summary = page.locator('.step__summary').first();
    await expect(summary).toHaveText(/^6 turns of 1,200 tokens in, 900 out$/);
    expect(await lines(summary), `step 2 summary at ${width}px`).toBe(1);

    await openSteps(page);
    await page.getByLabel('Turns per conversation, exact number').fill('7');
    await expect(label).toHaveText('Your cheapest of 4');
    expect(await lines(label), `own cost bar label at ${width}px`).toBe(1);

    await openView(page, 'Compare');
    await page.evaluate(() => window.scrollTo(0, 0));
    const price = await page.locator('table.catalog tbody .col-cost').first().boundingBox();
    expect(price!.y + price!.height, `first price at ${width}px`).toBeLessThan(844);
    // The filters are one press away, and say when one is on.
    const filters = page.getByRole('button', { name: /^Filters/ });
    await expect(page.locator('#catalog-filters')).toBeHidden();
    await filters.click();
    await page.getByLabel('Minimum context').selectOption('500000');
    await expect(filters).toHaveText(/1 on/);
  }
});

test('no separator is left at the end of a line of facts, and a source fits on one line', async ({
  page,
}) => {
  await page.goto('/');
  // The live page, not the drawing it replaces: measured mid-swap, everything is 0.
  await expect(page.locator('.home-shell')).toHaveCount(0);
  await expect(page.locator('.hero__facts')).toBeVisible();
  // Each dot sits before its fact, so the first on every line must be out of sight.
  const stray = await page.locator('.hero__facts').evaluate((box) => {
    const left = box.getBoundingClientRect().left;
    const facts = [...box.querySelectorAll('.hero__facts-row > span')].map((fact) =>
      fact.getBoundingClientRect(),
    );
    const starts = new Map<number, number>();
    for (const fact of facts) {
      const row = Math.round(fact.top);
      starts.set(row, Math.min(starts.get(row) ?? Infinity, fact.left));
    }
    return [...starts.values()].filter((start) => start > left - 10);
  });
  expect(stray).toEqual([]);

  if ((page.viewportSize()?.width ?? 0) < 900) return;
  await openView(page, 'Compare');
  const cells = page.locator('table.catalog tbody .source-cell');
  await expect(cells.first()).toBeVisible();
  const wrapped = await cells.evaluateAll((all) =>
    all
      .filter((cell) => {
        const parts = [...cell.querySelectorAll('a, .source-cell__date')].map((part) =>
          Math.round(part.getBoundingClientRect().bottom),
        );
        return Math.max(...parts) - Math.min(...parts) > 6;
      })
      .map((cell) => cell.textContent),
  );
  expect(wrapped).toEqual([]);
  // The title and what is under it share a left edge.
  const title = await page.locator('th.col-source').evaluate((cell) => {
    const range = document.createRange();
    range.selectNodeContents(cell);
    return range.getBoundingClientRect().left;
  });
  const first = await cells.first().locator('> a').first().boundingBox();
  expect(Math.abs(title - first!.x)).toBeLessThan(2);
});

test('the home page needs six font files, not eight', async ({ page }) => {
  const fonts = new Set<string>();
  page.on('request', (request) => {
    if (request.url().endsWith('.woff2')) fonts.add(request.url());
  });
  await page.goto('/');
  await expect(page.locator('.home-shell')).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  expect(fonts.size).toBeGreaterThan(0);
  expect([...fonts].filter((url) => /(plex-sans|grotesk).*-500-/.test(url))).toEqual([]);
  expect(fonts.size).toBeLessThanOrEqual(6);
});
