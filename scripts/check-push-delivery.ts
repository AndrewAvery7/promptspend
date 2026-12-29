/**
 * Does a push alert really arrive? The whole path, with nothing pretended.
 *
 *   npm run check:push
 *
 * Runs the alerts Worker on this machine with a key pair made up for the
 * occasion, subscribes a real Chromium through the site's own service worker,
 * and sends it the welcome message and a price change. Both travel through
 * Google's push service, as they do for a reader, and count only once the
 * service worker has shown them.
 *
 * It never contacts the live alerts service. It is not part of CI, because it
 * needs Google's push service to answer: run it after changing anything in
 * `worker/src/push/` or `public/sw.js`. `-- --chrome` uses the Chrome
 * installed on this machine, with an empty profile that is deleted afterwards;
 * `-- --headed` shows the browser.
 */

import { execFileSync } from 'node:child_process';
import { createHmac, randomBytes, webcrypto } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium, type BrowserContext } from '@playwright/test';

const ROOT = resolve(import.meta.dirname, '..');
const WORKER = join(ROOT, 'worker');
const SITE_PORT = 4191;
// One of the two local addresses `public/sw.js` accepts as the alerts service.
const API_PORT = 8787;
const SITE = `http://127.0.0.1:${SITE_PORT}`;
const API = `http://127.0.0.1:${API_PORT}`;
const ARRIVAL_MS = 60_000;

interface LocalWorker {
  ready: Promise<void>;
  dispose(): Promise<void>;
}
interface Wrangler {
  unstable_startWorker(options: Record<string, unknown>): Promise<LocalWorker>;
}

async function throwawayKeys(): Promise<{ publicKey: string; privateKey: string }> {
  const pair = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ]);
  const raw = await webcrypto.subtle.exportKey('raw', pair.publicKey);
  const { d } = await webcrypto.subtle.exportKey('jwk', pair.privateKey);
  return { publicKey: Buffer.from(raw).toString('base64url'), privateKey: d! };
}

/** The service worker and its icons, and one empty page to register it from. */
function serveSite() {
  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url ?? '/', SITE);
    if (pathname === '/') {
      response.setHeader('Content-Type', 'text/html').end('<!doctype html><title>Push check</title>');
      return;
    }
    if (!/^\/[\w-]+\.(js|png)$/.test(pathname)) {
      response.writeHead(404).end();
      return;
    }
    try {
      const body = readFileSync(join(ROOT, 'public', pathname.slice(1)));
      response
        .setHeader('Content-Type', pathname.endsWith('.js') ? 'text/javascript' : 'image/png')
        .end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  return new Promise<typeof server>((done, fail) => {
    server.once('error', fail).listen(SITE_PORT, '127.0.0.1', () => done(server));
  });
}

async function post(path: string, body: string, headers: Record<string, string> = {}): Promise<void> {
  const response = await fetch(`${API}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: SITE, ...headers },
    body,
  });
  if (!response.ok) throw new Error(`${path} answered ${response.status}: ${await response.text()}`);
}

async function main(): Promise<void> {
  const scratch = mkdtempSync(join(tmpdir(), 'promptspend-push-'));
  const state = join(scratch, 'state');
  const keys = await throwawayKeys();
  const notifySecret = randomBytes(32).toString('hex');
  const wranglerPath = createRequire(join(WORKER, 'package.json')).resolve('wrangler');
  const wrangler = createRequire(wranglerPath)(wranglerPath) as Wrangler;

  let site: Awaited<ReturnType<typeof serveSite>> | undefined;
  let api: LocalWorker | undefined;
  let browser: BrowserContext | undefined;
  try {
    execFileSync(
      process.execPath,
      [
        join(wranglerPath, '../../bin/wrangler.js'),
        ...['d1', 'migrations', 'apply', 'promptspend-alerts', '--local', '--persist-to', state],
      ],
      { cwd: WORKER, stdio: 'pipe', env: { ...process.env, CI: '1' } },
    );
    const text = (value: string) => ({ type: 'plain_text', value });
    api = await wrangler.unstable_startWorker({
      config: join(WORKER, 'wrangler.jsonc'),
      envFiles: [],
      bindings: {
        VAPID_PUBLIC_KEY: text(keys.publicKey),
        VAPID_PRIVATE_KEY: text(keys.privateKey),
        TOKEN_SECRET: text(randomBytes(32).toString('hex')),
        NOTIFY_SECRET: text(notifySecret),
        EMAIL_TRANSPORT: text('console'),
        SITE_ORIGIN: text(SITE),
        ALLOWED_ORIGINS: text(SITE),
      },
      dev: {
        server: { hostname: '127.0.0.1', port: API_PORT },
        inspector: false,
        watch: false,
        persist: state,
        logLevel: 'warn',
      },
    });
    await api.ready;
    site = await serveSite();

    // Push is off in private windows, which is what an ordinary Playwright
    // context is, so this one has a profile of its own.
    browser = await chromium.launchPersistentContext(join(scratch, 'profile'), {
      // The full browser: the headless-only build has no push service.
      channel: process.argv.includes('--chrome') ? 'chrome' : 'chromium',
      headless: !process.argv.includes('--headed'),
    });
    await browser.grantPermissions(['notifications'], { origin: SITE });
    const page = await browser.newPage();
    await page.goto(SITE);

    const subscription = await page.evaluate(
      async ({ api: service, key }) => {
        const registration = await navigator.serviceWorker.register(
          `/sw.js?api=${encodeURIComponent(service)}`,
        );
        await navigator.serviceWorker.ready;
        const made = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: key,
        });
        return made.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
      },
      { api: API, key: keys.publicKey },
    );
    console.log(`subscribed through ${new URL(subscription.endpoint).host}`);

    const shown = async (title: RegExp): Promise<void> => {
      const deadline = Date.now() + ARRIVAL_MS;
      const started = Date.now();
      for (;;) {
        const seen = await page.evaluate(async () => {
          const registration = await navigator.serviceWorker.ready;
          return (await registration.getNotifications()).map(({ title: name, body }) => ({ name, body }));
        });
        const match = seen.find(({ name }) => title.test(name));
        if (match) {
          console.log(`shown after ${Date.now() - started} ms: "${match.name}" / "${match.body}"`);
          return;
        }
        if (Date.now() > deadline) throw new Error(`nothing titled ${title} was shown in a minute`);
        await page.waitForTimeout(250);
      }
    };

    await post('/v1/push/subscribe', JSON.stringify({ ...subscription, scope: 'all', models: [] }));
    await shown(/^PromptSpend alerts are on$/);

    const body = JSON.stringify({
      eventId: `prices-check-${Date.now()}`,
      generatedAt: new Date().toISOString(),
      changes: [
        {
          kind: 'price',
          modelId: 'push-check',
          displayName: 'Push Check Model',
          provider: 'Example',
          before: { input: 2, output: 8 },
          after: { input: 1, output: 4 },
        },
      ],
    });
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = createHmac('sha256', notifySecret).update(`${timestamp}.${body}`).digest('hex');
    await post('/v1/notify', body, {
      'X-PromptSpend-Timestamp': timestamp,
      'X-PromptSpend-Signature': `v1=${signature}`,
    });
    await shown(/^(?!PromptSpend alerts are on$)/);

    const health = await (await fetch(`${API}/health`)).text();
    console.log(`the local service says: ${health}`);
    console.log('Push works from end to end.');
  } finally {
    await browser?.close();
    await api?.dispose();
    site?.close();
    rmSync(scratch, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  }
}

await main();
