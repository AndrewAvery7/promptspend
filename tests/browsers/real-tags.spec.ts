/**
 * What the site promises about text boxes, held against the real measuring tags.
 *
 * `/check-a-bill/` says a visitor's file and figures stay in the browser, and it
 * carries the same tags as every page. On 2026-12-29 the promise was found to be
 * untrue: Microsoft Clarity left the masked boxes out of its recording but sent
 * a short code worked out from each one, and a code turned back into its dollar
 * amount in two seconds. The checker now sits in a frame no outside script can open, and every other
 * box carries the attribute that makes Clarity send nothing about it
 * (`src/lib/analytics/private-box.ts`). Microsoft does not document that
 * attribute's effect, so the second test also runs daily against the live site
 * (`REAL_TAGS_LIVE=1`, `.github/workflows/service-health.yml`).
 *
 * So this test runs the real Clarity, Google, Meta, LinkedIn and Ahrefs scripts,
 * fetched as they are today, on the built page at promptspend.com's address. It
 * reads everything they send and refuses it, so nothing reaches a real account.
 * It then types the same kind of amount into an ordinary box on the page and
 * requires that the check catches that one: a check that cannot see the leak
 * proves nothing.
 *
 * It needs those services' servers, so it runs beside the Safari and Firefox
 * checks and not in the suite the morning's prices publish through. That suite
 * holds the frame itself shut: `tests/e2e/bill-privacy.spec.ts`.
 */
import { gunzipSync } from 'node:zlib';
import { expect, test, type Page } from '../e2e/lib/test';

// https, or the browser withholds the scrambling Google's code would use on an email address.
const LIVE = 'https://promptspend.com';

/** Read the live site instead of the build. Sample text only, and no form is ever submitted. */
const ON_LIVE_SITE = process.env.REAL_TAGS_LIVE === '1';

// Unlike anything else on the page, so a match can only be a leak.
const AMOUNT = '4242.42';
const DAYS = '73219';
const FILE_NAME = 'openai-CANARYFILE.csv';
const PASTED = 'model,input,cached,output\ngpt-6-luna,918273645,0,81726354\ncanary-model-zebra,5550123,0,1';
const IN_FILE = 'model,input,cached,output\ngpt-6-luna,717273747,0,61626364';
const CONTROL = '9876.54';

/** The code Clarity's client works out from a box's text, whole and cut to the 28 bits it sends. */
function clarityCodes(text: string): string[] {
  let even = 5381;
  let odd = 5381;
  for (let i = 0; i < text.length; i += 2) {
    even = ((even << 5) + even) ^ text.charCodeAt(i);
    if (i + 1 < text.length) odd = ((odd << 5) + odd) ^ text.charCodeAt(i + 1);
  }
  const code = Math.abs(even + 11579 * odd);
  return [code.toString(36), (code % 2 ** 28).toString(36)];
}

/** Everything that would give a value away: itself, its Clarity codes, and the usual encodings. */
function traces(value: string): string[] {
  const base64 = Buffer.from(value).toString('base64').replace(/=+$/, '');
  return [
    value,
    encodeURIComponent(value),
    JSON.stringify(value).slice(1, -1),
    base64,
    ...clarityCodes(value),
  ];
}

/** How Clarity writes a masked box, which gives away its length to the nearest five characters. */
function maskedLength(text: string): string {
  const length = 5 * (Math.floor(text.length / 5) + 1);
  return Array.from({ length }, (_, i) => (i > 0 && i % 5 === 0 ? ' ' : '•')).join('');
}

/** Which of these values a request gives away. A code is matched whole, not inside a longer word. */
function leaks(sent: string, values: string[]): string[] {
  return values.flatMap((value) =>
    traces(value)
      .filter((trace) =>
        /^[a-z0-9]{4,}$/.test(trace)
          ? new RegExp(`(?<![A-Za-z0-9])${trace}(?![A-Za-z0-9])`).test(sent)
          : sent.includes(trace),
      )
      .map((trace) => `${JSON.stringify(value)} as ${JSON.stringify(trace)}`),
  );
}

function readable(body: Buffer | null): string {
  if (!body) return '';
  const text = (body[0] === 0x1f && body[1] === 0x8b ? gunzipSync(body) : body).toString('utf8');
  // LinkedIn's: gzip again, written as base64.
  return text.startsWith('H4sI') ? gunzipSync(Buffer.from(text, 'base64')).toString('utf8') : text;
}

