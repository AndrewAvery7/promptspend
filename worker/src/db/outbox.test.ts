import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  claim,
  dueDeliveries,
  expireOld,
  lastDeliveries,
  LEASE_MS,
  pruneDeliveryLog,
  pushRecord,
  queueHealth,
  recordDigest,
  recordEvent,
  recordMail,
  retryLater,
  settle,
} from './outbox';
import { undigestedEvents, unsubscribeEmail, upsertPendingEmail } from './queries';
import { clearDatabase, subscribe, subscribePush } from '../../test/helpers';

const db = () => env.DB;
const HOUR = 60 * 60 * 1000;

const outcomes = async () =>
  (
    await db()
      .prepare('SELECT subscriber_id, outcome FROM deliveries')
      .all<{ subscriber_id: string; outcome: string }>()
  ).results;
const owedTo = async () => (await outcomes()).map((row) => row.subscriber_id).sort();
/** Move everything about an event back in time. */
const age = (id: string, ms: number) =>
  db()
    .prepare('UPDATE events SET created_at = ? WHERE id = ?')
    .bind(new Date(Date.now() - ms).toISOString(), id)
    .run();

beforeEach(clearDatabase);

describe('who is owed a message', () => {
  it('is everyone on "all" and everyone following, and nobody else', async () => {
    const everything = await subscribe('all@example.com', 'all', []);
    const follower = await subscribe('sol@example.com', 'followed', ['gpt-5.6-sol']);
    await subscribe('other@example.com', 'followed', ['claude-opus-5']);

    await recordEvent(db(), 'e1', '{}', ['gpt-5.6-sol']);
    expect(await owedTo()).toEqual([everything.id, follower.id].sort());
  });

  it('counts a subscriber once however many followed models change', async () => {
    const reader = await subscribe('reader@example.com', 'followed', ['a', 'b', 'c']);
    await recordEvent(db(), 'e1', '{}', ['a', 'b', 'c']);
    expect(await owedTo()).toEqual([reader.id]);
  });

  it('works for a change set larger than one D1 statement can bind', async () => {
    const reader = await subscribe('reader@example.com', 'followed', ['model-94']);
    await recordEvent(
      db(),
      'e1',
      '{}',
      Array.from({ length: 120 }, (_, index) => `model-${index}`),
    );
    expect(await owedTo()).toEqual([reader.id]);
  });

  it('leaves out pending, unsubscribed and weekly subscribers', async () => {
    await upsertPendingEmail(db(), {
      email: 'p@example.com',
      cadence: 'instant',
      scope: 'all',
      consentIpHash: null,
    });
    await unsubscribeEmail(db(), (await subscribe('gone@example.com', 'all', [])).id);
    await subscribe('weekly@example.com', 'all', [], 'weekly');
    await recordEvent(db(), 'e1', '{}', ['anything']);
    expect(await owedTo()).toEqual([]);
  });

  it('treats push the same way, and leaves out devices that keep failing', async () => {
    const wide = await subscribePush('wide', 'all');
    const narrow = await subscribePush('narrow', 'followed', ['gpt-5.6-sol']);
    const broken = await subscribePush('broken', 'all');
    await db().prepare('UPDATE push_subscriptions SET failure_count = 5 WHERE id = ?').bind(broken.id).run();

    await recordEvent(db(), 'e1', '{}', ['gpt-5.6-sol']);
    expect(await owedTo()).toEqual([wide.id, narrow.id].sort());
  });

  /** A retried notify must not mail someone who signed up in between. */
  it('is settled the first time: a repeat adds nobody', async () => {
    const first = await subscribe('first@example.com', 'all', []);
    expect(await recordEvent(db(), 'e1', '{}', ['m'])).toBe(true);
    await subscribe('later@example.com', 'all', []);
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(await recordEvent(db(), 'e1', '{}', ['m'])).toBe(false);
    expect(await owedTo()).toEqual([first.id]);
  });
});

describe('the digest', () => {
  it('is owed to weekly subscribers once, and retires its events with it', async () => {
    const weekly = await subscribe('weekly@example.com', 'all', [], 'weekly');
    await subscribe('instant@example.com', 'all', []);
    await db()
      .prepare("INSERT INTO events (id, created_at, payload, model_ids) VALUES ('e1', ?, '{}', '[]')")
      .bind(new Date().toISOString())
      .run();

    expect(await recordDigest(db(), 'digest-2026-12-28', '{"digest":true}', ['e1'])).toBe(true);
    expect(await owedTo()).toEqual([weekly.id]);
    // Neither the covered event nor the digest itself may land in the next one.
    expect(await undigestedEvents(db())).toEqual([]);
    expect(await recordDigest(db(), 'digest-2026-12-28', '{"digest":true}', [])).toBe(false);
  });

  /** Deploying the queue on a Monday must not send that Monday's digest twice. */
  it('is not repeated when the version before the queue already sent it', async () => {
    const weekly = await subscribe('weekly@example.com', 'all', [], 'weekly');
    await db()
      .prepare(
        `INSERT INTO deliveries (id, event_id, subscriber_kind, subscriber_id, channel, sent_at, outcome)
         VALUES ('old', 'digest-2026-12-28', 'email', ?, 'weekly', ?, 'sent')`,
      )
      .bind(weekly.id, new Date().toISOString())
      .run();
    expect(await recordDigest(db(), 'digest-2026-12-28', '{}', [])).toBe(false);
  });
});

