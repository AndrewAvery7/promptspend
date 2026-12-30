import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  activateEmail,
  activateLaunch,
  deletePushSubscription,
  findEmailByAddress,
  findEmailById,
  getFollows,
  normaliseEmail,
  prunePendingSubscribers,
  recordEmailBounce,
  recordEmailSuccess,
  setFollows,
  unsubscribeEmail,
  upsertPendingEmail,
  upsertPendingLaunch,
  upsertPushSubscription,
  withinRateLimit,
} from './queries';
import { clearDatabase, subscribe } from '../../test/helpers';

const db = () => env.DB;

beforeEach(clearDatabase);

describe('email subscribers', () => {
  it('treats addresses case-insensitively without inventing aliases', async () => {
    await upsertPendingEmail(db(), {
      email: 'Reader@Example.COM',
      cadence: 'weekly',
      scope: 'all',
      consentIpHash: null,
    });
    expect(await findEmailByAddress(db(), 'reader@example.com')).not.toBeNull();

    // `+tag` and dots are genuinely different addresses at many providers, so
    // they must not be folded together.
    expect(normaliseEmail('Reader+alerts@Example.com')).toBe('reader+alerts@example.com');
    expect(normaliseEmail(' A.B@example.com ')).toBe('a.b@example.com');
  });

  it('submitting the form twice does not create a second row', async () => {
    const first = await subscribe('reader@example.com', 'all', []);

    const second = await upsertPendingEmail(db(), {
      email: 'reader@example.com',
      cadence: 'instant',
      scope: 'all',
      consentIpHash: null,
    });

    expect(second.id).toBe(first.id);
    expect(second.status).toBe('pending');
    const { results } = await db().prepare('SELECT id FROM email_subscribers').all();
    expect(results).toHaveLength(1);
  });

  it('commits a pending subscription and its follows as one operation', async () => {
    const subscriber = await upsertPendingEmail(db(), {
      email: 'reader@example.com',
      cadence: 'instant',
      scope: 'followed',
      consentIpHash: 'hash',
      modelIds: ['a', 'b', 'a'],
    });

    expect(await getFollows(db(), 'email', subscriber.id)).toEqual(['a', 'b']);

    await upsertPendingEmail(db(), {
      email: 'reader@example.com',
      cadence: 'weekly',
      scope: 'followed',
      consentIpHash: 'hash-2',
      modelIds: ['c'],
    });
    expect(await getFollows(db(), 'email', subscriber.id)).toEqual(['c']);
  });

  /** The privacy page says the connection code goes when the address is confirmed. */
  it('keeps the connection code until the address is confirmed, then forgets it', async () => {
    const details = {
      email: 'reader@example.com',
      cadence: 'weekly',
      scope: 'all',
      consentIpHash: 'code',
    } as const;
    const signup = await upsertPendingEmail(db(), details);
    const code = async (table: string, id: string) =>
      (await db().prepare(`SELECT consent_ip_hash AS code FROM ${table} WHERE id = ?`).bind(id).first<{
        code: string | null;
      }>())!.code;
    expect(await code('email_subscribers', signup.id)).toBe('code');
    await activateEmail(db(), signup.id);
    expect(await code('email_subscribers', signup.id)).toBeNull();

    const launch = await upsertPendingLaunch(db(), { email: 'reader@example.com', consentIpHash: 'code' });
    expect(await code('launch_subscribers', launch.id)).toBe('code');
    await activateLaunch(db(), launch.id);
    expect(await code('launch_subscribers', launch.id)).toBeNull();
  });

  it('the clean-up migration clears confirmed rows only', async () => {
    for (const [email, status, confirmed] of [
      ['active@example.com', 'active', '2026-12-01T00:00:00Z'],
      ['bounced@example.com', 'bounced', '2026-12-01T00:00:00Z'],
      ['waiting@example.com', 'pending', null],
      ['back-again@example.com', 'pending', '2026-12-01T00:00:00Z'],
    ]) {
      const row = await upsertPendingEmail(db(), {
        email: email!,
        cadence: 'weekly',
        scope: 'all',
        consentIpHash: 'code',
      });
      await db()
        .prepare('UPDATE email_subscribers SET status = ?, confirmed_at = ? WHERE id = ?')
        .bind(status, confirmed, row.id)
        .run();
    }
    const migration = env.TEST_MIGRATIONS.find(({ name }) => name.startsWith('0005_'))!;
    await db().batch(migration.queries.map((query) => db().prepare(query)));
    const { results } = await db()
      .prepare('SELECT email FROM email_subscribers WHERE consent_ip_hash IS NOT NULL ORDER BY email')
      .all();
    expect(results.map((row) => row.email)).toEqual(['back-again@example.com', 'waiting@example.com']);
  });

  /**
   * The unsubscribe copy promises the address is deleted and that subscribing
   * again "starts fresh". Both halves are asserted here, because the code used
   * to flag the row instead — which made the promise false and quietly kept an
   * address someone had asked us to forget.
   */
  it('unsubscribing deletes the address rather than flagging it', async () => {
    const subscriber = await subscribe('reader@example.com', 'followed', ['gpt-5.6-sol', 'claude-sonnet-5']);
    expect(await getFollows(db(), 'email', subscriber.id)).toHaveLength(2);

    await unsubscribeEmail(db(), subscriber.id);

    expect(await findEmailById(db(), subscriber.id)).toBeNull();
    expect(await findEmailByAddress(db(), 'reader@example.com')).toBeNull();
    expect(await getFollows(db(), 'email', subscriber.id)).toEqual([]);
  });

  it('subscribing again after unsubscribing starts a fresh record', async () => {
    const first = await subscribe('reader@example.com', 'all', []);
    await unsubscribeEmail(db(), first.id);

    const second = await upsertPendingEmail(db(), {
      email: 'reader@example.com',
      cadence: 'weekly',
      scope: 'all',
      consentIpHash: null,
    });

    expect(second.id).not.toBe(first.id);
    expect(second.status).toBe('pending');
    const { results } = await db().prepare('SELECT id FROM email_subscribers').all();
    expect(results).toHaveLength(1);
  });

  it('deletes unconfirmed signups after a week', async () => {
    const stale = await upsertPendingEmail(db(), {
      email: 'never-confirmed@example.com',
      cadence: 'weekly',
      scope: 'all',
      consentIpHash: null,
    });
    await db()
      .prepare('UPDATE email_subscribers SET consent_at = ? WHERE id = ?')
      .bind(new Date(Date.now() - 8 * 24 * 3600 * 1000).toISOString(), stale.id)
      .run();

    await subscribe('confirmed@example.com', 'all', []);

    expect(await prunePendingSubscribers(db())).toBe(1);
    expect(await findEmailByAddress(db(), 'never-confirmed@example.com')).toBeNull();
    expect(await findEmailByAddress(db(), 'confirmed@example.com')).not.toBeNull();
  });

  /** Somebody who signs up again must not lose the link they were just sent. */
  it('counts the week from the latest sign-up', async () => {
    const details = {
      email: 'back@example.com',
      cadence: 'weekly',
      scope: 'all',
      consentIpHash: null,
    } as const;
    const first = await upsertPendingEmail(db(), details);
    const old = new Date(Date.now() - 8 * 24 * 3600 * 1000).toISOString();
    await db()
      .prepare('UPDATE email_subscribers SET created_at = ?, consent_at = ? WHERE id = ?')
      .bind(old, old, first.id)
      .run();
    await upsertPendingEmail(db(), details);
    expect(await prunePendingSubscribers(db())).toBe(0);
  });

  it('prunes dependent follows and management codes with a stale pending signup', async () => {
    const stale = await upsertPendingEmail(db(), {
      email: 'stale@example.com',
      cadence: 'weekly',
      scope: 'followed',
      consentIpHash: null,
      modelIds: ['model-a'],
    });
    await db()
      .prepare(
        `INSERT INTO email_manage_codes (id, subscriber_id, code_hash, created_at, expires_at, attempts)
         VALUES ('code-1', ?, 'hash', ?, ?, 0)`,
      )
      .bind(
        stale.id,
        new Date(Date.now() - 8 * 24 * 3600 * 1000).toISOString(),
        new Date(Date.now() + 3600 * 1000).toISOString(),
      )
      .run();
    await db()
      .prepare('UPDATE email_subscribers SET consent_at = ? WHERE id = ?')
      .bind(new Date(Date.now() - 8 * 24 * 3600 * 1000).toISOString(), stale.id)
      .run();

    expect(await prunePendingSubscribers(db())).toBe(1);
    expect(await getFollows(db(), 'email', stale.id)).toEqual([]);
    expect(
      await db().prepare('SELECT id FROM email_manage_codes WHERE subscriber_id = ?').bind(stale.id).first(),
    ).toBeNull();
  });
});

