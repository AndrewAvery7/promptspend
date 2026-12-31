import type { Page } from '@playwright/test';
import { expect, test } from './lib/test';
import { isPhoneHeader } from './lib/nav';

/**
 * The site without a mouse, and without sight of it.
 *
 * axe reads a page standing still. These are the parts of the 2026-12-28
 * accessibility review it could not see: how many Tabs a trip takes, where the
 * keyboard is after something closes, and what is said out loud.
 */

/** The page's permanent status line; what it holds is what a screen reader says. */
const statusLine = (page: Page) => page.locator('p.visually-hidden[role="status"]');

const focused = (page: Page) =>
  page.evaluate(() => {
    const element = document.activeElement;
    return element?.id || element?.getAttribute('aria-label') || element?.textContent?.trim() || '';
  });

/** The header's way into the tour; a phone keeps it in the Menu, which closes behind it. */
async function startTour(page: Page) {
  const phone = isPhoneHeader(page);
  const way = page.getByRole('button', { name: phone ? 'Menu' : 'Guided tour', exact: true });
  await way.focus();
  await page.keyboard.press('Enter');
  if (phone) {
    await page.getByRole('button', { name: 'Take the guided tour' }).focus();
    await page.keyboard.press('Enter');
  }
  return way;
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.home-shell')).toHaveCount(0);
  await page.waitForLoadState('networkidle');
});

test('the first Tab offers a way past the header', async ({ page }) => {
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to content' });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press('Enter');
  expect(await focused(page)).toBe('main');
});

test('the workload is a few Tabs from "Change these numbers", not a trip through every model', async ({
  page,
}) => {
  test.skip(isPhoneHeader(page), 'a phone folds the model list and the workload away');
  await page.getByRole('link', { name: 'Change these numbers' }).focus();
  await page.keyboard.press('Enter');
  expect(await focused(page)).toBe('models-title');
  let tabs = 0;
  let where = '';
  while (tabs < 25 && where !== 'Skip to the workload') {
    await page.keyboard.press('Tab');
    tabs += 1;
    where = await focused(page);
  }
  expect(where).toBe('Skip to the workload');
  await expect(page.getByRole('link', { name: 'Skip to the workload' })).toBeInViewport();
  await page.keyboard.press('Enter');
  expect(await focused(page)).toBe('workload-title');
  test.info().annotations.push({ type: 'tabs', description: String(tabs) });
});

test('a changed workload is announced once, as one sentence', async ({ page }) => {
  test.skip(isPhoneHeader(page), 'the same line, and a phone would only add opening the step');
  const line = statusLine(page);
  await expect(line).toHaveText('');
  await page.evaluate(() => {
    const said: string[] = [];
    (window as unknown as { said: string[] }).said = said;
    const target = document.querySelector('p.visually-hidden[role="status"]')!;
    new MutationObserver(() => said.push(target.textContent ?? '')).observe(target, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  });
  await page.getByRole('slider').first().focus();
  for (let press = 0; press < 8; press += 1) await page.keyboard.press('ArrowRight');
  await expect(line).toHaveText(/^Cheapest: .+, \$[\d,.]+ a month\. \d models compared\.$/);
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => (window as unknown as { said: string[] }).said)).toHaveLength(1);
});

test('closing search or the tour puts the keyboard back where it was', async ({ page }) => {
  const search = page.getByRole('button', { name: /^Search/ });
  await search.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('combobox')).toBeFocused();
  // The text box keeps the keyboard: nothing behind the window can take it.
  await page.keyboard.press('Tab');
  await expect(page.getByRole('combobox')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(search).toBeFocused();

  const start = await startTour(page);
  await expect(page.getByRole('heading', { name: 'Choose your models' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(start).toBeFocused();
});

test('every step of the tour stays on the screen', async ({ page }) => {
  await startTour(page);
  for (let step = 1; step <= 6; step += 1) {
    const card = page.getByRole('dialog');
    await expect(card).toContainText(`STEP ${step} / 6`);
    const box = (await card.boundingBox())!;
    const { width, height } = page.viewportSize()!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.height).toBeLessThan(height / 2);
    await card.getByRole('button', { name: step === 6 ? 'Finish' : 'Next' }).click();
  }
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

for (const path of ['/', '/models/claude-opus-5/', '/receipt/'])
  test(`the price ticker on ${path} can be stopped, and stays stopped`, async ({ page }) => {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    const ticker = page.getByRole('region', { name: 'Recent pricing highlights' });
    const left = () =>
      ticker
        .locator('.ticker__item')
        .first()
        .evaluate((item) => item.getBoundingClientRect().left);
    const height = (await ticker.boundingBox())!.height;

    const before = await left();
    await page.waitForTimeout(400);
    expect(await left()).not.toBe(before);

    await ticker.getByRole('button', { name: 'Pause the price ticker' }).click();
    const stopped = await left();
    await page.waitForTimeout(400);
    expect(await left()).toBe(stopped);
    expect((await ticker.boundingBox())!.height).toBe(height);

    await page.reload();
    await expect(ticker.getByRole('button', { name: 'Play the price ticker' })).toBeVisible();
  });

test.describe('with less motion asked for', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  test('the price ticker stands still and scrolls by hand', async ({ page }) => {
    const track = page.locator('.ticker__track');
    await expect(page.locator('.ticker__pause')).toBeHidden();
    await track.focus();
    await expect(track).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => track.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
  });
});
