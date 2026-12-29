import { env } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChangeSet, PriceChange } from './changes';
import { recordEvent } from './db/outbox';
import { findEmailById, findPushById, recordPushSuccess } from './db/queries';
import type { Env } from './env';
import { deliverDue, digestIdFor, digestIsDue, pushPayload, queueDigest } from './fanout';
import { clearDatabase, subscribe, subscribePush } from '../test/helpers';

const live = {
  ...env,
  EMAIL_TRANSPORT: 'cloudflare',
  EMAIL_API_TOKEN: 'test-token-not-real',
  CLOUDFLARE_ACCOUNT_ID: 'test-account',
} as unknown as Env;

const price = (modelId: string, from = 5, to = 4): PriceChange => ({
  modelId,
  displayName: modelId.toUpperCase(),
  provider: 'OpenAI',
  kind: 'price',
  before: { input: from, output: 30 },
  after: { input: to, output: 24 },
});
const set = (eventId: string, ...changes: PriceChange[]): ChangeSet => ({
  eventId,
  generatedAt: '2026-12-29T07:22:36.000Z',
  changes,
});
const announce = (change: ChangeSet) =>
  recordEvent(
    env.DB,
    change.eventId,
    JSON.stringify(change),
    change.changes.map((entry) => entry.modelId),
  );

interface Sent {
  url: string;
  body: string;
}
let sent: Sent[];
let answer: (url: string) => Response | Promise<Response>;
const accepted = () => Response.json({ success: true, result: { id: 'x' } });
const mails = () => sent.filter((call) => new URL(call.url).host === 'api.cloudflare.com');
const pushes = () => sent.filter((call) => new URL(call.url).host === 'fcm.googleapis.com');

beforeEach(async () => {
  await clearDatabase();
  sent = [];
  answer = (url) => (url.includes('fcm') ? new Response(null, { status: 201 }) : accepted());
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    sent.push({ url, body: typeof init?.body === 'string' ? init.body : '' });
    return answer(url);
  });
});
afterEach(() => vi.restoreAllMocks());

const outcomes = async () =>
  (
    await env.DB.prepare('SELECT outcome FROM deliveries ORDER BY outcome').all<{ outcome: string }>()
  ).results.map((row) => row.outcome);
/** Make everything waiting due now. */
const later = () =>
  env.DB.prepare(
    "UPDATE deliveries SET sent_at = '2026-01-01T00:00:00.000Z' WHERE outcome LIKE 'waiting:%'",
  ).run();

describe('delivering a change', () => {
  it('sends each person one email and one push, and never repeats them', async () => {
    await subscribe('a@example.com', 'all', []);
    await subscribePush('one', 'all');
    await announce(set('e1', price('m1'), price('m2')));

    await Promise.all([deliverDue(live, 5_000), deliverDue(live, 5_000)]);
    await deliverDue(live, 5_000);
    expect(mails()).toHaveLength(1);
    expect(pushes()).toHaveLength(1);
    expect(await outcomes()).toEqual(['sent', 'sent']);
  });

  it('tells a follower about their model only', async () => {
    await subscribe('a@example.com', 'followed', ['m2']);
    await announce(set('e1', price('m1'), price('m2')));
    await deliverDue(live, 5_000);
    // Links carry random keys, and a key may well spell "M1".
    const readable = mails()[0].body.replace(/(t|alerts)=[\w.-]+/g, '');
    expect(readable).toContain('M2');
    expect(readable).not.toContain('M1');
  });

  it('respects someone who left after the change was queued', async () => {
    const reader = await subscribe('a@example.com', 'all', []);
    await announce(set('e1', price('m1')));
    await env.DB.prepare("UPDATE email_subscribers SET status = 'unsubscribed' WHERE id = ?")
      .bind(reader.id)
      .run();
    await deliverDue(live, 5_000);
    expect(mails()).toHaveLength(0);
    expect(await outcomes()).toEqual(['gone']);
  });

  it('works through a list far longer than one page', async () => {
    await env.DB.exec(
      `INSERT INTO email_subscribers (id, email, status, cadence, scope, created_at) WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 130) SELECT 'id-' || i, 'r' || i || '@example.com', 'active', 'instant', 'all', '2026-01-01T00:00:00.000Z' FROM n`,
    );
    await announce(set('e1', price('m1')));
    expect((await deliverDue(live, 60_000)).email.sent).toBe(130);
    expect(new Set(mails().map((mail) => mail.body)).size).toBe(130);
  }, 20_000);
});