/** The built site at promptspend.com's address, with the real tags. Returns what they send. */
async function withRealTags(page: Page, baseURL: string): Promise<{ sent: string[]; loaded: Set<string> }> {
  const sent: string[] = [];
  const loaded = new Set<string>();
  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    // Nothing is posted to the site itself either: Cloudflare counts visits there.
    if (url.origin === LIVE && request.method() === 'GET') {
      if (ON_LIVE_SITE) return route.continue();
      return route.fulfill({
        response: await route.fetch({ url: request.url().replace(LIVE, baseURL.replace(/\/$/, '')) }),
      });
    }
    let address = request.url();
    try {
      address += `\n${decodeURIComponent(address)}`;
    } catch {
      // An address that is not valid percent-encoding is checked as it is.
    }
    sent.push(`${address}\n${readable(request.postDataBuffer())}`);
    // The price-alert form shows its email box only when the service says it takes sign-ups.
    if (url.hostname === 'api.promptspend.dev') {
      return route.fulfill({
        json: { emailEnabled: true, pushEnabled: false, turnstileRequired: false },
        headers: { 'access-control-allow-origin': LIVE },
      });
    }
    if (request.resourceType() === 'script') {
      try {
        const response = await route.fetch();
        if (response.ok()) loaded.add(url.hostname);
        return await route.fulfill({ response });
      } catch {
        return route.abort();
      }
    }
    return route.fulfill({
      status: 204,
      headers: { 'access-control-allow-origin': LIVE, 'access-control-allow-credentials': 'true' },
    });
  });
  return { sent, loaded };
}

test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

const checker = (page: Page) => page.frameLocator('iframe[title="Bill checker"]');

test('nothing from a bill reaches any outside service, by any route', async ({ page, baseURL }) => {
  test.slow();
  const { sent, loaded } = await withRealTags(page, baseURL!);
  await page.goto(`${LIVE}/check-a-bill/`);
  const frame = checker(page);

  await frame.getByLabel('What you were charged (optional)').fill(AMOUNT);
  await frame.getByLabel('Days it covers (optional)').fill(DAYS);
  await frame.getByLabel('Your usage').fill(PASTED);
  await frame.getByRole('button', { name: 'Check the bill' }).click();
  await expect(frame.locator('#bc-result')).toContainText('You were charged $4,242');
  const pastedAnswer = (await frame.locator('#bc-result h2').textContent())!;
  await frame
    .getByLabel('Or choose the file')
    .setInputFiles({ name: FILE_NAME, mimeType: 'text/csv', buffer: Buffer.from(IN_FILE) });
  await expect(frame.locator('#bc-result h2')).not.toHaveText(pastedAnswer);
  const fileAnswer = (await frame.locator('#bc-result h2').textContent())!;
  const cells = await frame.locator('#bc-result td').allTextContents();

  const values = [
    AMOUNT,
    '$4,242',
    DAYS,
    FILE_NAME,
    `C:\\fakepath\\${FILE_NAME}`,
    PASTED,
    '918273645',
    'canary-model-zebra',
    IN_FILE,
    '717273747',
    pastedAnswer,
    fileAnswer,
    ...cells.filter((cell) => /^\$[\d,.]{4,}$/.test(cell)),
  ];

  // The control: the same kind of amount in a box the tags can reach.
  await page.evaluate(() => {
    const box = document.createElement('input');
    box.id = 'control';
    box.setAttribute('data-clarity-mask', 'true');
    document.querySelector('main')!.append(box);
  });
  await page.locator('#control').fill(CONTROL);
  await page.locator('#control').blur();
  await expect
    .poll(() => sent.flatMap((request) => leaks(request, [CONTROL])).length, {
      message: `Clarity should have sent a code for the box outside the frame. Scripts that loaded: ${[...loaded].join(', ')}`,
      timeout: 45_000,
    })
    .toBeGreaterThan(0);
  // Leaving the page makes every tag send what it was still holding.
  await page.goto(`${LIVE}/privacy/`);
  await page.waitForTimeout(1500);

  expect([...loaded]).toEqual(expect.arrayContaining(['www.clarity.ms', 'www.googletagmanager.com']));
  expect(sent.flatMap((request) => leaks(request, values))).toEqual([]);
});

const TEXT_BOX =
  'textarea, [contenteditable="true"], input:not([type]), input[type="text"], input[type="search"], input[type="email"], input[type="number"], input[type="url"], input[type="tel"]';

/** Where the boxes are, how to bring each page's into view, and ones that must be among them. */
const PAGES: { path: string; open?: (page: Page) => Promise<void>; expected: string[] }[] = [
  {
    path: '/',
    open: async (page) => {
      for (const summary of await page.locator('main details:not([open]) > summary').all())
        if (await summary.isVisible()) await summary.click();
      for (const button of await page.getByRole('button', { name: 'Paste text' }).all())
        if (await button.isVisible()) await button.click();
    },
    expected: ['field-system', 'number-input'],
  },
  { path: '/#compare', expected: ['Search the table by model or provider'] },
  { path: '/#learn', expected: ['token-lab-input'] },
  { path: '/#data', expected: ['alerts-email'] },
  {
    path: '/receipt/',
    open: async (page) => {
      for (const summary of await page.locator('main details:not([open]) > summary').all())
        if (await summary.isVisible()) await summary.click();
    },
    expected: ['receipt-json'],
  },
  { path: '/token-counter/', expected: ['tc-text'] },
  { path: '/claude-token-cost-calculator/', expected: ['cc-text'] },
  { path: '/images/alibaba-qwen-image-2-0/', expected: ['ie-count'] },
  { path: '/video/alibaba-happywan/', expected: ['ve-clips'] },
  { path: '/speech-to-text/', expected: ['up-minutes'] },
  { path: '/text-to-speech/', expected: ['up-characters'] },
  { path: '/reranking/', expected: ['up-searches'] },
  {
    path: '/terms/',
    open: async (page) => {
      await page.keyboard.press('Control+k');
      await page.getByRole('dialog').locator('input').waitFor();
    },
    expected: ['palette'],
  },
];