describe('push subscriptions', () => {
  it('is idempotent on the endpoint and refreshes rotated keys', async () => {
    const first = await upsertPushSubscription(db(), {
      endpoint: 'https://fcm.googleapis.com/fcm/send/xyz',
      p256dh: 'old-key',
      auth: 'old-auth',
      scope: 'all',
    });
    await db().prepare('UPDATE push_subscriptions SET failure_count = 3 WHERE id = ?').bind(first.id).run();

    const second = await upsertPushSubscription(db(), {
      endpoint: 'https://fcm.googleapis.com/fcm/send/xyz',
      p256dh: 'new-key',
      auth: 'new-auth',
      scope: 'followed',
    });

    expect(second.id).toBe(first.id);
    expect(second.p256dh).toBe('new-key');
    expect(second.scope).toBe('followed');
    // A fresh opt-in clears the failure history, so a subscription that went
    // quiet and came back is not immediately excluded by the fan-out filter.
    expect(second.failure_count).toBe(0);
  });

  it('deleting a subscription takes its follows with it', async () => {
    const subscription = await upsertPushSubscription(db(), {
      endpoint: 'https://web.push.apple.com/abc',
      p256dh: 'p',
      auth: 'a',
      scope: 'followed',
    });
    await setFollows(db(), 'push', subscription.id, ['gpt-5.6-sol']);

    await deletePushSubscription(db(), 'https://web.push.apple.com/abc');
    expect(await getFollows(db(), 'push', subscription.id)).toEqual([]);
  });
});

