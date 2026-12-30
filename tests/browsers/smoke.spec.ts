/**
 * The calculator's main jobs in Safari's and Firefox's engines.
 *
 * The full suite runs in Chromium only (`tests/e2e`). This is the short list
 * that would leave a visitor with no answer if one of the other engines
 * disagreed: prices load, an amount can be typed, a paste is counted, and the
 * other views open.
 */
import { expect, test } from '../e2e/lib/test';

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?m=gpt-5.4');
  await expect(page.locator('.cost-card').first()).toContainText('$');
  expect(errors).toEqual([]);
});

test('an amount can be cleared and typed', async ({ page }) => {
  const users = page.getByLabel('Monthly active users');
  await users.click();
  await page.keyboard.press('End');
  for (let i = 0; i < 8; i += 1) await page.keyboard.press('Backspace');
  await expect(users).toHaveValue('');
  await page.keyboard.type('5000');
  await expect(page).toHaveURL(/mau=5000/);
});

test('a paste is counted exactly', async ({ page }) => {
  const field = page.getByRole('group', { name: 'System prompt input mode' });
  await field.getByRole('button', { name: /paste/i }).click();
  await page.locator('textarea').first().fill('The quick brown fox jumps over the lazy dog.');
  await expect(page.locator('.field__controls').first()).toContainText('raw text', { timeout: 20_000 });
});

test('Compare, Learn and Data open', async ({ page }) => {
  const nav = page.getByRole('navigation', { name: 'Main' });
  await nav.getByRole('button', { name: 'Compare' }).click();
  await expect(page.getByRole('group', { name: /Scatter plot/ })).toBeVisible();
  await nav.getByRole('button', { name: 'Learn' }).click();
  await expect(page.getByText(/Seven lessons/)).toBeVisible();
  await nav.getByRole('button', { name: /^Data/ }).click();
  await expect(page.getByText(/Every number shows its work/)).toBeVisible();
});

test('a generated page and its calculator work', async ({ page }) => {
  await page.goto('/token-counter/');
  await page.getByLabel('Your text').fill('The quick brown fox jumps over the lazy dog. '.repeat(40));
  await expect(page.locator('#tc-method')).toHaveText('Exact', { timeout: 20_000 });
  await expect(page.locator('#tc-tokens')).toHaveText('401');
});

test('a bill is checked in its sealed frame', async ({ page }) => {
  await page.goto('/check-a-bill/');
  const frame = page.frameLocator('iframe[title="Bill checker"]');
  await frame.getByLabel('Your usage').fill('model,input,cached,output\ngpt-6-luna,900M,300M,60M');
  await frame.getByRole('button', { name: 'Check the bill' }).click();
  await expect(frame.locator('#bc-result h2')).toContainText('this comes to $');
  await frame.getByLabel('Or choose the file').setInputFiles({
    name: 'usage.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('model,input,cached,output\nno-such-model,1M,0,1M'),
  });
  await expect(frame.locator('#bc-result')).toContainText('Nothing could be priced');
  // Only a sealed frame keeps the measuring tags out: see tests/e2e/bill-privacy.spec.ts.
  expect(await page.evaluate(() => document.querySelector('iframe')!.contentDocument)).toBeNull();
});