test('nothing typed into any other box reaches an outside service, nor a code for it, nor its length', async ({
  page,
  baseURL,
}) => {
  test.setTimeout(300_000);
  const { sent, loaded } = await withRealTags(page, baseURL!);
  const typed: { box: string; text: string; from: number; to: number; inAddress: boolean }[] = [];
  let next = 0;

  for (const { path, open, expected } of PAGES) {
    const from = sent.length;
    const before = typed.length;
    await page.goto(`${LIVE}${path}`);
    // The tags start once the page is idle, and Clarity must be watching before anything is typed.
    await expect
      .poll(
        () => sent.slice(from).some((request) => /^https:\/\/[\w.-]*clarity\.ms\/collect/.test(request)),
        {
          message: `Clarity never started on ${path}. Scripts that loaded: ${[...loaded].join(', ')}`,
          timeout: 45_000,
        },
      )
      .toBe(true);
    await open?.(page);

    const boxes = page.locator(TEXT_BOX);
    if (expected[0] !== 'palette') await boxes.first().waitFor();
    for (let i = 0; i < (await boxes.count()); i += 1) {
      const box = boxes.nth(i);
      if (!(await box.isVisible()) || !(await box.isEditable())) continue;
      const about = await box.evaluate((element) => ({
        names: [element.id, element.className, element.getAttribute('aria-label') ?? ''].join(' '),
        numeric: /^(numeric|decimal)$/.test(element.getAttribute('inputmode') ?? ''),
        email: element.getAttribute('type') === 'email',
        inAddress: element.classList.contains('number-input'),
      }));
      next += 1;
      const text = about.numeric
        ? String(7_310_000 + next * 977)
        : about.email
          ? `canary.zebra.${next}@example.com`
          : `canary zebra ${next} ${'quagga '.repeat(3 + (next % 5))}${next}`;
      await box.click();
      await page.keyboard.press('Control+a');
      await page.keyboard.type(text);
      // Clarity reads a box when it changes, which is when the visitor leaves it.
      await box.blur();
      typed.push({ box: `${path} ${about.names.trim()}`, text, from, to: 0, inAddress: about.inAddress });
    }
    const here = typed.slice(before);
    for (const name of expected)
      if (name !== 'palette')
        expect(here.map((entry) => entry.box).join('\n'), `never typed into ${name}`).toContain(name);
    expect(here.length, `typed into nothing on ${path}`).toBeGreaterThan(0);
    // Leaving makes every tag send what it was still holding.
    await page.waitForTimeout(1500);
    await page.goto(`${LIVE}/404.html`);
    await page.waitForTimeout(1000);
    for (const entry of here) entry.to = sent.length;
  }

  // The control: the same kind of text in a box without the attribute. If neither its code nor its
  // length turns up, this test can no longer see what it is looking for.
  const control = 'control okapi 5501 okapi okapi okapi okapi okapi 5501';
  await page.goto(`${LIVE}/terms/`);
  await page.evaluate(() => {
    const box = document.createElement('textarea');
    box.id = 'control';
    box.setAttribute('data-clarity-mask', 'true');
    document.querySelector('main')!.prepend(box);
  });
  await page.waitForTimeout(3000);
  await page.locator('#control').fill(control);
  await page.locator('#control').blur();
  await expect
    .poll(
      () => [
        sent.some((request) => leaks(request, [control]).length > 0),
        sent.some((request) => request.includes(`"${maskedLength(control)}"`)),
      ],
      { message: 'The box without the attribute should give away its code and its length', timeout: 45_000 },
    )
    .toEqual([true, true]);

  const given = typed.flatMap(({ box, text, from, to, inAddress }) =>
    sent.slice(from, to).flatMap((request) => {
      const host = new URL(request.split('\n')[0]!).hostname;
      // The calculator's numbers are in the page address, which these services get and the page says so.
      const found = leaks(request, [text]).filter(
        (leak) => !inAddress || !leak.endsWith(JSON.stringify(text)),
      );
      if (request.includes(`"${maskedLength(text)}"`)) found.push('its length');
      return found.map((leak) => `${box}: ${host} got ${leak}`);
    }),
  );
  test.info().annotations.push({ type: 'typed into', description: typed.map((t) => t.box).join(' | ') });
  expect([...new Set(given)]).toEqual([]);
});