describe('claims', () => {
  it('go to exactly one of two runs holding the same message', async () => {
    await subscribe('reader@example.com', 'all', []);
    await recordEvent(db(), 'e1', '{}', ['m']);
    const [row] = await dueDeliveries(db(), 'email', 10);
    const won = await Promise.all([claim(db(), row), claim(db(), row)]);
    expect(won.filter(Boolean)).toHaveLength(1);
    expect(await dueDeliveries(db(), 'email', 10)).toEqual([]);
  });

  it('lapse when the run that took them died', async () => {
    await subscribe('reader@example.com', 'all', []);
    await recordEvent(db(), 'e1', '{}', ['m']);
    await claim(db(), (await dueDeliveries(db(), 'email', 10))[0]);
    await db()
      .prepare('UPDATE deliveries SET sent_at = ?')
      .bind(new Date(Date.now() - LEASE_MS - 1000).toISOString())
      .run();

    const [row] = await dueDeliveries(db(), 'email', 10);
    expect((await claim(db(), row))?.attempt).toBe(2);
  });

  it('put back a failed message for later, not for now', async () => {
    await subscribe('reader@example.com', 'all', []);
    await recordEvent(db(), 'e1', '{}', ['m']);
    const claimed = await claim(db(), (await dueDeliveries(db(), 'email', 10))[0]);
    await retryLater(db(), claimed!);
    expect(await dueDeliveries(db(), 'email', 10)).toEqual([]);
    expect((await outcomes())[0].outcome).toBe('waiting:1');
  });

  /** Rows from before the queue must never read as owed. */
  it('ignore every state the old version wrote', async () => {
    await db()
      .prepare("INSERT INTO events (id, created_at, payload, model_ids) VALUES ('old', ?, '{}', '[]')")
      .bind(new Date().toISOString())
      .run();
    for (const [index, outcome] of ['claimed', 'sent', 'failed', 'retry:503', 'failed:403'].entries()) {
      await db()
        .prepare(
          `INSERT INTO deliveries (id, event_id, subscriber_kind, subscriber_id, channel, sent_at, outcome)
           VALUES (?, 'old', 'email', 's', 'instant', '2026-01-01T00:00:00.000Z', ?)`,
        )
        .bind(`old-${index}`, outcome)
        .run();
    }
    expect(await dueDeliveries(db(), 'email', 10)).toEqual([]);
    expect((await queueHealth(db())).stuck.email).toBe(false);
  });
});

it('serves devices that have worked before new ones, oldest first', async () => {
  const add = async (name: string, created: string, worked: string | null) => {
    const row = await subscribePush(name, 'all');
    await db()
      .prepare('UPDATE push_subscriptions SET created_at = ?, last_success_at = ? WHERE id = ?')
      .bind(created, worked, row.id)
      .run();
    return row.id;
  };
  const junk = await add('junk', '2026-01-01T00:00:00.000Z', null);
  const recent = await add('recent', '2026-06-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z');
  const oldest = await add('oldest', '2026-02-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z');
  await recordEvent(db(), 'e1', '{}', ['m']);
  expect((await dueDeliveries(db(), 'push', 10)).map((row) => row.subscriber_id)).toEqual([
    oldest,
    recent,
    junk,
  ]);
});