describe('bounces', () => {
  it('retire an address on the third in a row, and a delivery clears the count', async () => {
    const reader = await subscribe('reader@example.com', 'all', []);
    await recordEmailBounce(db(), reader.id);
    await recordEmailBounce(db(), reader.id);
    await recordEmailSuccess(db(), reader.id);
    await recordEmailBounce(db(), reader.id);
    expect((await findEmailById(db(), reader.id))?.status).toBe('active');
    await recordEmailBounce(db(), reader.id);
    await recordEmailBounce(db(), reader.id);
    expect((await findEmailById(db(), reader.id))?.status).toBe('bounced');
  });

  /** Three confirmations can be waiting at once. If all bounce, the week's clean-up must still find the row. */
  it('never retire an address that was not confirmed, so it is still deleted within the week', async () => {
    const waiting = await upsertPendingEmail(db(), {
      email: 'reader@example.com',
      cadence: 'weekly',
      scope: 'all',
      consentIpHash: 'code',
    });
    for (let index = 0; index < 3; index += 1) await recordEmailBounce(db(), waiting.id);
    expect(await findEmailById(db(), waiting.id)).toMatchObject({ status: 'pending', bounce_count: 3 });

    await db()
      .prepare('UPDATE email_subscribers SET consent_at = ? WHERE id = ?')
      .bind('2026-01-01T00:00:00Z', waiting.id)
      .run();
    expect(await prunePendingSubscribers(db())).toBe(1);
    expect(await findEmailById(db(), waiting.id)).toBeNull();
  });

  it('are forgiven when the person signs up again', async () => {
    const reader = await subscribe('reader@example.com', 'all', []);
    for (let index = 0; index < 3; index += 1) await recordEmailBounce(db(), reader.id);
    const again = await upsertPendingEmail(db(), {
      email: 'reader@example.com',
      cadence: 'instant',
      scope: 'all',
      consentIpHash: null,
    });
    expect(again).toMatchObject({ status: 'pending', bounce_count: 0 });
  });
});

describe('rate limiting', () => {
  it('allows up to the limit and refuses beyond it', async () => {
    const results: boolean[] = [];
    for (let attempt = 0; attempt < 5; attempt += 1) {
      results.push(await withinRateLimit(db(), 'test:bucket', 3, 3600));
    }
    expect(results).toEqual([true, true, true, false, false]);
  });

  it('counts each bucket separately', async () => {
    expect(await withinRateLimit(db(), 'a', 1, 3600)).toBe(true);
    expect(await withinRateLimit(db(), 'a', 1, 3600)).toBe(false);
    expect(await withinRateLimit(db(), 'b', 1, 3600)).toBe(true);
  });
});

describe('schema constraints', () => {
  it('refuses a status the application does not understand', async () => {
    await expect(
      db()
        .prepare(
          `INSERT INTO email_subscribers (id, email, status, cadence, scope, created_at)
           VALUES ('x', 'x@example.com', 'sort-of-active', 'weekly', 'all', '2026-01-01')`,
        )
        .run(),
    ).rejects.toThrow();
  });
});