describe('when email fails', () => {
  /**
   * The fault this suite exists for: an expired key was counted against every
   * subscriber, and three price changes later the whole list was retired.
   */
  it.each([401, 403])('an HTTP %i is our fault: nobody is blamed and nothing is lost', async (status) => {
    const readers = [];
    for (let index = 0; index < 20; index += 1)
      readers.push(await subscribe(`r${index}@example.com`, 'all', []));
    answer = () => Response.json({ errors: [{ code: 10000 }] }, { status });
    for (const event of ['e1', 'e2', 'e3', 'e4']) {
      await announce(set(event, price('m1')));
      expect((await deliverDue(live, 5_000)).email.fault).toContain(String(status));
    }
    for (const reader of readers) {
      expect(await findEmailById(env.DB, reader.id)).toMatchObject({ status: 'active', bounce_count: 0 });
    }

    // The key is fixed: everything owed goes out.
    answer = accepted;
    await later();
    await deliverDue(live, 30_000);
    expect(new Set(await outcomes())).toEqual(new Set(['sent']));
  });

  it('tries again after an outage', async () => {
    await subscribe('a@example.com', 'all', []);
    await announce(set('e1', price('m1')));
    answer = () => new Response(null, { status: 503 });
    expect((await deliverDue(live, 5_000)).email).toMatchObject({ sent: 0, retry: 1 });
    answer = accepted;
    await later();
    expect((await deliverDue(live, 5_000)).email.sent).toBe(1);
  });

  it('stops hammering a provider that accepts nothing', async () => {
    for (let index = 0; index < 60; index += 1) await subscribe(`r${index}@example.com`, 'all', []);
    await announce(set('e1', price('m1')));
    answer = () => new Response(null, { status: 503 });
    expect((await deliverDue(live, 5_000)).email.fault).toBeDefined();
    expect(mails().length).toBeLessThan(30);
  });

  it('counts a bounce reported inside a successful answer', async () => {
    const reader = await subscribe('a@example.com', 'all', []);
    await announce(set('e1', price('m1')));
    answer = () => Response.json({ success: true, result: { permanent_bounces: ['a@example.com'] } });
    await deliverDue(live, 5_000);
    expect((await findEmailById(env.DB, reader.id))?.bounce_count).toBe(1);
    expect(await outcomes()).toEqual(['failed:bounce']);
  });

  it('gives up on one message that is always refused, without blaming its reader', async () => {
    const reader = await subscribe('a@example.com', 'all', []);
    await announce(set('e1', price('m1')));
    answer = () => Response.json({ errors: [{ code: 10001 }] }, { status: 400 });
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await later();
      await deliverDue(live, 5_000);
    }
    expect(await outcomes()).toEqual(['failed:rejected']);
    expect((await findEmailById(env.DB, reader.id))?.bounce_count).toBe(0);
  });

  it('does not take push down with it', async () => {
    await subscribe('a@example.com', 'all', []);
    await subscribePush('one', 'all');
    await announce(set('e1', price('m1')));
    const result = await deliverDue({ ...live, EMAIL_API_TOKEN: undefined } as Env, 5_000);
    expect(result.email.fault).toBeDefined();
    expect(result.push.sent).toBe(1);
  });
});