describe('health', () => {
  const setup = async (count: number) => {
    for (let index = 0; index < count; index += 1) await subscribePush(`d${index}`, 'all');
    await recordEvent(db(), 'e1', '{}', ['m']);
    return dueDeliveries(db(), 'push', 50);
  };

  it('is fine while messages are merely fresh', async () => {
    await subscribe('reader@example.com', 'all', []);
    await recordEvent(db(), 'e1', '{}', ['m']);
    expect((await queueHealth(db())).stuck).toEqual({ email: false, push: false });
  });

  it('reports email that has waited over an hour', async () => {
    await subscribe('reader@example.com', 'all', []);
    await recordEvent(db(), 'e1', '{}', ['m']);
    await age('e1', 2 * HOUR);
    expect((await queueHealth(db())).stuck).toEqual({ email: true, push: false });
  });

  it('does not raise an alarm over one odd address when everybody else got theirs', async () => {
    for (let index = 0; index < 4; index += 1) await subscribe(`r${index}@example.com`, 'all', []);
    await recordEvent(db(), 'e1', '{}', ['m']);
    const rows = await dueDeliveries(db(), 'email', 10);
    for (const row of rows.slice(0, 2)) await settle(db(), (await claim(db(), row))!, 'sent');
    await age('e1', 2 * HOUR);
    expect((await queueHealth(db())).stuck.email).toBe(true);
    await settle(db(), (await claim(db(), rows[2]!))!, 'sent');
    expect((await queueHealth(db())).stuck.email).toBe(false);
  });

  it('does not raise an alarm over one dead device among working ones', async () => {
    const rows = await setup(3);
    for (const row of rows.slice(0, 2)) await settle(db(), (await claim(db(), row))!, 'sent');
    await age('e1', 2 * HOUR);
    expect((await queueHealth(db())).stuck.push).toBe(false);
  });

  it('calls push working when one device of three got the last alert, and failing when none did', async () => {
    const rows = await setup(3);
    expect(await pushRecord(db())).toBe('unproven');
    await settle(db(), (await claim(db(), rows[0]!))!, 'failed:403');
    await settle(db(), (await claim(db(), rows[1]!))!, 'expired');
    expect(await pushRecord(db())).toBe('failing');
    await settle(db(), (await claim(db(), rows[2]!))!, 'sent');
    expect(await pushRecord(db())).toBe('working');
  });

  it('judges push by its last alert, and forgets failures from weeks ago', async () => {
    const [row] = await setup(1);
    await settle(db(), (await claim(db(), row!))!, 'failed:0');
    await recordEvent(db(), 'e2', '{}', ['m']);
    // The newer one is still under way and says nothing yet.
    expect(await pushRecord(db())).toBe('failing');
    await age('e1', 26 * 24 * HOUR);
    expect(await pushRecord(db())).toBe('unproven');
  });

  it('gives up on old news, and says so', async () => {
    await setup(2);
    await subscribe('reader@example.com', 'all', []);
    await age('e1', 25 * HOUR);
    // Push is a day old and worthless; email still has two days to run.
    expect(await expireOld(db())).toBe(2);
    expect((await queueHealth(db())).expired).toEqual({ email: false, push: true });
    expect(await dueDeliveries(db(), 'push', 10)).toEqual([]);
  });

  /** One made-up address once turned /health to 503 for three days, hiding any real outage. */
  it('ignores mail to one person, which any stranger can cause', async () => {
    for (const [index, outcome] of ['failed:rejected', 'expired', 'unknown', 'waiting:3'].entries()) {
      const junk = await upsertPendingEmail(db(), {
        email: `junk${index}@example.com`,
        cadence: 'instant',
        scope: 'all',
        consentIpHash: null,
      });
      await recordMail(db(), junk.id, 'confirm');
      await db()
        .prepare('UPDATE deliveries SET outcome = ? WHERE subscriber_id = ?')
        .bind(outcome, junk.id)
        .run();
    }
    await db()
      .prepare('UPDATE events SET created_at = ?')
      .bind(new Date(Date.now() - 2 * HOUR).toISOString())
      .run();
    expect(await queueHealth(db())).toEqual({
      stuck: { email: false, push: false },
      expired: { email: false, push: false },
      unanswered: false,
    });
  });

  it('reports an alert that most of its readers bounced', async () => {
    for (let index = 0; index < 3; index += 1) await subscribe(`r${index}@example.com`, 'all', []);
    await recordEvent(db(), 'e1', '{}', ['m']);
    const rows = await dueDeliveries(db(), 'email', 10);
    for (const [index, row] of rows.entries())
      await settle(db(), (await claim(db(), row))!, index === 0 ? 'sent' : 'failed:bounce');
    expect((await queueHealth(db())).stuck.email).toBe(true);
  });

  it('publishes days, never times or counts', async () => {
    const reader = await subscribe('reader@example.com', 'all', []);
    await db()
      .prepare("UPDATE email_subscribers SET last_sent_at = '2026-12-28T14:00:09.123Z' WHERE id = ?")
      .bind(reader.id)
      .run();
    expect(await lastDeliveries(db())).toEqual({ email: '2026-12-28', push: null, digest: null });
  });
});

it('keeps the delivery log for a year', async () => {
  await subscribe('reader@example.com', 'all', []);
  await recordEvent(db(), 'recent', '{}', ['m']);
  await recordEvent(db(), 'ancient', '{}', ['m']);
  const old = new Date(Date.now() - 366 * 24 * HOUR).toISOString();
  await age('ancient', 366 * 24 * HOUR);
  await db().prepare("UPDATE deliveries SET sent_at = ? WHERE event_id = 'ancient'").bind(old).run();
  await pruneDeliveryLog(db());
  const left = await db().prepare('SELECT event_id FROM deliveries').all();
  expect(left.results).toEqual([{ event_id: 'recent' }]);
  expect((await db().prepare('SELECT id FROM events').all()).results).toEqual([{ id: 'recent' }]);
});
