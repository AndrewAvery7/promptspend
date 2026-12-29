import { env } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChangeSet, PriceChange } from './changes';
import { claim, dueDeliveries, queueHealth, recordEvent, recordMail } from './db/outbox';
import { findEmailById, findPushById, recordPushSuccess, upsertPendingEmail } from './db/queries';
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

/** A list of confirmed readers, added in one statement so a slow PC is not what the test measures. */
async function manyReaders(count: number): Promise<string[]> {
  await env.DB.exec(
    `INSERT INTO email_subscribers (id, email, status, cadence, scope, created_at) WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${count}) SELECT 'id-' || i, 'r' || i || '@example.com', 'active', 'instant', 'all', '2026-01-01T00:00:00.000Z' FROM n`,
  );
  return Array.from({ length: count }, (_, index) => `id-${index + 1}`);
}
/** Where every email subscriber stands. */
const standing = async () =>
  (
    await env.DB.prepare('SELECT status, bounce_count FROM email_subscribers ORDER BY id').all<{
      status: string;
      bounce_count: number;
    }>()
  ).results;
const toWhom = (mail: Sent) => (JSON.parse(mail.body) as { to: string }).to;
/** Answer by address; everybody else's mail is accepted. */
const answerFor = (address: string, refusal: () => Response) => {
  answer = () => (toWhom(sent[sent.length - 1]) === address ? refusal() : accepted());
};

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
    await manyReaders(130);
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
  it.each([401, 403])(
    'an HTTP %i is our fault: nobody is blamed and nothing is lost',
    async (status) => {
      const readers = await manyReaders(20);
      answer = () => Response.json({ errors: [{ code: 10000 }] }, { status });
      for (const event of ['e1', 'e2', 'e3', 'e4']) {
        await announce(set(event, price('m1')));
        expect((await deliverDue(live, 5_000)).email.fault).toContain(String(status));
      }
      expect(await standing()).toEqual(readers.map(() => ({ status: 'active', bounce_count: 0 })));

      // The key is fixed: everything owed goes out.
      answer = accepted;
      await later();
      await deliverDue(live, 30_000);
      expect(new Set(await outcomes())).toEqual(new Set(['sent']));
      expect(await outcomes()).toHaveLength(readers.length * 4);
    },
    60_000,
  );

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
    await manyReaders(60);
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
    await subscribe('b@example.com', 'followed', ['m2']);
    await announce(set('e1', price('m1')));
    answerFor('a@example.com', () => Response.json({ errors: [{ code: 10001 }] }, { status: 400 }));
    for (let attempt = 0; attempt < 3; attempt += 1) {
      // Something else is accepted in the same run, so the refusal is about this message.
      await announce(set(`other-${attempt}`, price('m2')));
      await env.DB.prepare("DELETE FROM deliveries WHERE event_id LIKE 'other-%' AND subscriber_id = ?")
        .bind(reader.id)
        .run();
      await later();
      await deliverDue(live, 5_000);
    }
    expect(await outcomes()).toEqual(['failed:rejected', 'sent', 'sent', 'sent']);
    expect((await findEmailById(env.DB, reader.id))?.bounce_count).toBe(0);
  });

  /** A suppressed *sender* gets the same code, and once retired the whole list in three price changes. */
  it('retires nobody when every recipient is refused as suppressed, and raises the alarm', async () => {
    const readers = await manyReaders(6);
    answer = () => Response.json({ errors: [{ code: 10205 }] }, { status: 400 });
    for (const event of ['jan-1', 'jan-4', 'jan-7']) {
      await announce(set(event, price('m1')));
      await later();
      expect((await deliverDue(live, 5_000)).email).toMatchObject({ sent: 0, dropped: 0 });
    }
    expect(await standing()).toEqual(readers.map(() => ({ status: 'active', bounce_count: 0 })));
    await env.DB.prepare('UPDATE events SET created_at = ?')
      .bind(new Date(Date.now() - 2 * 3600_000).toISOString())
      .run();
    expect((await queueHealth(env.DB)).stuck.email).toBe(true);

    // The sender is cleared: every alert is still owed, and goes out.
    answer = accepted;
    await later();
    await deliverDue(live, 30_000);
    expect(await outcomes()).toEqual(Array.from({ length: 18 }, () => 'sent'));
  }, 30_000);

  it('counts a suppressed address against its reader when other mail is accepted', async () => {
    const reader = await subscribe('a@example.com', 'all', []);
    await subscribe('b@example.com', 'all', []);
    await announce(set('e1', price('m1')));
    answerFor('a@example.com', () => Response.json({ errors: [{ code: 10205 }] }, { status: 400 }));
    await deliverDue(live, 5_000);
    expect((await findEmailById(env.DB, reader.id))?.bounce_count).toBe(1);
    expect(await outcomes()).toEqual(['failed:bounce', 'sent']);
  });

  /** The sender can become suppressed while a run is under way. */
  it('blames nobody when mail stops being accepted halfway through a run', async () => {
    await manyReaders(30);
    await announce(set('e1', price('m1')));
    answer = () =>
      mails().length <= 20 ? accepted() : Response.json({ errors: [{ code: 10205 }] }, { status: 400 });
    await deliverDue(live, 20_000);
    expect((await standing()).filter((reader) => reader.bounce_count > 0)).toEqual([]);
    expect((await outcomes()).filter((outcome) => outcome.startsWith('failed'))).toEqual([]);
  }, 20_000);

  it('keeps an alert owed when the provider refuses everybody’s, however often', async () => {
    await manyReaders(4);
    await announce(set('e1', price('m1')));
    answer = () => Response.json({ errors: [{ code: 10202 }] }, { status: 400 });
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await later();
      await deliverDue(live, 5_000);
    }
    answer = accepted;
    await later();
    await deliverDue(live, 5_000);
    expect(await outcomes()).toEqual(['sent', 'sent', 'sent', 'sent']);
  }, 20_000);

  /** The provider may well have taken it. Each blind retry is another copy in somebody's inbox. */
  it.each([
    ['answers too late', () => Promise.reject(new DOMException('slow', 'TimeoutError'))],
    ['answers with a bare 5xx', () => new Response(null, { status: 502 })],
  ])(
    'repeats a message at most once when the provider %s, then raises the alarm',
    async (_, reply) => {
      await subscribe('a@example.com', 'all', []);
      await announce(set('e1', price('m1')));
      answer = reply;
      for (let attempt = 0; attempt < 16; attempt += 1) {
        await later();
        await deliverDue(live, 5_000);
      }
      expect(mails()).toHaveLength(2);
      expect(await outcomes()).toEqual(['unknown']);
      expect((await queueHealth(env.DB)).unanswered).toBe(true);
    },
    20_000,
  );

  it('counts a run that died mid-send as unanswered too', async () => {
    await subscribe('a@example.com', 'all', []);
    await announce(set('e1', price('m1')));
    for (let death = 0; death < 3; death += 1) {
      const [row] = await dueDeliveries(env.DB, 'email', 1);
      if (row) await claim(env.DB, row);
      await env.DB.prepare(
        "UPDATE deliveries SET sent_at = '2026-01-01T00:00:00.000Z' WHERE outcome LIKE 'sending:%'",
      ).run();
    }
    await deliverDue(live, 5_000);
    expect(mails()).toHaveLength(0);
    expect(await outcomes()).toEqual(['unknown']);
  });

  it('risks one message, not the list, while the provider does not answer', async () => {
    await manyReaders(40);
    await announce(set('e1', price('m1')));
    answer = () => Promise.reject(new DOMException('slow', 'TimeoutError'));
    expect((await deliverDue(live, 5_000)).email.fault).toBeDefined();
    expect(mails()).toHaveLength(1);
    answer = accepted;
    expect((await deliverDue(live, 30_000)).email.sent).toBe(39);
  }, 40_000);

  it('serves price alerts before mail that anybody can cause', async () => {
    for (let index = 0; index < 12; index += 1) {
      const junk = await upsertPendingEmail(env.DB, {
        email: `junk${index}@example.com`,
        cadence: 'instant',
        scope: 'all',
        consentIpHash: null,
      });
      await recordMail(env.DB, junk.id, 'confirm');
    }
    await subscribe('a@example.com', 'all', []);
    await announce(set('e1', price('m1')));
    answer = () =>
      toWhom(sent[sent.length - 1]).startsWith('junk')
        ? Response.json({ errors: [{ code: 10202 }] }, { status: 400 })
        : accepted();
    await deliverDue(live, 10_000);
    expect(toWhom(mails()[0])).toBe('a@example.com');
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

  it('lets a device go after five refusals in a row while others get through', async () => {
    await subscribePush('good', 'all');
    const bad = await subscribePush('bad', 'all');
    await env.DB.prepare('UPDATE push_subscriptions SET failure_count = 4 WHERE id = ?').bind(bad.id).run();
    await announce(set('e1', price('m1')));
    answer = (url) => new Response(null, { status: url.endsWith('bad') ? 403 : 201 });
    await deliverDue(live, 5_000);
    expect(await findPushById(env.DB, bad.id)).toBeNull();
    expect((await outcomes()).sort()).toEqual(['failed:403', 'sent']);
  });

  /** Three rows like this stayed on the list for weeks and failed every time. */
  it('lets a device go at once when its keys are not keys', async () => {
    const junk = await subscribePush('junk', 'all');
    await env.DB.prepare('UPDATE push_subscriptions SET p256dh = ?').bind('A'.repeat(87)).run();
    await announce(set('e1', price('m1')));
    await deliverDue(live, 5_000);
    expect(pushes()).toHaveLength(0);
    expect(await findPushById(env.DB, junk.id)).toBeNull();
    expect(await outcomes()).toEqual(['failed:keys']);
  });

  it('never sends the news a device missed while push was failing', async () => {
    const device = await subscribePush('one', 'all');
    for (const id of ['e1', 'e2', 'e3']) await announce(set(id, price('m1')));
    await env.DB.prepare("UPDATE deliveries SET outcome = 'failed:0'").run();
    await env.DB.prepare('UPDATE push_subscriptions SET failure_count = 5').run();

    await deliverDue(live, 5_000);
    // The same device signs up again, and push works now.
    await subscribePush('one', 'all');
    await recordPushSuccess(env.DB, device.id);
    await deliverDue(live, 5_000);
    expect(pushes()).toHaveLength(0);

    await announce(set('e4', price('m2')));
    await deliverDue(live, 5_000);
    expect(pushes()).toHaveLength(1);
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