describe('when push fails', () => {
  it('drops a device that no longer exists', async () => {
    const device = await subscribePush('one', 'all');
    await announce(set('e1', price('m1')));
    answer = () => new Response(null, { status: 410 });
    await deliverDue(live, 5_000);
    expect(await findPushById(env.DB, device.id)).toBeNull();
  });

  it('blames one device only when others are getting through', async () => {
    const good = await subscribePush('good', 'all');
    const bad = await subscribePush('bad', 'all');
    await announce(set('e1', price('m1')));
    answer = (url) => new Response(null, { status: url.endsWith('bad') ? 403 : 201 });
    await deliverDue(live, 5_000);
    expect((await findPushById(env.DB, bad.id))?.failure_count).toBe(1);
    expect((await findPushById(env.DB, good.id))?.failure_count).toBe(0);
  });

  it.each([400, 403])('blames nobody when every device answers %i', async (status) => {
    const device = await subscribePush('one', 'all');
    await announce(set('e1', price('m1')));
    answer = () => new Response(null, { status });
    await deliverDue(live, 5_000);
    expect((await findPushById(env.DB, device.id))?.failure_count).toBe(0);
    expect(await outcomes()).toEqual(['waiting:1']);
  });

  it('forgets earlier trouble once a device works', async () => {
    const device = await subscribePush('one', 'all');
    await env.DB.prepare('UPDATE push_subscriptions SET failure_count = 4 WHERE id = ?')
      .bind(device.id)
      .run();
    await recordPushSuccess(env.DB, device.id);
    expect((await findPushById(env.DB, device.id))?.failure_count).toBe(0);
  });
});

describe('push text', () => {
  it('names a few changes and counts the rest', () => {
    const changes = Array.from({ length: 6 }, (_, index) => price(`m${index}`));
    const body = (JSON.parse(pushPayload(env, 'e1', set('e1', ...changes))) as { body: string }).body;
    expect(body.split('\n')).toHaveLength(5);
    expect(body).toContain('and 2 more');
  });
});

describe('the weekly digest', () => {
  const monday = new Date('2026-12-28T14:00:00Z');

  it('is due from Monday afternoon and at no other time', () => {
    expect(digestIsDue(monday)).toBe(true);
    expect(digestIsDue(new Date('2026-12-28T23:55:00Z'))).toBe(true);
    expect(digestIsDue(new Date('2026-12-28T13:55:00Z'))).toBe(false);
    expect(digestIsDue(new Date('2026-12-29T14:00:00Z'))).toBe(false);
    expect(digestIdFor(monday)).toBe('digest-2026-12-28');
  });

  const status = (flaggedCount: number) =>
    Response.json({
      schemaVersion: 1,
      attemptedAt: '2026-12-28T07:20:00.000Z',
      outcome: 'ok',
      sources: [],
      flaggedCount,
      vendorCheck: { checkedAt: '2026-12-28T07:21:00.000Z', confirmed: 175, mismatched: 2, unconfirmed: 9 },
    });

  it('goes to weekly subscribers once, with what was really checked', async () => {
    await subscribe('w@example.com', 'all', [], 'weekly');
    await announce(set('e1', price('m1')));
    answer = (url) => (url.includes('sync-status') ? status(2) : accepted());

    expect(await queueDigest(live, monday)).toBe(true);
    expect(await queueDigest(live, monday)).toBe(false);
    await deliverDue(live, 5_000);
    await deliverDue(live, 5_000);
    expect(mails()).toHaveLength(1);
    expect(mails()[0].body).toContain('M1');
    expect(mails()[0].body).toContain('confirmed 175 prices, and 2 are marked as disputed');
  });

  it('says nothing about checks it could not read, and can be retried whole', async () => {
    await subscribe('w@example.com', 'all', [], 'weekly');
    await announce(set('e1', price('m1')));
    answer = () => new Response(null, { status: 503 });
    await queueDigest(live, monday);
    await deliverDue(live, 5_000);
    answer = accepted;
    await later();
    sent = [];
    await deliverDue(live, 5_000);
    expect(mails()[0].body).toContain('M1');
    expect(mails()[0].body).not.toContain('confirmed');
  });
});
