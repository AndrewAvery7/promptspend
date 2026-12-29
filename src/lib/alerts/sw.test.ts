import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

/** `public/sw.js` ships as it is, so this runs the file itself against a pretend browser. */
const SOURCE = readFileSync(resolve(process.cwd(), 'public/sw.js'), 'utf8');
const SCOPE = 'https://promptspend.com/';
const OLD = 'https://fcm.googleapis.com/fcm/send/old';
const NEW = 'https://fcm.googleapis.com/fcm/send/new';

function start({
  remembered,
  api = 'https://api.promptspend.dev',
}: { remembered?: string; api?: string } = {}) {
  const listeners = new Map<string, (event: unknown) => void>();
  const memory = new Map<string, string>(remembered ? [[`${SCOPE}current-endpoint`, remembered]] : []);
  const requests: { url: string; body: unknown }[] = [];
  const subscription = { endpoint: NEW, toJSON: () => ({ keys: { p256dh: 'p', auth: 'a' } }) };
  const subscribe = vi.fn(async (_options: { applicationServerKey: unknown }) => subscription);
  const self = {
    addEventListener: (name: string, handler: (event: unknown) => void) => listeners.set(name, handler),
    location: { href: `${SCOPE}sw.js?api=${encodeURIComponent(api)}` },
    registration: { scope: SCOPE, pushManager: { subscribe } },
  };
  const caches = {
    open: async () => ({
      match: async (key: string) => (memory.has(key) ? new Response(memory.get(key)) : undefined),
      put: async (key: string, response: Response) => void memory.set(key, await response.text()),
    }),
  };
  const fetch = async (url: string, init?: { body?: string }) => {
    requests.push({ url, body: init?.body ? JSON.parse(init.body) : undefined });
    return new Response(JSON.stringify({ vapidPublicKey: 'AQID' }));
  };
  new Function('self', 'caches', 'fetch', SOURCE)(self, caches, fetch);

  const change = async (event: object) => {
    let work: Promise<unknown> = Promise.resolve();
    listeners.get('pushsubscriptionchange')!({ ...event, waitUntil: (p: Promise<unknown>) => (work = p) });
    await work;
  };
  return { change, memory, requests, subscribe };
}

const renewal = { oldEndpoint: OLD, endpoint: NEW, keys: { p256dh: 'p', auth: 'a' } };

describe('a browser replacing its push address', () => {
  /** It used to sign the new address up for everything, whatever the person had chosen. */
  it('tells the service which address is replaced, and chooses nothing itself', async () => {
    const worker = start();
    const applicationServerKey = new ArrayBuffer(3);
    await worker.change({ oldSubscription: { endpoint: OLD, options: { applicationServerKey } } });
    expect(worker.requests).toEqual([{ url: 'https://api.promptspend.dev/v1/push/renew', body: renewal }]);
    expect(worker.subscribe.mock.calls[0]?.[0].applicationServerKey).toBe(applicationServerKey);
    expect([...worker.memory.values()]).toEqual([NEW]);
  });

  /** Some browsers leave the old one out. That used to end the alerts without a word. */
  it('works from what the page remembered when the browser does not say', async () => {
    const worker = start({ remembered: OLD });
    await worker.change({ oldSubscription: null });
    expect(worker.requests.map(({ url }) => url)).toEqual([
      'https://api.promptspend.dev/v1/config',
      'https://api.promptspend.dev/v1/push/renew',
    ]);
    expect(worker.requests[1]?.body).toEqual(renewal);
    expect(worker.subscribe.mock.calls[0]?.[0].applicationServerKey).toEqual(new Uint8Array([1, 2, 3]));
  });

  it('invents nothing when nobody knows which address it was', async () => {
    const worker = start();
    await worker.change({ oldSubscription: null });
    expect(worker.requests).toEqual([]);
  });

  it('never sends to an address outside the list', async () => {
    const worker = start({ remembered: OLD, api: 'https://evil.example' });
    await worker.change({});
    expect(worker.requests).toEqual([]);
  });
});
