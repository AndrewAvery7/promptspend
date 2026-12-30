/**
 * The bill checker's boxes and result are in a frame that nothing outside it can
 * open, so that the measuring tags on the page cannot either. `src/chrome/bill-check.ts`
 * says why. `tests/browsers/real-tags.spec.ts` runs the same page with the real tags.
 */
import { expect, test, type Page } from './lib/test';

const AMOUNT = '4242.42';

const checker = (page: Page) => page.frameLocator('iframe[title="Bill checker"]');

test('the page cannot open the frame, and keeps nothing from it', async ({ page, baseURL }) => {
  const violations: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') violations.push(message.text());
  });
  await page.goto(`${baseURL}/check-a-bill/`);
  const before = { url: page.url(), title: await page.title() };
  const frame = checker(page);
  await frame.getByLabel('What you were charged (optional)').fill(AMOUNT);
  // Everything the frame says to the page, as any script on the page could hear it.
  await page.evaluate(() => {
    const heard: unknown[] = [];
    (window as unknown as { heard: unknown[] }).heard = heard;
    window.addEventListener('message', (event) => heard.push(event.data));
  });
  await frame.getByRole('button', { name: 'Try an example' }).click();
  await expect(frame.locator('#bc-result h2')).toContainText('this comes to $');
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { heard: unknown[] }).heard.length))
    .toBeGreaterThan(0);

  const seen = await page.evaluate(() => {
    const el = document.querySelector('iframe')!;
    let inside: string;
    try {
      inside = String(el.contentWindow!.document);
    } catch (error) {
      inside = (error as Error).name;
    }
    return {
      inside,
      contentDocument: el.contentDocument,
      heard: (window as unknown as { heard: { bill: string; height?: number }[] }).heard,
      stored: JSON.stringify({ ...localStorage, ...sessionStorage }),
      page: document.documentElement.outerHTML,
    };
  });
  expect(seen.inside).toBe('SecurityError');
  expect(seen.contentDocument).toBeNull();
  for (const message of seen.heard) {
    expect(Object.keys(message).sort()).toEqual(['bill', 'height']);
    expect(message.height! % 100).toBe(0);
  }
  expect(seen.stored + seen.page).not.toContain(AMOUNT);
  expect({ url: page.url(), title: await page.title() }).toEqual(before);

  // The frame cannot send anything itself, even with a script of its own.
  const inner = page.frames().find((candidate) => candidate !== page.mainFrame())!;
  const sent = await inner.evaluate(async () => {
    const tries = await Promise.allSettled([
      fetch('https://example.com/?x=1', { mode: 'no-cors' }),
      new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = resolve;
        image.onerror = () => reject(new Error('blocked'));
        image.src = 'https://example.com/x.png';
      }),
    ]);
    return tries.map((attempt) => attempt.status);
  });
  expect(sent).toEqual(['rejected', 'rejected']);
  // Browsers note that `frame-ancestors` in a page's own policy does nothing; every page has it.
  expect(violations.filter((text) => !/example\.com|'frame-ancestors' is ignored/.test(text))).toEqual([]);
});

test('the frame grows with the answer, and never scrolls sideways', async ({ page, baseURL }) => {
  await page.goto(`${baseURL}/check-a-bill/`);
  const frame = checker(page);
  await frame.getByRole('button', { name: 'Try an example' }).click();
  await expect(frame.locator('#bc-result table').first()).toBeVisible();
  const inner = page.frames().find((candidate) => candidate !== page.mainFrame())!;
  await expect
    .poll(() => inner.evaluate(() => document.documentElement.scrollHeight - innerHeight))
    .toBeLessThanOrEqual(0);
  expect(await inner.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(
    0,
  );
});
