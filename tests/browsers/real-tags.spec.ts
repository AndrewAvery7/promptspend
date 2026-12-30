/**
 * The bill checker's promise, held against the real measuring tags.
 *
 * `/check-a-bill/` says a visitor's file and figures stay in the browser, and it
 * carries the same tags as every page. On 2026-12-29 the promise was found to be
 * untrue: Microsoft Clarity left the masked boxes out of its recording but sent
 * a short code worked out from each one, and a code turned back into its dollar
 * amount in two seconds. The checker now sits in a frame no outside script can open.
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

const LIVE = 'http://promptspend.com';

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
  return (body[0] === 0x1f && body[1] === 0x8b ? gunzipSync(body) : body).toString('utf8');
}

/** The built site at promptspend.com's address, with the real tags. Returns what they send. */
async function withRealTags(page: Page, baseURL: string): Promise<{ sent: string[]; loaded: Set<string> }> {
  const sent: string[] = [];
  const loaded = new Set<string>();
  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === LIVE) {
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
