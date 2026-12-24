import { answerOutsideBadgesLocally, expect, test } from './lib/test';

/**
 * The Claude calculator prices what is typed, and keeps pasted text on the
 * page: the same promise as the token counter's, tested the same way.
 */
const PATH = '/claude-token-cost-calculator/';
const SECRET = 'a-private-sentence-that-must-stay-here-4d1e8a';

test.describe('the Claude token cost calculator', () => {
  test('prices cached input apart from fresh input', async ({ page }) => {
    await page.goto(PATH);
    await page.getByLabel('Claude model').selectOption('claude-sonnet-5-6');
    await page.getByLabel('Fresh input tokens').fill('0');
    await page.getByLabel('Output tokens').fill('0');
    await expect(page.locator('#cc-total')).toHaveText('$0');
    await page.getByLabel('Cache read tokens').fill('1000000');
    await expect(page.locator('#cc-cost-input')).toHaveText('$0');
    await expect(page.locator('#cc-cost-read')).not.toHaveText('$0');
    const standard = await page.locator('#cc-total').textContent();
    await page.getByLabel('Processing').selectOption('batch');
    await expect(page.locator('#cc-total')).not.toHaveText(standard!);
  });

  test('sends pasted text nowhere, stores nothing and keeps it out of the address', async ({
    page,
    context,
    baseURL,
  }) => {
    const requests: { method: string; url: string; body: string | null }[] = [];
    page.on('request', (request) =>
      requests.push({ method: request.method(), url: request.url(), body: request.postData() }),
    );
    await page.goto(PATH, { waitUntil: 'networkidle' });
    const before = requests.length;
    await page.getByLabel('Count tokens from text (optional)').fill(`${SECRET} `.repeat(20));
    await expect(page.locator('#cc-tokens')).toContainText('an estimate');
    await page.waitForLoadState('networkidle');
    for (const request of requests.slice(before)) {
      expect(request.method, `${request.url} was not a plain read`).toBe('GET');
      expect(request.url).not.toContain(SECRET);
      expect(request.body ?? '').not.toContain(SECRET);
      expect(new URL(request.url).host).toBe(new URL(baseURL!).host);
    }
    expect(page.url()).not.toContain(SECRET);
    expect(await context.cookies()).toEqual([]);
    expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([]);
    expect(await page.evaluate(() => Object.keys(sessionStorage))).toEqual([]);
  });

  test('is complete without JavaScript: an answer, every rate and the explanation', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    await answerOutsideBadgesLocally(context);
    const page = await context.newPage();
    await page.goto(PATH);
    await expect(page.locator('#cc-total')).toContainText('$');
    await expect(page.locator('#cc-needs-js')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Claude token prices' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Common questions' })).toBeVisible();
    await context.close();
  });
});
