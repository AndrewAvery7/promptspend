import { expect, test } from './lib/test';
import { horizontalOverflow, report, smallTouchTargets, tinyText } from './lib/audit';

test.describe('PromptSpend Receipt', () => {
  test('is a real route with current pricing evidence and visible instructions', async ({ page }) => {
    const response = await page.goto('/receipt/');
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('See what an AI chat cost you.');
    await expect(page.getByRole('status').filter({ hasText: 'Pricing source ready' })).toBeVisible();
    await expect(page.locator('.receipt-instructions')).toContainText('PROMPTSPEND RECEIPT · v1.1.1');
    await expect(page.locator('.receipt-instructions')).toContainText('Current pricing unavailable');
    await expect(page.locator('.receipt-instructions')).toContainText(
      'Do not count this receipt message or the response it triggers',
    );
    await expect(page.locator('.receipt-instructions')).toContainText(
      'Do not enumerate, estimate, or include internal model calls',
    );
    await expect(page.getByRole('link', { name: 'Machine-readable specification' })).toHaveAttribute(
      'href',
      'https://promptspend.com/receipt/spec.json',
    );
  });

  test('shows a finished receipt, marked as an example, whose lines add up', async ({ page }) => {
    await page.goto('/receipt/');
    await expect(page.getByRole('status').filter({ hasText: 'Pricing source ready' })).toBeVisible();
    const receipt = page.locator('.receipt-object');
    await expect(receipt).toHaveCount(1);
    await expect(receipt).toContainText('EXAMPLE');
    const money = async (selector: string) =>
      (await receipt.locator(selector).allTextContents()).map((text) => Number(text.replace('$', '')));
    const [, input, output] = await money('dd:not(.receipt-object__work)');
    const [total] = await money('.receipt-object__total strong');
    expect(input).toBeGreaterThan(0);
    // Each line is rounded on its own, so the last digit may differ by one.
    expect(Math.abs(input! + output! - total!)).toBeLessThan(0.0015);
    // The share card further down is the same chat at the same price.
    await expect(page.getByLabel('Shareable PromptSpend receipt preview')).toContainText(`$${total}`);
  });

  test('has its headline in the page itself, and nothing moves when the live page takes over', async ({
    page,
    request,
  }) => {
    const html = await (await request.get('/receipt/')).text();
    expect(html).toContain('See what an AI chat cost you.');
    expect(html).toContain('receipt-object__total');

    await page.addInitScript(() => {
      const shifts: number[] = [];
      (window as unknown as { shifts: number[] }).shifts = shifts;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) shifts.push((entry as unknown as { value: number }).value);
      }).observe({ type: 'layout-shift', buffered: true });
    });
    await page.goto('/receipt/');
    await expect(page.getByRole('status').filter({ hasText: 'Pricing source ready' })).toBeVisible();
    await expect(page.locator('.home-shell')).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    const moved = await page.evaluate(() =>
      (window as unknown as { shifts: number[] }).shifts.reduce((sum, value) => sum + value, 0),
    );
    expect(moved).toBeLessThan(0.1);
  });

  test('paints its largest text once: the live page does not repaint it larger', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'only Chromium reports the largest paint');
    // Google's test machine: its stand-in typeface is narrower than ours, and the
    // page's own script arrives after the typefaces.
    let swapped = 0;
    await page.route('**/assets/*.css', async (route) => {
      const response = await route.fetch();
      const css = await response.text();
      const narrow = css.replace(/ui-sans-serif,\s*system-ui/g, "'Narrow Stand-in'");
      if (narrow !== css) swapped++;
      const face = `@font-face{font-family:'Narrow Stand-in';size-adjust:85%;src:local('Arial'),local('Liberation Sans'),local('DejaVu Sans'),local('Helvetica')}`;
      await route.fulfill({ response, body: narrow + face });
    });
    await page.route('**/assets/receipt-*.js', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      await route.continue();
    });
    await page.addInitScript(() => {
      const paints: string[] = [];
      (window as unknown as { paints: string[] }).paints = paints;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as (PerformanceEntry & { element?: Element | null })[])
          paints.push(entry.element?.closest('.home-shell') ? 'page' : `script: ${entry.element?.className}`);
      }).observe({ type: 'largest-contentful-paint', buffered: true });
    });
    await page.goto('/receipt/');
    await expect(page.getByRole('status').filter({ hasText: 'Pricing source ready' })).toBeVisible();
    await expect(page.locator('.home-shell')).toHaveCount(0);
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 300))));
    const paints = await page.evaluate(() => (window as unknown as { paints: string[] }).paints);
    expect(swapped).toBeGreaterThan(0);
    expect(paints).toContain('page');
    expect(paints.filter((paint) => paint !== 'page')).toEqual([]);
  });

  test('copies exactly the visible Receipt object', async ({ page, context, browserName }) => {
    test.skip(browserName !== 'chromium', 'clipboard permissions are chromium-specific here');
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('/receipt/');
    await page.getByRole('button', { name: 'COPY THE PROMPTSPEND RECEIPT' }).click();

    await expect(page.getByRole('status').filter({ hasText: 'Copied. Paste it' })).toBeVisible();
    const clipboard = await page.evaluate(() => navigator.clipboard.readText());
    const visible = await page.locator('.receipt-instructions').textContent();
    expect(clipboard.replaceAll('\r\n', '\n')).toBe(visible?.replaceAll('\r\n', '\n'));
  });

  test('keeps the copy workflow available when pricing evidence cannot load', async ({ page }) => {
    await page.route('**/data/pricing.json', (route) => route.abort());
    await page.goto('/receipt/');

    await expect(page.getByRole('alert')).toContainText('Price source unavailable here');
    await expect(page.getByRole('alert')).toContainText('must not quote a dollar cost');
    await expect(page.getByRole('button', { name: 'COPY THE PROMPTSPEND RECEIPT' })).toBeEnabled();
  });

  test('fits, remains readable and keeps touch targets usable', async ({ page, isMobile }) => {
    await page.goto('/receipt/');
    await expect(page.locator('main')).toBeVisible();
    await page.waitForLoadState('networkidle');

    const overflow = await horizontalOverflow(page);
    expect(overflow, report('elements push the Receipt sideways', overflow)).toEqual([]);

    const smallText = await tinyText(page);
    expect(smallText, report('pieces of Receipt text are under 12px', smallText)).toEqual([]);

    if (isMobile) {
      const smallTargets = await smallTouchTargets(page);
      expect(smallTargets, report('Receipt tap targets are under 44px', smallTargets)).toEqual([]);
    }
  });

  test('publishes the exact machine-readable and plain-text contracts', async ({ request }) => {
    const [specResponse, textResponse] = await Promise.all([
      request.get('/receipt/spec.json'),
      request.get('/receipt/instructions.txt'),
    ]);
    expect(specResponse.status()).toBe(200);
    expect(textResponse.status()).toBe(200);

    const spec = (await specResponse.json()) as { version: string; instructions: string };
    const instructions = (await textResponse.text()).trimEnd();
    expect(spec.version).toBe('1.1.1');
    expect(spec.instructions).toBe(instructions);
    expect(instructions).toContain('Never count this receipt message');
    expect(instructions).toContain('function schemas');
  });

  test('imports the assistant share block and keeps estimates explicit', async ({ page }) => {
    await page.goto('/receipt/');
    await page.getByLabel("The assistant's receipt block").fill(
      JSON.stringify({
        conversation: '47 visible turns',
        estimatedTokens: '120,000–136,000 estimated',
        currentModel: 'Example Model',
        estimatedCost: '$1.62–$1.88 estimated',
        alternativeModel: 'Example Mini — test quality first',
        alternativeCost: '$0.18–$0.22 estimated',
        priceDifference: '8.5×–9×',
        note: 'Estimate, not invoice. Quality equivalence is not assumed.',
      }),
    );
    await page.getByRole('button', { name: 'Import assistant result' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Receipt imported' })).toBeVisible();
    await expect(page.getByLabel('Shareable PromptSpend receipt preview')).toContainText('8.5×–9×');
    await expect(page.getByLabel('Shareable PromptSpend receipt preview')).toContainText(
      'Quality equivalence',
    );
  });

  test('stamps the built-in sample as an example until a real result is imported', async ({ page }) => {
    await page.goto('/receipt/');
    const preview = page.getByLabel('Shareable PromptSpend receipt preview');
    await expect(preview).toContainText('EXAMPLE RECEIPT');
    await page.getByLabel("The assistant's receipt block").fill(
      JSON.stringify({
        conversation: '47 visible turns',
        estimatedTokens: '120,000–136,000 estimated',
        currentModel: 'Example Model',
        estimatedCost: '$1.62–$1.88 estimated',
        alternativeModel: 'Example Mini',
        alternativeCost: '$0.18–$0.22 estimated',
      }),
    );
    await page.getByRole('button', { name: 'Import assistant result' }).click();
    await expect(preview).toContainText('YOUR AI RECEIPT');
    await expect(preview).not.toContainText('EXAMPLE RECEIPT');
    await expect(preview).toContainText('Not established');
  });

  test('reports invalid share data without replacing the safe preview', async ({ page }) => {
    await page.goto('/receipt/');
    await page.getByLabel("The assistant's receipt block").fill('{"conversation":"one"}');
    await page.getByRole('button', { name: 'Import assistant result' }).click();
    await expect(page.getByRole('alert')).toContainText('missing receipt fields');
    // Still the marked example: nothing from the refused block reached the card.
    const preview = page.getByLabel('Shareable PromptSpend receipt preview');
    await expect(preview).toContainText('EXAMPLE RECEIPT');
    await expect(preview).toContainText('A six-turn support chat');
  });

  test('exports a real PNG receipt without uploading its fields', async ({ page }) => {
    const requests: string[] = [];
    page.on('request', (request) => requests.push(request.url()));
    await page.goto('/receipt/');
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download PNG' }).click();
    const download = await downloadPromise;
    // The built-in sample is an example, and its file says so.
    expect(download.suggestedFilename()).toMatch(/^promptspend-ai-example-receipt-\d{4}-\d{2}-\d{2}\.png$/);
    // The footer's LaunchNest and Wellknown badges, and the mcptry badge relayed
    // by our own developer hub, are the approved remote requests (fixed image
    // URLs that carry no receipt data; LaunchNest redirects to its static
    // artwork); anything else would be a leak.
    const badge =
      /^(https:\/\/launchnest\.io\/(badge\/promptspend\.svg\?variant=featured(&theme=light)?|brand\/badges\/featured-(light|dark)\.svg)|https:\/\/wellknown\.network\/agents\/promptspend-mcp\/badge\.svg|https:\/\/promptspend\.dev\/status\/mcptry\.svg)$/;
    const own = new URL(page.url()).origin;
    expect(requests.filter((url) => !url.startsWith(own) && !badge.test(url))).toEqual([]);
  });
});
